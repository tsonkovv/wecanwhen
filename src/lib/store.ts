"use client";
/**
 * Local-first store. Everything is saved on this device (localStorage) and
 * works offline. Cross-device sync and real invitations come with the
 * backend (T07/T08); the shapes below mirror the planned tables so data can
 * be uploaded later.
 */
import { categoryKey, changedBudget, cleanCategories, cleanGoals, joinBudget, joinLines, type BudgetCategory, type NewLine, type SpendGoal } from "./domain/budget";
import { forgetBuys, recordBuys } from "./buys";
import { forgetAskSeen } from "./askSeen";
import { forgetAsk } from "./dropAsk";
import { forgetLow } from "./lowDay";
import { forgetPlanDays } from "./planDays";
import { forgetKept } from "./kept";
import { TOGETHER_SCORE } from "./domain/scoreFlag";
import { forgetSeen } from "./seenLists";
import { forgetInvitesSent } from "./invitesSent";
import { forgetJoinedLinks } from "./joinedLinks";
import { DATA_KEY } from "./hasPlanner";
import { forgetLog } from "./logDays";
import { useSyncExternalStore } from "react";
import type { AvailabilityStatus } from "./domain/availability";
import { moneyInvolvement, splitByWeights, splitEqually, type Currency, type Share } from "./domain/money";
import { canCreateSharedSpace, memberCap, PLAN_LIMITS, type SpaceKind } from "./domain/entitlements";
import { addDays, atLocal, intervalFrom, isoFromMs, todayISO, toISODate } from "./dates";
import { CURRENT_SCHEMA, migrate } from "./domain/schema";
import { checkData } from "./domain/validate";
import { isRepeat, nextAssignee, nextDue, type Repeat } from "./domain/repeat";
import { remindOf, reopens, type Remind } from "./domain/remind";
import { clean, type TaskDetails } from "./domain/taskDetails";
import { recordError } from "./diagnostics";
import { daysOf, encodeTogether, type Together } from "./domain/together";
import { newerWeek } from "./together";
import { firstName, keptBy, keptLater, noteKept } from "./togetherSent";
import { isProSpace } from "./proSpaces";
import { hasPro } from "./pro";
import { answered, withoutMine, type Ask, type AskAnswer } from "./domain/asks";
import { answer as answerRsvp, type Answer } from "./domain/whosIn";
import { FORMER_MEMBER, mayActFor, ownAnswersOnly } from "./domain/people";
import { cloudEnabled } from "./cloud/client";
import { formatLocale, tr, trc } from "./i18n";
import { latestFor, logActivity, trimActivity, type Activity, type ActivityAction, type Attribution, type PlanAction } from "./domain/activity";
import { planWas } from "./domain/planAnswers";
import { applyPollEdit, undoPollEdit, type OptionDraft } from "./domain/pollEdit";
import { suggestOption } from "./domain/pollSuggest";
import { guestVoteName, isGuestVote } from "./guestPoll";
import { listSteps, portionWeights, shoppingLines, totalPortions, unlisted, type Ingredient, type Meal, type MealTemplate, type Portion } from "./domain/meals";
import { noteOnce } from "./funnel";
import { countFunnelStep } from "./togetherCount";

export const ME = "me";

export interface Member { id: string; name: string; /** has joined with an account (cloud spaces) */ account?: boolean; /** Their drawn character (WCW-107), a key from ./avatars. */ avatar?: string; /** This name has voted through a poll's link, so its votes are its own (WCW-153, WCW-256). */ byLink?: boolean }
export interface Space { id: string; name: string; kind: SpaceKind; members: Member[]; createdAt: number; owner: string }
export interface CalEvent { id: string; spaceId: string; title: string; start: number; end: number; allDay: boolean; note?: string; fromPollId?: string; /** Who's in (WCW-052): member id -> going, maybe or can't. */ rsvp?: Record<string, Answer> }
export interface AvailabilityEntry { id: string; spaceId: string; memberId: string; start: number; end: number; status: AvailabilityStatus; /** What it is ("Gym", "Night"), written only in Pro spaces, where the group sees it (WCW-056). */ label?: string }
/** Who ticked it (or did the last turn of a chore) and who last changed it (WCW-103); who added it is TaskDetails.by. */
export interface Task extends TaskDetails, Omit<Attribution, "addedBy"> { id: string; spaceId: string; title: string; due?: string; assignee?: string; done: boolean; createdAt: number; /** Repeating chore: ticking it off moves it to the next turn (./domain/repeat.ts). */ repeat?: Repeat; /** Long-term reminder (WCW-224): rests until this many days before `due`. Read it with remindOf() (./domain/remind.ts). */ remind?: Remind }
/** Who added, ticked and last changed it (WCW-103) ride along in Attribution; older items have none. */
export interface ShopItem extends Attribution { id: string; spaceId: string; title: string; qty?: string; done: boolean; createdAt: number }
export interface Note { id: string; spaceId: string; text: string; createdAt: number }
export interface PollOption { id: string; label: string; start?: number; end?: number; votes: string[] }
export interface Poll {
  id: string; spaceId: string; question: string; options: PollOption[]; deadline?: string; confirmedOptionId?: string; eventId?: string; createdAt: number;
  /** Votes stay hidden until you vote yourself (WCW-069); the database holds this back too. */
  hidden?: boolean;
}
export interface Expense { id: string; spaceId: string; title: string; paidBy: string; currency: Currency; totalMinor: number; shares: Share[]; date: string;
  /** "My treat" (WCW-217): a gift, so the whole share is the payer's and it never enters the balance. */ treat?: boolean;
  /** The plan it came from. */ eventId?: string;
  /** Members who said thanks. */ thanks?: string[];
  /** The budget line someone put it on (WCW-227): a `categoryKey`, or OTHER_ID for none of them. Not set: the title decides (costLine). */ category?: string }
export interface Settlement { id: string; spaceId: string; from: string; to: string; currency: Currency; amountMinor: number; date: string }
/** Shared monthly budget (WCW-077): one per space, id = space id. 0 = no budget. */
export interface Budget { id: string; spaceId: string; currency: Currency; monthlyMinor: number; updatedAt: number; /** Lines of the budget (WCW-082); when present, monthlyMinor is their sum. */ categories?: BudgetCategory[];
  /** Amounts to stay under (WCW-227). Not there until this device knows of any, so an upload never clears someone else's; [] = cleared here. */ goals?: SpendGoal[] }

export interface State {
  /** Schema version, see ./domain/schema.ts. May be newer than CURRENT_SCHEMA after a rollback. */
  v: number;
  profile: { name: string; onboarded: boolean; currency: Currency; /** Your drawn character (WCW-107), a key from ./avatars; none = initials. */ avatar?: string };
  spaces: Space[];
  events: CalEvent[];
  availability: AvailabilityEntry[];
  tasks: Task[];
  shopping: ShopItem[];
  notes: Note[];
  polls: Poll[];
  expenses: Expense[];
  settlements: Settlement[];
  budgets: Budget[];
  /** Short history of who did what on shared lists (WCW-103), capped by ./domain/activity.ts. */
  activity: Activity[];
  /** WeCanEat (WCW-212): planned dinners and the space's own meals. Seen only by the people in the space. */
  meals: Meal[];
  mealTemplates: MealTemplate[];
  /** What people asked each other about these things, with the one-tap answers (WCW-259). */
  asks: Ask[];
  activeSpaceId: string | null; // null = all spaces
  /** Set when this device is linked to a cloud account (WCW-009). Never uploaded. */
  cloud?: CloudLink;
}

/** userId: the signed-in account. me: this account's member row id in each cloud space. */
export interface CloudLink { userId: string; me: Record<string, string> }

const KEY = DATA_KEY;

/** Set once a currency was picked on this device (at setup or on You), so nothing changes it later (WCW-216). */
const CURRENCY_CHOSEN = "wcw-currency-chosen";
export const currencyChosen = (): boolean => { try { return localStorage.getItem(CURRENCY_CHOSEN) === "1"; } catch { return false; } };

export const emptyState = (): State => ({
  v: CURRENT_SCHEMA,
  profile: { name: "", onboarded: false, currency: "EUR" },
  spaces: [],
  events: [],
  availability: [],
  tasks: [],
  shopping: [],
  notes: [],
  polls: [],
  expenses: [],
  settlements: [],
  budgets: [],
  activity: [],
  meals: [],
  mealTemplates: [],
  asks: [],
  activeSpaceId: null,
});

let state: State | null = null;
/** The stored copy as this window last read or wrote it. Anything else in storage came from another window (WCW-233). */
let known: string | null = null;
const listeners = new Set<() => void>();

/**
 * Reads on-device data, upgrading older schemas. Data is never silently lost:
 *  - before saving a migrated copy, the original is kept under a backup key;
 *  - data from a newer release (after a rollback) is used as-is, unknown fields kept;
 *  - unreadable data is moved aside instead of being overwritten;
 *  - damaged lists or items are repaired (see ./domain/validate.ts) after the original is moved aside.
 */
function load(): State {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {}
  known = raw;
  if (!raw) return emptyState();
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = null;
  }
  try {
    const r = migrate(parsed);
    if (r.status === "invalid") {
      localStorage.setItem(`${KEY}-unreadable-${Date.now()}`, raw);
      return emptyState();
    }
    const checked = checkData(r.data);
    const next = { ...emptyState(), ...checked.data } as State;
    if (checked.issues.length) {
      // Damaged lists or items would crash every screen (QA-06): keep the original aside, then save
      // the repaired copy. If the copy can't be kept, run on the repaired data without saving it.
      try {
        localStorage.setItem(`${KEY}-unreadable-${Date.now()}`, raw);
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {}
      return next;
    }
    if (r.status === "migrated") {
      const backupKey = `${KEY}-backup-schema${r.from}`;
      if (localStorage.getItem(backupKey) === null) localStorage.setItem(backupKey, raw);
      localStorage.setItem(KEY, JSON.stringify(next));
    }
    return next;
  } catch {
    // A failed migration must not destroy data: keep the stored copy untouched and run read-only on defaults.
    const data = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
    return { ...emptyState(), ...checkData(data).data } as State;
  }
}

/** Where people can join, everybody answers for themselves. Without accounts in the build a name is all there can be. */
const withOwnAnswers = (s: State): State => (cloudEnabled ? ownAnswersOnly(s, (id) => !!s.cloud?.me[id]) : s);

function get(): State {
  if (!state) state = withOwnAnswers(load());
  return state;
}

