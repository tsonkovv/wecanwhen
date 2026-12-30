import { describe, expect, it } from "vitest";
import { answered, askedByMe, isAgreed, openOffers, takenOffers, viewOf, waitingForMe, withTaken, type Ask, type AskState } from "./asks";

const NOW = Date.parse("2026-12-30T10:00:00Z"), H = 3_600_000, DAY = 24 * H;
const HOME = "home", ALEX = "me", TOM = "tom", KAI = "kai";
const someone = (id: string, name: string, account = true) => ({ id, name, ...(account ? { account: true } : {}) });
const state = (over: Partial<AskState> = {}): AskState => ({
  spaces: [{ id: HOME, kind: "household", members: [someone(ALEX, "Alex"), someone(TOM, "Tom"), someone(KAI, "Kai", false)] }],
  events: [], tasks: [], shopping: [], polls: [], expenses: [], asks: [], ...over,
});
const ask = (over: Partial<Ask> = {}): Ask => ({ id: "a1", spaceId: HOME, kind: "event", items: ["e1"], by: TOM, at: NOW - H, ...over });
const pizza = (over: Partial<AskState["events"][number]> = {}): AskState["events"][number] => ({ id: "e1", spaceId: HOME, title: "Pizza", start: NOW + DAY, end: NOW + DAY + 2 * H, allDay: false, ...over });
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

  it("what is bought already isn't asked about", () => {
    const item = (id: string, title: string, done: boolean) => ({ id, spaceId: HOME, title, done });
    expect(waitingForMe(state({ shopping: [item("s1", "Milk", true), item("s2", "Bread", false)], asks: [ask({ kind: "shopping", items: ["s1", "s2"] })] }), NOW, true)[0].titles).toEqual(["Bread"]);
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
    expect(openOffers(moved, moved.events[0], NOW, true)).toEqual([]);
    expect(waiting(moved)).toEqual([]);
    expect(askedByMe(moved, NOW, true)[0].said).toEqual({ [TOM]: "yes" });
  });

  it("refused: the plan is as it was, and the question is open again", () => {
    const refused = { ...s, asks: [mine, answered(theirs, ALEX, "no")] };
    expect(waiting(refused)).toEqual([]);
    expect(askedByMe(refused, NOW, true)[0].waiting).toEqual([TOM]);
  });

  it("a time that has passed is no offer any more, and neither is one nobody answered for two weeks", () => {
    expect(openOffers(s, s.events[0], theirs.start! + 1, true)).toEqual([]);
    const far = { ...theirs, start: NOW + 40 * DAY, end: NOW + 40 * DAY + 2 * H };
    expect(openOffers({ ...s, asks: [mine, far] }, s.events[0], NOW + 13 * DAY, true)).toHaveLength(1);
    expect(openOffers({ ...s, asks: [mine, far] }, s.events[0], NOW + 15 * DAY, true)).toEqual([]);
  });

  it("taken, and then the plan moves once more: that offer is answered, the new time is the question", () => {
    const later = { ...s, asks: [mine, answered(theirs, ALEX, "yes")], events: [pizza({ start: NOW + 3 * DAY, end: NOW + 3 * DAY + 2 * H, rsvp: { me: "going" } })] };
    expect(waiting(later)).toEqual([]);
    expect(askedByMe(later, NOW, true)[0]).toMatchObject({ waiting: [TOM], said: {} });
  });

  it("two people offer a time each: one question after the other", () => {
    const three = [{ id: HOME, kind: "household", members: [someone(ALEX, "Alex"), someone(TOM, "Tom"), someone(KAI, "Kai")] }];
    const kais = ask({ id: "kais", by: KAI, at: NOW, start: NOW + 3 * DAY, end: NOW + 3 * DAY + 2 * H });
    const both = { ...s, spaces: three, asks: [mine, theirs, kais] };
    expect(waiting(both)).toHaveLength(1);
    const after = { ...both, asks: [mine, theirs, answered(kais, ALEX, "no")] };
    expect(waiting(after)).toEqual(["offer"]);
    expect(askedByMe(both, NOW, true)[0].said).toEqual({ [TOM]: "change", [KAI]: "change" });
  });

  it("a time offered before the one that was taken isn't a question any more, one offered after it is", () => {
    const taken = answered(theirs, ALEX, "yes"), at = { start: theirs.start, end: theirs.end }, third = { start: NOW + 3 * DAY, end: NOW + 3 * DAY + 2 * H };
    const kais = (when: number) => ask({ id: "kais", by: KAI, at: when, ...third });
    const e = pizza({ ...at, rsvp: { me: "going" } });
    expect(openOffers({ ...s, asks: [mine, taken, kais(theirs.at - 1)] }, e, NOW, true)).toEqual([]);
    expect(openOffers({ ...s, asks: [mine, taken, kais(theirs.at + 1)] }, e, NOW, true).map((a) => a.id)).toEqual(["kais"]);
  });

  it("who offered the time the plan has now is going, on every phone; my own answer only my phone writes down", () => {
    const e = pizza({ start: theirs.start, end: theirs.end, rsvp: { me: "going" } });
    expect(withTaken([e], [mine, theirs])[0].rsvp).toEqual({ me: "going", [TOM]: "going" });
    expect(withTaken([{ ...e, rsvp: { [TOM]: "no" } }], [mine, theirs])[0].rsvp).toEqual({ [TOM]: "no" });
    expect(withTaken([e], [{ ...theirs, by: ALEX }])[0]).toBe(e);
    expect(withTaken([pizza()], [mine, theirs])[0].rsvp).toBeUndefined();
  });

  it("somebody's newer time stands in for their older one", () => {
    const newer = { ...theirs, id: "newer", at: NOW, start: NOW + 3 * DAY, end: NOW + 3 * DAY + 2 * H };
    expect(openOffers({ ...s, asks: [mine, theirs, newer] }, s.events[0], NOW, true).map((a) => a.id)).toEqual(["newer"]);
  });

  it("mine was refused: I can see that", () => {
    const own = { ...theirs, by: ALEX }, his = { ...mine, by: TOM }, said = { ...s, asks: [his, { ...own, answers: { [TOM]: "no" as const } }] };
    expect(askedByMe(said, NOW, true)).toMatchObject([{ ask: { id: "offer" }, said: { [TOM]: "no" }, waiting: [] }]);
  });
});

