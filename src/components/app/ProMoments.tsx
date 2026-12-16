"use client";
/**
 * Pro, offered at the right moments (WCW-140). The rules for when live in
 * src/lib/domain/proMoments.ts; this mounts once in the app shell, reads what
 * the app already knows (spaces, Pro and trial state from the server) and opens
 * one sheet at most per visit:
 * - welcome / joined / open with an unused trial: the free 7-day trial, with an
 *   honest timeline (today Pro on, a reminder when two days are left, back to Free with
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
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { Tile, useUndoToast } from "@/components/ui/kit";
import { celebrate } from "@/lib/celebrate";
import { proPrices, visitorCurrency } from "@/lib/billing";
import { ENDING_DAYS, afterClosed, afterShown, parseMomentState, pickMoment, type MomentPick, type MomentState, type SpaceFacts } from "@/lib/domain/proMoments";
import { useAccount } from "@/lib/cloud/auth";
import { countProStep, loadExperimentState, proExperimentBuildFlag, startTrial } from "@/lib/cloud/proExperiment";
import { experimentState, useExperimentStates } from "@/lib/proTrial";
import { useProSpaces } from "@/lib/proSpaces";
import { haptic } from "@/lib/prefs";
import { activeLang, msg, useI18n, useLangReady } from "@/lib/i18n";
import { ME, useAppState } from "@/lib/store";
import { spaceLabel } from "@/lib/spaceName";
import "./invite-card.css";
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

/** How long the close button waits before it works (Plamen 2026-12-16: "don't close it right away"). */
export const CLOSE_AFTER_MS = 3000;

/** Three things Pro adds, with the glyph each gets. Already in the Pro page's list (and translated there). */
const PRO_ROWS: { text: string; icon: string; hue: "purple" | "orange" | "green" }[] = [
  { text: PRO_THREE[0], icon: "clock", hue: "purple" },
  { text: PRO_THREE[1], icon: "coins", hue: "orange" },
  { text: PRO_THREE[2], icon: "sliders", hue: "green" },
];

/**
 * The close ring: a thin circle that draws itself round the X while the sheet
 * can't be closed yet; once full, the X works. With reduced motion the ring is
 * not drawn and the X simply turns on after the same wait.
 */
function TimedClose({ label, onClose, onReady }: { label: string; onClose: () => void; onReady: () => void }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => { setReady(true); onReady(); }, CLOSE_AFTER_MS);
    return () => clearTimeout(t);
  }, [onReady]);
  return (
    <button
      type="button"
      className="pm-close"
      data-ready={ready ? "" : undefined}
      aria-label={label}
      aria-disabled={!ready}
      onClick={() => { if (ready) { haptic("soft"); onClose(); } }}
      style={{ ["--pm-wait" as string]: `${CLOSE_AFTER_MS}ms` }}
    >
      <svg viewBox="0 0 36 36" aria-hidden className="pm-close-ring"><circle cx="18" cy="18" r="16" pathLength="100" /></svg>
      <Icon icon={glyph("x")} />
    </button>
  );
}

/**
 * The trial as a ticket strip: one box per day. Days gone are inked, today is
 * stamped, the reminder day carries a bell, the last day says Free again.
 */
