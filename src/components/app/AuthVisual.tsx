/**
 * Visuals for the sign-up screen (WCW-043): real WeCanWhen screens (captured
 * from fictional demo data by scripts/landing-screens.mjs) plus small brand
 * chips, so the first screen shows what you get, not just a form.
 * Phones: a compact "peek" above the card. Wide screens: a side panel (Astryx
 * Login Split pattern) with the screen and three reasons to sign up.
 */
import { Icon, type IconName } from "@/components/Icon";
import "./auth.css";

function Screen({ name, alt }: { name: string; alt: string }) {
  return (
    <figure className="auth-screen">
      <img className="is-light" src={`/images/app/${name}.webp`} alt={alt} width={390} height={844} decoding="async" />
      <img className="is-dark" src={`/images/app/${name}-dark.webp`} alt="" aria-hidden width={390} height={844} decoding="async" />
    </figure>
  );
}

function People() {
  return (
    <span className="auth-people" aria-hidden>
      <i className="p1">E</i><i className="p2">J</i><i className="p3">S</i>
    </span>
  );
}

/** Phones: a slice of the Today screen with two floating chips. */
export function AuthPeek() {
  return (
    <div className="auth-peek" role="img" aria-label="WeCanWhen shows when you’re all free, like Saturday at 19:00, confirmed">
      <Screen name="today" alt="" />
      <span className="auth-chip auth-chip-1"><span className="auth-chip-dot lime"><Icon name="check" size={13} /></span><b>Sat 19:00</b>&nbsp;confirmed</span>
      <span className="auth-chip auth-chip-2"><People /> all free Friday</span>
    </div>
  );
}

const reasons: { icon: IconName; tone: string; title: string; body: string }[] = [
  { icon: "calendarCheck", tone: "lilac", title: "See when you’re all free", body: "Shifts and rotas included. Only free or busy is shared." },
  { icon: "users", tone: "coral", title: "Plan with your people", body: "Partner, flatmates, friends: one private space each." },
  { icon: "cloud", tone: "lime", title: "In sync on every phone", body: "Your account keeps plans safe and up to date, stored in the EU." },
];

/** Wide screens: the panel beside the sign-up card. */
export function AuthAside() {
  return (
    <aside className="auth-aside" aria-label="Why create an account">
      <div className="auth-aside-art">
        <Screen name="find-time" alt="WeCanWhen Find time: the hours everyone in a space is free this week" />
        <span className="auth-chip auth-chip-1"><span className="auth-chip-dot lime"><Icon name="check" size={13} /></span><b>Sat 19:00</b>&nbsp;confirmed</span>
        <span className="auth-chip auth-chip-2"><People /> all free Friday</span>
      </div>
      <ul className="auth-reasons">
        {reasons.map((r) => (
          <li key={r.title}>
            <span className={`auth-reason-icon ${r.tone}`}><Icon name={r.icon} size={20} /></span>
            <span><b>{r.title}</b>{r.body}</span>
          </li>
        ))}
      </ul>
    </aside>
  );
}
