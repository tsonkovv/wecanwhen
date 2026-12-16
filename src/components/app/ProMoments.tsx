"use client";
/**
 * Pro, offered at the right moments (WCW-140). The rules for when live in
 * src/lib/domain/proMoments.ts; this mounts once in the app shell, reads what
 * the app already knows (spaces, Pro and trial state from the server) and opens
 * one sheet at most per visit:
 * - welcome / joined / open with an unused trial: the free 7-day trial, with an
 *   honest timeline (today Pro on, a reminder two days before, back to Free with
 *   everything kept). No card, no price.
 * - trial ending / ended / open after a trial: what Pro costs for the whole
 *   group and a link to the Pro page (checkout is there, Emilov's area).
 * Off unless the Pro experiment is on (build flag + server switch). Never over
 * the tour, a tip, a menu or another sheet; never on the Pro or join pages.
 * Motion: the timeline rows settle in one by one (CSS, off with reduced motion).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { BottomSheet } from "@astryxdesign/core/BottomSheet";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { useUndoToast } from "@/components/ui/kit";
import { celebrate } from "@/lib/celebrate";
import { proPrices, visitorCurrency } from "@/lib/billing";
import { afterClosed, afterShown, parseMomentState, pickMoment, type MomentPick, type MomentState, type SpaceFacts } from "@/lib/domain/proMoments";
import { useAccount } from "@/lib/cloud/auth";
import { countProStep, loadExperimentState, proExperimentBuildFlag, startTrial } from "@/lib/cloud/proExperiment";
import { experimentState, useExperimentStates } from "@/lib/proTrial";
import { useProSpaces } from "@/lib/proSpaces";
import { haptic } from "@/lib/prefs";
import { activeLang, msg, useI18n, useLangReady } from "@/lib/i18n";
import { ME, useAppState } from "@/lib/store";
import { spaceLabel } from "@/lib/spaceName";
import "./ProMoments.css";

const KEY = "wcw-pro-moments";
/** Wait this long after the screen settles, so the sheet never lands on a page still loading. */
const SETTLE_MS = 2500;
/** Anything already asking for attention. */
const BUSY = ".guide, .tip-card, [role='dialog'], [role='menu'], .install-coach";

// One unasked Pro sheet per app start at most.
let shownThisVisit = false;

function load(now: number): MomentState {
  try { return parseMomentState(localStorage.getItem(KEY), now); } catch { return parseMomentState(null, now); }
}
function save(s: MomentState) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* the caps reset on this device; the daily limit still holds per visit */ }
}

/** Three things Pro adds, already in the Pro page's list (and translated there). */
const PRO_THREE = [
  msg("Day by day: the hour you’re all free, nights included"),
  msg("A shared monthly budget that updates live"),
  msg("Arrange Today your way"),
];

