"use client";
/**
 * "Today together" (Wave 1, slice 3, WCW-261): what is shared today, one tick each, and what the week adds up to. One card
 * where there were four: the question about yesterday's plan, today's tasks and chores of the spaces you share, what is left to
 * buy, and the weeks in a row. The rows are picked in src/lib/dayRows.ts, the points counted in src/lib/domain/score.ts.
 */
import { useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { Button } from "@astryxdesign/core/Button";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { List, ListItem } from "@astryxdesign/core/List";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { useGlide } from "@/components/ui/Glide";
import { GlideCard, newHop } from "@/components/ui/GlideCard";
import { glyph } from "@/components/ui/glyph";
import { HoldMenu } from "@/components/ui/ItemMenu";
import { SectionHeader, useShopMenu, useShopRows, useTaskMenu, useTaskRows } from "@/components/ui/kit";
import { metaLine } from "@/components/ui/MetaLine";
import { useLeaving } from "@/components/ui/Sheet";
import { nextTogether } from "@/lib/countdown";
import { addDays, fmtDayTime, fmtRange, fmtTime, fmtTimeRange, isoFromMs, isPastNight } from "@/lib/dates";
import { dayRows, type DayRow, type DayTakes } from "@/lib/dayRows";
import type { KeptAnswer } from "@/lib/domain/kept";
import { FUNNEL_COUNT_ON } from "@/lib/domain/funnelCount";
import { answerLine } from "@/lib/domain/planAnswers";
import { weekDays, weekScore } from "@/lib/domain/score";
import { noteDaily } from "@/lib/funnel";
import { tr, trn } from "@/lib/i18n";
import { loadSkipped, skip } from "@/lib/kept";
import { keptPlanFor, takeBackPlan } from "@/lib/planAnswer";
import { haptic, showsScore, usePrefs } from "@/lib/prefs";
import { spaceLabel } from "@/lib/spaceName";
import { ME, memberName, spaceById, type CalEvent, type State } from "@/lib/store";
import { drawn, sitsDone, useHeldRows } from "@/lib/ticking";
import { countWave1 } from "@/lib/togetherCount";
import { usePauseTurn, weekPlans, weekTogether } from "@/lib/weekTogether";
import { PlanSaid, sayPlan, type Said } from "./PlanSaid";
import { pointWords, ScoreStrip, WeekRow } from "./ScoreStrip";
import { ANSWER, WeekSheet } from "./WeekSheet";

/** Rows shown before "Show more": the day at a glance, not a list to work through. */
const ROWS = 4;
/** A tick of mine this short ago is why the number just went up. */
const JUST_MS = 5_000;
/** The new number is said after what the tick itself says, and is gone again before it could be an old one. */
const SAY_MS = 900, SAID_MS = 5_000;

export interface DayCtx { joined: ReadonlySet<string>; takes: DayTakes; /** The countdown stands above, and speaks of the next plan itself. */ hasCountdown: boolean }

/** When something was tapped. */
const tapTime = () => Date.now();
/** A question is about the time its plan has: with a new one it is another. */
const turnOf = (e: CalEvent) => `${e.id} ${e.start}`;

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
  const [asked, setAsked] = useState<string[]>([]);
  const [said, setSaid] = useState<Said[]>([]), [gone, setGone] = useState<Record<string, number>>({});
  const planOf = (id: string) => s.events.find((x) => x.id === id);
  /** When a question was settled: put away, or answered by anybody. A plan that is no more settles itself. */
  const settledAt = (id: string) => { const e = planOf(id); return e ? gone[turnOf(e)] ?? (e.end <= now ? answerLine(s.activity, e)?.at : 0) : 0; };
  // Another one follows only when its plan ended after that, while the app was open.
  const ask = keptPlanFor(s, now, (id) => joined.has(id)), settled = asked.map(settledAt);
  if (ask && !asked.includes(ask.id) && settled.every((at) => at !== undefined && at < ask.end)) setAsked([...asked, ask.id]);
  const unsay = (id: string) => setSaid(said.filter((x) => x.plan.id !== id));
  const put = (id: string) => { const e = planOf(id); if (e) setGone({ ...gone, [turnOf(e)]: tapTime() }); unsay(id); };
  // What an answer brings, or takes along again, moves the rows under it at once: the next tap, meant for one that stood there, isn't for what stands there now.
  const [hop] = useState(newHop);
  const calm = (e: MouseEvent) => { if (e.detail && hop.isOn() && !(e.target as Element).closest("[data-asks]")) { e.preventDefault(); e.stopPropagation(); } };
  const say = (plan: CalEvent, a: KeptAnswer, at?: Element | null) => { hop.start(); setSaid([...said.filter((x) => x.plan.id !== plan.id), sayPlan(plan, a, today, at)]); };
  /** It was a slip: what is over is asked about again, also while another question is open. */
  const undo = (id: string) => { hop.start(); unsay(id); const e = planOf(id); if (e && e.end <= now && !asked.includes(id)) setAsked([...asked, id]); };

  const week = weekTogether(s, joined, today), total = week.score.total;
  const counted = useMemo(() => { const t = hasCountdown ? nextTogether(s, now) : null; return t?.kind === "plan" ? t.event.id : undefined; }, [s, now, hasCountdown]);
  const questions = asked.map(planOf).filter((e) => !!e && e.end <= now && gone[turnOf(e)] === undefined && !loadSkipped().includes(e.id)) as CalEvent[];
  // What was ticked while it was on is thanked for where it stood.
  const stay = new Set(said.map((x) => x.plan.id).filter((id) => !questions.some((q) => q.id === id) && s.events.some((e) => e.id === id && answerLine(s.activity, e))));
  const rows = dayRows(s, joined, { now, today, takes, counted, stay, still: (items) => drawn(items, waiting).filter((x) => !sitsDone(x, waiting)) });

  // The number went up because of me: counted once, and said once to somebody who can't see it climb.
  const [heard, setHeard] = useState("");
  const was = useRef(total), voice = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    if (total === was.current) return;
    const isUp = total > was.current, last = s.activity.reduce((x, y) => (y.at > x.at ? y : x), s.activity[0]);
    was.current = total;
    const isMine = isUp && last?.by === ME && Date.now() - last.at <= JUST_MS;
    if (isMine) countWave1("score_tick");
    const words = isMine && showsScore(prefs) && !week.isPaused ? `${total} ${pointWords(total, 1)}` : "";
    clearTimeout(voice.current);
    voice.current = setTimeout(() => { setHeard(words); voice.current = setTimeout(() => setHeard(""), SAID_MS); }, words ? SAY_MS : 0);
  }, [total, s.activity, prefs, week.isPaused]);
  useEffect(() => () => clearTimeout(voice.current), []);

  const isRun = week.run.weeks >= 2 || week.run.frozen, isFrozen = week.run.frozen;
  const isStarting = !total && !week.last && !week.run.weeks && !week.isPaused;
  // The way to the week page is there as long as that has something to change.
  const hasWeek = !isStarting || rows.length > 0 || questions.length > 0 || weekPlans(s, joined, now).some((e) => answerLine(s.activity, e));
  const hasStrip = hasWeek && showsScore(prefs), open = () => { haptic("select"); setOpen(true); };
  useEffect(() => {
    if (!hasWeek || !isRun || !FUNNEL_COUNT_ON) return;
    noteDaily("streak_view", today);
    if (isFrozen) noteDaily("streak_frozen", today);
  }, [hasWeek, isRun, isFrozen, today]);

  const name = (spaceId: string) => (showSpace ? spaceLabel(spaceById(s, spaceId)!) : "");
  const list: ReactNode[] = [];

  const isOneOfMany = questions.length + rows.filter((r) => r.kind === "now" || stay.has(r.id)).length > 1;
  // An answer stays with what follows it until it is put away: thanks, what it cost, a new time.
  const answered = (x: Said) => (
    <ListItem
      key={x.plan.id} align="start" className="day-said" data-testid="day-said" data-asks
      startContent={x.a === "kept"
        ? <CheckboxInput label={tr("It happened: {title}", { title: x.plan.title })} isLabelHidden value onChange={() => { haptic("soft"); takeBackPlan(x.plan); undo(x.plan.id); }} />
        : <span className="day-glyph"><Icon icon={glyph("calendarCheck")} color="secondary" /></span>}
      label={<PlanSaid s={s} said={x} title={isOneOfMany ? x.plan.title : undefined} more={showsScore(prefs) ? itsWeek(s, joined, x, week.score.days[0].day) : undefined} onGone={() => put(x.plan.id)} onUndo={() => undo(x.plan.id)} />}
      endContent={<IconButton label={tr("Close")} icon={<Icon icon={glyph("x")} />} variant="ghost" size="md" onClick={() => { haptic("soft"); put(x.plan.id); }} />}
    />
  );
  /** What I said, as long as it is what stands: somebody may have said otherwise since. */
  const mineOn = (plan: CalEvent) => said.find((x) => x.plan.id === plan.id && answerLine(s.activity, plan)?.action === x.a);
  const askRow = (plan: CalEvent) => {
    const mine = mineOn(plan), theirs = answerLine(s.activity, plan);
    return mine ? answered(mine) : theirs ? (
      // Somebody else was quicker, or knows better.
      <ListItem
        key={plan.id} data-testid="day-asked"
        startContent={theirs.action === "kept" ? <CheckboxInput label={tr("It happened: {title}", { title: plan.title })} isLabelHidden value isReadOnly /> : <span className="day-glyph"><Icon icon={glyph("calendarCheck")} color="secondary" /></span>}
        label={<Text weight="medium">{plan.title}</Text>}
        description={metaLine([tr(ANSWER[theirs.action]), theirs.by === ME ? "" : memberName(s, theirs.by)].filter(Boolean).join(" · "))}
        endContent={<IconButton label={tr("Close")} icon={<Icon icon={glyph("x")} />} variant="ghost" size="md" onClick={() => { haptic("soft"); put(plan.id); }} />}
      />
    ) : (
      <ListItem
        key={plan.id} align="start" className="day-ask" data-testid="day-asked" data-asks
        startContent={<CheckboxInput label={tr("It happened: {title}", { title: plan.title })} isLabelHidden value={false} onChange={(_, e) => say(plan, "kept", e.target)} />}
        label={<Text weight="medium" textWrap="pretty">{tr("Did “{plan}” happen?", { plan: plan.title })}</Text>}
        description={
          <VStack gap={0}>
            {name(plan.spaceId) && metaLine(name(plan.spaceId))}
            <HStack wrap="wrap" className="day-no">
              <Button variant="ghost" label={tr("We moved it")} onClick={() => say(plan, "moved")} />
              <Button variant="ghost" label={tr("It didn’t")} onClick={() => say(plan, "missed")} />
            </HStack>
          </VStack>
        }
        endContent={<IconButton label={tr("Not now")} icon={<Icon icon={glyph("x")} />} variant="ghost" size="md" onClick={() => { haptic("soft"); skip(plan.id); put(plan.id); }} />}
      />
    );
  };
  for (const q of questions) list.push(askRow(q));

  const planRow = (r: Extract<DayRow, { kind: "now" | "later" }>) => {
    const { id, title, start, end, allDay, spaceId } = r.plan, isNow = r.kind === "now", isLong = isPastNight(isNow ? now : start, end);
    return (
      <ListItem
        key={id} href={`/app/calendar?date=${isoFromMs(start)}`} data-testid="day-plan"
        startContent={isNow
          ? <CheckboxInput label={tr("It happened: {title}", { title })} isLabelHidden value={false} onChange={(_, e) => say(r.plan, "kept", e.target)} />
          : <span className="day-glyph"><Icon icon={glyph("calendar")} color="secondary" /></span>}
        label={<Text weight="medium">{title}</Text>}
        description={metaLine([allDay ? tr("All day") : isNow ? tr("Until {time}", { time: isLong ? fmtDayTime(end, now) : fmtTime(end) }) : isLong ? `${fmtDayTime(start, start)} – ${fmtDayTime(end, start)}` : fmtTimeRange(start, end), name(spaceId)].filter(Boolean).join(" · "))}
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
    else list.push(stay.has(r.id) ? askRow(r.plan) : planRow(r));
  }

  const box = useRef<HTMLDivElement>(null), isOpening = useRef(false);
  // The week page was opened from a row that another one has replaced since (the score was switched off or on there): the keyboard carries on at that one.
  const isAway = isOpen || isLeaving, wasAway = useRef(false);
  useEffect(() => {
    if (wasAway.current && !isAway && document.activeElement === document.body) box.current?.querySelector<HTMLElement>(".score")?.focus({ preventScroll: true });
    wasAway.current = isAway;
  }, [isAway]);
  // "Show more" goes away with the tap: whoever works with the keyboard carries on at the first row it brought.
  useEffect(() => {
    if (!isAll || !isOpening.current) return;
    isOpening.current = false;
    box.current?.querySelectorAll(".day-rows li")[ROWS]?.querySelector<HTMLElement>("input, a, button")?.focus({ preventScroll: true });
  }, [isAll]);

  const isTask = (id: string) => s.tasks.some((t) => t.id === id);
  const menu = {
    actionsFor: (id: string) => (isTask(id) ? taskMenu : shopMenu).actionsFor(id),
    label: (id: string) => (isTask(id) ? taskMenu : shopMenu).label(id),
    noteFor: (id: string) => (isTask(id) ? taskMenu : shopMenu).noteFor(id),
  };
  // One row more is shown, not announced.
  const more = isAll || list.length <= ROWS + 1 ? 0 : list.length - ROWS;
  if (!hasWeek && !list.length && !isOpen && !isLeaving) return null;
  return (
    <VStack gap={3} as="section" aria-labelledby="day-h" data-testid="day-together" data-tour="day-together" ref={box}>
      <SectionHeader id="day-h" title={tr("Today together")} />
      <GlideCard padding={0} hop={hop}>
        {hasStrip && <ScoreStrip week={week} where={s.activeSpaceId ?? "all"} today={today} spaces={joined.size} isStarting={isStarting} onOpen={open} />}
        {hasWeek && !hasStrip && <WeekRow week={week} onOpen={open} />}
        {list.length > 0 && <div className="day-rows" data-under={hasWeek || undefined} onClickCapture={calm}><HoldMenu {...menu}><List hasDividers animatedLayout={glide}>{more ? list.slice(0, ROWS) : list}</List></HoldMenu></div>}
        {more > 0 && <div className="day-more"><Button variant="ghost" size="lg" width="100%" label={trn(more, "Show {n} more", "Show {n} more")} onClick={() => { haptic("tap"); isOpening.current = true; setAll(true); }} /></div>}
      </GlideCard>
      <span className="sr-only" role="status">{heard}</span>
      <WeekSheet s={s} week={week} joined={joined} now={now} today={today} isOpen={isOpen} onOpenChange={setOpen} onSaid={(id, isAnswered) => { if (isAnswered) return put(id); unsay(id); const e = planOf(id); setGone(Object.fromEntries(Object.entries(gone).filter(([k]) => !e || k !== turnOf(e)))); }} />
    </VStack>
  );
}

/** A plan of a week that is over raises that week's number, not the one above: so it says that one. */
function itsWeek(s: State, joined: ReadonlySet<string>, x: Said, monday: string): string | undefined {
  const day = isoFromMs(x.plan.start);
  if (x.a !== "kept" || day >= monday) return undefined;
  const n = weekScore(s.activity, joined, day, isoFromMs, s.events).total, [first] = weekDays(day);
  return `${day >= addDays(monday, -7) ? trn(n, "Last week: {n} point", "Last week: {n} points") : `${fmtRange(first, addDays(first, 6))}: ${trn(n, "{n} point", "{n} points")}`}.`;
}
