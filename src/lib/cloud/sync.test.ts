import { describe, expect, it } from "vitest";
import { emptyState, type State } from "../store";
import { diffState, enqueue, mergePending, remapSpace, sortForFlush } from "./diff";
import { availabilityRow, expenseArgs, othersWithAccount, pollRows, rowsToLocal, taskRow, type CloudRows } from "./mapping";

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
});

describe("local -> rows", () => {
  const me = { [S]: MY };
  it("translates 'me' back to my member row in that space", () => {
    expect(availabilityRow({ id: "a", spaceId: S, memberId: "me", start: 0, end: 3_600_000, status: "free" }, me).member_id).toBe(MY);
    const args = expenseArgs({ id: "e", spaceId: S, title: "x", paidBy: "me", currency: "EUR", totalMinor: 3, date: "2026-12-10", shares: [{ memberId: "me", amountMinor: 2 }, { memberId: JAMIE, amountMinor: 1 }] }, me);
    expect(args.p_paid_by).toBe(MY);
    expect(args.p_shares).toEqual([{ member_id: MY, amount_minor: 2 }, { member_id: JAMIE, amount_minor: 1 }]);
    const { votes, options } = pollRows({ id: "p", spaceId: S, question: "?", createdAt: 0, options: [{ id: "o", label: "Fri", votes: ["me", JAMIE] }, { id: "o2", label: "Sat", votes: [] }] }, me);
    expect(votes.map((v) => v.member_id)).toEqual([MY, JAMIE]);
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

  it("plain tasks send no repeat field, so they sync before the repeat column exists", () => {
    expect("repeat" in taskRow({ id: "t", spaceId: S, title: "Bins", done: false, createdAt: 0 }, me)).toBe(false);
    const { data } = rowsToLocal(rows({ tasks: [{ id: "t", space_id: S, title: "Bins", due_on: null, assignee_id: null, done: false, repeat: { every: "fortnight" } as never }] }), U);
    expect(data.tasks[0].repeat).toBeUndefined();
  });
});

describe("diff and outbox", () => {
  const base = withData({
    spaces: [{ id: S, name: "Home", kind: "household", owner: "me", createdAt: 0, members: [{ id: "me", name: "Alex" }, { id: JAMIE, name: "Jamie" }] }],
    tasks: [{ id: "t1", spaceId: S, title: "Bins", done: false, createdAt: 0 }],
  });

  it("emits a put for changed rows and a del for removed rows", () => {
    const next = { ...base, tasks: [{ ...base.tasks[0], done: true }, { id: "t2", spaceId: S, title: "Dishes", done: false, createdAt: 0 }] };
    expect(diffState(base, next)).toEqual([{ kind: "task", id: "t1", op: "put" }, { kind: "task", id: "t2", op: "put" }]);
    expect(diffState(next, { ...next, tasks: [] })).toEqual([{ kind: "task", id: "t1", op: "del" }, { kind: "task", id: "t2", op: "del" }]);
  });

  it("never uploads my own member row and lets the database cascade a deleted space", () => {
    const renamed = { ...base, profile: { ...base.profile, name: "Al" }, spaces: base.spaces.map((s) => ({ ...s, members: s.members.map((m) => (m.id === "me" ? { ...m, name: "Al" } : m)) })) };
    expect(diffState(base, renamed)).toEqual([{ kind: "profile", id: "me", op: "put" }]);
    expect(diffState(base, { ...base, spaces: [], tasks: [] })).toEqual([{ kind: "space", id: S, op: "del" }]);
  });

  it("coalesces repeated changes and uploads parents first", () => {
    let q = enqueue([], [{ kind: "task", id: "t", op: "put" }, { kind: "space", id: S, op: "put" }]);
    q = enqueue(q, [{ kind: "task", id: "t", op: "del" }]);
    expect(q).toHaveLength(2);
    expect(sortForFlush(q).map((o) => `${o.kind}:${o.op}`)).toEqual(["space:put", "task:del"]);
  });

  it("export of the whole device becomes an import queue", () => {
    const ops = diffState(emptyState(), base);
    expect(ops).toContainEqual({ kind: "space", id: S, op: "put" });
    expect(ops).toContainEqual({ kind: "member", id: JAMIE, op: "put", spaceId: S });
    expect(ops).toContainEqual({ kind: "task", id: "t1", op: "put" });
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

  it("remaps a space id everywhere once the server assigns it", () => {
    const local = withData({ spaces: [{ id: "tmp", name: "Trip", kind: "travel", owner: "me", createdAt: 0, members: [] }], notes: [{ id: "n", spaceId: "tmp", text: "x", createdAt: 0 }] });
    const out = remapSpace(local, "tmp", S);
    expect(out.spaces[0].id).toBe(S);
    expect(out.notes[0].spaceId).toBe(S);
  });
});
