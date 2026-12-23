"use client";
import { useEffect, type ReactNode } from "react";
import { applyPrefs, getPrefs } from "@/lib/prefs";
import { measurePresses } from "@/lib/press";
import Link from "next/link";
import { Theme } from "@astryxdesign/core/theme";
import { LinkProvider } from "@astryxdesign/core/Link";
import { SizeProvider } from "@astryxdesign/core/SizeContext";
import { themes, defaultThemeSlug } from "@/astryx-themes";
import { useThemePreference } from "@/components/themePreference";
import { ToastMount } from "@/components/ui/toast";
import { InternationalizationProvider } from "@astryxdesign/core/i18n";
import type { ProviderMessagesByLocale } from "@astryxdesign/core/i18n";
import { astryxCatalog, useI18n } from "@/lib/i18n";

/** Astryx design system for the planner: WeCanWhen theme, the user's light/dark choice, Next.js links. */
export function AstryxRoot({ children }: { children: ReactNode }) {
  const mode = useThemePreference();
  // The boot script sets the attributes; this also brings the status bar colour in step.
  useEffect(() => applyPrefs(getPrefs()), []);
  // How deep each press goes, whatever its size (press.css).
  useEffect(measurePresses, []);
  // Astryx's own words (Close, Optional, Clear…) in the app's language (WCW-099).
  const { lang } = useI18n();
  const { locale, catalog } = astryxCatalog(lang);
  return (
    <InternationalizationProvider locale={locale} messages={catalog ? ({ [locale]: catalog } as ProviderMessagesByLocale) : undefined}>
    <Theme theme={themes[defaultThemeSlug]} mode={mode}>
      {/* Touch-first: large controls everywhere, so every target is comfortably thumb-sized. */}
      <SizeProvider value="lg">
        <LinkProvider component={Link}>{children}</LinkProvider>
        <ToastMount />
      </SizeProvider>
    </Theme>
    </InternationalizationProvider>
  );
}
