"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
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
import { addDays, atLocal, dayBounds, fmtDateLong, fmtDayShort, fmtTimeShort, fmtHours, fmtRange, fmtTime, fmtWeekdayNarrow, hhmmFromMs, intervalFrom, isoFromMs, todayISO, weekDays } from "@/lib/dates";
import { memberDay, weekPlan } from "@/lib/plan";
import { ActionError, actions, memberName, useAppState, ME, type State } from "@/lib/store";
import { celebrate } from "@/lib/celebrate";
import { busyEntries, copyDayForward, freeAround, repeatLastWeek, type NewEntry } from "@/lib/fill";
import { usePrefs } from "@/lib/prefs";
import { IcsImportError, parseIcsBusy } from "@/lib/domain/icsImport";
import { DayTimeline } from "@/components/app/DayTimeline";

/** How far ahead a calendar import reads (WCW-041). */
const IMPORT_DAYS = 28;
const MAX_ICS_BYTES = 5_000_000;

type CellState = "confirmed" | "free" | "busy" | "mixed" | "unknown";
const cellLabel: Record<CellState, string> = { confirmed: "everyone free", free: "free", busy: "busy", mixed: "partly free", unknown: "unknown" };

/**
 * Find time: one grid (people × next 7 days), tap a square to say free or busy,
 * and the overlap appears below as windows you can plan or put to a vote.
 * Unknown never counts as free.
 */
