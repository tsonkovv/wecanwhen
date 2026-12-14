-- WCW-037: Founder HQ backend rules. Fictional data only. Same conventions as
-- rls_test.sql: one transaction that always aborts, ends with
-- "ALL PASSED (n checks)" or "FAILED: <name>".
begin;
create temp table results (n serial, test text, ok boolean) on commit drop;
grant all on results to authenticated, anon, service_role;
grant usage, select on sequence results_n_seq to authenticated, anon, service_role;

create or replace function pg_temp.check(name text, cond boolean) returns void language plpgsql as $$
begin
  insert into results (test, ok) values (name, cond);
  if not cond then raise exception 'FAILED: %', name; end if;
end $$;
create or replace function pg_temp.fails(name text, stmt text, code text default null) returns void language plpgsql as $$
declare ok boolean := false; got text;
begin
  begin execute stmt; exception when others then ok := true; got := sqlstate; end;
  perform pg_temp.check(name || coalesce(' [' || got || ']', ''), ok and (code is null or got = code));
end $$;

-- 1. Nobody but service_role gets in.
set local role anon;
select pg_temp.fails('anon cannot read records', 'select * from hq.records');
select pg_temp.fails('anon cannot call brief', 'select hq.brief()');
reset role;
set local role authenticated;
select pg_temp.fails('a signed-in app user cannot read records', 'select * from hq.records');
select pg_temp.fails('a signed-in app user cannot write records', $q$select hq.upsert_record('{"kind":"task","title":"x"}', 'founder')$q$);
select pg_temp.fails('a signed-in app user cannot read the event log', 'select * from hq.events');
reset role;

set local role service_role;
select pg_temp.fails('unknown actors are refused', $q$select hq.upsert_record('{"kind":"task","title":"x"}', 'mallory')$q$, '42501');
select pg_temp.fails('unknown fields are refused', $q$select hq.upsert_record('{"kind":"task","title":"x","owner":"x"}', 'founder')$q$, '22023');
select pg_temp.fails('a decision needs 2 to 4 options', $q$select hq.upsert_record('{"kind":"decision","title":"x","decision":{"options":[{"label":"Yes"}]}}', 'agent:orchestrator')$q$);

-- 2. A decision that blocks two tasks; one task also blocked by another task.
create temp table ids (k text primary key, id uuid) on commit drop;
grant all on ids to service_role;
insert into ids select 'dec', (hq.upsert_record($j${"kind":"decision","title":"Late payments and trials","topic":"Pricing & payments","owner_role":"CFO","decision":{"options":[{"label":"Approve","consequence":"7 days grace"},{"label":"Reject","consequence":"No grace"}],"recommended":0},"meta":{"hq_card":"to-decide"}}$j$, 'agent:orchestrator') ->> 'id')::uuid;
insert into ids select 'repo', (hq.upsert_record('{"kind":"task","title":"Review the original app","next_actor":"founder","level":"L3","wcw_id":"WCW-001"}', 'founder') ->> 'id')::uuid;
insert into ids select 'move', (hq.upsert_record('{"kind":"task","title":"Test the data move","wcw_id":"WCW-003"}', 'agent:orchestrator') ->> 'id')::uuid;
insert into ids select 'keep', (hq.upsert_record('{"kind":"task","title":"Keep household features"}', 'agent:orchestrator') ->> 'id')::uuid;
insert into ids select 'grace', (hq.upsert_record('{"kind":"task","title":"Build grace period","level":"L2"}', 'agent:orchestrator') ->> 'id')::uuid;

select pg_temp.check('decisions default to L2 and wait for the founder',
  (select level = 'L2' and next_actor = 'founder' and state = 'new' from hq.records where id = (select id from ids where k='dec')));
select pg_temp.check('unmodelled HQ fields are kept in meta',
  (select meta ->> 'hq_card' = 'to-decide' from hq.records where id = (select id from ids where k='dec')));

select hq.link((select id from ids where k='repo'), (select id from ids where k='move'), 'blocks', 'agent:orchestrator');
select hq.link((select id from ids where k='repo'), (select id from ids where k='keep'), 'blocks', 'agent:orchestrator');
select hq.link((select id from ids where k='move'), (select id from ids where k='keep'), 'blocks', 'agent:orchestrator');
select hq.link((select id from ids where k='dec'), (select id from ids where k='grace'), 'blocks', 'agent:orchestrator');
select pg_temp.check('linking a blocker marks the work blocked',
  (select count(*) from hq.records where state = 'blocked') = 3);
