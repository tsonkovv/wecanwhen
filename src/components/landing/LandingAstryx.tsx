"use client";
import type { ReactNode } from "react";
import Link from "next/link";
import { Theme } from "@astryxdesign/core/theme";
import { LinkProvider } from "@astryxdesign/core/Link";
import { themes, defaultThemeSlug } from "@/astryx-themes";
import { useThemePreference } from "@/components/themePreference";

/** The planner's Astryx theme (and the visitor's light/dark choice) for the landing's Astryx sections. */
export function LandingAstryx({ children }: { children: ReactNode }) {
  const mode = useThemePreference();
  return (
    <Theme theme={themes[defaultThemeSlug]} mode={mode}>
      <LinkProvider component={Link}>{children}</LinkProvider>
    </Theme>
  );
}
