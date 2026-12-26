/**
 * WeCanWhen brand v2 as an Astryx theme (docs/brand/BRAND-V2.md): deep plum ink,
 * lilac, lime for confirmed shared time, coral, sky, on a warm off-white page.
 * Figtree headings (from Neutral), Inter body. Rounder shapes. Motion (WCW-072,
 * founder 2026-12-15: canned bounce and clipped timings felt "forced"): Astryx's
 * own standard character, which decelerates without overshoot (bounce is kept
 * for moments with momentum or a payoff, in app CSS), and full-length panel and
 * sheet timings (Astryx core's medium/slow bands); presses stay quick.
 * Every pair below keeps text at 4.5:1 or more on its fill.
 */
import { defineTheme } from "@astryxdesign/core/theme";
import { neutralTheme } from "@astryxdesign/theme-neutral/built";

export const colorModes = ["light", "dark"];

/*
 * Depth (WCW-070). One elevation scale, lit from above like paper on a desk:
 * a tight contact shadow, a soft key shadow and a wide ambient one, all tinted
 * with the plum ink in light (never grey) and near-black in dark, plus a 1 px
 * rim light along the top edge so a surface reads as a material, not a flat
 * fill. Every level has the same four layers (contact, key, ambient, inset
 * rim), so a change of level, or a press, interpolates smoothly.
 * Shadows only, never background images: text stays on a plain fill, so the
 * contrast guard (e2e/contrast.cjs) still measures every card.
 */
const ink = (a: number) => `rgba(46, 22, 73, ${a})`;
const night = (a: number) => `rgba(8, 4, 14, ${a})`;
const lit = (a: number) => `rgba(255, 255, 255, ${a})`;
const ld = (light: string, dark: string) => `light-dark(${light}, ${dark})`;
const depth = {
  low: [
    `0 1px 1px ${ld(ink(0.06), night(0.5))}`,
    `0 3px 8px -2px ${ld(ink(0.09), night(0.45))}`,
    `0 16px 32px -14px ${ld(ink(0.3), night(0.75))}`,
    `inset 0 1px 0 ${ld(lit(0.6), lit(0.09))}`,
  ],
  med: [
    `0 1px 2px ${ld(ink(0.08), night(0.5))}`,
    `0 8px 18px -6px ${ld(ink(0.12), night(0.5))}`,
    `0 24px 48px -18px ${ld(ink(0.34), night(0.8))}`,
    `inset 0 1px 0 ${ld(lit(0.75), lit(0.11))}`,
  ],
  high: [
    `0 2px 4px ${ld(ink(0.06), night(0.4))}`,
    `0 12px 28px -8px ${ld(ink(0.14), night(0.5))}`,
    `0 36px 72px -20px ${ld(ink(0.34), night(0.75))}`,
    `inset 0 1px 0 ${ld(lit(0.85), lit(0.1))}`,
  ],
  // Pressed: the surface meets the page. Key and ambient collapse, the rim
  // turns into a faint inner shade along the top.
  pressed: [
    `0 0 1px ${ld(ink(0.08), night(0.45))}`,
    `0 1px 2px -1px ${ld(ink(0.06), night(0.3))}`,
    `0 2px 4px -4px ${ld(ink(0), night(0))}`,
    `inset 0 1px 2px ${ld(ink(0.08), night(0.35))}`,
  ],
  // The accent button and the tab bar's + key: a coloured key shadow in light,
  // a lit top edge and a darker bottom edge so it reads as a raised key.
  accent: [
    `0 1px 1px ${ld(ink(0.18), night(0.5))}`,
    `0 6px 14px -6px ${ld("color-mix(in oklch, var(--color-accent) 70%, transparent)", night(0.6))}`,
    `inset 0 1px 0 ${ld(lit(0.22), lit(0.5))}`,
    `inset 0 -2px 0 ${ld(night(0.18), ink(0.16))}`,
  ],
  accentPressed: [
    `0 0 1px ${ld(ink(0.2), night(0.5))}`,
    `0 2px 4px -3px ${ld("color-mix(in oklch, var(--color-accent) 50%, transparent)", night(0.4))}`,
    `inset 0 1px 2px ${ld(night(0.2), ink(0.2))}`,
    `inset 0 -1px 0 ${ld(lit(0.08), lit(0.2))}`,
  ],
  // Small pastel tiles (dates, initials, icons): a glazed bevel, no drop shadow.
  bevel: [
    `inset 0 1px 0 ${ld(lit(0.55), lit(0.08))}`,
    `inset 0 -1px 0 ${ld(ink(0.07), night(0.3))}`,
  ],
  // The second button on a screen: clear glass with an edge all the way round, so it reads as
  // something to press over any part of the wallpaper (WCW-220).
  button: [
    `0 1px 2px ${ld(ink(0.08), night(0.45))}`,
    `0 6px 14px -8px ${ld(ink(0.3), night(0.7))}`,
    `inset 0 0 0 1px ${ld(ink(0.14), lit(0.16))}`,
    `inset 0 1px 0 1px ${ld(lit(0.9), lit(0.08))}`,
  ],
  // Wells (muted cards, tracks): pressed into the page.
  recessed: [
    `inset 0 1px 2px ${ld(ink(0.07), night(0.35))}`,
    `inset 0 -1px 0 ${ld(lit(0.6), lit(0.04))}`,
  ],
};
const shadow = (layers: string[]) => layers.join(", ");

