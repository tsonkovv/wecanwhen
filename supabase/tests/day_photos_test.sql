-- WCW-064: photo of the day (day_photos, hearts, reports, Storage policies).
-- Same conventions as rls_test.sql: one transaction that always aborts, ends with
-- "ALL PASSED (n checks)" or "FAILED: <name>". Fictional users only.
begin;
set constraints all immediate;
create temp table results (n serial, test text, ok boolean) on commit drop;
grant all on results to authenticated, anon, service_role;
grant usage, select on sequence results_n_seq to authenticated, anon, service_role;

insert into auth.users (id, aud, role, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a6', 'authenticated', 'authenticated', 'ana@test.invalid', '{"display_name":"Ana"}'),
  ('00000000-0000-0000-0000-0000000000b6', 'authenticated', 'authenticated', 'ben@test.invalid', '{"display_name":"Ben"}'),
  ('00000000-0000-0000-0000-0000000000c6', 'authenticated', 'authenticated', 'cy@test.invalid', '{"display_name":"Cy"}'),
  ('00000000-0000-0000-0000-0000000000d6', 'authenticated', 'authenticated', 'dee@test.invalid', '{"display_name":"Dee"}');
insert into storage.buckets (id, name) values ('day-photos', 'day-photos') on conflict do nothing;

create or replace function pg_temp.act_as(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create or replace function pg_temp.check(name text, cond boolean) returns void language plpgsql as $$
begin
  insert into results (test, ok) values (name, cond);
  if not cond then raise exception 'FAILED: %', name; end if;
end $$;
create or replace function pg_temp.rows(stmt text) returns int language plpgsql as $$
declare n int;
begin
  execute stmt;
  get diagnostics n = row_count;
  return n;
end $$;
create or replace function pg_temp.fails(name text, stmt text) returns void language plpgsql as $$
declare ok boolean := false;
begin
  begin execute stmt; exception when others then ok := true; end;
  perform pg_temp.check(name, ok);
end $$;

-- Ana owns Flat with Ben and Dee (accounts) and Sam (named, no account). Cy is outside.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');
create temp table ids as select public.create_space('Flat', 'friends', array['Ben', 'Dee', 'Sam']) as flat,
  null::text as tok, null::text as tok2, null::uuid as ana_m, null::uuid as ben_m, null::uuid as dee_m, null::uuid as sam_m,
  null::uuid as personal, null::uuid as p1, null::uuid as p2;
grant all on ids to authenticated;
update ids set tok = public.create_invitation(flat, (select id from public.space_members m where m.space_id = flat and m.display_name = 'Ben')),
               tok2 = public.create_invitation(flat, (select id from public.space_members m where m.space_id = flat and m.display_name = 'Dee'));
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b6');
select public.claim_invitation((select tok from ids));
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d6');
select public.claim_invitation((select tok2 from ids));
reset role;
update ids set
  ana_m = (select id from public.space_members where space_id = ids.flat and user_id = '00000000-0000-0000-0000-0000000000a6'),
  ben_m = (select id from public.space_members where space_id = ids.flat and user_id = '00000000-0000-0000-0000-0000000000b6'),
  dee_m = (select id from public.space_members where space_id = ids.flat and user_id = '00000000-0000-0000-0000-0000000000d6'),
  sam_m = (select id from public.space_members where space_id = ids.flat and display_name = 'Sam'),
  personal = (select id from public.spaces where owner_id = '00000000-0000-0000-0000-0000000000a6' and kind = 'personal');

-- Ana posts today's photo
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');
with p as (insert into public.day_photos (space_id, member_id, day, caption) select flat, ana_m, current_date, 'Window cat' from ids returning id)
update ids set p1 = (select id from p);
select pg_temp.check('posts as self, server sets posted_by and 30-day expiry',
  (select posted_by = '00000000-0000-0000-0000-0000000000a6' and expires_at > now() + interval '29 days' and expires_at < now() + interval '31 days'
   from public.day_photos where id = (select p1 from ids)));
select pg_temp.fails('one photo per person per day', format($q$
  insert into public.day_photos (space_id, member_id, day) values (%L, %L, current_date)$q$, (select flat from ids), (select ana_m from ids)));
select pg_temp.fails('cannot post for a named person without an account', format($q$
  insert into public.day_photos (space_id, member_id, day) values (%L, %L, current_date)$q$, (select flat from ids), (select sam_m from ids)));
select pg_temp.fails('cannot post as another account-holder', format($q$
  insert into public.day_photos (space_id, member_id, day) values (%L, %L, current_date)$q$, (select flat from ids), (select ben_m from ids)));
select pg_temp.fails('cannot post for a day far in the past', format($q$
  insert into public.day_photos (space_id, member_id, day) values (%L, %L, current_date - 5)$q$, (select flat from ids), (select ana_m from ids)));
select pg_temp.fails('cannot post in a personal space', format($q$
  insert into public.day_photos (space_id, member_id, day) select %L, id, current_date from public.space_members where space_id = %L$q$,
  (select personal from ids), (select personal from ids)));
select pg_temp.fails('cannot fake the expiry or posted_by via update', format($q$
  update public.day_photos set expires_at = now() + interval '10 years' where id = %L$q$, (select p1 from ids)));
select pg_temp.fails('caption is short', format($q$
  insert into public.day_photos (space_id, member_id, day, caption) values (%L, %L, current_date + 1, repeat('x', 81))$q$, (select flat from ids), (select ana_m from ids)));
-- file upload: only at the exact path of your own row
select pg_temp.check('can upload the file of own photo',
  pg_temp.rows(format($q$insert into storage.objects (bucket_id, name, owner_id, metadata) values ('day-photos', %L, %L, '{"size": 1000}')$q$,
    (select flat::text || '/' || p1::text || '.jpg' from ids), '00000000-0000-0000-0000-0000000000a6')) = 1);
select pg_temp.fails('cannot upload to a path without a photo row', format($q$
  insert into storage.objects (bucket_id, name, owner_id) values ('day-photos', %L, 'x')$q$, (select flat::text || '/' || gen_random_uuid()::text || '.jpg' from ids)));
reset role;

-- Ben sees it, hearts it, cannot delete it, cannot upload over it
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b6');
select pg_temp.check('members see the photo', (select count(*) from public.day_photos) = 1);
select pg_temp.check('members can read the file', (select count(*) from storage.objects where bucket_id = 'day-photos') = 1);
insert into public.day_photo_hearts (photo_id, space_id, member_id) select p1, flat, ben_m from ids;
select pg_temp.fails('one heart per person', format($q$
  insert into public.day_photo_hearts (photo_id, space_id, member_id) values (%L, %L, %L)$q$, (select p1 from ids), (select flat from ids), (select ben_m from ids)));
select pg_temp.fails('cannot heart as someone else', format($q$
  insert into public.day_photo_hearts (photo_id, space_id, member_id) values (%L, %L, %L)$q$, (select p1 from ids), (select flat from ids), (select sam_m from ids)));
select pg_temp.check('a member cannot delete someone else''s photo (no rows deleted)',
  pg_temp.rows(format($q$delete from public.day_photos where id = %L$q$, (select p1 from ids))) = 0);
select pg_temp.check('a member cannot delete someone else''s file (no rows deleted)',
  pg_temp.rows($q$delete from storage.objects where bucket_id = 'day-photos'$q$) = 0);
select pg_temp.fails('a member cannot upload at someone else''s photo path', format($q$
  insert into storage.objects (bucket_id, name, owner_id) values ('day-photos', %L, 'x')$q$, (select flat::text || '/' || p1::text || '.jpg' from ids)));
with p as (insert into public.day_photos (space_id, member_id, day) select flat, ben_m, current_date from ids returning id)
update ids set p2 = (select id from p);
reset role;

-- Cy, outside the space, sees nothing
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c6');
select pg_temp.check('outsiders see no photos', (select count(*) from public.day_photos) = 0);
select pg_temp.check('outsiders see no files', (select count(*) from storage.objects) = 0);
select pg_temp.check('outsiders see no hearts', (select count(*) from public.day_photo_hearts) = 0);
select pg_temp.fails('outsiders cannot report', format($q$
  insert into public.day_photo_reports (photo_id, space_id, reason) values (%L, %L, 'other')$q$, (select p1 from ids), (select flat from ids)));
reset role;

-- Reports: one hides it for the reporter, two hide it for everyone
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b6');
insert into public.day_photo_reports (photo_id, space_id, reason) select p1, flat, 'unwanted' from ids;
select pg_temp.check('a report hides the photo for the reporter', (select count(*) from public.day_photos where id = (select p1 from ids)) = 0);
select pg_temp.check('and its file', (select count(*) from storage.objects where name like '%' || (select p1 from ids)::text || '%') = 0);
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d6');
select pg_temp.check('one report does not hide it for others', (select count(*) from public.day_photos where id = (select p1 from ids)) = 1);
insert into public.day_photo_reports (photo_id, space_id, reason) select p1, flat, 'offensive' from ids;
reset role;
select pg_temp.check('two reports hide it for everyone', (select hidden_at is not null from public.day_photos where id = (select p1 from ids)));
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b6');
select pg_temp.fails('you cannot report your own photo', format($q$
  insert into public.day_photo_reports (photo_id, space_id, reason) values (%L, %L, 'other')$q$, (select p2 from ids), (select flat from ids)));
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');
select pg_temp.check('the poster still sees their hidden photo', (select count(*) from public.day_photos where id = (select p1 from ids)) = 1);
select pg_temp.check('the export has the poster''s photos', jsonb_array_length(public.export_my_photos() -> 'day_photos') = 1);
-- admin removes Ben's photo
select pg_temp.check('the space owner can remove any photo', pg_temp.rows(format($q$delete from public.day_photos where id = %L$q$, (select p2 from ids))) = 1);
reset role;

-- Expiry and sweep
update public.day_photos set expires_at = now() - interval '1 minute' where id = (select p1 from ids);
update storage.objects set created_at = now() - interval '2 hours';
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d6');
select pg_temp.check('expired photos are hidden at once', (select count(*) from public.day_photos) = 0);
select pg_temp.fails('members cannot run the sweep', $q$select public.photo_sweep('x')$q$);
reset role;
-- Vault stand-in for this transaction only (the local shim has no Vault).
create schema if not exists vault;
create table if not exists vault.decrypted_secrets (name text, decrypted_secret text);
insert into vault.decrypted_secrets values ('photo_sweep_token', repeat('t', 64));
set role service_role;
select pg_temp.fails('sweep refuses a wrong token', $q$select public.photo_sweep(repeat('u', 64))$q$);
select pg_temp.check('sweep lists files whose photo is gone or expired', cardinality(public.photo_sweep(repeat('t', 64))) = 1);
reset role;
select pg_temp.check('sweep deletes expired rows', (select count(*) from public.day_photos) = 0);

-- Account deletion removes the person's photos and hearts
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b6');
with p as (insert into public.day_photos (space_id, member_id, day) select flat, ben_m, current_date + 1 from ids returning id)
update ids set p2 = (select id from p);
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');
insert into public.day_photo_hearts (photo_id, space_id, member_id) select p2, flat, ana_m from ids;
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b6');
select public.delete_my_account();
reset role;
select pg_temp.check('deleting an account deletes their photos and the hearts on them',
  (select count(*) from public.day_photos) = 0 and (select count(*) from public.day_photo_hearts) = 0);

-- Bucket cap
insert into storage.objects (bucket_id, name, metadata) values ('day-photos', 'big', jsonb_build_object('size', 900 * 1024 * 1024));
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');
select pg_temp.fails('no new photos past 800 MB of storage', format($q$
  insert into public.day_photos (space_id, member_id, day) values (%L, %L, current_date + 1)$q$, (select flat from ids), (select ana_m from ids)));
reset role;

do $$ begin
  raise exception 'ALL PASSED (% checks): %', (select count(*) from results),
    (select string_agg(n || '. ' || test, ' | ' order by n) from results);
end $$;
