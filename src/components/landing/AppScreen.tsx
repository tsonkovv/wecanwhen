/**
 * A real WeCanWhen screen in a phone frame. The pictures are captured from the
 * actual app with its fictional demo data by scripts/landing-screens.mjs, so
 * the landing shows the product as it is, not an illustration of it.
 */
export type ScreenName = "today" | "find-time" | "poll" | "split" | "home" | "together-pick" | "together-result";

export function AppScreen({ name, alt, className, eager }: { name: ScreenName; alt: string; className?: string; eager?: boolean }) {
  return (
    <figure className={`lp-screen ${className ?? ""}`}>
      <img
        src={`/images/app/${name}.webp`}
        alt={alt}
        width={390}
        height={844}
        loading={eager ? "eager" : "lazy"}
        fetchPriority={eager ? "high" : undefined}
        decoding="async"
      />
    </figure>
  );
}
