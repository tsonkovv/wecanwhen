import "./timeline.css";
import { fmtTimeShort } from "@/lib/dates";
import { tr } from "@/lib/i18n";
import type { Gap, Seg } from "@/lib/timeline";

/** Shorter stretches keep only their colour: a name squeezed into an hour can't be read. */
const LABEL_MIN_MS = 3 * 3_600_000;

/**
 * Everyone's day on one track each, with the stretches where all are free marked on top
 * (WCW-062). The timeline in Find time and the example on the Pro page are both drawn here,
 * so what the example promises is what the timeline looks like (WCW-252).
 */
export function TimelineTracks({ start, end, gaps, rows }: { start: number; end: number; gaps: Gap[]; rows: { key: string; name: string; segs: Seg[] }[] }) {
  const span = end - start;
  const pos = (t: number) => `${(((Math.min(Math.max(t, start), end) - start) / span) * 100).toFixed(3)}%`;
  const width = (a: number, b: number) => `${(((Math.min(b, end) - Math.max(a, start)) / span) * 100).toFixed(3)}%`;
  // Hour marks every 6 hours from the track start; placed by instant, so DST days stay honest.
  const ticks = [0, 6, 12, 18].map((h) => start + h * 3_600_000);
  return (
    <div className="tl" aria-hidden>
      <div className="tl-row is-together">
        <span className="tl-who">{tr("Together")}</span>
        <div className="tl-track">
          {gaps.map((g) => <i key={g.start} className="tl-seg is-together" style={{ insetInlineStart: pos(g.start), width: width(g.start, g.end) }} />)}
          {gaps.length === 0 && <span className="tl-empty">{tr("No time when everyone’s free")}</span>}
        </div>
      </div>
      {rows.map((r) => (
        <div key={r.key} className="tl-row">
          <span className="tl-who">{r.name}</span>
          <div className="tl-track">
            {r.segs.map((g) => (
              <i key={g.start} className={`tl-seg is-${g.state}`} style={{ insetInlineStart: pos(g.start), width: width(g.start, g.end) }}>
                {/* What it is (Pro groups only, WCW-D82), where the stretch is long enough to read. */}
                {g.label && g.end - g.start >= LABEL_MIN_MS && <span className="tl-seg-label">{g.label}</span>}
              </i>
            ))}
          </div>
        </div>
      ))}
      <div className="tl-row is-ticks">
        <span className="tl-who" />
        <div className="tl-track">
          {ticks.map((t) => <span key={t} className="tl-tick" style={{ insetInlineStart: pos(t) }}>{fmtTimeShort(t)}</span>)}
        </div>
      </div>
    </div>
  );
}
