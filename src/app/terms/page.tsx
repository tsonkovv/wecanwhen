import type { Metadata } from "next";
import Link from "next/link";
import { BRAND, feedbackHref } from "@/lib/brand";
import { LegalPage } from "@/components/landing/LegalPage";

// DRAFT (WCW-028): placeholder text for founder and legal review. Items in [brackets] need the founder.
// Kept out of search engines until approved.
export const metadata: Metadata = {
  title: "Terms of use",
  description: `The terms for using ${BRAND.name}.`,
  robots: { index: false, follow: true },
};

export default function Terms() {
  const mail = <a href={`mailto:${BRAND.contactEmail}`}>{BRAND.contactEmail}</a>;
  return (
    <LegalPage title="Terms of use" updated="14 December 2026">
      <p>
        These terms are an agreement between you and [legal name of the operating company] (“we”) about using
        {" "}{BRAND.name}. By using it you accept them. Questions: {mail}.
      </p>

      <h2>Early preview</h2>
      <p>
        {BRAND.name} is an early preview. Features may change, and things may break. Export a backup now and then
        from the You tab. Without an account, your data lives only on your device, and we cannot recover it if the
        device or browser data is lost.
      </p>

      <h2>Your account and your content</h2>
      <ul>
        <li>Keep access to your email address safe: it is how you sign in.</li>
        <li>What you add stays yours. You let us store it and show it to the members of the spaces you share it with, only to run the service.</li>
        <li>Invite only people who want to be invited, and share only what you have the right to share.</li>
      </ul>

      <h2>Fair use</h2>
      <p>
        Do not use {BRAND.name} to break the law, harass people, send spam, or attack or overload the service.
        We may suspend accounts that do. Free plan limits are listed on the <Link href="/#pricing">pricing</Link> section.
      </p>

      <h2>Pro (not on sale yet)</h2>
      <p>
        When Pro launches, prices, renewal, cancellation and refund rules will be shown before you pay and added to
        these terms. You will be able to cancel at any time. If Pro ends, your data stays: you keep read, export and
        delete access.
      </p>

      <h2>Ending</h2>
      <p>
        You can stop using {BRAND.name} and delete your data at any time. If we ever shut the service down, we will
        give you at least [30] days’ notice and a way to export your data.
      </p>

      <h2>Liability</h2>
      <p>
        We provide {BRAND.name} with care but cannot promise it will always be available or error-free. [Liability
        limits under Czech and EU consumer law, to be drafted by a lawyer.] Nothing in these terms limits your rights
        as a consumer.
      </p>

      <h2>Law</h2>
      <p>[Governing law and courts, to be confirmed, for example Czech law, without removing consumer protections of your country.]</p>

      <h2>Changes</h2>
      <p>If we change these terms in a way that matters, we will tell you in the app before the change applies.</p>

      <p>See also our <Link href="/privacy">privacy policy</Link>. <a href={feedbackHref}>Send us feedback</a>.</p>
    </LegalPage>
  );
}
