/**
 * Free Together (WCW-032): a week of coarse free time that travels inside a link.
 *
 * Each person marks blocks of the next 7 days (or 14 days, or the next four
 * weekends: see Span) as free. A day has 4 blocks in
 * time order: morning 06–12, afternoon 12–18, evening 18–24 and late night
 * 00–06 (the night after that day). Block i is day ⌊i/4⌋, part i mod 4, so the
 * 28 blocks of a week run back to back: an evening and the late night after it
 * form one window, as do a late night and the next morning.
 *
 * The link carries names, free blocks and (WCW-144) a short list of ideas for
 * what to do with each person's votes, encoded in the URL fragment so it never
 * reaches a server. Anyone holding the link can read it; the UI says so.
 * No framework imports: wall-clock conversion lives in ../together.ts.
 */

export const DAYS = 7;
export const PARTS = ["morning", "afternoon", "evening", "late night"] as const;
export type Part = (typeof PARTS)[number];
export const BLOCKS = DAYS * PARTS.length; // 28
/** Wall-clock start and end of each part, relative to its day ("24:00" = the next midnight). */
export const PART_HOURS: Record<Part, [string, string]> = {
  morning: ["06:00", "12:00"],
  afternoon: ["12:00", "18:00"],
  evening: ["18:00", "24:00"],
  "late night": ["24:00", "30:00"],
};
export const MAX_PEOPLE = 8; // guests on a link; they never count toward a plan's people (WCW-D71)
export const MAX_NAME = 24;
export const MAX_IDEAS = 6;
export const MAX_IDEA = 40;

export interface Person {
  name: string;
  /** BLOCKS booleans, true = free */
  free: boolean[];
  /** one boolean per idea in the link, true = up for it (WCW-144) */
  votes?: boolean[];
}
/**
 * Which days the link asks about (WCW-144, Plamen: "some activity can be only during weekend"):
 * "week" = 7 days from `week` (every link before WCW-144), "fortnight" = 14 days,
 * "weekends" = the next 8 Saturdays and Sundays from `week` (four weekends).
 */
export type Span = "week" | "fortnight" | "weekends";
export const SPANS: Span[] = ["week", "fortnight", "weekends"];
const SPAN_CODE: Record<Span, string> = { week: "w", fortnight: "f", weekends: "e" };
export const MAX_DAYS = 14;

