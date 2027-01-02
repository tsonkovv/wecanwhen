/**
 * WeCanEat (WCW-212): shared dinners planned on evenings everyone is free. Pure rules, no framework
 * imports. Amounts are per portion in grams, millilitres or pieces, so any mix of portions scales and
 * the shopping list adds up across meals.
 *
 * Energy and price are rough guesses from the ingredient table below. They are always shown as an
 * estimate, belong to the meal and never to a person, and are never compared with a target.
 */
import { msg } from "../i18n/msg";

export type MealUnit = "g" | "ml" | "pc";
/** k: an ingredient from FOODS. Your own ingredients have only a name. qty 0 = no amount given. */
export interface Ingredient { k?: string; name: string; qty: number; unit: MealUnit }
export interface Portion { memberId: string; n: number }

export interface Meal {
  id: string; spaceId: string;
  /** The plan in the calendar. The meal follows its day; without one it keeps `date`. */
  eventId?: string;
  date: string; title: string;
  /** A built-in dish (DISHES id) or one of the space's own meals. */
  source?: string;
  portions: Portion[];
  ingredients: Ingredient[];
  /** Portions already put on the shopping list. */
  listed: number;
  cooks?: string[];
  cookedAt?: number;
  /** Someone's own guess per portion, in place of ours. */
  kcal?: number;
  expenseId?: string;
  createdAt: number;
}
export interface MealTemplate { id: string; spaceId: string; title: string; ingredients: Ingredient[]; serves: number; method?: string; createdAt: number }

/* ---------------- ingredients ---------------- */

interface Food { name: string; /** kcal per 100 g/ml, or per piece */ kcal: number; /** CZK per 100 g/ml, or per piece */ czk: number; /** At home already: counted in the estimate, left off the list. */ staple?: boolean }

/** Rounded everyday values; the prices are guesses for a Czech supermarket in late 2026. */
export const FOODS: Record<string, Food> = {
  potatoes: { name: msg("Potatoes"), kcal: 77, czk: 2.5 },
  onion: { name: msg("Onions"), kcal: 40, czk: 2.5 },
  garlic: { name: msg("Garlic cloves"), kcal: 4, czk: 2 },
  carrot: { name: msg("Carrots"), kcal: 41, czk: 2.5 },
  celeriac: { name: msg("Celeriac"), kcal: 42, czk: 4 },
  parsleyRoot: { name: msg("Parsley root"), kcal: 55, czk: 6 },
  tomatoes: { name: msg("Tinned tomatoes"), kcal: 25, czk: 7 },
  gherkins: { name: msg("Gherkins"), kcal: 15, czk: 8 },
  beef: { name: msg("Stewing beef"), kcal: 200, czk: 32 },
  pork: { name: msg("Pork schnitzels"), kcal: 170, czk: 17 },
  mince: { name: msg("Minced meat"), kcal: 240, czk: 17 },
  chicken: { name: msg("Chicken thighs"), kcal: 180, czk: 10 },
  bacon: { name: msg("Bacon"), kcal: 400, czk: 25 },
  smoked: { name: msg("Smoked meat"), kcal: 200, czk: 22 },
  sausage: { name: msg("Sausage"), kcal: 300, czk: 18 },
  dumplings: { name: msg("Bread dumplings"), kcal: 220, czk: 9 },
  gnocchi: { name: msg("Potato halušky"), kcal: 160, czk: 8 },
  pasta: { name: msg("Pasta"), kcal: 355, czk: 5 },
  lentils: { name: msg("Lentils"), kcal: 340, czk: 7 },
  flour: { name: msg("Plain flour"), kcal: 350, czk: 2 },
  breadcrumbs: { name: msg("Breadcrumbs"), kcal: 370, czk: 5 },
  egg: { name: msg("Eggs"), kcal: 78, czk: 5 },
  milk: { name: msg("Milk"), kcal: 47, czk: 2.2 },
  cream: { name: msg("Cooking cream"), kcal: 135, czk: 11 },
  cheese: { name: msg("Eidam cheese"), kcal: 263, czk: 20 },
  bryndza: { name: msg("Bryndza cheese"), kcal: 270, czk: 28 },
  jam: { name: msg("Jam"), kcal: 250, czk: 14 },
  oil: { name: msg("Oil"), kcal: 830, czk: 5, staple: true },
};

const f = (k: string, qty: number, unit: MealUnit = "g"): Ingredient => ({ k, name: FOODS[k].name, qty, unit });
export interface Dish { id: string; title: string; ingredients: Ingredient[]; method: string }

