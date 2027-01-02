/**
 * Another time for a plan, on several phones at once (WCW-260): made-up evenings, each phone with its own planner, queue and
 * storage, syncing when it happens to. Two rules: a plan that somebody has put somewhere by hand stays there, whichever
 * phone was off meanwhile; and once everybody is through, nothing moves by itself any more and all of them see the same.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sayYes } from "./askAnswer";
import { settleOffers } from "./askOffer";
import { noteTaken, readSeen } from "./askSeen";
import { diffState, enqueue, mergePending, sortForFlush, type Op } from "./cloud/diff";
import { rowsToLocal, type CloudRows } from "./cloud/mapping";
import { atLocal } from "./dates";
import { takenOffers, waitingForMe } from "./domain/asks";
import { lighterDay, makeLighter, putBack, stillAsked, suggested, takeLateYes, type LowDay } from "./lowBattery";
import { dropLow, noteLow, parseLow } from "./lowDay";
import { changePlan } from "./savePlan";
import { actions, emptyState, getState, ME, replaceState, type State } from "./store";

const S = "sp", WED = "2026-12-30", NOW = atLocal(WED, "10:00"), MIN = 60_000, NAMES = ["Ana", "Ben", "Cyn", "Dan"];
const iso = (n: number) => new Date(n).toISOString(), hours = (from: string) => ({ start: atLocal(WED, from), end: atLocal(WED, "22:00") });
type Row = Record<string, string>;
let disk = new Map<string, string>();

/** What the account holds, with its two rules: a moved plan loses the others' answers, and who said what is theirs alone. */
class Account {
  asks: (Row & { item_ids?: unknown })[] = []; answers: Row[] = []; responses: Row[] = []; event = { start: hours("19:00").start, end: hours("19:00").end };
  constructor(readonly names: string[]) {}
  rows(me: string): CloudRows {
    const members = this.names.map((n) => ({ id: `m-${n}`, space_id: S, user_id: `u-${n}`, display_name: n, role: "member" })), none = { tasks: [], shopping: [], notes: [], polls: [], pollOptions: [], pollVotes: [], expenses: [], shares: [], settlements: [] };
    const availability = this.names.flatMap((n) => [{ id: `av-${n}`, space_id: S, member_id: `m-${n}`, starts_at: iso(atLocal("2027-01-02", "17:00")), ends_at: iso(atLocal("2027-01-02", "23:00")), status: "free" }]);
    const events = [{ id: "din", space_id: S, title: "Dinner", starts_at: iso(this.event.start), ends_at: iso(this.event.end), all_day: false, note: null, from_poll_id: null }];
    return { ...none, profile: { id: `u-${me}`, display_name: me, currency: "EUR" }, spaces: [{ id: S, name: "Crowd", kind: "friends", owner_id: "u-Ana", created_at: iso(0) }], members, events, availability, responses: this.responses, asks: this.asks, askAnswers: this.answers } as unknown as CloudRows;
  }
  take(op: Op, s: State, me: string) {
    const mine = `m-${me}`;
    if (op.kind === "event") {
      const e = s.events[0], is = e.start === this.event.start && e.end === this.event.end;
      if (op.op === "put" && op.edit && op.answer && e.rsvp?.[ME] && !is) return; // an answer to another time than it has
      if (!is && !(op.op === "put" && op.edit && op.answer)) { this.event = { start: e.start, end: e.end }; this.responses = this.responses.filter((r) => r.member_id === mine); }
      this.responses = [...this.responses.filter((r) => r.member_id !== mine), ...(e.rsvp?.[ME] ? [{ space_id: S, event_id: "din", member_id: mine, answer: e.rsvp[ME] }] : [])];
    }
    if (op.kind !== "ask") return;
    const a = s.asks.find((x) => x.id === op.id), asked = this.asks.find((x) => x.id === op.id);
    if (op.op === "del") { if (asked?.created_by === `u-${me}`) { this.asks = this.asks.filter((x) => x !== asked); this.answers = this.answers.filter((x) => x.ask_id !== op.id); } return; }
    if (a?.by === ME && !asked) this.asks.push({ id: a.id, space_id: S, item_kind: a.kind, item_ids: a.items, starts_at: a.start ? iso(a.start) : null, ends_at: a.end ? iso(a.end) : null, created_by: `u-${me}`, created_at: iso(a.at), reason: a.why ?? null } as unknown as Row);
    if (a && a.by !== ME && asked) this.answers = [...this.answers.filter((x) => x.ask_id !== a.id || x.member_id !== mine), ...(a.answers?.[ME] ? [{ space_id: S, ask_id: a.id, member_id: mine, answer: a.answers[ME] }] : [])];
  }
}
class Phone {
  state: State = emptyState(); queue: Op[] = []; disk = new Map<string, string>(); low?: LowDay;
  constructor(readonly db: Account, readonly name: string) { this.pull(); }
  do(f: (s: State) => void) { disk = this.disk; replaceState(this.state); const was = getState(); f(was); this.state = getState(); this.queue = enqueue(this.queue, diffState(was, this.state)); }
  pull() { this.state = { ...emptyState(), ...mergePending(rowsToLocal(this.db.rows(this.name), `u-${this.name}`).data as State, this.state, this.queue) } as State; }
  push() { for (const op of sortForFlush(this.queue.splice(0))) this.db.take(op, this.state, this.name); }
  /** The app is open for a moment: up, down, and what it does by itself. */
  open() {
    this.push(); this.pull();
    this.do(() => { const { back } = parseLow(disk.get("wcw-low-battery-v1") ?? null); if (back) takeLateYes(back.plans, Date.now(), true); });
    this.do(() => settleOffers(getState(), Date.now(), true));
    this.do((s) => { const seen = readSeen(); for (const a of takenOffers(s, Date.now())) if (!seen.taken(a.id)) { noteTaken(a.id); actions.answerEvent("din", "going"); } });
    this.push(); this.pull();
  }
  asked = () => waitingForMe(this.state, Date.now(), true);
  yes() { if (this.asked().length) this.do((s) => sayYes(s, waitingForMe(s, Date.now(), true)[0])); }
  lighter(how: "short" | "later") { if (!this.low) this.do((s) => { const l = lighterDay(s, Date.now(), true); this.low = makeLighter(l, { ...suggested(l), plans: { din: how } }, Date.now()); noteLow(`u-${this.name}`, this.low); }); }
  undo() { const { low } = this; this.low = undefined; if (low) this.do(() => { const late = stillAsked(low); putBack(low, Date.now()); dropLow(Date.now(), late); }); }
  /** Returns whether that was a move. */
  hand(to: { start: number; end: number }) { const e = this.state.events[0], moves = e.start !== to.start || e.end !== to.end; if (moves) this.do((s) => void changePlan(s.events[0], { ...s.events[0], ...to })); return moves; }
}
const dice = (seed: number) => (n: number) => { seed = (seed * 48271) % 2147483647; return seed % n; };
const at = (minute: number) => vi.setSystemTime(NOW + minute * MIN);