export interface Together {
  v: 1;
  /** first day, "YYYY-MM-DD" in the sender's calendar */
  week: string;
  /** missing = "week" */
  span?: Span;
  people: Person[];
  /** what to do together: anyone answering can add one, everyone votes (WCW-144) */
  ideas?: string[];
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

export const dayOf = (block: number) => Math.floor(block / PARTS.length);
export const partOf = (block: number): Part => PARTS[block % PARTS.length];

export const emptyWeek = (blocks: number = BLOCKS) => Array.from({ length: blocks }, () => false);

const utc = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};
const isoOf = (d: Date) => d.toISOString().slice(0, 10);
const plusDays = (iso: string, n: number) => {
  const d = utc(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return isoOf(d);
};

/** The calendar days a link asks about, in order: its grid rows. */
export function spanDays(week: string, span: Span = "week"): string[] {
  if (span === "week") return Array.from({ length: DAYS }, (_, i) => plusDays(week, i));
  if (span === "fortnight") return Array.from({ length: MAX_DAYS }, (_, i) => plusDays(week, i));
  const out: string[] = [];
  for (let i = 0; out.length < 8 && i < 31; i++) {
    const iso = plusDays(week, i);
    const wd = utc(iso).getUTCDay();
    if (wd === 0 || wd === 6) out.push(iso);
  }
  return out;
}
export const daysOf = (t: Pick<Together, "week" | "span">) => spanDays(t.week, t.span);
export const blocksOf = (t: Pick<Together, "week" | "span">) => daysOf(t).length * PARTS.length;
/** True when day `b` follows day `a` on the calendar with no day between (a weekend gap breaks a window). */
export const nextDayOf = (a: string, b: string) => plusDays(a, 1) === b;

/**
 * What someone marked, kept per day (WCW-247): looking at Weekends and going back to 1 week
 * loses nothing, and a link still holds only the days of the range it was made for.
 */
export type DayMarks = Record<string, boolean[]>;
export const marksOf = (marks: DayMarks, days: string[]): boolean[] => days.flatMap((d) => PARTS.map((_, k) => !!marks[d]?.[k]));
export const withMarks = (marks: DayMarks, days: string[], free: boolean[]): DayMarks => ({
  ...marks,
  ...Object.fromEntries(days.map((d, i) => [d, free.slice(i * PARTS.length, (i + 1) * PARTS.length)])),
});

// Control characters, and invisible ones that let a link show a blank name or text in reversed
// order (WCW-208). U+200D stays: emoji such as families are built with it.
const HIDDEN = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g;

export function cleanIdea(raw: string): string {
  return raw.replace(HIDDEN, "").replace(/\s+/g, " ").trim().slice(0, MAX_IDEA).trim();
}

export function cleanName(raw: string): string {
  return raw.replace(HIDDEN, "").replace(/\s+/g, " ").trim().slice(0, MAX_NAME).trim();
}

// ---------- link encoding ----------

const toBits = (free: boolean[]) => {
  let n = 0;
  for (let i = 0; i < BLOCKS; i++) if (free[i]) n += 2 ** i;
  return n.toString(36);
};
const fromBits = (s: string): boolean[] | null => {
  if (!/^[0-9a-z]{1,6}$/.test(s)) return null;
  const n = parseInt(s, 36);
  if (!Number.isSafeInteger(n) || n >= 2 ** BLOCKS) return null;
  return Array.from({ length: BLOCKS }, (_, i) => Math.floor(n / 2 ** i) % 2 === 1);
};

function b64urlEncode(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function b64urlDecode(s: string): string | null {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) return null;
  try {
    const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
    return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  } catch {
    return null;
  }
}

const voteBits = (votes: boolean[] | undefined, n: number) => {
  let m = 0;
  for (let i = 0; i < n; i++) if (votes?.[i]) m += 2 ** i;
  return m.toString(36);
};
const fromVoteBits = (s: unknown, n: number): boolean[] | null => {
  if (typeof s !== "string" || !/^[0-9a-z]{1,2}$/.test(s)) return null;
  const m = parseInt(s, 36);
  if (m >= 2 ** n) return null;
  return Array.from({ length: n }, (_, i) => Math.floor(m / 2 ** i) % 2 === 1);
};

/**
 * Fragment payload (without "#"). Version prefix so formats can be told apart:
 * "1" = names + weeks (every link before WCW-144, still made when there are no ideas),
 * "2" = any span, ideas and each person's votes; free time as one hex digit per day.
 */
const toHex = (free: boolean[], days: number) =>
  Array.from({ length: days }, (_, d) => [0, 1, 2, 3].reduce((n, k) => n + (free[d * 4 + k] ? 2 ** k : 0), 0).toString(16)).join("");
const fromHex = (s: unknown, days: number): boolean[] | null => {
  if (typeof s !== "string" || s.length !== days || !/^[0-9a-f]+$/.test(s)) return null;
  return [...s].flatMap((c) => {
    const n = parseInt(c, 16);
    return [0, 1, 2, 3].map((k) => Math.floor(n / 2 ** k) % 2 === 1);
  });
};

export function encodeTogether(t: Together): string {
  const ideas = (t.ideas ?? []).map(cleanIdea).filter(Boolean).slice(0, MAX_IDEAS);
  const span = t.span ?? "week";
  if (ideas.length === 0 && span === "week") {
    const body = JSON.stringify([t.week, t.people.map((p) => [cleanName(p.name), toBits(p.free)])]);
    return `1${b64urlEncode(body)}`;
  }
  const n = spanDays(t.week, span).length;
  const body = JSON.stringify([t.week, SPAN_CODE[span], t.people.map((p) => [cleanName(p.name), toHex(p.free, n), voteBits(p.votes, ideas.length)]), ideas]);
  return `2${b64urlEncode(body)}`;
}

/** Returns null for anything that isn't a well-formed v1 or v2 link (damaged, edited, too many people or ideas). */
export function decodeTogether(fragment: string): Together | null {
  const raw = fragment.replace(/^#/, "").trim();
  const version = raw[0];
  if ((version !== "1" && version !== "2") || raw.length > 2400) return null;
  const json = b64urlDecode(raw.slice(1));
  if (json === null) return null;
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return null;
  }
  if (!Array.isArray(data) || data.length !== (version === "1" ? 2 : 4)) return null;
  const [week, code, list, rawIdeas] = version === "1" ? [data[0], "w", data[1], undefined] : (data as unknown[]);
  if (typeof week !== "string" || !ISO.test(week) || Number.isNaN(Date.parse(week))) return null;
  const span = SPANS.find((x) => SPAN_CODE[x] === code);
  if (!span) return null;
  const n = spanDays(week, span).length;
  if (!Array.isArray(list) || list.length < 1 || list.length > MAX_PEOPLE) return null;
  let ideas: string[] | undefined;
  if (version === "2") {
    if (!Array.isArray(rawIdeas) || rawIdeas.length > MAX_IDEAS) return null;
    ideas = [];
    for (const idea of rawIdeas) {
      const text = typeof idea === "string" ? cleanIdea(idea) : "";
      if (!text) return null;
      ideas.push(text);
    }
  }
  const people: Person[] = [];
  for (const item of list) {
    if (!Array.isArray(item) || item.length !== (ideas ? 3 : 2) || typeof item[0] !== "string" || typeof item[1] !== "string") return null;
    const name = cleanName(item[0]);
    const free = ideas ? fromHex(item[1], n) : fromBits(item[1]);
    if (!name || !free) return null;
    if (ideas && ideas.length) {
      const votes = fromVoteBits(item[2], ideas.length);
      if (!votes) return null;
      people.push({ name, free, votes });
    } else people.push({ name, free });
  }
  const t: Together = { v: 1, week, people };
  if (span !== "week") t.span = span;
  if (ideas?.length) t.ideas = ideas;
  return t;
}

/**
 * Adds ideas to the link (trimmed, case-insensitive duplicates dropped, at most
 * MAX_IDEAS in all). Votes of people already in the link get a "no" for each new idea.
 */
export function withIdeas(t: Together, add: string[]): Together {
  const ideas = [...(t.ideas ?? [])];
  for (const raw of add) {
    const text = cleanIdea(raw);
    if (!text || ideas.length >= MAX_IDEAS || ideas.some((i) => i.toLowerCase() === text.toLowerCase())) continue;
    ideas.push(text);
  }
  if (ideas.length === 0) return t;
  const people = t.people.map((p) => ({ ...p, votes: ideas.map((_, i) => !!p.votes?.[i]) }));
  return { ...t, ideas, people };
}

/**
 * One person's votes on the ideas in the link: what they ticked, and every idea they wrote themselves (`said`),
 * also when it was on the list already (WCW-251).
 */
export const votesWith = (ideas: string[], votes: boolean[], said: string[]): boolean[] => {
  const own = said.map((s) => cleanIdea(s).toLowerCase());
  return ideas.map((idea, i) => !!votes[i] || own.includes(idea.toLowerCase()));
};

export interface IdeaScore { index: number; text: string; votes: number; names: string[] }

/** Ideas by votes, most first; ties keep the order they were added. */
export function rankIdeas(t: Together): IdeaScore[] {
  return (t.ideas ?? [])
    .map((text, index) => {
      const names = t.people.filter((p) => p.votes?.[index]).map((p) => p.name);
      return { index, text, votes: names.length, names };
    })
    .sort((a, b) => b.votes - a.votes || a.index - b.index);
}

/**
 * Adds (or replaces, matched by name ignoring case) one person's week.
 * Throws when the link is already full.
 */
export function withPerson(t: Together, person: Person): Together {
  const name = cleanName(person.name);
  const i = t.people.findIndex((p) => p.name.toLowerCase() === name.toLowerCase());
  if (i < 0 && t.people.length >= MAX_PEOPLE) throw new RangeError(`A link holds up to ${MAX_PEOPLE} people.`);
  const n = t.ideas?.length ?? 0;
  const free = person.free.slice(0, blocksOf(t));
  const next: Person = n ? { name, free, votes: Array.from({ length: n }, (_, k) => !!person.votes?.[k]) } : { name, free };
  const people = i < 0 ? [...t.people, next] : t.people.map((p, k) => (k === i ? next : p));
  return { ...t, people };
}

/**
 * One link out of several answers to the same one (WCW-263): everybody in `more` who isn't in `t` yet comes along with
 * their times and the ideas they are in for. Whoever is in `t` stays as they are there; of two versions of one person
 * the first counts. People are told apart by name, as in `withPerson`. Stops when the link is full. The days must be the same.
 */
export function joinTogether(t: Together, more: Together[]): Together {
  let all = t;
  for (const m of more) {
    for (const p of m.people.slice(1)) {
      if (all.people.length >= MAX_PEOPLE || all.people.some((q) => q.name.toLowerCase() === p.name.toLowerCase())) continue;
      const said = (m.ideas ?? []).filter((_, i) => p.votes?.[i]);
      all = withIdeas(all, said);
      all = withPerson(all, { name: p.name, free: p.free, votes: votesWith(all.ideas ?? [], [], said) });
    }
  }
  return all;
}

// ---------- overlap ----------

/** Blocks where everyone in the link is free. */
export function sharedBlocks(people: Person[]): boolean[] {
  if (people.length === 0) return emptyWeek();
  return Array.from({ length: people[0].free.length }, (_, i) => people.every((p) => p.free[i]));
}

export interface Window { first: number; last: number; blocks: number }

/**
 * Runs of back-to-back shared blocks, in time order. With `days` (the grid's dates), a run
 * stops where the calendar skips days, so Sunday night never runs into next Saturday morning.
 */
export function windows(shared: boolean[], days?: string[]): Window[] {
  const out: Window[] = [];
  const joined = (i: number) => dayOf(i) === dayOf(i - 1) || !days || nextDayOf(days[dayOf(i - 1)], days[dayOf(i)]);
  for (let i = 0; i < shared.length; i++) {
    if (!shared[i]) continue;
    if (i > 0 && shared[i - 1] && joined(i)) out[out.length - 1] = { ...out[out.length - 1], last: i, blocks: out[out.length - 1].blocks + 1 };
    else out.push({ first: i, last: i, blocks: 1 });
  }
  return out;
}

export type VerdictKind = "none" | "solo" | "all-week" | "nights-only" | "evenings" | "some";
export interface Verdict {
  kind: VerdictKind;
  /** headline for the result screen and the card */
  headline: string;
  /** count used in the headline (evenings or windows), 0 when not used */
  count: number;
  /** longest window, earliest first on ties */
  best?: Window;
}

/**
 * The card's one-line verdict. Pure: day names are added by the caller.
 * No overlap is a result too: the screen goes on from it to other days (WCW-248).
 */
export function verdict(people: Person[], days?: string[]): Verdict {
  if (people.length < 2) return { kind: "solo", headline: "Waiting for the others", count: 0 };
  const shared = sharedBlocks(people);
  const ws = windows(shared, days);
  const total = shared.filter(Boolean).length;
  if (total === 0) return { kind: "none", headline: "No time together", count: 0 };
  const best = [...ws].sort((a, b) => b.blocks - a.blocks || a.first - b.first)[0];
  if (total >= Math.ceil(shared.length * 6 / 7)) return { kind: "all-week", headline: "Free all week. Suspicious.", count: total, best };
  const late = shared.filter((f, i) => f && partOf(i) === "late night").length;
  if (late === total) {
    return { kind: "nights-only", headline: late === 1 ? "One night together. Night owls only." : `${late} nights together. Night owls only.`, count: late, best };
  }
  const evenings = shared.filter((f, i) => f && partOf(i) === "evening").length;
  if (evenings > 0) {
    return { kind: "evenings", headline: evenings === 1 ? "One evening together this week" : `${evenings} evenings together this week`, count: evenings, best };
  }
  return { kind: "some", headline: ws.length === 1 ? "One time slot together this week" : `${ws.length} time slots together this week`, count: ws.length, best };
}

/** True once every day of the link's week is over (today is "YYYY-MM-DD" in the viewer's calendar). */
export function isOver(t: Together, today: string): boolean {
  const days = daysOf(t);
  return today > days[days.length - 1];
}

/** Weekday of a "YYYY-MM-DD" day, 0 = Sunday (calendar maths, no time zone). */
const weekdayOf = (iso: string) => new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10))).getUTCDay();