select pg_temp.fails('a blocking cycle is refused',
  format('select hq.link(%L, %L, %L, %L)', (select id from ids where k='keep'), (select id from ids where k='repo'), 'blocks', 'founder'), '22023');
select pg_temp.fails('a record cannot block itself',
  format('select hq.link(%L, %L, %L, %L)', (select id from ids where k='keep'), (select id from ids where k='keep'), 'blocks', 'founder'));

select pg_temp.check('one root blocker that holds up two items, not three red rows',
  (select count(*) = 2 from hq.root_blockers)
  and (select unblocks from hq.root_blockers where id = (select id from ids where k='repo')) = 2);
select pg_temp.check('brief counts one decision to make',
  (hq.brief() -> 'counts' ->> 'to_decide')::int = 1
  and jsonb_array_length(hq.brief() -> 'to_decide') = 1);
select pg_temp.check('brief lists the biggest root blocker first',
  hq.brief() -> 'root_blockers' -> 0 ->> 'title' = 'Review the original app');

-- 3. Authority.
select pg_temp.fails('an agent cannot decide',
  format('select hq.decide(%L, 0, null, %L)', (select id from ids where k='dec'), 'agent:orchestrator'), '42501');
select pg_temp.fails('an agent cannot change the options',
  format($f$select hq.upsert_record(jsonb_build_object('id', %L::text, 'decision', '{"options":[{"label":"A"},{"label":"B"}]}'::jsonb), 'agent:build')$f$, (select id from ids where k='dec')), '42501');
select pg_temp.fails('an agent cannot close a decision by state',
  format($f$select hq.upsert_record(jsonb_build_object('id', %L::text, 'state', 'done'), 'agent:build')$f$, (select id from ids where k='dec')), '42501');
select pg_temp.fails('an agent cannot create an already decided decision',
  $q$select hq.upsert_record('{"kind":"decision","title":"x","decision":{"options":[{"label":"A"},{"label":"B"}],"choice":0}}', 'agent:grow')$q$, '42501');
select pg_temp.fails('an agent cannot lower a level',
  format($f$select hq.upsert_record(jsonb_build_object('id', %L::text, 'level', 'L1'), 'agent:build')$f$, (select id from ids where k='grace')), '42501');
select pg_temp.fails('an agent cannot finish L2 work',
  format($f$select hq.upsert_record(jsonb_build_object('id', %L::text, 'state', 'done'), 'agent:build')$f$, (select id from ids where k='grace')), '42501');
select pg_temp.fails('an agent cannot create L2 work as done',
  $q$select hq.upsert_record('{"kind":"task","title":"x","level":"L2","state":"done"}', 'agent:build')$q$, '42501');
select pg_temp.fails('a stale write is refused, not overwritten',
  format($f$select hq.upsert_record(jsonb_build_object('id', %L::text, 'title', 'y'), 'founder', 99)$f$, (select id from ids where k='move')), '40001');
select pg_temp.fails('an option that does not exist is refused',
  format('select hq.decide(%L, 5, null, %L)', (select id from ids where k='dec'), 'founder'), '22023');

-- 4. Approving starts the work it was blocking.
select pg_temp.check('deciding reports how many items it released',
  (hq.decide((select id from ids where k='dec'), 0, 'Go', 'founder') ->> 'released')::int = 1);
select pg_temp.check('the task the decision blocked is now ready',
  (select state from hq.records where id = (select id from ids where k='grace')) = 'ready');
select pg_temp.check('the decision records the choice and who made it',
  (select decision ->> 'choice' = '0' and decision ->> 'decided_by' = 'founder' and state = 'done'
   from hq.records where id = (select id from ids where k='dec')));
select pg_temp.fails('a decision cannot be decided twice',
  format('select hq.decide(%L, 1, null, %L)', (select id from ids where k='dec'), 'founder'), '55000');

