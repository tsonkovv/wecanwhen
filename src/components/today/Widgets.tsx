"use client";
/**
 * The cards Today is built from (WCW-057). Each one draws itself from the
 * planner state and returns null when it has nothing worth a glance, so an
 * arranged Today never fills up with empty boxes it doesn't need.
 */
import { RollingNumber } from "@/components/ui/RollingNumber";
import { votesHidden } from "@/lib/domain/pollEdit";
import type { ReactNode } from "react";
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
import { BudgetBoard, budgetSpace } from "@/components/app/Budget";
import { glyph } from "@/components/ui/glyph";
import { SectionHeader, Tile, useShopMenu, useShopRows, useTaskMenu, useTaskRows } from "@/components/ui/kit";
import { HoldMenu } from "@/components/ui/ItemMenu";
import { hueFor } from "@/components/ui/spaceHue";
import { addDays, atLocal, dayBounds, fmtDayShort, fmtHours, fmtTime, fmtWeekdayNarrow, isoFromMs, parseISODate, fmtTimeRange } from "@/lib/dates";
import { balances, formatMoney, type Currency } from "@/lib/domain/money";
import { needsDecision } from "@/lib/domain/pollLoop";
import { isRepeat } from "@/lib/domain/repeat";
import { nextSharedTime } from "@/lib/plan";
import { inScope, memberAvatar, spaceById, ME, type State } from "@/lib/store";
import { tonight, type Evening } from "@/lib/tonight";
import type { Widget } from "@/lib/todayLayout";
import dynamic from "next/dynamic";
import { QuickAdd, QuickIdeas } from "./QuickAdd";
import { TimelineStart } from "./TimelineStart";
import { TimelineCard } from "./Timeline";
import { formatLocale } from "@/lib/i18n";
import { metaLine } from "@/components/ui/MetaLine";
// Photo of the day pulls in the gallery and carousel; load it only when its card is on Today.
const DayPhotos = dynamic(() => import("@/components/app/DayPhotos").then((m) => m.DayPhotos), { ssr: false });

export interface WidgetCtx { s: State; now: number; today: string; choresShown: boolean }

const Section = ({ id, title, action, children }: { id: string; title: string; action?: ReactNode; children: ReactNode }) => (
  <VStack gap={3} as="section" aria-labelledby={`${id}-h`}>
    <SectionHeader id={`${id}-h`} title={title} action={action} />
    {children}
  </VStack>
);

function NextTime({ s }: WidgetCtx) {
  const add = useAdd();
  const next = nextSharedTime(s);
  const sharedSpaces = s.spaces.filter((x) => x.kind !== "personal");
  if (next) {
    return (
      <Card variant="green" padding={5} elevation="low">
        <VStack gap={3}>
          <HStack justify="between" vAlign="center">
            <Text type="label" color="secondary">Next shared time</Text>
            <Badge variant="success" label="Confirmed" icon={<Icon icon={glyph("check")} />} />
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
            <Text color="secondary">{next.space.name}</Text>
          </HStack>
          <HStack gap={2} wrap="wrap">
            <Button variant="primary" label="Plan something" icon={<Icon icon={glyph("plus")} />} onClick={() => add("event", { date: isoFromMs(next.window.start), spaceId: next.space.id })} />
            <Button variant="ghost" label="See all free times" href="/app/find-time" />
          </HStack>
        </VStack>
      </Card>
    );
  }
  if (sharedSpaces.length) {
    // No shared time yet: one compact row, so the day itself stays the first thing on Today.
    return (
      <ClickableCard label="Find time: when are you all free?" href="/app/find-time" padding={3} className="today-findtime">
        <HStack gap={3} vAlign="center">
          <Tile hue="purple" size="sm"><Icon icon={glyph("calendarCheck")} /></Tile>
          <VStack gap={0} className="grow">
            <Text weight="semibold">When are you all free?</Text>
            <Text type="supporting" color="secondary">No confirmed shared time yet</Text>
          </VStack>
          <Text weight="semibold" className="today-findtime-go">Find time</Text>
        </HStack>
      </ClickableCard>
    );
  }
  return (
    <Card variant="purple" padding={5}>
      <VStack gap={3}>
        <Heading level={2}>Make time for your people</Heading>
        <Text color="secondary">Create a shared space for your partner, your home or your friends.</Text>
        <HStack><Button variant="primary" label="Create a space" href="/app/spaces" /></HStack>
      </VStack>
    </Card>
  );
}

