/**
 * One config source for plan caps (WCW-201, WCW-D120, Plamen's 2026-12-19 rule "one config source
 * for prices/limits"): PLAN_LIMITS in entitlements.ts is what the app shows and checks; the server
 * enforces its own copies in SQL. This test fails when the two drift. It reads the newest definition
 * of each SQL constant across supabase/migrations, so a later migration that changes a cap without
 * changing PLAN_LIMITS (or the other way round) goes red.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { PLAN_LIMITS } from "./entitlements";

const DIR = "supabase/migrations";
const files = readdirSync(DIR).filter((f) => f.endsWith(".sql")).sort();
const strip = (sql: string) => sql.replace(/--[^\n]*/g, "");

/** The value the newest migration gives `private.<fn>()`, written as `... as $$ select N $$`. */
function latestConstant(fn: string): { value: number; file: string } {
  let found: { value: number; file: string } | null = null;
  const re = new RegExp(`function\\s+private\\.${fn}\\s*\\(\\s*\\)[^$]*\\$\\$\\s*select\\s+(\\d+)\\s*\\$\\$`, "gi");
  for (const f of files) for (const m of strip(readFileSync(`${DIR}/${f}`, "utf8")).matchAll(re)) found = { value: Number(m[1]), file: f };
  if (!found) throw new Error(`private.${fn}() not found in ${DIR}`);
  return found;
}

/** Every `active_owned_count(...) >= N` in the newest migration that has any. */
function latestOwnedCaps(): { values: number[]; file: string } {
  let found: { values: number[]; file: string } | null = null;
  for (const f of files) {
    const values = [...strip(readFileSync(`${DIR}/${f}`, "utf8")).matchAll(/active_owned_count\([^)]*\)\s*>=\s*(\d+)/g)].map((m) => Number(m[1]));
    if (values.length) found = { values, file: f };
  }
  if (!found) throw new Error("no owned-space check found");
  return found;
}

describe("PLAN_LIMITS matches the server", () => {
  it("Free: people in the larger space = private.free_cap_large()", () => {
    expect(latestConstant("free_cap_large").value).toBe(PLAN_LIMITS.free.membersPerSharedSpace);
  });
  it("Free: people in the smaller space = private.free_cap_small()", () => {
    expect(latestConstant("free_cap_small").value).toBe(PLAN_LIMITS.free.smallSpaceMembers);
  });
  it("Pro: people per space = private.pro_cap()", () => {
    expect(latestConstant("pro_cap").value).toBe(PLAN_LIMITS.pro.membersPerSharedSpace);
  });
  it("Free: shared spaces you run = every active_owned_count check", () => {
    const { values, file } = latestOwnedCaps();
    expect(values.length, file).toBeGreaterThanOrEqual(3); // create, insert trigger, restore
    for (const v of values) expect(v, file).toBe(PLAN_LIMITS.free.ownedSharedSpaces);
  });
});