/**
 * P0-1 recipient moment: a link running out gets a fresh one starting `from`, with only the
 * sender's own times, carried over by weekday (Tuesday evening stays Tuesday evening).
 * Answers from others are not carried: they answered about other dates.
 * Whoever compares other days after "no time together" is the sender of the new link (WCW-248);
 * `null` for somebody who isn't in it: the days alone.
 */
export function extendTogether(t: Together, from: string, sender: Person | null | undefined = t.people[0]): Together {
  const oldDays = daysOf(t);
  const next: Together = { v: 1, week: from, ...(t.span ? { span: t.span } : {}), people: [], ...(t.ideas?.length ? { ideas: t.ideas.slice() } : {}) };
  const days = daysOf(next);
  // Each old day is used once, in order: the second Saturday goes to the second one, not to every one. A day
  // that is in both (another week from today, while the link still runs) keeps what was marked on it (WCW-251).
  const rest = oldDays.filter((o) => !days.includes(o));
  const source = days.map((d) => {
    if (oldDays.includes(d)) return oldDays.indexOf(d);
    const k = rest.findIndex((o) => weekdayOf(o) === weekdayOf(d));
    return k < 0 ? -1 : oldDays.indexOf(rest.splice(k, 1)[0]);
  });
  const free = source.flatMap((i) => PARTS.map((_, p) => (i >= 0 ? !!sender?.free[i * PARTS.length + p] : false)));
  next.people = sender ? [{ ...sender, free }] : [];
  return next;
}
