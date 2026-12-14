"use client";
import { useSyncExternalStore } from "react";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";

type Theme = "system" | "light" | "dark";
const KEY = "wcw-theme"; // keep in sync with the boot script in app/layout.tsx and Providers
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

/** Device-level preference until account settings exist (then sync per account). */
export function ThemeControl() {
  const theme = useSyncExternalStore(subscribe, read, () => "system" as Theme);
  const choose = (t: string) => {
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
    <SegmentedControl label="Theme" value={theme} onChange={choose} layout="fill">
      <SegmentedControlItem value="system" label="System" />
      <SegmentedControlItem value="light" label="Light" />
      <SegmentedControlItem value="dark" label="Dark" />
    </SegmentedControl>
  );
}
