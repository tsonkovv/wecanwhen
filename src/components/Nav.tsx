"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BRAND } from "@/lib/brand";
import { useAppState } from "@/lib/store";
import { IconAdd, IconCalendar, IconSpaces, IconToday, IconYou } from "./icons";

const items = [
  { href: "/app", label: "Today", Icon: IconToday, match: (p: string) => p === "/app" },
  { href: "/app/calendar", label: "Calendar", Icon: IconCalendar, match: (p: string) => p.startsWith("/app/calendar") || p.startsWith("/app/find-time") },
  { href: "/app/add", label: "Add", Icon: IconAdd, match: (p: string) => p.startsWith("/app/add"), add: true },
  { href: "/app/spaces", label: "Spaces", Icon: IconSpaces, match: (p: string) => p.startsWith("/app/spaces") || p.startsWith("/app/space") },
  { href: "/app/you", label: "You", Icon: IconYou, match: (p: string) => ["/app/you", "/app/install", "/app/pro"].some((x) => p.startsWith(x)) },
];

export function Nav() {
  const pathname = usePathname() ?? "/app";
  const s = useAppState();
  if (s && !s.profile.onboarded) return null; // onboarding is full-screen
  return (
    <nav className="nav" aria-label="Main">
      <Link href="/app" className="brand">
        <img src="/icons/icon.svg" alt="" width={32} height={32} />
        {BRAND.wordmark}
      </Link>
      <ul>
        {items.map(({ href, label, Icon, match, add }) => (
          <li key={href} className={add ? "add-item" : undefined}>
            <Link href={href} className={add ? "add" : undefined} aria-current={match(pathname) ? "page" : undefined} aria-label={add ? "Add" : undefined}>
              <Icon />
              <span className={add ? "label" : undefined}>{label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
