import Link from "next/link";
import type { Metadata } from "next";
import { BRAND } from "@/lib/brand";
import { OpenAppLink } from "@/components/landing/OpenAppLink";
import { OverlapDemo } from "@/components/landing/OverlapDemo";
import { PhoneMock } from "@/components/landing/PhoneMock";
import { StandaloneRedirect } from "@/components/landing/StandaloneRedirect";
import "./landing.css";

export const metadata: Metadata = {
  title: `${BRAND.name} · Make time for your people`,
  description: "Find the hours you’re all actually free, across shifts, kids and friends, and turn them into plans. Private, free, no app store needed.",
  openGraph: {
    title: `${BRAND.name} · Make time for your people`,
    description: "Finally out of the group chat. Find shared free time and make plans with the people who matter.",
    images: [{ url: "/icons/icon-512.png", width: 512, height: 512 }],
  },
};

const features = [
  { emoji: "✓", tone: "bg-shared", title: "Find time", body: "Everyone shares only “free” or “busy”. We show the hours you overlap, including night shifts and rotas." },
  { emoji: "🗳", tone: "bg-social", title: "Polls that end", body: "Pick a few good times and let people vote. Confirm the winner and it lands in the calendar." },
  { emoji: "🛒", tone: "bg-peri", title: "Home, sorted", body: "A shared shopping list, chores with owners and due dates, and notes for everything else." },
  { emoji: "💶", tone: "bg-travel", title: "Split costs fairly", body: "Log who paid. Splits add up to the cent, and we suggest the fewest payments to settle up." },
  { emoji: "📅", tone: "bg-peri", title: "One calendar", body: "See every space in one view, each labelled, or focus on just one." },
  { emoji: "🔒", tone: "bg-shared", title: "Private by design", body: "No feed, no ads, no contact scraping. Each space is its own private room." },
];

const faqs = [
  { q: "Is it really free?", a: "Yes. Everything in the app today is free: shared spaces, Find time, polls, shopping, tasks and cost splitting. A Pro upgrade for power features may come later. It will be priced per space, never per person, and the basics will stay free." },
  { q: "Do I need to download it from an app store?", a: "No. WeCanWhen runs in your browser. Add it to your home screen in two taps and it opens full screen, like any other app, even offline." },
  { q: "Where is my data stored?", a: "In this early version, everything stays on your device. Nothing is uploaded and there’s no account. You can export a backup any time. Syncing between people’s phones is next on our list." },
  { q: "What do other people see about my schedule?", a: "Only “free” or “busy” for the times you choose to share. Never what you’re doing. And if you haven’t shared a time, it shows as unknown. It is never treated as free." },
  { q: "Who is it for?", a: "Couples with mismatched shifts, busy households, and friend groups tired of “we should catch up sometime”." },
];

