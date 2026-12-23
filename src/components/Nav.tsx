"use client";
import { inSetup } from "@/components/app/setupFlag";
import type { MouseEvent } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BRAND } from "@/lib/brand";
import { useAppState } from "@/lib/store";
import { haptic, prefersReducedMotion } from "@/lib/prefs";
import { pressable } from "@/lib/press";
import { useAdd } from "@/components/app/add/AddSheet";
import { msg, useI18n } from "@/lib/i18n";
import { IconAdd, IconCalendar, IconSpaces, IconToday, IconYou } from "./icons";

const items = [
  { href: "/app", label: msg("Today"), tour: "today", Icon: IconToday, match: (p: string) => p === "/app" },
  { href: "/app/calendar", label: msg("Calendar"), tour: "calendar", Icon: IconCalendar, match: (p: string) => p.startsWith("/app/calendar") || p.startsWith("/app/find-time") },
  { href: "/app/spaces", label: msg("Spaces"), tour: "spaces", Icon: IconSpaces, match: (p: string) => p.startsWith("/app/spaces") || p.startsWith("/app/space") },
  { href: "/app/you", label: msg("You"), tour: "you", Icon: IconYou, match: (p: string) => ["/app/you", "/app/settings", "/app/install", "/app/pro"].some((x) => p.startsWith(x)) },
];

/** The tab you are on, tapped again: the screen glides back to its top, like any iPhone app (WCW-219). */
function backToTop(e: MouseEvent, isScreenItself: boolean) {
  if (!isScreenItself || window.location.search || window.scrollY < 1 || e.metaKey || e.ctrlKey) return;
  e.preventDefault();
  window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
}

/**
 * Bottom tab bar on phones (thumb zone, Fitts), side bar on wide screens. The
 * four places you visit most, plus one raised Add button in the middle (Von
 * Restorff: the one action that matters stands out). On phones the tabs are
 * icons; the one you are on grows into a pill that shows its name, the others
 * make room (WCW-104). Every label stays in the DOM, so each link keeps its name
 * for screen readers and the side bar shows them all.
 */
export function Nav() {
  const pathname = usePathname() ?? "/app";
  const s = useAppState();
  const add = useAdd();
  const { tr, trc } = useI18n();
  if (inSetup(s)) return null; // setup is full-screen, the space step after sign-up too
  const tab = ({ href, label, tour, Icon, match }: (typeof items)[number]) => {
    const on = match(pathname);
    return (
      <li key={href}>
        <Link href={href} className="tab" {...pressable} aria-current={on ? "page" : undefined} data-tour={`nav-${tour}`} onClick={(e) => (on ? backToTop(e, pathname === href) : haptic("tap"))}>
          <span className="nav-pill" aria-hidden />
          <Icon />
          {/* The tab can need a shorter word than the screen title (Bulgarian, WCW-099). */}
          <span className="tab-label"><span>{tour === "spaces" ? trc("tab", "Spaces") : tr(label)}</span></span>
        </Link>
      </li>
    );
  };
  return (
    <nav className="nav" aria-label={tr("Main")}>
      <Link href="/app" className="brand">
        <img src="/brand/mark.svg" alt="" width={36} height={30} />
        {BRAND.wordmark}
      </Link>
      <ul>
        {items.slice(0, 2).map(tab)}
        <li className="add-item">
          <button type="button" className="add" {...pressable} data-press="own" data-tour="add" onClick={() => { haptic("select"); add(); }} aria-label={tr("Add")} aria-haspopup="dialog">
            <IconAdd />
            <span className="label">{tr("Add")}</span>
          </button>
        </li>
        {items.slice(2).map(tab)}
      </ul>
    </nav>
  );
}
