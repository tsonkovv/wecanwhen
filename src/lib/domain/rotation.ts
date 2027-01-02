/**
 * Shift rotations (WCW-049): common repeating rosters, so a shift worker fills weeks of
 * free/busy in one tap. Each pattern is a cycle of days; day 0 is the first day of the
 * cycle, which the person picks. Pure date math on "YYYY-MM-DD" strings; turning a day
 * into instants happens in ../fill.ts on the device's wall clock. No framework imports.
 */

import { msg } from "../i18n/msg";

export type ShiftKind = "day" | "night" | "long" | "off";

export interface Shift {
  kind: ShiftKind;
  /** "HH:MM"; an end at or before the start runs past midnight. */
  from: string;
  to: string;
}

export interface Rotation {
  id: string;
  label: string;
  /** One line for the picker. */
  hint: string;
  /** "D" day, "N" night, "L" 24 h, "O" off, one letter per day of the cycle. */
  cycle: string;
  /** When true the cycle follows the calendar week from Monday, not a start date. */
  weekly?: boolean;
}

const SHIFT: Record<string, Shift> = {
  D: { kind: "day", from: "07:00", to: "19:00" },
  N: { kind: "night", from: "19:00", to: "07:00" },
  L: { kind: "long", from: "08:00", to: "08:00" },
  W: { kind: "day", from: "09:00", to: "17:00" },
  O: { kind: "off", from: "", to: "" },
};

/** Are these the hours of a shift in one of the rotas below? */
export const isRotaShift = (from: string, to: string) => Object.values(SHIFT).some((x) => x.kind !== "off" && x.from === from && x.to === to);

export const ROTATIONS: Rotation[] = [
  { id: "4on4off-day", label: msg("4 on, 4 off (days)"), hint: msg("12 h days 07–19, then 4 off"), cycle: "DDDDOOOO" },
  { id: "4on4off-night", label: msg("4 on, 4 off (nights)"), hint: msg("12 h nights 19–07, then 4 off"), cycle: "NNNNOOOO" },
  { id: "4d4n", label: msg("4 days, 4 nights, 4 off"), hint: msg("Continental-style 12 h rota"), cycle: "DDDDNNNNOOOO" },
  { id: "pitman", label: msg("Pitman 2-2-3"), hint: msg("12 h days: 2 on, 2 off, 3 on, 2 off, 2 on, 3 off"), cycle: "DDOODDDOODDOOO" },
  { id: "dupont", label: msg("DuPont"), hint: msg("4 nights, 3 off, 3 days, 1 off, 3 nights, 3 off, 4 days, 7 off"), cycle: "NNNNOOODDDONNNOOODDDDOOOOOOO" },
  { id: "24-48", label: msg("24 on, 48 off"), hint: msg("Fire and rescue: 24 h from 08:00, then 2 days off"), cycle: "LOO" },
  { id: "nights-5", label: msg("Nights, Mon–Fri"), hint: msg("19–07 Monday to Friday nights"), cycle: "NNNNNOO", weekly: true },
  { id: "office", label: msg("Office hours"), hint: msg("09–17 Monday to Friday"), cycle: "WWWWWOO", weekly: true },
];

const dayNumber = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000;
};

/** The shift on `iso` for a rotation whose cycle starts on `start` (ignored for weekly ones). */
export function shiftOn(rotation: Rotation, start: string, iso: string): Shift {
  const n = rotation.cycle.length;
  // Weekly patterns are anchored on a Monday (1970-01-05 is one).
  const anchor = rotation.weekly ? dayNumber("1970-01-05") : dayNumber(start);
  const i = (((dayNumber(iso) - anchor) % n) + n) % n;
  return SHIFT[rotation.cycle[i]];
}

export const rotationById = (id: string) => ROTATIONS.find((r) => r.id === id);
