"use client";
import "./paint.css";
import { Suspense, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Banner } from "@astryxdesign/core/Banner";
import { FormSheet } from "@/components/ui/FormSheet";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { Skeleton } from "@astryxdesign/core/Skeleton";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { TimeInput } from "@astryxdesign/core/TimeInput";
import { ToggleButton } from "@astryxdesign/core/ToggleButton";
import { DateInput } from "@astryxdesign/core/DateInput";
import { NumberInput } from "@astryxdesign/core/NumberInput";
import { ShiftPattern } from "@/components/app/ShiftPattern";
import { asDate } from "@/components/ui/dateTypes";
import { rotationById } from "@/lib/domain/rotation";
import { rotationEntries } from "@/lib/fill";
import { VStack } from "@astryxdesign/core/VStack";
import { asTime } from "@/components/ui/dateTypes";
import { glyph } from "@/components/ui/glyph";
import { PageHeader, SectionHeader } from "@/components/ui/kit";
import { TimelineCard } from "@/components/today/Timeline";
import "@/components/today/today.css";
import { addDays, atLocal, fmtDateLong, fmtTime, fmtTimeShort, parseISODate, todayISO } from "@/lib/dates";
import { addMonths, repeatPattern, MAX_STAMP_NAME, MAX_STAMPS, monthGrid, overnight, paintDay, STAMP_HUES, stampOn, type Stamp, type StampHue, type Target } from "@/lib/paint";
import { haptic, usePrefs, weekStartDay } from "@/lib/prefs";
import { moment } from "@/lib/moments";
import { deleteStamp, saveStamp, useStamps } from "@/lib/stamps";
import { actions, getState, memberName, ME, uid, useAppState, type AvailabilityEntry, type State } from "@/lib/store";

export default function PaintPage() {
  return (
    <Suspense fallback={<Skeleton height={420} />}>
      <PaintRouter />
    </Suspense>
  );
}

function PaintRouter() {
  const q = useSearchParams();
  return <PaintInner spaceId={q.get("space")} memberId={q.get("member")} />;
}

/** Who a stroke paints for: you in every space you're in, or one person in one space. */
function targetsFor(s: State, spaceId: string | null, memberId: string | null): Target[] {
  if (memberId && memberId !== ME && spaceId) {
    const sp = s.spaces.find((x) => x.id === spaceId);
    return sp?.members.some((m) => m.id === memberId) ? [{ spaceId, memberId }] : [];
  }
  const mine = s.spaces.filter((x) => x.members.some((m) => m.id === ME));
  // The space someone came from comes first: its days are the ones shown.
  mine.sort((a, b) => (a.id === spaceId ? -1 : b.id === spaceId ? 1 : 0));
  return mine.map((x) => ({ spaceId: x.id, memberId: ME }));
}

type Tool = { kind: "stamp"; id: string } | { kind: "erase" };
interface Stroke { removed: AvailabilityEntry[]; added: string[]; days: number }

const monthTitle = (month: string) => new Intl.DateTimeFormat(typeof navigator !== "undefined" ? navigator.language : "en-GB", { month: "long", year: "numeric" }).format(parseISODate(`${month}-01`));
const timeRange = (st: Stamp) => `${fmtTime(atLocal("2026-01-05", st.from))}–${fmtTime(atLocal("2026-01-05", st.to))}`;
/** Short form for the buttons: "22–6" or "10 PM–6 AM", minutes only when they aren't :00. */
const shortTime = (hhmm: string) => fmtTimeShort(atLocal("2026-01-05", hhmm));
const shortRange = (st: Stamp) => `${shortTime(st.from)}–${shortTime(st.to)}`;

