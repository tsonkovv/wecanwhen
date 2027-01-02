-- WCW-227 / WCW-D140: put a cost on a line of the budget, and set amounts to stay under each month
-- (Plamen, 2026-12-24: "add to different categories spending during month", "adding spend goals").
-- Additive only. The rules that already say who may change a cost or a budget (members of the space,
-- never in an archived one) cover both columns, save_expense and save_cost stay as they are, so
-- installed versions keep working, and export_my_data reads whole rows, so it has both.

-- The line someone picked: a preset's word ("groceries"), the id of a line of their own, or "other"
-- for none of them. Null: the app reads it from the title, as before.
alter table public.expenses
  add column category text
  check (char_length(category) between 1 and 64);

-- Goals live on the budget's row, like its lines: read with it, changed by whoever changes it.
-- Shape: [{ "id": text, "line"?: text, "capMinor": int }], at most 12; no line = the whole month.
alter table public.space_budgets
  add column goals jsonb not null default '[]'::jsonb
  check (jsonb_typeof(goals) = 'array' and jsonb_array_length(goals) <= 12 and pg_column_size(goals) <= 4096);
