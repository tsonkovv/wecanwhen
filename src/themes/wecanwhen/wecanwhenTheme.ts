/**
 * WeCanWhen theme for Astryx (Meta's design system). Brand v2 (docs/brand/BRAND-V2.md):
 * plum accent, lilac/lime/coral/sky pastels on warm off-white; Figtree headings, Inter UI.
 * Extends the neutral base; every value is a [light, dark] pair.
 * Rebuild after edits: npx astryx theme build src/themes/wecanwhen/wecanwhenTheme.ts
 */
import { defineTheme } from "@astryxdesign/core/theme";
import { neutralTheme } from "@astryxdesign/theme-neutral/built";

export const wecanwhenTheme = defineTheme({
  name: "wecanwhen",
  extends: neutralTheme,
  tokens: {
    // brand + accent
    "--color-accent": ["#3F2766", "#C9A7F2"],
    "--color-on-accent": ["#FFFFFF", "#1A1225"],
    "--color-accent-muted": ["#F1E8FC", "#352752"],
    "--color-text-accent": ["#5B3A8C", "#C9A7F2"],
    "--color-icon-accent": ["#5B3A8C", "#C9A7F2"],
    // surfaces
    "--color-background-body": ["#FFF7F3", "#1A1225"],
    "--color-background-surface": ["#FFFFFF", "#261B36"],
    "--color-background-card": ["#FFFFFF", "#261B36"],
    "--color-background-popover": ["#FFFFFF", "#2E2142"],
    "--color-background-muted": ["#F4EEF2", "#33274A"],
    "--color-background-inverted": ["#2E1649", "#FBF7FF"],
    // text + icons
    "--color-text-primary": ["#2B2238", "#F3EEF9"],
    "--color-text-secondary": ["#6D6380", "#C2B6D6"],
    "--color-icon-primary": ["#2E1649", "#F3EEF9"],
    "--color-icon-secondary": ["#6D6380", "#C2B6D6"],
    // borders
    "--color-border": ["#EFE6EA", "#3D2F52"],
    "--color-border-emphasized": ["#E2D6DE", "#4A3A63"],
    "--color-border-control": ["#DDD0D9", "#4A3A63"],
    // status: success uses the brand lime for "confirmed shared time"
    "--color-success": ["#5E7D12", "#E6F29A"],
    "--color-on-success": ["#FFFFFF", "#1A1225"],
    "--color-success-muted": ["#F2F8C9", "#3A4224"],
    "--color-on-success-muted": ["#2E1649", "#F2F8C9"],
    "--color-info": ["#7C5CEB", "#A98BF7"],
    "--color-on-info": ["#FFFFFF", "#1A1225"],
    "--color-info-muted": ["#F1E8FC", "#352752"],
    "--color-warning-muted": ["#FDEDC5", "#4A3D1E"],
    // type
    "--font-family-heading": "var(--font-display-face, Figtree), system-ui, sans-serif",
    "--font-family-body": "var(--font-inter, Inter), system-ui, sans-serif",
    // softer, friendlier shapes
    "--radius-inner": "6px",
    "--radius-element": "12px",
    "--radius-container": "20px",
    "--radius-page": "28px",
  },
});