export function ProMoments() {
  const s = useAppState();
  const path = usePathname() ?? "";
  const { ready, session } = useAccount();
  const states = useExperimentStates();
  const paid = useProSpaces();
  const langReady = useLangReady();
  const [pick, setPick] = useState<MomentPick | null>(null);
  const [open, setOpen] = useState(false);
  const loaded = useRef(new Set<string>());
  const uid = session?.user.id ?? null;

  const shared = useMemo(() => (s?.spaces ?? []).filter((x) => x.kind !== "personal"), [s?.spaces]);

  // Ask the server once per shared space this person owns (the same read the Pro screens make).
  useEffect(() => {
    if (!proExperimentBuildFlag || !ready || !uid) return;
    for (const x of shared) {
      if (loaded.current.has(x.id) || experimentState(x.id)) continue;
      loaded.current.add(x.id);
      loadExperimentState(x.id).catch(() => {});
    }
  }, [ready, uid, shared]);

  const facts = useMemo<SpaceFacts[]>(() => shared.map((x) => {
    const st = states.get(x.id);
    const ends = st?.trial ? Date.parse(st.trial.ends_at) : NaN;
    return {
      id: x.id,
      shared: true,
      canBuy: x.owner === ME || !!st?.can_start_trial,
      paid: paid.has(x.id) || !!st?.paid_pro,
      canStartTrial: !!st?.enabled && !!st.can_start_trial,
      trial: Number.isFinite(ends) ? { endsAt: ends } : null,
      joinedPeople: x.members.filter((m) => m.id === ME || m.account).length,
    };
  }).filter((f) => states.has(f.id)), [shared, states, paid]);

  const onboarded = !!s?.profile.onboarded;
  const quietPage = path.startsWith("/app/pro") || path.startsWith("/app/join");

  useEffect(() => {
    if (!proExperimentBuildFlag || shownThisVisit || !langReady || !onboarded || quietPage || !facts.length) return;
    const t = setTimeout(() => {
      if (shownThisVisit) return;
      const now = Date.now();
      const state = load(now);
      if (!localStorage.getItem(KEY)) save(state); // start the first-day clock
      const p = pickMoment({ now, state, spaces: facts, onboarded, busy: !!document.querySelector(BUSY) });
      if (!p) return;
      shownThisVisit = true;
      save(afterShown(state, p, now));
      countProStep(states.get(p.spaceId)?.variant, `moment_${p.moment}_shown`);
      setPick(p);
      setOpen(true);
    }, SETTLE_MS);
    return () => clearTimeout(t);
  }, [facts, langReady, onboarded, quietPage, path, states]);

  const close = useCallback((outcome: "later" | "go") => {
    setOpen(false);
    if (pick) save(afterClosed(load(Date.now()), pick, outcome, Date.now()));
  }, [pick]);

  if (!pick) return null;
  const space = shared.find((x) => x.id === pick.spaceId);
  if (!space) return null;
  return (
    <MomentSheet
      isOpen={open}
      pick={pick}
      spaceName={spaceLabel(space)}
      joiner={space.members.find((m) => m.id !== ME && m.account)?.name ?? null}
      trialDays={states.get(pick.spaceId)?.trial_days ?? 7}
      variant={states.get(pick.spaceId)?.variant ?? null}
      onClose={close}
    />
  );
}

