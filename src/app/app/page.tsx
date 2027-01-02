"use client";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { Fold } from "@/components/ui/Fold";
import { useSettle } from "@/components/ui/useSettle";
import { PageHeader, SpaceFilter } from "@/components/ui/kit";
import dynamic from "next/dynamic";
// Arranging Today is Pro and rare: its drag-and-drop code loads only when it opens (page weight, review 2026-12-16).
const TodayEditor = dynamic(() => import("@/components/today/TodayEditor").then((m) => m.TodayEditor), { ssr: false });
import { ProChip, useProChip } from "@/components/app/ProMoments";
import { PaymentProblems } from "@/components/app/PaymentProblem";
import { TodayProPrompt } from "@/components/today/ProPrompt";
import { InviteFirst } from "@/components/today/InviteFirst";
import { ImportPrompt } from "@/components/today/ImportPrompt";
import { ThanksCard } from "@/components/app/costs/ThanksCard";
import { COSTS_TOGETHER } from "@/lib/domain/costsTogether";
import { TOGETHER_SCORE } from "@/lib/domain/scoreFlag";
import { joinedSpaces, takesTask } from "@/lib/dayRows";
import { DROP_IT_IN } from "@/lib/domain/dropFlag";
import { LOW_BATTERY } from "@/lib/domain/lowBatteryFlag";
import { AskedCard } from "@/components/today/AskedCard";
import { LowBattery } from "@/components/today/LowBattery";
import { KeptPrompt } from "@/components/today/KeptPrompt";
import { MonthRecap } from "@/components/today/MonthRecap";
import { RescuePrompt } from "@/components/today/Countdown";
import { noteDaily } from "@/lib/funnel";
import { SundayMinute } from "@/components/today/SundayMinute";
import { WeeklyCard } from "@/components/today/WeeklyCard";
import { InstallCard } from "@/components/today/InstallCard";
import { LogStreak } from "@/components/today/LogStreak";
import { RemindIdeas } from "@/components/today/TodayReminders";
import { StreakRow } from "@/components/today/Streak";
import { spaceToFill } from "@/lib/inviteFirst";
import { hasBegun, hasCompany, hasMarkedTime, hasShared, notJoined } from "@/lib/people";
import { budgetSpace } from "@/components/app/budget/read";
import { SIMPLIFY } from "@/lib/simplify";
import { budgetOnToday } from "@/lib/domain/simplify";
import { TodayWidget, type WidgetCtx } from "@/components/today/Widgets";
import "@/components/today/today.css";
import { fmtDateLong, greeting, isoFromMs } from "@/lib/dates";
import { dayLine } from "@/lib/dayLine";
import { nextSharedTime } from "@/lib/plan";
import { haptic, isOn, prefersReducedMotion, setPrefs, usePrefs } from "@/lib/prefs";
import { useSpacePro, useTodayPro } from "@/lib/todayPro";
import { useEntitledSpaces } from "@/lib/pro";
import { timelineUnlocked, todayHours } from "@/lib/timeline";
import { cloudEnabled } from "@/lib/cloud/client";
import { canBuyPro, useExperimentStates } from "@/lib/proTrial";
import { inScope, useAppState, ME, type Space } from "@/lib/store";
import { logOwner } from "@/lib/logWatch";
import { useLowDay } from "@/lib/lowDay";
import { togetherLine } from "@/lib/togetherLine";
import { useNow } from "@/lib/useNow";
import { tr } from "@/lib/i18n";
import { dominantKind, effectiveLayout, visibleWidgets, type Widget } from "@/lib/todayLayout";
import { spaceLabel } from "@/lib/spaceName";

export const ARRANGE_FLAG = "wcw-arrange";
function readArrangeFlag(): boolean {
  try { return typeof window !== "undefined" && sessionStorage.getItem(ARRANGE_FLAG) === "1"; } catch { return false; }
}

/**
 * Today: what matters now, as cards in the order each person checks them
 * (WCW-057). Everyone gets a sensible order for their kind of space; Pro lets
 * you arrange it yourself (WCW-D64). Every list row acts in place.
 */