const EVENING_LABEL: Record<Evening, string> = { free: "Free", busy: "Busy", unknown: "Not marked" };
const EVENING_BADGE: Record<Evening, "success" | "neutral"> = { free: "success", busy: "neutral", unknown: "neutral" };

function Tonight({ s, now }: WidgetCtx) {
  const add = useAdd();
  const t = tonight(s, now);
  if (!t.people.length) return null;
  const free = t.people.filter((p) => p.status === "free").length;
  const when = t.tomorrow ? "tomorrow evening" : "tonight";
  const summary = free === 0
    ? `Nobody has marked ${when} free yet.`
    : free === t.people.length ? `Everyone is free ${when}.` : `${free} of ${t.people.length} free ${when}.`;
  return (
    <Section id="tonight" title={t.tomorrow ? "Tomorrow evening" : "Tonight"}>
      <Text color="secondary">{summary}</Text>
      <Card padding={0}>
        <List hasDividers aria-label={`Who’s free ${when}`}>
          {t.people.slice(0, 6).map((p) => (
            <ListItem
              key={p.key}
              startContent={<Avatar name={p.name} src={avatarSrc(memberAvatar(s, p.memberId))} size="md" tooltip={false} />}
              label={<Text weight="semibold">{p.name}</Text>}
              endContent={<Badge variant={EVENING_BADGE[p.status]} label={EVENING_LABEL[p.status]} />}
            />
          ))}
        </List>
      </Card>
      <HStack gap={2} wrap="wrap">
        {free > 0 && t.spaceId
          ? <Button variant="primary" label={t.tomorrow ? "Plan tomorrow" : "Plan tonight"} icon={<Icon icon={glyph("plus")} />} onClick={() => add("event", { date: t.day, spaceId: t.spaceId! })} />
          : <Button variant="secondary" label="Mark free times" href="/app/find-time" />}
      </HStack>
    </Section>
  );
}

function Upcoming({ s, now, today }: WidgetCtx) {
  const horizon = atLocal(addDays(today, 7), "00:00");
  const events = inScope(s, s.events).filter((e) => e.end > now && e.start < horizon).sort((a, b) => a.start - b.start).slice(0, 5);
  return (
    <Section id="up" title="Coming up" action={events.length ? <Button variant="ghost" label="Calendar" href="/app/calendar" /> : undefined}>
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
                  description={metaLine(`${fmtDayShort(e.start)} · ${e.allDay ? "All day" : fmtTime(e.start)} · ${sp?.name ?? ""}`)}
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
    <Section id="poll" title="Waiting for your vote">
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
                description={metaLine(`${spaceById(s, p.spaceId)?.name ?? ""} · ${votesHidden(p, ME, today) ? "votes hidden" : `${votes} vote${votes === 1 ? "" : "s"}`}`)}
                endContent={needsDecision(p, today) ? <Badge variant="info" label="Decide" /> : mine ? <Badge variant="success" label="Voted" /> : <Badge variant="warning" label="Vote" />}
              />
            );
          })}
        </List>
      </Card>
    </Section>
  );
}

const bySoonest = (a: { due?: string }, b: { due?: string }) => (a.due ?? "9").localeCompare(b.due ?? "9");

