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
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BottomSheet } from "@astryxdesign/core/BottomSheet";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Skeleton } from "@astryxdesign/core/Skeleton";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { DayStrip } from "@/components/app/DayStrip";
import { useStartTrial } from "@/components/app/useStartTrial";
import { Tile } from "@/components/ui/kit";
import { proPrices, visitorCurrency } from "@/lib/billing";
import { afterClosed, afterShown, closeWaitMs, isProTrigger, momentsFor, parseMomentState, pickMoment, pickTrigger, rememberGifts, spaceCapChoices, type MomentPick, type MomentState, type ProTrigger, type SpaceFacts } from "@/lib/domain/proMoments";
import { trialDays } from "@/lib/domain/proCheckout";
import { TRIAL_DAYS, type ProExperimentState, type ProStep } from "@/lib/domain/proExperiment";
import { useYearlyDeal } from "@/lib/planIntent";
import { PRO_TIME } from "@/lib/proList";
import { QUOTE } from "@/lib/domain/checkoutTerms";
import { memberCap, PLAN_LIMITS } from "@/lib/domain/entitlements";
import { SelectableCard } from "@astryxdesign/core/SelectableCard";
import { SelectableCardGroup } from "@astryxdesign/core/SelectableCardGroup";
import { isShowing } from "@/lib/onScreen";
import { hasMarkedTime, hasShared } from "@/lib/people";
import { PRO_CALL_OFF_EVENT, PRO_TRIGGERS_ON, PRO_TRIGGER_EVENT, type ProTriggerDetail } from "@/lib/proTriggers";
import { useAccount } from "@/lib/cloud/auth";
import { countProStep, loadExperimentState, proExperimentBuildFlag } from "@/lib/cloud/proExperiment";
import { canBuyPro, experimentState, useExperimentStates } from "@/lib/proTrial";
import { useProLines, useProSpaces } from "@/lib/proSpaces";
import { pressable } from "@/lib/press";
import { haptic } from "@/lib/prefs";
import { activeLang, formatLocale, msg, useI18n, useLangReady } from "@/lib/i18n";
import { ME, useAppState } from "@/lib/store";
import { spaceLabel } from "@/lib/spaceName";
import { peopleCount } from "@/lib/counts";
import "./invite-card.css";
import "./ProMoments.css";

const KEY = "wcw-pro-moments";
/** Wait this long after the screen settles, so the sheet never lands on a page still loading. */
const SETTLE_MS = 2500;
/** Anything already asking for attention. */
const BUSY = ".guide, .tip-card, [role='dialog'], [role='menu'], .install-coach";

// One unasked Pro sheet per app start at most, contextual triggers included (WCW-189: max 1 per session).
let shownThisVisit = false;
const ON = momentsFor(PRO_TRIGGERS_ON);

function load(now: number): MomentState {
  try { return parseMomentState(localStorage.getItem(KEY), now); } catch { return parseMomentState(null, now); }
}
function save(s: MomentState) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* the caps reset on this device; the daily limit still holds per visit */ }
}

