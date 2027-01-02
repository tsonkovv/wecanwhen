"use client";
/**
 * The cards Today is built from (WCW-057). Each one draws itself from the
 * planner state and returns null when it has nothing worth a glance, so an
 * arranged Today never fills up with empty boxes it doesn't need.
 */
import { RollingNumber } from "@/components/ui/RollingNumber";
import { votesHidden } from "@/lib/domain/pollEdit";
import { useMemo, useState, type ReactNode } from "react";
import { nextTogether } from "@/lib/countdown";
import { Countdown, NextRow } from "./Countdown";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { ClickableCard } from "@astryxdesign/core/ClickableCard";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { List, ListItem } from "@astryxdesign/core/List";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { useAdd } from "@/components/app/add/AddSheet";
import { costTotals } from "@/lib/domain/costs";
import { monthOf } from "@/lib/domain/budget";
import { BudgetGlance } from "@/components/app/budget/BudgetGlance";
import { budgetSpace } from "@/components/app/budget/read";
import { Face } from "@/components/ui/Face";
import { glyph } from "@/components/ui/glyph";
import { SectionHeader, Tile, useShopMenu, useShopRows, useTaskMenu, useTaskRows } from "@/components/ui/kit";
import { HoldMenu } from "@/components/ui/ItemMenu";
import { useGlide } from "@/components/ui/Glide";
import { GlideCard } from "@/components/ui/GlideCard";
import { Swap } from "@/components/ui/Swap";
import { hueFor } from "@/components/ui/spaceHue";
import { addDays, atLocal, dayBounds, fmtDayShort, fmtTime, isoFromMs, parseISODate, fmtTimeRange, todayISO } from "@/lib/dates";
import { balances, formatMoney, type Currency } from "@/lib/domain/money";
import { COSTS_TOGETHER } from "@/lib/domain/costsTogether";
import { needsDecision } from "@/lib/domain/pollLoop";
import { votesWaiting } from "@/lib/dayLine";
import { mayActFor, timesMissing } from "@/lib/people";
import { NudgeTimes } from "@/components/app/NudgeTimes";
import { remindOf, resting } from "@/lib/domain/remind";
import { isRepeat } from "@/lib/domain/repeat";
import { nextSharedTime, planIn } from "@/lib/plan";
import { inScope, spaceById, ME, type State, type Task } from "@/lib/store";
import { drawn, sitsDone, useHeldRows } from "@/lib/ticking";
import { tonight, type Evening } from "@/lib/tonight";
import type { Widget } from "@/lib/todayLayout";
import dynamic from "next/dynamic";
import { takesTask } from "@/lib/dayRows";
import { DayTogether, type DayCtx } from "./DayTogether";
import { QuickAdd, QuickIdeas } from "./QuickAdd";
import { TimelineDays } from "./TimelineDays";
import { TodayReminders } from "./TodayReminders";
import { TimelineCard } from "./Timeline";
import { BALANCE_SCOPE } from "@/lib/costsText";
import { formatLocale, list, msg, tr, trn } from "@/lib/i18n";
import { metaLine } from "@/components/ui/MetaLine";
import { spaceLabel } from "@/lib/spaceName";
import { WEEK_PICTURE } from "@/lib/domain/weekPictureFlag";
import { haptic } from "@/lib/prefs";
import { openWeekPicture } from "@/lib/shareCards";
import { pictureSpaces } from "@/lib/weekPicture";
// Photo of the day pulls in the gallery and carousel; load it only when its card is on Today.
const DayPhotos = dynamic(() => import("@/components/app/DayPhotos").then((m) => m.DayPhotos), { ssr: false });

export interface WidgetCtx { s: State; now: number; today: string; choresShown: boolean; /** Long-term reminders have their card on Today, so To do leaves them to it. */ remindersShown: boolean; /** The timeline is the one card Pro would unlock, so the way to Pro stands in it. */ proAsk: boolean; /** "Today together" is on Today (WCW-261), so the lists leave it what is for today. */ day?: DayCtx }

const Section = ({ id, title, action, children }: { id: string; title: string; action?: ReactNode; children: ReactNode }) => (
  <VStack gap={3} as="section" aria-labelledby={`${id}-h`}>
    <SectionHeader id={`${id}-h`} title={title} action={action} />
    {children}
  </VStack>
);

