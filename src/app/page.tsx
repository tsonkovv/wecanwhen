import { Landing } from "@/components/landing/Landing";
import { landingMetadata } from "@/lib/site/meta";
import "./site.css";
import "./landing.css";
import "./motion.css";

export const metadata = landingMetadata("en");

export default function Home() {
  return <Landing lang="en" />;
}
