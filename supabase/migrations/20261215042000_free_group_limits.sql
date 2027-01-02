-- WCW-D71 / WCW-D72: smaller groups.
--
-- Free (founder, 2026-12-15): 6 people across 2 shared spaces you own. One of
-- them can hold up to 4 people (a family), the other up to 2 (a couple or a
-- friend). Pro (proposal, founder to confirm): up to 8 people in the sponsored
-- space, and that space no longer counts toward the 2 Free spaces you own.
--
-- Rules:
--  * A Free space holds 4 people, unless the same owner already has another
--    active Free space with more than 2 seats in use; then it holds 2.
--    Seats are members plus pending invites, as before (private.seats_used).
--  * Pro spaces hold 8 and do not count toward the 2 owned Free spaces.
--  * Spaces that are already over these limits keep everyone and keep working.
--    Only NEW people and NEW invites are refused. Nobody is removed.
--  * Free Together guests are not members and never count (no rows here).
--
-- All seat changes for one owner run under that owner's lock, because a cap
-- now depends on the owner's other spaces. Additive: functions are replaced in
-- place; nothing is dropped and no rows change.

-- ---------------------------------------------------------------- caps
create or replace function private.free_cap_large() returns int language sql immutable as $$ select 4 $$;
create or replace function private.free_cap_small() returns int language sql immutable as $$ select 2 $$;
create or replace function private.pro_cap() returns int language sql immutable as $$ select 8 $$;

-- Does this owner have another active Free space with more than 2 seats?
create or replace function private.owner_has_other_large_free(p_owner uuid, p_except uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.spaces o
    where o.owner_id = p_owner and o.id <> p_except and o.kind <> 'personal'
      and o.archived_at is null and not private.space_is_pro(o.id)
      and private.seats_used(o.id) > private.free_cap_small()
  );
$$;
revoke execute on function private.owner_has_other_large_free(uuid, uuid) from public, anon, authenticated;

-- Latest definition: 20261213191000_billing.sql (Free 8, Pro 25).
create or replace function private.member_cap(p_space uuid) returns int
language sql stable security definer set search_path = '' as $$
  select case
    when private.space_is_pro(p_space) then private.pro_cap()
    when private.owner_has_other_large_free(s.owner_id, s.id) then private.free_cap_small()
    else private.free_cap_large()
  end
  from public.spaces s where s.id = p_space;
$$;
revoke execute on function private.member_cap(uuid) from public, anon;

