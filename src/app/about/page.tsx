import { AboutPage, aboutMetadata } from "@/components/landing/AboutPage";

// WCW-264: in English; the other languages are in src/app/[lang]/about.
export const metadata = aboutMetadata("en");

export default function About() {
  return <AboutPage lang="en" />;
}
