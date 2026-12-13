import { describe, expect, it } from "vitest";
import { CURRENT_SCHEMA, migrate } from "./schema";

describe("on-device schema migrations", () => {
  it("leaves current data untouched", () => {
    const data = { v: CURRENT_SCHEMA, spaces: [{ id: "a" }], extra: "kept" };
    const r = migrate(data);
    expect(r.status).toBe("current");
    expect(r.data).toEqual(data);
  });

  it("runs each step in order and keeps fields a step does not mention", () => {
    const table = {
      1: (d: Record<string, unknown>) => ({ ...d, v: 2, lists: [] }),
      2: (d: Record<string, unknown>) => ({ v: 3, renamedLater: d.notes ?? [] }),
    };
    const r = migrate({ v: 1, spaces: [], notes: ["n"] }, table, 3);
    expect(r.status).toBe("migrated");
    expect(r.from).toBe(1);
    expect(r.data).toEqual({ v: 3, spaces: [], notes: ["n"], lists: [], renamedLater: ["n"] });
  });

  it("never downgrades data written by a newer release (rollback)", () => {
    const newer = { v: CURRENT_SCHEMA + 1, spaces: [], futureField: [1] };
    const r = migrate(newer);
    expect(r.status).toBe("newer");
    expect(r.data).toBe(newer);
  });

  it("rejects data without a schema version instead of guessing", () => {
    expect(migrate(null).status).toBe("invalid");
    expect(migrate([]).status).toBe("invalid");
    expect(migrate({ spaces: [] }).status).toBe("invalid");
  });

  it("fails loudly when a step is missing or forgets to bump v", () => {
    expect(() => migrate({ v: 1 }, {}, 2)).toThrow(/no migration from schema 1/);
    expect(() => migrate({ v: 1 }, { 1: (d) => d }, 2)).toThrow(/must set v to 2/);
  });

  it("has a migration for every schema below the current one", () => {
    const r = migrate({ v: 1, spaces: [] });
    expect(["current", "migrated"]).toContain(r.status);
  });
});
