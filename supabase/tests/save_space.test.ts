/**
 * WCW-235: a new space keeps the id the device gave it, so an upload whose
 * answer got lost can be sent again without making a second space. Runs against
 * a real Postgres with every migration applied (scripts/pg-local.sh). Fictional
 * users only.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";

const DB = process.env.WCW_TEST_DATABASE_URL;
if (process.env.WCW_REQUIRE_DB_TESTS && !DB) throw new Error("WCW_TEST_DATABASE_URL is required (scripts/pg-local.sh start)");

describe.skipIf(!DB)("save_space (Postgres)", () => {
  let pool: pg.Pool;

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
  const save = async (uid: string | null, id: string, name: string, kind = "family") =>
    (await as<{ m: string }>(uid, "select public.save_space($1, $2, $3::public.space_kind) as m", [id, name, kind]))[0].m;
  const spaces = async (uid: string) =>
    (await pool.query("select id, name, kind from public.spaces where owner_id = $1 and kind <> 'personal' order by name", [uid])).rows as { id: string; name: string; kind: string }[];
  const members = async (space: string) =>
    (await pool.query("select id, user_id, display_name, role from public.space_members where space_id = $1 order by created_at, display_name", [space])).rows;

  beforeAll(() => { pool = new pg.Pool({ connectionString: DB, max: 4 }); });
  afterAll(async () => { await pool?.end(); });

  it("makes the space under the device's id, with me as its owner, and says which member row is mine", async () => {
    const ana = await newUser("Ana");
    const id = randomUUID();
    const mine = await save(ana, id, " Flat ");
    expect(await spaces(ana)).toEqual([{ id, name: "Flat", kind: "family" }]);
    expect(await members(id)).toEqual([{ id: mine, user_id: ana, display_name: "Ana", role: "owner" }]);
  });

  it("the same upload once more makes nothing new, takes the name as it is by now, and says the same", async () => {
    const ben = await newUser("Ben");
    const id = randomUUID();
    const mine = await save(ben, id, "Flat");
    expect(await save(ben, id, "Our flat")).toBe(mine);
    expect(await spaces(ben)).toEqual([{ id, name: "Our flat", kind: "family" }]);
    expect(await members(id)).toHaveLength(1);
  });

  /** One call that is still at work on the server while another one starts, on purpose and every time. */
  async function meanwhile<T>(uid: string, id: string, name: string, other: () => Promise<T>): Promise<{ first: string; second: PromiseSettledResult<T> }> {
    const c = await pool.connect();
    try {
      await c.query("begin");
      await c.query("set local role authenticated");
      await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: uid, role: "authenticated" })]);
      const first = (await c.query("select public.save_space($1, $2, 'family') as m", [id, name])).rows[0].m as string;
      const second = Promise.allSettled([other()]);
      await new Promise((r) => setTimeout(r, 150)); // it is in the database by now, and waits
      await c.query("commit");
      return { first, second: (await second)[0] };
    } finally { c.release(); }
  }

  it("the same upload again while the first is still at work makes one space", async () => {
    const cleo = await newUser("Cleo");
    const id = randomUUID();
    const { first, second } = await meanwhile(cleo, id, "Flat", () => save(cleo, id, "Flat"));
    expect(second).toEqual({ status: "fulfilled", value: first });
    expect(await spaces(cleo)).toHaveLength(1);
  });

  it("two shared spaces on Free, not a third; one that is there already is never refused", async () => {
    const dan = await newUser("Dan");
    const [a, b, c] = [randomUUID(), randomUUID(), randomUUID()];
    const mine = await save(dan, a, "A");
    await save(dan, b, "B");
    await expect(save(dan, c, "C")).rejects.toThrow(/Free includes 2 shared spaces/);
    expect(await save(dan, a, "A")).toBe(mine);
    expect((await spaces(dan)).map((s) => s.name)).toEqual(["A", "B"]);
    // nor one that starts while the second is still being made
    const eve = await newUser("Eve");
    await save(eve, randomUUID(), "X");
    const { second } = await meanwhile(eve, randomUUID(), "Y", () => save(eve, randomUUID(), "Z"));
    expect(second.status).toBe("rejected");
    expect((await spaces(eve)).map((s) => s.name)).toEqual(["X", "Y"]);
  });

  it("an id somebody else's space has is refused, and that space stays as it is", async () => {
    const [fay, gus] = [await newUser("Fay"), await newUser("Gus")];
    const id = randomUUID();
    await save(fay, id, "Fay's");
    await expect(save(gus, id, "Mine now")).rejects.toThrow(/duplicate key/);
    expect(await spaces(fay)).toEqual([{ id, name: "Fay's", kind: "family" }]);
    expect(await members(id)).toHaveLength(1);
    expect(await spaces(gus)).toEqual([]);
  });

  it("somebody in the space who may not rename it changes nothing with it", async () => {
    const [hal, ivy] = [await newUser("Hal"), await newUser("Ivy")];
    const id = randomUUID();
    await save(hal, id, "Hal's");
    const c = await pool.connect();
    try { // as claim_invitation would
      await c.query("begin");
      await c.query("set local wcw.claiming = 'on'");
      await c.query("insert into public.space_members (space_id, user_id, display_name) values ($1, $2, 'Ivy')", [id, ivy]);
      await c.query("commit");
    } finally { c.release(); }
    expect(await save(ivy, id, "Ivy's")).toBe((await members(id)).find((m) => m.user_id === ivy).id);
    expect(await spaces(hal)).toEqual([{ id, name: "Hal's", kind: "family" }]);
  });

  it("no personal space this way, and nothing without an account", async () => {
    const jon = await newUser("Jon");
    await expect(save(jon, randomUUID(), "Second", "personal")).rejects.toThrow(/already have a personal space/);
    await expect(save(null, randomUUID(), "Nobody's")).rejects.toThrow(/permission denied/);
  });

  it("app versions that are still open go on making spaces, with people in them, under the same limit", async () => {
    const kim = await newUser("Kim");
    const make = async (name: string, people: string[] = []) =>
      (await as<{ id: string }>(kim, "select public.create_space($1, 'friends', $2) as id", [name, people]))[0].id;
    const id = await make(" Crew ", ["Lou", " ", "Max"]);
    expect(await spaces(kim)).toEqual([{ id, name: "Crew", kind: "friends" }]);
    expect((await members(id)).map((m) => [m.display_name, m.role]).sort()).toEqual([["Kim", "owner"], ["Lou", "member"], ["Max", "member"]]);
    await make("Trip");
    await expect(make("Third")).rejects.toThrow(/Free includes 2 shared spaces/);
  });
});
