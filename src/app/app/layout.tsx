import "@astryxdesign/core/reset.css";
import "@astryxdesign/core/astryx.css";
import "./shell.css";
import "./moments.css";
import "./launch.css";
import type { Metadata } from "next";
import { Nav } from "@/components/Nav";
import { AppGate } from "@/components/app/AppGate";
import { CloudSync } from "@/components/app/CloudSync";
import { PageTransition } from "@/components/app/PageTransition";
import { AstryxRoot } from "@/components/app/AstryxRoot";
import { AddProvider } from "@/components/app/add/AddSheet";
import { SaveWarning } from "@/components/app/SaveWarning";
import { Guide } from "@/components/app/Guide";
import { Tips } from "@/components/app/Tips";
import { NotifyAsk } from "@/components/app/NotifyAsk";
import { StartScreen } from "@/components/app/StartScreen";
import { LaunchCurtain } from "@/components/app/LaunchCurtain";
import { JoinMoments } from "@/components/app/JoinMoments";
import { ProMoments } from "@/components/app/ProMoments";
import { RotaAutofill } from "@/components/app/RotaAutofill";
import { InstallWatch } from "@/components/today/InstallCard";
import { BadgeWatch } from "@/components/app/BadgeWatch";
import { CurrencyStart } from "@/components/app/CurrencyStart";
import { SkipLink } from "@/components/app/SkipLink";
import { Suspense } from "react";

export const metadata: Metadata = {
  title: { default: "Today", template: "%s · WeCanWhen" },
  robots: { index: false, follow: false },
};

export default function AppLayout({ children }: LayoutProps<"/app">) {
  return (
    <AstryxRoot>
      <LaunchCurtain />
      <AddProvider>
        <div className="shell">
          <SkipLink />
          <Nav />
          <CloudSync />
          <StartScreen />
          <main id="main" className="main">
            <SaveWarning />
            <AppGate><PageTransition>{children}</PageTransition></AppGate>
          </main>
          <Guide />
          <Tips />
          <NotifyAsk />
          <Suspense fallback={null}><JoinMoments /></Suspense>
          <ProMoments />
          <RotaAutofill />
          <InstallWatch />
          <BadgeWatch />
          <CurrencyStart />
        </div>
      </AddProvider>
    </AstryxRoot>
  );
}
