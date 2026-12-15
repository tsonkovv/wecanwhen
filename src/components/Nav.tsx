"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BRAND } from "@/lib/brand";
import { useAppState } from "@/lib/store";
import { haptic } from "@/lib/prefs";
import { useAdd } from "@/components/app/add/AddSheet";
import { IconAdd, IconCalendar, IconSpaces, IconToday, IconYou } from "./icons";

const items = [
  { href: "/app", label: "Today", Icon: IconToday, match: (p: string) => p === "/app" },
  { href: "/app/calendar", label: "Calendar", Icon: IconCalendar, match: (p: string) => p.startsWith("/app/calendar") || p.startsWith("/app/find-time") },
  { href: "/app/spaces", label: "Spaces", Icon: IconSpaces, match: (p: string) => p.startsWith("/app/spaces") || p.startsWith("/app/space") },
  { href: "/app/you", label: "You", Icon: IconYou, match: (p: string) => ["/app/you", "/app/settings", "/app/install", "/app/pro"].some((x) => p.startsWith(x)) },
];

/**
 * Bottom tab bar on phones (thumb zone, Fitts), side bar on wide screens. The
 * four places you visit most, plus one raised Add button in the middle (Von
 * Restorff: the one action that matters stands out). The active highlight is a
 * single element that travels between tabs during page transitions.
 */
export function Nav() {
  const pathname = usePathname() ?? "/app";
  const s = useAppState();
  const add = useAdd();
  if (s && !s.profile.onboarded) return null; // onboarding is full-screen
  const tab = ({ href, label, Icon, match }: (typeof items)[number]) => {
    const on = match(pathname);
    return (
      <li key={href}>
        <Link href={href} className="tab" aria-current={on ? "page" : undefined} data-tour={`nav-${label.toLowerCase()}`} onClick={() => { if (!on) haptic("tap"); }}>
          {on && <span className="nav-pill" aria-hidden />}
          <Icon />
          <span>{label}</span>
        </Link>
      </li>
    );
  };
  return (
    <nav className="nav" aria-label="Main">
      <Link href="/app" className="brand">
        <img src="/brand/mark.svg" alt="" width={36} height={30} />
        {BRAND.wordmark}
      </Link>
      <ul>
        {items.slice(0, 2).map(tab)}
        <li className="add-item">
          <button type="button" className="add" data-tour="add" onClick={() => { haptic("select"); add(); }} aria-label="Add" aria-haspopup="dialog">
            <IconAdd />
            <span className="label">Add</span>
          </button>
        </li>
        {items.slice(2).map(tab)}
      </ul>
    </nav>
  );
}
