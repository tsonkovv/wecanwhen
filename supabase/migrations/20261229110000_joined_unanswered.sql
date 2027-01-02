-- Everybody answers for themselves (WCW-256).
--
-- Until now somebody in the space could answer plans and vote for a name nobody had joined as yet. The app no longer
-- does, and leaves out what an earlier version entered that way. Three things only the database can do for that:
--
-- 1. An invite hands over the name with everything on it (claim_invitation), so a person who joined would find
--    themselves "going" to plans they never saw, and the app would show it as their own word. What was entered for the
--    name goes when somebody joins as it. A plan can't be answered from a link, so that is every answer on a plan; of
--    the votes, the ones from a poll's own link stay: they name no account, and the name is marked by_link.
-- 2. A vote from a poll's link for an answer somebody had already ticked for that name left the row as it was, with the
--    other person as its author. It is the name's own vote now.
-- 3. The page behind a poll's link counts and names only what the app shows: people's own votes.
--
-- Additive: one new function with its trigger, two functions replaced in place (poll_guest_votes), same signatures and
-- grants. No rows change now. Older app versions keep working as before.
-- Rollback: drop trigger space_members_joined on public.space_members; drop function private.member_joined(); then
-- guest_poll and guest_poll_vote again as in 20261218071500_poll_guest_votes.sql.

-- ---------------------------------------------------------------- 1. joining
create or replace function private.member_joined() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.event_responses where member_id = new.id;
  -- The person's own answer is news for whoever made the plan, also when somebody had once entered the same for the name.
  delete from private.push_queue where kind = 'whos_in' and space_id = new.space_id and split_part(ref, ':', 2) = new.id::text;
  delete from private.moved_answers where member_id = new.id;
  -- A name somebody left behind with their account (delete_my_account) had votes of its own: they aren't the new person's.
  delete from public.poll_votes where member_id = new.id and (created_by is not null or not new.by_link or new.display_name = 'Former member');
  return null;
end $$;
revoke execute on function private.member_joined() from public, anon, authenticated;
create trigger space_members_joined after update of user_id on public.space_members
  for each row when (old.user_id is null and new.user_id is not null)
  execute function private.member_joined();

-- ---------------------------------------------------------------- 2. a vote from the link is the name's own
-- Latest definition: 20261218071500_poll_guest_votes.sql. Change: the last line of the first insert.
create or replace function public.guest_poll_vote(p_token text, p_key uuid, p_name text, p_options uuid[])
returns text language plpgsql security definer set search_path = '' as $$
declare l record; p record; nm text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')); mid uuid; uid uuid; nopts int;
begin
  select * into l from public.poll_links where token = p_token and revoked_at is null;
  if l.poll_id is null then raise exception 'This link has been turned off' using errcode = 'P0002'; end if;
  select * into p from public.polls where id = l.poll_id and deleted_at is null;
  if p.id is null then raise exception 'This poll has been deleted' using errcode = 'P0002'; end if;
  if p.confirmed_option_id is not null or (p.closes_on is not null and p.closes_on < current_date)
     or not private.space_writable(l.space_id) then
    raise exception 'Voting has closed' using errcode = 'P0001';
  end if;
  if p_key is null then raise exception 'Missing guest key' using errcode = '22023'; end if;
  if char_length(nm) < 1 or char_length(nm) > 40 then raise exception 'Type your name' using errcode = '22023'; end if;
  p_options := coalesce(p_options, '{}');
  select count(*) into nopts from public.poll_options where poll_id = p.id and id = any (p_options);
  if nopts <> cardinality(array(select distinct unnest(p_options))) then
    raise exception 'That answer is not in this poll' using errcode = '22023';
  end if;
  perform 1 from public.polls where id = p.id for update; -- one guest at a time per poll

  select id, user_id into mid, uid from public.space_members
   where space_id = l.space_id and lower(display_name) = lower(nm)
   order by user_id nulls first limit 1;
  if uid is not null then
    raise exception 'Someone in this group already uses that name. Add your surname or an initial.' using errcode = 'P0001';
  end if;
  -- whatever this browser voted before goes; then the new votes go in
  delete from public.poll_guest_votes where poll_id = p.id and guest_key = p_key;
  if mid is not null then
    update public.space_members set by_link = true, updated_at = now() where id = mid and not by_link;
    delete from public.poll_votes v using public.poll_options o
     where v.option_id = o.id and o.poll_id = p.id and v.member_id = mid and not (o.id = any (p_options));
    insert into public.poll_votes (space_id, option_id, member_id, created_by)
    select l.space_id, o.id, mid, null from public.poll_options o where o.poll_id = p.id and o.id = any (p_options)
    on conflict (option_id, member_id) do update set created_by = null;
    nm := (select display_name from public.space_members where id = mid);
  else
    if exists (select 1 from public.poll_guest_votes where poll_id = p.id and lower(name) = lower(nm) and guest_key <> p_key) then
      raise exception 'Someone already voted under that name. Add your surname or an initial.' using errcode = 'P0001';
    end if;
    if cardinality(p_options) > 0
       and (select count(distinct guest_key) from public.poll_guest_votes where poll_id = p.id) >= 50 then
      raise exception 'This poll has had 50 votes from its link, the most it takes.' using errcode = 'P0001';
    end if;
    insert into public.poll_guest_votes (space_id, poll_id, option_id, guest_key, name)
    select l.space_id, p.id, o.id, p_key, nm from public.poll_options o where o.poll_id = p.id and o.id = any (p_options);
  end if;
  update public.polls set updated_at = now() where id = p.id;
  return nm;
