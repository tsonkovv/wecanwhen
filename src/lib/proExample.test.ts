import { describe, expect, it } from "vitest";
import { hhmmFromMs } from "./dates";
import { proExample } from "./proExample";

describe("the example on the Pro page (WCW-252)", () => {
  it("shows what the app itself works out for that day", () => {
    const x = proExample();
    expect(x.gaps.map((g) => [hhmmFromMs(g.start), hhmmFromMs(g.end)])).toEqual([["16:00", "21:00"]]);
    expect(hhmmFromMs(x.best)).toBe("18:00");
    expect(x.rows.map((r) => r.segs.filter((g) => g.label).map((g) => g.label))).toEqual([["Sleep", "Night"], ["Work"]]);
  });
});
