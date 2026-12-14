import Link from "next/link";
import type { Metadata } from "next";
import { BRAND } from "@/lib/brand";
import { Icon, type IconName } from "@/components/Icon";
import { OpenAppLink } from "@/components/landing/OpenAppLink";
import { PersonaArt } from "@/components/landing/PersonaArt";
import { OverlapDemo } from "@/components/landing/OverlapDemo";
import { PhoneMock } from "@/components/landing/PhoneMock";
import { PricingPlans } from "@/components/landing/PricingPlans";
import { StandaloneRedirect } from "@/components/landing/StandaloneRedirect";
import { MobileMenu } from "@/components/landing/MobileMenu";
import { StickyCta } from "@/components/landing/StickyCta";
import "./landing.css";

export const metadata: Metadata = {
  title: `${BRAND.name} · ${BRAND.tagline}`,
  description: "A shared-life planner for couples, households, friends, families and trips. Find the time you’re all actually free and turn it into plans. Free, private, no app store needed.",
  openGraph: {
    title: `${BRAND.name} · ${BRAND.tagline}`,
    description: "Finally out of the group chat. Share schedules, plan together, split costs.",
    images: [{ url: "/brand/icon-1024.png", width: 1024, height: 1024 }],
  },
};

/*
 * Hero photo: drop public/images/hero.jpg (licensed, landscape, at least 1600 px wide)
 * and it appears behind the phone; until then a soft brand glow is shown.
 */

const heroFeatures: { icon: IconName; tone: string; label: string; soon?: boolean }[] = [
  { icon: "calendar", tone: "soft-lilac", label: "Share schedules" },
  { icon: "checkCircle", tone: "soft-lime", label: "Plan together" },
  { icon: "users", tone: "soft-coral", label: "Coordinate with anyone" },
  { icon: "wallet", tone: "soft-sky", label: "Track expenses" },
  { icon: "plane", tone: "soft-sky", label: "Organize trips", soon: true },
  { icon: "utensils", tone: "soft-lime", label: "Plan meals", soon: true },
];

const why: { icon: IconName; title: string; body: string; tone: string }[] = [
  { icon: "bolt", title: "Transparency", body: "See everyone’s time, plans and responsibilities, without anyone sharing more than free or busy.", tone: "lp-why-lilac" },
  { icon: "heart", title: "Connection", body: "Turn “we should catch up sometime” into real moments together.", tone: "lp-why-coral" },
  { icon: "sparkles", title: "Flexibility", body: "Works for couples, households, friends, families and any group you make.", tone: "lp-why-lime" },
];

const features: { icon: IconName; tone: string; title: string; body: string }[] = [
  { icon: "calendarCheck", tone: "soft-lime", title: "Find time", body: "Everyone shares only “free” or “busy”. We show the hours you overlap, including night shifts and rotas." },
  { icon: "poll", tone: "soft-coral", title: "Polls that end", body: "Pick a few good times and let people vote. Confirm the winner and it lands in the calendar." },
  { icon: "cart", tone: "soft-lilac", title: "Home, sorted", body: "A shared shopping list, chores with owners and due dates, and notes for everything else." },
  { icon: "coins", tone: "soft-sky", title: "Split costs fairly", body: "Log who paid. Splits add up to the cent, and we suggest the fewest payments to settle up." },
  { icon: "layers", tone: "soft-lilac", title: "One calendar", body: "See every space in one view, each labelled, or focus on just one." },
  { icon: "shield", tone: "soft-lime", title: "Private by design", body: "No feed, no ads, no contact scraping. Each space is its own private room." },
];

const people: { kind: "couples" | "households" | "friends" | "travel"; icon: IconName; title: string; body: string }[] = [
  { kind: "couples", icon: "heart", title: "Couples", body: "Sync your lives and make time for each other, even on opposite shifts." },
  { kind: "households", icon: "home", title: "Households", body: "Share tasks, groceries and home plans without the nagging." },
  { kind: "friends", icon: "users", title: "Friends", body: "Plan hangouts and events, vote on dates and split costs easily." },
  { kind: "travel", icon: "plane", title: "Travel groups", body: "Find the dates that work and share the costs. Itineraries are coming soon." },
];

