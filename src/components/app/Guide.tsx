"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { afterGuide, planGuide, tourStarted, unseenNotes, whatsNewSteps, withInstallStep, type GuideStep, type ReleaseNote } from "@/lib/domain/guide";
import { loadGuideState, onGuideRequest, saveGuideState } from "@/lib/guide";
import { INSTALL_STEP, RELEASE_NOTES, TOUR } from "@/lib/guideContent";
import { canPromptInstall, installPlatform, isStandalone } from "@/lib/installPrompt";
import { APP_VERSION } from "@/lib/diagnostics";
import { getState, useAppState } from "@/lib/store";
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
  // Last card: put it on the Home Screen (WCW-048), unless it's already there.
  const all = withInstallStep(steps, INSTALL_STEP, { standalone: isStandalone(), platform: installPlatform(), canPrompt: canPromptInstall() });
  return { kind: "tour", label: tr("Tour of WeCanWhen"), notes: RELEASE_NOTES, steps: all };
};
// The count is worked out first: the key scanner (npm run i18n) reads trn(name, "…") calls.
const changeCount = (notes: ReleaseNote[]) => notes.flatMap((n) => n.highlights).length;
const newsRun = (notes: ReleaseNote[], count = changeCount(notes)): Run => ({
  kind: "whatsNew",
  label: tr("What’s new"),
  notes,
  steps: [
    {
      title: /^\d/.test(APP_VERSION) ? tr("What’s new in {version}", { version: APP_VERSION }) : tr("What’s new"),
      body: trn(count, "WeCanWhen just updated. Here is the change worth knowing about.", "WeCanWhen just updated. Here are the changes worth knowing about."),
    },
    ...whatsNewSteps(notes),
  ],
});

/**
 * Shows the first-run tour after setup and, after an update, the new release's
 * highlights once (WCW-034). Both can be replayed from You. The spotlight UI is
 * loaded only when a guide actually opens, so it costs nothing on a normal start.
 */
export function Guide() {
  const s = useAppState();
  const path = usePathname();
  const [run, setRun] = useState<Run | null>(null);
  const [Spot, setSpot] = useState<SpotlightType | null>(null);
  const live = useRef(true);
  const onboarded = !!s?.profile.onboarded;

  useEffect(() => () => { live.current = false; }, []);

  const open = useCallback((r: Run) => {
    import("./Spotlight").then((m) => {
      if (!live.current) return;
      setSpot(() => m.Spotlight);
      setRun(r);
    }, () => {});
  }, []);

  useEffect(() => {
    if (s && !onboarded) sawSetup = true;
  }, [s, onboarded]);

  // Automatic: once the planner is on screen, after setup or an update.
  useEffect(() => {
    if (!onboarded || run || autoDone || path?.startsWith("/app/join")) return;
    const t = setTimeout(() => {
      autoDone = true;
      const state = loadGuideState();
      const plan = planGuide({ state, freshUser: sawSetup, notes: RELEASE_NOTES });
      if (plan?.kind === "tour") {
        if (!state || !state.tourDone) saveGuideState(tourStarted(state, RELEASE_NOTES));
        open(tourRun());
      }
      else if (plan) open(newsRun(plan.notes));
    }, sawSetup ? 700 : 1200);
    return () => clearTimeout(t);
  }, [onboarded, run, path, open]);

  // Replay from You.
  useEffect(
    () => onGuideRequest((kind) => {
      autoDone = true;
      if (kind === "tour") open(tourRun());
      else {
        const newest = unseenNotes(RELEASE_NOTES, null)[0];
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
