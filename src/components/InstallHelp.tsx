"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { InAppBrowserNotice } from "@/components/InAppBrowserNotice";
import { PageHeader } from "@/components/ui/kit";
import { tr, trNode, useI18n } from "@/lib/i18n";
import { INSTALL_STEPS } from "@/lib/guideContent";
import { browserHere } from "@/lib/installAha";
import "@/components/ui/refine.css";

type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
type Platform = "ios" | "android" | "desktop";

/**
 * iOS has no install prompt: show the real Safari steps. Elsewhere use the
 * browser's beforeinstallprompt only when it actually fires. No fake prompt.
 * The detected platform is preselected (Hick's law: one set of steps at a time),
 * and the others are one tap away for someone helping a friend.
 */
const noop = () => () => {};
function detectPlatform(): Platform {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return ios ? "ios" : /Android/.test(ua) ? "android" : "desktop";
}
function detectStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

const b = (t: string) => <strong>{t}</strong>;
/** Menu names are what the phone shows in its own language, so they go through tr() too. */
const steps = (p: Platform): React.ReactNode[] => ({
  ios: [
    trNode("Open this page in {safari}.", { safari: b("Safari") }),
    trNode("Tap {more} or {share} (the square with an arrow).", { more: b("⋯"), share: b(tr("Share")) }),
    trNode("Tap {share} if needed, then {add}.", { share: b(tr("Share")), add: b(tr("Add to Home Screen")) }),
    trNode("Keep {webapp} on, then tap {add}.", { webapp: b(tr("Open as Web App")), add: b(tr("Add")) }),
    // iPhone gives the Home Screen app its own storage, so a Safari sign-in does not carry over (WCW-097).
    tr("Open WeCanWhen from the Home Screen and sign in there. It asks for one emailed code the first time, even if you are signed in here."),
  ],
  android: [
    trNode("Open this page in {chrome}.", { chrome: b("Chrome") }),
    trNode("Tap the {menu} menu.", { menu: b("⋮") }),
    trNode("Choose {install} (or {add}).", { install: b(tr("Install app")), add: b(tr("Add to Home screen")) }),
  ],
  desktop: [
    trNode("Open this page in {chrome} or {edge}.", { chrome: b("Chrome"), edge: b("Edge") }),
    trNode("Click the {icon} at the right of the address bar.", { icon: b(tr("install icon")) }),
    trNode("Choose {install}. Other browsers: keep using it in a tab.", { install: b(tr("Install")) }),
  ],
})[p];

/** The install page's title, here so it follows the app language (the page itself is static). */
export function InstallHeader() {
  useI18n();
  return <PageHeader title={tr("Put WeCanWhen on your home screen")} subtitle={tr("Opens full screen like any app. No app store, no download size, works offline.")} />;
}

export function InstallHelp() {
  const detected = useSyncExternalStore(noop, detectPlatform, () => "desktop" as Platform);
  const standalone = useSyncExternalStore(noop, detectStandalone, () => false);
  const [picked, setPicked] = useState<Platform | null>(null);
  const [bip, setBip] = useState<BIPEvent | null>(null);
  const [installed, setInstalled] = useState<boolean | null>(null);
  const platform = picked ?? detected;
  // WCW-205: on this phone's own tab, Chrome, Edge or Firefox on iPhone (and Samsung Internet,
  // Firefox or Edge on Android) get their own browser's steps, not "open Safari / Chrome".
  const browser = useSyncExternalStore(noop, browserHere, () => "desktop-other" as const);
  const own = platform === detected && ["ios-chrome", "ios-edge", "ios-firefox", "android-samsung", "android-firefox", "android-edge"].includes(browser);
  useI18n();

  useEffect(() => {
    const onBip = (e: Event) => {
      e.preventDefault();
      setBip(e as BIPEvent);
    };
    window.addEventListener("beforeinstallprompt", onBip);
    return () => window.removeEventListener("beforeinstallprompt", onBip);
  }, []);

  if (standalone || installed) {
    return (
      <Card>
        <HStack gap={3} vAlign="center">
          <span className="success-pop"><Icon icon={glyph("checkCircle")} color="success" size="lg" /></span>
          <Text role="status" weight="semibold" textWrap="pretty">
            {standalone ? tr("WeCanWhen is installed and running as an app on this device.") : tr("Installed. Open WeCanWhen from your home screen.")}
          </Text>
        </HStack>
      </Card>
    );
  }

  return (
    <VStack gap={4}>
      <InAppBrowserNotice reason="install" />
      {bip && platform === detected && (
        <Button
          variant="primary"
          size="lg"
          width="100%"
          label={tr("Install WeCanWhen")}
          icon={<Icon icon={glyph("download")} />}
          clickAction={async () => {
            await bip.prompt();
            const c = await bip.userChoice;
            setBip(null);
            setInstalled(c.outcome === "accepted" ? true : false);
          }}
        />
      )}
      {installed === false && <Text role="status" color="secondary">{tr("No problem, it works in the browser too.")}</Text>}

      <SegmentedControl label={tr("Device")} value={platform} onChange={(v) => setPicked(v as Platform)} layout="fill">
        <SegmentedControlItem value="ios" label="iPhone" />
        <SegmentedControlItem value="android" label="Android" />
        <SegmentedControlItem value="desktop" label={tr("Computer")} />
      </SegmentedControl>

      <Card>
        <ol className="steps" aria-label={platform === "ios" ? tr("Install steps for iPhone") : platform === "android" ? tr("Install steps for Android") : tr("Install steps for a computer")}>
          {own
            ? [...INSTALL_STEPS[browser].map((l) => tr(l)), ...(platform === "ios" ? [steps("ios")[4]] : [])].map((s, i) => <li key={i}><Text>{s}</Text></li>)
            : steps(platform).map((s, i) => <li key={i}><Text>{s}</Text></li>)}
        </ol>
      </Card>
      <Text type="supporting" color="secondary">{tr("Installing is optional. Invites, polls and RSVPs work in any browser.")}</Text>
    </VStack>
  );
}
