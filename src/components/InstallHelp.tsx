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

const steps: Record<Platform, React.ReactNode[]> = {
  ios: [
    <>Open this page in <strong>Safari</strong>.</>,
    <>Tap <strong>⋯</strong> or <strong>Share</strong> (the square with an arrow).</>,
    <>Tap <strong>Share</strong> if needed, then <strong>Add to Home Screen</strong>.</>,
    <>Keep <strong>Open as Web App</strong> on, then tap <strong>Add</strong>.</>,
    // iPhone gives the Home Screen app its own storage, so a Safari sign-in does not carry over (WCW-097).
    <>Open WeCanWhen from the Home Screen and sign in there. It asks for one emailed code the first time, even if you are signed in here.</>,
  ],
  android: [
    <>Open this page in <strong>Chrome</strong>.</>,
    <>Tap the <strong>⋮</strong> menu.</>,
    <>Choose <strong>Install app</strong> (or <strong>Add to Home screen</strong>).</>,
  ],
  desktop: [
    <>Open this page in <strong>Chrome</strong> or <strong>Edge</strong>.</>,
    <>Click the <strong>install icon</strong> at the right of the address bar.</>,
    <>Choose <strong>Install</strong>. Other browsers: keep using it in a tab.</>,
  ],
};

export function InstallHelp() {
  const detected = useSyncExternalStore(noop, detectPlatform, () => "desktop" as Platform);
  const standalone = useSyncExternalStore(noop, detectStandalone, () => false);
  const [picked, setPicked] = useState<Platform | null>(null);
  const [bip, setBip] = useState<BIPEvent | null>(null);
  const [installed, setInstalled] = useState<boolean | null>(null);
  const platform = picked ?? detected;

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
            {standalone ? "WeCanWhen is installed and running as an app on this device." : "Installed. Open WeCanWhen from your home screen."}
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
          label="Install WeCanWhen"
          icon={<Icon icon={glyph("download")} />}
          clickAction={async () => {
            await bip.prompt();
            const c = await bip.userChoice;
            setBip(null);
            setInstalled(c.outcome === "accepted" ? true : false);
          }}
        />
      )}
      {installed === false && <Text role="status" color="secondary">No problem, it works in the browser too.</Text>}

      <SegmentedControl label="Device" value={platform} onChange={(v) => setPicked(v as Platform)} layout="fill">
        <SegmentedControlItem value="ios" label="iPhone" />
        <SegmentedControlItem value="android" label="Android" />
        <SegmentedControlItem value="desktop" label="Computer" />
      </SegmentedControl>

      <Card>
        <ol className="steps" aria-label={`Install steps for ${platform === "ios" ? "iPhone" : platform === "android" ? "Android" : "a computer"}`}>
          {steps[platform].map((s, i) => <li key={i}><Text>{s}</Text></li>)}
        </ol>
      </Card>
      <Text type="supporting" color="secondary">Installing is optional. Invites, polls and RSVPs work in any browser.</Text>
    </VStack>
  );
}
