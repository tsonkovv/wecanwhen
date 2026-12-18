-- WCW-153 / WCW-D94: vote in a poll from a link, with no app and no account.
--
-- A member asks for the poll's link (poll_link); whoever opens it (anon) sees
-- the question and answers (guest_poll) and votes under a name (guest_poll_vote).
-- Guests are not members of the space and take no seat, like Free Together
-- guests (20261215042000_free_group_limits): their votes live in
-- poll_guest_votes with only the name they typed and a random key their browser
-- keeps, so they can change their vote. A guest who types the name of a named
-- person without an account ("Sam") votes as that person (marked by_link, so a
-- member's device leaves those votes alone). Account-holders can never be voted
-- for from a link. Up to 50 guests per poll.
--
-- The link carries a random token (16 bytes). Members of the space can read it
-- back (so anyone in the group can share the same link again) and turn it off.
-- Guests never get ids of other people or of the space, only names and counts,
-- and a hidden poll shows nothing until it is decided or closed.
--
-- Additive: one column with a default, two tables, three functions.

alter table public.space_members add column if not exists by_link boolean not null default false;

create table if not exists public.poll_links (
  poll_id uuid primary key,
  space_id uuid not null,
  token text not null unique check (char_length(token) between 16 and 64),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  foreign key (poll_id, space_id) references public.polls (id, space_id) on delete cascade
);
create index if not exists poll_links_space_idx on public.poll_links (space_id);
create trigger poll_links_pin_space before update of space_id on public.poll_links
  for each row execute function private.pin_space_id();
alter table public.poll_links enable row level security;
revoke all on public.poll_links from public, anon;
grant select, update on public.poll_links to authenticated;
create policy "members read" on public.poll_links for select to authenticated
  using (private.is_member(space_id));
create policy "members turn off" on public.poll_links for update to authenticated
  using (private.is_member(space_id)) with check (private.is_member(space_id));

-- The link for a poll: the same one each time while it is on; a fresh one after it was turned off.
create or replace function public.poll_link(p_poll uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); sp uuid; k public.space_kind; tok text;
begin
  if uid is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  select p.space_id, s.kind into sp, k
    from public.polls p join public.spaces s on s.id = p.space_id
   where p.id = p_poll and p.deleted_at is null;
  if sp is null or not private.is_member(sp) then raise exception 'Poll not found' using errcode = 'P0002'; end if;
  if k = 'personal' then raise exception 'A personal space is just for you' using errcode = 'P0001'; end if;
  select token into tok from public.poll_links where poll_id = p_poll and revoked_at is null;
  if tok is not null then return tok; end if;
  tok := rtrim(translate(encode(extensions.gen_random_bytes(16), 'base64'), '+/', '-_'), '=');
  insert into public.poll_links (poll_id, space_id, token, created_by) values (p_poll, sp, tok, uid)
  on conflict (poll_id) do update set token = excluded.token, created_by = excluded.created_by,
    created_at = now(), revoked_at = null;
  return tok;
end $$;
revoke execute on function public.poll_link(uuid) from public, anon;
grant execute on function public.poll_link(uuid) to authenticated;

create table if not exists public.poll_guest_votes (
  space_id uuid not null,
  poll_id uuid not null,
  option_id uuid not null,
  guest_key uuid not null,
  name text not null check (char_length(name) between 1 and 40),
  created_at timestamptz not null default now(),
  primary key (option_id, guest_key),
  foreign key (poll_id, space_id) references public.polls (id, space_id) on delete cascade,
  foreign key (option_id, space_id) references public.poll_options (id, space_id) on delete cascade
);
create index if not exists poll_guest_votes_poll_idx on public.poll_guest_votes (poll_id);
create index if not exists poll_guest_votes_space_idx on public.poll_guest_votes (space_id);
create trigger poll_guest_votes_pin_space before update of space_id on public.poll_guest_votes
  for each row execute function private.pin_space_id();
alter table public.poll_guest_votes enable row level security;
revoke all on public.poll_guest_votes from public, anon;
grant select, delete on public.poll_guest_votes to authenticated;
-- Same rule as members' votes in a hidden poll (WCW-069): shown once you have voted, or once it's decided or closed.
create policy "members read" on public.poll_guest_votes for select to authenticated
  using (private.is_member(space_id) and coalesce(private.can_see_vote(option_id, null, null), false));
create policy "members remove" on public.poll_guest_votes for delete to authenticated
  using (private.is_member(space_id));

-- What a guest sees. Null when the link is unknown or turned off.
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
        'votes', (select count(*) from public.poll_votes v where v.option_id = o.id)
               + (select count(*) from public.poll_guest_votes g where g.option_id = o.id),
        'names', case when show then coalesce((
          select jsonb_agg(n order by n) from (
            select m.display_name as n from public.poll_votes v join public.space_members m on m.id = v.member_id where v.option_id = o.id
            union all
            select g.name from public.poll_guest_votes g where g.option_id = o.id) x), '[]'::jsonb) else '[]'::jsonb end
      ) order by o.position, o.created_at)
      from public.poll_options o where o.poll_id = p.id), '[]'::jsonb)
  );
end $$;
revoke execute on function public.guest_poll(text) from public;
grant execute on function public.guest_poll(text) to anon, authenticated;

-- A guest's vote: their votes in this poll become p_options (none = take the vote back).
-- p_key is a random id the guest's browser keeps. Returns the name it was saved under.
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
    on conflict do nothing;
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
revoke execute on function public.guest_poll_vote(text, uuid, text, uuid[]) from public;
grant execute on function public.guest_poll_vote(text, uuid, text, uuid[]) to anon, authenticated;
