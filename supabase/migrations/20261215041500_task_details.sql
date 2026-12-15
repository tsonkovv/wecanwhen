-- WCW-058 / WCW-D65: detailed shared to-dos (vet, doctor, school, car…).
-- Expand-only: six nullable or defaulted columns on public.tasks, no data change.
-- Plain chores leave them empty and keep working exactly as before.
--
--  * kind, due_time + minutes, place, note: what, when, how long, where.
--  * is_private: "only me". Visible to the person who added it and nobody else,
--    enforced here (restrictive RLS on every command), never by hiding on a device.
--    created_by is stamped by the server and can't be rewritten (act_as_self), so
--    nobody can mark someone else's to-do private or read one that isn't theirs.
--  * The detail fields are Pro (Plamen 2026-12-15, WCW-D65). Setting or changing
--    them needs Pro: this space, or any space the person is in (canAddDetails in src/lib/taskPro.ts); a WCW-060 free trial counts as Pro. Ticking off or editing the title of a detailed
--    to-do after Pro ends still works: only changes to the details are checked.

alter table public.tasks
  add column if not exists kind text,
  add column if not exists due_time time,
  add column if not exists minutes smallint,
  add column if not exists place text,
  add column if not exists note text,
  add column if not exists is_private boolean not null default false;

alter table public.tasks add constraint tasks_kind_check
  check (kind is null or kind in ('vet', 'doctor', 'school', 'car', 'home', 'bills', 'errand'));
alter table public.tasks add constraint tasks_minutes_check
  check (minutes is null or (due_time is not null and minutes between 5 and 1440));
alter table public.tasks add constraint tasks_due_time_check
  check (due_time is null or due_on is not null);
alter table public.tasks add constraint tasks_place_check check (place is null or char_length(place) <= 120);
alter table public.tasks add constraint tasks_note_check check (note is null or char_length(note) <= 1000);

comment on column public.tasks.kind is 'To-do type (WCW-058): vet, doctor, school, car, home, bills, errand.';
comment on column public.tasks.due_time is 'Start time on due_on; with minutes it blocks the assignee in Find time.';
comment on column public.tasks.is_private is 'Only the creator (created_by) can see or change it (WCW-D65).';

-- Only me: restrictive, so it narrows every existing permissive policy.
create policy "only me: private to-dos" on public.tasks as restrictive for all to authenticated
  using (not is_private or created_by = (select auth.uid()))
  with check (not is_private or created_by = (select auth.uid()));

-- Pro check for the details.
create or replace function private.task_details_allowed(p_space uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  -- Same rule as canAddDetails() in src/lib/taskPro.ts: this space has Pro (or a
  -- free trial, WCW-060), or any space the person is in does.
  select private.space_is_pro(p_space) or private.space_trial_active(p_space)
      or exists (
        select 1 from public.space_members m
        where m.user_id = (select auth.uid())
          and (private.space_is_pro(m.space_id) or private.space_trial_active(m.space_id))
      )
$$;
revoke execute on function private.task_details_allowed(uuid) from public, anon, authenticated;

create or replace function private.guard_task_details() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  has_details boolean := new.kind is not null or new.due_time is not null or new.place is not null
                         or new.note is not null or new.is_private;
  changed boolean;
begin
  if (select auth.uid()) is null or not has_details then return new; end if; -- service role, plain chores
  if tg_op = 'INSERT' then
    -- An upsert of an existing row fires this first; its UPDATE half is checked below.
    if exists (select 1 from public.tasks t where t.id = new.id) then return new; end if;
    changed := true;
  else
    -- Only adding or changing a detail counts; clearing one is always allowed.
    changed := (new.kind is not null and new.kind is distinct from old.kind)
            or (new.due_time is not null and new.due_time is distinct from old.due_time)
            or (new.minutes is not null and new.minutes is distinct from old.minutes)
            or (new.place is not null and new.place is distinct from old.place)
            or (new.note is not null and new.note is distinct from old.note)
            or (new.is_private and not old.is_private);
  end if;
  if changed and not private.task_details_allowed(new.space_id) then
    raise exception 'Task details need Pro' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function private.guard_task_details() from public, anon, authenticated;

create trigger tasks_guard_details before insert or update on public.tasks
  for each row execute function private.guard_task_details();
