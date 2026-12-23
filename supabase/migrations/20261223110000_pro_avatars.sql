-- WCW-218 / WCW-D132: ten profile pictures (the night prints) are part of Pro.
-- Picking one needs Pro (paid, trial or gift) in any space the person is in.
-- Without it the old picture stays; the rest of the profile update (name, currency)
-- still goes through, so sync never gets stuck on a picture.
-- Someone whose Pro ended keeps the picture they have.

-- Keep equal to PRO_AVATAR_IDS in src/lib/domain/avatars.ts (avatars.test.ts checks).
create or replace function private.pro_avatars() returns text[]
language sql immutable set search_path = '' as $$
  select array['stag', 'wolf', 'moth', 'lynx', 'raven', 'tiger', 'whale', 'peacock', 'koi', 'swan'];
$$;

create or replace function private.profile_avatar_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.avatar is distinct from old.avatar
     and new.avatar = any (private.pro_avatars())
     and not private.user_has_pro(new.id) then
    new.avatar := old.avatar;
  end if;
  return new;
end $$;

create or replace trigger profiles_avatar_guard
  before update of avatar on public.profiles
  for each row execute function private.profile_avatar_guard();

revoke all on function private.pro_avatars() from public, anon, authenticated;
revoke all on function private.profile_avatar_guard() from public, anon, authenticated;
