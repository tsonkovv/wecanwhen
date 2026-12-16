import { Landing } from "@/components/landing/Landing";
import { landingMetadata } from "@/lib/site/meta";
import "@astryxdesign/core/reset.css";
import "@astryxdesign/core/astryx.css";
import "./landing.css";
import "./motion.css";

export const metadata = landingMetadata("en");

export default function Home() {
  return <Landing lang="en" />;
}
