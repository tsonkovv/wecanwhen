import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { othersWithAccount } from "../domain/people";
import { emptyState, type State, type Task } from "../store";
import { diffState, enqueue, mergePending, remapSpace, sortForFlush, type Op } from "./diff";
import { askRow, availabilityRow, expenseArgs, mealRow, mealTemplateRow, pollRows, rowsToLocal, taskRow, type CloudRows } from "./mapping";

const U = "00000000-0000-0000-0000-0000000000a1"; // me (account)
const S = "00000000-0000-0000-0000-00000000000s"; // space
const MY = "00000000-0000-0000-0000-0000000000m1"; // my member row in S
const JAMIE = "00000000-0000-0000-0000-0000000000m2";

const rows = (over: Partial<CloudRows> = {}): CloudRows => ({
  profile: { id: U, display_name: "Alex", currency: "CZK" },
  spaces: [{ id: S, name: "Home", kind: "household", owner_id: U, created_at: "2026-12-01T10:00:00Z" }],
  members: [
    { id: JAMIE, space_id: S, user_id: null, display_name: "Jamie", role: "member" },
    { id: MY, space_id: S, user_id: U, display_name: "Alex", role: "owner" },
  ],
  events: [], availability: [], tasks: [], shopping: [], notes: [], polls: [], pollOptions: [], pollVotes: [], expenses: [], shares: [], settlements: [],
  ...over,
});

const withData = (patch: Partial<State>): State => ({ ...emptyState(), profile: { name: "Alex", onboarded: true, currency: "EUR" }, ...patch });

describe("rows -> local", () => {
  it("brings each member's drawn picture and mine, dropping keys this app doesn't know (WCW-107)", () => {
    const r = rowsToLocal(rows({
      profile: { id: U, display_name: "Alex", currency: "CZK", avatar: "otter" },
      members: [
        { id: JAMIE, space_id: S, user_id: "u2", display_name: "Jamie", role: "member", avatar: "fox" },
        { id: MY, space_id: S, user_id: U, display_name: "Alex", role: "owner", avatar: "otter" },
        { id: "m3", space_id: S, user_id: null, display_name: "Kai", role: "member", avatar: "<script>" },
      ],
    }), U);
    expect(r.profile?.avatar).toBe("otter");
    const people = r.data.spaces[0].members;
    expect(people.find((m) => m.name === "Jamie")?.avatar).toBe("fox");
    expect(people.find((m) => m.name === "Kai")?.avatar).toBeUndefined();
  });

  it("attaches who's in answers to plans, with my row as 'me' (WCW-052)", () => {
    const E = "00000000-0000-0000-0000-0000000000e9";
    const ev = { id: E, space_id: S, title: "Dinner", starts_at: "2026-12-19T18:00:00Z", ends_at: "2026-12-19T20:00:00Z", all_day: false, note: null, from_poll_id: null };
    const { data } = rowsToLocal(rows({ members: rows().members.map((m) => ({ ...m, user_id: m.user_id ?? "u2" })), events: [ev], responses: [
      { space_id: S, event_id: E, member_id: MY, answer: "going" },
      { space_id: S, event_id: E, member_id: JAMIE, answer: "maybe" },
      { space_id: S, event_id: E, member_id: JAMIE, answer: "nonsense" as never },
    ] }), U);
    expect(data.events[0].rsvp).toEqual({ me: "going", [JAMIE]: "maybe" });
    expect(rowsToLocal(rows({ events: [ev] }), U).data.events[0].rsvp).toBeUndefined();
  });

  it("meals go up with member rows and come back as 'me'; a row this app can't read is left out (WCW-212)", () => {
    const me = { [S]: MY };
    const meal = { id: "d1", spaceId: S, eventId: "e1", date: "2026-12-22", title: "Goulash", source: "gulas", portions: [{ memberId: "me", n: 1 }, { memberId: JAMIE, n: 1.5 }], ingredients: [{ k: "beef", name: "Beef", qty: 150, unit: "g" as const }], listed: 2.5, cooks: ["me"], cookedAt: Date.parse("2026-12-22T19:00:00Z"), kcal: 700, expenseId: "x1", createdAt: 0 };
    const own = { id: "t1", spaceId: S, title: "Soup", ingredients: [], serves: 2, method: "Boil it.", createdAt: 0 };
    const row = mealRow(meal, me);
    expect(row.portions[0].memberId).toBe(MY);
    expect(row.cooks).toEqual([MY]);
    const at = { created_at: "1970-01-01T00:00:00Z" };
    const { data } = rowsToLocal(rows({ meals: [{ ...row, ...at }, { ...row, id: "bad", portions: "two" as never }], mealTemplates: [{ ...mealTemplateRow(own), ...at }] }), U);
    expect(data.meals).toEqual([meal]);
    expect(data.mealTemplates).toEqual([own]);
  });

  it("translates my member row to 'me' and keeps me first", () => {
    const { data, me, profile } = rowsToLocal(rows(), U);
    expect(me).toEqual({ [S]: MY });
    expect(data.spaces[0].owner).toBe("me");
    expect(data.spaces[0].members.map((m) => m.id)).toEqual(["me", JAMIE]);
    expect(profile).toEqual({ name: "Alex", currency: "CZK" });
  });

  it("hides spaces I'm not a member of", () => {
    const { data } = rowsToLocal(rows({ spaces: [...rows().spaces, { id: "x", name: "Other", kind: "friends", owner_id: "y", created_at: "" }] }), U);
    expect(data.spaces.map((s) => s.id)).toEqual([S]);
  });

  it("maps availability, votes and expense shares per space", () => {
    const r = rows({
      availability: [{ id: "a", space_id: S, member_id: MY, starts_at: "2026-12-14T08:00:00Z", ends_at: "2026-12-14T17:00:00Z", status: "busy" }],
      polls: [{ id: "p", space_id: S, question: "Dinner?", closes_on: null, confirmed_option_id: null, event_id: null, created_at: "2026-12-01T00:00:00Z" }],
      pollOptions: [
        { id: "o2", space_id: S, poll_id: "p", label: "Sat", starts_at: null, ends_at: null, position: 1 },
        { id: "o1", space_id: S, poll_id: "p", label: "Fri", starts_at: null, ends_at: null, position: 0 },
      ],
      members: rows().members.map((m) => (m.id === JAMIE ? { ...m, by_link: true } : m)),
      pollVotes: [{ space_id: S, option_id: "o1", member_id: MY }, { space_id: S, option_id: "o1", member_id: JAMIE }],
      expenses: [{ id: "e", space_id: S, title: "Pizza", paid_by: JAMIE, currency: "EUR", total_minor: 1001, spent_on: "2026-12-10" }],
      shares: [{ space_id: S, expense_id: "e", member_id: MY, amount_minor: 501 }, { space_id: S, expense_id: "e", member_id: JAMIE, amount_minor: 500 }],
    });
    const { data } = rowsToLocal(r, U);
    expect(data.availability[0]).toMatchObject({ memberId: "me", start: Date.parse("2026-12-14T08:00:00Z"), status: "busy" });
    expect(data.polls[0].options.map((o) => o.label)).toEqual(["Fri", "Sat"]);
    expect(data.polls[0].options[0].votes).toEqual(["me", JAMIE]);
    expect(data.expenses[0]).toMatchObject({ paidBy: JAMIE, totalMinor: 1001, shares: [{ memberId: "me", amountMinor: 501 }, { memberId: JAMIE, amountMinor: 500 }] });
  });

  it("an answer or a vote somebody gave for a name nobody has joined as doesn't count: only what people say themselves (WCW-256)", () => {
    const [BEN, ANN, GONE, E] = ["m3", "m4", "m5", "e9"].map((x) => `00000000-0000-0000-0000-0000000000${x}`), day = { starts_at: "2026-12-14T18:00:00Z", ends_at: "2026-12-14T20:00:00Z" };
    const vote = (option_id: string, member_id: string, created_by?: string | null) => ({ space_id: S, option_id, member_id, created_by });
    const { data } = rowsToLocal(rows({
      members: [
        ...rows().members.map((m) => (m.id === JAMIE ? { ...m, by_link: true } : m)), { id: BEN, space_id: S, user_id: "u2", display_name: "Ben", role: "member" },
        { id: ANN, space_id: S, user_id: null, display_name: "Ann", role: "member" }, { id: GONE, space_id: S, user_id: null, display_name: "Former member", role: "member" },
      ],
      events: [{ id: E, space_id: S, title: "Cinema", ...day, all_day: false, note: null, from_poll_id: null }],
      // Ben has an account and answered himself; for Jamie and Ann an older version of the app let somebody tap, who
      // has deleted their account since. So has the fourth, whose own answer that is.
      responses: [BEN, JAMIE, ANN, GONE].map((member_id) => ({ space_id: S, event_id: E, member_id, answer: "going" as const, created_by: member_id === BEN ? "u2" : null })),
      polls: [{ id: "p", space_id: S, question: "Dinner?", closes_on: null, confirmed_option_id: null, event_id: null, created_at: "2026-12-01T00:00:00Z" }],
      pollOptions: ["Fri", "Sat"].map((label, position) => ({ id: label, space_id: S, poll_id: "p", label, starts_at: null, ends_at: null, position })),
      // Jamie's vote for Sat came from the poll's link: that one is Jamie's own.
      pollVotes: [vote("Fri", BEN, "u2"), vote("Fri", JAMIE, "u2"), vote("Sat", JAMIE, null), vote("Sat", ANN, U), vote("Fri", ANN, null)],
    }), U);
    expect(data.events[0].rsvp).toEqual({ [BEN]: "going", [GONE]: "going" });
    expect(data.polls[0].options.map((o) => o.votes)).toEqual([[BEN], [JAMIE]]);
  });
});

describe("local -> rows", () => {
  const me = { [S]: MY };
  it("translates 'me' back to my member row in that space", () => {
    expect(availabilityRow({ id: "a", spaceId: S, memberId: "me", start: 0, end: 3_600_000, status: "free" }, me).member_id).toBe(MY);
    // A painted name (Pro spaces) goes along; without one the column is not sent at all.
    expect(availabilityRow({ id: "a", spaceId: S, memberId: "me", start: 0, end: 3_600_000, status: "busy", label: "Gym" }, me).label).toBe("Gym");
    expect("label" in availabilityRow({ id: "a", spaceId: S, memberId: "me", start: 0, end: 3_600_000, status: "busy" }, me)).toBe(false);
    const args = expenseArgs({ id: "e", spaceId: S, title: "x", paidBy: "me", currency: "EUR", totalMinor: 3, date: "2026-12-10", shares: [{ memberId: "me", amountMinor: 2 }, { memberId: JAMIE, amountMinor: 1 }] }, me);
    expect(args.p_paid_by).toBe(MY);
    expect(args.p_shares).toEqual([{ member_id: MY, amount_minor: 2 }, { member_id: JAMIE, amount_minor: 1 }]);
    const { votes, options } = pollRows({ id: "p", spaceId: S, question: "?", createdAt: 0, options: [{ id: "o", label: "Fri", votes: ["me", JAMIE] }, { id: "o2", label: "Sat", votes: [] }] }, me);
    expect(votes.map((v) => v.member_id)).toEqual([MY]); // Jamie votes on their own phone (WCW-256)
    expect(options.map((o) => o.position)).toEqual([0, 1]);
  });

  it("marks other account-holders so sync leaves their votes alone (QA-03)", () => {
    const BEN = "00000000-0000-0000-0000-0000000000m3";
    const { data } = rowsToLocal(rows({ members: [...rows().members, { id: BEN, space_id: S, user_id: "00000000-0000-0000-0000-0000000000b1", display_name: "Ben", role: "member" }] }), U);
    expect([...othersWithAccount(data.spaces[0])]).toEqual([BEN]); // not me, not Jamie (no account)
    expect(othersWithAccount(undefined).size).toBe(0);
  });

  it("round-trips through rows", () => {
    const { data } = rowsToLocal(rows({ tasks: [{ id: "t", space_id: S, title: "Bins", due_on: "2026-12-15", assignee_id: MY, done: false, created_at: "2026-12-01T00:00:00Z" }] }), U);
    expect(data.tasks[0]).toMatchObject({ assignee: "me", due: "2026-12-15" });
  });

  it("repeating tasks carry their rule, with 'me' in the rotation mapped both ways (WCW-031)", () => {
    const repeat = { every: "week" as const, interval: 1, start: "2026-12-15", rotate: [MY, JAMIE] };
    const { data } = rowsToLocal(rows({ tasks: [{ id: "t", space_id: S, title: "Bins", due_on: "2026-12-15", assignee_id: MY, done: false, repeat }] }), U);
    expect(data.tasks[0].repeat).toEqual({ ...repeat, rotate: ["me", JAMIE] });
    expect(taskRow(data.tasks[0], me).repeat).toEqual(repeat);
  });

  it("a long-term reminder keeps its rule both ways, and one that is no longer yearly says so (WCW-224)", () => {
    const remind = { days: 30, about: "car" as const, last: "2026-03-14" };
    const row = { id: "t", space_id: S, title: "Car insurance", due_on: "2027-03-14", assignee_id: null, done: false, remind, repeat: { every: "month" as const, interval: 12, start: "2026-03-14", fromDone: true } };
    const { data } = rowsToLocal(rows({ tasks: [row, { ...row, id: "u", repeat: null, remind: { days: "soon" } as never }] }), U);
    expect(data.tasks[0]).toMatchObject({ remind, repeat: { fromDone: true } });
    expect(data.tasks[1]).not.toHaveProperty("remind"); // damaged: an ordinary to-do, not lost
    expect(taskRow(data.tasks[0], me)).toMatchObject({ remind, repeat: { every: "month", interval: 12, start: "2026-03-14", fromDone: true } });
    expect(taskRow({ ...data.tasks[0], repeat: undefined }, me)).toMatchObject({ remind, repeat: null });
    expect("remind" in taskRow(data.tasks[1], me)).toBe(false);
  });

  it("plain tasks send no repeat field, so they sync before the repeat column exists", () => {
    expect("repeat" in taskRow({ id: "t", spaceId: S, title: "Bins", done: false, createdAt: 0 }, me)).toBe(false);
    const { data } = rowsToLocal(rows({ tasks: [{ id: "t", space_id: S, title: "Bins", due_on: null, assignee_id: null, done: false, repeat: { every: "fortnight" } as never }] }), U);
    expect(data.tasks[0].repeat).toBeUndefined();
  });

  it("to-do details round-trip; who added it maps to a member, 'me' for this account (WCW-058)", () => {
    const row = { id: "t", space_id: S, title: "Vet", due_on: "2026-12-19", assignee_id: JAMIE, done: false,
      kind: "vet", due_time: "14:30:00", minutes: 45, place: "Clinic", note: "Card", is_private: false, created_by: U };
    const { data } = rowsToLocal(rows({ tasks: [row] }), U);
    expect(data.tasks[0]).toMatchObject({ kind: "vet", time: "14:30", mins: 45, place: "Clinic", note: "Card", by: "me", assignee: JAMIE });
    expect(data.tasks[0].private).toBeUndefined();
    expect(taskRow(data.tasks[0], me)).toMatchObject({ kind: "vet", due_time: "14:30", minutes: 45, place: "Clinic", note: "Card", is_private: false });
    expect("created_by" in taskRow(data.tasks[0], me)).toBe(false); // stamped by the server
  });

  it("a cleared detail is sent as null so other devices clear it too", () => {
    expect(taskRow({ id: "t", spaceId: S, title: "Bins", done: false, createdAt: 0 }, me))
      .toMatchObject({ kind: null, due_time: null, minutes: null, place: null, note: null, is_private: false });
  });
});

describe("diff and outbox", () => {
  const base = withData({
    spaces: [{ id: S, name: "Home", kind: "household", owner: "me", createdAt: 0, members: [{ id: "me", name: "Alex" }, { id: JAMIE, name: "Jamie" }] }],
    tasks: [{ id: "t1", spaceId: S, title: "Bins", done: false, createdAt: 0 }],
  });

  it("emits a put for changed rows, saying which were there before, and a del for removed rows", () => {
    const next = { ...base, tasks: [{ ...base.tasks[0], done: true }, { id: "t2", spaceId: S, title: "Dishes", done: false, createdAt: 0 }] };
    expect(diffState(base, next)).toEqual([{ kind: "task", id: "t1", op: "put", edit: true, fields: ["done", "done_at"] }, { kind: "task", id: "t2", op: "put" }]);
    expect(diffState(next, { ...next, tasks: [] })).toEqual([{ kind: "task", id: "t1", op: "del" }, { kind: "task", id: "t2", op: "del" }]);
  });

  it("never uploads my own member row and lets the database cascade a deleted space", () => {
    const renamed = { ...base, profile: { ...base.profile, name: "Al" }, spaces: base.spaces.map((s) => ({ ...s, members: s.members.map((m) => (m.id === "me" ? { ...m, name: "Al" } : m)) })) };
    expect(diffState(base, renamed)).toEqual([{ kind: "profile", id: "me", op: "put" }]);
    expect(diffState(base, { ...base, spaces: [], tasks: [] })).toEqual([{ kind: "space", id: S, op: "del" }]);
  });

  it("uploads the profile when the picture changes (WCW-107)", () => {
    expect(diffState(base, { ...base, profile: { ...base.profile, avatar: "owl" } })).toEqual([{ kind: "profile", id: "me", op: "put" }]);
  });

  it("coalesces repeated changes and uploads parents first", () => {
    let q = enqueue([], [{ kind: "task", id: "t", op: "put" }, { kind: "space", id: S, op: "put" }]);
    q = enqueue(q, [{ kind: "task", id: "t", op: "del" }]);
    expect(q).toHaveLength(2);
    expect(sortForFlush(q).map((o) => `${o.kind}:${o.op}`)).toEqual(["space:put", "task:del"]);
  });

  it("removes a poll's answers in the cloud only after this device took one out (WCW-145)", () => {
    const poll = { id: "p1", spaceId: S, question: "Dinner?", createdAt: 0, options: [{ id: "a", label: "Pizza", votes: [] }, { id: "b", label: "Sushi", votes: [] }] };
    const withPoll = { ...base, polls: [poll] };
    const added = { ...withPoll, polls: [{ ...poll, options: [...poll.options, { id: "c", label: "Thai", votes: ["me"] }] }] };
    const voted = { ...withPoll, polls: [{ ...poll, options: [{ ...poll.options[0], votes: ["me"] }, poll.options[1]] }] };
    const edited = { ...withPoll, polls: [{ ...poll, options: [poll.options[0]] }] };
    const put = (change: object) => ({ kind: "poll", id: "p1", op: "put", edit: true, change: { added: [], removed: [], voters: [], ...change } }) as const;
    expect(diffState(withPoll, added)).toEqual([put({ added: ["c"], voters: ["me"] })]);
    expect(diffState(withPoll, voted)).toEqual([put({ voters: ["me"] })]);
    expect(diffState(withPoll, edited)).toEqual([{ ...put({ removed: ["b"] }), prune: true }]);
    // a vote after an edit that hasn't uploaded yet keeps the removal
    expect(enqueue(diffState(withPoll, edited), diffState(withPoll, voted))).toEqual([{ ...put({ removed: ["b"], voters: ["me"] }), prune: true }]);
  });

  it("says what a change of a poll touched, also of two that wait together; something new goes up whole (WCW-251)", () => {
    const poll = { id: "p1", spaceId: S, question: "Dinner?", createdAt: 0, deadline: "2026-12-20", options: [{ id: "a", label: "Pizza", votes: ["kid"] }, { id: "b", label: "Sushi", votes: ["me", "kid"] }] };
    const at = (p: object) => ({ ...base, polls: [{ ...poll, ...p }] }), [a, b] = poll.options, none = { added: [], removed: [], voters: [] };
    const change = (p: object) => diffState(at({}), at(p))[0].change;
    expect(change({ options: [{ ...a, votes: ["kid", "me"] }, b] })).toEqual({ ...none, voters: ["me"] });
    expect(change({ options: [{ ...a, votes: [] }, b] })).toEqual({ ...none, voters: ["kid"] });
    expect(change({ question: "Lunch?" })).toEqual({ ...none, question: true });
    expect(change({ deadline: undefined })).toEqual({ ...none, date: true });
    expect(change({ confirmedOptionId: "a" })).toEqual({ ...none, decision: true });
    expect(change({ options: [{ id: "c", label: "Pasta", votes: [] }, b] })).toEqual({ ...none, added: ["c"], removed: ["a"] }); // nobody changed their mind
    const vote = diffState(at({}), at({ options: [{ ...a, votes: ["kid", "me"] }, b] })), words = diffState(at({}), at({ question: "Lunch?" })), made = diffState({ ...base, polls: [] }, at({}));
    expect([enqueue(vote, words), enqueue(words, vote), enqueue(made, vote), enqueue([{ kind: "poll", id: "p1", op: "put", edit: true }], vote)].map(([o]) => o.change)).toEqual([{ ...none, question: true, voters: ["me"] }, { ...none, question: true, voters: ["me"] }, undefined, undefined]);
  });

  it("says what a poll was closed with when it is opened again, also on top of a change that still waits (WCW-253)", () => {
    const poll = { id: "p1", spaceId: S, question: "Dinner?", createdAt: 0, options: [{ id: "a", label: "Pizza", votes: [] }, { id: "b", label: "Sushi", votes: [] }] };
    const at = (p: object) => ({ ...base, polls: [{ ...poll, ...p }] }), from = (a: object, b: object) => diffState(at(a), at(b));
    const [a, b] = [{ confirmedOptionId: "a" }, { confirmedOptionId: "b" }], old = [{ kind: "poll", id: "p1", op: "put", edit: true }] as const;
    expect([from({}, a), from(a, b), from({}, { question: "Lunch?" })].map(([o]) => o.opened)).toEqual([undefined, undefined, undefined]);
    expect(from(a, {})[0].opened).toEqual([{ option: "a" }]);
    expect(from({ ...a, eventId: "e1" }, {})[0].opened).toEqual([{ option: "a", plan: "e1" }]);
    const queued = (...changes: ReturnType<typeof from>[]) => changes.reduce((q, c) => enqueue(q, c))[0].opened;
    expect(queued(from(a, {}), from({}, b), from(b, {}), from({}, { question: "Lunch?" }), from({}, a), from(a, {}))).toEqual([{ option: "a" }, { option: "b" }]);
    expect(queued([...old], from(a, {}))).toEqual([{ option: "a" }]);
    // deleted, and brought back by Undo
    const gone = { ...base, polls: [] };
    expect(queued(from(a, {}), diffState(at({}), gone), diffState(gone, at({})))).toEqual([{ option: "a" }]);
    expect(queued([...old], from({}, { question: "Lunch?" }))).toBeUndefined();
  });

  it("a new name for a space is an edit, but a new space stays new until it is up (WCW-235)", () => {
    const base = withData({ spaces: [{ id: S, name: "Home", kind: "household", owner: "me", createdAt: 0, members: [{ id: "me", name: "Alex" }] }] });
    const renamed = { ...base, spaces: [{ ...base.spaces[0], name: "Flat" }] };
    expect(diffState(base, renamed)).toEqual([{ kind: "space", id: S, op: "put", edit: true }]);
    const made = diffState(withData({}), base);
    expect(made).toEqual([{ kind: "space", id: S, op: "put" }]);
    expect(enqueue(made, diffState(base, renamed))).toEqual([{ kind: "space", id: S, op: "put" }]);
    expect(enqueue(diffState(base, renamed), diffState(renamed, base))).toEqual([{ kind: "space", id: S, op: "put", edit: true }]);
  });

  it("one cost gone and one new in the same step is a correction, and nothing else is (WCW-234)", () => {
    const has = (key: "expenses" | "notes", ...ids: string[]) => ({ ...base, [key]: ids.map((id) => ({ id, spaceId: S })) });
    const corrected = (a: State, b: State) => diffState(a, b).flatMap((o) => (o.corrects ? [[o.id, o.corrects]] : []));
    expect(corrected(has("expenses", "a"), has("expenses", "b"))).toEqual([["b", "a"]]);
    for (const [a, b] of [[["a", "b"], ["c"]], [["a"], ["b", "c"]]]) expect(corrected(has("expenses", ...a), has("expenses", ...b))).toEqual([]); // a backup put back
    expect(corrected(has("notes", "a"), has("notes", "b"))).toEqual([]);
    const list = diffState(has("expenses", "a"), has("expenses", "b"));
    expect(enqueue(list, list)).toEqual(list); // read once more from another window, it says the same
    expect(enqueue([list[1]], [list[0]])).toEqual([list[1], list[0]]);
  });

  it("export of the whole device becomes an import queue", () => {
    const ops = diffState(emptyState(), base);
    expect(ops).toContainEqual({ kind: "space", id: S, op: "put" });
    expect(ops).toContainEqual({ kind: "member", id: JAMIE, op: "put", spaceId: S });
    expect(ops).toContainEqual({ kind: "task", id: "t1", op: "put" });
  });

  it("two joined changes read the same whichever of them a window had: or two windows write them over each other again and again (WCW-267)", () => {
    const poll = { kind: "poll", id: "p", op: "put", edit: true } as const, first: Op = { ...poll, prune: true, n: "1" }, second: Op = { ...poll, again: true, n: "2" };
    const [joined] = enqueue([first], [second]), read = (mine: Op) => JSON.stringify(enqueue([mine], [joined])[0]);
    expect([read(first), read(second)]).toEqual([JSON.stringify(joined), JSON.stringify(joined)]);
  });
});

describe("merging a pull with unsent changes", () => {
  const cloud = rowsToLocal(rows({ tasks: [{ id: "t1", space_id: S, title: "Bins", due_on: null, assignee_id: null, done: false }] }), U).data;

  it("cloud wins unless the row has a pending local change", () => {
    const local = withData({ ...cloud, tasks: [{ ...cloud.tasks[0], done: true }, { id: "t2", spaceId: S, title: "New", done: false, createdAt: 0 }] });
    expect(mergePending(cloud, local, []).tasks.map((t) => [t.id, t.done])).toEqual([["t1", false]]);
    const merged = mergePending(cloud, local, [{ kind: "task", id: "t1", op: "put" }, { kind: "task", id: "t2", op: "put" }]);
    expect(merged.tasks.map((t) => [t.id, t.done])).toEqual([["t1", true], ["t2", false]]);
    expect(mergePending(cloud, withData(cloud), [{ kind: "task", id: "t1", op: "del" }]).tasks).toEqual([]);
  });

  it("keeps a space created offline, with its contents", () => {
    const local = withData({
      ...cloud,
      spaces: [...cloud.spaces, { id: "new", name: "Trip", kind: "travel", owner: "me", createdAt: 0, members: [{ id: "me", name: "Alex" }] }],
      notes: [{ id: "n", spaceId: "new", text: "Passports", createdAt: 0 }],
    });
    const merged = mergePending(cloud, local, [{ kind: "space", id: "new", op: "put" }]);
    expect(merged.spaces.map((s) => s.id)).toEqual([S, "new"]);
    expect(merged.notes.map((n) => n.id)).toEqual(["n"]);
  });

  it("a space deleted here goes with everything in it, also while the deletion waits (WCW-233)", () => {
    const merged = mergePending(cloud, withData({}), [{ kind: "space", id: S, op: "del" }]);
    expect([merged.spaces, merged.tasks]).toEqual([[], []]);
  });

  it("remaps a space id everywhere once the server assigns it", () => {
    const local = withData({ spaces: [{ id: "tmp", name: "Trip", kind: "travel", owner: "me", createdAt: 0, members: [] }], notes: [{ id: "n", spaceId: "tmp", text: "x", createdAt: 0 }] });
    const out = remapSpace(local, "tmp", S);
    expect(out.spaces[0].id).toBe(S);
    expect(out.notes[0].spaceId).toBe(S);
  });
});

/* ---------------- sync engine against an in-memory database (WCW-036) ---------------- */

type Row = Record<string, unknown>;
type Res = { data?: unknown; error?: { message: string; code?: string } | null; status?: number };
interface Call { table: string; action: string; payload?: unknown; filters: [string, string, unknown][] }

/** True when this text stands anywhere in what is sent. */
const says = (v: unknown, text: string): boolean => v === text || (!!v && typeof v === "object" && Object.values(v).some((x) => says(x, text)));

/** What a row belongs to, as the database knows it: its column, and the table that has to have it. */
const BELONGS: Record<string, [string, string]> = {
  events: ["from_poll_id", "polls"], polls: ["event_id", "events"], poll_options: ["poll_id", "polls"], poll_votes: ["option_id", "poll_options"], event_responses: ["event_id", "events"], ask_answers: ["ask_id", "asks"], expense_thanks: ["expense_id", "expenses"],
};

/** Columns that are emptied when what they point at is deleted; every other row in BELONGS goes with it. */
const EMPTIED: [string, string, string][] = [["events", "from_poll_id", "polls"], ["polls", "event_id", "events"], ["polls", "confirmed_option_id", "poll_options"]];

/** Just enough of supabase-js for sync.ts: tables in memory, the foreign keys of polls and plans enforced. */
class FakeDb {
  tables: Record<string, Row[]> = {};
  calls: Call[] = [];
  /** Return a result to override the default behaviour of one request. */
  hook: ((call: Call) => Res | void) | null = null;
  /** Holds one answer back: what the request found stays, only the answer comes later. */
  wait: ((call: Call) => Promise<void> | void) | null = null;
  channels: { name: string }[] = [];
  removed: unknown[] = [];

  from(table: string) { return new Query(this, table); }
  rpc(name: string, args: unknown) { return new Query(this, name, "rpc", args); }
  channel(name: string) {
    const ch = { name, on: () => ch, subscribe: () => ch, unsubscribe: async () => "ok" };
    this.channels.push(ch);
    return ch;
  }
  async removeChannel(ch: unknown) { this.removed.push(ch); return "ok"; }

  rows(table: string) { return (this.tables[table] ??= []); }
  fkError(table: string, row: Row): Res | null {
    const [column, parent] = BELONGS[table] ?? [];
    if (!column || !row[column] || this.rows(parent).some((x) => x.id === row[column])) return null;
    return { error: { code: "23503", message: `insert or update on table "${table}" violates foreign key constraint` }, status: 409 };
  }
  run(q: Query): Res {
    const call: Call = { table: q.table, action: q.action, payload: q.payload, filters: q.filters };
    this.calls.push(call);
    // "me" is a word of this app, no id: Postgres refuses it, and inside a JSON column everybody would read it as themselves (WCW-236)
    if (says(q.payload, "me")) return { data: null, error: { code: "22P02", message: 'invalid input syntax for type uuid: "me"' }, status: 400 };
    const over = this.hook?.(call);
    if (over) return { data: null, error: null, status: 200, ...over };
    const match = (r: Row) => q.filters.every(([op, col, v]) => (op === "eq" ? r[col] === v : op === "is" ? (r[col] ?? null) === v : op === "in" ? (v as unknown[]).includes(r[col]) : op === "notin" ? !(v as unknown[]).includes(r[col]) : op === "gt" ? r[col] === undefined || String(r[col]) > String(v) : true));
    const key = (r: Row) => (r.id as string) ?? (r.member_id ? `${r.option_id ?? r.event_id ?? r.ask_id}|${r.member_id}` : (r.space_id as string));
    const t = this.rows(q.table);
    switch (q.action) {
      case "rpc": return { data: null, error: null, status: 200 };
      case "select": {
        const found = t.filter(match);
        return { data: q.one ? found[0] ?? null : found, error: null, status: 200 };
      }
      case "upsert": case "insert": {
        for (const row of [q.payload].flat() as Row[]) {
          const fk = this.fkError(q.table, row);
          if (fk) return fk;
          const i = t.findIndex((x) => key(x) === key(row));
          if (i < 0) t.push({ ...row });
          else if (!q.ignoreDuplicates) t[i] = { ...t[i], ...row };
        }
        return { data: null, error: null, status: 201 };
      }
      case "update": {
        const found = t.filter(match);
        for (const r of found) {
          const fk = this.fkError(q.table, { ...r, ...(q.payload as Row) });
          if (fk) return fk;
          Object.assign(r, q.payload);
        }
        return { data: found, error: null, status: 200 };
      }
      case "delete": {
        const found = t.filter(match);
        this.drop(q.table, found);
        return { data: found, error: null, status: 200 };
      }
    }
    return { data: null, error: null, status: 200 };
  }
  /** Deletes rows, and does with what points at them what the schema says (on delete set null, on delete cascade). */
  drop(table: string, gone: Row[]) {
    if (!gone.length) return;
    this.tables[table] = this.rows(table).filter((r) => !gone.includes(r));
    const at = (column: string) => (r: Row) => gone.some((x) => x.id !== undefined && x.id === r[column]);
    for (const [child, column, parent] of EMPTIED) if (parent === table) for (const r of this.rows(child).filter(at(column))) r[column] = null;
    for (const [child, [column, parent]] of Object.entries(BELONGS)) if (parent === table && !EMPTIED.some(([c, k]) => c === child && k === column)) this.drop(child, this.rows(child).filter(at(column)));
  }
}

class Query {
  filters: [string, string, unknown][] = [];
  one = false;
  ignoreDuplicates = false;
  constructor(private db: FakeDb, public table: string, public action = "", public payload?: unknown) {}
  select() { if (!this.action) this.action = "select"; return this; }
  insert(p: unknown) { this.action = "insert"; this.payload = p; return this; }
  upsert(p: unknown, o?: { ignoreDuplicates?: boolean }) { this.action = "upsert"; this.payload = p; this.ignoreDuplicates = !!o?.ignoreDuplicates; return this; }
  update(p: unknown) { this.action = "update"; this.payload = p; return this; }
  delete() { this.action = "delete"; return this; }
  eq(col: string, v: unknown) { this.filters.push(["eq", col, v]); return this; }
  is(col: string, v: unknown) { this.filters.push(["is", col, v]); return this; }
  in(col: string, v: unknown) { this.filters.push(["in", col, v]); return this; }
  not(col: string, op: string, v: string) { if (op === "in") this.filters.push(["notin", col, v.slice(1, -1).split(",")]); return this; }
  gt(col: string, v: unknown) { this.filters.push(["gt", col, v]); return this; }
  order() { return this; }
  range() { return this; }
  maybeSingle() { this.one = true; return this; }
  single() { this.one = true; return this; }
  then<A, B>(ok: (r: Res) => A, bad?: (e: unknown) => B) { return Promise.resolve().then(async () => { const res = this.db.run(this); await this.db.wait?.({ table: this.table, action: this.action, payload: this.payload, filters: this.filters }); return res; }).then(ok, bad); }
}

