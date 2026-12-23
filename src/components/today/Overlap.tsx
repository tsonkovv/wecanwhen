"use client";
import { useEffect, useState, type CSSProperties } from "react";
import { Face } from "@/components/ui/Face";
import { fmtHours, fmtTimeRange, fmtTimeShort } from "@/lib/dates";
import { faceHue } from "@/lib/domain/faceHue";
import { overlapOf, type Lane } from "@/lib/domain/overlap";
import { trc } from "@/lib/i18n";
import { participantsFor } from "@/lib/plan";
import { useEntitledSpaces } from "@/lib/pro";
import { memberName, ME, type Space, type State } from "@/lib/store";
import { timelineUnlocked } from "@/lib/timeline";

/** More than this and the rows say less than the faces alone. */
export const LANES_MAX = 4;

/** Drawn coming together once for each time you share, then simply there. */
const met = new Set<string>();

/** Where the shared block sits when the picture has no clock: the middle, with room for every bar to go on. */
const MIDDLE = { insetInlineStart: "27%", width: "46%" } as const;

/**
 * Two evenings and the part they share (WCW-220): a bar for each person, in their own colour, and
 * one lime block sewn through them where everyone is free. It is the brand's mark, two shapes
 * overlapping, saying something.
 *
 * How far each person's own evening goes is the timeline's to tell, and that is Pro (WCW-D70).
 * Without it every bar simply fades out on both sides: only the time you share is said.
 */
export function Overlap({ s, space, start, end }: { s: State; space: Space; start: number; end: number }) {
  const key = `${space.id} ${start} ${end}`;
  const [fresh] = useState(() => !met.has(key));
  useEffect(() => { met.add(key); }, [key]);
  const entitled = useEntitledSpaces();
  const o = timelineUnlocked(space.id, (id) => entitled.has(id)) ? overlapOf(participantsFor(s, space), start, end) : null;
  const at = (a: number, b: number): CSSProperties | undefined => (o ? { insetInlineStart: `${((a - o.from) / (o.to - o.from)) * 100}%`, width: `${((b - a) / (o.to - o.from)) * 100}%` } : undefined);
  const lanes: Lane[] = o?.lanes ?? space.members.map((m) => ({ id: m.id, from: start, to: end, before: true, after: true, free: [start, end] }));
  // Room to say when their own evening starts or ends, past the shared part: about a fifth of the picture.
  const roomy = (a: number, b: number) => !!o && (b - a) / (o.to - o.from) > 0.2;
  const who = (id: string) => (id === ME ? trc("person", "You") : memberName(s, id));
  return (
    <div className="ovl" data-fresh={fresh || undefined} role="img" aria-label={lanes.map((l) => (o ? `${who(l.id)} ${fmtTimeRange(l.free[0], l.free[1])}` : who(l.id))).join(", ")}>
      {lanes.map((l, i) => (
        <div key={l.id} className="ovl-lane">
          <Face s={s} id={l.id} size="sm" tooltip={false} />
          <span className="ovl-track">
            <i className="ovl-bar" data-face={faceHue(s.spaces, ME, l.id)} data-side={i % 2 ? "after" : "before"} data-more={[l.before && "before", l.after && "after"].filter(Boolean).join(" ") || undefined} style={at(l.from, l.to)}>
              {!l.before && roomy(l.from, start) && <span className="ovl-from">{fmtTimeShort(l.from)}</span>}
              {!l.after && roomy(end, l.to) && <span className="ovl-to">{fmtTimeShort(l.to)}</span>}
            </i>
          </span>
        </div>
      ))}
      <span className="ovl-both"><span className="ovl-shared" style={at(start, end) ?? MIDDLE}>{fmtHours(end - start)}</span></span>
    </div>
  );
}
