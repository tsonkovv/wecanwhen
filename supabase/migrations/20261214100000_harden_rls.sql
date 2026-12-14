-- WCW-036: backend hardening after the RLS / RPC audit (findings verified on a
-- local Postgres with every earlier migration applied).
--
--  1. HIGH  An admin could detach the owner's account (space_members.user_id =
--           null), invite that row and claim it, becoming owner. Only the
--           system, the invite-claim path, or the auth.users foreign key
--           (ON DELETE SET NULL, account deleted) may now change user_id, and
--           invitations only ever target plain members without an account.
--  2. MED   Admins could change any invitation column. Clients may now only
--           revoke (revoked_at); token, target, expiry and claim stay fixed.
--  3. MED   Content rows could be moved to another space by updating space_id.
--  4. MED   Archived spaces still accepted joins through invite links.
--  5. MED   Two concurrent invites/joins could both pass the seat count.
--  6. LOW   delete_my_account could race with someone joining an owned space.
--  7. LOW   Missing covering indexes on poll_options(space_id), expense_shares(space_id).
--  8. LOW   Future tables/functions in public were granted to anon by default.
--  9.       delete_my_account left a running Pro subscription charging the card.
--
-- Additive: functions are replaced in place (latest definition, minimal change),
-- one trigger per content table and two indexes are added; nothing is dropped
-- and no data changes. No policy, price or plan rule changes.

-- ---------------------------------------------------------------- shared helpers
-- One lock per space for every path that counts seats (members + pending invites).
create or replace function private.lock_seats(p_space uuid) returns void
language sql volatile set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended('wcw-seats:' || p_space::text, 0));
$$;
revoke execute on function private.lock_seats(uuid) from public, anon;
grant execute on function private.lock_seats(uuid) to authenticated;

-- ---------------------------------------------------------------- 1. member accounts
-- Latest definition: 20261213190000_account_privacy.sql. Changes: user_id may
-- change only (a) as the system, (b) when an invite claim attaches an account
-- to a row that has none, or (c) when the account itself no longer exists
-- (auth.users ON DELETE SET NULL). SECURITY DEFINER so (c) can look at
-- auth.users; trigger functions cannot be called directly.
create or replace function private.protect_member_columns() returns trigger
language plpgsql security definer set search_path = '' as $$
declare sys boolean := coalesce(current_setting('wcw.system', true), '') = 'on';
begin
  if new.space_id <> old.space_id then
    raise exception 'Members cannot move between spaces' using errcode = 'P0001';
  end if;
  if new.user_id is distinct from old.user_id and not sys then
    if new.user_id is not null then
      if old.user_id is not null or coalesce(current_setting('wcw.claiming', true), '') <> 'on' then
        raise exception 'People join a space by accepting an invite link' using errcode = 'P0001';
      end if;
    elsif exists (select 1 from auth.users u where u.id = old.user_id) then
      raise exception 'An account can only be removed from a space by leaving it or deleting the account' using errcode = 'P0001';
    end if;
  end if;
  if new.role <> old.role and not sys then
    if new.role = 'owner' or old.role = 'owner' then
      raise exception 'Ownership cannot be changed here' using errcode = 'P0001';
    end if;
    if not private.is_admin(old.space_id) then
      raise exception 'Only space admins can change roles' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
revoke execute on function private.protect_member_columns() from public, anon, authenticated;

-- ---------------------------------------------------------------- 5. seat cap under a lock
-- Latest definition: 20261213191000_billing.sql. Change: take the seat lock first.
create or replace function private.enforce_member_cap() returns trigger
language plpgsql security definer set search_path = '' as $$
declare k public.space_kind; cap int;
begin
  select kind into k from public.spaces where id = new.space_id;
  if k = 'personal' and new.role <> 'owner' then
    raise exception 'A personal space is just for you' using errcode = 'P0001';
  end if;
  perform private.lock_seats(new.space_id);
  cap := private.member_cap(new.space_id);
  if private.seats_used(new.space_id) >= cap then
    raise exception 'This space is full (% people)', cap using errcode = 'P0001';
  end if;
  return new;
end $$;

-- Latest definition: 20261213191000_billing.sql. Changes: archived spaces take
-- no invites (4), a named-person invite targets only a plain member without an
-- account (1), and the seat count runs under the seat lock (5).
create or replace function public.create_invitation(p_space uuid, p_member uuid default null, p_hours int default 168)
returns text language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); tok text; k public.space_kind; cap int;
begin
  if uid is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  if not private.is_admin(p_space) then raise exception 'Only space admins can invite' using errcode = '42501'; end if;
  select kind into k from public.spaces where id = p_space;
  if k = 'personal' then raise exception 'A personal space is just for you' using errcode = 'P0001'; end if;
  if not private.space_writable(p_space) then
    raise exception 'This space is archived. Unarchive it to invite people.' using errcode = 'P0001';
  end if;
  perform private.lock_seats(p_space);
  if p_member is not null then
    if not exists (select 1 from public.space_members
                   where id = p_member and space_id = p_space and user_id is null and role = 'member') then
      raise exception 'That person already has an account in this space' using errcode = 'P0001';
    end if;
  else
    cap := private.member_cap(p_space);
    if private.seats_used(p_space) >= cap then
      raise exception 'This space is full (% people)', cap using errcode = 'P0001';
    end if;
  end if;
  tok := translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/=', '-_');
  insert into public.invitations (space_id, member_id, token_hash, created_by, expires_at)
  values (p_space, p_member, extensions.digest(tok, 'sha256'), uid, now() + make_interval(hours => greatest(1, least(p_hours, 720))));
  return tok;