/*
 * Glass (WCW-076), after Apple's Liquid Glass: floating chrome (tab bar,
 * sheets, popovers) is a tinted, blurred, saturated pane with a bright edge and
 * a soft specular sheen from above. Thin glass for the tab bar, thick glass
 * where there is more text to read. globals.css swaps both for the opaque
 * surface under prefers-reduced-transparency and where backdrop-filter is
 * missing.
 */
const glass = {
  fill: "color-mix(in oklch, var(--color-background-surface) 74%, transparent)",
  thick: "color-mix(in oklch, var(--color-background-surface) 86%, transparent)",
  // Menus are words to read quickly, over other words: only a breath of glass (WCW-220). A menu sits
  // inside its card, and a browser doesn't blur what is in the same pane, so rows showed through.
  menu: "color-mix(in oklch, var(--color-background-popover) 97%, transparent)",
  filter: "blur(24px) saturate(1.8)",
  edge: [
    `inset 0 0 0 1px ${ld(lit(0.55), lit(0.1))}`,
    `inset 0 1px 0 ${ld(lit(0.95), lit(0.18))}`,
  ],
  sheen: `linear-gradient(180deg, ${ld(lit(0.5), lit(0.07))}, ${ld(lit(0), lit(0))} 55%)`,
};
// The planner's press is in src/app/app/press.css (WCW-219); this is the same dip for pages without it.
const press = "transform var(--duration-fast, 150ms) var(--ease-standard, ease), box-shadow var(--duration-fast, 150ms) var(--ease-standard, ease), background-color var(--duration-fast, 150ms) ease, color var(--duration-fast, 150ms) ease, opacity var(--duration-fast, 150ms) ease";

// Titles of two lines sit together as one title (WCW-220): the scale's own leading is for reading text.
// Not tighter: Czech capitals carry marks (Č, Ž, Ů) that need the room.
const titleLeading = {
  "--text-display-1-leading": "1.12",
  "--text-display-2-leading": "1.15",
  "--text-display-3-leading": "1.2",
  "--text-heading-1-leading": "1.2",
  "--text-heading-2-leading": "1.28",
} as const;

