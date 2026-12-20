/**
 * A real WeCanWhen screen in a phone frame. The pictures are captured from the
 * actual app with its fictional demo data by scripts/landing-screens.mjs, so
 * the landing shows the product as it is, not an illustration of it. Each has
 * a light and a dark capture; CSS shows the one that matches the page theme,
 * and the hidden one is never downloaded (lazy images that aren't displayed).
 */
export type ScreenName = "today" | "find-time" | "paint" | "poll" | "split" | "budget" | "home" | "chores" | "together-pick" | "together-link" | "together-result" | "together-kept" | "invite" | "you";

/**
 * Screens also captured in cs/pl/uk/bg (scripts/landing-screens-langs.mjs), so a page in those
 * languages never shows an English app (fix batch 2026-12-20, item 2). Others stay English.
 */
export const LOCALIZED_SCREENS = ["today", "find-time", "poll", "home"] as const;
const LOCALIZED_LANGS = ["cs", "pl", "uk", "bg"];

/** Path of a screen picture in a language, falling back to the English capture. */
export function screenSrc(name: string, lang: string | undefined, dark: boolean): string {
  const dir = lang && LOCALIZED_LANGS.includes(lang) && (LOCALIZED_SCREENS as readonly string[]).includes(name) ? `${lang}/` : "";
  return `/images/app/${dir}${name}${dark ? "-dark" : ""}.webp`;
}

export function AppScreen({ name, alt, className, eager, lang }: { name: ScreenName; alt: string; className?: string; eager?: boolean; lang?: string }) {
  return (
    <figure className={`lp-screen ${className ?? ""}`}>
      {(["", "-dark"] as const).map((v) => (
        <img
          key={v}
          className={v ? "is-dark" : "is-light"}
          src={screenSrc(name, lang, !!v)}
          alt={v ? "" : alt}
          aria-hidden={v ? true : undefined}
          width={390}
          height={844}
          loading={eager ? "eager" : "lazy"}
          fetchPriority={eager && !v ? "high" : undefined}
          decoding="async"
        />
      ))}
    </figure>
  );
}
