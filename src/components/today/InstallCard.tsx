"use client";
/**
 * Home Screen install on Today, after the aha (WCW-205, Muse queue item 14).
 * Shown only once this device has seen an overlap or turned one into a plan (rules in
 * lib/domain/install.ts), never in the installed app and never on a computer whose
 * browser can't install. One quiet card: the browser's own Install button where it has
 * one, otherwise this browser's steps (Safari's played demo only in Safari).
 * "Not now" waits 14 days, twice at most; the Install page in Settings is always there.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { StackItem } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { InstallCoach } from "@/components/app/InstallCoach";
import { Fold } from "@/components/ui/Fold";
import { Reflow } from "@/components/ui/Reflow";
import { glyph } from "@/components/ui/glyph";
import { Tile, useUndoToast } from "@/components/ui/kit";
import { shouldOfferInstall, week4Return } from "@/lib/domain/install";
import { browserHere, getInstallState, installNotNow, markInstalled, setInstallState, today, useInstallState } from "@/lib/installAha";
import { canPromptInstall, isStandalone, onInstallPromptChange, promptInstall } from "@/lib/installPrompt";
import { countFunnelStep } from "@/lib/togetherCount";
import { haptic, prefersReducedMotion } from "@/lib/prefs";
import { cloudEnabled } from "@/lib/cloud/client";
import { useAppState } from "@/lib/store";
import { tr } from "@/lib/i18n";

const noSub = () => () => {};

export function InstallCard() {
  return <Fold>{useCard()}</Fold>;
}

/** The card, or null when there is nothing to show; Fold sees to how it comes and goes. */
function useCard() {
  const st = useInstallState();
  const canPrompt = useSyncExternalStore(onInstallPromptChange, canPromptInstall, () => false);
  const standalone = useSyncExternalStore(noSub, isStandalone, () => true);
  const [browser] = useState(browserHere);
  const [day] = useState(today);
  const [open, setOpen] = useState(false);
  const undoToast = useUndoToast();
  const s = useAppState();
  const onlyHere = cloudEnabled && !!s && !s.cloud && s.spaces.some((x) => x.kind !== "personal");
  const show = shouldOfferInstall(st, { today: day, standalone, browser, canPrompt, onlyHere });

  useEffect(() => {
    if (show) countFunnelStep("install_offer_shown");
  }, [show]);
  // The steps unfold under the button, behind the tab bar when the card is low on the screen: the page comes up with
  // them, or the tap would seem to do nothing and the played steps would wait unseen (WCW-250).
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const calm = prefersReducedMotion();
    const t = setTimeout(() => card.current?.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" }), calm ? 0 : 280);
    return () => clearTimeout(t);
  }, [open]);
  if (!show) return null;

  const notNow = () => {
    haptic("soft");
    const before = getInstallState();
    installNotNow();
    undoToast(tr("Hidden for now. It’s always in Settings, under Install on your phone."), () => setInstallState(before));
  };
  const install = async () => {
    countFunnelStep("install_offer_tap");
    haptic("tap");
    if (canPrompt) {
      if (await promptInstall()) {
        haptic("success");
        markInstalled();
      }
      return;
    }
    setOpen((o) => !o);
  };

  return (
    <Card ref={card} padding={4} elevation="low" data-testid="install-card">
      <HStack gap={3} vAlign="start">
        <Tile hue="green"><Icon icon={glyph("download")} /></Tile>
        <StackItem size="fill">
          <Reflow isOpen>
          <VStack gap={2}>
            <VStack gap={0.5}>
              <Text weight="semibold">{tr("Keep your time together one tap away")}</Text>
              <Text color="secondary" textWrap="pretty">{tr("Put WeCanWhen on your Home Screen. It opens full screen and shows Today even without signal.")}</Text>
            </VStack>
            <HStack>
              <Button variant="secondary" label={canPrompt ? tr("Install") : open ? tr("Hide steps") : tr("Show me how")} onClick={install} aria-expanded={canPrompt ? undefined : open} />
            </HStack>
            {open && !canPrompt && <InstallCoach browser={browser} className="install-how" />}
          </VStack>
          </Reflow>
        </StackItem>
        <IconButton size="md" variant="ghost" label={tr("Not now")} icon={<Icon icon={glyph("x")} />} onClick={notNow} data-testid="install-card-hide" />
      </HStack>
    </Card>
  );
}

/**
 * Runs once per app start: notes an open from the Home Screen as installed (the browser
 * doesn't always say so, iPhone never does) and counts the week-4 return once per device.
 */
export function InstallWatch() {
  useEffect(() => {
    const standalone = isStandalone();
    const s = getInstallState();
    if (standalone && !s.installed) {
      countFunnelStep("app_installed");
      markInstalled();
    }
    const { next, step } = week4Return(getInstallState(), today(), standalone);
    if (next !== getInstallState()) setInstallState(next);
    if (step) countFunnelStep(step);
  }, []);
  return null;
}
