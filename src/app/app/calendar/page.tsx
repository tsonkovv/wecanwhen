"use client";
import { Suspense, useCallback, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { List, ListItem } from "@astryxdesign/core/List";
import { Skeleton } from "@astryxdesign/core/Skeleton";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { BottomSheet } from "@/components/ui/Sheet";
import { useAdd, useDayInView } from "@/components/app/add/AddSheet";
import { DayPicker } from "@/components/app/calendar/DayPicker";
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
import { Swap } from "@/components/ui/Swap";
import { drawn, sitsDone, useHeldRows } from "@/lib/ticking";
import { byWhen, weekPlan } from "@/lib/plan";
import { hueFor } from "@/components/ui/spaceHue";
import { RemindersDoor } from "@/components/app/remind/RemindersDoor";
import { downloadPlanIcs, savedCopy } from "@/lib/calendarFile";
import { shareWords } from "@/lib/nudge";
import { othersWithAccount } from "@/lib/people";
import { usePrefs } from "@/lib/prefs";
import { atLocal, dayBounds, fmtDayShort, fmtDayTitle, fmtTime, fmtTimeRange, hhmmFromMs, isoFromMs, todayISO } from "@/lib/dates";
import { actions, getState, inScope, memberName, ME, spaceById, useAppState } from "@/lib/store";
import { spaceLabel } from "@/lib/spaceName";
import { stampOn } from "@/lib/paint";
import { useStamps } from "@/lib/stamps";
import { useNow } from "@/lib/useNow";

export default function CalendarPage() {
  return (
    <Suspense fallback={<Skeleton height={320} />}>
      <CalendarRouter />
    </Suspense>
  );
}

function CalendarRouter() {
  const date = useSearchParams().get("date");
  // A link to today is no day somebody chose: left open overnight, the calendar moves on from it too (WCW-253).
  return <CalendarInner key={date ?? "today"} initial={date && /^\d{4}-\d{2}-\d{2}$/.test(date) && date !== todayISO() ? date : null} />;
}

function CalendarInner({ initial }: { initial: string | null }) {
  const s = useAppState()!;
  const add = useAdd();
  const undo = useUndoToast();
  const { tr, trn } = useI18n();
  const now = useNow();
  const today = isoFromMs(now);
  // null = today: left open overnight, it is the new day that is on show (WCW-251). A day you chose stays.
  const [day, setDay] = useState(initial);
  const selected = day ?? today;
  const setSelected = (d: string) => setDay(d === today ? null : d);
  useDayInView(selected > today ? selected : null); // + adds to a day that is still to come; one looked back at has its own "Add plan" (WCW-253)
  const [whos, setWhos] = useState<string | null>(null);
  const prefs = usePrefs();
  const whosEvent = whos ? s.events.find((e) => e.id === whos) : undefined;
  const events = inScope(s, s.events);
  const avail = inScope(s, s.availability);
  const { rangeStart, rangeEnd } = dayBounds(selected);
  // Painted hours are kept once per space: with all spaces in view they are still one line (WCW-251).
  const hoursOf = (a: (typeof avail)[number]) => `${a.memberId} ${a.status} ${a.start} ${a.end}`;
  const dayAvail = [...new Map(avail.filter((a) => a.end > rangeStart && a.start < rangeEnd).map((a) => [hoursOf(a), a])).values()].sort((a, b) => a.start - b.start);
  // "A free day" right over somebody's "Busy" was wrong (WCW-249).
  const busyDay = dayAvail.some((a) => a.status === "busy");
  const dayEvents = events.filter((e) => e.end > rangeStart && e.start < rangeEnd).sort((a, b) => a.start - b.start);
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

  // When everyone in a space is free that day: what the green date stands for, one tap from a plan (WCW-226).
  const together = s.spaces
    .filter((sp) => sp.kind !== "personal" && sp.members.length > 1 && (!s.activeSpaceId || sp.id === s.activeSpaceId))
    .flatMap((sp) => weekPlan(s, sp, selected, 1, undefined, now)[0].windows.filter((w) => w.kind === "confirmed").map((w) => ({ sp, w })))
    .sort((a, b) => a.w.start - b.w.start);

  const dropEvent = useCallback((id: string) => {
    const e = getState().events.find((x) => x.id === id);
    if (!e) return;
    actions.deleteEvent(e.id);
    // It is gone from their calendars too, and nothing else says so (WCW-252).
    const tell = async () => { const said = await shareWords(tr("“{title}” ({when}) is off.", { title: e.title, when: fmtDayShort(e.start) })); if (said) undo(said); };
    const others = e.end > Date.now() && othersWithAccount(spaceById(getState(), e.spaceId)).size > 0;
    undo(tr("Deleted “{title}”", { title: e.title }), () => actions.restore("events", e), others ? { label: tr("Tell them"), onClick: tell } : undefined);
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
      { id: "ics", label: tr("Save to your calendar app"), short: tr("Save"), icon: "download", onSelect: () => { downloadPlanIcs(e); undo(savedCopy()); } },
      { id: "delete", label: tr("Delete plan"), short: tr("Delete"), icon: "trash", isDestructive: true, onSelect: () => dropEvent(e.id) },
    ];
  };

  return (
    <VStack gap={5}>
      <PageHeader title={tr("Calendar")} end={<Button variant="secondary" label={tr("Find time")} href="/app/find-time" icon={<Icon icon={glyph("calendarCheck")} />} />} />
      <SpaceFilter s={s} />

      <DayPicker s={s} now={now} today={today} selected={selected} onSelect={setSelected} shiftOn={shiftOn} />

      <Swap id={`${selected} ${s.activeSpaceId}`}>
      <VStack gap={3} as="section" aria-labelledby="day-h">
        <SectionHeader id="day-h" title={fmtDayTitle(selected)} action={<Button variant="ghost" label={tr("Add plan")} icon={<Icon icon={glyph("plus")} />} onClick={() => add("event", { date: selected })} />} />
        {dayEvents.length === 0 && dayTasks.length > 0 ? null : dayEvents.length === 0 ? (
          <Card variant="muted">
            <EmptyState isCompact title={selShift ? selShift.name : busyDay ? tr("No plans yet") : tr("A free day")} description={selShift ? tr("{from}–{to}. Nothing else booked.", { from: fmtTime(atLocal(selected, selShift.from)), to: fmtTime(atLocal(selected, selShift.to)) }) : busyDay ? tr("Nothing booked. Busy times are below.") : tr("Nothing booked. Keep it that way, or don’t.")} />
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
        {(together.length > 0 || dayAvail.length > 0) && (
          <>
            <SectionHeader title={tr("Free and busy")} />
            <Card padding={0}>
              <List hasDividers density="compact">
                {together.map(({ sp, w }) => (
                  <ListItem
                    key={`${sp.id}-${w.start}`}
                    startContent={<span className="day-together" aria-hidden><Icon icon={glyph("check")} size="sm" /></span>}
                    label={<Text weight="semibold">{tr("Everyone’s free")}</Text>}
                    description={metaLine(`${fmtTimeRange(w.start, w.end)} · ${spaceLabel(sp)}`)}
                    endContent={
                      <Button
                        variant="secondary"
                        label={tr("Plan")}
                        aria-label={tr("Plan something {from} to {to}", { from: fmtTime(w.start), to: fmtTime(w.end) })}
                        onClick={() => add("event", { date: selected, spaceId: sp.id, from: hhmmFromMs(w.start), to: hhmmFromMs(Math.min(w.end, w.start + 2 * 3_600_000)), fromOverlap: true })}
                      />
                    }
                  />
                ))}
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
