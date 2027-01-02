-- WCW-036 backend hardening regression tests (20261214100000_harden_rls.sql).
-- Same conventions as rls_test.sql: one transaction that always aborts, ends
-- with "ALL PASSED (n checks)" or "FAILED: <name>". Fictional users only.
-- Concurrency (seat race, deletion vs. join) is covered in harden.test.ts.
begin;
set constraints all immediate;
create temp table results (n serial, test text, ok boolean) on commit drop;
grant all on results to authenticated, anon;
grant usage, select on sequence results_n_seq to authenticated, anon;

insert into auth.users (id, aud, role, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a6', 'authenticated', 'authenticated', 'ana@test.invalid', '{"display_name":"Ana"}'),
  ('00000000-0000-0000-0000-0000000000b6', 'authenticated', 'authenticated', 'ben@test.invalid', '{"display_name":"Ben"}'),
  ('00000000-0000-0000-0000-0000000000c6', 'authenticated', 'authenticated', 'cy@test.invalid',  '{"display_name":"Cy"}'),
  ('00000000-0000-0000-0000-0000000000d6', 'authenticated', 'authenticated', 'dee@test.invalid', '{"display_name":"Dee"}'),
  ('00000000-0000-0000-0000-0000000000e6', 'authenticated', 'authenticated', 'eve@test.invalid', '{"display_name":"Eve"}');

create or replace function pg_temp.act_as(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create or replace function pg_temp.check(name text, cond boolean) returns void language plpgsql as $$
begin
  insert into results (test, ok) values (name, cond);
  if not cond then raise exception 'FAILED: %', name; end if;
end $$;
create or replace function pg_temp.fails(name text, stmt text) returns void language plpgsql as $$
declare ok boolean := false;
begin
  begin execute stmt; exception when others then ok := true; end;
  perform pg_temp.check(name, ok);
end $$;
create or replace function pg_temp.fails_with(name text, stmt text, msg text) returns void language plpgsql as $$
declare ok boolean := false;
begin
  begin execute stmt; exception when others then ok := sqlerrm = msg; end;
  perform pg_temp.check(name, ok);
end $$;
-- does this session hold the seat lock of a space?
create or replace function pg_temp.holds_seat_lock(s uuid) returns boolean language sql as $$
  select exists (select 1 from pg_locks l
    where l.locktype = 'advisory' and l.pid = pg_backend_pid() and l.granted and l.objsubid = 1
      and ((l.classid::bigint << 32) | l.objid::bigint) = hashtextextended('wcw-seats:' || s::text, 0));
$$;
create or replace function pg_temp.member(s uuid, nm text) returns uuid language sql as $$
  select id from public.space_members where space_id = s and display_name = nm;
$$;

-- Ana owns Home (Sam, Noor, Lee are named people without accounts; Pro) and Trip.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');
create temp table ids as select public.create_space('Home', 'household', array['Sam', 'Noor', 'Lee']) as home,
  public.create_space('Trip', 'travel') as trip, null::uuid as ana_m, null::uuid as ben_m, null::text as tok;
grant all on ids to authenticated, anon;
-- Home has 5 people with Ben, more than a Free space holds (WCW-D71), so it is Pro here.
reset role;
insert into private.space_subscriptions (stripe_subscription_id, space_id, sponsor_id, stripe_customer_id, price_lookup_key,
  billing_interval, currency, unit_amount_minor, status, stripe_created_at, synced_at)
select 'sub_hardenhome', home, '00000000-0000-0000-0000-0000000000a6', 'cus_hardenhome', 'wcw_pro_monthly_eur', 'month', 'EUR', 499, 'active', now(), now() from ids;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');
update ids set tok = public.create_invitation(home);
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b6');
select public.claim_invitation((select tok from ids));
reset role;
update ids set ana_m = (select id from public.space_members where space_id = ids.home and user_id = '00000000-0000-0000-0000-0000000000a6'),
               ben_m = (select id from public.space_members where space_id = ids.home and user_id = '00000000-0000-0000-0000-0000000000b6');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');
update public.space_members set role = 'admin' where id = (select ben_m from ids);

-- ---------------------------------------------------------------- 1. owner takeover via detach + claim
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b6');
select pg_temp.fails('an admin cannot detach the owner''s account',
  format('update public.space_members set user_id = null where id = %L', (select ana_m from ids)));
select pg_temp.fails('nobody can detach their own account by update (leave instead)',
  format('update public.space_members set user_id = null where id = %L', (select ben_m from ids)));
select pg_temp.fails('an admin cannot invite onto the owner''s row',
  format('select public.create_invitation(%L, %L)', (select home from ids), (select ana_m from ids)));
reset role;
select pg_temp.check('the owner row keeps its account and role',
  (select user_id = '00000000-0000-0000-0000-0000000000a6' and role = 'owner' from public.space_members where id = (select ana_m from ids)));

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');
update public.space_members set role = 'admin' where id = pg_temp.member((select home from ids), 'Sam');
select pg_temp.fails('a named-person invite must target a plain member',
  format('select public.create_invitation(%L, %L)', (select home from ids), pg_temp.member((select home from ids), 'Sam')));
create temp table noor_tok as select public.create_invitation((select home from ids), pg_temp.member((select home from ids), 'Noor')) as tok;
grant all on noor_tok to authenticated;
update public.space_members set role = 'admin' where id = pg_temp.member((select home from ids), 'Noor');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c6');
select pg_temp.fails('claiming only attaches an account to a plain member row',
  'select public.claim_invitation((select tok from noor_tok))');
reset role;
select pg_temp.check('...so Noor stays without an account',
  (select user_id is null from public.space_members where id = pg_temp.member((select home from ids), 'Noor')));

-- the legitimate paths still work: claim a plain named person, then the account is deleted
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');
update ids set tok = public.create_invitation(home, pg_temp.member(home, 'Lee'));
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c6');
select public.claim_invitation((select tok from ids));
reset role;
select pg_temp.check('an invite claim still attaches an account to a named person',
  (select user_id = '00000000-0000-0000-0000-0000000000c6' from public.space_members where id = pg_temp.member((select home from ids), 'Lee')));
delete from auth.users where id = '00000000-0000-0000-0000-0000000000c6';
select pg_temp.check('deleting an account still detaches it from other spaces (ON DELETE SET NULL)',
  (select user_id is null from public.space_members where id = pg_temp.member((select home from ids), 'Lee')));

-- ---------------------------------------------------------------- 2. invitations: revoke only
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');
update ids set tok = public.create_invitation(home);
reset role;
create temp table inv as select id from public.invitations where token_hash = extensions.digest((select tok from ids), 'sha256');
grant all on inv to authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b6');
select pg_temp.fails('an admin cannot extend an invitation',
  $q$update public.invitations set expires_at = now() + interval '5 years' where id = (select id from inv)$q$);
select pg_temp.fails('an admin cannot retarget an invitation to a person',
  format('update public.invitations set member_id = %L where id = (select id from inv)', pg_temp.member((select home from ids), 'Sam')));
select pg_temp.fails('an admin cannot replace an invitation token',
  $q$update public.invitations set token_hash = extensions.digest('known', 'sha256') where id = (select id from inv)$q$);
select pg_temp.fails('an admin cannot mark an invitation claimed',
  $q$update public.invitations set claimed_at = now() where id = (select id from inv)$q$);
update public.invitations set revoked_at = now() where id = (select id from inv);
select pg_temp.check('an admin can still revoke an invitation',
  (select revoked_at is not null from public.invitations where id = (select id from inv)));
select pg_temp.fails('a revoked invitation cannot be revived',
  $q$update public.invitations set revoked_at = null where id = (select id from inv)$q$);

-- ---------------------------------------------------------------- 3. rows stay in their space
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');
insert into public.notes (space_id, body) select home, 'Bins on Tuesday' from ids;
insert into public.tasks (space_id, title) select home, 'Water plants' from ids;
insert into public.shopping_items (space_id, title) select home, 'Oat milk' from ids;
select pg_temp.fails('a note cannot move to another space', 'update public.notes set space_id = (select trip from ids)');
select pg_temp.fails('a task cannot move to another space', 'update public.tasks set space_id = (select trip from ids)');
select pg_temp.fails('a shopping item cannot move to another space', 'update public.shopping_items set space_id = (select trip from ids)');
update public.notes set space_id = space_id, body = 'Bins on Wednesday';
select pg_temp.check('updates that keep space_id (upserts) still work',
  (select body from public.notes where space_id = (select home from ids)) = 'Bins on Wednesday');
reset role;
select pg_temp.check('every content table with space_id has the pin trigger',
  (select count(distinct c.relname) from pg_trigger t join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and t.tgfoid = to_regprocedure('private.pin_space_id()'))
  = (select count(*) from information_schema.columns
      where table_schema = 'public' and column_name = 'space_id' and table_name <> 'space_members'));

-- ---------------------------------------------------------------- 4. archived spaces take no joins
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');
update ids set tok = public.create_invitation(trip);
update public.spaces set archived_at = now() where id = (select trip from ids);
select pg_temp.fails('no new invites in an archived space', 'select public.create_invitation((select trip from ids))');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d6');
select pg_temp.fails('an archived space cannot be joined with an existing link', 'select public.claim_invitation((select tok from ids))');
reset role;
select pg_temp.check('...so Dee is not in it',
  not exists (select 1 from public.space_members where space_id = (select trip from ids) and user_id = '00000000-0000-0000-0000-0000000000d6'));

-- ---------------------------------------------------------------- 5. seat counting runs under a per-space lock
-- Spaces set up with triggers off, so no earlier statement took their lock.
set local session_replication_role = replica;
insert into public.spaces (id, name, kind, owner_id) values
  ('00000000-0000-0000-0000-00000000f601', 'Lab', 'friends', '00000000-0000-0000-0000-0000000000e6'),
  ('00000000-0000-0000-0000-00000000f602', 'Band', 'friends', '00000000-0000-0000-0000-0000000000e6'),
  ('00000000-0000-0000-0000-00000000f603', 'Club', 'friends', '00000000-0000-0000-0000-0000000000e6');
insert into public.space_members (space_id, user_id, display_name, role) values
  ('00000000-0000-0000-0000-00000000f601', '00000000-0000-0000-0000-0000000000e6', 'Eve', 'owner'),
  ('00000000-0000-0000-0000-00000000f602', '00000000-0000-0000-0000-0000000000e6', 'Eve', 'owner'),
  ('00000000-0000-0000-0000-00000000f603', '00000000-0000-0000-0000-0000000000e6', 'Eve', 'owner');
insert into public.space_members (id, space_id, display_name) values
  ('00000000-0000-0000-0000-00000000f6a2', '00000000-0000-0000-0000-00000000f602', 'Zed');
insert into public.invitations (space_id, member_id, token_hash, created_by) values
  ('00000000-0000-0000-0000-00000000f602', '00000000-0000-0000-0000-00000000f6a2',
   extensions.digest('fictional-band-token', 'sha256'), '00000000-0000-0000-0000-0000000000e6');
set local session_replication_role = origin;
select pg_temp.check('no seat locks held before the seat checks',
  not pg_temp.holds_seat_lock('00000000-0000-0000-0000-00000000f601')
  and not pg_temp.holds_seat_lock('00000000-0000-0000-0000-00000000f602')
  and not pg_temp.holds_seat_lock('00000000-0000-0000-0000-00000000f603'));
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e6');
select public.create_invitation('00000000-0000-0000-0000-00000000f601');
select pg_temp.check('create_invitation counts seats under the space''s seat lock',
  pg_temp.holds_seat_lock('00000000-0000-0000-0000-00000000f601'));
insert into public.space_members (space_id, display_name) values ('00000000-0000-0000-0000-00000000f603', 'Kai');
select pg_temp.check('adding a person counts seats under the space''s seat lock',
  pg_temp.holds_seat_lock('00000000-0000-0000-0000-00000000f603'));
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d6');
select public.claim_invitation('fictional-band-token');
select pg_temp.check('claim_invitation holds the space''s seat lock',
  pg_temp.holds_seat_lock('00000000-0000-0000-0000-00000000f602'));
reset role;

-- ---------------------------------------------------------------- 7. covering indexes
select pg_temp.check('poll_options(space_id) and expense_shares(space_id) are indexed',
  exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'poll_options_space_idx')
  and exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'expense_shares_space_idx'));

