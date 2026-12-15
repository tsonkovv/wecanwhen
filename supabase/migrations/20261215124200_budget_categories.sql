-- WCW-082 / WCW-D79: the monthly budget split into lines (rent, bills, groceries…),
-- each with its own planned amount. A list on the budget row: it is edited as one
-- thing by whoever changes the budget, and read with it. Additive only.
-- Shape: [{ "id": text, "name": text, "plannedMinor": int, "preset"?: text }], at most 12.
alter table public.space_budgets
  add column categories jsonb not null default '[]'::jsonb
  check (jsonb_typeof(categories) = 'array' and jsonb_array_length(categories) <= 12 and pg_column_size(categories) <= 4096);
