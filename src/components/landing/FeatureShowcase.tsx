import { Icon, type IconName } from "@/components/Icon";

/*
 * Feature showcase: each key feature gets a benefit headline, proof points and a
 * product-accurate mock of the real screen. Pure HTML/CSS (no client JS) to keep
 * the landing light. All names, amounts and times are fictional.
 */

const HOURS = [0, 6, 12, 18, 24];
const pct = (h: number) => `${(h / 24) * 100}%`;

type Span = { from: number; to: number; label?: string; night?: boolean };
const people: { name: string; busy: Span[] }[] = [
  { name: "Emma", busy: [{ from: 0, to: 7, label: "Night", night: true }, { from: 19, to: 24, label: "Night", night: true }] },
  { name: "Alex", busy: [{ from: 8, to: 10 }, { from: 17, to: 19 }] },
  { name: "Sam", busy: [{ from: 0, to: 9 }, { from: 21, to: 24 }] },
];

function FindTimeMock() {
  return (
    <div className="fm fm-lilac" aria-hidden="true">
      <div className="fm-head"><span className="fm-title">Find time · Saturday</span><span className="fm-tag">3 people</span></div>
      <div className="fm-axis">{HOURS.map((h) => <span key={h} style={{ left: pct(h) }}>{String(h % 24).padStart(2, "0")}</span>)}</div>
      {people.map((p) => (
        <div key={p.name} className="fm-row">
          <span className="fm-name">{p.name}</span>
          <i className="fm-track">
            {p.busy.map((s) => (
              <b key={s.from} className={s.night ? "night" : "busy"} style={{ left: pct(s.from), width: pct(s.to - s.from) }}>{s.label}</b>
            ))}
          </i>
        </div>
      ))}
      <div className="fm-row fm-together">
        <span className="fm-name">All</span>
        <i className="fm-track"><b className="shared" style={{ left: pct(10), width: pct(7) }}>10:00–17:00</b></i>
      </div>
      <div className="fm-result"><Icon name="check" size={14} strokeWidth={2.5} /> <span>Everyone free <b>Sat 10:00–17:00</b></span></div>
    </div>
  );
}

function PollMock() {
  const opts = [
    { label: "Fri 19:00", votes: 2 },
    { label: "Sat 19:00", votes: 4, lead: true },
    { label: "Sun 13:00", votes: 1 },
  ];
  return (
    <div className="fm fm-coral" aria-hidden="true">
      <div className="fm-head"><span className="fm-title">Dinner for Mia’s birthday?</span><span className="fm-tag fm-tag-warn"><Icon name="clock" size={12} /> closes Thu</span></div>
      {opts.map((o) => (
        <div key={o.label} className={`fm-opt ${o.lead ? "is-lead" : ""}`}>
          <span className="fm-opt-fill" style={{ width: `${(o.votes / 7) * 100}%` }} />
          <span className="fm-opt-label">{o.label}{o.lead && <em>Leading</em>}</span>
          <span className="fm-opt-n">{o.votes}</span>
        </div>
      ))}
      <div className="fm-foot"><span>7 of 8 voted</span><span className="fm-btn"><Icon name="calendarCheck" size={14} /> Confirm Sat · add to calendar</span></div>
    </div>
  );
}

