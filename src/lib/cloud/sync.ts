"use client";
/**
 * Multi-device sync (WCW-009). The device stays the working copy (fast,
 * offline). Every local action is turned into operations in a persisted
 * outbox, uploaded in order when online, and the device then pulls the
 * spaces it belongs to. Realtime changes from other members trigger a pull.
 * Row-level security in the database decides what each account may see/do.
 * Several windows of the app on one device share the data and the outbox and
 * take turns, one cycle at a time (WCW-233).
 */
import { useSyncExternalStore } from "react";
import type { RealtimeChannel, Session, SupabaseClient } from "@supabase/supabase-js";
import { AUTH_KEY, cloud } from "./client";
import { MEALS } from "../domain/mealFlag";
import { COSTS_TOGETHER } from "../domain/costsTogether";
import { alreadyIn, type InviteNames } from "../domain/inviteLink";
import { othersWithAccount } from "../domain/people";
import { activeLang, langPath, tr, trn } from "../i18n";
import { inviteProblem, isDeadLink } from "../inviteProblem";
import { forgetInvitesSent } from "../invitesSent";
import { forgetJoinedLinks } from "../joinedLinks";
import { forgetBuys } from "../buys";
import { bringBackKept, setAsideKept } from "../kept";
import { forgetSeen } from "../seenLists";
import { canCreateSharedSpace } from "../domain/entitlements";
import { spaceLabel } from "../spaceName";
import { actions, emptyState, getState, latestState, onLocalChange, onOthersSave, onRetrySave, ownedSharedCount, planTitle, replaceState, reportOutboxSaved, reportWaiting, saveFailedNow, spaceCapText, spaceMemberCap, uid as makeId, type Budget, type CalEvent, type Expense, type State, type Task } from "../store";
import { pickProfileName } from "./displayName";
import { KEEP_DAYS, PLAN_KEEP_DAYS, trimActivity } from "../domain/activity";
import type { Ask } from "../domain/asks";
import { joinBudget, type BudgetChange } from "../domain/budget";
import { DROP_IT_IN } from "../domain/dropFlag";
import { TOGETHER_SCORE } from "../domain/scoreFlag";
import { COLLECTIONS, contentsOf, diffState, enqueue, mergePending, MY_ANSWER, opKey, opMark, remapSpace, sortForFlush, type ItemKind, type Op } from "./diff";
import {
  activityRow, availabilityRow, budgetOf, budgetRow, costArgs, eventRow, expenseArgs, isUuid, LOCAL_ME, noteRow, outId, pollRows, responseRow, rowsToLocal, settlementRow, shopRow, taskRow, BUDGET_LATER_COLUMNS, DETAIL_COLUMNS, SHOP_WHO_COLUMNS, TASK_WHO_COLUMNS, type ActivityRow, type BudgetRow, type ShopRow, type TaskRow,
  type CloudRows, type GuestVoteRow, type MeMap, type EventRow, type ResponseRow, mealRow, mealTemplateRow, type MealRow, type MealTemplateRow, type ThanksRow, askAnswerRow, askRow, type AskAnswerRow, type AskRow,
} from "./mapping";

/* ---------------- status ---------------- */

export interface SyncStatus {
  phase: "off" | "syncing" | "synced" | "offline" | "error";
  pending: number;
  /** Changes the server kept refusing for an unknown reason, and new things it has no place for: kept on this device, not uploaded (WCW-036, WCW-237, WCW-245). */
  held: number;
  /** What nobody else can see: ids of new spaces, people, costs and so on that wait here. */
  onlyHere: string[];
  lastSync?: number;
  error?: string;
}
let status: SyncStatus = { phase: "off", pending: 0, held: 0, onlyHere: [] };
const statusListeners = new Set<() => void>();
function setStatus(p: Partial<SyncStatus>) {
  const onlyHere = refusedOnce().filter(isNew).map((o) => o.id);
  status = { ...status, ...p, pending: queue.length, held: held.length, onlyHere };
  reportWaiting(onlyHere);
  statusListeners.forEach((l) => l());
}
export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(
    (cb) => { statusListeners.add(cb); return () => statusListeners.delete(cb); },
    () => status,
    () => status,
  );
}
/** This device has what the account has. Something that waits here because there is no place for it doesn't change that. */
export const isUpToDate = (s: SyncStatus) => !!s.lastSync && (s.phase === "synced" || (s.phase === "error" && s.held > 0));

/* ---------------- outbox ---------------- */

const QKEY = "wcw-outbox-v1";
/**
 * Dead letters: ops given up on after repeated unexplained failures, and new things the account has no
 * place for (WCW-237, WCW-245). Their local rows are kept. They get another try at each start and with "Sync now".
 */
const HKEY = "wcw-outbox-held-v1";
let queue: Op[] = [];
let held: Op[] = [];
/** False while the outbox exists only in memory (storage full or blocked). */
let outboxSaved = true;
/**
 * What was dealt with in the last minute, sent or refused for good, and with it every earlier change to the
 * same row. Tells the window that made a change that it is not lost (see catchUp).
 */
const DKEY = "wcw-outbox-done-v1";
interface Done { key: string; n: string; at: number }
let done: Done[] = [];
/** The three lists as this window last read or wrote them. Anything else in storage came from another window. */
let known: (string | null)[] = [null, null, null];
function parseList<T>(raw: string | null): T[] {
  try {
    const v = JSON.parse(raw ?? "[]") as unknown;
    return Array.isArray(v) ? (v as T[]) : [];
  } catch { return []; }
}
/**
 * Every window of the app on this device works with the same data and the same outbox, each from its own copy
 * in memory. So whoever is about to change them looks again first: another window may have added something, or
 * sent something (WCW-233).
 */
function reread() {
  latestState();
  let now = known;
  try { if (outboxSaved) now = [QKEY, HKEY, DKEY].map((k) => localStorage.getItem(k)); } catch { /* only this window knows it */ }
  if (now[2] !== known[2]) done = parseList(now[2]);
  made = notDone(made.filter(isFresh));
  if (now[0] !== known[0]) queue = afterMine(parseList(now[0]));
  if (now[1] !== known[1]) held = parseList(now[1]);
  known = now;
  queue = notDone(queue);
  held = notDone(held);
  for (const { n } of [...queue, ...done]) lastMark = Math.max(lastMark, madeAt(n)); // what is done here next comes later
}
/**
 * Two windows can save within the same few milliseconds, and the later save brings back what the earlier one
 * took off the outbox. So nothing that was dealt with goes up again.
 */
function notDone<T extends Op>(ops: T[]): T[] {
  const upTo = new Map<string, string>();
  for (const d of done) if (d.n > (upTo.get(d.key) ?? "")) upTo.set(d.key, d.n);
  return ops.filter((o) => !o.n || o.n > (upTo.get(opKey(o)) ?? ""));
}
/**
 * Another window may change a row before it has heard of a change made here. Its change follows mine all the
 * same: or something new would count as there already, and never go up (WCW-234).
 */
function afterMine(ops: Op[]): Op[] {
  const mine = new Map(made.map((o) => [opKey(o), o]));
  return ops.map((o) => { const was = mine.get(opKey(o)); return was ? enqueue([was], [o])[0] : o; });
}
/** Says that changes were dealt with. */
function settle(ops: Op[]) {
  const at = Date.now();
  done = [...done.filter((d) => at - d.at < 2 * JUST_NOW), ...ops.map((op) => ({ key: opKey(op), n: op.n ?? "", at }))].slice(-1000);
  try {
    const json = JSON.stringify(done);
    put(DKEY, json);
    known[2] = json;
  } catch { /* storage full: saveQueue() says so */ }
}
const put = (key: string, value: string | null) => (value === null ? localStorage.removeItem(key) : localStorage.setItem(key, value));
/** Persists the outbox. Returns false (and raises the QA-07 warning) when it could not be stored. */
function saveQueue(): boolean {
  let ok = true;
  const now = [JSON.stringify(queue), held.length ? JSON.stringify(held) : null];
  try {
    put(QKEY, now[0]);
    put(HKEY, now[1]);
    known = [...now, known[2]];
  } catch { ok = false; }
  outboxSaved = ok;
  reportOutboxSaved(ok);
  setStatus({});
  return ok;
}

/** Queues changes made here. A newer change to a held row replaces the held one, and carries what that one still had to say. */
function add(ops: Op[]) {
  if (!ops.length) return;
  reread();
  const n = newMark(), keys = new Set(ops.map(opKey));
  const isAbout = (o: Op) => keys.has(opKey(o));
  const again = held.filter((h) => isAbout(h) || held.some((o) => isAbout(o) && isOldOf(o, h)));
  const before = made.filter(isAbout); // another window's save may have left these off a moment ago
  queue = enqueue(enqueue(queue, [...again.map(retried), ...before]), ops.map((o) => ({ ...o, n })));
  held = held.filter((h) => !again.includes(h));
  saveQueue();
  made = enqueue(made, queue.filter(isAbout));
  left = getState();
}

/** The changes this upload has tried. */
let tried = new Set<string>();
/** What was held back gets another try, also in an upload that has tried it already. */
function tryAgain() {
  reread();
  if (!held.length) return;
  for (const o of held) tried.delete(opMark(o));
  queue = enqueue(held.map(retried), queue);
  held = [];
  saveQueue();
}
const retried = (o: Op): Op => ({ ...o, again: true });
/** What the account didn't take the last time: held back, or on its way once more. */
const refusedOnce = () => [...held, ...queue.filter((o) => o.again)];