export function ProMoments() {
  const s = useAppState();
  const path = usePathname() ?? "";
  const { ready, session } = useAccount();
  const states = useExperimentStates();
  const paid = useProSpaces();
  const proLines = useProLines();
  const langReady = useLangReady();
  const [pick, setPick] = useState<MomentPick | null>(null);
  /** space_cap: the spaces Pro could go on, worked out when the offer opened. */
  const [choiceIds, setChoiceIds] = useState<string[]>([]);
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
    const line = proLines.get(x.id);
    const giftEnds = line?.kind === "gift" && line.ends_at ? Date.parse(line.ends_at) : NaN;
    return {
      id: x.id,
      shared: true,
      canBuy: canBuyPro(x, st),
      paid: paid.has(x.id) || !!st?.paid_pro,
      canStartTrial: !!st?.enabled && !!st.can_start_trial,
      trial: Number.isFinite(ends) ? { endsAt: ends } : null,
      joinedPeople: x.members.filter((m) => m.id === ME || m.account).length,
      hadTime: hasShared(s!, x),
      giftEndsAt: Number.isFinite(giftEnds) ? giftEnds : null,
      owned: x.owner === ME,
    };
  }).filter((f) => states.has(f.id)), [s, shared, states, paid, proLines]);

  const onboarded = !!s?.profile.onboarded;
  const quietPage = path.startsWith("/app/pro") || path.startsWith("/app/join");

  useEffect(() => {
    if (!proExperimentBuildFlag || shownThisVisit || !langReady || !onboarded || quietPage || !facts.length) return;
    const t = setTimeout(() => {
      if (shownThisVisit) return;
      const now = Date.now();
      const loaded = load(now);
      const state = rememberGifts(loaded, facts);
      if (!localStorage.getItem(KEY) || state !== loaded) save(state); // start the first-day clock; keep gift end dates
      const p = pickMoment({ now, state, spaces: facts, onboarded, busy: isShowing(BUSY), on: ON });
      if (!p) return;
      shownThisVisit = true;
      save(afterShown(state, p, now));
      countProStep(states.get(p.spaceId)?.variant, `moment_${p.moment}_shown`);
      setPick(p);
      setOpen(true);
    }, SETTLE_MS);
    return () => clearTimeout(t);
  }, [facts, langReady, onboarded, quietPage, path, states]);

  // Contextual triggers (WCW-189): the app says an aha just happened; the registry decides.
  const marked = !!s && hasMarkedTime(s.availability, ME);
  const latest = useRef({ facts, marked, states, quietPage, langReady, onboarded });
  useEffect(() => { latest.current = { facts, marked, states, quietPage, langReady, onboarded }; });
  useEffect(() => {
    if (!proExperimentBuildFlag || !PRO_TRIGGERS_ON) return;
    let timer: ReturnType<typeof setTimeout> | undefined, waiting: ProTrigger | undefined;
    const onOff = (e: Event) => { if ((e as CustomEvent<ProTrigger>).detail === waiting) clearTimeout(timer); };
    const onTrigger = (e: Event) => {
      const d = (e as CustomEvent<ProTriggerDetail>).detail;
      if (!d || !isProTrigger(d.trigger)) return;
      clearTimeout(timer);
      waiting = d.trigger;
      timer = setTimeout(() => {
        const l = latest.current;
        if (shownThisVisit || !l.langReady || !l.onboarded || l.quietPage) return;
        const now = Date.now();
        const state = load(now);
        const p = pickTrigger({ now, state, trigger: d.trigger, spaceId: d.spaceId, spaces: l.facts, markedTime: l.marked, shownThisVisit, busy: isShowing(BUSY), on: ON });
        if (!p) return;
        shownThisVisit = true;
        save(afterShown(state, p, now));
        countProStep(l.states.get(p.spaceId)?.variant, `moment_${p.moment}_shown` as ProStep);
        setChoiceIds(p.moment === "space_cap" ? spaceCapChoices(l.facts, now).map((f) => f.id) : []);
        setPick(p);
        setOpen(true);
      }, Math.max(0, d.delayMs ?? 600));
    };
    window.addEventListener(PRO_TRIGGER_EVENT, onTrigger);
    window.addEventListener(PRO_CALL_OFF_EVENT, onOff);
    return () => { window.removeEventListener(PRO_TRIGGER_EVENT, onTrigger); window.removeEventListener(PRO_CALL_OFF_EVENT, onOff); clearTimeout(timer); };
  }, []);

  const close = useCallback((outcome: "later" | "go") => {
    setOpen(false);
    if (!pick) return;
    save(afterClosed(load(Date.now()), pick, outcome, Date.now()));
    if (outcome === "later") countProStep(states.get(pick.spaceId)?.variant, `moment_${pick.moment}_dismissed` as ProStep);
  }, [pick, states]);

  if (!pick) return null;
  const space = shared.find((x) => x.id === pick.spaceId);
  if (!space) return null;
  // The third-space offer lets them pick which of their spaces gets Pro (WCW-202).
  const choices = pick.moment === "space_cap"
    ? choiceIds.flatMap((id) => { const x = shared.find((y) => y.id === id); return x ? [{ id: x.id, name: spaceLabel(x), people: x.members.length }] : []; })
    : undefined;
  return (
    <MomentSheet
      isOpen={open}
      pick={pick}
      choices={choices}
      spaceName={spaceLabel(space)}
      joiner={space.members.find((m) => m.id !== ME && m.account)?.name ?? null}
      state={states.get(pick.spaceId) ?? null}
      variant={states.get(pick.spaceId)?.variant ?? null}
      onClose={close}
    />
  );
}

