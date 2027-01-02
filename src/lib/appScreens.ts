/**
 * Photos of the app beside the sign-up card (AuthVisual.tsx), taken from the real app with its
 * fictional demo data by scripts/app-screens.mjs. Each has a light and a dark one. The website no longer uses photos of the app; it draws the
 * app's cards (components/landing/AppCards.tsx, WCW-D135), which can't go out of date.
 * Take them again after a change to how Today or Find time look.
 */
export const APP_SCREENS = ["today", "find-time"] as const;
const LANGS = ["cs", "pl", "uk", "bg"];

/** Path of a screen picture in a language, falling back to the English one. */
export function screenSrc(name: (typeof APP_SCREENS)[number], lang: string | undefined, dark: boolean): string {
  return `/images/app/${lang && LANGS.includes(lang) ? `${lang}/` : ""}${name}${dark ? "-dark" : ""}.webp`;
}
