"use client";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { haptic } from "@/lib/prefs";
import { THEME_EVENT as EVT, THEME_KEY as KEY, useThemePreference, type ThemePreference } from "./themePreference";
import { useI18n } from "@/lib/i18n";

export { useThemePreference, type ThemePreference } from "./themePreference";
type Theme = ThemePreference;

/** Device-level preference until account settings exist (then sync per account). */
export function ThemeControl() {
  const { tr } = useI18n();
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
    haptic("tap");
  };
  return (
    <SegmentedControl label={tr("Theme")} value={theme} onChange={(v) => choose(v as Theme)} layout="fill">
      <SegmentedControlItem value="system" label={tr("Automatic")} />
      <SegmentedControlItem value="light" label={tr("Light")} />
      <SegmentedControlItem value="dark" label={tr("Dark")} />
    </SegmentedControl>
  );
}
