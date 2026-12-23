"use client";
/**
 * The cards Today is built from (WCW-057). Each one draws itself from the
 * planner state and returns null when it has nothing worth a glance, so an
 * arranged Today never fills up with empty boxes it doesn't need.
 */
import { RollingNumber } from "@/components/ui/RollingNumber";
import { votesHidden } from "@/lib/domain/pollEdit";
import { useState, type ReactNode } from "react";
import { nextTogether } from "@/lib/countdown";
import { Countdown } from "./Countdown";
import { Avatar } from "@astryxdesign/core/Avatar";
import { avatarSrc } from "@/lib/avatars";
import { AvatarGroup } from "@astryxdesign/core/AvatarGroup";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { ClickableCard } from "@astryxdesign/core/ClickableCard";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { List, ListItem } from "@astryxdesign/core/List";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { useAdd } from "@/components/app/add/AddSheet";
import { costTotals } from "@/lib/domain/costs";
import { monthOf } from "@/lib/domain/budget";
import { BudgetBoard, budgetSpace } from "@/components/app/Budget";
import { glyph } from "@/components/ui/glyph";
import { SectionHeader, Tile, useShopMenu, useShopRows, useTaskMenu, useTaskRows } from "@/components/ui/kit";
import { HoldMenu } from "@/components/ui/ItemMenu";
import { useGlide } from "@/components/ui/Glide";
import { GlideCard } from "@/components/ui/GlideCard";
import { Swap } from "@/components/ui/Swap";
import { hueFor } from "@/components/ui/spaceHue";
import { addDays, atLocal, dayBounds, fmtDayShort, fmtHours, fmtTime, isoFromMs, parseISODate, fmtTimeRange, todayISO } from "@/lib/dates";
import { balances, formatMoney, type Currency } from "@/lib/domain/money";
import { COSTS_TOGETHER } from "@/lib/domain/costsTogether";
import { needsDecision } from "@/lib/domain/pollLoop";
import { isRepeat } from "@/lib/domain/repeat";
import { nextSharedTime } from "@/lib/plan";
import { inScope, memberAvatar, spaceById, ME, type State } from "@/lib/store";
import { drawn, sitsDone, useHeldRows } from "@/lib/ticking";
import { tonight, type Evening } from "@/lib/tonight";
import type { Widget } from "@/lib/todayLayout";
import dynamic from "next/dynamic";
import { QuickAdd, QuickIdeas } from "./QuickAdd";
import { TimelineDays } from "./TimelineDays";
import { TimelineCard } from "./Timeline";
import { formatLocale, msg, tr, trn } from "@/lib/i18n";
import { metaLine } from "@/components/ui/MetaLine";
import { spaceLabel } from "@/lib/spaceName";
// Photo of the day pulls in the gallery and carousel; load it only when its card is on Today.
const DayPhotos = dynamic(() => import("@/components/app/DayPhotos").then((m) => m.DayPhotos), { ssr: false });

export interface WidgetCtx { s: State; now: number; today: string; choresShown: boolean }

const Section = ({ id, title, action, children }: { id: string; title: string; action?: ReactNode; children: ReactNode }) => (
  <VStack gap={3} as="section" aria-labelledby={`${id}-h`}>
    <SectionHeader id={`${id}-h`} title={title} action={action} />
    {children}
  </VStack>
);

