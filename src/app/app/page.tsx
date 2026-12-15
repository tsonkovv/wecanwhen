"use client";
import { useState } from "react";
import { Avatar } from "@astryxdesign/core/Avatar";
import { AvatarGroup } from "@astryxdesign/core/AvatarGroup";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { ClickableCard } from "@astryxdesign/core/ClickableCard";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { List, ListItem } from "@astryxdesign/core/List";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { useAdd } from "@/components/app/add/AddSheet";
import { glyph } from "@/components/ui/glyph";
import { PageHeader, SectionHeader, SpaceFilter, Tile, useShopRows, useTaskRows } from "@/components/ui/kit";
import { hueFor } from "@/components/ui/spaceHue";
import { addDays, atLocal, fmtDateLong, fmtDayShort, fmtHours, fmtTime, greeting, isoFromMs, todayISO } from "@/lib/dates";
import { needsDecision } from "@/lib/domain/pollLoop";
import { nextSharedTime } from "@/lib/plan";
import { togetherLine } from "@/lib/togetherLine";
import { inScope, spaceById, useAppState, ME } from "@/lib/store";
import { isOn, usePrefs, type TodayCard } from "@/lib/prefs";

/**
 * Today: what matters now, in the order you act on it. The next confirmed
 * shared time is the one hero (staging), then plans, open polls, to-dos and the
 * shopping list. Every list row acts in place: tick, swipe, tap.
 */
