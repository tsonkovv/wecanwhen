import type { Metadata } from "next";
import { FreeTogether } from "@/components/together/FreeTogether";
import { BRAND } from "@/lib/brand";
import "./together.css";

// The week itself is in the link's #fragment, which browsers never send to the server,
// so this prerendered page is the same for everyone and link previews show no names.
export const metadata: Metadata = {
  title: "When are we free? · Free Together",
  description: `Tap when you’re free this week, send one link, and see when you’re free together. No app, no sign-up. By ${BRAND.name}.`,
  alternates: { canonical: "/t" },
  openGraph: {
    type: "website",
    url: "/t",
    siteName: BRAND.name,
    title: "When are we both free this week?",
    description: "Tap yours, it takes 30 seconds. No app, no sign-up.",
    images: [{ url: "/og/together.png", width: 1200, height: 630, alt: "When are we both free this week? Free Together by WeCanWhen" }],
  },
  twitter: { card: "summary_large_image", images: ["/og/together.png"] },
};

export default function FreeTogetherPage() {
  return <FreeTogether />;
}
