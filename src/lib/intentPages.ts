import type { Metadata } from "next";

/**
 * Search intent pages (WCW-080, WCW-D78). Built and served, but kept out of
 * search until the founder approves the copy: flip this to true, add the four
 * paths to public/sitemap.txt, and link them from the footer.
 */
export const INTENT_PAGES_INDEXED = false;

export function intentMeta(path: string, title: string, description: string): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    robots: { index: INTENT_PAGES_INDEXED, follow: true },
    openGraph: { title, description, url: path, type: "website", locale: "en_GB", images: [{ url: "/og/landing.png", width: 1200, height: 630 }] },
    twitter: { card: "summary_large_image", images: ["/og/landing.png"] },
  };
}
