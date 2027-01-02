import Link from "next/link";
import type { Metadata } from "next";
import { BRAND } from "@/lib/brand";
import { LegalPage } from "@/components/landing/LegalPage";
import { SearchPageJsonLd } from "@/components/landing/JsonLd";
import { RotaOverlap } from "@/components/landing/RotaOverlap";
import { CountView } from "@/components/landing/CountView";
import { ROTATIONS } from "@/lib/domain/rotation";
import { WEEK_PICTURE } from "@/lib/domain/weekPictureFlag";
import { mdPath } from "@/lib/site/infoPages";

// WCW-050 / WCW-D63: landing page for shift-worker couples. Indexed and linked from the
// footer since the new-user review (2026-12-16, Plamen: fix the search pages); the
// counter only adds 1 to "shifts_viewed" and, from /t?from=shifts, "shifts_link_made".
export const metadata: Metadata = {
  title: "Opposite shifts? Find the hours you’re both off",
  description: `Pick your rota once and ${BRAND.name} fills weeks of free and busy for you. Nights over midnight handled. Your partner answers from one link, no app.`,
  alternates: { canonical: "/shifts", types: { "text/markdown": mdPath("/shifts") } },
  robots: { index: true, follow: true },
};

export default function Shifts() {
  return (
    <LegalPage title="Opposite shifts? Find the hours you’re both off." draft={false} intro={<>
        <CountView step="shifts_viewed" />
        <SearchPageJsonLd path="/shifts" metadata={metadata} />
        <p className="lp-lead">
          Nurses, chefs, firefighters, warehouse and factory crews: when your rota and theirs never line up, “when are
          we both free?” takes a week of messages. {BRAND.name} does it in a minute.
        </p>
        <div className="lp-cta-row">
          <Link prefetch={false} href="/app/find-time" className="lp-btn">Add my rota</Link>
          <Link href="/t?from=shifts" className="lp-btn lp-btn-ghost">Send them a 30-second link</Link>
        </div>
        <div className="lp-intro-pic">
          <RotaOverlap />
        </div>
      </>}>
      <section>
        <h2>Pick your rota once</h2>
        <p>Choose your pattern and the first day of your cycle. We fill the next four weeks of busy shifts and free days for you. Days you already filled in are left alone, and one tap undoes it.</p>
        <ul>
          {ROTATIONS.map((r) => <li key={r.id}><strong>{r.label}</strong>: {r.hint}.</li>)}
        </ul>
      </section>
      <section>
        <h2>Nights that cross midnight, done right</h2>
        <p>A 19:00 to 07:00 night counts as busy into the next morning, including the nights the clocks change.</p>
      </section>
      <section>
        <h2>They don’t need the app</h2>
        <p>Send your partner one link. They tap when they’re free, no app and no sign-up, and send it back. Then you both see the overlap.</p>
      </section>
      <section>
        <h2>Only free or busy is shared</h2>
        <p>Your rota pattern isn’t saved anywhere: it only fills in your week. People in your space see free or busy, never where you work or {WEEK_PICTURE ? "what you call the shift" : "what the shift is"}. Importing your work calendar reads only the times, never the titles.</p>
      </section>
      <section>
        <h2>Free</h2>
        <p>Rota templates, Find time and the link are free. No ads, ever.</p>
        <div className="lp-cta-row">
          <Link prefetch={false} href="/app/find-time" className="lp-btn">Try it with your rota</Link>
        </div>
      </section>
    </LegalPage>
  );
}
