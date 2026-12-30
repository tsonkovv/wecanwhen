import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { daysOf, decodeTogether, encodeTogether, withPerson, type Person, type Together } from "./domain/together";
import { firstLook, isFresh, keptLater, knownSince, madeHere, noteCorrected, noteFresh, noteKept, noteMade, noteOpened, noteSent, noteWent, waitingAnswer, withMyNewest } from "./togetherSent";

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

describe("the last version of a link wins (WCW-252)", () => {
  const monWed = linkOf([["Ana", [2, 10]]]), wed = linkOf([["Ana", [10]]]);
  const answer = plus(monWed, "Sam", 2, 10), changed = plus(wed, "Sam", 2, 10);
  /** Sam answers Ana's link and sends it back. */
  const answered = () => { noteMade(code(answer), code(monWed), { me: "Sam", isNew: true }); noteWent(code(answer), "shared"); };

  it("on the phone that answered: every link before it leads to what the other one changed", () => {
    answered();
    noteOpened(changed, code(changed));
    for (const t of [monWed, answer, wed]) expect(knownSince(code(t))).toBe(code(changed));
    expect([knownSince(code(changed)), waitingAnswer(code(monWed))]).toEqual([null, ""]);
    // Sam changes his own times from there, then Ana sends hers once more.
    const sams = plus(changed, "Sam", 10), last = plus(linkOf([["Ana", [10, 14]]]), "Sam", 10);
    noteMade(code(sams), code(changed), { me: "Sam" });
    expect(knownSince(code(monWed))).toBe(code(sams));
    noteWent(code(sams), "copied");
    noteOpened(last, code(last));
    for (const t of [monWed, answer, changed, sams]) expect(knownSince(code(t))).toBe(code(last));
  });
  it("a version that came from somebody else always opens as it is, also after another one", () => {
    answered();
    const other = plus(linkOf([["Ana", [14]]]), "Sam", 2, 10);
    noteOpened(changed, code(changed));
    noteOpened(other, code(other));
    expect(knownSince(code(changed))).toBeNull();
    noteOpened(changed, code(changed));
    expect([knownSince(code(other)), knownSince(code(monWed))]).toEqual([null, code(changed)]);
  });
  it("one that holds older times of mine, or not everybody, takes no place", () => {
    answered();
    for (const t of [plus(wed, "Sam", 2), plus(wed, "Kim", 10)]) {
      noteOpened(t, code(t));
      expect(knownSince(code(monWed))).toBe(code(answer));
    }
  });
  it("a group's version of the first link leaves the answer to the corrected one alone, sent or not (WCW-254)", () => {
    const group = plus(answer, "Kim", 2);
    for (const went of [false, true]) {
      localStorage.removeItem("wcw-together-made");
      answered();
      noteMade(code(changed), code(wed), { me: "Sam" });
      if (went) noteWent(code(changed), "shared");
      noteOpened(group, code(group));
      expect(knownSince(code(wed))).toBe(code(changed));
      expect(waitingAnswer(code(wed))).toBe(went ? "" : code(changed));
      expect(knownSince(code(monWed))).toBe(code(group));
    }
    // Nothing from here to the first link, and the other one is still here: it stays that.
    localStorage.removeItem("wcw-together-made");
    noteMade(code(changed), code(wed), { me: "Sam" });
    noteOpened(group, code(group));
    expect(waitingAnswer(code(wed))).toBe(code(changed));
  });
  it("one's own link opens to the newest version, not to one that never went (WCW-254)", () => {
    const more = linkOf([["Ana", [2, 10, 14]]]), own = plus(more, "Sam", 2, 10), last = plus(more, "Sam", 10);
    noteSent(monWed, code(monWed), "shared");
    noteOpened(answer, code(answer));
    // Ana adds an evening and doesn't send it. Sam takes one back, and that goes back with hers in it.
    noteCorrected(answer, own);
    noteMade(code(own), code(answer), { me: "Ana" });
    expect(knownSince(code(monWed))).toBe(code(own));
    expect(withMyNewest(code(plus(monWed, "Sam", 10)))).toBe(code(last));
    noteOpened(last, code(last));
    expect(knownSince(code(monWed))).toBe(code(last));
    noteWent(code(last), "shared");
    expect(knownSince(code(monWed))).toBe(code(last));
  });
  it("times changed there and back again are the last ones, not the first", () => {
    answered();
    const less = plus(monWed, "Sam", 10);
    noteMade(code(less), code(answer), { me: "Sam" });
    noteMade(code(answer), code(less), { me: "Sam" });
    expect([knownSince(code(answer)), knownSince(code(less))]).toEqual([null, code(answer)]);
  });
  it("a kept week knows what was kept after it, and that days of its own are nobody's", () => {
    answered();
    noteOpened(changed, code(changed));
    noteKept("sp", code(changed));
    expect([answer, monWed, changed].map((t) => keptLater("sp", code(t)))).toEqual([true, true, false]);
    expect(keptLater("other", code(answer))).toBe(false);
    const next = { ...answer, week: "2027-01-02" };
    noteKept("sp", code(next));
    expect(keptLater("sp", code(changed))).toBe(false);
    // Changed back by hand since: that is the newest again.
    noteMade(code(answer), code(changed), { me: "Sam" });
    expect(keptLater("sp", code(answer))).toBe(false);
  });
});

