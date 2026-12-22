import type { Metadata, Viewport } from "next";
import { Figtree, Inter } from "next/font/google";
import { ErrorCapture } from "@/components/ErrorCapture";
import { ChannelArrival } from "@/components/growth/ChannelArrival";
import { AnalyticsConsent } from "@/components/growth/AnalyticsConsent";
import { ServiceWorker } from "@/components/ServiceWorker";
import { BRAND } from "@/lib/brand";
import { splashLinks } from "@/lib/splash";
import { APP_PORT_BOOT } from "@/lib/appPort";
import "./globals.css";

// Both fonts are SIL Open Font License; self-hosted at build by next/font.
// Figtree stands in for Satoshi (board heading font): same geometric feel, clean punctuation.
const display = Figtree({ variable: "--font-display-face", subsets: ["latin", "latin-ext"], weight: ["600", "700", "800"] });
const inter = Inter({ variable: "--font-inter", subsets: ["latin", "latin-ext"] });
// Ukrainian (WCW-099): Figtree and the preloaded Inter files have no Cyrillic. This copy
// is never preloaded and is fetched only once a Cyrillic page asks for it (globals.css :lang(uk)).
const interCyrillic = Inter({ variable: "--font-inter-cyrillic", subsets: ["latin", "latin-ext", "cyrillic"], preload: false });

// Must match ThemeControl's storage key and src/lib/prefs.ts. Applies a saved theme,
// accent colour, text size and motion choice before first paint (no flash).
// Paint the canvas colour before any stylesheet arrives: no white flash on launch,
// in light, system dark or the app's own Dark setting (data-theme is set by themeBoot).
const canvasBoot = `html{background:${BRAND.canvasLight}}@media (prefers-color-scheme:dark){html:not([data-theme=light]){background:${BRAND.canvasDark}}}html[data-theme=dark]{background:${BRAND.canvasDark}}`;

const themeBoot = `try{var d=document.documentElement,t=localStorage.getItem("wcw-theme");if(t==="light"||t==="dark")d.setAttribute("data-theme",t);var p=JSON.parse(localStorage.getItem("wcw-prefs")||"{}")||{};if(/^(ocean|forest|coral|rose|graphite)$/.test(p.accent))d.setAttribute("data-accent",p.accent);if(/^(dusk|meadow|sky|sand)$/.test(p.look))d.setAttribute("data-look",p.look);if(/^(s|l|xl)$/.test(p.textSize))d.setAttribute("data-text",p.textSize);if(p.motion==="reduced")d.setAttribute("data-motion","reduced")}catch(e){}`;

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: { default: BRAND.name, template: `%s · ${BRAND.name}` },
  description: BRAND.description,
  applicationName: BRAND.name,
  // startupImage: iPhone launch screens, so a Home Screen launch never opens on blank white.
  appleWebApp: { capable: true, title: BRAND.name, statusBarStyle: "default", startupImage: splashLinks.map((l) => ({ url: l.href, media: l.media })) },
  icons: {
    icon: [{ url: "/icons/icon.svg", type: "image/svg+xml" }, { url: "/icons/icon-192.png", sizes: "192x192" }],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: BRAND.canvasLight },
    { media: "(prefers-color-scheme: dark)", color: BRAND.canvasDark },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${inter.variable} ${interCyrillic.variable}`} suppressHydrationWarning>
      <head>
        <style dangerouslySetInnerHTML={{ __html: canvasBoot }} />
        <script dangerouslySetInnerHTML={{ __html: themeBoot }} />
        <script dangerouslySetInnerHTML={{ __html: APP_PORT_BOOT }} />
      </head>
      <body>
        {children}
        <ServiceWorker />
        <ErrorCapture />
        <ChannelArrival />
        <AnalyticsConsent />
      </body>
    </html>
  );
}
