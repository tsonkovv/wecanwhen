/**
 * WCW-142: opened checkouts counted per moment (`/app/pro?from=`). Members only,
 * known moments only, aggregate counts unreadable from the API. Fictional users only.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";

const DB = process.env.WCW_TEST_DATABASE_URL;
if (process.env.WCW_REQUIRE_DB_TESTS && !DB) throw new Error("WCW_TEST_DATABASE_URL is required (scripts/pg-local.sh start)");

describe.skipIf(!DB)("checkout moments (Postgres)", () => {
  let pool: pg.Pool;
  beforeAll(() => { pool = new pg.Pool({ connectionString: DB }); });
  afterAll(async () => { await pool?.end(); });

  async function as<T = Record<string, unknown>>(uid: string | null, sql: string, params: unknown[] = []): Promise<T[]> {
    const c = await pool.connect();
    try {
      await c.query("begin");
      await c.query(`set local role ${uid ? "authenticated" : "anon"}`);
      if (uid) await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: uid, role: "authenticated" })]);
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
  const count = async (moment: string) =>
    Number((await pool.query("select coalesce(sum(n), 0) n from public.pro_checkout_moments where moment = $1", [moment])).rows[0].n);

  it("a member counts an opened checkout under its moment; others and unknown moments are refused", async () => {
    const owner = await newUser("Robin");
    const stranger = await newUser("Alex");
    const space = (await as<{ id: string }>(owner, "select public.create_space('Home', 'household'::public.space_kind, '{}') as id"))[0].id;

    const before = await count("trial_ending");
    await as(owner, "select public.count_checkout_opened($1, 'trial_ending')", [space]);
    await as(owner, "select public.count_checkout_opened($1, 'trial_ending')", [space]);
    expect(await count("trial_ending")).toBe(before + 2);
    const direct = await count("direct");
    await as(owner, "select public.count_checkout_opened($1, 'direct')", [space]);
    expect(await count("direct")).toBe(direct + 1);

    await expect(as(owner, "select public.count_checkout_opened($1, 'evil')", [space])).rejects.toThrow(/unknown moment/);
    await expect(as(stranger, "select public.count_checkout_opened($1, 'chip')", [space])).rejects.toThrow(/Not allowed/);
    await expect(as(null, "select public.count_checkout_opened($1, 'chip')", [space])).rejects.toThrow();
    await expect(as(owner, "select * from public.pro_checkout_moments")).rejects.toThrow(/permission/);
    await expect(as(owner, "select * from private.checkout_by_moment")).rejects.toThrow();
    const report = await pool.query("select checkout_opened from private.checkout_by_moment where moment = 'trial_ending' and day = (now() at time zone 'utc')::date");
    expect(Number(report.rows[0].checkout_opened)).toBeGreaterThanOrEqual(2);
  });
});
