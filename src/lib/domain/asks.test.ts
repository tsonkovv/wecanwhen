import { describe, expect, it } from "vitest";
import { answered, askedByMe, openOffer, viewOf, waitingForMe, type Ask, type AskState } from "./asks";

const NOW = Date.parse("2026-12-30T10:00:00Z"), H = 3_600_000, DAY = 24 * H;
const HOME = "home", ALEX = "me", TOM = "tom", KAI = "kai";
const someone = (id: string, name: string, account = true) => ({ id, name, ...(account ? { account: true } : {}) });
const state = (over: Partial<AskState> = {}): AskState => ({
  spaces: [{ id: HOME, kind: "household", members: [someone(ALEX, "Alex"), someone(TOM, "Tom"), someone(KAI, "Kai", false)] }],
  events: [], tasks: [], shopping: [], polls: [], expenses: [], asks: [], ...over,
});
const ask = (over: Partial<Ask> = {}): Ask => ({ id: "a1", spaceId: HOME, kind: "event", items: ["e1"], by: TOM, at: NOW - H, ...over });
const pizza = (over = {}) => ({ id: "e1", spaceId: HOME, title: "Pizza", start: NOW + DAY, end: NOW + DAY + 2 * H, allDay: false, ...over });
const waiting = (s: AskState) => waitingForMe(s, NOW, true).map((v) => v.ask.id);

describe("what others asked me (WCW-259)", () => {
  it("shows a plan until I answer it, whichever answer it is", () => {
    const s = state({ events: [pizza()], asks: [ask()] });
    expect(waiting(s)).toEqual(["a1"]);
    for (const rsvp of ["going", "maybe", "no"] as const) expect(waiting({ ...s, events: [pizza({ rsvp: { me: rsvp } })] })).toEqual([]);
  });

  it("never waits for a name nobody has joined as", () => {
    expect(viewOf(state({ events: [pizza()], asks: [ask()] }), ask(), NOW, true)?.asked).toEqual([ALEX]);
  });

  it("doesn't ask me what I asked myself", () => {
    const s = state({ events: [pizza()], asks: [ask({ by: ALEX })] });
    expect(waiting(s)).toEqual([]);
    expect(askedByMe(s, NOW, true).map((v) => v.waiting)).toEqual([[TOM]]);
  });

  it("is gone with what it was about, once that is over or done, and after two weeks", () => {
    expect(waiting(state({ asks: [ask()] }))).toEqual([]);
    expect(waiting(state({ events: [pizza({ start: NOW - 3 * H, end: NOW - H })], asks: [ask()] }))).toEqual([]);
    const bins = { id: "t1", spaceId: HOME, title: "Bins", done: false }, about = ask({ kind: "task", items: ["t1"] });
    expect(waiting(state({ tasks: [bins], asks: [about] }))).toEqual(["a1"]);
    expect(waiting(state({ tasks: [{ ...bins, done: true }], asks: [about] }))).toEqual([]);
    expect(waiting(state({ tasks: [bins], asks: [{ ...about, at: NOW - 15 * DAY }] }))).toEqual([]);
  });

  it("puts the soonest first, and asks about one thing once", () => {
    const s = state({
      events: [pizza(), pizza({ id: "e2", title: "Cinema", start: NOW + 2 * H, end: NOW + 4 * H })],
      shopping: [{ id: "s1", spaceId: HOME, title: "Milk", done: false }],
      asks: [ask({ id: "milk", kind: "shopping", items: ["s1"] }), ask({ id: "late" }), ask({ id: "again", at: NOW }), ask({ id: "soon", items: ["e2"] })],
    });
    expect(waiting(s)).toEqual(["soon", "again", "milk"]);
  });

  it("one yes is enough for something to do or to buy; a no leaves it open for the others", () => {
    const three = [{ id: HOME, kind: "household", members: [someone(ALEX, "Alex"), someone(TOM, "Tom"), someone(KAI, "Kai")] }];
    const s = (answers: Ask["answers"]) => state({ spaces: three, tasks: [{ id: "t1", spaceId: HOME, title: "Bins", done: false }], asks: [ask({ kind: "task", items: ["t1"], answers })] });
    expect(waiting(s({ [KAI]: "yes" }))).toEqual([]);
    expect(waiting(s({ [KAI]: "no" }))).toEqual(["a1"]);
  });

  it("a to-do given to somebody is that person's to answer", () => {
    const s = (assignee: string) => state({ tasks: [{ id: "t1", spaceId: HOME, title: "Bins", done: false, assignee }], asks: [ask({ kind: "task", items: ["t1"] })] });
    expect(waiting(s(ALEX))).toEqual(["a1"]);
    expect(waiting(s(KAI))).toEqual([]);
  });

  it("a private to-do is never asked about", () => {
    expect(waiting(state({ tasks: [{ id: "t1", spaceId: HOME, title: "Gift", done: false, private: true }], asks: [ask({ kind: "task", items: ["t1"] })] }))).toEqual([]);
  });

  it("a vote is the answer to a poll", () => {
    const poll = (votes: string[]) => ({ id: "p1", spaceId: HOME, question: "Pizza or sushi?", options: [{ id: "o1", label: "Pizza", votes }, { id: "o2", label: "Sushi", votes: [] }] });
    const about = ask({ kind: "poll", items: ["p1"] });
    expect(waiting(state({ polls: [poll([])], asks: [about] }))).toEqual(["a1"]);
    expect(waiting(state({ polls: [poll([ALEX])], asks: [about] }))).toEqual([]);
  });

  it("only who has a part in a cost is asked about it", () => {
    const rent = (who: string[]) => ({ id: "c1", spaceId: HOME, title: "Rent", paidBy: TOM, currency: "CZK", totalMinor: 450_000, date: "2026-12-30", shares: who.map((memberId) => ({ memberId, amountMinor: 1 })) });
    const about = ask({ kind: "expense", items: ["c1"] });
    expect(waiting(state({ expenses: [rent([TOM, ALEX])], asks: [about] }))).toEqual(["a1"]);
    expect(waiting(state({ expenses: [rent([TOM])], asks: [about] }))).toEqual([]);
  });
});

