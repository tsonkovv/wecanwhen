-- WCW-212 / WCW-D127: WeCanEat (beta, behind NEXT_PUBLIC_WECANEAT). Planned dinners and a space's
-- own meals. Same rules as other shared content: only the people in the space read or change them,
-- nothing new in archived spaces, rows stay in their space, gone with the space. Additive only.
-- Energy is a guess about a dish (per portion), never a record about a person.
create table public.meals (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  -- The plan and the cost it goes with. Plain ids: either can be deleted on its own, the app copes.
  event_id uuid,
  expense_id uuid,
  meal_date date not null,
  title text not null check (char_length(title) between 1 and 120),
  source text check (char_length(source) <= 60),
  portions jsonb not null default '[]' check (jsonb_typeof(portions) = 'array' and pg_column_size(portions) < 8000),
  ingredients jsonb not null default '[]' check (jsonb_typeof(ingredients) = 'array' and pg_column_size(ingredients) < 16000),
  listed numeric(6, 1) not null default 0 check (listed >= 0),
  cooks jsonb check (jsonb_typeof(cooks) = 'array' and pg_column_size(cooks) < 4000),
  cooked_at timestamptz,
  kcal integer check (kcal between 1 and 5000),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index meals_space_idx on public.meals (space_id);
create index meals_created_by_idx on public.meals (created_by);
alter table public.meals enable row level security;

create table public.meal_templates (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  ingredients jsonb not null default '[]' check (jsonb_typeof(ingredients) = 'array' and pg_column_size(ingredients) < 16000),
  serves smallint not null default 2 check (serves between 1 and 20),
  method text check (char_length(method) <= 2000),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index meal_templates_space_idx on public.meal_templates (space_id);
create index meal_templates_created_by_idx on public.meal_templates (created_by);
alter table public.meal_templates enable row level security;

do $$
declare t text;
begin
  foreach t in array array['meals', 'meal_templates'] loop
    execute format('revoke all on public.%I from anon', t);
    execute format('create policy "members read" on public.%I for select to authenticated using (private.is_member(space_id))', t);
    execute format('create policy "members add" on public.%I for insert to authenticated with check (private.is_member(space_id))', t);
    execute format('create policy "members edit" on public.%I for update to authenticated using (private.is_member(space_id)) with check (private.is_member(space_id))', t);
    execute format('create policy "members delete" on public.%I for delete to authenticated using (private.is_member(space_id))', t);
    execute format('create policy "archived spaces: no new content" on public.%I as restrictive for insert to authenticated with check (private.space_writable(space_id))', t);
    execute format('create policy "archived spaces: no edits" on public.%I as restrictive for update to authenticated using (private.space_writable(space_id)) with check (private.space_writable(space_id))', t);
    execute format('create trigger %I_updated_at before update on public.%I for each row execute function private.set_updated_at()', t, t);
    execute format('create trigger %I_created_by before insert or update on public.%I for each row execute function private.stamp_created_by()', t, t);
    execute format('create trigger %I_pin_space before update of space_id on public.%I for each row execute function private.pin_space_id()', t, t);
    if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
       and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- The account export (WCW-013) includes meals. Same definition as 20261215191500_list_activity.sql
-- plus the meals and meal_templates keys.
create or replace function public.export_my_data()
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  return jsonb_build_object(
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
    'list_activity', (select coalesce(jsonb_agg(to_jsonb(x) order by x.at), '[]') from public.list_activity x),
    'meals', (select coalesce(jsonb_agg(to_jsonb(x) order by x.meal_date), '[]') from public.meals x),
    'meal_templates', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.meal_templates x)
  );
end $$;
revoke execute on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;
