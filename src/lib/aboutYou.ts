import { msg } from "./i18n/msg";
/**
 * About you (WCW-061): when you work and, optionally, your town or area (never
 * a street address). Nothing uses the town yet, so setup doesn't ask for it (WCW-252).
 * Kept in device prefs only (`wcw-prefs`): never uploaded, synced or shared
 * with people in your spaces. Working time sets sensible defaults (shift tools,
 * the Today layout). No age is asked or kept: the funnel brief (2026-12-19)
 * removed it from setup and Plamen chose to delete stored age ranges too
 * (WCW-D102); an older build's "ageRange" is dropped from the device on read.
 */

export const WORK = [
  { id: "days", label: msg("Weekdays, daytime"), hint: msg("Office or school hours") },
  { id: "shifts", label: msg("Shifts"), hint: msg("Early, late, rotating") },
  { id: "nights", label: msg("Nights"), hint: msg("You sleep while others plan") },
  { id: "varies", label: msg("It varies"), hint: msg("Freelance, part-time, on call") },
  { id: "none", label: msg("Not working right now"), hint: msg("Studying, parenting, retired") },
] as const;
export type Work = (typeof WORK)[number]["id"];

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