/** save_space() as the database does it: a new space under the id it has on the device, once, and with room for two on Free (WCW-235). */
function makesSpaces(db: FakeDb) {
  db.hook = (c) => {
    if (c.table !== "save_space") return;
    const { p_id: id, p_name: name, p_kind: kind } = c.payload as { p_id: string; p_name: string; p_kind: string };
    const mine = db.rows("space_members").find((m) => m.space_id === id && m.user_id === U);
    if (mine) { Object.assign(db.rows("spaces").find((x) => x.id === id)!, { name }); return { data: mine.id }; }
    if (db.rows("spaces").filter((x) => x.kind !== "personal").length >= 2) return { error: { code: "P0001", message: "Free includes 2 shared spaces you own: one of up to 4 people and one of up to 2" }, status: 400 };
    const row = { id: crypto.randomUUID(), space_id: id, user_id: U, display_name: "Alex", role: "owner" };
    db.rows("spaces").push({ id, name, kind, owner_id: U, created_at: "2026-12-25T09:00:00Z" });
    db.rows("space_members").push(row);
    return { data: row.id };
  };
}

const h = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("./client", () => ({ cloudEnabled: true, AUTH_KEY: "wcw-auth", cloud: () => Promise.resolve(h.db) }));

describe("sync engine (WCW-036)", () => {
  const T1 = "00000000-0000-0000-0000-0000000000f1";
  const N1 = "00000000-0000-0000-0000-0000000000e1";
  const session = { user: { id: U } } as never;
  let db: FakeDb;
  let storage: Map<string, string>;
  let blocked: Set<string>;
  let store: typeof import("../store");
  let sync: typeof import("./sync");

  const space = { id: S, name: "Home", kind: "personal" as const, owner: "me", createdAt: 0, members: [{ id: "me", name: "Alex" }] };
  const linked = (patch: Partial<State> = {}): State =>
    withData({ spaces: [space], tasks: [{ id: T1, spaceId: S, title: "Bins", done: false, createdAt: 0 }], cloud: { userId: U, me: { [S]: MY } }, ...patch });
  const outbox = () => JSON.parse(storage.get("wcw-outbox-v1") ?? "[]") as { kind: string; id: string; op: string }[];
  const heldOps = () => JSON.parse(storage.get("wcw-outbox-held-v1") ?? "[]") as { kind: string; id: string }[];

  async function boot(local: State, queued: unknown[] = []) {
    storage.set("wcw-data-v1", JSON.stringify(local));
    storage.set("wcw-outbox-v1", JSON.stringify(queued));
    store = await import("../store");
    sync = await import("./sync");
    await sync.onSession(session);
  }

  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
    vi.setSystemTime(new Date("2026-12-14T10:00:00Z"));
    storage = new Map();
    blocked = new Set();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => { if (blocked.has(k)) throw new DOMException("full", "QuotaExceededError"); storage.set(k, v); },
      removeItem: (k: string) => { if (blocked.has(k)) throw new DOMException("full", "QuotaExceededError"); storage.delete(k); },
    });
    vi.stubGlobal("window", { addEventListener() {}, removeEventListener() {}, location: { origin: "https://example.test" } });
    vi.stubGlobal("document", { addEventListener() {}, visibilityState: "visible" });
    vi.stubGlobal("navigator", { onLine: true });
    vi.stubGlobal("location", { pathname: "/app" });
    db = new FakeDb();
    db.tables.spaces = [{ id: S, name: "Home", kind: "personal", owner_id: U, created_at: "2026-12-01T10:00:00Z" }];
    db.tables.space_members = [{ id: MY, space_id: S, user_id: U, display_name: "Alex", role: "owner" }];
    db.tables.profiles = [{ id: U, display_name: "Alex", currency: "EUR" }];
    h.db = db;
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function bootSignedOut(local: State, queued: unknown[] = []) {
    storage.set("wcw-data-v1", JSON.stringify(local));
    storage.set("wcw-outbox-v1", JSON.stringify(queued));
    store = await import("../store");
    sync = await import("./sync");
    await sync.onSession(null);
  }

  it("removes an account's copy when the app opens and its session has ended elsewhere", async () => {
    storage.set("wcw-outbox-done-v1", JSON.stringify([{ key: `task:${T1}`, n: "1", at: Date.now() }]));
    await bootSignedOut(linked());
    expect(storage.has("wcw-outbox-done-v1")).toBe(false);
    expect(store.getState().cloud).toBeUndefined();
    expect(store.getState().spaces).toEqual([]);
    expect(store.getState().profile.onboarded).toBe(false);
  });

  it("keeps the account's copy while a stored session may still refresh (slow or offline start)", async () => {
    storage.set("wcw-auth", "{}");
    await bootSignedOut(linked());
    expect(store.getState().cloud?.userId).toBe(U);
    expect(store.getState().tasks.map((t) => t.id)).toEqual([T1]);
  });

  it("keeps it while changes still wait to upload, and never touches device-only data", async () => {
    await bootSignedOut(linked(), [{ kind: "task", id: T1, op: "put" }]);
    expect(store.getState().cloud?.userId).toBe(U);
    vi.resetModules();
    storage.clear();
    await bootSignedOut(withData({ spaces: [space] }));
    expect(store.getState().spaces.map((x) => x.id)).toEqual([S]);
  });

  it("a week kept on a free-time link waits for the account, goes up when the app starts, and is still there after the download (WCW-252)", async () => {
    makesSpaces(db);
    const free = Array.from({ length: 28 }, (_, i) => i === 2 || i === 10);
    storage.set("wcw-data-v1", JSON.stringify(linked({ tasks: [] })));
    store = await import("../store");
    sync = await import("./sync");
    sync.wire(); // what /t does before it writes; there is no session yet
    const id = store.actions.importTogether({ v: 1, week: "2026-12-14", people: [{ name: "Jo", free }, { name: "Alex", free }] }, 1);
    expect(outbox().map((o) => o.kind).slice(0, 2)).toEqual(["space", "member"]);
    expect(outbox()).toHaveLength(2 + store.getState().availability.length);
    await sync.onSession(session);
    expect(outbox()).toEqual([]);
    expect(db.rows("spaces").map((x) => x.name)).toEqual(["Home", "Alex & Jo"]);
    expect(store.getState().spaces.map((x) => x.id)).toEqual([S, id]);
    expect(store.getState().availability.filter((a) => a.spaceId === id && a.status === "free")).toHaveLength(4);
  });

  it("keeps a newer edit made while the older one was uploading (fix 1)", async () => {
    let edited = false;
    db.hook = (c) => {
      if (c.table === "tasks" && c.action === "upsert" && !edited) { edited = true; store.actions.toggleTask(T1); }
    };
    await boot(linked(), [{ kind: "task", id: T1, op: "put" }]);
    expect(edited).toBe(true);
    expect(db.rows("tasks").find((t) => t.id === T1)?.done).toBe(true);
    expect(store.getState().tasks.find((t) => t.id === T1)?.done).toBe(true);
    expect(outbox()).toEqual([]);
  });

  it("keeps a change the server may accept later and retries it after a backoff (fix 2)", async () => {
    let fail = true;
    db.hook = (c) => (c.table === "tasks" && c.action === "upsert" && fail ? { error: { code: "57014", message: "canceling statement due to statement timeout" }, status: 500 } : undefined);
    await boot(linked(), [{ kind: "task", id: T1, op: "put" }]);
    expect(outbox()).toMatchObject([{ kind: "task", id: T1, op: "put", attempts: 1 }]);
    expect(store.getState().tasks.map((t) => t.id)).toEqual([T1]); // not replaced by the cloud copy
    fail = false;
    vi.setSystemTime(Date.now() + 60_000);
    await sync.syncNow();
    expect(outbox()).toEqual([]);
    expect(db.rows("tasks").map((t) => t.id)).toEqual([T1]);
  });

  const refusesTasks = (c: Call) => (c.table === "tasks" && ["update", "upsert"].includes(c.action) ? { error: { code: "23514", message: "violates check constraint" }, status: 400 } : undefined);
  it("drops a change the server refuses for good: the shared copy wins (fix 2)", async () => {
    db.tables.tasks = [{ id: T1, space_id: S, title: "Bins (cloud)", due_on: null, assignee_id: null, done: false }];
    db.hook = refusesTasks;
    await boot(linked(), [{ kind: "task", id: T1, op: "put", edit: true }]);
    expect([outbox(), heldOps(), store.getState().tasks.map((t) => t.title)]).toEqual([[], [], ["Bins (cloud)"]]);
  });

  it("something new the server refuses for good has no shared copy: it stays on this device (WCW-245)", async () => {
    db.hook = refusesTasks;
    await boot(linked(), [{ kind: "task", id: T1, op: "put" }]);
    expect(outbox()).toEqual([]);
    expect(heldOps()).toMatchObject([{ kind: "task", id: T1 }]);
    expect(store.getState().tasks.map((t) => t.id)).toEqual([T1]);
  });

  describe("days of somebody who has joined are theirs alone (WCW-252)", () => {
    const A1 = "00000000-0000-0000-0000-0000000000c1", start = Date.parse("2026-12-19T10:00:00Z");
    const free = { id: A1, spaceId: S, memberId: JAMIE, start, end: start + 3_600_000, status: "free" as const };
    // this phone still thinks Jamie is a name without an account
    const withJamie = () => linked({ tasks: [], spaces: [{ ...space, kind: "couple", members: [{ id: "me", name: "Alex" }, { id: JAMIE, name: "Jamie" }] }], availability: [free] });
    const jamieIn = (account: string | null) => {
      db.tables.spaces[0].kind = "couple";
      db.rows("space_members").push({ id: JAMIE, space_id: S, user_id: account, display_name: "Jamie", role: "member" });
      db.hook = (c) => (c.table === "availability" && c.action === "upsert" && account ? { error: { code: "42501", message: "new row violates row-level security policy" }, status: 403 } : undefined);
    };
    const JOINED = "00000000-0000-0000-0000-0000000000b1";

    it("refused by the account, they go again here instead of waiting for ever", async () => {
      jamieIn(JOINED);
      await boot(withJamie(), [{ kind: "availability", id: A1, op: "put" }]);
      expect([store.getState().availability, outbox(), heldOps()]).toEqual([[], [], []]);
    });

    it("a phone that already keeps such a day lets go of it", async () => {
      jamieIn(JOINED);
      storage.set("wcw-outbox-held-v1", JSON.stringify([{ kind: "availability", id: A1, op: "put", n: "1" }]));
      await boot(withJamie());
      expect([store.getState().availability, heldOps()]).toEqual([[], []]);
    });

    it("a name without an account keeps what was filled in for it", async () => {
      jamieIn(null);
      await boot(withJamie(), [{ kind: "availability", id: A1, op: "put" }]);
      expect(store.getState().availability.map((a) => a.id)).toEqual([A1]);
      expect(db.rows("availability").map((a) => a.id)).toEqual([A1]);
    });
  });

  it("holds an unexplained failure after a few attempts without blocking the queue, keeping the local row (fix 2)", async () => {
    db.hook = (c) => (c.table === "tasks" && c.action === "upsert" ? { error: { code: "XX000", message: "internal error" }, status: 400 } : undefined);
    await boot(linked({ notes: [{ id: N1, spaceId: S, text: "Passports", createdAt: 0 }] }), [{ kind: "task", id: T1, op: "put" }, { kind: "note", id: N1, op: "put" }]);
    for (let i = 1; i < sync.UNKNOWN_CAP; i++) {
      expect(db.rows("notes")).toEqual([]); // later changes wait behind it, in order
      vi.setSystemTime(Date.now() + 10 * 60_000);
      await sync.syncNow();
    }
    expect(outbox()).toEqual([]);
    expect(heldOps()).toMatchObject([{ kind: "task", id: T1 }]);
    expect(db.rows("notes").map((n) => n.id)).toEqual([N1]);
    expect(store.getState().tasks.map((t) => t.id)).toEqual([T1]);
    expect(sync.classify({ code: "40P01", message: "deadlock" })).toBe("retry");
    expect(sync.classify({ code: "PGRST301", message: "JWT expired" })).toBe("auth");
    expect(sync.classify({ message: "TypeError: Failed to fetch" })).toBe("network");
    expect(sync.classify({ code: "42501", message: "rls" })).toBe("permanent");
    expect(sync.classify({ message: "Bad gateway" }, 502)).toBe("retry");
    expect(sync.classify({ message: "Too many" }, 429)).toBe("retry");
  });

  it("raises the save warning when the outbox can't be stored, and doesn't overwrite local data until it is (fix 3)", async () => {
    db.tables.tasks = [{ id: T1, space_id: S, title: "Bins (cloud)", due_on: null, assignee_id: null, done: false }];
    await boot(linked({ tasks: [{ id: T1, spaceId: S, title: "Bins", done: false, createdAt: 0 }] }));
    // pulled once: cloud wins (nothing pending)
    expect(store.getState().tasks[0].title).toBe("Bins (cloud)");
    db.tables.notes = [{ id: N1, space_id: S, body: "From the other phone" }];
    blocked.add("wcw-outbox-v1");
    db.hook = (c) => (c.table === "tasks" && c.action === "upsert" ? { error: { message: "TypeError: Failed to fetch" }, status: 0 } : undefined);
    store.actions.toggleTask(T1);
    expect(store.saveFailedNow()).toBe(true);
    db.hook = null;
    await sync.syncNow();
    expect(store.getState().notes).toEqual([]); // pull did not replace this device's data
    blocked.clear();
    expect(store.retrySave()).toBe(true);
    expect(store.saveFailedNow()).toBe(false);
    await sync.syncNow();
    expect(store.getState().notes.map((n) => n.id)).toEqual([N1]);
  });

  it("does not pull before the device is linked, and retries the link (fix 4)", async () => {
    let failLink = true;
    db.hook = (c) => (c.table === "spaces" && c.action === "select" && c.filters.some(([, col]) => col === "kind") && failLink ? { error: { code: "XX000", message: "boom" }, status: 500 } : undefined);
    const local = withData({ spaces: [space], tasks: [{ id: T1, spaceId: S, title: "Bins", done: false, createdAt: 0 }] }); // made before signing in
    await boot(local);
    expect(store.getState().spaces.map((s) => s.id)).toEqual([S]);
    expect(store.getState().tasks.map((t) => t.id)).toEqual([T1]);
    expect(db.calls.some((c) => c.table === "events")).toBe(false); // no pull
    failLink = false;
    await sync.syncNow();
    expect(db.rows("tasks").map((t) => t.id)).toEqual([T1]);
    expect(store.getState().cloud?.userId).toBe(U);
    expect(store.getState().tasks.map((t) => t.id)).toEqual([T1]);
  });

  it("uploads a poll confirmed offline together with its event (fix 5)", async () => {
    await boot(linked());
    const start = Date.parse("2026-12-19T18:00:00Z");
    const pollId = store.actions.addPoll(S, "Dinner?", [{ label: "Fri", start, end: start + 3_600_000 }, { label: "Sat" }]);
    const optionId = store.getState().polls[0].options[0].id;
    store.actions.confirmPoll(pollId, optionId);
    const eventId = store.getState().polls[0].eventId;
    expect(eventId).toBeTruthy();
    await sync.syncNow();
    expect(outbox()).toEqual([]);
    expect(db.rows("events")).toMatchObject([{ id: eventId, from_poll_id: pollId }]);
    expect(db.rows("polls")).toMatchObject([{ id: pollId, event_id: eventId, confirmed_option_id: optionId }]);
    expect(store.getState().events.map((e) => e.id)).toEqual([eventId]);
  });

  it("a poll opened again is open for everyone, its plan is gone, and Undo puts both back (WCW-248)", async () => {
    await boot(linked());
    const start = Date.parse("2026-12-19T18:00:00Z");
    const pollId = store.actions.addPoll(S, "Dinner?", [{ label: "Fri", start, end: start + 3_600_000 }, { label: "Sat" }]);
    const optionId = store.getState().polls[0].options[0].id;
    store.actions.toggleVote(pollId, optionId);
    store.actions.confirmPoll(pollId, optionId);
    await sync.syncNow();
    const eventId = store.getState().polls[0].eventId;
    expect(db.rows("polls")).toMatchObject([{ confirmed_option_id: optionId, event_id: eventId }]);

    const back = store.actions.reopenPoll(pollId)!;
    await sync.syncNow();
    expect(db.rows("polls")).toMatchObject([{ id: pollId, confirmed_option_id: null, event_id: null }]);
    expect(db.rows("events")).toEqual([]);
    expect(db.rows("poll_votes")).toHaveLength(1);
    expect(store.getState().polls[0]).not.toHaveProperty("confirmedOptionId");
    expect(store.actions.reopenPoll(pollId)).toBeUndefined();

    back();
    await sync.syncNow();
    expect(db.rows("polls")).toMatchObject([{ id: pollId, confirmed_option_id: optionId, event_id: eventId }]);
    expect(db.rows("events")).toMatchObject([{ id: eventId, from_poll_id: pollId }]);
  });

  it("a vote from a phone that hasn't heard the poll is closed doesn't open it again (WCW-248)", async () => {
    await boot(linked());
    const pollId = store.actions.addPoll(S, "Dinner?", [{ label: "Pizza" }, { label: "Ramen" }]);
    await sync.syncNow();
    const [pizza, ramen] = store.getState().polls[0].options;
    online(false);
    store.actions.toggleVote(pollId, ramen.id);
    db.tables.polls = db.rows("polls").map((p) => ({ ...p, confirmed_option_id: pizza.id })); // somebody closed it meanwhile
    await backOnline();
    expect(outbox()).toEqual([]);
    expect(db.rows("polls")).toMatchObject([{ id: pollId, confirmed_option_id: pizza.id }]);
    expect(store.getState().polls[0].confirmedOptionId).toBe(pizza.id);
  });

  it("closed and voted on in one go offline: it is closed when it goes up (WCW-248)", async () => {
    await boot(linked());
    const pollId = store.actions.addPoll(S, "Dinner?", [{ label: "Pizza" }, { label: "Ramen" }]);
    await sync.syncNow();
    const [pizza] = store.getState().polls[0].options;
    online(false);
    store.actions.confirmPoll(pollId, pizza.id);
    store.actions.put("polls", { ...store.getState().polls[0], question: "Dinner on Friday?" });
    await backOnline();
    expect(db.rows("polls")).toMatchObject([{ question: "Dinner on Friday?", confirmed_option_id: pizza.id }]);
  });

  /** "Dinner?" closed on Friday, and up. */
  async function closedOnFriday() {
    await boot(linked());
    const start = Date.parse("2026-12-18T18:00:00Z"), day = 86_400_000, hour = 3_600_000;
    const pollId = store.actions.addPoll(S, "Dinner?", [{ label: "Fri", start, end: start + hour }, { label: "Sat", start: start + day, end: start + day + hour }]);
    const [fri, sat] = store.getState().polls[0].options;
    store.actions.toggleVote(pollId, fri.id);
    store.actions.confirmPoll(pollId, fri.id);
    await sync.syncNow();
    return { pollId, fri, sat };
  }
  const dinners = () => [store.getState().events.map((e) => new Date(e.start).getUTCDate()), db.rows("events").map((e) => new Date(e.starts_at as string).getUTCDate())];

  it("a plan deleted by mistake and brought back is the poll's plan again, and goes when the poll is opened (WCW-251)", async () => {
    const { pollId, fri } = await closedOnFriday();
    const plan = store.getState().events[0];
    store.actions.deleteEvent(plan.id);
    await sync.syncNow();
    expect(store.getState().polls[0].eventId).toBeUndefined(); // the database forgets the link with the plan
    store.actions.restore("events", plan);
    await sync.syncNow();
    expect([db.rows("polls")[0].event_id, store.getState().polls[0].eventId]).toEqual([plan.id, plan.id]);

    const back = store.actions.reopenPoll(pollId)!;
    await sync.syncNow();
    expect(dinners()).toEqual([[], []]);
    back();
    await sync.syncNow();
    expect(dinners()).toEqual([[18], [18]]);
    expect(db.rows("polls")).toMatchObject([{ confirmed_option_id: fri.id, event_id: plan.id }]);
  });

  it("two phones closed the poll at once: opening it takes both plans away, for everyone, and Undo brings both back (WCW-251)", async () => {
    const { pollId, sat } = await closedOnFriday();
    db.rows("events").push({ ...db.rows("events")[0], id: X, starts_at: new Date(sat.start!).toISOString(), ends_at: new Date(sat.end!).toISOString() });
    await sync.syncNow();
    expect(dinners()).toEqual([[18, 19], [18, 19]]);
    const linkedTo = store.getState().polls[0].eventId;
    const back = store.actions.reopenPoll(pollId)!;
    await sync.syncNow();
    expect(dinners()).toEqual([[], []]);
    back();
    await sync.syncNow();
    expect(dinners().map((x) => x.sort())).toEqual([[18, 19], [18, 19]]);
    expect(db.rows("polls")[0].event_id).toBe(linkedTo);
  });

  it("opened again and closed with another day offline: the poll has its new plan, on every phone (WCW-251)", async () => {
    const { pollId, sat } = await closedOnFriday();
    online(false);
    store.actions.reopenPoll(pollId);
    store.actions.confirmPoll(pollId, sat.id);
    const eventId = store.getState().polls[0].eventId;
    await backOnline();
    expect(db.rows("polls")).toMatchObject([{ confirmed_option_id: sat.id, event_id: eventId }]);
    expect(store.getState().polls[0]).toMatchObject({ confirmedOptionId: sat.id, eventId });
    expect(dinners()).toEqual([[19], [19]]);
    store.actions.reopenPoll(pollId);
    await sync.syncNow();
    expect(dinners()).toEqual([[], []]);
  });

  it("the poll goes up and its plan only a while later: they still find each other (WCW-251)", async () => {
    const { pollId, sat } = await closedOnFriday();
    store.actions.reopenPoll(pollId);
    store.actions.confirmPoll(pollId, sat.id);
    const eventId = store.getState().polls[0].eventId;
    let tries = 0;
    db.hook = (c) => (c.table === "events" && c.action === "upsert" && ++tries === 1 ? { error: { message: "busy" }, status: 503 } : undefined);
    await sync.syncNow();
    await sync.syncNow(); // it waits before the next try, and downloads meanwhile
    expect(tries).toBe(1);
    await vi.advanceTimersByTimeAsync(5000);
    expect(db.rows("polls")).toMatchObject([{ confirmed_option_id: sat.id, event_id: eventId }]);
    expect(store.getState().polls[0].eventId).toBe(eventId);
  });

  it("a plan on another day than the poll was closed with is not taken for its plan (WCW-251)", async () => {
    const { sat } = await closedOnFriday();
    db.rows("events").push({ ...db.rows("events")[0], id: X, starts_at: new Date(sat.start!).toISOString(), ends_at: new Date(sat.end!).toISOString() });
    db.rows("polls")[0].event_id = null;
    await sync.syncNow();
    store.actions.answerEvent(X, "going");
    await sync.syncNow();
    expect(db.rows("polls")[0].event_id).toBeNull();
  });

  it.each([["taken out", [1]], ["reworded", [0, 1]]])("an answer %s offline while somebody closes the poll with it: it stays closed with it (WCW-251)", async (_, left) => {
    await boot(linked());
    const pollId = store.actions.addPoll(S, "Dinner?", [{ label: "Fri" }, { label: "Sat" }, { label: "Sun" }]);
    await sync.syncNow();
    const [fri, sat, sun] = store.getState().polls[0].options;
    db.rows("poll_votes").push({ space_id: S, option_id: fri.id, member_id: JAMIE });
    online(false);
    store.actions.editPoll(pollId, "Dinner?", [...(left.includes(0) ? [{ from: fri.id, label: "Friday evening" }] : []), { from: sat.id, label: "Sat" }, { label: "Mon" }]);
    db.rows("polls")[0].confirmed_option_id = fri.id;
    await backOnline();
    expect(db.rows("polls")[0].confirmed_option_id).toBe(fri.id);
    expect(store.getState().polls[0].confirmedOptionId).toBe(fri.id);
    expect(db.rows("poll_votes")).toMatchObject([{ option_id: fri.id, member_id: JAMIE }]);
    expect(db.rows("poll_options").some((o) => o.id === sun.id)).toBe(false); // the rest of the edit counts
    expect(db.rows("poll_options").map((o) => o.label).sort()).toEqual(["Fri", ...(left.includes(0) ? ["Friday evening"] : []), "Mon", "Sat"]);
  });

  it("closed offline, and its plan deleted before it ever went up: the poll is closed, for everyone (WCW-251)", async () => {
    const { pollId, sat } = await closedOnFriday();
    store.actions.reopenPoll(pollId);
    await sync.syncNow();
    online(false);
    store.actions.confirmPoll(pollId, sat.id);
    store.actions.deleteEvent(store.getState().polls[0].eventId!);
    expect(await backOnline()).toMatchObject({ phase: "synced", error: undefined });
    expect(db.rows("polls")).toMatchObject([{ confirmed_option_id: sat.id, event_id: null }]);
    expect(store.getState().polls[0].confirmedOptionId).toBe(sat.id);
    expect(dinners()).toEqual([[], []]);
  });

  it.each([[false], [true]])("a vote left waiting by an older version opens no poll that somebody closed; opened here on top of it: %s (WCW-253)", async (opened) => {
    await boot(linked());
    const pollId = store.actions.addPoll(S, "Dinner?", [{ label: "Fri" }, { label: "Sat" }]);
    await sync.syncNow();
    const [fri, sat] = store.getState().polls[0].options;
    online(false);
    store.actions.toggleVote(pollId, fri.id);
    if (opened) store.actions.confirmPoll(pollId, sat.id);
    const was = store.getState();
    db.rows("polls")[0].confirmed_option_id = sat.id;
    vi.resetModules();
    await boot(was, [{ kind: "poll", id: pollId, op: "put", edit: true }]); // as 0.7.4 wrote it down: only that the poll changed
    if (opened) store.actions.reopenPoll(pollId);
    await backOnline();
    expect(db.rows("poll_votes")).toMatchObject([{ option_id: fri.id, member_id: MY }]);
    expect(db.rows("polls")[0].confirmed_option_id).toBe(opened ? null : sat.id);
    expect(store.getState().polls[0].confirmedOptionId).toBe(opened ? undefined : sat.id);
  });

  it("closed and undone offline while somebody else closes it: theirs counts, with its plan (WCW-253)", async () => {
    const { pollId, fri, sat } = await closedOnFriday();
    store.actions.reopenPoll(pollId);
    await sync.syncNow();
    online(false);
    store.actions.confirmPoll(pollId, fri.id);
    store.actions.reopenPoll(pollId, true);
    db.rows("polls")[0].confirmed_option_id = sat.id;
    expect(await backOnline()).toMatchObject({ phase: "synced", error: undefined });
    expect([db.rows("polls")[0].confirmed_option_id, store.getState().polls[0].confirmedOptionId]).toEqual([sat.id, sat.id]);
  });

  it("closed and undone offline while somebody else closes it with the same answer: theirs stays closed, with its plan (WCW-253)", async () => {
    const { pollId, fri } = await closedOnFriday();
    store.actions.reopenPoll(pollId);
    await sync.syncNow();
    online(false);
    store.actions.confirmPoll(pollId, fri.id);
    store.actions.reopenPoll(pollId, true);
    const theirs = crypto.randomUUID();
    db.rows("events").push({ id: theirs, space_id: S, title: "Dinner?", starts_at: "2026-12-19T18:00:00Z", ends_at: "2026-12-19T19:00:00Z", all_day: false, from_poll_id: pollId, created_at: "2026-12-15T09:00:00Z" });
    Object.assign(db.rows("polls")[0], { confirmed_option_id: fri.id, event_id: theirs });
    expect(await backOnline()).toMatchObject({ phase: "synced", error: undefined });
    expect(db.rows("polls")).toMatchObject([{ confirmed_option_id: fri.id, event_id: theirs }]);
    expect(store.getState().polls[0]).toMatchObject({ confirmedOptionId: fri.id, eventId: theirs });
    expect(store.getState().events.map((e) => e.id)).toEqual([theirs]);
  });

  it("opened again, its answer taken out offline, while somebody closes it anew with that answer: it stays closed with it (WCW-253)", async () => {
    const { pollId, fri, sat } = await closedOnFriday();
    store.actions.reopenPoll(pollId);
    await sync.syncNow();
    online(false);
    store.actions.confirmPoll(pollId, fri.id);
    store.actions.reopenPoll(pollId, true);
    store.actions.editPoll(pollId, "Dinner?", [{ from: sat.id, label: "Sat" }, { label: "Sun" }]);
    const theirs = crypto.randomUUID();
    db.rows("events").push({ id: theirs, space_id: S, title: "Dinner?", starts_at: "2026-12-19T18:00:00Z", ends_at: "2026-12-19T19:00:00Z", all_day: false, from_poll_id: pollId, created_at: "2026-12-15T09:00:00Z" });
    Object.assign(db.rows("polls")[0], { confirmed_option_id: fri.id, event_id: theirs });
    await backOnline();
    expect(db.rows("polls")).toMatchObject([{ confirmed_option_id: fri.id, event_id: theirs }]);
    expect(db.rows("poll_options").map((o) => o.label).sort()).toEqual(["Fri", "Sat", "Sun"]);
  });

  it("opened again, deleted and brought back offline: it is open for everyone, and its plan is gone (WCW-253)", async () => {
    const { pollId } = await closedOnFriday();
    online(false);
    store.actions.reopenPoll(pollId);
    const poll = store.getState().polls[0];
    store.actions.deletePoll(pollId);
    store.actions.restore("polls", poll);
    await backOnline();
    expect(db.rows("polls")).toMatchObject([{ id: pollId, confirmed_option_id: null, event_id: null }]);
    expect(store.getState().polls[0]).not.toHaveProperty("confirmedOptionId");
    expect(dinners()).toEqual([[], []]);
  });

  it("opened and changed offline while somebody closes it with an answer the change took out: it stays closed with it (WCW-253)", async () => {
    const { pollId, fri, sat } = await closedOnFriday();
    online(false);
    store.actions.reopenPoll(pollId);
    store.actions.editPoll(pollId, "Dinner?", [{ label: "Sun" }, { label: "Mon" }]);
    db.rows("polls")[0].confirmed_option_id = sat.id;
    await backOnline();
    expect(store.getState().polls[0]).toMatchObject({ confirmedOptionId: sat.id });
    expect(db.rows("poll_options").map((o) => o.label).sort()).toEqual(["Mon", "Sat", "Sun"]);
    expect(db.rows("poll_options").some((o) => o.id === fri.id)).toBe(false);
  });

  it("opened and changed offline, the answer it was closed with taken out: it is open for everyone, without that answer (WCW-253)", async () => {
    const { pollId, sat } = await closedOnFriday();
    online(false);
    store.actions.reopenPoll(pollId);
    store.actions.editPoll(pollId, "Dinner?", [{ from: sat.id, label: "Sat" }, { label: "Sun" }]);
    await backOnline();
    expect(db.rows("polls")).toMatchObject([{ confirmed_option_id: null, event_id: null }]);
    expect(db.rows("poll_options").map((o) => o.label).sort()).toEqual(["Sat", "Sun"]);
    expect(dinners()).toEqual([[], []]);
  });

  it("a late vote changes nothing but the vote: not the question, the date or the answers somebody else changed (WCW-251)", async () => {
    await boot(linked());
    const pollId = store.actions.addPoll(S, "Dinner?", [{ label: "Fri" }, { label: "Sat" }, { label: "Sun" }], "2026-12-12");
    await sync.syncNow();
    const [fri, sat, sun] = store.getState().polls[0].options;
    online(false);
    store.actions.toggleVote(pollId, fri.id);
    store.actions.toggleVote(pollId, sat.id);
    // meanwhile somebody rewords the poll, takes the date away and Saturday out
    Object.assign(db.rows("polls")[0], { question: "Dinner at ours?", closes_on: null });
    db.tables.poll_options = db.rows("poll_options").filter((o) => o.id !== sat.id).map((o) => (o.id === sun.id ? { ...o, label: "Sunday lunch" } : o));
    expect(await backOnline()).toMatchObject({ phase: "synced", error: undefined });
    expect(db.rows("polls")).toMatchObject([{ question: "Dinner at ours?", closes_on: null }]);
    expect(db.rows("poll_options").map((o) => o.label)).toEqual(["Fri", "Sunday lunch"]);
    expect(db.rows("poll_votes")).toMatchObject([{ option_id: fri.id, member_id: MY }]);
    expect(store.getState().polls[0]).toMatchObject({ question: "Dinner at ours?", options: [{ label: "Fri", votes: ["me"] }, { label: "Sunday lunch", votes: [] }] });
  });

  /** Jamie has no account, but may vote from the poll's link. "Dinner?" is up, and this phone is offline. */
  async function dinnerWithJamie() {
    db.rows("space_members").push({ id: JAMIE, space_id: S, user_id: null, display_name: "Jamie", role: "member" });
    await boot(linked());
    const pollId = store.actions.addPoll(S, "Dinner?", [{ label: "Fri" }, { label: "Sat" }, { label: "Sun" }], "2026-12-20");
    await sync.syncNow();
    online(false);
    const [fri, sat, sun] = store.getState().polls[0].options;
    /** Somebody rewords the poll meanwhile, takes its date away and Saturday out. */
    const reworded = () => {
      Object.assign(db.rows("polls")[0], { question: "Dinner at ours?", closes_on: null });
      db.tables.poll_options = db.rows("poll_options").filter((o) => o.id !== sat.id);
    };
    const now = () => { const p = store.getState().polls[0]; return [p.question, p.deadline, ...p.options.map((o) => `${o.label}(${o.votes.map((v) => (v === JAMIE ? "Jamie" : v)).sort()})`)]; };
    return { pollId, fri, sat, sun, reworded, now };
  }

  it("a late vote leaves alone what a person without an account just voted from the link (WCW-251)", async () => {
    const { pollId, fri, sat, now } = await dinnerWithJamie();
    store.actions.toggleVote(pollId, fri.id);
    db.rows("poll_votes").push({ space_id: S, option_id: sat.id, member_id: JAMIE });
    Object.assign(db.rows("space_members").find((m) => m.id === JAMIE)!, { by_link: true });
    await backOnline();
    expect(now()).toEqual(["Dinner?", "2026-12-20", "Fri(me)", "Sat(Jamie)", "Sun()"]);
    store.actions.toggleVote(pollId, fri.id); // taken back, mine goes and theirs stays
    await sync.syncNow();
    expect(db.rows("poll_votes")).toMatchObject([{ option_id: sat.id, member_id: JAMIE }]);
  });

  it("a late suggestion adds its answer and nothing else (WCW-251)", async () => {
    const { pollId, reworded, now } = await dinnerWithJamie();
    store.actions.suggestPollOption(pollId, "Mon");
    reworded();
    await backOnline();
    expect(now()).toEqual(["Dinner at ours?", undefined, "Fri()", "Sun()", "Mon(me)"]);
  });

  it("a late closing closes it, with the answer it names, and nothing else (WCW-251)", async () => {
    const { pollId, sat, reworded, now } = await dinnerWithJamie();
    store.actions.confirmPoll(pollId, sat.id);
    reworded();
    await backOnline();
    expect(now()).toEqual(["Dinner at ours?", undefined, "Fri()", "Sat()", "Sun()"]);
    expect(store.getState().polls[0].confirmedOptionId).toBe(sat.id);
  });

  it("a late edit takes out what it took out, not the answer somebody else just added; the order holds (WCW-251)", async () => {
    const { pollId, fri, sat, sun, now } = await dinnerWithJamie();
    store.actions.editPoll(pollId, "Dinner?", [{ from: sun.id, label: "Sun" }, { from: sat.id, label: "Sat" }, { label: "Tue" }], "2026-12-20");
    db.rows("poll_options").push({ id: X, space_id: S, poll_id: pollId, label: "Mon", position: 3 });
    await backOnline();
    expect(now()).toEqual(["Dinner?", "2026-12-20", "Sun()", "Sat()", "Tue()", "Mon()"]);
    expect(db.rows("poll_options").some((o) => o.id === fri.id)).toBe(false);
  });

  it("a vote alone touches the poll's own row too: the weekly numbers tell from it that a space is in use (WCW-251)", async () => {
    const { pollId, fri } = await dinnerWithJamie();
    store.actions.toggleVote(pollId, fri.id);
    db.calls = [];
    await backOnline();
    expect(db.calls.filter((c) => c.table === "polls" && c.action === "update").map((c) => c.payload)).toEqual([{ space_id: S }]);
  });

  it("an answer taken out while the votes are on their way: the vote for the other one still counts (WCW-251)", async () => {
    await boot(linked());
    const pollId = store.actions.addPoll(S, "Dinner?", [{ label: "Fri" }, { label: "Sat" }, { label: "Sun" }]);
    await sync.syncNow();
    const [fri, sat] = store.getState().polls[0].options;
    online(false);
    store.actions.toggleVote(pollId, fri.id);
    store.actions.toggleVote(pollId, sat.id);
    db.hook = (c) => { if (c.table === "poll_votes" && c.action === "upsert") db.tables.poll_options = db.rows("poll_options").filter((o) => o.id !== sat.id); };
    expect(await backOnline()).toMatchObject({ phase: "synced", error: undefined });
    expect(db.rows("poll_votes")).toMatchObject([{ option_id: fri.id, member_id: MY }]);
  });

  it("a poll opened again after its closing date has none, also for the vote link, and Undo puts it back (WCW-251)", async () => {
    await boot(linked());
    const pollId = store.actions.addPoll(S, "Dinner?", [{ label: "Pizza" }, { label: "Ramen" }], "2026-12-12");
    store.actions.confirmPoll(pollId, store.getState().polls[0].options[0].id);
    await sync.syncNow();
    expect(db.rows("polls")[0].closes_on).toBe("2026-12-12");
    const back = store.actions.reopenPoll(pollId)!;
    await sync.syncNow();
    expect(db.rows("polls")).toMatchObject([{ closes_on: null, confirmed_option_id: null }]);
    expect(store.getState().polls[0].deadline).toBeUndefined();
    back();
    await sync.syncNow();
    expect(db.rows("polls")[0]).toMatchObject({ closes_on: "2026-12-12" });
    expect(store.getState().polls[0].deadline).toBe("2026-12-12");
  });

  it("a changed poll drops reworded options from the database; hidden goes up only when on (WCW-069)", async () => {
    await boot(linked());
    const pollId = store.actions.addPoll(S, "Dinner?", [{ label: "Pizza" }, { label: "Ramen" }], undefined, true);
    await sync.syncNow();
    expect(db.rows("polls")).toMatchObject([{ id: pollId, hide_votes: true }]);
    const [pizza, ramen] = store.getState().polls[0].options;
    store.actions.editPoll(pollId, "Dinner?", [{ from: pizza.id, label: "Pizza" }, { from: ramen.id, label: "Udon" }]);
    await sync.syncNow();
    expect(outbox()).toEqual([]);
    expect(db.rows("poll_options").map((o) => o.label)).toEqual(["Pizza", "Udon"]);
    expect(db.rows("poll_options").some((o) => o.id === ramen.id)).toBe(false);
  });

  it("a long-term reminder never goes up as a plain to-do: without its column it waits here, whole (WCW-224)", async () => {
    await boot(linked());
    db.hook = (c) => (c.table === "tasks" && c.action === "upsert" && JSON.stringify(c.payload).includes("remind") ? { error: { code: "PGRST204", message: "Could not find the 'remind' column of 'tasks'" }, status: 400 } : undefined);
    const id = store.actions.addTask(S, "Renew the passport", "2027-06-01", undefined, undefined, {}, { days: 180, about: "papers" });
    for (let i = 0; i < sync.UNKNOWN_CAP; i++) await sync.syncNow();
    expect(db.rows("tasks").some((t) => t.id === id)).toBe(false);
    expect(store.getState().tasks.find((t) => t.id === id)).toMatchObject({ due: "2027-06-01", remind: { days: 180, about: "papers" } });
  });

  it("a hidden poll still uploads to a database without the column yet", async () => {
    await boot(linked());
    db.hook = (c) => (c.table === "polls" && c.action === "upsert" && JSON.stringify(c.payload).includes("hide_votes") ? { error: { code: "PGRST204", message: "Could not find the 'hide_votes' column of 'polls'" }, status: 400 } : undefined);
    const pollId = store.actions.addPoll(S, "Dinner?", [{ label: "Pizza" }, { label: "Ramen" }], undefined, true);
    await sync.syncNow();
    expect(outbox()).toEqual([]);
    expect(db.rows("polls")).toMatchObject([{ id: pollId }]);
  });

  it("uploads who's in answers and takes back removed ones (WCW-052)", async () => {
    const start = Date.parse("2026-12-19T18:00:00Z");
    await boot(linked());
    const E = store.actions.addEvent({ spaceId: S, title: "Dinner", start, end: start + 7_200_000, allDay: false });
    store.actions.answerEvent(E, "going");
    await sync.syncNow();
    expect(db.rows("event_responses")).toEqual([{ space_id: S, event_id: E, member_id: MY, answer: "going" }]);
    store.actions.answerEvent(E, "no");
    await sync.syncNow();
    expect(db.rows("event_responses")).toMatchObject([{ member_id: MY, answer: "no" }]);
    store.actions.answerEvent(E, null);
    await sync.syncNow();
    expect(db.rows("event_responses")).toEqual([]);
    expect(outbox()).toEqual([]);
  });

  it("an answer given on a phone that hasn't heard of the new time counts for the old one only: the plan stays where it is now, and is asked about again (WCW-259)", async () => {
    const E = "00000000-0000-0000-0000-0000000000e7";
    db.tables.events = [{ id: E, space_id: S, title: "Dinner", starts_at: "2026-12-19T18:00:00.000Z", ends_at: "2026-12-19T20:00:00.000Z", all_day: false, created_at: "2026-12-10T10:00:00Z" }];
    await boot(linked({ tasks: [] }));
    Object.assign(db.rows("events")[0], { starts_at: "2026-12-20T18:00:00.000Z", ends_at: "2026-12-20T20:00:00.000Z", title: "Late dinner" }); // moved on another phone meanwhile
    store.actions.answerEvent(E, "going");
    await sync.syncNow();
    expect(db.rows("events")).toMatchObject([{ title: "Late dinner", starts_at: "2026-12-20T18:00:00.000Z", ends_at: "2026-12-20T20:00:00.000Z" }]);
    expect(db.rows("event_responses")).toEqual([]);
    expect([store.getState().events[0].title, store.getState().events[0].rsvp, outbox()]).toEqual(["Late dinner", undefined, []]);
  });

  it("a new name alone doesn't undo an answer, and taking one back needs no check (WCW-259)", async () => {
    const E = "00000000-0000-0000-0000-0000000000e7";
    db.tables.events = [{ id: E, space_id: S, title: "Dinner", starts_at: "2026-12-19T18:00:00+00:00", ends_at: "2026-12-19T20:00:00+00:00", all_day: false, created_at: "2026-12-10T10:00:00Z" }];
    await boot(linked({ tasks: [] }));
    Object.assign(db.rows("events")[0], { title: "Late dinner" });
    store.actions.answerEvent(E, "going");
    await sync.syncNow();
    expect(db.rows("event_responses")).toMatchObject([{ event_id: E, member_id: MY, answer: "going" }]);
    Object.assign(db.rows("events")[0], { starts_at: "2026-12-20T18:00:00+00:00", ends_at: "2026-12-20T20:00:00+00:00" });
    store.actions.answerEvent(E, null);
    await sync.syncNow();
    expect(db.rows("event_responses")).toEqual([]);
  });

  describe("whose task it is, changed on a phone that is behind (WCW-259)", () => {
    const take = () => store.actions.putTask({ ...store.getState().tasks[0], assignee: "me" });
    beforeEach(async () => {
      db.tables.tasks = [{ id: T1, space_id: S, title: "Bins", due_on: null, assignee_id: null, done: false, created_at: "2026-12-14T08:00:00Z" }];
      await boot(linked());
    });
    it("changes nothing else about it", async () => {
      Object.assign(db.rows("tasks")[0], { title: "Bins and glass", due_on: "2026-12-20" });
      take();
      await sync.syncNow();
      expect(db.rows("tasks")).toMatchObject([{ title: "Bins and glass", due_on: "2026-12-20", assignee_id: MY, done: false }]);
      expect(outbox()).toEqual([]);
    });
    it("comes too late once it is done or somebody else's", async () => {
      Object.assign(db.rows("tasks")[0], { assignee_id: JAMIE });
      take();
      await sync.syncNow();
      expect(db.rows("tasks")).toMatchObject([{ assignee_id: JAMIE }]);
      expect(store.getState().tasks[0].assignee).toBe(JAMIE);
      Object.assign(db.rows("tasks")[0], { assignee_id: null, done: true });
      await sync.syncNow();
      expect(store.getState().tasks[0].done).toBe(true);
    });
    it("goes up with the rest when more of it changed first, and a chain of hands counts as one", async () => {
      store.actions.putTask({ ...store.getState().tasks[0], title: "Glass" });
      take();
      await sync.syncNow();
      expect(db.rows("tasks")).toMatchObject([{ title: "Glass", assignee_id: MY }]);
      store.actions.putTask({ ...store.getState().tasks[0], assignee: undefined });
      store.actions.putTask({ ...store.getState().tasks[0], assignee: JAMIE });
      await sync.syncNow();
      expect(db.rows("tasks")).toMatchObject([{ title: "Glass", assignee_id: JAMIE }]);
    });
  });

  describe("two people change different things about one plan, to-do or grocery item, and this phone is behind (WCW-267)", () => {
    const X1 = "00000000-0000-0000-0000-0000000000e7";
    const sat = { starts_at: "2026-12-19T18:00:00.000Z", ends_at: "2026-12-19T20:00:00.000Z" }, sun = { starts_at: "2026-12-20T18:00:00.000Z", ends_at: "2026-12-20T20:00:00.000Z" };
    const mine = <K extends "events" | "tasks" | "shopping">(key: K): State[K][number] => store.getState()[key][0];
    const edit = (key: "events" | "shopping", patch: object) => store.actions.put(key, { ...mine(key), ...patch } as never);
    const editTask = (patch: object) => store.actions.editTask(X1, { ...mine("tasks"), ...patch } as never);
    /** This phone has the row; then somebody else changes it. */
    async function behind(table: string, row: object, theirs: object = {}) {
      db.tables[table] = [{ id: X1, space_id: S, created_at: "2026-12-10T10:00:00Z", ...row }];
      await boot(linked({ tasks: [] }));
      Object.assign(db.rows(table)[0], theirs);
    }
    const plan = { title: "Dinner", ...sat, all_day: false, note: null, from_poll_id: null }, todo = { title: "Bins", due_on: "2026-12-15", assignee_id: null, done: false }, milk = { title: "Milk", qty: "1 l", done: false };

    it("a plan renamed here and moved there: it has the new name and the new day", async () => {
      await behind("events", plan, sun);
      edit("events", { title: "Late dinner" });
      await sync.syncNow();
      expect(db.rows("events")).toMatchObject([{ title: "Late dinner", ...sun }]);
      expect([store.getState().events.map((e) => [e.title, e.start]), outbox()]).toEqual([[["Late dinner", Date.parse(sun.starts_at)]], []]);
    });
    it("a plan moved here and renamed there: the same", async () => {
      await behind("events", plan, { title: "Late dinner", note: "Bring wine" });
      edit("events", { start: Date.parse(sun.starts_at), end: Date.parse(sun.ends_at) });
      await sync.syncNow();
      expect(db.rows("events")).toMatchObject([{ title: "Late dinner", note: "Bring wine", ...sun }]);
    });
    it("only its end changed here: start and end go up together, so that the plan never ends before it starts", async () => {
      await behind("events", plan, { starts_at: "2026-12-21T18:00:00.000Z", ends_at: "2026-12-21T20:00:00.000Z" });
      edit("events", { end: Date.parse("2026-12-19T21:00:00Z") });
      await sync.syncNow();
      expect(db.rows("events")).toMatchObject([{ starts_at: sat.starts_at, ends_at: "2026-12-19T21:00:00.000Z" }]);
    });
    it.each([["its start", { start: Date.parse("2026-12-19T17:00:00Z") }, { starts_at: "2026-12-19T17:00:00.000Z", ends_at: sat.ends_at, all_day: false }], ["that it lasts all day", { allDay: true }, { ...sat, all_day: true }]])("only %s changed here: the three say one thing, and go up together", async (_, patch, there) => {
      await behind("events", plan, { ...sun, all_day: true });
      edit("events", patch);
      await sync.syncNow();
      expect(db.rows("events")).toMatchObject([there]);
    });
    it("saved without a change: nothing goes up", async () => {
      await behind("events", plan, sun);
      edit("events", {});
      await sync.syncNow();
      expect(db.calls.filter((c) => c.table === "events" && c.action !== "select")).toEqual([]);
      expect([store.getState().events[0].start, outbox()]).toEqual([Date.parse(sun.starts_at), []]);
    });
    it("a time that can't be read is not passed over in silence", async () => {
      await behind("events", plan);
      edit("events", { start: Number.NaN, title: "Late dinner" });
      await sync.syncNow().catch(() => {});
      expect(outbox()).toMatchObject([{ kind: "event", id: X1 }]);
    });
    it("a to-do refused for something else than its hour: its day isn't sent along", async () => {
      await behind("tasks", todo, { due_on: "2026-12-20" });
      db.hook = (c) => (c.table === "tasks" && c.action === "update" ? { error: { code: "23514", message: "too long" }, status: 400 } : undefined);
      editTask({ title: "Glass" });
      await sync.syncNow().catch(() => {});
      expect(db.calls.filter((c) => c.table === "tasks" && c.action === "update").every((c) => !("due_on" in (c.payload as Row)))).toBe(true);
    });
    it("how much of a grocery item changed here, bought there: it stays bought", async () => {
      await behind("shopping_items", milk, { done: true, done_by: JAMIE, done_at: "2026-12-14T09:59:00Z" });
      store.actions.editShopping({ ...mine("shopping"), qty: "2 l" });
      await sync.syncNow();
      expect(db.rows("shopping_items")).toMatchObject([{ qty: "2 l", done: true, done_at: "2026-12-14T09:59:00Z" }]);
      expect(store.getState().shopping[0]).toMatchObject({ qty: "2 l", done: true });
    });
    it("bought here, renamed there: both", async () => {
      await behind("shopping_items", milk, { title: "Oat milk", qty: "3 l" });
      store.actions.toggleShopping(X1);
      await sync.syncNow();
      expect(db.rows("shopping_items")).toMatchObject([{ title: "Oat milk", qty: "3 l", done: true, done_at: "2026-12-14T10:00:00.000Z" }]);
    });
    it("a to-do's day changed here, ticked there: it stays ticked", async () => {
      await behind("tasks", todo, { done: true, done_by: JAMIE, done_at: "2026-12-14T09:59:00Z" });
      editTask({ due: "2026-12-18" });
      await sync.syncNow();
      expect(db.rows("tasks")).toMatchObject([{ due_on: "2026-12-18", done: true, done_at: "2026-12-14T09:59:00Z", edited_at: "2026-12-14T10:00:00.000Z" }]);
    });
    it("ticked here, renamed and given another day there: all of it", async () => {
      await behind("tasks", todo, { title: "Bins and glass", due_on: "2026-12-20", assignee_id: JAMIE });
      store.actions.toggleTask(X1);
      await sync.syncNow();
      expect(db.rows("tasks")).toMatchObject([{ title: "Bins and glass", due_on: "2026-12-20", assignee_id: JAMIE, done: true, done_at: "2026-12-14T10:00:00.000Z" }]);
    });
    it("one untick says that nobody did it, also when the tick is from somebody else", async () => {
      await behind("tasks", { ...todo, done: true, done_by: JAMIE, done_at: "2026-12-14T09:00:00Z" }, { title: "Glass" });
      store.actions.toggleTask(X1);
      await sync.syncNow();
      expect(db.rows("tasks")).toMatchObject([{ title: "Glass", done: false, done_at: null }]);
    });
    it("a turn of a chore done here, its place changed there: the next turn comes, at the new place", async () => {
      await behind("tasks", { ...todo, repeat: { every: "week", interval: 1, start: "2026-12-15" }, due_time: null, minutes: null, place: null }, { place: "Back yard" });
      store.actions.finishTask(X1);
      await sync.syncNow();
      expect(db.rows("tasks")).toMatchObject([{ place: "Back yard", due_on: "2026-12-22", done: false, done_at: "2026-12-14T10:00:00.000Z" }]);
    });
    it("several changes that wait together all go up, and nothing else", async () => {
      await behind("events", plan, { note: "Bring wine" });
      online(false);
      edit("events", { title: "Late dinner" });
      edit("events", { start: Date.parse(sun.starts_at), end: Date.parse(sun.ends_at) });
      await backOnline();
      expect(db.rows("events")).toMatchObject([{ title: "Late dinner", note: "Bring wine", ...sun }]);
    });
    it("the same thing changed on both: the later one to get there counts, as before", async () => {
      await behind("events", plan, { title: "Brunch" });
      edit("events", { title: "Late dinner" });
      await sync.syncNow();
      expect(db.rows("events")).toMatchObject([{ title: "Late dinner" }]);
    });
    it("something new that is changed before it ever went up goes up whole", async () => {
      await boot(linked({ tasks: [] }));
      online(false);
      const id = store.actions.addEvent({ spaceId: S, title: "Dinner", start: Date.parse(sat.starts_at), end: Date.parse(sat.ends_at), allDay: false });
      edit("events", { title: "Late dinner" });
      await backOnline();
      expect(db.rows("events")).toMatchObject([{ id, space_id: S, title: "Late dinner", ...sat }]);
    });
    it("a change an older version of the app left waiting still goes up whole, also with a new one on top", async () => {
      db.tables.events = [{ id: X1, space_id: S, created_at: "2026-12-10T10:00:00Z", ...plan }];
      online(false);
      const event = { id: X1, spaceId: S, title: "Late dinner", start: Date.parse(sun.starts_at), end: Date.parse(sun.ends_at), allDay: false };
      await boot(linked({ tasks: [], events: [event] }), [{ kind: "event", id: X1, op: "put", edit: true, n: "1" }]);
      edit("events", { note: "Bring wine" });
      await backOnline();
      expect(db.rows("events")).toMatchObject([{ title: "Late dinner", note: "Bring wine", ...sun }]);
    });
    it("renamed and answered here, moved there: the name counts, the yes was to the old day and doesn't", async () => {
      await behind("events", plan, sun);
      online(false);
      edit("events", { title: "Late dinner" });
      store.actions.answerEvent(X1, "going");
      await backOnline();
      expect(db.rows("events")).toMatchObject([{ title: "Late dinner", ...sun }]);
      expect([db.rows("event_responses"), store.getState().events[0].rsvp]).toEqual([[], undefined]);
    });
    it("answered and renamed here, and nobody moved it: both count, whichever came first", async () => {
      await behind("events", plan);
      online(false);
      store.actions.answerEvent(X1, "going");
      edit("events", { title: "Late dinner" });
      await backOnline();
      expect([db.rows("events"), db.rows("event_responses")]).toMatchObject([[{ title: "Late dinner" }], [{ event_id: X1, member_id: MY, answer: "going" }]]);
    });
    it("only renamed here: my yes to the old day isn't given again to the day somebody moved it to", async () => {
      await behind("events", plan);
      store.actions.answerEvent(X1, "going");
      await sync.syncNow();
      Object.assign(db.rows("events")[0], sun);
      db.tables.event_responses = []; // the database takes the answers to the old day away (20261227090000_moved_plan_answers.sql)
      edit("events", { title: "Late dinner" });
      await sync.syncNow();
      expect([db.rows("events"), db.rows("event_responses")]).toMatchObject([[{ title: "Late dinner", ...sun }], []]);
      expect(store.getState().events[0].rsvp).toBeUndefined();
    });

    it("whoever moves a plan stays in, also when somebody else had moved it meanwhile and the answers to the old day were gone", async () => {
      db.tables.events = [{ id: X1, space_id: S, title: "Dinner", starts_at: "2026-12-19T18:00:00.000Z", ends_at: "2026-12-19T20:00:00.000Z", all_day: false, note: null, from_poll_id: null }];
      db.tables.event_responses = [{ space_id: S, event_id: X1, member_id: MY, answer: "going", created_by: U }];
      await boot(linked({ tasks: [] }));
      Object.assign(db.rows("events")[0], { starts_at: "2026-12-20T18:00:00.000Z", ends_at: "2026-12-20T20:00:00.000Z" });
      db.tables.event_responses = []; // the database takes them off (20261227090000_moved_plan_answers.sql)
      const e = store.getState().events[0];
      store.actions.put("events", { ...e, start: Date.parse("2026-12-21T18:00:00Z"), end: Date.parse("2026-12-21T20:00:00Z") });
      await sync.syncNow();
      expect(db.rows("events")).toMatchObject([{ starts_at: "2026-12-21T18:00:00.000Z" }]);
      expect(store.getState().events[0].rsvp).toEqual({ me: "going" });
    });
    it("moved here by somebody whose yes is from another device, so not known here: the yes stays", async () => {
      await behind("events", plan);
      db.tables.event_responses = [{ space_id: S, event_id: X1, member_id: MY, answer: "going" }];
      edit("events", { start: Date.parse(sun.starts_at), end: Date.parse(sun.ends_at) });
      await sync.syncNow();
      expect([db.rows("events"), db.rows("event_responses")]).toMatchObject([[sun], [{ event_id: X1, answer: "going" }]]);
    });
    describe("when a to-do is: its day, its hour and how long it takes hold together in the database", () => {
      const at6 = { ...todo, due_time: "18:00", minutes: 45, kind: null, place: null, note: null, is_private: false };
      /** No hour without a day, no length without an hour (20261215054500_task_details.sql). */
      const holdsTogether = () => {
        db.hook = (c) => {
          if (c.table !== "tasks" || c.action !== "update") return;
          const r = { ...db.rows("tasks")[0], ...(c.payload as Row) };
          if ((r.due_time && !r.due_on) || (r.minutes && !r.due_time)) return { error: { code: "23514", message: 'new row for relation "tasks" violates check constraint' }, status: 400 };
        };
      };
      it("another hour here, another day there: both", async () => {
        await behind("tasks", at6, { due_on: "2026-12-20" });
        holdsTogether();
        editTask({ time: "19:00" });
        await sync.syncNow();
        expect(db.rows("tasks")).toMatchObject([{ due_on: "2026-12-20", due_time: "19:00", minutes: 45 }]);
      });
      it("another hour here, no day any more there: it is on again, when I said", async () => {
        await behind("tasks", at6, { due_on: null, due_time: null, minutes: null, title: "Glass" });
        holdsTogether();
        editTask({ time: "19:00" });
        await sync.syncNow();
        expect(db.rows("tasks")).toMatchObject([{ title: "Glass", due_on: "2026-12-15", due_time: "19:00", minutes: 45 }]);
        expect([outbox(), status().error]).toEqual([[], undefined]);
      });
      it("no day any more here, an hour added there: it has neither", async () => {
        await behind("tasks", { ...at6, due_time: null, minutes: null }, { due_time: "19:00", minutes: 30, title: "Glass" });
        holdsTogether();
        editTask({ due: undefined });
        await sync.syncNow();
        expect(db.rows("tasks")).toMatchObject([{ title: "Glass", due_on: null, due_time: null, minutes: null }]);
      });
      it("made only mine here, given to somebody else there: it is mine alone", async () => {
        await behind("tasks", { ...at6, assignee_id: MY }, { assignee_id: JAMIE });
        editTask({ private: true });
        await sync.syncNow();
        expect(db.rows("tasks")).toMatchObject([{ is_private: true, assignee_id: MY }]);
      });
    });
  });

  it("a plan changed and then answered, both still waiting: the change goes up too (WCW-259)", async () => {
    const E = "00000000-0000-0000-0000-0000000000e7";
    db.tables.events = [{ id: E, space_id: S, title: "Dinner", starts_at: "2026-12-19T18:00:00.000Z", ends_at: "2026-12-19T20:00:00.000Z", all_day: false, created_at: "2026-12-10T10:00:00Z" }];
    await boot(linked({ tasks: [] }));
    store.actions.put("events", { ...store.getState().events[0], title: "Pizza" });
    store.actions.answerEvent(E, "going");
    await sync.syncNow();
    expect(db.rows("events")).toMatchObject([{ title: "Pizza" }]);
    expect(db.rows("event_responses")).toMatchObject([{ answer: "going" }]);
  });

  describe("questions with a one-tap answer (WCW-259)", () => {
    const Q = "00000000-0000-0000-0000-0000000000c1";
    const members = [{ id: MY, space_id: S, user_id: U, display_name: "Alex", role: "owner" }, { id: JAMIE, space_id: S, user_id: "u2", display_name: "Jamie", role: "member" }];
    const theirs = () => ({ id: Q, space_id: S, item_kind: "task", item_ids: [T1], starts_at: null, ends_at: null, created_by: "u2", created_at: "2026-12-14T08:00:00Z" });
    beforeEach(() => {
      vi.stubEnv("NEXT_PUBLIC_DROP_IT_IN", "beta");
      db.tables.space_members = members;
      db.tables.tasks = [{ id: T1, space_id: S, title: "Bins", due_on: null, assignee_id: null, done: false, created_at: "2026-12-14T08:00:00Z" }];
    });
    afterEach(() => vi.unstubAllEnvs());

    it("mine goes up once, without a time of its own, and is taken back by Undo", async () => {
      // the database says who asked, and when
      db.hook = (c) => { if (c.table === "asks" && c.action === "upsert") Object.assign(c.payload as object, { created_by: U, created_at: "2026-12-14T10:00:00Z" }); };
      await boot(linked());
      const id = store.actions.ask({ spaceId: S, kind: "task", items: [T1] });
      expect(Object.keys(askRow(store.getState().asks[0]))).not.toContain("created_by");
      await sync.syncNow();
      expect(db.rows("asks")).toMatchObject([{ id, space_id: S, item_kind: "task", item_ids: [T1], starts_at: null, ends_at: null }]);
      expect(outbox()).toEqual([]);
      store.actions.unask(id);
      await sync.syncNow();
      expect(db.rows("asks")).toEqual([]);
    });

    it("of somebody else's only my answer goes up, and a second tap takes it back", async () => {
      db.tables.asks = [theirs()];
      await boot(linked());
      expect(store.getState().asks).toMatchObject([{ id: Q, by: JAMIE, kind: "task", items: [T1] }]);
      store.actions.answerAsk(Q, "yes");
      await sync.syncNow();
      expect(db.rows("ask_answers")).toEqual([{ space_id: S, ask_id: Q, member_id: MY, answer: "yes" }]);
      expect(db.calls.filter((c) => c.table === "asks" && c.action !== "select")).toEqual([]);
      expect(store.getState().asks[0].answers).toEqual({ me: "yes" });
      store.actions.answerAsk(Q, null);
      await sync.syncNow();
      expect([db.rows("ask_answers"), outbox()]).toEqual([[], []]);
    });

    it("answered after it was taken back: nothing comes back, and nothing is held", async () => {
      db.tables.asks = [theirs()];
      await boot(linked());
      db.tables.asks = [];
      store.actions.answerAsk(Q, "no");
      await sync.syncNow();
      expect([db.rows("ask_answers"), store.getState().asks, outbox(), heldOps()]).toEqual([[], [], [], []]);
    });

    it("before the tables exist everything else syncs, and the question stays on this device", async () => {
      db.hook = (c) => (c.table === "asks" || c.table === "ask_answers" ? { error: { code: "PGRST205", message: `Could not find the table 'public.${c.table}' in the schema cache` }, status: 404 } : undefined);
      await boot(linked());
      const id = store.actions.ask({ spaceId: S, kind: "task", items: [T1] });
      await sync.syncNow();
      await sync.syncNow(); // pulls again
      expect([outbox(), heldOps()]).toEqual([[], []]);
      expect(store.getState().asks.map((a) => a.id)).toEqual([id]);
      store.actions.unask(id); // Undo
      await sync.syncNow();
      expect([outbox(), heldOps(), store.getState().asks]).toEqual([[], [], []]);
    });

    it("says why when I want it said, and still asks where the database can't hold that yet (WCW-260)", async () => {
      const start = Date.parse("2026-12-19T18:00:00Z"), late = { start: start + 86_400_000, end: start + 88_200_000 };
      let isOld = false;
      db.hook = (c) => {
        if (c.table !== "asks" || c.action !== "upsert") return;
        const row = [c.payload].flat()[0] as object;
        if (isOld && "reason" in row) return { error: { code: "PGRST204", message: "Could not find the 'reason' column of 'asks' in the schema cache" }, status: 400 };
        Object.assign(row, { created_by: U, created_at: "2026-12-14T10:00:00Z" });
      };
      await boot(linked());
      const E = store.actions.addEvent({ spaceId: S, title: "Dinner", start, end: start + 7_200_000, allDay: false });
      const a = store.actions.ask({ spaceId: S, kind: "event", items: [E], ...late, why: "low_battery" }), b = store.actions.ask({ spaceId: S, kind: "event", items: [E] });
      await sync.syncNow();
      expect(db.rows("asks").map((r) => [r.id, r.reason])).toEqual([[a, "low_battery"], [b, undefined]]);
      store.actions.unask(a);
      await sync.syncNow();
      isOld = true;
      const again = store.actions.ask({ spaceId: S, kind: "event", items: [E], ...late, why: "low_battery" });
      await sync.syncNow();
      expect([db.rows("asks").map((r) => r.id).sort(), outbox(), heldOps()]).toEqual([[again, b].sort(), [], []]);
    });

    it("reads why somebody asks, and nothing it doesn't know", () => {
      const why = (reason: string | null) => rowsToLocal(rows({ members: members as never, asks: [{ ...theirs(), reason }] }), U).data.asks?.[0].why;
      expect([why("low_battery"), why("hungover"), why(null)]).toEqual(["low_battery", undefined, undefined]);
    });

    it("the public release doesn't read them", async () => {
      vi.stubEnv("NEXT_PUBLIC_DROP_IT_IN", "");
      await boot(linked());
      expect(db.calls.filter((c) => c.table === "asks" || c.table === "ask_answers")).toEqual([]);
    });

    it("answers count only from people themselves, and a question of somebody who left is gone", () => {
      const { data } = rowsToLocal(rows({
        members: [...members, { id: "m3", space_id: S, user_id: null, display_name: "Kai", role: "member" }] as never,
        asks: [theirs(), { ...theirs(), id: "c2", created_by: "gone" }, { ...theirs(), id: "c3", item_kind: "banana" }],
        askAnswers: [{ space_id: S, ask_id: Q, member_id: MY, answer: "change", created_by: U }, { space_id: S, ask_id: Q, member_id: "m3", answer: "yes", created_by: "u2" }, { space_id: S, ask_id: Q, member_id: JAMIE, answer: "maybe" as never }],
      }), U);
      expect(data.asks).toEqual([{ id: Q, spaceId: S, kind: "task", items: [T1], by: JAMIE, at: Date.parse("2026-12-14T08:00:00Z"), answers: { me: "change" } }]);
    });
  });

  it("keeps plans syncing and answers on this device before the who's-in table exists", async () => {
    const start = Date.parse("2026-12-19T18:00:00Z");
    const missing = { error: { code: "PGRST205", message: "Could not find the table 'public.event_responses' in the schema cache" }, status: 404 };
    db.hook = (c) => (c.table === "event_responses" ? missing : undefined);
    await boot(linked());
    const E = store.actions.addEvent({ spaceId: S, title: "Dinner", start, end: start + 7_200_000, allDay: false });
    store.actions.answerEvent(E, "going");
    await sync.syncNow();
    expect(outbox()).toEqual([]);
    expect(db.rows("events").map((e) => e.id)).toEqual([E]);
    await sync.syncNow(); // pulls again
    expect(store.getState().events[0].rsvp).toEqual({ me: "going" });
  });

  it("uploads the shared monthly budget and pulls a change from the partner (WCW-077)", async () => {
    await boot(linked());
    store.actions.setBudget(S, "CZK", 950000);
    await sync.syncNow();
    expect(db.rows("space_budgets")).toEqual([{ space_id: S, currency: "CZK", monthly_minor: 950000, categories: [] }]);
    db.rows("space_budgets")[0].monthly_minor = 1000000; // the partner changed it
    await sync.syncNow();
    expect(store.getState().budgets).toMatchObject([{ id: S, spaceId: S, currency: "CZK", monthlyMinor: 1000000 }]);
    expect(outbox()).toEqual([]);
  });

  it("uploads budget categories and keeps the total in sync before the column exists (WCW-082)", async () => {
    await boot(linked());
    const cats = [{ id: "r", name: "Rent", plannedMinor: 600000, preset: "rent" as const }, { id: "g", name: "Groceries", plannedMinor: 250000 }];
    store.actions.setBudget(S, "CZK", 0, cats);
    expect(store.getState().budgets[0].monthlyMinor).toBe(850000);
    await sync.syncNow();
    expect(db.rows("space_budgets")).toEqual([{ space_id: S, currency: "CZK", monthly_minor: 850000, categories: cats }]);
    await sync.syncNow();
    expect(store.getState().budgets[0].categories).toEqual(cats);
    db.hook = (c) => (c.table === "space_budgets" && c.action === "upsert" && JSON.stringify(c.payload).includes("categories") ? { error: { code: "PGRST204", message: "Could not find the 'categories' column of 'space_budgets'" }, status: 400 } : undefined);
    store.actions.setBudget(S, "CZK", 0, [{ id: "r", name: "Rent", plannedMinor: 700000 }]);
    await sync.syncNow();
    expect(db.rows("space_budgets")[0].monthly_minor).toBe(700000);
    expect(outbox()).toEqual([]);
  });

  it("keeps the budget on this device before the budgets table exists", async () => {
    const missing = { error: { code: "PGRST205", message: "Could not find the table 'public.space_budgets' in the schema cache" }, status: 404 };
    db.hook = (c) => (c.table === "space_budgets" ? missing : undefined);
    await boot(linked());
    store.actions.setBudget(S, "EUR", 120000);
    await sync.syncNow().catch(() => {});
    await sync.syncNow().catch(() => {});
    expect(store.getState().budgets).toMatchObject([{ spaceId: S, monthlyMinor: 120000 }]);
  });

  /* ---- the line a cost is on, and spend goals (WCW-227) ---- */

  const JAMIE_COST = "00000000-0000-0000-0000-0000000000c1";
  /** save_expense as far as these tests need it: a cost is written once, its shares with it. */
  const withCosts = (first?: (c: Call) => Res | void, column = true) => {
    db.hook = (c) => {
      const over = first?.(c);
      if (over) return over;
      if (c.table !== "save_expense") return;
      const a = c.payload as Row;
      if (!db.rows("expenses").some((r) => r.id === a.p_id)) {
        db.rows("expenses").push({ id: a.p_id, space_id: a.p_space, title: a.p_title, paid_by: a.p_paid_by, currency: a.p_currency, total_minor: a.p_total, spent_on: a.p_spent_on, ...(column ? { category: null } : {}) });
        for (const x of a.p_shares as Row[]) db.rows("expense_shares").push({ space_id: a.p_space, expense_id: a.p_id, ...x });
      }
      return { data: a.p_id };
    };
  };
  const cost = (more: object = {}) => ({ spaceId: S, title: "Market", paidBy: "me", currency: "EUR" as const, totalMinor: 2_500, shares: [{ memberId: "me", amountMinor: 2_500 }], date: "2026-12-14", ...more });
  const sorted = () => db.calls.filter((c) => c.table === "expenses" && c.action === "update").map((c) => c.payload);

  it("sends the line of a cost once, right after the cost, and takes over the partner's", async () => {
    await boot(linked());
    withCosts();
    const id = store.actions.addExpense(cost({ category: "groceries" }));
    store.actions.addExpense(cost({ title: "Rent" }));
    await sync.syncNow();
    expect(sorted()).toEqual([{ category: "groceries" }]); // nothing about the one its title decides
    expect(db.rows("expenses").find((r) => r.id === id)?.category).toBe("groceries");
    db.rows("expenses").find((r) => r.id === id)!.category = "eating"; // the partner put it on another line
    await sync.syncNow();
    expect(store.getState().expenses.find((e) => e.id === id)?.category).toBe("eating");
    store.actions.thankFor(id, true); // a later change to the cost leaves the line alone
    await sync.syncNow();
    expect(sorted()).toHaveLength(1);
    store.actions.sortExpense(id, undefined);
    await sync.syncNow();
    expect(sorted()).toEqual([{ category: "groceries" }, { category: null }]);
    expect(db.calls.filter((c) => c.table === "save_expense")).toHaveLength(2); // each cost is written once
    expect(outbox()).toEqual([]);
  });

  it("anyone in the space can put a cost on a line, also one the other person paid", async () => {
    db.tables.expenses = [{ id: JAMIE_COST, space_id: S, title: "Tesco", paid_by: JAMIE, currency: "EUR", total_minor: 900, spent_on: "2026-12-13", category: null }];
    db.tables.expense_shares = [{ space_id: S, expense_id: JAMIE_COST, member_id: JAMIE, amount_minor: 900 }];
    await boot(linked());
    withCosts();
    store.actions.sortExpense(JAMIE_COST, "groceries");
    store.actions.thankFor(JAMIE_COST, true); // before the first change went up
    await sync.syncNow();
    expect(db.rows("expenses")[0]).toMatchObject({ title: "Tesco", category: "groceries" });
    expect(outbox()).toEqual([]);
  });

  it("a cost goes up to a database without the column; its line stays on this device", async () => {
    await boot(linked());
    withCosts((c) => (c.table === "expenses" && c.action === "update" ? { error: { code: "PGRST204", message: "Could not find the 'category' column of 'expenses' in the schema cache" }, status: 400 } : undefined), false);
    const id = store.actions.addExpense(cost({ category: "groceries" }));
    await sync.syncNow();
    await sync.syncNow(); // downloads again
    expect(db.rows("expenses").map((r) => r.id)).toEqual([id]);
    expect(store.getState().expenses[0].category).toBe("groceries");
    expect(outbox()).toEqual([]);
  });

  it("a line picked for a cost that is held back goes up with its next change", async () => {
    let closed = true;
    await boot(linked());
    withCosts((c) => (closed && c.table === "save_expense" ? { error: { message: "teapot" }, status: 418 } : undefined));
    const id = store.actions.addExpense(cost({ category: "groceries" }));
    for (let i = 0; i < sync.UNKNOWN_CAP; i++) {
      await sync.syncNow();
      vi.setSystemTime(Date.now() + 10 * 60_000);
    }
    expect(heldOps()).toMatchObject([{ kind: "expense", id }]);
    closed = false;
    store.actions.thankFor(id, true);
    await sync.syncNow();
    expect(db.rows("expenses")[0]).toMatchObject({ id, category: "groceries" });
    expect(heldOps()).toEqual([]);
  });

  it("a cost split with somebody typed into its form: the person goes up first, then the cost; Undo takes the cost first (WCW-244)", async () => {
    db.tables.spaces = [{ ...db.tables.spaces[0], kind: "couple" }];
    await boot(linked({ spaces: [{ ...space, kind: "couple" }] }));
    withCosts();
    online(false);
    const sam = store.actions.addMember(S, "Sam")!;
    const id = store.actions.addExpense(cost({ shares: [{ memberId: "me", amountMinor: 1_250 }, { memberId: sam, amountMinor: 1_250 }] }));
    await backOnline();
    const steps = (...what: string[]) => db.calls.map((c) => `${c.table} ${c.action}`).filter((x) => what.some((w) => x.startsWith(w)));
    expect(steps("space_members insert", "save_expense").map((x) => x.split(" ")[0])).toEqual(["space_members", "save_expense"]);
    expect(db.rows("space_members")).toContainEqual(expect.objectContaining({ id: sam, space_id: S, display_name: "Sam" }));
    expect(db.rows("expense_shares").map((r) => [r.member_id, r.amount_minor])).toEqual([[MY, 1_250], [sam, 1_250]]);
    store.actions.deleteExpense(id);
    store.actions.removeMember(S, sam);
    await backOnline();
    expect(steps("expenses delete", "space_members delete")).toEqual(["expenses delete", "space_members delete"]);
    expect(store.getState().spaces[0].members.map((m) => m.id)).toEqual(["me"]);
  });

  it("a category made up with its cost goes up with it, and Undo takes both back (WCW-244)", async () => {
    const lines = [{ id: "g", name: "Groceries", plannedMinor: 40_000, preset: "groceries" as const }];
    await boot(linked());
    withCosts();
    store.actions.setBudget(S, "EUR", 0, lines);
    await sync.syncNow();
    online(false);
    const { keys, added } = store.actions.addCategories(S, [{ name: "Garden" }]);
    const id = store.actions.addExpense(cost({ category: keys[0]! }));
    await backOnline();
    expect(db.rows("space_budgets")[0]).toMatchObject({ monthly_minor: 40_000, categories: [...lines, { id: added[0], name: "Garden", plannedMinor: 0 }] });
    expect(db.rows("expenses")).toMatchObject([{ id, category: added[0] }]);
    store.actions.deleteExpense(id);
    store.actions.removeCategories(S, added);
    await backOnline();
    expect(db.rows("space_budgets")[0].categories).toEqual(lines);
    expect(store.getState().budgets).toMatchObject([{ monthlyMinor: 40_000, categories: lines }]);
  });

  it("uploads spend goals with the budget, and never wipes goals it hasn't heard of", async () => {
    const lines = [{ id: "g", name: "Groceries", plannedMinor: 40_000, preset: "groceries" as const }];
    const goals = [{ id: "1", line: "groceries", capMinor: 35_000 }];
    await boot(linked());
    store.actions.setBudget(S, "EUR", 0, lines);
    await sync.syncNow();
    expect(db.rows("space_budgets")[0]).not.toHaveProperty("goals"); // this device has nothing to say about them
    db.rows("space_budgets")[0].goals = goals; // the partner set one meanwhile
    store.actions.setBudget(S, "EUR", 0, [{ ...lines[0], plannedMinor: 45_000 }]);
    await sync.syncNow();
    expect(db.rows("space_budgets")[0]).toMatchObject({ monthly_minor: 45_000, goals });
    expect(store.getState().budgets[0].goals).toEqual(goals);
    store.actions.setGoals(S, []);
    await sync.syncNow();
    expect(db.rows("space_budgets")[0].goals).toEqual([]);
    expect(store.getState().budgets[0]).not.toHaveProperty("goals");
    expect(outbox()).toEqual([]);
  });

  it("goals this app can't read are left out, the budget stays", async () => {
    db.tables.space_budgets = [{ space_id: S, currency: "EUR", monthly_minor: 40_000, categories: [{ id: "g", name: "Groceries", plannedMinor: 40_000, preset: "groceries" }], goals: [{ id: "1", line: "groceries", capMinor: 35_000 }, { id: "2", capMinor: "lots" }, null, { id: "3", line: "gone", capMinor: 100 }] }];
    await boot(linked());
    expect(store.getState().budgets).toMatchObject([{ monthlyMinor: 40_000, goals: [{ id: "1", line: "groceries", capMinor: 35_000 }] }]);
    expect(store.getState().budgets[0].goals).toHaveLength(1);
  });

  it("keeps goals on this device before the column exists, and the budget in sync", async () => {
    const lines = [{ id: "g", name: "Groceries", plannedMinor: 40_000, preset: "groceries" as const }];
    const goals = [{ id: "1", line: "groceries", capMinor: 35_000 }];
    db.hook = (c) => (c.table === "space_budgets" && c.action === "upsert" && JSON.stringify(c.payload).includes("goals") ? { error: { code: "PGRST204", message: "Could not find the 'goals' column of 'space_budgets' in the schema cache" }, status: 400 } : undefined);
    await boot(linked());
    store.actions.setBudget(S, "EUR", 0, lines);
    store.actions.setGoals(S, goals);
    await sync.syncNow();
    await sync.syncNow(); // downloads again
    expect(db.rows("space_budgets")).toEqual([{ space_id: S, currency: "EUR", monthly_minor: 40_000, categories: lines }]);
    expect(store.getState().budgets[0].goals).toEqual(goals);
    expect(outbox()).toEqual([]);
  });

  describe("two people change the budget, and this phone is behind (WCW-267)", () => {
    const line = (id: string, name: string, plannedMinor: number) => ({ id, name, plannedMinor });
    const rent = line("r", "Rent", 120_000), food = line("g", "Groceries", 40_000), fun = line("f", "Fun", 10_000);
    const goal = (id: string, line: string, capMinor: number) => ({ id, line, capMinor });
    const budget = () => store.getState().budgets[0], row = () => db.rows("space_budgets")[0];
    /** This phone has the budget of Rent and Groceries; then somebody else changes it. */
    async function behind(theirs: object, was: object = {}) {
      db.tables.space_budgets = [{ space_id: S, currency: "EUR", monthly_minor: 160_000, categories: [rent, food], goals: [], updated_at: "2026-12-10T10:00:00.123456+00:00", ...was }];
      await boot(linked());
      Object.assign(row(), { updated_at: "2026-12-14T09:59:00.654321+00:00", ...theirs });
    }
    const set = (...lines: object[]) => store.actions.setBudget(S, "EUR", 0, lines as never);

    it("a category made up with a cost here, another amount there: both, and the total adds up", async () => {
      await behind({ categories: [rent, { ...food, plannedMinor: 45_000 }], monthly_minor: 165_000 });
      const { added } = store.actions.addCategories(S, [{ name: "Garden" }]);
      await sync.syncNow();
      expect(row()).toMatchObject({ monthly_minor: 165_000, categories: [rent, { ...food, plannedMinor: 45_000 }, line(added[0], "Garden", 0)] });
      expect([budget(), outbox()]).toMatchObject([{ monthlyMinor: 165_000, categories: [{ id: "r" }, { id: "g", plannedMinor: 45_000 }, { name: "Garden" }] }, []]);
    });
    it("the same new category with a cost on both phones is one, with both costs in it", async () => {
      await behind({ categories: [rent, food, line("x", "Garden", 7_000)], monthly_minor: 167_000, goals: [goal("2", "x", 9_000)] });
      db.tables.expenses = [{ id: N1, space_id: S, title: "Spade", paid_by: MY, currency: "EUR", total_minor: 2_000, spent_on: "2026-12-14", category: "x" }];
      db.tables.expense_shares = [{ space_id: S, expense_id: N1, member_id: MY, amount_minor: 2_000 }];
      db.hook = (c) => {
        if (c.table !== "save_expense") return;
        const a = c.payload as Row;
        db.rows("expenses").push({ id: a.p_id, space_id: a.p_space, title: a.p_title, paid_by: a.p_paid_by, currency: a.p_currency, total_minor: a.p_total, spent_on: a.p_spent_on, category: null });
        for (const x of a.p_shares as Row[]) db.rows("expense_shares").push({ space_id: a.p_space, expense_id: a.p_id, ...x });
        return { data: a.p_id };
      };
      const mine = (title: string, category: string) => store.actions.addExpense({ spaceId: S, title, paidBy: "me", currency: "EUR", totalMinor: 900, date: "2026-12-14", shares: [{ memberId: "me", amountMinor: 900 }], category });
      const { keys } = store.actions.addCategories(S, [{ name: "garden" }]);
      mine("Seeds", keys[0]!);
      mine("Bread", "g");
      await sync.syncNow();
      await sync.syncNow();
      const kept = [["Bread", "g"], ["Seeds", "x"], ["Spade", "x"]];
      expect([db.rows("expenses").map((e) => [e.title, e.category]).sort(), store.getState().expenses.map((e) => [e.title, e.category]).sort()]).toEqual([kept, kept]);
      expect([row(), outbox()]).toMatchObject([{ monthly_minor: 167_000, categories: [rent, food, line("x", "Garden", 7_000)], goals: [goal("2", "x", 9_000)] }, []]);
    });
    it("a usual category added on both, under another name on each: there is one, and it counts once", async () => {
      await behind({ categories: [rent, food, { ...line("x", "Děti", 50_000), preset: "kids" }], monthly_minor: 210_000 });
      set(rent, food, { ...line("y", "Kids", 50_000), preset: "kids" });
      await sync.syncNow();
      expect(row()).toMatchObject({ monthly_minor: 210_000, categories: [{ id: "r" }, { id: "g" }, { id: "x", name: "Děti" }] });
    });
    it.each([["nothing planned for it there: my amount", 0, 9_000], ["an amount there: that one", 7_000, 7_000]])("a category added on both, %s", async (_, there, amount) => {
      await behind({ categories: [rent, food, line("x", "Garden", there)], monthly_minor: 160_000 + there });
      set(rent, food, line("y", "Garden", 9_000));
      store.actions.setGoals(S, [goal("1", "y", 12_000)]);
      await sync.syncNow();
      expect(row()).toMatchObject({ monthly_minor: 160_000 + amount, categories: [rent, food, line("x", "Garden", amount)], goals: [goal("1", "x", 12_000)] });
    });
    it("a new name for a category on one phone, a new amount for it on the other: both", async () => {
      await behind({ categories: [rent, { ...food, plannedMinor: 45_000 }], monthly_minor: 165_000 });
      set(rent, { ...food, name: "Food" });
      await sync.syncNow();
      expect(row()).toMatchObject({ monthly_minor: 165_000, categories: [rent, { ...food, name: "Food", plannedMinor: 45_000 }] });
      Object.assign(row(), { categories: [{ ...rent, name: "Flat" }, (row().categories as object[])[1]], updated_at: "2026-12-14T10:01:00.000001+00:00" });
      set({ ...rent, plannedMinor: 130_000 }, { ...food, name: "Food", plannedMinor: 45_000 });
      await sync.syncNow();
      expect(row()).toMatchObject({ monthly_minor: 175_000, categories: [{ ...rent, name: "Flat", plannedMinor: 130_000 }, { name: "Food", plannedMinor: 45_000 }] });
    });
    it("a usual category gets a name of its own here, and another amount in a second change, both offline: both, and a category from there", async () => {
      const usual = { ...food, preset: "groceries" };
      await behind({ categories: [rent, usual, fun], monthly_minor: 170_000 }, { categories: [rent, usual] });
      online(false);
      set(rent, { ...food, name: "Market" });
      set(rent, { ...food, name: "Market", plannedMinor: 45_000 });
      await backOnline();
      expect(row().categories).toEqual([rent, { ...food, name: "Market", plannedMinor: 45_000 }, fun]);
    });
    it("a usual category here is one they made up themselves: its costs are in theirs now, those of another space stay as they are", async () => {
      await behind({ categories: [rent, food, line("x", "Kids", 50_000)], monthly_minor: 210_000 });
      const cost = (id: string, spaceId: string) => ({ id, spaceId, title: "Shoes", paidBy: "me", currency: "EUR" as const, totalMinor: 900, date: "2026-12-14", shares: [], category: "kids" });
      online(false);
      set(rent, food, { ...line("y", "Kids", 0), preset: "kids" });
      store.replaceState({ ...store.getState(), expenses: [cost(N1, S), cost(X, FLAT)] });
      await backOnline();
      const sorted = db.calls.filter((c) => c.table === "expenses" && c.action === "update");
      expect(sorted.map((c) => [c.payload, JSON.stringify(c.filters).includes(N1)])).toEqual([[{ category: "x" }, true]]);
    });
    const none = [{ ...rent, plannedMinor: 0 }, { ...food, plannedMinor: 0 }]; // what the sheet makes of emptied amounts: "Budget removed"
    it("removed here by emptying the amounts: gone, whatever somebody added", async () => {
      await behind({ categories: [rent, food, fun], monthly_minor: 170_000 });
      set(...none);
      await sync.syncNow();
      expect([row().monthly_minor, budget().monthlyMinor]).toEqual([0, 0]);
    });
    it("removed there by emptying the amounts: another amount from here doesn't bring it back", async () => {
      await behind({ categories: none, monthly_minor: 0 });
      set(rent, { ...food, plannedMinor: 45_000 });
      await sync.syncNow();
      expect([row().monthly_minor, budget().monthlyMinor]).toEqual([0, 0]);
    });
    it("somebody else is quicker three times: mine waits for the next try, and the total stays what the categories add up to", async () => {
      await behind({});
      let n = 0;
      db.hook = (c) => {
        if (c.table !== "space_budgets" || c.action === "select" || n === 3) return;
        n++;
        db.tables.space_budgets = [{ ...row(), categories: [{ ...rent, plannedMinor: 120_000 + n * 10_000 }, food], monthly_minor: 160_000 + n * 10_000, updated_at: `2026-12-14T10:00:0${n}.000001+00:00` }];
      };
      store.actions.setGoals(S, [goal("1", "g", 30_000)]);
      await sync.syncNow().catch(() => {});
      expect([n, row().monthly_minor, outbox().length]).toEqual([3, 190_000, 1]);
      await vi.advanceTimersByTimeAsync(3 * 60_000);
      expect([row().monthly_minor, budget().monthlyMinor, row().goals, outbox()]).toEqual([190_000, 190_000, [goal("1", "g", 30_000)], []]);
    });
    it("undone here before it goes up: only their amount is left", async () => {
      await behind({ categories: [rent, { ...food, plannedMinor: 45_000 }], monthly_minor: 165_000 });
      store.actions.removeCategories(S, store.actions.addCategories(S, [{ name: "Garden" }]).added);
      await sync.syncNow();
      expect(row()).toMatchObject({ monthly_minor: 165_000, categories: [rent, { ...food, plannedMinor: 45_000 }] });
    });
    it("one amount changed here, another one there, a new category from them: all of it", async () => {
      await behind({ categories: [{ ...rent, plannedMinor: 130_000 }, food, fun], monthly_minor: 180_000 });
      set(rent, { ...food, name: "Food", plannedMinor: 50_000 });
      await sync.syncNow();
      expect(row()).toMatchObject({ monthly_minor: 190_000, categories: [{ ...rent, plannedMinor: 130_000 }, { ...food, name: "Food", plannedMinor: 50_000 }, fun] });
    });
    it("a category taken out here stays out, one taken out there is not brought back by a new amount", async () => {
      await behind({ categories: [food, { ...fun, plannedMinor: 20_000 }], monthly_minor: 60_000 }, { categories: [rent, food, fun], monthly_minor: 170_000 });
      set({ ...rent, plannedMinor: 125_000 }, fun);
      await sync.syncNow();
      expect(row()).toMatchObject({ monthly_minor: 20_000, categories: [{ ...fun, plannedMinor: 20_000 }] });
    });
    it("a goal set here and a category added there, a goal set there and an amount changed here", async () => {
      await behind({ categories: [rent, food, fun], monthly_minor: 170_000, goals: [goal("1", "r", 110_000), goal("2", "f", 5_000)] }, { goals: [goal("1", "r", 120_000)] });
      store.actions.setGoals(S, [goal("1", "r", 120_000), goal("3", "g", 30_000)]);
      await sync.syncNow();
      expect(row()).toMatchObject({ monthly_minor: 170_000, categories: [rent, food, fun], goals: [goal("1", "r", 110_000), goal("2", "f", 5_000), goal("3", "g", 30_000)] });
      row().goals = [goal("3", "g", 25_000)];
      set(rent, { ...food, plannedMinor: 45_000 }, fun);
      await sync.syncNow();
      expect(row()).toMatchObject({ monthly_minor: 175_000, goals: [goal("3", "g", 25_000)] });
    });
    it("a goal for the same category set on both phones: one goal, the later one", async () => {
      await behind({ goals: [goal("1", "g", 35_000)] });
      store.actions.setGoals(S, [goal("2", "g", 30_000)]);
      await sync.syncNow();
      expect(row()).toMatchObject({ goals: [goal("2", "g", 30_000)] });
    });
    it("a goal removed here and the month's goal changed there", async () => {
      await behind({ goals: [{ id: "m", capMinor: 140_000 }, goal("1", "g", 35_000)] }, { goals: [{ id: "m", capMinor: 150_000 }, goal("1", "g", 35_000)] });
      store.actions.setGoals(S, [{ id: "m", capMinor: 150_000 }]);
      await sync.syncNow();
      expect(row()).toMatchObject({ goals: [{ id: "m", capMinor: 140_000 }] });
    });
    it("goals of a newer version, which this one can't read, stay when something else changes", async () => {
      const newer = [{ id: "1", line: "g", capMinor: 35_000 }, { id: "2", share: 0.3 }];
      await behind({ goals: newer });
      set(rent, { ...food, plannedMinor: 45_000 });
      await sync.syncNow();
      expect(row()).toMatchObject({ monthly_minor: 165_000, goals: newer });
    });
    it("a budget without categories: the later amount counts, and a goal stays", async () => {
      await behind({ monthly_minor: 130_000, goals: [{ id: "m", capMinor: 90_000 }] }, { categories: [], monthly_minor: 120_000 });
      store.actions.setBudget(S, "EUR", 125_000);
      await sync.syncNow();
      expect(row()).toMatchObject({ monthly_minor: 125_000, categories: [], goals: [{ id: "m", capMinor: 90_000 }] });
    });
    it("in categories by now: one amount for the whole month from before doesn't undo that", async () => {
      await behind({ categories: [rent, food], monthly_minor: 160_000 }, { categories: [], monthly_minor: 120_000 });
      store.actions.setBudget(S, "EUR", 125_000);
      await sync.syncNow();
      expect(row()).toMatchObject({ monthly_minor: 160_000, categories: [rent, food] });
      expect([budget().monthlyMinor, outbox()]).toEqual([160_000, []]);
    });
    it("in another currency by now: an amount in the old one means nothing there", async () => {
      await behind({ currency: "CZK", categories: [{ ...rent, plannedMinor: 3_000_000 }, { ...food, plannedMinor: 1_000_000 }], monthly_minor: 4_000_000 });
      set(rent, { ...food, plannedMinor: 45_000 });
      store.actions.setGoals(S, [goal("1", "g", 40_000)]);
      await sync.syncNow();
      expect(row()).toMatchObject({ currency: "CZK", monthly_minor: 4_000_000, goals: [] });
      expect(budget()).toMatchObject({ currency: "CZK", monthlyMinor: 4_000_000 });
      expect(db.calls.filter((c) => c.table === "space_budgets" && c.action !== "select")).toEqual([]);
    });
    it("removed there: a category or a goal from here doesn't bring it back", async () => {
      await behind({ categories: [], monthly_minor: 0 });
      store.actions.addCategories(S, [{ name: "Garden" }]);
      store.actions.setGoals(S, [goal("1", "g", 30_000), { id: "m", capMinor: 100_000 }]);
      await sync.syncNow();
      expect(row()).toMatchObject({ monthly_minor: 0, categories: [], goals: [] });
    });
    it("removed here, or put into another currency: that is the whole budget, whatever somebody changed in it", async () => {
      await behind({ categories: [rent, food, fun], monthly_minor: 170_000, goals: [goal("1", "g", 30_000)] }, { goals: [goal("1", "g", 35_000)] });
      store.actions.setBudget(S, "EUR", 0);
      await sync.syncNow();
      expect(row()).toMatchObject({ monthly_minor: 0, categories: [], goals: [] });
      store.actions.setBudget(S, "EUR", 0, [rent]);
      await sync.syncNow();
      Object.assign(row(), { categories: [rent, fun], monthly_minor: 130_000 });
      store.actions.setBudget(S, "CZK", 0, [{ ...rent, plannedMinor: 3_000_000 }]);
      await sync.syncNow();
      expect(row()).toMatchObject({ currency: "CZK", monthly_minor: 3_000_000, categories: [{ id: "r" }] });
    });
    it("several changes before the phone is online again: all of them, and nothing else", async () => {
      await behind({ categories: [{ ...rent, plannedMinor: 130_000 }, food], monthly_minor: 170_000, goals: [goal("1", "r", 125_000)] });
      set(rent, { ...food, plannedMinor: 45_000 });
      const { added } = store.actions.addCategories(S, [{ name: "Garden" }]);
      store.actions.setGoals(S, [goal("2", "g", 30_000)]);
      set(...budget().categories!.map((c) => (c.id === added[0] ? { ...c, plannedMinor: 5_000 } : c)));
      expect(outbox()).toHaveLength(1);
      await sync.syncNow();
      expect(row()).toMatchObject({ monthly_minor: 180_000, categories: [{ ...rent, plannedMinor: 130_000 }, { ...food, plannedMinor: 45_000 }, line(added[0], "Garden", 5_000)], goals: [goal("1", "r", 125_000), goal("2", "g", 30_000)] });
    });
    it("put into another currency, then a category added, all offline: all of it counts", async () => {
      await behind({ categories: [rent, food, fun], monthly_minor: 170_000 });
      store.actions.setBudget(S, "CZK", 0, [{ ...rent, plannedMinor: 3_000_000 }]);
      const { added } = store.actions.addCategories(S, [{ name: "Garden" }]);
      await sync.syncNow();
      expect(row()).toMatchObject({ currency: "CZK", monthly_minor: 3_000_000, categories: [{ id: "r" }, { id: added[0] }] });
    });
    it("one amount for the whole month changed, then a goal: both go up", async () => {
      await behind({}, { categories: [], monthly_minor: 120_000 });
      store.actions.setBudget(S, "EUR", 125_000);
      store.actions.setGoals(S, [{ id: "m", capMinor: 90_000 }]);
      await sync.syncNow();
      expect(row()).toMatchObject({ monthly_minor: 125_000, goals: [{ id: "m", capMinor: 90_000 }] });
    });
    it("one amount for the whole month by now: a category from before means nothing there", async () => {
      await behind({ categories: [], monthly_minor: 200_000 });
      set(rent, { ...food, plannedMinor: 45_000 }, fun);
      await sync.syncNow();
      expect(row()).toMatchObject({ monthly_minor: 200_000, categories: [] });
    });
    it("the same new category on both phones: there is one", async () => {
      await behind({ categories: [rent, food, line("x", "Garden", 7_000)], monthly_minor: 167_000 });
      store.actions.addCategories(S, [{ name: "garden" }]);
      await sync.syncNow();
      expect(row()).toMatchObject({ monthly_minor: 167_000, categories: [rent, food, line("x", "Garden", 7_000)] });
    });
    it("a goal they removed stays removed, and one for a category they took out isn't set", async () => {
      await behind({ categories: [food], monthly_minor: 40_000, goals: [] }, { goals: [goal("1", "g", 35_000)] });
      store.actions.setGoals(S, [goal("1", "g", 35_000), goal("2", "r", 110_000), { id: "m", capMinor: 150_000 }]);
      await sync.syncNow();
      expect(row()).toMatchObject({ goals: [{ id: "m", capMinor: 150_000 }] });
    });
    it("saved without a change: nothing goes up", async () => {
      await behind({ monthly_minor: 170_000, categories: [rent, food, fun] });
      set(rent, food);
      await sync.syncNow();
      expect(db.calls.filter((c) => c.table === "space_budgets" && c.action !== "select")).toEqual([]);
      expect(budget().monthlyMinor).toBe(170_000);
    });
    it("changed there between this phone's look and its upload: it looks again, and both stand", async () => {
      await behind({});
      let late = true;
      db.hook = (c) => {
        if (c.table !== "space_budgets" || c.action !== "update" || !late) return;
        late = false;
        db.tables.space_budgets = [{ ...row(), categories: [{ ...rent, plannedMinor: 130_000 }, food], monthly_minor: 170_000, updated_at: "2026-12-14T10:00:00.000001+00:00" }];
      };
      set(rent, { ...food, plannedMinor: 45_000 });
      await sync.syncNow();
      expect(row()).toMatchObject({ monthly_minor: 175_000, categories: [{ ...rent, plannedMinor: 130_000 }, { ...food, plannedMinor: 45_000 }] });
    });
    it("in a space where nothing can be changed any more, the answer says so", async () => {
      await behind({});
      db.hook = (c) => (c.table !== "space_budgets" || c.action === "select" ? undefined : c.action === "update" ? { data: [] } : { error: { code: "42501", message: "new row violates row-level security policy" }, status: 403 });
      set(rent, { ...food, plannedMinor: 45_000 });
      await sync.syncNow().catch(() => {});
      expect([outbox(), row().monthly_minor, budget().monthlyMinor]).toEqual([[], 160_000, 160_000]);
      expect(status().error).toMatch(/row-level security/);
    });
    it("a database without goals, or without categories, gets what it has room for", async () => {
      await behind({});
      delete row().goals;
      db.hook = (c) => (c.table === "space_budgets" && c.action !== "select" && JSON.stringify(c.payload).includes("goals") ? { error: { code: "PGRST204", message: "Could not find the 'goals' column of 'space_budgets' in the schema cache" }, status: 400 } : undefined);
      set(rent, { ...food, plannedMinor: 45_000 });
      store.actions.setGoals(S, [goal("1", "g", 30_000)]);
      await sync.syncNow();
      expect([row().monthly_minor, budget().goals, outbox()]).toEqual([165_000, [goal("1", "g", 30_000)], []]);
      delete row().categories;
      db.hook = (c) => (c.table === "space_budgets" && c.action !== "select" && /goals|categories/.test(JSON.stringify(c.payload)) ? { error: { code: "PGRST204", message: `Could not find the '${/goals|categories/.exec(JSON.stringify(c.payload))![0]}' column of 'space_budgets' in the schema cache` }, status: 400 } : undefined);
      set(rent, { ...food, plannedMinor: 50_000 });
      await sync.syncNow();
      expect([row().monthly_minor, outbox()]).toEqual([170_000, []]);
    });
    it("a change left waiting by an older version goes up as it is", async () => {
      db.tables.space_budgets = [{ space_id: S, currency: "EUR", monthly_minor: 170_000, categories: [rent, food, fun] }];
      await boot(linked({ budgets: [{ id: S, spaceId: S, currency: "EUR", monthlyMinor: 165_000, categories: [rent, { ...food, plannedMinor: 45_000 }], updatedAt: 0 }] }), [{ kind: "budget", id: S, op: "put", edit: true }]);
      expect(row()).toMatchObject({ monthly_minor: 165_000, categories: [rent, { ...food, plannedMinor: 45_000 }] });
    });
  });

  /* ---- the first upload after a sign-in (WCW-236) ---- */

  const OWN = "00000000-0000-0000-0000-0000000000b1"; // the personal space this device made before there was an account
  const [A1, X1, E1, P1, O1, O2, M1] = ["01", "02", "03", "04", "05", "06", "07"].map((n) => `00000000-0000-0000-0000-0000000001${n}`);
  const at = Date.parse("2026-12-15T08:00:00Z");
  /** One of everything that names me, kept for myself. */
  const mine = (spaceId: string): Partial<State> => ({
    tasks: [{ id: T1, spaceId, title: "Passport", assignee: "me", done: false, createdAt: 0, repeat: { every: "week", interval: 1, start: "2026-12-15", rotate: ["me"] } }],
    availability: [{ id: A1, spaceId, memberId: "me", start: at, end: at + 3_600_000, status: "busy" }],
    expenses: [{ ...cost(), id: X1, spaceId }],
    events: [{ id: E1, spaceId, title: "Dentist", start: at, end: at + 3_600_000, allDay: false, rsvp: { me: "going" } }],
    polls: [{ id: P1, spaceId, question: "Which day?", createdAt: 0, options: [{ id: O1, label: "Sat", votes: ["me"] }, { id: O2, label: "Sun", votes: [] }] }],
    meals: [{ id: M1, spaceId, date: "2026-12-15", title: "Soup", portions: [{ memberId: "me", n: 1 }], ingredients: [], listed: 0, cooks: ["me"], createdAt: 0 }],
  });
  const arrived = () => {
    expect(db.rows("tasks")).toMatchObject([{ id: T1, space_id: S, assignee_id: MY, repeat: { rotate: [MY] } }]);
    expect(db.rows("availability")).toMatchObject([{ id: A1, space_id: S, member_id: MY }]);
    expect(db.rows("expenses")).toMatchObject([{ id: X1, space_id: S, paid_by: MY }]);
    expect(db.rows("expense_shares")).toMatchObject([{ expense_id: X1, member_id: MY, amount_minor: 2_500 }]);
    expect(db.rows("event_responses")).toMatchObject([{ event_id: E1, member_id: MY, answer: "going" }]);
    expect(db.rows("poll_votes")).toMatchObject([{ option_id: O1, member_id: MY }]);
    expect(db.rows("meals")).toMatchObject([{ id: M1, space_id: S, portions: [{ memberId: MY }], cooks: [MY] }]);
    expect([outbox(), heldOps()]).toEqual([[], []]);
    // and it is all still here
    const s = store.getState();
    expect(s.availability).toMatchObject([{ id: A1, spaceId: S, memberId: "me" }]);
    expect(s.expenses).toMatchObject([{ id: X1, spaceId: S, paidBy: "me", shares: [{ memberId: "me", amountMinor: 2_500 }] }]);
    expect([s.tasks, s.events, s.polls, s.meals].map((x) => x.length)).toEqual([1, 1, 1, 1]);
  };

  it("what I kept for myself before I had an account goes up as mine", async () => {
    withCosts();
    await boot(withData({ spaces: [{ ...space, id: OWN }], ...mine(OWN) }));
    arrived();
    await sync.syncNow();
    arrived();
  });

  it("the same when the sign-in was cut off before anything went up, also by an older version of the app", async () => {
    const local = linked({ ...mine(S), cloud: { userId: U, me: {} } });
    withCosts();
    await boot(local, diffState(emptyState(), local));
    arrived();
  });

  it("while it can't ask which rows are mine, nothing goes up and nothing is lost", async () => {
    const here = { spaces: [{ ...space, id: OWN }], ...mine(OWN) };
    let line = false;
    withCosts((c) => (!line && c.table === "space_members" ? { error: { message: "TypeError: Failed to fetch" }, status: 0 } : undefined));
    await boot(withData(here));
    expect(db.calls.filter((c) => c.action !== "select")).toEqual([]);
    expect(store.getState().availability).toHaveLength(1);
    expect(store.getState().expenses).toHaveLength(1);
    line = true;
    await sync.syncNow();
    arrived();
  });

  it("asks only when it doesn't know: an ordinary change goes up at once", async () => {
    await boot(linked(), [{ kind: "task", id: T1, op: "put" }]);
    expect(db.calls[0]).toMatchObject({ table: "tasks", action: "upsert" });
  });

  it("a newer change to something that is just failing to go up has all its tries ahead", async () => {
    let edited = false;
    db.hook = (c) => {
      if (c.table !== "tasks" || c.action !== "upsert" || edited) return;
      edited = true;
      store.actions.toggleTask(T1);
      return { error: { code: "57014", message: "canceling statement due to statement timeout" }, status: 500 };
    };
    await boot(linked(), [{ kind: "task", id: T1, op: "put", attempts: 3 }]);
    const waiting = outbox().filter((o) => o.kind === "task");
    expect(waiting).toHaveLength(1);
    expect(waiting[0]).not.toHaveProperty("attempts");
  });

  it("a value the server can't read is this app's mistake: the row stays on this device", async () => {
    db.hook = (c) => (c.table === "tasks" && c.action === "upsert" ? { error: { code: "22P02", message: "invalid input syntax for type uuid" }, status: 400 } : undefined);
    await boot(linked(), [{ kind: "task", id: T1, op: "put" }]);
    for (let i = 1; i < sync.UNKNOWN_CAP; i++) {
      vi.setSystemTime(Date.now() + 10 * 60_000);
      await sync.syncNow();
    }
    expect(outbox()).toEqual([]);
    expect(heldOps()).toMatchObject([{ kind: "task", id: T1 }]);
    expect(store.getState().tasks.map((t) => t.id)).toEqual([T1]);
  });

  /* ---- shared spaces made on this device before there was an account (WCW-236, WCW-237) ---- */

  const FLAT = "00000000-0000-4000-8000-0000000000e1", ROBIN = "00000000-0000-4000-8000-0000000000e2", MILK = "00000000-0000-4000-8000-0000000000e3";
  const flat = { id: FLAT, name: "Flat", kind: "household" as const, owner: "me", createdAt: 0, members: [{ id: "me", name: "Alex" }, { id: ROBIN, name: "Robin" }] };
  /** A shared space this device made, with something of everybody's in it. */
  const inFlat: Partial<State> = {
    spaces: [{ ...space, id: OWN }, flat],
    shopping: [{ id: MILK, spaceId: FLAT, title: "Milk", done: false, createdAt: 0 }],
    availability: [{ id: A1, spaceId: FLAT, memberId: ROBIN, start: at, end: at + 3_600_000, status: "free" }],
    budgets: [{ id: FLAT, spaceId: FLAT, currency: "EUR", monthlyMinor: 90_000, updatedAt: 0 }],
  };
  describe("two phones do the same thing, each without knowing of the other (WCW-267)", () => {
    const paid = { spaceId: S, from: "me", to: JAMIE, currency: "EUR" as const, amountMinor: 2_000, date: "2026-12-14" };
    const theirs = { id: X, space_id: S, from_member: MY, to_member: JAMIE, currency: "EUR", amount_minor: 2_000, settled_on: "2026-12-14" };
    const Y = "00000000-0000-0000-0000-0000000000f2";
    const ids = () => [db.rows("settlements").map((r) => r.id), store.getState().settlements.map((x) => x.id)];
    async function couple() {
      db.rows("space_members").push({ id: JAMIE, space_id: S, user_id: null, display_name: "Jamie", role: "member" });
      await boot(linked({ tasks: [] }));
    }

    it("a payment written down on both counts once", async () => {
      await couple();
      store.actions.addSettlement(paid);
      db.rows("settlements").push({ ...theirs });
      await sync.syncNow();
      expect([ids(), outbox()]).toEqual([[[X], [X]], []]);
    });
    it("a second one of the same amount on the same day, by somebody who has seen the first, is a second payment", async () => {
      await couple();
      db.rows("settlements").push({ ...theirs });
      await sync.syncNow();
      const second = store.actions.addSettlement(paid);
      await sync.syncNow();
      expect(ids().map((x) => x.sort())).toEqual([[second, X].sort(), [second, X].sort()]);
    });
    it("two that are really two, one of them written down on the other phone as well: two", async () => {
      await couple();
      online(false);
      store.actions.addSettlement(paid);
      const second = store.actions.addSettlement(paid);
      db.rows("settlements").push({ ...theirs });
      await backOnline();
      expect(ids()[0]).toEqual([X, second]);
      expect(ids()[1]).toHaveLength(2);
    });
    it("both of them on both phones: two as well", async () => {
      await couple();
      online(false);
      store.actions.addSettlement(paid);
      store.actions.addSettlement(paid);
      db.rows("settlements").push({ ...theirs }, { ...theirs, id: Y });
      await backOnline();
      expect(ids()[0]).toEqual([X, Y]);
    });
    it.each([
      ["another amount", { amount_minor: 2_001 }], ["another day", { settled_on: "2026-12-13" }], ["another currency", { currency: "CZK" }],
      ["the other way round", { from_member: JAMIE, to_member: MY }], ["another space", { space_id: FLAT }], ["from somebody else", { from_member: ROBIN }], ["to somebody else", { to_member: ROBIN }],
    ])("%s is another payment", async (_, other) => {
      await couple();
      const mine = store.actions.addSettlement(paid);
      db.rows("settlements").push({ ...theirs, ...other });
      await sync.syncNow();
      expect(ids()[0]).toEqual([X, mine]);
    });
    it("what this phone knows of other payments doesn't count: theirs is this one", async () => {
      await couple();
      db.rows("space_members").push({ id: ROBIN, space_id: S, user_id: null, display_name: "Robin", role: "member" });
      const others = [{ amount_minor: 2_001 }, { settled_on: "2026-12-13" }, { currency: "CZK" }, { from_member: ROBIN }, { to_member: ROBIN }].map((other, i) => ({ ...theirs, id: `00000000-0000-0000-0000-00000000020${i}`, ...other }));
      db.rows("settlements").push(...others);
      await sync.syncNow();
      store.replaceState({ ...store.getState(), settlements: [...store.getState().settlements, { ...paid, id: Y, spaceId: FLAT }] });
      store.actions.addSettlement(paid);
      db.rows("settlements").push({ ...theirs });
      await sync.syncNow();
      expect(ids()[0]).toEqual([...others.map((x) => x.id), X]);
    });
    it("the answer to my own got lost: the next try finds it there, and it stays one", async () => {
      await couple();
      let lost = true;
      db.hook = (c) => {
        if (c.table !== "settlements" || c.action !== "upsert" || !lost) return;
        lost = false;
        db.rows("settlements").push({ ...(c.payload as Row) });
        return { error: { message: "TypeError: Failed to fetch" }, status: 0 };
      };
      const mine = store.actions.addSettlement(paid);
      await sync.syncNow().catch(() => {});
      await vi.advanceTimersByTimeAsync(60_000);
      await sync.syncNow();
      expect([ids(), outbox()]).toEqual([[[mine], [mine]], []]);
    });
    it("while mine waits, a download brings theirs: still one", async () => {
      await couple();
      let busy = true;
      db.hook = (c) => (busy && c.table === "settlements" && c.action === "upsert" ? { error: { message: "busy" }, status: 503 } : undefined);
      store.actions.addSettlement(paid);
      await sync.syncNow().catch(() => {});
      db.rows("settlements").push({ ...theirs });
      await sync.syncNow(); // it waits before the next try, and downloads meanwhile
      expect(store.getState().settlements).toHaveLength(2);
      busy = false;
      await vi.advanceTimersByTimeAsync(60_000);
      expect([ids(), outbox()]).toEqual([[[X], [X]], []]);
    });
    it("all of a space that goes up for the first time: two equal payments stay two", async () => {
      makesSpaces(db);
      await boot(withData({ spaces: [{ ...space, id: OWN }, flat], settlements: [A1, X1].map((id) => ({ ...paid, id, spaceId: FLAT, to: ROBIN })) }));
      expect(db.rows("settlements").map((r) => r.id).sort()).toEqual([A1, X1].sort());
    });
    it("deleted by mistake and brought back by Undo: it is there", async () => {
      await couple();
      const a = store.actions.addSettlement(paid);
      await sync.syncNow();
      const was = store.getState().settlements[0];
      store.actions.deleteSettlement(a);
      await sync.syncNow();
      store.actions.restore("settlements", was);
      await sync.syncNow();
      expect(ids()).toEqual([[a], [a]]);
    });

    it("deleted and written down again, both without a connection: it is there", async () => {
      await couple();
      db.rows("settlements").push({ ...theirs });
      await sync.syncNow();
      online(false);
      store.actions.deleteSettlement(X);
      const again = store.actions.addSettlement(paid);
      expect(store.getState().settlements.map((x) => x.id)).toEqual([again]);
      await backOnline();
      expect([ids(), outbox()]).toEqual([[[again], [again]], []]);
    });
    it("recorded, taken back with Undo and recorded again while a slow download runs: it is there", async () => {
      await couple();
      const first = store.actions.addSettlement(paid);
      await vi.advanceTimersByTimeAsync(400);
      expect(ids()).toEqual([[first], [first]]);
      db.wait = () => new Promise((r) => setTimeout(r, 300));
      sync.schedule(0);
      await vi.advanceTimersByTimeAsync(100);
      store.actions.deleteSettlement(first);
      await vi.advanceTimersByTimeAsync(100);
      const again = store.actions.addSettlement(paid);
      await vi.advanceTimersByTimeAsync(20_000);
      expect([ids(), outbox()]).toEqual([[[again], [again]], []]);
    });
    it("the list shows it twice while mine waits: I delete one of them, and the other one stays", async () => {
      await couple();
      let busy = true;
      db.hook = (c) => (busy && c.table === "settlements" && c.action === "upsert" ? { error: { message: "busy" }, status: 503 } : undefined);
      store.actions.addSettlement(paid);
      await sync.syncNow().catch(() => {});
      db.rows("settlements").push({ ...theirs });
      await sync.syncNow();
      expect(store.getState().settlements).toHaveLength(2);
      store.actions.deleteSettlement(X);
      busy = false;
      await vi.advanceTimersByTimeAsync(3 * 60_000);
      expect([ids().map((x) => x.length), outbox()]).toEqual([[1, 1], []]);
    });
    it("theirs deleted here and brought back with Undo while mine waits: still one", async () => {
      await couple();
      online(false);
      store.actions.addSettlement(paid);
      store.replaceState({ ...store.getState(), settlements: [...store.getState().settlements, { ...paid, id: X }] });
      db.rows("settlements").push({ ...theirs });
      const was = store.getState().settlements.find((x) => x.id === X)!;
      store.actions.deleteSettlement(X);
      store.actions.restore("settlements", was);
      await backOnline();
      expect([ids(), outbox()]).toEqual([[[X], [X]], []]);
    });
    it("deleting it failed again and again and waits here, and it is written down once more: that one goes up", async () => {
      await couple();
      db.rows("settlements").push({ ...theirs });
      await sync.syncNow();
      db.hook = (c) => (c.table === "settlements" && c.action === "delete" ? { error: { message: "busy" }, status: 500 } : undefined);
      store.actions.deleteSettlement(X);
      await sync.syncNow().catch(() => {});
      await vi.advanceTimersByTimeAsync(60 * 60_000);
      expect(heldOps()).toMatchObject([{ kind: "settlement", id: X, op: "del" }]);
      const again = store.actions.addSettlement(paid);
      await vi.advanceTimersByTimeAsync(1000);
      expect(ids()[0]).toEqual([X, again]);
    });
    it("two equal ones, one of them deleted and written down again: still two", async () => {
      await couple();
      db.rows("settlements").push({ ...theirs }, { ...theirs, id: Y });
      await sync.syncNow();
      online(false);
      store.actions.deleteSettlement(X);
      const again = store.actions.addSettlement(paid);
      await backOnline();
      expect(ids().map((x) => x.sort())).toEqual([[Y, again].sort(), [Y, again].sort()]);
    });

    const P2 = "00000000-0000-0000-0000-0000000000f3";
    /** A poll about two days that is open on this phone. The other one closes it, and its plan is P2. */
    async function openPoll() {
      await boot(linked({ tasks: [] }));
      const start = Date.parse("2026-12-18T18:00:00Z"), day = 86_400_000, hour = 3_600_000;
      const pollId = store.actions.addPoll(S, "Dinner?", [{ label: "Fri", start, end: start + hour }, { label: "Sat", start: start + day, end: start + day + hour }]);
      await sync.syncNow();
      const [fri, sat] = store.getState().polls[0].options;
      online(false);
      const closeThere = (o: typeof fri, plan: object = {}) => {
        db.rows("events").push({ id: P2, space_id: S, title: "Dinner", starts_at: new Date(o.start!).toISOString(), ends_at: new Date(o.end!).toISOString(), all_day: false, note: null, from_poll_id: pollId, ...plan });
        db.tables.polls = db.rows("polls").map((p) => ({ ...p, confirmed_option_id: o.id, event_id: P2 }));
      };
      return { pollId, fri, sat, closeThere };
    }
    const plans = () => [db.rows("events").map((e) => e.id), store.getState().events.map((e) => e.id), [db.rows("polls")[0].event_id], [store.getState().polls[0].eventId]];

    it("a poll closed with the same answer on both has one plan", async () => {
      const { pollId, fri, closeThere } = await openPoll();
      store.actions.confirmPoll(pollId, fri.id);
      closeThere(fri);
      await backOnline();
      expect(plans()).toEqual([[P2], [P2], [P2], [P2]]);
      expect(db.rows("polls")[0].confirmed_option_id).toBe(fri.id);
    });
    it("and my yes to it is a yes to that one, unless they have moved it since", async () => {
      const { pollId, fri, sat, closeThere } = await openPoll();
      store.actions.confirmPoll(pollId, fri.id);
      store.actions.answerEvent(store.getState().events[0].id, "going");
      closeThere(fri);
      await backOnline();
      expect(db.rows("event_responses")).toEqual([{ space_id: S, event_id: P2, member_id: MY, answer: "going" }]);
      expect(store.getState().events).toMatchObject([{ id: P2, rsvp: { me: "going" } }]);
      store.actions.reopenPoll(pollId);
      await sync.syncNow();
      db.tables.event_responses = [];
      online(false);
      store.actions.confirmPoll(pollId, fri.id);
      store.actions.answerEvent(store.getState().events[0].id, "going");
      closeThere(fri, { starts_at: new Date(sat.start!).toISOString(), ends_at: new Date(sat.end!).toISOString() });
      await backOnline();
      expect([plans()[0], db.rows("event_responses")]).toEqual([[P2], []]);
    });
    it("a yes I gave to theirs on another device of mine stays", async () => {
      const { pollId, fri, closeThere } = await openPoll();
      store.actions.confirmPoll(pollId, fri.id);
      closeThere(fri);
      db.tables.event_responses = [{ space_id: S, event_id: P2, member_id: MY, answer: "going" }];
      await backOnline();
      expect(store.getState().events).toMatchObject([{ id: P2, rsvp: { me: "going" } }]);
    });
    it("two plans from before, both in the account: a new name for the second goes up", async () => {
      const { pollId, fri } = await closedOnFriday();
      db.rows("events").push({ ...db.rows("events")[0], id: P2 });
      await sync.syncNow();
      store.actions.put("events", { ...store.getState().events.find((e) => e.id === P2)!, title: "Late dinner" });
      await sync.syncNow();
      expect(db.rows("events").map((e) => [e.id === P2, e.title])).toEqual([[false, "Dinner"], [true, "Late dinner"]]);
      expect(db.rows("polls")).toMatchObject([{ id: pollId, confirmed_option_id: fri.id }]);
    });
    it("my plan is there and the answer to it got lost: what I change in it meanwhile goes up with the next try", async () => {
      const { pollId, fri } = await openPoll();
      let lost = true;
      db.hook = (c) => {
        if (c.table !== "polls" || c.action !== "update" || !("event_id" in (c.payload as Row)) || !(c.payload as Row).event_id || !lost) return;
        lost = false;
        Object.assign(db.rows("polls")[0], c.payload);
        return { error: { message: "TypeError: Failed to fetch" }, status: 0 };
      };
      store.actions.confirmPoll(pollId, fri.id);
      online(true);
      await sync.syncNow().catch(() => {});
      expect([lost, db.rows("polls")[0].event_id]).toEqual([false, store.getState().events[0].id]);
      store.actions.put("events", { ...store.getState().events[0], title: "Late dinner" });
      await vi.advanceTimersByTimeAsync(60_000);
      await sync.syncNow();
      expect(db.rows("events").map((e) => e.title)).toEqual(["Late dinner"]);
    });
    it("with another answer on each: the later one counts, with its plan", async () => {
      const { pollId, fri, sat, closeThere } = await openPoll();
      store.actions.confirmPoll(pollId, sat.id);
      const mine = store.getState().events[0].id;
      closeThere(fri);
      await backOnline();
      expect(db.rows("polls")).toMatchObject([{ confirmed_option_id: sat.id, event_id: mine }]);
      expect(db.rows("events").map((e) => e.id)).toContain(mine);
    });
    it("what I have written into my plan since is not thrown away", async () => {
      const { pollId, fri, closeThere } = await openPoll();
      store.actions.confirmPoll(pollId, fri.id);
      const mine = store.getState().events[0];
      store.actions.put("events", { ...mine, note: "Bring wine" });
      closeThere(fri);
      await backOnline();
      expect(db.rows("events").map((e) => [e.id, e.note])).toEqual([[P2, null], [mine.id, "Bring wine"]]);
      expect(db.rows("polls")[0].event_id).toBe(P2);
    });
    it.each([["a new name", { title: "Dinner at Mario's" }], ["an earlier start", { start: Date.parse("2026-12-18T17:00:00Z") }], ["a later end", { end: Date.parse("2026-12-18T22:00:00Z") }], ["the whole day", { allDay: true }]])("nor is %s, and my yes stays with it", async (_, patch) => {
      const { pollId, fri, closeThere } = await openPoll();
      store.actions.confirmPoll(pollId, fri.id);
      const mine = store.getState().events[0];
      store.actions.put("events", { ...mine, ...patch });
      store.actions.answerEvent(mine.id, "going");
      closeThere(fri);
      await backOnline();
      expect(store.getState().events.find((e) => e.id === mine.id)).toMatchObject({ ...patch, rsvp: { me: "going" } });
      expect(db.rows("polls")[0].event_id).toBe(P2);
    });
    it("what belongs to my plan isn't left without it: what it cost, a question about it, a meal", async () => {
      const { pollId, fri, closeThere } = await openPoll();
      closeThere(fri);
      const again = store.getState();
      for (const names of [
        (id: string) => ({ expenses: [{ id: A1, spaceId: S, title: "Dinner", paidBy: "me", currency: "EUR" as const, totalMinor: 900, date: "2026-12-14", shares: [], eventId: id }] }),
        (id: string) => ({ asks: [{ id: A1, spaceId: S, kind: "event" as const, items: [id], by: "me", createdAt: 0, answers: {} }] }),
        (id: string) => ({ meals: [{ id: A1, spaceId: S, eventId: id, date: "2026-12-18", title: "Dinner", portions: [], ingredients: [], listed: 0, createdAt: 0 }] }),
      ]) {
        online(false);
        store.replaceState(again);
        store.actions.confirmPoll(pollId, fri.id);
        const mine = store.getState().events.find((e) => e.fromPollId === pollId && e.id !== P2)!.id;
        store.replaceState({ ...store.getState(), ...(names(mine) as object) });
        await backOnline();
        expect(db.rows("events").map((e) => e.id)).toContain(mine);
      }
    });
    it("two plans of one poll, the second with a name of its own: deleted by mistake, Undo brings it back, and so does Undo of opening the poll", async () => {
      const { pollId } = await closedOnFriday();
      db.rows("events").push({ ...db.rows("events")[0], id: P2, title: "Late dinner" });
      await sync.syncNow();
      const was = store.getState().events.find((e) => e.id === P2)!, both = ["Dinner", "Late dinner"];
      store.actions.deleteEvent(P2);
      await sync.syncNow();
      store.actions.restore("events", was);
      await sync.syncNow();
      await sync.syncNow();
      expect([db.rows("events").map((e) => e.title), store.getState().events.map((e) => e.title)]).toEqual([both, both]);
      const back = store.actions.reopenPoll(pollId)!;
      await sync.syncNow();
      expect(db.rows("events")).toEqual([]);
      back();
      await sync.syncNow();
      await sync.syncNow();
      expect(db.rows("events").map((e) => e.title).sort()).toEqual(both);
    });
    it("closed there, and its plan deleted again: mine is the plan", async () => {
      const { pollId, fri } = await openPoll();
      store.actions.confirmPoll(pollId, fri.id);
      const mine = store.getState().events[0].id;
      db.tables.polls = db.rows("polls").map((p) => ({ ...p, confirmed_option_id: fri.id, event_id: null }));
      await backOnline();
      expect(plans()).toEqual([[mine], [mine], [mine], [mine]]);
    });
    it("opened again and closed with the same day, all offline: its new plan takes the place of the old one", async () => {
      const { pollId, fri } = await closedOnFriday();
      online(false);
      store.actions.reopenPoll(pollId);
      store.actions.confirmPoll(pollId, fri.id);
      const mine = store.getState().events[0].id;
      await backOnline();
      expect(plans()).toEqual([[mine], [mine], [mine], [mine]]);
    });
  });

  /** The account runs two shared spaces already, all there is room for on Free. */
  const isFull = () => ["Family", "Crew"].forEach((name, i) => {
    db.rows("spaces").push({ id: `00000000-0000-4000-8000-0000000000a${i + 1}`, name, kind: "friends", owner_id: U, created_at: "2026-12-01T10:00:00Z" });
    db.rows("space_members").push({ id: `00000000-0000-4000-8000-0000000000b${i + 1}`, space_id: `00000000-0000-4000-8000-0000000000a${i + 1}`, user_id: U, display_name: "Alex", role: "owner" });
  });
  const names = () => store.getState().spaces.map((x) => x.name).sort();
  const inTheAccount = () => {
    const id = db.rows("spaces").find((x) => x.name === "Flat")?.id;
    expect(db.rows("space_members").filter((m) => m.space_id === id).map((m) => m.display_name).sort()).toEqual(["Alex", "Robin"]);
    expect(db.rows("shopping_items")).toMatchObject([{ id: MILK, space_id: id }]);
    expect(db.rows("availability")).toMatchObject([{ id: A1, space_id: id, member_id: ROBIN }]);
    expect(db.rows("space_budgets")).toMatchObject([{ space_id: id, monthly_minor: 90_000 }]);
    expect([outbox(), heldOps()]).toEqual([[], []]);
  };
  const stillHere = () => {
    const s = store.getState();
    expect(s.spaces.find((x) => x.name === "Flat")?.members.map((m) => m.name)).toEqual(["Alex", "Robin"]);
    expect([s.shopping.map((x) => x.title), s.availability.length, s.budgets.map((x) => x.monthlyMinor)]).toEqual([["Milk"], 1, [90_000]]);
  };

  it("a shared space goes into the account with everything in it, its budget too", async () => {
    makesSpaces(db);
    await boot(withData(inFlat));
    inTheAccount();
    stillHere();
  });

  it("no room for one more: the space stays on this device with everything in it, next to the account's own", async () => {
    makesSpaces(db);
    isFull();
    await boot(withData(inFlat));
    expect(names()).toEqual(["Crew", "Family", "Flat", "Home"]);
    stillHere();
    expect([outbox(), heldOps()]).toMatchObject([[], [{ kind: "space", id: FLAT, op: "put" }]]);
    await sync.syncNow();
    expect(names()).toEqual(["Crew", "Family", "Flat", "Home"]);
    stillHere();
    expect(db.rows("shopping_items")).toEqual([]);
  });

  it("what is changed in it then stays here too, and bothers nobody", async () => {
    makesSpaces(db);
    isFull();
    await boot(withData(inFlat));
    db.calls = [];
    store.actions.addShopping(FLAT, ["Bread"]);
    store.actions.toggleShopping(MILK);
    store.actions.setBudget(FLAT, "EUR", 80_000);
    await vi.advanceTimersByTimeAsync(1000);
    expect(store.getState().shopping.map((x) => [x.title, x.done])).toEqual([["Milk", true], ["Bread", false]]);
    expect(store.getState().budgets.map((x) => x.monthlyMinor)).toEqual([80_000]);
    expect(db.calls.filter((c) => c.action !== "select")).toEqual([]);
    expect(db.calls.filter((c) => c.table === "space_members" && c.filters.some(([, col]) => col === "user_id"))).toHaveLength(1); // the download's own
    expect([outbox(), heldOps().length]).toEqual([[], 1]);
  });

  it("deleting another space makes room: it goes up with everything in it, also what was added meanwhile", async () => {
    makesSpaces(db);
    isFull();
    await boot(withData(inFlat));
    store.actions.addShopping(FLAT, ["Bread"]);
    await vi.advanceTimersByTimeAsync(1000);
    store.actions.deleteSpace(store.getState().spaces.find((x) => x.name === "Crew")!.id);
    await vi.advanceTimersByTimeAsync(1000);
    const bread = db.rows("shopping_items").find((x) => x.title === "Bread")!;
    expect(bread.space_id).toBe(db.rows("spaces").find((x) => x.name === "Flat")!.id);
    db.tables.shopping_items = db.rows("shopping_items").filter((x) => x !== bread);
    inTheAccount();
    expect(names()).toEqual(["Family", "Flat", "Home"]);
  });

  it("the same when the other space was deleted offline: both are settled in one go", async () => {
    makesSpaces(db);
    isFull();
    await boot(withData(inFlat));
    vi.stubGlobal("navigator", { onLine: false });
    store.actions.deleteSpace(store.getState().spaces.find((x) => x.name === "Crew")!.id);
    vi.stubGlobal("navigator", { onLine: true });
    await sync.syncNow();
    inTheAccount();
  });

  it("room made on another device is found at the next start, or with Sync now", async () => {
    makesSpaces(db);
    isFull();
    await boot(withData(inFlat));
    db.tables.spaces = db.rows("spaces").filter((x) => x.name !== "Crew");
    db.tables.space_members = db.rows("space_members").filter((m) => db.rows("spaces").some((x) => x.id === m.space_id));
    await sync.syncNow();
    inTheAccount();
    stillHere();
  });

  it("and while the app stays open, with the next download; without room nobody is asked again (WCW-267)", async () => {
    makesSpaces(db);
    isFull();
    await boot(withData(inFlat));
    const asked = () => db.calls.filter((c) => c.table === "save_space").length;
    db.calls = [];
    await vi.advanceTimersByTimeAsync(3 * 60_000);
    expect(asked()).toBe(0);
    db.tables.spaces = db.rows("spaces").filter((x) => x.name !== "Crew");
    db.tables.space_members = db.rows("space_members").filter((m) => db.rows("spaces").some((x) => x.id === m.space_id));
    await vi.advanceTimersByTimeAsync(3 * 60_000);
    expect(asked()).toBe(1);
    inTheAccount();
    stillHere();
  });

  it("an invite into a space there is no room for says so", async () => {
    makesSpaces(db);
    isFull();
    await boot(withData(inFlat));
    await expect(sync.createInviteLink(FLAT)).rejects.toThrow(store.spaceCapText());
    expect(db.calls.some((c) => c.table === "create_invitation")).toBe(false);
  });

  it("a space of the account that may not be renamed here is no space to keep: the shared copy wins", async () => {
    db.hook = (c) => (c.table === "spaces" && c.action === "update" ? { error: { code: "42501", message: "permission denied" }, status: 403 } : undefined);
    await boot(linked({ spaces: [{ ...space, kind: "household", name: "Mine" }] }), [{ kind: "space", id: S, op: "put", edit: true }]);
    expect([outbox(), heldOps(), names()]).toEqual([[], [], ["Home"]]);
  });

  it("a new name the server keeps refusing is held, but nothing else in that space is", async () => {
    db.hook = (c) => (c.table === "spaces" && c.action === "update" ? { error: { code: "XX000", message: "internal error" }, status: 400 } : undefined);
    await boot(linked({ spaces: [{ ...space, kind: "household", name: "Mine" }] }), [{ kind: "space", id: S, op: "put", edit: true }]);
    for (let i = 1; i < sync.UNKNOWN_CAP; i++) {
      vi.setSystemTime(Date.now() + 10 * 60_000);
      await sync.syncNow();
    }
    expect(heldOps()).toMatchObject([{ kind: "space", id: S, op: "put" }]);
    store.actions.addShopping(S, ["Bread"]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(db.rows("shopping_items").map((x) => x.title)).toEqual(["Bread"]);
    expect(store.getState().shopping.map((x) => x.title)).toEqual(["Bread"]);
  });

  it("after the account is deleted nothing waits any more, also not what was held", async () => {
    makesSpaces(db);
    isFull();
    await boot(withData(inFlat));
    sync.discardOutbox();
    expect([outbox(), heldOps()]).toEqual([[], []]);
    await sync.onSession(null);
    expect(store.getState().spaces).toEqual([]);
  });

  /* ---- a space keeps the id it has on the device (WCW-235) ---- */

  it("an answer that gets lost on the way makes no second space", async () => {
    makesSpaces(db);
    const save = db.hook!;
    let lost = 0;
    db.hook = (c) => {
      const done = save(c);
      return done && ++lost === 1 ? { error: { message: "TypeError: Failed to fetch" }, status: 0 } : done;
    };
    await boot(withData(inFlat));
    stillHere();
    await sync.syncNow();
    expect([lost, db.rows("spaces").map((x) => x.name).sort()]).toEqual([2, ["Flat", "Home"]]);
    inTheAccount();
    stillHere();
  });

  it("deleted here while the server is making it: it's gone there too", async () => {
    makesSpaces(db);
    const save = db.hook!;
    db.hook = (c) => {
      const done = save(c);
      if (done) store.actions.deleteSpace(FLAT);
      return done;
    };
    await boot(withData(inFlat));
    await vi.advanceTimersByTimeAsync(1000);
    expect([db.rows("spaces").map((x) => x.name), names(), outbox()]).toEqual([["Home"], ["Home"], []]);
  });

  it("an invite right after a space was made finds it", async () => {
    makesSpaces(db);
    const save = db.hook!;
    db.hook = (c) => (c.table === "create_invitation" ? { data: "token" } : save(c));
    await boot(linked());
    const id = store.actions.createSpace("Flat", "household", []);
    expect(await sync.createInviteLink(id)).toMatch(/token$/);
    expect(store.getState().spaces.some((x) => x.id === id)).toBe(true);
  });

  const shared = { id: FLAT, name: "Flat", kind: "household", owner_id: "00000000-0000-0000-0000-0000000000b1", created_at: "2026-12-01T10:00:00Z" };
  const inShared = { id: "00000000-0000-4000-8000-0000000000e4", space_id: FLAT, user_id: U, display_name: "Alex", role: "member" };

  it("a new name for a space somebody deleted meanwhile doesn't bring it back", async () => {
    makesSpaces(db);
    db.rows("spaces").push(shared);
    db.rows("space_members").push(inShared);
    await boot(linked());
    expect(names()).toEqual(["Flat", "Home"]);
    store.actions.renameSpace(FLAT, "Our flat");
    db.tables.spaces = db.rows("spaces").filter((x) => x.id !== FLAT);
    db.tables.space_members = db.rows("space_members").filter((x) => x.space_id !== FLAT);
    await vi.advanceTimersByTimeAsync(1000);
    expect([db.rows("spaces").map((x) => x.name), names(), outbox()]).toEqual([["Home"], ["Home"], []]);
  });

  it("whoever may not rename a space gets no space of their own for it", async () => {
    makesSpaces(db);
    const save = db.hook!;
    db.hook = (c) => (c.table === "spaces" && c.action === "update" ? { data: [] } : save(c)); // the database lets only admins
    db.rows("spaces").push(shared);
    db.rows("space_members").push(inShared);
    await boot(linked());
    store.actions.renameSpace(FLAT, "Mine");
    await vi.advanceTimersByTimeAsync(1000);
    expect([db.rows("spaces").map((x) => x.name), names(), outbox()]).toEqual([["Home", "Flat"], ["Flat", "Home"], []]);
  });

  /** The space waited on this device for lack of room, and now there is some. */
  async function waitedForRoom() {
    makesSpaces(db);
    isFull();
    await boot(withData(inFlat));
    expect([outbox(), heldOps().length]).toEqual([[], 1]);
    db.tables.spaces = db.rows("spaces").filter((x) => x.name !== "Crew");
    db.tables.space_members = db.rows("space_members").filter((m) => db.rows("spaces").some((x) => x.id === m.space_id));
  }

  it.each([
    ["the line drops", { error: { message: "TypeError: Failed to fetch" }, status: 0 }],
    ["the server is too slow to answer", { error: { message: "upstream request timeout" }, status: 504 }],
  ])("%s right after a space that had waited was made: everything in it still arrives", async (_, lost) => {
    await waitedForRoom();
    const save = db.hook!;
    let tries = 0;
    db.hook = (c) => {
      const done = save(c);
      return done && ++tries === 1 ? lost : done;
    };
    await sync.syncNow();
    stillHere();
    await sync.syncNow(); // too early for another upload in the second case: only a download
    stillHere();
    vi.setSystemTime(Date.now() + 60_000);
    await sync.syncNow();
    expect(tries).toBe(2);
    inTheAccount();
    stillHere();
  });

  it("a new name an older version of the app wrote down is only a new name too", async () => {
    makesSpaces(db);
    db.rows("spaces").push({ ...shared, owner_id: U });
    db.rows("space_members").push({ ...inShared, role: "owner" });
    const local = { ...flat, name: "Our flat" };
    await boot(linked({ spaces: [space, local], cloud: { userId: U, me: { [S]: MY, [FLAT]: inShared.id } } }), [{ kind: "space", id: FLAT, op: "put" }]);
    expect(db.rows("spaces").map((x) => x.name)).toEqual(["Home", "Our flat"]);
    expect(db.calls.some((c) => c.table === "space_members" && c.action !== "select")).toBe(false); // and nothing in it goes up again
    expect([names(), outbox(), heldOps()]).toEqual([["Home", "Our flat"], [], []]);
  });

  /* ---- what somebody deleted stays deleted (WCW-234) ---- */

  const X = "00000000-0000-4000-8000-0000000000d1";
  const HIS_VERSION = "00000000-0000-4000-8000-0000000000d2";
  const online = (is: boolean) => vi.stubGlobal("navigator", { onLine: is });
  const evening = { starts_at: "2026-12-20T18:00:00Z", ends_at: "2026-12-20T20:00:00Z" };
  const dinner = (more: Row = {}): Row => ({ id: X, space_id: S, title: "Dinner", paid_by: JAMIE, currency: "EUR", total_minor: 5_000, spent_on: "2026-12-13", category: null, ...more });
  /** Somebody else deletes it, in the cloud, with what belongs to it. */
  const somebodyDeletes = (table: string, id = X) => {
    db.tables[table] = db.rows(table).filter((r) => r.id !== id);
    for (const t of ["poll_options", "event_responses"]) db.tables[t] = db.rows(t).filter((r) => r.poll_id !== id && r.event_id !== id);
  };
  /** The device has what is in the cloud, and then no connection. */
  async function bootThenOffline() {
    await boot(linked({ tasks: [] }));
    withCosts();
    online(false);
  }
  const status = () => {
    let now!: ReturnType<typeof sync.useSyncStatus>;
    renderToString(createElement(() => { now = sync.useSyncStatus(); return null; }));
    return now;
  };
  async function backOnline() {
    online(true);
    await sync.syncNow();
    const first = status();
    await sync.syncNow(); // and nothing is left for later
    expect([outbox(), heldOps()]).toEqual([[], []]);
    return first;
  }

  /** What a change of one table is written to: a poll's votes have their own. */
  const writtenTo = (table: string) => (table === "polls" ? ["polls", "poll_votes"] : table === "events" ? ["events", "event_responses"] : [table]);
  const CHANGES = [
    ["a plan", "events", "events", { title: "Cinema", all_day: false, ...evening }, () => store.actions.put("events", { ...store.getState().events[0], title: "Theatre" })],
    ["free time", "availability", "availability", { member_id: MY, status: "free", ...evening }, () => { const a = store.getState().availability[0]; store.actions.swapAvailability([X], [{ ...a, status: "busy" }]); }],
    ["a to-do", "tasks", "tasks", { title: "Bins", done: false }, () => store.actions.toggleTask(X)],
    ["something on the list", "shopping", "shopping_items", { title: "Milk", done: false }, () => store.actions.toggleShopping(X)],
    ["a note", "notes", "notes", { body: "Passports" }, () => store.actions.editNote(X, "Passports are in the drawer")],
    ["a poll", "polls", "polls", { question: "Pizza?" }, () => store.actions.editPoll(X, "Pasta?", store.getState().polls[0].options.map((o) => ({ from: o.id, label: o.label })))],
    ["a vote", "polls", "polls", { question: "Pizza?" }, () => store.actions.toggleVote(X, "o1")],
    ["an answer to a plan", "events", "events", { title: "Cinema", all_day: false, ...evening }, () => store.actions.answerEvent(X, "going")],
    ["a planned dinner", "meals", "meals", mealRow({ id: X, spaceId: S, eventId: HIS_VERSION, date: "2026-12-20", title: "Goulash", portions: [{ memberId: "me", n: 1 }], ingredients: [], listed: 0, createdAt: 0 }, { [S]: MY }), () => store.actions.editMeal(X, { kcal: 600 })],
    ["a dish of our own", "mealTemplates", "meal_templates", mealTemplateRow({ id: X, spaceId: S, title: "Soup", ingredients: [], serves: 2, createdAt: 0 }), () => { store.actions.saveMealTemplate({ ...store.getState().mealTemplates[0], title: "Fish soup" }); }],
    ["a cost", "expenses", "expenses", dinner(), () => { store.actions.sortExpense(X, "groceries"); store.actions.thankFor(X, true); }],
  ] as const;
  /** It is there, and then changed on this device without a connection. */
  async function changeOffline(key: (typeof CHANGES)[number][1], table: string, row: object, change: () => void) {
    db.tables[table] = [{ created_at: "2026-12-10T10:00:00Z", ...row, id: X, space_id: S }];
    db.tables.poll_options = [{ id: "o1", poll_id: X, space_id: S, label: "Fri", position: 0 }, { id: "o2", poll_id: X, space_id: S, label: "Sat", position: 1 }];
    vi.stubEnv("NEXT_PUBLIC_WECANEAT", "beta"); // or planned dinners stay on the device, and
    vi.stubEnv("NEXT_PUBLIC_COSTS_TOGETHER", "beta"); // a thank-you too
    await bootThenOffline();
    vi.unstubAllEnvs();
    expect(store.getState()[key].map((x) => x.id)).toEqual([X]);
    const before = store.getState()[key][0];
    change();
    expect(store.getState()[key][0]).not.toEqual(before);
  }

  it.each(CHANGES)("%s changed offline while somebody deletes it: it doesn't come back", async (_, key, table, row, change) => {
    await changeOffline(key, table, row, change);
    somebodyDeletes(table);
    expect(await backOnline()).toMatchObject({ phase: "synced", error: undefined }); // nothing to complain about
    expect([db.rows(table), store.getState()[key]]).toEqual([[], []]);
  });

  it.each(CHANGES)("%s changed, and deleted by somebody a moment before that gets there: it doesn't come back either", async (_, key, table, row, change) => {
    await changeOffline(key, table, row, change);
    let isGone = false;
    withCosts((c) => {
      if (isGone || !writtenTo(table).includes(c.table) || c.action === "select") return;
      isGone = true;
      somebodyDeletes(table);
    });
    await backOnline();
    expect([db.rows(table), store.getState()[key]]).toEqual([[], []]);
  });

  it.each(CHANGES)("%s changed offline, and still there: the change gets there, and nothing else of its kind changes", async (_, key, table, row, change) => {
    await changeOffline(key, table, row, change);
    const { doneBy: _who, doneAt: _when, ...mine } = store.getState()[key][0] as object & { doneBy?: string; doneAt?: number }; // the database writes who and when itself
    void [_who, _when];
    const neighbour = { ...db.rows(table)[0], id: HIS_VERSION };
    db.rows(table).push({ ...neighbour });
    await backOnline();
    expect(store.getState()[key].find((x) => x.id === X)).toEqual(mine);
    expect(db.rows(table).filter((r) => r.id !== X)).toEqual([neighbour]);
  });

  it("a change the database refuses for what it says isn't sent once more another way", async () => {
    db.tables.notes = [{ id: X, space_id: S, body: "Passports", created_at: "2026-12-10T10:00:00Z" }];
    await boot(linked({ tasks: [] }));
    db.hook = (c) => (c.table === "notes" && c.action !== "select" ? { error: { code: "23514", message: "Too long" }, status: 400 } : undefined);
    store.actions.editNote(X, "Passports are in the drawer");
    await sync.syncNow();
    expect(db.calls.filter((c) => c.table === "notes" && c.action !== "select").map((c) => c.action)).toEqual(["update"]);
    expect(status()).toMatchObject({ phase: "error", error: "Too long" });
  });

  it("a change this account may not make is refused aloud, and the shared version comes back", async () => {
    db.tables.notes = [{ id: X, space_id: S, body: "Passports", created_at: "2026-12-10T10:00:00Z" }];
    await boot(linked({ tasks: [] }));
    // the database changes nothing, and says why only when it is asked to write the whole row
    db.hook = (c) => (c.table !== "notes" ? undefined : c.action === "update" ? { data: [] } : c.action === "upsert" ? { error: { code: "42501", message: "Not yours to change" }, status: 403 } : undefined);
    store.actions.editNote(X, "Passports are in the drawer");
    await sync.syncNow();
    expect(status()).toMatchObject({ phase: "error", error: "Not yours to change", pending: 0 });
    expect(store.getState().notes.map((x) => x.text)).toEqual(["Passports"]);
  });

  it("a vote waits when the answers of its poll can't be reached", async () => {
    db.tables.polls = [{ id: X, space_id: S, question: "Pizza?", created_at: "2026-12-10T10:00:00Z" }];
    db.tables.poll_options = [{ id: "o1", poll_id: X, space_id: S, label: "Fri", position: 0 }, { id: "o2", poll_id: X, space_id: S, label: "Sat", position: 1 }];
    await boot(linked({ tasks: [] }));
    db.hook = (c) => (c.table === "poll_options" ? { error: { message: "TypeError: Failed to fetch" }, status: 0 } : undefined);
    store.actions.toggleVote(X, "o1");
    await sync.syncNow();
    expect([outbox().map((o) => o.id), db.rows("poll_votes")]).toEqual([[X], []]);
    db.hook = null;
    await backOnline();
    expect(db.rows("poll_votes")).toMatchObject([{ option_id: "o1", member_id: MY }]);
  });

  it("a correction waits when nobody answers whether the old cost is still there", async () => {
    db.tables.expenses = [dinner()];
    await boot(linked());
    withCosts((c) => (c.table === "expenses" && c.action === "select" && c.filters.some(([, col]) => col === "id") ? { error: { message: "TypeError: Failed to fetch" }, status: 0 } : undefined));
    store.actions.replaceExpense(X, cost({ title: "Dinner", totalMinor: 5_500 }));
    await sync.syncNow();
    expect([outbox().length, store.getState().expenses.map((x) => x.totalMinor)]).toEqual([2, [5_500]]);
    withCosts();
    await backOnline();
    expect(db.rows("expenses").map((x) => x.total_minor)).toEqual([5_500]);
  });

  /* ---- somebody a space has no seat for (WCW-245) ---- */

  const seat = (n: number) => `00000000-0000-4000-8000-0000000000f${n}`;
  const inHome = (id: string) => db.rows("space_members").some((m) => m.id === id);
  const FULL = "This space is full: it holds up to 4 people on Free. Pro makes room for 8.";
  /** The database counts everybody in the space and every open invite, and takes nothing that names somebody it doesn't have. */
  const withSeats = (open: { invites: number }, cap = 4) => withCosts((c) => {
    const nobody = { error: { code: "23503", message: `insert or update on table "${c.table}" violates foreign key constraint` }, status: 409 };
    const row = c.payload as Row;
    if (c.table === "space_members" && c.action === "insert" && db.rows("space_members").length + open.invites >= cap) return { error: { code: "P0001", message: FULL }, status: 400 };
    if (c.table === "save_expense" && [row.p_paid_by, ...(row.p_shares as Row[]).map((x) => x.member_id)].some((id) => !inHome(id as string))) return nobody;
    if (["event_responses", "poll_votes"].includes(c.table) && c.action === "upsert" && (row as unknown as Row[]).some((x) => !inHome(x.member_id as string))) return nobody;
    if (c.table === "tasks" && row?.assignee_id && !inHome(row.assignee_id as string)) return nobody;
  });
  /** A shared space of mine with nobody else in it yet, and this many invites that nobody has opened. */
  async function bootWithInvites(invites: number, cap = 4) {
    db.tables.spaces = [{ ...db.tables.spaces[0], kind: "couple" }];
    await boot(linked({ spaces: [{ ...space, kind: "couple" }], tasks: [] }));
    const open = { invites };
    withSeats(open, cap);
    return open;
  }
  /** What the cost form does when somebody is typed into it: everybody in the space, and the cost between all of them. */
  function splitWith(title: string, ...names: string[]) {
    const ids = names.map((name) => store.actions.addMember(S, name)!);
    return { ids, id: store.actions.addExpense(cost({ title, totalMinor: 1_200 * (ids.length + 1), shares: ["me", ...ids].map((memberId) => ({ memberId, amountMinor: 1_200 })) })) };
  }
  const here = () => { const s = store.getState(); return { people: s.spaces[0].members.map((m) => m.name), costs: s.expenses.map((e) => e.title) }; };
  const there = () => ({ people: db.rows("space_members").map((m) => m.display_name), costs: db.rows("expenses").map((e) => e.title) });

  it("a bill split with somebody there is no seat for stays on this device, and so does that person", async () => {
    await bootWithInvites(3);
    const { ids: [petra], id } = splitWith("Dinner", "Petra");
    await vi.advanceTimersByTimeAsync(1000);
    expect(here()).toEqual({ people: ["Alex", "Petra"], costs: ["Dinner"] });
    expect(there()).toEqual({ people: ["Alex"], costs: [] });
    expect([outbox(), heldOps()]).toMatchObject([[], [{ kind: "member", id: petra }, { kind: "expense", id }]]);
    db.calls = [];
    await vi.advanceTimersByTimeAsync(3 * 60_000); // the minutes go by
    expect(here()).toEqual({ people: ["Alex", "Petra"], costs: ["Dinner"] });
    expect(db.calls.filter((c) => c.action !== "select")).toEqual([]); // and nobody is bothered with it
    await sync.syncNow();
    expect(here()).toEqual({ people: ["Alex", "Petra"], costs: ["Dinner"] });
  });

  it("both go up by themselves once there is a seat", async () => {
    const open = await bootWithInvites(3);
    const { ids: [petra] } = splitWith("Dinner", "Petra");
    await vi.advanceTimersByTimeAsync(1000);
    open.invites = 0; // they ran out
    expect(await backOnline()).toMatchObject({ phase: "synced", error: undefined });
    expect(there()).toEqual({ people: ["Alex", "Petra"], costs: ["Dinner"] });
    expect(db.rows("expense_shares").map((x) => x.member_id)).toEqual([MY, petra]);
    expect(store.getState().spaces[0].members[1]).toEqual({ id: petra, name: "Petra" });
  });

  it("whoever there is a seat for goes up at once, only the bill waits for the last one", async () => {
    const open = await bootWithInvites(1);
    splitWith("Dinner", "Petra", "Tom", "Eva");
    await vi.advanceTimersByTimeAsync(1000);
    expect(there()).toEqual({ people: ["Alex", "Petra", "Tom"], costs: [] });
    expect(here()).toEqual({ people: ["Alex", "Petra", "Tom", "Eva"], costs: ["Dinner"] });
    open.invites = 0;
    await backOnline();
    expect(there()).toEqual({ people: ["Alex", "Petra", "Tom", "Eva"], costs: ["Dinner"] });
  });

  it("removing somebody makes room at once", async () => {
    await bootWithInvites(1);
    const tom = store.actions.addMember(S, "Tom")!;
    store.actions.addMember(S, "Kai");
    await vi.advanceTimersByTimeAsync(1000);
    splitWith("Dinner", "Eva");
    await vi.advanceTimersByTimeAsync(1000);
    expect(there()).toEqual({ people: ["Alex", "Tom", "Kai"], costs: [] });
    store.actions.removeMember(S, tom);
    await vi.advanceTimersByTimeAsync(1000);
    expect(there()).toEqual({ people: ["Alex", "Kai", "Eva"], costs: ["Dinner"] });
    expect([outbox(), heldOps()]).toEqual([[], []]);
  });

  /** The minutes go by with the app open: it downloads by itself. */
  const minutes = (n: number) => vi.advanceTimersByTimeAsync(n * 60_000);
  const asked = () => db.calls.filter((c) => c.table === "space_members" && c.action === "insert").length;
  const guest = (n: number) => ({ id: seat(n), space_id: S, user_id: null, display_name: `Guest ${n}`, role: "member" });

  it("removing somebody on another phone makes room too: both go up with the next download (WCW-267)", async () => {
    await bootWithInvites(0);
    db.rows("space_members").push(...[1, 2, 3].map(guest));
    await minutes(1);
    splitWith("Dinner", "Eva");
    await minutes(1);
    expect([there().costs, heldOps().length]).toEqual([[], 2]);
    db.tables.space_members = db.rows("space_members").filter((m) => m.id !== seat(2));
    await minutes(0.1);
    expect(there()).toEqual({ people: ["Alex", "Guest 1", "Guest 3", "Eva"], costs: ["Dinner"] });
    expect([outbox(), heldOps(), status().phase]).toEqual([[], [], "synced"]);
  });

  it("somebody gone and still no room: it asks once, and not again while the minutes go by (WCW-267)", async () => {
    const open = await bootWithInvites(0);
    db.rows("space_members").push(...[1, 2, 3].map(guest));
    await minutes(1);
    splitWith("Dinner", "Eva");
    await minutes(1);
    db.calls = [];
    await minutes(3);
    expect(asked()).toBe(0);
    open.invites = 1; // a link for somebody else holds the place
    db.tables.space_members = db.rows("space_members").filter((m) => m.id !== seat(2));
    await minutes(5);
    expect(asked()).toBe(1);
    db.rows("space_members").push(guest(4)); // somebody comes, and somebody goes, in one download
    open.invites = 0;
    await minutes(2);
    db.tables.space_members = [...db.rows("space_members").filter((m) => m.id !== seat(1)), guest(5)];
    await minutes(5);
    expect([asked(), heldOps().length, here().costs]).toEqual([1, 2, ["Dinner"]]);
  });

  it("somebody gone from another space says nothing about this one (WCW-267)", async () => {
    await bootWithInvites(3);
    const CREW = "00000000-0000-0000-0000-0000000000c9";
    db.rows("spaces").push({ id: CREW, name: "Crew", kind: "friends", owner_id: U, created_at: "2026-12-01T10:00:00Z" });
    db.rows("space_members").push({ ...guest(8), space_id: CREW, user_id: U }, { ...guest(9), space_id: CREW });
    await minutes(1);
    splitWith("Dinner", "Petra");
    await minutes(1);
    db.calls = [];
    db.tables.space_members = db.rows("space_members").filter((m) => m.id !== seat(9));
    await minutes(3);
    expect(asked()).toBe(0);
  });

  it("the bigger of my two spaces is deleted on another phone, so this one may hold four: who waits for a seat goes up (WCW-267)", async () => {
    await bootWithInvites(0);
    const CREW = "00000000-0000-0000-0000-0000000000c9";
    db.rows("spaces").push({ id: CREW, name: "Crew", kind: "friends", owner_id: U, created_at: "2026-12-01T10:00:00Z" });
    await minutes(1);
    const crew = () => db.rows("space_members").filter((m) => m.space_id === CREW).length, home = () => db.rows("space_members").filter((m) => m.space_id === S).length;
    const others = db.hook!;
    db.hook = (c) => {
      if (c.table === "space_members" && c.action === "insert") return home() >= (crew() > 2 ? 2 : 4) ? { error: { code: "P0001", message: FULL }, status: 400 } : undefined;
      return others(c);
    };
    db.rows("space_members").push({ ...guest(8), space_id: CREW, user_id: U, role: "owner" }, { ...guest(9), space_id: CREW }, { ...guest(7), space_id: CREW }, guest(1));
    splitWith("Dinner", "Petra");
    await minutes(1);
    expect([there().costs, heldOps().length]).toEqual([[], 2]);
    db.tables.space_members = db.rows("space_members").filter((m) => m.space_id !== CREW);
    db.tables.spaces = db.rows("spaces").filter((x) => x.id !== CREW);
    await minutes(5);
    expect([there().costs, heldOps().length]).toEqual([["Dinner"], 0]);
  });

  it("the one who was invited joins and takes the last seat: the bill moves over to them, and the typed name can go", async () => {
    const open = await bootWithInvites(1, 2);
    const { ids: [typed], id } = splitWith("Dinner", "Petra");
    await vi.advanceTimersByTimeAsync(1000);
    db.rows("space_members").push({ id: seat(1), space_id: S, user_id: "00000000-0000-0000-0000-0000000000b2", display_name: "Petra", role: "member" });
    open.invites = 0;
    await sync.syncNow();
    expect(here()).toEqual({ people: ["Alex", "Petra", "Petra"], costs: ["Dinner"] });
    expect(there().costs).toEqual([]);
    expect(store.memberRemovalBlock(store.getState(), S, typed)).toMatch(/still owes/);
    store.actions.replaceExpense(id, cost({ title: "Dinner", totalMinor: 2_400, shares: ["me", seat(1)].map((memberId) => ({ memberId, amountMinor: 1_200 })) }));
    store.actions.removeMember(S, typed);
    expect(await backOnline()).toMatchObject({ phase: "synced", error: undefined });
    expect(there()).toEqual({ people: ["Alex", "Petra"], costs: ["Dinner"] });
    expect(db.rows("expense_shares").map((x) => x.member_id)).toEqual([MY, seat(1)]);
    expect(here()).toEqual({ people: ["Alex", "Petra"], costs: ["Dinner"] });
  });

  it("says who and what is on this device only, and why", async () => {
    const open = await bootWithInvites(3);
    const { ids: [petra], id } = splitWith("Dinner", "Petra");
    await vi.advanceTimersByTimeAsync(1000);
    expect(status()).toMatchObject({ phase: "error", held: 2, onlyHere: [petra, id], error: "Only on this device: Petra, Dinner. Home is full: an unused invite link counts as a person for 7 days" });
    expect(sync.isUpToDate(status())).toBe(true); // it has everything the account has
    for (const n of [1, 2, 3]) db.rows("space_members").push({ id: seat(n), space_id: S, user_id: null, display_name: `Guest ${n}`, role: "member" });
    open.invites = 0;
    splitWith("Pizza", "Tom");
    splitWith("Tea");
    await sync.syncNow();
    expect(status().error).toBe("Only on this device: Petra, Tom, Dinner and 1 more. Home is full");
  });

  it("also while they get another try without a connection: a new cost would take them in otherwise", async () => {
    const open = await bootWithInvites(3);
    const { ids: [petra], id } = splitWith("Dinner", "Petra");
    await vi.advanceTimersByTimeAsync(1000);
    const answers = db.hook!;
    db.hook = () => ({ error: { message: "TypeError: Failed to fetch" }, status: 0 });
    await sync.syncNow();
    expect([outbox().map((o) => o.id), heldOps(), status().phase]).toEqual([[petra, id], [], "offline"]);
    expect(status().onlyHere).toEqual([petra, id]);
    expect(sync.noSeatText(S)).toBe("Home is full: an unused invite link counts as a person for 7 days");
    store.actions.sortExpense(id, "other"); // a change to one of them makes it no less so
    expect(status().onlyHere.sort()).toEqual([petra, id].sort());
    db.hook = answers;
    open.invites = 0;
    await backOnline();
    expect(status().onlyHere).toEqual([]);
    expect(there()).toEqual({ people: ["Alex", "Petra"], costs: ["Dinner"] });
  });

  it("inviting somebody there is no seat for says so, instead of asking to wait", async () => {
    await bootWithInvites(3);
    const { ids: [petra] } = splitWith("Dinner", "Petra");
    await vi.advanceTimersByTimeAsync(1000);
    await expect(sync.createInviteLink(S, petra)).rejects.toThrow("Home is full: an unused invite link counts as a person for 7 days.");
    expect(db.calls.some((c) => c.table === "create_invitation")).toBe(false);
    // one for somebody new is the server's to answer, as ever
    const seats = db.hook!;
    db.hook = (c) => (c.table === "create_invitation" ? { data: "token" } : seats(c));
    expect(await sync.createInviteLink(S)).toMatch(/token$/);
  });

  it("Undo takes a bill back that never left this device, and nothing waits any more", async () => {
    await bootWithInvites(3);
    const { ids: [petra], id } = splitWith("Dinner", "Petra");
    await vi.advanceTimersByTimeAsync(1000);
    store.actions.deleteExpense(id);
    store.actions.removeMember(S, petra);
    expect(await backOnline()).toMatchObject({ phase: "synced", error: undefined });
    expect([here(), there()]).toEqual([{ people: ["Alex"], costs: [] }, { people: ["Alex"], costs: [] }]);
  });

  it("a bill everybody has, corrected to include somebody there is no seat for: the others keep the one they have", async () => {
    db.tables.expenses = [dinner({ paid_by: MY })];
    await bootWithInvites(3);
    const eva = store.actions.addMember(S, "Eva")!;
    store.actions.replaceExpense(X, cost({ title: "Dinner for two", shares: [{ memberId: "me", amountMinor: 1_250 }, { memberId: eva, amountMinor: 1_250 }] }));
    await vi.advanceTimersByTimeAsync(1000);
    await sync.syncNow();
    expect([here().costs, there().costs]).toEqual([["Dinner for two"], ["Dinner"]]);
  });

  it("turns pass by somebody who waits for a seat: every tick goes up, and once they are in it is their turn too", async () => {
    const open = await bootWithInvites(3);
    const { ids: [petra] } = splitWith("Dinner", "Petra");
    await vi.advanceTimersByTimeAsync(1000);
    const bins = store.actions.addTask(S, "Bins", "2026-12-15", "me", { every: "week", interval: 1, rotate: ["me", petra] });
    await vi.advanceTimersByTimeAsync(1000);
    for (const due of ["2026-12-22", "2026-12-29"]) {
      store.actions.finishTask(bins);
      await vi.advanceTimersByTimeAsync(1000);
      expect(db.rows("tasks")).toMatchObject([{ title: "Bins", due_on: due, assignee_id: MY }]);
      expect(store.getState().tasks).toMatchObject([{ title: "Bins", due, assignee: "me" }]);
      expect(status().error).toMatch(/^Only on this device: Petra, Dinner\. /);
    }
    expect(store.getState().activity.filter((x) => x.action === "done")).toHaveLength(2);
    open.invites = 0;
    await backOnline();
    store.actions.finishTask(bins);
    await vi.advanceTimersByTimeAsync(1000);
    expect(db.rows("tasks")).toMatchObject([{ due_on: "2027-01-05", assignee_id: petra }]);
  });

  it("a to-do the others have, given to somebody who turns out to have no seat: all but the name goes up", async () => {
    db.tables.tasks = [{ id: T1, space_id: S, title: "Bins", due_on: null, assignee_id: null, done: false, created_at: "2026-12-01T10:00:00Z" }];
    await bootWithInvites(3);
    const petra = store.actions.addMember(S, "Petra")!;
    store.actions.editTask(T1, { title: "Bins and glass", due: "2026-12-18", assignee: petra });
    await vi.advanceTimersByTimeAsync(1000);
    expect(db.rows("tasks")).toMatchObject([{ title: "Bins and glass", due_on: "2026-12-18", assignee_id: null }]);
    expect(store.getState().tasks).toMatchObject([{ title: "Bins and glass", due: "2026-12-18" }]);
    expect(store.getState().tasks[0].assignee).toBeUndefined();
    expect([outbox(), heldOps(), status().error]).toMatchObject([[], [{ kind: "member", id: petra }], expect.stringMatching(/^Only on this device: Petra\. /)]);
  });

  it("a to-do for somebody who waited and was taken out again goes up for anyone", async () => {
    await bootWithInvites(3);
    const petra = store.actions.addMember(S, "Petra")!;
    store.actions.addTask(S, "Water plants", undefined, petra);
    await vi.advanceTimersByTimeAsync(1000);
    expect(db.rows("tasks")).toEqual([]);
    store.actions.removeMember(S, petra);
    await vi.advanceTimersByTimeAsync(1000);
    expect(db.rows("tasks")).toMatchObject([{ title: "Water plants", assignee_id: null }]);
    expect(store.getState().tasks.map((t) => [t.title, t.assignee])).toEqual([["Water plants", undefined]]);
    expect([outbox(), heldOps(), status().phase]).toEqual([[], [], "synced"]);
  });

  it("a payment, a to-do and free times of somebody there is no seat for wait with them", async () => {
    const open = await bootWithInvites(3);
    const eva = store.actions.addMember(S, "Eva")!;
    store.actions.addSettlement({ spaceId: S, from: eva, to: "me", currency: "EUR", amountMinor: 500, date: "2026-12-14" });
    store.actions.addTask(S, "Bins", undefined, eva);
    db.hook = ((before) => (c: Call) => (["settlements", "availability"].includes(c.table) && c.action === "upsert" && !inHome(eva) ? { error: { code: "23503", message: "violates foreign key constraint" }, status: 409 } : before!(c)))(db.hook);
    store.actions.addAvailability({ spaceId: S, memberId: eva, start: at, end: at + 3_600_000, status: "free" });
    await vi.advanceTimersByTimeAsync(1000);
    const kept = () => { const s = store.getState(); return [s.settlements.length, s.tasks.length, s.availability.length]; };
    expect([kept(), db.rows("settlements"), db.rows("tasks"), db.rows("availability")]).toEqual([[1, 1, 1], [], [], []]);
    open.invites = 0;
    await backOnline();
    expect([kept(), db.rows("settlements").length, db.rows("tasks").length, db.rows("availability").length]).toEqual([[1, 1, 1], 1, 1, 1]);
  });

  it("my own answer to a plan and my vote still get there while somebody waits for a seat", async () => {
    await bootWithInvites(3);
    store.actions.addMember(S, "Eva");
    await vi.advanceTimersByTimeAsync(1000);
    const plan = store.actions.addEvent({ spaceId: S, title: "Cinema", start: at, end: at + 3_600_000, allDay: false });
    const poll = store.actions.addPoll(S, "Which day?", [{ label: "Sat" }, { label: "Sun" }]);
    store.actions.answerEvent(plan, "going");
    store.actions.toggleVote(poll, store.getState().polls[0].options[0].id);
    await vi.advanceTimersByTimeAsync(1000);
    expect(status().error).not.toMatch(/foreign key/);
    expect([db.rows("event_responses").map((x) => x.member_id), db.rows("poll_votes").map((x) => x.member_id)]).toEqual([[MY], [MY]]);
    db.rows("events")[0].title = "Theatre"; // what somebody else changes still arrives
    await sync.syncNow();
    const s = store.getState();
    expect([s.events[0].title, s.events[0].rsvp, s.polls[0].options[0].votes]).toEqual(["Theatre", { me: "going" }, ["me"]]);
  });

  it("a bill that names somebody removed on another phone meanwhile isn't lost either", async () => {
    db.tables.spaces = [{ ...db.tables.spaces[0], kind: "couple" }];
    db.rows("space_members").push({ id: JAMIE, space_id: S, user_id: null, display_name: "Jamie", role: "member" });
    await boot(linked({ tasks: [] }));
    withSeats({ invites: 0 });
    online(false);
    store.actions.addExpense(cost({ title: "Dinner", totalMinor: 2_400, shares: ["me", JAMIE].map((memberId) => ({ memberId, amountMinor: 1_200 })) }));
    db.tables.space_members = db.rows("space_members").filter((m) => m.id !== JAMIE);
    online(true);
    await sync.syncNow();
    expect([here().costs, there().costs, outbox(), heldOps().length]).toEqual([["Dinner"], [], [], 1]);
  });

  it("what waits in a space that is gone goes with the space", async () => {
    db.rows("spaces").push(shared);
    db.rows("space_members").push(inShared);
    await boot(linked({ tasks: [] }));
    withCosts((c) => (c.table === "space_members" && c.action === "insert" ? { error: { code: "P0001", message: FULL }, status: 400 } : c.table === "save_expense" ? { error: { code: "23503", message: "violates foreign key constraint" }, status: 409 } : undefined));
    const eva = store.actions.addMember(FLAT, "Eva")!;
    store.actions.addExpense(cost({ spaceId: FLAT, shares: [{ memberId: eva, amountMinor: 2_500 }] }));
    await vi.advanceTimersByTimeAsync(1000);
    expect(heldOps()).toHaveLength(2);
    db.tables.spaces = db.rows("spaces").filter((x) => x.id !== FLAT);
    db.tables.space_members = db.rows("space_members").filter((x) => x.space_id !== FLAT);
    await vi.advanceTimersByTimeAsync(60_000);
    expect([names(), store.getState().expenses, heldOps(), outbox()]).toEqual([["Home"], [], [], []]);
    expect(status()).toMatchObject({ phase: "synced", held: 0 });
  });

  it("what was made and changed without a connection goes up as it is now", async () => {
    await bootThenOffline();
    const id = store.actions.addTask(S, "Bins");
    store.actions.toggleTask(id);
    await backOnline();
    expect(db.rows("tasks")).toMatchObject([{ id, title: "Bins", done: true }]);
  });

  it("Undo brings back what was deleted here, also when that had gone up already", async () => {
    db.tables.tasks = [{ id: X, space_id: S, title: "Bins", done: false, created_at: "2026-12-10T10:00:00Z" }];
    await boot(linked({ tasks: [] }));
    const task = store.getState().tasks[0];
    store.actions.deleteTask(X);
    await sync.syncNow();
    expect(db.rows("tasks")).toEqual([]);
    store.actions.restore("tasks", task);
    store.actions.toggleTask(X); // before it went up again
    await sync.syncNow();
    expect(db.rows("tasks")).toMatchObject([{ id: X, title: "Bins", done: true }]);
  });

  it("a plan made from a poll that somebody deleted meanwhile is still made", async () => {
    const start = Date.parse("2026-12-19T18:00:00Z");
    await boot(linked());
    const pollId = store.actions.addPoll(S, "Dinner?", [{ label: "Fri", start, end: start + 3_600_000 }, { label: "Sat" }]);
    await sync.syncNow();
    online(false);
    store.actions.confirmPoll(pollId, store.getState().polls[0].options[0].id);
    somebodyDeletes("polls", pollId);
    await backOnline();
    expect(db.rows("polls")).toEqual([]);
    expect(db.rows("events")).toMatchObject([{ title: "Dinner", from_poll_id: null }]);
    expect(store.getState().events.map((e) => e.title)).toEqual(["Dinner"]);
  });

  it("a plan keeps the poll it was made from when its upload gets lost once", async () => {
    const start = Date.parse("2026-12-19T18:00:00Z");
    await boot(linked());
    const pollId = store.actions.addPoll(S, "Dinner?", [{ label: "Fri", start, end: start + 3_600_000 }, { label: "Sat" }]);
    let tries = 0;
    db.hook = (c) => (c.table === "events" && c.action === "upsert" && ++tries === 1 ? { error: { message: "TypeError: Failed to fetch" }, status: 0 } : undefined);
    store.actions.confirmPoll(pollId, store.getState().polls[0].options[0].id);
    await sync.syncNow();
    expect(db.rows("events")).toEqual([]);
    await backOnline();
    expect(db.rows("events")).toMatchObject([{ title: "Dinner", from_poll_id: pollId }]);
  });

  it.each([["", false], [", its category picked before and after that", true]])("a cost corrected offline%s, while somebody deletes it: it doesn't come back as the corrected one", async (_, sorts) => {
    db.tables.expenses = [dinner()];
    await bootThenOffline();
    if (sorts) store.actions.sortExpense(X, "eating");
    const corrected = store.actions.replaceExpense(X, cost({ title: "Dinner", totalMinor: 5_500 }))!;
    if (sorts) store.actions.sortExpense(corrected, "groceries");
    somebodyDeletes("expenses");
    await backOnline();
    expect([db.rows("expenses"), store.getState().expenses]).toEqual([[], []]);
  });

  it("nor when the phone slept over the answer whether the old one is still there", async () => {
    db.tables.expenses = [dinner()];
    await bootThenOffline();
    store.actions.replaceExpense(X, cost({ title: "Dinner", totalMinor: 5_500 }));
    db.wait = (c) => {
      if (c.table !== "expenses" || c.action !== "select" || !c.filters.some(([, col]) => col === "id")) return;
      db.wait = null;
      vi.setSystemTime(Date.now() + 60 * 60_000);
      somebodyDeletes("expenses");
    };
    await backOnline();
    expect([db.rows("expenses"), store.getState().expenses]).toEqual([[], []]);
  });

  it("two people correct the same cost: it counts once", async () => {
    db.tables.expenses = [dinner()];
    await bootThenOffline();
    store.actions.replaceExpense(X, cost({ title: "Dinner", totalMinor: 5_500 }));
    db.tables.expenses = [dinner({ id: HIS_VERSION, total_minor: 5_600 })];
    await backOnline();
    expect(db.rows("expenses").map((x) => x.total_minor)).toEqual([5_600]);
    expect(store.getState().expenses.map((x) => x.totalMinor)).toEqual([5_600]);
  });

  it("a cost corrected more than once before it goes up is there once, as it is now", async () => {
    db.tables.expenses = [dinner()];
    await bootThenOffline();
    const second = store.actions.replaceExpense(X, cost({ title: "Dinner", totalMinor: 5_500 }))!;
    store.actions.sortExpense(second, "eating");
    store.actions.replaceExpense(second, cost({ title: "Dinner", totalMinor: 5_700 }));
    await backOnline();
    expect(db.rows("expenses").map((x) => x.total_minor)).toEqual([5_700]);
  });

  it("the same for a cost that never went up before", async () => {
    await bootThenOffline();
    const first = store.actions.addExpense(cost({ title: "Dinner", totalMinor: 5_000 }));
    store.actions.replaceExpense(first, cost({ title: "Dinner", totalMinor: 5_500 }));
    await backOnline();
    expect(db.rows("expenses").map((x) => x.total_minor)).toEqual([5_500]);
  });

  it("a correction taken back leaves the cost as it was, and gone if somebody deleted it", async () => {
    db.tables.expenses = [dinner()];
    await bootThenOffline();
    const before = store.getState().expenses[0];
    const second = store.actions.replaceExpense(X, cost({ title: "Dinner", totalMinor: 5_500 }))!;
    store.actions.replaceExpense(second, before);
    await backOnline();
    expect(db.rows("expenses").map((x) => x.id)).toEqual([X]);
    online(false);
    const third = store.actions.replaceExpense(X, cost({ title: "Dinner", totalMinor: 5_500 }))!;
    store.actions.replaceExpense(third, before);
    somebodyDeletes("expenses");
    await backOnline();
    expect(db.rows("expenses")).toEqual([]);
  });

  it("a correction the server refuses takes nothing away: the cost stays as it was", async () => {
    db.tables.expenses = [dinner()];
    db.tables.expense_shares = [{ space_id: S, expense_id: X, member_id: MY, amount_minor: 5_000 }];
    await boot(linked());
    withCosts((c) => (c.table === "save_expense" ? { error: { code: "42501", message: 'new row violates row-level security policy "archived spaces: no new content" for table "expenses"' }, status: 403 } : undefined));
    store.actions.replaceExpense(X, cost({ title: "Dinner", totalMinor: 5_500 }));
    await sync.syncNow();
    expect(outbox()).toEqual([]);
    expect(db.rows("expenses").map((x) => x.total_minor)).toEqual([5_000]);
    expect(store.getState().expenses.map((x) => x.totalMinor)).toEqual([5_000]);
  });

  it("a correction the server refuses leaves another window's change to the old cost alone", async () => {
    db.tables.expenses = [dinner()];
    withCosts((c) => (c.table === "save_expense" ? { error: { code: "42501", message: "No" }, status: 403 } : undefined));
    const both = [{ ...cost({ title: "Dinner", totalMinor: 5_500 }), id: HIS_VERSION }, { ...cost({ title: "Dinner", totalMinor: 5_000, category: "eating" }), id: X }];
    await boot(linked({ expenses: both }), [{ kind: "expense", id: HIS_VERSION, op: "put", corrects: X }, { kind: "expense", id: X, op: "put", edit: true, sorted: true }]);
    expect(db.rows("expenses")).toMatchObject([{ id: X, category: "eating" }]);
    expect(outbox()).toEqual([]);
  });

  it("a correction the server can't take for now leaves the old cost in the account, and both steps follow later", async () => {
    db.tables.expenses = [dinner()];
    await boot(linked());
    withCosts((c) => (c.table === "save_expense" ? { error: { code: "XX000", message: "internal error" }, status: 400 } : undefined));
    store.actions.replaceExpense(X, cost({ title: "Dinner", totalMinor: 5_500 }));
    for (let i = 0; i < sync.UNKNOWN_CAP; i++) {
      vi.setSystemTime(Date.now() + 10 * 60_000);
      await sync.syncNow();
    }
    expect([outbox().length, heldOps().length]).toEqual([0, 2]);
    expect(db.rows("expenses").map((x) => x.total_minor)).toEqual([5_000]);
    expect(store.getState().expenses.map((x) => x.totalMinor)).toEqual([5_500]);
    withCosts();
    await backOnline();
    expect(db.rows("expenses").map((x) => x.total_minor)).toEqual([5_500]);
  });

  it("a correction that is held back takes the old cost along when it is changed again", async () => {
    db.tables.expenses = [dinner()];
    await boot(linked());
    withCosts((c) => (c.table === "save_expense" ? { error: { code: "XX000", message: "internal error" }, status: 400 } : undefined));
    const corrected = store.actions.replaceExpense(X, cost({ title: "Dinner", totalMinor: 5_500 }))!;
    for (let i = 0; i < sync.UNKNOWN_CAP; i++) {
      vi.setSystemTime(Date.now() + 10 * 60_000);
      await sync.syncNow();
    }
    expect(heldOps()).toHaveLength(2);
    withCosts();
    store.actions.sortExpense(corrected, "eating");
    await vi.waitFor(() => expect([outbox(), heldOps()]).toEqual([[], []])); // on its own, nobody pressed Sync now
    expect(db.rows("expenses")).toMatchObject([{ id: corrected, total_minor: 5_500, category: "eating" }]);
  });

  it("names its spaces in every read, so the database only looks at this account's rows (WCW-094)", async () => {
    await boot(linked());
    const reads = db.calls.filter((c) => c.action === "select");
    // my spaces first, by my own account id
    expect(reads.find((c) => c.table === "space_members")?.filters).toEqual([["in", "user_id", [U]]]);
    const pulled = ["events", "availability", "tasks", "shopping_items", "notes", "polls", "poll_options", "poll_votes", "expenses", "expense_shares", "settlements", "event_responses", "space_budgets"];
    for (const table of pulled) {
      const call = reads.find((c) => c.table === table);
      expect(call, table).toBeTruthy();
      expect(call!.filters, table).toContainEqual(["in", "space_id", [S]]);
    }
    expect(reads.find((c) => c.table === "spaces")?.filters).toContainEqual(["in", "id", [S]]);
    // no read of a shared table goes out without a filter
    expect(reads.filter((c) => c.table !== "profiles").every((c) => c.filters.length > 0)).toBe(true);
  });

  it("asks for nothing more when the account is in no space (WCW-094)", async () => {
    db.tables.spaces = [];
    db.tables.space_members = [];
    await boot(withData({ cloud: { userId: U, me: {} } }));
    expect(db.calls.filter((c) => c.action === "select").map((c) => c.table).sort()).toEqual(["profiles", "space_members"]);
    expect(store.getState().spaces).toEqual([]);
  });

  it("asks in batches when the account is in very many spaces (WCW-094)", async () => {
    const many = Array.from({ length: 95 }, (_, i) => `00000000-0000-0000-0000-${String(i).padStart(12, "0")}`);
    db.tables.spaces = many.map((id) => ({ id, name: "Group", kind: "friends", owner_id: U, created_at: "2026-12-01T10:00:00Z" }));
    db.tables.space_members = many.map((id, i) => ({ id: `m${i}`, space_id: id, user_id: U, display_name: "Alex", role: "owner" }));
    db.tables.notes = many.map((id, i) => ({ id: `n${i}`, space_id: id, body: "Hello" }));
    await boot(withData({ cloud: { userId: U, me: {} } }));
    const noteReads = db.calls.filter((c) => c.table === "notes" && c.action === "select");
    expect(noteReads.map((c) => (c.filters[0][2] as string[]).length)).toEqual([40, 40, 15]);
    expect(store.getState().spaces).toHaveLength(95);
    expect(store.getState().notes).toHaveLength(95);
  });

  it("leaves the device's copy alone when a pull brings nothing new (WCW-094)", async () => {
    db.tables.tasks = [{ id: T1, space_id: S, title: "Bins", due_on: null, assignee_id: null, done: false, created_at: "2026-12-01T10:00:00Z" }];
    await boot(linked());
    let writes = 0;
    const set = storage.set.bind(storage);
    storage.set = (k: string, v: string) => { if (k === "wcw-data-v1") writes++; return set(k, v); };
    const before = store.getState();
    await sync.syncNow(); // the same rows again
    await sync.syncNow();
    expect(writes).toBe(0);
    expect(store.getState()).toBe(before); // same object: nothing redraws
    db.rows("tasks")[0].title = "Bins and recycling"; // the partner renamed it
    await sync.syncNow();
    expect(writes).toBe(1);
    expect(store.getState().tasks[0].title).toBe("Bins and recycling");
  });

  it("still writes after a failed save, so the warning can clear (WCW-094)", async () => {
    await boot(linked());
    blocked.add("wcw-data-v1");
    store.actions.toggleTask(T1);
    expect(store.saveFailedNow()).toBe(true);
    blocked.clear();
    await sync.syncNow();
    await sync.syncNow();
    expect(store.saveFailedNow()).toBe(false);
  });

  it("the line about a tick is up before the tick itself: whoever reads the item then has the line too (WCW-261)", async () => {
    db.tables.tasks = [{ id: T1, space_id: S, title: "Bins", due_on: null, assignee_id: null, done: false }];
    await boot(linked());
    db.calls.length = 0;
    store.actions.toggleTask(T1);
    await vi.advanceTimersByTimeAsync(1000);
    const up = db.calls.filter((c) => c.action !== "select" && ["tasks", "list_activity"].includes(c.table)).map((c) => c.table);
    expect(up).toEqual(["list_activity", "tasks"]);
  });

  it("what was said about plans comes down for longer than the rest of the history, once each (WCW-261)", async () => {
    vi.stubEnv("NEXT_PUBLIC_TOGETHER_SCORE", "beta");
    const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
    const line = (n: number, list: string, action: string, days: number) => ({ id: `00000000-0000-0000-0000-0000000000a${n}`, space_id: S, list, item_id: N1, title: "Plan", action, member_id: MY, at: ago(days) });
    await boot(linked());
    db.tables.list_activity = [line(1, "plans", "kept", 100), line(2, "plans", "missed", 2), line(3, "tasks", "done", 2), line(4, "tasks", "done", 100)];
    await sync.syncNow();
    expect(store.getState().activity.map((a) => [a.action, a.id.slice(-1)]).sort()).toEqual([["done", "3"], ["kept", "1"], ["missed", "2"]]);
    vi.unstubAllEnvs();
  });

  it("an answer about a plan waits here until the account takes it, a line about a list doesn't (WCW-261)", async () => {
    vi.stubEnv("NEXT_PUBLIC_TOGETHER_SCORE", "beta");
    const E = "00000000-0000-0000-0000-0000000000e7", ago = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
    db.tables.events = [{ id: E, space_id: S, title: "Dinner", starts_at: ago(3), ends_at: ago(1), all_day: false, created_at: ago(90) }];
    db.tables.tasks = [{ id: T1, space_id: S, title: "Bins", due_on: null, assignee_id: null, done: false }];
    Object.assign(db.rows("spaces")[0], { kind: "couple" });
    await boot(linked());
    db.hook = (c) => (c.table === "list_activity" && c.action !== "select" ? { error: { code: "23514", message: "violates check constraint" }, status: 400 } : undefined);
    store.actions.toggleTask(T1);
    store.actions.sayPlan(E, "kept");
    await vi.advanceTimersByTimeAsync(3000);
    const waits = () => (JSON.parse(storage.get("wcw-outbox-held-v1") ?? "[]") as { kind: string }[]).map((o) => o.kind);
    expect(waits()).toEqual(["activity"]);
    db.hook = null;
    await sync.syncNow();
    await vi.advanceTimersByTimeAsync(3000);
    expect(db.rows("list_activity").map((r) => r.action)).toEqual(["kept"]);
    expect(waits()).toEqual([]);
    vi.unstubAllEnvs();
  });

  it("signed out: what this phone noted about my plans waits for me, and nobody else gets it (WCW-261)", async () => {
    await boot(linked());
    storage.set("wcw-kept", JSON.stringify({ [N1]: { a: "kept", day: "2026-12-10" } }));
    await sync.onSession(null);
    expect(storage.has("wcw-kept")).toBe(false);
    await sync.onSession({ user: { id: "00000000-0000-0000-0000-0000000000ee" } } as never);
    expect(storage.has("wcw-kept")).toBe(false);
    await sync.onSession(null);
    await sync.onSession(session);
    expect(JSON.parse(storage.get("wcw-kept")!)).toEqual({ [N1]: { a: "kept", day: "2026-12-10" } });
  });

  it("removes the realtime channel when sign-out races sign-in (fix 6)", async () => {
    storage.set("wcw-data-v1", JSON.stringify(linked()));
    store = await import("../store");
    sync = await import("./sync");
    const a = sync.onSession(session);
    const b = sync.onSession(null);
    await Promise.all([a, b]);
    expect(db.channels.length).toBe(db.removed.length);
  });
});

