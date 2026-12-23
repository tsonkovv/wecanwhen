/**
 * WCW-218 / WCW-D132: the night prints are part of Pro. Runs against a real
 * Postgres with every migration applied (scripts/pg-local.sh). Fictional users only.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";

const DB = process.env.WCW_TEST_DATABASE_URL;
if (process.env.WCW_REQUIRE_DB_TESTS && !DB) throw new Error("WCW_TEST_DATABASE_URL is required (scripts/pg-local.sh start)");

describe.skipIf(!DB)("Pro profile pictures (Postgres)", () => {
  let pool: pg.Pool;
  beforeAll(() => { pool = new pg.Pool({ connectionString: DB, max: 2 }); });
  afterAll(() => pool.end());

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
  const newUser = async () =>
    (await pool.query("insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id", [
      `ava-${Math.random().toString(36).slice(2)}@example.test`, { display_name: "Ava" },
    ])).rows[0].id as string;
  const save = async (uid: string, avatar: string | null, name = "Ava") =>
    (await as<{ avatar: string | null; display_name: string }>(uid, "update public.profiles set avatar = $2, display_name = $3 where id = $1 returning avatar, display_name", [uid, avatar, name]))[0];

  it("Free: day prints save, a night print leaves the old picture and still saves the name", async () => {
    const u = await newUser();
    expect((await save(u, "tortoise")).avatar).toBe("tortoise");
    expect(await save(u, "stag", "Ava B")).toEqual({ avatar: "tortoise", display_name: "Ava B" });
  });

  it("Pro: a night print saves and shows in the space; it stays when Pro ends, but can't be picked again", async () => {
    const u = await newUser();
    const [{ id: space }] = await as<{ id: string }>(u, "select public.create_space('Home', 'family'::public.space_kind, '{}') as id");
    const sub = `sub_av${Math.random().toString(36).slice(2, 10)}`;
    await pool.query(
      `insert into private.space_subscriptions (stripe_subscription_id, space_id, sponsor_id, stripe_customer_id, price_lookup_key,
         billing_interval, currency, unit_amount_minor, status, stripe_created_at, synced_at)
       values ($1, $2, $3, 'cus_av', 'wcw_pro_monthly_eur', 'month', 'EUR', 699, 'active', now(), now())`, [sub, space, u]);
    expect((await save(u, "whale")).avatar).toBe("whale");
    expect((await pool.query("select avatar from public.space_members where user_id = $1 and space_id = $2", [u, space])).rows).toEqual([{ avatar: "whale" }]);

    await pool.query("update private.space_subscriptions set status = 'canceled' where stripe_subscription_id = $1", [sub]);
    expect(await save(u, "whale", "Ava C")).toEqual({ avatar: "whale", display_name: "Ava C" });
    expect((await save(u, "swan")).avatar).toBe("whale");
    expect((await save(u, "fox")).avatar).toBe("fox");
    expect((await save(u, "whale")).avatar).toBe("fox");
  });
});
