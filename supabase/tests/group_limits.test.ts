/**
 * WCW-D71 / WCW-D72: Free is one space of up to 4 people and one of up to 2;
 * a Pro space holds 8 and doesn't count toward the 2. Spaces already over the
 * limit keep everyone. Runs against a real Postgres with every migration
 * applied (scripts/pg-local.sh). Fictional users only.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";

const DB = process.env.WCW_TEST_DATABASE_URL;
if (process.env.WCW_REQUIRE_DB_TESTS && !DB) throw new Error("WCW_TEST_DATABASE_URL is required (scripts/pg-local.sh start)");

describe.skipIf(!DB)("free and Pro group sizes (Postgres)", () => {
  let pool: pg.Pool;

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
  const createSpace = async (uid: string, name: string, people: string[] = [], kind = "family") =>
    (await as<{ id: string }>(uid, "select public.create_space($1, $2::public.space_kind, $3) as id", [name, kind, people]))[0].id;
  const addPerson = (uid: string, space: string, name: string) =>
    as(uid, "insert into public.space_members (space_id, display_name) values ($1, $2) returning id", [space, name]);
  const count = async (space: string) =>
    (await pool.query("select count(*)::int n from public.space_members where space_id = $1", [space])).rows[0].n as number;
  const cap = async (space: string) => (await pool.query("select private.member_cap($1) n", [space])).rows[0].n as number;
  /** Pro switched on directly in the billing table (the webhook path is covered in billing.test.ts). */
  async function makePro(owner: string, space: string) {
    const id = `sub_gl${Math.random().toString(36).slice(2, 10)}`;
    await pool.query(
      `insert into private.space_subscriptions (stripe_subscription_id, space_id, sponsor_id, stripe_customer_id, price_lookup_key,
         billing_interval, currency, unit_amount_minor, status, stripe_created_at, synced_at)
       values ($1, $2, $3, 'cus_gl', 'wcw_pro_monthly_eur', 'month', 'EUR', 499, 'active', now(), now())`, [id, space, owner]);
  }
  /** A space as it may exist from before the smaller limits: people added past today's cap. */
  async function legacySpace(owner: string, name: string, people: string[]): Promise<string> {
    const s = await createSpace(owner, name);
    const c = await pool.connect();
    try {
      await c.query("begin");
      await c.query("set local session_replication_role = replica"); // skips the seat trigger, as old data would have
      for (const p of people) await c.query("insert into public.space_members (space_id, display_name) values ($1, $2)", [s, p]);
      await c.query("commit");
    } finally {
      c.release();
    }
    return s;
  }

  beforeAll(() => {
    pool = new pg.Pool({ connectionString: DB, max: 4 });
  });
  afterAll(async () => {
    await pool?.end();
  });

  it("gives one Free space of up to 4 and one of up to 2", async () => {
    const ana = await newUser("Ana");
    const family = await createSpace(ana, "Family", ["Ben", "Cy", "Dee"]);
    expect(await cap(family)).toBe(4);
    await expect(addPerson(ana, family, "Eli")).rejects.toThrow(/holds up to 4 people on Free\. Pro makes room for 8/);
    const pair = await createSpace(ana, "Us", [], "couple");
    expect(await cap(pair)).toBe(2);
    await addPerson(ana, pair, "Fay");
    await expect(addPerson(ana, pair, "Gus")).rejects.toThrow(/holds up to 2 people on Free/);
    await expect(as(ana, "select public.create_invitation($1)", [pair])).rejects.toThrow(/holds up to 2 people on Free/);
    await expect(createSpace(ana, "Third")).rejects.toThrow(/one of up to 4 people and one of up to 2/);
    expect(await count(family)).toBe(4);
    expect(await count(pair)).toBe(2);
  });

  it("does not let a new space take people past 2 when the other is already large", async () => {
    const hal = await newUser("Hal");
    await createSpace(hal, "Family", ["A", "B"]);
    await expect(createSpace(hal, "Friends", ["X", "Y"], "friends")).rejects.toThrow(/up to 2 people on Free/);
  });

  it("keeps everyone in a space already over the limit; only new people stop", async () => {
    const ivy = await newUser("Ivy");
    const big = await legacySpace(ivy, "Old crew", ["P2", "P3", "P4", "P5", "P6", "P7"]);
    expect(await count(big)).toBe(7);
    await expect(addPerson(ivy, big, "P8")).rejects.toThrow(/space is full/);
    await expect(as(ivy, "select public.create_invitation($1)", [big])).rejects.toThrow(/space is full/);
    expect(await as(ivy, "update public.spaces set name = 'Still here' where id = $1 returning id", [big])).toHaveLength(1);
    expect(await as(ivy, "insert into public.notes (space_id, body) values ($1, 'Still works') returning id", [big])).toHaveLength(1);
    expect(await count(big)).toBe(7);
    const pair = await createSpace(ivy, "Us", [], "couple");
    expect(await cap(pair)).toBe(2);
  });

  it("refuses to bring back a second large Free space from the archive", async () => {
    const jo = await newUser("Jo");
    const a = await createSpace(jo, "A", ["P1", "P2"]);
    await as(jo, "update public.spaces set archived_at = now() where id = $1", [a]);
    await createSpace(jo, "B", ["Q1", "Q2"]);
    await expect(as(jo, "update public.spaces set archived_at = null where id = $1", [a])).rejects.toThrow(/one of up to 2/);
  });

  it("a Pro space holds 8 and doesn't count toward the 2 Free spaces", async () => {
    const kim = await newUser("Kim");
    const family = await createSpace(kim, "Family", ["A", "B", "C"]);
    await createSpace(kim, "Us", [], "couple");
    await makePro(kim, family);
    expect(await cap(family)).toBe(8);
    for (const p of ["D", "E", "F", "G"]) await addPerson(kim, family, p);
    await expect(addPerson(kim, family, "H")).rejects.toThrow(/Pro spaces hold up to 8 people/);
    // the Pro space no longer takes a Free slot or the large size
    const crew = await createSpace(kim, "Crew", ["X", "Y", "Z"], "friends");
    expect(await count(crew)).toBe(4);
    expect(await cap(crew)).toBe(4);
  });
});
