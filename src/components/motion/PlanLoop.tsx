import "./plan-loop.css";
import { siteT, type SiteLang } from "@/lib/site";

/*
 * PlanLoop (WCW-053): a short looping demo of the core promise, in pure CSS (no
 * client JS, nothing added to the bundle). Three people mark when they're free,
 * the one evening everyone shares lights up, and it becomes a confirmed plan.
 * Fictional names. Reduced motion shows the finished state, still.
 */
/** Monday-first narrow weekday letters in the page's language. */
const days = (lang: SiteLang) => Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(lang === "en" ? "en-GB" : lang, { weekday: "narrow", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, 1 + i))).toUpperCase());
const PEOPLE: { name: string; free: number[]; tone: string }[] = [
  { name: "Emma", free: [1, 3, 5, 6], tone: "pl-c-lilac" },
  { name: "Jamie", free: [0, 3, 4, 5], tone: "pl-c-coral" },
  { name: "Alex", free: [2, 5, 6], tone: "pl-c-sky" },
];
const SHARED = 5;

export function PlanLoop({ className = "", lang = "en" }: { className?: string; lang?: SiteLang }) {
  const t = siteT(lang);
  const DAYS = days(lang);
  return (
    <figure
      className={`pl ${className}`}
      role="img"
      aria-label={t("Animated example: Emma, Jamie and Alex each mark the evenings they’re free, Saturday lights up as the one they all share, and it becomes a confirmed plan for Saturday 19:00.")}
    >
      <div className="pl-head" aria-hidden="true">
        <span className="pl-title">{t("This week · evenings")}</span>
        <span className="pl-days">{DAYS.map((d, i) => <i key={i} className={i === SHARED ? "is-shared" : undefined}>{d}</i>)}</span>
      </div>
      <div className="pl-grid" aria-hidden="true">
        <span className="pl-ring" />
        {PEOPLE.map((p, r) => (
          <div key={p.name} className="pl-row">
            <span className="pl-name">{p.name}</span>
            <span className={`pl-cells pl-wipe-${r + 1} ${p.tone}`}>
              {DAYS.map((_, i) => <i key={i} className={p.free.includes(i) ? "is-free" : undefined} />)}
            </span>
          </div>
        ))}
      </div>
      <div className="pl-result" aria-hidden="true">
        <span className="pl-check">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
        </span>
        <span><b>{t("Sat 19:00")}</b> · {t("everyone’s in")}</span>
      </div>
    </figure>
  );
}