function PaintInner({ spaceId, memberId }: { spaceId: string | null; memberId: string | null }) {
  const s = useAppState()!;
  const prefs = usePrefs();
  const stamps = useStamps();
  const ws = weekStartDay(prefs);
  const today = todayISO();
  const [now] = useState(() => Date.now());
  const [month, setMonth] = useState(today.slice(0, 7));
  const [tool, setTool] = useState<Tool>({ kind: "stamp", id: stamps[0]?.id ?? "" });
  const [editing, setEditing] = useState<Stamp | null>(null);
  const [sheet, setSheet] = useState<"repeat" | "rota" | null>(null);
  const [undoStack, setUndoStack] = useState<Stroke[]>([]);
  const stroke = useRef<{ mode: "paint" | "erase"; seen: Set<string>; acc: Stroke } | null>(null);

  const targets = targetsFor(s, spaceId, memberId);
  const shownFor = targets[0];
  const forOther = !!memberId && memberId !== ME;
  const active = tool.kind === "stamp" ? stamps.find((x) => x.id === tool.id) ?? null : null;
  const grid = monthGrid(month, ws);
  const weekdays = Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(undefined, { weekday: "narrow" }).format(new Date(2026, 0, 4 + ((ws + i) % 7))));

  const showOn = (day: string) => (shownFor ? stampOn(s.availability, stamps, shownFor, day) : null);

  /** Paints or erases one day, keeping Undo's books straight inside a stroke. */
  const apply = (day: string) => {
    const st = stroke.current;
    if (!st || st.seen.has(day)) return;
    st.seen.add(day);
    const step = paintDay(getState().availability, targets, day, st.mode === "erase" ? null : active);
    if (!step) return;
    const removeIds = step.remove.map((a) => a.id);
    const added = actions.swapAvailability(removeIds, step.add);
    for (const a of step.remove) {
      // Taking away something this same stroke added: forget it rather than "restore" it later.
      const i = st.acc.added.indexOf(a.id);
      if (i >= 0) st.acc.added.splice(i, 1);
      else st.acc.removed.push(a);
    }
    st.acc.added.push(...added);
    st.acc.days++;
    haptic("tap");
  };

  const dayAt = (x: number, y: number) => (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>("[data-day]")?.dataset.day;

  const begin = (day: string) => {
    if (targets.length === 0) return;
    const here = showOn(day);
    // Tapping a day that already wears the chosen shift takes it off again; the drag then erases too.
    const mode = tool.kind === "erase" || (active && here !== "other" && here?.id === active.id) ? "erase" : "paint";
    if (mode === "paint" && !active) return;
    stroke.current = { mode, seen: new Set(), acc: { removed: [], added: [], days: 0 } };
    apply(day);
  };
  const end = () => {
    const st = stroke.current;
    stroke.current = null;
    if (st && st.acc.days > 0) setUndoStack((u) => [...u.slice(-29), st.acc]);
  };
  const undo = () => {
    const last = undoStack[undoStack.length - 1];
    if (!last) return;
    actions.swapAvailability(last.added, last.removed);
    setUndoStack((u) => u.slice(0, -1));
    haptic("tap");
  };

  /** One change from a sheet (repeat, rota) as a single Undo step. */
  const record = (removed: AvailabilityEntry[], add: Parameters<typeof actions.swapAvailability>[1]) => {
    const added = actions.swapAvailability(removed.map((a) => a.id), add);
    if (removed.length || added.length) {
      setUndoStack((u) => [...u.slice(-29), { removed, added, days: 1 }]);
      moment("shift"); // a stamp presses down (WCW-100)
    }
    return added.length + removed.length;
  };

  const pointer = {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      const day = dayAt(e.clientX, e.clientY);
      if (!day) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      begin(day);
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (!stroke.current) return;
      const day = dayAt(e.clientX, e.clientY);
      if (day) apply(day);
    },
    onPointerUp: end,
    onPointerCancel: end,
  };

  // Counts for the month under the calendar: a quick check that the rota came out right.
  const counts = new Map<string, number>();
  for (const d of grid) {
    const on = d ? showOn(d) : null;
    if (on && on !== "other") counts.set(on.id, (counts.get(on.id) ?? 0) + 1);
  }

  return (
    <VStack gap={4}>
      <PageHeader
        title="Paint your shifts"
        subtitle={forOther && shownFor ? `For ${memberName(s, memberId!)}. Pick a shift, then tap or drag across days.` : "Pick a shift, then tap or drag across days."}
        end={<Button variant="secondary" size="sm" label="Find time" href="/app/find-time" />}
      />

      {targets.length === 0 ? (
        <Banner status="warning" title="That person isn’t in this space any more." />
      ) : (
        <Card padding={3}>
          <VStack gap={2}>
            <HStack justify="between" vAlign="center">
              <IconButton size="lg" label="Previous month" variant="ghost" icon={<Icon icon="chevronLeft" />} onClick={() => setMonth(addMonths(month, -1))} />
              <Text weight="semibold">{monthTitle(month)}</Text>
              <IconButton size="lg" label="Next month" variant="ghost" icon={<Icon icon="chevronRight" />} onClick={() => setMonth(addMonths(month, 1))} />
            </HStack>
            <div className="paint-week" aria-hidden>{weekdays.map((w, i) => <span key={i}>{w}</span>)}</div>
            <div className="paint-grid" role="group" aria-label={`${monthTitle(month)}: tap or drag to paint`} {...pointer}>
              {grid.map((d, i) => {
                if (!d) return <span key={`b${i}`} />;
                const on = showOn(d);
                const st = on && on !== "other" ? on : null;
                return (
                  <button
                    key={d}
                    type="button"
                    data-day={d}
                    className={`paint-day${st ? ` hue-${st.hue} is-painted` : ""}${on === "other" ? " is-other" : ""}${d === today ? " is-today" : ""}${st && overnight(st) ? " is-night" : ""}`}
                    aria-label={`${fmtDateLong(d)}: ${st ? `${st.name}, ${timeRange(st)}` : on === "other" ? "times entered another way" : "nothing yet"}`}
                    // Keyboard and switch access: Enter or Space paints one day.
                    onClick={(e) => { if (e.detail === 0) { begin(d); end(); } }}
                  >
                    <span className="paint-num">{Number(d.slice(8))}</span>
                    {st && <span className="paint-name">{st.name}</span>}
                  </button>
                );
              })}
            </div>
            {counts.size > 0 && (
              <Text type="supporting" weight="semibold" hasTabularNumbers>
                {stamps.filter((x) => counts.has(x.id)).map((x) => `${counts.get(x.id)} × ${x.name}`).join(" · ")}
              </Text>
            )}
            <HStack gap={2} wrap="wrap">
              <Button variant="secondary" size="md" label="Repeat a rota" onClick={() => setSheet("repeat")} />
              <Button variant="ghost" size="md" label="Common rotas" onClick={() => setSheet("rota")} />
            </HStack>
            <Text type="supporting" color="secondary">
              {forOther ? "Only free or busy is shared, never the shift names." : "Shared as free or busy in all your spaces, never the shift names."} Tap the chosen shift again to edit it.
            </Text>
          </VStack>
        </Card>
      )}

      <div className="paint-dock">
        <div className="paint-tools" role="group" aria-label="Shift to paint">
          {stamps.map((st) => {
            const on = tool.kind === "stamp" && tool.id === st.id;
            return (
              <ToggleButton
                key={st.id}
                size="lg"
                label={`${st.name}, ${st.status === "free" ? "free " : ""}${timeRange(st)}${on ? ". Tap again to edit" : ""}`}
                isPressed={on}
                icon={<i className={`paint-drop hue-${st.hue}`} aria-hidden />}
                onPressedChange={() => { if (on) setEditing(st); else { setTool({ kind: "stamp", id: st.id }); haptic("tap"); } }}
              >
                <span className="paint-pot-text"><strong>{st.name}</strong> <span>{shortRange(st)}</span></span>
              </ToggleButton>
            );
          })}
          <ToggleButton size="lg" label="Eraser" isPressed={tool.kind === "erase"} icon={<i className="paint-drop is-eraser" aria-hidden />} onPressedChange={() => { setTool({ kind: "erase" }); haptic("tap"); }}>Eraser</ToggleButton>
          {stamps.length < MAX_STAMPS && (
            <Button
              variant="ghost"
              size="lg"
              label="New shift"
              icon={<Icon icon={glyph("plus")} />}
              onClick={() => setEditing({ id: "", name: "", status: "busy", from: "09:00", to: "17:00", hue: STAMP_HUES.find((h) => !stamps.some((x) => x.hue === h)) ?? "orange" })}
            />
          )}
        </div>
        <IconButton size="lg" variant="secondary" label="Undo" isDisabled={!undoStack.length} icon={<Icon icon={glyph("undo")} />} onClick={undo} />
      </div>

      {/* Timeline (WCW-066): what today looks like hour by hour, so painting and checking the day happen in one place. */}
      {!forOther && (
        <VStack gap={3} as="section" aria-labelledby="paint-tl-h">
          <SectionHeader id="paint-tl-h" title="Timeline" />
          <TimelineCard s={s} now={now} today={today} />
        </VStack>
      )}

      <FormSheet isOpen={sheet === "repeat"} onOpenChange={(o) => !o && setSheet(null)} label="Repeat a rota" height="hug" padding={4}>
        {sheet === "repeat" && shownFor && (
          <RepeatRota
            firstPainted={grid.find((d) => { const on = d ? showOn(d) : null; return !!on && on !== "other"; }) ?? `${month}-01`}
            show={showOn}
            onApply={(start, cycle, weeks) => {
              const step = repeatPattern(getState().availability, stamps, targets, start, cycle, weeks * 7);
              setSheet(null);
              if (step) record(step.remove, step.add);
            }}
          />
        )}
      </FormSheet>

      <FormSheet isOpen={sheet === "rota"} onOpenChange={(o) => !o && setSheet(null)} label="Shift pattern" height="hug" padding={4}>
        {sheet === "rota" && shownFor && (
          <ShiftPattern
            members={[{ id: shownFor.memberId, name: memberName(s, shownFor.memberId) }]}
            onApply={(_m, rotationId, start, offFree) => {
              const r = rotationById(rotationId)!;
              const days = Array.from({ length: 28 }, (_, i) => addDays(today, i));
              const list = targets.flatMap((t) => rotationEntries(getState().availability, t.spaceId, t.memberId, r, start, days, offFree));
              setSheet(null);
              record([], list);
            }}
          />
        )}
      </FormSheet>

      <FormSheet isOpen={!!editing} onOpenChange={(o) => !o && setEditing(null)} label={editing?.id ? "Edit shift" : "New shift"} height="hug" padding={4}>
        {editing && (
          <StampEditor
            key={editing.id || "new"}
            initial={editing}
            canDelete={!!editing.id && stamps.length > 1}
            onSave={(st) => {
              const saved = { ...st, id: st.id || uid() };
              saveStamp(saved);
              setTool({ kind: "stamp", id: saved.id });
              setEditing(null);
            }}
            onDelete={() => {
              deleteStamp(editing.id);
              const rest = stamps.filter((x) => x.id !== editing.id);
              setTool({ kind: "stamp", id: rest[0]?.id ?? "" });
              setEditing(null);
            }}
          />
        )}
      </FormSheet>
    </VStack>
  );
}