function NextTime({ s, now }: WidgetCtx) {
  const add = useAdd();
  // Roadmap A3: a countdown to the next plan or free time together comes first.
  // Read again with every change to the calendar: a plan just made here is the answer now, not the same offer again (WCW-251).
  const together = useMemo(() => nextTogether(s, now), [s, now]);
  const next = nextSharedTime(s);
  if (together) return <Countdown s={s} t={together} now={now} />;
  const sharedSpaces = s.spaces.filter((x) => x.kind !== "personal");
  if (next) {
    const { window: w, space } = next;
    return (
      <NextRow
        at={w.start}
        label={tr("Next shared time")}
        when={fmtDayShort(w.start)}
        time={fmtTimeRange(w.start, w.end)}
        space={space}
        href="/app/find-time"
        more={tr("All free times")}
        onPlan={() => add("event", planIn(s, space.id, w))}
      />
    );
  }
  if (sharedSpaces.length) {
    // No shared time yet: one compact row, so the day itself stays the first thing on Today. When one person's days
    // are all that is missing it says whose, and asks them if they are here; a name that hasn't joined is asked for
    // by the invite card (WCW-252).
    const space = sharedSpaces.find((x) => x.id === s.activeSpaceId) ?? (sharedSpaces.length === 1 ? sharedSpaces[0] : undefined);
    const missing = space && space.members.length > 1 ? timesMissing(s, space, now) : [];
    const who = missing.length === 1 && missing[0].id !== ME ? missing[0] : undefined;
    const why = missing.some((m) => m.id === ME) ? tr("Mark when you’re free") : who ? tr("{name} hasn’t marked any days yet", { name: who.name }) : tr("No confirmed shared time yet");
    return (
      <ClickableCard label={tr("Find time: when are you all free?")} href="/app/find-time" padding={3} className="today-findtime">
        <HStack gap={3} vAlign="center">
          <Tile hue="purple" size="sm"><Icon icon={glyph("calendarCheck")} /></Tile>
          <VStack gap={2} className="grow">
            <VStack gap={0}>
              <Text weight="semibold">{tr("When are you all free?")}</Text>
              <Text type="supporting" color="secondary">{why}</Text>
            </VStack>
            {who && !mayActFor(space, who.id) && <HStack><NudgeTimes name={who.name} variant="secondary" /></HStack>}
          </VStack>
          <Icon icon={glyph("arrowRight")} className="today-findtime-go" />
        </HStack>
      </ClickableCard>
    );
  }
  return (
    <Card variant="purple" padding={5}>
      <VStack gap={3}>
        <Heading level={2}>{tr("Make time for your people")}</Heading>
        <Text color="secondary">{tr("Create a shared space for your partner, your home or your friends.")}</Text>
        <HStack><Button variant="primary" label={tr("Create a space")} href="/app/spaces" /></HStack>
      </VStack>
    </Card>
  );
}

const EVENING_LABEL: Record<Evening, string> = { free: msg("Free"), busy: msg("Busy"), unknown: msg("Not marked") };
const EVENING_BADGE: Record<Evening, "success" | "neutral"> = { free: "success", busy: "neutral", unknown: "neutral" };

function Tonight({ s, now }: WidgetCtx) {
  const add = useAdd();
  const t = tonight(s, now);
  if (!t.people.length) return null;
  const free = t.people.filter((p) => p.status === "free").map((p) => p.name);
  // Planned with somebody already: their row says what, and there is nothing to add about nobody being free (WCW-251).
  const planned = t.people.find((p) => p.plan)?.plan;
  const names = list(free);
  const summary = t.tomorrow
    ? t.everyone ? tr("Everyone is free tomorrow evening.") : free.length ? trn(free.length, "{names} is free tomorrow evening.", "{names} are free tomorrow evening.", { names }) : t.mine === "free" ? tr("You’re free tomorrow evening. Nobody else has marked it free yet.") : tr("Nobody has marked tomorrow evening free yet.")
    : t.everyone ? tr("Everyone is free tonight.") : free.length ? trn(free.length, "{names} is free tonight.", "{names} are free tonight.", { names }) : t.mine === "free" ? tr("You’re free tonight. Nobody else has marked it free yet.") : tr("Nobody has marked tonight free yet.");
  return (
    <Section id="tonight" title={t.tomorrow ? tr("Tomorrow evening") : tr("Tonight")}>
      {(free.length > 0 || !planned) && <Text color="secondary">{summary}</Text>}
      <Card padding={0}>
        <List hasDividers aria-label={t.tomorrow ? tr("Who’s free tomorrow evening") : tr("Who’s free tonight")}>
          {t.people.slice(0, 6).map((p) => (
            <ListItem
              key={p.key}
              startContent={<Face s={s} id={p.memberId} size="md" tooltip={false} />}
              label={<Text weight="semibold">{p.name}</Text>}
              description={p.plan ? metaLine(`${p.plan.title} · ${fmtTimeRange(p.plan.start, p.plan.end)}`) : undefined}
              endContent={p.plan ? undefined : <Badge variant={EVENING_BADGE[p.status]} label={tr(EVENING_LABEL[p.status])} />}
            />
          ))}
        </List>
      </Card>
      <HStack gap={2} wrap="wrap">
        {t.window
          ? <Button variant="primary" label={t.tomorrow ? tr("Plan tomorrow") : tr("Plan tonight")} icon={<Icon icon={glyph("plus")} />} onClick={() => add("event", planIn(s, t.spaceId!, t.window!))} />
          : planned ? <Button variant="secondary" label={tr("Open plan")} href={`/app/calendar?date=${isoFromMs(planned.start)}`} />
          : t.mine === "unknown" ? <Button variant={free.length ? "primary" : "secondary"} label={tr("Mark free times")} href="/app/find-time" />
          : <Button variant="secondary" label={tr("Find time")} href="/app/find-time" />}
      </HStack>
    </Section>
  );
}

