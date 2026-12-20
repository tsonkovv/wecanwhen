"use client";
import { countStep } from "@/lib/togetherCount";
import { Suspense, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { BottomSheet } from "@astryxdesign/core/BottomSheet";
import { FormSheet } from "@/components/ui/FormSheet";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Grid } from "@astryxdesign/core/Grid";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { List, ListItem } from "@astryxdesign/core/List";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { TimeInput } from "@astryxdesign/core/TimeInput";
import { ToggleButton } from "@astryxdesign/core/ToggleButton";
import { VStack } from "@astryxdesign/core/VStack";
import { useToast } from "@/components/ui/toast";
import { glyph } from "@/components/ui/glyph";
import { asTime } from "@/components/ui/dateTypes";
import { PageHeader, SectionHeader } from "@/components/ui/kit";
import type { CandidateWindow } from "@/lib/domain/availability";
import { addDays, atLocal, dayBounds, fmtDateLong, fmtDayShort, fmtHours, fmtRange, fmtTime, fmtWeekdayNarrow, hhmmFromMs, intervalFrom, isoFromMs, todayISO, weekDays, fmtTimeRange } from "@/lib/dates";
import { localHour, memberDay, participantsFor, recoveryOf, weekPlan } from "@/lib/plan";
import { goldenStart } from "@/lib/domain/recovery";
import { useSpacePro } from "@/lib/todayPro";
import { WhatIf } from "@/components/app/WhatIf";
import { ActionError, actions, memberName, useAppState, ME, type State } from "@/lib/store";
import { celebrate } from "@/lib/celebrate";
import { busyEntries, copyDayForward, freeAround, repeatLastWeek, type NewEntry } from "@/lib/fill";
import { usePrefs } from "@/lib/prefs";
import { IcsImportError, parseIcsBusy } from "@/lib/domain/icsImport";
import { DayTimeline } from "@/components/app/DayTimeline";
import { formatLocale, msg, tr, trc, trn, trNode, list } from "@/lib/i18n";
import { spaceLabel } from "@/lib/spaceName";
import Link from "next/link";
import { SIMPLIFY } from "@/lib/simplify";

/** How far ahead a calendar import reads (WCW-041). */
const IMPORT_DAYS = 28;
const MAX_ICS_BYTES = 5_000_000;

type CellState = "confirmed" | "free" | "busy" | "mixed" | "unknown";
const cellLabel: Record<CellState, string> = { confirmed: msg("everyone free"), free: msg("free"), busy: msg("busy"), mixed: msg("partly free"), unknown: msg("unknown") };

/**
 * Find time: one grid (people × next 7 days), tap a square to say free or busy,
 * and the overlap appears below as windows you can plan or put to a vote.
 * Unknown never counts as free.
 */
export default function FindTimePage() {
  return (
    <Suspense fallback={null}>
      <FindTimeWithLink />
    </Suspense>
  );
}

/**
 * A kept Free Together link (fix batch 2026-12-20, item 1) opens Find time on its own days with its
 * best bet named: /app/find-time?from=YYYY-MM-DD&best=<epoch ms>. Read through the router, because
 * on a client-side push the address bar changes only after the page first renders.
 */
function FindTimeWithLink() {
  const q = useSearchParams();
  const from = q.get("from") ?? "";
  const best = Number(q.get("best"));
  const carried = {
    from: /^\d{4}-\d{2}-\d{2}$/.test(from) && from > todayISO() ? from : null,
    best: Number.isFinite(best) && best > 0 ? best : null,
  };
  return <FindTime key={`${carried.from}-${carried.best}`} carried={carried} />;
}