function NextTime({ s, now }: WidgetCtx) {
  const add = useAdd();
  // Roadmap A3: a countdown to the next plan or free time together comes first.
  const [together] = useState(() => nextTogether(s, now));
  const next = nextSharedTime(s);
  if (together) return <Countdown s={s} now={now} />;
  const sharedSpaces = s.spaces.filter((x) => x.kind !== "personal");
  if (next) {
    return (
      <Card variant="green" padding={5} elevation="low">
        <VStack gap={3}>
          <HStack justify="between" vAlign="center" gap={2} wrap="wrap">
            <Text type="label" color="secondary">{tr("Next shared time")}</Text>
            <span className="no-shrink"><Badge variant="success" label={tr("Confirmed")} icon={<Icon icon={glyph("check")} />} /></span>
          </HStack>
          <VStack gap={1}>
            <Heading level={2} type="display-3">{fmtDayShort(next.window.start)}</Heading>
            <Text size="lg" hasTabularNumbers>
              {fmtTimeRange(next.window.start, next.window.end)} · {fmtHours(next.window.end - next.window.start)}
            </Text>
          </VStack>
          <HStack gap={2} vAlign="center">
            <AvatarGroup size="sm">
              {next.space.members.map((m) => <Avatar key={m.id} name={m.id === ME ? s.profile.name : m.name} src={avatarSrc(m.id === ME ? s.profile.avatar : m.avatar)} />)}
            </AvatarGroup>
            <Text color="secondary">{spaceLabel(next.space)}</Text>
          </HStack>
          <HStack gap={2} wrap="wrap">
            <Button variant="primary" label={tr("Plan something")} icon={<Icon icon={glyph("plus")} />} onClick={() => add("event", { date: isoFromMs(next.window.start), spaceId: next.space.id })} />
            <Button variant="ghost" label={tr("See all free times")} href="/app/find-time" />
          </HStack>
        </VStack>
      </Card>
    );
  }
  if (sharedSpaces.length) {
    // No shared time yet: one compact row, so the day itself stays the first thing on Today.
    return (
      <ClickableCard label={tr("Find time: when are you all free?")} href="/app/find-time" padding={3} className="today-findtime">
        <HStack gap={3} vAlign="center">
          <Tile hue="purple" size="sm"><Icon icon={glyph("calendarCheck")} /></Tile>
          <VStack gap={0} className="grow">
            <Text weight="semibold">{tr("When are you all free?")}</Text>
            <Text type="supporting" color="secondary">{tr("No confirmed shared time yet")}</Text>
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
  const free = t.people.filter((p) => p.status === "free").length;
  const total = t.people.length;
  const summary = t.tomorrow
    ? (free === 0 ? tr("Nobody has marked tomorrow evening free yet.") : free === total ? tr("Everyone is free tomorrow evening.") : trn(total, "{free} of {n} free tomorrow evening.", "{free} of {n} free tomorrow evening.", { free }))
    : (free === 0 ? tr("Nobody has marked tonight free yet.") : free === total ? tr("Everyone is free tonight.") : trn(total, "{free} of {n} free tonight.", "{free} of {n} free tonight.", { free }));
  return (
    <Section id="tonight" title={t.tomorrow ? tr("Tomorrow evening") : tr("Tonight")}>
      <Text color="secondary">{summary}</Text>
      <Card padding={0}>
        <List hasDividers aria-label={t.tomorrow ? tr("Who’s free tomorrow evening") : tr("Who’s free tonight")}>
          {t.people.slice(0, 6).map((p) => (
            <ListItem
              key={p.key}
              startContent={<Avatar name={p.name} src={avatarSrc(memberAvatar(s, p.memberId))} size="md" tooltip={false} />}
              label={<Text weight="semibold">{p.name}</Text>}
              endContent={<Badge variant={EVENING_BADGE[p.status]} label={tr(EVENING_LABEL[p.status])} />}
            />
          ))}
        </List>
      </Card>
      <HStack gap={2} wrap="wrap">
        {free > 0 && t.spaceId
          ? <Button variant="primary" label={t.tomorrow ? tr("Plan tomorrow") : tr("Plan tonight")} icon={<Icon icon={glyph("plus")} />} onClick={() => add("event", { date: t.day, spaceId: t.spaceId! })} />
          : <Button variant="secondary" label={tr("Mark free times")} href="/app/find-time" />}
      </HStack>
    </Section>
  );
}

function Upcoming({ s, now, today }: WidgetCtx) {
  const horizon = atLocal(addDays(today, 7), "00:00");
  const events = inScope(s, s.events).filter((e) => e.end > now && e.start < horizon).sort((a, b) => a.start - b.start).slice(0, 5);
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
                  description={metaLine(`${fmtDayShort(e.start)} · ${e.allDay ? tr("All day") : fmtTime(e.start)} · ${sp?.name ?? ""}`)}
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
    <Section id="poll" title={tr("Waiting for your vote")}>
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

function Tasks({ s, choresShown }: WidgetCtx) {
  const add = useAdd();
  const row = useTaskRows(s, true);
  const menu = useTaskMenu();
  const glide = useGlide();
  // With Chores on Today too, repeating jobs live there and To do keeps the one-offs.
  const tasks = useStillToDo(inScope(s, s.tasks)).filter((t) => !(choresShown && isRepeat(t.repeat))).sort(bySoonest).slice(0, 5);
  return (
    <Section id="task" title={tr("To do")} action={tasks.length ? <Button variant="ghost" label={tr("Add task")} icon={<Icon icon={glyph("plus")} />} onClick={() => add("task")} /> : undefined}>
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

function Chores({ s }: WidgetCtx) {
  const add = useAdd();
  const row = useTaskRows(s, true);
  const menu = useTaskMenu();
  const glide = useGlide();
  const chores = useStillToDo(inScope(s, s.tasks)).filter((t) => isRepeat(t.repeat)).sort(bySoonest).slice(0, 6);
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

function Shopping({ s }: WidgetCtx) {
  const add = useAdd();
  const row = useShopRows(s);
  const menu = useShopMenu();
  const glide = useGlide();
  const shopping = useStillToDo(inScope(s, s.shopping));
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

/** Balances count every cost not settled yet; the budget card counts this month only. Say so where both show. */
export const BALANCE_SCOPE = msg("Everything not settled yet, from any month.");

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
                description={<Text type="supporting" color="secondary">{open ? (COSTS_TOGETHER ? (r.mineMinor > 0 ? tr("you’re ahead") : tr("evens out over time")) : r.mineMinor > 0 ? tr("you get back") : tr("you owe")) : r.alone ? tr("spent this month") : tr("you’re even, spent this month")}</Text>}
                endContent={<Text weight="semibold" hasTabularNumbers className={`no-shrink ${COSTS_TOGETHER ? "" : r.mineMinor > 0 ? "money-pos" : r.mineMinor < 0 ? "money-neg" : ""}`}><RollingNumber value={money(open ? r.mineMinor : r.monthMinor, r.currency)} /></Text>}
              />
            );
          })}
        </List>
      </Card>
    </Section>
  );
}

/** Monthly budget (WCW-077) for the couple or household space; nothing when there is none. */
function BudgetCard({ s }: WidgetCtx) {
  const sp = budgetSpace(s);
  if (!sp) return null;
  return <Section id="budget" title={tr("Monthly budget")}><BudgetBoard s={s} sp={sp} place="today" /></Section>;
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
function Timeline({ s, now, today }: WidgetCtx) {
  const week = myWeek(s, today);
  const marked = week.some((d) => d.mark !== "unknown");
  return (
    <Section id="week" title={tr("Timeline")} action={<Button variant="ghost" label={tr("Paint my days")} href="/app/paint" />}>
      <TimelineCard
        s={s}
        now={now}
        today={today}
        quietWhenEmpty={!marked}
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
};

export function TodayWidget({ w, ctx }: { w: Widget; ctx: WidgetCtx }) {
  return <div className="today-widget" data-widget={w}>{DRAW[w](ctx)}</div>;
}

