import type { Metadata } from "next";
import { TipsList } from "@/components/app/TipsList";

export const metadata: Metadata = { title: "Tips" };

export default function TipsPage() {
  return <TipsList />;
}
