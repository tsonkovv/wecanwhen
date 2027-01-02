"use client";
import { useI18n } from "@/lib/i18n";

/**
 * First stop for a keyboard: jumps past the tab bar to the screen. Hidden until it has focus,
 * then shown on top (WCAG 2.4.1 bypass blocks, 2.4.7 focus visible), in the app's language.
 * The hook's translator is English while hydrating, so the static HTML and first render match.
 */
export function SkipLink() {
  const { tr } = useI18n();
  return <a href="#main" className="skip-link">{tr("Skip to content")}</a>;
}
