-- WCW-037 / WCW-D54: Founder HQ backend.
--
-- One private schema `hq` that holds the founder's operating records:
-- decisions, tasks, signals and knowledge (one table, one `kind`), the links
-- between them (what blocks what), an append-only event log and agent runs.
--
-- Access: nobody but `service_role`. The schema is not in the Data API's
-- exposed schemas and every grant to public/anon/authenticated is revoked, so
-- the planner app and its users can never read or change it. The only way in
-- is the `hq-api` Edge Function, which checks a founder or agent token and then
-- calls the functions below with the caller's actor name.
--
-- Rules enforced here (tests: supabase/tests/hq_test.sql):
--  * Only the founder decides. A decision moves to `done` with the chosen
--    option; every record it was blocking that has no other open blocker
--    moves from `blocked` to `ready`, so approving visibly starts work.
--  * Agents cannot lower a record's level, cannot finish L2/L3 work, cannot
--    change a decision's options after it is created, and cannot delete.
--  * `blocks` links cannot form a cycle.
--  * Optimistic concurrency: callers may pass the version they read; a stale
--    write is refused (SQLSTATE 40001) instead of overwriting.
--  * Fields HQ has that this model does not name are kept in `meta`, so data
--    round-trips through import/export unchanged.
--
-- Additive only: a new schema; nothing existing changes.

create schema if not exists hq;
revoke all on schema hq from public, anon, authenticated;
grant usage on schema hq to service_role;

create table hq.records (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('decision', 'task', 'signal', 'knowledge')),
  title text not null check (length(btrim(title)) between 1 and 200),
  body text not null default '' check (length(body) <= 20000),
  area text not null default 'product'
    check (area in ('product', 'data', 'money', 'growth', 'users', 'legal', 'security', 'agents', 'company')),
  topic text check (length(topic) <= 80),
  state text not null default 'new'
    check (state in ('new', 'ready', 'running', 'blocked', 'review', 'done', 'dismissed')),
  level text not null default 'L1' check (level in ('L0', 'L1', 'L2', 'L3')),
  next_actor text not null default 'orchestrator'
    check (next_actor in ('founder', 'orchestrator', 'build', 'grow', 'money', 'ci', 'outside', 'none')),
  owner_role text check (length(owner_role) <= 60),
  wcw_id text check (wcw_id ~ '^WCW-[0-9]{3}[a-z]?$'),
  priority smallint not null default 2 check (priority between 0 and 4),
  due_on date,
  source_url text check (source_url ~ '^https://' and length(source_url) <= 500),
  external_ref text unique check (length(external_ref) <= 200),
  -- decisions only: {"options":[{"label","consequence"}], "recommended":0,
  --   "choice":null|int, "note":text, "decided_at":ts, "decided_by":text}
  decision jsonb,
  meta jsonb not null default '{}' check (jsonb_typeof(meta) = 'object'),
  version int not null default 1,
  created_by text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint decision_shape check (
    (kind = 'decision') = (decision is not null)
    and (decision is null or (
      jsonb_typeof(decision -> 'options') = 'array'
      and jsonb_array_length(decision -> 'options') between 2 and 4
    ))
  )
);
create index records_open_idx on hq.records (kind, state, priority, due_on) where state not in ('done', 'dismissed');
create index records_updated_idx on hq.records (updated_at desc);

create table hq.links (
  from_id uuid not null references hq.records (id) on delete cascade,
  to_id uuid not null references hq.records (id) on delete cascade,
  kind text not null check (kind in ('blocks', 'relates', 'handoff')),
  created_by text not null,
  created_at timestamptz not null default now(),
  primary key (from_id, to_id, kind),
  check (from_id <> to_id)
);
create index links_to_idx on hq.links (to_id, kind);

create table hq.events (
  id bigint generated always as identity primary key,
  record_id uuid references hq.records (id) on delete set null,
  actor text not null,
  type text not null,
  data jsonb not null default '{}',
  at timestamptz not null default now()
);
create index events_at_idx on hq.events (at desc);
create index events_record_idx on hq.events (record_id);

