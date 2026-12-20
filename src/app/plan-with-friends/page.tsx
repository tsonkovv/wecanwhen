import Link from "next/link";
import { BRAND } from "@/lib/brand";
import { intentMeta } from "@/lib/intentPages";
import { LegalPage } from "@/components/landing/LegalPage";
import { PageView } from "@/components/growth/PageView";

// WCW-080: search intent page for "find a time with friends" / group scheduling. indexed since 2026-12-16 (WCW-D78 approved).
export const metadata = intentMeta(
  "/plan-with-friends",
  "Find a day the whole group can make",
  `Send one link, everyone taps when they’re free, and ${BRAND.name} shows the overlap. No app or account needed to answer.`,
);

export default function PlanWithFriends() {
  return (
    <LegalPage title="Find a day the whole group can actually make.">
      <PageView step="page_groups" />
      <p className="lp-lead">
        “When are you all free?” is the message that kills most plans. Twelve replies later, someone’s away that week
        and nobody booked anything. Here’s the shorter way.
      </p>
      <div className="lp-cta-row">
        <Link href="/t" className="lp-btn">Make a free-time link</Link>
        <Link href="/app?for=friends" className="lp-btn lp-btn-ghost">Plan with your group</Link>
      </div>

      <h2>One link instead of a long thread</h2>
      <p>Tap the parts of the week you’re free and send the link to the chat. Each friend opens it, taps their free times and sees straight away where you overlap. Nobody installs anything or makes an account to answer.</p>

      <h2>Then turn it into a plan</h2>
      <p>Pick the slot, call it a plan, and everyone says Going, Maybe or Can’t. If there are a few good options, put them in a poll with a closing date: when it closes, the app points at the winner and you confirm it in one tap.</p>

      <h2>Send the plan where people already are</h2>
      <p>A confirmed plan becomes a small card with the title, the day and who’s in, ready to drop into WhatsApp, Messenger or iMessage, so the group chat gets the answer instead of more questions.</p>

      <h2>Costs that follow who went</h2>
      <p>Booked a table or a cabin? Add the cost and it splits between the people who said Going, so nobody does maths afterwards.</p>

      <h2>What it costs</h2>
      <p>The link, plans, polls and cost splitting are free. No ads. Bigger groups and extras come with Pro, and every shared group can try Pro free for 7 days without a card.</p>
      <div className="lp-cta-row">
        <Link href="/t" className="lp-btn">Find our free time</Link>
      </div>
    </LegalPage>
  );
}