export default function FindTimePage() {
  const s = useAppState()!;
  const router = useRouter();
  const showToast = useToast();
  const shared = s.spaces.filter((x) => x.kind !== "personal");
  const initial = shared.find((x) => x.id === s.activeSpaceId) ?? shared.find((x) => x.members.length > 1) ?? shared[0];
  const [spaceId, setSpaceId] = useState(initial?.id ?? "");
  const [week, setWeek] = useState(todayISO()); // rolling: next 7 days from today
  const [minHours, setMinHours] = useState(2);
  const [editing, setEditing] = useState<{ memberId: string; date: string } | null>(null);
  const [planning, setPlanning] = useState<CandidateWindow | null>(null);
  const [planTitle, setPlanTitle] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [polling, setPolling] = useState(false);
  const [question, setQuestion] = useState("When works for everyone?");
  const [importing, setImporting] = useState(false);

  const prefs = usePrefs();
  const space = shared.find((x) => x.id === spaceId);
  const plan = space ? weekPlan(s, space, week, minHours) : [];

  if (!space) {
    return (
      <VStack gap={5}>
        <PageHeader title="Find time" />
        <Card variant="purple">
          <EmptyState title="You need a shared space first" description="Find time compares when people in a space are free." actions={<HStack gap={2} wrap="wrap"><Button variant="primary" label="Create a space" href="/app/spaces" /><Button variant="secondary" label="Send a Free Together link" href="/t" /></HStack>} />
        </Card>
      </VStack>
    );
  }

  const confirmed = plan.flatMap((d) => d.windows.filter((w) => w.kind === "confirmed"));
  const possible = plan.flatMap((d) => d.windows.filter((w) => w.kind === "possible"));
  const days = weekDays(week);
  const keyOf = (w: CandidateWindow) => `${w.kind}-${w.start}`;
  // Set, never flip: a card may report the same change more than once.
  const setPick = (k: string, on: boolean) => setPicked((p) => (on ? (p.includes(k) ? p : [...p, k]) : p.filter((x) => x !== k)));
  const allWindows = [...confirmed, ...possible];
  const who = (id: string) => (id === ME ? "You" : memberName(s, id));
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
  const windowCard = (w: CandidateWindow) => (
    <Card key={keyOf(w)} variant={w.kind === "confirmed" ? "green" : "default"} padding={3}>
      <HStack justify="between" vAlign="center" gap={2}>
        <CheckboxInput
          label={`${fmtDayShort(w.start)} · ${fmtTimeShort(w.start)}–${fmtTimeShort(w.end)}`}
          description={`${fmtHours(w.end - w.start)}${unknownNote(w.unknownParticipants, (id) => memberName(s, id))}`}
          value={picked.includes(keyOf(w))}
          onChange={(on) => setPick(keyOf(w), on)}
        />
        <span className="no-shrink"><Button variant={w.kind === "confirmed" ? "primary" : "secondary"} size="md" label="Plan" onClick={() => setPlanning(w)} /></span>
      </HStack>
    </Card>
  );

  return (
    <VStack gap={5}>
      <PageHeader title="Find time" subtitle="Tap a square to say when someone is free or busy." end={<span data-tour="free-together"><Button variant="secondary" size="sm" label="Send a link" href="/t" /></span>} />
      <Text type="supporting" color="secondary">Someone not in WeCanWhen yet? <a href="/t">Send them a Free Together link</a>: they tap their week in the browser, no app needed.</Text>

      {shared.length > 1 && (
        <HStack gap={2} className="scroll-row" role="group" aria-label="Space">
          {shared.map((sp) => (
            <ToggleButton key={sp.id} label={sp.name} isPressed={sp.id === spaceId} onPressedChange={() => { setSpaceId(sp.id); setPicked([]); }}>{sp.name}</ToggleButton>
          ))}
        </HStack>
      )}

      {/* Said "shifts" or "nights" at setup and nothing filled in yet: lead with painting the rota. */}
      {(prefs.work === "shifts" || prefs.work === "nights") && !s.availability.some((a) => a.memberId === ME && a.end > dayBounds(week).rangeStart) && (
        <Card variant="muted" padding={3}>
          <HStack justify="between" vAlign="center" gap={3}>
            <VStack gap={0.5}>
              <Text weight="semibold">Working {prefs.work === "nights" ? "nights" : "shifts"}?</Text>
              <Text type="supporting" color="secondary">Paint your rota on a month in a few taps. Only free or busy is shared.</Text>
            </VStack>
            <span className="no-shrink"><Button variant="primary" size="md" label="Paint my days" href={`/app/paint?space=${space.id}`} /></span>
          </HStack>
        </Card>
      )}

      <Card padding={3}>
        <VStack gap={3} aria-label="Week availability">
          <HStack justify="between" vAlign="center">
            <IconButton size="lg" label="Previous week" variant="ghost" icon={<Icon icon="chevronLeft" />} isDisabled={week <= todayISO()} onClick={() => { setWeek(addDays(week, -7)); setPicked([]); }} />
            <Text weight="semibold" hasTabularNumbers>{week === todayISO() ? "Next 7 days" : fmtRange(days[0], days[6])}</Text>
            <IconButton size="lg" label="Next week" variant="ghost" icon={<Icon icon="chevronRight" />} onClick={() => { setWeek(addDays(week, 7)); setPicked([]); }} />
          </HStack>
          {space.members.length < 2 ? (
            <EmptyState isCompact title="Add one more person" description={`Find time compares at least two people in ${space.name}.`} actions={<Button variant="secondary" label="Add people" href={`/app/space?id=${space.id}&tab=people`} />} />
          ) : (
            <div className="avail" role="table" aria-label={`${space.name} availability`}>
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
                      <button key={d} type="button" role="cell" className={`avail-cell is-${st}`} aria-label={`${who(m.id)}, ${fmtDateLong(d)}: ${cellLabel[st]}. Edit`} onClick={() => setEditing({ memberId: m.id, date: d })}>
                        {st === "confirmed" ? <Icon icon={glyph("check")} size="sm" /> : st === "unknown" ? "?" : null}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
          <HStack gap={3} wrap="wrap" aria-hidden className="avail-legend">
            <span><i className="is-confirmed" />everyone free</span>
            <span><i className="is-free" />free</span>
            <span><i className="is-busy" />busy</span>
            <span><i className="is-unknown" />unknown</span>
          </HStack>
          {space.members.length >= 2 && (
            <HStack gap={2} wrap="wrap" role="group" aria-label="Fill in faster">
              <Button
                variant="secondary"
                size="sm"
                label="Repeat last week"
                onClick={() => {
                  const list = repeatLastWeek(s.availability, space.id, space.members.map((m) => m.id), days);
                  const people = new Set(list.map((e) => e.memberId)).size;
                  fill(list, `Copied last week into ${new Set(list.map((e) => `${e.memberId}-${isoFromMs(e.start)}`)).size} empty days${people > 1 ? ` for ${people} people` : ""}`, "Nothing to repeat: last week is empty, or these days are already filled in.");
                }}
              />
              {space.members.some((m) => m.id === ME) && (
                <Button variant="secondary" size="sm" label="Import my calendar" onClick={() => setImporting(true)} />
              )}
              <Button variant="primary" size="sm" label="Paint my days" href={`/app/paint?space=${space.id}`} />
            </HStack>
          )}
        </VStack>
      </Card>

      <HStack gap={3} vAlign="center" justify="between">
        <Text type="label">At least</Text>
        <SegmentedControl label="Minimum length" value={String(minHours)} onChange={(v) => setMinHours(Number(v))}>
          {[1, 2, 3, 4].map((h) => <SegmentedControlItem key={h} value={String(h)} label={`${h} h`} />)}
        </SegmentedControl>
      </HStack>

      <VStack gap={3} as="section" aria-labelledby="conf-h">
        <SectionHeader id="conf-h" title="Everyone’s free" action={confirmed.length ? <Badge variant="success" label={String(confirmed.length)} /> : undefined} />
        {allWindows.length > 1 && picked.length === 0 && (
          <Text type="supporting" color="secondary">Tap Plan to put one in the calendar, or tick two or more to let everyone vote.</Text>
        )}
        {confirmed.length === 0 ? (
          <Card variant="muted"><EmptyState isCompact title={`No ${minHours} h overlap yet`} description="Fill in the question-mark squares above. Unknown never counts as free." /></Card>
        ) : (
          <VStack gap={2}>{confirmed.map(windowCard)}</VStack>
        )}
      </VStack>

      {possible.length > 0 && (
        <VStack gap={3} as="section" aria-labelledby="poss-h">
          <SectionHeader id="poss-h" title="Possible, not confirmed" />
          <VStack gap={2}>{possible.map(windowCard)}</VStack>
        </VStack>
      )}

      {space.members.length >= 2 && (
        <VStack gap={3} as="section" aria-labelledby="tl-h">
          <SectionHeader id="tl-h" title="Day by day" />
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
            label={picked.length < 2 ? "Pick one more time for a poll" : `Create a poll with ${picked.length} times`}
            onClick={() => setPolling(true)}
          />
        </div>
      )}

      <BottomSheet isOpen={!!editing} onOpenChange={(o) => !o && setEditing(null)} label="Free or busy" height="hug" padding={4}>
        {editing && (
          <VStack gap={4}>
            <VStack gap={0.5}>
              <Heading level={2}>{who(editing.memberId)}</Heading>
              <Text color="secondary">{fmtDateLong(editing.date)}</Text>
            </VStack>
            {editing.memberId !== ME && (
              <Button variant="secondary" size="md" label={`Paint ${who(editing.memberId)}’s days`} icon={<Icon icon={glyph("pencil")} />} href={`/app/paint?space=${space.id}&member=${encodeURIComponent(editing.memberId)}`} />
            )}
            <AvailabilityEditor key={`${editing.memberId}-${editing.date}`} s={s} spaceId={space.id} memberId={editing.memberId} date={editing.date} />
            {editing.date < days[days.length - 1] && (
              <Button
                variant="ghost"
                size="md"
                label="Copy this day to the rest of the week"
                onClick={() => {
                  const list = copyDayForward(s.availability, space.id, editing.memberId, editing.date, days);
                  // Done with this person's week: close so the toast (and its Undo) isn't over the sheet.
                  if (list.length) setEditing(null);
                  fill(list, `Copied to ${new Set(list.map((e) => isoFromMs(e.start))).size} more days`, "Nothing to copy: add a time to this day first, or the later days are already filled in.");
                }}
              />
            )}
            {/* Filling a week is 14 taps, not 14 open-and-close trips: step to the next square from here. */}
            <HStack gap={2}>
              {nextCell && (
                <Button variant="primary" size="lg" width="100%" label={nextCell.memberId === editing.memberId ? "Next day" : `Next: ${who(nextCell.memberId)}`} endContent={<Icon icon="chevronRight" />} onClick={() => setEditing(nextCell)} />
              )}
              <Button variant={nextCell ? "secondary" : "primary"} size="lg" width="100%" label="Done" onClick={() => setEditing(null)} />
            </HStack>
          </VStack>
        )}
      </BottomSheet>

      <BottomSheet isOpen={importing} onOpenChange={setImporting} label="Import my calendar" height="hug" padding={4}>
        {importing && (
          <ImportCalendar
            onDone={(text, markFree) => {
              const from = todayISO();
              const range = { start: dayBounds(from).rangeStart, end: dayBounds(addDays(from, IMPORT_DAYS - 1)).rangeEnd };
              const r = parseIcsBusy(text, range.start, range.end);
              const busy = busyEntries(s.availability, space.id, ME, r.busy);
              const free = markFree ? freeAround([...s.availability, ...busy], space.id, ME, Array.from({ length: IMPORT_DAYS }, (_, i) => addDays(from, i))) : [];
              setImporting(false);
              const skipped = [r.skippedAllDay && `${r.skippedAllDay} all-day`, r.skippedFree && `${r.skippedFree} marked free`].filter(Boolean).join(", ");
              fill(
                [...busy, ...free],
                `Added ${busy.length} busy time${busy.length === 1 ? "" : "s"} for the next 4 weeks${skipped ? ` (skipped ${skipped})` : ""}. Only “busy” was saved.`,
                "No timed events in the next 4 weeks were found in that file.",
              );
            }}
          />
        )}
      </BottomSheet>

      <FormSheet isOpen={!!planning} onOpenChange={(o) => { if (!o) { setPlanning(null); setPlanTitle(""); } }} label="Plan it" height="hug" padding={4}>
        {planning && (
          <PlanForm
            key={`${planning.start}-${planTitle}`}
            w={planning}
            initialTitle={planTitle}
            onSubmit={(title, start, end) => {
              const id = actions.addEvent({ spaceId: space.id, title, start, end, allDay: false });
              setPlanning(null);
              setPlanTitle("");
              celebrate();
              const dismiss = showToast({
                body: `“${title}” is in the calendar`,
                endContent: (
                  <HStack gap={1}>
                    <Button label="Undo" variant="ghost" size="md" onClick={() => { actions.deleteEvent(id); dismiss(); }} />
                    <Button label="View" variant="ghost" size="md" onClick={() => { dismiss(); router.push(`/app/calendar?date=${isoFromMs(start)}`); }} />
                  </HStack>
                ),
              });
            }}
          />
        )}
      </FormSheet>

      <FormSheet isOpen={polling} onOpenChange={setPolling} label="New date poll" height="hug" padding={4}>
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            const opts = allWindows
              .filter((w) => picked.includes(keyOf(w)))
              .sort((a, b) => a.start - b.start)
              .map((w) => ({ label: `${fmtDayShort(w.start)} ${fmtTime(w.start)}–${fmtTime(w.end)}`, start: w.start, end: w.end }));
            const id = actions.addPoll(space.id, question.trim() || "When works for everyone?", opts);
            setPolling(false);
            setPicked([]);
            const dismiss = showToast({
              body: "Poll created. Everyone can vote now.",
              endContent: (
                <HStack gap={1}>
                  <Button label="Undo" variant="ghost" size="md" onClick={() => { actions.deletePoll(id); dismiss(); }} />
                  <Button label="View" variant="ghost" size="md" onClick={() => { dismiss(); router.push(`/app/space?id=${space.id}&tab=polls`); }} />
                </HStack>
              ),
            });
          }}
        >
          <VStack gap={4}>
            <Heading level={2}>New date poll</Heading>
            <TextInput label="Question" value={question} onChange={setQuestion} />
            <Text type="supporting" color="secondary">{picked.length} times from Find time. The winner goes straight into the calendar.</Text>
            <Button type="submit" variant="primary" size="lg" width="100%" label="Add poll" />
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
  const dismiss = showToast({ body, endContent: <Button label="Undo" variant="ghost" size="md" onClick={() => { actions.deleteAvailabilityMany(ids); dismiss(); }} /> });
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
    if (file.size > MAX_ICS_BYTES) return setErr("That file is over 5 MB. Export a shorter date range and try again.");
    try {
      onDone(await file.text(), markFree);
    } catch (x) {
      setErr(x instanceof IcsImportError ? x.message : "Couldn’t read that file. Export an .ics file from your calendar app and try again.");
    }
  };
  return (
    <VStack gap={4}>
      <VStack gap={0.5}>
        <Heading level={2}>Import my calendar</Heading>
        <Text color="secondary">Pick an .ics file from Apple, Google or Outlook calendar. It’s read on this phone: only when you’re busy is saved for the next 4 weeks, never what the events are.</Text>
      </VStack>
      <CheckboxInput label="Count the rest of 08:00–22:00 as free" description="Skips days where you already said when you’re free." value={markFree} onChange={setMarkFree} />
      <input ref={input} type="file" accept=".ics,text/calendar" hidden data-testid="ics-file" onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ""; }} />
      {err && <div role="alert"><Banner status="error" title={err} /></div>}
      <Button variant="primary" size="lg" width="100%" label="Choose calendar file" onClick={() => input.current?.click()} />
      <Text type="supporting" color="secondary">Google: Settings → Import &amp; export → Export. Apple: Calendar on a Mac → File → Export. Outlook: Save calendar.</Text>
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
        onSubmit(title.trim() || "Time together", start, end);
      }}
    >
      <VStack gap={4}>
        <VStack gap={0.5}>
          <Heading level={2}>Plan it</Heading>
          <Text color="secondary" hasTabularNumbers>{fmtDayShort(w.start)} · free {fmtTime(w.start)}–{fmtTime(w.end)}</Text>
        </VStack>
        <TextInput label="What’s the plan?" value={title} onChange={setTitle} placeholder="Dinner, walk, movie night…" hasAutoFocus />
        <HStack gap={3}>
          <TimeInput label="From" value={asTime(from)} onChange={(v) => v && setFrom(v)} width="100%" hourFormat="24h" />
          <TimeInput label="To" value={asTime(to)} onChange={(v) => v && setTo(v)} width="100%" hourFormat="24h" />
        </HStack>
        <Button type="submit" variant="primary" size="lg" width="100%" label="Add to calendar" />
      </VStack>
    </form>
  );
}

