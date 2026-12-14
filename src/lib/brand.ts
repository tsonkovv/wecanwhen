/**
 * Single source for brand strings. WeCanWhen is a development name pending
 * trademark/handle clearance (D001) — a rename should only touch this file,
 * the icon files in public/icons and the docs.
 */
export const BRAND = {
  name: "WeCanWhen",
  wordmark: "WeCanWhen",
  tagline: "Find time. Make plans. Do life together.",
  description: "Find time. Make plans. Do life together. A shared-life planner for couples, households, friends, families and trips.",
  themeColor: "#3F2766",
  canvasLight: "#FFF7F3",
  canvasDark: "#1A1225",
  /**
   * Public contact for feedback, privacy requests and support. PLACEHOLDER: the
   * mailbox does not exist yet (WCW-D30 / WCW-D44); the founder confirms it before release.
   */
  contactEmail: "hello@wecanwhen.app",
} as const;

/** mailto: link for the "Send feedback" links (landing footer, legal pages). */
export const feedbackHref = `mailto:${BRAND.contactEmail}?subject=${encodeURIComponent(`${BRAND.name} feedback`)}`;
