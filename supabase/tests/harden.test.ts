/**
 * WCW-036 hardening, the concurrent cases (harden_test.sql covers the rest):
 * two requests at once cannot both pass the seat count, and deleting an
 * account cannot remove a space that someone is joining at that moment. An
 * invite link lets one person in, however many open it at once (WCW-274).
 * Runs against a real Postgres with every migration applied
 * (scripts/pg-local.sh). Fictional users only.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";

const DB = process.env.WCW_TEST_DATABASE_URL;
if (process.env.WCW_REQUIRE_DB_TESTS && !DB) throw new Error("WCW_TEST_DATABASE_URL is required (scripts/pg-local.sh start)");

describe.skipIf(!DB)("hardening under concurrency (Postgres)", () => {
  let pool: pg.Pool;

  /** Opens a transaction acting as uid; the caller commits or rolls back. */
  async function begin(uid: string): Promise<pg.PoolClient> {
    const c = await pool.connect();
    await c.query("begin");
    await c.query("set local role authenticated");
    await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: uid, role: "authenticated" })]);
    return c;
  }
  async function as<T = Record<string, unknown>>(uid: string, sql: string, params: unknown[] = []): Promise<T[]> {
    const c = await begin(uid);
    try {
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
  const createSpace = async (uid: string, name: string, people: string[] = []) =>
    (await as<{ id: string }>(uid, "select public.create_space($1, 'friends', $2) as id", [name, people]))[0].id;
  const invite = async (uid: string, space: string, member: string | null = null) =>
    (await as<{ t: string }>(uid, "select public.create_invitation($1, $2) as t", [space, member]))[0].t;
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

  beforeAll(() => {
    pool = new pg.Pool({ connectionString: DB, max: 6 });
  });
  afterAll(async () => {
    await pool?.end();
  });

  it("serializes seat counting: a second invite waits for the first", async () => {
    const ana = await newUser("Ana");
    const space = await createSpace(ana, "Seats");
    const first = await begin(ana);
    const second = await begin(ana);
    try {
      await first.query("select public.create_invitation($1)", [space]);
      await second.query("set local lock_timeout = '300ms'");
      await expect(second.query("select public.create_invitation($1)", [space])).rejects.toThrow(/lock timeout/);
    } finally {
      await first.query("rollback");
      await second.query("rollback");
      first.release();
      second.release();
    }
  });

  it("fills the last seat once when two invites race for it", async () => {
    const ben = await newUser("Ben");
    // 1 owner + 2 named people = 3 of 4 Free seats
    const space = await createSpace(ben, "Last seat", ["P1", "P2"]);
    const results = await Promise.allSettled([invite(ben, space), invite(ben, space), invite(ben, space)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const used = (await pool.query("select private.seats_used($1) as n", [space])).rows[0].n;
    expect(used).toBe(4);
  });

  it("does not delete a space someone is joining while the owner deletes their account", async () => {
    const cy = await newUser("Cy");
    const dee = await newUser("Dee");
    const space = await createSpace(cy, "Joining", ["Dee"]);
    const dee_m = (await pool.query("select id from public.space_members where space_id = $1 and display_name = 'Dee'", [space])).rows[0].id;
    const tok = await invite(cy, space, dee_m);

    const joining = await begin(dee);
    await joining.query("select public.claim_invitation($1)", [tok]); // not committed yet
    // Expected from the start: the refusal can reach us before the answer to the commit does.
    const refused = expect(as(cy, "select public.delete_my_account()")).rejects.toThrow(/others use/);
    await sleep(300);
    await joining.query("commit");
    joining.release();

    await refused;
    expect((await pool.query("select count(*)::int n from public.spaces where id = $1", [space])).rows[0].n).toBe(1);
    expect((await pool.query("select user_id from public.space_members where id = $1", [dee_m])).rows[0].user_id).toBe(dee);
  });

  const claim = "select public.claim_invitation($1) as id";
  const seatOf = async (space: string, name: string): Promise<string> =>
    (await pool.query("select id from public.space_members where space_id = $1 and display_name = $2", [space, name])).rows[0].id;

  it("lets one of two people in when both open a link at once, and that person's second phone too (WCW-274)", async () => {
    const eva = await newUser("Eva"), finn = await newUser("Finn"), gus = await newUser("Gus");
    const space = await createSpace(eva, "One link", ["Uncle F"]);
    const seat = await seatOf(space, "Uncle F");
    const tok = await invite(eva, space, seat);

    const joining = await begin(finn);
    await joining.query(claim, [tok]); // not committed yet
    const others = Promise.all([
      expect(as(gus, claim, [tok])).rejects.toThrow("This invite link is invalid or has expired"),
      expect(as(finn, claim, [tok])).resolves.toEqual([{ id: space }]),
      expect(as(eva, claim, [tok])).resolves.toEqual([{ id: space }]),
    ]);
    await sleep(300);
    await joining.query("commit");
    joining.release();

    await others;
    expect((await pool.query("select count(*)::int n from public.space_members where space_id = $1", [space])).rows[0].n).toBe(2);
    expect((await pool.query("select user_id from public.space_members where id = $1", [seat])).rows[0].user_id).toBe(finn);
    expect((await pool.query("select claimed_by from public.invitations where space_id = $1", [space])).rows).toEqual([{ claimed_by: finn }]);
  });

  it("leaves a second link alone when somebody comes in with another one at that moment (WCW-274)", async () => {
    const hana = await newUser("Hana"), ivo = await newUser("Ivo");
    const space = await createSpace(hana, "Two links", ["Ivo", "Uncle J"]);
    const [his, uncles] = [await invite(hana, space, await seatOf(space, "Ivo")), await invite(hana, space, await seatOf(space, "Uncle J"))];

    const joining = await begin(ivo);
    await joining.query(claim, [his]); // not committed yet
    const other = expect(as(ivo, claim, [uncles])).resolves.toEqual([{ id: space }]);
    await sleep(300);
    await joining.query("commit");
    joining.release();

    await other;
    expect((await pool.query("select count(*)::int n from public.space_members where space_id = $1 and user_id = $2", [space, ivo])).rows[0].n).toBe(1);
    const jan = await newUser("Jan"); // whom the second link is for
    expect(await as(jan, claim, [uncles])).toEqual([{ id: space }]);
  });
});
