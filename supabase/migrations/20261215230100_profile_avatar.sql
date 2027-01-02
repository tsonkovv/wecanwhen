-- WCW-107 / WCW-D85: a drawn character as your profile picture.
-- The pick is a short key ("bun", "owl") from the app's own set; no uploads.
-- profiles.avatar is yours; space_members.avatar is the copy your spaces see,
-- kept in step by the database so nobody can set someone else's picture.

alter table public.profiles
  add column if not exists avatar text check (avatar is null or avatar ~ '^[a-z]{1,16}$');
alter table public.space_members
  add column if not exists avatar text check (avatar is null or avatar ~ '^[a-z]{1,16}$');

-- A member row with an account always shows that account's own pick
-- (on join, and on any write to the row). Rows without an account have none.
create or replace function private.member_avatar_from_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.user_id is null then
    new.avatar := null;
  else
    select p.avatar into new.avatar from public.profiles p where p.id = new.user_id;
  end if;
  return new;
end $$;

create or replace trigger space_members_avatar
  before insert or update on public.space_members
  for each row execute function private.member_avatar_from_profile();

-- Changing your pick updates it in every space you are in.
create or replace function private.profile_avatar_to_members()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.avatar is distinct from old.avatar then
    update public.space_members set avatar = new.avatar where user_id = new.id;
  end if;
  return new;
end $$;

create or replace trigger profiles_avatar_to_members
  after update of avatar on public.profiles
  for each row execute function private.profile_avatar_to_members();

revoke all on function private.member_avatar_from_profile() from public, anon, authenticated;
revoke all on function private.profile_avatar_to_members() from public, anon, authenticated;
