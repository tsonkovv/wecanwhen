"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { GuideStep } from "@/lib/domain/guide";
import { shouldAsk, type Moment } from "@/lib/domain/notifyAsk";
import { useAccount } from "@/lib/cloud/auth";
import { enablePush, loadAskState, onNotifyMoment, permission, recordAsk, refreshPush, support } from "@/lib/push";

type SpotlightType = typeof import("./Spotlight").Spotlight;

const TITLE: Record<Moment, string> = {
  plan: "Get a nudge an hour before",
  poll: "Know when a poll needs you",
  answer: "Hear back when people answer",
  task: "Know when a to-do is yours",
};
const WHAT = "An hour before a plan, when a poll needs your vote, and when someone answers Who’s in. Quiet at night, and only a few a day.";

const asked = (m: Moment): GuideStep[] => [
  { notify: true, title: TITLE[m], body: WHAT },
  { title: "Alerts are on", body: "Choose which ones you get in Settings, under Notifications. You can switch them off there any time." },
];
const installFirst: GuideStep[] = [
  { install: true, title: "Alerts need the Home Screen", body: "On iPhone, WeCanWhen can send alerts once it’s on your Home Screen. Add it, open it from there, and you can turn them on." },
];

// One ask per app start at most.
let shownThisVisit = false;

/**
 * Asks for notifications in context (WCW-059): right after a plan, a poll, an
 * answer or a to-do, never on first load and never during another guide. Same
 * spotlight card as the tour. The browser's own prompt only opens from the tap
 * on Turn on. Signed-out people are never asked: alerts come from the server.
 */
export function NotifyAsk() {
  const { session } = useAccount();
  const signedIn = !!session;
  const [steps, setSteps] = useState<GuideStep[] | null>(null);
  const [Spot, setSpot] = useState<SpotlightType | null>(null);
  const result = useRef<"later" | "yes">("later");
  const live = useRef(true);
  useEffect(() => () => { live.current = false; }, []);

  // Keep this device's subscription fresh on the server.
  useEffect(() => {
    if (signedIn) refreshPush().catch(() => {});
  }, [signedIn]);

  useEffect(
    () => onNotifyMoment((m) => {
      if (shownThisVisit) return;
      const sup = support();
      const ok = shouldAsk({
        state: loadAskState(), now: Date.now(), support: sup, permission: permission(), signedIn,
        busy: !!document.querySelector(".guide"),
      });
      if (!ok) return;
      shownThisVisit = true;
      // Let the toast and any celebration land first.
      setTimeout(() => {
        if (!live.current || document.querySelector(".guide")) return;
        import("./Spotlight").then((mod) => {
          if (!live.current) return;
          result.current = "later";
          setSpot(() => mod.Spotlight);
          setSteps(sup === "needs-install" ? installFirst : asked(m));
        }, () => {});
      }, 1100);
    }),
    [signedIn],
  );

  const onNotify = useCallback(async () => {
    const r = await enablePush();
    if (r === "on") result.current = "yes";
    // A browser "Block" is final; the card should not come back.
    if (r === "denied") recordAsk("never");
    return r === "on";
  }, []);

  const close = useCallback(() => {
    if (permission() !== "denied") recordAsk(result.current);
    setSteps(null);
  }, []);

  if (!steps || !Spot) return null;
  return <Spot steps={steps} label="Notifications" onClose={close} onNotify={onNotify} />;
}