/** Makes a space the account doesn't have yet (not a new name for one it has). */
const isNewSpace = (op: Op) => op.kind === "space" && op.op === "put" && !getState().cloud?.me[op.id];
/** New spaces the account didn't take: they are on this device only, with everything in them (WCW-237). */
const heldSpaces = () => held.filter(isNewSpace);
/** Something new: while it waits, nobody else can see it. */
const isNew = (op: Op) => (op.kind === "space" ? isNewSpace(op) : op.kind !== "profile" && op.op === "put" && !op.edit);
/** People the account didn't take: their space has no seat for them (WCW-245). */
const heldPeople = () => held.filter((o) => o.kind === "member" && o.op === "put");
/** What somebody said about a plan that has passed (WCW-261). */
const isAboutPlan = (op: Op) => op.kind === "activity" && getState().activity.some((a) => a.id === op.id && a.list === "plans");
/** Goes up in one step, so a refusal means that nothing of it is there. */
const IN_ONE_STEP = new Set<Op["kind"]>(["space", "member", "availability", "task", "shopping", "note", "expense", "settlement", "meal", "mealTemplate"]);
/**
 * The account refused it for good: does it stay on this device, or does the shared copy win? Something new has no
 * shared copy: a space there is no room for (WCW-237), somebody a space has no seat for, and what names them
 * (WCW-245). A corrected cost has one, the cost as it was. It stays only when it waits for somebody as well.
 */
function staysHere(op: Op): boolean {
  if (isAboutPlan(op)) return true;
  if (!isNew(op) || !IN_ONE_STEP.has(op.kind)) return false;
  if (!op.corrects) return true;
  const cost = getState().expenses.find((x) => x.id === op.id);
  return !!cost && heldPeople().some((o) => o.id === cost.paidBy || cost.shares.some((x) => x.memberId === o.id));
}

/** Signed-in account (from the session). */
let sessionUid: string | null = null;
/** Its email, only to tell a name someone chose from the email fallback (./displayName.ts). Never stored. */
let sessionEmail: string | null = null;
/** Account this device's data is linked to: set only after link() succeeded for sessionUid. */
let userId: string | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let running: Promise<void> | null = null;
let rerun = false;
let wired = false;
let channel: RealtimeChannel | null = null;
/** No uploads before this time after a failure that may pass (server busy, session refresh). */
let backoffUntil = 0;
let retryNote: string | undefined;
let linkAttempts = 0;

/**
 * How an upload failure is handled (WCW-036):
 * network: offline, keep everything; auth: session expired, keep and retry after refresh;
 * retry: the server may accept it later; permanent: the server refuses this change, drop it
 * (the shared copy wins); unknown: retry a few times, then hold it on this device.
 */
export type FailureKind = "network" | "auth" | "retry" | "permanent" | "unknown";
export class SyncError extends Error {
  constructor(readonly kind: FailureKind, message: string) { super(message); }
}
/** Attempts before an op is moved to the held list. */
export const RETRY_CAP = 10;
export const UNKNOWN_CAP = 5;
const MAX_BACKOFF = 5 * 60_000;
const backoffDelay = (attempts: number) => Math.min(1000 * 2 ** Math.max(attempts, 1), MAX_BACKOFF);

/**
 * From here on every change on this device goes into the outbox. The app starts it with the session; a page outside
 * it that writes calls it before it does: what the outbox doesn't know, the next download takes away again (WCW-252).
 */
export function wire() {
  if (wired || typeof window === "undefined") return;
  wired = true;
  reread();
  onLocalChange((prev, next) => {
    if (!next.cloud) return;
    const ops = diffState(prev, next);
    if (!ops.length) return;
    add(ops);
    schedule(300);
  });
  onOthersSave(catchUp);
  window.addEventListener("storage", (e) => {
    if (e.key === QKEY) catchUp();
  });
  onRetrySave(() => { if (!outboxSaved && saveQueue()) schedule(0); });
  window.addEventListener("online", () => schedule(0));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    catchUp(); // a sleeping window isn't told what others saved
    schedule(0);
  });
  setInterval(() => schedule(0), 60_000);
}

/* ---------------- several windows ---------------- */

/** The mark of a change made now: when, and in which window. A later one sorts after an earlier one. */
const HERE = makeId().slice(0, 8);
let lastMark = 0;
function newMark(): string {
  lastMark = Math.max(Date.now(), lastMark + 1);
  return `${lastMark.toString(36)}-${HERE}`;
}
const madeAt = (mark?: string) => parseInt(mark ?? "0", 36) || 0;
const isWithin = (ms: number, o: Op) => Math.abs(Date.now() - madeAt(o.n)) < ms; // the clock may have been set back

/**
 * Changes made in this window a moment ago, and the data as the last of them left it. One that was changed
 * again in another window (`past`) doesn't come back.
 */
let made: (Op & { past?: boolean })[] = [];
let left: State | null = null;
const JUST_NOW = 30_000;
const isFresh = (o: Op) => isWithin(JUST_NOW, o);
/** Another window's change of a moment ago: that one may still be putting it back, and sends it itself. */
const SETTLE = 2000;
const isSettling = (o: Op) => !!o.n && !o.n.endsWith(HERE) && isWithin(SETTLE, o);

function forgetMade() {
  made = [];
  left = null;
}

/**
 * The data as it is now, with what other windows did and with nothing lost that was done in this one.
 *
 * When two windows save within the same few milliseconds, the later save lacks the change of the earlier
 * one. Browsers tell each window about the other's saves, so the one that made the change puts it back:
 * as soon as it hears of the save, or reads it for another reason.
 */
function catchUp(): State {
  reread();
  const stored = getState();
  let next = stored;
  let lost: Op[] = [];
  if (left && left.cloud?.userId !== stored.cloud?.userId) forgetMade(); // signed out over there, or another account
  if (left) {
    const mine = left;
    const waiting = new Map([...held, ...queue].map((o) => [opKey(o), o.n ?? ""]));
    // the later change to the same thing counts, whichever window made it
    made = made.map((o) => (o.n! < (waiting.get(opKey(o)) ?? "") ? { ...o, past: true } : o));
    // and what is in a space that is gone meanwhile went with it
    const spaces = new Set([...stored.spaces.map((s) => s.id), ...made.filter((o) => o.kind === "space" && o.op === "put" && !o.past).map((o) => o.id)]);
    made = made.filter((o) => { const at = spaceOf(o, mine); return !at || spaces.has(at); });
    const last = made.filter((o) => !o.past);
    if (last.length) next = { ...stored, ...mergePending(stored, mine, last), ...(last.some((o) => o.kind === "profile") ? { profile: mine.profile } : {}) };
    lost = last.filter((o) => waiting.get(opKey(o)) !== o.n);
  }
  if (next !== stored && !sameState(stored, next)) replaceState(next);
  queue = enqueue(queue, lost);
  if (JSON.stringify(queue) !== (known[0] ?? "[]")) saveQueue();
  else if (status.pending !== queue.length || status.held !== held.length) setStatus({});
  if (lost.length) schedule(300);
  return getState();
}

/** The space a change belongs to, if it is about something in one. */
function spaceOf(op: Op, s: State): string | undefined {
  if (op.kind === "space" || op.kind === "profile") return undefined;
  if (op.kind === "member") return op.spaceId;
  return (s[COLLECTIONS[op.kind]] as { id: string; spaceId: string }[]).find((x) => x.id === op.id)?.spaceId;
}

/* ---------------- cycles ---------------- */

export function schedule(delay = 0) {
  if (!sessionUid) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => { timer = null; void runCycles(); }, delay);
}

/** One upload + download now: at a start, and when the person asks. What was held back gets another try too. */
export function syncNow(): Promise<void> {
  tryAgain();
  return runCycles();
}

/** Runs one upload + download cycle (serialized). */
async function runCycles(): Promise<void> {
  if (running) { rerun = true; return running; }
  running = (async () => {
    do {
      rerun = false;
      await cycle();
    } while (rerun);
  })().finally(() => { running = null; });
  return running;
}

/** What stays on this device only, and why, for the line about syncing (it ends the sentence itself). */
function heldNote(): string | undefined {
  if (!held.length) return undefined;
  const s = getState();
  const here = held.filter(isNew).map((o) => nameOf(o, s)).filter((x) => !!x);
  if (!here.length) return trn(held.length, "{n} change couldn’t be uploaded and stays on this device only", "{n} changes couldn’t be uploaded and stay on this device only");
  const rest = here.length - 3, list = here.slice(0, 3).join(", ");
  const said = tr("Only on this device: {names}", { names: rest > 0 ? trn(rest, "{list} and {n} more", "{list} and {n} more", { list }) : list });
  const why = heldSpaces().length && !hasRoom() ? sentence(spaceCapText()) : noSeatText(heldPeople()[0]?.spaceId);
  return why ? `${said}. ${why}` : said;
}
/** What a change is about, by its name. */
function nameOf(op: Op, s: State): string | undefined {
  if (op.kind === "profile") return undefined;
  const sp = s.spaces.find((x) => x.id === (op.kind === "member" ? op.spaceId : op.id));
  if (op.kind === "space") return sp && spaceLabel(sp);
  if (op.kind === "member") return sp?.members.find((m) => m.id === op.id)?.name;
  const item = (s[COLLECTIONS[op.kind]] as { id: string; title?: string; question?: string }[]).find((x) => x.id === op.id);
  return item?.title ?? item?.question;
}
/**
 * Why the account has no seat for somebody in this space (WCW-245). It counts what this device doesn't
 * know of: an invite link for somebody new counts as a person until it is used or runs out.
 */
