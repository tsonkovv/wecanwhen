// Push sender (WCW-059, WCW-D66). pg_cron calls this every 5 minutes with the
// Vault secret push_cron_secret as a Bearer token (see the push_notifications
// migration). Rules live in ../_shared/notify.ts; this file only moves data.
//
// Secrets: none in env or repo. The VAPID key pair is created here on the first
// run and kept in Supabase Vault (push_vapid_private / push_vapid_public).
// SUPABASE_DB_URL is provided by Supabase.
import postgres from "npm:postgres@3";
import webpush from "npm:web-push@3.6.7";
import { decide, openUrl, safeUrl, TYPE_OF, type Item, type NotifyType, type Prefs } from "../_shared/notify.ts";

const SUBJECT = "mailto:support@wecanwhen.app";
const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { max: 2, prepare: false, idle_timeout: 20 });

/** Runs as service_role, like hq-api: the private push functions allow nobody else. */
async function call<T = Record<string, unknown>>(q: (tx: postgres.TransactionSql) => Promise<T[]>): Promise<T[]> {
  return await sql.begin(async (tx) => {
    await tx.unsafe("set local role service_role");
    return await q(tx);
  }) as T[];
}

async function secret(name: string): Promise<string | null> {
  const [r] = await call<{ v: string | null }>((tx) => tx`select private.push_secret(${name}) as v`);
  return r?.v ?? null;
}

async function vapid(): Promise<{ publicKey: string; privateKey: string }> {
  let pub = await secret("push_vapid_public");
  let priv = await secret("push_vapid_private");
  if (!pub || !priv) {
    const k = webpush.generateVAPIDKeys();
    await call((tx) => tx`select private.push_save_keys(${k.publicKey}, ${k.privateKey})`);
    pub = await secret("push_vapid_public");
    priv = await secret("push_vapid_private");
  }
  if (!pub || !priv) throw new Error("VAPID keys unavailable");
  return { publicKey: pub, privateKey: priv };
}

type Row = Item & { user_id: string; pro: boolean; prefs: Partial<Prefs>; day: string | null; sent: number; digest_on: string | null };
const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : v == null ? null : String(v));
const date = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : v == null ? null : String(v).slice(0, 10));

async function run(): Promise<Record<string, number>> {
  const keys = await vapid();
  webpush.setVapidDetails(SUBJECT, keys.publicKey, keys.privateKey);
  await call((tx) => tx`select private.push_scan()`);
  const rows = await call<Row>((tx) => tx`select * from private.push_due(1000)`);
  const byUser = new Map<string, Row[]>();
  for (const r of rows) byUser.set(r.user_id, [...(byUser.get(r.user_id) ?? []), r]);

  const stats = { people: byUser.size, sent: 0, devices: 0, gone: 0, failed: 0, dropped: 0 };
  const now = new Date();
  for (const [user, list] of byUser) {
    const first = list[0];
    const items: Item[] = list.map((r) => ({
      id: Number(r.id), kind: r.kind, space_name: r.space_name, subject: r.subject, detail: r.detail,
      at: iso(r.at), url: r.url, due_at: iso(r.due_at)!, expires_at: iso(r.expires_at),
    }));
    const d = decide(items, { now, pro: first.pro, prefs: first.prefs, day: date(first.day), sent: first.sent, digestOn: date(first.digest_on) });
    for (const why of new Set(d.dropped.map((x) => x.why))) {
      const ids = d.dropped.filter((x) => x.why === why).map((x) => x.id);
      await call((tx) => tx`select private.push_finish(${ids}::bigint[], ${why})`);
      stats.dropped += ids.length;
    }
    // WCW-203: per-type counts (numbers only, no people) for the kill rule. Capped = the person's own daily limit cut it.
    const capped = d.dropped.filter((x) => x.why === "capped").map((x) => TYPE_OF[items.find((i) => i.id === x.id)!.kind]);
    await countTypes(capped, "capped");
    if (!d.message) continue;
    const devices = await call<{ id: string; endpoint: string; p256dh: string; auth: string }>((tx) => tx`select * from private.push_devices(${user})`);
    const payload = JSON.stringify({ title: d.message.title, body: d.message.body, url: openUrl(safeUrl(d.message.url), d.message.types), tag: d.message.tag, types: d.message.types });
    let delivered = false;
    for (const dev of devices) {
      stats.devices++;
      try {
        await webpush.sendNotification({ endpoint: dev.endpoint, keys: { p256dh: dev.p256dh, auth: dev.auth } }, payload, {
          TTL: d.message.ttl, urgency: d.message.urgency, topic: d.message.tag.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32),
        });
        delivered = true;
        await call((tx) => tx`select private.push_device_result(${dev.id}::uuid, false, true)`);
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode ?? 0;
        const gone = code === 404 || code === 410;
        if (gone) stats.gone++; else stats.failed++;
        await call((tx) => tx`select private.push_device_result(${dev.id}::uuid, ${gone}, false)`);
      }
    }
    await call((tx) => tx`select private.push_finish(${d.sent}::bigint[], ${delivered ? "sent" : "no_device"})`);
    if (delivered) {
      stats.sent++;
      await call((tx) => tx`select private.push_count(${user}::uuid, ${d.localDate}::date, ${d.roundup})`);
      await countTypes(d.message.types, "sent");
    }
  }
  return stats;
}

/** Adds one per type to private.notify_counts (WCW-203). Never fails a run. */
async function countTypes(types: NotifyType[], what: "sent" | "capped") {
  const list = [...new Set(types)];
  if (!list.length) return;
  try {
    await call((tx) => tx`select private.notify_count_many(${list}::text[], ${what})`);
  } catch (e) {
    console.error("notify count failed", e instanceof Error ? e.message : e);
  }
}

function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let x = 0;
  for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return x === 0;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const expected = await secret("push_cron_secret");
  if (!expected || !token || !same(token, expected)) return new Response("Unauthorized", { status: 401 });
  try {
    const stats = await run();
    return Response.json({ ok: true, ...stats });
  } catch (e) {
    console.error("push-send failed", e instanceof Error ? e.message : e);
    return Response.json({ ok: false }, { status: 500 });
  }
});