const presets = [
  { label: "Free all day", from: "08:00", to: "22:00", status: "free" as const },
  { label: "Free evening", from: "17:00", to: "22:00", status: "free" as const },
  { label: "Day shift", from: "07:00", to: "19:00", status: "busy" as const },
  { label: "Night shift", from: "19:00", to: "07:00", status: "busy" as const },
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
      setErr(x instanceof ActionError ? x.message : "Couldn’t add that time.");
    }
  };

  return (
    <VStack gap={4}>
      <Grid columns={2} gap={2}>
        {presets.map((p) => (
          <button key={p.label} type="button" className={`preset-tile is-${p.status}`} onClick={() => add(p.from, p.to, p.status)}>
            <strong>{p.label}</strong>
            <span>{fmtTime(atLocal(date, p.from))}–{fmtTime(atLocal(date, p.to))}</span>
          </button>
        ))}
      </Grid>
      <VStack gap={2}>
        <SegmentedControl label="Status" value={status} onChange={(v) => setStatus(v as "free" | "busy")} layout="fill">
          <SegmentedControlItem value="free" label="Free" />
          <SegmentedControlItem value="busy" label="Busy" />
        </SegmentedControl>
        <HStack gap={2} vAlign="end">
          <TimeInput label="From" value={asTime(from)} onChange={(v) => v && setFrom(v)} width="100%" hourFormat="24h" />
          <TimeInput label="To" value={asTime(to)} onChange={(v) => v && setTo(v)} width="100%" hourFormat="24h" />
          <span className="no-shrink"><Button variant="primary" label="Add" onClick={() => add(from, to, status)} /></span>
        </HStack>
        {err && <div role="alert"><Banner status="error" title={err} /></div>}
        <Text type="supporting" color="secondary">An end before the start runs past midnight. Only “free” or “busy” is shared, never what you’re doing.</Text>
      </VStack>
      {entries.length > 0 ? (
        <Card padding={0}>
          <List hasDividers density="compact">
            {entries.map((a) => (
              <ListItem
                key={a.id}
                startContent={<Badge variant={a.status === "free" ? "success" : "warning"} label={a.status === "free" ? "Free" : "Busy"} />}
                label={<Text hasTabularNumbers>{fmtTime(a.start)}–{fmtTime(a.end)}</Text>}
                endContent={<IconButton label="Remove" variant="ghost" size="lg" icon={<Icon icon={glyph("x")} />} onClick={() => actions.deleteAvailability(a.id)} />}
              />
            ))}
          </List>
        </Card>
      ) : (
        <Text color="secondary">Nothing shared for this day yet, so it counts as unknown.</Text>
      )}
    </VStack>
  );
}

/** Who hasn't said anything for a window: "· you haven't marked this day", "· no times yet from Jamie or you". */
function unknownNote(ids: string[], name: (id: string) => string): string {
  if (!ids.length) return "";
  if (ids.length === 1 && ids[0] === ME) return " · you haven’t marked this day";
  const names = [...ids.filter((id) => id !== ME).map(name), ...(ids.includes(ME) ? ["you"] : [])];
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}` : names[0];
  return ` · no times yet from ${list}`;
}
