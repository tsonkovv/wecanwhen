import { AppScreen, type ScreenName } from "./AppScreen";
import { m, siteT, type SiteLang } from "@/lib/site";

/*
 * Feature showcase: each key feature gets a benefit headline, proof points and
 * the real screen, captured from the app's fictional demo data
 * (scripts/landing-screens.mjs). No client JS.
 */

const rows: { id: string; tone: string; kicker: string; title: string; body: string; points: string[]; screen: ScreenName; alt: string }[] = [
  {
    id: "find-time", tone: "soft-lilac", kicker: m("Find time"),
    title: m("See when everyone is actually free. Even on nights."),
    body: m("Everyone marks free or busy, and WeCanWhen lines it all up and shows the windows you share, longest first."),
    points: [m("Night shifts and rotas that run past midnight just work"), m("One tap presets: free evening, night shift, exact hours"), m("Only free or busy is shared, never what you’re doing")],
    screen: "find-time", alt: m("WeCanWhen Find time: a week grid for you and Jamie with the days you are both free ticked"),
  },
  {
    id: "shifts", tone: "soft-sky", kicker: m("Paint your days"),
    title: m("A month of shifts in a minute."),
    body: m("Pick a button and tap or drag across the days. Early, late, night or off, and the gym or a class too: Find time sees it straight away, and a rota repeats with one tap."),
    points: [m("Drag across a week to paint it"), m("Several things on one day each fill their own hours"), m("Nights run into the next morning, clocks changing included"), m("Repeat a rota for the next 4, 8 or 12 weeks")],
    screen: "paint", alt: m("WeCanWhen Paint shifts: a month painted with early, late, night and off days"),
  },
  {
    id: "polls", tone: "soft-coral", kicker: m("Polls that end"),
    title: m("Put it to a vote. Get a date, not a debate."),
    body: m("Suggest a few good times, let people vote, and set when the poll closes. Confirm the winner and it lands in everyone’s calendar."),
    points: [m("A closing date so the poll can’t drag on"), m("Live counts show what’s leading"), m("Confirmed plans go straight into the shared calendar")],
    screen: "poll", alt: m("WeCanWhen poll “Weekend dinner?” with Sunday 19:00 leading on 4 votes"),
  },
  {
    id: "groceries", tone: "soft-lime", kicker: m("Grocery list"),
    title: m("One grocery list. Whoever’s at the shop ticks it off."),
    body: m("Type “2 milk, bread, eggs” and it becomes three items with amounts. Everyone in the space sees the same list, so nobody buys the milk twice."),
    points: [m("Add several items in one go, with amounts"), m("Tick off in the shop, everyone sees it"), m("One list per space: home, flat, trip")],
    screen: "home", alt: m("WeCanWhen grocery list in the Home space: oat milk ×2, bread, tomatoes, coffee beans"),
  },
  {
    id: "chores", tone: "soft-lilac", kicker: m("Chores that rotate"),
    title: m("Every chore has a name and a day. Nobody has to nag."),
    body: m("Give each job an owner and a due date, or let it repeat and take turns. When it’s done, the next one moves to the next person."),
    points: [m("Repeats daily, weekly or monthly"), m("Takes turns between people"), m("Today’s jobs show on everyone’s home screen")],
    screen: "chores", alt: m("WeCanWhen tasks: clean kitchen today, take the bins out weekly in turns, return parcel"),
  },
  {
    id: "split", tone: "soft-sky", kicker: m("Split costs fairly"),
    title: m("Split the bill. Keep the friends."),
    body: m("Log who paid for what. Splits always add up to the cent, and WeCanWhen works out the fewest payments to settle everyone up."),
    points: [m("Equal splits, custom splits, or by what each person had"), m("Ordered pizza? Delivery is shared, the rest goes by plate"), m("The fewest transfers to settle the whole group, with a nudge to pay back")],
    screen: "split", alt: m("WeCanWhen expenses: balances showing who gets back and who owes"),
  },
  {
    id: "budget", tone: "soft-lime", kicker: m("Monthly budget · Pro"),
    title: m("One budget for the month. One number for today."),
    body: m("Set what the home can spend this month. WeCanWhen shows what is still free to spend a day, who paid what against their fair share, and which lines are running over."),
    points: [m("What you can still spend a day, rent and bills aside"), m("Lines like groceries and eating out, each with its own meter"), m("Updates the moment a cost lands on the other phone")],
    screen: "budget", alt: m("WeCanWhen monthly budget for Home: €23 a day for the 16 days left, who paid what, and lines for rent, bills, groceries and eating out"),
  },
];

export function FeatureShowcase({ lang = "en" }: { lang?: SiteLang }) {
  const t = siteT(lang);
  return (
    <div className="lp-show">
      {rows.map(({ id, tone, kicker, title, body, points, screen, alt }, i) => (
        <article key={id} id={id} className={`lp-show-row ${i % 2 ? "is-flip" : ""}`}>
          <div className="lp-show-copy">
            <p className="lp-show-kicker">{t(kicker)}</p>
            <h3>{t(title)}</h3>
            <p className="lp-show-body">{t(body)}</p>
            <ul className="lp-show-points">
              {points.map((p) => <li key={p}>{t(p)}</li>)}
            </ul>
          </div>
          <div className={`lp-show-art ${tone}`}><AppScreen name={screen} alt={t(alt)} /></div>
        </article>
      ))}
    </div>
  );
}