function StampEditor({ initial, canDelete, onSave, onDelete }: { initial: Stamp; canDelete: boolean; onSave: (s: Stamp) => void; onDelete: () => void }) {
  const [st, setSt] = useState(initial);
  const [err, setErr] = useState("");
  const set = (p: Partial<Stamp>) => setSt((x) => ({ ...x, ...p }));
  const hueName: Record<StampHue, string> = { orange: "Orange", blue: "Blue", purple: "Purple", green: "Green", yellow: "Yellow", pink: "Pink" };
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!st.name.trim()) return setErr("Give it a short name, like Early or Night.");
        onSave({ ...st, name: st.name.trim().slice(0, MAX_STAMP_NAME) });
      }}
    >
      <VStack gap={4}>
        <Heading level={2}>{initial.id ? "Edit shift" : "New shift"}</Heading>
        <TextInput label="Name" value={st.name} onChange={(v) => { set({ name: v.slice(0, MAX_STAMP_NAME) }); setErr(""); }} placeholder="Early, Night, Gym…" hasAutoFocus={!initial.id} />
        <SegmentedControl label="Counts as" value={st.status} onChange={(v) => set({ status: v as Stamp["status"] })} layout="fill">
          <SegmentedControlItem value="busy" label="Busy" />
          <SegmentedControlItem value="free" label="Free" />
        </SegmentedControl>
        <HStack gap={3}>
          <TimeInput label="From" value={asTime(st.from)} onChange={(v) => v && set({ from: v })} width="100%" hourFormat="24h" />
          <TimeInput label="To" value={asTime(st.to)} onChange={(v) => v && set({ to: v })} width="100%" hourFormat="24h" />
        </HStack>
        <Text type="supporting" color="secondary">{overnight(st) ? (st.from === st.to ? "Runs a full 24 hours." : "Ends the next morning: the night counts on the day it starts.") : "An end before the start runs past midnight."}</Text>
        <div className="paint-swatches" role="radiogroup" aria-label="Colour">
          {STAMP_HUES.map((h) => (
            <button key={h} type="button" role="radio" aria-checked={st.hue === h} aria-label={hueName[h]} className={`paint-swatch hue-${h}`} onClick={() => set({ hue: h })} />
          ))}
        </div>
        {err && <div role="alert"><Banner status="error" title={err} /></div>}
        <Button type="submit" variant="primary" size="lg" width="100%" label="Save shift" />
        {canDelete && <Button variant="ghost" size="md" label="Delete this shift button" onClick={onDelete} />}
        <Text type="supporting" color="secondary">Deleting a button keeps the days you painted with it.</Text>
      </VStack>
    </form>
  );
}

