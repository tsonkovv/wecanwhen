-- WCW-060 / WCW-D68: paywall vs trial experiment. Off by default; sticky
-- per-space variant; one no-card trial per shared space, owner/admin only;
-- trial ends without touching data; counts are aggregate and unreadable from
-- the API. Same conventions as rls_test.sql: one transaction that always
-- aborts, ends with "ALL PASSED (n checks)" or "FAILED: <name>". Fictional users only.
begin;
set constraints all immediate;
create temp table results (n serial, test text, ok boolean) on commit drop;
grant all on results to authenticated, anon;
grant usage, select on sequence results_n_seq to authenticated, anon;

insert into auth.users (id, aud, role, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a6', 'authenticated', 'authenticated', 'ana@test.invalid', '{"display_name":"Ana"}'),
  ('00000000-0000-0000-0000-0000000000b6', 'authenticated', 'authenticated', 'ben@test.invalid', '{"display_name":"Ben"}');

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

-- Ana owns Home with Ben (account, plain member); Ana also has her personal space
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');
create temp table ids as select public.create_space('Home', 'household', array['Ben']) as home,
  null::uuid as flat, null::uuid as personal, null::text as tok;
grant all on ids to authenticated;
update ids set tok = public.create_invitation(home, (select id from public.space_members m where m.space_id = home and m.display_name = 'Ben'));
reset role;
update ids set personal = (select id from public.spaces where owner_id = '00000000-0000-0000-0000-0000000000a6' and kind = 'personal');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b6');
select public.claim_invitation((select tok from ids));
reset role;

-- ---------------------------------------------------------------- launch default, then off
-- WCW-D73: at launch every shared space gets the trial arm (was off, 50/50).
select pg_temp.check('launch default: on, 100 % trial, 7-day trial',
  (select enabled and trial_days = 7 and trial_share_pct = 100 from private.pro_experiment));
update private.pro_experiment set enabled = false, trial_share_pct = 50;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');
select pg_temp.check('while off, state says disabled and assigns nothing',
  (select (s->>'enabled')::boolean = false and s->>'variant' is null and (s->>'can_start_trial')::boolean = false
   from (select public.pro_experiment_state(home) s from ids) x));
select pg_temp.fails('while off, a trial cannot start', $q$select public.start_space_trial((select home from ids))$q$);
select public.count_pro_step('paywall', 'paywall_shown');
reset role;
select pg_temp.check('while off, nothing is assigned or counted',
  not exists (select 1 from private.space_pro_variant) and not exists (select 1 from public.pro_counts));

-- ---------------------------------------------------------------- on, everything to trial
update private.pro_experiment set enabled = true, trial_share_pct = 100, switched_on_at = now();

select pg_temp.act_as('00000000-0000-0000-0000-0000000000b6');
select pg_temp.check('a plain member does not trigger assignment',
  (select s->>'variant' is null from (select public.pro_experiment_state(home) s from ids) x));
reset role;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');
select pg_temp.check('owner gets the trial variant and may start it',
  (select s->>'variant' = 'trial' and (s->>'can_start_trial')::boolean from (select public.pro_experiment_state(home) s from ids) x));
select pg_temp.check('personal space is never assigned',
  (select s->>'variant' is null from (select public.pro_experiment_state(personal) s from ids) x));
select pg_temp.fails('personal space cannot start a trial', $q$select public.start_space_trial((select personal from ids))$q$);
reset role;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000b6');
select pg_temp.check('member sees the same variant but cannot start',
  (select s->>'variant' = 'trial' and not (s->>'can_start_trial')::boolean from (select public.pro_experiment_state(home) s from ids) x));
select pg_temp.fails('a plain member cannot start the trial', $q$select public.start_space_trial((select home from ids))$q$);
select pg_temp.fails('a member cannot read assignments', $q$select * from private.space_pro_variant$q$);
select pg_temp.fails('a member cannot write trials directly',
  $q$insert into private.space_trials (space_id, ends_at) values ((select home from ids), now() + interval '1 year')$q$);
reset role;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');
select pg_temp.check('owner starts the trial: 7 days, active',
  (select (s->'trial'->>'active')::boolean and not (s->>'can_start_trial')::boolean
     and (s->'trial'->>'ends_at')::timestamptz - (s->'trial'->>'started_at')::timestamptz = interval '7 days'
   from (select public.start_space_trial(home) s from ids) x));
select pg_temp.fails('a second trial for the same space is refused', $q$select public.start_space_trial((select home from ids))$q$);
select pg_temp.fails('a client cannot count trial_started itself', $q$select public.count_pro_step('trial', 'trial_started')$q$);
select pg_temp.fails('unknown step is refused', $q$select public.count_pro_step('trial', 'evil')$q$);
select pg_temp.fails('unknown variant is refused', $q$select public.count_pro_step('both', 'paywall_shown')$q$);
select public.count_pro_step('trial', 'trial_offer_shown');
select public.count_pro_step('trial', 'trial_offer_shown');
select pg_temp.fails('a member cannot read the counts', $q$select * from public.pro_counts$q$);
reset role;

select pg_temp.check('trial is active on the server and counted once',
  private.space_trial_active((select home from ids))
  and (select n from public.pro_counts where variant = 'trial' and step = 'trial_started') = 1
  and (select n from public.pro_counts where variant = 'trial' and step = 'trial_offer_shown') = 2);
select pg_temp.check('paid Pro check is untouched by the trial', not private.space_is_pro((select home from ids)));
select pg_temp.check('a running trial counts as Pro: entitled, room for 8, Pro notifications (WCW-065)',
  private.space_entitled((select home from ids)) and private.member_cap((select home from ids)) = 8
  and private.user_has_pro('00000000-0000-0000-0000-0000000000b6'));
select pg_temp.check('a trial does not stop the space counting toward the 2 Free spaces',
  private.active_owned_count('00000000-0000-0000-0000-0000000000a6') = 1);

-- ---------------------------------------------------------------- sticky + paywall
update private.pro_experiment set trial_share_pct = 0;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');
update ids set flat = public.create_space('Flat', 'friends', array[]::text[]);
select pg_temp.check('variant is sticky after the split changes',
  (select s->>'variant' = 'trial' from (select public.pro_experiment_state(home) s from ids) x));
select pg_temp.check('new space with 0% trial share gets the paywall',
  (select s->>'variant' = 'paywall' and not (s->>'can_start_trial')::boolean from (select public.pro_experiment_state(flat) s from ids) x));
select pg_temp.fails('paywall space cannot start a trial', $q$select public.start_space_trial((select flat from ids))$q$);
insert into public.notes (space_id, body) select home, 'Made during the trial' from ids;
reset role;

-- ---------------------------------------------------------------- trial ends, switch off
update private.pro_experiment set enabled = false;
select pg_temp.check('switching off does not cut a running trial', private.space_trial_active((select home from ids)));
update private.space_trials set started_at = now() - interval '8 days', ends_at = now() - interval '1 day';
select pg_temp.check('ended trial is no longer active', not private.space_trial_active((select home from ids)));
select pg_temp.check('after the trial the Free size is back (people already in stay)',
  not private.space_entitled((select home from ids)) and private.member_cap((select home from ids)) = 4);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');
select pg_temp.check('ended trial: state shows it ended, data made during it stays',
  (select not (s->'trial'->>'active')::boolean from (select public.pro_experiment_state(home) s from ids) x)
  and (select count(*) from public.notes where body = 'Made during the trial') = 1);
reset role;

set local role anon;
select pg_temp.fails('anon cannot read state', $q$select public.pro_experiment_state((select home from ids))$q$);
select pg_temp.fails('anon cannot count', $q$select public.count_pro_step('paywall', 'paywall_shown')$q$);
reset role;

select pg_temp.check('founder report runs and splits by variant',
  (select count(*) from private.pro_experiment_report) = 2
  and (select trials_started from private.pro_experiment_report where variant = 'trial') = 1);
select pg_temp.check('funnel view runs', (select count(*) from private.pro_funnel) >= 1);

-- deleting the space removes its assignment and trial
delete from public.spaces where id = (select home from ids);
select pg_temp.check('space delete removes assignment and trial',
  not exists (select 1 from private.space_pro_variant where space_id = (select home from ids))
  and not exists (select 1 from private.space_trials where space_id = (select home from ids)));

do $$ begin
  raise exception 'ALL PASSED (% checks): %', (select count(*) from results),
    (select string_agg(n || '. ' || test, ' | ' order by n) from results);
end $$;
