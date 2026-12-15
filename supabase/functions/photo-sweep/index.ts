// Photo of the day purge (WCW-064). Run daily by pg_cron (migration
// 20261215050000_day_photos.sql). Drops expired photo rows and deletes files
// that no longer have a row (expired, removed, account or space deleted)
// through the Storage API, which SQL is not allowed to do.
//
// The token pg_cron sends (x-sweep-token) is the Vault secret photo_sweep_token;
// photo_sweep(p_token) checks it in the database, so no secret is copied into
// this function's settings. SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are
// provided by Supabase.
import { createClient } from "npm:@supabase/supabase-js@2";

const env = (k: string) => {
  const v = Deno.env.get(k);
  if (!v) throw new Error(`missing env ${k}`);
  return v;
};
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const token = req.headers.get("x-sweep-token") ?? "";
  if (token.length < 32) return new Response("Forbidden", { status: 403 });
  let removed = 0;
  // Up to 10 rounds of 1000 files per run; the rest waits for tomorrow.
  for (let round = 0; round < 10; round++) {
    const { data, error } = await db.rpc("photo_sweep", { p_token: token });
    if (error?.code === "28000") return new Response("Forbidden", { status: 403 });
    if (error) return Response.json({ ok: false, removed, error: error.message }, { status: 500 });
    const names = (data ?? []) as string[];
    if (!names.length) break;
    const res = await db.storage.from("day-photos").remove(names);
    if (res.error) return Response.json({ ok: false, removed, error: res.error.message }, { status: 500 });
    removed += names.length;
    if (names.length < 1000) break;
  }
  return Response.json({ ok: true, removed });
});