export function noSeatText(spaceId: string | undefined): string | undefined {
  const s = getState(), sp = s.spaces.find((x) => x.id === spaceId);
  if (!sp) return undefined;
  const seated = sp.members.length - refusedOnce().filter((o) => o.kind === "member" && o.op === "put" && o.spaceId === sp.id).length;
  return seated < spaceMemberCap(s, sp.id) ? tr("{space} is full: an unused invite link counts as a person for 7 days", { space: spaceLabel(sp) }) : tr("{space} is full", { space: spaceLabel(sp) });
}
/** Is there room in the account for one more shared space? The ones waiting here don't take any. */
const hasRoom = () => canCreateSharedSpace(ownedSharedCount(getState()) - heldSpaces().length).allowed;
/** Texts about syncing are put into a sentence, which brings its own full stop. */
const sentence = (text: string) => text.replace(/\.$/, "");

async function cycle() {
  const c = await cloud()?.catch(() => null);
  const uid = sessionUid;
  if (!c || !uid) return;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return setStatus({ phase: "offline" });
  setStatus({ phase: "syncing" });
  await inTurn(async () => {
    if (sessionUid !== uid) return; // signed out while waiting
    try {
      if (userId !== uid && !(await ensureLinked(c, uid))) return;
      const err = Date.now() < backoffUntil ? retryNote : await flush(c);
      if (!outboxSaved) {
        // Pending changes exist only in memory: don't overwrite this device's data until they are stored.
        return setStatus({ phase: "error", error: "Changes waiting to upload could not be saved on this device" });
      }
      await pull(c);
      if (overtaken) return schedule(1000);
      const note = err ?? heldNote();
      setStatus({ phase: note ? "error" : "synced", lastSync: Date.now(), error: note });
    } catch (e) {
      reportFailure(e);
    }
  });
}

/* ---------------- one window at a time ---------------- */

const TURN = "wcw-sync";
/** How long a window waits for its turn before it looks whether the one that has it is still awake. */
export const TURN_WAIT = 15_000;
/** The window at work says so every few seconds. One that fell asleep in the middle (a phone does that) can't. */
const AWAKE = "wcw-sync-awake";
const BEAT = 3000;
/** Another window took over because this one seemed asleep: it stops at its next step. */
let overtaken = false;

/**
 * Windows of the app on one device take turns to upload and download (WCW-233). Two at once would make
 * a new space twice, or drop what the other one has just sent. Browsers without locks go ahead as before.
 */
async function inTurn(run: () => Promise<void>): Promise<void> {
  const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
  if (!locks) return run();
  let work: Promise<void> | undefined;
  const go = () => (work = atWork(run));
  for (let steal = false; ;) {
    const patience = new AbortController();
    const timer = steal ? undefined : setTimeout(() => patience.abort(), TURN_WAIT);
    try {
      return await locks.request(TURN, steal ? { steal } : { signal: patience.signal }, () => { clearTimeout(timer); return go(); });
    } catch {
      clearTimeout(timer);
      if (work) { overtaken = true; return work; }
      if (!patience.signal.aborted) return go(); // no locks to be had here
      steal = !someoneAwake();
    }
  }
}

async function atWork(run: () => Promise<void>) {
  overtaken = false;
  const say = (awake: boolean) => { try { if (!overtaken) put(AWAKE, awake ? String(Date.now()) : null); } catch { /* then the others wait TURN_WAIT at most */ } };
  say(true);
  const beat = setInterval(() => say(true), BEAT);
  try {
    await run();
  } finally {
    clearInterval(beat);
    say(false);
  }
}

function someoneAwake() {
  try { return Math.abs(Date.now() - Number(localStorage.getItem(AWAKE))) < 3 * BEAT; } catch { return false; } // the clock may have been set back
}

function reportFailure(e: unknown) {
  const err = asSyncError(e);
  if (err.kind === "network") setStatus({ phase: "offline" });
  else setStatus({ phase: "error", error: err.kind === "retry" || err.kind === "unknown" || err.kind === "auth" ? `${err.message}. Retrying shortly` : err.message });
}

function backoff(attempts: number) {
  const delay = backoffDelay(attempts);
  backoffUntil = Date.now() + delay;
  schedule(delay);
}

/* ---------------- session lifecycle ---------------- */

let sessionChain: Promise<void> = Promise.resolve();

/** Called whenever the account session changes (see CloudSync). Calls run one after another. */
export function onSession(session: Session | null): Promise<void> {
  const run = sessionChain.then(() => handleSession(session));
  sessionChain = run.catch(() => {});
  return run;
}

async function handleSession(session: Session | null) {
  wire();
  if (!session) {
    if (sessionUid) await stop();
    else forgetEndedAccount();
    return;
  }
  const uid = session.user.id;
  sessionEmail = session.user.email ?? null;
  if (sessionUid === uid) return;
  if (sessionUid) await detach(); // another account without a sign-out in between: link() handles the data
  sessionUid = uid;
  linkAttempts = 0;
  backoffUntil = 0;
  await syncNow();
}

/** Links this device to the account; only then are uploads and downloads allowed. Retried on the next cycle. */
async function ensureLinked(c: SupabaseClient, uid: string): Promise<boolean> {
  try {
    await link(c, uid);
  } catch (e) {
    reportFailure(e);
    linkAttempts += 1;
    if (asSyncError(e).kind !== "network") schedule(backoffDelay(linkAttempts));
    return false;
  }
  if (sessionUid !== uid) return false; // signed out or switched meanwhile
  userId = uid;
  linkAttempts = 0;
  if (!channel) {
    channel = c.channel(`wcw-sync-${uid}`)
      .on("postgres_changes", { event: "*", schema: "public" }, () => schedule(800))
      .subscribe();
  }
  return true;
}

async function detach() {
  sessionUid = null;
  sessionEmail = null;
  userId = null;
  backoffUntil = 0;
  retryNote = undefined;
  if (timer) { clearTimeout(timer); timer = null; }
  const ch = channel;
  channel = null;
  if (!ch) return;
  const c = await cloud()?.catch(() => null);
  try {
    if (c) await c.removeChannel(ch);
    else await ch.unsubscribe();
  } catch {}
}

async function stop() {
  await detach();
  // Signed out: remove the account's data from this device unless changes are still waiting to upload.
  const who = catchUp().cloud?.userId;
  if (who && queue.length === 0 && held.length === 0) {
    replaceState(emptyState());
    setAsideKept(who);
    forgetSettled();
    forgetBuys();
    forgetSeen();
    forgetInvitesSent();
    forgetJoinedLinks();
  }
  setStatus({ phase: "off" });
}

/**
 * The app opened with an account's data on this device but no session at all: it
 * ended while the app was closed (signed out or deleted on another device, or the
 * server refused the refresh). Remove that account's copy, as a sign-out here
 * would. Only when the session is gone from storage, never on a slow or offline
 * start (supabase-js keeps the stored session then), and only with nothing waiting
 * to upload.
 */
export function forgetEndedAccount(storage: Pick<Storage, "getItem"> = localStorage): boolean {
  const who = getState().cloud?.userId;
  if (!who || queue.length || held.length) return false;
  try { if (storage.getItem(AUTH_KEY) !== null) return false; } catch { return false; }
  replaceState(emptyState());
  setAsideKept(who);
  forgetSettled();
  forgetBuys();
  forgetSeen();
  forgetInvitesSent();
  forgetJoinedLinks();
  return true;
}

/** Nothing of the account is left here: no trace of its last changes either. */
function forgetSettled() {
  forgetMade();
  done = [];
  try { put(DKEY, null); known[2] = null; } catch { /* nothing to forget */ }
}

async function link(c: SupabaseClient, uid: string) {
  reread();
  let s = getState();
  if (s.cloud?.userId === uid) return; // also when another window did it
  if (s.cloud && s.cloud.userId !== uid) {
    // Another account was used on this device: its data lives in that account.
    setAsideKept(s.cloud.userId);
    bringBackKept(uid);
    replaceState({ ...emptyState(), cloud: { userId: uid, me: {} } }); // first, so that no other window puts anything back
    queue = [];
    held = [];
    saveQueue();
    forgetSettled();
    return;
  }
  bringBackKept(uid);
  if (!s.profile.onboarded || s.spaces.length === 0) {
    replaceState({ ...s, cloud: { userId: uid, me: {} } });
    return;
  }
  // First sign-in with data made on this device: upload it into the account.
  const r = await c.from("spaces").select("id").eq("kind", "personal").eq("owner_id", uid).maybeSingle();
  if (r.error) throw toError(r.error, r.status);
  const data = r.data as { id: string } | null;
  reread();
  s = getState(); // with what was added while the answer was on its way
  if (s.cloud) return;
  let local = normalizeIds(s);
  const localPersonal = local.spaces.find((x) => x.kind === "personal");
  if (data?.id && localPersonal) local = { ...local, ...remapSpace(local, localPersonal.id, data.id) };
  // The list first: if the app is closed between the two, the next start does this again. The other way round it would take everything for uploaded.
  add(diffState(emptyState(), local));
  replaceState({ ...local, cloud: { userId: uid, me: {} } });
}

/** Demo data uses readable ids ("demo-jamie"); the database needs UUIDs. */
export function normalizeIds(s: State): State {
  const map = new Map<string, string>();
  const visit = (id: string) => { if (id !== LOCAL_ME && !isUuid(id) && !map.has(id)) map.set(id, crypto.randomUUID()); };
  for (const sp of s.spaces) { visit(sp.id); sp.members.forEach((m) => visit(m.id)); }
  for (const key of Object.values(COLLECTIONS)) for (const x of s[key] as { id: string }[]) visit(x.id);
  for (const p of s.polls) p.options.forEach((o) => visit(o.id));
  if (map.size === 0) return s;
  const walk = (v: unknown): unknown =>
    typeof v === "string" ? map.get(v) ?? v : Array.isArray(v) ? v.map(walk) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)])) : v;
  return walk(s) as State;
}

/* ---------------- upload ---------------- */

const RETRY_CODES = new Set(["40001", "40P01", "57014", "57P01", "55P03"]);
const PERMANENT_CODES = new Set(["42501", "P0001"]);

