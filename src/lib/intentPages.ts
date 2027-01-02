import type { Metadata } from "next";
import { mdPath } from "./site/infoPages";

/**
 * Search intent pages (WCW-080, WCW-D78). Indexed, in public/sitemap.txt and
 * linked from the site footer since Plamen's "we need to fix those points" on
 * the new-user review (2026-12-16). To hide them again: false here, take them
 * out of the sitemap and the footer.
 */
export const INTENT_PAGES_INDEXED = true;

/** Footer links to the search pages, in the order people look for them. */
export const INTENT_LINKS = [
  { href: "/couples-planner", label: "Couples planner" },
  { href: "/plan-with-friends", label: "Plan with friends" },
  { href: "/shared-grocery-list", label: "Shared grocery list" },
  { href: "/split-trip-costs", label: "Split trip costs" },
  { href: "/shifts", label: "Shift workers" },
] as const;

export function intentMeta(path: string, title: string, description: string): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path, types: { "text/markdown": mdPath(path) } },
    robots: { index: INTENT_PAGES_INDEXED, follow: true },
    openGraph: { title, description, url: path, type: "website", locale: "en_GB", images: [{ url: "/og/landing.png", width: 1200, height: 630 }] },
    twitter: { card: "summary_large_image", images: ["/og/landing.png"] },
  };
}
