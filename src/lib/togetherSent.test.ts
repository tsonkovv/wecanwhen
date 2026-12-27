import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { encodeTogether, type Person, type Together } from "./domain/together";
import { firstLook, knownSince, noteCorrected, noteMade, noteOpened, noteSent, noteWent } from "./togetherSent";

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
    expect(knownSince(link(ana))).toBe(code(back));
    noteWent(code(back), "copied");
    expect(knownSince(link(ana))).toBe(code(back));
    // The answer itself is what it is, and so is a link with other times or from somebody else.
    for (const other of [back, link(person("Ana", [2])), link(kim)]) expect(knownSince(other)).toBeNull();
  });
  it("where it was sent from: what came back, also for a version of it that was corrected", () => {
    const first = link(person("Ana", [2]));
    noteSent(first, code(first), "shared");
    noteCorrected(first, link(ana));
    noteSent(link(ana), code(link(ana)), "shared");
    expect(knownSince(link(ana))).toBeNull();
    noteOpened(link(ana, sam), code(link(ana, sam)));
    for (const t of [first, link(ana)]) expect(knownSince(t)).toBe(code(link(ana, sam)));
    // Ana's times changed after that and not sent yet: nobody else has them, so they come first.
    const now = link(person("Ana", [6, 10]), sam);
    noteCorrected(link(ana, sam), now);
    noteMade(code(now), code(link(ana, sam)));
    expect(knownSince(first)).toBe(code(now));
  });
  it("a link that holds somebody this phone doesn't know of is itself", () => {
    noteMade(code(link(ana, kim)), code(link(ana)));
    expect(knownSince(link(ana, sam))).toBeNull();
    noteMade(code(link(ana, sam, kim)), code(link(ana, sam)));
    expect(knownSince(link(ana, sam))).toBe(code(link(ana, sam, kim)));
    // Sam's new times aren't in it.
    expect(knownSince(link(ana, person("Sam", [2])))).toBeNull();
  });
  it("counts as opened once in a tab, each link for itself", () => {
    expect([link(ana), link(ana), link(ana, sam), link(kim), link(kim)].map(firstLook)).toEqual([true, false, false, true, false]);
  });
});
