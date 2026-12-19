/**
 * A real WeCanWhen screen in a phone frame. The pictures are captured from the
 * actual app with its fictional demo data by scripts/landing-screens.mjs, so
 * the landing shows the product as it is, not an illustration of it. Each has
 * a light and a dark capture; CSS shows the one that matches the page theme,
 * and the hidden one is never downloaded (lazy images that aren't displayed).
 */
export type ScreenName = "today" | "find-time" | "paint" | "poll" | "split" | "budget" | "home" | "chores" | "together-pick" | "together-link" | "together-result" | "together-kept" | "invite" | "you";

export function AppScreen({ name, alt, className, eager }: { name: ScreenName; alt: string; className?: string; eager?: boolean }) {
  return (
    <figure className={`lp-screen ${className ?? ""}`}>
      {(["", "-dark"] as const).map((v) => (
        <img
          key={v}
          className={v ? "is-dark" : "is-light"}
          src={`/images/app/${name}${v}.webp`}
          alt={v ? "" : alt}
          aria-hidden={v ? true : undefined}
          width={390}
          height={844}
          loading={eager && !v ? "eager" : "lazy"}
          fetchPriority={eager && !v ? "high" : undefined}
          decoding="async"
        />
      ))}
    </figure>
  );
}