describe("another time for a plan", () => {
  const mine = ask({ id: "first", by: ALEX, at: NOW - 2 * H }), theirs = ask({ id: "offer", by: TOM, start: NOW + 2 * DAY, end: NOW + 2 * DAY + 2 * H });
  const s = state({ events: [pizza()], asks: [mine, theirs] });

  it("goes back to whoever asked first, and shows there as their answer", () => {
    expect(waiting(s)).toEqual(["offer"]);
    expect(askedByMe(s, NOW, true)[0].said).toEqual({ [TOM]: "change" });
  });

  it("is not something a third person decides", () => {
    const three = state({ spaces: [{ id: HOME, kind: "household", members: [someone(ALEX, "Alex"), someone(TOM, "Tom"), someone(KAI, "Kai")] }], events: [pizza()], asks: [{ ...mine, by: KAI }, theirs] });
    expect(waitingForMe(three, NOW, true).map((v) => v.ask.id)).toEqual(["first"]); // still only the plan itself
  });

  it("taken: the plan is at that time, and whoever offered it is in", () => {
    const moved = { ...s, events: [pizza({ start: theirs.start, end: theirs.end, rsvp: { me: "going" } })] };
    expect(openOffer(moved, moved.events[0], NOW)).toBeUndefined();
    expect(waiting(moved)).toEqual([]);
    expect(askedByMe(moved, NOW, true)[0].said).toEqual({ [TOM]: "yes" });
  });

  it("refused: the plan is as it was, and the question is open again", () => {
    const refused = { ...s, asks: [mine, answered(theirs, ALEX, "no")] };
    expect(waiting(refused)).toEqual([]);
    expect(askedByMe(refused, NOW, true)[0].waiting).toEqual([TOM]);
  });

  it("a time that has passed is no offer any more", () => {
    expect(openOffer(s, s.events[0], theirs.start! + 1)).toBeUndefined();
  });
});

describe("answering", () => {
  it("sets one person's answer and takes it back without a trace", () => {
    const yes = answered(ask(), ALEX, "yes");
    expect(yes.answers).toEqual({ me: "yes" });
    expect(answered(yes, ALEX, null)).toEqual(ask());
  });
});
