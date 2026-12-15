import Link from "next/link";
import type { Metadata } from "next";
import { BRAND } from "@/lib/brand";
import { Icon, type IconName } from "@/components/Icon";
import { OpenAppLink } from "@/components/landing/OpenAppLink";
import { PersonaArt } from "@/components/landing/PersonaArt";
import { OverlapDemo } from "@/components/landing/OverlapDemo";
import { PhoneMock } from "@/components/landing/PhoneMock";
import { FeatureShowcase } from "@/components/landing/FeatureShowcase";
import { PricingPlans } from "@/components/landing/PricingPlans";
import { StandaloneRedirect } from "@/components/landing/StandaloneRedirect";
import { MobileMenu } from "@/components/landing/MobileMenu";
import { StickyCta } from "@/components/landing/StickyCta";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { PlanLoop } from "@/components/motion/PlanLoop";
import "./landing.css";
import "./motion.css";

export const metadata: Metadata = {
  title: `${BRAND.name} · ${BRAND.tagline}`,
  description: "A shared-life planner for couples, households, friends, families and trips. Find the time you’re all actually free and turn it into plans. Free, private, no app store needed.",
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    url: "/",
    siteName: BRAND.name,
    locale: "en_GB",
    title: `${BRAND.name} · ${BRAND.tagline}`,
    description: "Finally out of the group chat. Share schedules, plan together, split costs.",
    images: [{ url: "/og/landing.png", width: 1200, height: 630, alt: `${BRAND.name}: ${BRAND.tagline}` }],
  },
  twitter: { card: "summary_large_image", images: ["/og/landing.png"] },
};

/** Search engines: what the product is and that it's free (schema.org WebApplication). */
const structuredData = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: BRAND.name,
  url: new URL("/", process.env.NEXT_PUBLIC_SITE_URL ?? "https://wecanwhen.app").href,
  description: "A shared-life planner for couples, households, friends, families and trips: shared calendar, find a time everyone is free, polls, lists and cost splitting.",
  applicationCategory: "LifestyleApplication",
  operatingSystem: "Any (web app, installs to the home screen)",
  offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" },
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

const chat: { who: string; text: string; me?: boolean }[] = [
  { who: "Mia", text: "We need to catch up!! When are you all free?" },
  { who: "Alex", text: "Next week maybe? I’m on nights till Thursday" },
  { who: "Sam", text: "Weekend works. Wait, not Saturday" },
  { who: "You", text: "Sunday?", me: true },
  { who: "Mia", text: "Ahh Sunday’s my mum’s. Let’s just do sometime soon 😅" },
];
const extras: { icon: IconName; tone: string; title: string; body: string }[] = [
  { icon: "layers", tone: "soft-lilac", title: "Every circle, one calendar", body: "Partner, flatmates, the football lot: every space in one view, each labelled, or focus on just one." },
  { icon: "shield", tone: "soft-lime", title: "Private rooms, not a feed", body: "No ads, no feed, no contact scraping. Each space is its own private room." },
  { icon: "phone", tone: "soft-coral", title: "On your home screen in seconds", body: "No app store and no sign-up. Add it to your home screen and it works offline too." },
];

const people: { kind: "couples" | "households" | "friends" | "travel"; icon: IconName; title: string; body: string }[] = [
  { kind: "couples", icon: "heart", title: "Couples", body: "Opposite shifts? See the evenings you’re both actually off, and stop missing each other." },
  { kind: "households", icon: "home", title: "Households", body: "One shopping list, chores with a name and a due date, and nobody has to nag." },
  { kind: "friends", icon: "users", title: "Friends", body: "Put three dates to a vote. The poll closes, the winner is booked, the bill is split." },
  { kind: "travel", icon: "plane", title: "Travel groups", body: "Find the dates everyone can make, then split the cabin and the fuel to the cent. Itineraries soon." },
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
  { q: "Where is my data stored?", a: "Without an account, everything stays on your device and nothing is uploaded. You can export a backup any time. When accounts and sync between phones arrive, the spaces you choose to sync are stored in the EU (Frankfurt) and only the members of each space can see them. Our privacy policy has the details." },
  { q: "What do other people see about my schedule?", a: "Only “free” or “busy” for the times you choose to share. Never what you’re doing. And if you haven’t shared a time, it shows as unknown. It is never treated as free." },
  { q: "Who is it for?", a: "Couples with mismatched shifts, busy households, families, and friend groups tired of “we should catch up sometime”." },
];