/** Copy one painted cycle forward: pick where it starts and how many days it runs. */
function RepeatRota({ firstPainted, show, onApply }: { firstPainted: string; show: (d: string) => Stamp | "other" | null; onApply: (start: string, cycle: number, weeks: number) => void }) {
  const [start, setStart] = useState(firstPainted);
  const [cycle, setCycle] = useState(7);
  const [weeks, setWeeks] = useState("8");
  const pattern = Array.from({ length: Math.min(cycle, 28) }, (_, i) => show(addDays(start, i)));
  const painted = pattern.filter((x) => x && x !== "other").length;
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); onApply(start, cycle, Number(weeks)); }}>
      <VStack gap={4}>
        <VStack gap={0.5}>
          <Heading level={2}>Repeat a rota</Heading>
          <Text color="secondary">Paint one cycle, then copy it forward. Days you left empty in the cycle stay as they are.</Text>
        </VStack>
        <DateInput label="Cycle starts" value={asDate(start)} onChange={(v) => v && setStart(v)} format="date_weekday" />
        <NumberInput label="Days in one cycle" description="7 for a weekly rota, 8 for 4 on 4 off, 14 for Pitman, 28 for DuPont." value={cycle} min={1} max={28} onChange={(v) => setCycle(Math.max(1, Math.min(28, Math.round(v || 1))))} />
        <div className="paint-cycle" aria-label="One cycle">
          {pattern.map((on, i) => {
            const st = on && on !== "other" ? on : null;
            return <span key={i} className={`paint-cycle-day${st ? ` hue-${st.hue}` : ""}`}>{st ? st.name : "–"}</span>;
          })}
        </div>
        <SegmentedControl label="Copy for" value={weeks} onChange={setWeeks} layout="fill">
          {["4", "8", "12"].map((w) => <SegmentedControlItem key={w} value={w} label={`${w} weeks`} />)}
        </SegmentedControl>
        <Button type="submit" variant="primary" size="lg" width="100%" label={painted ? `Repeat ${painted} shift${painted === 1 ? "" : "s"}` : "Paint a day in the cycle first"} isDisabled={!painted} />
      </VStack>
    </form>
  );
}