let othersSaved: (() => void) | null = null;
/** Runs when another window's save was read, before anything is built on it (sync.ts puts back what it lacks). */
export function onOthersSave(fn: () => void) { othersSaved = fn; }

/**
 * The data, with what another window of the app saved a moment ago. Windows hear of each other's saves
 * only a little later, so whoever is about to write reads it this way first (WCW-233).
 */
export function latestState(): State {
  const here = get();
  if (stateSaveFailed) return here; // newer than what is stored
  let raw: string | null = null;
  try { raw = localStorage.getItem(KEY); } catch {}
  if (raw === null || raw === known) return here;
  state = withOwnAnswers(load());
  othersSaved?.();
  listeners.forEach((l) => l());
  return state;
}

type ChangeListener = (prev: State, next: State) => void;
const changeListeners = new Set<ChangeListener>();

/** Called after every user action (not for remote or bulk replacements). The sync engine listens here. */
export function onLocalChange(fn: ChangeListener) {
  changeListeners.add(fn);
  return () => changeListeners.delete(fn);
}

/**
 * Whether the last save to this device failed (storage full, blocked or in a
 * private window). The app keeps working from memory, so the user must be told
 * before they close the tab and lose the changes (QA-07).
 */
let saveFailed = false;
/** The app data itself could not be saved. */
let stateSaveFailed = false;
/** Changes waiting to upload (cloud sync outbox) could not be saved (WCW-036). */
let outboxSaveFailed = false;
const saveListeners = new Set<() => void>();
const retryHooks = new Set<() => void>();

function refreshSaveFailed() {
  const failed = stateSaveFailed || outboxSaveFailed;
  if (failed === saveFailed) return;
  saveFailed = failed;
  saveListeners.forEach((l) => l());
}

function setSaveFailed(failed: boolean) {
  stateSaveFailed = failed;
  refreshSaveFailed();
}

/** The sync engine reports whether its outbox is stored on this device; a failure raises the same warning (QA-07). */
export function reportOutboxSaved(ok: boolean) {
  if (!ok && !outboxSaveFailed) recordError("error", new Error("Could not save pending sync changes on this device"));
  outboxSaveFailed = !ok;
  refreshSaveFailed();
}

/** Ids of what the account has no place for yet, people without a seat among them (WCW-245). The upload keeps this current. */
let waitingHere: readonly string[] = [];
export function reportWaiting(ids: readonly string[]) {
  waitingHere = ids;
}

/** Runs when the user retries saving, so the sync outbox is retried too. */
export function onRetrySave(fn: () => void) {
  retryHooks.add(fn);
  return () => retryHooks.delete(fn);
}

/** Tries to save the current state again. Returns true when it is now stored. */
function persist(next: State): boolean {
  try {
    const json = JSON.stringify(next);
    localStorage.setItem(KEY, json);
    known = json;
    setSaveFailed(false);
    return true;
  } catch (err) {
    if (!stateSaveFailed) recordError("error", new Error(`Could not save on this device: ${(err as Error)?.name ?? "unknown"}`));
    setSaveFailed(true);
    return false;
  }
}

export function saveFailedNow(): boolean {
  return saveFailed;
}

/** True while changes exist only in memory and will be lost on reload. */
export function useSaveFailed(): boolean {
  return useSyncExternalStore(
    (cb) => {
      saveListeners.add(cb);
      return () => saveListeners.delete(cb);
    },
    () => saveFailed,
    () => false,
  );
}

/** Retries the save, e.g. after the user freed space. */
export function retrySave(): boolean {
  persist(get());
  retryHooks.forEach((fn) => fn());
  return !saveFailed;
}

/**
 * Asks the browser not to evict this site's storage (Safari can clear it after
 * 7 days without a visit). Best effort: browsers may decide silently.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    const sm = typeof navigator !== "undefined" ? navigator.storage : undefined;
    if (!sm?.persist) return false;
    if (sm.persisted && (await sm.persisted())) return true;
    return await sm.persist();
  } catch {
    return false;
  }
}

function write(next: State) {
  state = next;
  persist(next);
  listeners.forEach((l) => l());
}

function set(next: State) {
  const prev = get();
  write(next);
  changeListeners.forEach((l) => l(prev, next));
}

/** Replace state without notifying change listeners (cloud pull, sign-out, restore, demo). */
export function replaceState(next: State) {
  write(next);
}

export function getState(): State {
  return get();
}

function update(fn: (s: State) => Partial<State>) {
  const s = latestState();
  set({ ...s, ...fn(s) });
}

export function subscribe(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) latestState(); // tells every screen, this one too
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

/** Returns null during server render / before hydration. */
export function useAppState(): State | null {
  return useSyncExternalStore(subscribe, get, () => null);
}

export const uid = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2);

/* ---------------- selectors ---------------- */

/** Shared spaces I own that count toward the Free limit of 2 (Pro spaces don't). */
const ownedFree = (s: State, except?: string) => s.spaces.filter((x) => x.owner === ME && x.kind !== "personal" && x.id !== except && !isProSpace(x.id));
export const ownedSharedCount = (s: State) => ownedFree(s).length;
/**
 * People this space may hold (WCW-D71). For a space someone else owns we can't
 * see their other spaces, so it shows the larger Free size; the server decides.
 */
export function spaceMemberCap(s: State, spaceId: string | null): number {
  const sp = spaceId ? spaceById(s, spaceId) : undefined;
  // A running free trial gives the Pro size too (WCW-065, private.space_entitled); counting owned spaces stays paid-only.
  if (sp && hasPro(sp.id)) return memberCap(true);
  if (sp && sp.owner !== ME) return memberCap(false);
  return memberCap(false, ownedFree(s, spaceId ?? undefined).map((x) => x.members.length));
}
/**
 * The ask when a Free space is full, naming the Pro size. Every time it is built a Free people
 * cap was hit, so it also counts that (WCW-201: a plain daily total, once per page load, off
 * until FUNNEL_COUNT_ON).
 */
const fullOnFree = (cap: number) => {
  countFunnelStep("limit_hit_member_cap");
  return fullOnFreeText(cap);
};
const fullOnFreeText = (cap: number) =>
  cap < PLAN_LIMITS.free.membersPerSharedSpace
    ? tr("Free includes one space of up to {big} people and one of up to {cap}, and this is the smaller one. Pro makes room for {pro}.", { big: PLAN_LIMITS.free.membersPerSharedSpace, cap, pro: memberCap(true) })
    : tr("Free spaces hold up to {cap} people. Pro makes room for {pro}.", { cap, pro: memberCap(true) });
/** Why a third shared space can't be made on Free (WCW-D71), and the free way out. */
export const spaceCapText = () => tr("Free includes {n} shared spaces you own. Delete one or join others’ spaces instead.", { n: PLAN_LIMITS.free.ownedSharedSpaces });
export const spaceById = (s: State, id: string | null | undefined) => s.spaces.find((x) => x.id === id);
const named = (name: string) => name.trim().toLowerCase();
/**
 * The space a link's people have already. Without it every kept week made another "Sam & Alex". Of two, the one they
 * have joined, not a copy from before that nobody else sees; else the one with this name on it, else the open one (WCW-252).
 * Never one without this name on it that somebody else on this phone kept a link in that still runs: their times would
 * take each other's place (WCW-254).
 */
export function spaceOfLink(s: State, t: Together, meIndex: number): Space | undefined {
  const all = (names: string[]) => names.map(named).sort().join("\n");
  const me = t.people[meIndex]?.name ?? "";
  const others = all(t.people.filter((_, i) => i !== meIndex).map((p) => p.name));
  const theirs = s.spaces.filter((x) => x.kind !== "personal" && all(x.members.filter((m) => m.id !== ME).map((m) => m.name)) === others).flatMap((x) => {
    // A space made from a link is called "Alex & Sam", by the name on the link: it says whose it is after the link is over.
    const [whose, more] = x.name.split(" & "), kept = keptBy(x.id, t, me), mine = kept || (!!more && firstName(whose) === firstName(me));
    if (kept === false && !mine) return [];
    return [{ x, rank: 4 * x.members.filter((m) => m.id !== ME && m.account).length + (mine ? 2 : 0) + (x.id === s.activeSpaceId ? 1 : 0) }];
  });
  return theirs.sort((a, b) => b.rank - a.rank)[0]?.x;
}
/** What a link's times change in that space, person by person. */
function newerTimes(s: State, sp: Space, t: Together, meIndex: number) {
  const rest = sp.members.filter((m) => m.id !== ME), days = daysOf(t);
  const gone = new Set<string>(), add: Omit<AvailabilityEntry, "id">[] = [];
  t.people.forEach((p, i) => {
    const [m] = i === meIndex ? [{ id: ME, account: false }] : rest.splice(rest.findIndex((x) => named(x.name) === named(p.name)), 1);
    // Whoever has joined marks their own times: what they once said on a link isn't written over those.
    if (m.account) return;
    const next = newerWeek(s.availability.filter((a) => a.spaceId === sp.id && a.memberId === m.id), days, p);
    next.gone.forEach((id) => gone.add(id));
    add.push(...next.add.map((iv) => ({ ...iv, spaceId: sp.id, memberId: m.id })));
  });
  return { gone, add };
}
/** Whether a link's times are in the space already, or a later version of them is: then there is nothing left to keep (WCW-252). */
export function keptAs(s: State, t: Together, meIndex: number): "kept" | "later" | null {
  const sp = spaceOfLink(s, t, meIndex);
  if (!sp) return null;
  if (keptLater(sp.id, encodeTogether(t))) return "later";
  const { gone, add } = newerTimes(s, sp, t, meIndex);
  return gone.size || add.length ? null : "kept";
}
/** Why a link's week can't be kept as a space, or null when it can; `spaces`: there would be room after a look at one's spaces (WCW-252). */
export function keepBlock(s: State, t: Together, meIndex: number): { text: string; spaces?: true } | null {
  // Until they say which one they are, any of them may be the one who has that space.
  if (t.people.some((_, i) => (meIndex < 0 || i === meIndex) && spaceOfLink(s, t, i))) return null;
  // The link itself takes up to 8 guests, who never count; a space you keep follows the Free sizes.
  const cap = spaceMemberCap(s, null);
  if (t.people.length > cap) return { text: tr("A Free space holds up to {cap} people and this week has {n}. Keep using the link with everyone, or start a space with fewer people.", { cap, n: t.people.length }) };
  return s.profile.onboarded && !canCreateSharedSpace(ownedSharedCount(s)).allowed ? { text: spaceCapText(), spaces: true } : null;
}
/** The plan was made by closing this poll. The poll names one plan at most, and none once that was deleted and brought back; the plan always knows (WCW-251). */
export const isPlanOf = (e: CalEvent, p: Poll) => e.id === p.eventId || e.fromPollId === p.id;
/** What the plan made from a poll is called. Find time used to ask the first of these for you, and it is no name for a plan (WCW-252). */
export const planTitle = (p: Poll) => ([tr("When works for everyone?"), "When works for everyone?"].includes(p.question) ? tr("Time together") : p.question.replace(/\?$/, ""));
/** Someone's drawn character key, or undefined for initials (WCW-107). */
export const memberAvatar = (s: State, id: string): string | undefined =>
  id === ME ? s.profile.avatar : s.spaces.flatMap((x) => x.members).find((m) => m.id === id)?.avatar;