function DayStrip({ days, today }: { days: number; today: number }) {
  const { tr } = useI18n();
  const remind = Math.max(1, days - ENDING_DAYS + 1);
  return (
    <div className="pm-strip" role="img" aria-label={tr("How the free days work")}>
      <ol className="pm-days" style={{ ["--pm-n" as string]: days }}>
        {Array.from({ length: days }, (_, i) => i + 1).map((d) => (
          <li key={d} className="pm-day" data-past={d < today ? "" : undefined} data-today={d === today ? "" : undefined} data-remind={d === remind ? "" : undefined} data-last={d === days ? "" : undefined}>
            {d === remind && d > today ? <Icon icon={glyph("bell")} size="sm" /> : d < today || d === today ? <Icon icon={glyph("check")} size="sm" /> : <span>{d}</span>}
          </li>
        ))}
      </ol>
      {/* Words under the strip only at the start; later the stamp on today says enough. */}
      {today === 1 && (
        <ul className="pm-legend" aria-hidden>
          <li><span className="pm-key" data-today /> {tr("Today")}</li>
          <li><span className="pm-key" data-remind /> {tr("Reminder")}</li>
          <li><span className="pm-key" data-last /> {tr("Free again")}</li>
        </ul>
      )}
    </div>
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
  // Swipe, backdrop and Not now wait for the close ring too.
  const [canClose, setCanClose] = useState(false);
  const ready = useCallback(() => setCanClose(true), []);
  const space = spaceName;
  const prices = proPrices(visitorCurrency(activeLang()));
  const href = `/app/pro?space=${encodeURIComponent(pick.spaceId)}&from=${pick.moment}`;
  const trial = pick.offer === "trial";

  const title = trial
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

  const today = pick.moment === "trial_ending" ? Math.max(1, trialDays - (pick.daysLeft ?? 2) + 1) : 1;

  return (
    <BottomSheet isOpen={isOpen} onOpenChange={(o) => { if (!o && canClose) onClose("later"); }} label={title} height="hug" padding={4}>
      <VStack gap={4}>
        <HStack gap={2} vAlign="start" hAlign="between">
          <Heading level={2}>{title}</Heading>
          <TimedClose label={tr("Close")} onClose={() => onClose("later")} onReady={ready} />
        </HStack>

        {/* The pass: card stock, the space's name, the days as a strip or the price as a stub. */}
        <div className="pm-pass ic-paper">
          <div className="pm-pass-face">
            <HStack gap={2} vAlign="center">
              <Icon icon={glyph("star")} size="sm" color="accent" />
              <Text weight="semibold">{tr("Pro")}</Text>
            </HStack>
            <div className="pm-pass-space">{space}</div>
            <Text color="secondary" textWrap="pretty">
              {trial
                ? trn(trialDays, "{n} day of Pro for everyone in {space}. No card, nothing to cancel.", "{n} days of Pro for everyone in {space}. No card, nothing to cancel.", { space })
                : pick.moment === "trial_ended"
                  ? tr("Everything in {space} is still here. Pro brings the extras back for everyone in it.", { space })
                  : pick.moment === "trial_ending"
                    ? tr("Then {space} goes back to Free. You keep everything you made; only the Pro extras pause.", { space })
                    : tr("Pro is for the whole space, not per person.")}
            </Text>
          </div>
          {(trial || pick.moment === "trial_ending") && (
            <>
              <div className="pm-tear" aria-hidden />
              <div className="pm-pass-stub"><DayStrip days={trialDays} today={today} /></div>
            </>
          )}
          {!trial && (
            <>
              {pick.moment !== "trial_ending" && <div className="pm-tear" aria-hidden />}
              <div className="pm-pass-stub pm-price">
                <span className="pm-price-big">{tr("{price} / year", { price: prices.annual })}</span>
                <Text type="supporting" color="secondary">{tr("{price} / month", { price: prices.monthly })}</Text>
              </div>
            </>
          )}
        </div>

        <ul className="pm-rows">
          {PRO_ROWS.map((r) => (
            <li key={r.text}>
              <Tile hue={r.hue} size="sm"><Icon icon={glyph(r.icon as Parameters<typeof glyph>[0])} size="sm" /></Tile>
              <Text textWrap="pretty">{tr(r.text)}</Text>
            </li>
          ))}
        </ul>

        {trial ? (
          <>
            <Button variant="primary" size="lg" width="100%" label={busy ? tr("Starting…") : trn(trialDays, "Start {n} free day", "Start {n} free days")} isLoading={busy} onClick={start} />
            {error && <div role="alert"><Banner status="error" title={error} /></div>}
          </>
        ) : (
          <Button variant="primary" size="lg" width="100%" label={pick.moment === "open" ? tr("See Pro") : tr("Keep Pro")} href={href} onClick={() => { countProStep(variant, "see_pro_tapped"); onClose("go"); }} />
        )}
        <div className="pm-later" data-ready={canClose ? "" : undefined}>
          <Button variant="ghost" width="100%" label={tr("Not now")} isDisabled={!canClose} onClick={() => onClose("later")} />
        </div>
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