function Upcoming({ s, now, today, day }: WidgetCtx) {
  const horizon = atLocal(addDays(today, 7), "00:00"), tomorrow = atLocal(addDays(today, 1), "00:00");
  // What is on today stands above, in "Today together" or as the next plan (WCW-261): this begins after it.
  const { left, isEmptied } = leftOver(inScope(s, s.events).filter((e) => e.end > now && e.start < horizon), (e) => !!day?.joined.has(e.spaceId) && e.start < tomorrow && e.rsvp?.[ME] !== "no");
  const events = left.sort((a, b) => a.start - b.start).slice(0, 5);
  if (!useStaysPut(isEmptied, s.activeSpaceId)) return null;
  return (
    <Section id="up" title={tr("Coming up")} action={events.length ? <Button variant="ghost" label={tr("Calendar")} href="/app/calendar" /> : undefined}>
      {events.length === 0 ? (
        <QuickAdd kind="plan" />
      ) : (
        <Card padding={0}>
          <List hasDividers>
            {events.map((e) => {
              const sp = spaceById(s, e.spaceId);
              return (
                <ListItem
                  key={e.id}
                  href={`/app/calendar?date=${isoFromMs(e.start)}`}
                  startContent={<Tile hue={hueFor(sp?.kind)}>{new Date(e.start).getDate()}</Tile>}
                  label={<Text weight="semibold">{e.title}</Text>}
                  description={metaLine(`${fmtDayShort(e.start)} · ${e.allDay ? tr("All day") : fmtTime(e.start)} · ${sp ? spaceLabel(sp) : ""}`)}
                />
              );
            })}
          </List>
        </Card>
      )}
    </Section>
  );
}

function Polls({ s, today }: WidgetCtx) {
  const polls = inScope(s, s.polls).filter((p) => !p.confirmedOptionId);
  if (!polls.length) return null;
  return (
    <Section id="poll" title={votesWaiting(polls, today) > 0 ? tr("Waiting for your vote") : tr("Polls to decide")}>
      <Card padding={0}>
        <List hasDividers>
          {polls.map((p) => {
            const votes = p.options.reduce((n, o) => n + o.votes.length, 0);
            const mine = p.options.some((o) => o.votes.includes(ME));
            return (
              <ListItem
                key={p.id}
                href={`/app/space?id=${p.spaceId}&tab=polls`}
                startContent={<Tile hue="orange"><Icon icon={glyph("poll")} /></Tile>}
                label={<Text weight="semibold">{p.question}</Text>}
                description={metaLine(`${spaceById(s, p.spaceId)?.name ?? ""} · ${votesHidden(p, ME, today) ? tr("votes hidden") : trn(votes, "{n} vote", "{n} votes")}`)}
                endContent={needsDecision(p, today) ? <Badge variant="info" label={tr("Decide")} /> : mine ? <Badge variant="success" label={tr("Voted")} /> : <Badge variant="warning" label={tr("Vote")} />}
              />
            );
          })}
        </List>
      </Card>
    </Section>
  );
}

const bySoonest = (a: { due?: string }, b: { due?: string }) => (a.due ?? "9").localeCompare(b.due ?? "9");

