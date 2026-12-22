import type { Metadata } from "next";
import { OfflineText } from "@/components/OfflineText";
export const metadata: Metadata = { title: "Offline" };
export default function Offline() {
  return (
    <main className="main">
      <OfflineText />
    </main>
  );
}
