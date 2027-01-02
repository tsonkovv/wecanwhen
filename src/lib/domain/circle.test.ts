import { describe, expect, it } from "vitest";
import { circleOf, seats, type CircleSpace } from "./circle";

const sp = (id: string, kind: CircleSpace["kind"], ...members: string[]): CircleSpace => ({ id, kind, members: ["me", ...members].map((x) => ({ id: x })) });

describe("your circle: who stands around you on the profile (WCW-223)", () => {
  it("gives each shared space a ring, the closest people nearest to you", () => {
    const c = circleOf([sp("p", "personal"), sp("crew", "friends", "sam", "noor"), sp("home", "household", "jamie"), sp("two", "couple", "lena")], "me");
    expect(c.rings.map((r) => r.id)).toEqual(["two", "home", "crew"]);
    expect(c.rings.map((r) => r.people)).toEqual([["lena"], ["jamie"], ["sam", "noor"]]);
    expect(c.isAlone).toBe(false);
  });
  it("shows a person once, on the ring closest to you", () => {
    const c = circleOf([sp("crew", "friends", "jamie", "sam"), sp("two", "couple", "jamie")], "me");
    expect(c.rings.map((r) => [r.id, r.people])).toEqual([["two", ["jamie"]], ["crew", ["sam"]]]);
  });
  it("keeps your order between spaces of one kind", () => {
    const c = circleOf([sp("b", "friends", "x"), sp("a", "friends", "y")], "me");
    expect(c.rings.map((r) => r.id)).toEqual(["b", "a"]);
  });
  it("counts the people a ring has no room for", () => {
    const many = Array.from({ length: 9 }, (_, i) => `f${i}`);
    const [ring] = circleOf([sp("crew", "friends", ...many)], "me").rings;
    expect(ring.people.length + ring.more).toBe(9);
    expect(ring.more).toBeGreaterThan(1); // "+1" would take the seat of the one it hides
  });
  it("fills the last seat with the last person instead of a +1", () => {
    const [ring] = circleOf([sp("crew", "friends", "a", "b", "c")], "me").rings;
    expect([ring.people.length, ring.more]).toEqual([3, 0]);
  });
  it("draws three rings at most", () => {
    const c = circleOf(["a", "b", "c", "d", "e"].map((id) => sp(id, "friends", `with-${id}`)), "me");
    expect(c.rings).toHaveLength(3);
  });
  it("keeps the rings for spaces with people in them when there are more than three", () => {
    const c = circleOf([sp("two", "couple"), sp("home", "household"), sp("kin", "family"), sp("crew", "friends", "sam")], "me");
    expect(c.rings.map((r) => r.id)).toEqual(["two", "home", "crew"]);
    expect(c.isAlone).toBe(false);
  });
  it("says when nobody is there yet", () => {
    expect(circleOf([sp("p", "personal")], "me")).toEqual({ rings: [], isAlone: true });
    const c = circleOf([sp("two", "couple")], "me");
    expect([c.rings.length, c.isAlone]).toEqual([1, true]);
  });
});

describe("seats on a half ring", () => {
  it("stay on the upper half, in order from left to right", () => {
    for (const ring of [0, 1, 2]) for (let n = 1; n <= 6; n++) {
      const at = seats(n, ring);
      expect(at).toHaveLength(n);
      for (const { x, y } of at) { expect(y).toBeGreaterThan(0.2); expect(Math.hypot(x, y)).toBeCloseTo(1); }
      expect(at.map((s) => s.x)).toEqual([...at.map((s) => s.x)].sort((a, b) => a - b));
    }
  });
  it("don't line up from ring to ring", () => {
    expect(seats(1, 0)[0].x).not.toBeCloseTo(seats(1, 1)[0].x, 1);
    expect(seats(1, 1)[0].x).not.toBeCloseTo(seats(1, 2)[0].x, 1);
  });
});