end $$;

-- ---------------------------------------------------------------- 3. what the page behind the link counts
-- The app's rule (rowsToLocal in src/lib/cloud/mapping.ts): people who joined speak for themselves; without an account
-- only a vote from the link, or of somebody who has deleted their account since, names no author.
create or replace function private.is_own_vote(v public.poll_votes, m public.space_members) returns boolean
language sql immutable set search_path = '' as $$
  select m.user_id is not null or (v.created_by is null and (m.by_link or m.display_name = 'Former member'))
$$;
revoke execute on function private.is_own_vote(public.poll_votes, public.space_members) from public, anon, authenticated;

-- Latest definition: 20261218071500_poll_guest_votes.sql. Change: is_own_vote in the count and in the names.
create or replace function public.guest_poll(p_token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare l record; p record; sname text; open boolean; show boolean;
begin
  select * into l from public.poll_links where token = p_token and revoked_at is null;
  if l.poll_id is null then return null; end if;
  select * into p from public.polls where id = l.poll_id and deleted_at is null;
  if p.id is null then return null; end if;
  select name into sname from public.spaces where id = l.space_id;
  open := p.confirmed_option_id is null and (p.closes_on is null or p.closes_on >= current_date);
  show := not p.hide_votes or not open;
  return jsonb_build_object(
    'question', p.question,
    'space', sname,
    'closes_on', p.closes_on,
    'open', open and private.space_writable(l.space_id),
    'hidden', p.hide_votes and open,
    'decided', (select o.label from public.poll_options o where o.id = p.confirmed_option_id),
    'options', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', o.id, 'label', o.label, 'start', o.starts_at, 'end', o.ends_at,
        'votes', (select count(*) from public.poll_votes v join public.space_members m on m.id = v.member_id where v.option_id = o.id and private.is_own_vote(v, m))
               + (select count(*) from public.poll_guest_votes g where g.option_id = o.id),
        'names', case when show then coalesce((
          select jsonb_agg(n order by n) from (
            select m.display_name as n from public.poll_votes v join public.space_members m on m.id = v.member_id where v.option_id = o.id and private.is_own_vote(v, m)
            union all
            select g.name from public.poll_guest_votes g where g.option_id = o.id) x), '[]'::jsonb) else '[]'::jsonb end
      ) order by o.position, o.created_at)
      from public.poll_options o where o.poll_id = p.id), '[]'::jsonb)
  );
end $$;
