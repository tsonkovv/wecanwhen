-- QA-02 / WCW-004: the Free cap of 2 owned shared spaces could be bypassed by
-- archiving spaces, creating new ones, then unarchiving the old ones. Archived
-- spaces also accepted new content.
--
-- Rules (PRODUCT-CONTRACT: "Free ownership cap blocks new creation";
-- "Archived spaces retain authorized read/export/delete, no premium writes"):
--  * Unarchiving a shared space is refused while its owner already has 2
--    active owned shared spaces. Checked in a trigger, so it holds for the
--    "admins update space" policy and for every function that updates spaces.
--  * create_space, transfer_ownership and unarchive take the same per-owner
--    lock, so two concurrent requests cannot both pass the count.
--  * Archived spaces are read-only for content: no new rows and no edits.
--    Reading, export, deleting content and deleting the space still work.
--
-- Additive: one trigger and RESTRICTIVE policies are added, functions are
-- replaced in place; nothing is dropped.

-- 1. One lock per owner for every path that changes their active owned count.
create or replace function private.lock_owned_spaces(p_owner uuid) returns void
language sql volatile set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended('wcw-owned-spaces:' || p_owner::text, 0));
$$;
revoke execute on function private.lock_owned_spaces(uuid) from public, anon;
grant execute on function private.lock_owned_spaces(uuid) to authenticated;

-- Active owned shared spaces, counted the same way everywhere.
create or replace function private.active_owned_count(p_owner uuid, p_except uuid default null) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.spaces
  where owner_id = p_owner and kind <> 'personal' and archived_at is null
    and (p_except is null or id <> p_except);
$$;
revoke execute on function private.active_owned_count(uuid, uuid) from public, anon, authenticated;

-- 2. Unarchive only under the cap. SECURITY DEFINER so an admin who is not in
--    every one of the owner's spaces still sees the full count.
create or replace function private.guard_unarchive() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.archived_at is not null and new.archived_at is null and new.kind <> 'personal' then
    perform private.lock_owned_spaces(new.owner_id);
    if private.active_owned_count(new.owner_id, new.id) >= 2 then
      raise exception 'The owner already has 2 active shared spaces, the Free limit. Archive or delete one first.'
        using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
revoke execute on function private.guard_unarchive() from public, anon, authenticated;
create trigger spaces_guard_unarchive before update of archived_at on public.spaces
  for each row execute function private.guard_unarchive();

-- 3. create_space: same rule, now under the owner lock.
create or replace function public.create_space(p_name text, p_kind public.space_kind, p_people text[] default '{}')
returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); s uuid; nm text; p text;
begin
  if uid is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  if p_kind = 'personal' then raise exception 'You already have a personal space' using errcode = 'P0001'; end if;
  perform private.lock_owned_spaces(uid);
  if private.active_owned_count(uid) >= 2 then
    raise exception 'Free includes 2 shared spaces you own' using errcode = 'P0001';
  end if;
  select display_name into nm from public.profiles where id = uid;
  insert into public.spaces (name, kind, owner_id) values (trim(p_name), p_kind, uid) returning id into s;
  insert into public.space_members (space_id, user_id, display_name, role) values (s, uid, coalesce(nullif(nm, ''), 'Me'), 'owner');
  foreach p in array coalesce(p_people, '{}') loop
    if nullif(trim(p), '') is not null then
      insert into public.space_members (space_id, display_name) values (s, left(trim(p), 60));
    end if;
  end loop;
  return s;
end $$;

-- 4. transfer_ownership: an active space only counts against the new owner if
--    it is active; check under the new owner's lock.
create or replace function public.transfer_ownership(p_space uuid, p_member uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); sp public.spaces; target uuid;
begin
  if uid is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  select * into sp from public.spaces where id = p_space for update;
  if not found or sp.owner_id <> uid then raise exception 'Only the owner can hand over a space' using errcode = '42501'; end if;
  if sp.kind = 'personal' then raise exception 'A personal space cannot be handed over' using errcode = 'P0001'; end if;
  select user_id into target from public.space_members where id = p_member and space_id = p_space;
  if target is null then raise exception 'Choose someone in this space who has joined with an account' using errcode = 'P0001'; end if;
  if target = uid then return; end if;
  perform private.lock_owned_spaces(target);
  if sp.archived_at is null and private.active_owned_count(target) >= 2 then
    raise exception 'They already own 2 shared spaces, the Free limit' using errcode = 'P0001';
  end if;
  perform set_config('wcw.system', 'on', true);
  update public.spaces set owner_id = target where id = p_space;
  update public.space_members set role = 'admin' where space_id = p_space and user_id = uid;
  update public.space_members set role = 'owner' where id = p_member;
  perform set_config('wcw.system', 'off', true);
end $$;

-- 5. Archived spaces are read-only for content.
create or replace function private.space_writable(p_space uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.spaces where id = p_space and archived_at is null);
$$;
revoke execute on function private.space_writable(uuid) from public, anon;
grant execute on function private.space_writable(uuid) to authenticated;

do $$
declare t text;
begin
  foreach t in array array['availability','events','tasks','shopping_items','notes','polls','poll_options','poll_votes','expenses','expense_shares','settlements'] loop
    execute format('create policy "archived spaces: no new content" on public.%I as restrictive for insert to authenticated with check (private.space_writable(space_id))', t);
    execute format('create policy "archived spaces: no edits" on public.%I as restrictive for update to authenticated using (private.space_writable(space_id)) with check (private.space_writable(space_id))', t);
  end loop;
end $$;
-- No new people in an archived space either (unarchive first).
create policy "archived spaces: no new people" on public.space_members as restrictive for insert to authenticated
  with check (private.space_writable(space_id));
