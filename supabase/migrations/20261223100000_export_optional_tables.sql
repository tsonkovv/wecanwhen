-- WCW-217: the account export copes with a database that doesn't have every table yet. Beta tables
-- (meals, WCW-212) reach the live project later than the code, and a plain reference to a missing
-- table would break "download my data" for everyone. Each such table is added only when it exists.
-- Whoever applies 20261222121200_meals.sql to a project after this one runs this file again: that
-- file carries an older copy of the function.
create or replace function public.export_my_data()
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare v jsonb;
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  v := jsonb_build_object(
    'format', 'wecanwhen-export', 'version', 1, 'exported_at', now(),
    'account', (select to_jsonb(a) from private.my_account() a),
    'profile', (select to_jsonb(p) from public.profiles p where p.id = auth.uid()),
    'spaces', (select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at), '[]') from public.spaces x),
    'space_members', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.space_members x),
    'availability', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.availability x),
    'events', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.events x),
    'tasks', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.tasks x),
    'shopping_items', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.shopping_items x),
    'notes', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.notes x),
    'polls', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.polls x),
    'poll_options', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.poll_options x),
    'poll_votes', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.poll_votes x),
    'expenses', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.expenses x),
    'expense_shares', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.expense_shares x),
    'settlements', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.settlements x),
    'event_responses', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.event_responses x),
    'space_budgets', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.space_budgets x),
    'list_activity', (select coalesce(jsonb_agg(to_jsonb(x) order by x.at), '[]') from public.list_activity x)
  );
  if to_regclass('public.expense_thanks') is not null then
    v := v || jsonb_build_object('expense_thanks', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.expense_thanks x));
  end if;
  if to_regclass('public.meals') is not null then
    v := v || jsonb_build_object('meals', (select coalesce(jsonb_agg(to_jsonb(x) order by x.meal_date), '[]') from public.meals x));
  end if;
  if to_regclass('public.meal_templates') is not null then
    v := v || jsonb_build_object('meal_templates', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.meal_templates x));
  end if;
  return v;
end $$;
revoke execute on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;
