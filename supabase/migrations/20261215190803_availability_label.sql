-- WCW-056 follow-up (Plamen 2026-12-15): what a painted stretch is ("Gym", "Night")
-- may travel with it, but only people in a Pro group see it. Free spaces keep the
-- promise that only free/busy is shared: the label is dropped on the way in.
alter table public.availability
  add column if not exists label text check (label is null or char_length(label) between 1 and 24);

create or replace function private.guard_availability_label() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.label is not null
     and not (private.space_is_pro(new.space_id) or private.space_trial_active(new.space_id)) then
    new.label := null; -- no error: the free/busy still syncs, the name stays on the device
  end if;
  return new;
end $$;
revoke execute on function private.guard_availability_label() from public, anon, authenticated;

create or replace trigger availability_label_pro before insert or update of label, space_id on public.availability
  for each row execute function private.guard_availability_label();