function MomentSheet({ isOpen, pick, spaceName, joiner, trialDays, variant, onClose }: {
  isOpen: boolean;
  pick: MomentPick;
  spaceName: string;
  joiner: string | null;
  trialDays: number;
  variant: "paywall" | "trial" | null;
  onClose: (outcome: "later" | "go") => void;
}) {
  const { tr, trn } = useI18n();
  const toast = useUndoToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const space = spaceName;
  const prices = proPrices(visitorCurrency(activeLang()));
  const href = `/app/pro?space=${encodeURIComponent(pick.spaceId)}&from=${pick.moment}`;

  const title = pick.offer === "trial"
    ? pick.moment === "joined"
      ? joiner ? tr("{name} joined. Try Pro together", { name: joiner }) : tr("Try Pro together")
      : tr("Try Pro free in {space}", { space })
    : pick.moment === "trial_ending"
      ? pick.daysLeft === 1 ? tr("Last day of Pro in {space}", { space }) : trn(pick.daysLeft ?? 2, "{n} day of Pro left in {space}", "{n} days of Pro left in {space}", { space })
      : pick.moment === "trial_ended" ? tr("Your Pro trial ended") : tr("More with Pro in {space}", { space });

  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      await startTrial(pick.spaceId);
      if (pick.moment === "welcome" || pick.moment === "joined" || pick.moment === "open") countProStep(variant, `moment_${pick.moment}_started`);
      haptic("success");
      celebrate();
      toast(trn(trialDays, "Pro is on in {space} for {n} day", "Pro is on in {space} for {n} days", { space }));
      onClose("go");
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("The trial could not start. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet isOpen={isOpen} onOpenChange={(o) => { if (!o) onClose("later"); }} label={title} height="hug" padding={4}>
      <VStack gap={4}>
        <HStack gap={2} vAlign="center" hAlign="between">
          <Heading level={2}>{title}</Heading>
          <IconButton size="lg" label={tr("Close")} variant="ghost" icon={<Icon icon={glyph("x")} />} onClick={() => { haptic("soft"); onClose("later"); }} />
        </HStack>

        {pick.offer === "trial" ? (
          <>
            <Text color="secondary" textWrap="pretty">{trn(trialDays, "{n} day of Pro for everyone in {space}. No card, nothing to cancel.", "{n} days of Pro for everyone in {space}. No card, nothing to cancel.", { space })}</Text>
            <ol className="pro-timeline" aria-label={tr("How the free days work")}>
              <li><span className="pro-timeline-when">{tr("Today")}</span><span>{tr("Pro is on for everyone.")}</span></li>
              <li><span className="pro-timeline-when">{tr("Day {n}", { n: Math.max(1, trialDays - 2) })}</span><span>{tr("We remind you here, two days before it ends.")}</span></li>
              <li><span className="pro-timeline-when">{tr("Day {n}", { n: trialDays })}</span><span>{tr("Back to Free unless you choose Pro. You keep everything you made.")}</span></li>
            </ol>
            <ul className="pro-three">{PRO_THREE.map((t) => <li key={t}>{tr(t)}</li>)}</ul>
            <Button variant="primary" size="lg" width="100%" label={busy ? tr("Starting…") : trn(trialDays, "Start {n} free day", "Start {n} free days")} isLoading={busy} onClick={start} />
            {error && <div role="alert"><Banner status="error" title={error} /></div>}
          </>
        ) : (
          <>
            <Text textWrap="pretty">
              {pick.moment === "trial_ended"
                ? tr("Everything in {space} is still here. Pro brings the extras back for everyone in it.", { space })
                : pick.moment === "trial_ending"
                  ? tr("Then {space} goes back to Free. You keep everything you made; only the Pro extras pause.", { space })
                  : tr("Pro is for the whole space, not per person.")}
            </Text>
            <ul className="pro-three">{PRO_THREE.map((t) => <li key={t}>{tr(t)}</li>)}</ul>
            <Text type="supporting" color="secondary">{tr("{monthly} a month or {annual} a year for the whole space.", { monthly: prices.monthly, annual: prices.annual })}</Text>
            <Button variant="primary" size="lg" width="100%" label={pick.moment === "open" ? tr("See Pro") : tr("Keep Pro")} href={href} onClick={() => { countProStep(variant, "see_pro_tapped"); onClose("go"); }} />
          </>
        )}
        <Button variant="ghost" width="100%" label={tr("Not now")} onClick={() => onClose("later")} />
      </VStack>
    </BottomSheet>
  );
}

/**
 * Pro in plain sight (WCW-140): a small chip at the top of Today for someone
 * who can buy Pro for a Free group. "Try Pro" while the free trial is unused,
 * "Pro" after. Hidden while a trial runs, for paid groups and for members.
 */
export function ProChip({ quiet }: { quiet?: boolean }) {
  const s = useAppState();
  const states = useExperimentStates();
  const paid = useProSpaces();
  const { tr } = useI18n();
  const [now] = useState(() => Date.now());
  if (!proExperimentBuildFlag || quiet || !s) return null;
  const target = s.spaces
    .filter((x) => x.kind !== "personal" && (!s.activeSpaceId || x.id === s.activeSpaceId))
    .map((x) => ({ x, st: states.get(x.id) }))
    .find(({ x, st }) => st?.enabled && (x.owner === ME || st.can_start_trial) && !paid.has(x.id) && !st.paid_pro
      && !(st.trial && Date.parse(st.trial.ends_at) > now));
  if (!target) return null;
  const trial = !!target.st?.can_start_trial && !target.st.trial;
  return (
    <Button
      className="pro-chip"
      variant="secondary"
      size="sm"
      icon={<Icon icon={glyph("star")} />}
      label={trial ? tr("Try Pro") : tr("Pro")}
      href={`/app/pro?space=${encodeURIComponent(target.x.id)}&from=chip`}
      onClick={() => { haptic("tap"); countProStep(target.st?.variant, "pro_chip_tapped"); }}
    />
  );
}
