/**
 * Sample overlap, rota templates and ideas search on Free Together (WCW-204, Muse queue item 13).
 *
 *  - Rota templates: a shift worker fills a link from their rota in one tap instead of
 *    tapping 28 blocks. The rotas are the app's own (domain/rotation.ts), so a 2-2-3 or a
 *    12 h night rota means the same thing on /t as on /app/paint. Sleep-aware: the morning
 *    after a night shift or a 24 h shift is never marked free, and night (00–06) never is.
 *  - Sample: an example overlap of two fictional rotas, shown before anything is marked, so a
 *    stranger sees a filled overlap in seconds. It is built here, labelled as an example where
 *    shown, never written into a link, a draft or a space.
 *  - Ideas library: what the "Add an idea" box suggests while you type.
 *
 * Pure: days are "YYYY-MM-DD" strings, blocks are the link's 4 parts a day. No framework imports.
 */
import { msg } from "../i18n/msg";
import { rotationById, shiftOn, type Rotation, type ShiftKind } from "./rotation";
import { PARTS } from "./together";

/** Templates offered on /t, most asked first (Muse item 13: 2-2-3 and 12 h nights first). */
export const TEMPLATE_IDS = ["pitman", "4on4off-night", "4on4off-day", "4d4n", "24-48", "dupont", "nights-5", "office"] as const;
export type TemplateId = (typeof TEMPLATE_IDS)[number];
export const isTemplateId = (v: unknown): v is TemplateId => typeof v === "string" && (TEMPLATE_IDS as readonly string[]).includes(v);
export const templates = (): Rotation[] => TEMPLATE_IDS.map((id) => rotationById(id)).filter((r): r is Rotation => !!r);

const P = PARTS.length; // 4: morning, afternoon, evening, late night
const MORNING = 0, AFTERNOON = 1, EVENING = 2;

const dayNo = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000;
};
const isoOf = (n: number) => new Date(n * 86_400_000).toISOString().slice(0, 10);
export const plusDays = (iso: string, n: number) => isoOf(dayNo(iso) + n);

/** The parts of a day someone on this shift is free, given what they worked the day before. */
export function freeParts(today: ShiftKind, yesterday: ShiftKind): number[] {
  // Asleep after a night or a 24 h shift: no morning.
  const slept = yesterday === "night" || yesterday === "long";
  switch (today) {
    case "off": return slept ? [AFTERNOON, EVENING] : [MORNING, AFTERNOON, EVENING];
    case "day": return [EVENING]; // after a 07–19 (or 09–17) shift
    case "night": return [AFTERNOON]; // up after sleeping, before a 19:00 start
    case "long": return []; // 24 h from 08:00
  }
}

/** The link's blocks (days × 4) someone on `rotation` is free, the cycle starting on `start`. */
export function templateFree(rotation: Rotation, start: string, days: string[]): boolean[] {
  const out = Array.from({ length: days.length * P }, () => false);
  days.forEach((day, d) => {
    const today = shiftOn(rotation, start, day).kind;
    const yesterday = shiftOn(rotation, start, plusDays(day, -1)).kind;
    for (const k of freeParts(today, yesterday)) out[d * P + k] = true;
  });
  return out;
}

/**
 * The days a block of the rota can have started on: from a whole cycle back up to the link's
 * first day, so every point in the cycle can be picked. Weekly rotas follow the calendar and
 * need no start (empty list).
 */
export function startOptions(rotation: Rotation, firstDay: string): string[] {
  if (rotation.weekly) return [];
  const n = rotation.cycle.length;
  return Array.from({ length: n }, (_, i) => plusDays(firstDay, i - n + 1)).reverse();
}

/** The sample's two fictional weeks: a 9–5 week and a 12 h night rota that starts on day 1. */
export const SAMPLE_PEOPLE = [
  { rota: "office", label: msg("Example: office hours") },
  { rota: "4on4off-night", label: msg("Example: 12 h nights, 4 on 4 off") },
] as const;

/** The sample overlap for a link starting on `days[0]`: each example week and how many are free per block. */
export function sampleOverlap(days: string[]): { free: boolean[][]; counts: number[] } {
  const free = SAMPLE_PEOPLE.map((p) => templateFree(rotationById(p.rota)!, days[0], days));
  const counts = free[0].map((_, i) => free.filter((f) => f[i]).length);
  return { free, counts };
}

/** What "Add an idea" suggests (English keys, shown translated). */
export const IDEA_LIBRARY = [
  msg("Dinner"), msg("Drinks"), msg("Cinema"), msg("A walk"), msg("Coffee"), msg("Brunch"), msg("Breakfast"),
  msg("Bowling"), msg("Board games"), msg("Cook together"), msg("Picnic"), msg("Hike"), msg("Swimming"),
  msg("Gym"), msg("Run"), msg("Bike ride"), msg("Concert"), msg("Theatre"), msg("Museum"), msg("Karaoke"),
  msg("Escape room"), msg("Climbing"), msg("Sauna"), msg("Video call"), msg("Movie night at home"), msg("Day trip"),
] as const;

/** Lower case without accents, so "kavá" finds "Káva" and "cafe" finds "Café". */
export const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/**
 * Library ideas whose shown text matches what was typed (start of a word first), minus the
 * ones already on the card. `shown` turns a library key into the text on screen.
 */
export function searchIdeas(query: string, shown: (key: string) => string, taken: string[] = [], max = 4): string[] {
  const q = fold(query);
  if (q.length < 2) return [];
  const have = new Set(taken.map(fold));
  const hits = IDEA_LIBRARY.map((key) => shown(key)).filter((text) => !have.has(fold(text)) && fold(text).includes(q));
  const starts = (t: string) => fold(t).split(/\s+/).some((w) => w.startsWith(q));
  return [...hits.filter(starts), ...hits.filter((t) => !starts(t))].slice(0, max);
}

/** Counter steps (off until FUNNEL_COUNT_ON). Keep in step with togetherSteps.ts and the migration. */
export const SAMPLE_STEPS = ["sample_view", "sample_convert", "template_use", "idea_search"] as const;