beforeEach(() => {
  vi.stubGlobal("localStorage", { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => void disk.set(k, v), removeItem: (k: string) => void disk.delete(k) });
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
/** Two to four people; the last phone is a second one of whoever is first. Sometimes one of them asked about the plan first. */
const evening = (r: (n: number) => number) => {
  at(0);
  const names = NAMES.slice(0, 2 + r(3)), db = new Account(names);
  if (r(2)) db.asks.push({ id: "first", space_id: S, item_kind: "event", item_ids: ["din"], created_by: `u-${names[r(names.length)]}`, created_at: iso(NOW - 60 * MIN) } as unknown as Row);
  return { db, phones: [...names, names[0]].map((n) => new Phone(db, n)) };
};

describe("another time for a plan, on several phones", () => {
  it("where a hand put it last it stays, also when the phone that had asked was off", () => {
    const r = dice(11), away: string[] = [];
    let hands = 0;
    for (let run = 0; run < 300; run++) {
      const { db, phones } = evening(r), [asker, ...others] = phones;
      asker.lighter(r(2) ? "short" : "later");
      for (const p of phones) p.open();
      let last = 0;
      for (let i = 1; i < 14; i++) {
        at(i);
        const p = others[r(others.length)];
        p.open();
        if (p.asked().length && r(3)) { p.yes(); last = 0; } else if (!r(3)) { const to = hours(r(3) ? "19:00" : "20:00"); if (p.hand(to)) { hands++; last = to.start; } }
        p.open();
      }
      at(40);
      for (let k = 0; k < 4; k++) for (const p of phones) p.open();
      if (last && (db.event.start !== last || db.event.end !== hours("19:00").end)) away.push(`evening ${run}`);
    }
    expect(hands).toBeGreaterThan(300);
    expect(away).toEqual([]);
  }, 20_000);

  it("nothing moves by itself for ever, and everybody sees the same", () => {
    const r = dice(5), restless: string[] = [];
    for (let run = 0; run < 300; run++) {
      const { db, phones } = evening(r);
      for (let i = 1; i < 24; i++) {
        at(i);
        const p = phones[r(phones.length)];
        [() => p.open(), () => p.open(), () => p.push(), () => p.lighter(r(2) ? "short" : "later"), () => p.undo(), () => p.yes(), () => p.yes(), () => r(2) && p.hand(hours("20:00"))][r(8)]();
      }
      const seen: string[] = [];
      for (let k = 0; k < 8; k++) { for (const p of phones) p.open(); seen.push(JSON.stringify([db.event, db.asks.length, db.responses.length])); }
      if (new Set(seen.slice(3)).size > 1 || new Set(phones.map((p) => p.state.events[0].start + p.state.events[0].end)).size > 1) restless.push(`evening ${run}`);
    }
    expect(restless).toEqual([]);
  }, 20_000);
});
