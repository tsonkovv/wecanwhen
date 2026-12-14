-- QA-03 / WCW-004: members could write availability and poll votes as other
-- members, and could forge created_by (the audit trail).
--
-- Rule (PRODUCT-CONTRACT: availability is opt-in per person):
--  * A row about a person (availability.member_id, poll_votes.member_id) may be
--    written, changed or removed only by that person, or, while the person has
--    no account (a named placeholder), by any member of the space (proxy entry).
--  * created_by is always the signed-in caller on insert and never changes
--    afterwards. It is only cleared when that account itself is deleted.
--
-- Additive: existing policies are tightened with ALTER POLICY; nothing is dropped.
-- Who may delete other people's tasks, notes, expenses and settlements is a
-- founder decision (see QA-03) and is not changed here.

-- 1. Can the caller act for this person row?
create or replace function private.can_act_for(p_member uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.space_members m
    where m.id = p_member
      and (m.user_id is null or m.user_id = (select auth.uid()))
  );
$$;
revoke execute on function private.can_act_for(uuid) from public, anon;
grant execute on function private.can_act_for(uuid) to authenticated;

-- 2. availability: only your own entries, or entries for account-less people.
alter policy "members add" on public.availability
  with check (private.is_member(space_id) and private.can_act_for(member_id));
alter policy "members edit" on public.availability
  using (private.is_member(space_id) and private.can_act_for(member_id))
  with check (private.is_member(space_id) and private.can_act_for(member_id));
alter policy "members delete" on public.availability
  using (private.is_member(space_id) and private.can_act_for(member_id));

-- 3. poll_votes: you vote for yourself, or for account-less people.
alter policy "members add" on public.poll_votes
  with check (private.is_member(space_id) and private.can_act_for(member_id));
alter policy "members edit" on public.poll_votes
  using (private.is_member(space_id) and private.can_act_for(member_id))
  with check (private.is_member(space_id) and private.can_act_for(member_id));
alter policy "members delete" on public.poll_votes
  using (private.is_member(space_id) and private.can_act_for(member_id));

-- 4. created_by cannot be supplied or rewritten by clients.
--    Callers without a JWT (service role, migrations) keep what they pass.
create or replace function private.stamp_created_by() returns trigger
language plpgsql set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if tg_op = 'INSERT' then
    if uid is not null then new.created_by := uid; end if;
  elsif new.created_by is distinct from old.created_by then
    -- clearing is allowed only when that account is being deleted
    -- (ON DELETE SET NULL from auth.users, run by delete_my_account or the system)
    if not (new.created_by is null and (uid is null or uid = old.created_by)) then
      new.created_by := old.created_by;
    end if;
  end if;
  return new;
end $$;
revoke execute on function private.stamp_created_by() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['availability','events','tasks','shopping_items','notes','polls',
                           'poll_votes','expenses','settlements'] loop
    execute format('create trigger %I_created_by before insert or update on public.%I
                    for each row execute function private.stamp_created_by()', t, t);
  end loop;
end $$;