/** Sorts a failed request into a FailureKind (see SyncError). */
export function classify(e: { message?: string; code?: string } | null, status?: number): FailureKind {
  const msg = e?.message ?? "";
  const code = e?.code ?? "";
  if (!code && (status === 0 || /fetch|network|load failed/i.test(msg))) return "network";
  if (status === 401 || /^PGRST3/.test(code) || /jwt expired/i.test(msg)) return "auth";
  // The database can't read a value: this app sent nonsense, the person did nothing wrong. Never drop their row for it (WCW-236).
  if (code === "22P02") return "unknown";
  if (/^2[23]/.test(code) || PERMANENT_CODES.has(code)) return "permanent";
  if (RETRY_CODES.has(code) || /^(08|53)/.test(code)) return "retry";
  if (status !== undefined && (status >= 500 || status === 429)) return "retry";
  return "unknown";
}

function toError(e: { message?: string; code?: string } | null, status?: number): SyncError {
  return new SyncError(classify(e, status), sentence(e?.message || "Request failed"));
}

function asSyncError(e: unknown): SyncError {
  if (e instanceof SyncError) return e;
  return new SyncError("unknown", e instanceof Error ? e.message : "A change could not be saved");
}

const TABLE: Record<ItemKind, string> = {
  event: "events", availability: "availability", task: "tasks", shopping: "shopping_items", note: "notes",
  poll: "polls", expense: "expenses", settlement: "settlements", budget: "space_budgets", activity: "list_activity",
  meal: "meals", mealTemplate: "meal_templates", ask: "asks",
};

/**
 * The database knows no "me": what names me goes up with the id of my member row in that space.
 * Every download says which rows those are, but the upload comes first. So right after a sign-in,
 * when this device brings a personal space the account already has, it asks once before it sends
 * anything. A space the server doesn't have yet is no answer: making it says which row is mine.
 */
async function knowMyRows(c: SupabaseClient) {
  const { cloud: link, spaces } = getState();
  if (!link || spaces.every((x) => link.me[x.id] || isHere(x.id))) return;
  const rows = await all<{ id: string; space_id: string }>(c, "space_members", "id, space_id", undefined, "id", { col: "user_id", ids: [link.userId] });
  foundMe(Object.fromEntries(rows.map((r) => [r.space_id, r.id])));
}

/** These are my rows. */
function foundMe(me: MeMap) {
  reread();
  const { cloud: link } = getState();
  if (!link || link.userId !== userId) return; // signed out meanwhile
  bringContents(me);
  replaceState({ ...getState(), cloud: { ...link, me: { ...link.me, ...me } } });
}

/**
 * The account has a new space of this device now, whether the answer to its upload arrived or not:
 * everything in it goes up too. While the space waited, nothing in it did (WCW-235, WCW-237).
 */
function bringContents(me: MeMap) {
  for (const o of [...held, ...queue]) if (isNewSpace(o) && me[o.id]) add(contentsOf(getState(), o.id));
}

const isHere = (spaceId: string | undefined) => heldSpaces().some((h) => h.id === spaceId);
/** Things in a space that is on this device only: they go up when the space does. */
function isInside(op: Op) {
  if (op.kind === "space" || op.kind === "profile") return false;
  return isHere(op.kind === "member" ? op.spaceId : (getState()[COLLECTIONS[op.kind]] as { id: string; spaceId: string }[]).find((x) => x.id === op.id)?.spaceId);
}

/**
 * Uploads the outbox in order. Returns a message if some changes were refused:
 * refused for good (dropped, the cloud copy wins) or held after repeated failures
 * (kept on this device). Something new refused for good has no cloud copy: it is held
 * too, a space with everything in it (WCW-237), somebody without a seat with the costs they
 * have a part in (WCW-245). A failure that may pass stops the upload, keeps the change and
 * retries after a backoff, so later changes never overtake it.
 */
async function flush(c: SupabaseClient): Promise<string | undefined> {
  let refused: string | undefined;
  tried = new Set();
  await knowMyRows(c);
  for (;;) {
    // look again every step: a new space brings what is in it, and another window may have added something
    reread();
    const left = sortForFlush(queue).filter((o) => !tried.has(opMark(o)));
    // a line of history that another window has only just written holds nothing else up
    const op = left.find((o) => o.kind !== "activity" || !isSettling(o)) ?? left[0];
    if (!op || overtaken) break;
    if (isSettling(op)) { schedule(SETTLE); break; }
    const mark = opMark(op);
    const isChangedSince = () => queue.some((q) => opMark(q) !== mark && opKey(q) === opKey(op));
    let isUp = true, isHeld = false;
    tried.add(mark);
    try {
      if (!isInside(op)) await apply(c, op);
    } catch (e) {
      isUp = false;
      const err = asSyncError(e);
      reread();
      if (err.kind === "network") throw err;
      if (err.kind === "auth") {
        retryNote = `${err.message}. Retrying shortly`;
        backoff(1);
        throw err;
      }
      if (err.kind === "permanent" && staysHere(op)) {
        isHeld = !isChangedSince();
        if (isHeld) held = enqueue(held, [op]);
      } else if (err.kind === "permanent") {
        refused ??= err.message;
      } else {
        const attempts = (op.attempts ?? 0) + 1;
        if (attempts < (err.kind === "retry" ? RETRY_CAP : UNKNOWN_CAP)) {
          queue = queue.map((q) => (opMark(q) === mark ? { ...q, attempts } : q));
          saveQueue();
          retryNote = `${err.message}. Retrying shortly`;
          backoff(attempts);
          throw err;
        }
        // give up uploading it, but keep the local row (unless a newer change to it is already queued)
        isHeld = !isChangedSince();
        if (isHeld) held = enqueue(held, [{ ...op, attempts }]);
        refused = `${err.message}. The change stays on this device only`;
      }
    }
    // remove exactly this op: a newer change to the same row queued meanwhile stays
    reread();
    const along = isUp || isChangedSince() ? [] : queue.filter((q) => isOldOf(op, q));
    if (isHeld) held = enqueue(held, along);
    else settle([op, ...along]);
    queue = queue.filter((q) => opMark(q) !== mark && !along.includes(q));
    saveQueue();
  }
  backoffUntil = 0;
  retryNote = undefined;
  return refused;
}

/**
 * Taking away the cost that `op` corrects. When the correction doesn't go up, neither does this: or the
 * cost would be gone for everybody (WCW-234).
 */
const isOldOf = (op: Op, q: Op) => q.op === "del" && q.id === op.corrects;

/** The database has no such table yet (a migration not applied): PostgREST PGRST205, Postgres 42P01. */
const missingTable = (e: { message?: string; code?: string } | null, table: string) =>
  !!e && (e.code === "PGRST205" || e.code === "42P01" || (e.message ?? "").includes(table));

interface Sent { error: { message?: string; code?: string } | null; status?: number }
const check = <T extends Sent>(r: T): T => {
  if (r.error) throw toError(r.error, r.status);
  return r;
};

/** When a to-do is, as the database holds it together (20261215054500_task_details.sql). */
const WHEN_COLUMNS: readonly string[] = ["due_on", "due_time", "minutes"];

/** What this row belongs to is gone. */
const isWithoutParent = (r: Sent) => r.error?.code === "23503";
/** Is it still there? Asked once more when the answer took long: the phone may have slept over it (WCW-234). */
async function isThere(c: SupabaseClient, table: string, id: string): Promise<boolean> {
  const ask = async () => !!check(await c.from(table).select("id").eq("id", id)).data?.length;
  const asked = Date.now();
  const there = await ask();
  return there && Date.now() - asked > TURN_WAIT ? ask() : there;
}

/**
 * Puts a change to the budget into the one that is there by now (WCW-267). Written only while that is still the one it
 * read: when somebody was quicker, it looks again. Returns the row that has to go up as a whole instead, if any.
 */
async function joinIntoBudget(c: SupabaseClient, b: Budget, change: BudgetChange): Promise<Partial<BudgetRow> | null> {
  const read = async () => (check(await c.from("space_budgets").select("*").eq("space_id", b.id)).data as BudgetRow[])[0];
  let there = await read();
  for (let tries = 1; ; tries++) {
    if (!there || !("categories" in there)) return budgetRow(b);
    const { part: { monthlyMinor, ...parts }, keys } = joinBudget(budgetOf(there), b, change);
    if (!("goals" in there)) delete parts.goals; // they stay on this device
    const row: Partial<BudgetRow> = { ...(monthlyMinor === undefined ? {} : { monthly_minor: monthlyMinor }), ...parts };
    if (!Object.keys(row).length) return null;
    if (check(await c.from("space_budgets").update(row).eq("space_id", b.id).eq("updated_at", there.updated_at!).select("space_id")).data?.length) {
      // Costs of mine in a category we both made are in theirs now.
      for (const e of getState().expenses) if (e.spaceId === b.id && e.category && keys.has(e.category)) actions.sortExpense(e.id, keys.get(e.category));
      return null;
    }
    const now = await read();
    // Nobody was quicker, so it isn't mine to change: then the answer says why.
    if (now?.updated_at === there.updated_at) return { space_id: b.id, currency: there.currency, monthly_minor: there.monthly_minor, ...row };
    if (tries === 3) throw new SyncError("retry", "A change could not be saved");
    there = now;
  }
}

