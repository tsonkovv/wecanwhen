// User email sender (WCW-125, WCW-D87). pg_cron calls this every 10 minutes
// with the Vault secret email_cron_secret as a Bearer token (see the
// user_emails migration). Wording and design live in ../_shared/email.ts; the
// Hostinger call lives in ../_shared/mailer.ts; this file only moves data.
//
// Secrets (Supabase → Edge Functions → Secrets, never in the repo):
//   HOSTINGER_MAIL_TOKEN   Hostinger hPanel → Emails → Agentic Mail → API access,
//                          scoped to the one sending mailbox
//   EMAIL_FROM             optional: the sending address, if the token reaches
//                          more than one mailbox
// SUPABASE_DB_URL is provided by Supabase.
import postgres from "npm:postgres@3";
import { FROM_NAME, renderEmail, type EmailKind } from "../_shared/email.ts";
import { hostingerMailer } from "../_shared/mailer.ts";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { max: 2, prepare: false, idle_timeout: 20 });

/** Runs as service_role, like push-send: the private email functions allow nobody else. */
async function call<T = Record<string, unknown>>(q: (tx: postgres.TransactionSql) => Promise<T[]>): Promise<T[]> {
  return await sql.begin(async (tx) => {
    await tx.unsafe("set local role service_role");
    return await q(tx);
  }) as T[];
}

async function secret(name: string): Promise<string | null> {
  const [r] = await call<{ v: string | null }>((tx) => tx`select private.email_secret(${name}) as v`);
  return r?.v ?? null;
}

type Row = { id: string | number; kind: EmailKind; email: string; name: string; space_name: string | null; ends_at: Date | string | null; lifetime: boolean };

async function run(): Promise<Record<string, number | string>> {
  const token = Deno.env.get("HOSTINGER_MAIL_TOKEN");
  // No token yet: leave the queue alone so nothing is lost or marked failed.
  if (!token) return { skipped: "HOSTINGER_MAIL_TOKEN is not set" };
  const [{ n: queued }] = await call<{ n: number }>((tx) => tx`select private.email_scan() as n`);
  const rows = await call<Row>((tx) => tx`select * from private.email_due(100)`);
  const stats = { queued, due: rows.length, sent: 0, retry: 0, failed: 0 };
  if (!rows.length) return stats;

  const mailer = await hostingerMailer(fetch, token, FROM_NAME, Deno.env.get("EMAIL_FROM") || undefined);
  for (const r of rows) {
    const endsAt = r.ends_at instanceof Date ? r.ends_at.toISOString() : r.ends_at ?? undefined;
    const m = renderEmail(r.kind, { name: r.name, spaceName: r.space_name ?? undefined, endsAt, lifetime: r.lifetime });
    const res = await mailer.send({ to: r.email, ...m });
    if (res.ok) stats.sent++; else if (res.retry) stats.retry++; else stats.failed++;
    await call((tx) => tx`select private.email_finish(${r.id}::bigint, ${res.ok}, ${res.ok ? false : res.retry}, ${res.ok ? null : res.error})`);
  }
  return stats;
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
  const expected = await secret("email_cron_secret");
  if (!expected || !token || !same(token, expected)) return new Response("Unauthorized", { status: 401 });
  try {
    return Response.json({ ok: true, ...(await run()) });
  } catch (e) {
    console.error("email-send failed", e instanceof Error ? e.message : e);
    return Response.json({ ok: false }, { status: 500 });
  }
});
