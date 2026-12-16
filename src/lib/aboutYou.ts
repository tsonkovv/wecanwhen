import { msg } from "./i18n/msg";
/**
 * Asked once in first-run setup (WCW-061): an age range, when you work and,
 * optionally, your town or area (never a street address: a town is enough for
 * time zones and places to meet, and a home address is more than we need).
 * Kept in device prefs only (`wcw-prefs`): never uploaded, synced or shared
 * with people in your spaces. Working time sets sensible defaults (shift tools,
 * the Today layout); the age range is only a range, never a birth date, and
 * msg("Prefer not to say") is always allowed. There is no "Under 18" range: the
 * service isn't aimed at children, so setup doesn't ask for or record that
 * (Plamen, 2026-12-15; no age gate either). A stored "u18" from an older
 * build reads as not set and is removed from the device.
 */
export const AGE_RANGES = [
  { id: "18-24", label: "18–24" },
  { id: "25-34", label: "25–34" },
  { id: "35-44", label: "35–44" },
  { id: "45-54", label: "45–54" },
  { id: "55+", label: "55+" },
  { id: "skip", label: msg("Prefer not to say") },
] as const;
export type AgeRange = (typeof AGE_RANGES)[number]["id"];

export const WORK = [
  { id: "days", label: msg("Weekdays, daytime"), hint: msg("Office or school hours") },
  { id: "shifts", label: msg("Shifts"), hint: msg("Early, late, rotating") },
  { id: "nights", label: msg("Nights"), hint: msg("You sleep while others plan") },
  { id: "varies", label: msg("It varies"), hint: msg("Freelance, part-time, on call") },
  { id: "none", label: msg("Not working right now"), hint: msg("Studying, parenting, retired") },
] as const;
export type Work = (typeof WORK)[number]["id"];

export const AGE_IDS = AGE_RANGES.map((a) => a.id);
export const WORK_IDS = WORK.map((w) => w.id);

/** Longest town or area kept; anything longer is cut. */
export const AREA_MAX = 60;
export const cleanArea = (v: unknown): string | null => {
  if (typeof v !== "string") return null;
  const t = v.replace(/\s+/g, " ").trim().slice(0, AREA_MAX);
  return t || null;
};

/** Shift and night workers get the rota tools first. */
export const worksShifts = (w: Work | null) => w === "shifts" || w === "nights";
