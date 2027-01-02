-- WCW-235: a new space keeps the id the device gave it.
--
-- The app makes a space on the device first and uploads it when it can. The
-- server used to give it another id, so when its answer got lost on a bad
-- connection the next try made the same space once more (and two is all Free
-- has room for), and a space deleted on the device while the server was making
-- it stayed in the account.
--
-- save_space() takes the device's id, so it can be called again: the second
-- call finds what the first one made, takes the name as it is by now, and
-- returns my member row, as the first one did. An id somebody else's space has
-- is refused by the primary key.
--
-- create_space() stays for app versions that are still open, with the same
-- signature, and goes through save_space(): the Free limit stands in one place.
-- Additive: nothing is dropped and no rows change.

create or replace function public.save_space(p_id uuid, p_name text, p_kind public.space_kind)
returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); nm text; m uuid;
begin
  if uid is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  if p_kind = 'personal' then raise exception 'You already have a personal space' using errcode = 'P0001'; end if;
  perform private.lock_owned_spaces(uid); -- a second call waits here until the first one is done
  select id into m from public.space_members where space_id = p_id and user_id = uid;
  if m is not null then
    update public.spaces set name = trim(p_name) where id = p_id and name <> trim(p_name) and private.is_admin(p_id);
    return m;
  end if;
  -- Latest definition of this rule: 20261215042000_free_group_limits.sql (create_space).
  if private.active_owned_count(uid) >= 2 then
    raise exception 'Free includes 2 shared spaces you own: one of up to 4 people and one of up to 2' using errcode = 'P0001';
  end if;
  select display_name into nm from public.profiles where id = uid;
  insert into public.spaces (id, name, kind, owner_id) values (p_id, trim(p_name), p_kind, uid);
  insert into public.space_members (space_id, user_id, display_name, role)
  values (p_id, uid, coalesce(nullif(nm, ''), 'Me'), 'owner') returning id into m;
  return m;
end $$;
revoke execute on function public.save_space(uuid, text, public.space_kind) from public, anon;
grant execute on function public.save_space(uuid, text, public.space_kind) to authenticated;

-- Latest definition: 20261215042000_free_group_limits.sql. Change: makes the
-- space through save_space(). People passed in are checked by the member trigger.
create or replace function public.create_space(p_name text, p_kind public.space_kind, p_people text[] default '{}')
returns uuid language plpgsql security definer set search_path = '' as $$
declare s uuid := gen_random_uuid(); p text;
begin
  perform public.save_space(s, p_name, p_kind);
  foreach p in array coalesce(p_people, '{}') loop
    if nullif(trim(p), '') is not null then
      insert into public.space_members (space_id, display_name) values (s, left(trim(p), 60));
    end if;
  end loop;
  return s;
end $$;