-- ---------------------------------------------------------------- 8. anon gets nothing by default
create table public.zz_probe (x int);
alter table public.zz_probe enable row level security;
create function public.zz_probe_fn() returns int language sql as 'select 1';
select pg_temp.check('new tables are not granted to anon',
  not has_table_privilege('anon', 'public.zz_probe', 'select')
  and not has_table_privilege('anon', 'public.zz_probe', 'insert'));
-- PUBLIC keeps its built-in EXECUTE (migrations revoke it per function), but
-- the explicit default grant to anon is gone.
select pg_temp.check('new functions are no longer granted to anon by default',
  not exists (select 1 from pg_proc p, aclexplode(p.proacl) a
              where p.oid = 'public.zz_probe_fn()'::regprocedure and a.grantee = 'anon'::regrole));
revoke execute on function public.zz_probe_fn() from public;
select pg_temp.check('...so revoking from public is enough to close a new function to anon',
  not has_function_privilege('anon', 'public.zz_probe_fn()', 'execute'));
select pg_temp.check('anon can still count Together steps (explicit grant)',
  has_function_privilege('anon', 'public.count_together_step(text)', 'execute'));
set local role anon;
select public.count_together_step('link_opened');
reset role;
select pg_temp.check('...and the count lands',
  exists (select 1 from public.together_counts where step = 'link_opened' and n >= 1));