-- Finishing a root blocker releases only work with no other open blocker.
select hq.upsert_record(jsonb_build_object('id', (select id from ids where k='repo')::text, 'state', 'done'), 'founder');
select pg_temp.check('a chain releases one step at a time',
  (select state from hq.records where id = (select id from ids where k='move')) = 'ready'
  and (select state from hq.records where id = (select id from ids where k='keep')) = 'blocked');

-- 5. Agent runs.
select pg_temp.check('a run starts as running',
  (hq.start_run('build', (select id from ids where k='move'), 'https://github.com/example/pull/1', 'agent:build') ->> 'status') = 'running');
select pg_temp.check('starting a run marks the task running',
  (select state from hq.records where id = (select id from ids where k='move')) = 'running');
select hq.finish_run((select id from hq.agent_runs limit 1), 'succeeded', 'PR opened', 120, 'agent:build');
select pg_temp.fails('a run cannot finish twice',
  format('select hq.finish_run(%L, %L, null, null, %L)', (select id from hq.agent_runs limit 1), 'failed', 'agent:build'), '55000');
select pg_temp.check('brief counts runs and cost since yesterday',
  (hq.brief() -> 'since' -> 'runs' ->> 'succeeded')::int = 1 and (hq.brief() -> 'since' -> 'runs' ->> 'cost_cents')::int = 120);

-- 6. Export → import round trip is idempotent.
create temp table snap (j jsonb) on commit drop;
grant all on snap to service_role;
insert into snap select hq.export();
select pg_temp.fails('an agent cannot import', $q$select hq.import((select j from snap), 'agent:build')$q$, '42501');
select hq.import((select j from snap), 'founder');
select pg_temp.check('importing the same export twice adds nothing',
  (select count(*) from hq.records) = jsonb_array_length((select j -> 'records' from snap))
  and (select count(*) from hq.links) = jsonb_array_length((select j -> 'links' from snap)));
select pg_temp.check('every change is in the event log',
  (select count(*) from hq.events where type = 'decided') = 1 and (select count(*) from hq.events where type = 'unblocked') >= 2);

-- 7. GitHub mirrors but never overrides HQ.
select hq.upsert_record('{"kind":"task","title":"Ship billing","level":"L2","external_ref":"github:issue:example/app#7"}', 'github');
select hq.upsert_record('{"external_ref":"github:issue:example/app#7","level":"L1","state":"done"}', 'github');
select pg_temp.check('an L2 issue closed on GitHub waits in review for the founder',
  (select state = 'review' and next_actor = 'founder' and level = 'L2' from hq.records where external_ref = 'github:issue:example/app#7'));
select hq.upsert_record('{"kind":"decision","title":"Name the Pro plan","external_ref":"github:issue:example/app#8","decision":{"options":[{"label":"Approve"},{"label":"Reject"}]}}', 'github');
select hq.upsert_record('{"external_ref":"github:issue:example/app#8","state":"done","decision":{"options":[{"label":"A"},{"label":"B"}],"choice":1}}', 'github');
select pg_temp.check('GitHub cannot close or change a decision',
  (select state = 'new' and decision -> 'choice' is null and decision -> 'options' -> 0 ->> 'label' = 'Approve'
   from hq.records where external_ref = 'github:issue:example/app#8'));
select hq.upsert_record('{"kind":"signal","title":"CI failed on main","external_ref":"github:workflow:example/app:CI","state":"ready"}', 'github');
select pg_temp.check('a green run resolves its open signal', hq.resolve_signal('github:workflow:example/app:CI', 'github'));
select pg_temp.check('resolving again finds nothing open', not hq.resolve_signal('github:workflow:example/app:CI', 'github'));
select pg_temp.check('list filters open signals and searches',
  jsonb_array_length(hq.list_records('signal', 'open')) = 0
  and jsonb_array_length(hq.list_records(null, null, 'billing')) = 1);
select pg_temp.check('a record comes with its blockers and history',
  (select jsonb_array_length(hq.get_record(id) -> 'events') > 0 and jsonb_array_length(hq.get_record(id) -> 'blocked_by') = 2
   from hq.records where title = 'Keep household features'));
reset role;

do $$ begin
  raise exception 'ALL PASSED (% checks): %', (select count(*) from results),
    (select string_agg(n || '. ' || test, ' | ' order by n) from results);
end $$;
