/**
 * Shape check for on-device data and backups (QA-06 / WCW-013). No framework imports.
 *
 * Every screen assumes the lists are arrays and each item has the fields it
 * reads. A backup or stored copy that breaks that (for example `"events": null`)
 * used to be accepted and then crashed /app on every load.
 *
 * checkData() never throws. It returns a repaired copy plus a list of what was
 * wrong, so callers decide: a restore refuses a damaged backup, while load()
 * keeps the raw copy aside and runs on the repaired one.
 *
 * Unknown fields (top level and on items) are kept, so data written by a newer
 * release survives a rollback (see ./schema.ts).
 */

type Rec = Record<string, unknown>;
type Check = (x: Rec) => boolean;

const CURRENCIES = ["CZK", "EUR", "USD", "GBP", "PLN"];
const SPACE_KINDS = ["personal", "couple", "household", "family", "friends", "travel", "custom"];
const STATUSES = ["free", "busy"];

const isRec = (x: unknown): x is Rec => !!x && typeof x === "object" && !Array.isArray(x);
const str = (x: unknown) => typeof x === "string";
const num = (x: unknown) => typeof x === "number" && Number.isFinite(x);
const int = (x: unknown) => Number.isSafeInteger(x);
const bool = (x: unknown) => typeof x === "boolean";
const opt = (test: (x: unknown) => boolean) => (x: unknown) => x === undefined || x === null || test(x);
const oneOf = (values: string[]) => (x: unknown) => str(x) && values.includes(x as string);
const listOf = (test: (x: unknown) => boolean) => (x: unknown) => Array.isArray(x) && x.every(test);
const rec = (fields: Record<string, (x: unknown) => boolean>): Check => (x) =>
  Object.entries(fields).every(([k, test]) => test(x[k]));

const member = (x: unknown) => isRec(x) && rec({ id: str, name: str, account: opt(bool) })(x);
/** Who's in answers (WCW-052): member id -> going | maybe | no. */
const rsvpMap = (x: unknown) => isRec(x) && Object.values(x).every(oneOf(["going", "maybe", "no"]));
const budgetCategory = (x: unknown) => isRec(x) && rec({ id: str, name: str, plannedMinor: int, preset: opt(str) })(x);
const spendGoal = (x: unknown) => isRec(x) && rec({ id: str, line: opt(str), capMinor: int })(x);
const share = (x: unknown) => isRec(x) && rec({ memberId: str, amountMinor: int })(x);
const pollOption = (x: unknown) =>
  isRec(x) && rec({ id: str, label: str, start: opt(num), end: opt(num), votes: listOf(str) })(x);

const ingredient = (x: unknown) => isRec(x) && rec({ k: opt(str), name: str, qty: num, unit: oneOf(["g", "ml", "pc"]) })(x);
const portion = (x: unknown) => isRec(x) && rec({ memberId: str, n: num })(x);

