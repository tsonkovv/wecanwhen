"use client";
import { useSyncExternalStore } from "react";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";

export type ThemePreference = "system" | "light" | "dark";
type Theme = ThemePreference;
const KEY = "wcw-theme"; // keep in sync with the boot script in app/layout.tsx
const EVT = "wcw-theme-change";

const read = (): Theme => {
  const t = localStorage.getItem(KEY);
  return t === "light" || t === "dark" ? t : "system";
};
const subscribe = (cb: () => void) => {
  window.addEventListener(EVT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVT, cb);
    window.removeEventListener("storage", cb);
  };
};

/** The saved Light / Dark / Follow system choice, live across tabs. */
export function useThemePreference(): ThemePreference {
  return useSyncExternalStore(subscribe, read, () => "system" as Theme);
}

/** Device-level preference until account settings exist (then sync per account). */
export function ThemeControl() {
  const theme = useThemePreference();
  const choose = (t: Theme) => {
    if (t === "system") {
      localStorage.removeItem(KEY);
      document.documentElement.removeAttribute("data-theme");
    } else {
      localStorage.setItem(KEY, t);
      document.documentElement.setAttribute("data-theme", t);
    }
    window.dispatchEvent(new Event(EVT));
  };
  return (
    <SegmentedControl label="Theme" value={theme} onChange={(v) => choose(v as Theme)} layout="fill">
      <SegmentedControlItem value="system" label="Automatic" />
      <SegmentedControlItem value="light" label="Light" />
      <SegmentedControlItem value="dark" label="Dark" />
    </SegmentedControl>
  );
}
