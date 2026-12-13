-- WeCanWhen core schema v1 (WCW-018 / WCW-004)
-- Tenancy: every row of shared content belongs to a space; access = membership.
-- RLS on every table. Helpers live in the non-exposed `private` schema.
-- Free plan rules (PRODUCT-CONTRACT, WCW-D08/D22): 2 owned shared spaces,
-- 8 people per space (members + pending invites). Pro (25 people) comes later.

create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;

-- ---------------------------------------------------------------- types
create type public.space_kind as enum ('personal', 'couple', 'household', 'family', 'friends', 'travel', 'custom');
create type public.member_role as enum ('owner', 'admin', 'member');
create type public.availability_status as enum ('free', 'busy');

-- ---------------------------------------------------------------- helpers
create or replace function private.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------- profiles
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 60),
  currency char(3) not null default 'EUR' check (currency in ('EUR', 'CZK', 'GBP', 'USD')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- spaces
create table public.spaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  kind public.space_kind not null,
  owner_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);
create index spaces_owner_idx on public.spaces (owner_id);
-- exactly one personal space per user
create unique index spaces_one_personal_idx on public.spaces (owner_id) where kind = 'personal';

-- user_id null = a named person who has no account yet (placeholder);
-- an invite can later attach a real account to that row.
create table public.space_members (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  display_name text not null check (char_length(display_name) between 1 and 60),
  role public.member_role not null default 'member',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (space_id, user_id),
  unique (id, space_id) -- target for same-space composite foreign keys
);
create index space_members_user_idx on public.space_members (user_id);
create index space_members_space_idx on public.space_members (space_id);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  member_id uuid, -- optional placeholder person this invite is for
  token_hash bytea not null unique,
  created_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  claimed_by uuid references auth.users (id) on delete set null,
  claimed_at timestamptz,
  revoked_at timestamptz,
  foreign key (member_id, space_id) references public.space_members (id, space_id) on delete cascade
);
create index invitations_space_idx on public.invitations (space_id);

-- ---------------------------------------------------------------- access helpers
create or replace function private.is_member(p_space uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.space_members m
    where m.space_id = p_space and m.user_id = (select auth.uid())
  );
$$;

create or replace function private.is_admin(p_space uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.space_members m
    where m.space_id = p_space and m.user_id = (select auth.uid()) and m.role in ('owner', 'admin')
  );
$$;

create or replace function private.member_cap(p_space uuid) returns int
language sql stable security definer set search_path = '' as $$
  select 8; -- Free plan; Pro entitlement (25) arrives with billing (WCW-010)
$$;

create or replace function private.seats_used(p_space uuid) returns int
language sql stable security definer set search_path = '' as $$
  select (select count(*) from public.space_members m where m.space_id = p_space)::int
       + (select count(*) from public.invitations i
          where i.space_id = p_space and i.member_id is null
            and i.claimed_at is null and i.revoked_at is null and i.expires_at > now())::int;
$$;

grant usage on schema private to authenticated;
grant execute on function private.is_member(uuid), private.is_admin(uuid) to authenticated;
revoke execute on function private.member_cap(uuid), private.seats_used(uuid) from public, anon;

-- seat cap on direct member inserts (placeholders added by admins)
create or replace function private.enforce_member_cap() returns trigger
language plpgsql security definer set search_path = '' as $$
declare k public.space_kind;
begin
  select kind into k from public.spaces where id = new.space_id;
  if k = 'personal' and new.role <> 'owner' then
    raise exception 'A personal space is just for you' using errcode = 'P0001';
  end if;
  if private.seats_used(new.space_id) >= private.member_cap(new.space_id) then
    raise exception 'This space is full (% people on Free)', private.member_cap(new.space_id) using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger space_members_cap before insert on public.space_members
  for each row execute function private.enforce_member_cap();

-- ---------------------------------------------------------------- content tables
create table public.availability (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  member_id uuid not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status public.availability_status not null,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (ends_at > starts_at),
  foreign key (member_id, space_id) references public.space_members (id, space_id) on delete cascade
);
create index availability_space_time_idx on public.availability (space_id, starts_at);

create table public.events (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  all_day boolean not null default false,
  note text check (char_length(note) <= 2000),
  from_poll_id uuid,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (ends_at > starts_at),
  unique (id, space_id)
);
create index events_space_time_idx on public.events (space_id, starts_at);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  due_on date,
  assignee_id uuid,
  done boolean not null default false,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  foreign key (assignee_id, space_id) references public.space_members (id, space_id) on delete set null (assignee_id)
);
create index tasks_space_idx on public.tasks (space_id);

