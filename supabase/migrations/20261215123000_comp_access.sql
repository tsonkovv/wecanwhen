-- WCW-081 (founder, 2026-12-15): full app access for named accounts, such as
-- the founders testing every feature. Not a trial and not a Stripe row:
-- private.comp_users lists user ids (added by hand in the SQL editor, never in
-- this repo), and every shared space such a user OWNS counts as Pro for as long
-- as the row has no revoked_at. Spaces they only joined are not affected.
--
-- Reversible: `update private.comp_users set revoked_at = now() where user_id = …`
-- turns it off at once; nothing else changes. Billing rows are untouched, so
-- Stripe sync and checkout never see these spaces as paid.
--
-- private.space_is_pro() gains the comp branch, so caps, the "space is full"
-- text, Pro notifications, task details, budgets and the app's Pro hints all
-- follow without further changes. Personal spaces stay non-Pro.

create table if not exists private.comp_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  reason text not null default 'founder testing',
  granted_at timestamptz not null default now(),
  revoked_at timestamptz
);
alter table private.comp_users enable row level security;
revoke all on private.comp_users from public, anon, authenticated;

create or replace function private.space_is_comp(p_space uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.spaces s
    join private.comp_users c on c.user_id = s.owner_id and c.revoked_at is null
    where s.id = p_space and s.kind <> 'personal'
  );
$$;
revoke execute on function private.space_is_comp(uuid) from public, anon, authenticated;

-- Latest definition: 20261213191000_billing.sql. Change: comp branch.
create or replace function private.space_is_pro(p_space uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from private.space_subscriptions s
    where s.space_id = p_space and private.subscription_entitles(s)
  ) or private.space_is_comp(p_space);
$$;
revoke execute on function private.space_is_pro(uuid) from public, anon;