/** Everyday Czech dinners (and one Slovak neighbour), per portion. */
export const DISHES: readonly Dish[] = [
  { id: "svickova", title: msg("Svíčková"), ingredients: [f("beef", 150), f("carrot", 50), f("celeriac", 40), f("parsleyRoot", 30), f("onion", 40), f("cream", 80, "ml"), f("dumplings", 150), f("oil", 10, "ml")], method: msg("Brown the beef, add the vegetables and simmer until tender. Blend the sauce with cream and serve with warm dumplings.") },
  { id: "gulas", title: msg("Beef goulash with dumplings"), ingredients: [f("beef", 150), f("onion", 120), f("garlic", 1, "pc"), f("dumplings", 150), f("oil", 10, "ml")], method: msg("Fry the onions golden, add paprika and beef, cover with water and simmer about two hours. Finish with garlic and marjoram.") },
  { id: "paprika", title: msg("Chicken paprikash with pasta"), ingredients: [f("chicken", 200), f("onion", 50), f("cream", 80, "ml"), f("pasta", 90), f("oil", 10, "ml")], method: msg("Fry the onion, stir in paprika, add the chicken and a little water and cook through. Stir in the cream and serve with pasta.") },
  { id: "rizek", title: msg("Schnitzel with potatoes"), ingredients: [f("pork", 150), f("egg", 0.5, "pc"), f("breadcrumbs", 40), f("flour", 20), f("potatoes", 250), f("oil", 20, "ml")], method: msg("Pound the meat thin and coat it in flour, egg and breadcrumbs. Fry until golden and serve with boiled potatoes.") },
  { id: "syr", title: msg("Fried cheese with potatoes"), ingredients: [f("cheese", 120), f("egg", 0.5, "pc"), f("breadcrumbs", 40), f("flour", 20), f("potatoes", 250), f("oil", 20, "ml")], method: msg("Coat thick slices of cheese twice in flour, egg and breadcrumbs. Fry quickly in hot oil and serve with potatoes.") },
  { id: "bramboraky", title: msg("Potato pancakes"), ingredients: [f("potatoes", 300), f("egg", 0.5, "pc"), f("flour", 40), f("garlic", 2, "pc"), f("oil", 20, "ml")], method: msg("Grate the potatoes and squeeze them dry. Mix with egg, flour, garlic and marjoram and fry thin pancakes until crisp.") },
  { id: "cocka", title: msg("Sour lentils with egg"), ingredients: [f("lentils", 90), f("onion", 40), f("egg", 1, "pc"), f("gherkins", 50), f("flour", 10), f("oil", 10, "ml")], method: msg("Boil the lentils until soft and thicken them with onion fried in flour. Season with vinegar and top with egg and gherkin.") },
  { id: "bramborovy", title: msg("Potato goulash"), ingredients: [f("potatoes", 300), f("sausage", 80), f("onion", 80), f("garlic", 1, "pc"), f("oil", 10, "ml")], method: msg("Fry the onion and sausage, stir in paprika, add diced potatoes and water. Simmer until the potatoes thicken the sauce.") },
  { id: "halusky", title: msg("Halušky with bryndza"), ingredients: [f("gnocchi", 250), f("bryndza", 60), f("bacon", 40)], method: msg("Fry the bacon until crisp and boil the halušky. Stir in the bryndza off the heat and top with the bacon.") },
  { id: "spagety", title: msg("Spaghetti with meat sauce"), ingredients: [f("pasta", 100), f("mince", 100), f("tomatoes", 120), f("onion", 30), f("garlic", 1, "pc"), f("cheese", 20), f("oil", 10, "ml")], method: msg("Fry the onion, garlic and meat, add the tomatoes and simmer. Serve over pasta with grated cheese.") },
  { id: "zapecene", title: msg("Baked pasta with smoked meat"), ingredients: [f("pasta", 90), f("smoked", 80), f("egg", 0.5, "pc"), f("milk", 80, "ml"), f("cheese", 20)], method: msg("Mix cooked pasta with diced smoked meat, pour over egg beaten with milk and top with cheese. Bake until golden.") },
  { id: "palacinky", title: msg("Pancakes with jam"), ingredients: [f("flour", 70), f("milk", 140, "ml"), f("egg", 1, "pc"), f("jam", 40), f("oil", 5, "ml")], method: msg("Whisk milk, eggs and flour into a thin batter. Fry in a lightly oiled pan and roll up with jam.") },
];

/* ---------------- portions and weeks ---------------- */

export const PORTION_MAX = 4;
export const totalPortions = (m: Pick<Meal, "portions">): number => m.portions.reduce((n, p) => n + p.n, 0);
/** One portion each to start with; someone who said no to the plan gets none. */
export const defaultPortions = (memberIds: readonly string[]): Portion[] => memberIds.map((memberId) => ({ memberId, n: 1 }));
export const setPortion = (ps: readonly Portion[], memberId: string, n: number): Portion[] => {
  const v = Math.min(PORTION_MAX, Math.max(0, Math.round(n * 2) / 2));
  return ps.some((p) => p.memberId === memberId) ? ps.map((p) => (p.memberId === memberId ? { ...p, n: v } : p)) : [...ps, { memberId, n: v }];
};

