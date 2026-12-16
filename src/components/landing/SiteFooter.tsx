import Link from "next/link";
import { BRAND, feedbackHref } from "@/lib/brand";
import { INTENT_LINKS } from "@/lib/intentPages";

/** Footer shared by the landing page and the legal pages. */
export function SiteFooter() {
  return (
    <footer className="lp-foot">
      <span className="lp-foot-brand"><img src="/brand/mark.svg" alt="" width={28} height={23} /> {BRAND.wordmark}</span>
      <nav className="lp-foot-links" aria-label="Use it for">
        {INTENT_LINKS.map((l) => <Link key={l.href} href={l.href}>{l.label}</Link>)}
      </nav>
      <nav className="lp-foot-links" aria-label="Footer">
        <Link href="/privacy">Privacy</Link>
        <Link href="/terms">Terms</Link>
        <a href={feedbackHref}>Send feedback</a>
      </nav>
      <span className="lp-muted">Early preview · © {BRAND.name}</span>
    </footer>
  );
}
