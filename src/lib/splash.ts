/**
 * iPhone launch screens (apple-touch-startup-image), portrait, light and dark.
 * iOS only uses one whose media query matches the device exactly, so each
 * current screen size is listed. PNGs are made by scripts/splash-images.mjs.
 */
const sizes: [w: number, h: number, dpr: number][] = [
  [440, 956, 3], // 16 Pro Max
  [402, 874, 3], // 16 Pro
  [430, 932, 3], // 14 Pro Max, 15 Plus/Pro Max, 16 Plus
  [393, 852, 3], // 14 Pro, 15, 15 Pro, 16
  [428, 926, 3], // 12/13 Pro Max, 14 Plus
  [390, 844, 3], // 12, 13, 14, 16e
  [375, 812, 3], // X, XS, 11 Pro, 12/13 mini
  [414, 896, 3], // XS Max, 11 Pro Max
  [414, 896, 2], // XR, 11
  [375, 667, 2], // SE 2nd/3rd gen, 8
];

export const SPLASH = sizes.map(([w, h, dpr]) => ({
  w, h, dpr,
  file: (mode: "light" | "dark") => `splash-${w * dpr}x${h * dpr}-${mode}.png`,
}));

/** <link rel="apple-touch-startup-image"> entries for the root layout. */
export const splashLinks = SPLASH.flatMap((s) =>
  (["light", "dark"] as const).map((mode) => ({
    href: `/splash/${s.file(mode)}`,
    media: `(device-width: ${s.w}px) and (device-height: ${s.h}px) and (-webkit-device-pixel-ratio: ${s.dpr}) and (orientation: portrait) and (prefers-color-scheme: ${mode})`,
  })),
);
