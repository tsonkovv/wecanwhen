-- WCW-102, second step (Plamen 2026-12-15: same "who did what" for to-dos and
-- chores; "and who is the author and afterward edits"). Additive only.
--  * tasks: who ticked it (or did the last turn of a chore, which stays open) and
--    who last changed it, stamped from the signed-in account like groceries.
--    Who added it is the existing created_by.
--  * list_activity: to-do lines ('tasks', done / undone) and the old name on a
--    rename (`was`), so the history can say "Ana changed Milk to Oat milk".
-- Only-me to-dos never get a line: the app never writes one.

alter table public.tasks
  add column if not exists done_by uuid references public.space_members (id) on delete set null,
  add column if not exists done_at timestamptz,
  add column if not exists edited_by uuid references public.space_members (id) on delete set null,
  add column if not exists edited_at timestamptz;
create index if not exists tasks_done_by_idx on public.tasks (done_by);
create index if not exists tasks_edited_by_idx on public.tasks (edited_by);

-- Devices send done_at / edited_at only.
--  * a tick, or a newer done_at (a chore's turn done: it stays open and moves on),
--    names the caller as the one who did it;
--  * an un-tick clears it; an Undo back to an older turn keeps that turn's time but
--    not a name (the database can't know who did it then, so it names nobody);
--  * moving to the next turn (day, person) comes with the turn and is not a change;
--    anything else the person can set is.
create or replace function private.stamp_task_who() returns trigger
language plpgsql set search_path = '' as $$
declare me uuid := private.my_member(new.space_id);
declare finished boolean;
declare turn boolean;
begin
  if tg_op = 'INSERT' then
    if new.done or new.done_at is not null then new.done_by := me; new.done_at := private.device_time(new.done_at);
    else new.done_by := null; new.done_at := null; end if;
    new.edited_by := null; new.edited_at := null;
    return new;
  end if;
  finished := (new.done and not old.done) or (new.done_at is not null and (old.done_at is null or new.done_at > old.done_at));
  turn := finished or new.done_at is distinct from old.done_at or new.done is distinct from old.done;
  if finished then
    new.done_by := me; new.done_at := private.device_time(new.done_at);
  elsif new.done_at is null or (not new.done and old.done and new.done_at is not distinct from old.done_at) then
    new.done_by := null; new.done_at := null;
  elsif new.done_at < old.done_at then
    new.done_by := null; new.done_at := greatest(new.done_at, now() - interval '30 days');
  else
    new.done_by := old.done_by; new.done_at := old.done_at;
  end if;
  if (new.title, new.kind, new.due_time, new.minutes, new.place, new.note, new.is_private, new.repeat)
       is distinct from (old.title, old.kind, old.due_time, old.minutes, old.place, old.note, old.is_private, old.repeat)
     or (not turn and (new.due_on, new.assignee_id) is distinct from (old.due_on, old.assignee_id)) then
    new.edited_by := me; new.edited_at := private.device_time(new.edited_at);
  else
    new.edited_by := old.edited_by; new.edited_at := old.edited_at;
  end if;
  return new;
end $$;
revoke execute on function private.stamp_task_who() from public, anon, authenticated;
create trigger tasks_who before insert or update on public.tasks
  for each row execute function private.stamp_task_who();

-- The history takes to-do lines and a rename's old name.
alter table public.list_activity add column if not exists was text check (char_length(was) <= 120);
alter table public.list_activity drop constraint if exists list_activity_list_check;
alter table public.list_activity add constraint list_activity_list_check check (list in ('shopping', 'tasks'));
alter table public.list_activity drop constraint if exists list_activity_action_check;
alter table public.list_activity add constraint list_activity_action_check
  check (action in ('added', 'bought', 'unbought', 'done', 'undone', 'edited', 'removed', 'cleared'));
