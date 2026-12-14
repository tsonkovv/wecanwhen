"use client";
import { useSyncExternalStore } from "react";

/**
 * The saved theme choice, kept apart from <ThemeControl> so the app shell can
 * read it without loading the SegmentedControl that only the You page shows.
 */
export type ThemePreference = "system" | "light" | "dark";
type Theme = ThemePreference;
export const THEME_KEY = "wcw-theme"; // keep in sync with the boot script in app/layout.tsx
export const THEME_EVENT = "wcw-theme-change";

const read = (): Theme => {
  const t = localStorage.getItem(THEME_KEY);
  return t === "light" || t === "dark" ? t : "system";
};
const subscribe = (cb: () => void) => {
  window.addEventListener(THEME_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(THEME_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
};

/** The saved Light / Dark / Follow system choice, live across tabs. */
export function useThemePreference(): ThemePreference {
  return useSyncExternalStore(subscribe, read, () => "system" as Theme);
}