const roadmap = [
  { title: "Now", body: "Spaces, Find time, shared calendar, polls, shopping, tasks, notes and cost splitting, on your device.", done: true },
  { title: "Next", body: "Accounts and sync between phones, invite links, Czech language, guest voting without an app." },
  { title: "Then", body: "Pro: advanced shift patterns, meal planning and pantry, trip itineraries, detailed reports." },
  { title: "Later", body: "Calendar integrations, reminders and widgets. Native iOS and Android apps if you want them." },
];

const faqs = [
  { q: "Is it really free?", a: "Yes. Everything in the app today is free: shared spaces, Find time, polls, shopping, tasks and cost splitting. A Pro upgrade for power features may come later. It will be priced per space, never per person, and the basics will stay free." },
  { q: "Do I need to download it from an app store?", a: "No. WeCanWhen runs in your browser. Add it to your home screen in two taps and it opens full screen, like any other app, even offline." },
  { q: "Where is my data stored?", a: "In this early version, everything stays on your device. Nothing is uploaded and there’s no account. You can export a backup any time. Syncing between people’s phones is next on our list." },
  { q: "What do other people see about my schedule?", a: "Only “free” or “busy” for the times you choose to share. Never what you’re doing. And if you haven’t shared a time, it shows as unknown. It is never treated as free." },
  { q: "Who is it for?", a: "Couples with mismatched shifts, busy households, families, and friend groups tired of “we should catch up sometime”." },
];

