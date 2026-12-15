import { rotationById, shiftOn, type ShiftKind } from "@/lib/domain/rotation";

/*
 * Two weeks of two fictional rotas side by side, worked out with the same rota maths
 * the app uses, so the page shows what Find time would show. Static: no dates, no data.
 */
const START = "2027-01-04"; // a Monday; only the weekday letters are shown
const DAYS = 14;
const WEEKDAY = ["M", "T", "W", "T", "F", "S", "S"];
const LABEL: Record<ShiftKind, string> = { day: "Day", night: "Night", long: "24 h", off: "Off" };

const isoPlus = (n: number) => {
  const d = new Date(`${START}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export function RotaOverlap() {
  const you = rotationById("4on4off-night")!;
  const them = rotationById("pitman")!;
  const days = Array.from({ length: DAYS }, (_, i) => {
    const iso = isoPlus(i);
    const a = shiftOn(you, START, iso).kind;
    const b = shiftOn(them, isoPlus(2), iso).kind;
    // Both off all day, or one off and the other on a day shift (home by 19:30): an evening together.
    const both = a === "off" && b === "off" ? "Both off" : (a === "off" && b === "day") || (b === "off" && a === "day") ? "Evening" : "";
    return { i, a, b, both };
  });
  return (
    <figure className="lp-rota" aria-label="Example: two people on different rotas over two weeks">
      <div className="lp-rota-grid" role="table">
        <div role="row" className="lp-rota-row">
          <span role="rowheader" className="lp-rota-who" />
          {days.map((d) => <span role="columnheader" key={d.i} className="lp-rota-wd">{WEEKDAY[d.i % 7]}</span>)}
        </div>
        <div role="row" className="lp-rota-row">
          <span role="rowheader" className="lp-rota-who">You<small>4 on 4 off, nights</small></span>
          {days.map((d) => <span role="cell" key={d.i} className={`lp-rota-cell is-${d.a}`}>{LABEL[d.a]}</span>)}
        </div>
        <div role="row" className="lp-rota-row">
          <span role="rowheader" className="lp-rota-who">Them<small>Pitman 2-2-3, days</small></span>
          {days.map((d) => <span role="cell" key={d.i} className={`lp-rota-cell is-${d.b}`}>{LABEL[d.b]}</span>)}
        </div>
        <div role="row" className="lp-rota-row">
          <span role="rowheader" className="lp-rota-who">Together</span>
          {days.map((d) => (
            <span role="cell" key={d.i} className={`lp-rota-cell ${d.both ? "is-both" : "is-none"}`} aria-label={d.both || "No shared time"}>
              {d.both === "Evening" ? "Eve" : d.both || "–"}
            </span>
          ))}
        </div>
      </div>
      <figcaption className="lp-muted">Example rotas, fictional people. Eve: an evening together after a day shift. Shared windows like these are found in one tap.</figcaption>
    </figure>
  );
}