async function apply(c: SupabaseClient, op: Op) {
  const s = getState();
  const me: MeMap = s.cloud?.me ?? {};
  if (op.kind === "profile") {
    // avatar: the database copies it to my rows in every space (20261215230100_profile_avatar).
    check(await c.from("profiles").update({ display_name: s.profile.name.slice(0, 60), currency: s.profile.currency, avatar: s.profile.avatar ?? null }).eq("id", userId!));
    check(await c.from("space_members").update({ display_name: s.profile.name.slice(0, 60) }).eq("user_id", userId!));
    return;
  }
  if (op.kind === "space") {
    if (op.op === "del") {
      const { data } = check(await c.from("spaces").delete().eq("id", op.id).select("id"));
      if (!data?.length) check(await c.from("space_members").delete().eq("space_id", op.id).eq("user_id", userId!)); // not the owner: leave
      tryAgain(); // that may have made room for a new one
      return;
    }
    const sp = s.spaces.find((x) => x.id === op.id);
    if (!sp) return;
    const name = sp.name.slice(0, 60);
    // Only a new name. No such row: somebody deleted the space, or only its admins name it. The download that follows says which.
    if (op.edit || sp.kind === "personal") { check(await c.from("spaces").update({ name }).eq("id", sp.id)); return; }
    // A new space goes up under the id it has here: when the answer gets lost, the next try finds it there (WCW-235).
    const mine = check(await c.rpc("save_space", { p_id: sp.id, p_name: name, p_kind: sp.kind })).data as string;
    foundMe({ [sp.id]: mine });
    return;
  }
  if (op.kind === "member") {
    if (op.op === "del") {
      check(await c.from("space_members").delete().eq("id", op.id));
      tryAgain(); // that may have made room for somebody
      return;
    }
    const m = s.spaces.find((x) => x.id === op.spaceId)?.members.find((x) => x.id === op.id);
    if (!m || !op.spaceId) return;
    const { data } = check(await c.from("space_members").update({ display_name: m.name.slice(0, 60) }).eq("id", m.id).select("id"));
    if (!data?.length) check(await c.from("space_members").insert({ id: m.id, space_id: op.spaceId, display_name: m.name.slice(0, 60) }));
    return;
  }
  if (op.kind === "budget") {
    // one row per space; never deleted on its own (0 = no budget), goes with its space
    const b = s.budgets.find((x) => x.id === op.id);
    if (op.op === "del" || !b) return;
    const whole = op.budget ? await joinIntoBudget(c, b, op.budget) : budgetRow(b);
    if (!whole) return;
    let row = whole;
    let r = await c.from("space_budgets").upsert(row);
    // Database without the goals or the categories column yet (migration not applied): keep the rest in sync.
    for (let left: string[] = [...BUDGET_LATER_COLUMNS]; r.error && left.length;) {
      const gone = left.find((k) => k in row && (r.error?.message ?? "").includes(k));
      if (!gone) break;
      left = left.filter((k) => k !== gone);
      row = Object.fromEntries(Object.entries(row).filter(([k]) => k !== gone));
      r = await c.from("space_budgets").upsert(row);
    }
    if (r.error && missingTable(r.error, "space_budgets")) throw new Error("Budgets wait until the database supports them");
    check(r);
    return;
  }
  const table = TABLE[op.kind];
  if (op.op === "del") {
    const r = await c.from(table).delete().eq("id", op.id);
    if (op.kind === "ask" && r.error && missingTable(r.error, "asks")) return; // it never left this device
    check(r);
    return;
  }
  const item = (s[COLLECTIONS[op.kind]] as { id: string }[]).find((x) => x.id === op.id);
  if (!item) return;
  /**
   * Writes the row. A change to what was there before goes up as just that, so it can't bring back what
   * somebody deleted meanwhile (WCW-234), nor take back what they changed (WCW-267).
   */
  let isGone = false;
  const write = async (row: object, along: readonly string[] = []): Promise<Sent> => {
    if (op.edit) {
      const part = op.fields ? Object.fromEntries(Object.entries(row).filter(([k]) => op.fields!.includes(k) || along.includes(k))) : row;
      if (!Object.keys(part).length) return { error: null };
      const r = await c.from(table).update(part).eq("id", op.id).select("id");
      if (r.error || r.data.length) return r;
      isGone = !(await isThere(c, table, op.id));
      if (isGone) return r;
    }
    return c.from(table).upsert(row); // something new, or not mine to change: then the answer says why
  };
  switch (op.kind) {
    case "event": {
      const mine = item as CalEvent;
      // "Yes" to Saturday isn't a yes to the Sunday somebody has moved it to since: the download that follows asks again.
      const answer = async (id = mine.id) => {
        if (mine.rsvp?.[LOCAL_ME]) {
          const [there] = (check(await c.from("events").select("starts_at, ends_at").eq("id", id)).data ?? []) as Pick<EventRow, "starts_at" | "ends_at">[];
          if (!there || Date.parse(there.starts_at) !== mine.start || Date.parse(there.ends_at) !== mine.end) return;
        }
        await syncResponse(c, { ...mine, id }, me);
      };
      // Only my answer: the plan stays as it is there. When it is gone, so is the question.
      if (op.edit && op.answer) { await answer(); break; }
      const row = eventRow(item as never);
      const poll = s.polls.find((p) => p.id === row.from_poll_id), won = poll?.options.find((o) => o.id === poll.confirmedOptionId);
      // Somebody closed the poll with the same answer on their phone: theirs is the plan, and my yes is for that one
      // (WCW-267). Not once mine has become a plan of its own, or something here belongs to it.
      const isAsMade = won?.start === mine.start && won.end === mine.end && !mine.allDay && !mine.note && mine.title === planTitle(poll!);
      const isNamed = [...s.expenses.map((e) => e.eventId), ...s.meals.map((m) => m.eventId), ...s.asks.flatMap((a) => a.items)].includes(mine.id);
      if (!op.edit && isAsMade && !isNamed) {
        const theirs = await planOfClosed(c, poll!.id, won.id);
        if (theirs && theirs !== mine.id) { if (mine.rsvp?.[LOCAL_ME]) await answer(theirs); return; }
      }
      const r = await write(row);
      // The poll it was made from is gone: the plan stands without it.
      if (isWithoutParent(r)) check(await write({ ...row, from_poll_id: null }));
      else check(r);
      if (isGone) return;
      if (!op.fields) await syncResponse(c, mine, me);
      // Whoever moves it stays in: somebody else's move meanwhile took my answer to the old day off (WCW-252).
      else if (op.fields.includes(MY_ANSWER) || (op.fields.includes("starts_at") && mine.rsvp?.[LOCAL_ME])) await answer();
      // made from a poll: link the poll back now that the event exists (the poll was uploaded first). A poll that has
      // no plan any more, because this one was deleted for a moment, takes the one on the day it was closed with (WCW-251).
      if (won && (poll!.eventId ? poll!.eventId === row.id : won.start === mine.start)) {
        check(await c.from("polls").update({ event_id: row.id }).eq("id", poll!.id).eq("confirmed_option_id", won.id).is("event_id", null));
      }
      break;
    }
    case "availability": {
      const row = availabilityRow(item as never, me);
      const r = await write(row);
      // Database without the label column yet: the free/busy still goes, the name stays here.
      if (r.error && row.label && /label/.test(r.error.message ?? "")) {
        const { label: _l, ...plain } = row;
        void _l;
        check(await write(plain));
      } else check(r);
      break;
    }
    case "task": {
      let row: Partial<TaskRow> = taskRow(item as never, me);
      if (op.edit && op.assigned) {
        const { from } = op.assigned, only = c.from(table).update({ assignee_id: row.assignee_id }).eq("id", op.id).eq("done", false);
        const r = await (from ? only.eq("assignee_id", outId(me, (item as Task).spaceId, from)) : only.is("assignee_id", null)).select("id");
        // For somebody the account doesn't have (WCW-245): below, with everything else.
        if (!isWithoutParent(r)) { check(r); return; }
      }
      let r = await write(row);
      // No hour without a day, no length without an hour: when somebody took away meanwhile what mine needs, or gave it an
      // hour while I took the day away, all three go up as they are here.
      if (r.error?.code === "23514" && op.fields?.some((k) => WHEN_COLUMNS.includes(k))) r = await write(row, WHEN_COLUMNS);
      // Database without the detail columns yet (WCW-058 migration not applied). An only-me
      // to-do must never reach the space as a plain, visible one: it waits on this device.
      if (r.error && DETAIL_COLUMNS.some((k) => (r.error?.message ?? "").includes(k))) {
        if (row.is_private) throw new Error("Only-me to-dos wait until the database supports them");
        row = Object.fromEntries(Object.entries(row).filter(([k]) => !(DETAIL_COLUMNS as readonly string[]).includes(k)));
        r = await write(row);
      }
      // Database without the to-do who-did-what columns yet (WCW-103): the to-do still goes up.
      if (r.error && TASK_WHO_COLUMNS.some((k) => (r.error?.message ?? "").includes(k))) {
        row = Object.fromEntries(Object.entries(row).filter(([k]) => !(TASK_WHO_COLUMNS as readonly string[]).includes(k)));
        r = await write(row);
      }
      // For somebody the account doesn't have in this space: taken out meanwhile, or waiting for a seat (WCW-245). The rest
      // of the to-do counts all the same, and is for anyone then. Only a new one waits together with whom it is for.
      if (isWithoutParent(r) && row.assignee_id && (op.edit || !heldPeople().some((o) => o.id === row.assignee_id))) {
        row = { ...row, assignee_id: null };
        r = await write(row);
      }
      // Database without the reminder column yet (WCW-224): no plain copy goes up, or the next
      // download would turn the reminder into one here too. It waits on this device instead.
      // Database without the repeat column yet (migration not applied): keep the task, upload it as a plain one.
      if (r.error && row.repeat && /repeat/.test(r.error.message ?? "")) {
        const { repeat: _r, ...plain } = row;
        void _r;
        check(await write(plain));
      } else check(r);
      break;
    }
    case "shopping": {
      let row: Partial<ShopRow> = shopRow(item as never);
      let r = await write(row);
      // Database without the who-did-what columns yet (WCW-103 migration not applied): the item still goes up.
      if (r.error && SHOP_WHO_COLUMNS.some((k) => (r.error?.message ?? "").includes(k))) {
        row = Object.fromEntries(Object.entries(row).filter(([k]) => !(SHOP_WHO_COLUMNS as readonly string[]).includes(k)));
        r = await write(row);
      }
      check(r);
      break;
    }
    case "activity": {
      // Only my own lines go up (the database names me on them); a history line is never changed once written.
      if ((item as unknown as { by: string }).by !== LOCAL_ME) return;
      let r = await c.from(table).upsert(activityRow(item as never), { ignoreDuplicates: true });
      if (r.error && missingTable(r.error, "list_activity")) return; // database without the history yet: it stays on this device
      // A database that only knows grocery lines yet (to-do part of WCW-103 not applied): keep it on this device. What was
      // said about a plan is an answer for everybody, so that one waits and is tried again (WCW-261).
      if (r.error && r.error.code === "23514" && !isAboutPlan(op)) return;
      // ...or without the "was" column: the line goes up without the old name.
      if (r.error && /\bwas\b/.test(r.error.message ?? "")) {
        const { was: _w, ...plain } = activityRow(item as never);
        void _w;
        r = await c.from(table).upsert(plain, { ignoreDuplicates: true });
      }
      check(r);
      break;
    }
    case "meal":
    case "mealTemplate": {
      const r = await write(op.kind === "meal" ? mealRow(item as never, me) : mealTemplateRow(item as never));
      if (r.error && (r.error.code === "PGRST205" || r.error.code === "42P01")) throw new Error("Meals wait until the database supports them");
      check(r);
      break;
    }
    case "ask": {
      const ask = item as Ask;
      // Asked once and never changed: mine goes up as it is, of somebody else's only my answer.
      if (ask.by === LOCAL_ME) {
        const row = askRow(ask), send = (x: Partial<typeof row>) => c.from(table).upsert(x, { ignoreDuplicates: true });
        let r = await send(row);
        // Database without the column for why yet (WCW-260): the question counts, the reason stays here.
        if (r.error && row.reason && (r.error.message ?? "").includes("reason")) { const { reason: _r, ...plain } = row; void _r; r = await send(plain); }
        if (r.error && missingTable(r.error, "asks")) return; // stays on this device
        check(r);
        break;
      }
      const row = askAnswerRow(ask, me);
      const r: Sent = row
        ? await c.from("ask_answers").upsert([row])
        : await c.from("ask_answers").delete().eq("ask_id", ask.id).eq("member_id", outId(me, ask.spaceId, LOCAL_ME));
      if (isWithoutParent(r) || (r.error && missingTable(r.error, "ask_answers"))) return; // taken back meanwhile, or no such table yet
      check(r);
      break;
    }
    case "note": check(await write(noteRow(item as never))); break;
    case "settlement": {
      const row = settlementRow(item as never, me);
      const { id: _id, ...what } = row;
      void _id;
      const found = check(await Object.entries(what).reduce((q, [k, v]) => q.eq(k, v), c.from(table).select("id"))).data as { id: string }[];
      const like = found.filter((x) => ![...held, ...queue].some((q) => q.kind === "settlement" && q.op === "del" && q.id === x.id)); // not one I am just taking away
      if (op.nth && like.length >= op.nth) return; // the other one has written it down too: the download that follows brings theirs
      check(await write(row));
      break;
    }
    case "expense": {
      // It corrects a cost that is gone: somebody deleted or corrected that one meanwhile.
      if (op.corrects && !(await isThere(c, table, op.corrects))) return;
      await saveExpense(c, item as never, me, op);
      break;
    }
    case "poll": {
      const { poll, options, votes: myVotes } = pollRows(item as never, me);
      // What this change touched; the rest stays as somebody else may have made it meanwhile (WCW-251).
      const ch = op.change;
      if (!op.edit) {
        const first = await c.from("polls").upsert({ ...poll, confirmed_option_id: null, event_id: null }, { ignoreDuplicates: true });
        // Database without hidden polls yet: the poll still goes up, and this device keeps it hidden.
        if (first.error && poll.hide_votes && /hide_votes/.test(first.error.message ?? "")) {
          const { hide_votes: _h, ...plain } = poll;
          void _h;
          check(await c.from("polls").upsert({ ...plain, confirmed_option_id: null, event_id: null }, { ignoreDuplicates: true }));
        } else check(first);
      }
      const answers = async () => (check(await c.from("poll_options").select("id").eq("poll_id", poll.id)).data as { id: string }[]).map((o) => o.id);
      // An answer somebody took out doesn't come back, unless the poll was closed with it here. The others go along when their order changed.
      const there = ch ? await answers() : [];
      const up = options.filter((o) => !ch || ch.added.includes(o.id) || (ch.decision && o.id === poll.confirmed_option_id) || (ch.added.length + ch.removed.length > 0 && there.includes(o.id)));
      if (up.length) {
        const r = await c.from("poll_options").upsert(up);
        if (isWithoutParent(r)) return; // somebody deleted the poll meanwhile
        check(r);
      }
      // A changed poll (WCW-069): options reworded or taken out go, and their votes with them.
      // Only after an edit here: otherwise an answer someone else added meanwhile would go too (WCW-145).
      if (options.length && op.prune) {
        // Closed meanwhile with an answer this edit took out: that one stays, or the poll would be open again (WCW-251).
        // Not the one it was closed with here before it was opened and changed (WCW-253).
        const now = ch && !(ch.decision && poll.confirmed_option_id) ? (check(await c.from("polls").select("confirmed_option_id, event_id").eq("id", poll.id)).data as { confirmed_option_id: string | null; event_id: string | null }[]) : [];
        const closed = now[0]?.confirmed_option_id, isOurs = op.opened?.some((x) => x.option === closed && (!now[0].event_id || now[0].event_id === x.plan));
        const gone = (ch?.removed ?? []).filter((id) => (id !== closed || isOurs) && !options.some((o) => o.id === id));
        if (!ch) check(await c.from("poll_options").delete().eq("poll_id", poll.id).not("id", "in", `(${options.map((o) => o.id).join(",")})`));
        else if (gone.length) check(await c.from("poll_options").delete().in("id", gone));
      }
      // An event still waiting to upload can't be pointed at yet: the event's upload sets the link, where there is
      // none. So the one to a plan from before goes now, or the new plan would never get its place (WCW-251).
      // Nor can one that was deleted here before it ever went up: the database would refuse the closing with it.
      // Closed with the same answer by somebody else already: then their plan is its plan (WCW-267).
      const isClosing = poll.confirmed_option_id && (!ch || (ch.decision && !(await planOfClosed(c, poll.id, poll.confirmed_option_id))));
      const isUp = s.events.some((e) => e.id === poll.event_id) && !queue.some((q) => q.kind === "event" && q.id === poll.event_id && q.op === "put");
      check(await c.from("polls").update({
        space_id: poll.space_id, // always the same: a vote alone is a sign of life too, and the weekly numbers read that from the poll's own row
        ...(!ch || ch.question ? { question: poll.question } : {}),
        ...(!ch || ch.date ? { closes_on: poll.closes_on } : {}),
        ...(isClosing ? { confirmed_option_id: poll.confirmed_option_id, event_id: isUp ? poll.event_id : null } : {}),
      }).eq("id", poll.id));
      // Opened again: only what was closed here, never a closing somebody else made meanwhile, with their own plan (WCW-253).
      if (!poll.confirmed_option_id) for (const x of op.opened ?? []) {
        const open = () => c.from("polls").update({ confirmed_option_id: null, event_id: null }).eq("id", poll.id).eq("confirmed_option_id", x.option);
        check(await open().is("event_id", null)); // its plan never went up, or is gone by now
        if (x.plan) check(await open().eq("event_id", x.plan));
      }
      const ids = options.map((o) => o.id).filter((id) => !ch || there.includes(id) || up.some((o) => o.id === id));
      // Everybody votes on their own phone: only my votes are sent, or taken back (WCW-256).
      if (!ids.length || (ch && !ch.voters.includes(LOCAL_ME))) break;
      const votes = myVotes.filter((v) => ids.includes(v.option_id)), want = new Set(votes.map((v) => v.option_id));
      const my = outId(me, poll.space_id, LOCAL_ME);
      const existing = check(await c.from("poll_votes").select("option_id").in("option_id", ids).eq("member_id", my)).data as { option_id: string }[];
      for (const v of existing ?? []) if (!want.has(v.option_id)) check(await c.from("poll_votes").delete().eq("option_id", v.option_id).eq("member_id", my));
      if (!votes.length) break;
      const send = (v: typeof votes) => c.from("poll_votes").upsert(v, { ignoreDuplicates: true });
      const r = await send(votes);
      if (!isWithoutParent(r)) { check(r); break; }
      // An answer went this very moment, or the whole poll: the other votes still count.
      const still = await answers(), left = votes.filter((v) => still.includes(v.option_id));
      if (left.length === votes.length) check(r);
      if (left.length) check(await send(left));
      break;
    }
  }
}