-- ---------------------------------------------------------------- 9. deletion while paying for Pro
insert into private.space_subscriptions (stripe_subscription_id, space_id, sponsor_id, stripe_customer_id,
  price_lookup_key, billing_interval, currency, unit_amount_minor, status, stripe_created_at, synced_at)
values ('sub_fictional_wcw036', '00000000-0000-0000-0000-00000000f601', '00000000-0000-0000-0000-0000000000e6',
  'cus_fictional_wcw036', 'wcw_pro_monthly_eur', 'month', 'EUR', 500, 'active', now(), now());
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e6');
select pg_temp.fails_with('a sponsor with a live subscription is told to cancel Pro first',
  'select public.delete_my_account()', 'Cancel Pro in Manage billing before deleting your account');
reset role;
select pg_temp.check('...and the account is still there',
  exists (select 1 from auth.users where id = '00000000-0000-0000-0000-0000000000e6'));
update private.space_subscriptions set status = 'past_due' where stripe_subscription_id = 'sub_fictional_wcw036';
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e6');
select pg_temp.fails_with('past_due still counts as paying',
  'select public.delete_my_account()', 'Cancel Pro in Manage billing before deleting your account');
reset role;
update private.space_subscriptions set status = 'canceled' where stripe_subscription_id = 'sub_fictional_wcw036';
-- Dee joined Band above; hand nothing over, so remove her first to let Eve delete
delete from public.space_members where user_id = '00000000-0000-0000-0000-0000000000d6' and space_id = '00000000-0000-0000-0000-00000000f602';
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e6');
select public.delete_my_account();
reset role;
select pg_temp.check('after canceling, the account can be deleted',
  not exists (select 1 from auth.users where id = '00000000-0000-0000-0000-0000000000e6'));

do $$ begin
  raise exception 'ALL PASSED (% checks): %', (select count(*) from results),
    (select string_agg(n || '. ' || test, ' | ' order by n) from results);
end $$;
