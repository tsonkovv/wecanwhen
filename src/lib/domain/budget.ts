/**
 * Shared monthly budget and group orders (WCW-077). Pure, no framework imports.
 * Integer minor units only. Records money; never moves it (PRODUCT-CONTRACT.md).
 *
 *  - monthScore: this month's shared costs against the space's monthly budget,
 *    who paid what, each person's fair half (or third…), and what is more or
 *    less than usual (the average of the last three months that had costs).
 *  - splitByItems: a group order where everyone had their own thing, plus
 *    delivery or tip shared equally between the people who ordered.
 *  - payBackText: the reminder a payer sends through their own chat.
 */
import { msg } from "../i18n/msg";
import { splitEqually, validateCustomSplit, type Currency, type ExpenseEntry, type Share } from "./money";

export interface BudgetExpense extends ExpenseEntry {
  title: string;
  date: string;
  /** The budget line someone put this cost on (a `categoryKey`, or OTHER_ID). Not set: the title decides. */
  category?: string;
}

/** "2026-12-15" → "2026-12". */
export const monthOf = (dateISO: string) => dateISO.slice(0, 7);

/** The month before "2026-01" is "2025-12". */
export function prevMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

/** And the one after "2026-12" is "2027-01". */
export function nextMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

export function daysInMonth(month: string): number {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** "Usual" means this everywhere: the last three months before `month` that had costs, nearest first. */
export function usualMonths(costs: readonly { date: string; currency: Currency }[], currency: Currency, month: string, n = 3): string[] {
  const had = new Set(costs.filter((e) => e.currency === currency).map((e) => monthOf(e.date)));
  const out: string[] = [];
  let m = month;
  for (let guard = 0; out.length < n && guard < 24; guard++) {
    m = prevMonth(m);
    if (had.has(m)) out.push(m);
  }
  return out;
}

/** Same thing, typed differently: "Rent ", "rent" → "rent". */
const lineKey = (title: string) => title.trim().toLocaleLowerCase().replace(/\s+/g, " ");

/** Below this a difference to usual is noise, not news (5 % of usual, at least 1 unit). */
export const notable = (diff: number, usual: number) => Math.abs(diff) >= Math.max(100, Math.round(usual * 0.05));

export interface PersonScore {
  memberId: string;
  /** Paid this month. */
  paidMinor: number;
  /** Their part of what was spent this month (by each cost's own split). */
  partMinor: number;
  /** paid - part: positive = put in more than their part so far. */
  aheadMinor: number;
  /** Average paid in the last months with costs, or null when there is no history. */
  usualMinor: number | null;
  /** paid - usual when notable, else 0; null without history. */
  vsUsualMinor: number | null;
}

export interface LineScore { title: string; totalMinor: number; usualMinor: number | null; vsUsualMinor: number | null; count: number }

export interface MonthScore {
  month: string;
  currency: Currency;
  budgetMinor: number;
  spentMinor: number;
  /** budget - spent; negative = over budget. */
  leftMinor: number;
  /** Where spending would be today if it were spread evenly over the month. */
  paceMinor: number;
  /** Spending in the same month on average over the history months, or null. */
  usualSpentMinor: number | null;
  people: PersonScore[];
  /** Biggest lines first. */
  lines: LineScore[];
}

/**
 * Scores one month for one space and currency. `memberIds` lists everyone in the
 * space so people who paid nothing still get a row. `history` = how many earlier
 * months to average (only months with at least one cost count).
 */
export function monthScore(input: {
  expenses: BudgetExpense[];
  currency: Currency;
  month: string;
  budgetMinor: number;
  memberIds: string[];
  today?: string;
  history?: number;
}): MonthScore {
  const { currency, month, memberIds } = input;
  if (!Number.isSafeInteger(input.budgetMinor) || input.budgetMinor < 0) throw new RangeError("budget must be a non-negative integer");
  const mine = input.expenses.filter((e) => e.currency === currency);
  const byMonth = new Map<string, BudgetExpense[]>();
  for (const e of mine) {
    validateCustomSplit(e.totalMinor, e.shares);
    const k = monthOf(e.date);
    byMonth.set(k, [...(byMonth.get(k) ?? []), e]);
  }
  const now = byMonth.get(month) ?? [];

  const past = usualMonths(mine, currency, month, input.history).map((m) => byMonth.get(m)!);
  const avg = (f: (xs: BudgetExpense[]) => number) => (past.length ? Math.round(past.reduce((s, xs) => s + f(xs), 0) / past.length) : null);

  const paid = (xs: BudgetExpense[], id: string) => xs.reduce((s, e) => s + (e.paidBy === id ? e.totalMinor : 0), 0);
  const part = (xs: BudgetExpense[], id: string) => xs.reduce((s, e) => s + (e.shares.find((x) => x.memberId === id)?.amountMinor ?? 0), 0);
  const ids = [...memberIds, ...new Set(now.flatMap((e) => [e.paidBy, ...e.shares.map((x) => x.memberId)]).values())].filter((id, i, a) => a.indexOf(id) === i);

  const people: PersonScore[] = ids.map((memberId) => {
    const paidMinor = paid(now, memberId);
    const partMinor = part(now, memberId);
    const usualMinor = avg((xs) => paid(xs, memberId));
    const d = usualMinor === null ? null : paidMinor - usualMinor;
    return { memberId, paidMinor, partMinor, aheadMinor: paidMinor - partMinor, usualMinor, vsUsualMinor: d === null ? null : notable(d, usualMinor!) ? d : 0 };
  });

  const groups = new Map<string, { title: string; total: number; count: number }>();
  for (const e of now) {
    const k = lineKey(e.title);
    const g = groups.get(k) ?? { title: e.title.trim(), total: 0, count: 0 };
    g.total += e.totalMinor;
    g.count += 1;
    groups.set(k, g);
  }
  const lines: LineScore[] = [...groups].map(([k, g]) => {
    const usualMinor = avg((xs) => xs.reduce((s, e) => s + (lineKey(e.title) === k ? e.totalMinor : 0), 0));
    const d = usualMinor === null || usualMinor === 0 ? null : g.total - usualMinor;
    return { title: g.title, totalMinor: g.total, count: g.count, usualMinor: usualMinor || null, vsUsualMinor: d === null ? null : notable(d, usualMinor!) ? d : 0 };
  }).sort((a, b) => b.totalMinor - a.totalMinor || a.title.localeCompare(b.title));

  const spentMinor = now.reduce((s, e) => s + e.totalMinor, 0);
  const days = daysInMonth(month);
  const day = input.today && monthOf(input.today) === month ? Number(input.today.slice(8, 10)) : input.today && input.today < month ? 0 : days;
  return {
    month,
    currency,
    budgetMinor: input.budgetMinor,
    spentMinor,
    leftMinor: input.budgetMinor - spentMinor,
    paceMinor: Math.round((input.budgetMinor * day) / days),
    usualSpentMinor: avg((xs) => xs.reduce((s, e) => s + e.totalMinor, 0)),
    people,
    lines,
  };
}

/**
 * A group order: what each person had, plus extras (delivery, tip) shared
 * equally between the people who had something. Shares always add up to the
 * total. People with 0 and no extras are left out of the split.
 */
export function splitByItems(items: Share[], extraMinor = 0): { totalMinor: number; shares: Share[] } {
  for (const x of [...items.map((i) => i.amountMinor), extraMinor]) {
    if (!Number.isSafeInteger(x) || x < 0) throw new RangeError("amounts must be non-negative integers");
  }
  const who = items.filter((i) => i.amountMinor > 0);
  if (!who.length) throw new RangeError("at least one person needs an amount");
  const extra = extraMinor > 0 ? splitEqually(extraMinor, who.map((i) => i.memberId)) : [];
  const shares = who.map((i) => ({ memberId: i.memberId, amountMinor: i.amountMinor + (extra.find((x) => x.memberId === i.memberId)?.amountMinor ?? 0) }));
  const totalMinor = shares.reduce((s, x) => s + x.amountMinor, 0);
  return { totalMinor, shares: validateCustomSplit(totalMinor, shares) };
}


/* ---------------- categories (WCW-082) ---------------- */

/** A line of the monthly budget: rent, bills, groceries… `preset` keeps the built-in words after a rename. */
export interface BudgetCategory { id: string; name: string; plannedMinor: number; preset?: PresetId }

export const PRESETS = ["rent", "bills", "groceries", "eating", "transport", "kids", "fun"] as const;
export type PresetId = (typeof PRESETS)[number];

// Labels are English keys; screens show them through tr() (WCW-099).
export const PRESET_NAME: Record<PresetId, string> = {
  rent: msg("Rent"), bills: msg("Bills"), groceries: msg("Groceries"), eating: msg("Eating out"), transport: msg("Transport"), kids: msg("Kids"), fun: msg("Fun"),
};

/** Words that put a cost under a built-in category (English and Czech, lower case, no accents). */
const PRESET_WORDS: Record<PresetId, string[]> = {
  rent: ["rent", "mortgage", "najem", "hypoteka", "landlord"],
  bills: ["bill", "bills", "energy", "energie", "energia", "energii", "electricity", "power", "gas", "water", "internet", "wifi", "broadband", "phone", "mobile", "insurance", "netflix", "spotify", "subscription", "tv", "council tax", "elektrina", "plyn", "voda", "pojisteni", "inkaso", "fees", "poplatky"],
  groceries: ["grocery", "groceries", "shop", "shopping", "supermarket", "food", "lidl", "tesco", "albert", "billa", "kaufland", "penny", "rohlik", "aldi", "market", "nakup", "potraviny"],
  eating: ["pizza", "restaurant", "dinner", "lunch", "breakfast", "takeaway", "take away", "delivery", "wolt", "foodora", "coffee", "cafe", "bar", "drinks", "sushi", "burger", "kebab", "restaurace"],
  transport: ["fuel", "petrol", "diesel", "taxi", "uber", "bolt", "train", "bus", "tram", "metro", "parking", "ticket", "car", "benzin", "jizdenka"],
  kids: ["kids", "school", "daycare", "nursery", "nappies", "diapers", "toys", "skolka", "skola"],
  fun: ["cinema", "movie", "concert", "games", "gym", "trip", "holiday", "tickets", "kino", "dovolena"],
};

const fold = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const hasWord = (text: string, w: string) => new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`).test(text);

/**
 * Which category a cost belongs to, read from its title: the category's own
 * name first ("Rent" → Rent, "Kids' football" → Kids), then a built-in
 * category's words ("Electricity" → Bills), else null (shown as Other).
 */
export function categoryOf(title: string, cats: readonly BudgetCategory[]): string | null {
  const t = fold(title);
  if (!t) return null;
  for (const c of cats) {
    const n = fold(c.name);
    if (n && (hasWord(t, n) || hasWord(t, n.replace(/s$/, "")))) return c.id;
  }
  for (const c of cats) {
    if (c.preset && PRESET_WORDS[c.preset].some((w) => hasWord(t, w))) return c.id;
  }
  return null;
}

export interface CategoryScore { id: string; name: string; plannedMinor: number; spentMinor: number; usualMinor: number | null }
export const OTHER_ID = "other";

/** What a cost or a spend goal remembers of a line: a built-in one by its word, so renaming it or setting the budget up again keeps the link. */
export const categoryKey = (c: BudgetCategory): string => c.preset ?? c.id;

/** The line with this key, or none when it is gone from the budget. */
export const lineByKey = (key: string | undefined, lines: readonly BudgetCategory[]) => (key ? lines.find((c) => categoryKey(c) === key) ?? lines.find((c) => c.id === key) : undefined);

/** The line a cost counts on: the one picked for it, else what its title says; null = Other. */
export function costLine(e: { title: string; category?: string }, lines: readonly BudgetCategory[]): string | null {
  if (e.category === OTHER_ID) return null;
  return lineByKey(e.category, lines)?.id ?? categoryOf(e.title, lines);
}

/**
 * This month's spend per category, in category order, with "Other" last when
 * something didn't match. usual = average of the history months that had costs.
 */
export function categoryScores(input: {
  expenses: BudgetExpense[];
  currency: Currency;
  month: string;
  categories: readonly BudgetCategory[];
  history?: number;
}): CategoryScore[] {
  const mine = input.expenses.filter((e) => e.currency === input.currency);
  const byMonth = new Map<string, BudgetExpense[]>();
  for (const e of mine) byMonth.set(monthOf(e.date), [...(byMonth.get(monthOf(e.date)) ?? []), e]);
  const past = usualMonths(mine, input.currency, input.month, input.history).map((m) => byMonth.get(m)!);
  const sum = (xs: BudgetExpense[], id: string) => xs.reduce((s, e) => s + ((costLine(e, input.categories) ?? OTHER_ID) === id ? e.totalMinor : 0), 0);
  const now = byMonth.get(input.month) ?? [];
  const rows = [...input.categories.map((c) => ({ id: c.id, name: c.name, plannedMinor: c.plannedMinor })), { id: OTHER_ID, name: "Other", plannedMinor: 0 }];
  return rows
    .map((r) => ({ ...r, spentMinor: sum(now, r.id), usualMinor: past.length ? Math.round(past.reduce((s, xs) => s + sum(xs, r.id), 0) / past.length) : null }))
    .filter((r) => r.id !== OTHER_ID || r.spentMinor > 0);
}

/** A budget holds this many categories: the chart's colours. */
export const MAX_LINES = 8;
const cleanName = (name: string) => name.trim().replace(/\s+/g, " ").slice(0, 40);

/** Checks and cleans categories typed by a person: names trimmed and unique, amounts whole minor units, at most 8. */
export function cleanCategories(cats: readonly BudgetCategory[]): BudgetCategory[] {
  const seen = new Set<string>();
  const out: BudgetCategory[] = [];
  for (const c of cats) {
    const name = cleanName(c.name);
    if (!name || seen.has(fold(name))) continue;
    if (!Number.isSafeInteger(c.plannedMinor) || c.plannedMinor < 0) throw new RangeError("amounts must be non-negative integers");
    seen.add(fold(name));
    out.push({ id: c.id, name, plannedMinor: c.plannedMinor, ...(c.preset && PRESETS.includes(c.preset) ? { preset: c.preset } : {}) });
  }
  return out.slice(0, MAX_LINES);
}

/** A category made up while adding a cost (WCW-244): what it is called, or which built-in one it is. */
export interface NewLine { id: string; name: string; preset?: PresetId }

/** The line that is already this one: the same built-in category, or the same name whatever its capitals and accents. */
export const sameLine = (n: Omit<NewLine, "id">, lines: readonly BudgetCategory[]) => lines.find((c) => (n.preset && c.preset === n.preset) || fold(c.name) === fold(n.name));

/**
 * The budget's lines with new ones after them, and what a cost remembers of each new one (its
 * `categoryKey`), in the order they came. Nothing is planned for a new line, so the month's total
 * stays what it was. One the budget has already is that line. Without a name, or as a ninth: null.
 */
export function joinLines(lines: readonly BudgetCategory[], more: readonly NewLine[]): { lines: BudgetCategory[]; keys: (string | null)[] } {
  const out = [...lines];
  const keys = more.map((n) => {
    const name = cleanName(n.name);
    let line = name ? sameLine({ name, preset: n.preset }, out) : undefined;
    if (name && !line && out.length < MAX_LINES) out.push((line = { id: n.id, name, plannedMinor: 0, ...(n.preset ? { preset: n.preset } : {}) }));
    return line ? categoryKey(line) : null;
  });
  return { lines: out, keys };
}

/** An amount to stay under each month (WCW-227), on one line of the budget or on the whole month. What it comes to: ./budgetGoals.ts. */
export interface SpendGoal {
  id: string;
  /** The line it is about (its `categoryKey`). Not set: the whole month. */
  line?: string;
  capMinor: number;
}

/** One for each of the eight lines a budget can have, and one for the whole month. */
export const MAX_GOALS = 9;

/** What a budget can keep: whole amounts above zero, on lines it still has, one goal each. */
export function cleanGoals(goals: readonly SpendGoal[], lines: readonly BudgetCategory[]): SpendGoal[] {
  const out: SpendGoal[] = [];
  for (const { id, line, capMinor } of goals) {
    if (!Number.isSafeInteger(capMinor) || capMinor <= 0) continue;
    const at = lineByKey(line, lines);
    if (line && !at) continue;
    const key = at && categoryKey(at);
    if (out.some((g) => g.line === key || g.id === id)) continue;
    out.push(key ? { id, line: key, capMinor } : { id, capMinor });
  }
  return out.slice(0, MAX_GOALS);
}

interface Plan { currency: Currency; monthlyMinor: number; categories?: readonly BudgetCategory[]; goals?: readonly SpendGoal[] }
/**
 * What one change of a budget touched (WCW-267): the month's amount where there are no categories; by their id the
 * categories that came, went or got another amount, those with another name, and which are new; and the goals by the line
 * they are for ("": the whole month).
 */
export interface BudgetChange { amount?: true; lines: string[]; names: string[]; added: string[]; goals: string[] }
/** Nothing planned in any category is no budget, as everywhere in the app: the sheet removes one like that. */
const kindOf = (b: Plan) => (b.monthlyMinor <= 0 ? "none" : b.categories?.length ? "lines" : "amount");
const goalFor = (g: SpendGoal) => g.line ?? "";

/** What is different now. Undefined: it is another budget altogether (set, removed, put into another currency or into categories), and all of it counts. */
export function changedBudget(was: Plan, now: Plan): BudgetChange | undefined {
  if (was.currency !== now.currency || kindOf(was) !== kindOf(now)) return undefined;
  const touched = <T>(a: readonly T[] = [], b: readonly T[] = [], key: (x: T) => string, what: (x: T) => unknown = (x) => x) => {
    const before = new Map(a.map((x) => [key(x), JSON.stringify(what(x))])), after = new Map(b.map((x) => [key(x), JSON.stringify(what(x))]));
    return [...new Set([...before.keys(), ...after.keys()])].filter((k) => before.get(k) !== after.get(k));
  };
  const lines = touched(was.categories, now.categories, (c) => c.id, (c) => c.plannedMinor);
  return {
    ...(kindOf(now) === "amount" && was.monthlyMinor !== now.monthlyMinor ? { amount: true } : {}),
    lines, names: touched(was.categories, now.categories, (c) => c.id, (c) => [c.name, c.preset]),
    added: lines.filter((id) => !was.categories?.some((c) => c.id === id)), goals: touched(was.goals, now.goals, goalFor),
  };
}

/**
 * My change put into the budget as somebody else has made it meanwhile: only what is different in it then. A category
 * they took out stays out, and a change to a budget they removed or put into another currency means nothing there.
 * `keys`: a category both made is theirs, and what costs and goals remember of mine (its `categoryKey`) becomes this.
 */
export function joinBudget(theirs: Plan, mine: Plan, change: BudgetChange): { part: { monthlyMinor?: number; categories?: BudgetCategory[]; goals?: SpendGoal[] }; keys: Map<string, string> } {
  const part: ReturnType<typeof joinBudget>["part"] = {}, keys = new Map<string, string>();
  if (theirs.currency !== mine.currency || kindOf(theirs) === "none") return { part, keys };
  const now = new Map((mine.categories ?? []).map((c) => [c.id, c]));
  let lines = theirs.categories ?? [];
  if (lines.length && (change.lines.length || change.names.length)) {
    const kept = lines.flatMap((c) => {
      const isNamed = change.names.includes(c.id), isPlanned = change.lines.includes(c.id), my = now.get(c.id);
      if (!my) return isPlanned ? [] : c;
      return { ...c, ...(isNamed ? { name: my.name, preset: my.preset } : {}), ...(isPlanned ? { plannedMinor: my.plannedMinor } : {}) };
    });
    for (const my of (mine.categories ?? []).filter((c) => change.added.includes(c.id))) {
      const same = sameLine(my, kept);
      if (!same) { kept.push(my); continue; }
      if (!same.plannedMinor) kept[kept.indexOf(same)] = { ...same, plannedMinor: my.plannedMinor };
      keys.set(categoryKey(my), categoryKey(same));
    }
    lines = part.categories = cleanCategories(kept);
    part.monthlyMinor = lines.reduce((n, c) => n + c.plannedMinor, 0);
  } else if (!lines.length && change.amount) part.monthlyMinor = mine.monthlyMinor;
  const isMine = (g: SpendGoal) => change.goals.includes(goalFor(g));
  const myGoals = (mine.goals ?? []).filter(isMine).map((g) => (g.line && keys.has(g.line) ? { ...g, line: keys.get(g.line)! } : g));
  if (change.goals.length) part.goals = cleanGoals([...(theirs.goals ?? []).filter((g) => !isMine(g)), ...myGoals], lines);
  return { part, keys };
}

/** Starting categories by kind of space, amounts left for the person to fill. */
export function suggestedPresets(kind: string): PresetId[] {
  if (kind === "couple") return ["rent", "bills", "groceries", "eating"];
  if (kind === "family") return ["rent", "bills", "groceries", "kids"];
  if (kind === "household") return ["rent", "bills", "groceries"];
  return ["groceries", "eating", "transport", "fun"];
}

/** The usual categories a budget doesn't have yet, the ones for its kind of space first. With `nameOf` (the names as they are shown) also without those a line of its own is called like: that one would be the same line. */
export function missingPresets(lines: readonly { preset?: PresetId; name?: string }[], kind: string, nameOf?: (p: PresetId) => string): PresetId[] {
  const called = new Set(nameOf && lines.map((l) => fold(l.name ?? "")));
  return [...new Set([...suggestedPresets(kind), ...PRESETS])].filter((p) => !lines.some((l) => l.preset === p) && !(nameOf && called.has(fold(nameOf(p)))));
}

/** A name somebody typed that is one of these usual categories' (in the language they see): it is that one then, with the words costs find it by. */
export const presetNamed = (name: string, among: readonly PresetId[], nameOf: (p: PresetId) => string): PresetId | undefined => among.find((p) => fold(nameOf(p)) === fold(name));

/* ---------------- notes under the headline (WCW-150) ---------------- */

/** What was spent in `month` up to and including day `day` (1-based), in one currency. */
export function spentByDay(expenses: readonly BudgetExpense[], currency: Currency, month: string, day: number): number {
  return expenses.reduce((s, e) => s + (e.currency === currency && monthOf(e.date) === month && Number(e.date.slice(8, 10)) <= day ? e.totalMinor : 0), 0);
}

/**
 * One short thing worth knowing about the month, beyond the headline. Ids are
 * category ids; the card turns them into names and sentences.
 *  - over-line: a line went past its plan (the biggest overrun).
 *  - unsorted: costs that match no line (shown when they matter: over budget, or a big share of the day-to-day money).
 *  - due: fixed lines (rent, bills) planned but not paid yet this month.
 *  - pace: where the month ends if day-to-day spending keeps its pace (vsPlan 0 = about on plan).
 *  - last-month: spent so far against the same day last month (0 never shows).
 */
export type BudgetNote =
  | { kind: "over-line"; id: string; overMinor: number }
  | { kind: "unsorted"; minor: number }
  | { kind: "due"; lines: { id: string; minor: number }[]; minor: number }
  | { kind: "pace"; endMinor: number; vsPlanMinor: number }
  | { kind: "last-month"; month: string; diffMinor: number };

/** Where a month ends when day-to-day spending keeps its pace: from day five, and not on the last day. */
export function paceEnd(m: { flexSpentMinor: number; fixedMinor: number; day: number; days: number }): number | null {
  if (m.day < 5 || m.day >= m.days || m.flexSpentMinor <= 0) return null;
  return Math.round((m.flexSpentMinor * m.days) / m.day) + m.fixedMinor;
}

/**
 * The notes for the card, most useful first, at most `max`. Pure: the card
 * passes this month's category scores and which lines are fixed (rent, bills).
 */
export function budgetNotes(input: {
  expenses: readonly BudgetExpense[];
  currency: Currency;
  month: string;
  /** Today's day of the month (1-based). */
  day: number;
  budgetMinor: number;
  cats: readonly CategoryScore[];
  fixedIds: ReadonlySet<string>;
  max?: number;
}): BudgetNote[] {
  const { expenses, currency, month, day, budgetMinor, cats, fixedIds } = input;
  const days = daysInMonth(month);
  const spent = spentByDay(expenses, currency, month, days);
  const out: BudgetNote[] = [];
  const over = spent > budgetMinor;

  const overLine = cats
    .filter((c) => c.id !== OTHER_ID && c.plannedMinor > 0 && c.spentMinor > c.plannedMinor)
    .sort((a, b) => b.spentMinor - b.plannedMinor - (a.spentMinor - a.plannedMinor))[0];
  if (overLine) out.push({ kind: "over-line", id: overLine.id, overMinor: overLine.spentMinor - overLine.plannedMinor });

  const fixedSpent = cats.filter((c) => fixedIds.has(c.id)).reduce((s, c) => s + c.spentMinor, 0);
  const other = cats.find((c) => c.id === OTHER_ID)?.spentMinor ?? 0;
  if (other > 0 && cats.length > 1 && (over || other * 4 >= spent - fixedSpent)) out.push({ kind: "unsorted", minor: other });

  // Not paid yet: nothing or under half of the planned amount (a bill a little under plan is paid, not due).
  const due = cats.filter((c) => fixedIds.has(c.id) && c.spentMinor * 2 < c.plannedMinor);
  if (due.length && day < days) out.push({ kind: "due", lines: due.map((c) => ({ id: c.id, minor: c.plannedMinor - c.spentMinor })), minor: due.reduce((s, c) => s + c.plannedMinor - c.spentMinor, 0) });

  // Pace: day-to-day spend so far, carried to the month's end, plus the fixed lines as planned (or as paid, if more).
  const fixedPlanned = cats.filter((c) => fixedIds.has(c.id)).reduce((s, c) => s + c.plannedMinor, 0);
  const toDate = spentByDay(expenses, currency, month, day);
  const flexSpent = toDate - Math.min(fixedSpent, toDate);
  const endMinor = over ? null : paceEnd({ flexSpentMinor: flexSpent, fixedMinor: Math.max(fixedPlanned, fixedSpent), day, days });
  if (endMinor !== null) {
    const d = endMinor - budgetMinor;
    out.push({ kind: "pace", endMinor, vsPlanMinor: notable(d, budgetMinor) ? d : 0 });
  }

  const prev = prevMonth(month);
  const hadPrev = expenses.some((e) => e.currency === currency && monthOf(e.date) === prev);
  if (hadPrev) {
    const then = spentByDay(expenses, currency, prev, Math.min(day, daysInMonth(prev)));
    const d = toDate - then;
    if (notable(d, then)) out.push({ kind: "last-month", month: prev, diffMinor: d });
  }

  return out.slice(0, input.max ?? 2);
}