/** The plan in the account of a poll that is closed there with this answer, if it has one. Not one I am just taking away. */
async function planOfClosed(c: SupabaseClient, pollId: string, optionId: string): Promise<string | undefined> {
  const [poll] = (check(await c.from("polls").select("event_id").eq("id", pollId).eq("confirmed_option_id", optionId)).data ?? []) as { event_id: string | null }[];
  return poll?.event_id && !queue.some((q) => q.kind === "event" && q.id === poll.event_id && q.op === "del") ? poll.event_id : undefined;
}

/**
 * My answer to one plan (WCW-052), given or taken back; the others give theirs on their own phones (WCW-256).
 * Skipped while the database doesn't have the table yet, so plans keep syncing.
 */
async function syncResponse(c: SupabaseClient, e: CalEvent, me: MeMap) {
  const row = responseRow(e, me);
  const r: Sent = row
    ? await c.from("event_responses").upsert([row])
    : await c.from("event_responses").delete().eq("event_id", e.id).eq("member_id", outId(me, e.spaceId, LOCAL_ME));
  if (isWithoutParent(r) || (r.error && missingTable(r.error, "event_responses"))) return;
  check(r);
}

/** Who's in answers, or null while the table doesn't exist yet. */
async function responsesOrNull(c: SupabaseClient, scope: Scope): Promise<ResponseRow[] | null> {
  try {
    return await all<ResponseRow>(c, "event_responses", "space_id, event_id, member_id, answer, created_by", undefined, "event_id", scope);
  } catch (e) {
    if (e instanceof SyncError && /event_responses|PGRST205|42P01|schema cache|does not exist/i.test(e.message)) return null;
    throw e;
  }
}

