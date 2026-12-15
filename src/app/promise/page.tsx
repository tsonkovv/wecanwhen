import Link from "next/link";
import type { Metadata } from "next";
import { BRAND } from "@/lib/brand";
import { LegalPage } from "@/components/landing/LegalPage";

// WCW-051 / WCW-D61 (Proposed): the public trust promise. Rivals lose users by taking free
// basics away (metered entries, paywalled features, ads). Each line here is narrow enough to
// keep for years. DRAFT: needs the founder's approval and a legal check before it is linked
// from the site or used in posts; kept out of search until then.
export const metadata: Metadata = {
  title: "Our promise",
  description: `What ${BRAND.name} will never do: no ads, no taking free features away, no selling your data.`,
  alternates: { canonical: "/promise" },
  robots: { index: false, follow: true },
};

const promises: { title: string; body: string }[] = [
  { title: "No ads. Not for you, not for people you invite.", body: "We earn money from people who choose to pay, never from showing anyone ads." },
  { title: "We never take a free feature away or put a daily limit on it.", body: "If something is free when you start using it, it stays free. New paid extras may come; the free basics stay whole: shared calendar, Find time, polls, lists, tasks and cost splits." },
  { title: "If you pay, your price stays your price.", body: "As long as your subscription runs without a break, a price rise for new customers does not apply to you." },
  { title: "Notice and a free export before any change.", body: "Before any change to what is free or what you pay, you hear from us at least 30 days ahead, and you can download all your data for free at any time." },
  { title: "Guests never need an account.", body: "Anyone you send a Free Together link to can answer without an app, an account or an email address." },
  { title: "We never sell your data.", body: "Not to advertisers, not to data brokers, not to anyone. People in your space see only what you share with that space." },
];

export default function OurPromise() {
  return (
    <LegalPage title="Our promise" updated="15 December 2026" draft>
      <p>
        Planner apps keep doing the same thing: you build your family’s life into them, then the free version gets
        a daily limit, a paywall or ads. We think that’s the fastest way to lose trust, so here is what {BRAND.name}{" "}
        will never do. We keep this list short on purpose, so we can keep every word of it.
      </p>
      <ol className="lp-promise">
        {promises.map((p) => (
          <li key={p.title}>
            <h2>{p.title}</h2>
            <p>{p.body}</p>
          </li>
        ))}
      </ol>
      <h2>What this is not</h2>
      <p>
        It is not a promise that everything will always be free: we plan an optional paid plan for extras. It is not a
        lifetime deal. If {BRAND.name} ever had to close, you would get notice and a full export first.
      </p>
      <p>
        Questions: <a href={`mailto:${BRAND.contactEmail}`}>{BRAND.contactEmail}</a>. See also the{" "}
        <Link href="/privacy">privacy policy</Link>.
      </p>
    </LegalPage>
  );
}
