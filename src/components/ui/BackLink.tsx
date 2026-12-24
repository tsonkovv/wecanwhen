"use client";
import { useSyncExternalStore, type MouseEvent } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { upFrom } from "@/lib/domain/screenMove";
import { pathOf } from "@/lib/domain/trail";
import { haptic } from "@/lib/prefs";
import { spaceLabel } from "@/lib/spaceName";
import { spaceById, useAppState, type State } from "@/lib/store";
import { cameFrom, goingBackTo, onTrail } from "@/lib/trail";
import { msg, useI18n } from "@/lib/i18n";

const NAMES: Record<string, string> = {
  "/app": msg("Today"),
  "/app/calendar": msg("Calendar"),
  "/app/find-time": msg("Find time"),
  "/app/paint": msg("Paint your days"),
  "/app/import": msg("Bring in your calendar"),
  "/app/spaces": msg("Spaces"),
  "/app/meals": msg("Meals"),
  "/app/budget": msg("Budget"),
  "/app/reminders": msg("Don’t forget"),
  "/app/you": msg("Settings"),
  "/app/settings": msg("Settings"),
  "/app/notifications": msg("Notifications"),
  "/app/tips": msg("Tips"),
  "/app/help": msg("Help"),
  "/app/gift": msg("Give Pro"),
  "/app/install": msg("Install app"),
};

/** A space goes by its own name; a screen without one is just "Back". */
function nameOf(at: string, s: State | null | undefined, tr: (t: string) => string): string {
  const path = pathOf(at);
  if (path === "/app/space") {
    const sp = s ? spaceById(s, new URLSearchParams(at.split("?")[1] ?? "").get("id") ?? undefined) : undefined;
    return sp ? spaceLabel(sp) : tr("Spaces");
  }
  if (path === "/app/pro") return "WeCanWhen Pro";
  return tr(NAMES[path] ?? "Back");
}

/**
 * The way back, over the title of every screen that isn't a tab: "‹ Today" (WCW-220). It names the
 * screen you came from and puts you back on the spot you left, not at its top. An app on the Home
 * Screen has no back button of its own, and most of these screens had no way out but the tab bar.
 * `home`: where it leads when you came by a link, if that is nearer than the screen this one opens from.
 */
export function BackLink({ home }: { home?: string }) {
  const router = useRouter();
  const path = usePathname() ?? "/app";
  const s = useAppState();
  const { tr } = useI18n();
  // A screen is kept between visits, so it asks again each time it is shown.
  const at = useSyncExternalStore(onTrail, () => cameFrom(path, home).at, () => home ?? upFrom(path));
  const name = nameOf(at, s, tr);
  const go = (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // a new tab or window: the browser's own
    e.preventDefault();
    haptic("tap");
    goingBackTo(cameFrom(path, home));
    // In place of this screen, so the phone's own Back doesn't lead here again.
    router.replace(at, { scroll: false });
  };
  return (
    <span className="back-link">
      <Button variant="ghost" label={tr("Back to {place}", { place: name })} href={at} icon={<Icon icon="chevronLeft" />} onClick={go}>{name}</Button>
    </span>
  );
}