export default function Landing() {
  return (
    <div className="lp">
      <StandaloneRedirect />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, "\\u003c") }} />
      <header className="lp-top">
        <Link href="/" className="lp-logo" aria-label={`${BRAND.name} home`}>
          <img src="/brand/mark.svg" alt="" width={44} height={37} />
          <span>{BRAND.wordmark}</span>
        </Link>
        <nav className="lp-top-nav" aria-label="Page">
          <a href="#features">Features</a>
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
              Stop asking “when are you free?” in the group chat. WeCanWhen lines up everyone’s free time, night shifts and rotas included, and turns it into a real plan in three taps. For couples, households, friends and trips.
            </p>
            <div className="lp-cta-row">
              <OpenAppLink className="lp-btn lp-btn-lg" />
              <a href="#try" className="lp-btn lp-btn-ghost lp-btn-lg">Try the demo</a>
            </div>
            <Link href="/t" className="lp-together">
              <span className="lp-feat-icon soft-lime"><Icon name="sparkles" size={18} /></span>
              <span><b>New: one link, no app.</b> Send it to your person and see when you’re both free this week.</span>
              <Icon name="arrowRight" size={18} />
            </Link>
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
          <div className="lp-hook">
            <div className="lp-hook-chat" aria-label="A typical group chat">
              <p className="lp-hook-top"><span className="lp-hook-avs" aria-hidden><i>M</i><i>A</i><i>S</i></span> Weekend plans <small>4 people</small></p>
              {chat.map((m, i) => (
                <p key={i} className={`lp-bubble ${m.me ? "is-me" : ""}`}>{!m.me && <b>{m.who}</b>}{m.text}</p>
              ))}
              <p className="lp-hook-count">… 47 messages later, nothing is booked.</p>
            </div>
            <div className="lp-hook-copy">
              <p className="lp-kicker lp-kicker-light">Sound familiar?</p>
              <h2>“Sometime soon” is not a plan.</h2>
              <p>Shifts, kids, flatmates and five different calendars. Finding one evening that works shouldn’t take a week of messages.</p>
              <p className="lp-hook-answer"><Icon name="sparkles" size={20} /> <span>WeCanWhen shows the answer on one screen: the hours you’re <em>all</em> free. Then one tap to book it, or a quick vote that actually ends.</span></p>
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
          <div className="lp-how-demo"><PlanLoop /></div>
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
            <p className="lp-kicker">Everything you share, in one calm place</p>
            <h2>Less “who’s doing what?”. More doing it together.</h2>
            <p>Calendar, votes, shopping, chores and money for the people you live and plan with. No more five apps and a group chat.</p>
          </div>
          <FeatureShowcase />
          <div className="lp-extras">
            {extras.map((f) => (
              <article key={f.title} className="lp-extra">
                <span className={`lp-feature-icon ${f.tone}`}><Icon name={f.icon} size={22} /></span>
                <div>
                  <h3>{f.title}</h3>
                  <p>{f.body}</p>
                </div>
              </article>
            ))}
          </div>
          <div className="lp-midcta">
            <p><b>Free, no sign-up, ready in 30 seconds.</b> Make a space, add your people, find your first free evening.</p>
            <OpenAppLink className="lp-btn lp-btn-lg" />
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
            <li>No account needed: without one, nothing leaves your device</li>
            <li>Export or delete your data any time</li>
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
      <SiteFooter />
    </div>
  );
}