/** Required fields per list, mirroring the interfaces in ../store.ts. */
export const ITEM_CHECKS: Record<string, Check> = {
  spaces: rec({ id: str, name: str, kind: oneOf(SPACE_KINDS), members: listOf(member), createdAt: num, owner: str }),
  events: rec({ id: str, spaceId: str, title: str, start: num, end: num, allDay: bool, note: opt(str), fromPollId: opt(str), rsvp: opt(rsvpMap) }),
  availability: rec({ id: str, spaceId: str, memberId: str, start: num, end: num, status: oneOf(STATUSES) }),
  tasks: rec({ id: str, spaceId: str, title: str, due: opt(str), assignee: opt(str), done: bool, createdAt: num, doneBy: opt(str), doneAt: opt(num), editedBy: opt(str), editedAt: opt(num) }),
  shopping: rec({ id: str, spaceId: str, title: str, qty: opt(str), done: bool, createdAt: num, addedBy: opt(str), doneBy: opt(str), doneAt: opt(num), editedBy: opt(str), editedAt: opt(num) }),
  notes: rec({ id: str, spaceId: str, text: str, createdAt: num }),
  polls: rec({
    id: str, spaceId: str, question: str, options: listOf(pollOption), deadline: opt(str),
    confirmedOptionId: opt(str), eventId: opt(str), createdAt: num, hidden: opt(bool),
  }),
  expenses: rec({ id: str, spaceId: str, title: str, paidBy: str, currency: oneOf(CURRENCIES), totalMinor: int, shares: listOf(share), date: str, treat: opt(bool), eventId: opt(str), thanks: opt(listOf(str)), category: opt(str) }),
  settlements: rec({ id: str, spaceId: str, from: str, to: str, currency: oneOf(CURRENCIES), amountMinor: int, date: str }),
  budgets: rec({ id: str, spaceId: str, currency: oneOf(CURRENCIES), monthlyMinor: int, updatedAt: num, categories: opt(listOf(budgetCategory)), goals: opt(listOf(spendGoal)) }),
  // Who did what on a list (WCW-103). `list` and `action` are plain text so a newer release may add kinds.
  activity: rec({ id: str, spaceId: str, list: str, itemId: str, title: str, action: str, by: str, at: num, was: opt(str) }),
  // WeCanEat (WCW-212)
  meals: rec({
    id: str, spaceId: str, eventId: opt(str), date: str, title: str, source: opt(str), portions: listOf(portion), ingredients: listOf(ingredient), listed: num,
    cooks: opt(listOf(str)), cookedAt: opt(num), kcal: opt(num), expenseId: opt(str), createdAt: num,
  }),
  // Questions about these things (WCW-259)
  asks: rec({
    id: str, spaceId: str, kind: oneOf(["event", "task", "shopping", "poll", "expense"]), items: listOf(str), by: str, at: num, start: opt(num), end: opt(num), why: opt(str),
    answers: opt((x) => isRec(x) && Object.values(x).every(oneOf(["yes", "change", "no"]))),
  }),
  mealTemplates: rec({ id: str, spaceId: str, title: str, ingredients: listOf(ingredient), serves: num, method: opt(str), createdAt: num }),
};

const PROFILE_DEFAULT = { name: "", onboarded: false, currency: "EUR" };

export interface CheckResult {
  /** Copy with every known list an array of well-formed items. */
  data: Rec;
  /** Plain-language problems found; empty when the data was already sound. */
  issues: string[];
}

export function checkData(input: Rec): CheckResult {
  const data: Rec = { ...input };
  const issues: string[] = [];

  const p = input.profile;
  if (p === undefined) {
    data.profile = { ...PROFILE_DEFAULT };
  } else if (!isRec(p)) {
    data.profile = { ...PROFILE_DEFAULT };
    issues.push("profile is not an object");
  } else {
    const fixed: Rec = { ...p };
    if (!str(p.name)) { fixed.name = PROFILE_DEFAULT.name; issues.push("profile.name is not text"); }
    if (!bool(p.onboarded)) { fixed.onboarded = PROFILE_DEFAULT.onboarded; issues.push("profile.onboarded is not true/false"); }
    if (!oneOf(CURRENCIES)(p.currency)) { fixed.currency = PROFILE_DEFAULT.currency; issues.push("profile.currency is not supported"); }
    data.profile = fixed;
  }

  for (const [key, ok] of Object.entries(ITEM_CHECKS)) {
    const list = input[key];
    if (list === undefined) { data[key] = []; continue; } // older backups may predate a list
    if (!Array.isArray(list)) { data[key] = []; issues.push(`${key} is not a list`); continue; }
    const kept = list.filter((x) => isRec(x) && ok(x));
    if (kept.length !== list.length) issues.push(`${list.length - kept.length} of ${list.length} ${key} are damaged`);
    data[key] = kept;
  }

  const active = input.activeSpaceId;
  if (active !== undefined && active !== null && !str(active)) {
    data.activeSpaceId = null;
    issues.push("activeSpaceId is not text");
  } else if (str(active) && !(data.spaces as Rec[]).some((s) => s.id === active)) {
    data.activeSpaceId = null; // points at a space that isn't there: show all spaces
  }

  return { data, issues };
}
