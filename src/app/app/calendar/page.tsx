"use client";
import { Suspense, useCallback, useRef, useState } from "react";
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
import { BottomSheet } from "@astryxdesign/core/BottomSheet";
import { useAdd } from "@/components/app/add/AddSheet";
import { WhosIn } from "@/components/app/WhosIn";
import { COSTS_TOGETHER } from "@/lib/domain/costsTogether";
import { isOn } from "@/lib/prefs";
import { tally } from "@/lib/domain/whosIn";
import { useI18n, type Translator } from "@/lib/i18n";
import { glyph } from "@/components/ui/glyph";
import { PageHeader, SectionHeader, SpaceFilter, useTaskMenu, useTaskRows, useUndoToast } from "@/components/ui/kit";
import { HoldMenu, MoreButton, holdKey, swipeFor, type ItemAction } from "@/components/ui/ItemMenu";
import { byWhen } from "@/lib/plan";
import { hueFor } from "@/components/ui/spaceHue";
import { downloadPlanIcs } from "@/lib/calendarFile";
import { usePrefs, weekStartDay } from "@/lib/prefs";
import { addDays, atLocal, dayBounds, fmtDateLong, fmtRange, fmtTime, fmtWeekdayNarrow, startOfWeek, todayISO, weekDays, fmtTimeRange } from "@/lib/dates";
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
  const [dir, setDir] = useState<"next" | "prev" | null>(null);
  const [whos, setWhos] = useState<string | null>(null);
  const prefs = usePrefs();
  const whosEvent = whos ? s.events.find((e) => e.id === whos) : undefined;
  const days = weekDays(week);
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
  const dayTasks = inScope(s, s.tasks).filter((t) => t.due === selected && !t.done).sort(byWhen);

  const go = (n: number) => {
    setDir(n > 0 ? "next" : "prev");
    const w = addDays(week, 7 * n);
    setWeek(w);
    setSelected(w <= today && today <= addDays(w, 6) ? today : w);
  };
  // Swipe the week strip sideways to change week (the arrows do the same).
  const startX = useRef<number | null>(null);
  const swipeHandlers = {
    onPointerDown: (e: React.PointerEvent) => { if (e.pointerType !== "mouse") startX.current = e.clientX; },
    onPointerUp: (e: React.PointerEvent) => {
      if (startX.current === null) return;
      const dx = e.clientX - startX.current;
      startX.current = null;
      if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
    },
    onPointerCancel: () => { startX.current = null; },
  };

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
            <Text weight="semibold" hasTabularNumbers>{fmtRange(days[0], days[6])}</Text>
            <IconButton size="lg" label={tr("Next week")} variant="ghost" icon={<Icon icon="chevronRight" />} onClick={() => go(1)} />
          </HStack>
          <div key={week} className={`weekstrip ${dir ? `slide-${dir}` : ""}`} role="group" aria-label={tr("Days")} {...swipeHandlers}>
            {days.map((d) => {
              const n = evOn(d).length;
              const sh = shiftOn(d);
              return (
                <button key={d} type="button" className="weekday" aria-pressed={d === selected} aria-label={[fmtDateLong(d), trn(n, "{n} plan", "{n} plans"), sh?.name].filter(Boolean).join(", ")} onClick={() => setSelected(d)}>
                  <span className="weekday-name">{fmtWeekdayNarrow(d)}</span>
                  <span className={`weekday-num${d === today ? " is-today" : ""}`}>{Number(d.slice(8))}</span>
                  <span className="weekday-pips" aria-hidden>{Array.from({ length: Math.min(n, 3) }, (_, i) => <i key={i} />)}</span>
                  {sh && <span className={`weekday-shift hue-${sh.hue}`} aria-hidden>{sh.name}</span>}
                </button>
              );
            })}
          </div>
          <HStack justify="center" gap={2} wrap="wrap">
            {week !== startOfWeek(today, first) && (
              <Button variant="ghost" label={tr("Back to today")} onClick={() => { setDir(week > startOfWeek(today, first) ? "prev" : "next"); setWeek(startOfWeek(today, first)); setSelected(today); }} />
            )}
            <Button variant="ghost" label={tr("Paint my days")} href="/app/paint" icon={<Icon icon={glyph("pencil")} />} />
          </HStack>
        </VStack>
      </Card>

      <VStack gap={3} as="section" aria-labelledby="day-h">
        <SectionHeader id="day-h" title={fmtDateLong(selected)} action={<Button variant="ghost" label={tr("Add plan")} icon={<Icon icon={glyph("plus")} />} onClick={() => add("event", { date: selected })} />} />
        {dayEvents.length === 0 && dayTasks.length > 0 ? null : dayEvents.length === 0 ? (
          <Card variant="muted">
            <EmptyState isCompact title={selShift ? selShift.name : tr("A free day")} description={selShift ? tr("{from}–{to}. Nothing else booked.", { from: fmtTime(atLocal(selected, selShift.from)), to: fmtTime(atLocal(selected, selShift.to)) }) : tr("Nothing booked. Keep it that way, or don’t.")} actions={<Button variant="secondary" label={tr("Plan something")} onClick={() => add("event", { date: selected })} />} />
          </Card>
        ) : (
          <Card padding={0}>
            <HoldMenu actionsFor={eventActions} label={(id) => tr("Actions for {title}", { title: dayEvents.find((e) => e.id === id)?.title ?? tr("plan") })}>
            <List hasDividers>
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
                    description={[e.allDay ? tr("All day") : fmtTimeRange(e.start, e.end), sp?.name ?? "", shared ? answers || tr("Who’s in?") : ""].filter(Boolean).join(" · ")}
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
          </Card>
        )}
        {dayTasks.length > 0 && (
          <>
            <SectionHeader title={tr("To-dos")} />
            <Card padding={0}><HoldMenu {...taskMenu}><List hasDividers>{dayTasks.map(taskRow)}</List></HoldMenu></Card>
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
