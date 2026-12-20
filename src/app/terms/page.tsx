import type { Metadata } from "next";
import Link from "next/link";
import { BRAND, feedbackHref } from "@/lib/brand";
import { fact, legalNoIndex } from "@/lib/legal";
import { LegalPage } from "@/components/landing/LegalPage";

// T-004 / T-015: EU consumer basics (Consumer Rights Directive, Digital Content Directive 2019/770).
// Founder facts live in src/lib/legal.ts; a missing one is left out cleanly. Template, not legal advice.
// Pro is on sale (WCW-124); withdrawal follows EU consumer law, lifetime refund per T-061, refund rules per WCW-183,
// Gift Pro per WCW-191 (D113).
export const metadata: Metadata = {
  title: "Terms of use",
  description: `The terms for using ${BRAND.name}.`,
  robots: { index: !legalNoIndex, follow: true },
};

export default function Terms() {
  const company = fact("companyName");
  const address = fact("address");
  const registration = fact("registration");
  const vat = fact("vat");
  const effective = fact("effectiveDate");
  const minimumAge = fact("minimumAge");
  const adr = fact("adrBody");
  const law = fact("governingLaw");
  const mail = <a href={`mailto:${BRAND.contactEmail}`}>{BRAND.contactEmail}</a>;
  return (
    <LegalPage title="Terms of use" updated="20 December 2026" draft={false}>
      <p>
        These terms are the agreement between you and {company ?? `the operator of ${BRAND.name}`}
        {address && `, ${address}`}
        {registration && `, registered under ${registration}`}
        {vat && `, VAT ${vat}`} (“we”, “us”), about using {BRAND.name}.
        {effective && ` They apply from ${effective}.`} By creating an account or using the app you accept them. Questions: {mail}.
      </p>
      <p>
        If you use {BRAND.name} as a consumer, you keep every right that the law of your country gives you. Nothing in
        these terms takes those rights away.
      </p>

      <h2>What {BRAND.name} is</h2>
      <p>
        A planner for couples, households, friends, families and trips: find free time, make plans, and keep shared
        lists and costs. You can use it without an account (data stays on your device) or with an account (data syncs
        between your devices and the members of your spaces). The Free plan costs nothing; Pro is a paid upgrade, described below.
      </p>

      <h2>Early preview</h2>
      <p>
        {BRAND.name} is new. Features may change, and things may break. Export a backup now and then on the You tab.
        Without an account your data lives only on your device, and we cannot recover it if the device or its browser
        data is lost.
      </p>

      <h2>Your account</h2>
      <ul>
        <li>
          {minimumAge
            ? `You must be at least ${minimumAge} to create an account.`
            : "You must be old enough to agree to online services on your own in your country (between 13 and 16 in the EU, depending on the country)."}
        </li>
        <li>Give an email address you control and keep access to it safe: it is how you sign in.</li>
        <li>Tell us at {mail} if you think someone else has used your account.</li>
      </ul>

      <h2>Your content</h2>
      <ul>
        <li>What you add stays yours.</li>
        <li>
          You allow us to store it, copy it between your devices and show it to the members of the spaces you share it
          with, only to run {BRAND.name}. This permission ends when you delete the content or your account, except
          for copies other members still need in shared spaces (shown as “Former member”) and backups until they
          expire.
        </li>
        <li>Share only what you have the right to share, and add other people’s names or details only with their agreement.</li>
      </ul>

      <h2>Shared spaces</h2>
      <p>
        Everyone in a space can see what is in it. The owner and admins manage the space, and you can leave any space at any time. Invite only
        people who want to be invited. A Free Together link shows the names and free times in it to anyone who has the
        link, so send it only to the people you mean.
      </p>

      <h2>Costs and balances</h2>
      <p>
        {BRAND.name} helps you write down who paid what and who owes whom. It does not move money, hold funds or
        give financial or tax advice. Check the figures before you settle up; payments between members are your own
        arrangement.
      </p>

      <h2>Fair use</h2>
      <p>
        Do not use {BRAND.name} to break the law, harass or harm people, share illegal content, send spam, or attack,
        scrape or overload the service. If you do, we may remove the content or suspend the account. We will tell you
        why and how to object, unless the law or safety prevents it. You can report content or abuse to {mail}, and a
        photo of the day with its Report button. Only share photos you have the right to share, and photos of other
        people only if they agree. Free
        plan limits are shown in the <Link href="/#pricing">pricing</Link> section.
      </p>

      <h2>Pro</h2>
      <p>
        Pro is paid per shared space, by the person who chooses to pay for it. Every shared space can try Pro free for 7
        days, without a card; when the trial ends, nothing is charged and the space goes back to Free. You buy Pro through
        Stripe, our payment provider. Before you pay, the checkout shows the final price including VAT, how often it
        renews and the currency.
      </p>
      <p>
        Monthly and yearly Pro renew automatically at the end of each period until you cancel. You can cancel at any time
        in Manage billing; Pro stays on until the end of the period you paid for and is not charged again. A founding
        yearly price stays the same for as long as the subscription runs without a break. If we change any other price,
        we will tell you at least 30 days before your next renewal, and you can cancel before it applies.
      </p>
      <p>
        If Pro ends, your data stays: nobody is removed and nothing is deleted, and you keep read, export and delete
        access. You just can&apos;t add new people while the space has more than Free allows.
      </p>

      <h2 id="lifetime">Founding lifetime</h2>
      <p>
        A one-time payment gives one shared group Pro for as long as we run {BRAND.name}, with no renewals. If we ever
        close the service, we will tell you at least 30 days before, and you can download your data. Lifetime covers the
        Pro features of that group as they are at the time and the ones we add to Pro later, within the same fair-use
        limits as every Pro group (for example, photo storage). It can&apos;t be moved to another group. If you ask within
        14 days of buying and haven&apos;t used the Pro features yet, we refund it in full.
      </p>

      <h2 id="gift">Gift Pro</h2>
      <p>
        You can buy Pro for someone else as a gift: a year of Pro, or the founding lifetime while founding places are
        open. You pay once through Stripe; nothing renews and nothing is charged later. After paying you get a gift code
        to send. For the purchase, the person who pays is our customer; the person who uses the code accepts these terms
        when they create an account.
      </p>
      <p>
        A code works once. The owner or an admin of a shared space uses it on a space that doesn&apos;t already have Pro;
        a personal space can&apos;t take a gift. Everyone in that space gets Pro. A year gift gives 365 days of Pro from the
        day the code is used; then the space goes back to Free and its data stays, as described under Pro. A lifetime gift
        works like the founding lifetime above and takes one of its places from the day it is paid. Once used, a gift
        can&apos;t be moved to another space or exchanged for money. An unused code doesn&apos;t expire while we run{" "}
        {BRAND.name}; if we close the service, we refund unused codes in full.
      </p>
      <p>
        Buying a gift doesn&apos;t add you to the space it is used on. You see whether and when your code was used, not
        the space or its content. The space sees that its Pro is a gift, not who paid for it or how much.
      </p>
      <p>
        Not used yet? Ask within 14 days and we refund it in full. Only the person who paid can ask, as described under
        Refunds. This is also the right of withdrawal: 14 days from the day you buy the gift. If the code was already used,
        for a year gift we may keep a proportionate amount for the days the space already had Pro; for a lifetime gift
        the founding lifetime rule applies. After the 14 days we don&apos;t refund a gift, used or not, except where the
        law or these terms say so. A refunded gift stops working at once: an unused code can&apos;t be used, and Pro from
        a used code ends that day, with the space&apos;s data kept.
      </p>
      <p>
        Keep the code private: anyone who has it can use it. If a code was used by someone you didn&apos;t send it to,
        write to {mail} and we will look into it. After too many wrong codes, trying is paused for an hour. We may
        cancel a gift that was paid for without the card holder&apos;s permission, whose payment was reversed, or that is
        sold on; a cancelled gift ends like a refunded one. This never limits your rights under consumer law.
      </p>

      <h2 id="withdrawal">Right of withdrawal</h2>
      <p>
        If you buy Pro as a consumer in the EU, you may withdraw from the purchase within 14 days of the day you buy it,
        without giving a reason. To withdraw, send us a clear statement, for example an email to {mail} or the EU model
        withdrawal form. It is enough to send it before the 14 days end. We will refund what you paid within 14 days of
        receiving it, to the same payment method, at no cost to you.
      </p>
      <p>
        Pro starts as soon as you pay, because you ask for that at checkout. If you then withdraw within the 14 days, we
        may keep a proportionate amount for the days you already had Pro. For the founding lifetime, the refund rule in
        the section above applies: in full if you ask within 14 days and haven&apos;t used the Pro features yet.
      </p>

      <h2 id="refunds">Refunds</h2>
      <p>
        After the 14 days for withdrawal, we don&apos;t refund renewal charges, in full or for the unused part of the
        period, except where the law or these terms say so (see the sections below). To avoid the next charge, cancel
        before the renewal date in Manage billing. A charge taken twice, by mistake or without your permission is always
        refunded in full.
      </p>
      <p>
        To ask for a refund, email {mail} with the email of your account and the date of the payment. We decide within 5
        business days. An approved refund goes back through Stripe to the payment method you used, within 14 days of our
        decision; your bank may take a few more days to show it. A withdrawal is always refunded within 14 days of
        receiving it, as described above.
      </p>
      <p>
        We may refuse a refund that the law or these terms don&apos;t require if someone repeatedly buys and asks for
        refunds. This never limits your rights under consumer law, including the right of withdrawal.
      </p>

      <h2>If something does not work</h2>
      <p>
        As a consumer in the EU, you have the legal right that {BRAND.name} works as described and as you can
        reasonably expect, including the updates needed to keep it that way. If it does not, tell us at {mail} and we
        will fix it within a reasonable time. If we cannot, and you paid, you may be entitled to a price reduction or a
        refund.
      </p>

      <h2>Availability and changes to the service</h2>
      <p>
        We work to keep {BRAND.name} running but cannot promise it will always be available or error-free. We may
        change or remove features. If a change takes away something you pay for, we will tell you in advance and you may
        end the contract and get a refund for the unused period.
      </p>

      <h2>Ending</h2>
      <p>
        You can stop using {BRAND.name} and delete your account at any time on the You tab. We may end your account for
        a serious or repeated breach of these terms, after a warning where reasonable. If we ever shut the service down,
        we will give you at least 30 days’ notice and a way to export your data.
      </p>

      <h2>Liability</h2>
      <p>
        We are liable without limit for harm caused intentionally or through gross negligence, for injury to life or
        health, and wherever the law does not allow a limit. For anything else, we are liable only for foreseeable harm
        caused by breaking a key obligation of these terms, and not for indirect loss such as missed plans, lost profit
        or data you did not back up. Nothing here limits your rights as a consumer.
      </p>

      <h2>Complaints and disputes</h2>
      <p>
        Write to {mail} first. We answer within 14 days and aim to resolve complaints within 30 days. If we cannot
        agree, consumers can turn to {adr ?? "an out-of-court consumer dispute body in their country"}. You can also go to court.
      </p>

      <h2>Law and courts</h2>
      <p>
        {law && `These terms are governed by the law of ${law}. `}If you are a consumer living in the EU, you
        also keep the protection of the mandatory consumer law of your country, and you can bring a claim
        in the courts where you live.
      </p>

      <h2>Changes to these terms</h2>
      <p>
        If we change these terms in a way that matters, we will tell you in the app, and by email if you have an account,
        at least 30 days before the change applies. If you do not agree, you can delete your account before then.
      </p>

      <p>
        See also our <Link href="/privacy">privacy policy</Link>. <a href={feedbackHref}>Send us feedback</a>.
      </p>
    </LegalPage>
  );
}
