/**
 * WCW-081: founder access. A user listed in private.comp_users gets Pro on every
 * shared space they own, until revoked. Spaces they only joined, and personal
 * spaces, are unaffected. Billing rows stay untouched. Fictional users only.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";

const DB = process.env.WCW_TEST_DATABASE_URL;
if (process.env.WCW_REQUIRE_DB_TESTS && !DB) throw new Error("WCW_TEST_DATABASE_URL is required (scripts/pg-local.sh start)");

describe.skipIf(!DB)("founder access (Postgres)", () => {
  let pool: pg.Pool;
  beforeAll(() => { pool = new pg.Pool({ connectionString: DB }); });
  afterAll(async () => { await pool?.end(); });

  async function as<T = Record<string, unknown>>(uid: string, sql: string, params: unknown[] = []): Promise<T[]> {
    const c = await pool.connect();
    try {
      await c.query("begin");
      await c.query("set local role authenticated");
      await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: uid, role: "authenticated" })]);
      const r = await c.query(sql, params);
      await c.query("commit");
      return r.rows as T[];
    } catch (e) {
      await c.query("rollback");
      throw e;
    } finally {
      c.release();
    }
  }
  async function newUser(name: string): Promise<string> {
    const r = await pool.query("insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id", [
      `${name.toLowerCase()}-${Math.random().toString(36).slice(2)}@example.test`,
      { display_name: name },
    ]);
    return r.rows[0].id;
  }
  const createSpace = async (uid: string, name: string, kind = "couple") =>
    (await as<{ id: string }>(uid, "select public.create_space($1, $2::public.space_kind, $3) as id", [name, kind, []]))[0].id;
  const pro = async (space: string) => (await pool.query("select private.space_is_pro($1) p", [space])).rows[0].p as boolean;

  it("owned shared spaces are Pro while the grant stands; joined and personal ones are not", async () => {
    const founder = await newUser("Robin");
    const other = await newUser("Alex");
    const owned = await createSpace(founder, "Home");
    const later = await createSpace(founder, "Trip", "travel");
    const theirs = await createSpace(other, "Friends", "friends");
    const personal = await createSpace(founder, "Mine", "personal").catch(() => null);
    expect(await pro(owned)).toBe(false);

    await pool.query("insert into private.comp_users (user_id) values ($1)", [founder]);
    expect(await pro(owned)).toBe(true);
    expect(await pro(later)).toBe(true);
    expect(await pro(theirs)).toBe(false);
    if (personal) expect(await pro(personal)).toBe(false);
    // The app reads it through the member-only status call.
    const st = await as<{ s: { pro: boolean; member_cap: number } }>(founder, "select public.space_billing_status($1) s", [owned]);
    expect(st[0].s.pro).toBe(true);
    expect(st[0].s.member_cap).toBe((await pool.query("select private.pro_cap() n")).rows[0].n);
    // No billing rows were made.
    expect((await pool.query("select count(*)::int n from private.space_subscriptions where space_id = any($1)", [[owned, later]])).rows[0].n).toBe(0);
    // Signed-in users can't read or write the list.
    await expect(as(founder, "select * from private.comp_users")).rejects.toThrow();

    await pool.query("update private.comp_users set revoked_at = now() where user_id = $1", [founder]);
    expect(await pro(owned)).toBe(false);
  });
});
