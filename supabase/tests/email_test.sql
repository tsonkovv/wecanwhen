-- WCW-125 / WCW-D87: user emails. Off by default; once on, only people and
-- purchases from that moment get emails; one email per person and thing, ever;
-- unconfirmed sign-ups get nothing; nobody but service_role reaches the queue;
-- deleting an account removes its rows. Same conventions as push_test.sql.
-- Fictional users only.
begin;
set constraints all immediate;
create temp table results (n serial, test text, ok boolean) on commit drop;
grant all on results to authenticated, anon, service_role;
grant usage, select on sequence results_n_seq to authenticated, anon, service_role;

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
create or replace function pg_temp.q(k text) returns int language sql as $$
  select count(*)::int from private.email_log where kind = k;
$$;

-- Old: signed up before the switch. Ana, Ben: after. Cy: asked for a code, never typed it.
insert into auth.users (id, aud, role, email, raw_user_meta_data, email_confirmed_at, created_at) values
  ('00000000-0000-0000-0000-0000000000e0', 'authenticated', 'authenticated', 'old@test.invalid', '{"display_name":"Old"}', now() - interval '5 days', now() - interval '5 days');

select pg_temp.check('off by default: nothing is queued', private.email_scan() = 0 and (select count(*) from private.email_log) = 0);
update private.email_settings set enabled = true;
select pg_temp.check('switching on stamps the time', (select enabled_at is not null from private.email_settings));
-- The switch went on a minute ago, so rows created "now" are after it.
update private.email_settings set enabled_at = now() - interval '1 minute';

insert into auth.users (id, aud, role, email, raw_user_meta_data, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000000e1', 'authenticated', 'authenticated', 'ana@test.invalid', '{"display_name":"Ana"}', now()),
  ('00000000-0000-0000-0000-0000000000e2', 'authenticated', 'authenticated', 'ben@test.invalid', '{"display_name":"Ben"}', now()),
  ('00000000-0000-0000-0000-0000000000e3', 'authenticated', 'authenticated', 'cy@test.invalid', '{"display_name":"Cy"}', null);

select private.email_scan();
select pg_temp.check('welcome goes to new confirmed accounts only', pg_temp.q('welcome') = 2
  and not exists (select 1 from private.email_log where user_id in ('00000000-0000-0000-0000-0000000000e0', '00000000-0000-0000-0000-0000000000e3')));
select private.email_scan();
select pg_temp.check('a second scan does not queue again', pg_temp.q('welcome') = 2);

-- Ana's space: a trial ending in 2 days. Ben's space: bought Pro.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e1');
create temp table ids as select public.create_space('Flat', 'household', array[]::text[]) as flat, null::uuid as trip;
grant all on ids to authenticated;
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e2');
update ids set trip = public.create_space('Trip', 'friends', array[]::text[]);
reset role;
insert into private.space_trials (space_id, started_by, started_at, ends_at)
  select flat, '00000000-0000-0000-0000-0000000000e1', now() - interval '5 days', now() + interval '2 days' from ids;
insert into private.space_subscriptions (stripe_subscription_id, space_id, sponsor_id, stripe_customer_id, price_lookup_key,
  billing_interval, currency, unit_amount_minor, status, stripe_created_at, synced_at)
  select 'sub_emailtrip', trip, '00000000-0000-0000-0000-0000000000e2', 'cus_emailtrip', 'wcw_pro_monthly_eur', 'month', 'EUR', 499, 'active', now(), now() from ids;
select private.email_scan();
select pg_temp.check('trial ending is queued for the person who started it', pg_temp.q('trial_ending') = 1
  and exists (select 1 from private.email_log where kind = 'trial_ending' and user_id = '00000000-0000-0000-0000-0000000000e1'));
select pg_temp.check('pro on is queued for the buyer', pg_temp.q('pro_on') = 1
  and exists (select 1 from private.email_log where kind = 'pro_on' and user_id = '00000000-0000-0000-0000-0000000000e2' and ref = 'sub_emailtrip'));

-- Nobody but service_role reaches it.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e1');
select pg_temp.fails('people cannot read the queue', 'select count(*) from private.email_log');
select pg_temp.fails('people cannot claim emails', 'select * from private.email_due(10)');
select pg_temp.fails('people cannot read the cron secret', $q$select private.email_secret('email_cron_secret')$q$);
reset role;

-- The sender claims, renders, finishes.
set local role service_role;
create temp table due as select * from private.email_due(100);
reset role;
select pg_temp.check('claimed rows carry address, name and space', (select count(*) from due) = 4
  and (select email from due where kind = 'trial_ending') = 'ana@test.invalid'
  and (select space_name from due where kind = 'pro_on') = 'Trip'
  and (select ends_at is not null from due where kind = 'trial_ending')
  and (select not lifetime from due where kind = 'pro_on'));
select pg_temp.check('claimed rows are not handed out twice', (select count(*) from private.email_due(100)) = 0);
select private.email_finish(id, true, false, null) from due where kind = 'welcome';
select private.email_finish(id, false, true, 'Hostinger 429') from due where kind = 'trial_ending';
select private.email_finish(id, false, false, 'Hostinger 422') from due where kind = 'pro_on';
select pg_temp.check('outcomes: sent, back in the queue, failed',
  (select count(*) from private.email_log where status = 'sent' and sent_at is not null) = 2
  and (select status from private.email_log where kind = 'trial_ending') = 'queued'
  and (select status from private.email_log where kind = 'pro_on') = 'failed');

-- Someone buys Pro for Flat before the retry: the trial email is dropped.
insert into private.space_subscriptions (stripe_subscription_id, space_id, sponsor_id, stripe_customer_id, price_lookup_key,
  billing_interval, currency, unit_amount_minor, status, stripe_created_at, synced_at)
  select 'sub_emailflat', flat, '00000000-0000-0000-0000-0000000000e1', 'cus_emailflat', 'wcw_pro_monthly_eur', 'month', 'EUR', 499, 'active', now(), now() from ids;
select pg_temp.check('a trial email is not handed out once the space has Pro',
  not exists (select 1 from private.email_due(100) where kind = 'trial_ending'));
select pg_temp.check('and it is marked skipped', (select status from private.email_log where kind = 'trial_ending') = 'skipped');

-- Switching off stops new rows.
update private.email_settings set enabled = false;
insert into auth.users (id, aud, role, email, raw_user_meta_data, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000000e4', 'authenticated', 'authenticated', 'dee@test.invalid', '{}', now());
select pg_temp.check('off again: nothing new is queued', private.email_scan() = 0
  and not exists (select 1 from private.email_log where user_id = '00000000-0000-0000-0000-0000000000e4'));

insert into private.email_log (user_id, kind) values ('00000000-0000-0000-0000-0000000000e4', 'welcome');
delete from auth.users where id = '00000000-0000-0000-0000-0000000000e4';
select pg_temp.check('deleting the account removes its email rows',
  not exists (select 1 from private.email_log where user_id = '00000000-0000-0000-0000-0000000000e4'));

do $$ begin
  raise exception 'ALL PASSED (% checks): %', (select count(*) from results),
    (select string_agg(n || '. ' || test, ' | ' order by n) from results);
end $$;
