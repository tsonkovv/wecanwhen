/**
 * Photo of the day (WCW-064, WCW-D69): pure rules, no framework or network.
 * One photo per person per shared space per day; hearts; 30-day memory roll.
 */
import { msg } from "../i18n/msg";

/** Longest side after resizing on the device. */
export const PHOTO_MAX_SIDE = 1280;
/** The bucket refuses anything larger (512 KB). */
export const PHOTO_MAX_BYTES = 512 * 1024;
export const CAPTION_MAX = 80;
export const KEEP_DAYS = 30;

export interface DayPhoto {
  id: string;
  spaceId: string;
  /** Cloud member id of the poster in that space. */
  memberId: string;
  /** Poster's local date, YYYY-MM-DD. */
  day: string;
  caption?: string;
  width?: number;
  height?: number;
  createdAt: number;
  expiresAt: number;
  /** Hidden after reports: only the poster still sees it. */
  hidden?: boolean;
  /** Member ids who hearted it. */
  hearts: string[];
  /** Posted by this account. */
  mine: boolean;
}

/** Fits w×h inside max×max, keeping the shape and never enlarging. */
export function fitSize(w: number, h: number, max = PHOTO_MAX_SIDE): { width: number; height: number } {
  if (!(w > 0 && h > 0)) return { width: 0, height: 0 };
  const k = Math.min(1, max / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) };
}

/** JPEG qualities to try, best first, until the file fits PHOTO_MAX_BYTES. */
export const QUALITY_STEPS = [0.82, 0.72, 0.62, 0.5] as const;

/** Storage path of a photo's file. */
export const photoPath = (p: { spaceId: string; id: string }) => `${p.spaceId}/${p.id}.jpg`;

/** Trims a caption to one tidy line, or undefined when empty. */
export function cleanCaption(raw: string | undefined): string | undefined {
  const t = (raw ?? "").replace(/\s+/g, " ").trim();
  return t ? t.slice(0, CAPTION_MAX) : undefined;
}

/** Has `memberId` already posted in `spaceId` on `day`? */
export const hasPosted = (photos: DayPhoto[], spaceId: string, memberId: string, day: string) =>
  photos.some((p) => p.spaceId === spaceId && p.memberId === memberId && p.day === day);

/** Today's photos, oldest first, so the strip reads like the day went. */
export const photosOn = (photos: DayPhoto[], day: string, now: number) =>
  photos.filter((p) => p.day === day && p.expiresAt > now).sort((a, b) => a.createdAt - b.createdAt);

/** Earlier days, newest day first, each day's photos oldest first. */
export function memoryRoll(photos: DayPhoto[], today: string, now: number): { day: string; photos: DayPhoto[] }[] {
  const byDay = new Map<string, DayPhoto[]>();
  for (const p of photos) {
    if (p.day >= today || p.expiresAt <= now) continue;
    byDay.set(p.day, [...(byDay.get(p.day) ?? []), p]);
  }
  return [...byDay.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([day, list]) => ({ day, photos: list.sort((a, b) => a.createdAt - b.createdAt) }));
}

/**
 * WCW-161: the same weekday a week ago, brought back once a week on that day
 * ("This day last week"). Only when someone posted then; hidden photos stay out.
 */
export function weekAgo(photos: DayPhoto[], today: string, now: number): { day: string; photos: DayPhoto[] } | null {
  const d = new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10) - 7));
  const day = d.toISOString().slice(0, 10);
  return memoryRoll(photos.filter((p) => !p.hidden), today, now).find((r) => r.day === day) ?? null;
}

/** Days left before a photo is deleted (0 = today). */
export const daysLeft = (p: DayPhoto, now: number) => Math.max(0, Math.ceil((p.expiresAt - now) / 86_400_000) - 1);

/** Hearts toggled locally before the server answers. */
export function toggleHeart(p: DayPhoto, memberId: string): DayPhoto {
  const on = p.hearts.includes(memberId);
  return { ...p, hearts: on ? p.hearts.filter((h) => h !== memberId) : [...p.hearts, memberId] };
}

/** "Mia and Sam", "Mia, Sam and 2 others". Names in hearting order. */
export function heartLine(names: string[]): string {
  if (!names.length) return "";
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  if (names.length === 3) return `${names[0]}, ${names[1]} and ${names[2]}`;
  return `${names[0]}, ${names[1]} and ${names.length - 2} others`;
}

export type ReportReason = "unwanted" | "offensive" | "illegal" | "other";
export const REPORT_REASONS: { id: ReportReason; label: string }[] = [
  { id: "unwanted", label: msg("I'd rather not see it") },
  { id: "offensive", label: msg("It's offensive or hurtful") },
  { id: "illegal", label: msg("It may be illegal") },
  { id: "other", label: msg("Something else") },
];
