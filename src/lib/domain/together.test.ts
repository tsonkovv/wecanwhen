// WCW-032 Free Together: link encoding, overlap and the card's verdict.
import { describe, expect, it } from "vitest";
import {
  BLOCKS, MAX_PEOPLE, decodeTogether, emptyWeek, encodeTogether, isOver, sharedBlocks, verdict, windows, withPerson,
  type Person, type Together,
} from "./together";

const M = 0, A = 1, E = 2, N = 3; // morning, afternoon, evening, late night
const b = (day: number, part: number) => day * 4 + part;
const person = (name: string, blocks: number[]): Person => {
  const free = emptyWeek();
  blocks.forEach((i) => (free[i] = true));
  return { name, free };
};
const link = (...people: Person[]): Together => ({ v: 1, week: "2026-12-14", people });

describe("link encoding", () => {
  it("round-trips names (incl. non-Latin and emoji) and every block", () => {
    const all = person("Žofie 🌙", Array.from({ length: BLOCKS }, (_, i) => i));
    const some = person("Sam", [b(0, M), b(3, E), b(6, N)]);
    const t = link(all, some, person("Nobody free", []));
    const back = decodeTogether(encodeTogether(t));
    expect(back).toEqual(t);
  });

  it("accepts a leading # and stays short for a full link of 8 people", () => {
    const t = link(...Array.from({ length: MAX_PEOPLE }, (_, i) => person(`Person number ${i}xx`.slice(0, 24), [i, i + 7, 27])));
    const code = encodeTogether(t);
    expect(code.length).toBeLessThan(1000);
    expect(decodeTogether(`#${code}`)?.people).toHaveLength(MAX_PEOPLE);
  });

  it.each([
    ["empty", ""],
    ["wrong version", "2abc"],
    ["not base64", "1!!!"],
    ["not JSON", `1${btoa("nope")}`],
    ["bad date", `1${btoa(JSON.stringify(["2026-13-99x", [["A", "1"]]]))}`],
    ["no people", `1${btoa(JSON.stringify(["2026-12-14", []]))}`],
    ["blank name", `1${btoa(JSON.stringify(["2026-12-14", [["  ", "1"]]]))}`],
    ["bits out of range", `1${btoa(JSON.stringify(["2026-12-14", [["A", "zzzzzz"]]]))}`],
    ["too many people", `1${btoa(JSON.stringify(["2026-12-14", Array.from({ length: 9 }, (_, i) => [`P${i}`, "1"])]))}`],
  ])("refuses a damaged link: %s", (_, code) => {
    expect(decodeTogether(code)).toBeNull();
  });

  it("trims names, drops control characters and caps length", () => {
    const t = decodeTogether(encodeTogether(link(person("  Al\u0007ex   the   Great and some more letters  ", [0]))));
    expect(t?.people[0].name).toBe("Alex the Great and some");
  });
});

describe("withPerson", () => {
  it("adds a new person and replaces one with the same name (any case)", () => {
    let t = withPerson(link(person("Alex", [0])), person("Sam", [1]));
    expect(t.people.map((p) => p.name)).toEqual(["Alex", "Sam"]);
    t = withPerson(t, person("sam", [2]));
    expect(t.people).toHaveLength(2);
    expect(t.people[1].free[2]).toBe(true);
    expect(t.people[1].free[1]).toBe(false);
  });

  it("refuses a 9th person", () => {
    const full = link(...Array.from({ length: MAX_PEOPLE }, (_, i) => person(`P${i}`, [])));
    expect(() => withPerson(full, person("Late", []))).toThrow(RangeError);
  });
});

describe("overlap", () => {
  it("is free only where everyone is free", () => {
    const s = sharedBlocks([person("A", [0, 1, 2]), person("B", [1, 2, 3]), person("C", [2, 9])]);
    expect(s.flatMap((f, i) => (f ? [i] : []))).toEqual([2]);
  });

  it("joins an evening with the late night after it, and a night with the next morning", () => {
    const s = sharedBlocks([person("A", [b(2, E), b(2, N), b(3, M), b(5, A)]), person("B", [b(2, E), b(2, N), b(3, M), b(5, A)])]);
    expect(windows(s)).toEqual([
      { first: b(2, E), last: b(3, M), blocks: 3 },
      { first: b(5, A), last: b(5, A), blocks: 1 },
    ]);
  });
});

describe("verdict", () => {
  it("waits for a second person", () => {
    expect(verdict([person("A", [0])]).kind).toBe("solo");
  });
  it("calls out zero overlap", () => {
    const v = verdict([person("A", [b(0, E)]), person("B", [b(1, E)])]);
    expect(v).toMatchObject({ kind: "none", headline: "Zero overlap. Send help." });
  });
  it("counts evenings", () => {
    const v = verdict([person("A", [b(1, E), b(3, E), b(3, N), b(4, M)]), person("B", [b(1, E), b(3, E), b(3, N), b(5, M)])]);
    expect(v).toMatchObject({ kind: "evenings", count: 2, headline: "2 evenings together this week" });
    expect(v.best).toEqual({ first: b(3, E), last: b(3, N), blocks: 2 });
  });
  it("says one evening in words", () => {
    expect(verdict([person("A", [b(4, E)]), person("B", [b(4, E)])]).headline).toBe("One evening together this week");
  });
  it("spots night owls", () => {
    expect(verdict([person("A", [b(0, N), b(4, N)]), person("B", [b(0, N), b(4, N), b(5, E)])])).toMatchObject({ kind: "nights-only", count: 2 });
  });
  it("counts other slots when no evening is shared", () => {
    expect(verdict([person("A", [b(0, M), b(2, A)]), person("B", [b(0, M), b(2, A)])])).toMatchObject({ kind: "some", count: 2 });
  });
  it("finds a suspiciously free week", () => {
    const all = Array.from({ length: BLOCKS }, (_, i) => i);
    expect(verdict([person("A", all), person("B", all)]).kind).toBe("all-week");
  });
});

describe("isOver", () => {
  it("is over only after the 7th day", () => {
    const t = link(person("A", []));
    expect(isOver(t, "2026-12-20")).toBe(false);
    expect(isOver(t, "2026-12-21")).toBe(true);
    expect(isOver({ ...t, week: "2026-12-28" }, "2027-01-03")).toBe(false);
  });
});
