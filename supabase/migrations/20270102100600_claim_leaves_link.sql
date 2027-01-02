-- An invite link stays for the person it is for (WCW-274).
--
-- A link works once. claim_invitation marked it as used for somebody who was in the space already, so one tap in the group's
-- chat was enough, and the person it was made for got "This invite link is invalid or has expired". The app looks at the names
-- in the link before it asks (alreadyIn in src/lib/domain/inviteLink.ts), but can't tell once the space has a new name or the
-- two phones speak different languages. Whoever had joined got the same message with their own link: on a second phone, or
-- when the answer to the first try was lost.
--
-- Now a link opens the space for whoever is in it and nothing is written, whatever state the link is in. Everybody else meets
-- the same checks with the same messages as before, also somebody who has left the space: an old link is no way back in.
--
-- Additive: one function replaced in place, same signature and grants. No rows change: a link used up this way stays used up.
-- Older app versions keep working, they get the space's id as they do for joining.
-- Rollback: claim_invitation again as in 20261214100000_harden_rls.sql.

-- Latest definition: 20261214100000_harden_rls.sql. Changes: somebody who is in the space gets its id before the link itself
-- is checked, and the look after the seat lock no longer marks the link as used.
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
  -- In the space already: their own link once more, or one for somebody else, which isn't theirs to use up. Asked once the
  -- link is locked: whoever joins on two phones at the same moment is in the space by then.
  if exists (select 1 from public.space_members where space_id = inv.space_id and user_id = uid) then
    return inv.space_id;
  end if;
  if not found or inv.revoked_at is not null or inv.claimed_at is not null or inv.expires_at <= now() then
    raise exception 'This invite link is invalid or has expired' using errcode = 'P0001';
  end if;
  if not private.space_writable(inv.space_id) then
    raise exception 'This space is archived. Ask its admins to unarchive it first.' using errcode = 'P0001';
  end if;
  perform private.lock_seats(inv.space_id);
  -- the same for somebody who came in with another link of this space while this one waited
  if exists (select 1 from public.space_members where space_id = inv.space_id and user_id = uid) then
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
