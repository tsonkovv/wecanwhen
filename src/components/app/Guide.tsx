"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { afterGuide, planGuide, shortTour, tourStarted, unseenNotes, whatsNewSteps, withInstallStep, type GuideStep, type ReleaseNote } from "@/lib/domain/guide";
import { loadGuideState, onGuideRequest, saveGuideState } from "@/lib/guide";
import { INSTALL_STEP, RELEASE_NOTES, TOUR } from "@/lib/guideContent";
import { canPromptInstall, installPlatform, isStandalone } from "@/lib/installPrompt";
import { INSTALL_AFTER_AHA } from "@/lib/domain/install";
import { APP_VERSION } from "@/lib/diagnostics";
import { cloudEnabled } from "@/lib/cloud/client";
import { hasSomebody } from "@/lib/domain/people";
import { getPrefs, isOn, type Feature } from "@/lib/prefs";
import { getState, useAppState } from "@/lib/store";
import { firstPlanMade } from "@/lib/funnel";
import { inSetup } from "./setupFlag";
import { tr, trn } from "@/lib/i18n";

type SpotlightType = typeof import("./Spotlight").Spotlight;
type Run = { kind: "tour" | "whatsNew"; steps: GuideStep[]; notes: ReleaseNote[]; label: string };

// Set while first-run setup is on screen, so the tour follows it in the same visit.
let sawSetup = false;
// The automatic check runs once per app start, not on every page.
let autoDone = false;

const tourRun = (): Run => {
  const name = getState().profile.name;
  const steps = TOUR.map((s) => ({ ...s, title: s.title.includes("{name}") && !name ? tr("Welcome") : tr(s.title, { name }) }));
  // Put it on the Home Screen (WCW-048), unless it's already there; at most 3 cards in all
  // (funnel brief 2026-12-19), and only after a first plan, so never before any value.
  // WCW-205 (Muse item 14): the Home Screen is offered on Today after the first overlap or kept
  // plan instead, so the tour is about the app only. INSTALL_AFTER_AHA off restores the WCW-131 card.
  const all = shortTour(INSTALL_AFTER_AHA ? steps : withInstallStep(steps, INSTALL_STEP, { standalone: isStandalone(), platform: installPlatform(), canPrompt: canPromptInstall() }));
  return { kind: "tour", label: tr("Tour of WeCanWhen"), notes: RELEASE_NOTES, steps: all };
};
/** With one space on screen only that one counts: a card about something that isn't there would point at nothing. */
const inView = () => getState().spaces.filter((x) => [null, x.id].includes(getState().activeSpaceId));
const uses = (f: string) => (f === "joined" || f === "named" ? hasSomebody(inView(), f === "joined" && cloudEnabled) : isOn(getPrefs(), f as Feature));
const changes = (notes: ReleaseNote[]) => whatsNewSteps(notes, { uses });
// The count is worked out first: the key scanner (npm run i18n) reads trn(name, "…") calls.
const newsRun = (notes: ReleaseNote[], steps = changes(notes), count = steps.length): Run => ({
  kind: "whatsNew",
  label: tr("What’s new"),
  notes,
  steps: [
    {
      title: /^\d/.test(APP_VERSION) ? tr("What’s new in {version}", { version: APP_VERSION }) : tr("What’s new"),
      body: trn(count, "WeCanWhen just updated. Here is the change worth knowing about.", "WeCanWhen just updated. Here are the changes worth knowing about."),
    },
    ...steps,
  ],
});

/**
 * Shows the first-run tour after setup and, after an update, the new release's
 * highlights once (WCW-034). Both can be replayed from Settings. The spotlight UI is
 * loaded only when a guide actually opens, so it costs nothing on a normal start.
 */
export function Guide() {
  const s = useAppState();
  const path = usePathname();
  const [run, setRun] = useState<Run | null>(null);
  const [Spot, setSpot] = useState<SpotlightType | null>(null);
  const live = useRef(true);
  // Not while setup is on screen (it showed over the space step after sign-up), and a new
  // person's tour waits for their first plan: value first, then where things live.
  const onboarded = !!s && !inSetup(s);
  const acted = !!s && (s.events.length > 0 || firstPlanMade());

  useEffect(() => () => { live.current = false; }, []);

  const open = useCallback((r: Run) => {
    import("./Spotlight").then((m) => {
      if (!live.current) return;
      setSpot(() => m.Spotlight);
      setRun(r);
    }, () => {});
  }, []);

  useEffect(() => {
    if (s && inSetup(s)) sawSetup = true;
  }, [s, onboarded]);

  // Automatic: once the planner is on screen, after setup or an update.
  useEffect(() => {
    if (!onboarded || run || autoDone || path?.startsWith("/app/join")) return;
    const t = setTimeout(() => {
      autoDone = true;
      const state = loadGuideState();
      const plan = planGuide({ state, freshUser: sawSetup, notes: RELEASE_NOTES, uses });
      if (plan?.kind === "tour" && !acted) { autoDone = false; return; }
      if (plan?.kind === "tour") {
        if (!state || !state.tourDone) saveGuideState(tourStarted(state, RELEASE_NOTES));
        open(tourRun());
      }
      else if (plan) open(newsRun(plan.notes));
    }, sawSetup ? 700 : 1200);
    return () => clearTimeout(t);
  }, [onboarded, acted, run, path, open]);

  // Replay from Settings.
  useEffect(
    () => onGuideRequest((kind) => {
      autoDone = true;
      if (kind === "tour") open(tourRun());
      else {
        const newest = unseenNotes(RELEASE_NOTES, null, uses)[0];
        if (newest) open(newsRun([newest]));
      }
    }),
    [open],
  );

  const close = useCallback(() => {
    if (run) saveGuideState(afterGuide(loadGuideState(), run.kind, run.notes));
    setRun(null);
  }, [run]);

  if (!run || !Spot || !onboarded) return null;
  return <Spot key={run.kind + run.steps.length} steps={run.steps} label={run.label} onClose={close} />;
}
