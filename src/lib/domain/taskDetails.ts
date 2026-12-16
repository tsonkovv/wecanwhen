import { msg } from "../i18n/msg";
/**
 * Detailed shared to-dos (WCW-058, WCW-D65). No framework imports.
 *
 * A to-do in a family or couple space can say what kind it is (vet, doctor,
 * school, car…), when it happens (a day plus a start time and length), where,
 * a note, who is on it, and whether only the person who added it can see it.
 * Every field is optional, so plain chores stay exactly as they were.
 *
 * Coordination stays quiet on purpose: nobody gets pinged. The person a to-do
 * is for sees it marked "New for you" until they open their list; everyone
 * else just sees it in the list.
 *
 * checkData() does not vet these fields (a newer release may extend them and
 * the task must survive a rollback), so every reader goes through clean().
 */

export const TASK_KINDS = ["vet", "doctor", "school", "car", "home", "bills", "errand"] as const;
export type TaskKind = (typeof TASK_KINDS)[number];

export const KIND_LABEL: Record<TaskKind, string> = {
  vet: msg("Vet"),
  doctor: msg("Doctor"),
  school: msg("School"),
  car: msg("Car"),
  home: msg("Home"),
  bills: msg("Bills"),
  errand: msg("Errand"),
};

/** Lengths offered for an appointment, in minutes. */
export const LENGTHS = [15, 30, 45, 60, 90, 120, 180] as const;
export const DEFAULT_MINS = 60;

export const LIMITS = { place: 120, note: 1000 } as const;

export interface TaskDetails {
  kind?: TaskKind;
  /** Start time "HH:MM" on the due day. Only meaningful with a due date. */
  time?: string;
  /** How long it takes, minutes. Only with a time. */
  mins?: number;
  place?: string;
  note?: string;
  /** Only the person who added it can see it (enforced by the database for shared spaces). */
  private?: boolean;
  /** Who added it: "me" or a member id. Unknown for older to-dos. */
  by?: string;
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
export const isKind = (x: unknown): x is TaskKind => typeof x === "string" && (TASK_KINDS as readonly string[]).includes(x);
export const isTime = (x: unknown): x is string => typeof x === "string" && HHMM.test(x);
const isMins = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 5 && (x as number) <= 24 * 60;
const text = (x: unknown, max: number) => (typeof x === "string" && x.trim() ? x.trim().slice(0, max) : undefined);

/** The detail fields of any stored to-do, with anything malformed dropped. */
export function clean(t: Record<string, unknown> & { due?: string }): TaskDetails {
  const out: TaskDetails = {};
  if (isKind(t.kind)) out.kind = t.kind;
  if (t.due && isTime(t.time)) {
    out.time = t.time;
    if (isMins(t.mins)) out.mins = t.mins;
  }
  const place = text(t.place, LIMITS.place);
  if (place) out.place = place;
  const note = text(t.note, LIMITS.note);
  if (note) out.note = note;
  if (t.private === true) out.private = true;
  if (typeof t.by === "string" && t.by) out.by = t.by;
  return out;
}

/** True when this to-do is for `me`, someone else added it, and it arrived after `seenAt`. */
export function isNewFor(t: { assignee?: string; done: boolean; createdAt: number } & TaskDetails, me: string, seenAt: number): boolean {
  return !t.done && t.assignee === me && !!t.by && t.by !== me && t.createdAt > seenAt;
}

/** "14:30 · 1 h" style length label. */
export function lengthLabel(mins: number): string {
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}