describe("who did what on groceries (WCW-103)", () => {
  it("maps who added, bought and changed an item to members, me as \"me\"", () => {
    const { data } = rowsToLocal(rows({
      shopping: [{ id: "i1", space_id: S, title: "Bread", qty: null, done: true, created_by: U, done_by: JAMIE, done_at: "2026-12-15T10:00:00Z", edited_by: MY, edited_at: "2026-12-15T09:00:00Z" }],
      activity: [
        { id: "a1", space_id: S, list: "shopping", item_id: "i1", title: "Bread", action: "bought", member_id: JAMIE, at: "2026-12-15T10:00:00Z" },
        { id: "a2", space_id: S, list: "notes", item_id: "t1", title: "Bins", action: "added", member_id: MY, at: "2026-12-15T10:00:00Z" },
        { id: "a4", space_id: S, list: "tasks", item_id: "t1", title: "Bins", action: "edited", was: "Bin", member_id: MY, at: "2026-12-15T10:00:00Z" },
        { id: "a3", space_id: S, list: "shopping", item_id: "i1", title: "Bread", action: "teleported", member_id: MY, at: "2026-12-15T10:00:00Z" },
      ],
    }), U);
    expect(data.shopping[0]).toMatchObject({ addedBy: "me", doneBy: JAMIE, doneAt: Date.parse("2026-12-15T10:00:00Z"), editedBy: "me" });
    // kinds this release doesn't know are left out, not shown wrongly
    expect(data.activity.map((x) => [x.id, x.by, x.was])).toEqual([["a1", JAMIE, undefined], ["a4", "me", "Bin"]]);
  });

  it("history lines go up, but leaving the device's window is not a delete", () => {
    const base = withData({ spaces: [{ id: S, name: "Home", kind: "household", owner: "me", createdAt: 0, members: [{ id: "me", name: "Alex" }] }] });
    const line = { id: "a1", spaceId: S, list: "shopping" as const, itemId: "i1", title: "Bread", action: "added" as const, by: "me", at: 1 };
    const next = { ...base, activity: [line] };
    expect(diffState(base, next)).toEqual([{ kind: "activity", id: "a1", op: "put" }]);
    expect(diffState(next, base)).toEqual([]);
    expect(remapSpace(next, S, "new").activity[0].spaceId).toBe("new");
  });
});