-- One sentence for a full space, used by every path that refuses a seat.
create or replace function private.space_full_message(p_space uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when private.space_is_pro(p_space)
      then format('This space is full: Pro spaces hold up to %s people.', private.pro_cap())
    else format('This space is full: it holds up to %s people on Free. Pro makes room for %s.',
                private.member_cap(p_space), private.pro_cap())
  end;
$$;
revoke execute on function private.space_full_message(uuid) from public, anon;

-- ---------------------------------------------------------------- locks
-- Latest definition: 20261214100000_harden_rls.sql. Change: take the owner's
-- lock first, so seat changes in two spaces of the same owner serialize.
-- Every path that changes seats already calls lock_seats; create_space,
-- transfer_ownership and unarchive take the owner lock before it (same order).
create or replace function private.lock_seats(p_space uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare o uuid;
begin
  select owner_id into o from public.spaces where id = p_space;
  if o is not null then perform private.lock_owned_spaces(o); end if;
  perform pg_advisory_xact_lock(hashtextextended('wcw-seats:' || p_space::text, 0));
end $$;
revoke execute on function private.lock_seats(uuid) from public, anon;
grant execute on function private.lock_seats(uuid) to authenticated;

-- ---------------------------------------------------------------- owned count
-- Latest definition: 20261214060000_archived_space_cap.sql. Change: Pro spaces
-- do not count toward the 2 owned Free spaces.
create or replace function private.active_owned_count(p_owner uuid, p_except uuid default null) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.spaces
  where owner_id = p_owner and kind <> 'personal' and archived_at is null
    and (p_except is null or id <> p_except)
    and not private.space_is_pro(id);
$$;
revoke execute on function private.active_owned_count(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------- seat checks
-- Latest definition: 20261214100000_harden_rls.sql. Change: friendlier message.
create or replace function private.enforce_member_cap() returns trigger
language plpgsql security definer set search_path = '' as $$
declare k public.space_kind;
begin
  select kind into k from public.spaces where id = new.space_id;
  if k = 'personal' and new.role <> 'owner' then
    raise exception 'A personal space is just for you' using errcode = 'P0001';
  end if;
  perform private.lock_seats(new.space_id);
  if private.seats_used(new.space_id) >= private.member_cap(new.space_id) then
    raise exception '%', private.space_full_message(new.space_id) using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function private.enforce_member_cap() from public, anon, authenticated;

-- Latest definition: 20261214100000_harden_rls.sql. Change: friendlier message.
create or replace function public.create_invitation(p_space uuid, p_member uuid default null, p_hours int default 168)
returns text language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); tok text; k public.space_kind;
begin
  if uid is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  if not private.is_admin(p_space) then raise exception 'Only space admins can invite' using errcode = '42501'; end if;
  select kind into k from public.spaces where id = p_space;
  if k = 'personal' then raise exception 'A personal space is just for you' using errcode = 'P0001'; end if;
  if not private.space_writable(p_space) then
    raise exception 'This space is archived. Unarchive it to invite people.' using errcode = 'P0001';
  end if;
  perform private.lock_seats(p_space);
  if p_member is not null then
    if not exists (select 1 from public.space_members
                   where id = p_member and space_id = p_space and user_id is null and role = 'member') then
      raise exception 'That person already has an account in this space' using errcode = 'P0001';
    end if;
  else
    if private.seats_used(p_space) >= private.member_cap(p_space) then
      raise exception '%', private.space_full_message(p_space) using errcode = 'P0001';
    end if;
  end if;
  tok := translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/=', '-_');
  insert into public.invitations (space_id, member_id, token_hash, created_by, expires_at)
  values (p_space, p_member, extensions.digest(tok, 'sha256'), uid, now() + make_interval(hours => greatest(1, least(p_hours, 720))));
  return tok;
end $$;

-- ---------------------------------------------------------------- unarchive
-- Latest definition: 20261214060000_archived_space_cap.sql. Changes: Pro
-- spaces don't count (via active_owned_count), and a Free space with more than
-- 2 seats can't come back while another active Free space of the owner has
-- more than 2 (that would be two 4-person Free spaces).
create or replace function private.guard_unarchive() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.archived_at is not null and new.archived_at is null and new.kind <> 'personal' then
    perform private.lock_owned_spaces(new.owner_id);
    if not private.space_is_pro(new.id) then
      if private.active_owned_count(new.owner_id, new.id) >= 2 then
        raise exception 'The owner already has 2 active shared spaces, the Free limit. Archive or delete one first.'
          using errcode = 'P0001';
      end if;
      if private.seats_used(new.id) > private.free_cap_small() and private.owner_has_other_large_free(new.owner_id, new.id) then
        raise exception 'Free includes one space of up to 4 people and one of up to 2. Archive the other larger space first, or get Pro.'
          using errcode = 'P0001';
      end if;
    end if;
  end if;
  return new;
end $$;
revoke execute on function private.guard_unarchive() from public, anon, authenticated;

-- ---------------------------------------------------------------- create
-- Latest definition: 20261214060000_archived_space_cap.sql. Change: message
-- names the new limits. People passed in are checked by the member trigger.
create or replace function public.create_space(p_name text, p_kind public.space_kind, p_people text[] default '{}')
returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); s uuid; nm text; p text;
begin
  if uid is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  if p_kind = 'personal' then raise exception 'You already have a personal space' using errcode = 'P0001'; end if;
  perform private.lock_owned_spaces(uid);
  if private.active_owned_count(uid) >= 2 then
    raise exception 'Free includes 2 shared spaces you own: one of up to 4 people and one of up to 2' using errcode = 'P0001';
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

-- ---------------------------------------------------------------- transfer
-- Latest definition: 20261214060000_archived_space_cap.sql. Change: the new
-- owner can't end up with two Free spaces over 2 people.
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
  if sp.archived_at is null and not private.space_is_pro(p_space) then
    if private.active_owned_count(target) >= 2 then
      raise exception 'They already own 2 shared spaces, the Free limit' using errcode = 'P0001';
    end if;
    if private.seats_used(p_space) > private.free_cap_small() and private.owner_has_other_large_free(target, p_space) then
      raise exception 'They already have a Free space of more than 2 people, the Free limit' using errcode = 'P0001';
    end if;
  end if;
  perform set_config('wcw.system', 'on', true);
  update public.spaces set owner_id = target where id = p_space;
  update public.space_members set role = 'admin' where space_id = p_space and user_id = uid;
  update public.space_members set role = 'owner' where id = p_member;
  perform set_config('wcw.system', 'off', true);
end $$;
