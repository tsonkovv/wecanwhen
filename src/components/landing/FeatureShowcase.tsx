import { Icon, type IconName } from "@/components/Icon";
import { AppScreen, type ScreenName } from "./AppScreen";

/*
 * Feature showcase: each key feature gets a benefit headline, proof points and
 * the real screen, captured from the app's fictional demo data
 * (scripts/landing-screens.mjs). No client JS.
 */

const rows: { id: string; icon: IconName; tone: string; kicker: string; title: string; body: string; points: string[]; screen: ScreenName; alt: string }[] = [
  {
    id: "find-time", icon: "calendarCheck", tone: "soft-lilac", kicker: "Find time",
    title: "See when everyone is actually free. Even on nights.",
    body: "Everyone marks free or busy, and WeCanWhen lines it all up and shows the windows you share, longest first.",
    points: ["Night shifts and rotas that run past midnight just work", "One tap presets: free evening, night shift, exact hours", "Only free or busy is shared, never what you’re doing"],
    screen: "find-time", alt: "WeCanWhen Find time: a week grid for you and Jamie with the days you are both free ticked",
  },
  {
    id: "polls", icon: "poll", tone: "soft-coral", kicker: "Polls that end",
    title: "Put it to a vote. Get a date, not a debate.",
    body: "Suggest a few good times, let people vote, and set when the poll closes. Confirm the winner and it lands in everyone’s calendar.",
    points: ["A closing date so the poll can’t drag on", "Live counts show what’s leading", "Confirmed plans go straight into the shared calendar"],
    screen: "poll", alt: "WeCanWhen poll “Weekend dinner?” with Saturday 19:00 leading on 4 votes",
  },
  {
    id: "home", icon: "home", tone: "soft-lime", kicker: "Home, sorted",
    title: "The shopping list and the chores, finally in one place.",
    body: "One shared list everyone can tick off from the shop, chores with an owner and a due date, and notes for the door code and everything else.",
    points: ["Tick items off in the shop, everyone sees it", "Every chore has a name on it, so nobody has to nag", "Notes for Wi-Fi codes, plans and lists"],
    screen: "home", alt: "WeCanWhen Home space with the shared shopping list",
  },
  {
    id: "split", icon: "coins", tone: "soft-sky", kicker: "Split costs fairly",
    title: "Split the bill. Keep the friends.",
    body: "Log who paid for what. Splits always add up to the cent, and WeCanWhen works out the fewest payments to settle everyone up.",
    points: ["Equal or custom splits that never lose a cent", "The fewest transfers to settle the whole group", "Works for rent, trips and birthday presents alike"],
    screen: "split", alt: "WeCanWhen expenses: balances showing who gets back and who owes",
  },
];

export function FeatureShowcase() {
  return (
    <div className="lp-show">
      {rows.map(({ id, icon, tone, kicker, title, body, points, screen, alt }, i) => (
        <article key={id} id={id} className={`lp-show-row ${i % 2 ? "is-flip" : ""}`}>
          <div className="lp-show-copy">
            <p className="lp-show-kicker"><span className={`lp-show-icon ${tone}`}><Icon name={icon} size={18} /></span>{kicker}</p>
            <h3>{title}</h3>
            <p className="lp-show-body">{body}</p>
            <ul className="lp-show-points">
              {points.map((p) => <li key={p}><Icon name="check" size={14} strokeWidth={2.5} />{p}</li>)}
            </ul>
          </div>
          <div className={`lp-show-art ${tone}`}><AppScreen name={screen} alt={alt} /></div>
        </article>
      ))}
    </div>
  );
}
