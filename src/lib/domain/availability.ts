/**
 * Free/busy intersection for "Find time".
 *
 * Contract rules (PRODUCT-CONTRACT.md):
 * - Availability is opt-in and coarse: only free/busy intervals, never titles.
 * - Unknown is not free. A window is "confirmed" only when every participant
 *   has explicitly published "free" for the whole window.
 * - Windows where nobody is busy, at least one person is confirmed free and
 *   someone is unknown are surfaced as "possible", naming who is unknown.
 *   Time where nobody has shared anything is not a candidate at all.
 *
 * Times are UTC epoch milliseconds. Zone handling happens at the edges.
 */

export type AvailabilityStatus = "free" | "busy";

export interface AvailabilityInterval {
  start: number; // inclusive, epoch ms UTC
  end: number; // exclusive, epoch ms UTC
  status: AvailabilityStatus;
  /** Taken by a plan in the calendar (WCW-247), not by work: however long and late, no sleep follows it. */
  plan?: true;
}

export interface ParticipantAvailability {
  participantId: string;
  intervals: AvailabilityInterval[];
}

export type WindowKind = "confirmed" | "possible";

export interface CandidateWindow {
  start: number;
  end: number;
  kind: WindowKind;
  /** Participants with no published data for (part of) this window. Empty when confirmed. */
  unknownParticipants: string[];
}

export interface FindTimeOptions {
  rangeStart: number;
  rangeEnd: number;
  minDurationMs: number;
  /** Include "possible" windows (nobody busy, someone unknown). Default true. */
  includePossible?: boolean;
}

type SlotState = "free" | "busy" | "unknown";

function stateAt(p: ParticipantAvailability, start: number, end: number): SlotState {
  let free = false;
  for (const iv of p.intervals) {
    if (iv.end <= start || iv.start >= end) continue;
    // Any overlapping busy wins: a conflict anywhere in the slot is busy.
    if (iv.status === "busy") return "busy";
    if (iv.start <= start && iv.end >= end) free = true;
  }
  return free ? "free" : "unknown";
}

function validate(p: ParticipantAvailability) {
  for (const iv of p.intervals) {
    if (!Number.isFinite(iv.start) || !Number.isFinite(iv.end) || iv.end <= iv.start) {
      throw new RangeError(`Invalid interval for ${p.participantId}: ${iv.start}–${iv.end}`);
    }
  }
}

/**
 * Returns candidate windows, longest-first within each kind, confirmed before possible.
 */
export function findCandidateWindows(
  participants: ParticipantAvailability[],
  opts: FindTimeOptions,
): CandidateWindow[] {
  const { rangeStart, rangeEnd, minDurationMs } = opts;
  const includePossible = opts.includePossible ?? true;
  if (rangeEnd <= rangeStart) return [];
  if (participants.length === 0) return [];
  participants.forEach(validate);

  // Elementary segments between every boundary inside the range.
  const points = new Set<number>([rangeStart, rangeEnd]);
  for (const p of participants) {
    for (const iv of p.intervals) {
      if (iv.start > rangeStart && iv.start < rangeEnd) points.add(iv.start);
      if (iv.end > rangeStart && iv.end < rangeEnd) points.add(iv.end);
    }
  }
  const sorted = [...points].sort((a, b) => a - b);

  type Seg = { start: number; end: number; kind: WindowKind | "blocked"; unknown: Set<string> };
  const segs: Seg[] = [];
  for (let i = 0; i < sorted.length - 1; i++) {
    const start = sorted[i];
    const end = sorted[i + 1];
    const unknown = new Set<string>();
    let blocked = false;
    for (const p of participants) {
      const s = stateAt(p, start, end);
      if (s === "busy") {
        blocked = true;
        break;
      }
      if (s === "unknown") unknown.add(p.participantId);
    }
    const kind: Seg["kind"] =
      blocked || unknown.size === participants.length ? "blocked" : unknown.size === 0 ? "confirmed" : "possible";
    segs.push({ start, end, kind, unknown });
  }

  // Merge adjacent confirmed segments; merge adjacent non-blocked segments into possible.
  const out: CandidateWindow[] = [];
  const confirmedRuns = mergeRuns(segs, (s) => s.kind === "confirmed");
  for (const r of confirmedRuns) {
    if (r.end - r.start >= minDurationMs) {
      out.push({ start: r.start, end: r.end, kind: "confirmed", unknownParticipants: [] });
    }
  }
  if (includePossible) {
    const openRuns = mergeRuns(segs, (s) => s.kind !== "blocked");
    for (const r of openRuns) {
      if (r.end - r.start < minDurationMs) continue;
      if (r.unknown.size === 0) continue; // fully confirmed; already reported
      out.push({
        start: r.start,
        end: r.end,
        kind: "possible",
        unknownParticipants: [...r.unknown].sort(),
      });
    }
  }

  return out.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "confirmed" ? -1 : 1;
    return b.end - b.start - (a.end - a.start) || a.start - b.start;
  });
}

function mergeRuns<T extends { start: number; end: number; unknown: Set<string> }>(
  segs: T[],
  keep: (s: T) => boolean,
) {
  const runs: { start: number; end: number; unknown: Set<string> }[] = [];
  let cur: { start: number; end: number; unknown: Set<string> } | null = null;
  for (const s of segs) {
    if (!keep(s)) {
      if (cur) runs.push(cur);
      cur = null;
      continue;
    }
    if (cur && cur.end === s.start) {
      cur.end = s.end;
      s.unknown.forEach((u) => cur!.unknown.add(u));
    } else {
      if (cur) runs.push(cur);
      cur = { start: s.start, end: s.end, unknown: new Set(s.unknown) };
    }
  }
  if (cur) runs.push(cur);
  return runs;
}