create table hq.agent_runs (
  id uuid primary key default gen_random_uuid(),
  lane text not null check (lane in ('orchestrator', 'build', 'grow', 'money')),
  record_id uuid references hq.records (id) on delete set null,
  status text not null default 'running' check (status in ('running', 'succeeded', 'failed', 'cancelled')),
  summary text not null default '' check (length(summary) <= 4000),
  url text check (url ~ '^https://' and length(url) <= 500),
  cost_cents int check (cost_cents >= 0),
  started_at timestamptz not null default now(),
  finished_at timestamptz
);
create index agent_runs_started_idx on hq.agent_runs (started_at desc);
create index agent_runs_record_idx on hq.agent_runs (record_id);

-- Belt and braces: RLS on with no policies, plus no grants outside service_role.
alter table hq.records enable row level security;
alter table hq.links enable row level security;
alter table hq.events enable row level security;
alter table hq.agent_runs enable row level security;
revoke all on all tables in schema hq from public, anon, authenticated;
grant select, insert, update on hq.records, hq.links, hq.agent_runs to service_role;
grant delete on hq.links to service_role;
grant select, insert on hq.events to service_role;

/* ------------------------------------------------------------------ helpers */

create function hq.is_founder(p_actor text) returns boolean
language sql immutable set search_path = '' as $$ select p_actor = 'founder' $$;

create function hq.check_actor(p_actor text) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p_actor is null or p_actor !~ '^(founder|github|agent:(orchestrator|build|grow|money))$' then
    raise exception 'unknown actor' using errcode = '42501';
  end if;
end $$;

create function hq.log(p_record uuid, p_actor text, p_type text, p_data jsonb default '{}')
returns void language sql set search_path = '' as $$
  insert into hq.events (record_id, actor, type, data) values (p_record, p_actor, p_type, coalesce(p_data, '{}'));
$$;

create function hq.level_rank(p_level text) returns int
language sql immutable set search_path = '' as $$ select substr(p_level, 2)::int $$;

-- Open = still needs someone.
create function hq.is_open(p_state text) returns boolean
language sql immutable set search_path = '' as $$ select p_state not in ('done', 'dismissed') $$;

-- Records that `p_id` blocks and that have no other open blocker move blocked → ready.
create function hq.release_blocked(p_id uuid, p_actor text) returns int
language plpgsql set search_path = '' as $$
declare r record; n int := 0;
begin
  for r in
    select t.id from hq.links l join hq.records t on t.id = l.to_id
    where l.from_id = p_id and l.kind = 'blocks' and t.state = 'blocked'
      and not exists (
        select 1 from hq.links l2 join hq.records b on b.id = l2.from_id
        where l2.to_id = t.id and l2.kind = 'blocks' and hq.is_open(b.state)
      )
    for update of t
  loop
    update hq.records set state = 'ready', version = version + 1, updated_at = now() where id = r.id;
    perform hq.log(r.id, p_actor, 'unblocked', jsonb_build_object('by', p_id));
    n := n + 1;
  end loop;
  return n;
end $$;

/* ------------------------------------------------------------------ writes */

-- Create or update one record. `p` uses the column names above. With `id` or
-- `external_ref` matching an existing record it updates (only the keys given);
-- otherwise it creates. Returns the record as JSON.
create function hq.upsert_record(p jsonb, p_actor text, p_expected_version int default null)
returns jsonb language plpgsql set search_path = '' as $$
declare
  cur hq.records;
  nxt hq.records;
  founder boolean := hq.is_founder(p_actor);
  k text;
