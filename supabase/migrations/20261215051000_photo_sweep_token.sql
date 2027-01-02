-- WCW-064: the photo-sweep token lives only in Vault, so nobody has to copy a
-- secret into the Edge Function settings. pg_cron already sends
-- photo_sweep_token as x-sweep-token; the function now hands it to
-- photo_sweep(p_token), which checks it against Vault before doing anything.
-- Same pattern as push-send (push_cron_secret). The old photo_sweep() now refuses.

create or replace function public.photo_sweep() returns text[]
language plpgsql security definer set search_path = '' as $$
begin
  raise exception 'Use photo_sweep(p_token)' using errcode = '28000';
end $$;
revoke execute on function public.photo_sweep() from public, anon, authenticated;

create or replace function public.photo_sweep(p_token text) returns text[]
language plpgsql security definer set search_path = '' as $$
declare names text[]; expected text;
begin
  if to_regclass('vault.decrypted_secrets') is not null then
    select decrypted_secret into expected from vault.decrypted_secrets where name = 'photo_sweep_token' limit 1;
  end if;
  if expected is null or p_token is null or length(expected) < 32
     or extensions.digest(p_token, 'sha256') <> extensions.digest(expected, 'sha256') then
    raise exception 'Forbidden' using errcode = '28000';
  end if;
  delete from public.day_photos where expires_at <= now();
  select coalesce(array_agg(o.name), '{}') into names from (
    select o.name from storage.objects o
    where o.bucket_id = 'day-photos'
      and not exists (select 1 from public.day_photos p
                      where p.id = private.photo_id_of(o.name)
                        and o.name = p.space_id::text || '/' || p.id::text || '.jpg')
      and o.created_at < now() - interval '1 hour' -- leave uploads in progress alone
    limit 1000
  ) o;
  return names;
end $$;
revoke execute on function public.photo_sweep(text) from public, anon, authenticated;
grant execute on function public.photo_sweep(text) to service_role;

-- Create the token and URL once, server-side (the value never leaves the database).
do $$
begin
  if to_regclass('vault.secrets') is not null then
    if not exists (select 1 from vault.secrets where name = 'photo_sweep_token') then
      perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'photo_sweep_token', 'Token pg_cron sends to photo-sweep');
    end if;
    if not exists (select 1 from vault.secrets where name = 'photo_sweep_url') then
      perform vault.create_secret('https://edfmfuavmqmrdsjeqjsu.supabase.co/functions/v1/photo-sweep', 'photo_sweep_url', 'photo-sweep Edge Function URL');
    end if;
  end if;
end $$;
