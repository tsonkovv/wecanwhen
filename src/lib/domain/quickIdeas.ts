/**
 * One-tap ideas for Today's quick-add rows (WCW-092). Each idea is a line the quick-entry
 * parsers already read ("Bins every Tue", "Dinner Fri 7pm"), so tapping one does exactly
 * what typing it would. What this space did before comes first; then a few ideas that fit
 * the kind of space and the time of day. Pure: callers pass the clock and the history.
 */
import { msg } from "../i18n/msg";

export type IdeaKind = "task" | "chore" | "shopping" | "plan";
/**
 * label/line are English (the parsers read English). `title` is the part a person would see
 * in their own language: a built-in idea (`stock`) is translated by the caller, a past one is
 * the person's own words. `every`/`at` say the day or time in a form the caller can format.
 */
export type Idea = { label: string; line: string; title?: string; stock?: boolean; every?: number | "2w" | "month"; at?: number; word?: "tonight" | "today" | "tomorrow" };
export type Past = { title: string; at: number; /** plans: start, for the usual day and time */ start?: number };

type SpaceKind = "personal" | "couple" | "household" | "family" | "friends" | "travel" | "custom";
const DAY = 86_400_000;
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const ideaKey = (t: string) => t.trim().toLowerCase().replace(/\s+/g, " ");

/** "19:30" → "7:30pm", "20:00" → "8pm". */
export function ampm(h: number, m: number): string {
  const hh = h % 12 || 12;
  return `${hh}${m ? `:${String(m).padStart(2, "0")}` : ""}${h < 12 ? "am" : "pm"}`;
}

// [title, how often: weekday 0–6, every two weeks, monthly]
const CHORES: Record<"home" | "group", [string, number | "2w" | "month"][]> = {
  home: [[msg("Bins"), 2], [msg("Laundry"), 0], [msg("Vacuum"), 6], [msg("Water the plants"), 3], [msg("Change the sheets"), "2w"], [msg("Pay the rent"), "month"]],
  group: [[msg("Clean the kitchen"), 0], [msg("Bins"), 2], [msg("Pay the rent"), "month"]],
};
function chore(title: string, every: number | "2w" | "month"): Idea {
  const label = `${title} · ${every === "2w" ? "fortnightly" : every === "month" ? "monthly" : DOW[every]}`;
  const line = every === "2w" ? `${title} every 2 weeks` : every === "month" ? `${title} monthly` : `${title} every ${DOW[every]}`;
  return { label, line, title, stock: true, every };
}
const TASKS: Record<SpaceKind, string[]> = {
  couple: [msg("Book a table"), msg("Pay the bills"), msg("Book a holiday"), msg("Buy a present"), msg("Call the landlord")],
  household: [msg("Pay the bills"), msg("Book the dentist"), msg("Fix the tap"), msg("Renew the insurance"), msg("Meter reading")],
  family: [msg("Sign the school form"), msg("Book the dentist"), msg("Buy a birthday present"), msg("Pay the bills"), msg("Pack the bags")],
  friends: [msg("Book the table"), msg("Pick a date"), msg("Send the photos"), msg("Settle up")],
  travel: [msg("Book flights"), msg("Book the stay"), msg("Check passports"), msg("Get travel insurance"), msg("Print tickets")],
  personal: [msg("Pay the bills"), msg("Book the dentist"), msg("Call the bank")],
  custom: [msg("Pick a date"), msg("Pay the bills"), msg("Send the photos")],
};
const SHOP: Record<"home" | "friends" | "travel", string[]> = {
  home: [msg("Milk"), msg("Bread"), msg("Eggs"), msg("Coffee"), msg("Bananas"), msg("Toilet paper"), msg("Washing-up liquid")],
  friends: [msg("Drinks"), msg("Snacks"), msg("Ice"), msg("Cups"), msg("Napkins")],
  travel: [msg("Water"), msg("Snacks"), msg("Sunscreen"), msg("Plasters"), msg("Adapter")],
};
// [what, weekday, hour, minute]
const PLANS: Record<SpaceKind, [string, number, number, number][]> = {
  couple: [[msg("Date night"), 5, 20, 0], [msg("Brunch"), 6, 11, 0], [msg("Walk"), 0, 10, 0], [msg("Movie night"), 3, 21, 0]],
  household: [[msg("Takeaway night"), 5, 19, 0], [msg("Sunday lunch"), 0, 13, 0], [msg("Clean-up"), 6, 10, 0], [msg("Movie night"), 6, 20, 0]],
  family: [[msg("Sunday lunch"), 0, 13, 0], [msg("Park"), 6, 10, 0], [msg("Movie night"), 5, 19, 0], [msg("Swimming"), 6, 15, 0]],
  friends: [[msg("Drinks"), 5, 20, 0], [msg("Brunch"), 0, 11, 0], [msg("Game night"), 6, 19, 0], [msg("Coffee"), 6, 10, 0]],
  travel: [[msg("Day trip"), 6, 9, 0], [msg("Museum"), 6, 14, 0], [msg("Dinner out"), 5, 20, 0]],
  personal: [[msg("Gym"), 1, 18, 0], [msg("Coffee"), 6, 10, 0]],
  custom: [[msg("Coffee"), 6, 10, 0], [msg("Drinks"), 5, 20, 0], [msg("Brunch"), 0, 11, 0]],
};

