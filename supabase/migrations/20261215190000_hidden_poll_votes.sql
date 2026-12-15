-- WCW-069: polls whose votes stay hidden until you vote. The person who makes the
-- poll can choose it; then the database itself holds others' votes back from a
-- member until that member has voted in the poll (with their own account's
-- person). Hidden polls show everything once decided or once voting has closed.
-- A vote is always visible to the account that cast or entered it.
--
-- Additive: one column with a default, one helper, the read policy on poll_votes
-- tightened with ALTER POLICY. Ordinary polls read exactly as before.

alter table public.polls add column if not exists hide_votes boolean not null default false;

create or replace function private.can_see_vote(p_option uuid, p_member uuid, p_created_by uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select
    p_created_by = (select auth.uid())
    or exists (select 1 from public.space_members m where m.id = p_member and m.user_id = (select auth.uid()))
    or exists (
      select 1
      from public.poll_options o
      join public.polls p on p.id = o.poll_id
      where o.id = p_option
        and (
          not p.hide_votes
          or p.confirmed_option_id is not null
          or (p.closes_on is not null and p.closes_on < current_date)
          or exists (
            select 1
            from public.poll_votes v
            join public.poll_options o2 on o2.id = v.option_id
            join public.space_members m on m.id = v.member_id
            where o2.poll_id = p.id and m.user_id = (select auth.uid())
          )
        )
    );
$$;
revoke execute on function private.can_see_vote(uuid, uuid, uuid) from public, anon;
grant execute on function private.can_see_vote(uuid, uuid, uuid) to authenticated;

alter policy "members read" on public.poll_votes
  using (private.is_member(space_id) and private.can_see_vote(option_id, member_id, created_by));
