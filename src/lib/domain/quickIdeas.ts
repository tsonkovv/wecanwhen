/**
 * One-tap ideas for Today's quick-add rows (WCW-092). Each idea is a line the quick-entry
 * parsers already read ("Bins every Tue", "Dinner Fri 7pm"), so tapping one does exactly
 * what typing it would. What this space did before comes first; then a few ideas that fit
 * the kind of space and the time of day. Pure: callers pass the clock and the history.
 */

export type IdeaKind = "task" | "chore" | "shopping" | "plan";
export type Idea = { label: string; line: string };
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

// [label, line]. Labels stay short enough for a chip; lines are what the parser reads.
const CHORES: Record<"home" | "group", [string, string][]> = {
  home: [["Bins · Tue", "Bins every Tue"], ["Laundry · Sun", "Laundry every Sun"], ["Vacuum · Sat", "Vacuum every Sat"], ["Water the plants · Wed", "Water the plants every Wed"], ["Change the sheets · fortnightly", "Change the sheets every 2 weeks"], ["Pay the rent · monthly", "Pay the rent monthly"]],
  group: [["Clean the kitchen · Sun", "Clean the kitchen every Sun"], ["Bins · Tue", "Bins every Tue"], ["Pay the rent · monthly", "Pay the rent monthly"]],
};
const TASKS: Record<SpaceKind, string[]> = {
  couple: ["Book a table", "Pay the bills", "Plan the weekend", "Book a holiday", "Buy a present"],
  household: ["Pay the bills", "Book the dentist", "Fix the tap", "Renew the insurance", "Meter reading"],
  family: ["Sign the school form", "Book the dentist", "Buy a birthday present", "Pay the bills", "Pack the bags"],
  friends: ["Book the table", "Pick a date", "Send the photos", "Settle up"],
  travel: ["Book flights", "Book the stay", "Check passports", "Get travel insurance", "Print tickets"],
  personal: ["Pay the bills", "Book the dentist", "Call the bank"],
  custom: ["Pick a date", "Pay the bills", "Send the photos"],
};
const SHOP: Record<"home" | "friends" | "travel", string[]> = {
  home: ["Milk", "Bread", "Eggs", "Coffee", "Bananas", "Toilet paper", "Washing-up liquid"],
  friends: ["Drinks", "Snacks", "Ice", "Cups", "Napkins"],
  travel: ["Water", "Snacks", "Sunscreen", "Plasters", "Adapter"],
};
// [what, weekday, hour, minute]
const PLANS: Record<SpaceKind, [string, number, number, number][]> = {
  couple: [["Date night", 5, 20, 0], ["Brunch", 6, 11, 0], ["Walk", 0, 10, 0], ["Movie night", 3, 21, 0]],
  household: [["Takeaway night", 5, 19, 0], ["Sunday lunch", 0, 13, 0], ["Clean-up", 6, 10, 0], ["Movie night", 6, 20, 0]],
  family: [["Sunday lunch", 0, 13, 0], ["Park", 6, 10, 0], ["Movie night", 5, 19, 0], ["Swimming", 6, 15, 0]],
  friends: [["Drinks", 5, 20, 0], ["Brunch", 0, 11, 0], ["Game night", 6, 19, 0], ["Coffee", 6, 10, 0]],
  travel: [["Day trip", 6, 9, 0], ["Museum", 6, 14, 0], ["Dinner out", 5, 20, 0]],
  personal: [["Gym", 1, 18, 0], ["Coffee", 6, 10, 0]],
  custom: [["Coffee", 6, 10, 0], ["Drinks", 5, 20, 0], ["Brunch", 0, 11, 0]],
};

/** The words for the next time it's that weekday at that hour: "tonight", "tomorrow", "Fri". */
function dayWord(now: Date, wd: number, h: number, m: number): string | null {
  const today = now.getDay();
  const mins = now.getHours() * 60 + now.getMinutes();
  if (wd === today) return h * 60 + m > mins + 60 ? (h >= 17 ? "tonight" : "today") : null; // passed: the parser would read today
  if (wd === (today + 1) % 7) return "tomorrow";
  return DOW[wd];
}
function planLine(now: Date, what: string, wd: number, h: number, m: number): Idea | null {
  const d = dayWord(now, wd, h, m);
  if (!d) return null;
  const when = d === "tonight" ? `tonight ${ampm(h, m)}` : `${d} ${ampm(h, m)}`;
  return { label: `${what} · ${when}`, line: `${what} ${when}` };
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
    for (const t of o.bought ?? []) push({ label: t, line: t });
    for (const t of SHOP[sk === "travel" ? "travel" : sk === "friends" ? "friends" : "home"]) push({ label: t, line: t });
  } else if (kind === "task") {
    for (const h of history.slice(0, 3)) push({ label: h.title, line: h.title });
    for (const t of TASKS[sk]) push({ label: t, line: t });
  } else if (kind === "chore") {
    for (const h of history.slice(0, 3)) push({ label: h.title, line: `${h.title} every week` }, ideaKey(h.title));
    for (const [label, line] of CHORES[sk === "friends" || sk === "travel" || sk === "custom" ? "group" : "home"]) push({ label, line }, ideaKey(label.split(" · ")[0]));
  } else {
    // Plans: the ones this space keeps having, on their usual day and time.
    for (const h of history.slice(0, 2)) {
      if (h.last.start === undefined) continue;
      const d = new Date(h.last.start);
      push(planLine(o.now, h.title, d.getDay(), d.getHours(), d.getMinutes()), ideaKey(h.title));
    }
    for (const [what, wd, hh, mm] of PLANS[sk]) push(planLine(o.now, what, wd, hh, mm), ideaKey(what));
  }
  return out;
}