/** The words for the next time it's that weekday at that hour: "tonight", "tomorrow", "Fri". */
function dayWord(now: Date, wd: number, h: number, m: number): string | null {
  const today = now.getDay();
  const mins = now.getHours() * 60 + now.getMinutes();
  if (wd === today) return h * 60 + m > mins + 60 ? (h >= 17 ? "tonight" : "today") : null; // passed: the parser would read today
  if (wd === (today + 1) % 7) return "tomorrow";
  return DOW[wd];
}
function planLine(now: Date, what: string, wd: number, h: number, m: number, stock: boolean): Idea | null {
  const d = dayWord(now, wd, h, m);
  if (!d) return null;
  const when = d === "tonight" ? `tonight ${ampm(h, m)}` : `${d} ${ampm(h, m)}`;
  const ahead = (wd - now.getDay() + 7) % 7;
  const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead, h, m).getTime();
  const word = d === "tonight" || d === "today" || d === "tomorrow" ? d : undefined;
  return { label: `${what} · ${when}`, line: `${what} ${when}`, title: what, stock, at, ...(word ? { word } : {}) };
}

/** Ranks history by how often and how lately (three-week half-life); one-offs fade after two weeks. */
function fromHistory(past: Past[], now: number): { title: string; last: Past }[] {
  const by = new Map<string, { title: string; n: number; last: Past; score: number }>();
  for (const p of past) {
    if (!p.title.trim() || p.title.length > 40 || now - p.at > 120 * DAY) continue;
    const k = ideaKey(p.title);
    const cur = by.get(k);
    const w = Math.pow(0.5, Math.max(0, now - p.at) / (21 * DAY));
    if (!cur) by.set(k, { title: p.title.trim(), n: 1, last: p, score: w });
    else { cur.n++; cur.score += w; if (p.at > cur.last.at) cur.last = p; }
  }
  return [...by.values()]
    .filter((x) => x.n >= 2 || now - x.last.at < 14 * DAY)
    .sort((a, b) => b.score - a.score || b.last.at - a.last.at)
    .map(({ title, last }) => ({ title, last }));
}

export function quickIdeas(kind: IdeaKind, o: {
  spaceKind?: SpaceKind;
  now: Date;
  /** Done to-dos (task), chores ever made (chore), past plans with start (plan). */
  past?: Past[];
  /** Shopping: what this space often buys, best first (src/lib/buys.ts). */
  bought?: string[];
  /** Titles already on the list, so they aren't offered again. */
  open?: string[];
  max?: number;
}): Idea[] {
  const sk = o.spaceKind ?? "custom";
  const max = o.max ?? 6;
  const open = new Set((o.open ?? []).map(ideaKey));
  const out: Idea[] = [];
  const seen = new Set<string>();
  const push = (idea: Idea | null, key?: string) => {
    if (!idea || out.length >= max) return;
    const k = key ?? ideaKey(idea.label);
    if (seen.has(k) || open.has(k)) return;
    seen.add(k);
    out.push(idea);
  };
  const history = fromHistory(o.past ?? [], o.now.getTime());

  if (kind === "shopping") {
    for (const t of o.bought ?? []) push({ label: t, line: t, title: t });
    for (const t of SHOP[sk === "travel" ? "travel" : sk === "friends" ? "friends" : "home"]) push({ label: t, line: t, title: t, stock: true });
  } else if (kind === "task") {
    for (const h of history.slice(0, 3)) push({ label: h.title, line: h.title, title: h.title });
    for (const t of TASKS[sk]) push({ label: t, line: t, title: t, stock: true });
  } else if (kind === "chore") {
    for (const h of history.slice(0, 3)) push({ label: h.title, line: `${h.title} every week`, title: h.title }, ideaKey(h.title));
    for (const [title, every] of CHORES[sk === "friends" || sk === "travel" || sk === "custom" ? "group" : "home"]) push(chore(title, every), ideaKey(title));
  } else {
    // Plans: the ones this space keeps having, on their usual day and time.
    for (const h of history.slice(0, 2)) {
      if (h.last.start === undefined) continue;
      const d = new Date(h.last.start);
      push(planLine(o.now, h.title, d.getDay(), d.getHours(), d.getMinutes(), false), ideaKey(h.title));
    }
    for (const [what, wd, hh, mm] of PLANS[sk]) push(planLine(o.now, what, wd, hh, mm, true), ideaKey(what));
  }
  return out;
}