describe("another time when several people decide (WCW-260)", () => {
  // Nobody asked about the plan first, so it is everybody's: Tom offers another time, Kai and I answer.
  const spaces = [{ id: HOME, kind: "friends", members: [someone(ALEX, "Alex"), someone(TOM, "Tom"), someone(KAI, "Kai")] }];
  const offer = (over: Partial<Ask> = {}) => ask({ id: "offer", start: NOW + 2 * DAY, end: NOW + 2 * DAY + 2 * H, ...over });
  const s = (over: Partial<Ask> = {}, e = pizza()) => state({ spaces, events: [e], asks: [offer(over)] });

  it("one yes isn’t everybody’s: it stays a question for the rest", () => {
    const one = s({ answers: { [KAI]: "yes" } });
    expect(waiting(one)).toEqual(["offer"]);
    expect(viewOf(one, one.asks[0], NOW, true)).toMatchObject({ over: false, waiting: [ALEX], said: { [KAI]: "yes" } });
    expect(openOffers(one, one.events[0], NOW, true).map((a) => a.id)).toEqual(["offer"]);
  });

  it("one no settles it, and so does another time", () => {
    for (const a of ["no", "change"] as const) {
      const one = s({ answers: { [KAI]: a } });
      expect(waiting(one)).toEqual([]);
      expect(viewOf(one, one.asks[0], NOW, true)).toMatchObject({ over: false, waiting: [] });
      expect(openOffers(one, one.events[0], NOW, true)).toEqual([]);
    }
  });

  it("everybody’s yes is one", () => {
    const all = s({ answers: { [KAI]: "yes", [ALEX]: "yes" } });
    expect(viewOf(all, all.asks[0], NOW, true)).toMatchObject({ over: true, waiting: [] });
    expect(openOffers(all, all.events[0], NOW, true)).toEqual([]);
  });

  it("who said yes to the time the plan has now is going, not only the last one: nobody is asked twice", () => {
    const there = { start: NOW + 2 * DAY, end: NOW + 2 * DAY + 2 * H }, yes = { [KAI]: "yes", [ALEX]: "yes" } as const;
    const first = ask({ id: "first", at: NOW - 3 * H }), moved = state({ spaces, events: [pizza({ ...there, rsvp: { [KAI]: "going" } })], asks: [first, offer({ answers: yes })] });
    // Kai was the last one, so Kai's phone moved it and the account took my old answer off.
    expect(waiting(moved)).toEqual([]);
    expect(viewOf(moved, first, NOW, true)).toMatchObject({ waiting: [], said: { [KAI]: "yes", [ALEX]: "yes" } });
    expect(takenOffers(moved, NOW).map((a) => a.id)).toEqual(["offer"]);
    // On Kai's phone mine counts too; my own is left to my phone.
    const [e] = moved.events;
    expect(withTaken([{ ...e, rsvp: undefined }], [offer({ by: ALEX, answers: { [KAI]: "yes", [TOM]: "yes" } })])[0].rsvp).toEqual({ [KAI]: "going", [TOM]: "going" });
    expect(withTaken([{ ...e, rsvp: { [KAI]: "no" } }], [offer({ by: ALEX, answers: { [KAI]: "yes", [TOM]: "yes" } })])[0].rsvp).toEqual({ [KAI]: "no", [TOM]: "going" });
  });

  it("the only yes that is left counts too: the others may have gone, and my phone moved it", () => {
    const there = { start: NOW + 2 * DAY, end: NOW + 2 * DAY + 2 * H }, first = ask({ id: "first", by: ALEX, at: NOW - 3 * H });
    expect(withTaken([pizza(there)], [offer({ by: ALEX, answers: { [KAI]: "yes" } })])[0].rsvp).toEqual({ [KAI]: "going" });
    const moved = state({ spaces, events: [pizza(there)], asks: [first, offer({ by: ALEX, answers: { [KAI]: "yes" } })] });
    expect(viewOf(moved, first, NOW, true)).toMatchObject({ said: { [KAI]: "yes" } });
  });

  it("agreed: every yes is in and the plan isn't there yet", () => {
    const all = { [KAI]: "yes", [ALEX]: "yes" } as const, is = (x: AskState, now = NOW) => isAgreed(x, x.asks[0], now, true);
    expect(is(s({ answers: all }))).toBe(true);
    expect(is(s({ answers: { [KAI]: "yes" } }))).toBe(false);
    expect(is(s({ answers: { ...all, [KAI]: "no" } }))).toBe(false);
    expect(is(s({ answers: all }, pizza({ start: NOW + 2 * DAY, end: NOW + 2 * DAY + 2 * H })))).toBe(false);
    expect(is(s({ answers: all }), NOW + 3 * DAY)).toBe(false);
    // One of them has left since: the rest decide. Nobody left: nobody has said yes.
    const without = (...ids: string[]) => ({ ...s({ answers: { [KAI]: "yes" } }), spaces: [{ ...spaces[0], members: spaces[0].members.filter((m) => !ids.includes(m.id)) }] });
    expect(is(without(ALEX))).toBe(true);
    expect(is(without(ALEX, KAI))).toBe(false);
  });

  it("not agreed any more once somebody who wasn’t asked said another word, or a newer time was taken", () => {
    const all = { [KAI]: "yes", [ALEX]: "yes" } as const, first = ask({ id: "first", by: KAI, at: NOW - 3 * H });
    // Kai asked first, so Kai alone decides, and has said yes. Alex moved the plan by hand since.
    const kai = state({ spaces, events: [pizza()], asks: [offer({ answers: { [KAI]: "yes", [ALEX]: "change" } }), first] });
    expect(isAgreed(kai, kai.asks[0], NOW, true)).toBe(false);
    const newer = offer({ id: "newer", by: KAI, at: NOW, start: NOW + 3 * DAY, end: NOW + 3 * DAY + H, answers: { [TOM]: "yes", [ALEX]: "yes" } });
    const two = state({ spaces, events: [pizza()], asks: [offer({ answers: all }), newer] });
    expect(two.asks.map((a) => isAgreed(two, a, NOW, true))).toEqual([false, true]);
  });

  it("a yes on the way doesn’t close what somebody else offered before it", () => {
    const before = ask({ id: "before", by: KAI, at: NOW - 2 * H, start: NOW + 3 * DAY, end: NOW + 3 * DAY + H });
    const two = state({ spaces, events: [pizza()], asks: [before, offer({ answers: { [KAI]: "yes" } })] });
    expect(openOffers(two, two.events[0], NOW, true).map((a) => a.id)).toEqual(["offer", "before"]);
  });
});