describe("an answer to a link that was corrected since (WCW-252)", () => {
  const first = linkOf([["Eva", [2, 10], [true]]], ["Dinner"]), fixed = linkOf([["Eva", [10], [false, true]]], ["Dinner", "Cinema"]);
  const correct = () => {
    noteMade(code(first), "");
    noteSent(first, code(first), "shared");
    noteCorrected(first, fixed);
    noteMade(code(fixed), code(first));
  };
  const came = linkOf([["Eva", [2, 10], [true, false]], ["Fin", [2, 10], [true, true]]], ["Dinner", "Bowling"]);

  it("holds the sender's newest times and votes, with what the other one said, and waits to go back", () => {
    correct();
    const now = decodeTogether(withMyNewest(code(came))!)!;
    expect({ ...now, span: "week" }).toEqual(linkOf([["Eva", [10], [false, false, true]], ["Fin", [2, 10], [true, true, false]]], ["Dinner", "Bowling", "Cinema"]));
    expect(madeHere(code(now))).toMatchObject({ me: "Eva", from: [code(came)] });
    expect(madeHere(code(now))!.went).toBeUndefined();
    // Opened again it is the same one, and both links lead to it.
    expect(knownSince(code(came))).toBe(code(now));
    noteOpened(now, code(now));
    expect(knownSince(code(first))).toBe(code(now));
  });
  it("the sender's vote holds for the same idea in other letters (WCW-254)", () => {
    const more = linkOf([["Eva", [10], [true]]], ["Dinner"]), plain = linkOf([["Eva", [2, 10]]]);
    noteMade(code(plain), "");
    noteMade(code(more), code(plain));
    const now = decodeTogether(withMyNewest(code(linkOf([["Eva", [2, 10], [false]], ["Fin", [10], [true]]], ["dinner"])))!)!;
    expect([now.ideas, now.people.map((p) => p.votes)]).toEqual([["dinner"], [[true], [true]]]);
  });
  it("the link just made stays itself after a reload, until something came of it (WCW-254)", () => {
    const old = plus(first, "Fin", 10);
    noteSent(first, code(first), "copied");
    noteOpened(old, code(old));
    // The same times once more, for a second person: the first one's answer isn't theirs.
    noteFresh(code(first));
    expect([isFresh(code(first)), isFresh(code(old))]).toEqual([true, false]);
    // Then an answer comes back in another tab.
    const both = plus(old, "Kim", 2);
    noteOpened(both, code(both));
    expect(isFresh(code(first))).toBe(false);
  });
  it("each evening stays on its own day when the link was corrected on a later one, or for other days (WCW-254)", () => {
    // Sent on Saturday with Monday evening in it. A day is four parts; the third is the evening.
    const evening = (week: string, span: Together["span"], days: string[]): Together => {
      const t: Together = { v: 1, week, span, people: [{ name: "Eva", free: [] }] };
      return { ...t, people: [{ name: "Eva", free: daysOf(t).flatMap((d) => [false, false, days.includes(d), false]) }] };
    };
    const evenings = (c: string | null) => { const t = decodeTogether(c!)!; return daysOf(t).filter((_, d) => t.people[0].free[d * 4 + 2]); };
    const sent = evening("2026-12-26", "week", ["2026-12-28"]), answer = plus(sent, "Fin", 10);
    const corrected = (to: Together) => {
      localStorage.removeItem("wcw-together-made");
      noteMade(code(sent), "");
      noteMade(code(to), code(sent));
      return withMyNewest(code(answer));
    };
    expect(evenings(corrected(evening("2026-12-27", "week", ["2026-12-28", "2026-12-30"])))).toEqual(["2026-12-28", "2026-12-30"]);
    expect(evenings(corrected(evening("2026-12-27", "week", ["2026-12-30"])))).toEqual(["2026-12-30"]);
    // Weekends ask nothing about Monday, so it still holds.
    expect(evenings(corrected(evening("2026-12-26", "weekends", ["2026-12-27"])))).toEqual(["2026-12-27", "2026-12-28"]);
    // Corrected twice, the second time for Weekends: Monday was taken out in between, and stays out.
    const monday = evening("2026-12-26", "week", ["2026-12-27", "2026-12-28"]), none = evening("2026-12-26", "week", ["2026-12-27"]), weekends = evening("2026-12-26", "weekends", ["2026-12-26"]);
    localStorage.removeItem("wcw-together-made");
    noteMade(code(monday), "");
    noteMade(code(none), code(monday));
    noteMade(code(weekends), code(none));
    expect(evenings(withMyNewest(code(plus(monday, "Fin", 10))))).toEqual(["2026-12-26"]);
    // The same evening, only another first day: nothing new to send. Days that aren't in the answer: neither.
    expect(corrected(evening("2026-12-27", "week", ["2026-12-28"]))).toBeNull();
    expect(corrected(evening("2027-01-04", "week", ["2027-01-05"]))).toBeNull();
  });
  it("an answer to the newest version, to somebody else's link or on another phone is what it is", () => {
    const fin = (t: Together) => code(plus(t, "Fin", 10));
    expect(withMyNewest(fin(first))).toBeNull();
    correct();
    for (const c of [fin(fixed), fin(linkOf([["Zoe", [6]]])), code(first)]) expect(withMyNewest(c)).toBeNull();
    // The phone that answered has Eva's older times too, but they aren't its to change.
    localStorage.removeItem("wcw-together-made");
    noteMade(code(came), code(first), { me: "Fin" });
    noteWent(code(came), "shared");
    const back = linkOf([["Eva", [10], [true, false]], ["Fin", [2, 10], [true, true]]], ["Dinner", "Bowling"]);
    noteOpened(back, code(back));
    expect(withMyNewest(code(plus(first, "Kim", 2)))).toBeNull();
  });
});