export default function Landing() {
  return (
    <div className="lp">
      <StandaloneRedirect />
      <header className="lp-top">
        <Link href="/" className="lp-logo" aria-label={`${BRAND.name} home`}>
          <img src="/icons/icon.svg" alt="" width={36} height={36} />
          <span>{BRAND.wordmark}</span>
        </Link>
        <nav className="lp-top-nav" aria-label="Page">
          <a href="#how">How it works</a>
          <a href="#features">Features</a>
          <a href="#faq">FAQ</a>
        </nav>
        <Link href="/app" className="lp-btn lp-btn-sm">Open app</Link>
      </header>

      <main>
        <section className="lp-hero">
          <div className="lp-hero-copy">
            <p className="lp-pill"><span className="lp-dot" /> Finally out of the group chat</p>
            <h1>
              Make time for <span className="lp-hl">your people.</span>
            </h1>
            <p className="lp-lead">
              WeCanWhen finds the hours you’re <em>all</em> actually free, across night shifts, school runs and busy friends, then turns them into real plans.
            </p>
            <div className="lp-cta-row">
              <OpenAppLink className="lp-btn lp-btn-lg" />
              <a href="#try" className="lp-btn lp-btn-ghost lp-btn-lg">Try the demo</a>
            </div>
            <ul className="lp-trust">
              <li>No sign-up</li>
              <li>No ads, ever</li>
              <li>Works offline</li>
              <li>No app store needed</li>
            </ul>
          </div>
          <div className="lp-hero-art">
            <div className="lp-blob lp-blob-1" />
            <div className="lp-blob lp-blob-2" />
            <PhoneMock />
            <div className="lp-float lp-float-1"><b>Sat 19:00</b> confirmed 🎉</div>
            <div className="lp-float lp-float-2">Jamie: night shift → free from 14:00</div>
          </div>
        </section>

        <section className="lp-strip" aria-label="Moments">
          <div className="lp-strip-track">
            {[0, 1].map((k) => (
              <div key={k} className="lp-strip-set" aria-hidden={k === 1}>
                <span>“We can when?” Saturday. Finally.</span><i>✦</i>
                <span>The group chat said “sometime.” We found a date.</span><i>✦</i>
                <span>Same day off. Actual plans.</span><i>✦</i>
                <span>Home, friends, weekends. One place.</span><i>✦</i>
              </div>
            ))}
          </div>
        </section>

        <section id="try" className="lp-section lp-try">
          <div className="lp-section-head">
            <p className="lp-kicker">Try it right here</p>
            <h2>Tap the days. Watch the overlap appear.</h2>
            <p>Each square cycles through free, busy and “?”. WeCanWhen only marks a day ✓ when you’re both really free.</p>
          </div>
          <OverlapDemo />
        </section>

        <section id="how" className="lp-section">
          <div className="lp-section-head">
            <p className="lp-kicker">How it works</p>
            <h2>From “sometime” to Saturday in three taps</h2>
          </div>
          <ol className="lp-steps">
            <li>
              <span className="lp-step-n bg-peri">1</span>
              <h3>Share when you’re free</h3>
              <p>Tap a day: “free evening”, “night shift”, or exact hours. Only free/busy is shared, never details.</p>
            </li>
            <li>
              <span className="lp-step-n bg-shared">2</span>
              <h3>See the overlap</h3>
              <p>WeCanWhen lines everyone up and highlights the windows you all share, longest first.</p>
            </li>
            <li>
              <span className="lp-step-n bg-social">3</span>
              <h3>Make it happen</h3>
              <p>Plan it in one tap, or put a few options to a vote. The winner goes straight into the calendar.</p>
            </li>
          </ol>
        </section>

        <section id="features" className="lp-section">
          <div className="lp-section-head">
            <p className="lp-kicker">Everything in one calm place</p>
            <h2>For the life you share, not the feed you scroll</h2>
          </div>
          <div className="lp-features">
            {features.map((f) => (
              <article key={f.title} className="lp-feature">
                <span className={`lp-feature-icon ${f.tone}`} aria-hidden>{f.emoji}</span>
                <h3>{f.title}</h3>
                <p>{f.body}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="lp-section lp-for">
          <article className="lp-for-card bg-shared">
            <h3>Couples on different shifts</h3>
            <p>Nurse nights against office days? See the overlap at a glance, and stop missing each other.</p>
          </article>
          <article className="lp-for-card bg-peri">
            <h3>Households</h3>
            <p>One shopping list, chores that don’t fall through the cracks, and notes for the Wi-Fi password.</p>
          </article>
          <article className="lp-for-card bg-social">
            <h3>Friend groups</h3>
            <p>Poll the date, lock it in, split the bill. No more 140-message threads.</p>
          </article>
        </section>

        <section className="lp-section lp-privacy">
          <div>
            <p className="lp-kicker lp-kicker-light">Private by default</p>
            <h2>Your life isn’t content.</h2>
            <p>WeCanWhen is a set of private rooms for the people you choose. It’s not a social network.</p>
          </div>
          <ul className="lp-checks">
            <li>Only “free” or “busy” is shared, never event details</li>
            <li>Unknown is never treated as free</li>
            <li>No ads, no tracking, no contact scraping</li>
            <li>Your data stays on your device, and you can export or delete it any time</li>
          </ul>
        </section>

        <section className="lp-section">
          <div className="lp-section-head">
            <p className="lp-kicker">Simple pricing</p>
            <h2>Free for the things that matter</h2>
          </div>
          <div className="lp-pricing">
            <article className="lp-plan lp-plan-main">
              <h3>Free</h3>
              <p className="lp-price">€0</p>
              <ul>
                <li>Your personal space and 2 shared spaces</li>
                <li>Up to 8 people per space</li>
                <li>Find time, polls and calendar</li>
                <li>Shopping, tasks and notes</li>
                <li>Cost splitting and settle-up</li>
              </ul>
              <OpenAppLink className="lp-btn" fresh="Start free" />
            </article>
            <article className="lp-plan">
              <h3>Pro <span className="lp-soon">Coming later</span></h3>
              <p className="lp-price">€4.99<small>/month per space</small></p>
              <ul>
                <li>Pay for one space, and everyone in it benefits</li>
                <li>Advanced shift patterns</li>
                <li>Meal plans and pantry</li>
                <li>Up to 25 people</li>
              </ul>
              <p className="lp-muted">Not on sale yet. Planned pricing, subject to change.</p>
            </article>
          </div>
        </section>

        <section className="lp-section lp-install">
          <div>
            <p className="lp-kicker">No app store needed</p>
            <h2>On your home screen in two taps</h2>
            <p>It opens straight into your planner, full screen, and works without a connection.</p>
          </div>
          <div className="lp-install-grid">
            <div className="lp-install-card">
              <h3>iPhone</h3>
              <ol><li>Open in Safari</li><li>Tap <b>Share</b></li><li><b>Add to Home Screen</b></li></ol>
            </div>
            <div className="lp-install-card">
              <h3>Android</h3>
              <ol><li>Open in Chrome</li><li>Tap <b>⋮</b> menu</li><li><b>Install app</b></li></ol>
            </div>
          </div>
        </section>

        <section id="faq" className="lp-section lp-faq">
          <div className="lp-section-head"><h2>Questions</h2></div>
          {faqs.map((f) => (
            <details key={f.q}>
              <summary>{f.q}</summary>
              <p>{f.a}</p>
            </details>
          ))}
        </section>

        <section className="lp-final">
          <img src="/icons/icon.svg" alt="" width={64} height={64} />
          <h2>Who are you making time for this week?</h2>
          <OpenAppLink className="lp-btn lp-btn-lg lp-btn-light" />
        </section>
      </main>

      <footer className="lp-foot">
        <span>{BRAND.wordmark}</span>
        <span>Make time for your people.</span>
        <span className="lp-muted">Early preview · © {BRAND.name}</span>
      </footer>
    </div>
  );
}