/** The evening part of a free window that is long enough for dinner, or null. Times are epoch ms. */
export function dinnerSlot(windows: readonly { start: number; end: number; kind: string }[], eveningStart: number, eveningEnd: number, minMs = 3_600_000): { start: number; end: number } | null {
  for (const w of [...windows].filter((x) => x.kind === "confirmed").sort((a, b) => a.start - b.start)) {
    const start = Math.max(w.start, eveningStart);
    const end = Math.min(w.end, eveningEnd);
    if (end - start >= minMs) return { start, end };
  }
  return null;
}

/* ---------------- shopping list ---------------- */

/** "Mléko " and "mleko" are the same thing to buy. */
export const normName = (s: string): string => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

export interface ListLine { key: string; name: string; amount: number; unit: MealUnit; /** Titles of the meals it is for. */ meals: string[] }

/** Portions of a meal not on the list yet: all of them, or what was added since. */
export const unlisted = (m: Meal): number => (m.cookedAt ? 0 : Math.max(0, totalPortions(m) - m.listed));

const TIDY = 1e-6;
const roundUp = (n: number, unit: MealUnit) => (unit === "pc" ? Math.ceil(n - TIDY) : Math.ceil((n - TIDY) / 10) * 10);

/** What the meals still need, each ingredient once. `nameOf` gives an ingredient's name in the person's language. */
export function shoppingLines(meals: readonly Meal[], nameOf: (i: Ingredient) => string): ListLine[] {
  const by = new Map<string, ListLine>();
  for (const m of meals) {
    const portions = unlisted(m);
    if (!portions) continue;
    for (const i of m.ingredients) {
      if (i.k && FOODS[i.k]?.staple) continue;
      const name = nameOf(i).trim();
      if (!name) continue;
      const base = normName(name);
      const key = `${base}|${i.qty > 0 ? i.unit : ""}`;
      const line = by.get(key) ?? { key, name, amount: 0, unit: i.unit, meals: [] };
      line.amount += Math.max(0, i.qty) * portions;
      if (!line.meals.includes(m.title)) line.meals.push(m.title);
      by.set(key, line);
    }
  }
  // "Onions" with no amount adds nothing when another meal already asks for 200 g of them.
  const lines = [...by.values()].filter((l) => l.amount > 0 || ![...by.values()].some((o) => o !== l && normName(o.name) === normName(l.name)));
  return lines.map((l) => ({ ...l, amount: l.amount > 0 ? roundUp(l.amount, l.unit) : 0 }));
}

/** "1.5 kg", "300 g", "4": short, and readable again by readQty. */
export function qtyText(amount: number, unit: MealUnit, locale = "en"): string | undefined {
  if (!(amount > 0)) return undefined;
  const num = (n: number) => new Intl.NumberFormat(locale, { maximumFractionDigits: 2, useGrouping: false }).format(n);
  if (unit === "pc") return num(amount);
  return amount >= 1000 ? `${num(amount / 1000)} ${unit === "g" ? "kg" : "l"}` : `${num(amount)} ${unit}`;
}

const UNITS: Record<string, [MealUnit, number]> = { g: ["g", 1], dkg: ["g", 10], dag: ["g", 10], kg: ["g", 1000], ml: ["ml", 1], dl: ["ml", 100], l: ["ml", 1000], "": ["pc", 1], x: ["pc", 1], "×": ["pc", 1], ks: ["pc", 1], pcs: ["pc", 1], pc: ["pc", 1] };
const AMOUNT = /^(\d+(?:[.,]\d+)?)\s*(kg|dkg|dag|g|ml|dl|l|ks|pcs|pc|x|×)?$/i;

/** An amount someone typed ("1,5 kg", "2"), or null when it can't be added to. */
export function readQty(raw: string | undefined): { amount: number; unit: MealUnit } | null {
  const m = (raw ?? "").trim().match(AMOUNT);
  if (!m) return null;
  const [unit, times] = UNITS[(m[2] ?? "").toLowerCase()];
  return { amount: Number(m[1].replace(",", ".")) * times, unit };
}

export type ListStep =
  | { kind: "new"; line: ListLine; qty?: string }
  /** Already on the list in the same unit: its amount grows. */
  | { kind: "more"; line: ListLine; itemId: string; qty: string }
  /** Already on the list without an amount we can add to: left as it is. */
  | { kind: "have"; line: ListLine; itemId: string };