/** The rows still to do here, with a row you just ticked kept in its place for a beat (WCW-219). */
function useStillToDo<T extends { id: string; done: boolean }>(items: T[]): T[] {
  const waiting = useHeldRows();
  return drawn(items, waiting).filter((x) => !sitsDone(x, waiting));
}

/** What of a list is left for its own card, and whether "Today together" took all there was (WCW-261): then the card has nothing to say. */
function leftOver<T>(items: T[], isTaken: (x: T) => boolean): { left: T[]; isEmptied: boolean } {
  const left = items.filter((x) => !isTaken(x));
  return { left, isEmptied: !left.length && items.length > 0 };
}
/** A card with nothing left to say isn't there when Today opens. One you are adding things in doesn't go away under your thumb. */
function useStaysPut(isEmptied: boolean, space: string | null | undefined): boolean {
  const [was, setWas] = useState({ space, isShown: !isEmptied });
  if (was.space !== space) setWas({ space, isShown: !isEmptied });
  else if (!isEmptied && !was.isShown) setWas({ space, isShown: true });
  return !isEmptied || (was.space === space && was.isShown);
}
const inDay = ({ day, today }: WidgetCtx) => (t: Task) => !!day && takesTask(t, day.joined, today, day.takes);

function Tasks(ctx: WidgetCtx) {
  const { s, today, choresShown, remindersShown } = ctx;
  const add = useAdd();
  const row = useTaskRows(s, true);
  const menu = useTaskMenu();
  const glide = useGlide();
  // With Chores on Today too, repeating jobs live there and To do keeps the one-offs.
  // A long-term reminder has its own card, and rests until its time (WCW-224).
  const { left, isEmptied } = leftOver(useStillToDo(inScope(s, s.tasks)).filter((t) => (remindOf(t) ? !remindersShown && !resting(t, today) : !(choresShown && isRepeat(t.repeat)))), inDay(ctx));
  const tasks = left.sort(bySoonest).slice(0, 5);
  if (!useStaysPut(isEmptied, s.activeSpaceId)) return null;
  return (
    <Section id="task" title={tr("Tasks")} action={tasks.length ? <Button variant="ghost" label={tr("Add task")} icon={<Icon icon={glyph("plus")} />} onClick={() => add("task")} /> : undefined}>
      <Swap id={tasks.length ? "list" : "empty"}>
        {tasks.length === 0 ? (
          <QuickAdd kind="task" />
        ) : (
          <GlideCard padding={0}><HoldMenu {...menu}><List hasDividers animatedLayout={glide}>{tasks.map(row)}</List></HoldMenu></GlideCard>
        )}
      </Swap>
    </Section>
  );
}

function Chores(ctx: WidgetCtx) {
  const { s } = ctx;
  const add = useAdd();
  const row = useTaskRows(s, true);
  const menu = useTaskMenu();
  const glide = useGlide();
  const { left, isEmptied } = leftOver(useStillToDo(inScope(s, s.tasks)).filter((t) => isRepeat(t.repeat) && !remindOf(t)), inDay(ctx));
  const chores = left.sort(bySoonest).slice(0, 6);
  if (!useStaysPut(isEmptied, s.activeSpaceId)) return null;
  return (
    <Section id="chore" title={tr("Chores")} action={chores.length ? <Button variant="ghost" label={tr("Add chore")} icon={<Icon icon={glyph("plus")} />} onClick={() => add("task")} /> : undefined}>
      <Swap id={chores.length ? "list" : "empty"}>
        {chores.length === 0 ? (
          <QuickAdd kind="chore" />
        ) : (
          <GlideCard padding={0}><HoldMenu {...menu}><List hasDividers animatedLayout={glide}>{chores.map(row)}</List></HoldMenu></GlideCard>
        )}
      </Swap>
    </Section>
  );
}

