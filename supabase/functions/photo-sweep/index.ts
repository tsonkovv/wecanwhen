// Photo of the day purge (WCW-061). Run daily by pg_cron (migration
// 20261215050000_day_photos.sql). Drops expired photo rows and deletes files
// that no longer have a row (expired, removed, account or space deleted)
// through the Storage API, which SQL is not allowed to do.
//
// Secrets come from Edge Function environment variables, never from the repo:
//   PHOTO_SWEEP_TOKEN   long random string; the cron job sends it as x-sweep-token
//                       (same value as the Vault secret photo_sweep_token)
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
import { createClient } from "npm:@supabase/supabase-js@2";

const env = (k: string) => {
  const v = Deno.env.get(k);
  if (!v) throw new Error(`missing env ${k}`);
  return v;
};
const token = env("PHOTO_SWEEP_TOKEN");
if (token.length < 32) throw new Error("PHOTO_SWEEP_TOKEN must be at least 32 characters");
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

const enc = new TextEncoder();
async function sameToken(given: string): Promise<boolean> {
  const [a, b] = await Promise.all([given, token].map((s) => crypto.subtle.digest("SHA-256", enc.encode(s))));
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  if (!(await sameToken(req.headers.get("x-sweep-token") ?? ""))) return new Response("Forbidden", { status: 403 });
  let removed = 0;
  // Up to 10 rounds of 1000 files per run; the rest waits for tomorrow.
  for (let round = 0; round < 10; round++) {
    const { data, error } = await db.rpc("photo_sweep");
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
