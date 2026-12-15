"use client";
import { useEffect, type ReactNode } from "react";
import { applyPrefs, getPrefs } from "@/lib/prefs";
import Link from "next/link";
import { Theme } from "@astryxdesign/core/theme";
import { LinkProvider } from "@astryxdesign/core/Link";
import { SizeProvider } from "@astryxdesign/core/SizeContext";
import { themes, defaultThemeSlug } from "@/astryx-themes";
import { useThemePreference } from "@/components/themePreference";
import { ToastMount } from "@/components/ui/toast";

/** Astryx design system for the planner: WeCanWhen theme, the user's light/dark choice, Next.js links. */
export function AstryxRoot({ children }: { children: ReactNode }) {
  const mode = useThemePreference();
  // The boot script sets the attributes; this also brings the status bar colour in step.
  useEffect(() => applyPrefs(getPrefs()), []);
  return (
    <Theme theme={themes[defaultThemeSlug]} mode={mode}>
      {/* Touch-first: large controls everywhere, so every target is comfortably thumb-sized. */}
      <SizeProvider value="lg">
        <LinkProvider component={Link}>{children}</LinkProvider>
        <ToastMount />
      </SizeProvider>
    </Theme>
  );
}