export default function Landing() {
  return (
    <div className="lp">
      <StandaloneRedirect />
      <header className="lp-top">
        <Link href="/" className="lp-logo" aria-label={`${BRAND.name} home`}>
          <img src="/brand/mark.svg" alt="" width={44} height={37} />
          <span>{BRAND.wordmark}</span>
        </Link>
        <nav className="lp-top-nav" aria-label="Page">
          <a href="#why">Why</a>
          <a href="#how">How it works</a>
          <a href="#pricing">Pricing</a>
          <a href="#faq">FAQ</a>
        </nav>
        <Link href="/app" className="lp-btn lp-btn-sm">Open app</Link>
        <MobileMenu />
      </header>

      <main>
        <section className="lp-hero">
          <div className="lp-hero-copy">
            <p className="lp-pill"><span className="lp-dot" /> Finally out of the group chat</p>
            <h1>
              Find time. Make plans. <span className="lp-hl">Do life together.</span>
            </h1>
            <p className="lp-lead">
              A shared-life planning app for couples, households, friends, families and trips. WeCanWhen finds the hours you’re <em>all</em> actually free, then turns them into real plans.
            </p>
            <div className="lp-cta-row">
              <OpenAppLink className="lp-btn lp-btn-lg" />
              <a href="#try" className="lp-btn lp-btn-ghost lp-btn-lg">Try the demo</a>
            </div>
            <ul className="lp-feat-list">
              {heroFeatures.map((f) => (
                <li key={f.label}>
                  <span className={`lp-feat-icon ${f.tone}`}><Icon name={f.icon} size={18} /></span>
                  {f.label}
                  {f.soon && <span className="lp-soon-sm">Soon</span>}
                </li>
              ))}
            </ul>
          </div>
          <div className="lp-hero-art">
            <div className="lp-photo lp-photo-hero" style={{ backgroundImage: "url(/images/hero.jpg), var(--hero-glow)" }} />
            <PhoneMock />
            <div className="lp-float lp-float-1"><span className="lp-float-icon soft-lime"><Icon name="check" size={14} /></span><span><b>Sat 19:00</b> confirmed</span></div>
            <div className="lp-float lp-float-2"><span className="lp-float-icon soft-lilac"><Icon name="clock" size={14} /></span><span>Alex is free from 14:00</span></div>
          </div>
        </section>

        <ul className="lp-trust" aria-label="Promises">
          <li>No sign-up</li>
          <li>No ads, ever</li>
          <li>Works offline</li>
          <li>No app store needed</li>
          <li>Free forever plan</li>
        </ul>

        <section className="lp-strip" aria-label="Moments">
          <div className="lp-strip-track">
            {[0, 1].map((k) => (
              <div key={k} className="lp-strip-set" aria-hidden={k === 1}>
                <span>“We can when?” Saturday. Finally.</span><i aria-hidden><Icon name="sparkles" size={18} /></i>
                <span>The group chat said “sometime.” We found a date.</span><i aria-hidden><Icon name="sparkles" size={18} /></i>
                <span>Same day off. Actual plans.</span><i aria-hidden><Icon name="sparkles" size={18} /></i>
                <span>Home, friends, weekends. One place.</span><i aria-hidden><Icon name="sparkles" size={18} /></i>
              </div>
            ))}
          </div>
        </section>

        <section id="why" className="lp-section">
          <div className="lp-why">
            <h2>Why WeCanWhen?</h2>
            <div className="lp-why-grid">
              {why.map((w) => (
                <article key={w.title}>
                  <span className={`lp-why-icon ${w.tone}`}><Icon name={w.icon} size={24} /></span>
                  <div>
                    <h3>{w.title}</h3>
                    <p>{w.body}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="try" className="lp-section lp-try">
          <div className="lp-section-head">
            <p className="lp-kicker">Try it right here</p>
            <h2>Tap the days. Watch the overlap appear.</h2>
            <p>Each square cycles through free, busy and “?”. WeCanWhen only marks a day as shared when you’re both really free.</p>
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

        <section className="lp-section">
          <div className="lp-section-head">
            <p className="lp-kicker">For different people</p>
            <h2>One app for every “us”</h2>
          </div>
          <div className="lp-people">
            {people.map((p) => (
              <article key={p.title} className="lp-person">
                <PersonaArt kind={p.kind} />
                <div>
                  <h3><span className="lp-person-icon"><Icon name={p.icon} size={18} /></span>{p.title}</h3>
                  <p>{p.body}</p>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section id="features" className="lp-section">
          <div className="lp-section-head">
            <p className="lp-kicker">Everything in one calm place</p>
            <h2>For the life you share, not the feed you scroll</h2>
          </div>
          <div className="lp-features">
            {features.map((f) => (
              <article key={f.title} className="lp-feature">
                <span className={`lp-feature-icon ${f.tone}`}><Icon name={f.icon} size={24} /></span>
                <h3>{f.title}</h3>
                <p>{f.body}</p>
              </article>
            ))}
          </div>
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

        <section id="pricing" className="lp-section">
          <div className="lp-section-head">
            <p className="lp-kicker">Pricing</p>
            <h2>Free for the things that matter</h2>
          </div>
          <PricingPlans />
        </section>

        <section className="lp-section">
          <div className="lp-section-head">
            <p className="lp-kicker">What’s coming</p>
            <h2>Built in the open, step by step</h2>
          </div>
          <ol className="lp-roadmap">
            {roadmap.map((r) => (
              <li key={r.title} className={r.done ? "is-done" : undefined}>
                <span className="lp-road-dot" aria-hidden>{r.done && <Icon name="check" size={14} strokeWidth={2.5} />}</span>
                <div>
                  <h3>{r.title}</h3>
                  <p>{r.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="lp-section lp-install">
          <div>
            <p className="lp-kicker">No app store needed</p>
            <h2>On your home screen in two taps</h2>
            <p>It opens straight into your planner, full screen, and works without a connection.</p>
          </div>
          <div className="lp-install-grid">
            <div className="lp-install-card">
              <h3><Icon name="phone" size={18} /> iPhone</h3>
              <ol><li>Open in Safari</li><li>Tap <b>Share</b></li><li><b>Add to Home Screen</b></li></ol>
            </div>
            <div className="lp-install-card">
              <h3><Icon name="phone" size={18} /> Android</h3>
              <ol><li>Open in Chrome</li><li>Tap <b>⋮</b> menu</li><li><b>Install app</b></li></ol>
            </div>
          </div>
        </section>

        <section id="faq" className="lp-section lp-faq">
          <div className="lp-section-head"><h2>Questions</h2></div>
          {faqs.map((f) => (
            <details key={f.q} name="faq">
              <summary>{f.q}</summary>
              <p>{f.a}</p>
            </details>
          ))}
        </section>

        <section className="lp-final">
          <img src="/brand/icon.svg" alt="" width={72} height={72} />
          <h2>Who are you making time for this week?</h2>
          <OpenAppLink className="lp-btn lp-btn-lg lp-btn-light" />
        </section>
      </main>

      <StickyCta />
      <footer className="lp-foot">
        <span className="lp-foot-brand"><img src="/brand/mark.svg" alt="" width={28} height={23} /> {BRAND.wordmark}</span>
        <span>{BRAND.tagline}</span>
        <span className="lp-muted">Early preview · © {BRAND.name}</span>
      </footer>
    </div>
  );
}