create table public.shopping_items (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  qty text check (char_length(qty) <= 20),
  done boolean not null default false,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index shopping_space_idx on public.shopping_items (space_id);

create table public.notes (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 4000),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index notes_space_idx on public.notes (space_id);

create table public.polls (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  question text not null check (char_length(question) between 1 and 120),
  closes_on date,
  confirmed_option_id uuid,
  event_id uuid,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, space_id),
  foreign key (event_id, space_id) references public.events (id, space_id) on delete set null (event_id)
);
create index polls_space_idx on public.polls (space_id);

create table public.poll_options (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null,
  poll_id uuid not null,
  label text not null check (char_length(label) between 1 and 80),
  starts_at timestamptz,
  ends_at timestamptz,
  position int not null default 0,
  created_at timestamptz not null default now(),
  unique (id, space_id),
  check ((starts_at is null) = (ends_at is null)),
  check (ends_at is null or ends_at > starts_at),
  foreign key (poll_id, space_id) references public.polls (id, space_id) on delete cascade
);
create index poll_options_poll_idx on public.poll_options (poll_id);

alter table public.polls
  add constraint polls_confirmed_option_fk foreign key (confirmed_option_id, space_id)
  references public.poll_options (id, space_id) on delete set null (confirmed_option_id);
alter table public.events
  add constraint events_from_poll_fk foreign key (from_poll_id, space_id)
  references public.polls (id, space_id) on delete set null (from_poll_id);

create table public.poll_votes (
  space_id uuid not null,
  option_id uuid not null,
  member_id uuid not null,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (option_id, member_id),
  foreign key (option_id, space_id) references public.poll_options (id, space_id) on delete cascade,
  foreign key (member_id, space_id) references public.space_members (id, space_id) on delete cascade
);
create index poll_votes_space_idx on public.poll_votes (space_id);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  paid_by uuid not null,
  currency char(3) not null check (currency in ('EUR', 'CZK', 'GBP', 'USD')),
  total_minor bigint not null check (total_minor > 0),
  spent_on date not null default current_date,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, space_id),
  foreign key (paid_by, space_id) references public.space_members (id, space_id)
);
create index expenses_space_idx on public.expenses (space_id);

create table public.expense_shares (
  space_id uuid not null,
  expense_id uuid not null,
  member_id uuid not null,
  amount_minor bigint not null check (amount_minor >= 0),
  primary key (expense_id, member_id),
  foreign key (expense_id, space_id) references public.expenses (id, space_id) on delete cascade,
  foreign key (member_id, space_id) references public.space_members (id, space_id)
);

create table public.settlements (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  from_member uuid not null,
  to_member uuid not null,
  currency char(3) not null check (currency in ('EUR', 'CZK', 'GBP', 'USD')),
  amount_minor bigint not null check (amount_minor > 0),
  settled_on date not null default current_date,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (from_member <> to_member),
  foreign key (from_member, space_id) references public.space_members (id, space_id),
  foreign key (to_member, space_id) references public.space_members (id, space_id)
);
create index settlements_space_idx on public.settlements (space_id);

-- shares must add up exactly to the expense total (checked at commit)
create or replace function private.check_expense_shares() returns trigger
language plpgsql set search_path = '' as $$
declare e_id uuid; total bigint; s bigint;
begin
  if tg_table_name = 'expenses' then
    e_id := new.id;
  elsif tg_op = 'DELETE' then
    e_id := old.expense_id;
  else
    e_id := new.expense_id;
  end if;
  select total_minor into total from public.expenses where id = e_id and deleted_at is null;
  if total is null then return null; end if;
  select coalesce(sum(amount_minor), 0) into s from public.expense_shares where expense_id = e_id;
  if s <> total then
    raise exception 'Expense shares (%) must add up to the total (%)', s, total using errcode = 'P0001';
  end if;
  return null;
end $$;
create constraint trigger expense_shares_sum after insert or update or delete on public.expense_shares
  deferrable initially deferred for each row execute function private.check_expense_shares();
create constraint trigger expenses_sum after insert or update on public.expenses
  deferrable initially deferred for each row execute function private.check_expense_shares();

