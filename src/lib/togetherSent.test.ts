import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { daysOf, decodeTogether, encodeTogether, withIdeas, withPerson, type Person, type Together } from "./domain/together";
import { answeredBefore, canTakeApart, firstLook, hasAnswered, isFresh, keptLater, knownSince, loadSent, madeHere, nameIn, noteCorrected, noteFresh, noteJoined, noteKept, noteMade, noteOpened, noteSent, noteWent, othersWhoAnswered, takeApart, waitingAnswer, withMyNewest } from "./togetherSent";
import { whoAnswered } from "./domain/togetherSent";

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

describe("a group answers one link, each with a link of their own (WCW-263)", () => {
  const ana = linkOf([["Ana", [2, 6, 14]]]), sam = plus(ana, "Sam", 6, 14), robin = plus(ana, "Robin", 6), kim = plus(ana, "Kim", 2, 6);
  const sent = () => { noteSent(ana, code(ana), "shared"); };
  const names = (c?: string | null) => decodeTogether(c ?? "")?.people.map((p) => p.name).join();

  it("on the phone it was sent from: the second answer knows of the first, and all go into one link", () => {
    sent();
    noteOpened(sam, code(sam));
    expect(othersWhoAnswered(sam)).toBeNull();
    noteOpened(robin, code(robin));
    const all = othersWhoAnswered(robin)!;
    expect([all.names, names(all.code)]).toEqual([["Sam"], "Ana,Robin,Sam"]);
    // The first one opened again says the same of the second.
    expect(othersWhoAnswered(sam)!.names).toEqual(["Robin"]);
    noteOpened(kim, code(kim));
    expect(othersWhoAnswered(kim)!.names).toEqual(["Robin", "Sam"]);
    expect(whoAnswered(loadSent()[0])).toEqual(["Kim", "Robin", "Sam"]);
  });
  it("nothing is put together by itself, and what was is known from each of the links from then on", () => {
    sent();
    noteOpened(sam, code(sam));
    noteOpened(robin, code(robin));
    for (const t of [sam, robin]) expect(knownSince(code(t))).toBeNull();
    const all = othersWhoAnswered(robin)!.code;
    noteJoined(all, code(robin), "Ana");
    noteOpened(decodeTogether(all)!, all);
    for (const t of [ana, sam, robin]) expect(knownSince(code(t))).toBe(all);
    expect(othersWhoAnswered(decodeTogether(all)!)).toBeNull();
    noteWent(all, "shared");
    for (const t of [ana, sam, robin]) expect(knownSince(code(t))).toBe(all);
    expect(canTakeApart(madeHere(all))).toBe(false);
    // A fourth answer after that finds all of them.
    noteOpened(kim, code(kim));
    expect(names(othersWhoAnswered(kim)!.code)).toBe("Ana,Kim,Robin,Sam");
  });
  it("until it went it can be taken apart again: two chats stay two", () => {
    sent();
    noteOpened(sam, code(sam));
    noteOpened(robin, code(robin));
    const before = [localStorage.getItem("wcw-together-made"), JSON.stringify(loadSent())], all = othersWhoAnswered(robin)!.code;
    noteJoined(all, code(robin), "Ana");
    noteOpened(decodeTogether(all)!, all);
    expect(takeApart(all)).toBe(code(robin));
    expect([localStorage.getItem("wcw-together-made"), JSON.stringify(loadSent())]).toEqual(before);
    for (const t of [sam, robin]) expect(knownSince(code(t))).toBeNull();
    expect(takeApart(all)).toBeNull();
  });
  it("an answer from this phone that hadn't gone back is there again after taking apart", () => {
    const more = plus(sam, "Robin", 6);
    noteMade(code(plus(robin, "Leo", 6)), code(robin), { me: "Robin" });
    noteMade(code(more), code(sam), { me: "Robin", isNew: true });
    const all = othersWhoAnswered(more)!;
    expect(all.names).toEqual(["Leo"]);
    noteJoined(all.code, code(more), "Robin");
    expect(madeHere(all.code)).toMatchObject({ me: "Robin", isNew: true });
    expect(takeApart(all.code)).toBe(code(more));
    expect(madeHere(code(more))).toMatchObject({ me: "Robin", isNew: true });
    expect(waitingAnswer(code(sam))).toBe(code(more));
  });
  it("an answer to another link, or about other days, is nobody's here", () => {
    sent();
    noteOpened(sam, code(sam));
    const other = plus(linkOf([["Ana", [10]]]), "Robin", 10);
    noteOpened(other, code(other));
    expect(othersWhoAnswered(other)).toBeNull();
    // Corrected to weekends: Sam said nothing about those further ahead.
    const later: Together = { v: 1, week: "2026-12-26", span: "weekends", people: [{ name: "Ana", free: Array.from({ length: 32 }, () => true) }] };
    noteCorrected(ana, later);
    noteSent(later, code(later), "shared");
    const back = withPerson(later, { name: "Robin", free: Array.from({ length: 32 }, () => true) });
    noteOpened(back, code(back));
    expect(othersWhoAnswered(back)).toBeNull();
  });
  it("a corrected link still knows who answered the version before it", () => {
    sent();
    noteOpened(sam, code(sam));
    const fixed = linkOf([["Ana", [6]]]), back = plus(fixed, "Robin", 6);
    noteCorrected(ana, fixed);
    noteSent(fixed, code(fixed), "shared");
    noteOpened(back, code(back));
    const all = decodeTogether(othersWhoAnswered(back)!.code)!;
    expect(all.people.map((p) => p.name)).toEqual(["Ana", "Robin", "Sam"]);
    expect(all.people[0].free).toEqual(fixed.people[0].free);
  });
  it("what the version before this one kept of an answered link counts too", () => {
    sent();
    noteOpened(sam, code(sam));
    const old = loadSent().map(({ answers, ...s }) => { void answers; return s; });
    localStorage.setItem("wcw-together-sent", JSON.stringify(old));
    noteOpened(robin, code(robin));
    expect(othersWhoAnswered(robin)!.names).toEqual(["Sam"]);
  });

  it("whoever changed their times since goes in with the newer ones, also when an older answer is opened again", () => {
    sent();
    for (const t of [sam, robin]) noteOpened(t, code(t));
    const all = othersWhoAnswered(robin)!.code;
    noteJoined(all, code(robin), "Ana");
    noteOpened(decodeTogether(all)!, all);
    noteWent(all, "shared");
    const newer = plus(ana, "Sam", 2);
    noteOpened(newer, code(newer));
    noteOpened(robin, code(robin));
    noteOpened(kim, code(kim));
    const got = othersWhoAnswered(kim)!;
    expect(decodeTogether(got.code)!.people.find((p) => p.name === "Sam")!.free).toEqual(on7(2));
    // Two people called Sam, or one who answered twice: nothing in the link says which, so it is said.
    expect([got.names, got.twice]).toEqual([["Sam", "Robin"], ["Sam"]]);
    expect(othersWhoAnswered(newer)!.twice).toEqual(["Sam"]);
  });
  it("whoever no longer fits is named, and so is an idea", () => {
    sent();
    const eight = ["Ben", "Cleo", "Dina", "Emil", "Finn", "Gita", "Hugo", "Iva"].map((n) => plus(ana, n, 6));
    for (const t of eight) noteOpened(t, code(t));
    const all = othersWhoAnswered(eight[7])!;
    expect([decodeTogether(all.code)!.people.length, all.full, all.twice, all.lost]).toEqual([8, ["Ben"], [], []]);
    expect(whoAnswered(loadSent()[0])).toHaveLength(8);

    vi.stubGlobal("localStorage", storage());
    const four = linkOf([["Ana", [6], [true, true, true, true]]], ["Dinner", "Cinema", "Walk", "Chess"]);
    noteSent(four, code(four), "shared");
    const with5 = (n: string, idea: string) => withPerson(withIdeas(four, [idea]), { name: n, free: on7(6), votes: [false, false, false, false, true] });
    const three = [with5("Sam", "Bowling"), with5("Robin", "Karaoke"), with5("Kim", "Picnic")];
    for (const t of three) noteOpened(t, code(t));
    const six = othersWhoAnswered(three[2])!;
    expect([six.names, six.lost, decodeTogether(six.code)!.ideas]).toEqual([["Robin", "Sam"], ["Bowling"], ["Dinner", "Cinema", "Walk", "Chess", "Picnic", "Karaoke"]]);
    noteJoined(six.code, code(three[2]), "Ana");
    noteOpened(decodeTogether(six.code)!, six.code);
    // It leads there all the same: with six ideas a link is full.
    for (const t of three) expect(knownSince(code(t))).toBe(six.code);
  });
  it("an idea nobody wants any more keeps nobody away from the link with everybody", () => {
    sent();
    const idle: Together = { ...sam, ideas: ["Bowling"], people: sam.people.map((p) => ({ ...p, votes: [false] })) };
    for (const t of [idle, robin]) noteOpened(t, code(t));
    const all = othersWhoAnswered(robin)!.code;
    noteJoined(all, code(robin), "Ana");
    noteOpened(decodeTogether(all)!, all);
    expect(knownSince(code(idle))).toBe(all);
  });
  it("answers put together don't push out one to somebody else that hasn't gone back", () => {
    const zoe = linkOf([["Zoe", [6]]]), mine = plus(zoe, "Ana", 6);
    noteMade(code(mine), code(zoe), { me: "Ana" });
    sent();
    for (const n of ["Ben", "Cleo", "Dina", "Emil", "Finn", "Gita", "Hugo"]) {
      const t = plus(ana, n, 6);
      noteOpened(t, code(t));
      const all = othersWhoAnswered(t);
      if (!all) continue;
      noteJoined(all.code, code(t), "Ana");
      noteOpened(decodeTogether(all.code)!, all.code);
      noteWent(all.code, "shared");
    }
    expect(waitingAnswer(code(zoe))).toBe(code(mine));
  });
  it("every answer leads to the newest link with everybody, also after the sender changed their own times in it", () => {
    sent();
    for (const t of [sam, robin]) noteOpened(t, code(t));
    const three = othersWhoAnswered(robin)!.code;
    noteJoined(three, code(robin), "Ana");
    noteOpened(decodeTogether(three)!, three);
    noteOpened(kim, code(kim));
    const four = othersWhoAnswered(kim)!.code;
    noteJoined(four, code(kim), "Ana");
    noteOpened(decodeTogether(four)!, four);
    noteWent(four, "shared");
    const t = decodeTogether(four)!, edited = { ...t, people: [{ ...t.people[0], free: on7(6) }, ...t.people.slice(1)] };
    noteCorrected(t, edited);
    noteMade(code(edited), four, { me: "Ana" });
    noteOpened(edited, code(edited));
    noteWent(code(edited), "shared");
    for (const x of [sam, robin, kim]) expect(names(knownSince(code(x)))).toBe("Ana,Kim,Robin,Sam");
  });
  it("times changed before it goes don't end the way back, and stay changed", () => {
    sent();
    for (const t of [sam, robin]) noteOpened(t, code(t));
    const all = othersWhoAnswered(robin)!.code;
    noteJoined(all, code(robin), "Ana");
    noteOpened(decodeTogether(all)!, all);
    const t = decodeTogether(all)!, edited = { ...t, people: [{ ...t.people[0], free: on7(6) }, ...t.people.slice(1)] };
    noteCorrected(t, edited);
    noteMade(code(edited), all, { me: "Ana" });
    noteOpened(edited, code(edited));
    expect(canTakeApart(madeHere(code(edited)))).toBe(true);
    const back = takeApart(code(edited))!;
    expect(names(back)).toBe("Ana,Robin");
    expect(decodeTogether(back)!.people[0].free).toEqual(on7(6));
    expect(canTakeApart(madeHere(back))).toBe(false);
    // Neither of the two leads to a link with the other one in it.
    for (const x of [sam, robin]) expect(names(knownSince(code(x)) ?? code(x))).not.toMatch(/Robin,Sam|Sam,Robin/);
    noteWent(back, "shared");
  });
  it("whoever answered about other days isn't among those the card promises a time with", () => {
    sent();
    noteOpened(sam, code(sam));
    const later: Together = { v: 1, week: "2026-12-26", span: "weekends", people: [{ name: "Ana", free: Array.from({ length: 32 }, () => true) }] };
    noteCorrected(ana, later);
    noteSent(later, code(later), "shared");
    const back = withPerson(later, { name: "Robin", free: Array.from({ length: 32 }, () => true) });
    noteOpened(back, code(back));
    expect(whoAnswered(loadSent()[0])).toEqual(["Robin"]);
  });

  it("where it was answered: somebody else's answer to the same link needs no second round of questions", () => {
    const ideas = linkOf([["Ana", [2, 6], [true]]], ["Dinner"]);
    const mine = withPerson({ ...ideas, ideas: ["Dinner", "Bowling"], people: [{ ...ideas.people[0], votes: [true, false] }] }, { name: "Robin", free: on7(6), votes: [true, true] });
    noteMade(code(mine), code(ideas), { me: "Robin", isNew: true });
    noteWent(code(mine), "shared");
    const sams = withPerson(ideas, { name: "Sam", free: on7(6), votes: [true] });
    expect(answeredBefore(sams)).toMatchObject({ name: "Robin", taps: on7(6), chips: [], votes: ["Dinner"], added: ["Bowling"], code: code(mine) });
    // Another link of Ana's about the same days: the same times, nothing that belongs to the first one.
    const second = linkOf([["Ana", [14], [true]]], ["Cinema"]);
    expect(answeredBefore(second)).toMatchObject({ taps: on7(6), votes: [], added: [] });
    // Other days, somebody else's link, or one they are in: asked as ever, or not at all.
    for (const t of [{ ...sams, week: "2026-12-27" }, linkOf([["Zoe", [6]]]), mine]) expect(answeredBefore(t)).toBeNull();
  });
  it("somebody added here after the answers were put together stays when they come apart", () => {
    sent();
    for (const t of [sam, robin]) noteOpened(t, code(t));
    const all = othersWhoAnswered(robin)!.code;
    noteJoined(all, code(robin), "Ana");
    noteOpened(decodeTogether(all)!, all);
    const wide = withIdeas(decodeTogether(all)!, ["Bowling"]), more = withPerson(wide, { name: "Dana", free: on7(2), votes: [true] });
    noteMade(code(more), all);
    noteOpened(more, code(more));
    const back = decodeTogether(takeApart(code(more))!)!;
    expect(back.people.map((p) => p.name)).toEqual(["Ana", "Robin", "Dana"]);
    expect([back.people[2].free, back.ideas, back.people[2].votes]).toEqual([on7(2), ["Bowling"], [true]]);
    // And they come along when the answers are put together again.
    expect(names(othersWhoAnswered(back)!.code)).toBe("Ana,Robin,Dana,Sam");
  });
  it("the newest times go in from whichever answer it is put together", () => {
    sent();
    const newer = plus(ana, "Sam", 2);
    for (const t of [sam, newer, robin, sam]) noteOpened(t, code(t));
    for (const t of [sam, newer, robin]) expect(decodeTogether(othersWhoAnswered(t)!.code)!.people.find((p) => p.name === "Sam")!.free).toEqual(on7(2));
    // Whoever is on screen keeps their place in it.
    expect(decodeTogether(othersWhoAnswered(sam)!.code)!.people.map((p) => p.name)).toEqual(["Ana", "Sam", "Robin"]);
  });
  it("times that only came along in somebody else's answer aren't newer than those that came after them", () => {
    const newer = plus(ana, "Sam", 2), onOld = plus(sam, "Robin", 6), free = (t: Together, n: string) => decodeTogether(othersWhoAnswered(t)!.code)!.people.find((p) => p.name === n)!.free;
    sent();
    // Robin answered Sam's first answer.
    for (const t of [sam, newer, kim, onOld]) noteOpened(t, code(t));
    for (const t of [onOld, newer, kim]) expect(free(t, "Sam")).toEqual(on7(2));
    // Changed in a link with others in it, they are the newest.
    const again = { ...onOld, people: onOld.people.map((p) => (p.name === "Sam" ? { ...p, free: on7(14) } : p)) };
    noteOpened(again, code(again));
    for (const t of [again, onOld, newer]) expect(free(t, "Sam")).toEqual(on7(14));
  });
  it("one's own times are those given last, also from an older answer of one's own", () => {
    noteMade(code(kim), code(ana), { me: "Kim", isNew: true });
    noteWent(code(kim), "shared");
    // On Robin's answer Kim says something else, and that goes too; then their first answer is opened again.
    const later = plus(robin, "Kim", 14);
    noteMade(code(later), code(robin), { me: "Kim", isNew: true });
    noteWent(code(later), "shared");
    const all = othersWhoAnswered(kim)!;
    expect([names(all.code), decodeTogether(all.code)!.people[1].free]).toEqual(["Ana,Kim,Robin", on7(14)]);
  });
  it("a name put right after the answers were put together, and times changed with it, stay when they come apart", () => {
    const more = plus(sam, "Robin", 6);
    noteMade(code(plus(robin, "Leo", 6)), code(robin), { me: "Robin" });
    noteMade(code(more), code(sam), { me: "Robin", isNew: true });
    const c = othersWhoAnswered(more)!.code;
    noteJoined(c, code(more), "Robin");
    const t = decodeTogether(c)!, bob = { ...t, people: t.people.map((p) => (p.name === "Robin" ? { ...p, name: "Bob", free: on7(2) } : p)) };
    noteMade(code(bob), c, { me: "Bob" });
    const back = takeApart(code(bob))!;
    expect([names(back), decodeTogether(back)!.people[2].free, madeHere(back)!.me]).toEqual(["Ana,Sam,Bob", on7(2), "Bob"]);
  });
  it("times changed many times before it goes: it still comes apart, with the last of them", () => {
    noteMade(code(robin), code(ana), { me: "Robin", isNew: true });
    noteMade(code(plus(sam, "Robin", 6)), code(sam), { me: "Robin", isNew: true });
    const mine = plus(sam, "Robin", 6), more = plus(kim, "Robin", 6);
    noteMade(code(more), code(kim), { me: "Robin", isNew: true });
    let c = othersWhoAnswered(mine)!.code;
    noteJoined(c, code(mine), "Robin");
    for (let i = 0; i < 9; i++) {
      const t = decodeTogether(c)!, next = { ...t, people: t.people.map((p) => (p.name === "Robin" ? { ...p, free: on7(i, 20) } : p)) };
      noteMade(code(next), c, { me: "Robin" });
      c = code(next);
    }
    const back = decodeTogether(takeApart(c)!)!;
    expect(back.people.map((p) => p.name)).toEqual(["Ana", "Sam", "Robin"]);
    expect(back.people[2].free).toEqual(on7(8, 20));
  });
  it("a newer answer isn't taken for an older one because the sender changed their times in both", () => {
    sent();
    const newer = plus(ana, "Robin", 10), own = (t: Together, ...free: number[]) => ({ ...t, people: [{ ...t.people[0], free: on7(...free) }, ...t.people.slice(1)] });
    const change = (t: Together, next: Together) => { noteCorrected(t, next); noteMade(code(next), code(t), { me: "Ana" }); noteOpened(next, code(next)); };
    for (const t of [robin, newer]) noteOpened(t, code(t));
    change(newer, own(newer, 2, 6));
    const older = decodeTogether(withMyNewest(code(robin))!)!;
    noteOpened(older, code(older));
    change(older, own(older, 2));
    const c = knownSince(code(newer)) ?? code(newer), got = decodeTogether(withMyNewest(c) ?? c)!;
    expect(got.people.map((p) => p.free)).toEqual([on7(2), on7(10)]);
  });
  it("an old answer opened again stays old, also with the sender's newest times in it", () => {
    sent();
    const newer = plus(ana, "Sam", 2);
    for (const t of [sam, newer]) noteOpened(t, code(t));
    const mine = { ...newer, people: [{ ...newer.people[0], free: on7(2, 6) }, newer.people[1]] };
    noteCorrected(newer, mine);
    noteMade(code(mine), code(newer), { me: "Ana" });
    noteOpened(mine, code(mine));
    noteWent(code(mine), "shared");
    for (const t of [sam, robin]) { const x = withMyNewest(code(t))!; noteOpened(decodeTogether(x)!, x); }
    const x = withMyNewest(code(robin)) ?? knownSince(code(robin))!;
    expect(decodeTogether(othersWhoAnswered(decodeTogether(x)!)!.code)!.people.find((p) => p.name === "Sam")!.free).toEqual(on7(2));
  });
  it("taken apart, an answer that was here with the same people in it is still here", () => {
    sent();
    // Robin answered Sam's answer, so what is put together is Robin's answer word for word.
    const both = plus(sam, "Robin", 6);
    for (const t of [sam, both, sam]) noteOpened(t, code(t));
    const was = localStorage.getItem("wcw-together-sent"), all = othersWhoAnswered(sam)!.code;
    expect(all).toBe(code(both));
    noteJoined(all, code(sam), "Ana");
    noteOpened(both, all);
    expect(takeApart(all)).toBe(code(sam));
    expect(localStorage.getItem("wcw-together-sent")).toBe(was);
    expect(othersWhoAnswered(sam)!.names).toEqual(["Robin"]);
  });
  it("taken apart, one's own answers stand in the order they were given", () => {
    noteMade(code(kim), code(ana), { me: "Kim", isNew: true });
    const later = plus(robin, "Kim", 14);
    noteMade(code(later), code(robin), { me: "Kim", isNew: true });
    const was = localStorage.getItem("wcw-together-made"), all = othersWhoAnswered(kim)!.code;
    noteJoined(all, code(kim), "Kim");
    expect(takeApart(all)).toBe(code(kim));
    expect(localStorage.getItem("wcw-together-made")).toBe(was);
    expect(answeredBefore(sam)!.taps).toEqual(on7(14));
  });
  it("whoever answered under two names is one person", () => {
    noteMade(code(plus(kim, "Rob", 2)), code(kim), { me: "Rob", isNew: true });
    const now = plus(sam, "Robin", 6);
    noteMade(code(now), code(sam), { me: "Robin", isNew: true });
    const all = othersWhoAnswered(now)!;
    expect([all.names, names(all.code), all.full]).toEqual([["Kim"], "Ana,Sam,Robin,Kim", []]);
    // Nobody else's answer: nothing to put together.
    vi.stubGlobal("localStorage", storage());
    noteMade(code(plus(ana, "Rob", 2)), code(ana), { me: "Rob", isNew: true });
    noteMade(code(now), code(sam), { me: "Robin", isNew: true });
    expect(othersWhoAnswered(now)).toBeNull();
  });
  it("a new idea in an answer that came later is seen, also when the link with everybody is full of ideas", () => {
    const ideas = linkOf([["Ana", [6], [true, true, true]]], ["Dinner", "Cinema", "Walk"]);
    const said = (n: string, ...more: string[]) => withPerson(withIdeas(ideas, more), { name: n, free: on7(6), votes: [false, false, false, ...more.map(() => true)] });
    noteSent(ideas, code(ideas), "shared");
    const sams = said("Sam"), robins = said("Robin", "Chess", "Karaoke", "Picnic");
    for (const t of [sams, robins]) noteOpened(t, code(t));
    const all = othersWhoAnswered(robins)!.code;
    noteJoined(all, code(robins), "Ana");
    noteOpened(decodeTogether(all)!, all);
    expect(knownSince(code(sams))).toBe(all);
    const newer = said("Sam", "Bowling");
    expect(knownSince(code(newer))).toBeNull();
    noteOpened(newer, code(newer));
    expect(knownSince(code(newer))).toBeNull();
    expect(othersWhoAnswered(newer)!.lost).toEqual(["Picnic"]);
  });
  it("whoever answered under one name is that person in the link with everybody, whatever they are called on their own", () => {
    noteMade(code(sam), code(ana), { me: "Sam", isNew: true });
    noteWent(code(sam), "shared");
    const own = linkOf([["Samuel", [6]]]), all = plus(sam, "Robin", 6);
    noteMade(code(own), "", { me: "Samuel" });
    expect(nameIn(all, code(all))).toBe("Sam");
    expect(nameIn(own, code(own))).toBe("Samuel");
    // Not in a link they aren't in, nor in one somebody else sent.
    expect(nameIn(robin, code(robin))).toBeNull();
    expect(nameIn(linkOf([["Zoe", [6]], ["Sam", [6]]]), "")).toBeNull();
  });
  it("whoever answered is known when they make a link of their own, its sender isn't", () => {
    expect(hasAnswered()).toBe(false);
    noteMade(code(ana), "", { me: "Ana" });
    noteMade(code(plus(sam, "Kim", 6)), code(sam), { me: "Ana" });
    expect(hasAnswered()).toBe(false);
    noteMade(code(robin), code(ana), { me: "Robin", isNew: true });
    expect(hasAnswered()).toBe(true);
  });
});