export const wecanwhenTheme = defineTheme({
  name: "wecanwhen",
  extends: neutralTheme,
  typography: {
    body: { family: "var(--font-inter)", fallbacks: "Inter, system-ui, -apple-system, sans-serif" },
    heading: { family: "var(--font-display-face)", fallbacks: "Figtree, system-ui, sans-serif" },
  },
  radius: { base: 6, multiplier: 1.6 },
  motion: { tempo: 1, character: "standard", fast: 150, medium: 410, slow: 975, ratio: 0.75 },
  // Phones and tablets get a type scale of their own, which brings its reading leading back (WCW-226).
  adaptations: { rules: [{ when: { width: { below: "lg" }, pointer: "coarse" }, value: { tokens: titleLeading } }] },
  components: {
    // Depth (WCW-070): cards sit just above the page; overlays float higher.
    card: {
      base: { boxShadow: "var(--shadow-low)" },
      "elevation:med": { boxShadow: "var(--shadow-med)" },
      "elevation:high": { boxShadow: "var(--shadow-high)" },
      "variant:muted": { boxShadow: "var(--shadow-recessed)" },
      "variant:transparent": { boxShadow: "none" },
    },
    // Tappable cards press into the page and come back up.
    "clickable-card": {
      base: { boxShadow: "var(--shadow-low)", transition: press, ":active": { boxShadow: "var(--shadow-pressed)", transform: "scale(0.98)" } },
      "variant:muted": { boxShadow: "var(--shadow-recessed)" },
      "variant:transparent": { boxShadow: "none" },
    },
    "bottom-sheet": { base: { boxShadow: "var(--shadow-high)", backgroundColor: "var(--glass-fill-thick)", backdropFilter: "var(--glass-filter)" } },
    // A question over the screen reads like a menu, not like a card: the words under it showed through (WCW-248).
    dialog: { base: { boxShadow: "var(--shadow-high)", backgroundColor: "var(--glass-fill-menu)", backdropFilter: "var(--glass-filter)" } },
    popover: { base: { boxShadow: "var(--shadow-med)", backgroundColor: "var(--glass-fill-menu)", backdropFilter: "var(--glass-filter)" } },
    button: {
      "variant:primary": { boxShadow: "var(--shadow-accent)", transition: press, ":active": { boxShadow: "var(--shadow-accent-pressed)", transform: "scale(0.97)" }, ":disabled": { boxShadow: "none", transform: "none" } },
      // Astryx's own fill is a thin grey: over the wallpaper it looked switched off (WCW-220).
      "variant:secondary": { backgroundColor: "var(--button-glass)", boxShadow: "var(--shadow-button)", transition: press, ":active": { boxShadow: "var(--shadow-pressed)", transform: "scale(0.97)" }, ":disabled": { boxShadow: "none", transform: "none" } },
    },
    // The selected segment is a raised thumb on a recessed track.
    "segmented-control": { base: { boxShadow: "var(--shadow-recessed)" } },
    "segmented-control-item": { selected: { boxShadow: "var(--shadow-low)" } },
    // Unpressed toggles read as chips (an outline says "tap me": affordance); pressed fills with the accent.
    "toggle-button": {
      base: { borderWidth: "1px", borderStyle: "solid", borderColor: "var(--color-border-emphasized)", backgroundColor: "var(--color-background-surface)", borderRadius: "999px" },
      isPressed: { borderColor: "transparent", backgroundColor: "var(--color-accent)", color: "var(--color-on-accent)" },
    },
  },
  tokens: {
    ...titleLeading,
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
    // Elevation scale (see `depth` above).
    "--shadow-low": shadow(depth.low),
    "--shadow-med": shadow(depth.med),
    "--shadow-high": shadow(depth.high),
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
    // At night lime on its own dark shade is a muddy olive: lime ink on pine, as Today has it (WCW-220).
    "--color-background-green": ["#F2F8C9", "#12372A"],
    "--color-border-green": ["#C9D86A", "#6D853F"],
    "--color-icon-green": ["#4A6400", "#DDEB8A"],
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
  // Depth roles the core scale has no name for; app CSS reads them too.
  localTokens: {
    "--shadow-pressed": shadow(depth.pressed),
    "--shadow-accent": shadow(depth.accent),
    "--shadow-accent-pressed": shadow(depth.accentPressed),
    "--shadow-bevel": shadow(depth.bevel),
    "--shadow-recessed": shadow(depth.recessed),
    "--shadow-button": shadow(depth.button),
    "--button-glass": ld(lit(0.78), lit(0.1)),
    "--glass-fill": glass.fill,
    "--glass-fill-thick": glass.thick,
    "--glass-fill-menu": glass.menu,
    "--glass-filter": glass.filter,
    "--glass-edge": shadow(glass.edge),
    "--glass-sheen": glass.sheen,
  },
});
