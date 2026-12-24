"use client";
import { Suspense, useCallback, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { List, ListItem } from "@astryxdesign/core/List";
import { Skeleton } from "@astryxdesign/core/Skeleton";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { BottomSheet } from "@/components/ui/Sheet";
import { useAdd } from "@/components/app/add/AddSheet";
import { WhosIn } from "@/components/app/WhosIn";
import { COSTS_TOGETHER } from "@/lib/domain/costsTogether";
import { isOn } from "@/lib/prefs";
import { resting } from "@/lib/domain/remind";
import { tally } from "@/lib/domain/whosIn";
import { useI18n, type Translator } from "@/lib/i18n";
import { glyph } from "@/components/ui/glyph";
import { PageHeader, SectionHeader, SpaceFilter, useTaskMenu, useTaskRows, useUndoToast } from "@/components/ui/kit";
import { HoldMenu, MoreButton, holdKey, swipeFor, type ItemAction } from "@/components/ui/ItemMenu";
import { useGlide } from "@/components/ui/Glide";
import { GlideCard } from "@/components/ui/GlideCard";
import { metaLine } from "@/components/ui/MetaLine";
import { MakeRoom } from "@/components/ui/MakeRoom";
import { Pager } from "@/components/ui/Pager";
import { SlidingPill } from "@/components/ui/SlidingPill";
import { Swap } from "@/components/ui/Swap";
import { drawn, sitsDone, useHeldRows } from "@/lib/ticking";
import { byWhen } from "@/lib/plan";
import { hueFor } from "@/components/ui/spaceHue";
import { RemindersDoor } from "@/components/app/remind/RemindersDoor";
import { downloadPlanIcs } from "@/lib/calendarFile";
import { usePrefs, weekStartDay } from "@/lib/prefs";
import { pressable } from "@/lib/press";
import { addDays, atLocal, dayBounds, fmtDateLong, fmtDayTitle, fmtRange, fmtTime, fmtWeekdayNarrow, startOfWeek, todayISO, weekDays, fmtTimeRange } from "@/lib/dates";
import { actions, getState, inScope, memberName, ME, spaceById, useAppState } from "@/lib/store";
import { stampOn } from "@/lib/paint";
import { useStamps } from "@/lib/stamps";

export default function CalendarPage() {
  return (
    <Suspense fallback={<Skeleton height={320} />}>
      <CalendarRouter />
    </Suspense>
  );
}

function CalendarRouter() {
  const date = useSearchParams().get("date");
  return <CalendarInner key={date ?? "today"} initial={date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : todayISO()} />;
}

function CalendarInner({ initial }: { initial: string }) {
  const s = useAppState()!;
  const add = useAdd();
  const undo = useUndoToast();
  const { tr, trn } = useI18n();
  const today = todayISO();
  const first = weekStartDay(usePrefs());
  const [week, setWeek] = useState(startOfWeek(initial, first));
  const [selected, setSelected] = useState(initial);
  // The day that was open in the week you just left: it leaves the screen looking as it did.
  const [left, setLeft] = useState<{ week: string; day: string } | null>(null);
  const [whos, setWhos] = useState<string | null>(null);
  const prefs = usePrefs();
  const whosEvent = whos ? s.events.find((e) => e.id === whos) : undefined;
  const days = weekDays(week);
  const away = week !== startOfWeek(today, first);
  // A week opens on today when today is in it, else on its first day.
  const opensOn = (w: string) => (w <= today && today <= addDays(w, 6) ? today : w);
  const events = inScope(s, s.events);
  const avail = inScope(s, s.availability);
  const evOn = (d: string) => {
    const { rangeStart, rangeEnd } = dayBounds(d);
    return events.filter((e) => e.end > rangeStart && e.start < rangeEnd).sort((a, b) => a.start - b.start);
  };
  const { rangeStart, rangeEnd } = dayBounds(selected);
  const dayAvail = avail.filter((a) => a.end > rangeStart && a.start < rangeEnd).sort((a, b) => a.start - b.start);
  const dayEvents = evOn(selected);
  // Your painted shift on a day (WCW-056), so the week reads like a rota at a glance.
  const stamps = useStamps();
  const mine = s.spaces.find((x) => x.members.some((m) => m.id === ME));
  const shiftOn = (d: string) => { const on = mine ? stampOn(s.availability, stamps, { spaceId: mine.id, memberId: ME }, d) : null; return on && on !== "other" ? on : null; };
  const selShift = shiftOn(selected);
  // To-dos on that day (WCW-058): timed ones first, by time.
  const taskRow = useTaskRows(s, true);
  const taskMenu = useTaskMenu();
  const glide = useGlide();
  const waiting = useHeldRows(); // a to-do just ticked stays in its place for a beat (WCW-219)
  // A reminder that rests until nearer its date (WCW-224) isn't a to-do of that day yet: the door below leads to it.
  const dayTasks = drawn(inScope(s, s.tasks), waiting).filter((t) => t.due === selected && !sitsDone(t, waiting) && !resting(t, today)).sort(byWhen);

  const turnTo = (w: string) => {
    setLeft({ week, day: selected });
    setWeek(w);
    setSelected(opensOn(w));
  };
  // The arrows and a sideways swipe on the days do the same (Pager).
  const go = (n: number) => turnTo(addDays(week, 7 * n));

  const dropEvent = useCallback((id: string) => {
    const e = getState().events.find((x) => x.id === id);
    if (!e) return;
    actions.deleteEvent(e.id);
    undo(tr("Deleted “{title}”", { title: e.title }), () => actions.restore("events", e));
  }, [undo, tr]);
  // A plan's verbs, the same from a hold and from its three-dot button (WCW-093).
  const eventActions = (id: string): ItemAction[] => {
    const st = getState();
    const e = st.events.find((x) => x.id === id);
    if (!e) return [];
    const sp = spaceById(st, e.spaceId);
    const shared = !!sp && sp.kind !== "personal";
    return [
      { id: "edit", label: tr("Edit"), icon: "pencil", onSelect: () => add("event", { eventId: e.id }) },
      ...(shared ? [{ id: "who", label: tr("Who’s in"), icon: "users" as const, onSelect: () => setWhos(e.id) }] : []),
      { id: "ics", label: tr("Save to your calendar app"), short: tr("Save"), icon: "download", onSelect: () => downloadPlanIcs(e) },
      { id: "delete", label: tr("Delete plan"), short: tr("Delete"), icon: "trash", isDestructive: true, onSelect: () => dropEvent(e.id) },
    ];
  };

  return (
    <VStack gap={5}>
      <PageHeader title={tr("Calendar")} end={<Button variant="secondary" label={tr("Find time")} href="/app/find-time" icon={<Icon icon={glyph("calendarCheck")} />} />} />
      <SpaceFilter s={s} />

      <Card padding={3}>
        <VStack gap={2}>
          <HStack justify="between" vAlign="center">
            <IconButton size="lg" label={tr("Previous week")} variant="ghost" icon={<Icon icon="chevronLeft" />} onClick={() => go(-1)} />
            <Swap id={week}><Text weight="semibold" hasTabularNumbers>{fmtRange(days[0], days[6])}</Text></Swap>
            <IconButton size="lg" label={tr("Next week")} variant="ghost" icon={<Icon icon="chevronRight" />} onClick={() => go(1)} />
          </HStack>
          <Pager id={week} before={addDays(week, -7)} after={addDays(week, 7)} onSwipe={go}>
            {(w, live) => {
              const on = live ? selected : left?.week === w ? left.day : opensOn(w);
              return (
                <div key={w} className="weekstrip" role="group" aria-label={tr("Days")}>
                  <SlidingPill at={on} />
                  {weekDays(w).map((d) => {
                    const n = evOn(d).length;
                    const sh = shiftOn(d);
                    return (
                      <button key={d} type="button" className="weekday" {...pressable} aria-pressed={d === on} aria-label={[fmtDateLong(d), trn(n, "{n} plan", "{n} plans"), sh?.name].filter(Boolean).join(", ")} onClick={() => setSelected(d)}>
                        <span className="weekday-name">{fmtWeekdayNarrow(d)}</span>
                        <span className={`weekday-num${d === today ? " is-today" : ""}`}>{Number(d.slice(8))}</span>
                        <span className="weekday-pips" aria-hidden>{Array.from({ length: Math.min(n, 3) }, (_, i) => <i key={i} />)}</span>
                        {sh && <span className={`weekday-shift hue-${sh.hue}`} aria-hidden>{sh.name}</span>}
                      </button>
                    );
                  })}
                </div>
              );
            }}
          </Pager>
          <MakeRoom id={away ? "away" : "here"}>
            <HStack justify="center" gap={2} wrap="wrap">
              {away && <Button variant="ghost" label={tr("Back to today")} onClick={() => turnTo(startOfWeek(today, first))} />}
              <Button variant="ghost" label={tr("Paint my days")} href="/app/paint" icon={<Icon icon={glyph("pencil")} />} />
            </HStack>
          </MakeRoom>
        </VStack>
      </Card>

      <Swap id={`${selected} ${s.activeSpaceId}`}>
      <VStack gap={3} as="section" aria-labelledby="day-h">
        <SectionHeader id="day-h" title={fmtDayTitle(selected)} action={<Button variant="ghost" label={tr("Add plan")} icon={<Icon icon={glyph("plus")} />} onClick={() => add("event", { date: selected })} />} />
        {dayEvents.length === 0 && dayTasks.length > 0 ? null : dayEvents.length === 0 ? (
          <Card variant="muted">
            <EmptyState isCompact title={selShift ? selShift.name : tr("A free day")} description={selShift ? tr("{from}–{to}. Nothing else booked.", { from: fmtTime(atLocal(selected, selShift.from)), to: fmtTime(atLocal(selected, selShift.to)) }) : tr("Nothing booked. Keep it that way, or don’t.")} />
          </Card>
        ) : (
          <GlideCard padding={0}>
            <HoldMenu actionsFor={eventActions} label={(id) => tr("Actions for {title}", { title: dayEvents.find((e) => e.id === id)?.title ?? tr("plan") })}>
            <List hasDividers animatedLayout={glide}>
              {dayEvents.map((e) => {
                const sp = spaceById(s, e.spaceId);
                const shared = !!sp && sp.kind !== "personal";
                const answers = shared ? whosInLine(trn, tally(e.rsvp, sp.members.map((m) => m.id))) : "";
                return (
                  <ListItem
                    key={e.id}
                    itemKey={e.id}
                    {...holdKey(e.id)}
                    swipe={swipeFor(e.id, eventActions(e.id))}
                    onClick={shared ? () => setWhos(e.id) : () => add("event", { eventId: e.id })}
                    startContent={<span className={`event-bar hue-${hueFor(sp?.kind)}`} aria-hidden />}
                    label={<Text weight="semibold">{e.title}</Text>}
                    description={metaLine([e.allDay ? tr("All day") : fmtTimeRange(e.start, e.end), sp?.name ?? "", shared ? answers || tr("Who’s in?") : ""].filter(Boolean).join(" · "))}
                    endContent={
                      <HStack gap={1} vAlign="center">
                        {e.fromPollId && <Badge label={tr("From poll")} variant="purple" />}
                        <MoreButton label={tr("More for {title}", { title: e.title })} actions={eventActions(e.id)} />
                      </HStack>
                    }
                  />
                );
              })}
            </List>
            </HoldMenu>
          </GlideCard>
        )}
        {dayTasks.length > 0 && (
          <>
            <SectionHeader title={tr("To-dos")} />
            <GlideCard padding={0}><HoldMenu {...taskMenu}><List hasDividers animatedLayout={glide}>{dayTasks.map(taskRow)}</List></HoldMenu></GlideCard>
          </>
        )}
        {dayAvail.length > 0 && (
          <>
            <SectionHeader title={tr("Free and busy")} />
            <Card padding={0}>
              <List hasDividers density="compact">
                {dayAvail.map((a) => (
                  <ListItem
                    key={a.id}
                    startContent={<Badge variant={a.status === "free" ? "success" : "warning"} label={a.status === "free" ? tr("Free") : tr("Busy")} />}
                    label={memberName(s, a.memberId)}
                    endContent={
                      // Two lines, so a long word for "overnight" (pl, uk) never squeezes the name to "Ja…" at 320 px.
                      <VStack gap={0} hAlign="end">
                        <Text type="supporting" color="secondary" hasTabularNumbers>{fmtTime(a.start)}–{fmtTime(a.end)}</Text>
                        {(a.end > rangeEnd || a.start < rangeStart) && <Text type="supporting" color="secondary">{tr("overnight")}</Text>}
                      </VStack>
                    }
                  />
                ))}
              </List>
            </Card>
          </>
        )}
      </VStack>
      </Swap>
      <RemindersDoor tasks={inScope(s, s.tasks)} />
      <BottomSheet isOpen={!!whosEvent} onOpenChange={(o) => !o && setWhos(null)} label={tr("Who’s in")} height="hug" padding={4}>
        {whosEvent && (
          <WhosIn
            s={s}
            event={whosEvent}
            canSplit={isOn(prefs, "expenses")}
            onSplit={(among) => { setWhos(null); add("expense", { spaceId: whosEvent.spaceId, title: whosEvent.title, ...(among.length ? { among } : {}), ...(COSTS_TOGETHER ? { planId: whosEvent.id } : {}) }); }}
          />
        )}
      </BottomSheet>
    </VStack>
  );
}

/** "2 going · 1 maybe" with each language's plural forms (the domain's summary() is English). */
function whosInLine(trn: Translator["trn"], t: ReturnType<typeof tally>) {
  return [
    t.going && trn(t.going, "{n} going", "{n} going"),
    t.maybe && trn(t.maybe, "{n} maybe", "{n} maybe"),
    t.no && trn(t.no, "{n} can’t", "{n} can’t"),
  ].filter(Boolean).join(" · ");
}