function Tasks({ s, choresShown }: WidgetCtx) {
  const add = useAdd();
  const row = useTaskRows(s, true);
  const menu = useTaskMenu();
  // With Chores on Today too, repeating jobs live there and To do keeps the one-offs.
  const tasks = inScope(s, s.tasks).filter((t) => !t.done && !(choresShown && isRepeat(t.repeat))).sort(bySoonest).slice(0, 5);
  return (
    <Section id="task" title="To do" action={tasks.length ? <Button variant="ghost" label="Add task" icon={<Icon icon={glyph("plus")} />} onClick={() => add("task")} /> : undefined}>
      {tasks.length === 0 ? (
        <QuickAdd kind="task" />
      ) : (
        <Card padding={0}><HoldMenu {...menu}><List hasDividers>{tasks.map(row)}</List></HoldMenu></Card>
      )}
    </Section>
  );
}

function Chores({ s }: WidgetCtx) {
  const add = useAdd();
  const row = useTaskRows(s, true);
  const menu = useTaskMenu();
  const chores = inScope(s, s.tasks).filter((t) => !t.done && isRepeat(t.repeat)).sort(bySoonest).slice(0, 6);
  return (
    <Section id="chore" title="Chores" action={chores.length ? <Button variant="ghost" label="Add chore" icon={<Icon icon={glyph("plus")} />} onClick={() => add("task")} /> : undefined}>
      {chores.length === 0 ? (
        <QuickAdd kind="chore" />
      ) : (
        <Card padding={0}><HoldMenu {...menu}><List hasDividers>{chores.map(row)}</List></HoldMenu></Card>
      )}
    </Section>
  );
}

function Shopping({ s }: WidgetCtx) {
  const add = useAdd();
  const row = useShopRows(s);
  const menu = useShopMenu();
  const shopping = inScope(s, s.shopping).filter((x) => !x.done);
  return (
    <Section id="shop" title="Shopping" action={shopping.length ? <Button variant="ghost" label="Add items" icon={<Icon icon={glyph("plus")} />} onClick={() => add("shopping")} /> : undefined}>
      {shopping.length === 0 ? (
        <QuickAdd kind="shopping" />
      ) : shopping.length <= 4 ? (
        <VStack gap={2}>
          <Card padding={0}><HoldMenu {...menu}><List hasDividers>{shopping.map(row)}</List></HoldMenu></Card>
          <QuickIdeas kind="shopping" max={5} />
        </VStack>
      ) : (
        <ClickableCard label={`${shopping.length} items to buy`} href={`/app/space?id=${shopping[0].spaceId}&tab=shopping`} padding={4}>
          <HStack gap={3} vAlign="center">
            <Tile hue="blue"><Icon icon={glyph("cart")} /></Tile>
            <VStack gap={0.5}>
              <Text weight="semibold">{shopping.length} items to buy</Text>
              <Text color="secondary" maxLines={1}>{shopping.slice(0, 5).map((x) => x.title).join(", ")}…</Text>
            </VStack>
          </HStack>
        </ClickableCard>
      )}
    </Section>
  );
}

/** Your own net position per space and currency: positive = you get money back. */
export function myBalances(s: State): { spaceId: string; currency: Currency; amountMinor: number }[] {
  const out: { spaceId: string; currency: Currency; amountMinor: number }[] = [];
  const spaces = s.spaces.filter((x) => x.kind !== "personal" && (!s.activeSpaceId || x.id === s.activeSpaceId));
  for (const sp of spaces) {
    const ex = s.expenses.filter((e) => e.spaceId === sp.id);
    const st = s.settlements.filter((e) => e.spaceId === sp.id);
    const currencies = new Set<Currency>([...ex.map((e) => e.currency), ...st.map((x) => x.currency)]);
    for (const c of currencies) {
      try {
        const v = balances(c, ex, st).get(ME) ?? 0;
        if (v !== 0) out.push({ spaceId: sp.id, currency: c, amountMinor: v });
      } catch { /* a damaged split shows on the space's own Expenses tab */ }
    }
  }
  return out.sort((a, b) => Math.abs(b.amountMinor) - Math.abs(a.amountMinor));
}

/** Balances count every cost not settled yet; the budget card counts this month only. Say so where both show. */
export const BALANCE_SCOPE = "Everything not settled yet, from any month.";

