"use client";
/**
 * Sunday minute (WCW-160, App v2 brief): an opt-in weekly check on Today. Offered
 * once on a Sunday; with a yes, every Sunday it asks for one plan for the coming
 * week, using the best shared free time it already knows. Steps aside once a plan
 * is in. No alerts: it waits on Today. Switch it in Settings.
 * Roadmap C2: guided in three short screens (look back, pick one plan, done) with a
 * streak that never guilts: "Pause this week" skips the week without breaking it.
 */
import { useEffect, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { StackItem } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { Fold } from "@/components/ui/Fold";
import { Reflow } from "@/components/ui/Reflow";
import { glyph } from "@/components/ui/glyph";
import { Tile } from "@/components/ui/kit";
import { useAdd } from "@/components/app/add/AddSheet";
import { addDays, atLocal, fmtDayShort, isoFromMs, parseISODate, startOfWeek } from "@/lib/dates";
import { joinedSpaces } from "@/lib/dayRows";
import { plansAhead, sundayStep } from "@/lib/domain/sundayMinute";
import { nextSharedTime, planIn } from "@/lib/plan";
import { cloudEnabled } from "@/lib/cloud/client";
import { spaceToFill } from "@/lib/inviteFirst";
import { hasSharedPlan } from "@/lib/people";
import { togetherLine } from "@/lib/togetherLine";
import { haptic, setPrefs, showsScore, usePrefs, type Prefs } from "@/lib/prefs";
import { ME, type State } from "@/lib/store";
import { tr, trn } from "@/lib/i18n";
import { streakState } from "@/lib/domain/kept";
import { weekScore } from "@/lib/domain/score";
import { TOGETHER_SCORE } from "@/lib/domain/scoreFlag";
import { isPaused, pauseWeek } from "@/lib/kept";
import { keptLog, keptPlanFor } from "@/lib/planAnswer";
import { pausedDays } from "@/lib/lowDay";
import { SIMPLIFY } from "@/lib/simplify";
import { countFunnelStep } from "@/lib/togetherCount";
import { offerPro } from "@/lib/proTriggers";
import { WEEK_PICTURE } from "@/lib/domain/weekPictureFlag";
import { openWeekPicture } from "@/lib/shareCards";
import { isLastOpen, usePauseTurn } from "@/lib/weekTogether";
import { pictureSpaces } from "@/lib/weekPicture";

/** Which screen of the minute is due today, or null; `ahead` = shared plans in the coming week (also used by the weekly card). */
export function minuteFor(s: State, today: string, prefs: Prefs, justPaused = false) {
  const shared = s.spaces.filter((sp) => sp.kind !== "personal" && sp.members.some((m) => m.id !== ME));
  const ahead = plansAhead(s.events, new Set(shared.map((sp) => sp.id)), atLocal(addDays(today, 1), "00:00"));
  const weekday = parseISODate(today).getDay();
  // Simplify item 7 (WCW-185): shift and night workers get it on their first open of the week.
  const flexible = SIMPLIFY && (prefs.work === "shifts" || prefs.work === "nights");
  const step = sundayStep({ today, weekday, pref: prefs.sundayMinute, done: prefs.sundayDone, hasCompany: shared.length > 0, hadPlan: hasSharedPlan(s), plansAhead: ahead.length, flexible });
  // The invite card above asks first: two dark buttons, and a weekly plan with people who aren't here yet (WCW-252).
  const waits = step === "offer" && !!spaceToFill(s.spaces, ME, s.activeSpaceId, prefs.inviteHidden, cloudEnabled);
  // A paused week is left alone (WCW-261); only the card it was paused in still says so.
  const isOff = TOGETHER_SCORE && !justPaused && isPaused(addDays(today, 1));
  return { step: waits || isOff ? null : step, shared, ahead, weekday };
}

export function SundayMinute(props: { s: State; now: number; today: string }) {
  return <Fold>{useCard(props)}</Fold>;
}

/** The card, or null when there is nothing to show; Fold sees to how it comes and goes. */
function useCard({ s, now, today }: { s: State; now: number; today: string }) {
  const prefs = usePrefs();
  const add = useAdd();
  const [picked, setScreen] = useState<"back" | "pick" | "paused">("back");
  usePauseTurn();
  // Paused here and carried on in "Your week together": it asks again.
  const screen = picked === "paused" && !isPaused(addDays(today, 1)) ? "back" : picked;
  const log = keptLog(s); // read anew: the card above may be answered while this one stands here
  const { step, shared, ahead, weekday } = minuteFor(s, today, prefs, screen === "paused");
  // WCW-186: the minute asked for a plan (once per page load; off until FUNNEL_COUNT_ON).
  useEffect(() => { if (step === "pick") countFunnelStep("sunday_shown"); }, [step]);
  // WCW-189: the minute landed on "This week has a plan"; the registry may offer Pro's next step.
  const setSpace = step === "set" ? (ahead[0]?.spaceId ?? null) : null;
  // With the picture of the week to share on it (WCW-262) that waits until the card is put away: it would open over the button.
  useEffect(() => { if (step === "set" && !WEEK_PICTURE) offerPro("sunday", setSpace, 1500); }, [step, setSpace]);
  if (!step) return null;

  // The week it closes: this one on a Sunday, last week for whoever opens it later (shift workers).
  const closed = weekday === 0 ? today : addDays(today, -7);
  const inView = joinedSpaces(s), isClosedPaused = TOGETHER_SCORE && isPaused(closed);
  const points = TOGETHER_SCORE && showsScore(prefs) && !isClosedPaused ? weekScore(s.activity, inView.size ? inView : joinedSpaces({ ...s, activeSpaceId: null }), closed, isoFromMs, s.events).total : 0;
  // With the score a week is Monday to Sunday everywhere, and a holiday together belongs to every week it was in.
  const from = TOGETHER_SCORE ? startOfWeek(closed) : addDays(today, -6), to = addDays(from, 6);
  const keptThen = Object.values(log).filter((e) => e.a === "kept" && (e.to ?? e.day) >= from && e.day <= to).length;
  // WCW-199: a quiet week is covered, said kindly; the streak is never "lost" in words.
  const st = streakState(log, today, pausedDays(log, s));
  const streak = st.weeks;
  const streakLine = st.frozen && !(TOGETHER_SCORE && isLastOpen(s, now, today))
    ? TOGETHER_SCORE ? tr("No plan was kept last week, so your streak waited.") : tr("Last week was quiet, so your streak waited.")
    : streak >= 2 ? trn(streak, "{n} week in a row with a plan kept.", "{n} weeks in a row with a plan kept.") : null;
  // Not said while the week isn't over: a plan is on, or nobody has said how one was (WCW-261).
  const isOpenYet = TOGETHER_SCORE && (!!keptPlanFor(s, now) || s.events.some((e) => e.start <= now && e.end > now && e.rsvp?.[ME] !== "no" && shared.some((sp) => sp.id === e.spaceId)));
  const weekLine = isClosedPaused ? ""
    : points > 0 ? (weekday === 0 ? trn(points, "This week: {n} point together.", "This week: {n} points together.") : trn(points, "Last week: {n} point together.", "Last week: {n} points together."))
    : keptThen > 0 ? (weekday === 0 || !TOGETHER_SCORE ? trn(keptThen, "This week: {n} plan kept.", "This week: {n} plans kept.") : trn(keptThen, "Last week: {n} plan kept.", "Last week: {n} plans kept.")) : isOpenYet ? "" : tr("A quiet week. That’s fine.");
  const backLine = [weekLine, streakLine].filter(Boolean).join(" ");
  // On a Sunday the week to pause is the one that starts tomorrow, and the card above shows the one that ends today.
  const isNext = TOGETHER_SCORE && weekday === 0;
  const done = () => {
    haptic("soft");
    setPrefs({ sundayDone: today });
    if (step === "set" && WEEK_PICTURE) offerPro("sunday", setSpace, 1500);
  };
  const next = step === "pick" ? nextSharedTime(s) : null;
  const line = next ? togetherLine(next.space.members.filter((m) => m.id !== ME).map((m) => m.name), next.window, now) : null;
  const spaceId = next?.space.id ?? (shared.length === 1 ? shared[0].id : undefined);

  return (
    <Card padding={4} elevation="low" data-testid="sunday-minute">
      <HStack gap={3} vAlign="start">
        <Tile hue="purple"><Icon icon={glyph(step === "set" ? "calendarCheck" : "clock")} /></Tile>
        <StackItem size="fill">
          <Reflow isOpen>
          <VStack gap={3}>
            {step === "offer" && (
              <>
                <VStack gap={1}>
                  <Text weight="semibold">{tr("A Sunday minute?")}</Text>
                  <Text type="supporting" color="secondary" textWrap="pretty">{tr("Every Sunday, one minute here to pick one plan for the week with your people. No alerts.")}</Text>
                </VStack>
                <HStack gap={2} wrap="wrap">
                  <Button variant="primary" className="wrap-label" label={tr("Yes, every Sunday")} onClick={() => { haptic("tap"); setPrefs({ sundayMinute: true }); }} />
                  <Button variant="secondary" className="wrap-label" label={tr("No thanks")} onClick={() => { haptic("soft"); setPrefs({ sundayMinute: false }); }} />
                </HStack>
              </>
            )}
            {step === "pick" && screen === "back" && (
              <>
                <VStack gap={1}>
                  <Text type="supporting" color="secondary">{tr("Step {n} of 3", { n: 1 })}</Text>
                  <Text weight="semibold">{weekday === 0 ? tr("Your Sunday minute") : tr("Your weekly minute")}</Text>
                  {backLine && <Text type="supporting" color="secondary" textWrap="pretty">{backLine}</Text>}
                </VStack>
                <HStack gap={2} wrap="wrap" className="sunday-row">
                  <Button variant="primary" label={tr("Next")} onClick={() => { haptic("tap"); setScreen("pick"); }} />
                  <Button variant="secondary" className="wrap-label" label={isNext ? tr("Pause next week") : tr("Pause this week")} onClick={() => { haptic("soft"); setScreen("paused"); pauseWeek(addDays(today, 1)); }} />
                </HStack>
              </>
            )}
            {step === "pick" && screen === "paused" && (
              <VStack gap={1} role="status">
                <Text weight="semibold">{isNext ? tr("Next week is paused") : tr("Paused for this week")}</Text>
                <Text type="supporting" color="secondary" textWrap="pretty">{tr("Your streak waits for you. See you next Sunday.")}</Text>
              </VStack>
            )}
            {step === "pick" && screen === "pick" && (
              <>
                <VStack gap={1}>
                  <Text type="supporting" color="secondary">{tr("Step {n} of 3", { n: 2 })}</Text>
                  <Text weight="semibold">{tr("One plan for this week")}</Text>
                  <Text type="supporting" color="secondary" textWrap="pretty">{line ? `${line} ${tr("Make it the plan for this week?")}` : tr("Pick one plan for this week. Find a time, or let everyone vote.")}</Text>
                </VStack>
                <HStack gap={2} wrap="wrap" className="sunday-row">
                  {next
                    ? <Button variant="primary" className="wrap-label" label={tr("Plan it")} icon={<Icon icon={glyph("plus")} />} onClick={() => { countFunnelStep("sunday_planned"); add("event", planIn(s, next.space.id, next.window)); }} />
                    : <Button variant="primary" className="wrap-label" label={tr("Find time")} href="/app/find-time" />}
                  <Button variant="secondary" className="wrap-label" label={tr("Ask with a poll")} icon={<Icon icon={glyph("poll")} />} onClick={() => { countFunnelStep("sunday_planned"); add("poll", spaceId ? { spaceId } : undefined); }} />
                </HStack>
              </>
            )}
            {step === "set" && (
              <>
                <VStack gap={1} role="status">
                  <Text type="supporting" color="secondary">{tr("Step {n} of 3", { n: 3 })}</Text>
                  <Text weight="semibold">{tr("This week has a plan")}</Text>
                  <Text type="supporting" color="secondary" textWrap="pretty">{`${ahead[0].title} · ${fmtDayShort(ahead[0].start)}`}{streakLine ? ` · ${streakLine}` : ""}</Text>
                </VStack>
                {WEEK_PICTURE && pictureSpaces({ ...s, activeSpaceId: ahead[0].spaceId }).length > 0 && <HStack className="sunday-row"><Button variant="secondary" className="wrap-label" label={tr("Share your week")} icon={<Icon icon={glyph("share")} />} onClick={() => { haptic("tap"); openWeekPicture({ week: startOfWeek(addDays(today, 1)), spaceId: ahead[0].spaceId }); }} /></HStack>}
              </>
            )}
          </VStack>
          </Reflow>
        </StackItem>
        {step !== "offer" && <IconButton label={weekday === 0 ? tr("Done for this Sunday") : tr("Not now")} icon={<Icon icon={glyph("x")} />} variant="ghost" size="md" onClick={done} />}
      </HStack>
    </Card>
  );
}