begin
  perform hq.check_actor(p_actor);
  if jsonb_typeof(p) <> 'object' then raise exception 'record must be an object' using errcode = '22023'; end if;
  for k in select jsonb_object_keys(p) loop
    if k not in ('id', 'kind', 'title', 'body', 'area', 'topic', 'state', 'level', 'next_actor', 'owner_role',
                 'wcw_id', 'priority', 'due_on', 'source_url', 'external_ref', 'decision', 'meta') then
      raise exception 'unknown field %', k using errcode = '22023';
    end if;
  end loop;

  if p ? 'id' then
    select * into cur from hq.records where id = (p ->> 'id')::uuid for update;
  elsif p ? 'external_ref' then
    select * into cur from hq.records where external_ref = p ->> 'external_ref' for update;
  end if;

  if cur.id is null then
    if p ? 'decision' and p -> 'decision' ? 'choice' and jsonb_typeof(p -> 'decision' -> 'choice') <> 'null' and not founder then
      raise exception 'only the founder decides' using errcode = '42501';
    end if;
    insert into hq.records (id, kind, title, body, area, topic, state, level, next_actor, owner_role, wcw_id,
                            priority, due_on, source_url, external_ref, decision, meta, created_by)
    values (
      coalesce((p ->> 'id')::uuid, gen_random_uuid()),
      p ->> 'kind', p ->> 'title', coalesce(p ->> 'body', ''),
      coalesce(p ->> 'area', 'product'), p ->> 'topic',
      coalesce(p ->> 'state', 'new'),
      coalesce(p ->> 'level', case when p ->> 'kind' = 'decision' then 'L2' else 'L1' end),
      coalesce(p ->> 'next_actor', case when p ->> 'kind' = 'decision' then 'founder' else 'orchestrator' end),
      p ->> 'owner_role', p ->> 'wcw_id',
      coalesce((p ->> 'priority')::smallint, 2), (p ->> 'due_on')::date,
      p ->> 'source_url', p ->> 'external_ref',
      nullif(p -> 'decision', 'null'::jsonb), coalesce(nullif(p -> 'meta', 'null'::jsonb), '{}'), p_actor)
    returning * into nxt;
    if not founder and nxt.state = 'done' and hq.level_rank(nxt.level) >= 2 then
      raise exception 'only the founder can finish % work', nxt.level using errcode = '42501';
    end if;
    perform hq.log(nxt.id, p_actor, 'created', jsonb_build_object('kind', nxt.kind, 'state', nxt.state));
    return to_jsonb(nxt);
  end if;

  if p_expected_version is not null and p_expected_version <> cur.version then
    raise exception 'stale: record is at version %', cur.version using errcode = '40001';
  end if;
  -- GitHub mirrors issues and PRs. It never overrides what was set in HQ:
  -- it cannot change a decision or its state, cannot lower a level, and an
  -- L2/L3 item closed on GitHub waits in review for the founder.
  if p_actor = 'github' then
    p := p - 'decision';
    if cur.kind = 'decision' then p := p - 'state'; end if;
    if p ? 'level' and hq.level_rank(p ->> 'level') < hq.level_rank(cur.level) then p := p - 'level'; end if;
    if p ->> 'state' = 'done' and cur.state <> 'done'
       and hq.level_rank(coalesce(p ->> 'level', cur.level)) >= 2 then
      p := p || '{"state":"review","next_actor":"founder"}';
    end if;
  end if;
  if p ? 'kind' and p ->> 'kind' <> cur.kind then
    raise exception 'kind cannot change' using errcode = '22023';
  end if;
  if not founder then
    if p ? 'level' and hq.level_rank(p ->> 'level') < hq.level_rank(cur.level) then
      raise exception 'only the founder can lower a level' using errcode = '42501';
    end if;
    if p ? 'decision' and nullif(p -> 'decision', 'null'::jsonb) is distinct from cur.decision then
      raise exception 'only the founder changes a decision' using errcode = '42501';
    end if;
    if cur.kind = 'decision' and p ? 'state' and p ->> 'state' in ('done', 'dismissed') and p ->> 'state' <> cur.state then
      raise exception 'only the founder closes a decision' using errcode = '42501';
    end if;
  end if;

  update hq.records r set
    title = coalesce(p ->> 'title', r.title),
    body = case when p ? 'body' then coalesce(p ->> 'body', '') else r.body end,
    area = coalesce(p ->> 'area', r.area),
    topic = case when p ? 'topic' then p ->> 'topic' else r.topic end,
    state = coalesce(p ->> 'state', r.state),
    level = coalesce(p ->> 'level', r.level),
    next_actor = coalesce(p ->> 'next_actor', r.next_actor),
    owner_role = case when p ? 'owner_role' then p ->> 'owner_role' else r.owner_role end,
    wcw_id = case when p ? 'wcw_id' then p ->> 'wcw_id' else r.wcw_id end,
    priority = coalesce((p ->> 'priority')::smallint, r.priority),
    due_on = case when p ? 'due_on' then (p ->> 'due_on')::date else r.due_on end,
    source_url = case when p ? 'source_url' then p ->> 'source_url' else r.source_url end,
    external_ref = coalesce(p ->> 'external_ref', r.external_ref),
    decision = case when p ? 'decision' then nullif(p -> 'decision', 'null'::jsonb) else r.decision end,
    meta = case when jsonb_typeof(p -> 'meta') = 'object' then r.meta || (p -> 'meta') else r.meta end,
    version = r.version + 1,
    updated_at = now()
  where r.id = cur.id
  returning * into nxt;

  if not founder and nxt.state = 'done' and cur.state <> 'done' and hq.level_rank(nxt.level) >= 2 then
    raise exception 'only the founder can finish % work', nxt.level using errcode = '42501';
  end if;
  perform hq.log(nxt.id, p_actor, 'updated', jsonb_build_object('from', cur.state, 'to', nxt.state));
  if hq.is_open(cur.state) and not hq.is_open(nxt.state) then
    perform hq.release_blocked(nxt.id, p_actor);
  end if;
  return to_jsonb(nxt);
