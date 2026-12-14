"use client";
import Link from "next/link";
import { useSyncExternalStore, type ReactNode } from "react";
import { Theme } from "@astryxdesign/core/theme";
import { LinkProvider } from "@astryxdesign/core/Link";
import { themes, defaultThemeSlug } from "@/astryx-themes";

const KEY = "wcw-theme"; // same key and event as ThemeControl
const EVT = "wcw-theme-change";
type Mode = "system" | "light" | "dark";
const read = (): Mode => {
  const t = typeof localStorage !== "undefined" ? localStorage.getItem(KEY) : null;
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

/** Astryx theme (WeCanWhen brand) + Next.js links for Astryx components. */
export function Providers({ children }: { children: ReactNode }) {
  const mode = useSyncExternalStore(subscribe, read, () => "system" as Mode);
  return (
    <Theme theme={themes[defaultThemeSlug]} mode={mode}>
      <LinkProvider component={Link}>{children}</LinkProvider>
    </Theme>
  );
}
