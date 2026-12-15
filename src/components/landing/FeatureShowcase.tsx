import { AppScreen, type ScreenName } from "./AppScreen";

/*
 * Feature showcase: each key feature gets a benefit headline, proof points and
 * the real screen, captured from the app's fictional demo data
 * (scripts/landing-screens.mjs). No client JS.
 */

const rows: { id: string; tone: string; kicker: string; title: string; body: string; points: string[]; screen: ScreenName; alt: string }[] = [
  {
    id: "find-time", tone: "soft-lilac", kicker: "Find time",
    title: "See when everyone is actually free. Even on nights.",
    body: "Everyone marks free or busy, and WeCanWhen lines it all up and shows the windows you share, longest first.",
    points: ["Night shifts and rotas that run past midnight just work", "One tap presets: free evening, night shift, exact hours", "Only free or busy is shared, never what you’re doing"],
    screen: "find-time", alt: "WeCanWhen Find time: a week grid for you and Jamie with the days you are both free ticked",
  },
  {
    id: "shifts", tone: "soft-sky", kicker: "Paint your shifts",
    title: "A month of shifts in a minute.",
    body: "Pick a shift button and tap or drag across the days. Early, late, night or off: Find time sees it straight away, and a rota repeats with one tap.",
    points: ["Drag across a week to paint it", "Nights run into the next morning, clocks changing included", "Repeat a rota for the next 4, 8 or 12 weeks"],
    screen: "paint", alt: "WeCanWhen Paint shifts: a month painted with early, late, night and off days",
  },
  {
    id: "polls", tone: "soft-coral", kicker: "Polls that end",
    title: "Put it to a vote. Get a date, not a debate.",
    body: "Suggest a few good times, let people vote, and set when the poll closes. Confirm the winner and it lands in everyone’s calendar.",
    points: ["A closing date so the poll can’t drag on", "Live counts show what’s leading", "Confirmed plans go straight into the shared calendar"],
    screen: "poll", alt: "WeCanWhen poll “Weekend dinner?” with Sunday 19:00 leading on 4 votes",
  },
  {
    id: "groceries", tone: "soft-lime", kicker: "Grocery list",
    title: "One grocery list. Whoever’s at the shop ticks it off.",
    body: "Type “2 milk, bread, eggs” and it becomes three items with amounts. Everyone in the space sees the same list, so nobody buys the milk twice.",
    points: ["Add several items in one go, with amounts", "Tick off in the shop, everyone sees it", "One list per space: home, flat, trip"],
    screen: "home", alt: "WeCanWhen grocery list in the Home space: oat milk ×2, bread, tomatoes, coffee beans",
  },
  {
    id: "chores", tone: "soft-lilac", kicker: "Chores that rotate",
    title: "Every chore has a name and a day. Nobody has to nag.",
    body: "Give each job an owner and a due date, or let it repeat and take turns. When it’s done, the next one moves to the next person.",
    points: ["Repeats daily, weekly or monthly", "Takes turns between people", "Today’s jobs show on everyone’s home screen"],
    screen: "chores", alt: "WeCanWhen tasks: clean kitchen today, take the bins out weekly in turns, return parcel",
  },
  {
    id: "split", tone: "soft-sky", kicker: "Split costs fairly",
    title: "Split the bill. Keep the friends.",
    body: "Log who paid for what. Splits always add up to the cent, and WeCanWhen works out the fewest payments to settle everyone up.",
    points: ["Equal or custom splits that never lose a cent", "The fewest transfers to settle the whole group", "Works for rent, trips and birthday presents alike"],
    screen: "split", alt: "WeCanWhen expenses: balances showing who gets back and who owes",
  },
];

export function FeatureShowcase() {
  return (
    <div className="lp-show">
      {rows.map(({ id, tone, kicker, title, body, points, screen, alt }, i) => (
        <article key={id} id={id} className={`lp-show-row ${i % 2 ? "is-flip" : ""}`}>
          <div className="lp-show-copy">
            <p className="lp-show-kicker">{kicker}</p>
            <h3>{title}</h3>
            <p className="lp-show-body">{body}</p>
            <ul className="lp-show-points">
              {points.map((p) => <li key={p}>{p}</li>)}
            </ul>
          </div>
          <div className={`lp-show-art ${tone}`}><AppScreen name={screen} alt={alt} /></div>
        </article>
      ))}
    </div>
  );
}