end $$;

-- The founder picks an option on a decision.
create function hq.decide(p_id uuid, p_choice int, p_note text, p_actor text, p_expected_version int default null)
returns jsonb language plpgsql set search_path = '' as $$
declare cur hq.records; nxt hq.records; released int;
begin
  perform hq.check_actor(p_actor);
  if not hq.is_founder(p_actor) then raise exception 'only the founder decides' using errcode = '42501'; end if;
  select * into cur from hq.records where id = p_id for update;
  if cur.id is null then raise exception 'not found' using errcode = 'P0002'; end if;
  if cur.kind <> 'decision' then raise exception 'not a decision' using errcode = '22023'; end if;
  if not hq.is_open(cur.state) then raise exception 'already decided' using errcode = '55000'; end if;
  if p_expected_version is not null and p_expected_version <> cur.version then
    raise exception 'stale: record is at version %', cur.version using errcode = '40001';
  end if;
  if p_choice is null or p_choice < 0 or p_choice >= jsonb_array_length(cur.decision -> 'options') then
    raise exception 'no such option' using errcode = '22023';
  end if;
  if length(coalesce(p_note, '')) > 2000 then raise exception 'note too long' using errcode = '22023'; end if;

  update hq.records set
    decision = decision || jsonb_build_object('choice', p_choice, 'note', p_note, 'decided_at', now(), 'decided_by', p_actor),
    state = 'done', next_actor = 'none', version = version + 1, updated_at = now()
  where id = p_id returning * into nxt;
  perform hq.log(p_id, p_actor, 'decided',
    jsonb_build_object('choice', p_choice, 'label', cur.decision -> 'options' -> p_choice ->> 'label'));
  released := hq.release_blocked(p_id, p_actor);
  return to_jsonb(nxt) || jsonb_build_object('released', released);
end $$;

create function hq.link(p_from uuid, p_to uuid, p_kind text, p_actor text)
returns void language plpgsql set search_path = '' as $$
begin
  perform hq.check_actor(p_actor);
  if p_kind = 'blocks' and exists (
    with recursive down(id) as (
      select p_to
      union
      select l.to_id from hq.links l join down d on l.from_id = d.id where l.kind = 'blocks'
    ) select 1 from down where id = p_from
  ) then
    raise exception 'this would make a blocking cycle' using errcode = '22023';
  end if;
  insert into hq.links (from_id, to_id, kind, created_by) values (p_from, p_to, p_kind, p_actor)
  on conflict do nothing;
  if p_kind = 'blocks' then
    update hq.records set state = 'blocked', version = version + 1, updated_at = now()
    where id = p_to and state in ('new', 'ready')
      and exists (select 1 from hq.records b where b.id = p_from and hq.is_open(b.state));
  end if;
  perform hq.log(p_to, p_actor, 'linked', jsonb_build_object('from', p_from, 'kind', p_kind));
end $$;

create function hq.unlink(p_from uuid, p_to uuid, p_kind text, p_actor text)
returns void language plpgsql set search_path = '' as $$
begin
  perform hq.check_actor(p_actor);
  delete from hq.links where from_id = p_from and to_id = p_to and kind = p_kind;
  if p_kind = 'blocks' then
    update hq.records t set state = 'ready', version = version + 1, updated_at = now()
    where t.id = p_to and t.state = 'blocked' and not exists (
      select 1 from hq.links l join hq.records b on b.id = l.from_id
      where l.to_id = t.id and l.kind = 'blocks' and hq.is_open(b.state));
  end if;
  perform hq.log(p_to, p_actor, 'unlinked', jsonb_build_object('from', p_from, 'kind', p_kind));
end $$;