function Balances({ s }: WidgetCtx) {
  const anyCosts = s.expenses.some((e) => s.spaces.some((x) => x.id === e.spaceId && x.kind !== "personal" && (!s.activeSpaceId || x.id === s.activeSpaceId)));
  if (!anyCosts) return null;
  const rows = myBalances(s);
  const loc = formatLocale();
  const money = (n: number, c: Currency) => formatMoney({ amountMinor: Math.abs(n), currency: c }, loc);
  return (
    <Section id="bal" title="Balances">
      {rows.length === 0 ? (
        <Card variant="muted" padding={4}>
          <HStack gap={3} vAlign="center">
            <Tile hue="green"><Icon icon={glyph("check")} /></Tile>
            <Text weight="semibold">You’re all settled up</Text>
          </HStack>
        </Card>
      ) : (
        <>
        <Text type="supporting" color="secondary" className="balance-scope">{BALANCE_SCOPE}</Text>
        <Card padding={0}>
          <List hasDividers>
            {rows.slice(0, 4).map((r) => (
              <ListItem
                key={`${r.spaceId}-${r.currency}`}
                href={`/app/space?id=${r.spaceId}&tab=money`}
                startContent={<Tile hue={r.amountMinor > 0 ? "green" : "orange"}><Icon icon={glyph("coins")} /></Tile>}
                label={<Text weight="semibold">{spaceById(s, r.spaceId)?.name ?? ""}</Text>}
                endContent={<Text weight="semibold" hasTabularNumbers className={r.amountMinor > 0 ? "money-pos" : "money-neg"}><RollingNumber value={r.amountMinor > 0 ? `you get back ${money(r.amountMinor, r.currency)}` : `you owe ${money(r.amountMinor, r.currency)}`} /></Text>}
              />
            ))}
          </List>
        </Card>
        </>
      )}
    </Section>
  );
}

/** Monthly budget (WCW-077) for the couple or household space; nothing when there is none. */
function BudgetCard({ s }: WidgetCtx) {
  const sp = budgetSpace(s);
  if (!sp) return null;
  return <Section id="budget" title="Monthly budget"><BudgetBoard s={s} sp={sp} place="today" /></Section>;
}

function Together() {
  return (
    <Card padding={4} className="today-together">
      <HStack gap={3} vAlign="start">
        <Tile hue="purple"><Icon icon={glyph("link")} /></Tile>
        <VStack gap={2}>
          <VStack gap={0.5}>
            <Text weight="semibold">Someone not on the app yet?</Text>
            <Text color="secondary" textWrap="pretty">Send a link. They tap when they’re free, in the browser, with no sign-up, and you see the overlap.</Text>
          </VStack>
          <HStack><Button variant="secondary" label="Make a link" href="/t" /></HStack>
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

const MARK_LABEL: Record<DayMark, string> = { free: "free", busy: "busy", mixed: "partly free", unknown: "not marked" };

/**
 * Timeline (WCW-066): your week on top, today hour by hour under it, one card.
 * Its action is Paint my shifts, the one place to change anything about time.
 */
function Timeline({ s, now, today }: WidgetCtx) {
  const week = myWeek(s, today);
  const marked = week.some((d) => d.mark !== "unknown");
  return (
    <Section id="week" title="Timeline" action={<Button variant="ghost" label="Paint my days" href="/app/paint" />}>
      <TimelineCard
        s={s}
        now={now}
        today={today}
        top={
          <VStack gap={3}>
            <ol className="week-strip" aria-label="Your next seven days">
              {week.map(({ day, mark }) => (
                <li key={day} className={`week-day week-${mark}`} aria-label={`${fmtDayShort(parseISODate(day).getTime())}: ${MARK_LABEL[mark]}`}>
                  <span className="week-letter" aria-hidden>{fmtWeekdayNarrow(day)}</span>
                  <span className="week-cell" aria-hidden>{parseISODate(day).getDate()}</span>
                </li>
              ))}
            </ol>
            {!marked && <Text color="secondary" textWrap="pretty">Nothing marked yet. Tap the pattern you work and the next four weeks fill in.</Text>}
            {!marked && <TimelineStart today={today} />}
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

