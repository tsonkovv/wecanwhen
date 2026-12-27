import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { encodeTogether, withPerson, type Person, type Together } from "./domain/together";
import { firstLook, knownSince, madeHere, noteCorrected, noteMade, noteOpened, noteSent, noteWent, waitingAnswer } from "./togetherSent";

const storage = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};
beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-26T10:00:00+01:00") });
  vi.stubGlobal("localStorage", storage());
  vi.stubGlobal("sessionStorage", storage());
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const person = (name: string, on: number[]): Person => ({ name, free: Array.from({ length: 28 }, (_, i) => on.includes(i)) });
const link = (...people: Person[]): Together => ({ v: 1, week: "2026-12-26", span: "week", people });
const ana = person("Ana", [2, 6]), sam = person("Sam", [6]), kim = person("Kim", [2]);
const code = encodeTogether;

describe("a link that is opened again (WCW-252)", () => {
  it("where it was answered: the answer, before and after it went back", () => {
    const back = link(ana, sam);
    noteMade(code(back), code(link(ana)));
    expect(knownSince(code(link(ana)))).toBe(code(back));
    noteWent(code(back), "copied");
    expect(knownSince(code(link(ana)))).toBe(code(back));
    // The answer itself is what it is, and so is a link with other times or from somebody else.
    for (const other of [back, link(person("Ana", [2])), link(kim)]) expect(knownSince(code(other))).toBeNull();
  });
  it("where it was sent from: what came back, also for a version of it that was corrected", () => {
    const first = link(person("Ana", [2]));
    noteSent(first, code(first), "shared");
    noteCorrected(first, link(ana));
    noteSent(link(ana), code(link(ana)), "shared");
    expect(knownSince(code(link(ana)))).toBeNull();
    noteOpened(link(ana, sam), code(link(ana, sam)));
    for (const t of [first, link(ana)]) expect(knownSince(code(t))).toBe(code(link(ana, sam)));
    // Ana's times changed after that and not sent yet: nobody else has them, so they come first.
    const now = link(person("Ana", [6, 10]), sam);
    noteCorrected(link(ana, sam), now);
    noteMade(code(now), code(link(ana, sam)));
    expect(knownSince(code(first))).toBe(code(now));
  });
  it("a link that holds somebody this phone doesn't know of is itself", () => {
    noteMade(code(link(ana, kim)), code(link(ana)));
    expect(knownSince(code(link(ana, sam)))).toBeNull();
    noteMade(code(link(ana, sam, kim)), code(link(ana, sam)));
    expect(knownSince(code(link(ana, sam)))).toBe(code(link(ana, sam, kim)));
    // Sam's new times aren't in it.
    expect(knownSince(code(link(ana, person("Sam", [2]))))).toBeNull();
  });
  it("counts as opened once in a tab, each link for itself", () => {
    expect([link(ana), link(ana), link(ana, sam), link(kim), link(kim)].map(firstLook)).toEqual([true, false, false, true, false]);
  });
});

const on7 = (...on: number[]) => Array.from({ length: 28 }, (_, i) => on.includes(i));
const linkOf = (people: [string, number[], boolean[]?][], ideas?: string[]): Together =>
  ({ v: 1, week: "2026-12-26", span: "week", people: people.map(([name, on, votes]) => ({ name, free: on7(...on), ...(ideas ? { votes: votes ?? ideas.map(() => false) } : {}) })), ...(ideas ? { ideas } : {}) });
const plus = (t: Together, name: string, ...on: number[]) => withPerson(t, { name, free: on7(...on) });

describe("the answer that waits on this phone (WCW-253)", () => {
  const ana = linkOf([["Ana", [6, 14]]]), both = plus(ana, "Ben", 6);

  it("the link it answers leads to it, until it went", () => {
    const sam = code(plus(ana, "Sam", 6));
    noteMade(sam, code(ana), { me: "Sam", isNew: true });
    expect([waitingAnswer(code(ana)), waitingAnswer(sam), waitingAnswer(code(linkOf([["Zoe", [6]]])))]).toEqual([sam, "", ""]);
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
    const ideas = linkOf([["Ana", [6], [true]], ["Ben", [6], [true]]], ["Dinner"]), sam = code(plus(ideas, "Sam", 6));
    noteMade(sam, code(ideas), { me: "Sam", isNew: true });
    expect(waitingAnswer(code({ ...ideas, people: [ideas.people[0]] }))).toBe(sam); // Ana's first message
    expect(waitingAnswer(code(linkOf([["Ana", [6], [true, false]], ["Ben", [6], [true, true]]], ["Dinner", "Bowling"])))).toBe("");
    expect(waitingAnswer(code(linkOf([["Ana", [6], [true]], ["Ben", [6], [false]]], ["Dinner"])))).toBe("");
    expect(waitingAnswer(code(linkOf([["Ana", [6], [true]], ["Ben", [7], [true]]], ["Dinner"])))).toBe("");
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