function FindTime({ carried }: { carried: { from: string | null; best: number | null } }) {
  const s = useAppState()!;
  const router = useRouter();
  const showToast = useToast();
  const shared = s.spaces.filter((x) => x.kind !== "personal");
  const initial = shared.find((x) => x.id === s.activeSpaceId) ?? shared.find((x) => x.members.length > 1) ?? shared[0];
  const [spaceId, setSpaceId] = useState(initial?.id ?? "");
  const [week, setWeek] = useState(() => carried.from ?? todayISO()); // rolling: next 7 days from today
  const [minHours, setMinHours] = useState(2);
  const [editing, setEditing] = useState<{ memberId: string; date: string } | null>(null);
  const [planning, setPlanning] = useState<CandidateWindow | null>(null);
  const [planTitle, setPlanTitle] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [polling, setPolling] = useState(false);
  const [question, setQuestion] = useState(() => tr("When works for everyone?"));
  const [importing, setImporting] = useState(false);
  const [whatIf, setWhatIf] = useState(false);
  const [now] = useState(() => Date.now());

  const prefs = usePrefs();
  const space = shared.find((x) => x.id === spaceId);
  const plan = space ? weekPlan(s, space, week, minHours) : [];
  // Golden hours (roadmap B1) are Pro; sleep after a night shift is left out for everyone.
  const pro = useSpacePro(space?.id);
  // Deep link to the what-if (Simplify item 6, WCW-185): /app/find-time?whatif=1 opens it for Pro.
  const [whatIfLink, setWhatIfLink] = useState(() => {
    try { return typeof window !== "undefined" && new URLSearchParams(window.location.search).get("whatif") === "1"; } catch { return false; }
  });
  const whatIfOpen = whatIf || (pro && whatIfLink);
  const openWhatIf = (o: boolean) => { setWhatIf(o); if (!o) setWhatIfLink(false); };

  if (!space) {
    return (
      <VStack gap={5}>
        <PageHeader title={tr("Find time")} />
        <Card variant="purple">
          <EmptyState title={tr("You need a shared space first")} description={tr("Find time compares when people in a space are free.")} actions={<HStack gap={2} wrap="wrap"><Button variant="primary" label={tr("Create a space")} href="/app/spaces" /><Button variant="secondary" label={tr("Send a Free Together link")} href="/t" /></HStack>} />
        </Card>
      </VStack>
    );
  }

  const confirmed = plan.flatMap((d) => d.windows.filter((w) => w.kind === "confirmed"));
  const possible = plan.flatMap((d) => d.windows.filter((w) => w.kind === "possible"));
  const days = weekDays(week);
  const keyOf = (w: CandidateWindow) => `${w.kind}-${w.start}`;
  // Sleep after someone's night shift inside the days shown: cut out of every window by weekPlan.
  const weekFrom = dayBounds(days[0]).rangeStart;
  const weekTo = dayBounds(days[days.length - 1]).rangeEnd;
  const sleeps = recoveryOf(participantsFor(s, space)).filter((r) => r.end > now && r.end > weekFrom && r.start < weekTo);
  // Pro: the best hour to start in each shared window, and which window is the best bet.
  const golden = new Map(pro ? confirmed.map((w) => [keyOf(w), goldenStart(w, minHours * 3_600_000, localHour, sleeps)] as const) : []);
  const bestKey = [...golden.entries()].reduce<[string, number] | null>((b, [k, g]) => (g.score > 0 && (!b || g.score > b[1]) ? [k, g.score] : b), null)?.[0];
  // Set, never flip: a card may report the same change more than once.
  const setPick = (k: string, on: boolean) => setPicked((p) => (on ? (p.includes(k) ? p : [...p, k]) : p.filter((x) => x !== k)));
  const allWindows = [...confirmed, ...possible];
  // The best bet the link showed, when it is in these days and Pro hasn't named a golden hour.
  const carriedKey = !bestKey && carried.best ? confirmed.find((w) => w.start <= carried.best! && carried.best! < w.end) : undefined;
  // "Fill in the question-mark squares" only when there are question marks to fill in.
  const hasUnknown = space.members.some((m) => days.some((d) => memberDay(s, space.id, m.id, d) === "unknown"));
  const who = (id: string) => (id === ME ? trc("person", "You") : memberName(s, id));
  const fill = (list: NewEntry[], body: string, empty: string) => fillWithUndo(showToast, list, body, empty);
  // The square after the one being edited: same person's next day, then the next person's first day.
  const nextCell = (() => {
    if (!editing) return null;
    const di = days.indexOf(editing.date);
    const mi = space.members.findIndex((m) => m.id === editing.memberId);
    if (di < 0 || mi < 0) return null;
    if (di < days.length - 1) return { memberId: editing.memberId, date: days[di + 1] };
    if (mi < space.members.length - 1) return { memberId: space.members[mi + 1].id, date: days[0] };
    return null;
  })();

  // A window: tick it to put it in a poll (label and box are one big target), or plan it now.
  const windowCard = (w: CandidateWindow) => {
    const g = golden.get(keyOf(w));
    // Pro plans from the golden hour; the window's own end stays.
    const startAt = g && g.at > w.start ? g.at : w.start;
    return (
      <Card key={keyOf(w)} variant={w.kind === "confirmed" ? "green" : "default"} padding={3} data-testid={keyOf(w) === bestKey ? "golden-best" : undefined}>
        {keyOf(w) === bestKey && <span className="golden-tag"><Badge variant="success" label={tr("Golden hour")} /></span>}
        {w === carriedKey && <span className="golden-tag" data-testid="carried-best"><Badge variant="success" label={tr("Best bet")} /></span>}
        <HStack justify="between" vAlign="center" gap={2}>
          <CheckboxInput
            label={`${fmtDayShort(w.start)} · ${fmtTimeRange(w.start, w.end, true)}`}
            description={`${fmtHours(w.end - w.start)}${unknownNote(w.unknownParticipants, (id) => memberName(s, id))}${g && g.score > 0 ? ` · ${tr("Best start {time}", { time: fmtTime(g.at) })}` : ""}`}
            value={picked.includes(keyOf(w))}
            onChange={(on) => setPick(keyOf(w), on)}
          />
          <span className="no-shrink"><Button variant={w.kind === "confirmed" ? "primary" : "secondary"} size="md" label={tr("Plan")} onClick={() => setPlanning({ ...w, start: startAt })} /></span>
        </HStack>
        {/* Simplify item 6 (WCW-185): why it's the best bet and the what-if live on the best card, not as two more doors below. */}
        {SIMPLIFY && pro && keyOf(w) === bestKey && (
          <VStack gap={2} className="golden-why" data-testid="best-why">
            <Text type="supporting" color="secondary">{tr("Golden hour: when everyone is rested and it is not too late.")}</Text>
            {space.members.length >= 2 && <span><Button variant="ghost" size="sm" label={tr("What if…?")} onClick={() => setWhatIf(true)} /></span>}
          </VStack>
        )}
      </Card>
    );
  };

  return (
    <VStack gap={5}>
      <PageHeader title={tr("Find time")} subtitle={tr("Tap a square to say when someone is free or busy.")} end={<span data-tour="free-together"><Button variant="secondary" size="sm" label={tr("Send a link")} href="/t" /></span>} />
      <Text type="supporting" color="secondary">{trNode("Someone not in WeCanWhen yet? {link}: they tap their week in the browser, no app needed.", { link: <Link href="/t">{tr("Send them a Free Together link")}</Link> })}</Text>

      {shared.length > 1 && (
        <HStack gap={2} className="scroll-row" role="group" aria-label={tr("Space")}>
          {shared.map((sp) => (
            <ToggleButton key={sp.id} label={spaceLabel(sp)} isPressed={sp.id === spaceId} onPressedChange={() => { setSpaceId(sp.id); setPicked([]); }}>{spaceLabel(sp)}</ToggleButton>
          ))}
        </HStack>
      )}

      {/* Said "shifts" or "nights" at setup and nothing filled in yet: lead with painting the rota. */}
      {(prefs.work === "shifts" || prefs.work === "nights") && !s.availability.some((a) => a.memberId === ME && a.end > dayBounds(week).rangeStart) && (
        <Card variant="muted" padding={3}>
          <HStack justify="between" vAlign="center" gap={3}>
            <VStack gap={0.5}>
              <Text weight="semibold">{prefs.work === "nights" ? tr("Working nights?") : tr("Working shifts?")}</Text>
              <Text type="supporting" color="secondary">{tr("Paint your rota on a month in a few taps. Only free or busy is shared.")}</Text>
            </VStack>
            <span className="no-shrink"><Button variant="primary" size="md" label={tr("Paint my days")} href={`/app/paint?space=${space.id}`} /></span>
          </HStack>
        </Card>
      )}

      <Card padding={3}>
        <VStack gap={3} aria-label={tr("Week availability")}>
          <HStack justify="between" vAlign="center">
            <IconButton size="lg" label={tr("Previous week")} variant="ghost" icon={<Icon icon="chevronLeft" />} isDisabled={week <= todayISO()} onClick={() => { setWeek(addDays(week, -7)); setPicked([]); }} />
            <Text weight="semibold" hasTabularNumbers>{week === todayISO() ? tr("Next 7 days") : fmtRange(days[0], days[6])}</Text>
            <IconButton size="lg" label={tr("Next week")} variant="ghost" icon={<Icon icon="chevronRight" />} onClick={() => { setWeek(addDays(week, 7)); setPicked([]); }} />
          </HStack>
          {space.members.length < 2 ? (
            <EmptyState isCompact title={tr("Add one more person")} description={tr("Find time compares at least two people in {space}.", { space: spaceLabel(space) })} actions={<Button variant="secondary" label={tr("Add people")} href={`/app/space?id=${space.id}&tab=people`} />} />
          ) : (
            <div className="avail" role="table" aria-label={tr("{space} availability", { space: spaceLabel(space) })}>
              <div role="row" className="avail-row">
                <span role="columnheader" />
                {days.map((d) => (
                  <span key={d} role="columnheader" className="avail-dh"><span>{fmtWeekdayNarrow(d)}</span><strong>{Number(d.slice(8))}</strong></span>
                ))}
              </div>
              {space.members.map((m) => (
                <div key={m.id} role="row" className="avail-row">
                  <span role="rowheader" className="avail-who">{who(m.id)}</span>
                  {days.map((d, i) => {
                    const st: CellState = plan[i]?.confirmed ? "confirmed" : memberDay(s, space.id, m.id, d);
                    return (
                      <button key={d} type="button" role="cell" className={`avail-cell is-${st}`} aria-label={tr("{who}, {date}: {state}. Edit", { who: who(m.id), date: fmtDateLong(d), state: tr(cellLabel[st]) })} onClick={() => setEditing({ memberId: m.id, date: d })}>
                        {st === "confirmed" ? <Icon icon={glyph("check")} size="sm" /> : st === "unknown" ? "?" : null}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
          <HStack gap={3} wrap="wrap" aria-hidden className="avail-legend">
            <span><i className="is-confirmed" />{tr("everyone free")}</span>
            <span><i className="is-free" />{tr("free")}</span>
            <span><i className="is-busy" />{tr("busy")}</span>
            <span><i className="is-unknown" />{tr("unknown")}</span>
          </HStack>
          {space.members.length >= 2 && (
            <HStack gap={2} wrap="wrap" role="group" aria-label={tr("Fill in faster")}>
              <Button
                variant="secondary"
                size="sm"
                label={tr("Repeat last week")}
                onClick={() => {
                  const list = repeatLastWeek(s.availability, space.id, space.members.map((m) => m.id), days);
                  const people = new Set(list.map((e) => e.memberId)).size;
                  const n = new Set(list.map((e) => `${e.memberId}-${isoFromMs(e.start)}`)).size;
                  fill(list, people > 1 ? trn(n, "Copied last week into {n} empty day for {people} people", "Copied last week into {n} empty days for {people} people", { people }) : trn(n, "Copied last week into {n} empty day", "Copied last week into {n} empty days"), tr("Nothing to repeat: last week is empty, or these days are already filled in."));
                }}
              />
              {space.members.some((m) => m.id === ME) && (
                <Button variant="secondary" size="sm" label={tr("Import my calendar")} onClick={() => setImporting(true)} />
              )}
              <Button variant="primary" size="sm" label={tr("Paint my days")} href={`/app/paint?space=${space.id}`} />
            </HStack>
          )}
        </VStack>
      </Card>

      <HStack gap={3} vAlign="center" justify="between" wrap="wrap">
        <Text type="label">{tr("At least")}</Text>
        <span className="no-shrink">
          <SegmentedControl label={tr("Minimum length")} value={String(minHours)} onChange={(v) => setMinHours(Number(v))}>
            {[1, 2, 3, 4].map((h) => <SegmentedControlItem key={h} value={String(h)} label={`${h} h`} />)}
          </SegmentedControl>
        </span>
      </HStack>

      <VStack gap={3} as="section" aria-labelledby="conf-h">
        <SectionHeader id="conf-h" title={tr("Everyone’s free")} action={confirmed.length ? <Badge variant="success" label={String(confirmed.length)} /> : undefined} />
        {allWindows.length > 1 && picked.length === 0 && (
          <Text type="supporting" color="secondary">{tr("Tap Plan to put one in the calendar, or tick two or more to let everyone vote.")}</Text>
        )}
        {sleeps.length > 0 && (
          <Text type="supporting" color="secondary" data-testid="sleep-note">{tr("Sleep after a night shift is left out, so it is never offered as time together.")}</Text>
        )}
        {!SIMPLIFY && pro && bestKey && (
          <Text type="supporting" color="secondary">{tr("Golden hour: when everyone is rested and it is not too late.")}</Text>
        )}
        {confirmed.length === 0 ? (
          <Card variant="muted"><EmptyState isCompact title={tr("No {hours} h overlap yet", { hours: minHours })} description={hasUnknown ? tr("Fill in the question-mark squares above. Unknown never counts as free.") : tr("Nobody is free at the same time on these days. Try a shorter length or the next week.")} /></Card>
        ) : (
          <VStack gap={2}>{confirmed.map(windowCard)}</VStack>
        )}
        {/* With Simplify on, the what-if is on the best bet; with no best bet yet it stays here so Pro never loses it. */}
        {pro && space.members.length >= 2 && (!SIMPLIFY || !bestKey) && (
          <span><Button variant="secondary" size="md" label={tr("What if…?")} onClick={() => setWhatIf(true)} /></span>
        )}
      </VStack>

      {possible.length > 0 && (
        <VStack gap={3} as="section" aria-labelledby="poss-h">
          <SectionHeader id="poss-h" title={tr("Possible, not confirmed")} />
          <VStack gap={2}>{possible.map(windowCard)}</VStack>
        </VStack>
      )}

      {space.members.length >= 2 && (
        <VStack gap={3} as="section" aria-labelledby="tl-h">
          <SectionHeader id="tl-h" title={tr("Day by day")} />
          <Card padding={3}>
            <DayTimeline
              s={s}
              space={space}
              days={days.filter((d) => d >= todayISO())}
              who={who}
              onPlan={(title, start, end) => { setPlanTitle(title); setPlanning({ start, end, kind: "confirmed", unknownParticipants: [] }); }}
            />
          </Card>
        </VStack>
      )}

      {picked.length > 0 && (
        <div className="floating">
          <Button
            variant="primary"
            size="lg"
            width="100%"
            elevation="high"
            isDisabled={picked.length < 2}
            label={picked.length < 2 ? tr("Pick one more time for a poll") : trn(picked.length, "Create a poll with {n} time", "Create a poll with {n} times")}
            onClick={() => setPolling(true)}
          />
        </div>
      )}

      <BottomSheet isOpen={!!editing} onOpenChange={(o) => !o && setEditing(null)} label={tr("Free or busy")} height="hug" padding={4}>
        {editing && (
          <VStack gap={4}>
            <VStack gap={0.5}>
              <Heading level={2}>{who(editing.memberId)}</Heading>
              <Text color="secondary">{fmtDateLong(editing.date)}</Text>
            </VStack>
            {editing.memberId !== ME && (
              <Button variant="secondary" size="md" label={tr("Paint {who}’s days", { who: who(editing.memberId) })} icon={<Icon icon={glyph("pencil")} />} href={`/app/paint?space=${space.id}&member=${encodeURIComponent(editing.memberId)}`} />
            )}
            <AvailabilityEditor key={`${editing.memberId}-${editing.date}`} s={s} spaceId={space.id} memberId={editing.memberId} date={editing.date} />
            {editing.date < days[days.length - 1] && (
              <Button
                variant="ghost"
                size="md"
                label={tr("Copy this day to the rest of the week")}
                onClick={() => {
                  const list = copyDayForward(s.availability, space.id, editing.memberId, editing.date, days);
                  // Done with this person's week: close so the toast (and its Undo) isn't over the sheet.
                  if (list.length) setEditing(null);
                  const n = new Set(list.map((e) => isoFromMs(e.start))).size;
                  fill(list, trn(n, "Copied to {n} more day", "Copied to {n} more days"), tr("Nothing to copy: add a time to this day first, or the later days are already filled in."));
                }}
              />
            )}
            {/* Filling a week is 14 taps, not 14 open-and-close trips: step to the next square from here. */}
            <HStack gap={2}>
              {nextCell && (
                <Button variant="primary" size="lg" width="100%" label={nextCell.memberId === editing.memberId ? tr("Next day") : tr("Next: {who}", { who: who(nextCell.memberId) })} endContent={<Icon icon="chevronRight" />} onClick={() => setEditing(nextCell)} />
              )}
              <Button variant={nextCell ? "secondary" : "primary"} size="lg" width="100%" label={tr("Done")} onClick={() => setEditing(null)} />
            </HStack>
          </VStack>
        )}
      </BottomSheet>

      <BottomSheet isOpen={whatIfOpen} onOpenChange={openWhatIf} label={tr("What if?")} height="hug" padding={4}>
        {whatIfOpen && <WhatIf s={s} space={space} days={days} minHours={minHours} onDone={() => openWhatIf(false)} />}
      </BottomSheet>

      <BottomSheet isOpen={importing} onOpenChange={setImporting} label={tr("Import my calendar")} height="hug" padding={4}>
        {importing && (
          <ImportCalendar
            onDone={(text, markFree) => {
              const from = todayISO();
              const range = { start: dayBounds(from).rangeStart, end: dayBounds(addDays(from, IMPORT_DAYS - 1)).rangeEnd };
              const r = parseIcsBusy(text, range.start, range.end);
              const busy = busyEntries(s.availability, space.id, ME, r.busy);
              const free = markFree ? freeAround([...s.availability, ...busy], space.id, ME, Array.from({ length: IMPORT_DAYS }, (_, i) => addDays(from, i))) : [];
              setImporting(false);
              const skipped = [r.skippedAllDay && trn(r.skippedAllDay, "{n} all-day", "{n} all-day"), r.skippedFree && trn(r.skippedFree, "{n} marked free", "{n} marked free")].filter(Boolean).join(", ");
              fill(
                [...busy, ...free],
                skipped
                  ? trn(busy.length, "Added {n} busy time for the next 4 weeks (skipped {skipped}). Only “busy” was saved.", "Added {n} busy times for the next 4 weeks (skipped {skipped}). Only “busy” was saved.", { skipped })
                  : trn(busy.length, "Added {n} busy time for the next 4 weeks. Only “busy” was saved.", "Added {n} busy times for the next 4 weeks. Only “busy” was saved."),
                tr("No timed events in the next 4 weeks were found in that file."),
              );
            }}
          />
        )}
      </BottomSheet>

      <FormSheet isOpen={!!planning} onOpenChange={(o) => { if (!o) { setPlanning(null); setPlanTitle(""); } }} label={tr("Plan it")} height="hug" padding={4}>
        {planning && (
          <PlanForm
            key={`${planning.start}-${planTitle}`}
            w={planning}
            initialTitle={planTitle}
            onSubmit={(title, start, end) => {
              const id = actions.addEvent({ spaceId: space.id, title, start, end, allDay: false });
              countStep("plan_from_overlap");
              setPlanning(null);
              setPlanTitle("");
              celebrate();
              const dismiss = showToast({
                body: tr("“{title}” is in the calendar", { title }),
                endContent: (
                  <HStack gap={1}>
                    <Button label={tr("Undo")} variant="ghost" size="md" onClick={() => { actions.deleteEvent(id); dismiss(); }} />
                    <Button label={tr("View")} variant="ghost" size="md" onClick={() => { dismiss(); router.push(`/app/calendar?date=${isoFromMs(start)}`); }} />
                  </HStack>
                ),
              });
            }}
          />
        )}
      </FormSheet>

      <FormSheet isOpen={polling} onOpenChange={setPolling} label={tr("New date poll")} height="hug" padding={4}>
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            const opts = allWindows
              .filter((w) => picked.includes(keyOf(w)))
              .sort((a, b) => a.start - b.start)
              .map((w) => ({ label: `${fmtDayShort(w.start)} ${fmtTimeRange(w.start, w.end)}`, start: w.start, end: w.end }));
            const id = actions.addPoll(space.id, question.trim() || tr("When works for everyone?"), opts);
            setPolling(false);
            setPicked([]);
            const dismiss = showToast({
              body: tr("Poll created. Everyone can vote now."),
              endContent: (
                <HStack gap={1}>
                  <Button label={tr("Undo")} variant="ghost" size="md" onClick={() => { actions.deletePoll(id); dismiss(); }} />
                  <Button label={tr("View")} variant="ghost" size="md" onClick={() => { dismiss(); router.push(`/app/space?id=${space.id}&tab=polls`); }} />
                </HStack>
              ),
            });
          }}
        >
          <VStack gap={4}>
            <Heading level={2}>{tr("New date poll")}</Heading>
            <TextInput label={tr("Question")} value={question} onChange={setQuestion} />
            <Text type="supporting" color="secondary">{trn(picked.length, "{n} time from Find time. The winner goes straight into the calendar.", "{n} times from Find time. The winner goes straight into the calendar.")}</Text>
            <Button type="submit" variant="primary" size="lg" width="100%" label={tr("Add poll")} />
          </VStack>
        </form>
      </FormSheet>
    </VStack>
  );
}

/** Adds filled-in times in one change and offers Undo (WCW-041). */
function fillWithUndo(showToast: ReturnType<typeof useToast>, list: NewEntry[], body: string, empty: string) {
  const ids = actions.addAvailabilityMany(list);
  if (ids.length === 0) {
    showToast({ body: empty });
    return;
  }
  const dismiss = showToast({ body, endContent: <Button label={tr("Undo")} variant="ghost" size="md" onClick={() => { actions.deleteAvailabilityMany(ids); dismiss(); }} /> });
}

/**
 * Pick an .ics file exported from Apple, Google or Outlook calendar. It is read on this
 * device; only busy start and end times are kept, never what the events are (WCW-041).
 */
function ImportCalendar({ onDone }: { onDone: (text: string, markFree: boolean) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [markFree, setMarkFree] = useState(true);
  const [err, setErr] = useState("");
  const read = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_ICS_BYTES) return setErr(tr("That file is over 5 MB. Export a shorter date range and try again."));
    try {
      onDone(await file.text(), markFree);
    } catch (x) {
      // IcsImportError has one message (domain/icsImport.ts), said here in the app language.
      setErr(x instanceof IcsImportError ? tr("This isn’t a calendar file. Export an .ics file from your calendar app and try again.") : tr("Couldn’t read that file. Export an .ics file from your calendar app and try again."));
    }
  };
  return (
    <VStack gap={4}>
      <VStack gap={0.5}>
        <Heading level={2}>{tr("Import my calendar")}</Heading>
        <Text color="secondary">{tr("Pick an .ics file from Apple, Google or Outlook calendar. It’s read on this phone: only when you’re busy is saved for the next 4 weeks, never what the events are.")}</Text>
      </VStack>
      <CheckboxInput label={tr("Count the rest of 08:00–22:00 as free")} description={tr("Skips days where you already said when you’re free.")} value={markFree} onChange={setMarkFree} />
      <input ref={input} type="file" accept=".ics,text/calendar" hidden data-testid="ics-file" onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ""; }} />
      {err && <div role="alert"><Banner status="error" title={err} /></div>}
      <Button variant="primary" size="lg" width="100%" label={tr("Choose calendar file")} onClick={() => input.current?.click()} />
      <Text type="supporting" color="secondary">{tr("Google: Settings → Import & export → Export. Apple: Calendar on a Mac → File → Export. Outlook: Save calendar.")}</Text>
    </VStack>
  );
}

function PlanForm({ w, initialTitle = "", onSubmit }: { w: CandidateWindow; initialTitle?: string; onSubmit: (title: string, start: number, end: number) => void }) {
  const [title, setTitle] = useState(initialTitle);
  const [from, setFrom] = useState(hhmmFromMs(w.start));
  const [to, setTo] = useState(hhmmFromMs(Math.min(w.end, w.start + 2 * 3_600_000)));
  const iso = isoFromMs(w.start);
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const { start, end } = intervalFrom(iso, from, to);
        onSubmit(title.trim() || tr("Time together"), start, end);
      }}
    >
      <VStack gap={4}>
        <VStack gap={0.5}>
          <Heading level={2}>{tr("Plan it")}</Heading>
          <Text color="secondary" hasTabularNumbers>{tr("{day} · free {time}", { day: fmtDayShort(w.start), time: fmtTimeRange(w.start, w.end) })}</Text>
        </VStack>
        <TextInput label={tr("What’s the plan?")} value={title} onChange={setTitle} placeholder={tr("Dinner, walk, movie night…")} hasAutoFocus />
        <HStack gap={3}>
          <TimeInput label={tr("From")} value={asTime(from)} onChange={(v) => v && setFrom(v)} width="100%" hourFormat="24h" />
          <TimeInput label={tr("To")} value={asTime(to)} onChange={(v) => v && setTo(v)} width="100%" hourFormat="24h" />
        </HStack>
        <Button type="submit" variant="primary" size="lg" width="100%" label={tr("Add to calendar")} />
      </VStack>
    </form>
  );
}

const presets = [
  { label: msg("Free all day"), from: "08:00", to: "22:00", status: "free" as const },
  { label: msg("Free evening"), from: "17:00", to: "22:00", status: "free" as const },
  { label: msg("Day shift"), from: "07:00", to: "19:00", status: "busy" as const },
  { label: msg("Night shift"), from: "19:00", to: "07:00", status: "busy" as const },
];

function AvailabilityEditor({ s, spaceId, memberId, date }: { s: State; spaceId: string; memberId: string; date: string }) {
  const [from, setFrom] = useState("09:00");
  const [to, setTo] = useState("17:00");
  const [status, setStatus] = useState<"free" | "busy">("free");
  const [err, setErr] = useState("");
  const { rangeStart, rangeEnd } = dayBounds(date);
  const entries = s.availability
    .filter((a) => a.spaceId === spaceId && a.memberId === memberId && a.end > rangeStart && a.start < rangeEnd)
    .sort((a, b) => a.start - b.start);
  const add = (f: string, t: string, st: "free" | "busy") => {
    try {
      actions.addAvailability({ spaceId, memberId, status: st, ...intervalFrom(date, f, t) });
      setErr("");
    } catch (x) {
      setErr(x instanceof ActionError ? x.message : tr("Couldn’t add that time."));
    }
  };

  return (
    <VStack gap={4}>
      <Grid columns={2} gap={2}>
        {presets.map((p) => (
          <button key={p.label} type="button" className={`preset-tile is-${p.status}`} onClick={() => add(p.from, p.to, p.status)}>
            <strong>{tr(p.label)}</strong>
            <span>{fmtTime(atLocal(date, p.from))}–{fmtTime(atLocal(date, p.to))}</span>
          </button>
        ))}
      </Grid>
      <VStack gap={2}>
        <SegmentedControl label={tr("Status")} value={status} onChange={(v) => setStatus(v as "free" | "busy")} layout="fill">
          <SegmentedControlItem value="free" label={tr("Free")} />
          <SegmentedControlItem value="busy" label={tr("Busy")} />
        </SegmentedControl>
        <HStack gap={2} vAlign="end">
          <TimeInput label={tr("From")} value={asTime(from)} onChange={(v) => v && setFrom(v)} width="100%" hourFormat="24h" />
          <TimeInput label={tr("To")} value={asTime(to)} onChange={(v) => v && setTo(v)} width="100%" hourFormat="24h" />
          <span className="no-shrink"><Button variant="primary" label={tr("Add")} onClick={() => add(from, to, status)} /></span>
        </HStack>
        {err && <div role="alert"><Banner status="error" title={err} /></div>}
        <Text type="supporting" color="secondary">{tr("An end before the start runs past midnight. Only “free” or “busy” is shared, never what you’re doing.")}</Text>
      </VStack>
      {entries.length > 0 ? (
        <Card padding={0}>
          <List hasDividers density="compact">
            {entries.map((a) => (
              <ListItem
                key={a.id}
                startContent={<Badge variant={a.status === "free" ? "success" : "warning"} label={a.status === "free" ? tr("Free") : tr("Busy")} />}
                label={<Text hasTabularNumbers>{fmtTime(a.start)}–{fmtTime(a.end)}</Text>}
                endContent={<IconButton label={tr("Remove")} variant="ghost" size="lg" icon={<Icon icon={glyph("x")} />} onClick={() => actions.deleteAvailability(a.id)} />}
              />
            ))}
          </List>
        </Card>
      ) : (
        <Text color="secondary">{tr("Nothing shared for this day yet, so it counts as unknown.")}</Text>
      )}
    </VStack>
  );
}

/** Who hasn't said anything for a window: "· you haven't marked these hours", "· no times yet from Jamie or you". */
function unknownNote(ids: string[], name: (id: string) => string): string {
  if (!ids.length) return "";
  if (ids.length === 1 && ids[0] === ME) return ` · ${tr("you haven’t marked these hours")}`;
  const names = [...ids.filter((id) => id !== ME).map(name), ...(ids.includes(ME) ? [trc("person", "you")] : [])];
  const who = typeof Intl.ListFormat === "function" ? new Intl.ListFormat(formatLocale(), { type: "disjunction" }).format(names) : names.join(", ");
  return ` · ${tr("no times yet from {who}", { who })}`;
}