/** Monthly budgets (WCW-077), or null while the table doesn't exist yet. */
async function budgetsOrNull(c: SupabaseClient, scope: Scope): Promise<BudgetRow[] | null> {
  try {
    return await all<BudgetRow>(c, "space_budgets", "*", undefined, "space_id", scope);
  } catch (e) {
    if (e instanceof SyncError && /space_budgets|PGRST205|42P01|schema cache|does not exist/i.test(e.message)) return null;
    throw e;
  }
}

/** WeCanEat rows (WCW-212), or null while the table doesn't exist yet. */
async function mealsOrNull<T>(c: SupabaseClient, table: "meals" | "meal_templates", scope: Scope): Promise<T[] | null> {
  try {
    return await all<T>(c, table, "*", undefined, "id", scope);
  } catch (e) {
    if (e instanceof SyncError && /meals|meal_templates|PGRST205|42P01|schema cache|does not exist/i.test(e.message)) return null;
    throw e;
  }
}

/**
 * A cost (written once, never edited in place) and my own thanks for someone else's. A plain cost
 * goes up exactly as before; a treat or a cost from a plan needs the WCW-217 database. The budget
 * line is the one thing that changes afterwards (WCW-227): written on its own, and only when this
 * device changed it (`sorted`), so nothing else overwrites a line someone else picked meanwhile.
 */
async function saveExpense(c: SupabaseClient, e: Expense, me: MeMap, op: Op) {
  if (op.edit) { /* it is there as it was written */ } else if (e.treat || (COSTS_TOGETHER && e.eventId && isUuid(e.eventId))) {
    const r = await c.rpc("save_cost", costArgs(e, me));
    if (r.error && r.error.code === "PGRST202") throw new Error("Treats wait until the database supports them");
    check(r);
  } else check(await c.rpc("save_expense", expenseArgs(e, me)));
  if (op.sorted) {
    const r = await c.from("expenses").update({ category: e.category?.slice(0, 64) ?? null }).eq("id", e.id);
    // Database without the column yet: the cost is there, its line stays on this device.
    if (!/category/.test(r.error?.message ?? "")) check(r);
  }
  const mine = me[e.spaceId];
  if (!COSTS_TOGETHER || e.paidBy === LOCAL_ME || !mine) return;
  const r = e.thanks?.includes(LOCAL_ME)
    ? await c.from("expense_thanks").upsert({ space_id: e.spaceId, expense_id: e.id, member_id: mine }, { ignoreDuplicates: true })
    : await c.from("expense_thanks").delete().eq("expense_id", e.id).eq("member_id", mine);
  if (r.error && missingTable(r.error, "expense_thanks")) return; // stays on this device
  check(r);
}

/** Thanks for costs (WCW-217), or null while the table doesn't exist yet. */
async function thanksOrNull(c: SupabaseClient, scope: Scope): Promise<ThanksRow[] | null> {
  try {
    return await all<ThanksRow>(c, "expense_thanks", "space_id, expense_id, member_id", undefined, "expense_id", scope);
  } catch (e) {
    if (e instanceof SyncError && /expense_thanks|PGRST205|42P01|schema cache|does not exist/i.test(e.message)) return null;
    throw e;
  }
}

/** Questions and their answers (WCW-259), or null while the tables don't exist yet. The last month: older ones are no longer shown. */
async function asksOrNull<T>(c: SupabaseClient, table: "asks" | "ask_answers", orderBy: string, scope: Scope): Promise<T[] | null> {
  try {
    return await all<T>(c, table, "*", { col: "created_at", iso: new Date(Date.now() - 30 * 86_400_000).toISOString() }, orderBy, scope);
  } catch (e) {
    if (e instanceof SyncError && /asks|ask_answers|PGRST205|42P01|schema cache|does not exist/i.test(e.message)) return null;
    throw e;
  }
}

/** Votes from a poll's link (WCW-153); empty while the database doesn't have the table yet. */
async function guestVotesOrNull(c: SupabaseClient, scope: Scope): Promise<GuestVoteRow[]> {
  try {
    return await all<GuestVoteRow>(c, "poll_guest_votes", "space_id, option_id, guest_key, name", undefined, "option_id", scope);
  } catch (e) {
    if (e instanceof SyncError && /poll_guest_votes|PGRST205|42P01|schema cache|does not exist/i.test(e.message)) return [];
    throw e;
  }
}

/**
 * The last two weeks of list history (WCW-103), and for longer what was said about plans (WCW-261); null while the database
 * doesn't have it.
 */
async function activityOrNull(c: SupabaseClient, scope: Scope): Promise<ActivityRow[] | null> {
  const since = (days: number) => ({ col: "at", iso: new Date(Date.now() - days * 86_400_000).toISOString() });
  try {
    const [lines, plans] = await Promise.all([
      all<ActivityRow>(c, "list_activity", "*", since(KEEP_DAYS), "id", scope),
      TOGETHER_SCORE ? all<ActivityRow>(c, "list_activity", "*", since(PLAN_KEEP_DAYS), "id", scope, { col: "list", is: "plans" }) : [],
    ]);
    return plans.length ? [...lines.filter((l) => l.list !== "plans"), ...plans] : lines;
  } catch (e) {
    if (e instanceof SyncError && /list_activity|PGRST205|42P01|schema cache|does not exist/i.test(e.message)) return null;
    throw e;
  }
}

/* ---------------- download ---------------- */

/**
 * Which rows a read asks for (WCW-094). Every read names its spaces: the access rules
 * already hide other people's rows, but without a filter the database has to test the
 * rule on every row of every space to find this account's few.
 */
interface Scope { col: string; ids: string[] }
/** Ids per request, so the address stays short for someone in very many spaces. */
const SCOPE_CHUNK = 40;

async function all<T>(c: SupabaseClient, table: string, cols = "*", since?: { col: string; iso: string }, orderBy = "id", scope?: Scope, only?: { col: string; is: string }): Promise<T[]> {
  const out: T[] = [];
  if (scope && scope.ids.length === 0) return out; // in no space: nothing to ask for
  for (let at = 0; at === 0 || (scope && at < scope.ids.length); at += SCOPE_CHUNK) {
    for (let from = 0; ; from += 1000) {
      let q = c.from(table).select(cols);
      if (scope) q = q.in(scope.col, scope.ids.slice(at, at + SCOPE_CHUNK));
      if (only) q = q.eq(only.col, only.is);
      if (since) q = q.gt(since.col, since.iso);
      const { data, error, status } = await q.order(orderBy).range(from, from + 999);
      if (error) throw toError(error, status);
      out.push(...((data ?? []) as T[]));
      if (!data || data.length < 1000) break;
    }
  }
  return out;
}

/** True when a pull would leave the device exactly as it is. */
const sameState = (a: State, b: State) => JSON.stringify(a) === JSON.stringify(b);