/** How each line meets what is already on the list, so nothing is ever on it twice. */
export function listSteps(lines: readonly ListLine[], open: readonly { id: string; title: string; qty?: string }[], locale = "en"): ListStep[] {
  const used = new Set<string>();
  return lines.map((line) => {
    const same = open.filter((x) => normName(x.title) === normName(line.name));
    const fits = same.find((x) => !used.has(x.id) && line.amount > 0 && readQty(x.qty)?.unit === line.unit);
    if (fits) {
      used.add(fits.id);
      return { kind: "more", line, itemId: fits.id, qty: qtyText(readQty(fits.qty)!.amount + line.amount, line.unit, locale)! };
    }
    if (same.length) return { kind: "have", line, itemId: same[0].id };
    return { kind: "new", line, qty: qtyText(line.amount, line.unit, locale) };
  });
}

/* ---------------- your own meals ---------------- */

const LINE = /^(\d+(?:[.,]\d+)?)\s*(kg|dkg|dag|g|ml|dl|l|ks|pcs|pc|x|×)?\s+(.+)$/i;
export const MAX_INGREDIENTS = 40;

/** "500 g flour" per line, for `serves` portions. `known` maps a normalised name to a FOODS key. */
export function readIngredients(text: string, serves: number, known: ReadonlyMap<string, string> = new Map()): Ingredient[] {
  return text.split(/\n|;/).map((x) => x.trim()).filter(Boolean).slice(0, MAX_INGREDIENTS).map((raw) => {
    const m = raw.match(LINE);
    const name = (m ? m[3] : raw).trim().slice(0, 80);
    const [unit, times] = UNITS[(m?.[2] ?? "").toLowerCase()];
    const k = known.get(normName(name));
    return { ...(k ? { k } : {}), name, qty: m ? (Number(m[1].replace(",", ".")) * times) / Math.max(1, serves) : 0, unit };
  });
}
export const writeIngredients = (list: readonly Ingredient[], serves: number, nameOf: (i: Ingredient) => string, locale = "en"): string =>
  list.map((i) => [qtyText(Math.round(i.qty * serves * 100) / 100, i.unit, locale), nameOf(i)].filter(Boolean).join(" ")).join("\n");

/* ---------------- estimates ---------------- */

/** Sums a per-100 (or per-piece) value over one portion; null unless every ingredient is known. */
function perPortion(list: readonly Ingredient[], value: (x: Food) => number): number | null {
  if (!list.length) return null;
  let sum = 0;
  for (const i of list) {
    const food = i.k ? FOODS[i.k] : undefined;
    // "3 potatoes" can't be weighed: grams and pieces only match how the table counts them.
    if (!food || !(i.qty > 0) || (i.unit === "pc") !== PER_PIECE.has(i.k!)) return null;
    sum += i.unit === "pc" ? value(food) * i.qty : (value(food) * i.qty) / 100;
  }
  return sum;
}
const PER_PIECE = new Set(["egg", "garlic"]);

/** Rough energy of one portion to the nearest 50 kcal, or null when we can't tell. */
export function kcalEstimate(m: { ingredients: Ingredient[]; kcal?: number }): number | null {
  if (m.kcal) return m.kcal;
  const n = perPortion(m.ingredients, (x) => x.kcal);
  return n === null ? null : Math.round(n / 50) * 50;
}

export interface CostGuess { minor: number; /** "paid": what this meal cost you last time; "table": our rough guess. */ from: "paid" | "table" }

/** Rough cost of a meal: what the same dish cost here last time, else the table (CZK only). */
export function costEstimate(m: Meal, currency: string, past: readonly Meal[], expenses: readonly { id: string; currency: string; totalMinor: number }[]): CostGuess | null {
  const portions = totalPortions(m);
  if (!portions) return null;
  const paid = past
    .filter((x) => x.id !== m.id && x.spaceId === m.spaceId && x.expenseId && totalPortions(x) > 0 && (m.source ? x.source === m.source : normName(x.title) === normName(m.title)))
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((x) => ({ x, e: expenses.find((e) => e.id === x.expenseId && e.currency === currency) }))
    .find((r) => r.e);
  if (paid) return { minor: Math.round(((paid.e!.totalMinor / totalPortions(paid.x)) * portions) / 100) * 100, from: "paid" };
  if (currency !== "CZK") return null;
  const n = perPortion(m.ingredients, (x) => x.czk);
  return n === null ? null : { minor: Math.round((n * portions) / 10) * 1000, from: "table" };
}

/** Portions as whole-number weights for splitting a cost (halves count). */
export const portionWeights = (m: Pick<Meal, "portions">) => m.portions.filter((p) => p.n > 0).map((p) => ({ memberId: p.memberId, weight: Math.round(p.n * 2) }));
