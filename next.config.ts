import type { NextConfig } from "next";

/**
 * Static export: the release build is plain HTML/CSS/JS served by Hostinger
 * (Apache). All routes are prerendered; private data lives on the device.
 * HTTP headers (security, service worker) are set in public/.htaccess because
 * `headers()` is not available in static exports.
 * Cache Components / Partial Prefetching are not supported with `output: "export"`.
 */
const nextConfig: NextConfig = {
  output: "export",
  images: { unoptimized: true },
  /**
   * Code that only mentions Node's Buffer makes the build send a copy of it (22 KB) to the browser. Supabase's
   * file storage does, for the one case "if there is a Buffer": here there is none, and it uses btoa (WCW-269).
   */
  turbopack: { resolveAlias: { "next/dist/compiled/buffer": { browser: "./src/lib/noBuffer.ts" } } },
  // Release version shown in You → About this version; set by the Release workflow.
  env: { NEXT_PUBLIC_APP_VERSION: process.env.APP_VERSION || "dev" },
};

export default nextConfig;
