-- WeCanWhen: account export, ownership transfer, account deletion (WCW-013)
--
-- Rule used until the founder decides otherwise (reversible): you cannot delete
-- your account while you own a shared space that other account-holders use.
-- Hand it over with transfer_ownership() or delete the space first. Nothing
-- other people rely on is ever deleted by someone else's account deletion.
-- In spaces you leave behind, your person entry stays as "Former member" with
-- no account attached, so shared expense balances stay correct.

-- 1. Fix: detaching an account from a person (account deletion via the
--    auth.users foreign key, or by the system) must not be blocked. Attaching
--    an account still requires an invite claim.
create or replace function private.protect_member_columns() returns trigger
language plpgsql set search_path = '' as $$
declare sys boolean := coalesce(current_setting('wcw.system', true), '') = 'on';
begin
  if new.space_id <> old.space_id then
    raise exception 'Members cannot move between spaces' using errcode = 'P0001';
  end if;
  if new.user_id is distinct from old.user_id and new.user_id is not null
     and coalesce(current_setting('wcw.claiming', true), '') <> 'on' then
    raise exception 'People join a space by accepting an invite link' using errcode = 'P0001';
  end if;
  if new.role <> old.role and not sys then
    if new.role = 'owner' or old.role = 'owner' then
      raise exception 'Ownership cannot be changed here' using errcode = 'P0001';
    end if;
    if not private.is_admin(old.space_id) then
      raise exception 'Only space admins can change roles' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

create or replace function private.protect_space_columns() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.kind <> old.kind
     or (new.owner_id <> old.owner_id and coalesce(current_setting('wcw.system', true), '') <> 'on') then
    raise exception 'Owner and type of a space cannot be changed here' using errcode = 'P0001';
  end if;
  return new;
end $$;

-- 1b. Fix: deleting a space that has expenses failed, because expense shares
--     and settlements reference members, and the cascade removed members before
--     the ledger. Clear the space's ledger first; member removal still keeps
--     the ledger protected.
create or replace function private.purge_space_ledger() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.settlements where space_id = old.id;
  delete from public.expenses where space_id = old.id; -- shares cascade
  return old;
end $$;
revoke execute on function private.purge_space_ledger() from public, anon, authenticated;
create trigger spaces_purge_ledger before delete on public.spaces
  for each row execute function private.purge_space_ledger();

-- 2. Export: everything the caller can see, as JSON (RLS scopes it).
--    Invitation tokens are never exported.
-- auth.users is read inside an invoker function: give the caller its own row only.
create or replace function private.my_account() returns table (id uuid, email text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select u.id, u.email::text, u.created_at from auth.users u where u.id = (select auth.uid());
$$;
grant execute on function private.my_account() to authenticated;
create or replace function public.export_my_data()
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  return jsonb_build_object(
    'format', 'wecanwhen-export', 'version', 1, 'exported_at', now(),
    'account', (select to_jsonb(a) from private.my_account() a),
    'profile', (select to_jsonb(p) from public.profiles p where p.id = auth.uid()),
    'spaces', (select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at), '[]') from public.spaces x),
    'space_members', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.space_members x),
    'availability', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.availability x),
    'events', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.events x),
    'tasks', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.tasks x),
    'shopping_items', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.shopping_items x),
    'notes', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.notes x),
    'polls', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.polls x),
    'poll_options', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.poll_options x),
    'poll_votes', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.poll_votes x),
    'expenses', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.expenses x),
    'expense_shares', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.expense_shares x),
    'settlements', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.settlements x)
  );
end $$;

-- 3. Hand a shared space to another member who has an account.
--    The previous owner stays in the space as an admin.
create or replace function public.transfer_ownership(p_space uuid, p_member uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); sp public.spaces; target uuid; owned int;
begin
  if uid is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  select * into sp from public.spaces where id = p_space for update;
  if not found or sp.owner_id <> uid then raise exception 'Only the owner can hand over a space' using errcode = '42501'; end if;
  if sp.kind = 'personal' then raise exception 'A personal space cannot be handed over' using errcode = 'P0001'; end if;
  select user_id into target from public.space_members where id = p_member and space_id = p_space;
  if target is null then raise exception 'Choose someone in this space who has joined with an account' using errcode = 'P0001'; end if;
  if target = uid then return; end if;
  select count(*) into owned from public.spaces where owner_id = target and kind <> 'personal' and archived_at is null;
  if owned >= 2 then raise exception 'They already own 2 shared spaces, the Free limit' using errcode = 'P0001'; end if;
  perform set_config('wcw.system', 'on', true);
  update public.spaces set owner_id = target where id = p_space;
  update public.space_members set role = 'admin' where space_id = p_space and user_id = uid;
  update public.space_members set role = 'owner' where id = p_member;
  perform set_config('wcw.system', 'off', true);
end $$;

-- 4. Delete the caller's account and everything only they use.
create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); blocking text;
begin
  if uid is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  select string_agg(s.name, ', ' order by s.name) into blocking
  from public.spaces s
  where s.owner_id = uid and s.kind <> 'personal'
    and exists (select 1 from public.space_members m where m.space_id = s.id and m.user_id is not null and m.user_id <> uid);
  if blocking is not null then
    raise exception 'You own shared spaces that others use: %. Hand them over or delete them first.', blocking using errcode = 'P0001';
  end if;
  -- spaces only this person uses (personal, or shared with named people who have no account)
  delete from public.spaces where owner_id = uid;
  -- spaces of others: keep the person entry for shared history, without name or account
  perform set_config('wcw.system', 'on', true);
  update public.space_members set display_name = 'Former member', role = 'member', user_id = null where user_id = uid;
  perform set_config('wcw.system', 'off', true);
  delete from public.invitations where created_by = uid; -- unused links they created stop working
  delete from auth.users where id = uid; -- profile cascades; auth sessions end
end $$;

revoke execute on function public.export_my_data() from public, anon;
revoke execute on function public.transfer_ownership(uuid, uuid) from public, anon;
revoke execute on function public.delete_my_account() from public, anon;
revoke execute on function private.my_account() from public, anon;
grant execute on function public.export_my_data() to authenticated;
grant execute on function public.transfer_ownership(uuid, uuid) to authenticated;
grant execute on function public.delete_my_account() to authenticated;
