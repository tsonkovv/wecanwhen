// WCW-253: which link leads to an answer on /t that was made on this phone and hasn't gone back.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { encodeTogether, withPerson, type Together } from "./domain/together";
import { madeHere, noteMade, noteWent, waitingAnswer } from "./togetherSent";

const free = (...on: number[]) => Array.from({ length: 28 }, (_, i) => on.includes(i));
const link = (people: [string, number[], boolean[]?][], ideas?: string[]): Together =>
  ({ v: 1, week: "2026-12-26", span: "week", people: people.map(([name, on, votes]) => ({ name, free: free(...on), ...(ideas ? { votes: votes ?? ideas.map(() => false) } : {}) })), ...(ideas ? { ideas } : {}) });
const code = encodeTogether;
const plus = (t: Together, name: string, ...on: number[]) => withPerson(t, { name, free: free(...on) });

describe("the answer that waits on this phone (WCW-253)", () => {
  const ana = link([["Ana", [6, 14]]]), both = plus(ana, "Ben", 6);
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-26T10:00:00Z") });
    const kept = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("the link it answers leads to it, until it went", () => {
    const sam = code(plus(ana, "Sam", 6));
    noteMade(sam, code(ana), { me: "Sam", isNew: true });
    expect([waitingAnswer(code(ana)), waitingAnswer(sam), waitingAnswer(code(link([["Zoe", [6]]])))]).toEqual([sam, "", ""]);
    noteWent(sam, "shared");
    expect(waitingAnswer(code(ana))).toBe("");
    expect(madeHere(sam)).toMatchObject({ went: "shared", me: "Sam" });
    expect(madeHere(sam)).not.toHaveProperty("isNew");
    // changed since: the link and the version that went lead to it, and the name is known by now
    const later = code(plus(ana, "Sam", 6, 14));
    noteMade(later, sam, { me: "Sam" });
    expect([waitingAnswer(code(ana)), waitingAnswer(sam)]).toEqual([later, later]);
    expect(madeHere(later)).not.toHaveProperty("isNew");
  });

  it("a link that says less leads to it, one with anything new doesn't", () => {
    const ideas = link([["Ana", [6], [true]], ["Ben", [6], [true]]], ["Dinner"]), sam = code(plus(ideas, "Sam", 6));
    noteMade(sam, code(ideas), { me: "Sam", isNew: true });
    expect(waitingAnswer(code({ ...ideas, people: [ideas.people[0]] }))).toBe(sam); // Ana's first message
    expect(waitingAnswer(code(link([["Ana", [6], [true, false]], ["Ben", [6], [true, true]]], ["Dinner", "Bowling"])))).toBe("");
    expect(waitingAnswer(code(link([["Ana", [6], [true]], ["Ben", [6], [false]]], ["Dinner"])))).toBe("");
    expect(waitingAnswer(code(link([["Ana", [6], [true]], ["Ben", [7], [true]]], ["Dinner"])))).toBe("");
  });

  it("a later answer with everybody in it takes its place, also under a name put right since", () => {
    const first = code(plus(ana, "Sma", 6)), second = code(plus(both, "Sam", 6));
    noteMade(first, code(ana), { me: "Sma", isNew: true });
    noteMade(second, code(both), { me: "Sam", isNew: true });
    expect(waitingAnswer(code(ana))).toBe(second);
    noteWent(second, "copied");
    expect(waitingAnswer(code(ana))).toBe("");
  });

  it("seven people added before it went: the message in the chat still leads to all of them", () => {
    let t = ana, last = code(ana);
    for (const name of ["Sam", "Kim", "Leo", "Mia", "Noa", "Oli", "Pia"]) {
      t = plus(t, name, 6);
      noteMade(code(t), last, name === "Sam" ? { me: "Sam", isNew: true } : {});
      last = code(t);
    }
    expect(waitingAnswer(code(ana))).toBe(last);
    expect(madeHere(last)).toMatchObject({ me: "Sam", isNew: true });
  });
});
