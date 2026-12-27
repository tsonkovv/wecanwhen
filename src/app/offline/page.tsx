import type { Metadata } from "next";
import { OfflineText } from "@/components/OfflineText";
import { offlineWords } from "@/components/rootWords";
import "../site.css";
export const metadata: Metadata = { title: "Offline" };
export default function Offline() {
  return (
    <div className="site">
      <main className="main">
        <OfflineText words={offlineWords} />
      </main>
    </div>
  );
}