-- updated_at maintenance
do $$
declare t text;
begin
  foreach t in array array['profiles','spaces','space_members','availability','events','tasks','shopping_items','notes','polls','expenses'] loop
    execute format('create trigger %I_updated_at before update on public.%I for each row execute function private.set_updated_at()', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------- row level security
alter table public.profiles enable row level security;
alter table public.spaces enable row level security;
alter table public.space_members enable row level security;
alter table public.invitations enable row level security;
alter table public.availability enable row level security;
alter table public.events enable row level security;
alter table public.tasks enable row level security;
alter table public.shopping_items enable row level security;
alter table public.notes enable row level security;
alter table public.polls enable row level security;
alter table public.poll_options enable row level security;
alter table public.poll_votes enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_shares enable row level security;
alter table public.settlements enable row level security;

-- profiles: only your own (names shown in spaces come from space_members)
create policy "own profile read" on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "own profile update" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- spaces: members read; admins rename/archive; owner deletes; creation via create_space()
create policy "members read space" on public.spaces for select to authenticated using (private.is_member(id));
create policy "admins update space" on public.spaces for update to authenticated
  using (private.is_admin(id)) with check (private.is_admin(id) and owner_id = owner_id);
create policy "owner deletes shared space" on public.spaces for delete to authenticated
  using (owner_id = (select auth.uid()) and kind <> 'personal');

-- members
create policy "members read members" on public.space_members for select to authenticated using (private.is_member(space_id));
create policy "admins add named people" on public.space_members for insert to authenticated
  with check (private.is_admin(space_id) and user_id is null and role = 'member');
create policy "admins edit members, people edit their own name" on public.space_members for update to authenticated
  using (private.is_admin(space_id) or user_id = (select auth.uid()))
  with check (private.is_admin(space_id) or user_id = (select auth.uid()));
create policy "admins remove members, people leave" on public.space_members for delete to authenticated
  using (role <> 'owner' and (private.is_admin(space_id) or user_id = (select auth.uid())));

-- invitations: admins see and revoke; creation and claiming only via functions
create policy "admins read invitations" on public.invitations for select to authenticated using (private.is_admin(space_id));
create policy "admins revoke invitations" on public.invitations for update to authenticated
  using (private.is_admin(space_id)) with check (private.is_admin(space_id));

-- shared content: members of the space, nobody else
do $$
declare t text;
begin
  foreach t in array array['availability','events','tasks','shopping_items','notes','polls','poll_options','poll_votes','expenses','expense_shares','settlements'] loop
    execute format('create policy "members read" on public.%I for select to authenticated using (private.is_member(space_id))', t);
    execute format('create policy "members add" on public.%I for insert to authenticated with check (private.is_member(space_id))', t);
    execute format('create policy "members edit" on public.%I for update to authenticated using (private.is_member(space_id)) with check (private.is_member(space_id))', t);
    execute format('create policy "members delete" on public.%I for delete to authenticated using (private.is_member(space_id))', t);
  end loop;
end $$;

-- members cannot change a space's owner or kind through update
create or replace function private.protect_space_columns() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.owner_id <> old.owner_id or new.kind <> old.kind then
    raise exception 'Owner and type of a space cannot be changed here' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger spaces_protect before update on public.spaces for each row execute function private.protect_space_columns();

-- members: only admins change roles; nobody becomes owner by update; accounts are
-- attached to a named person only by claim_invitation (consent via invite link).
create or replace function private.protect_member_columns() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.space_id <> old.space_id then
    raise exception 'Members cannot move between spaces' using errcode = 'P0001';
  end if;
  if new.user_id is distinct from old.user_id
     and coalesce(current_setting('wcw.claiming', true), '') <> 'on' then
    raise exception 'People join a space by accepting an invite link' using errcode = 'P0001';
  end if;
  if new.role <> old.role then
    if new.role = 'owner' or old.role = 'owner' then
      raise exception 'Ownership cannot be changed here' using errcode = 'P0001';
    end if;
    if not private.is_admin(old.space_id) then
      raise exception 'Only space admins can change roles' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
create trigger space_members_protect before update on public.space_members for each row execute function private.protect_member_columns();

-- ---------------------------------------------------------------- functions (RPC)
-- new account: profile + private personal space
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare s uuid; nm text;
begin
  nm := coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), split_part(new.email, '@', 1), 'Me');
  insert into public.profiles (id, display_name) values (new.id, left(nm, 60));
  insert into public.spaces (name, kind, owner_id) values ('Personal', 'personal', new.id) returning id into s;
  insert into public.space_members (space_id, user_id, display_name, role) values (s, new.id, left(nm, 60), 'owner');
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function private.handle_new_user();

-- create a shared space with the caller as owner (Free: 2 owned shared spaces)
create or replace function public.create_space(p_name text, p_kind public.space_kind, p_people text[] default '{}')
returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); s uuid; nm text; owned int; p text;
begin
  if uid is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  if p_kind = 'personal' then raise exception 'You already have a personal space' using errcode = 'P0001'; end if;
  select count(*) into owned from public.spaces where owner_id = uid and kind <> 'personal' and archived_at is null;
  if owned >= 2 then
    raise exception 'Free includes 2 shared spaces you own' using errcode = 'P0001';
  end if;
  select display_name into nm from public.profiles where id = uid;
  insert into public.spaces (name, kind, owner_id) values (trim(p_name), p_kind, uid) returning id into s;
  insert into public.space_members (space_id, user_id, display_name, role) values (s, uid, coalesce(nullif(nm, ''), 'Me'), 'owner');
  foreach p in array coalesce(p_people, '{}') loop
    if nullif(trim(p), '') is not null then
      insert into public.space_members (space_id, display_name) values (s, left(trim(p), 60));
    end if;
  end loop;
  return s;
