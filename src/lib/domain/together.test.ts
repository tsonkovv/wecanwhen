// WCW-032 Free Together: link encoding, overlap and the card's verdict.
import { describe, expect, it } from "vitest";
import {
  BLOCKS, MAX_IDEAS, MAX_PEOPLE, cleanIdea, cleanName, decodeTogether, emptyWeek, encodeTogether, isOver, joinTogether, rankIdeas, sharedBlocks, spanDays, verdict, votesWith, windows, withIdeas, withPerson, type Together,
  type Person,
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

  it("drops invisible and text-reversing characters, keeps joined emoji", () => {
    expect(cleanName("A\u202Egnp.exe\u200B")).toBe("Agnp.exe");
    expect(cleanIdea("Din\u2066ner\uFEFF")).toBe("Dinner");
    expect(cleanName("Ann 👨‍👩‍👧")).toBe("Ann 👨‍👩‍👧");
    const blank = `1${btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(["2026-12-16", [["\u200B", "zz"]]])))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
    expect(decodeTogether(blank)).toBeNull();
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
    expect(v).toMatchObject({ kind: "none", headline: "No time together" });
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

describe("spans, ideas and votes (WCW-144)", () => {
  const p = (name: string, n: number, blocks: number[], votes?: boolean[]) => {
    const free = emptyWeek(n * 4);
    blocks.forEach((i) => (free[i] = true));
    return { name, free, votes };
  };
  it("weekends are the next 8 Saturdays and Sundays", () => {
    // 2026-12-16 is a Wednesday
    expect(spanDays("2026-12-16", "weekends")).toEqual(["2026-12-19", "2026-12-20", "2026-12-26", "2026-12-27", "2027-01-02", "2027-01-03", "2027-01-09", "2027-01-10"]);
    expect(spanDays("2026-12-20", "weekends")[0]).toBe("2026-12-20");
    expect(spanDays("2026-12-16", "fortnight")).toHaveLength(14);
  });
  it("a week link without ideas still makes the old v1 link", () => {
    const t: Together = { v: 1, week: "2026-12-16", people: [p("A", 7, [2])] };
    expect(encodeTogether(t)[0]).toBe("1");
    expect(decodeTogether(encodeTogether(t))).toEqual(t);
  });
  it("round-trips a weekends link with ideas and votes", () => {
    const base: Together = { v: 1, week: "2026-12-16", span: "weekends", people: [p("Alex", 8, [2, 3, 30], [true])], ideas: ["Bowling"] };
    const t = withPerson(withIdeas(base, ["Dinner", "bowling", " "]), p("Sam", 8, [2, 31], [false, true]));
    expect(t.ideas).toEqual(["Bowling", "Dinner"]);
    expect(t.people[0].votes).toEqual([true, false]);
    const code = encodeTogether(t);
    expect(code[0]).toBe("2");
    expect(decodeTogether(code)).toEqual(t);
  });
  it("ranks ideas by votes, ties in the order added", () => {
    const t: Together = { v: 1, week: "2026-12-16", people: [p("A", 7, [], [true, true, false]), p("B", 7, [], [false, true, false])], ideas: ["X", "Y", "Z"] };
    expect(rankIdeas(t).map((r) => [r.text, r.votes])).toEqual([["Y", 2], ["X", 1], ["Z", 0]]);
  });
  it("an idea typed though it is on the list is a yes to that one (WCW-251)", () => {
    expect(votesWith(["Dinner", "Cinema"], [false, true], ["  dinner "])).toEqual([true, true]);
    // One's own new ones are a yes too, the others stay as they were tapped.
    expect(votesWith(["Dinner", "Cinema", "Bowling"], [false, true], ["Bowling", ""])).toEqual([false, true, true]);
  });
  it("caps ideas and refuses a damaged v2 link", () => {
    const t = withIdeas({ v: 1, week: "2026-12-16", people: [p("A", 7, [1])] }, ["1", "2", "3", "4", "5", "6", "7"]);
    expect(t.ideas).toHaveLength(MAX_IDEAS);
    const code = encodeTogether(t);
    expect(decodeTogether(code.slice(0, -4))).toBeNull();
  });
  it("a window stops at the gap between two weekends", () => {
    const days = spanDays("2026-12-16", "weekends");
    // Sunday 20 Dec late night (day 1, block 7) and Saturday 26 Dec morning (day 2, block 8)
    const shared = emptyWeek(32);
    shared[7] = shared[8] = true;
    expect(windows(shared, days)).toHaveLength(2);
    expect(windows(shared)).toHaveLength(1);
  });
  it("isOver looks at the last day of the span", () => {
    expect(isOver({ v: 1, week: "2026-12-16", span: "fortnight", people: [] }, "2026-12-29")).toBe(false);
    expect(isOver({ v: 1, week: "2026-12-16", span: "fortnight", people: [] }, "2026-12-30")).toBe(true);
  });
});

describe("several answers to one link put together (WCW-263)", () => {
  const ana = person("Ana", [b(0, E), b(2, E)]), sam = person("Sam", [b(0, E)]), robin = person("Robin", [b(0, E), b(3, M)]);
  it("everybody who isn't in it comes along with their own times, in the order they are given", () => {
    const all = joinTogether(link(ana, sam), [link(ana, robin), link(ana, person("Kim", [b(2, E)]))]);
    expect(all.people.map((p) => p.name)).toEqual(["Ana", "Sam", "Robin", "Kim"]);
    expect(all.people[2].free).toEqual(robin.free);
    expect(sharedBlocks(joinTogether(link(ana, sam), [link(ana, robin)]).people).flatMap((f, i) => (f ? [i] : []))).toEqual([b(0, E)]);
  });
  it("who is in it already stays as they are there, and of two versions of one person the first counts", () => {
    const all = joinTogether(link(ana, sam), [link(person("Ana", [1]), person("SAM", [2]), robin), link(ana, person("robin", [5]))]);
    expect(all).toEqual(link(ana, sam, robin));
  });
  it("ideas come along with whoever is in for them; the others are not", () => {
    const one = withPerson(withIdeas({ ...link(ana), people: [{ ...ana, votes: [true] }], ideas: ["Dinner"] }, []), { ...sam, votes: [true] });
    const two = withPerson(withIdeas({ ...link(ana), people: [{ ...ana, votes: [true] }], ideas: ["Dinner"] }, ["Bowling", "Cinema"]), { ...robin, votes: [false, true, false] });
    const all = joinTogether(one, [two]);
    expect(all.ideas).toEqual(["Dinner", "Bowling"]);
    expect(all.people.map((p) => p.votes)).toEqual([[true, false], [true, false], [false, true]]);
  });
  it("stops at the most people a link holds", () => {
    const many = link(ana, ...Array.from({ length: MAX_PEOPLE - 1 }, (_, i) => person(`P${i}`, [i])));
    expect(joinTogether(link(ana, sam), [many]).people).toHaveLength(MAX_PEOPLE);
    expect(decodeTogether(encodeTogether(joinTogether(link(ana, sam), [many])))).not.toBeNull();
  });
});