export default function TodayPage() {
  const s = useAppState()!;
  const add = useAdd();
  const today = todayISO();
  const [now] = useState(() => Date.now());
  const horizon = atLocal(addDays(today, 7), "00:00");
  const next = nextSharedTime(s);
  const events = inScope(s, s.events).filter((e) => e.end > now && e.start < horizon).sort((a, b) => a.start - b.start).slice(0, 5);
  const tasks = inScope(s, s.tasks).filter((t) => !t.done).sort((a, b) => (a.due ?? "9").localeCompare(b.due ?? "9")).slice(0, 5);
  const shopping = inScope(s, s.shopping).filter((x) => !x.done);
  const polls = inScope(s, s.polls).filter((p) => !p.confirmedOptionId);
  const sharedSpaces = s.spaces.filter((x) => x.kind !== "personal");
  const taskRow = useTaskRows(s, true);
  const shopRow = useShopRows(s);
  // Settings → Today and Features decide which cards show here.
  const prefs = usePrefs();
  const show = (c: TodayCard) => !prefs.todayHidden.includes(c);
  // "You and Mia are both free tonight": only from a confirmed window, never a guess.
  const line = next ? togetherLine(next.space.members.filter((m) => m.id !== ME).map((m) => m.name), next.window, now) : null;

  return (
    <VStack gap={6}>
      <PageHeader
        eyebrow={fmtDateLong(today)}
        title={`${greeting()}, ${s.profile.name}.`}
        subtitle={line ?? undefined}
        end={<Avatar name={s.profile.name} size="lg" href="/app/you" tooltip={false} />}
      />
      <SpaceFilter s={s} />

      {!show("next") ? null : next ? (
        <Card variant="green" padding={5} elevation="low">
          <VStack gap={3}>
            <HStack justify="between" vAlign="center">
              <Text type="label" color="secondary">Next shared time</Text>
              <Badge variant="success" label="Confirmed" icon={<Icon icon={glyph("check")} />} />
            </HStack>
            <VStack gap={1}>
              <Heading level={2} type="display-3">{fmtDayShort(next.window.start)}</Heading>
              <Text size="lg" hasTabularNumbers>
                {fmtTime(next.window.start)}–{fmtTime(next.window.end)} · {fmtHours(next.window.end - next.window.start)}
              </Text>
            </VStack>
            <HStack gap={2} vAlign="center">
              <AvatarGroup size="sm">
                {next.space.members.map((m) => <Avatar key={m.id} name={m.id === ME ? s.profile.name : m.name} />)}
              </AvatarGroup>
              <Text color="secondary">{next.space.name}</Text>
            </HStack>
            <HStack gap={2} wrap="wrap">
              <Button variant="primary" label="Plan something" icon={<Icon icon={glyph("plus")} />} onClick={() => add("event", { date: isoFromMs(next.window.start), spaceId: next.space.id })} />
              <Button variant="ghost" label="See all free times" href="/app/find-time" />
            </HStack>
          </VStack>
        </Card>
      ) : sharedSpaces.length ? (
        <Card variant="purple" padding={5}>
          <VStack gap={3}>
            <Text type="label" color="secondary">No confirmed shared time yet</Text>
            <Heading level={2}>When are you all free?</Heading>
            <Text color="secondary">Add free and busy times and we’ll find the overlap. Unknown never counts as free.</Text>
            <HStack><Button variant="primary" label="Find time" href="/app/find-time" /></HStack>
          </VStack>
        </Card>
      ) : (
        <Card variant="purple" padding={5}>
          <VStack gap={3}>
            <Heading level={2}>Make time for your people</Heading>
            <Text color="secondary">Create a shared space for your partner, your home or your friends.</Text>
            <HStack><Button variant="primary" label="Create a space" href="/app/spaces" /></HStack>
          </VStack>
        </Card>
      )}

      {show("upcoming") && <VStack gap={3} as="section" aria-labelledby="up-h">
        <SectionHeader id="up-h" title="Coming up" action={<Button variant="ghost" label="Calendar" href="/app/calendar" />} />
        {events.length === 0 ? (
          <Card variant="muted">
            <EmptyState isCompact title="Your week is wide open" description="Claim an evening before work does." actions={<Button label="Add a plan" variant="secondary" onClick={() => add("event")} />} />
          </Card>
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
                    description={`${fmtDayShort(e.start)} · ${e.allDay ? "All day" : fmtTime(e.start)} · ${sp?.name ?? ""}`}
                  />
                );
              })}
            </List>
          </Card>
        )}
      </VStack>}

      {polls.length > 0 && isOn(prefs, "polls") && (
        <VStack gap={3} as="section" aria-labelledby="poll-h">
          <SectionHeader id="poll-h" title="Waiting for your vote" />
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
                    description={`${spaceById(s, p.spaceId)?.name ?? ""} · ${votes} vote${votes === 1 ? "" : "s"}`}
                    endContent={needsDecision(p, today) ? <Badge variant="info" label="Decide" /> : mine ? <Badge variant="success" label="Voted" /> : <Badge variant="warning" label="Vote" />}
                  />
                );
              })}
            </List>
          </Card>
        </VStack>
      )}

      {show("tasks") && <VStack gap={3} as="section" aria-labelledby="task-h">
        <SectionHeader id="task-h" title="To do" action={<Button variant="ghost" label="Add task" icon={<Icon icon={glyph("plus")} />} onClick={() => add("task")} />} />
        {tasks.length === 0 ? (
          <Card variant="muted"><EmptyState isCompact title="Nothing on anyone’s plate" description="Enjoy it while it lasts." /></Card>
        ) : (
          <Card padding={0}>
            <List hasDividers>{tasks.map(taskRow)}</List>
          </Card>
        )}
      </VStack>}

      {isOn(prefs, "shopping") && <VStack gap={3} as="section" aria-labelledby="shop-h">
        <SectionHeader id="shop-h" title="Shopping" action={<Button variant="ghost" label="Add items" icon={<Icon icon={glyph("plus")} />} onClick={() => add("shopping")} />} />
        {shopping.length === 0 ? (
          <Card variant="muted"><EmptyState isCompact title="Nothing to buy" description="Someone will remember the milk. Add it here when they do." /></Card>
        ) : shopping.length <= 4 ? (
          <Card padding={0}><List hasDividers>{shopping.map(shopRow)}</List></Card>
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
      </VStack>}
    </VStack>
  );
}