async function pull(c: SupabaseClient) {
  const uid = userId;
  if (!uid) return;
  const recent = { col: "ends_at", iso: new Date(Date.now() - 90 * 86_400_000).toISOString() };
  // My spaces first (one indexed read), then every other read asks for those spaces by id.
  const mine = await all<{ space_id: string }>(c, "space_members", "space_id", undefined, "space_id", { col: "user_id", ids: [uid] });
  const ids = [...new Set(mine.map((m) => m.space_id))];
  const here: Scope = { col: "space_id", ids };
  const [profile, spaces, members, events, availability, tasks, shopping, notes, polls, pollOptions, pollVotes, expenses, shares, settlements, responses, budgets, activity, guestVotes, meals, mealTemplates, thanks, asks, askAnswers] = await Promise.all([
    c.from("profiles").select("id, display_name, currency, avatar").eq("id", uid).maybeSingle().then((r) => { if (r.error) throw toError(r.error, r.status); return r.data; }),
    all(c, "spaces", "id, name, kind, owner_id, created_at", undefined, "id", { col: "id", ids }),
    all(c, "space_members", "id, space_id, user_id, display_name, role, avatar, by_link", undefined, "id", here),
    all(c, "events", "*", undefined, "id", here),
    all(c, "availability", "*", recent, "id", here),
    all(c, "tasks", "*", undefined, "id", here),
    all(c, "shopping_items", "*", undefined, "id", here),
    all(c, "notes", "*", undefined, "id", here),
    all(c, "polls", "*", undefined, "id", here),
    all(c, "poll_options", "*", undefined, "id", here),
    all(c, "poll_votes", "space_id, option_id, member_id, created_by", undefined, "option_id", here),
    all(c, "expenses", "*", undefined, "id", here),
    all(c, "expense_shares", "space_id, expense_id, member_id, amount_minor", undefined, "expense_id", here),
    all(c, "settlements", "*", undefined, "id", here),
    responsesOrNull(c, here),
    budgetsOrNull(c, here),
    activityOrNull(c, here),
    guestVotesOrNull(c, here),
    // Not asked for while the module is off in this build: no extra requests for anyone.
    MEALS ? mealsOrNull<MealRow>(c, "meals", here) : null,
    MEALS ? mealsOrNull<MealTemplateRow>(c, "meal_templates", here) : null,
    COSTS_TOGETHER ? thanksOrNull(c, here) : null,
    DROP_IT_IN ? asksOrNull<AskRow>(c, "asks", "id", here) : null,
    DROP_IT_IN ? asksOrNull<AskAnswerRow>(c, "ask_answers", "ask_id", here) : null,
  ]);
  if (uid !== userId) return; // signed out meanwhile
  if (overtaken) return; // another window downloads now
  if (!outboxSaved) return; // pending changes only in memory: keep this device's data as it is
  const rows = { profile, spaces, members, events, availability, tasks, shopping, notes, polls, pollOptions, pollVotes, expenses, shares, settlements, responses, budgets, activity, guestVotes, meals, mealTemplates, thanks, asks, askAnswers } as CloudRows;
  const { data, me, profile: p } = rowsToLocal(rows, uid);
  // From here to the save nothing else runs in this window: what is waiting and what is here, as they are now.
  const cur = catchUp();
  if (cur.cloud?.userId !== uid) { userId = null; return schedule(1000); } // signed out or cleared in another window meanwhile
  // Database without the who's-in table yet: keep this device's answers instead of dropping them.
  if (responses === null) {
    const local = new Map(cur.events.map((e) => [e.id, e.rsvp]));
    data.events = data.events.map((e) => (local.get(e.id) ? { ...e, rsvp: local.get(e.id) } : e));
  }
  // Database without the budgets table yet: keep this device's budgets.
  if (budgets === null) data.budgets = cur.budgets;
  // ...or without spend goals (WCW-227): keep this device's goals, and the lines its costs are on.
  const goalsHere = new Map(cur.budgets.filter((b) => b.goals?.length).map((b) => [b.id, b.goals!]));
  if (goalsHere.size && budgets?.length && !("goals" in budgets[0])) data.budgets = data.budgets.map((b) => (goalsHere.has(b.id) ? { ...b, goals: goalsHere.get(b.id) } : b));
  const lineHere = new Map(cur.expenses.filter((e) => e.category).map((e) => [e.id, e.category!]));
  if (lineHere.size && rows.expenses.length && !("category" in rows.expenses[0])) data.expenses = data.expenses.map((e) => (lineHere.has(e.id) ? { ...e, category: lineHere.get(e.id) } : e));
  // Database without the list history yet: keep this device's.
  if (activity === null) data.activity = cur.activity;
  // Database without the meals tables yet, or the module off here: keep this device's.
  if (meals === null) data.meals = cur.meals;
  if (mealTemplates === null) data.mealTemplates = cur.mealTemplates;
  if (asks === null || askAnswers === null) data.asks = cur.asks;
  // Same for thanks (WCW-217).
  if (thanks === null) {
    const said = new Map(cur.expenses.filter((e) => e.thanks).map((e) => [e.id, e.thanks!]));
    if (said.size) data.expenses = data.expenses.map((e) => (said.has(e.id) ? { ...e, thanks: said.get(e.id) } : e));
  }
  bringContents(me);
  // what waits in a space that is gone meanwhile goes with it (WCW-245)
  const isGone = (at: string | undefined) => !!at && !me[at] && ![...held, ...queue].some((o) => o.id === at && isNewSpace(o));
  // ...and so do days filled in here for somebody who has joined since: those are theirs alone, so the account never
  // takes them, and kept here they showed time together that nobody else sees (WCW-252)
  const isTheirs = (o: Op) => {
    const day = o.kind === "availability" && cur.availability.find((a) => a.id === o.id);
    return !!day && othersWithAccount(data.spaces.find((x) => x.id === day.spaceId)).has(day.memberId);
  };
  const without = held.filter((o) => isGone(spaceOf(o, cur)) || isTheirs(o));
  if (without.length) {
    settle(without);
    held = held.filter((o) => !without.includes(o));
    saveQueue();
  }
  // held changes keep their local rows like pending ones (queued ops last: they are newer)
  const merged = mergePending(data, cur, [...held, ...queue]);
  merged.activity = trimActivity(merged.activity, Date.now());
  const profilePending = queue.some((q) => q.kind === "profile") || held.some((q) => q.kind === "profile");
  const chosen = profilePending || !p
    ? { name: pickProfileName(null, cur.profile.name || p?.name || "", sessionEmail).name, push: false }
    : pickProfileName(p.name, cur.profile.name, sessionEmail);
  const next: State = {
    ...cur,
    ...merged,
    profile: {
      ...cur.profile,
      onboarded: true,
      name: chosen.name,
      currency: profilePending || !p ? cur.profile.currency : p.currency,
      avatar: profilePending || !p ? cur.profile.avatar : p.avatar,
    },
    activeSpaceId: cur.activeSpaceId && merged.spaces.some((x) => x.id === cur.activeSpaceId) ? cur.activeSpaceId : null,
    cloud: { userId: uid, me: { ...(cur.cloud?.me ?? {}), ...me } },
  };
  // Most pulls bring nothing new. Then the device's copy stays as it is: no rewrite of the whole
  // planner to storage, no redraw of every screen (WCW-094). After a failed save it is written
  // again regardless, so the warning can clear.
  if (saveFailedNow() || !sameState(cur, next)) replaceState(next);
  // Somebody left the space, it may hold more people, or a shared space of mine is gone: what there was no room for gets one more try. Only then,
  // so that a space which is still full isn't asked with every download (WCW-267).
  const people = (at: State, id: string | undefined) => at.spaces.find((x) => x.id === id)?.members.length ?? 0;
  const room = (at: State, id: string | undefined) => (id ? spaceMemberCap(at, id) : 0); // it holds more once the bigger of two is gone
  if ((heldSpaces().length && ownedSharedCount(next) < ownedSharedCount(cur)) || heldPeople().some((o) => people(next, o.spaceId) < people(cur, o.spaceId) || room(next, o.spaceId) > room(cur, o.spaceId))) {
    tryAgain();
    schedule(0);
  }
  // The account only had the email fallback as its name: send the one chosen on this device.
  if (chosen.push) {
    add([{ kind: "profile", id: "me", op: "put" }]);
    schedule(300);
  }
}

/* ---------------- invitations ---------------- */

export class InviteError extends Error {
  /** "dead": only a new link helps. "inside": it is for somebody else in a space they are in. "signin": signing in helps. */
  constructor(message: string, readonly kind?: "dead" | "inside" | "signin") { super(message); }
}

/** Without a connection there is nothing to say but that: a plain Error, for which every screen has its own sentence. */
const inviteFailure = (e: { message: string; code?: string }, status?: number): Error =>
  classify(e, status) === "network" ? new Error(e.message) : new InviteError(inviteProblem(e.message), isDeadLink(e.message) ? "dead" : undefined);

/** Whether somebody is signed in, also when the app has only just opened and is still renewing the session: a tap on Today's card is faster. */
async function hasSession(c: SupabaseClient): Promise<boolean> {
  if (sessionUid) return true;
  const { data, error } = await c.auth.getSession();
  if (data.session) await onSession(data.session);
  else if (error?.name === "AuthRetryableFetchError") throw error; // no connection, not signed out
  return !!sessionUid;
}

/** Creates a one-time invite link (7 days). For a named person, they take over that name and history. Its address carries the sender's language, for the preview in the chat (WCW-257). */
export async function createInviteLink(spaceId: string, memberId?: string): Promise<string> {
  const c = await cloud()?.catch(() => null);
  if (!c || !(await hasSession(c))) throw new InviteError(tr("Sign in to invite people."), "signin");
  await syncNow();
  if (isHere(spaceId) && !hasRoom()) throw new InviteError(spaceCapText());
  if (!userId || isHere(spaceId) || queue.some((q) => q.spaceId === spaceId || (q.kind === "space" && q.id === spaceId))) throw new InviteError(tr("This space is still syncing. Try again when you’re online."));
  // They wait for a seat themselves (WCW-245). One for somebody new is the server's to answer.
  if (heldPeople().some((o) => o.id === memberId)) throw new InviteError(`${noSeatText(spaceId)}.`);
  const sp = getState().spaces.find((x) => x.id === spaceId);
  if (!sp) throw new InviteError(tr("This space is no longer available."));
  const { data, error, status } = await c.rpc("create_invitation", { p_space: sp.id, p_member: memberId && memberId !== LOCAL_ME ? memberId : null });
  if (error) throw inviteFailure(error, status);
  return `${window.location.origin}/app/join${langPath(activeLang())}#t=${encodeURIComponent(data as string)}`;
}

/** Joins the space for an invite token. `link`: the names it carries. Returns the space id. */
export async function claimInvite(token: string, link?: InviteNames): Promise<string> {
  const c = await cloud()?.catch(() => null);
  if (!c || !sessionUid) throw new InviteError(tr("Sign in first."));
  await syncNow(); // uploads the name you just entered
  if (!userId) throw new InviteError(tr("Your account isn’t connected yet. Try again when you’re online."));
  if (link && alreadyIn(getState().spaces, spaceLabel, getState().profile.name, link)) throw new InviteError("", "inside");
  const { data, error, status } = await c.rpc("claim_invitation", { p_token: token });
  if (error) throw inviteFailure(error, status);
  await syncNow();
  return data as string;
}

export const _test = { normalizeIds };

/**
 * Forgets every change waiting to upload. Only for after the account itself
 * was deleted (WCW-013): those changes have nowhere to go.
 */
export function discardOutbox() {
  reread();
  settle([...queue, ...held]); // or another window would put its own back
  queue = [];
  held = [];
  saveQueue();
}
