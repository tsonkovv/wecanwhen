import "@astryxdesign/core/reset.css";
import "@astryxdesign/core/astryx.css";
import "./shell.css";
import "./press.css";
import "./moments.css";
import "./launch.css";
import type { Metadata } from "next";
import { Nav } from "@/components/Nav";
import { Main } from "@/components/ui/Glide";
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
import { LogWatch } from "@/components/app/LogWatch";
import { RotaAutofill } from "@/components/app/RotaAutofill";
import { InstallWatch } from "@/components/today/InstallCard";
import { BadgeWatch } from "@/components/app/BadgeWatch";
import { CurrencyStart } from "@/components/app/CurrencyStart";
import { SkipLink } from "@/components/app/SkipLink";
import { ShareCards } from "@/components/app/ShareCards";
import { OfflineReady } from "@/components/app/OfflineReady";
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
          <Main>
            <SaveWarning />
            <AppGate><PageTransition>{children}</PageTransition></AppGate>
          </Main>
          <Guide />
          <Tips />
          <NotifyAsk />
          <Suspense fallback={null}><JoinMoments /></Suspense>
          <ProMoments />
          <LogWatch />
          <RotaAutofill />
          <InstallWatch />
          <BadgeWatch />
          <CurrencyStart />
          <ShareCards />
          <OfflineReady />
        </div>
      </AddProvider>
    </AstryxRoot>
  );
}
