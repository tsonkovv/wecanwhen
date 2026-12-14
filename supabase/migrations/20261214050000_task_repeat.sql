-- WCW-031: repeating household tasks ("bins every Tuesday"), optionally taking turns.
-- Expand-only: one nullable column, no data change. Plain tasks leave it null.
-- Shape (src/lib/domain/repeat.ts):
--   {"every": "day"|"week"|"month", "interval": 1..52, "start": "YYYY-MM-DD", "rotate": [space_member uuid, ...]}
-- Ticking a repeating task off moves the same row to its next due date and owner,
-- so no extra rows, policies or triggers are needed: the existing tasks RLS applies.
-- NOT APPLIED to the EU project: the founder applies it (CLAUDE.md, founder authority).
-- Until then the app uploads repeating tasks as plain ones (src/lib/cloud/sync.ts).

alter table public.tasks add column if not exists repeat jsonb;

alter table public.tasks add constraint tasks_repeat_shape check (
  repeat is null or (
    jsonb_typeof(repeat) = 'object'
    and repeat->>'every' in ('day', 'week', 'month')
    and jsonb_typeof(repeat->'interval') = 'number'
    and (repeat->>'interval')::numeric between 1 and 52
    and (repeat->>'start') ~ '^\d{4}-\d{2}-\d{2}$'
    and (not repeat ? 'rotate' or jsonb_typeof(repeat->'rotate') in ('array', 'null'))
    and pg_column_size(repeat) <= 2048
  )
);

comment on column public.tasks.repeat is 'Repeat rule for chores (WCW-031); null = one-off task.';
