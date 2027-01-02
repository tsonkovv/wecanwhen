/**
 * Plays an element's CSS motion once, when it first scrolls into view (motion.css): `is-armed`
 * holds the start of it, `is-play` runs it. Armed only after a scroll and only while the element
 * is still wholly below the screen, so a full-page capture, a deep link, reduced motion or no
 * script all see the finished picture. Returns a stop.
 */
export function playOnce(root: HTMLElement, watch: Element = root, threshold = 0.45): () => void {
  if (typeof IntersectionObserver === "undefined") return () => {};
  const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "reduced";
  if (still()) return () => {};
  let io: IntersectionObserver | null = null;
  const arm = () => {
    window.removeEventListener("scroll", arm);
    if (root.getBoundingClientRect().top < window.innerHeight || still()) return;
    root.classList.add("is-armed");
    io = new IntersectionObserver((e) => {
      if (e.some((x) => x.isIntersecting)) { root.classList.add("is-play"); io?.disconnect(); }
    }, { threshold });
    io.observe(watch);
  };
  window.addEventListener("scroll", arm, { passive: true });
  return () => { window.removeEventListener("scroll", arm); io?.disconnect(); };
}
