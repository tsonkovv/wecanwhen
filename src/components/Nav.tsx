"use client";
import { inSetup } from "@/components/app/setupFlag";
import type { MouseEvent } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BRAND } from "@/lib/brand";
import { useAppState } from "@/lib/store";
import { SlidingPill } from "@/components/ui/SlidingPill";
import { haptic, isOn, prefersReducedMotion, usePrefs } from "@/lib/prefs";
import { pressable } from "@/lib/press";
import { useAdd } from "@/components/app/add/AddSheet";
import { homeOf } from "@/lib/domain/screenMove";
import { msg, useI18n } from "@/lib/i18n";
import { IconAdd, IconBudget, IconCalendar, IconSpaces, IconToday } from "./icons";

const items = [
  { href: "/app", label: msg("Today"), tour: "today", Icon: IconToday },
  { href: "/app/calendar", label: msg("Calendar"), tour: "calendar", Icon: IconCalendar },
  { href: "/app/spaces", label: msg("Spaces"), tour: "spaces", Icon: IconSpaces },
  // Your profile and settings moved behind the button on Today (WCW-223).
  { href: "/app/budget", label: msg("Budget"), tour: "budget", Icon: IconBudget },
];
/** Screens no tab leads to: nothing is lit there. */
const ON_NO_TAB = ["/app/add", "/app/join"];

/** The tab you are on, tapped again: the screen glides back to its top, like any iPhone app (WCW-219). */
function backToTop(e: MouseEvent, isScreenItself: boolean) {
  if (!isScreenItself || window.location.search || window.scrollY < 1 || e.metaKey || e.ctrlKey) return;
  e.preventDefault();
  window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
}

/**
 * Bottom tab bar on phones (thumb zone, Fitts), side bar on wide screens. The
 * four places you visit most, plus one raised Add button in the middle (Von
 * Restorff: the one action that matters stands out). Every tab shows its name,
 * under the icon on a phone, and the pill slides to the one you are on (WCW-250;
 * before that only the tab you were on said its name, WCW-104).
 */
export function Nav() {
  const pathname = usePathname() ?? "/app";
  const s = useAppState();
  const add = useAdd();
  const { tr, trc } = useI18n();
  const costs = isOn(usePrefs(), "expenses"); // switched off in Settings: no tab about money either
  if (inSetup(s)) return null; // setup is full-screen, the space step after sign-up too
  const path = pathname.replace(/\/+$/, "") || "/app";
  // The tab a screen lives under stays lit on it, so you always see where you are (WCW-220:
  // Notifications, Tips, Help, Give Pro, Paint, Import and Meals lit nothing).
  const lit = ON_NO_TAB.some((q) => path === q || path.startsWith(`${q}/`)) ? null : homeOf(path);
  const tab = ({ href, label, tour, Icon }: (typeof items)[number]) => {
    const on = href === lit;
    return (
      <li key={href}>
        <Link href={href} className="tab" {...pressable} aria-current={on ? "page" : undefined} data-tour={`nav-${tour}`} onClick={(e) => (on ? backToTop(e, path === href) : haptic("tap"))}>
          <span className="nav-pill" aria-hidden />
          <Icon />
          {/* The tab can need a shorter word than the screen title (Bulgarian, WCW-099). */}
          <span className="tab-label">{tour === "spaces" ? trc("tab", "Spaces") : tr(label)}</span>
        </Link>
      </li>
    );
  };
  return (
    <nav className="nav" aria-label={tr("Main")}>
      <SlidingPill at={lit ?? ""} of='.tab[aria-current="page"]' />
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
        {items.slice(2).filter((x) => costs || x.tour !== "budget").map(tab)}
      </ul>
    </nav>
  );
}
