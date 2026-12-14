"use client";
/**
 * Phones: once the hero's buttons scroll away, keep the one primary action in
 * thumb reach (Fitts) until the closing call to action comes into view.
 */
import { useEffect, useState } from "react";
import { OpenAppLink } from "./OpenAppLink";

export function StickyCta() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const hero = document.querySelector(".lp-cta-row");
    const end = document.querySelector(".lp-final");
    if (!hero || !end || !("IntersectionObserver" in window)) return;
    const seen = new Map<Element, boolean>();
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) seen.set(e.target, e.isIntersecting);
      const heroGone = !seen.get(hero) && hero.getBoundingClientRect().bottom < 0;
      setShow(heroGone && !seen.get(end));
    });
    io.observe(hero);
    io.observe(end);
    return () => io.disconnect();
  }, []);
  return (
    <div className="lp-sticky-cta" data-show={show || undefined} inert={!show}>
      <OpenAppLink className="lp-btn lp-btn-lg" />
    </div>
  );
}
