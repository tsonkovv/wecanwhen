-- WCW-163 / WCW-D99: the Pro status line in space_billing_status. Every member
-- sees the kind, the payer's name in the space and the renew/end date; only the
-- payer sees the price. Same conventions as rls_test.sql: one transaction that
-- always aborts, ends with "ALL PASSED (n checks)" or "FAILED: <name>". Fictional users only.
begin;
set constraints all immediate;
create temp table results (n serial, test text, ok boolean) on commit drop;
grant all on results to authenticated, anon;
grant usage, select on sequence results_n_seq to authenticated, anon;

insert into auth.users (id, aud, role, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000001a6', 'authenticated', 'authenticated', 'ana.line@test.invalid', '{"display_name":"Ana"}'),
  ('00000000-0000-0000-0000-0000000001b6', 'authenticated', 'authenticated', 'ben.line@test.invalid', '{"display_name":"Ben"}');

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
create or replace function pg_temp.line_as(u uuid) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform pg_temp.act_as(u);
  select public.space_billing_status((select home from ids)) into r;
  reset role;
  return r;
end $$;

-- Ana owns Home with Ben (account, plain member)
select pg_temp.act_as('00000000-0000-0000-0000-0000000001a6');
create temp table ids as select public.create_space('Home', 'household', array['Ben']) as home, null::text as tok;
grant all on ids to authenticated;
update ids set tok = public.create_invitation(home, (select id from public.space_members m where m.space_id = home and m.display_name = 'Ben'));
select pg_temp.act_as('00000000-0000-0000-0000-0000000001b6');
select public.claim_invitation((select tok from ids));
reset role;
update private.pro_experiment set enabled = false;

-- ---------------------------------------------------------------- Free
select pg_temp.check('free space: no line',
  pg_temp.line_as('00000000-0000-0000-0000-0000000001b6')->'line' = 'null'::jsonb);

-- ---------------------------------------------------------------- trial
insert into private.space_trials (space_id, started_by, ends_at)
  select home, '00000000-0000-0000-0000-0000000001a6', now() + interval '3 days' from ids;
select pg_temp.check('trial: kind and end date, no payer',
  (select l->>'kind' = 'trial' and (l->>'ends_at')::timestamptz > now() and l->'payer' = 'null'::jsonb
     and not (l->>'renews')::boolean
   from (select pg_temp.line_as('00000000-0000-0000-0000-0000000001b6')->'line' l) x));

-- ---------------------------------------------------------------- subscription
insert into private.space_subscriptions (stripe_subscription_id, space_id, sponsor_id, stripe_customer_id, price_lookup_key,
  billing_interval, currency, unit_amount_minor, status, current_period_end, stripe_created_at, synced_at)
  select 'sub_line', home, '00000000-0000-0000-0000-0000000001a6', 'cus_line', 'wcw_pro_monthly_eur', 'month', 'EUR', 499,
    'active', now() + interval '20 days', now(), now() from ids;
select pg_temp.check('subscription: a member sees who pays and that it renews',
  (select l->>'kind' = 'subscription' and l->>'payer' = 'Ana' and (l->>'renews')::boolean
     and not (l->>'you_pay')::boolean and (l->>'ends_at')::timestamptz > now() + interval '19 days'
   from (select pg_temp.line_as('00000000-0000-0000-0000-0000000001b6')->'line' l) x));
-- By value: the digits alone can also stand in the end date or in an id.
select pg_temp.check('subscription: a member never sees the price',
  (select r->'subscription' = 'null'::jsonb and not jsonb_path_exists(r, '$.** ? (@ == 499)')
   from (select pg_temp.line_as('00000000-0000-0000-0000-0000000001b6') r) x));
select pg_temp.check('subscription: the payer sees it is theirs and the price',
  (select (r->'line'->>'you_pay')::boolean and (r->'subscription'->>'unit_amount_minor')::int = 499
   from (select pg_temp.line_as('00000000-0000-0000-0000-0000000001a6') r) x));

update private.space_subscriptions set cancel_at_period_end = true where stripe_subscription_id = 'sub_line';
select pg_temp.check('cancelled at period end: still Pro, does not renew',
  (select l->>'kind' = 'subscription' and not (l->>'renews')::boolean
   from (select pg_temp.line_as('00000000-0000-0000-0000-0000000001b6')->'line' l) x));

update public.space_members set display_name = 'Mum' where user_id = '00000000-0000-0000-0000-0000000001a6'
  and space_id = (select home from ids);
select pg_temp.check('payer is named as the space knows them',
  pg_temp.line_as('00000000-0000-0000-0000-0000000001b6')->'line'->>'payer' = 'Mum');

update private.space_subscriptions set status = 'canceled' where stripe_subscription_id = 'sub_line';

-- ---------------------------------------------------------------- lifetime beats the rest
insert into private.space_lifetime_passes (stripe_checkout_session_id, stripe_payment_intent_id, space_id, sponsor_id,
  stripe_customer_id, price_lookup_key, currency, amount_minor, paid_at)
  select 'cs_line', 'pi_line', home, '00000000-0000-0000-0000-0000000001a6', 'cus_line', 'wcw_pro_lifetime_eur', 'EUR', 9900, now()
  from ids;
select pg_temp.check('lifetime: kind and payer, no end date',
  (select l->>'kind' = 'lifetime' and l->>'payer' = 'Mum' and l->'ends_at' = 'null'::jsonb
   from (select pg_temp.line_as('00000000-0000-0000-0000-0000000001b6')->'line' l) x));
update private.space_lifetime_passes set revoked_at = now() where stripe_checkout_session_id = 'cs_line';

-- ---------------------------------------------------------------- comp
delete from private.space_trials;
insert into private.comp_users (user_id) values ('00000000-0000-0000-0000-0000000001a6');
select pg_temp.check('comp: kind comp, nobody named',
  (select l->>'kind' = 'comp' and l->'payer' = 'null'::jsonb
   from (select pg_temp.line_as('00000000-0000-0000-0000-0000000001b6')->'line' l) x));

do $$ begin
  raise exception 'ALL PASSED (% checks): %', (select count(*) from results),
    (select string_agg(n || '. ' || test, ' | ' order by n) from results);
end $$;
