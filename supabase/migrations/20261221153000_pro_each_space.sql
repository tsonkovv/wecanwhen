-- WCW-200 M2 b / WCW-D120 (accepted by Plamen 2026-12-20, issue 370, Emilov's
-- part): Pro can be bought for each shared space a person runs, at the same
-- price, with no new price or plan. Before this the server refused a second
-- paid space with "You already pay for Pro in another space", so someone with a
-- couple space and a family space could put Pro on only one of them.
--
-- Same function as 20261219162218_gift_pro.sql with the "one sponsored Pro
-- space per person" check removed. Still refused: not a member, not owner or
-- admin, personal space, archived space, and a space that already has Pro (a
-- live subscription, a lifetime pass or a gift). Each space keeps its own
-- Stripe subscription; the webhook and space_billing_status were already per
-- space and need no change. Existing payers are not affected.
create or replace function public.billing_checkout_eligibility(p_space uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); sp public.spaces; r public.member_role;
begin
  if uid is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  select m.role into r from public.space_members m where m.space_id = p_space and m.user_id = uid;
  if r is null then raise exception 'Not allowed' using errcode = '42501'; end if; -- don't reveal the space exists
  if r not in ('owner', 'admin') then
    raise exception 'Only the owner or an admin of this space can upgrade it' using errcode = '42501';
  end if;
  select * into sp from public.spaces where id = p_space;
  if sp.kind = 'personal' then raise exception 'Pro is for shared spaces; your personal space stays free' using errcode = 'P0001'; end if;
  if sp.archived_at is not null then raise exception 'This space is archived' using errcode = 'P0001'; end if;
  if exists (select 1 from private.space_subscriptions s
             where s.space_id = p_space and s.status not in ('canceled', 'incomplete_expired', 'incomplete'))
     or private.space_has_lifetime(p_space) or private.space_has_gift(p_space) then
    raise exception 'This space already has Pro' using errcode = 'P0001';
  end if;
  return jsonb_build_object('user_id', uid, 'space_id', sp.id, 'space_name', sp.name);
end $$;
revoke execute on function public.billing_checkout_eligibility(uuid) from public, anon;
grant execute on function public.billing_checkout_eligibility(uuid) to authenticated;
