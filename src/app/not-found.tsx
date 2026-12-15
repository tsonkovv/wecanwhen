import Link from "next/link";
import type { Metadata } from "next";
import { LegalPage } from "@/components/landing/LegalPage";

export const metadata: Metadata = { title: "Page not found", robots: { index: false, follow: true } };

/** Branded 404 for unknown links (static export writes it to 404.html). */
export default function NotFound() {
  return (
    <LegalPage title="This page doesn’t exist">
      <p>The link may be old or mistyped. Your plans are safe: nothing on your device was changed.</p>
      <p>
        <Link href="/" className="lp-btn">Go to the home page</Link>{" "}
        <Link href="/app" className="lp-btn lp-btn-ghost">Open your planner</Link>
      </p>
    </LegalPage>
  );
}