end $$;

-- Latest definition: 20261213180000_core_schema.sql. Changes: the space row is
-- key-share locked (so delete_my_account's FOR UPDATE and a join serialize, 6),
-- archived spaces take no joins (4), the seat lock is held (5), and a claim
-- only attaches an account to a plain member row that has none (1).
create or replace function public.claim_invitation(p_token text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); inv public.invitations; nm text; n int;
begin
  if uid is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  -- space first, then the invitation: same lock order as delete_my_account
  perform 1 from public.spaces
   where id = (select i.space_id from public.invitations i where i.token_hash = extensions.digest(p_token, 'sha256'))
   for key share;
  select * into inv from public.invitations where token_hash = extensions.digest(p_token, 'sha256') for update;
  if not found or inv.revoked_at is not null or inv.claimed_at is not null or inv.expires_at <= now() then
    raise exception 'This invite link is invalid or has expired' using errcode = 'P0001';
  end if;
  if not private.space_writable(inv.space_id) then
    raise exception 'This space is archived. Ask its admins to unarchive it first.' using errcode = 'P0001';
  end if;
  perform private.lock_seats(inv.space_id);
  if exists (select 1 from public.space_members where space_id = inv.space_id and user_id = uid) then
    update public.invitations set claimed_by = uid, claimed_at = now() where id = inv.id;
    return inv.space_id;
  end if;
  select display_name into nm from public.profiles where id = uid;
  if inv.member_id is not null then
    perform set_config('wcw.claiming', 'on', true);
    update public.space_members set user_id = uid
     where id = inv.member_id and user_id is null and role = 'member';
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

-- ---------------------------------------------------------------- 2. invitations: revoke only
revoke update on public.invitations from public, anon, authenticated;
grant update (revoked_at) on public.invitations to authenticated;
alter policy "admins revoke invitations" on public.invitations
  using (private.is_admin(space_id))
  with check (private.is_admin(space_id) and revoked_at is not null);

-- ---------------------------------------------------------------- 3. rows stay in their space
create or replace function private.pin_space_id() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.space_id is distinct from old.space_id then
    raise exception 'Items cannot move between spaces' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function private.pin_space_id() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['availability','events','tasks','shopping_items','notes','polls','poll_options',
                           'poll_votes','expenses','expense_shares','settlements','invitations'] loop
    execute format('create trigger %I_pin_space before update of space_id on public.%I
                    for each row execute function private.pin_space_id()', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------- 6 + 9. account deletion
-- Latest definition: 20261213190000_account_privacy.sql. Changes: refuse while
-- the caller sponsors a live subscription (9), and lock the caller's shared
-- spaces before checking who else uses them (6).
create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); blocking text;
begin
  if uid is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  if exists (select 1 from private.space_subscriptions s
             where s.sponsor_id = uid and s.status not in ('canceled', 'incomplete_expired')) then
    raise exception 'Cancel Pro in Manage billing before deleting your account' using errcode = 'P0001';
  end if;
  perform 1 from public.spaces s where s.owner_id = uid and s.kind <> 'personal' for update;
  select string_agg(s.name, ', ' order by s.name) into blocking
  from public.spaces s
  where s.owner_id = uid and s.kind <> 'personal'
    and exists (select 1 from public.space_members m where m.space_id = s.id and m.user_id is not null and m.user_id <> uid);
  if blocking is not null then
    raise exception 'You own shared spaces that others use: %. Hand them over or delete them first.', blocking using errcode = 'P0001';
  end if;
  -- spaces only this person uses (personal, or shared with named people who have no account)
  delete from public.spaces where owner_id = uid;
  -- spaces of others: keep the person entry for shared history, without name or account
  perform set_config('wcw.system', 'on', true);
  update public.space_members set display_name = 'Former member', role = 'member', user_id = null where user_id = uid;
  perform set_config('wcw.system', 'off', true);
  delete from public.invitations where created_by = uid; -- unused links they created stop working
  delete from auth.users where id = uid; -- profile cascades; auth sessions end
end $$;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- ---------------------------------------------------------------- 7. covering indexes
create index if not exists poll_options_space_idx on public.poll_options (space_id);
create index if not exists expense_shares_space_idx on public.expense_shares (space_id);

-- ---------------------------------------------------------------- 8. anon gets nothing by default
-- Applies to objects created later by the migration role. Anonymous access is
-- granted explicitly where intended (count_together_step).
-- Not changed: PUBLIC's EXECUTE on new functions is a built-in global default
-- that a per-schema rule cannot remove, and a global revoke would also strip it
-- from temporary helper functions (it broke the SQL test scripts the founder
-- runs in the SQL editor). New functions therefore keep the existing
-- convention: every migration ends with "revoke execute ... from public, anon".
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke execute on functions from anon;
