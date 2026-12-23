/**
 * The picture under "Next evening together" (WCW-220): each person's free stretch around the
 * time you share, on one short stretch of clock. Pure; drawn by today/Overlap.tsx.
 */
import type { ParticipantAvailability } from "./availability";

export interface Lane {
  id: string;
  from: number;
  to: number;
  /** Free from before, or until after, what the picture shows. */
  before: boolean;
  after: boolean;
  /** Their whole free stretch, also where the picture stops short of it. */
  free: readonly [from: number, to: number];
}
export interface Overlap { from: number; to: number; lanes: Lane[] }

const HOUR = 3_600_000;

/** The free stretch around `start`: what they marked free, joined where it touches, cut where they are busy. */
function stretch(p: ParticipantAvailability, start: number, end: number): [number, number] {
  let from = start, to = end;
  const free = p.intervals.filter((i) => i.status === "free");
  for (let grew = true; grew; ) {
    grew = false;
    for (const i of free) {
      if (i.end < from || i.start > to) continue;
      if (i.start < from) { from = i.start; grew = true; }
      if (i.end > to) { to = i.end; grew = true; }
    }
  }
  for (const i of p.intervals) {
    if (i.status !== "busy") continue;
    if (i.end <= start) from = Math.max(from, i.end);
    if (i.start >= end) to = Math.min(to, i.start);
  }
  return [from, to];
}

/** Shows a little of the clock on each side, never so much that the time you share gets small. */
export function overlapOf(people: readonly ParticipantAvailability[], start: number, end: number): Overlap {
  const reach = Math.max(2 * HOUR, (end - start) * 0.6);
  const all = people.map((p) => ({ id: p.participantId, own: stretch(p, start, end) }));
  const from = Math.max(start - reach, Math.min(...all.map((x) => x.own[0])));
  const to = Math.min(end + reach, Math.max(...all.map((x) => x.own[1])));
  return {
    from, to,
    lanes: all.map(({ id, own }) => ({ id, from: Math.max(own[0], from), to: Math.min(own[1], to), before: own[0] < from, after: own[1] > to, free: own })),
  };
}
