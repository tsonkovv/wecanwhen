import type { Metadata } from "next";
import { GuestVote } from "@/components/vote/GuestVote";
import { BRAND } from "@/lib/brand";
import "../t/together.css";
import "./vote.css";
import "../site.css";

// The poll's token is in the link's #fragment, which browsers never send to the server,
// so this prerendered page is the same for everyone and link previews show no question.
export const metadata: Metadata = {
  title: "Your vote", // the layout adds the app's name
  description: "Tap your answer and type your name. No app, no sign-up.",
  robots: { index: false, follow: false },
  openGraph: {
    type: "website",
    siteName: BRAND.name,
    title: "You're invited to vote",
    description: "Tap your answer and type your name. No app, no sign-up.",
    images: [{ url: "/og/vote.png", width: 1200, height: 630, alt: `Vote by ${BRAND.name}` }],
  },
  twitter: { card: "summary_large_image", images: ["/og/vote.png"] },
};

export default function VotePage() {
  return <GuestVote />;
}
