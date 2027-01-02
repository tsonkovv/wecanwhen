import type { Metadata } from "next";
import { HelpCentre } from "@/components/app/HelpCentre";

export const metadata: Metadata = { title: "Help" };

export default function HelpPage() {
  return <HelpCentre />;
}
