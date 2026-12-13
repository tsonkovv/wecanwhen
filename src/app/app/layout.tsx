import type { Metadata } from "next";
import { Nav } from "@/components/Nav";
import { AppGate } from "@/components/app/AppGate";
import { CloudSync } from "@/components/app/CloudSync";
import { PageTransition } from "@/components/app/PageTransition";

export const metadata: Metadata = {
  title: { default: "Today", template: "%s · WeCanWhen" },
  robots: { index: false, follow: false },
};

export default function AppLayout({ children }: LayoutProps<"/app">) {
  return (
    <div className="shell">
      <a href="#main" className="sr-only">Skip to content</a>
      <Nav />
      <CloudSync />
      <main id="main" className="main">
        <AppGate><PageTransition>{children}</PageTransition></AppGate>
      </main>
    </div>
  );
}
