-- Why somebody asks for another time (WCW-260, Wave 1 slice 2 "Low-battery day").
--
-- "Alex has a low battery today": one fixed word on a question that offers a plan another time, and only when whoever asks
-- leaves that ticked. Never words of their own, and never part of an alert (push_on_ask names the plan and who asks).
-- Like the rest of a question it is read by the members of the space, goes with it when it is taken back, and is in the
-- export (export_my_data takes the whole row).
--
-- Additive: one nullable column with a check. No rows change. Older app versions neither read nor send it.
-- Rollback: alter table public.asks drop column reason;
alter table public.asks add column reason text
  constraint asks_reason_check check (reason is null or (reason = 'low_battery' and starts_at is not null));