function Shopping({ s, day }: WidgetCtx) {
  const add = useAdd();
  const row = useShopRows(s);
  const menu = useShopMenu();
  const glide = useGlide();
  const { left: shopping, isEmptied } = leftOver(useStillToDo(inScope(s, s.shopping)), (x) => !!day?.joined.has(x.spaceId));
  if (!useStaysPut(isEmptied, s.activeSpaceId)) return null;
  return (
    <Section id="shop" title={tr("Shopping")} action={shopping.length ? <Button variant="ghost" label={tr("Add items")} icon={<Icon icon={glyph("plus")} />} onClick={() => add("shopping")} /> : undefined}>
      <Swap id={shopping.length === 0 ? "empty" : shopping.length <= 4 ? "list" : "count"}>
        {shopping.length === 0 ? (
          <QuickAdd kind="shopping" />
        ) : shopping.length <= 4 ? (
          <VStack gap={2}>
            <GlideCard padding={0}><HoldMenu {...menu}><List hasDividers animatedLayout={glide}>{shopping.map(row)}</List></HoldMenu></GlideCard>
            <QuickIdeas kind="shopping" max={5} />
          </VStack>
        ) : (
          <ClickableCard label={trn(shopping.length, "{n} item to buy", "{n} items to buy")} href={`/app/space?id=${shopping[0].spaceId}&tab=shopping`} padding={4}>
            <HStack gap={3} vAlign="center">
              <Tile hue="blue"><Icon icon={glyph("cart")} /></Tile>
              <VStack gap={0.5}>
                <Text weight="semibold">{trn(shopping.length, "{n} item to buy", "{n} items to buy")}</Text>
                <Text color="secondary" maxLines={1}>{shopping.slice(0, 5).map((x) => x.title).join(", ")}…</Text>
              </VStack>
            </HStack>
          </ClickableCard>
        )}
      </Swap>
    </Section>
  );
}

/** One line per space and currency with costs: where you stand (positive = you get money back) and this month's total. */
export function costRows(s: State, month: string): { spaceId: string; currency: Currency; mineMinor: number; monthMinor: number; alone: boolean }[] {
  const out: ReturnType<typeof costRows> = [];
  for (const sp of s.spaces.filter((x) => !s.activeSpaceId || x.id === s.activeSpaceId)) {
    const ex = s.expenses.filter((e) => e.spaceId === sp.id);
    const st = s.settlements.filter((e) => e.spaceId === sp.id);
    for (const t of costTotals(ex, month)) {
      let mineMinor = 0;
      try { mineMinor = balances(t.currency, ex, st).get(ME) ?? 0; } catch { /* a damaged split shows on the space's own Costs tab */ }
      out.push({ spaceId: sp.id, currency: t.currency, mineMinor, monthMinor: t.monthMinor, alone: sp.members.length < 2 });
    }
  }
  return out.sort((a, b) => Math.abs(b.mineMinor) - Math.abs(a.mineMinor) || b.monthMinor - a.monthMinor);
}

/** Costs on Today, free for everyone (WCW-216): your balance, or this month's total when you are even or alone. */
function Balances({ s }: WidgetCtx) {
  const rows = costRows(s, monthOf(todayISO()));
  if (!rows.length) return null;
  const loc = formatLocale();
  const money = (n: number, c: Currency) => formatMoney({ amountMinor: Math.abs(n), currency: c }, loc);
  return (
    <Section id="bal" title={tr("Costs")}>
      {rows.some((r) => r.mineMinor !== 0) && <Text type="supporting" color="secondary" className="balance-scope">{tr(BALANCE_SCOPE)}</Text>}
      <Card padding={0}>
        <List hasDividers>
          {rows.slice(0, 4).map((r) => {
            const sp = spaceById(s, r.spaceId);
            const open = r.mineMinor !== 0;
            return (
              <ListItem
                key={`${r.spaceId}-${r.currency}`}
                href={`/app/space?id=${r.spaceId}&tab=money`}
                startContent={<Tile hue={r.mineMinor < 0 && !COSTS_TOGETHER ? "orange" : "green"}><Icon icon={glyph(open || r.alone ? "coins" : "check")} /></Tile>}
                label={<Text weight="semibold">{sp ? spaceLabel(sp) : ""}</Text>}
                // The name keeps the room: what it means goes under it, the amount alone on the right,
                // so a long phrase ("dostaneš zpět …") never squeezes "Home" into "Ho / me" at 320 px.
                // The month's total stands next to it (WCW-226), so Today says both in one card.
                description={metaLine(!open ? (r.alone ? tr("spent this month") : tr("you’re even, spent this month")) : [
                  COSTS_TOGETHER ? (r.mineMinor > 0 ? tr("you’re ahead") : tr("evens out over time")) : r.mineMinor > 0 ? tr("you get back") : tr("you owe"),
                  r.monthMinor > 0 ? tr("{amount} this month", { amount: money(r.monthMinor, r.currency) }) : "",
                ].filter(Boolean).join(" · "))}
                endContent={<Text weight="semibold" hasTabularNumbers className={`no-shrink ${COSTS_TOGETHER ? "" : r.mineMinor > 0 ? "money-pos" : r.mineMinor < 0 ? "money-neg" : ""}`}><RollingNumber value={money(open ? r.mineMinor : r.monthMinor, r.currency)} /></Text>}
              />
            );
          })}
        </List>
      </Card>
    </Section>
  );
}

