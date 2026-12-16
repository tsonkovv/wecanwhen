"use client";
/**
 * Section menu for small screens (Jakob's law: a menu button where people expect it).
 * The panel grows from the button (origin-aware), closes on Escape, outside tap or
 * choosing a link, and returns focus to the button.
 */
import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useSiteT } from "./SiteLang";
import { m } from "@/lib/site/t";

const links = [
  ["#problem", m("Why WeCanWhen")],
  ["#features", m("Features")],
  ["#how", m("How it works")],
  ["#pricing", m("Pricing")],
  ["#faq", m("Questions")],
] as const;

export function MobileMenu() {
  const [open, setOpen] = useState(false);
  const { t } = useSiteT();
  const id = useId();
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); btn.current?.focus(); } };
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && !btn.current?.contains(t)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    panel.current?.querySelector("a")?.focus();
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("pointerdown", onDown); };
  }, [open]);

  return (
    <div className="lp-menu">
      <button ref={btn} type="button" className="lp-menu-btn" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
        <span className="lp-menu-icon" aria-hidden="true"><i /><i /></span>
        <span className="sr-only">{open ? t("Close menu") : t("Menu")}</span>
      </button>
      <div ref={panel} id={id} className="lp-menu-panel" data-open={open || undefined} hidden={!open}>
        <nav aria-label={t("Sections")}>
          {/* Free Together first: the one thing a visitor can use right now, no account (WCW-143, Plamen's pick). */}
          <Link href="/t" className="lp-menu-ft" onClick={() => setOpen(false)}>Free Together <small>{t("No sign-up")}</small></Link>
          {links.map(([href, label]) => (
            <a key={href} href={href} onClick={() => setOpen(false)}>{t(label)}</a>
          ))}
        </nav>
      </div>
    </div>
  );
}
