import type { Metadata } from "next";
import { BRAND, feedbackHref } from "@/lib/brand";
import { LegalPage } from "@/components/landing/LegalPage";

// DRAFT (WCW-028): placeholder text for founder and legal review. Items in [brackets] need the founder.
// Kept out of search engines until approved.
export const metadata: Metadata = {
  title: "Privacy policy",
  description: `How ${BRAND.name} handles your data.`,
  robots: { index: false, follow: true },
};

export default function Privacy() {
  const mail = <a href={`mailto:${BRAND.contactEmail}`}>{BRAND.contactEmail}</a>;
  return (
    <LegalPage title="Privacy policy" updated="14 December 2026">
      <p>
        {BRAND.name} is a private planner for the people you share life with. We collect as little as we can,
        we never sell your data, and we show no ads. This page explains what we keep, where, and why.
      </p>

      <h2>Who is responsible</h2>
      <p>
        The controller of your data is [legal name and registered address of the operating company, to be confirmed].
        For anything about privacy, write to {mail}.
      </p>

      <h2>Using {BRAND.name} without an account</h2>
      <p>
        Without an account, everything you add (spaces, plans, availability, lists, notes and costs) is saved only
        in your browser on your device. It is not sent to us. You can export a copy or delete it all from the You tab
        at any time. Clearing your browser data also deletes it.
      </p>

      <h2>When you sign in and sync</h2>
      <p>When you create an account or sign in, we store:</p>
      <ul>
        <li>your email address, to send you sign-in codes;</li>
        <li>the name you give and your currency choice, so people in your spaces know who you are;</li>
        <li>the spaces you sync and what you add to them, so the members of each space can see it;</li>
        <li>technical records needed to run the service securely, such as sign-in times.</li>
      </ul>
      <p>
        Only the members of a space can see what is in it. For calendars we share only “free” or “busy” with other
        members, never what you are doing. We do not read your contacts.
      </p>

      <h2>Paying for Pro</h2>
      <p>
        Pro is not on sale yet. When it is, payments will be handled by Stripe. We will receive whether a
        subscription is active, never your full card details.
      </p>

      <h2>Why we use your data (legal basis)</h2>
      <ul>
        <li>To provide the service you asked for: performance of our contract with you.</li>
        <li>To keep the service secure and fix problems: our legitimate interest.</li>
        <li>To meet tax and accounting rules for payments: legal obligation.</li>
      </ul>

      <h2>Where your data is stored and who helps us</h2>
      <ul>
        <li>Supabase: database and sign-in, hosted in the EU (Frankfurt, Germany).</li>
        <li>Hostinger: hosts this website. Its servers may keep standard access logs, such as IP addresses. [Confirm retention with Hostinger.]</li>
        <li>Stripe: payments, once Pro is on sale.</li>
        <li>[Email provider used to send sign-in codes, to be confirmed.]</li>
      </ul>
      <p>
        We use no analytics, advertising or tracking tools. Errors in the app are recorded only on your device, and
        nothing is sent unless you copy a report and send it to us yourself. On the Free Together page we count how
        often each step is used (for example “a link was made” or “a result was saved”), as one number per step per
        day. The count holds no names, free times, links, cookies or IDs, and is not linked to you or your device.
      </p>

      <h2>How long we keep it</h2>
      <p>
        We keep account data while you have an account. When you delete your account (You tab, Delete my account),
        your account and the spaces only you use are deleted straight away. Copies in our database provider’s backups
        expire within [7] days. Records we must keep by law, such as invoices, are kept as the law requires. In spaces shared with others, your past
        entries stay as “Former member”, without your name or account, so shared balances stay correct.
      </p>

      <h2>Your rights</h2>
      <p>
        You can ask to access, correct, export or delete your data, object to or restrict how we use it, and complain
        to your data protection authority. In the Czech Republic that is the Office for Personal Data Protection
        (ÚOOÚ). When signed in, you can download your account data or delete your account yourself on the You tab. For
        anything else, write to {mail}. We reply within one month.
      </p>

      <h2>Children</h2>
      <p>{BRAND.name} is not meant for children under [16] to sign up on their own.</p>

      <h2>Changes</h2>
      <p>If we change this policy in a way that matters, we will say so in the app before the change applies.</p>

      <p><a href={feedbackHref}>Send us feedback</a></p>
    </LegalPage>
  );
}