create function hq.start_run(p_lane text, p_record uuid, p_url text, p_actor text)
returns jsonb language plpgsql set search_path = '' as $$
declare r hq.agent_runs;
begin
  perform hq.check_actor(p_actor);
  insert into hq.agent_runs (lane, record_id, url) values (p_lane, p_record, p_url) returning * into r;
  if p_record is not null then
    update hq.records set state = 'running', next_actor = p_lane, version = version + 1, updated_at = now()
    where id = p_record and state in ('new', 'ready');
  end if;
  perform hq.log(p_record, p_actor, 'run_started', jsonb_build_object('run', r.id, 'lane', p_lane));
  return to_jsonb(r);
end $$;

create function hq.finish_run(p_run uuid, p_status text, p_summary text, p_cost_cents int, p_actor text)
returns jsonb language plpgsql set search_path = '' as $$
declare r hq.agent_runs;
begin
  perform hq.check_actor(p_actor);
  if p_status not in ('succeeded', 'failed', 'cancelled') then raise exception 'bad status' using errcode = '22023'; end if;
  update hq.agent_runs set status = p_status, summary = coalesce(p_summary, ''), cost_cents = p_cost_cents, finished_at = now()
  where id = p_run and status = 'running' returning * into r;
  if r.id is null then raise exception 'run not found or already finished' using errcode = '55000'; end if;
  perform hq.log(r.record_id, p_actor, 'run_finished', jsonb_build_object('run', r.id, 'status', p_status));
  return to_jsonb(r);
end $$;

/* ------------------------------------------------------------------ reads */

-- Open records that block open work and are not blocked themselves, with how
-- many open records they hold up (directly or through a chain).
create view hq.root_blockers with (security_invoker = true) as
with recursive chain(root, id) as (
  select b.id, l.to_id from hq.records b
  join hq.links l on l.from_id = b.id and l.kind = 'blocks'
  where hq.is_open(b.state)
    and not exists (select 1 from hq.links u join hq.records ub on ub.id = u.from_id
                    where u.to_id = b.id and u.kind = 'blocks' and hq.is_open(ub.state))
  union
  select c.root, l.to_id from chain c join hq.links l on l.from_id = c.id and l.kind = 'blocks'
)
select c.root as id, count(distinct c.id) filter (where hq.is_open(t.state))::int as unblocks
from chain c join hq.records t on t.id = c.id
group by c.root;

-- Everything the Today screen needs, in one call.
create function hq.brief(p_since timestamptz default now() - interval '24 hours')
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'generated_at', now(),
    'counts', (select jsonb_build_object(
        'to_decide', count(*) filter (where kind = 'decision' and hq.is_open(state)),
        'blocked', count(*) filter (where state = 'blocked'),
        'ready', count(*) filter (where state = 'ready'),
        'running', count(*) filter (where state = 'running'),
        'review', count(*) filter (where state = 'review'),
        'open', count(*) filter (where hq.is_open(state)),
        'stale', count(*) filter (where hq.is_open(state) and updated_at < now() - interval '3 days'))
      from hq.records),
    'to_decide', coalesce((select jsonb_agg(to_jsonb(r) order by r.priority, r.due_on nulls last, r.created_at)
      from hq.records r where r.kind = 'decision' and hq.is_open(r.state)), '[]'),
    'root_blockers', coalesce((select jsonb_agg(to_jsonb(r) || jsonb_build_object('unblocks', b.unblocks)
        order by b.unblocks desc, r.priority)
      from hq.root_blockers b join hq.records r on r.id = b.id), '[]'),
    'since', jsonb_build_object(
      'from', p_since,
      'done', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'title', r.title, 'kind', r.kind, 'source_url', r.source_url)
          order by r.updated_at desc)
        from hq.records r where r.state = 'done' and r.updated_at >= p_since), '[]'),
      'runs', (select jsonb_build_object(
          'started', count(*), 'succeeded', count(*) filter (where status = 'succeeded'),
          'failed', count(*) filter (where status = 'failed'), 'cost_cents', coalesce(sum(cost_cents), 0))
        from hq.agent_runs where started_at >= p_since),
      'events', (select count(*) from hq.events where at >= p_since)),
    'signals', coalesce((select jsonb_agg(to_jsonb(r) order by r.priority, r.updated_at desc)
      from hq.records r where r.kind = 'signal' and hq.is_open(r.state)), '[]')
  )
$$;

