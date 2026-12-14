/**
 * QA-02 (WCW-004): the Free cap of 2 owned shared spaces holds across archive,
 * unarchive and ownership transfer, and archived spaces are read-only for
 * content. Runs against a real Postgres with every migration applied
 * (scripts/pg-local.sh). Fictional users only.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";

const DB = process.env.WCW_TEST_DATABASE_URL;
if (process.env.WCW_REQUIRE_DB_TESTS && !DB) throw new Error("WCW_TEST_DATABASE_URL is required (scripts/pg-local.sh start)");

describe.skipIf(!DB)("owned shared space cap and archived spaces (Postgres)", () => {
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
  /** Adds a person with an account directly, as claim_invitation would. */
  async function addAccount(space: string, uid: string, name: string, role: "admin" | "member"): Promise<string> {
    const c = await pool.connect();
    try {
      await c.query("begin");
      await c.query("set local wcw.claiming = 'on'");
      const r = await c.query(
        "insert into public.space_members (space_id, user_id, display_name, role) values ($1, $2, $3, $4) returning id", [space, uid, name, role]);
      await c.query("commit");
      return r.rows[0].id;
    } finally {
      c.release();
    }
  }
  const createSpace = async (uid: string, name: string) =>
    (await as<{ id: string }>(uid, "select public.create_space($1, 'friends') as id", [name]))[0].id;
  const setArchived = (uid: string, space: string, archived: boolean) =>
    as(uid, `update public.spaces set archived_at = ${archived ? "now()" : "null"} where id = $1 returning id`, [space]);
  const activeOwned = async (uid: string) =>
    (await pool.query("select count(*)::int as n from public.spaces where owner_id = $1 and kind <> 'personal' and archived_at is null", [uid]))
      .rows[0].n as number;

  beforeAll(() => {
    pool = new pg.Pool({ connectionString: DB, max: 4 });
  });
  afterAll(async () => {
    await pool?.end();
  });

  it("refuses the archive → create → unarchive bypass from the QA-02 repro", async () => {
    const ana = await newUser("Ana");
    const a = await createSpace(ana, "A");
    const b = await createSpace(ana, "B");
    await setArchived(ana, a, true);
    await setArchived(ana, b, true);
    await createSpace(ana, "C");
    await createSpace(ana, "D");
    await expect(setArchived(ana, a, false)).rejects.toThrow(/Free limit/);
    await expect(setArchived(ana, b, false)).rejects.toThrow(/Free limit/);
    expect(await activeOwned(ana)).toBe(2);
  });

  it("allows unarchiving while under the cap, then refuses at the cap", async () => {
    const ben = await newUser("Ben");
    const a = await createSpace(ben, "A");
    await setArchived(ben, a, true);
    const b = await createSpace(ben, "B");
    expect(await setArchived(ben, a, false)).toHaveLength(1); // 2 active: allowed
    await setArchived(ben, b, true);
    await createSpace(ben, "C");
    await expect(setArchived(ben, b, false)).rejects.toThrow(/Free limit/);
    expect(await activeOwned(ben)).toBe(2);
  });

  it("checks the owner's count when an admin unarchives", async () => {
    const cleo = await newUser("Cleo");
    const dan = await newUser("Dan");
    const a = await createSpace(cleo, "A");
    await addAccount(a, dan, "Dan", "admin");
    await setArchived(dan, a, true);
    await createSpace(cleo, "B");
    await createSpace(cleo, "C");
    await expect(setArchived(dan, a, false)).rejects.toThrow(/Free limit/);
    expect(await activeOwned(cleo)).toBe(2);
  });

  it("keeps renaming and archiving of active spaces working", async () => {
    const eli = await newUser("Eli");
    const a = await createSpace(eli, "A");
    await createSpace(eli, "B");
    expect(await as(eli, "update public.spaces set name = 'Renamed' where id = $1 returning id", [a])).toHaveLength(1);
    expect(await setArchived(eli, a, true)).toHaveLength(1);
  });

  it("concurrent unarchives cannot both pass the count", async () => {
    const fay = await newUser("Fay");
    const a = await createSpace(fay, "A");
    const b = await createSpace(fay, "B");
    await setArchived(fay, a, true);
    await setArchived(fay, b, true);
    await createSpace(fay, "C");
    const results = await Promise.allSettled([setArchived(fay, a, false), setArchived(fay, b, false)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await activeOwned(fay)).toBe(2);
  });

  it("transfer of an archived space does not count against the new owner until unarchived", async () => {
    const gia = await newUser("Gia");
    const hal = await newUser("Hal");
    const a = await createSpace(gia, "A");
    const m = await addAccount(a, hal, "Hal", "member");
    await createSpace(hal, "H1");
    await createSpace(hal, "H2");
    await expect(as(gia, "select public.transfer_ownership($1, $2)", [a, m])).rejects.toThrow(/Free limit/);
    await setArchived(gia, a, true);
    await as(gia, "select public.transfer_ownership($1, $2)", [a, m]);
    await expect(setArchived(hal, a, false)).rejects.toThrow(/Free limit/);
    expect(await activeOwned(hal)).toBe(2);
  });

  it("makes archived spaces read-only for content but keeps read and delete", async () => {
    const ivy = await newUser("Ivy");
    const a = await createSpace(ivy, "A");
    const note = (await as<{ id: string }>(ivy, "insert into public.notes (space_id, body) values ($1, 'Keys under the mat') returning id", [a]))[0].id;
    await as(ivy, "insert into public.tasks (space_id, title) values ($1, 'Water plants')", [a]);
    await setArchived(ivy, a, true);

    await expect(as(ivy, "insert into public.notes (space_id, body) values ($1, 'New')", [a])).rejects.toThrow(/row-level security/);
    await expect(as(ivy, "insert into public.shopping_items (space_id, title) values ($1, 'Bread')", [a])).rejects.toThrow(/row-level security/);
    await expect(as(ivy, "insert into public.space_members (space_id, display_name) values ($1, 'Jo')", [a])).rejects.toThrow(/row-level security/);
    expect(await as(ivy, "update public.notes set body = 'Edited' where id = $1 returning id", [note])).toHaveLength(0);
    expect(await as(ivy, "select id from public.notes where space_id = $1", [a])).toHaveLength(1);
    expect(await as(ivy, "delete from public.tasks where space_id = $1 returning id", [a])).toHaveLength(1);

    await setArchived(ivy, a, false);
    expect(await as(ivy, "insert into public.notes (space_id, body) values ($1, 'Back') returning id", [a])).toHaveLength(1);
    expect(await as(ivy, "delete from public.spaces where id = $1 returning id", [a])).toHaveLength(1);
  });

  it("lets the owner delete an archived space", async () => {
    const jon = await newUser("Jon");
    const a = await createSpace(jon, "A");
    await as(jon, "insert into public.notes (space_id, body) values ($1, 'Old')", [a]);
    await setArchived(jon, a, true);
    expect(await as(jon, "delete from public.spaces where id = $1 returning id", [a])).toHaveLength(1);
  });
});
