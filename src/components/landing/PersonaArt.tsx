import { Icon } from "@/components/Icon";

/**
 * Small, product-led illustrations for each audience (illustrative data).
 * Used instead of empty photo slots; a photo can still replace one later.
 */
export function PersonaArt({ kind }: { kind: "couples" | "households" | "friends" | "travel" }) {
  if (kind === "couples")
    return (
      <div className="pa pa-lilac" aria-hidden="true">
        <div className="pa-row"><span>Alex</span><i className="pa-bar"><b style={{ left: "0%", width: "38%" }} className="busy" /><b style={{ left: "38%", width: "62%" }} /></i></div>
        <div className="pa-row"><span>Jamie</span><i className="pa-bar"><b style={{ left: "0%", width: "62%" }} /><b style={{ left: "62%", width: "38%" }} className="busy" /></i></div>
        <div className="pa-chip pa-lime"><Icon name="check" size={14} /> Wed 18:00 · both free</div>
      </div>
    );
  if (kind === "households")
    return (
      <div className="pa pa-lime" aria-hidden="true">
        {["Oat milk", "Bread", "Tomatoes"].map((t, i) => (
          <div key={t} className={`pa-item ${i === 1 ? "done" : ""}`}><span className="pa-box">{i === 1 && <Icon name="check" size={11} />}</span>{t}</div>
        ))}
      </div>
    );
  if (kind === "friends")
    return (
      <div className="pa pa-coral" aria-hidden="true">
        {[["Fri", 40], ["Sat", 85], ["Sun", 55]].map(([d, w]) => (
          <div key={d} className="pa-vote"><span>{d}</span><i><b style={{ width: `${w}%` }} className={d === "Sat" ? "lead" : ""} /></i></div>
        ))}
      </div>
    );
  return (
    <div className="pa pa-sky" aria-hidden="true">
      <div className="pa-dates">{["12", "13", "14"].map((d) => <span key={d}>{d}</span>)}</div>
      <div className="pa-chip"><Icon name="plane" size={14} /> Trip · Jun 12–14</div>
    </div>
  );
}