-- Lists for the Work and Brain screens. Filters are optional; q searches
-- title, body and topic.
create function hq.list_records(p_kind text default null, p_state text default null, p_q text default null,
                                p_limit int default 100, p_offset int default 0)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(r) order by r.priority, r.updated_at desc), '[]')
  from (
    select * from hq.records
    where (p_kind is null or kind = p_kind)
      and (p_state is null or (p_state = 'open' and hq.is_open(state)) or state = p_state)
      and (p_q is null or title ilike '%' || p_q || '%' or body ilike '%' || p_q || '%' or topic ilike '%' || p_q || '%')
    order by priority, updated_at desc
    limit least(greatest(coalesce(p_limit, 100), 1), 500) offset greatest(coalesce(p_offset, 0), 0)
  ) r
$$;

-- One record with its links (both directions) and its last 50 events.
create function hq.get_record(p_id uuid) returns jsonb language sql stable set search_path = '' as $$
  select to_jsonb(r) || jsonb_build_object(
    'blocked_by', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'title', b.title, 'state', b.state))
      from hq.links l join hq.records b on b.id = l.from_id where l.to_id = r.id and l.kind = 'blocks'), '[]'),
    'blocks', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'state', t.state))
      from hq.links l join hq.records t on t.id = l.to_id where l.from_id = r.id and l.kind = 'blocks'), '[]'),
    'related', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'title', o.title, 'kind', l.kind))
      from hq.links l join hq.records o on o.id = case when l.from_id = r.id then l.to_id else l.from_id end
      where (l.from_id = r.id or l.to_id = r.id) and l.kind <> 'blocks'), '[]'),
    'events', coalesce((select jsonb_agg(to_jsonb(e) order by e.at desc)
      from (select * from hq.events where record_id = r.id order by at desc limit 50) e), '[]'))
  from hq.records r where r.id = p_id
$$;

-- Closes an open signal (e.g. a workflow that is green again). False if none.
create function hq.resolve_signal(p_ref text, p_actor text) returns boolean
language plpgsql set search_path = '' as $$
declare rid uuid;
begin
  perform hq.check_actor(p_actor);
  select id into rid from hq.records where external_ref = p_ref and kind = 'signal' and hq.is_open(state);
  if rid is null then return false; end if;
  perform hq.upsert_record(jsonb_build_object('id', rid, 'state', 'done', 'next_actor', 'none'), p_actor);
  return true;
end $$;

-- Full export, for backups and for HQ to load everything at once.
create function hq.export() returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'format', 'wcw-hq', 'version', 1, 'exported_at', now(),
    'records', coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at) from hq.records r), '[]'),
    'links', coalesce((select jsonb_agg(jsonb_build_object('from_id', from_id, 'to_id', to_id, 'kind', kind)) from hq.links), '[]'),
    'runs', coalesce((select jsonb_agg(to_jsonb(a) order by a.started_at) from hq.agent_runs a
                      where a.started_at > now() - interval '90 days'), '[]'))
$$;

-- Founder-only bulk load (the API checks the actor too). Idempotent: records
-- match on id, then external_ref; links are added once. Never deletes.
create function hq.import(p jsonb, p_actor text) returns jsonb
language plpgsql set search_path = '' as $$
declare r jsonb; l jsonb; n_rec int := 0; n_link int := 0;
begin
  perform hq.check_actor(p_actor);
  if not hq.is_founder(p_actor) then raise exception 'only the founder imports' using errcode = '42501'; end if;
  if p ->> 'format' is distinct from 'wcw-hq' then raise exception 'not a wcw-hq file' using errcode = '22023'; end if;
  for r in select * from jsonb_array_elements(coalesce(p -> 'records', '[]')) loop
    perform hq.upsert_record(r - 'version' - 'created_by' - 'created_at' - 'updated_at', p_actor);
    n_rec := n_rec + 1;
  end loop;
  for l in select * from jsonb_array_elements(coalesce(p -> 'links', '[]')) loop
    perform hq.link((l ->> 'from_id')::uuid, (l ->> 'to_id')::uuid, l ->> 'kind', p_actor);
    n_link := n_link + 1;
  end loop;
  perform hq.log(null, p_actor, 'imported', jsonb_build_object('records', n_rec, 'links', n_link));
  return jsonb_build_object('records', n_rec, 'links', n_link);
end $$;

-- Only the Edge Function (service_role) may call any of this.
revoke execute on all functions in schema hq from public, anon, authenticated;
grant execute on all functions in schema hq to service_role;
revoke all on hq.root_blockers from public, anon, authenticated;
grant select on hq.root_blockers to service_role;
