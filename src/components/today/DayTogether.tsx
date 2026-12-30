"use client";
/**
 * "Today together" (Wave 1, slice 3, WCW-261): what is shared today, one tick each, and what the week adds up to. One card
 * where there were four: the question about yesterday's plan, today's tasks and chores of the spaces you share, what is left to
 * buy, and the weeks in a row. The rows are picked in src/lib/dayRows.ts, the points counted in src/lib/domain/score.ts.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "@astryxdesign/core/Button";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { List, ListItem } from "@astryxdesign/core/List";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { useGlide } from "@/components/ui/Glide";
import { GlideCard } from "@/components/ui/GlideCard";
import { glyph } from "@/components/ui/glyph";
import { HoldMenu } from "@/components/ui/ItemMenu";
import { SectionHeader, useShopMenu, useShopRows, useTaskMenu, useTaskRows } from "@/components/ui/kit";
import { metaLine } from "@/components/ui/MetaLine";
import { useLeaving } from "@/components/ui/Sheet";
import { nextTogether } from "@/lib/countdown";
import { fmtTime, fmtTimeRange, isoFromMs } from "@/lib/dates";
import { dayRows, type DayRow, type DayTakes } from "@/lib/dayRows";
import type { KeptAnswer } from "@/lib/domain/kept";
import { FUNNEL_COUNT_ON } from "@/lib/domain/funnelCount";
import { answerLine } from "@/lib/domain/planAnswers";
import { weekScore } from "@/lib/domain/score";
import { noteDaily } from "@/lib/funnel";
import { tr, trn } from "@/lib/i18n";
import { skip } from "@/lib/kept";
import { keptPlanFor, takeBackPlan } from "@/lib/planAnswer";
import { haptic, showsScore, usePrefs } from "@/lib/prefs";
import { spaceLabel } from "@/lib/spaceName";
import { ME, memberName, spaceById, type CalEvent, type State } from "@/lib/store";
import { drawn, sitsDone, useHeldRows } from "@/lib/ticking";
import { countWave1 } from "@/lib/togetherCount";
import { usePauseTurn, weekTogether } from "@/lib/weekTogether";
import { PlanSaid, sayPlan, type Said } from "./PlanSaid";
import { pointWords, ScoreStrip } from "./ScoreStrip";
import { ANSWER, WeekSheet } from "./WeekSheet";

/** Rows shown before "Show more": the day at a glance, not a list to work through. */
const ROWS = 4;
/** A tick of mine this short ago is why the number just went up. */
const JUST_MS = 5_000;

export interface DayCtx { joined: ReadonlySet<string>; takes: DayTakes; /** The countdown stands above, and speaks of the next plan itself. */ hasCountdown: boolean }

/** Keyed by day and space, so a new day or another space starts it afresh. */
export function DayTogether(props: { s: State; now: number; today: string; day: DayCtx }) {
  return <Card key={`${props.today} ${props.s.activeSpaceId}`} {...props} />;
}