export const memberName = (s: State, id: string) =>
  id === ME ? s.profile.name || trc("person", "You") : isGuestVote(id) ? guestVoteName(id) : s.spaces.flatMap((x) => x.members).find((m) => m.id === id)?.name ?? FORMER_MEMBER;
export { FORMER_MEMBER };

/** Why this many more people don't fit into a space, or null while there is room. Ask it when somebody wants to add them: a full Free space is counted. */
export function memberBlock(s: State, spaceId: string, more = 1): string | null {
  const sp = spaceById(s, spaceId);
  if (!sp) return null;
  if (sp.kind === "personal") return tr("Your personal space is just for you.");
  // Spaces already over the limit keep everyone; only new people are refused.
  const cap = spaceMemberCap(s, spaceId);
  if (sp.members.length + more <= cap) return null;
  return hasPro(spaceId) ? tr("This space is full ({cap} people on Pro).", { cap }) : fullOnFree(cap);
}

/** Why a member can't be removed from a space yet, or null when they can. */
export function memberRemovalBlock(s: State, spaceId: string, memberId: string): string | null {
  const who = spaceById(s, spaceId)?.members.find((m) => m.id === memberId)?.name ?? tr("This person");
  const { open, history } = moneyInvolvement(
    memberId,
    s.expenses.filter((e) => e.spaceId === spaceId),
    s.settlements.filter((x) => x.spaceId === spaceId),
  );
  if (open) return tr("{who} still owes or is owed money here. Settle up first, then remove them.", { who });
  if (history) return tr("{who} is part of shared costs here. Delete those costs and payments first to remove them.", { who });
  return null;
}
export const inScope = <T extends { spaceId: string }>(s: State, items: T[]) =>
  s.activeSpaceId ? items.filter((i) => i.spaceId === s.activeSpaceId) : items;

/** "2 oat milk" → qty "2"; "500 g flour" → "500 g"; "1,5l juice" → "1,5l". Units: en + cs basics. */
export function parseQty(raw: string): { title: string; qty?: string } {
  const m = raw.trim().match(/^(\d+(?:[.,]\d+)?\s*(?:x|×|kg|g|dkg|l|ml|dl|ks|pcs|pc|pack|packs|bal|balení|lb|oz)?)\s+(.+)$/i);
  return m ? { qty: m[1].replace(/\s+/g, " ").trim(), title: m[2].trim() } : { title: raw.trim() };
}

/* ---------------- actions ---------------- */

export class ActionError extends Error {}

/**
 * Logs what I did to a to-do (WCW-103). An only-me to-do never leaves a line: the history
 * is for everyone in the space, and its name is private.
 */
function logTask(list: Activity[], t: Task, action: ActivityAction, at = Date.now(), was?: string): Activity[] {
  if (t.private) return list;
  const entry: Activity = { id: uid(), spaceId: t.spaceId, list: "tasks", itemId: t.id, title: t.title, action, by: ME, at: after(list, t.id, action, at) };
  if (was && was !== t.title) entry.was = was;
  return trimActivity(logActivity(list, entry), at);
}

const TICKS: ReadonlySet<ActivityAction> = new Set<ActivityAction>(["done", "undone", "bought", "unbought"]);
/** I tick or un-tick after what stands there already, also when the clock of whoever did that runs a little ahead of mine (WCW-261). */
function after(list: Activity[], itemId: string, action: ActivityAction, at: number): number {
  const last = TICKS.has(action) ? latestFor(list, itemId)?.at ?? 0 : 0;
  return last > at && last - at < 60 * 60_000 ? last + 1 : at;
}

/** What a line about a plan is called: its real name stays with the plan (WCW-261). */
const PLAN_LINE = "Plan";

/** Logs what I did to these grocery items (WCW-103), then trims the history to its window. */
function logShop(list: Activity[], items: ShopItem[], action: ActivityAction, at: number, was?: string): Activity[] {
  let out = list;
  for (const x of items) out = logActivity(out, { id: uid(), spaceId: x.spaceId, list: "shopping", itemId: x.id, title: x.title, action, by: ME, at: after(list, x.id, action, at), ...(was && was !== x.title ? { was } : {}) });
  return out === list ? list : trimActivity(out, at);
}

/**
 * The days of somebody who has joined are theirs alone, as on the server (WCW-D43). Written here they stayed on
 * this phone and showed time together that isn't there, so no screen can (WCW-252). Answers and votes are only ever
 * mine (WCW-256): the actions for them take no name.
 */
const mayWrite = (x: { spaceId: string; memberId: string }) => mayActFor(spaceById(get(), x.spaceId), x.memberId);
/** Of these entries, the ones somebody else has to change on their own phone. */
const theirs = (ids: Iterable<string>) => {
  const asked = new Set(ids);
  return new Set(get().availability.filter((a) => asked.has(a.id) && !mayWrite(a)).map((a) => a.id));
};

export type RestorableKey = "tasks" | "shopping" | "notes" | "events" | "expenses" | "polls" | "settlements" | "asks";