function HomeMock() {
  return (
    <div className="fm fm-lime fm-split" aria-hidden="true">
      <div>
        <div className="fm-head"><span className="fm-title"><Icon name="cart" size={14} /> Shopping</span></div>
        {[["Oat milk", false], ["Bread", true], ["Tomatoes ×3", false], ["Coffee beans", false]].map(([t, done]) => (
          <div key={String(t)} className={`fm-item ${done ? "done" : ""}`}><span className="fm-box">{done && <Icon name="check" size={11} strokeWidth={3} />}</span>{t}</div>
        ))}
      </div>
      <div>
        <div className="fm-head"><span className="fm-title"><Icon name="list" size={14} /> Chores</span></div>
        {[
          { t: "Bins out", who: "A", due: "Tue" },
          { t: "Clean bathroom", who: "E", due: "Today", late: true },
          { t: "Water plants", who: "S", due: "Sat" },
        ].map((c) => (
          <div key={c.t} className="fm-item fm-chore">
            <span className="fm-av">{c.who}</span>
            <span className="fm-chore-t">{c.t}</span>
            <span className={`fm-due ${c.late ? "late" : ""}`}>{c.due}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function SplitMock() {
  return (
    <div className="fm fm-sky" aria-hidden="true">
      <div className="fm-head"><span className="fm-title">Lake weekend</span><span className="fm-tag">€505.70 total</span></div>
      {[["Cabin", "Emma", "€360.00"], ["Fuel", "Alex", "€84.50"], ["Groceries", "Sam", "€61.20"]].map(([w, who, amt]) => (
        <div key={w} className="fm-exp"><span><b>{w}</b><small>paid by {who}</small></span><span className="fm-amt">{amt}</span></div>
      ))}
      <div className="fm-settle">
        <span className="fm-settle-t">Settle up in 2 payments</span>
        <div className="fm-pay"><span className="fm-av">S</span> Sam <Icon name="arrowRight" size={12} /> <span className="fm-av">E</span> Emma <b>€107.36</b></div>
        <div className="fm-pay"><span className="fm-av">A</span> Alex <Icon name="arrowRight" size={12} /> <span className="fm-av">E</span> Emma <b>€84.07</b></div>
      </div>
    </div>
  );
}

const rows: { id: string; icon: IconName; tone: string; kicker: string; title: string; body: string; points: string[]; Mock: () => React.JSX.Element }[] = [
  {
    id: "find-time", icon: "calendarCheck", tone: "soft-lilac", kicker: "Find time",
    title: "See when everyone is actually free. Even on nights.",
    body: "Everyone marks free or busy, and WeCanWhen lines it all up and shows the windows you share, longest first.",
    points: ["Night shifts and rotas that run past midnight just work", "One tap presets: free evening, night shift, exact hours", "Only free or busy is shared, never what you’re doing"],
    Mock: FindTimeMock,
  },
  {
    id: "polls", icon: "poll", tone: "soft-coral", kicker: "Polls that end",
    title: "Put it to a vote. Get a date, not a debate.",
    body: "Suggest a few good times, let people vote, and set when the poll closes. Confirm the winner and it lands in everyone’s calendar.",
    points: ["A closing date so the poll can’t drag on", "Live counts show what’s leading", "Confirmed plans go straight into the shared calendar"],
    Mock: PollMock,
  },
  {
    id: "home", icon: "home", tone: "soft-lime", kicker: "Home, sorted",
    title: "The shopping list and the chores, finally in one place.",
    body: "One shared list everyone can tick off from the shop, chores with an owner and a due date, and notes for the door code and everything else.",
    points: ["Tick items off in the shop, everyone sees it", "Every chore has a name on it, so nobody has to nag", "Notes for Wi-Fi codes, plans and lists"],
    Mock: HomeMock,
  },
  {
    id: "split", icon: "coins", tone: "soft-sky", kicker: "Split costs fairly",
    title: "Split the bill. Keep the friends.",
    body: "Log who paid for what. Splits always add up to the cent, and WeCanWhen works out the fewest payments to settle everyone up.",
    points: ["Equal or custom splits that never lose a cent", "The fewest transfers to settle the whole group", "Works for rent, trips and birthday presents alike"],
    Mock: SplitMock,
  },
];

export function FeatureShowcase() {
  return (
    <div className="lp-show">
      {rows.map(({ id, icon, tone, kicker, title, body, points, Mock }, i) => (
        <article key={id} id={id} className={`lp-show-row ${i % 2 ? "is-flip" : ""}`}>
          <div className="lp-show-copy">
            <p className="lp-show-kicker"><span className={`lp-show-icon ${tone}`}><Icon name={icon} size={18} /></span>{kicker}</p>
            <h3>{title}</h3>
            <p className="lp-show-body">{body}</p>
            <ul className="lp-show-points">
              {points.map((p) => <li key={p}><Icon name="check" size={14} strokeWidth={2.5} />{p}</li>)}
            </ul>
          </div>
          <div className="lp-show-art"><Mock /></div>
        </article>
      ))}
    </div>
  );
}
