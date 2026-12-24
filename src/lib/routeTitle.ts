import { msg } from "./i18n/msg";

/**
 * The browser tab / app switcher title for each app screen (funnel brief
 * 2026-12-19: sign-up said "Today"). The static export's metadata title is
 * English and fixed per layout, so the app sets the translated one once it
 * knows the screen. Labels reuse words already on those screens.
 */
const TITLES: [prefix: string, label: string][] = [
  ["/app/add", msg("Add")],
  ["/app/calendar", msg("Calendar")],
  ["/app/find-time", msg("Find time")],
  ["/app/paint", msg("Paint your days")],
  ["/app/settings", msg("Settings")],
  ["/app/spaces", msg("Spaces")],
  ["/app/space", msg("Space")],
  ["/app/budget", msg("Budget")],
  ["/app/reminders", msg("Don’t forget")],
  ["/app/you", msg("Settings")],
  ["/app/join", msg("Join a shared space")],
  ["/app/pro", msg("Pro")],
  ["/app/gift", msg("Give Pro")],
  ["/app/install", msg("Install")],
  ["/app/notifications", msg("Notifications")],
  ["/app/tips", msg("Tips")],
  ["/app/meals", msg("Meals")],
  ["/app/import", msg("Bring in your calendar")],
];

export const BRAND_SUFFIX = " · WeCanWhen";

/** The untranslated label for a path; `setup` wins (sign-up and first-run setup live on /app). */
export function routeTitle(path: string | null | undefined, setup = false): string {
  if (setup) return msg("Welcome to WeCanWhen");
  const p = (path ?? "").replace(/\/+$/, "") || "/app";
  return TITLES.find(([pre]) => p === pre || p.startsWith(pre + "/"))?.[1] ?? msg("Today");
}

/** Full tab title: the label, then the brand, except where the label already names it. */
export const fullTitle = (label: string) => (label.includes("WeCanWhen") ? label : label + BRAND_SUFFIX);
