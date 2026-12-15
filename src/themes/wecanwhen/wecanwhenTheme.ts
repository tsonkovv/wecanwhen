/**
 * WeCanWhen brand v2 as an Astryx theme (docs/brand/BRAND-V2.md): deep plum ink,
 * lilac, lime for confirmed shared time, coral, sky, on a warm off-white page.
 * Figtree headings (from Neutral), Inter body. Rounder shapes. Motion (WCW-071,
 * founder 2026-12-15: canned bounce and clipped timings felt "forced"): Astryx's
 * own standard character, which decelerates without overshoot (bounce is kept
 * for moments with momentum or a payoff, in app CSS), and full-length panel and
 * sheet timings (Astryx core's medium/slow bands); presses stay quick.
 * Every pair below keeps text at 4.5:1 or more on its fill.
 */
import { defineTheme } from "@astryxdesign/core/theme";
import { neutralTheme } from "@astryxdesign/theme-neutral/built";

export const colorModes = ["light", "dark"];

export const wecanwhenTheme = defineTheme({
  name: "wecanwhen",
  extends: neutralTheme,
  typography: {
    body: { family: "var(--font-inter)", fallbacks: "Inter, system-ui, -apple-system, sans-serif" },
    heading: { family: "var(--font-display-face)", fallbacks: "Figtree, system-ui, sans-serif" },
  },
  radius: { base: 6, multiplier: 1.6 },
  motion: { tempo: 1, character: "standard", fast: 150, medium: 410, slow: 975, ratio: 0.75 },
  components: {
    // Unpressed toggles read as chips (an outline says "tap me": affordance); pressed fills with the accent.
    "toggle-button": {
      base: { borderWidth: "1px", borderStyle: "solid", borderColor: "var(--color-border-emphasized)", backgroundColor: "var(--color-background-surface)", borderRadius: "999px" },
      isPressed: { borderColor: "transparent", backgroundColor: "var(--color-accent)", color: "var(--color-on-accent)" },
    },
  },
  tokens: {
    // Touch-first control heights (Fitts): 44 px is the smallest comfortable thumb target.
    "--size-element-sm": "36px",
    "--size-element-md": "44px",
    "--size-element-lg": "48px",
    // Page and surfaces
    "--color-background-body": ["#FFF7F3", "#1A1225"],
    "--color-background-surface": ["#FFFFFF", "#261B36"],
    "--color-background-card": ["#FFFFFF", "#261B36"],
    "--color-background-popover": ["#FFFFFF", "#2E2240"],
    "--color-background-muted": ["#F1EAF0", "#33274A"],
    "--color-background-inverted": ["#2E1649", "#FBF7FF"],
    "--color-overlay": ["#2E164966", "#0D081499"],
    "--color-overlay-hover": ["#2E16490D", "#FFFFFF0F"],
    "--color-overlay-pressed": ["#2E16491A", "#FFFFFF1C"],
    // Text and icons
    "--color-text-primary": ["#2E1649", "#FBF7FF"],
    "--color-text-secondary": ["#6D6380", "#C2B6D6"],
    "--color-text-disabled": ["#B3A9C0", "#6E6182"],
    "--color-icon-primary": ["#2E1649", "#FBF7FF"],
    "--color-icon-secondary": ["#6D6380", "#C2B6D6"],
    // Accent: plum in light, lilac in dark
    "--color-accent": ["#3F2766", "#C9A7F2"],
    "--color-on-accent": ["#FFFFFF", "#2E1649"],
    "--color-accent-muted": ["#C9A7F24D", "#C9A7F233"],
    "--color-text-accent": ["#5B3BA0", "#D9C2F7"],
    "--color-icon-accent": ["#5B3BA0", "#D9C2F7"],
    // Lines
    "--color-border": ["#EFE6EA", "#3D2F52"],
    "--color-border-emphasized": ["#DCCFE0", "#4E3F66"],
    "--color-border-control": ["#B8A9C6", "#6E5F86"],
    "--color-skeleton": ["#F1EAF0", "#33274A"],
    "--color-track": ["#EDE4F3", "#3D2F52"],
    "--color-shadow": ["rgba(46, 22, 73, 0.12)", "rgba(0, 0, 0, 0.35)"],
    "--focus-outline-color": ["#7C5CEB", "#C9A7F2"],
    // Status: lime = success/confirmed, coral = attention
    "--color-success": ["#3F7A00", "#E6F29A"],
    "--color-on-success": ["#FFFFFF", "#2E1649"],
    "--color-success-muted": ["#F2F8C9", "#3A4224"],
    "--color-on-success-muted": ["#2E1649", "#F2F8C9"],
    "--color-warning": ["#FF9F7F", "#FF9F7F"],
    "--color-on-warning": ["#2E1649", "#2E1649"],
    "--color-warning-muted": ["#FFE6DC", "#4A2D2A"],
    "--color-on-warning-muted": ["#2E1649", "#FFE6DC"],
    "--color-info": ["#7C5CEB", "#A98BF7"],
    "--color-on-info": ["#FFFFFF", "#1A1225"],
    "--color-info-muted": ["#F1E8FC", "#352752"],
    "--color-on-info-muted": ["#2E1649", "#F1E8FC"],
    "--color-error": ["#B3261E", "#FFB4AB"],
    "--color-on-error": ["#FFFFFF", "#1A1225"],
    "--color-error-muted": ["#FCE4E2", "#4A2226"],
    "--color-on-error-muted": ["#7A1610", "#FFDAD5"],
    // Brand pastels as Astryx hue families: soft fill, strong fill, readable text on both.
    // green = lime (confirmed shared time), purple = lilac, orange = coral, blue = sky, yellow = cream.
    "--color-background-green": ["#F2F8C9", "#343C1C"],
    "--color-border-green": ["#C9D86A", "#6B7A2E"],
    "--color-icon-green": ["#4A6400", "#E6F29A"],
    "--color-text-green": ["#3B5000", "#EEF6B8"],
    "--color-background-purple": ["#F1E8FC", "#352752"],
    "--color-border-purple": ["#C9A7F2", "#6E58A0"],
    "--color-icon-purple": ["#5B3BA0", "#D9C2F7"],
    "--color-text-purple": ["#4A2E86", "#E6D7FA"],
    "--color-background-orange": ["#FFE6DC", "#4A2D2A"],
    "--color-border-orange": ["#FF9F7F", "#A2584A"],
    "--color-icon-orange": ["#A2401F", "#FFC1AC"],
    "--color-text-orange": ["#8A3517", "#FFD3C4"],
    "--color-background-blue": ["#E1F3FC", "#213A4A"],
    "--color-border-blue": ["#ADE4FB", "#3F6F88"],
    "--color-icon-blue": ["#1D5F80", "#BFEAFC"],
    "--color-text-blue": ["#174E69", "#D3F0FD"],
    "--color-background-yellow": ["#FDEDC5", "#45391F"],
    "--color-border-yellow": ["#F0CF7A", "#8C7337"],
    "--color-icon-yellow": ["#7A5A00", "#FBE3A6"],
    "--color-text-yellow": ["#664A00", "#FDEDC5"],
  },
});