function Card({ s, now, today, day: { joined, takes, hasCountdown } }: { s: State; now: number; today: string; day: DayCtx }) {
  const prefs = usePrefs(), glide = useGlide(), waiting = useHeldRows();
  usePauseTurn();
  const showSpace = joined.size > 1;
  const taskRow = useTaskRows(s, showSpace, true), shopRow = useShopRows(s, { showSpace });
  const taskMenu = useTaskMenu(), shopMenu = useShopMenu();
  const [isAll, setAll] = useState(false), [isOpen, setOpen] = useState(false), isLeaving = useLeaving(isOpen);

  // ---------- Did it happen? One question at a time, and after its answer none in its place under the thumb. ----------
  const here = (id: string) => joined.has(id);
  const [asked, setAsked] = useState(() => keptPlanFor(s, now, here));
  if (!asked) { const p = keptPlanFor(s, now, here); if (p) setAsked(p); } // it ended while the app was open
  const [said, setSaid] = useState<Said[]>([]), [gone, setGone] = useState<string[]>([]);
  const put = (id: string) => { setGone([...gone, id]); setSaid(said.filter((x) => x.plan.id !== id)); };
  const say = (plan: CalEvent, a: KeptAnswer, at?: Element | null) => setSaid([...said.filter((x) => x.plan.id !== plan.id), sayPlan(plan, a, today, at)]);
  const unsay = (id: string) => setSaid(said.filter((x) => x.plan.id !== id));

  const week = weekTogether(s, joined, today), total = week.score.total;
  const counted = useMemo(() => { const t = hasCountdown ? nextTogether(s, now) : null; return t?.kind === "plan" ? t.event.id : undefined; }, [s, now, hasCountdown]);
  const rows = dayRows(s, joined, { now, today, takes, counted, still: (items) => drawn(items, waiting).filter((x) => !sitsDone(x, waiting)) });

  // The number went up because of me: counted once, and said once to somebody who can't see it climb.
  const [heard, setHeard] = useState("");
  const was = useRef(total);
  useEffect(() => {
    const isUp = total > was.current;
    was.current = total;
    if (!isUp) return;
    const last = s.activity.reduce((x, y) => (y.at > x.at ? y : x), s.activity[0]);
    if (last?.by !== ME || Date.now() - last.at > JUST_MS) return;
    countWave1("score_tick");
    if (!showsScore(prefs) || week.isPaused) return;
    const t = setTimeout(() => setHeard(`${total} ${pointWords(total, 1)}`), 900); // after what the tick itself says
    return () => clearTimeout(t);
  }, [total, s.activity, prefs, week.isPaused]);

  const isRun = week.run.weeks >= 2 || week.run.frozen, isFrozen = week.run.frozen;
  const plan = asked && !gone.includes(asked.id) ? s.events.find((e) => e.id === asked.id && e.end <= now) : undefined;
  const isStarting = !total && !week.last && !week.run.weeks && !week.isPaused;
  const hasStrip = showsScore(prefs) && (!isStarting || rows.length > 0 || !!plan);
  useEffect(() => {
    if (!hasStrip || !isRun || !FUNNEL_COUNT_ON) return;
    noteDaily("streak_view", today);
    if (isFrozen) noteDaily("streak_frozen", today);
  }, [hasStrip, isRun, isFrozen, today]);

  const name = (spaceId: string) => (showSpace ? spaceLabel(spaceById(s, spaceId)!) : "");
  const list: ReactNode[] = [];

  // An answer stays with what follows it until it is put away: thanks, what it cost, a new time.
  const answered = (x: Said) => (
    <ListItem
      key={x.plan.id} align="start" className="day-said" data-testid="day-said"
      startContent={x.a === "kept"
        ? <CheckboxInput label={tr("It happened: {title}", { title: x.plan.title })} isLabelHidden value onChange={() => { haptic("soft"); takeBackPlan(x.plan); unsay(x.plan.id); }} />
        : <span className="day-glyph"><Icon icon={glyph("calendarCheck")} color="secondary" /></span>}
      label={<PlanSaid s={s} said={x} more={lastWeek(s, joined, x, week.score.days[0].day)} onGone={() => put(x.plan.id)} onUndo={() => unsay(x.plan.id)} />}
      endContent={<IconButton label={tr("Close")} icon={<Icon icon={glyph("x")} />} variant="ghost" size="md" onClick={() => { haptic("soft"); put(x.plan.id); }} />}
    />
  );
  if (plan) {
    const mine = said.find((x) => x.plan.id === plan.id), theirs = answerLine(s.activity, plan);
    list.push(mine ? answered(mine) : theirs ? (
      // Somebody else was quicker.
      <ListItem
        key={plan.id} data-testid="day-asked"
        startContent={theirs.action === "kept" ? <CheckboxInput label={tr("It happened: {title}", { title: plan.title })} isLabelHidden value isReadOnly /> : <span className="day-glyph"><Icon icon={glyph("calendarCheck")} color="secondary" /></span>}
        label={<Text weight="medium">{plan.title}</Text>}
        description={metaLine([tr(ANSWER[theirs.action]), theirs.by === ME ? "" : memberName(s, theirs.by)].filter(Boolean).join(" · "))}
        endContent={<IconButton label={tr("Close")} icon={<Icon icon={glyph("x")} />} variant="ghost" size="md" onClick={() => { haptic("soft"); put(plan.id); }} />}
      />
    ) : (
      <ListItem
        key={plan.id} align="start" className="day-ask" data-testid="day-asked"
        startContent={<CheckboxInput label={tr("It happened: {title}", { title: plan.title })} isLabelHidden value={false} onChange={(_, e) => say(plan, "kept", e.target)} />}
        label={<Text weight="medium" textWrap="pretty">{tr("Did “{plan}” happen?", { plan: plan.title })}</Text>}
        description={
          <VStack gap={0}>
            {name(plan.spaceId) && metaLine(name(plan.spaceId))}
            <HStack gap={2} wrap="wrap" className="day-no">
              <Button variant="ghost" label={tr("We moved it")} onClick={() => say(plan, "moved")} />
              <Button variant="ghost" label={tr("It didn’t")} onClick={() => say(plan, "missed")} />
            </HStack>
          </VStack>
        }
        endContent={<IconButton label={tr("Not now")} icon={<Icon icon={glyph("x")} />} variant="ghost" size="md" onClick={() => { haptic("soft"); skip(plan.id); put(plan.id); }} />}
      />
    ));
  }
  for (const x of said) if (x.plan.id !== plan?.id) list.push(answered(x));

  const planRow = (r: Extract<DayRow, { kind: "now" | "later" }>) => {
    const { id, title, start, end, allDay, spaceId } = r.plan, isNow = r.kind === "now";
    return (
      <ListItem
        key={id} href={`/app/calendar?date=${isoFromMs(start)}`} data-testid="day-plan"
        startContent={isNow
          ? <CheckboxInput label={tr("It happened: {title}", { title })} isLabelHidden value={false} onChange={(_, e) => say(r.plan, "kept", e.target)} />
          : <span className="day-glyph"><Icon icon={glyph("calendar")} color="secondary" /></span>}
        label={<Text weight="medium">{title}</Text>}
        description={metaLine([allDay ? tr("All day") : isNow ? tr("Until {time}", { time: fmtTime(end) }) : fmtTimeRange(start, end), name(spaceId)].filter(Boolean).join(" · "))}
      />
    );
  };
  for (const r of rows) {
    if (r.kind === "task") list.push(taskRow(r.task));
    else if (r.kind === "shop") list.push(shopRow(r.item));
    else if (r.kind === "buy") list.push(
      <ListItem
        key={r.id} href={`/app/space?id=${r.spaceId}&tab=shopping`}
        startContent={<span className="day-glyph"><Icon icon={glyph("cart")} color="secondary" /></span>}
        label={<Text weight="medium">{trn(r.n, "{n} item to buy", "{n} items to buy")}</Text>}
        description={metaLine([name(r.spaceId), `${r.items.slice(0, 3).map((x) => x.title).join(", ")}…`].filter(Boolean).join(" · "))}
        endContent={<Icon icon="chevronRight" color="secondary" />}
      />,
    );
    else if (!said.some((x) => x.plan.id === r.id)) list.push(planRow(r));
  }

  const isTask = (id: string) => s.tasks.some((t) => t.id === id);
  const menu = {
    actionsFor: (id: string) => (isTask(id) ? taskMenu : shopMenu).actionsFor(id),
    label: (id: string) => (isTask(id) ? taskMenu : shopMenu).label(id),
    noteFor: (id: string) => (isTask(id) ? taskMenu : shopMenu).noteFor(id),
  };
  // One row more is shown, not announced.
  const more = isAll || list.length <= ROWS + 1 ? 0 : list.length - ROWS;
  if (!hasStrip && !list.length && !isOpen && !isLeaving) return null;
  return (
    <VStack gap={3} as="section" aria-labelledby="day-h" data-testid="day-together" data-tour="day-together">
      <SectionHeader id="day-h" title={tr("Today together")} />
      <GlideCard padding={0}>
        {hasStrip && <ScoreStrip week={week} where={s.activeSpaceId ?? "all"} today={today} spaces={joined.size} isStarting={isStarting} onOpen={() => { haptic("select"); setOpen(true); }} />}
        {list.length > 0 && <div className="day-rows" data-under={hasStrip || undefined}><HoldMenu {...menu}><List hasDividers animatedLayout={glide}>{more ? list.slice(0, ROWS) : list}</List></HoldMenu></div>}
        {more > 0 && <div className="day-more"><Button variant="ghost" size="lg" width="100%" label={trn(more, "Show {n} more", "Show {n} more")} onClick={() => { haptic("tap"); setAll(true); }} /></div>}
      </GlideCard>
      <span className="sr-only" role="status">{heard}</span>
      <WeekSheet s={s} week={week} joined={joined} now={now} today={today} isOpen={isOpen} onOpenChange={setOpen} onSaid={(id, isAnswered) => { unsay(id); setGone(isAnswered ? [...gone, id] : gone.filter((x) => x !== id)); }} />
    </VStack>
  );
}

/** A plan of last week raises last week's number, not the one above: so it says that one. */
function lastWeek(s: State, joined: ReadonlySet<string>, x: Said, monday: string): string | undefined {
  const day = isoFromMs(x.plan.start);
  if (x.a !== "kept" || day >= monday) return undefined;
  const n = weekScore(s.activity, joined, day, isoFromMs).total;
  return `${trn(n, "Last week: {n} point", "Last week: {n} points")}.`;
}
