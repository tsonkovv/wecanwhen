-- Whoever joins answers for themselves (WCW-256).
--
-- Until now somebody in the space could answer plans and vote for a name nobody had joined as yet. The app no longer
-- does, and leaves out what an earlier version entered that way. But an invite hands over the name with everything on it
-- (claim_invitation), so a person who joined would find themselves "going" to plans they never saw, and the app would
-- show it as their own word. What other people entered for the name goes when somebody joins as it.
--
-- What the person said themselves stays: a vote from a poll's link (guest_poll_vote) names no account.
--
-- Additive: one function, one trigger. No rows change now. Older app versions keep working as before.
-- Rollback: drop trigger space_members_joined on public.space_members; drop function private.member_joined();
create or replace function private.member_joined() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.event_responses where member_id = new.id and created_by is not null;
  delete from private.moved_answers where member_id = new.id;
  delete from public.poll_votes where member_id = new.id and created_by is not null;
  return null;
end $$;
revoke execute on function private.member_joined() from public, anon, authenticated;
create trigger space_members_joined after update of user_id on public.space_members
  for each row when (old.user_id is null and new.user_id is not null)
  execute function private.member_joined();