/** Monthly budget (WCW-077) for the couple or household space, in short: the Budget page has the rest (WCW-223). Nothing when there is none. */
function BudgetCard({ s }: WidgetCtx) {
  const sp = budgetSpace(s);
  if (!sp) return null;
  return <Section id="budget" title={tr("Monthly budget")}><BudgetGlance s={s} sp={sp} place="today" /></Section>;
}

function Together() {
  return (
    <Card padding={4} className="today-together">
      <HStack gap={3} vAlign="start">
        <Tile hue="purple"><Icon icon={glyph("link")} /></Tile>
        <VStack gap={2}>
          <VStack gap={0.5}>
            <Text weight="semibold">{tr("Someone not on the app yet?")}</Text>
            <Text color="secondary" textWrap="pretty">{tr("Send a link. They tap when they’re free, in the browser, with no sign-up, and you see the overlap.")}</Text>
          </VStack>
          <HStack><Button variant="secondary" label={tr("Make a link")} href="/t" /></HStack>
        </VStack>
      </HStack>
    </Card>
  );
}

type DayMark = "free" | "busy" | "mixed" | "unknown";

/** Your own week, across every space you marked times in. */
export function myWeek(s: Pick<State, "availability">, from: string, days = 7): { day: string; mark: DayMark }[] {
  return Array.from({ length: days }, (_, i) => {
    const day = addDays(from, i);
    const { rangeStart, rangeEnd } = dayBounds(day);
    const ivs = s.availability.filter((a) => a.memberId === ME && a.end > rangeStart && a.start < rangeEnd);
    const free = ivs.some((a) => a.status === "free");
    const busy = ivs.some((a) => a.status === "busy");
    return { day, mark: free && busy ? "mixed" : free ? "free" : busy ? "busy" : "unknown" };
  });
}

const MARK_LABEL: Record<DayMark, string> = { free: msg("free"), busy: msg("busy"), mixed: msg("partly free"), unknown: msg("not marked") };

/**
 * Timeline (WCW-066): your week on top, today hour by hour under it, one card.
 * Its action is Paint my shifts, the one place to change anything about time.
 */
function Timeline({ s, now, today, proAsk }: WidgetCtx) {
  const week = myWeek(s, today);
  const marked = week.some((d) => d.mark !== "unknown");
  return (
    <Section
      id="week"
      title={tr("Timeline")}
      action={(
        <HStack gap={1} vAlign="center">
          {WEEK_PICTURE && pictureSpaces(s).length > 0 && <IconButton variant="ghost" size="md" label={tr("Share your week")} icon={<Icon icon={glyph("share")} />} onClick={() => { haptic("tap"); openWeekPicture(); }} />}
          <Button variant="ghost" label={tr("Paint my days")} href="/app/paint" />
        </HStack>
      )}
    >
      <TimelineCard
        s={s}
        now={now}
        today={today}
        quietWhenEmpty={!marked}
        proAsk={proAsk}
        top={
          <VStack gap={3}>
            <TimelineDays week={week} today={today} labelFor={(day, mark) => `${fmtDayShort(parseISODate(day).getTime())}: ${tr(MARK_LABEL[mark])}`} />
          </VStack>
        }
      />
    </Section>
  );
}

const DRAW: Record<Widget, (c: WidgetCtx) => ReactNode> = {
  next: (c) => <NextTime {...c} />,
  day: (c) => c.day && <DayTogether s={c.s} now={c.now} today={c.today} day={c.day} />,
  tonight: (c) => <Tonight {...c} />,
  upcoming: (c) => <Upcoming {...c} />,
  polls: (c) => <Polls {...c} />,
  tasks: (c) => <Tasks {...c} />,
  chores: (c) => <Chores {...c} />,
  shopping: (c) => <Shopping {...c} />,
  balances: (c) => <Balances {...c} />,
  together: () => <Together />,
  shifts: (c) => <Timeline {...c} />,
  photos: (c) => <DayPhotos s={c.s} />,
  budget: (c) => <BudgetCard {...c} />,
  reminders: (c) => <TodayReminders s={c.s} today={c.today} />,
};

export function TodayWidget({ w, ctx }: { w: Widget; ctx: WidgetCtx }) {
  return <div className="today-widget" data-widget={w}>{DRAW[w](ctx)}</div>;
}

