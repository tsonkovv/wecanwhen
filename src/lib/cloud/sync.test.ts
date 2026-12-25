import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emptyState, type State } from "../store";
import { diffState, enqueue, mergePending, remapSpace, sortForFlush } from "./diff";
import { availabilityRow, expenseArgs, mealRow, mealTemplateRow, othersWithAccount, pollRows, rowsToLocal, taskRow, type CloudRows } from "./mapping";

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
    const { data } = rowsToLocal(rows({ events: [ev], responses: [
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
    // A painted name (Pro spaces) goes along; without one the column is not sent at all.
    expect(availabilityRow({ id: "a", spaceId: S, memberId: "me", start: 0, end: 3_600_000, status: "busy", label: "Gym" }, me).label).toBe("Gym");
    expect("label" in availabilityRow({ id: "a", spaceId: S, memberId: "me", start: 0, end: 3_600_000, status: "busy" }, me)).toBe(false);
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
    expect(diffState(withPoll, added)).toEqual([{ kind: "poll", id: "p1", op: "put" }]);
    expect(diffState(withPoll, voted)).toEqual([{ kind: "poll", id: "p1", op: "put" }]);
    expect(diffState(withPoll, edited)).toEqual([{ kind: "poll", id: "p1", op: "put", prune: true }]);
    // a vote after an edit that hasn't uploaded yet keeps the removal
    const q = enqueue(enqueue([], diffState(withPoll, edited)), [{ kind: "poll", id: "p1", op: "put" }]);
    expect(q).toEqual([{ kind: "poll", id: "p1", op: "put", prune: true }]);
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

/* ---------------- sync engine against an in-memory database (WCW-036) ---------------- */

type Row = Record<string, unknown>;
type Res = { data?: unknown; error?: { message: string; code?: string } | null; status?: number };
interface Call { table: string; action: string; payload?: unknown; filters: [string, string, unknown][] }

/** True when this text stands anywhere in what is sent. */
const says = (v: unknown, text: string): boolean => v === text || (!!v && typeof v === "object" && Object.values(v).some((x) => says(x, text)));

/** Just enough of supabase-js for sync.ts: tables in memory, the two poll/event foreign keys enforced. */
class FakeDb {
  tables: Record<string, Row[]> = {};
  calls: Call[] = [];
  /** Return a result to override the default behaviour of one request. */
  hook: ((call: Call) => Res | void) | null = null;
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
    const fail = { error: { code: "23503", message: `insert or update on table "${table}" violates foreign key constraint` }, status: 409 };
    if (table === "events" && row.from_poll_id && !this.rows("polls").some((p) => p.id === row.from_poll_id)) return fail;
    if (table === "polls" && row.event_id && !this.rows("events").some((e) => e.id === row.event_id)) return fail;
    return null;
  }
  run(q: Query): Res {
    const call: Call = { table: q.table, action: q.action, payload: q.payload, filters: q.filters };
    this.calls.push(call);
    // "me" is a word of this app, no id: Postgres refuses it, and inside a JSON column everybody would read it as themselves (WCW-236)
    if (says(q.payload, "me")) return { data: null, error: { code: "22P02", message: 'invalid input syntax for type uuid: "me"' }, status: 400 };
    const over = this.hook?.(call);
    if (over) return { data: null, error: null, status: 200, ...over };
    const match = (r: Row) => q.filters.every(([op, col, v]) => (op === "eq" ? r[col] === v : op === "is" ? (r[col] ?? null) === v : op === "in" ? (v as unknown[]).includes(r[col]) : op === "notin" ? !(v as unknown[]).includes(r[col]) : true));
    const key = (r: Row) => (r.id as string) ?? (r.member_id ? `${r.option_id ?? r.event_id}|${r.member_id}` : (r.space_id as string));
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
        this.tables[q.table] = t.filter((r) => !found.includes(r));
        return { data: found, error: null, status: 200 };
      }
    }
    return { data: null, error: null, status: 200 };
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
  gt() { return this; }
  order() { return this; }
  range() { return this; }
  maybeSingle() { this.one = true; return this; }
  single() { this.one = true; return this; }
  then<A, B>(ok: (r: Res) => A, bad?: (e: unknown) => B) { return Promise.resolve().then(() => this.db.run(this)).then(ok, bad); }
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
    await bootSignedOut(linked());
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

  it("drops a change the server refuses for good (fix 2)", async () => {
    db.hook = (c) => (c.table === "tasks" && c.action === "upsert" ? { error: { code: "23514", message: "violates check constraint" }, status: 400 } : undefined);
    await boot(linked(), [{ kind: "task", id: T1, op: "put" }]);
    expect(outbox()).toEqual([]);
    expect(heldOps()).toEqual([]);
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
    store.actions.answerEvent(E, "me", "going");
    await sync.syncNow();
    expect(db.rows("event_responses")).toEqual([{ space_id: S, event_id: E, member_id: MY, answer: "going" }]);
    store.actions.answerEvent(E, "me", "no");
    await sync.syncNow();
    expect(db.rows("event_responses")).toMatchObject([{ member_id: MY, answer: "no" }]);
    store.actions.answerEvent(E, "me", null);
    await sync.syncNow();
    expect(db.rows("event_responses")).toEqual([]);
    expect(outbox()).toEqual([]);
  });

  it("keeps plans syncing and answers on this device before the who's-in table exists", async () => {
    const start = Date.parse("2026-12-19T18:00:00Z");
    const missing = { error: { code: "PGRST205", message: "Could not find the table 'public.event_responses' in the schema cache" }, status: 404 };
    db.hook = (c) => (c.table === "event_responses" ? missing : undefined);
    await boot(linked());
    const E = store.actions.addEvent({ spaceId: S, title: "Dinner", start, end: start + 7_200_000, allDay: false });
    store.actions.answerEvent(E, "me", "going");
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
