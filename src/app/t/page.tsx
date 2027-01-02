import type { Metadata } from "next";
import { PageTools } from "@/components/landing/PageTools";
import { FreeTogether } from "@/components/together/FreeTogether";
import { BRAND } from "@/lib/brand";
import "./together.css";
import "../site.css";

// The week itself is in the link's #fragment, which browsers never send to the server,
// so this prerendered page is the same for everyone and link previews show no names.
export const metadata: Metadata = {
  title: "When are we free? · Free Together",
  description: `Got a link? Tap when you’re usually free and see your overlap. Answer in 10 seconds, no account, no app. By ${BRAND.name}.`,
  alternates: { canonical: "/t", types: { "text/markdown": "/t.md" } },
  openGraph: {
    type: "website",
    url: "/t",
    siteName: BRAND.name,
    title: "When are we both free this week?",
    description: "Answer in 10 seconds. No account, no app. Their times stay hidden until you answer.",
    images: [{ url: "/og/together.png", width: 1200, height: 630, alt: "When are we both free this week? Free Together by WeCanWhen" }],
  },
  twitter: { card: "summary_large_image", title: "When are we both free this week?", description: "Answer in 10 seconds. No account, no app.", images: ["/og/together.png"] },
};

export default function FreeTogetherPage() {
  return <><PageTools /><FreeTogether /></>;
}