export default function TodayPage() {
  const s = useAppState()!;
  const now = useNow();
  const today = isoFromMs(now);
  const prefs = usePrefs();
  const pro = useTodayPro();
  const proChip = useProChip();
  // Settings → "Arrange Today" leaves a one-visit flag: null = open once Pro is known.
  const [editState, setEditing] = useState<boolean | null>(() => (readArrangeFlag() ? null : false));
  const editing = (editState ?? false) || (editState === null && pro);
  const [hint, setHint] = useState(false);
  const foot = useRef<HTMLDivElement>(null);
  // The answer to "Arrange Today" unfolds under the last button on the page, behind the tab bar:
  // the page comes up with it, or the tap would seem to do nothing (WCW-219).
  useEffect(() => {
    if (!hint) return;
    const calm = prefersReducedMotion();
    const t = setTimeout(() => foot.current?.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" }), calm ? 0 : 280);
    return () => clearTimeout(t);
  }, [hint]);
  const cards = useSettle<HTMLDivElement>(s.activeSpaceId); // another space picked above: its cards settle in
  useEffect(() => { try { sessionStorage.removeItem(ARRANGE_FLAG); } catch { /* blocked storage */ } }, []);
  // Roadmap A3: daily opens, counted once a day per device.
  useEffect(() => { noteDaily("today_open", today); }, [today]);

  const kind = dominantKind(s.spaces, s.activeSpaceId);
  const work = prefs.work;
  // A saved arrangement counts only with Pro; without it Today keeps the suggested order.
  const saved = pro ? prefs.todayLayout : null;
  // What somebody added shows, also where that card is off by default; it stays for the visit, so the last tick can play (WCW-259).
  const [filled, setFilled] = useState<Widget[]>([]);
  const filling = DROP_IT_IN ? ([["tasks", inScope(s, s.tasks).some((t) => !t.done)], ["shopping", inScope(s, s.shopping).some((x) => !x.done)], ["polls", inScope(s, s.polls).some((p) => !p.confirmedOptionId)]] as const).filter(([w, on]) => on && !filled.includes(w)).map(([w]) => w) : [];
  if (filling.length) setFilled([...filled, ...filling]);
  const layout = effectiveLayout(saved, kind, prefs.todayHidden, work, filled);
  // Nothing about Pro until these people have had a first time or plan together: value first (review
  // 2026-12-16). A marked day isn't that yet, setup itself marks some (WCW-252).
  const shared = useMemo(() => new Set(s.spaces.filter((x) => hasShared(s, x)).map((x) => x.id)), [s]);
  const proAsks = shared.size > 0;
  const budgetPro = useSpacePro(budgetSpace(s)?.id);
  const unavailable = [...new Set<Widget>([
    // The budget is Pro-only: a card that is only a lock waits as long.
    ...(!budgetPro && !proAsks ? ["budget" as const] : []),
    // Simplify ship-now item 5 (WCW-185): no budget card on Today until the space uses money
    // (a budget set or a cost added), and none without Pro: the Budget tab has it (WCW-226).
    ...(SIMPLIFY && !budgetOnToday(s, budgetSpace(s)?.id, budgetPro) ? ["budget" as const] : []),
    ...(!isOn(prefs, "polls") ? ["polls" as const] : []),
    ...(!isOn(prefs, "shopping") ? ["shopping" as const] : []),
    ...(!isOn(prefs, "expenses") ? ["balances" as const, "budget" as const] : []),
    // Photos are shared through an account; builds without one have nothing to show.
    ...(!cloudEnabled ? ["photos" as const] : []),
  ])];
  // Who is free tonight says nothing about a name that never opened the app (WCW-252). An order of your own stays as you made it.
  const begun = hasBegun(s);
  const shown = visibleWidgets(layout, begun || saved ? unavailable : [...unavailable, "tonight"]);
  // Cards Pro would unlock, in Today's order. More than one: they stay quiet and one prompt above the first carries the ask.
  // The timeline alone says it itself, with the way there: a card above it said the same thing again (WCW-226).
  const entitled = useEntitledSpaces();
  const tlSpace = todayHours(s, today, now).space;
  const bSpace = budgetSpace(s);
  // A space nobody has joined yet asks for its people first, also when their name is there already (WCW-242).
  const toFill = spaceToFill(s.spaces, ME, s.activeSpaceId, prefs.inviteHidden, cloudEnabled);
  const locked = shown.flatMap((w): { w: Widget; sp: Space; what: string }[] =>
    w === "shifts" && tlSpace && shared.has(tlSpace.id) && !timelineUnlocked(tlSpace.id, (id) => entitled.has(id)) ? [{ w, sp: tlSpace, what: tr("everyone on one timeline") }]
    : w === "budget" && bSpace && shared.has(bSpace.id) && !budgetPro ? [{ w, sp: bSpace, what: tr("a shared monthly budget") }]
    : []);
  // Asked only of somebody who can switch it on there: for the others each card keeps its quiet lock (WCW-252).
  const trials = useExperimentStates();
  const ask = locked.find((l) => canBuyPro(l.sp, trials.get(l.sp.id)));
  const proAsk = !!ask && locked.length === 1 && ask.w === "shifts";
  const prompt = proAsk ? undefined : ask;
  // "Today together" (WCW-261): what the spaces somebody has joined share today. The lists leave it that much.
  const joined = joinedSpaces(s), takes = { tasks: shown.includes("tasks"), chores: shown.includes("chores"), shopping: shown.includes("shopping") };
  const day = TOGETHER_SCORE && shown.includes("day") && joined.size > 0 ? { joined, takes, hasCountdown: shown.includes("next") } : undefined;
  const ctx: WidgetCtx = { s, now, today, choresShown: takes.chores, remindersShown: shown.includes("reminders"), proAsk, day };
  // It asks "Did it happen?" itself, in its rows.
  const askElsewhere = day && ((spaceId: string) => !joined.has(spaceId));

  // What today holds. The next time you're all free has its own card right below; only when that
  // card is off does the line say it, and only from a confirmed window, never a guess (WCW-226).
  const next = shown.includes("next") ? null : nextSharedTime(s);
  const line = (next && togetherLine(next.space.members.filter((m) => m.id !== ME).map((m) => m.name), next.window, now)) ?? dayLine(s, today, now, day && { plan: (e) => joined.has(e.spaceId), task: (t) => takesTask(t, joined, today, takes) });

  // A low-battery day (WCW-260) needs something to make lighter: a planner nobody has written in yet doesn't offer it.
  const low = useLowDay(logOwner(s), now), hasAnything = s.tasks.length > 0 || s.events.length > 0 || s.availability.length > 0;

  const arrange = () => {
    haptic("tap");
    if (pro) { setEditing(true); window.scrollTo({ top: 0 }); } else setHint((h) => !h);
  };

  if (editing) {
    return (
      <TodayEditor
        layout={layout}
        unavailable={unavailable}
        isDefault={!prefs.todayLayout}
        onChange={(l) => setPrefs({ todayLayout: l })}
        onReset={() => setPrefs({ todayLayout: null, todayHidden: [] })}
        onDone={() => { setEditing(false); window.scrollTo({ top: 0 }); }}
      />
    );
  }

  // With one system for the week (WCW-261) its run stands in "Today together" once somebody has joined, and the stamps on your profile.
  const run = <StreakRow key={`streak ${today}`} s={s} now={now} today={today} />; // anew each day, like the weekly card below
  const streaks = TOGETHER_SCORE ? !joined.size && run : <><LogStreak s={s} today={today} />{run}</>;
  // While nobody has joined, the invite stands first: on a small phone its button slipped under the tab bar (WCW-270).
  const easy = LOW_BATTERY && hasAnything && <LowBattery s={s} now={now} />;
  return (
    <VStack gap={6}>
      <PageHeader
        eyebrow={fmtDateLong(today).replace(/(\d\.?) /, "$1\u00a0")} // two lines beside "Try Pro": the day stays with its month
        title={greeting(s.profile.name.trim())}
        subtitle={line ?? undefined}
        isEndAbove={proAsks && !!proChip}
        end={
          <HStack gap={2} vAlign="center">
            {proAsks && proChip && <ProChip {...proChip} />}
            {/* Your profile and every setting, one tap from here (WCW-223). */}
            <IconButton label={tr("Settings")} href="/app/you" variant="secondary" size="lg" elevation="low" icon={<Icon icon={glyph("gear")} />} data-tour="settings" />
          </HStack>
        }
      />
      {easy && !toFill ? <VStack gap={3}><SpaceFilter s={s} />{easy}</VStack> : <SpaceFilter s={s} />}
      {/* A failed renewal, for the person who pays only (WCW-D117). */}
      <PaymentProblems />
      {/* What the others asked, before anything the app would like to tell (WCW-259). */}
      {DROP_IT_IN && <AskedCard s={s} now={now} but={low?.plans.map((p) => p.ask)} />}
      {toFill && <InviteFirst key={toFill.id} spaceId={toFill.id} spaceName={spaceLabel(toFill)} kind={toFill.kind} waiting={notJoined(toFill)} isSignedIn={!!s.cloud} />}
      {toFill && easy}
      {/* Calendar import (WCW-198): after the invite ask, never in front of it. A name in the space is enough for it:
          setup promises it "after setup", not once the other person has joined (WCW-242). */}
      {(!toFill || hasCompany(toFill.members)) && <ImportPrompt markedTime={hasMarkedTime(s.availability, ME)} />}
      {COSTS_TOGETHER && <ThanksCard s={s} today={today} />}
      {SIMPLIFY ? (
        <>
          <RescuePrompt s={s} now={now} />
          {/* Decided once per visit; another day is another visit, also with the app left open (WCW-251). */}
          <WeeklyCard key={`week ${today}`} s={s} now={now} today={today} where={askElsewhere} />
        </>
      ) : (
        <>
          <MonthRecap s={s} today={today} />
          <KeptPrompt s={s} now={now} today={today} where={askElsewhere} />
          <RescuePrompt s={s} now={now} />
          <SundayMinute s={s} now={now} today={today} />
        </>
      )}
      <VStack gap={6} ref={cards}>
      {shown.map((w, i) => (
        <Fragment key={w}>
          {prompt && w === prompt.w && <TodayProPrompt spaceId={prompt.sp.id} spaceName={spaceLabel(prompt.sp)} what={locked.filter((l) => l.sp.id === prompt.sp.id).map((l) => l.what)} />}
          <TodayWidget w={w} ctx={ctx} />
          {/* WCW-205: the Home Screen, right under the first card (the time together it keeps close), and only after an overlap or a plan from one. */}
          {i === (day && shown[1] === "day" ? 1 : 0) && <InstallCard />}
          {/* Your streaks come after the time together and your own days, not in front of them (WCW-250). */}
          {i === Math.min(1, shown.length - 1) && streaks}
        </Fragment>
      ))}
      {shown.length === 0 && <><InstallCard />{streaks}</>}
      {begun && shown.includes("reminders") && <RemindIdeas s={s} />}
      </VStack>

      <VStack gap={3} className="today-arrange" ref={foot}>
        <HStack justify="center">
          <Button variant="ghost" label={tr("Arrange Today")} icon={<Icon icon={glyph("sliders")} />} onClick={arrange} aria-expanded={pro ? undefined : hint} />
        </HStack>
        <Fold>{hint && !pro && (
          <Card variant="muted" padding={4}>
            <VStack gap={2}>
              <Text weight="semibold">{tr("Arranging Today comes with Pro")}</Text>
              <Text color="secondary" textWrap="pretty">{tr("Put the cards you use most on top, add chores, balances or your week, and take off the rest. Until then, Today follows the kind of space you use.")}</Text>
              <HStack><Button variant="secondary" label={tr("About Pro")} href="/app/pro" /></HStack>
            </VStack>
          </Card>
        )}</Fold>
      </VStack>
    </VStack>
  );
}