/**
 * How long the close button waits before it works. Plamen 2026-12-16 asked for 3 s;
 * 2026-12-20 he chose "aha only", where it works at once (rollback flag brings the wait back).
 */
export const CLOSE_AFTER_MS = closeWaitMs(PRO_TRIGGERS_ON);

/** What Pro adds to the time together, the first three of the Pro page's own list (WCW-252). */
const PRO_ROWS = PRO_TIME.slice(0, 3);

/**
 * The close ring: a thin circle that draws itself round the X while the sheet
 * can't be closed yet; once full, the X works. With reduced motion the ring is
 * not drawn and the X simply turns on after the same wait.
 */
function TimedClose({ label, onClose, onReady }: { label: string; onClose: () => void; onReady: () => void }) {
  const [ready, setReady] = useState(CLOSE_AFTER_MS === 0);
  useEffect(() => {
    if (CLOSE_AFTER_MS === 0) { onReady(); return; }
    const t = setTimeout(() => { setReady(true); onReady(); }, CLOSE_AFTER_MS);
    return () => clearTimeout(t);
  }, [onReady]);
  return (
    <button
      type="button"
      className="pm-close"
      {...pressable}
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
 * What each contextual trigger says (WCW-189). The teaser already happened for
 * free (the plan was kept, the rota is in, the week has a plan, the space is
 * full); the sheet names the one Pro action that comes next and, once the
 * trial starts, takes them straight to it. No guilt, no countdowns, no
 * discounts: price, trial and refund terms on the sheet itself.
 */
const TRIGGER_COPY: Record<ProTrigger, { title: string; lead: string; row: number; then: string | null }> = {
  kept: { title: msg("Kept. Want the next one sooner?"), lead: msg("Pro marks the golden hour each day in {space}: when you’re all free and rested. The next plan is one tap."), row: 0, then: "/app/find-time" },
  rota: { title: msg("Your rota is in"), lead: msg("With Pro, try a swap or an extra shift and see what it frees up in {space} before you ask for it."), row: 0, then: "/app/find-time?whatif=1" },
  sunday: { title: msg("This week has a plan"), lead: msg("Pro marks the golden hour each day in {space}, so next week’s minute is even quicker."), row: 0, then: "/app/find-time" },
  limit: { title: msg("{space} is full on Free"), lead: msg("Pro makes room for up to {n} people in {space}, and it no longer counts toward your free spaces."), row: -1, then: null },
  // Title and lead need the number of spaces in the right plural form: written with trn in MomentSheet.
  space_cap: { title: "", lead: "", row: -1, then: null },
};

function MomentSheet({ isOpen, pick: picked, choices, spaceName: pickedName, joiner, state, variant, onClose }: {
  isOpen: boolean;
  pick: MomentPick;
  /** space_cap: the spaces Pro could go on; the person picks one. */
  choices?: { id: string; name: string; people: number }[];
  spaceName: string;
  joiner: string | null;
  state: ProExperimentState | null;
  variant: "paywall" | "trial" | null;
  onClose: (outcome: "later" | "go") => void;
}) {
  const { tr, trn } = useI18n();
  const [chosen, setChosen] = useState(picked.spaceId);
  const choice = choices?.find((c) => c.id === chosen);
  const pick = choice ? { ...picked, spaceId: choice.id } : picked;
  const spaceName = choice?.name ?? pickedName;
  const spaceCap = pick.moment === "space_cap";
  const capN = PLAN_LIMITS.free.ownedSharedSpaces;
  const [now] = useState(() => Date.now());
  const strip = trialDays(state, false, now);
  const freeDays = state?.trial_days ?? TRIAL_DAYS;
  const { busy, error, start: startFree } = useStartTrial(pick.spaceId, spaceName, freeDays);
  // Swipe, backdrop and Not now wait for the close ring too.
  const [canClose, setCanClose] = useState(false);
  const ready = useCallback(() => setCanClose(true), []);
  const space = spaceName;
  const router = useRouter();
  const [currency] = useState(() => visitorCurrency(activeLang()));
  const yearly = useYearlyDeal(currency);
  const monthly = tr("{price} / month", { price: proPrices(currency).monthly });
  const aha = isProTrigger(pick.moment) ? TRIGGER_COPY[pick.moment] : null;
  // The chosen plan travels to checkout (WCW-184 ?plan=): yearly is the default the Pro page shows.
  const href = `/app/pro?space=${encodeURIComponent(pick.spaceId)}&from=${pick.moment}${aha ? "&plan=annual" : ""}`;
  const trial = pick.offer === "trial";
  const giftDate = pick.endsAt ? new Date(pick.endsAt).toLocaleDateString(formatLocale(), { day: "numeric", month: "long" }) : "";

  const title = pick.moment === "gift_ending"
    ? pick.daysLeft === 1 ? tr("Last day of gifted Pro in {space}", { space }) : trn(pick.daysLeft ?? 14, "{n} day of gifted Pro left in {space}", "{n} days of gifted Pro left in {space}", { space })
    : pick.moment === "gift_ended" ? tr("Your gifted Pro ended")
    : spaceCap
    ? trn(capN, "You already run {n} shared space", "You already run {n} shared spaces")
    : aha
    ? tr(aha.title, { space })
    : trial
    ? pick.moment === "joined"
      ? joiner ? tr("{name} joined. Try Pro together", { name: joiner }) : tr("Try Pro together")
      : tr("Try Pro free in {space}", { space })
    : pick.moment === "trial_ending"
      ? pick.daysLeft === 1 ? tr("Last day of Pro in {space}", { space }) : trn(pick.daysLeft ?? 2, "{n} day of Pro left in {space}", "{n} days of Pro left in {space}", { space })
      : pick.moment === "trial_ended" ? tr("Your Pro trial ended") : tr("More with Pro in {space}", { space });

  const start = () => startFree(() => {
    if (pick.moment !== "trial_ending" && pick.moment !== "trial_ended") countProStep(variant, `moment_${pick.moment}_started` as ProStep);
    onClose("go");
    // Straight to the exact action the offer named.
    if (aha?.then) router.push(aha.then);
  });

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
              {spaceCap
                ? trn(capN, "Free covers {n} shared space you run. Put Pro on one of them and it stops counting, so you can start this one. Everyone in that space gets Pro too.", "Free covers {n} shared spaces you run. Put Pro on one of them and it stops counting, so you can start this one. Everyone in that space gets Pro too.")
                : aha
                ? tr(aha.lead, { space, n: memberCap(true) })
                : trial
                ? trn(freeDays, "{n} day of Pro for everyone in {space}. No card, nothing to cancel.", "{n} days of Pro for everyone in {space}. No card, nothing to cancel.", { space })
                : pick.moment === "gift_ending"
                  ? tr("On {date}, {space} goes back to Free. You keep everything you made; only the Pro extras pause. You can get Pro again from that day.", { date: giftDate, space })
                : pick.moment === "trial_ended" || pick.moment === "gift_ended"
                  ? tr("Everything in {space} is still here. Pro brings the extras back for everyone in it.", { space })
                  : pick.moment === "trial_ending"
                    ? tr("Then {space} goes back to Free. You keep everything you made; only the Pro extras pause.", { space })
                    : tr("Pro is for the whole space, not per person.")}
            </Text>
          </div>
          {(trial || pick.moment === "trial_ending") && strip && (
            <>
              <div className="pm-tear" aria-hidden />
              <div className="pm-pass-stub"><DayStrip t={strip} /></div>
            </>
          )}
          {pick.moment === "gift_ending" && (
            <>
              <div className="pm-tear" aria-hidden />
              <div className="pm-pass-stub pm-price">
                <span className="pm-price-big">{giftDate}</span>
                <Text type="supporting" color="secondary">{tr("Gifted Pro ends")}</Text>
              </div>
            </>
          )}
          {(!trial || aha) && pick.moment !== "gift_ending" && (
            <>
              {pick.moment !== "trial_ending" && !(trial && aha) && <div className="pm-tear" aria-hidden />}
              <div className="pm-pass-stub pm-price">
                {/* The yearly price of the Pro page, or none until the server has said which one it is (WCW-252). */}
                {yearly.state === "loading" ? <Skeleton width={140} height={26} radius={1} /> : yearly.deal && <span className="pm-price-big">{tr("{price} / year", { price: yearly.deal.price })}</span>}
                {yearly.state !== "loading" && !yearly.deal ? <span className="pm-price-big">{monthly}</span> : <Text type="supporting" color="secondary">{monthly}</Text>}
              </div>
            </>
          )}
        </div>

        {spaceCap && choices && choices.length > 1 && (
          <SelectableCardGroup label={tr("Which space gets Pro?")} value={chosen} onChange={(v: string) => { haptic("tap"); setChosen(v); }}>
            {choices.map((c) => (
              <SelectableCard key={c.id} value={c.id} label={c.name} padding={3}>
                <VStack gap={0.5}>
                  <Text weight="semibold">{c.name}</Text>
                  <Text type="supporting" color="secondary">{peopleCount(c.people)}</Text>
                </VStack>
              </SelectableCard>
            ))}
          </SelectableCardGroup>
        )}

        {/* Trial, renewal and refund terms in words from /terms (checkoutTerms.ts), never paraphrased. */}
        {aha && (
          <VStack gap={1}>
            <Text type="supporting" color="secondary" textWrap="pretty">{tr(trial ? QUOTE.trial : QUOTE.cancel)}</Text>
            <Link className="pm-terms" href="/terms#refunds">{tr("How refunds work")}</Link>
          </VStack>
        )}

        {!spaceCap && <ul className="pm-rows">
          {(aha && aha.row > 0 ? [PRO_ROWS[aha.row], ...PRO_ROWS.filter((_, i) => i !== aha.row)] : PRO_ROWS).map((r) => (
            <li key={r.text}>
              <Tile hue={r.hue} size="sm"><Icon icon={glyph(r.icon as Parameters<typeof glyph>[0])} size="sm" /></Tile>
              <Text textWrap="pretty">{tr(r.text)}</Text>
            </li>
          ))}
        </ul>}

        {pick.moment === "gift_ending" ? (
          <Button variant="primary" size="lg" width="100%" label={tr("Got it")} onClick={() => { haptic("tap"); onClose("go"); }} />
        ) : trial ? (
          <>
            <Button variant="primary" size="lg" width="100%" label={busy ? tr("Starting…") : trn(freeDays, "Start {n} free day", "Start {n} free days")} isLoading={busy} onClick={start} />
            {error && <div role="alert"><Banner status="error" title={error} /></div>}
          </>
        ) : (
          <Button variant="primary" size="lg" width="100%" label={pick.moment === "open" || aha ? tr("See Pro") : tr("Keep Pro")} href={href} onClick={() => { countProStep(variant, "see_pro_tapped"); onClose("go"); }} />
        )}
        {spaceCap && <Text type="supporting" color="secondary" textWrap="pretty">{tr("Or join someone else’s space: joining is always free.")}</Text>}
        {pick.moment !== "gift_ending" && (
          <div className="pm-later" data-ready={canClose ? "" : undefined}>
            <Button variant="ghost" width="100%" label={tr("Not now")} isDisabled={!canClose} onClick={() => onClose("later")} />
          </div>
        )}
      </VStack>
    </BottomSheet>
  );
}

/** The Free group the chip at the top of Today is for: none while a trial runs, for paid groups and for members. */
export function useProChip() {
  const s = useAppState();
  const states = useExperimentStates();
  const paid = useProSpaces();
  const [now] = useState(() => Date.now());
  if (!proExperimentBuildFlag || !s) return null;
  const target = s.spaces
    .filter((x) => x.kind !== "personal" && (!s.activeSpaceId || x.id === s.activeSpaceId))
    .map((x) => ({ x, st: states.get(x.id) }))
    .find(({ x, st }) => st?.enabled && canBuyPro(x, st) && !paid.has(x.id) && !st.paid_pro
      && !(st.trial && Date.parse(st.trial.ends_at) > now));
  return target ? { spaceId: target.x.id, variant: target.st?.variant, trial: !!target.st?.can_start_trial && !target.st.trial } : null;
}

/**
 * Pro in plain sight (WCW-140): a small chip at the top of Today for someone
 * who can buy Pro for a Free group. "Try Pro" while the free trial is unused, "Pro" after.
 */
export function ProChip({ spaceId, variant, trial }: NonNullable<ReturnType<typeof useProChip>>) {
  const { tr } = useI18n();
  return (
    <Button
      className="pro-chip"
      variant="secondary"
      size="sm"
      icon={<Icon icon={glyph("star")} />}
      label={trial ? tr("Try Pro") : tr("Pro")}
      href={`/app/pro?space=${encodeURIComponent(spaceId)}&from=chip`}
      onClick={() => { haptic("tap"); countProStep(variant, "pro_chip_tapped"); }}
    />
  );
}