end $$;

-- invite link: returns a one-time token (only its hash is stored)
create or replace function public.create_invitation(p_space uuid, p_member uuid default null, p_hours int default 168)
returns text language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); tok text; k public.space_kind;
begin
  if uid is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  if not private.is_admin(p_space) then raise exception 'Only space admins can invite' using errcode = '42501'; end if;
  select kind into k from public.spaces where id = p_space;
  if k = 'personal' then raise exception 'A personal space is just for you' using errcode = 'P0001'; end if;
  if p_member is not null then
    if not exists (select 1 from public.space_members where id = p_member and space_id = p_space and user_id is null) then
      raise exception 'That person already has an account in this space' using errcode = 'P0001';
    end if;
  elsif private.seats_used(p_space) >= private.member_cap(p_space) then
    raise exception 'This space is full (% people on Free)', private.member_cap(p_space) using errcode = 'P0001';
  end if;
  tok := translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/=', '-_');
  insert into public.invitations (space_id, member_id, token_hash, created_by, expires_at)
  values (p_space, p_member, extensions.digest(tok, 'sha256'), uid, now() + make_interval(hours => greatest(1, least(p_hours, 720))));
  return tok;
end $$;

-- accept an invite link (single use, expiring, revocable)
create or replace function public.claim_invitation(p_token text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); inv public.invitations; nm text; n int;
begin
  if uid is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  select * into inv from public.invitations where token_hash = extensions.digest(p_token, 'sha256') for update;
  if not found or inv.revoked_at is not null or inv.claimed_at is not null or inv.expires_at <= now() then
    raise exception 'This invite link is invalid or has expired' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.space_members where space_id = inv.space_id and user_id = uid) then
    update public.invitations set claimed_by = uid, claimed_at = now() where id = inv.id;
    return inv.space_id;
  end if;
  select display_name into nm from public.profiles where id = uid;
  if inv.member_id is not null then
    perform set_config('wcw.claiming', 'on', true);
    update public.space_members set user_id = uid where id = inv.member_id and user_id is null;
    get diagnostics n = row_count;
    perform set_config('wcw.claiming', 'off', true);
    if n = 0 then raise exception 'This invite link has already been used' using errcode = 'P0001'; end if;
  else
    -- the invite itself held a seat; release it before inserting
    update public.invitations set claimed_by = uid, claimed_at = now() where id = inv.id;
    insert into public.space_members (space_id, user_id, display_name) values (inv.space_id, uid, coalesce(nullif(nm, ''), 'New member'));
    return inv.space_id;
  end if;
  update public.invitations set claimed_by = uid, claimed_at = now() where id = inv.id;
  return inv.space_id;
end $$;

-- confirm a poll option exactly once; creates the event for timed options
create or replace function public.confirm_poll(p_poll uuid, p_option uuid)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare p public.polls; o public.poll_options; ev uuid;
begin
  select * into p from public.polls where id = p_poll for update;
  if not found then raise exception 'Poll not found' using errcode = 'P0002'; end if;
  if p.confirmed_option_id is not null then return p.event_id; end if;
  select * into o from public.poll_options where id = p_option and poll_id = p_poll;
  if not found then raise exception 'Option not in this poll' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.poll_votes where option_id = p_option) then
    raise exception 'An option needs at least one vote' using errcode = 'P0001';
  end if;
  if o.starts_at is not null then
    insert into public.events (space_id, title, starts_at, ends_at, from_poll_id)
    values (p.space_id, left(regexp_replace(p.question, '\?$', ''), 120), o.starts_at, o.ends_at, p.id)
    returning id into ev;
  end if;
  update public.polls set confirmed_option_id = p_option, event_id = ev where id = p_poll;
  return ev;
end $$;

revoke execute on function public.create_space(text, public.space_kind, text[]) from public, anon;
revoke execute on function public.create_invitation(uuid, uuid, int) from public, anon;
revoke execute on function public.claim_invitation(text) from public, anon;
revoke execute on function public.confirm_poll(uuid, uuid) from public, anon;
grant execute on function public.create_space(text, public.space_kind, text[]) to authenticated;
grant execute on function public.create_invitation(uuid, uuid, int) to authenticated;
grant execute on function public.claim_invitation(text) to authenticated;
grant execute on function public.confirm_poll(uuid, uuid) to authenticated;

-- anon gets nothing on tenant tables
revoke all on all tables in schema public from anon;
