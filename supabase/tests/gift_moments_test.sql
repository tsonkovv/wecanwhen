-- WCW-194 / WCW-D114 (queue item 7 step 2): gifted-Pro notes counted (shown,
-- dismissed), gift_ended opens the Pro page and counts, unknown steps still
-- refused, founder view private.gift_funnel counts bought / redeemed / expired /
-- refunded / week-4 retained. Same conventions as pro_triggers_test.sql.
-- Fictional users and fictional Stripe ids only.
begin;
set constraints all immediate;
create temp table results (n serial, test text, ok boolean) on commit drop;
grant all on results to authenticated, anon;
grant usage, select on sequence results_n_seq to authenticated, anon;

insert into auth.users (id, aud, role, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a9', 'authenticated', 'authenticated', 'ana9@test.invalid', '{"display_name":"Ana"}');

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

update private.pro_experiment set enabled = true, trial_share_pct = 100;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a9');
create temp table ids as select public.create_space('Home', 'household', array['Ben']) as home;
grant all on ids to authenticated;

select public.count_pro_step('trial', 'moment_gift_ending_shown');
select public.count_pro_step('trial', 'moment_gift_ending_dismissed');
select public.count_pro_step('trial', 'moment_gift_ended_shown');
select public.count_pro_step('trial', 'moment_gift_ended_dismissed');
select public.count_pro_step('trial', 'moment_kept_shown');
select pg_temp.fails('unknown gift step is refused', $q$select public.count_pro_step('trial', 'moment_gift_evil_shown')$q$);
select public.count_checkout_opened((select home from ids), 'gift_ended');
select public.count_checkout_opened((select home from ids), 'kept');
select pg_temp.fails('gift_ending does not link to checkout', $q$select public.count_checkout_opened((select home from ids), 'gift_ending')$q$);
reset role;

select pg_temp.check('founder view: gift_ending = 1 view, 1 dismiss',
  (select paywall_view = 1 and dismiss = 1 from private.pro_triggers where trigger = 'gift_ending'));
select pg_temp.check('founder view: gift_ended = 1 view, 1 dismiss, 1 checkout',
  (select paywall_view = 1 and dismiss = 1 and checkout_opened = 1 from private.pro_triggers where trigger = 'gift_ended'));
select pg_temp.check('older triggers still count', (select paywall_view = 1 from private.pro_triggers where trigger = 'kept'));

-- Five fictional gifts: unused; redeemed and still on 40 days later; expired year gift;
-- refunded after use; redeemed 3 days ago (too new for week 4).
insert into private.billing_customers (user_id, stripe_customer_id)
  select '00000000-0000-0000-0000-0000000000a9', 'cus_test_gift9'
  where not exists (select 1 from private.billing_customers where user_id = '00000000-0000-0000-0000-0000000000a9');
insert into private.pro_gifts (stripe_checkout_session_id, stripe_payment_intent_id, buyer_id, stripe_customer_id, kind, price_lookup_key,
  currency, amount_minor, paid_at, code, space_id, redeemed_by, redeemed_at, pro_until, revoked_at, revoke_reason) values
  ('cs_t1', 'pi_t1', '00000000-0000-0000-0000-0000000000a9', 'cus_test_gift9', 'year', 'wcw_gift_year_eur', 'EUR', 3999, now() - interval '2 days', 'AAAAAAAAAAA2', null, null, null, null, null, null),
  ('cs_t2', 'pi_t2', '00000000-0000-0000-0000-0000000000a9', 'cus_test_gift9', 'year', 'wcw_gift_year_eur', 'EUR', 3999, now() - interval '50 days', 'AAAAAAAAAAA3', null, null, now() - interval '40 days', now() + interval '325 days', null, null),
  ('cs_t3', 'pi_t3', '00000000-0000-0000-0000-0000000000a9', 'cus_test_gift9', 'year', 'wcw_gift_year_eur', 'EUR', 3999, now() - interval '400 days', 'AAAAAAAAAAA4', null, null, now() - interval '370 days', now() - interval '5 days', null, null),
  ('cs_t4', 'pi_t4', '00000000-0000-0000-0000-0000000000a9', 'cus_test_gift9', 'year', 'wcw_gift_year_eur', 'EUR', 3999, now() - interval '60 days', 'AAAAAAAAAAA5', null, null, now() - interval '59 days', now() + interval '306 days', now() - interval '55 days', 'refund:re_t4'),
  ('cs_t5', 'pi_t5', '00000000-0000-0000-0000-0000000000a9', 'cus_test_gift9', 'lifetime', 'wcw_pro_lifetime_eur', 'EUR', 14900, now() - interval '4 days', 'AAAAAAAAAAA6', null, null, now() - interval '3 days', null, null, null);

select pg_temp.check('gift_funnel: 5 bought', (select sum(bought) = 5 from private.gift_funnel));
select pg_temp.check('gift_funnel: 4 redeemed', (select sum(redeemed) = 4 from private.gift_funnel));
select pg_temp.check('gift_funnel: 1 expired (the ended year gift, not the refunded one)', (select sum(expired) = 1 from private.gift_funnel));
select pg_temp.check('gift_funnel: 1 refunded', (select sum(refunded) = 1 from private.gift_funnel));
select pg_temp.check('gift_funnel: 2 still Pro 28 days after use', (select sum(redeemed_w4_retained) = 2 from private.gift_funnel));

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a9');
select pg_temp.fails('the gift view is unreadable from the API', $q$select * from private.gift_funnel$q$);
reset role;

do $$ begin
  raise exception 'ALL PASSED (% checks): %', (select count(*) from results),
    (select string_agg(n || '. ' || test, ' | ' order by n) from results);
end $$;
