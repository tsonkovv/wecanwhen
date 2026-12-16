/**
 * Day buttons on Today's Timeline (WCW-069 step 11, founder 2026-12-16: "tap a day and a small row
 * of buttons, recent created and used, and something like Free tonight, Gym"). The buttons are
 * Paint's own stamps: the ones a person used most and most lately come first, then a few everyday
 * ideas they haven't made yet. Pure: no React, no storage.
 */
import { msg } from "./i18n/msg";
import type { Stamp } from "./paint";

/** Everyday ideas, shown until the person has buttons of their own that do the same. */
export const DAY_IDEAS: Stamp[] = [
  { id: "idea-tonight", name: msg("Free tonight"), status: "free", from: "18:00", to: "22:00", hue: "green" },
  { id: "idea-gym", name: msg("Gym"), status: "busy", from: "18:00", to: "19:30", hue: "pink" },
  { id: "idea-work", name: msg("Work"), status: "busy", from: "09:00", to: "17:00", hue: "purple" },
  { id: "idea-day-off", name: msg("Free all day"), status: "free", from: "08:00", to: "22:00", hue: "green" },
  { id: "idea-away", name: msg("Away"), status: "busy", from: "08:00", to: "22:00", hue: "orange" },
];

export type Uses = Record<string, { n: number; at: number }>;
const DAY = 24 * 60 * 60 * 1000;

/** n uses, halving every three weeks since the last one (the same feel as grocery ideas). */
export const useScore = (u: { n: number; at: number } | undefined, now: number) => (u ? u.n * 0.5 ** (Math.max(0, now - u.at) / (21 * DAY)) : 0);

const sameHours = (a: Stamp, b: Stamp) => a.status === b.status && a.from === b.from && a.to === b.to;

/**
 * The order buttons are offered in: used ones by score, then ideas the person has no button
 * for yet, then their other buttons. `stamps` is the person's own list (Paint's starters
 * included); a starter they never touched waits at the end, so shift words don't lead.
 */
export function rankDayButtons(stamps: Stamp[], uses: Uses, now: number, ideas: Stamp[] = DAY_IDEAS): Stamp[] {
  const used = stamps.filter((s) => useScore(uses[s.id], now) > 0).sort((a, b) => useScore(uses[b.id], now) - useScore(uses[a.id], now));
  const fresh = ideas.filter((i) => !stamps.some((s) => sameHours(s, i) || s.id === i.id));
  const rest = stamps.filter((s) => !used.includes(s));
  return [...used, ...fresh, ...rest];
}

/** One more use of a button. */
export function withUse(uses: Uses, id: string, now: number): Uses {
  return { ...uses, [id]: { n: (uses[id]?.n ?? 0) + 1, at: now } };
}
