import Link from "next/link";
import { intentMeta } from "@/lib/intentPages";
import { LegalPage } from "@/components/landing/LegalPage";
import { SearchPageJsonLd } from "@/components/landing/JsonLd";
import { PollCard } from "@/components/landing/AppCards";
import { PageView } from "@/components/growth/PageView";

// WCW-080: search intent page for "find a time with friends" / group scheduling. indexed since 2026-12-16 (WCW-D78 approved).
export const metadata = intentMeta(
  "/plan-with-friends",
  "Find a date that works for the whole group",
  "Pass one link round up to 8 people. Each one taps when they’re free and sends it on, and you see which times work. No app or account needed to answer.",
);

export default function PlanWithFriends() {
  return (
    <LegalPage title="Find a day the whole group can actually make." intro={<>
        <PageView step="page_groups" />
        <SearchPageJsonLd path="/plan-with-friends" metadata={metadata} />
        <p className="lp-lead">
          “When are you all free?” is the message that kills most plans. Twelve replies later, someone’s away that week
          and nobody booked anything. Here’s the shorter way.
        </p>
        <div className="lp-cta-row">
          <Link href="/t" className="lp-btn">Make a free-time link</Link>
          <Link prefetch={false} href="/app?for=friends" className="lp-btn lp-btn-ghost">Plan with your group</Link>
        </div>
        <p className="lp-lead">
          <strong>No date yet?</strong> The link shows when everyone is free. <strong>A few dates to choose from?</strong>{" "}
          Start a poll with your group.
        </p>
        <div className="lp-intro-pic">
          <PollCard
            label="A poll in WeCanWhen: Weekend dinner? Saturday 19:00 leads with 4 votes, Sunday 19:00 has 2, Sunday 13:00 has 1. It closes on Friday."
            from="Thursday crew" title="Weekend dinner?" closes={{ label: "Closes", day: "Fri" }} most={5}
            votes={[{ when: "Sat 19:00", who: "Sam, Noor, Eli, Mira", n: 4 }, { when: "Sun 19:00", who: "Sam, Mira", n: 2 }, { when: "Sun 13:00", who: "Eli", n: 1 }]}
          />
        </div>
      </>}>
      <section>
        <h2>One link instead of a long thread</h2>
        <p>Tap the parts of the week you’re free and send the link to one friend. They tap theirs and pass it on to the next. Each of them sees where everyone so far overlaps, and the last link has the whole group in it. Nobody installs anything or makes an account to answer.</p>
      </section>
      <section>
        <h2>Then turn it into a plan</h2>
        <p>Pick the slot, call it a plan, and everyone says Going, Maybe or Can’t. If there are a few good options, let the group vote.</p>
      </section>
      <section>
        <h2>Link or poll: which one collects votes?</h2>
        <ul>
          <li><strong>The free-time link</strong> compares when people are free; it doesn’t take votes on dates. You can put a few ideas on it, like dinner or a film, and each person ticks the ones they’re up for.</li>
          <li><strong>A poll</strong> collects the votes. It lives in your group’s space and asks everyone which dates or places work for them. With a free account the poll gets its own link: friends open it, type their name and vote, with no app and no account. Give it a closing day, and after that the app shows which answer has the most votes. You confirm it, and a date goes straight into the calendar.</li>
        </ul>
      </section>
      <section>
        <h2>Send the plan where people already are</h2>
        <p>A confirmed plan becomes a small card with the title, the day and who’s in, ready to drop into WhatsApp, Messenger or iMessage, so the group chat gets the answer instead of more questions.</p>
      </section>
      <section>
        <h2>Costs that follow who went</h2>
        <p>Booked a table or a cabin? Add the cost and it splits between the people who said Going, so nobody does maths afterwards.</p>
      </section>
      <section>
        <h2>What it costs</h2>
        <p>The link, plans, polls and cost splitting are free. No ads. Bigger groups and extras come with Pro, and every shared group can try Pro free for 7 days without a card.</p>
        <div className="lp-cta-row">
          <Link href="/t" className="lp-btn">Find our free time</Link>
        </div>
      </section>
    </LegalPage>
  );
}