export const actions = {
  completeOnboarding(name: string, first: { name: string; kind: SpaceKind; people: string[] } | null) {
    const personal: Space = { id: uid(), name: tr("Personal"), kind: "personal", members: [{ id: ME, name }], createdAt: Date.now(), owner: ME };
    const spaces = [personal];
    if (first) {
      spaces.push({
        id: uid(),
        name: first.name,
        kind: first.kind,
        owner: ME,
        createdAt: Date.now(),
        members: [{ id: ME, name }, ...first.people.filter(Boolean).map((p) => ({ id: uid(), name: p.trim() }))],
      });
      const cap = memberCap(false);
      if (spaces[1].members.length > cap) throw new ActionError(fullOnFree(cap));
    }
    update(() => ({ profile: { ...get().profile, name, onboarded: true }, spaces, activeSpaceId: null }));
    return spaces[spaces.length - 1].id;
  },

  setName(name: string) {
    update((s) => ({
      profile: { ...s.profile, name },
      spaces: s.spaces.map((sp) => ({ ...sp, members: sp.members.map((m) => (m.id === ME ? { ...m, name } : m)) })),
    }));
  },
  /** Pick a drawn character as your picture, or undefined for initials (WCW-107). */
  setAvatar(avatar: string | undefined) {
    update((s) => ({ profile: { ...s.profile, avatar } }));
  },
  setCurrency(currency: Currency) {
    try { localStorage.setItem(CURRENCY_CHOSEN, "1"); } catch { /* blocked storage: asked again next time, harmless */ }
    update((s) => ({ profile: { ...s.profile, currency } }));
  },
  setActiveSpace(id: string | null) {
    update(() => ({ activeSpaceId: id }));
  },

  createSpace(name: string, kind: SpaceKind, people: string[]) {
    const s = get();
    if (kind === "personal") throw new ActionError(tr("You already have a personal space."));
    const gate = canCreateSharedSpace(ownedSharedCount(s));
    if (!gate.allowed) {
      countFunnelStep("limit_hit_space_cap"); // WCW-201
      throw new ActionError(spaceCapText());
    }
    const sp: Space = {
      id: uid(),
      name: name.trim(),
      kind,
      owner: ME,
      createdAt: Date.now(),
      members: [{ id: ME, name: s.profile.name }, ...people.filter((p) => p.trim()).map((p) => ({ id: uid(), name: p.trim() }))],
    };
    const cap = spaceMemberCap(s, null);
    if (sp.members.length > cap) throw new ActionError(fullOnFree(cap));
    update((st) => ({ spaces: [...st.spaces, sp] }));
    return sp.id;
  },
  /**
   * Keeps a Free Together result (WCW-032) as a shared space: everyone in the link
   * becomes a person in it and their week becomes their availability. `meIndex` is
   * the person who is using this device. Finishes onboarding if it hasn't happened.
   * With the same people as in a space that exists, it goes into that one (WCW-252).
   */
  importTogether(t: Together, meIndex: number): string {
    const me = t.people[meIndex];
    if (!me) throw new ActionError(tr("Pick which one is you."));
    const people = [me, ...t.people.filter((_, i) => i !== meIndex)];
    const others = people.slice(1).map((p) => p.name);
    let spaceId = spaceOfLink(get(), t, meIndex)?.id;
    if (!spaceId) {
      const block = keepBlock(get(), t, meIndex);
      if (block) throw new ActionError(block.text);
      const kind: SpaceKind = t.people.length === 2 ? "couple" : "friends";
      const name = others.length === 1 ? `${me.name} & ${others[0]}` : "Free Together";
      if (!get().profile.onboarded) spaceId = actions.completeOnboarding(me.name, { name, kind, people: others });
      else spaceId = actions.createSpace(name, kind, others);
    }
    const code = encodeTogether(t);
    // An older link never takes the place of what was kept after it.
    if (keptLater(spaceId, code)) update(() => ({ activeSpaceId: spaceId }));
    else {
      const { gone, add } = newerTimes(get(), spaceById(get(), spaceId)!, t, meIndex);
      update((st) => ({ availability: [...st.availability.filter((a) => !gone.has(a.id)), ...add.map((a) => ({ ...a, id: uid() }))], activeSpaceId: spaceId }));
      noteKept(spaceId, code);
    }
    return spaceId;
  },
  renameSpace(id: string, name: string) {
    update((s) => ({ spaces: s.spaces.map((x) => (x.id === id ? { ...x, name } : x)) }));
  },
  deleteSpace(id: string) {
    forgetBuys(id);
    forgetSeen(id);
    update((s) => ({
      spaces: s.spaces.filter((x) => x.id !== id),
      events: s.events.filter((x) => x.spaceId !== id),
      availability: s.availability.filter((x) => x.spaceId !== id),
      tasks: s.tasks.filter((x) => x.spaceId !== id),
      shopping: s.shopping.filter((x) => x.spaceId !== id),
      notes: s.notes.filter((x) => x.spaceId !== id),
      polls: s.polls.filter((x) => x.spaceId !== id),
      expenses: s.expenses.filter((x) => x.spaceId !== id),
      settlements: s.settlements.filter((x) => x.spaceId !== id),
      budgets: s.budgets.filter((x) => x.spaceId !== id),
      activity: s.activity.filter((x) => x.spaceId !== id),
      meals: s.meals.filter((x) => x.spaceId !== id),
      mealTemplates: s.mealTemplates.filter((x) => x.spaceId !== id),
      asks: s.asks.filter((x) => x.spaceId !== id),
      activeSpaceId: s.activeSpaceId === id ? null : s.activeSpaceId,
    }));
  },
  /** `id` when something already knows them by it: a cost split with somebody typed into its form (WCW-244). */
  addMember(spaceId: string, name: string, id = uid()): string | undefined {
    const s = get();
    const sp = spaceById(s, spaceId);
    if (!sp) return undefined;
    if (sp.members.some((m) => m.id === id)) return id;
    const block = memberBlock(s, spaceId);
    if (block) throw new ActionError(block);
    update((st) => ({ spaces: st.spaces.map((x) => (x.id === spaceId ? { ...x, members: [...x.members, { id, name: name.trim() }] } : x)) }));
    return id;
  },
  removeMember(spaceId: string, memberId: string) {
    if (memberId === ME) return;
    const block = memberRemovalBlock(get(), spaceId, memberId);
    if (block) throw new ActionError(block);
    update((s) => ({
      spaces: s.spaces.map((x) => (x.id === spaceId ? { ...x, members: x.members.filter((m) => m.id !== memberId) } : x)),
      availability: s.availability.filter((a) => !(a.spaceId === spaceId && a.memberId === memberId)),
      // Nobody cooks for someone who left; dinners already eaten keep their record.
      meals: s.meals.map((m) => (m.spaceId !== spaceId || m.cookedAt || !m.portions.some((p) => p.memberId === memberId) ? m : { ...m, portions: m.portions.filter((p) => p.memberId !== memberId) })),
    }));
  },
  /**
   * What I say about a shared plan that has passed, or `reopened` to take the answer back (WCW-261). A line for everybody in
   * the space, see ./domain/planAnswers.ts; nothing about the plan itself changes.
   */
  sayPlan(id: string, action: PlanAction) {
    update((s) => {
      const e = s.events.find((x) => x.id === id);
      if (!e || s.spaces.find((x) => x.id === e.spaceId)?.kind === "personal") return {};
      // The newest word counts, so a second tap in the same millisecond, or after a clock that ran ahead, still comes last.
      const at = Math.max(Date.now(), ...s.activity.filter((a) => a.list === "plans" && a.itemId === id).map((a) => a.at + 1));
      return { activity: trimActivity(logActivity(s.activity, { id: uid(), spaceId: e.spaceId, list: "plans", itemId: id, title: PLAN_LINE, action, was: planWas(e, isoFromMs), by: ME, at }), Date.now()) };
    });
  },

  addEvent(e: Omit<CalEvent, "id">) {
    const ev = { ...e, id: uid() };
    update((s) => ({ events: [...s.events, ev] }));
    noteOnce("first_plan"); // WCW-158 funnel: once per device
    countFunnelStep("plan_made"); // WCW-186: every new plan, as a daily number (off until FUNNEL_COUNT_ON)
    return ev.id;
  },
  deleteEvent(id: string) {
    update((s) => ({ events: s.events.filter((x) => x.id !== id) }));
  },
  /** Who's in (WCW-052): sets my answer; the same answer again, or null, clears it. Everybody else gives theirs on their own phone (WCW-256). */
  answerEvent(id: string, a: Answer | null) {
    update((s) => {
      let off: CalEvent | undefined;
      const events = s.events.map((x) => {
        if (x.id !== id) return x;
        const { rsvp: _old, ...rest } = x;
        void _old;
        const rsvp = answerRsvp(x.rsvp, ME, a), next = rsvp ? { ...rest, rsvp } : rest;
        if (x.rsvp?.[ME] && !rsvp?.[ME]) off = next;
        return next;
      });
      return { events, ...(off ? { asks: withoutMine(s.asks, off) } : {}) };
    });
  },

  /** Asks the others in the space about something that is there (WCW-259). Returns its id, for Undo. */
  ask(a: Pick<Ask, "spaceId" | "kind" | "items" | "start" | "end" | "why">): string {
    const ask: Ask = { ...a, id: uid(), by: ME, at: Date.now() };
    update((s) => ({ asks: [...s.asks, ask] }));
    return ask.id;
  },
  /** Takes my own question back, as if never asked. */
  unask(id: string) {
    update((s) => ({ asks: s.asks.filter((x) => x.id !== id || x.by !== ME) }));
  },
  /** My answer to somebody's question; null takes it back. */
  answerAsk(id: string, a: AskAnswer | null) {
    update((s) => ({ asks: s.asks.map((x) => (x.id === id ? answered(x, ME, a) : x)) }));
  },

  addAvailability(a: Omit<AvailabilityEntry, "id">) {
    // e.g. 02:00–03:00 on spring-forward night: those times don't happen that day (QA-05).
    if (!mayWrite(a)) throw new ActionError(tr("Only {name} can mark these days", { name: memberName(get(), a.memberId) }));
    if (!(a.end > a.start)) throw new ActionError(tr("Those times don’t exist on this day because the clocks go forward. Pick another time."));
    update((s) => ({ availability: [...s.availability, { ...a, id: uid() }] }));
  },
  deleteAvailability(id: string) {
    actions.deleteAvailabilityMany([id]);
  },
  /** Adds many free/busy entries in one change (repeat week, calendar import). Returns their ids, for Undo. */
  addAvailabilityMany(list: Omit<AvailabilityEntry, "id">[]): string[] {
    const added = list.filter((a) => a.end > a.start && mayWrite(a)).map((a) => ({ ...a, id: uid() }));
    if (added.length) update((s) => ({ availability: [...s.availability, ...added] }));
    return added.map((a) => a.id);
  },
  /**
   * Takes some entries away and adds others in one change (paint and its Undo, WCW-056).
   * Entries that carry an id keep it, so Undo puts back exactly what was there.
   */
  swapAvailability(removeIds: string[], add: (Omit<AvailabilityEntry, "id"> & { id?: string })[]): string[] {
    const kept = theirs(removeIds);
    const gone = new Set(removeIds.filter((id) => !kept.has(id)));
    const added = add.filter((a) => a.end > a.start && mayWrite(a)).map((a) => ({ ...a, id: a.id ?? uid() }));
    if (gone.size || added.length) update((s) => ({ availability: [...s.availability.filter((x) => !gone.has(x.id)), ...added] }));
    return added.map((a) => a.id);
  },
  deleteAvailabilityMany(ids: string[]) {
    const kept = theirs(ids);
    const gone = new Set(ids.filter((id) => !kept.has(id)));
    if (gone.size) update((s) => ({ availability: s.availability.filter((x) => !gone.has(x.id)) }));
  },

  addTask(spaceId: string, title: string, due?: string, assignee?: string, repeat?: Omit<Repeat, "start"> & { start?: string }, details: Omit<TaskDetails, "by"> = {}, remind?: Remind) {
    const id = uid();
    // a repeating task always has a due date: its first turn is today unless one was picked
    const first = repeat ? due ?? todayISO() : due;
    // (a reminder known by its last date counts from that one, so the 31st stays the 31st)
    const rep: Repeat | undefined = repeat ? { ...repeat, start: repeat.start ?? first! } : undefined;
    // only-me to-dos are never someone else's job (WCW-D65)
    const owner = details.private ? ME : assignee;
    const extra = clean({ ...details, due: first, by: ME });
    const task: Task = { id, spaceId, title: title.trim(), due: first, assignee: owner, done: false, createdAt: Date.now(), ...extra, ...(rep ? { repeat: rep } : {}), ...(remind ? { remind } : {}) };
    update((s) => ({ tasks: [...s.tasks, task], activity: logTask(s.activity, task, "added") }));
    return id;
  },
  /** Undo of an add (to-dos and groceries): the item goes and so does its "added" line, as if never added. */
  unadd(key: "tasks" | "shopping", ids: string[]) {
    const gone = new Set(ids);
    update((s) => ({
      [key]: (s[key] as { id: string }[]).filter((t) => !gone.has(t.id)),
      activity: s.activity.filter((a) => !(gone.has(a.itemId) && a.action === "added" && a.by === ME)),
    }) as Partial<State>);
  },
  /**
   * Changes a to-do's title, day, owner and details (WCW-058). Who added it stays; I'm
   * marked as the last to change it (WCW-103). Returns the Undo: back as it was, line gone.
   */
  editTask(id: string, patch: { title: string; due?: string; assignee?: string } & Omit<TaskDetails, "by">): () => void {
    const before = get().tasks.find((t) => t.id === id);
    const now = Date.now();
    let logged: Activity | undefined;
    update((s) => ({
      tasks: s.tasks.map((t) => {
        if (t.id !== id) return t;
        const { kind: _k, time: _t, mins: _m, place: _p, note: _n, private: _v, ...base } = t;
        void _k; void _t; void _m; void _p; void _n; void _v;
        const due = t.repeat ? patch.due ?? t.due : patch.due;
        const extra = clean({ ...patch, due, by: t.by });
        return { ...base, title: patch.title.trim() || t.title, due, assignee: extra.private ? ME : patch.assignee, ...extra, editedBy: ME, editedAt: now };
      }),
    }));
    const after = get().tasks.find((t) => t.id === id);
    if (before && after) {
      const activity = logTask(get().activity, after, "edited", now, before.title);
      if (activity !== get().activity) { logged = activity[activity.length - 1]; update(() => ({ activity })); }
    }
    return () => {
      if (before) actions.putTask(before);
      if (logged) { const lid = logged.id; update((s) => ({ activity: s.activity.filter((a) => a.id !== lid) })); }
    };
  },
  /**
   * Several tasks to another day in one change (WCW-260); everything else about them stays. `since`: this puts them back
   * where a move at that time took them from, so its own lines leave the history again.
   */
  moveTasks(moves: readonly { id: string; due: string }[], { at: now = Date.now(), since }: { at?: number; since?: number } = {}) {
    const to = new Map(moves.map((m) => [m.id, m.due]));
    update((s) => {
      const moved = s.tasks.filter((t) => to.has(t.id) && to.get(t.id) !== t.due);
      if (!moved.length) return {};
      const activity = since === undefined
        ? moved.reduce((list, t) => logTask(list, t, "edited", now), s.activity)
        : s.activity.filter((a) => !(to.has(a.itemId) && a.by === ME && a.action === "edited" && a.at >= since));
      return { tasks: s.tasks.map((t) => (moved.includes(t) ? { ...t, due: to.get(t.id)!, editedBy: ME, editedAt: now } : t)), activity };
    });
  },
  /**
   * Changes a long-term reminder (WCW-224): what, when, how often, how early, who. A changed
   * day or rhythm counts from the new date, and opens one that was over again. Returns the
   * Undo, like editTask.
   */
  editReminder(id: string, patch: { title: string; due: string; assignee?: string; repeat?: Omit<Repeat, "start">; remind: Remind }): () => void {
    const before = get().tasks.find((t) => t.id === id);
    if (!before) return () => {};
    const { repeat: was, doneBy, doneAt, ...rest } = before;
    const again = reopens(before, patch);
    const base = again ? { ...rest, done: false } : { ...rest, ...(doneBy ? { doneBy } : {}), ...(doneAt ? { doneAt } : {}) };
    const remind = again && doneAt ? { ...patch.remind, last: isoFromMs(doneAt) } : patch.remind;
    const same = !!was && !!patch.repeat && before.due === patch.due && was.every === patch.repeat.every && was.interval === patch.repeat.interval && !was.fromDone === !patch.repeat.fromDone;
    const repeat = patch.repeat ? { ...was, ...patch.repeat, start: same ? was.start : patch.due } : undefined;
    if (repeat && !patch.repeat!.fromDone) delete repeat.fromDone;
    const now = Date.now();
    const after: Task = { ...base, title: patch.title.trim() || before.title, due: patch.due, assignee: before.private ? ME : patch.assignee, remind, ...(repeat ? { repeat } : {}), editedBy: ME, editedAt: now };
    const activity = logTask(get().activity, after, "edited", now, before.title);
    const line = activity[activity.length - 1];
    update((s) => ({ tasks: s.tasks.map((t) => (t.id === id ? after : t)), activity }));
    return () => {
      actions.putTask(before);
      if (line && line.itemId === id && line.action === "edited" && line.at === now) update((s) => ({ activity: s.activity.filter((a) => a.id !== line.id) }));
    };
  },
  toggleTask(id: string) {
    const now = Date.now();
    update((s) => {
      const t = s.tasks.find((x) => x.id === id);
      if (!t) return {};
      const next: Task = t.done ? { ...t, done: false } : { ...t, done: true, doneBy: ME, doneAt: now };
      if (!next.done) { delete next.doneBy; delete next.doneAt; }
      return { tasks: s.tasks.map((x) => (x.id === id ? next : x)), activity: logTask(s.activity, t, next.done ? "done" : "undone", now) };
    });
  },
  /**
   * Ticks a task off. A repeating task stays open and moves to its next turn
   * (next due date, next person if they take turns). Returns the task as it was,
   * for Undo via putTask(), and as it is now.
   */
  finishTask(id: string): { before: Task; after: Task } | undefined {
    const s = get();
    const t = s.tasks.find((x) => x.id === id);
    if (!t) return undefined;
    // checkData() doesn't vet `repeat` (a newer release may extend it; the task must survive a rollback), so check it here
    if (!isRepeat(t.repeat) || t.done) {
      actions.toggleTask(id);
      return { before: t, after: { ...t, done: !t.done } };
    }
    // (somebody the account has no seat for is passed by: a turn of theirs couldn't go up, and the tick with it, WCW-245)
    const members = (s.spaces.find((x) => x.id === t.spaceId)?.members ?? []).map((m) => m.id).filter((x) => !waitingHere.includes(x));
    const now = Date.now();
    // the turn is done: it stays open for the next one, and remembers who did this one (WCW-103)
    const after: Task = { ...t, due: nextDue(t.repeat, t.due, todayISO()), assignee: nextAssignee(t.repeat, t.assignee, members), doneBy: ME, doneAt: now };
    // A long-term reminder rests again until its next date, and says when it was last done (WCW-224).
    const remind = remindOf(t);
    if (remind) after.remind = { days: remind.days, ...(remind.about ? { about: remind.about } : {}), last: todayISO() };
    update((st) => ({ tasks: st.tasks.map((x) => (x.id === id ? after : x)), activity: logTask(st.activity, t, "done", now) }));
    return { before: t, after };
  },
  /** Undo of finishTask: the to-do back as it was. Its "done" line may have gone up already, so one that takes it back follows it. */
  unfinishTask(before: Task) {
    actions.putTask(before);
    const last = latestFor(get().activity, before.id);
    if (last && last.by === ME && last.action === "done") update((s) => ({ activity: logTask(s.activity, before, "undone") }));
  },
  /** Puts a task back exactly as given (Undo of finishTask). */
  putTask(task: Task) {
    update((s) => ({ tasks: s.tasks.some((x) => x.id === task.id) ? s.tasks.map((x) => (x.id === task.id ? task : x)) : [...s.tasks, task] }));
  },
  deleteTask(id: string) {
    update((s) => {
      const t = s.tasks.find((x) => x.id === id);
      return { tasks: s.tasks.filter((x) => x.id !== id), activity: t ? logTask(s.activity, t, "removed", Date.now()) : s.activity };
    });
  },

  addShopping(spaceId: string, titles: string[]) {
    const now = Date.now();
    const items: ShopItem[] = titles
      .map((t) => t.trim())
      .filter(Boolean)
      .map((t) => {
        const { title, qty } = parseQty(t);
        return { id: uid(), spaceId, title, qty, done: false, createdAt: now, addedBy: ME };
      });
    update((s) => ({ shopping: [...s.shopping, ...items], activity: logShop(s.activity, items, "added", now) }));
    recordBuys(spaceId, items.map((x) => x.title));
    return items.map((x) => x.id);
  },
  /** Undo of addShopping: the items go and so do their "added" lines, as if never added. */
  unaddShopping(ids: string[]) {
    actions.unadd("shopping", ids);
  },
  toggleShopping(id: string) {
    const now = Date.now();
    update((s) => {
      const x = s.shopping.find((t) => t.id === id);
      if (!x) return {};
      const next: ShopItem = x.done ? { ...x, done: false } : { ...x, done: true, doneBy: ME, doneAt: now };
      if (!next.done) { delete next.doneBy; delete next.doneAt; }
      return { shopping: s.shopping.map((t) => (t.id === id ? next : t)), activity: logShop(s.activity, [x], next.done ? "bought" : "unbought", now) };
    });
  },
  deleteShopping(id: string) {
    update((s) => {
      const x = s.shopping.find((t) => t.id === id);
      return { shopping: s.shopping.filter((t) => t.id !== id), activity: x ? logShop(s.activity, [x], "removed", Date.now()) : s.activity };
    });
  },
  clearBought(spaceId: string) {
    update((s) => {
      const bought = s.shopping.filter((t) => t.spaceId === spaceId && t.done);
      return { shopping: s.shopping.filter((t) => !bought.includes(t)), activity: logShop(s.activity, bought, "cleared", Date.now()) };
    });
  },
  /**
   * A grocery item changed in its sheet (WCW-069): saved in place and marked as changed by me.
   * Returns the Undo, which puts it back as it was and takes the "changed" line away.
   */
  editShopping(next: ShopItem): () => void {
    const now = Date.now();
    const before = get().shopping.find((x) => x.id === next.id);
    const item: ShopItem = { ...next, editedBy: ME, editedAt: now };
    let logged: Activity | undefined;
    update((s) => {
      const activity = logShop(s.activity, [item], "edited", now, before?.title);
      logged = activity[activity.length - 1];
      return { shopping: s.shopping.map((x) => (x.id === item.id ? item : x)), activity };
    });
    return () => {
      if (before) actions.put("shopping", before);
      if (logged) { const id = logged.id; update((s) => ({ activity: s.activity.filter((a) => a.id !== id) })); }
    };
  },

  addNote(spaceId: string, text: string) {
    const id = uid();
    update((s) => ({ notes: [{ id, spaceId, text: text.trim(), createdAt: Date.now() }, ...s.notes] }));
    return id;
  },
  /** Change a note's words (WCW-101); returns the note as it was, for Undo. */
  editNote(id: string, text: string) {
    const before = get().notes.find((n) => n.id === id);
    if (!before) return undefined;
    update((s) => ({ notes: s.notes.map((n) => (n.id === id ? { ...n, text: text.trim() } : n)) }));
    return before;
  },
  deleteNote(id: string) {
    update((s) => ({ notes: s.notes.filter((n) => n.id !== id) }));
  },

  addPoll(spaceId: string, question: string, options: Omit<PollOption, "id" | "votes">[], deadline?: string, hidden = false) {
    const p: Poll = {
      id: uid(),
      spaceId,
      question: question.trim(),
      deadline,
      createdAt: Date.now(),
      ...(hidden ? { hidden: true } : {}),
      options: options.filter((o) => o.label.trim()).map((o) => ({ ...o, id: uid(), votes: [] })),
    };
    if (p.options.length < 2) throw new ActionError(tr("Add at least two options."));
    update((s) => ({ polls: [p, ...s.polls] }));
    return p.id;
  },
  /** My vote for one answer, on or off. */
  toggleVote(pollId: string, optionId: string) {
    update((s) => ({
      polls: s.polls.map((p) =>
        p.id !== pollId || p.confirmedOptionId
          ? p
          : {
              ...p,
              options: p.options.map((o) =>
                o.id !== optionId ? o : { ...o, votes: o.votes.includes(ME) ? o.votes.filter((v) => v !== ME) : [...o.votes, ME] },
              ),
            },
      ),
    }));
  },
  /** Confirm once: creates exactly one event and locks the poll. False when there was nothing to close, as somebody was faster (WCW-251). */
  confirmPoll(pollId: string, optionId: string): boolean {
    const s = get();
    const p = s.polls.find((x) => x.id === pollId);
    const o = p?.options.find((x) => x.id === optionId);
    if (!p || !o || p.confirmedOptionId) return false;
    const plan: CalEvent[] = o.start && o.end ? [{ id: uid(), spaceId: p.spaceId, title: planTitle(p), start: o.start, end: o.end, allDay: false, fromPollId: p.id }] : [];
    // A plan can be left from an earlier closing, when a phone opened the poll without hearing of it: this one takes its place (WCW-251).
    if (plan.length || s.events.some((e) => isPlanOf(e, p))) update((st) => ({ events: [...st.events.filter((e) => !isPlanOf(e, p)), ...plan] }));
    update((st) => ({ polls: st.polls.map((x) => (x.id === pollId ? { ...x, confirmedOptionId: optionId, eventId: plan[0]?.id } : x)) }));
    return true;
  },
  /**
   * Opens a closed poll again (WCW-248): the votes are as they were, and the plan made from it leaves
   * the calendar, because it isn't agreed any more. Two phones that closed it at once made two (WCW-251).
   * A closing date that has passed goes too, or nobody could vote; not when this only undoes the closing (`isUndo`).
   * Returns how to put it all back, for Undo.
   */
  reopenPoll(pollId: string, isUndo = false): (() => void) | undefined {
    const s = get();
    const p = s.polls.find((x) => x.id === pollId);
    if (!p?.confirmedOptionId) return undefined;
    const plans = s.events.filter((e) => isPlanOf(e, p));
    const { confirmedOptionId: _option, eventId: _event, deadline, ...rest } = p;
    void _option; void _event;
    const isOver = !isUndo && !!deadline && deadline < todayISO();
    const open: Poll = { ...rest, ...(deadline && !isOver ? { deadline } : {}) };
    update((st) => ({ polls: st.polls.map((x) => (x.id === pollId ? open : x)), ...(plans.length ? { events: st.events.filter((e) => !isPlanOf(e, p)) } : {}) }));
    return () => {
      // Closed by somebody else meanwhile: that counts, with the plan made of it. And no plan without its poll or its answer (WCW-251).
      const now = get().polls.find((x) => x.id === pollId);
      if (!now || now.confirmedOptionId || !now.options.some((o) => o.id === p.confirmedOptionId)) return;
      for (const e of plans) actions.restore("events", e);
      // Votes that came in meanwhile stay.
      update((st) => ({ polls: st.polls.map((x) => (x.id === pollId ? { ...x, confirmedOptionId: p.confirmedOptionId, ...(p.eventId ? { eventId: p.eventId } : {}), ...(isOver ? { deadline } : {}) } : x)) }));
    };
  },
  /**
   * A changed poll (WCW-069): reworded or removed options lose their votes (people voted for
   * the old words); the rest keep them. Decided polls stay as they are. Returns votes cleared.
   */
  editPoll(id: string, question: string, drafts: OptionDraft[], deadline?: string) {
    const p = get().polls.find((x) => x.id === id);
    if (!p) throw new ActionError(tr("This poll is gone."));
    if (p.confirmedOptionId) throw new ActionError(tr("A decided poll can’t be changed."));
    if (!question.trim()) throw new ActionError(tr("Ask a question."));
    const { poll, cleared } = applyPollEdit(p, question, drafts, deadline, uid);
    if (poll.options.length < 2) throw new ActionError(tr("Add at least two options."));
    update((s) => ({ polls: s.polls.map((x) => (x.id === id ? poll : x)) }));
    return cleared;
  },
  /**
   * Anyone in the space adds an answer, or another time, to an open poll (WCW-145) and
   * votes for it. Returns whether it was new; an answer already there gets the vote instead.
   */
  suggestPollOption(pollId: string, label: string, time?: { start: number; end: number }) {
    const p = get().polls.find((x) => x.id === pollId);
    if (!p) throw new ActionError(tr("This poll is gone."));
    const r = suggestOption(p, label, ME, uid, time);
    if (!r.ok) throw new ActionError(r.reason === "decided" ? tr("A decided poll can’t be changed.") : r.reason === "full" ? tr("This poll has all the answers it can take.") : tr("Type an answer."));
    update((s) => ({ polls: s.polls.map((x) => (x.id === pollId ? r.poll : x)) }));
    return r.added;
  },
  /**
   * Undo of a changed poll and of a suggested answer: `after` is the poll as that left it. Only what it changed goes
   * back, so an answer or a vote that came in meanwhile stays (WCW-253). Not once the poll was closed: only opening
   * it again changes that (WCW-251).
   */
  putPollBack(before: Poll, after: Poll) {
    const now = get().polls.find((x) => x.id === before.id);
    if (now && !now.confirmedOptionId) actions.put("polls", undoPollEdit(before, after, now));
  },
  deletePoll(id: string) {
    update((s) => ({ polls: s.polls.filter((p) => p.id !== id) }));
  },

  addExpense(e: Omit<Expense, "id">) {
    const id = uid();
    update((s) => ({ expenses: [{ ...e, id }, ...s.expenses] }));
    return id;
  },
  /** Several costs in one step, newest list first; deleteExpenses takes them all back (WCW-227). */
  addExpenses(xs: Omit<Expense, "id">[]): string[] {
    const added = xs.map((e) => ({ ...e, id: uid() }));
    update((s) => ({ expenses: [...added, ...s.expenses] }));
    return added.map((e) => e.id);
  },
  /** Puts a cost on a line of the budget, or (undefined) back on the one its title says. The cost itself stays, thanks and all. */
  sortExpense(id: string, category: string | undefined) {
    update((s) => ({ expenses: s.expenses.map((x) => {
      if (x.id !== id || x.category === category) return x;
      const { category: _was, ...rest } = x;
      void _was;
      return category ? { ...rest, category } : rest;
    }) }));
  },
  /** One-tap thanks for a cost someone else covered (WCW-217); the same call takes it back. */
  thankFor(id: string, on: boolean) {
    update((s) => ({ expenses: s.expenses.map((x) => {
      if (x.id !== id || !!x.thanks?.includes(ME) === on) return x;
      const { thanks: was, ...rest } = x;
      const thanks = on ? [...(was ?? []), ME] : (was ?? []).filter((m) => m !== ME);
      return thanks.length ? { ...rest, thanks } : rest;
    }) }));
  },
  deleteExpense(id: string) {
    update((s) => ({ expenses: s.expenses.filter((x) => x.id !== id) }));
  },
  deleteExpenses(ids: readonly string[]) {
    update((s) => ({ expenses: s.expenses.filter((x) => !ids.includes(x.id)) }));
  },
  addSettlement(x: Omit<Settlement, "id">) {
    const id = uid();
    update((s) => ({ settlements: [{ ...x, id }, ...s.settlements] }));
    return id;
  },
  deleteSettlement(id: string) {
    update((s) => ({ settlements: s.settlements.filter((x) => x.id !== id) }));
  },
  /** Sets the space's monthly budget (0 clears it, goals included). Everyone in the space sees the same one. */
  /** `opened`: the budget the sheet was opened with. What was changed in it since counts, the rest stays as somebody made it meanwhile (WCW-268). */
  setBudget(spaceId: string, currency: Currency, monthlyMinor: number, categories?: BudgetCategory[], opened?: Budget) {
    const cats = categories ? cleanCategories(categories) : undefined;
    const total = cats?.length ? cats.reduce((n, c) => n + c.plannedMinor, 0) : monthlyMinor;
    if (!Number.isSafeInteger(total) || total < 0 || total > 100_000_000_00) throw new ActionError(tr("Enter a budget between 0 and 100,000,000."));
    update((s) => {
      const was = s.budgets.find((x) => x.spaceId === spaceId);
      const mine = { currency, monthlyMinor: total, categories: cats, goals: opened?.goals };
      // Another budget altogether by now, or made one here: then it is the sheet's, whole.
      const change = opened && was && changedBudget(opened, was) && changedBudget(opened, mine);
      const next = change ? { ...was, ...joinBudget(was, mine, change).part } : mine;
      // Goals stay with the lines that stay; an amount in another currency is another goal.
      const goals = was?.goals && (next.monthlyMinor > 0 && was.currency === currency ? cleanGoals(was.goals, next.categories ?? []) : []);
      return { budgets: [{ id: spaceId, spaceId, currency, monthlyMinor: next.monthlyMinor, updatedAt: Date.now(), ...(next.categories?.length ? { categories: next.categories } : {}), ...(goals ? { goals } : {}) }, ...s.budgets.filter((x) => x.spaceId !== spaceId)] };
    });
  },
  /**
   * Categories made up while adding a cost (WCW-244). `keys`: what a cost remembers of each, in the
   * same order (null: there is no budget with categories to put it in, or no room). `added`: the new ones, for Undo.
   */
  addCategories(spaceId: string, more: readonly Omit<NewLine, "id">[]): { keys: (string | null)[]; added: string[] } {
    const was = latestState().budgets.find((x) => x.spaceId === spaceId)?.categories;
    if (!was?.length) return { keys: more.map(() => null), added: [] };
    const { lines, keys } = joinLines(was, more.map((n) => ({ ...n, id: uid() })));
    const added = lines.slice(was.length).map((c) => c.id);
    if (added.length) update((s) => ({ budgets: s.budgets.map((b) => (b.spaceId === spaceId ? { ...b, categories: lines, updatedAt: Date.now() } : b)) }));
    return { keys, added };
  },
  /** Undo for them. One that has got an amount or another cost since then stays. */
  removeCategories(spaceId: string, ids: readonly string[]) {
    if (!ids.length) return;
    update((s) => ({ budgets: s.budgets.map((b) => {
      if (b.spaceId !== spaceId || !b.categories) return b;
      const lines = b.categories.filter((c) => !ids.includes(c.id) || c.plannedMinor > 0 || s.expenses.some((e) => e.spaceId === spaceId && e.category === categoryKey(c)));
      return lines.length === b.categories.length ? b : { ...b, categories: lines, ...(b.goals ? { goals: cleanGoals(b.goals, lines) } : {}), updatedAt: Date.now() };
    }) }));
  },
  /** The space's spend goals (WCW-227), all of them at once: withGoal() makes the next list, Undo hands back the last one. */
  setGoals(spaceId: string, goals: readonly SpendGoal[]) {
    update((s) => ({ budgets: s.budgets.map((b) => (b.spaceId === spaceId ? { ...b, goals: cleanGoals(goals, b.categories ?? []), updatedAt: Date.now() } : b)) }));
  },
  /** Undo for a removed budget: plan and goals as they were. */
  restoreBudget(b: Budget) {
    update((s) => ({ budgets: [{ ...b, updatedAt: Date.now() }, ...s.budgets.filter((x) => x.spaceId !== b.spaceId)] }));
  },

  /* ---------- WeCanEat (WCW-212) ---------- */

  /** Plans a dinner: the meal and its plan in the calendar (so Who's in, alerts and .ics work as for any plan). */
  planMeal(m: { spaceId: string; title: string; source?: string; ingredients: Ingredient[]; portions: Portion[]; start: number; end: number }): string {
    const id = uid();
    const eventId = actions.addEvent({ spaceId: m.spaceId, title: m.title, start: m.start, end: m.end, allDay: false });
    const meal: Meal = { id, spaceId: m.spaceId, eventId, date: toISODate(new Date(m.start)), title: m.title, ...(m.source ? { source: m.source } : {}), portions: m.portions, ingredients: m.ingredients, listed: 0, createdAt: Date.now() };
    update((s) => ({ meals: [...s.meals, meal] }));
    return id;
  },
  editMeal(id: string, patch: Partial<Pick<Meal, "portions" | "cooks" | "cookedAt" | "kcal" | "listed" | "expenseId">>) {
    update((s) => ({
      meals: s.meals.map((m) => {
        if (m.id !== id) return m;
        const next = { ...m, ...patch };
        for (const k of ["cooks", "cookedAt", "kcal", "expenseId"] as const) if (next[k] === undefined) delete next[k];
        return next;
      }),
    }));
  },
  /** Takes a dinner and its plan away. Groceries and costs stay. Returns the Undo. */
  deleteMeal(id: string): () => void {
    const s = get();
    const meal = s.meals.find((m) => m.id === id);
    const event = s.events.find((e) => e.id === meal?.eventId);
    update((st) => ({ meals: st.meals.filter((m) => m.id !== id), events: event ? st.events.filter((e) => e.id !== event.id) : st.events }));
    return () => update((st) => ({
      meals: meal && !st.meals.some((m) => m.id === id) ? [...st.meals, meal] : st.meals,
      events: event && !st.events.some((e) => e.id === event.id) ? [...st.events, event] : st.events,
    }));
  },
  /**
   * Puts what these meals still need on the shopping list: one line per ingredient, amounts added
   * to what is there. `skip` holds lines the person unticked. Returns how many lines changed and the Undo.
   */
  listMeals(spaceId: string, mealIds: string[], nameOf: (i: Ingredient) => string, skip: ReadonlySet<string> = new Set()): { count: number; undo: () => void } {
    const s = get();
    const now = Date.now();
    const meals = s.meals.filter((m) => m.spaceId === spaceId && mealIds.includes(m.id) && unlisted(m) > 0);
    const steps = listSteps(shoppingLines(meals, nameOf), s.shopping.filter((x) => x.spaceId === spaceId && !x.done), formatLocale()).filter((x) => x.kind !== "have" && !skip.has(x.line.key));
    const added: ShopItem[] = [];
    const raised = new Map<string, { before: ShopItem; after: ShopItem }>();
    for (const x of steps) {
      if (x.kind === "new") added.push({ id: uid(), spaceId, title: x.line.name, ...(x.qty ? { qty: x.qty } : {}), done: false, createdAt: now, addedBy: ME });
      else if (x.kind === "more") {
        const before = s.shopping.find((i) => i.id === x.itemId)!;
        raised.set(before.id, { before, after: { ...before, qty: x.qty, editedBy: ME, editedAt: now } });
      }
    }
    const had = new Set(s.activity.map((a) => a.id));
    const wasListed = new Map(meals.map((m) => [m.id, m.listed]));
    update((st) => ({
      shopping: [...st.shopping.map((x) => raised.get(x.id)?.after ?? x), ...added],
      activity: logShop(logShop(st.activity, added, "added", now), [...raised.values()].map((r) => r.after), "edited", now),
      meals: st.meals.map((m) => (wasListed.has(m.id) ? { ...m, listed: totalPortions(m) } : m)),
    }));
    recordBuys(spaceId, added.map((x) => x.title));
    const mine = new Set(get().activity.filter((a) => !had.has(a.id)).map((a) => a.id));
    const gone = new Set(added.map((x) => x.id));
    return {
      count: added.length + raised.size,
      undo: () => update((st) => ({
        // someone may have changed the item since: only an amount we wrote goes back
        shopping: st.shopping.filter((x) => !gone.has(x.id)).map((x) => { const r = raised.get(x.id); return r && x.qty === r.after.qty ? { ...r.before, done: x.done } : x; }),
        activity: st.activity.filter((a) => !mine.has(a.id)),
        meals: st.meals.map((m) => (wasListed.has(m.id) ? { ...m, listed: wasListed.get(m.id)! } : m)),
      })),
    };
  },
  /** Splits what a dinner cost by portions, as an ordinary cost in the space. Returns the Undo. */
  splitMeal(id: string, totalMinor: number, paidBy: string, currency: Currency): () => void {
    const m = get().meals.find((x) => x.id === id);
    const here = new Set(spaceById(get(), m?.spaceId)?.members.map((x) => x.id)); // someone who left can't owe
    const weights = m ? portionWeights(m).filter((w) => here.has(w.memberId)) : [];
    if (!m || !weights.length) throw new ActionError(tr("Give at least one person a portion first."));
    const expenseId = actions.addExpense({ spaceId: m.spaceId, title: m.title, paidBy, currency, totalMinor, shares: splitByWeights(totalMinor, weights), date: todayISO() });
    actions.editMeal(id, { expenseId });
    return () => { actions.deleteExpense(expenseId); actions.editMeal(id, { expenseId: undefined }); };
  },
  /** Adds or changes one of the space's own meals. Dinners already planned keep what they had. */
  saveMealTemplate(t: Omit<MealTemplate, "id" | "createdAt"> & { id?: string }): string {
    const old = t.id ? get().mealTemplates.find((x) => x.id === t.id) : undefined;
    const next: MealTemplate = { ...t, id: old?.id ?? uid(), createdAt: old?.createdAt ?? Date.now() };
    update((s) => ({ mealTemplates: old ? s.mealTemplates.map((x) => (x.id === next.id ? next : x)) : [...s.mealTemplates, next] }));
    return next.id;
  },
  /** Returns the Undo. */
  deleteMealTemplate(id: string): () => void {
    const t = get().mealTemplates.find((x) => x.id === id);
    update((s) => ({ mealTemplates: s.mealTemplates.filter((x) => x.id !== id) }));
    return () => { if (t) update((s) => ({ mealTemplates: s.mealTemplates.some((x) => x.id === id) ? s.mealTemplates : [...s.mealTemplates, t] })); };
  },
  /** Deletes every meal and own recipe of a space, for everyone in it, with the dinners' plans. Groceries and costs stay. */
  deleteFoodData(spaceId: string) {
    const events = new Set(get().meals.filter((m) => m.spaceId === spaceId).map((m) => m.eventId));
    update((s) => ({
      meals: s.meals.filter((m) => m.spaceId !== spaceId),
      mealTemplates: s.mealTemplates.filter((x) => x.spaceId !== spaceId),
      events: s.events.filter((e) => !events.has(e.id)),
    }));
  },
  /** This space's meals as a file, with people's names instead of ids. */
  exportFoodJSON(spaceId: string): string {
    const s = get();
    const names = (ids: string[]) => ids.map((x) => memberName(s, x));
    return JSON.stringify({
      format: "wecanwhen-meals", version: 1, exportedAt: new Date().toISOString(), space: spaceById(s, spaceId)?.name,
      meals: s.meals.filter((m) => m.spaceId === spaceId).map(({ spaceId: _s, portions, cooks, ...m }) => { void _s; return { ...m, portions: portions.map((p) => ({ name: memberName(s, p.memberId), n: p.n })), ...(cooks ? { cooks: names(cooks) } : {}) }; }),
      ownMeals: s.mealTemplates.filter((x) => x.spaceId === spaceId).map(({ spaceId: _s, ...t }) => { void _s; return t; }),
    }, null, 2);
  },

  /**
   * Saves an edited item in place (same id), or puts it back as it was (Undo of an edit).
   * Sync uploads it as an upsert. Costs are not edited in place: see replaceExpense.
   */
  put<K extends "events" | "shopping" | "polls">(key: K, item: State[K][number]) {
    update((s) => {
      const list = s[key] as { id: string }[];
      const id = (item as { id: string }).id;
      return { [key]: list.some((x) => x.id === id) ? list.map((x) => (x.id === id ? item : x)) : [...list, item] } as Partial<State>;
    });
  },
  /**
   * A changed cost (WCW-069). The database keeps a cost as written (save_expense ignores an id
   * it has), so a change is the old cost taken away and the new one added, in one step.
   * Returns the new id; Undo is replaceExpense(newId, old) back. Undefined when the cost is gone:
   * somebody changed or deleted it meanwhile, and a new one beside theirs would count twice (WCW-234).
   */
  replaceExpense(id: string, next: Omit<Expense, "id"> & { id?: string }): string | undefined {
    if (!latestState().expenses.some((x) => x.id === id)) return undefined;
    const e = { ...next, id: next.id ?? uid() };
    update((s) => ({ expenses: [...s.expenses.filter((x) => x.id !== id), e] }));
    return e.id;
  },

  /** Undo for a delete: puts the exact item back (same id), unless it is already there. */
  restore<K extends RestorableKey>(key: K, item: State[K][number]) {
    update((s) => {
      const list = s[key] as { id: string }[];
      const id = (item as { id: string }).id;
      if (list.some((x) => x.id === id)) return {};
      // A grocery item back from Remove or Clear: its "removed" line goes too (not yet uploaded: never sent).
      const last = key === "shopping" || key === "tasks" ? latestFor(s.activity, id) : undefined;
      const activity = last && last.by === ME && (last.action === "removed" || last.action === "cleared") ? s.activity.filter((a) => a !== last) : s.activity;
      return { [key]: [...list, item], activity } as Partial<State>;
    });
  },

  exportJSON(): string {
    const { cloud: _link, ...data } = get();
    void _link;
    return JSON.stringify(data, null, 2);
  },
  importJSON(raw: string) {
    if (get().cloud) throw new ActionError(tr("Sign out first to restore a backup: your synced spaces are kept in your account."));
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new ActionError(tr("That file isn’t a WeCanWhen export."));
    }
    // A device export may carry your setup answers (WCW-061); they belong to device prefs, not planner data.
    if (parsed && typeof parsed === "object") delete (parsed as { aboutYou?: unknown }).aboutYou;
    const r = migrate(parsed);
    if (r.status === "newer") throw new ActionError(tr("This backup is from a newer version of WeCanWhen. Update the app, then try again."));
    if (r.status === "invalid" || !Array.isArray(r.data.spaces)) throw new ActionError(tr("That file isn’t a WeCanWhen export."));
    const checked = checkData(r.data);
    if (checked.issues.length) {
      throw new ActionError(tr("This backup is damaged ({issue}), so nothing was restored. Your data on this device is unchanged.", { issue: checked.issues[0] }));
    }
    const { cloud: _ignored, ...rest } = checked.data;
    void _ignored;
    replaceState(withOwnAnswers({ ...emptyState(), ...rest } as State));
  },
  /** Clears this device only. Data already synced to an account stays in the account. */
  resetAll() {
    replaceState(emptyState());
    forgetBuys();
    forgetSeen();
    forgetInvitesSent();
    forgetJoinedLinks();
    forgetLog();
    forgetAsk();
    forgetAskSeen();
    forgetLow();
    forgetPlanDays();
    if (TOGETHER_SCORE) forgetKept();
    try { localStorage.removeItem(CURRENCY_CHOSEN); } catch { /* nothing to clear */ }
  },

  /** Clearly labelled demo data: fictional people, current week. */
  loadDemo(name: string) {
    const me = name || "Alex";
    const today = todayISO();
    const d = (n: number) => addDays(today, n); // rolling from today so the demo is never in the past
    const dayLabel = (n: number, hhmm: string) =>
      `${new Intl.DateTimeFormat(formatLocale(), { weekday: "short" }).format(atLocal(d(n), "12:00"))} ${hhmm}`;
    const home: Space = { id: uid(), name: trc("space", "Home"), kind: "household", owner: ME, createdAt: Date.now(), members: [{ id: ME, name: me }, { id: "demo-jamie", name: "Jamie" }] };
    const crew: Space = {
      id: uid(), name: tr("Thursday crew"), kind: "friends", owner: ME, createdAt: Date.now(),
      members: [{ id: ME, name: me }, ...["Sam", "Noor", "Eli", "Mira"].map((n) => ({ id: `demo-${n.toLowerCase()}`, name: n }))],
    };
    const personal: Space = { id: uid(), name: tr("Personal"), kind: "personal", owner: ME, createdAt: Date.now(), members: [{ id: ME, name: me }] };
    // Jamie added two of the groceries (WCW-103), so the list shows who put what on it.
    const demoShopping: ShopItem[] = [tr("2 oat milk"), tr("Bread"), tr("Tomatoes"), tr("Coffee beans")].map((t, i) => {
      const m = t.match(/^(\d+)\s+(.+)$/);
      const item: ShopItem = { id: uid(), spaceId: home.id, title: m ? m[2].charAt(0).toUpperCase() + m[2].slice(1) : t, done: false, createdAt: Date.now() - (4 - i) * 600_000, addedBy: i % 2 ? "demo-jamie" : ME };
      if (m) item.qty = m[1];
      return item;
    });
    const av = (memberId: string, day: string, from: string, to: string, status: AvailabilityStatus): AvailabilityEntry => ({
      id: uid(), spaceId: home.id, memberId, status, ...intervalFrom(day, from, to),
    });
    const availability = [
      av(ME, d(0), "08:00", "17:00", "busy"), av("demo-jamie", d(0), "22:00", "06:00", "busy"),
      av(ME, d(1), "17:00", "22:00", "free"), av("demo-jamie", d(1), "14:00", "21:00", "free"),
      av(ME, d(2), "09:00", "21:00", "free"), av("demo-jamie", d(2), "10:00", "16:00", "free"),
      av(ME, d(3), "08:00", "17:00", "busy"), av("demo-jamie", d(3), "18:00", "06:00", "busy"),
      av(ME, d(4), "16:00", "23:00", "free"), av("demo-jamie", d(4), "14:00", "18:00", "free"),
      av(ME, d(5), "09:00", "23:00", "free"), av("demo-jamie", d(5), "18:00", "06:00", "busy"),
      av("demo-jamie", d(6), "12:00", "20:00", "free"),
    ];
    const cents = (n: number) => n * 100;
    const split = splitEqually;
    replaceState({
      ...emptyState(),
      profile: { name: me, onboarded: true, currency: "EUR" },
      spaces: [personal, home, crew],
      availability,
      events: [
        { id: uid(), spaceId: crew.id, title: tr("Board games at Noor’s"), start: atLocal(d(3), "19:00"), end: atLocal(d(3), "22:00"), allDay: false, rsvp: { "demo-noor": "going", "demo-sam": "going", "demo-eli": "maybe", "demo-mira": "no" } },
        { id: uid(), spaceId: home.id, title: tr("Vet check-up"), start: atLocal(d(4), "09:30"), end: atLocal(d(4), "10:00"), allDay: false },
      ],
      tasks: [
        { id: uid(), spaceId: home.id, title: tr("Clean kitchen"), due: today, assignee: ME, done: false, createdAt: Date.now() },
        { id: uid(), spaceId: home.id, title: tr("Take the bins out"), due: d(1), assignee: "demo-jamie", done: false, createdAt: Date.now(), repeat: { every: "week", interval: 1, start: d(1), rotate: [ME, "demo-jamie"] } },
        { id: uid(), spaceId: home.id, title: tr("Return parcel"), due: d(5), assignee: "demo-jamie", done: false, createdAt: Date.now() },
        // Detailed to-dos (WCW-058): one given to me by Jamie, one I gave Jamie.
        { id: uid(), spaceId: home.id, title: tr("Parents’ evening"), due: d(2), assignee: ME, done: false, createdAt: Date.now(), kind: "school", time: "17:30", mins: 60, place: tr("Room 12"), note: tr("Ask about the swimming club"), by: "demo-jamie" },
        { id: uid(), spaceId: home.id, title: tr("Car service"), due: d(6), assignee: "demo-jamie", done: false, createdAt: Date.now(), kind: "car", time: "08:00", mins: 120, place: tr("Garage on Mill Road"), by: ME },
        { id: uid(), spaceId: personal.id, title: tr("Book dentist"), done: false, createdAt: Date.now() },
      ],
      shopping: demoShopping,
      activity: demoShopping.map((x) => ({ id: uid(), spaceId: home.id, list: "shopping" as const, itemId: x.id, title: x.title, action: "added" as const, by: x.addedBy ?? ME, at: x.createdAt })),
      notes: [{ id: uid(), spaceId: home.id, text: tr("Wi-Fi password is on the fridge 🙂"), createdAt: Date.now() }],
      polls: [
        {
          id: uid(), spaceId: crew.id, question: tr("Weekend dinner?"), createdAt: Date.now(), deadline: d(3),
          options: [
            { id: uid(), label: dayLabel(4, "19:00"), start: atLocal(d(4), "19:00"), end: atLocal(d(4), "22:00"), votes: ["demo-sam", "demo-mira"] },
            { id: uid(), label: dayLabel(5, "19:00"), start: atLocal(d(5), "19:00"), end: atLocal(d(5), "22:00"), votes: ["demo-sam", "demo-noor", "demo-eli", "demo-mira"] },
            { id: uid(), label: dayLabel(6, "13:00"), start: atLocal(d(6), "13:00"), end: atLocal(d(6), "15:00"), votes: ["demo-eli"] },
          ],
        },
      ],
      expenses: [
        { id: uid(), spaceId: crew.id, title: tr("Board game café"), paidBy: "demo-noor", currency: "EUR", totalMinor: cents(84), shares: split(cents(84), [ME, "demo-sam", "demo-noor", "demo-eli"]), date: d(0) },
        { id: uid(), spaceId: crew.id, title: tr("Pizza night"), paidBy: ME, currency: "EUR", totalMinor: cents(36) + 50, shares: split(cents(36) + 50, [ME, "demo-sam", "demo-mira"]), date: d(1) },
        ...homeMonths(),
      ],
      // Monthly budget for Home (WCW-077) in lines (WCW-082), so the scoreboard and the split bar have something to show.
      budgets: [{
        id: home.id, spaceId: home.id, currency: "EUR", monthlyMinor: cents(1900), updatedAt: Date.now(),
        categories: [
          { id: "demo-rent", name: tr("Rent"), plannedMinor: cents(1200), preset: "rent" },
          { id: "demo-bills", name: tr("Bills"), plannedMinor: cents(200), preset: "bills" },
          { id: "demo-groceries", name: tr("Groceries"), plannedMinor: cents(400), preset: "groceries" },
          { id: "demo-eating", name: tr("Eating out"), plannedMinor: cents(100), preset: "eating" },
        ],
      }],
    });
    // Two earlier months of Home costs and this month so far: rent, energy that ran over, the shop.
    function homeMonths(): Expense[] {
      const pair = [ME, "demo-jamie"];
      const out: Expense[] = [];
      const month = today.slice(0, 7);
      const back = (m: string, n: number) => { const [y, mo] = m.split("-").map(Number); const t = new Date(Date.UTC(y, mo - 1 - n, 1)); return t.toISOString().slice(0, 7); };
      const day = Number(today.slice(8, 10));
      const on = (m: string, dd: number) => `${m}-${String(m === month ? Math.min(dd, day) : dd).padStart(2, "0")}`;
      const cost = (title: string, paidBy: string, amount: number, date: string): Expense => ({ id: uid(), spaceId: home.id, title, paidBy, currency: "EUR", totalMinor: amount, shares: split(amount, pair), date });
      for (const n of [2, 1]) {
        const m = back(month, n);
        out.push(cost(tr("Rent"), ME, cents(1200), on(m, 1)), cost(tr("Energy"), "demo-jamie", cents(150), on(m, 4)), cost(tr("Groceries"), "demo-jamie", cents(320), on(m, 20)));
      }
      out.push(cost(tr("Rent"), ME, cents(1200), on(month, 1)), cost(tr("Energy"), "demo-jamie", cents(195), on(month, 4)), cost(tr("Groceries"), "demo-jamie", cents(140), on(month, 9)));
      return out.sort((a, b) => b.date.localeCompare(a.date));
    }
    // A few weeks of shopping, so "Often on your list" has something to offer in the demo.
    forgetBuys();
    forgetSeen();
    for (const week of [[tr("Bananas"), tr("Eggs"), tr("Pasta")], [tr("Bananas"), tr("Eggs"), tr("Yoghurt")], [tr("Bananas"), tr("Pasta"), tr("Dish soap")]]) recordBuys(home.id, week);
  },
};