describe("who did what on to-dos (WCW-103)", () => {
  it("maps a chore's last turn and its last change, and sends only the times", () => {
    const { data } = rowsToLocal(rows({
      tasks: [{ id: "t1", space_id: S, title: "Bins", due_on: "2026-12-22", assignee_id: null, done: false, created_by: U, done_by: JAMIE, done_at: "2026-12-15T10:00:00Z", edited_by: MY, edited_at: "2026-12-14T10:00:00Z" }],
    }), U);
    expect(data.tasks[0]).toMatchObject({ by: "me", doneBy: JAMIE, editedBy: "me", editedAt: Date.parse("2026-12-14T10:00:00Z") });
    const row = taskRow({ ...data.tasks[0] }, { [S]: MY });
    expect(row).toMatchObject({ done_at: "2026-12-15T10:00:00.000Z", edited_at: "2026-12-14T10:00:00.000Z" });
    expect(row).not.toHaveProperty("done_by");
  });
});

/**
 * The app open twice on one device (WCW-233): each window has its own memory, both use the same storage.
 * What one of them has not sent yet must never be lost because the other one downloads.
 */
describe("two windows on one device (WCW-233)", () => {
  const session = { user: { id: U } } as never;
  const HOME = "00000000-0000-4000-8000-0000000000b1";
  interface Win { store: typeof import("../store"); sync: typeof import("./sync"); hears: Record<string, ((e: unknown) => void)[]> }
  let db: FakeDb;
  let storage: Map<string, string>;
  let windows: Win[];
  /** Runs once, right before the next save of this key lands: what another window does at that very moment. */
  let meanwhile: { key: string; act: () => void } | null;
  /** The same right after a save. */
  let afterwards: { key: string; when: (v: string) => boolean; act: () => void } | null;
  /** A window that looks after every single save, the moment it lands: windows run at the same time. */
  let witness: Win | null;

  /** What can't be saved now because the storage is full. */
  let full: string | null;

  const DATA = "wcw-data-v1", OUTBOX = "wcw-outbox-v1", HELD = "wcw-outbox-held-v1", DONE = "wcw-outbox-done-v1", AWAKE = "wcw-sync-awake";
  const outbox = () => JSON.parse(storage.get(OUTBOX) ?? "[]") as { kind: string; id: string; op: string }[];
  const waiting = () => outbox().filter((o) => o.kind === "shopping").length;
  const list = (w: Win) => w.store.getState().shopping.map((x) => x.title).sort();
  const stored = () => (JSON.parse(storage.get(DATA)!) as State).shopping.map((x) => x.title).sort();
  const up = () => db.rows("shopping_items").map((x) => x.title).sort();
  const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
  /** The clock moves on, and nobody has heard of anything yet. */
  const aMomentLater = () => vi.setSystemTime(Date.now() + 1);
  /** Browsers tell the other windows about a save a moment later. */
  const tell = (key: string) => setTimeout(() => windows.forEach((w) => (w.hears.storage ?? []).forEach((f) => f({ key }))), 1);

  async function openWindow(signedIn = true): Promise<Win> {
    vi.resetModules();
    const hears: Win["hears"] = {};
    const listen = { addEventListener: (t: string, f: (e: unknown) => void) => { (hears[t] ??= []).push(f); }, removeEventListener() {} };
    vi.stubGlobal("window", { ...listen, location: { origin: "https://example.test" } });
    vi.stubGlobal("document", { ...listen, visibilityState: "visible" });
    const w = { store: await import("../store"), sync: await import("./sync"), hears };
    windows.push(w);
    w.store.subscribe(() => {}); // a screen is open
    if (signedIn) await w.sync.onSession(session);
    return w;
  }
  /** Holds back the answer to one window's download of the shopping list until told to go on. */
  function slowDownload() {
    let go!: () => void;
    const until = new Promise<void>((r) => { go = r; });
    let asked!: () => void;
    const reached = new Promise<void>((r) => { asked = r; });
    db.wait = (q) => { if (q.table !== "shopping_items" || q.action !== "select") return; db.wait = null; asked(); return until; };
    return { go, reached };
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
    vi.setSystemTime(new Date("2026-12-25T09:00:00Z"));
    storage = new Map();
    windows = [];
    meanwhile = null;
    afterwards = null;
    witness = null;
    full = null;
    const look = (key: string) => {
      const w = witness;
      if (!w) return;
      witness = null; // its own saves are no news to it
      w.hears.storage.forEach((f) => f({ key }));
      witness = w;
    };
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (full === k) throw new DOMException("full", "QuotaExceededError");
        if (meanwhile?.key === k) { const { act } = meanwhile; meanwhile = null; act(); }
        if (storage.get(k) === v) return;
        storage.set(k, v);
        tell(k);
        look(k);
        if (afterwards?.key === k && afterwards.when(v)) { const { act } = afterwards; afterwards = null; act(); }
      },
      removeItem: (k: string) => { if (storage.delete(k)) { tell(k); look(k); } },
    });
    vi.stubGlobal("navigator", { onLine: true, locks: fakeLocks() });
    vi.stubGlobal("location", { pathname: "/app" });
    db = new FakeDb();
    db.tables.spaces = [{ id: HOME, name: "Home", kind: "personal", owner_id: U, created_at: "2026-12-01T10:00:00Z" }];
    db.tables.space_members = [{ id: MY, space_id: HOME, user_id: U, display_name: "Alex", role: "owner" }];
    db.tables.profiles = [{ id: U, display_name: "Alex", currency: "EUR" }];
    h.db = db;
    storage.set(DATA, JSON.stringify(withData({ spaces: [{ id: HOME, name: "Home", kind: "personal", owner: "me", createdAt: 0, members: [{ id: "me", name: "Alex" }] }], cloud: { userId: U, me: { [HOME]: MY } } })));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** A device before its first sign-in. */
  const onlyHere = () => withData({
    spaces: [{ id: HOME, name: "Home", kind: "personal", owner: "me", createdAt: 0, members: [{ id: "me", name: "Alex" }] }],
    shopping: [{ id: crypto.randomUUID(), spaceId: HOME, title: "Milk", done: false, createdAt: 0 }],
  });
  /** Every answer takes a moment, so what two windows do overlaps. */
  const slowNetwork = () => { db.wait = () => new Promise((r) => setTimeout(r, 20)); };
  /** Everything waiting for an answer from now on gets none until told to go on. */
  function holdBack(test: (q: Call) => boolean) {
    let go!: () => void;
    const until = new Promise<void>((r) => { go = r; });
    db.wait = (q) => (test(q) ? until : undefined);
    return () => { db.wait = null; go(); };
  }
  const sent = (table: string, action: string) => db.calls.filter((c) => c.table === table && c.action === action).length;
  const partnerAdds = (title: string) => db.rows("shopping_items").push({ id: crypto.randomUUID(), space_id: HOME, title, qty: null, done: false, created_at: "2026-12-25T09:00:00Z" });
  const spaces = () => (JSON.parse(storage.get(DATA)!) as State).spaces.map((x) => x.name).sort();
  const name = () => (JSON.parse(storage.get(DATA)!) as State).profile.name;
  /** What this window's screen says about syncing. */
  function status(w: Win) {
    let s!: ReturnType<Win["sync"]["useSyncStatus"]>;
    renderToString(createElement(() => { s = w.sync.useSyncStatus(); return null; }));
    return s;
  }
  /** A closed or sleeping window does nothing on its own any more. Every timer goes, so only what is started after this runs. */
  const sleep = () => { const now = Date.now(); vi.clearAllTimers(); vi.setSystemTime(now); };
  /** One window falls asleep: nobody tells it anything until it is looked at again. */
  function asleep(w: Win) {
    const hears = w.hears.storage;
    w.hears.storage = [];
    return () => { w.hears.storage = hears; w.hears.visibilitychange.forEach((f) => f({})); };
  }
  const offline = () => vi.stubGlobal("navigator", { ...navigator, onLine: false });
  const online = () => { vi.stubGlobal("navigator", { ...navigator, onLine: true }); windows.forEach((w) => (w.hears.online ?? []).forEach((f) => f({}))); };

  it("something added in one window while the other downloads stays, and goes up", async () => {
    const a = await openWindow(), b = await openWindow();
    const { go, reached } = slowDownload();
    const down = b.sync.syncNow();
    await reached;
    a.store.actions.addShopping(HOME, ["Milk"]);
    await tick(5);
    go();
    await down;
    expect(stored()).toEqual(["Milk"]);
    await tick(1000);
    expect(up()).toEqual(["Milk"]);
    expect(outbox()).toEqual([]);
    expect([list(a), stored()]).toEqual([["Milk"], ["Milk"]]);
  });

  it("two changes right after each other, before one window has heard of the other's, are both kept", async () => {
    const a = await openWindow(), b = await openWindow();
    b.store.actions.addShopping(HOME, ["Bread"]);
    a.store.actions.addShopping(HOME, ["Milk"]);
    expect([stored(), waiting()]).toEqual([["Bread", "Milk"], 2]);
    await tick(3000);
    expect([up(), list(b), outbox()]).toEqual([["Bread", "Milk"], ["Bread", "Milk"], []]);
  });

  describe("two windows change the same thing at the very same moment (WCW-267)", () => {
    const X = "00000000-0000-4000-8000-0000000000e1";
    const item = { id: X, spaceId: HOME, title: "Milk", qty: "1 l", done: false, createdAt: 0 };
    const food = { id: "food", name: "Food", plannedMinor: 40000 }, fun = { id: "fun", name: "Fun", plannedMinor: 10000 };
    const plan = { id: HOME, spaceId: HOME, updatedAt: 0, currency: "EUR", monthlyMinor: 50000, categories: [food, fun] };
    const poll = { id: X, spaceId: HOME, question: "Film?", createdAt: 0, options: [{ id: "o1", label: "Fri", votes: [] }, { id: "o2", label: "Sat", votes: [] }] };
    const task = { id: X, spaceId: HOME, title: "Bins", done: false, createdAt: 0, assignee: "robin" };
    const mine = (w: Win) => w.store.latestState();
    it.each<[string, object, (w: Win) => void, (w: Win) => void, object]>([
      ["a grocery item", { shopping: [item] }, (w) => w.store.actions.toggleShopping(X), (w) => w.store.actions.editShopping({ ...mine(w).shopping[0], qty: "2 l" }), { fields: ["done", "done_at", "edited_at", "qty"] }],
      ["a budget's amount and a goal", { budgets: [{ ...plan, categories: undefined }] }, (w) => w.store.actions.setGoals(HOME, [{ id: "g1", capMinor: 1000 }]), (w) => w.store.actions.setBudget(HOME, "EUR", 60000), { budget: { amount: true, goals: [""] } }],
      ["a budget's two categories", { budgets: [plan] }, (w) => w.store.actions.setBudget(HOME, "EUR", 0, [food, { ...fun, plannedMinor: 5000 }]), (w) => w.store.actions.setBudget(HOME, "EUR", 0, [{ ...food, plannedMinor: 50000 }, fun]), { budget: { lines: ["food", "fun"] } }],
      ["a poll", { polls: [poll] }, (w) => w.store.actions.toggleVote(X, "o1"), (w) => w.store.actions.editPoll(X, "Cinema?", poll.options.map((o) => ({ from: o.id, label: o.label }))), { change: { question: true, voters: ["me"] } }],
      ["whose to-do it is", { tasks: [task] }, (w) => w.store.actions.putTask({ ...task, assignee: "me" }), (w) => { const t: Task = { ...task }; delete t.assignee; w.store.actions.putTask(t); }, { assigned: { from: "robin" } }],
    ])("%s: they agree on what waits, instead of writing it over each other again and again", async (_what, data, here, there, waits) => {
      storage.set(DATA, JSON.stringify({ ...JSON.parse(storage.get(DATA)!), ...data }));
      offline();
      const a = await openWindow(), b = await openWindow();
      meanwhile = { key: OUTBOX, act: () => { aMomentLater(); there(a); } };
      here(b);
      await tick(50);
      const saves = vi.spyOn(storage, "set");
      await tick(200);
      expect(saves).not.toHaveBeenCalled();
      expect(JSON.stringify(a.store.getState())).toBe(JSON.stringify(b.store.getState()));
      expect(outbox().find((o) => o.id === X || o.id === HOME)).toMatchObject(waits);
    });
  });

  it("something added while the other window's upload is on its way stays on the list, and goes up too", async () => {
    const a = await openWindow(), b = await openWindow();
    b.store.actions.addShopping(HOME, ["Bread"]);
    db.hook = (q) => { if (q.table === "shopping_items" && q.action === "upsert") { db.hook = null; a.store.actions.addShopping(HOME, ["Milk"]); } };
    await b.sync.syncNow(); // no window has heard of anything yet
    expect([up(), waiting()]).toEqual([["Bread"], 1]);
    await tick(3000);
    expect([up(), outbox()]).toEqual([["Bread", "Milk"], []]);
  });

  it("something added at the very moment the other window saves its download is put back", async () => {
    const a = await openWindow(), b = await openWindow();
    partnerAdds("Eggs");
    meanwhile = { key: DATA, act: () => a.store.actions.addShopping(HOME, ["Milk"]) };
    await b.sync.syncNow();
    expect(stored()).toEqual(["Eggs"]); // the later save won
    await tick(5);
    expect(stored()).toEqual(["Eggs", "Milk"]);
    await tick(1000);
    expect(up()).toEqual(["Eggs", "Milk"]);
    expect([list(a), list(b), outbox()]).toEqual([["Eggs", "Milk"], ["Eggs", "Milk"], []]);
  });

  it("an amount changed at the very moment the other window saves a download in which the item is bought: both (WCW-267)", async () => {
    partnerAdds("Milk");
    const a = await openWindow(), b = await openWindow();
    await a.sync.syncNow();
    await tick(5);
    Object.assign(db.rows("shopping_items")[0], { done: true, done_at: "2026-12-25T10:00:00Z" });
    meanwhile = { key: DATA, act: () => a.store.actions.editShopping({ ...a.store.getState().shopping[0], qty: "2 l" }) };
    await b.sync.syncNow();
    await tick(1000);
    expect(db.rows("shopping_items")).toMatchObject([{ title: "Milk", qty: "2 l", done: true, done_at: "2026-12-25T10:00:00Z" }]);
    for (const w of [a, b]) expect(w.store.getState().shopping).toMatchObject([{ title: "Milk", qty: "2 l", done: true }]);
    expect(outbox()).toEqual([]);
  });

  it("one thing changed in two windows while somebody else changes a third part of it: all of it stands (WCW-267)", async () => {
    partnerAdds("Milk");
    const a = await openWindow(), b = await openWindow();
    await a.sync.syncNow();
    await tick(5);
    offline();
    a.store.actions.editShopping({ ...a.store.getState().shopping[0], qty: "2 l" });
    await tick(5);
    b.store.actions.editShopping({ ...b.store.getState().shopping[0], title: "Oat milk" });
    await tick(5);
    Object.assign(db.rows("shopping_items")[0], { done: true, done_at: "2026-12-25T10:00:00Z" });
    online();
    await tick(3000);
    expect(db.rows("shopping_items")).toMatchObject([{ title: "Oat milk", qty: "2 l", done: true, done_at: "2026-12-25T10:00:00Z" }]);
    expect([waiting(), outbox()]).toEqual([0, []]);
  });

  it("something added at the very moment the other window saves the outbox still goes up", async () => {
    const a = await openWindow(), b = await openWindow();
    b.store.actions.addShopping(HOME, ["Bread"]);
    meanwhile = { key: OUTBOX, act: () => a.store.actions.addShopping(HOME, ["Milk"]) };
    await b.sync.syncNow(); // sends Bread and takes it off the list, without having seen Milk on it
    await tick(1000);
    expect(up()).toEqual(["Bread", "Milk"]);
    expect([list(a), list(b), outbox()]).toEqual([["Bread", "Milk"], ["Bread", "Milk"], []]);
  });

  it("something added between the two saves of another window's change: both wait to go up", async () => {
    const a = await openWindow(), b = await openWindow();
    offline();
    afterwards = { key: DATA, when: () => true, act: () => b.store.actions.addShopping(HOME, ["Bread"]) };
    a.store.actions.addShopping(HOME, ["Milk"]);
    expect([stored(), waiting()]).toEqual([["Bread", "Milk"], 2]);
  });

  it("what another window's save left off the list is back on it at once, also offline: the app may be closed next", async () => {
    const a = await openWindow();
    offline();
    a.store.actions.addShopping(HOME, ["Milk"]);
    localStorage.setItem(OUTBOX, "[]");
    await tick(5);
    expect(waiting()).toBe(1);
  });

  it("something added while the other window's upload fails stays on the list", async () => {
    const a = await openWindow(), b = await openWindow();
    b.store.actions.addShopping(HOME, ["Bread"]);
    db.hook = (q) => {
      if (q.table !== "shopping_items" || q.action !== "upsert") return;
      db.hook = null;
      a.store.actions.addShopping(HOME, ["Milk"]);
      return { error: { code: "57014", message: "canceling statement due to statement timeout" }, status: 500 };
    };
    await b.sync.syncNow();
    expect([up(), waiting()]).toEqual([[], 2]);
    await tick(10_000);
    expect([up(), outbox()]).toEqual([["Bread", "Milk"], []]);
  });

  it("several things one after the other, all left out by another window's save: all are put back", async () => {
    makesSpaces(db);
    const a = await openWindow(), b = await openWindow();
    partnerAdds("Eggs");
    meanwhile = { key: DATA, act: () => {
      a.store.actions.addShopping(HOME, ["Milk"]);
      const flat = a.store.actions.createSpace("Flat", "household", []);
      a.store.actions.addShopping(flat, ["Paint"]);
      storage.set(OUTBOX, "[]");
    } };
    await b.sync.syncNow();
    expect([spaces(), stored()]).toEqual([["Home"], ["Eggs"]]);
    await tick(5);
    expect([spaces(), stored(), waiting()]).toEqual([["Flat", "Home"], ["Eggs", "Milk", "Paint"], 2]);
    await tick(3000);
    expect([db.rows("spaces").map((x) => x.name).sort(), up(), outbox()]).toEqual([["Flat", "Home"], ["Eggs", "Milk", "Paint"], []]);
  });

  it("a new name of one's own is put back too, and nothing else that is put back changes the name", async () => {
    const a = await openWindow(), b = await openWindow();
    partnerAdds("Eggs");
    meanwhile = { key: DATA, act: () => a.store.actions.setName("Alexandra") };
    await b.sync.syncNow();
    expect(name()).toBe("Alex");
    await tick(1000);
    expect([name(), db.rows("profiles")[0].display_name]).toEqual(["Alexandra", "Alexandra"]);
    await tick(60_000);
    meanwhile = { key: DATA, act: () => a.store.actions.addShopping(HOME, ["Milk"]) };
    b.store.actions.setName("Sasha");
    expect(stored()).toEqual(["Eggs"]);
    await tick(1000);
    expect([stored(), name(), db.rows("profiles")[0].display_name]).toEqual([["Eggs", "Milk"], "Sasha", "Sasha"]);
  });

  it("two quick changes to one thing that both got lost: the last one counts", async () => {
    const a = await openWindow(), b = await openWindow();
    a.store.actions.addShopping(HOME, ["Milk"]);
    await tick(1000);
    partnerAdds("Eggs");
    const milk = a.store.getState().shopping[0];
    meanwhile = { key: DATA, act: () => { a.store.actions.editShopping({ ...milk, qty: "1" }); a.store.actions.editShopping({ ...milk, qty: "2" }); storage.set(OUTBOX, "[]"); } };
    await b.sync.syncNow();
    await tick(1000);
    expect(db.rows("shopping_items").find((x) => x.id === milk.id)?.qty).toBe("2");
    expect(b.store.getState().shopping.find((x) => x.id === milk.id)?.qty).toBe("2");
  });

  it("something deleted at that moment stays deleted", async () => {
    const a = await openWindow(), b = await openWindow();
    a.store.actions.addShopping(HOME, ["Milk"]);
    await tick(1000);
    partnerAdds("Eggs");
    meanwhile = { key: DATA, act: () => a.store.actions.deleteShopping(a.store.getState().shopping[0].id) };
    await b.sync.syncNow();
    await tick(1000);
    expect([up(), stored(), list(b)]).toEqual([["Eggs"], ["Eggs"], ["Eggs"]]);
  });

  it("something added and deleted again stays deleted, also when only the deleting got lost", async () => {
    const a = await openWindow(), b = await openWindow();
    offline();
    a.store.actions.addShopping(HOME, ["Milk"]);
    const before = storage.get(OUTBOX)!;
    meanwhile = { key: DATA, act: () => a.store.actions.deleteShopping(a.store.getState().shopping[0].id) };
    b.store.actions.addShopping(HOME, ["Bread"]);
    storage.set(OUTBOX, before); // b saved the outbox as it was before the deleting
    await tick(5);
    expect(outbox().filter((o) => o.kind === "shopping").map((o) => o.op)).toContain("del");
    online();
    await tick(1000);
    expect([up(), stored()].map((x) => x.includes("Milk"))).toEqual([false, false]);
  });

  it("a change the other window has sent is not put back, also when somebody deletes the thing right after", async () => {
    const a = await openWindow(), b = await openWindow();
    a.store.actions.addShopping(HOME, ["Milk"]);
    sleep(); // a has no connection of its own for a while
    await tick(2500);
    witness = a;
    await b.sync.syncNow(); // so b sends it
    expect(up()).toEqual(["Milk"]);
    db.tables.shopping_items = []; // on somebody else's phone
    await b.sync.syncNow();
    await tick(2000);
    expect([up(), stored(), list(a)]).toEqual([[], [], []]);
    expect(sent("shopping_items", "upsert")).toBe(1);
  });

  it("nor when the window that made it slept meanwhile and wakes much later", async () => {
    const a = await openWindow(), b = await openWindow();
    a.store.actions.addShopping(HOME, ["Milk"]);
    await tick(5);
    const wake = asleep(a);
    sleep();
    await tick(2500);
    await b.sync.syncNow();
    expect(up()).toEqual(["Milk"]);
    db.tables.shopping_items = []; // on somebody else's phone
    await tick(90_000);
    b.store.actions.addShopping(HOME, ["Bread"]);
    await b.sync.syncNow();
    wake();
    await tick(5000);
    expect([up(), stored(), list(a), list(b)]).toEqual([["Bread"], ["Bread"], ["Bread"], ["Bread"]]);
  });

  it("both windows say how much waits, and that nothing does any more once one of them has sent it", async () => {
    const a = await openWindow(), b = await openWindow();
    a.store.actions.addShopping(HOME, ["Milk"]);
    await tick(5);
    expect([status(a).pending, status(b).pending]).toEqual([2, 2]); // the milk, and its line in the list's history
    await tick(1000);
    expect([status(a).pending, status(b).pending]).toEqual([0, 0]);
  });

  it.each([["changes waiting to go up", OUTBOX], ["the data", DATA]])("no room to save %s in one window while the other one can: nothing gets lost", async (_, key) => {
    const a = await openWindow(), b = await openWindow();
    offline();
    full = key;
    a.store.actions.addShopping(HOME, ["Milk"]);
    await tick(60_000);
    full = null;
    b.store.actions.addShopping(HOME, ["Bread"]);
    await tick(5);
    expect(list(a)).toContain("Milk");
    a.store.retrySave();
    await tick(5);
    online();
    await tick(5000);
    expect([up(), stored(), outbox()]).toEqual([["Bread", "Milk"], ["Bread", "Milk"], []]);
  });

  it("what a closed window had not sent goes up from the other one, with that one's own changes", async () => {
    const a = await openWindow(), b = await openWindow();
    offline();
    a.store.actions.addShopping(HOME, ["Milk"]);
    await tick(400);
    sleep();
    windows.shift();
    b.store.actions.addShopping(HOME, ["Bread"]);
    await tick(400);
    expect(up()).toEqual([]);
    online();
    await tick(3000);
    expect([up(), stored(), outbox()]).toEqual([["Bread", "Milk"], ["Bread", "Milk"], []]);
  });

  it("a window uploads its change whole, also before it has heard that another one's save just left it out", async () => {
    const a = await openWindow(), b = await openWindow();
    partnerAdds("Eggs");
    meanwhile = { key: DATA, act: () => a.store.actions.addShopping(HOME, ["Milk"]) };
    await b.sync.syncNow();
    expect(stored()).toEqual(["Eggs"]);
    await a.sync.syncNow();
    expect([up(), stored(), outbox()]).toEqual([["Eggs", "Milk"], ["Eggs", "Milk"], []]);
  });

  it("the next change in a window doesn't bury the one before that another window's save just left out", async () => {
    const a = await openWindow(), b = await openWindow();
    partnerAdds("Eggs");
    meanwhile = { key: DATA, act: () => a.store.actions.addShopping(HOME, ["Milk"]) };
    await b.sync.syncNow();
    a.store.actions.addShopping(HOME, ["Bread"]);
    expect(stored()).toEqual(["Bread", "Eggs", "Milk"]);
  });

  it.each(["still waits", "has gone up"])("deleted in one window while the one that added it sleeps: it stays deleted when that one wakes, and the deletion %s", async (when) => {
    const a = await openWindow(), b = await openWindow();
    offline();
    a.store.actions.addShopping(HOME, ["Milk"]);
    await tick(5);
    const wake = asleep(a);
    b.store.actions.deleteShopping(b.store.getState().shopping[0].id);
    if (when === "has gone up") online();
    await tick(5000);
    wake();
    expect([stored(), list(a)]).toEqual([[], []]);
    online();
    await tick(3000);
    expect([up(), stored(), outbox()]).toEqual([[], [], []]);
  });

  it("something in a space the other window deleted is not put back", async () => {
    makesSpaces(db);
    const a = await openWindow(), b = await openWindow();
    const flat = a.store.actions.createSpace("Flat", "household", []);
    await tick(3000);
    offline();
    a.store.actions.addShopping(flat, ["Milk"]);
    a.store.actions.addMember(flat, "Jamie");
    await tick(5);
    const wake = asleep(a);
    b.store.actions.deleteSpace(flat);
    await tick(5000);
    wake();
    expect([spaces(), stored()]).toEqual([["Home"], []]);
    online();
    await tick(3000);
    expect([db.rows("spaces").length, sent("shopping_items", "upsert"), sent("space_members", "insert"), outbox()]).toEqual([1, 0, 0, []]);
  });

  it("nor is it when this window had only just made that space: both windows agree, and stop saving", async () => {
    const a = await openWindow(), b = await openWindow();
    offline();
    const flat = a.store.actions.createSpace("Flat", "household", []);
    a.store.actions.addShopping(flat, ["Milk"]);
    await tick(5);
    b.store.actions.deleteSpace(flat);
    await tick(10);
    const saves = vi.spyOn(localStorage, "setItem");
    await tick(20);
    expect([spaces(), stored(), list(a), list(b), saves.mock.calls]).toEqual([["Home"], [], [], [], []]);
  });

  it("a sent change that another window's save brings back onto the list is not sent again", async () => {
    const a = await openWindow();
    a.store.actions.addShopping(HOME, ["Milk"]);
    const before = storage.get(OUTBOX)!;
    await a.sync.syncNow();
    db.tables.shopping_items = []; // somebody else deletes it right after
    localStorage.setItem(OUTBOX, before);
    await tick(3000);
    expect([up(), stored(), outbox()]).toEqual([[], [], []]);
    expect(sent("shopping_items", "upsert")).toBe(1);
  });

  it("nor is it shown as held back again", async () => {
    let refuse = true;
    db.hook = (q) => (refuse && q.table === "shopping_items" && q.action === "upsert" ? { error: { message: "something odd" }, status: 400 } : undefined);
    const a = await openWindow();
    a.store.actions.addShopping(HOME, ["Milk"]);
    await tick(120_000);
    expect(status(a)).toMatchObject({ pending: 0, held: 1 });
    const before = storage.get(HELD)!;
    refuse = false;
    await a.sync.syncNow();
    expect([up(), status(a).held]).toEqual([["Milk"], 0]);
    localStorage.setItem(HELD, before);
    a.store.actions.addShopping(HOME, ["Bread"]);
    await tick(3000);
    expect([up(), status(a).held, storage.has(HELD)]).toEqual([["Bread", "Milk"], 0, false]);
  });

  it("Sync now also tries again what another window held back, before this one has heard of it", async () => {
    let refuse = true;
    db.hook = (q) => (refuse && q.table === "shopping_items" && q.action === "upsert" ? { error: { message: "something odd" }, status: 400 } : undefined);
    const a = await openWindow(), b = await openWindow();
    asleep(a);
    b.store.actions.addShopping(HOME, ["Milk"]);
    await tick(40_000); // before the minute is over, when a would look by itself
    expect([status(a).held, status(b).held]).toEqual([0, 1]);
    refuse = false;
    await a.sync.syncNow();
    expect([up(), storage.has(HELD)]).toEqual([["Milk"], false]);
  });

  it("two changes within one millisecond: the one made later counts", async () => {
    const a = await openWindow(), b = await openWindow();
    a.store.actions.addShopping(HOME, ["Milk"]);
    await tick(1000);
    const milk = a.store.getState().shopping[0];
    offline();
    for (const [first, then, qty] of [[a, b, "1"], [b, a, "2"]] as const) {
      first.store.actions.editShopping({ ...milk, qty: "not this" });
      then.store.actions.editShopping({ ...milk, qty });
      await tick(5);
      expect([waiting(), a.store.getState().shopping[0].qty, b.store.getState().shopping[0].qty]).toEqual([1, qty, qty]);
    }
  });

  it.each(["slow", "faster than windows hear of each other"])("back online, a waiting change goes up once, not once per window: the network is %s", async (network) => {
    const a = await openWindow();
    await openWindow();
    if (network === "slow") slowNetwork();
    offline();
    a.store.actions.addShopping(HOME, ["Milk"]);
    await tick(2500);
    online();
    await tick(1000);
    expect(up()).toEqual(["Milk"]);
    expect(sent("shopping_items", "upsert")).toBe(1);
  });

  it("the later change to one thing wins, whichever window it was made in", async () => {
    const a = await openWindow(), b = await openWindow();
    a.store.actions.addShopping(HOME, ["Milk"]);
    await tick(1000);
    const milk = a.store.getState().shopping[0];
    offline();
    for (let i = 1; i <= 8; i++) {
      const [first, then] = i % 2 ? [a, b] : [b, a];
      first.store.actions.editShopping({ ...milk, qty: `not ${i}` });
      await tick(5);
      then.store.actions.editShopping({ ...milk, qty: `${i}` });
      await tick(5);
      expect([waiting(), first.store.getState().shopping[0].qty]).toEqual([1, `${i}`]);
    }
    online();
    await tick(1000);
    expect([db.rows("shopping_items")[0].qty, a.store.getState().shopping[0].qty]).toEqual(["8", "8"]);
  });

  it("something new that another window changes, before it has heard that it isn't up yet, still goes up (WCW-234)", async () => {
    const a = await openWindow(), b = await openWindow();
    a.store.actions.addShopping(HOME, ["Milk"]);
    aMomentLater();
    storage.set(OUTBOX, "[]"); // the data has reached the other window, the list not yet
    b.store.actions.toggleShopping(a.store.getState().shopping[0].id);
    await tick(5000);
    expect(db.rows("shopping_items")).toMatchObject([{ title: "Milk", done: true }]);
    expect([list(a), list(b), outbox()]).toEqual([["Milk"], ["Milk"], []]);
  });

  it("also when that window saves its list once more, before it has heard that it is corrected", async () => {
    const a = await openWindow(), b = await openWindow();
    a.store.actions.addShopping(HOME, ["Milk"]);
    aMomentLater();
    storage.set(OUTBOX, "[]");
    b.store.actions.toggleShopping(a.store.getState().shopping[0].id);
    const unheard = storage.get(OUTBOX)!;
    await tick(5);
    expect(storage.get(OUTBOX)).not.toBe(unheard);
    storage.set(OUTBOX, unheard);
    void tell(OUTBOX);
    await tick(5000);
    expect(db.rows("shopping_items")).toMatchObject([{ title: "Milk", done: true }]);
  });

  it("something new that is changed right after another window's save left it off the list goes up as new", async () => {
    const a = await openWindow();
    await openWindow();
    a.store.actions.addShopping(HOME, ["Milk"]);
    storage.set(OUTBOX, "[]");
    a.store.actions.toggleShopping(a.store.getState().shopping[0].id);
    await tick(5000);
    expect(db.rows("shopping_items")).toMatchObject([{ title: "Milk", done: true }]);
  });

  it("a new space is made once, whichever window makes it, with everything in it", async () => {
    makesSpaces(db);
    const a = await openWindow(), b = await openWindow();
    const flat = a.store.actions.createSpace("Flat", "household", ["Jamie"]);
    a.store.actions.addShopping(flat, ["Milk"]);
    a.store.actions.setBudget(flat, "EUR", 90000);
    sleep(); // a has no connection of its own for a while
    await tick(2500);
    await b.sync.syncNow();
    await tick(3000);
    expect(sent("save_space", "rpc")).toBe(1);
    expect(db.rows("shopping_items")).toMatchObject([{ title: "Milk", space_id: flat }]);
    expect(db.rows("space_budgets")).toMatchObject([{ space_id: flat, monthly_minor: 90000 }]);
    expect(db.rows("space_members").filter((m) => m.space_id === flat).map((m) => m.display_name).sort()).toEqual(["Alex", "Jamie"]);
    expect([spaces(), outbox()]).toEqual([["Flat", "Home"], []]);
    expect(a.store.getState().shopping).toMatchObject([{ title: "Milk", spaceId: flat }]);
  });

  it.each(["added to", "renamed", "deleted"])("a space %s in one window at the moment the other one is making it", async (how) => {
    makesSpaces(db);
    const a = await openWindow(), b = await openWindow();
    const flat = a.store.actions.createSpace("Flat", "household", []);
    sleep(); // a has no connection of its own for a while
    await tick(2500);
    const go = holdBack((q) => q.table === "save_space");
    void b.sync.syncNow();
    await tick(10);
    if (how === "added to") a.store.actions.addShopping(flat, ["Milk"]);
    if (how === "renamed") a.store.actions.renameSpace(flat, "Loft");
    if (how === "deleted") a.store.actions.deleteSpace(flat);
    await tick(10);
    go();
    await tick(5000);
    const is = { "added to": [["Flat", "Home"], ["Milk"]], renamed: [["Home", "Loft"], []], deleted: [["Home"], []] }[how];
    expect([spaces(), stored()]).toEqual(is);
    expect([db.rows("spaces").map((x) => x.name).sort(), up()]).toEqual(is);
    expect(outbox()).toEqual([]);
  });

  it("what is in a new space goes up, also when another window saves its own list at that very moment", async () => {
    makesSpaces(db);
    const rooms = ["Cabin", "Crew"].map((name) => ({ id: crypto.randomUUID(), name, kind: "friends", owner_id: U, created_at: "2026-12-01T10:00:00Z" }));
    const a = await openWindow();
    await openWindow();
    const flat = a.store.actions.createSpace("Flat", "household", []);
    a.store.actions.addShopping(flat, ["Milk"]);
    db.rows("spaces").push(...rooms); // no room for it: made on another device
    await tick(1000);
    expect([db.rows("spaces").length, outbox(), stored()]).toEqual([3, [], ["Milk"]]);
    db.tables.spaces = db.rows("spaces").filter((x) => !rooms.includes(x as never));
    afterwards = { key: OUTBOX, when: (v) => v.includes("shopping"), act: () => localStorage.setItem(OUTBOX, "[]") };
    await a.sync.syncNow();
    await tick(3000);
    expect([up(), stored(), outbox()]).toEqual([["Milk"], ["Milk"], []]);
  });

  it("a space the account has no room for is tried once, however often the windows hear of each other", async () => {
    makesSpaces(db);
    const a = await openWindow(), b = await openWindow();
    a.store.actions.createSpace("Flat", "household", []);
    db.rows("spaces").push(...["Cabin", "Crew"].map((name) => ({ id: crypto.randomUUID(), name, kind: "friends", owner_id: U, created_at: "2026-12-01T10:00:00Z" })));
    await tick(1000);
    for (const w of [a, b, a]) { w.store.actions.addShopping(HOME, ["Milk"]); await tick(3000); }
    expect(sent("save_space", "rpc")).toBe(1);
    expect([spaces(), outbox()]).toEqual([["Flat", "Home"], []]);
  });

  it("signing in with two windows open brings the device's spaces into the account once", async () => {
    makesSpaces(db);
    db.tables.spaces = [{ id: HOME, name: "Personal", kind: "personal", owner_id: U, created_at: "2026-12-25T09:00:00Z" }];
    const flat = crypto.randomUUID(), own = crypto.randomUUID();
    storage.set(DATA, JSON.stringify(withData({
      spaces: [
        { id: own, name: "Personal", kind: "personal", owner: "me", createdAt: 0, members: [{ id: "me", name: "Alex" }] },
        { id: flat, name: "Flat", kind: "household", owner: "me", createdAt: 0, members: [{ id: "me", name: "Alex" }] },
      ],
      shopping: [{ id: crypto.randomUUID(), spaceId: flat, title: "Milk", done: false, createdAt: 0 }],
    })));
    const both = [await openWindow(false), await openWindow(false)];
    slowNetwork();
    both.forEach((w) => void w.sync.onSession(session));
    await tick(5000);
    expect(sent("save_space", "rpc")).toBe(1);
    expect(db.rows("spaces").map((x) => x.name).sort()).toEqual(["Flat", "Personal"]);
    expect([spaces(), up(), stored(), outbox()]).toEqual([["Flat", "Personal"], ["Milk"], ["Milk"], []]);
  });

  it("a window that fell asleep during the first sign-in sends nothing a second time when it wakes", async () => {
    storage.set(DATA, JSON.stringify(onlyHere()));
    const a = await openWindow(false), b = await openWindow(false);
    const go = holdBack((q) => q.table === "spaces" && q.action === "select");
    void b.sync.onSession(session);
    await tick(10);
    sleep();
    db.wait = null;
    void a.sync.onSession(session);
    await tick(a.sync.TURN_WAIT + 2000);
    expect(up()).toEqual(["Milk"]);
    go();
    await tick(5000);
    expect([sent("shopping_items", "upsert"), stored(), outbox()]).toEqual([1, ["Milk"], []]);
  });

  it.each(["spaces", "space_members"])("something added in a window that is closed right after, while the first sign-in asks for %s in the other one", async (table) => {
    storage.set(DATA, JSON.stringify(onlyHere()));
    const a = await openWindow(false), b = await openWindow(false);
    db.hook = (q) => {
      if (q.table !== table || q.action !== "select") return;
      db.hook = null;
      a.store.actions.addShopping(HOME, ["Bread"]);
      windows.shift();
    };
    await b.sync.onSession(session);
    await tick(3000);
    expect([up(), stored(), outbox()]).toEqual([["Bread", "Milk"], ["Bread", "Milk"], []]);
  });

  it("something added while the first sign-in is on its way goes into the account too", async () => {
    storage.set(DATA, JSON.stringify(withData({ spaces: [{ id: HOME, name: "Home", kind: "personal", owner: "me", createdAt: 0, members: [{ id: "me", name: "Alex" }] }] })));
    const go = holdBack((q) => q.table === "spaces" && q.action === "select");
    const opening = openWindow();
    await tick(10);
    const [a] = windows;
    a.store.actions.addShopping(HOME, ["Milk"]);
    go();
    await opening;
    await tick(1000);
    expect([up(), stored(), outbox()]).toEqual([["Milk"], ["Milk"], []]);
  });

  it("the app closed at any moment of the first sign-in: everything is in the account in the end, once", async () => {
    makesSpaces(db);
    const flat = crypto.randomUUID(), own = crypto.randomUUID();
    db.tables.spaces = [{ id: HOME, name: "Personal", kind: "personal", owner_id: U, created_at: "2026-12-25T09:00:00Z" }];
    storage.set(DATA, JSON.stringify(withData({
      spaces: [
        { id: own, name: "Personal", kind: "personal", owner: "me", createdAt: 0, members: [{ id: "me", name: "Alex" }] },
        { id: flat, name: "Flat", kind: "household", owner: "me", createdAt: 0, members: [{ id: "me", name: "Alex" }] },
      ],
      shopping: [["Milk", own], ["Paint", flat]].map(([title, spaceId]) => ({ id: crypto.randomUUID(), spaceId, title, done: false, createdAt: 0 })),
    })));
    /** What is on the device and in the account after each save. */
    const moments: { device: [string, string][]; account: string }[] = [];
    const save = localStorage.setItem;
    vi.stubGlobal("localStorage", { ...localStorage, setItem: (k: string, v: string) => { save(k, v); moments.push({ device: [...storage], account: JSON.stringify(db.tables) }); } });
    await openWindow();
    const all = [["Flat", "Personal"], ["Milk", "Paint"], ["Milk", "Paint"], []];
    expect([db.rows("spaces").map((x) => x.name).sort(), up(), stored(), outbox()]).toEqual(all);
    const upTo = moments.length;
    expect(upTo).toBeGreaterThan(5);
    for (const { device, account } of moments.slice(0, upTo)) {
      sleep();
      vi.setSystemTime(Date.now() + 60_000);
      windows = [];
      storage = new Map(device);
      db.tables = JSON.parse(account);
      await openWindow();
      await tick(3000);
      expect([db.rows("spaces").map((x) => x.name).sort(), up(), stored(), outbox()]).toEqual(all);
    }
  });

  it("a space deleted while the server was making it does not come back", async () => {
    makesSpaces(db);
    const a = await openWindow();
    const id = a.store.actions.createSpace("Flat", "household", []);
    const go = holdBack((q) => q.table === "save_space");
    void a.sync.syncNow();
    await tick(10);
    a.store.actions.deleteSpace(id);
    go();
    await tick(2000);
    expect(db.rows("spaces").map((x) => x.name)).toEqual(["Home"]);
    expect([spaces(), outbox()]).toEqual([["Home"], []]);
  });

  it("another account in the other window gets nothing of the one before", async () => {
    const a = await openWindow(), b = await openWindow();
    a.store.actions.addShopping(HOME, ["Bread"]);
    await tick(1000);
    expect([outbox(), storage.has(DONE)]).toEqual([[], true]);
    offline();
    a.store.actions.addShopping(HOME, ["Milk"]);
    a.store.actions.setName("Alexandra");
    a.store.actions.createSpace("Flat", "household", []);
    await tick(5);
    vi.stubGlobal("navigator", { ...navigator, onLine: true });
    robinsAccount();
    witness = a;
    await b.sync.onSession(robin);
    witness = null;
    await tick(5);
    const now = JSON.parse(storage.get(DATA)!) as State;
    expect([now.cloud?.userId, now.profile.name, spaces(), stored(), outbox(), storage.has(DONE)]).toEqual([ROBIN, "Robin", ["Mine"], [], [], false]);
  });

  const ROBIN = "00000000-0000-0000-0000-0000000000a2", THEIRS = "00000000-0000-4000-8000-0000000000b2";
  const robin = { user: { id: ROBIN } } as never;
  function robinsAccount() {
    db.tables.spaces = [{ id: THEIRS, name: "Mine", kind: "personal", owner_id: ROBIN, created_at: "2026-12-01T10:00:00Z" }];
    db.tables.space_members = [{ id: JAMIE, space_id: THEIRS, user_id: ROBIN, display_name: "Robin", role: "owner" }];
    db.tables.profiles = [{ id: ROBIN, display_name: "Robin", currency: "EUR" }];
  }

  it("both windows change to another account: what the first one adds there stays, also when it is closed right after", async () => {
    const a = await openWindow(), b = await openWindow();
    robinsAccount();
    afterwards = { key: DATA, when: (v) => v.includes("Mine"), act: () => { a.store.actions.addShopping(THEIRS, ["Milk"]); sleep(); windows.shift(); } };
    void a.sync.onSession(robin);
    await b.sync.onSession(robin); // its turn comes before it has heard of anything
    await tick(3000);
    expect([spaces(), up(), stored(), outbox()]).toEqual([["Mine"], ["Milk"], ["Milk"], []]);
  });

  it("another account came in while a window slept in the middle of a question: the answer is about the one before", async () => {
    storage.set(DATA, JSON.stringify(onlyHere()));
    const a = await openWindow(false), b = await openWindow(false);
    const go = holdBack((q) => q.table === "space_members" && q.action === "select");
    void b.sync.onSession(session);
    await tick(10);
    sleep();
    db.wait = null;
    const mine = db.rows("space_members");
    robinsAccount();
    void a.sync.onSession(robin);
    await tick(a.sync.TURN_WAIT + 2000);
    const account = () => (JSON.parse(storage.get(DATA)!) as State).cloud;
    expect(account()).toEqual({ userId: ROBIN, me: { [THEIRS]: JAMIE } });
    db.tables.space_members = mine;
    go();
    await tick(10);
    expect(account()).toEqual({ userId: ROBIN, me: { [THEIRS]: JAMIE } });
  });

  it("an account deleted in one window leaves nothing of it in the other", async () => {
    const a = await openWindow(), b = await openWindow();
    offline();
    b.store.actions.addShopping(HOME, ["Milk"]);
    a.sync.discardOutbox(); // before it has heard of the milk
    await tick(5);
    expect(outbox()).toEqual([]);
    await a.sync.onSession(null);
    await tick(5);
    expect([spaces(), stored(), list(b)]).toEqual([[], [], []]);
    expect([...storage.keys()].filter((k) => /outbox/.test(k) && storage.get(k) !== "[]")).toEqual([]);
  });

  it("a slow window is waited for", async () => {
    const a = await openWindow(), b = await openWindow();
    partnerAdds("Eggs");
    const go = holdBack((q) => q.table === "events" && q.action === "select");
    void b.sync.syncNow();
    await tick(10);
    a.store.actions.addShopping(HOME, ["Milk"]);
    await tick(60_000);
    expect(up()).toEqual(["Eggs"]);
    go();
    await tick(10);
    expect(list(b)).toEqual(["Eggs", "Milk"]); // its download counts
    await tick(1000);
    expect([up(), outbox()]).toEqual([["Eggs", "Milk"], []]);
  });

  it("a window that fell asleep in the middle holds the other one up for a moment only, and does no harm when it wakes", async () => {
    const a = await openWindow(), b = await openWindow();
    const go = holdBack((q) => q.table === "events" && q.action === "select");
    void b.sync.syncNow();
    await tick(10);
    sleep();
    db.wait = null; // only its own request hangs
    a.store.actions.addShopping(HOME, ["Milk"]);
    await tick(a.sync.TURN_WAIT + 2000);
    expect([up(), stored(), outbox()]).toEqual([["Milk"], ["Milk"], []]);
    go(); // it wakes with a list from before the milk
    await tick(10);
    expect(stored()).toEqual(["Milk"]);
    await tick(3000);
    expect([up(), stored(), list(b), status(b).phase]).toEqual([["Milk"], ["Milk"], ["Milk"], "synced"]);
  });

  it("a window that wakes up in the middle of its upload leaves the rest to the one that took over", async () => {
    const a = await openWindow(), b = await openWindow();
    b.store.actions.addShopping(HOME, ["Bread", "Milk"]);
    const uploads = (title: string) => db.calls.filter((c) => c.table === "shopping_items" && c.action === "upsert" && (c.payload as { title: string }).title === title).length;
    let first!: () => void, second!: () => void;
    const asleep = new Promise<void>((r) => { first = r; }), slow = new Promise<void>((r) => { second = r; });
    db.wait = (q) => (q.table !== "shopping_items" || q.action !== "upsert" ? undefined : uploads("Bread") === 1 && !uploads("Milk") ? asleep : uploads("Milk") ? slow : undefined);
    void b.sync.syncNow();
    await tick(10);
    sleep();
    void a.sync.syncNow();
    await tick(a.sync.TURN_WAIT + 1000); // a sends the bread again, and is now sending the milk
    first();
    await tick(10);
    expect([storage.has(AWAKE), status(b).phase]).toEqual([true, "syncing"]); // the one that took over is still at work
    await tick(490);
    second();
    await tick(3000);
    expect([up(), uploads("Milk"), outbox()]).toEqual([["Bread", "Milk"], 1, []]);
  });

  it("without the browser's locks nothing gets lost either", async () => {
    vi.stubGlobal("navigator", { onLine: true });
    const a = await openWindow(), b = await openWindow();
    const { go, reached } = slowDownload();
    const down = b.sync.syncNow();
    await reached;
    a.store.actions.addShopping(HOME, ["Milk"]);
    await tick(5);
    go();
    await down;
    await tick(1000);
    expect([up(), stored(), outbox()]).toEqual([["Milk"], ["Milk"], []]);
  });

  it("signing out in one window keeps the data while a change made in the other one waits", async () => {
    const a = await openWindow(), b = await openWindow();
    offline();
    a.store.actions.addShopping(HOME, ["Milk"]);
    await b.sync.onSession(null); // before it has heard of the milk
    await a.sync.onSession(null);
    expect([stored(), waiting()]).toEqual([["Milk"], 1]);
  });

  it("signed out in one window while the other one downloads: the account's data does not come back", async () => {
    const a = await openWindow(), b = await openWindow();
    partnerAdds("Eggs");
    const go = holdBack((q) => q.table === "events" && q.action === "select");
    void b.sync.syncNow();
    await tick(10);
    await a.sync.onSession(null);
    go();
    await tick(10);
    const left = JSON.parse(storage.get(DATA)!) as State;
    expect([left.spaces, left.shopping, left.cloud]).toEqual([[], [], undefined]);
  });

  it("signed out while one window waits for the other one to finish: nothing of the account comes back", async () => {
    const a = await openWindow(), b = await openWindow();
    partnerAdds("Eggs");
    const go = holdBack((q) => q.table === "events" && q.action === "select");
    void b.sync.syncNow();
    await tick(10);
    void a.sync.syncNow();
    await tick(10);
    await Promise.all([a, b].map((w) => w.sync.onSession(null)));
    go();
    await tick(3000);
    const left = JSON.parse(storage.get(DATA)!) as State;
    expect([left.spaces, left.shopping, left.cloud]).toEqual([[], [], undefined]);
  });

  it("a window that missed the news shows them when it is looked at again", async () => {
    const a = await openWindow(), b = await openWindow();
    const wake = asleep(b);
    offline();
    a.store.actions.addShopping(HOME, ["Milk"]);
    await tick(400);
    expect(list(b)).toEqual([]);
    let told = false;
    b.store.subscribe(() => { told = true; });
    wake();
    expect([list(b), told]).toEqual([["Milk"], true]);
  });
});

/** A small stand-in for the browser's Web Locks: whoever asks waits for the ones before, or takes over. */
function fakeLocks() {
  let holder: { lose: (e: unknown) => void } | null = null;
  const waiting: (() => void)[] = [];
  const abort = () => new DOMException("the lock is gone", "AbortError");
  return {
    request(_name: string, opts: { signal?: AbortSignal; steal?: boolean }, run: () => Promise<unknown>) {
      return new Promise((ok, no) => {
        const take = () => {
          const me = { lose: no };
          holder = me;
          Promise.resolve().then(run).then(ok, no).finally(() => { if (holder === me) { holder = null; waiting.shift()?.(); } });
        };
        if (opts.steal) { holder?.lose(abort()); return take(); }
        if (!holder) return take();
        waiting.push(take);
        opts.signal?.addEventListener("abort", () => { const i = waiting.indexOf(take); if (i >= 0) { waiting.splice(i, 1); no(abort()); } });
      });
    },
  };
}