describe("what I asked, once it was answered", () => {
  const s = state({ events: [pizza({ start: NOW + 9 * DAY, end: NOW + 9 * DAY + 2 * H, rsvp: { [TOM]: "going" } })], asks: [ask({ by: ALEX, at: NOW - 5 * DAY })] });
  it("shows an answer that came after days, for two days from when I first see it", () => {
    expect(askedByMe(s, NOW, true)).toHaveLength(1);
    expect(askedByMe(s, NOW, true, () => NOW - DAY)).toHaveLength(1);
    expect(askedByMe(s, NOW, true, () => NOW - 3 * DAY)).toEqual([]);
  });
  it("puts the new answer first", () => {
    const more = { ...s, tasks: [{ id: "t1", spaceId: HOME, title: "Bins", done: false }], asks: [...s.asks, ask({ id: "a2", by: ALEX, kind: "task", items: ["t1"], at: NOW - DAY })] };
    expect(askedByMe(more, NOW, true).map((v) => v.ask.id)).toEqual(["a1", "a2"]);
  });
});

describe("my offer was taken", () => {
  const offer = ask({ id: "offer", by: ALEX, start: NOW + 2 * DAY, end: NOW + 2 * DAY + 2 * H, answers: { [TOM]: "yes" } });
  const at = (over = {}) => state({ events: [pizza({ start: offer.start, end: offer.end, rsvp: { [TOM]: "going" }, ...over })], asks: [ask({ id: "first" }), offer] });
  it("then I'm in, without being asked again", () => {
    expect(takenOffers(at(), NOW).map((a) => a.id)).toEqual(["offer"]);
    expect(waiting(at())).toEqual([]);
  });
  it("unless I answered since, or the plan is somewhere else by now", () => {
    expect(takenOffers(at({ rsvp: { me: "no" } }), NOW)).toEqual([]);
    expect(takenOffers(at({ start: NOW + 5 * DAY, end: NOW + 5 * DAY + H }), NOW)).toEqual([]);
  });
});

describe("answering", () => {
  it("sets one person's answer and takes it back without a trace", () => {
    const yes = answered(ask(), ALEX, "yes");
    expect(yes.answers).toEqual({ me: "yes" });
    expect(answered(yes, ALEX, null)).toEqual(ask());
  });
});
