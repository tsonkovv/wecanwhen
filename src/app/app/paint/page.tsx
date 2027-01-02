"use client";
import { countFunnelStep } from "@/lib/togetherCount";
import "./paint.css";
import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Banner } from "@astryxdesign/core/Banner";
import { Swap } from "@/components/ui/Swap";
import { FitSegmented } from "@/components/ui/FitSegmented";
import { FormSheet } from "@/components/ui/FormSheet";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { List, ListItem } from "@astryxdesign/core/List";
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
import { cycleOf, ROTA_AHEAD_DAYS, savedCycle, type SavedRota } from "@/lib/rota";
import { getRota, setRota, useRota } from "@/lib/rotaStore";
import { offerPro } from "@/lib/proTriggers";
import { RescuePrompt } from "@/components/today/Countdown";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { rotationEntries } from "@/lib/fill";
import { VStack } from "@astryxdesign/core/VStack";
import { asTime } from "@/components/ui/dateTypes";
import { glyph } from "@/components/ui/glyph";
import { PageHeader, SectionHeader, useUndoToast } from "@/components/ui/kit";
import { HoldMenu, MoreButton, holdKey, swipeFor, type ItemAction } from "@/components/ui/ItemMenu";
import { TimelineCard } from "@/components/today/Timeline";
import "@/components/today/today.css";
import { addDays, atLocal, clockFormat, fmtDateLong, fmtDateUntil, fmtMonth, fmtTime, fmtTimeShort, todayISO } from "@/lib/dates";
import { addMonths, bandsOn, liftStamp, stampsOn, repeatPattern, daysReplaced, MAX_STAMP_NAME, MAX_STAMPS, monthGrid, overnight, paintDay, STAMP_HUES, stampOn, type Stamp, type StampHue, type PaintStep, type Target } from "@/lib/paint";
import { byShift, clashes } from "@/lib/rescue";
import { getSeen } from "@/lib/clashSeen";
import { pressable } from "@/lib/press";
import { haptic, prefersReducedMotion, usePrefs, weekStartDay } from "@/lib/prefs";
import { formatLocale, tr, trc, trn } from "@/lib/i18n";
import { useProSpaces } from "@/lib/proSpaces";
import { mayActFor } from "@/lib/people";
import { NudgeTimes } from "@/components/app/NudgeTimes";
import { moment } from "@/lib/moments";
import { tipDone } from "@/lib/tips";
import { getStamps, recordStampUse, saveStamp, setStamps, swapWords, useStamps } from "@/lib/stamps";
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
  return <PaintInner spaceId={q.get("space")} memberId={q.get("member")} openRotas={q.get("open") === "rota"} day={q.get("day")} />;
}

/** Who a stroke paints for: you in every space you're in, or one person in one space. Nobody who has joined: their days are theirs (WCW-252). */
function targetsFor(s: State, spaceId: string | null, memberId: string | null, pro: ReadonlySet<string>): Target[] {
  if (memberId && memberId !== ME && spaceId) {
    const sp = s.spaces.find((x) => x.id === spaceId);
    return sp?.members.some((m) => m.id === memberId) && mayActFor(sp, memberId) ? [{ spaceId, memberId, label: pro.has(spaceId) }] : [];
  }
  const mine = s.spaces.filter((x) => x.members.some((m) => m.id === ME));
  // The space someone came from comes first: its days are the ones shown.
  mine.sort((a, b) => (a.id === spaceId ? -1 : b.id === spaceId ? 1 : 0));
  // In a Pro space the group sees what a painted stretch is; elsewhere only free/busy.
  return mine.map((x) => ({ spaceId: x.id, memberId: ME, label: pro.has(x.id) }));
}

type Tool = { kind: "stamp"; id: string } | { kind: "erase" };
interface Stroke { removed: AvailabilityEntry[]; added: string[]; days: number }

const timeRange = (st: Stamp) => `${fmtTime(atLocal("2026-01-05", st.from))}–${fmtTime(atLocal("2026-01-05", st.to))}`;
/** Short form for the buttons: "22–6" or "10 PM–6 AM", minutes only when they aren't :00. */
const shortTime = (hhmm: string) => fmtTimeShort(atLocal("2026-01-05", hhmm));
const shortRange = (st: Stamp) => `${shortTime(st.from)}–${shortTime(st.to)}`;

function PaintInner({ spaceId, memberId, openRotas = false, day }: { spaceId: string | null; memberId: string | null; /** from Today's "Shifts" or "Add my rota" on /shifts: start on the rota list */ openRotas?: boolean; /** opens on the month it is in */ day?: string | null }) {
  const s = useAppState()!;
  const prefs = usePrefs();
  const stamps = useStamps();
  const ws = weekStartDay(prefs);
  const today = todayISO();
  const [now] = useState(() => Date.now());
  const [month, setMonth] = useState((day && /^\d{4}-\d\d-\d\d$/.test(day) ? day : today).slice(0, 7));
  // The side the next month comes in from; none until one is turned.
  const [turned, setTurned] = useState<"end" | "start" | undefined>();
  const turn = (n: 1 | -1) => { setTurned(n > 0 ? "end" : "start"); setMonth(addMonths(month, n)); };
  const [tool, setTool] = useState<Tool>({ kind: "stamp", id: stamps[0]?.id ?? "" });
  const [editing, setEditing] = useState<Stamp | null>(null);
  const [sheet, setSheet] = useState<"repeat" | "rota" | "shifts" | null>(openRotas ? "rota" : null);
  // The address asks for the rota list once: coming back to this screen, or a reload, doesn't open it again.
  useEffect(() => {
    if (!openRotas) return;
    const q = new URLSearchParams(window.location.search);
    q.delete("open");
    const rest = q.toString();
    try { window.history.replaceState(window.history.state, "", `${window.location.pathname}${rest ? `?${rest}` : ""}`); } catch {}
  }, [openRotas]);
  const [undoStack, setUndoStack] = useState<Stroke[]>([]);
  const stroke = useRef<{ mode: "paint" | "erase" | "lift"; seen: Set<string>; acc: Stroke; beside: AvailabilityEntry[]; clashed: Set<string> } | null>(null);
  const swapSaid = useRef<(() => void) | null>(null);
  const rescue = useRef<HTMLDivElement>(null);

  const undoToast = useUndoToast();
  const pro = useProSpaces();
  const targets = targetsFor(s, spaceId, memberId, pro);
  const shownFor = targets[0];
  const forOther = !!memberId && memberId !== ME;
  const joined = forOther && !targets.length ? s.spaces.find((x) => x.id === spaceId)?.members.find((m) => m.id === memberId) : undefined;
  const active = tool.kind === "stamp" ? stamps.find((x) => x.id === tool.id) ?? null : null;
  const grid = monthGrid(month, ws);
  const weekdays = Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(formatLocale(), { weekday: "narrow" }).format(new Date(2026, 0, 4 + ((ws + i) % 7))));

  const showOn = (day: string) => (shownFor ? stampOn(s.availability, stamps, shownFor, day) : null);

  const clashedNow = () => new Set(clashes(getState(), now, getSeen()).map((c) => c.event.id));
  /**
   * A shift that was just added can land on a plan. Said once the stroke is over, in a message: the card with the new
   * time stands under the days, because above them it would move them away from the finger (WCW-252).
   */
  const clashWords = (before: Set<string>) => {
    const c = clashes(getState(), now, getSeen()).find((x) => !before.has(x.event.id));
    if (!c) return "";
    return byShift(getState(), c, stamps) ? tr("“{plan}” clashes with a shift now", { plan: c.event.title }) : tr("“{plan}” is in busy time now", { plan: c.event.title });
  };
  const sayClash = (words: string) => {
    if (words) swapSaid.current = undoToast(words, undefined, { label: tr("View"), said: tr("View"), onClick: () => rescue.current?.scrollIntoView({ block: "center", behavior: prefersReducedMotion() ? "auto" : "smooth" }) });
  };
  /**
   * A shift that took the place of another one beside it: which, and both if that is what the day was. When it lands on a
   * plan as well, one message says both: with the plan alone, the hours that went were gone without a word.
   */
  const saySwap = (name: string, beside: AvailabilityEntry[], of: Stroke, clash: string) => {
    // The message lies over the tools, Undo among them, so it has one itself.
    const back = () => {
      actions.swapAvailability(of.added, of.removed);
      setUndoStack((u) => u.filter((x) => x !== of));
      haptic("tap");
    };
    const dismiss = undoToast([swapWords(name, beside), clash].filter(Boolean).join(". "), back, {
      label: tr("Keep both"),
      onClick: () => {
        actions.swapAvailability([], beside);
        const ids = new Set(beside.map((a) => a.id));
        setUndoStack((u) => u.map((x) => (x === of ? { ...x, removed: x.removed.filter((a) => !ids.has(a.id)) } : x)));
        haptic("tap");
        dismiss();
      },
    });
    swapSaid.current = dismiss;
  };

  /** Paints or erases one day, keeping Undo's books straight inside a stroke. */
  const apply = (day: string) => {
    const st = stroke.current;
    if (!st || st.seen.has(day)) return;
    st.seen.add(day);
    const now = getState().availability;
    const step = st.mode === "lift" ? (active ? liftStamp(now, targets, day, active) : null) : paintDay(now, targets, day, st.mode === "erase" ? null : active);
    if (!step) return;
    const removeIds = step.remove.map((a) => a.id);
    const added = actions.swapAvailability(removeIds, step.add);
    for (const a of step.remove) {
      // Taking away something this same stroke added: forget it rather than "restore" it later.
      const i = st.acc.added.indexOf(a.id);
      if (i >= 0) st.acc.added.splice(i, 1);
      else st.acc.removed.push(a);
    }
    st.beside.push(...(step.beside ?? []));
    st.acc.added.push(...added);
    st.acc.days++;
    // Today's Timeline offers the buttons you use most and most lately first.
    if (st.mode === "paint" && active && st.acc.days === 1) recordStampUse(active.id);
    haptic("tap");
  };

  const dayAt = (x: number, y: number) => (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>("[data-day]")?.dataset.day;

  const begin = (day: string) => {
    if (targets.length === 0) return;
    // Tapping a day that already wears the chosen button takes just that one off again
    // (the drag then lifts it from the next days too); Eraser clears whole days.
    const has = active && shownFor ? stampsOn(getState().availability, stamps, shownFor, day).stamps.includes(active) : false;
    const mode = tool.kind === "erase" ? "erase" : has ? "lift" : "paint";
    if (mode === "paint" && !active) return;
    // The offer was about the days as they were then.
    swapSaid.current?.();
    swapSaid.current = null;
    stroke.current = { mode, seen: new Set(), acc: { removed: [], added: [], days: 0 }, beside: [], clashed: clashedNow() };
    apply(day);
  };
  const end = () => {
    const st = stroke.current;
    stroke.current = null;
    if (st && st.acc.days > 0) setUndoStack((u) => [...u.slice(-29), st.acc]);
    // A stroke over more than one day: the "Drag across days" tip is done (WCW-106).
    if (st && st.acc.days > 1) tipDone("paint-drag");
    if (!st || st.acc.days === 0) return;
    const clash = clashWords(st.clashed);
    if (active && st.beside.length) saySwap(active.name, st.beside, st.acc, clash);
    else sayClash(clash);
  };
  const undo = () => {
    const last = undoStack[undoStack.length - 1];
    if (!last) return;
    swapSaid.current?.();
    actions.swapAvailability(last.added, last.removed);
    setUndoStack((u) => u.slice(0, -1));
    haptic("tap");
  };

  const newStamp = (): Stamp => ({ id: "", name: "", status: "busy", from: "09:00", to: "17:00", hue: STAMP_HUES.find((h) => !getStamps().some((x) => x.hue === h)) ?? "orange" });
  /**
   * Deletes a shift button, with Undo in the toast. The days painted with it stay
   * (they are plain free/busy); they just no longer wear its name. One is always kept.
   */
  const removeStamp = (id: string) => {
    const list = getStamps();
    const at = list.findIndex((x) => x.id === id);
    if (at < 0 || list.length < 2) return;
    const gone = list[at];
    const rest = list.filter((x) => x.id !== id);
    setStamps(rest);
    setTool((t) => (t.kind === "stamp" && t.id === id ? { kind: "stamp", id: rest[0].id } : t));
    haptic("tap");
    undoToast(tr("Deleted {name}. Days you painted stay.", { name: gone.name }), () => {
      const now = getStamps().filter((x) => x.id !== gone.id);
      setStamps([...now.slice(0, at), gone, ...now.slice(at)]);
    });
  };
  const stampActions = (id: string): ItemAction[] => {
    const st = stamps.find((x) => x.id === id);
    if (!st) return [];
    return [
      { id: "edit", label: tr("Edit"), icon: "pencil", onSelect: () => { setSheet(null); setEditing(st); } },
      ...(stamps.length > 1 ? [{ id: "delete", label: tr("Delete"), icon: "trash" as const, isDestructive: true, onSelect: () => removeStamp(id) }] : []),
    ];
  };
  const stampLabel = (id: string) => tr("Actions for {title}", { title: stamps.find((x) => x.id === id)?.name ?? "" });

  /** One change from a sheet (repeat, rota) as a single Undo step. */
  const record = (removed: AvailabilityEntry[], add: Parameters<typeof actions.swapAvailability>[1]) => {
    const clashed = clashedNow();
    const added = actions.swapAvailability(removed.map((a) => a.id), add);
    sayClash(clashWords(clashed));
    if (removed.length || added.length) {
      setUndoStack((u) => [...u.slice(-29), { removed, added, days: 1 }]);
      // A stamp presses down on the first day it changed, when that day is on screen (WCW-100).
      const first = add[0] ?? removed[0];
      const d = first ? new Date(first.start) : null;
      const key = d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : "";
      moment("shift", key ? document.querySelector(`[data-day="${key}"]`) : null);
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
    if (!d || !shownFor) continue;
    for (const x of stampsOn(s.availability, stamps, shownFor, d).stamps) counts.set(x.id, (counts.get(x.id) ?? 0) + 1);
  }

  return (
    <VStack gap={4}>
      <PageHeader
        back
        title={tr("Paint your days")}
        subtitle={forOther && shownFor ? tr("For {name}. Pick a button, then tap or drag across days.", { name: memberName(s, memberId!) }) : joined ? undefined : tr("Pick a button, then tap or drag across days.")}
        end={<Button variant="secondary" size="sm" label={tr("Find time")} href="/app/find-time" />}
      />

      {joined ? (
        <Card padding={4} data-testid="their-days">
          <VStack gap={3}>
            <Text weight="semibold" textWrap="pretty">{tr("Only {name} can mark these days", { name: joined.name })}</Text>
            <HStack><NudgeTimes name={joined.name} /></HStack>
          </VStack>
        </Card>
      ) : targets.length === 0 ? (
        <Banner status="warning" title={tr("That person isn’t in this space any more.")} />
      ) : (
        <Card padding={3}>
          <VStack gap={2}>
            <HStack justify="between" vAlign="center">
              <IconButton size="lg" label={tr("Previous month")} variant="ghost" icon={<Icon icon="chevronLeft" />} onClick={() => turn(-1)} />
              <Swap id={month}><Text weight="semibold">{fmtMonth(month)}</Text></Swap>
              <IconButton size="lg" label={tr("Next month")} variant="ghost" icon={<Icon icon="chevronRight" />} onClick={() => turn(1)} />
            </HStack>
            <div className="paint-week" aria-hidden>{weekdays.map((w, i) => <span key={i}>{w}</span>)}</div>
            <div key={month} className="paint-grid" data-from={turned} data-painted={undoStack.length > 0 || undefined} role="group" aria-label={tr("{month}: tap or drag to paint", { month: fmtMonth(month) })} {...pointer}>
              {grid.map((d, i) => {
                if (!d) return <span key={`b${i}`} />;
                const on = shownFor ? stampsOn(s.availability, stamps, shownFor, d) : { stamps: [], other: false, labels: [] };
                // Someone else's day in a Pro space: their own names for things show too.
                const names = [...on.stamps.map((x) => x.name), ...(shownFor && pro.has(shownFor.spaceId) ? on.labels : [])];
                const bands = shownFor ? bandsOn(s.availability, stamps, shownFor, d) : [];
                const said = on.stamps.map((x) => `${x.name}, ${timeRange(x)}`);
                if (shownFor && pro.has(shownFor.spaceId)) said.push(...on.labels);
                if (on.other && said.length === on.stamps.length) said.push("times entered another way");
                return (
                  <button
                    key={d}
                    type="button"
                    data-day={d}
                    className={`paint-day${on.stamps.length ? " is-painted" : ""}${on.other ? " is-other" : ""}${d === today ? " is-today" : ""}${on.stamps.some(overnight) ? " is-night" : ""}`}
                    aria-label={`${fmtDateLong(d)}: ${said.length ? said.join("; ") : tr("nothing yet")}`}
                    // Keyboard and switch access: Enter or Space paints one day.
                    onClick={(e) => { if (e.detail === 0) { begin(d); end(); } }}
                  >
                    <span className="paint-num">{Number(d.slice(8))}</span>
                    {/* The day as a little track, 06:00 at the top to 06:00 at the bottom: each thing fills its own hours. */}
                    <span className="paint-track" aria-hidden>
                      {bands.map((b) => (
                        <i key={`${b.hue}-${b.status}-${b.top}`} className={`paint-band${b.hue ? ` hue-${b.hue}` : " is-plain"} is-${b.status}`} style={{ top: `${b.top * 100}%`, height: `${b.height * 100}%` }} />
                      ))}
                    </span>
                    {names.length > 0 && (
                      <span className="paint-names">
                        {(names.length > 2 ? [names[0], `+${names.length - 1}`] : names).map((n, j) => <span key={j} className="paint-name">{n}</span>)}
                      </span>
                    )}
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
              <Button variant="secondary" size="md" label={tr("Repeat a rota")} onClick={() => setSheet("repeat")} />
              <Button variant="ghost" size="md" label={tr("Common rotas")} onClick={() => setSheet("rota")} />
            </HStack>
            <Text type="supporting" color="secondary">
              {forOther ? tr("Only free or busy is shared, never the names.") : tr("Shared as free or busy in all your spaces, never the names.")} {tr("Tap a painted day again, or use Eraser, to clear it. Hold a button to edit or delete it.")}
            </Text>
          </VStack>
        </Card>
      )}

      {!forOther && <RotaRunning />}
      <div ref={rescue}><RescuePrompt s={s} now={now} /></div>

      {targets.length > 0 && <div className="paint-dock">
        <HoldMenu actionsFor={stampActions} label={stampLabel}>
          {/* Every shift is in view as you come in, Night and Off too (WCW-249); a fifth one peeks in from the side. */}
          <div className="paint-tools" data-more={stamps.length > 4 || undefined} role="group" aria-label={tr("What to paint")}>
            {stamps.map((st) => {
              const on = tool.kind === "stamp" && tool.id === st.id;
              return (
                <span key={st.id} className="paint-pot" {...holdKey(st.id)}>
                  <ToggleButton
                    size="lg"
                    label={[st.name, st.status === "free" ? tr("free {time}", { time: timeRange(st) }) : timeRange(st)].join(", ") + (on ? `. ${tr("Tap again to edit")}` : "")}
                    isPressed={on}
                    onPressedChange={() => { if (on) setEditing(st); else { setTool({ kind: "stamp", id: st.id }); haptic("tap"); } }}
                  >
                    <span className="paint-pot-text"><i className={`paint-drop hue-${st.hue}`} aria-hidden /><strong>{st.name}</strong> <span>{shortRange(st)}</span></span>
                  </ToggleButton>
                </span>
              );
            })}
          </div>
        </HoldMenu>
        <div className="paint-actions">
          {/* Fixed tools, always in view: one look, each with its word. Eraser shows it's on by filling in. */}
          <Button variant={tool.kind === "erase" ? "primary" : "secondary"} size="md" label={tr("Eraser")} aria-pressed={tool.kind === "erase"} icon={<i className="paint-drop is-eraser" aria-hidden />} onClick={() => { setTool({ kind: "erase" }); haptic("tap"); }} />
          {stamps.length < MAX_STAMPS && <Button variant="secondary" size="md" label={tr("New")} icon={<Icon icon={glyph("plus")} />} onClick={() => setEditing(newStamp())} />}
          <Button variant="secondary" size="md" label={trc("shift", "Edit")} icon={<Icon icon={glyph("pencil")} />} onClick={() => setSheet("shifts")} />
          <IconButton variant="secondary" size="md" label={tr("Undo")} isDisabled={!undoStack.length} icon={<Icon icon={glyph("undo")} />} onClick={undo} />
        </div>
      </div>}

      {/* Timeline (WCW-066): what today looks like hour by hour, so painting and checking the day happen in one place. */}
      {!forOther && (
        <VStack gap={3} as="section" aria-labelledby="paint-tl-h">
          <SectionHeader id="paint-tl-h" title={tr("Timeline")} />
          <TimelineCard s={s} now={now} today={today} />
        </VStack>
      )}

      <FormSheet isOpen={sheet === "repeat"} onOpenChange={(o) => !o && setSheet(null)} label={tr("Repeat a rota")} height="hug" padding={4}>
        {sheet === "repeat" && shownFor && (
          <RepeatRota
            firstPainted={grid.find((d) => { const on = d ? showOn(d) : null; return !!on && on !== "other"; }) ?? `${month}-01`}
            saved={forOther ? null : savedCycle(getRota(), stamps, today)}
            show={showOn}
            stepFor={(start, cycle, weeks, days) => repeatPattern(getState().availability, stamps, targets, start, cycle, weeks * 7, days)}
            canKeep={!forOther}
            onApply={(step, start, cycle, weeks, keep, days) => {
              const now = getState().availability;
              if (keep) countFunnelStep("rota_saved"); // WCW-186 (off until FUNNEL_COUNT_ON)
              if (keep) setRota({ kind: "cycle", start, days: days?.map((d) => d.map((x) => x.id)) ?? cycleOf((d) => stampsOn(now, stamps, shownFor, d).stamps, start, cycle), filledTo: addDays(start, weeks * 7 - 1) });
              if (keep) offerPro("rota", null, 900); // WCW-189
              setSheet(null);
              if (step) record(step.remove, step.add);
            }}
          />
        )}
      </FormSheet>

      <FormSheet isOpen={sheet === "rota"} onOpenChange={(o) => !o && setSheet(null)} label={tr("Shift pattern")} height="hug" padding={4}>
        {sheet === "rota" && shownFor && (
          <ShiftPattern
            members={[{ id: shownFor.memberId, name: memberName(s, shownFor.memberId) }]}
            canKeep={!forOther}
            onApply={(_m, rotationId, start, offFree, afterFree, keep) => {
              const r = rotationById(rotationId)!;
              // Kept going (roadmap A2): fill the full six weeks now; the app keeps that far ahead from then on.
              const ahead = keep ? ROTA_AHEAD_DAYS : 28;
              const days = Array.from({ length: ahead }, (_, i) => addDays(today, i));
              if (keep) countFunnelStep("rota_saved");
              if (keep) setRota({ kind: "preset", id: rotationId, start, offFree, afterFree, filledTo: days[days.length - 1] });
              if (keep) offerPro("rota", null, 900); // WCW-189
              const list = targets.flatMap((t) => rotationEntries(getState().availability, t.spaceId, t.memberId, r, start, days, offFree, afterFree && (r.cycle.includes("D") || r.cycle.includes("W"))));
              setSheet(null);
              record([], list);
            }}
          />
        )}
      </FormSheet>

      <FormSheet isOpen={sheet === "shifts"} onOpenChange={(o) => !o && setSheet(null)} label={tr("Your buttons")} height="hug" padding={4}>
        {sheet === "shifts" && (
          <VStack gap={4}>
            <VStack gap={0.5}>
              <Heading level={2}>{tr("Your buttons")}</Heading>
              <Text color="secondary">{tr("Shifts, the gym, a class: anything with a time. Tap one to change it. Swipe left to delete, right to edit. Days you painted stay.")}</Text>
            </VStack>
            <Card padding={0}>
              <HoldMenu actionsFor={stampActions} label={stampLabel}>
                <List hasDividers>
                  {stamps.map((st) => (
                    <ListItem
                      key={st.id}
                      itemKey={st.id}
                      {...holdKey(st.id)}
                      swipe={swipeFor(st.id, stampActions(st.id))}
                      startContent={<i className={`paint-drop hue-${st.hue}`} aria-hidden />}
                      label={<Text weight="semibold">{st.name}</Text>}
                      description={`${st.status === "free" ? tr("Free") : tr("Busy")} · ${timeRange(st)}`}
                      onClick={() => { setSheet(null); setEditing(st); }}
                      endContent={<MoreButton label={tr("More for {title}", { title: st.name })} actions={stampActions(st.id)} />}
                    />
                  ))}
                </List>
              </HoldMenu>
            </Card>
            {stamps.length < MAX_STAMPS ? (
              <Button variant="secondary" size="lg" width="100%" label={tr("New button")} icon={<Icon icon={glyph("plus")} />} onClick={() => { setSheet(null); setEditing(newStamp()); }} />
            ) : (
              <Text type="supporting" color="secondary">{tr("Up to {n} buttons. Delete one to add another.", { n: MAX_STAMPS })}</Text>
            )}
          </VStack>
        )}
      </FormSheet>

      <FormSheet isOpen={!!editing} onOpenChange={(o) => !o && setEditing(null)} label={editing?.id ? tr("Edit button") : tr("New button")} height="hug" padding={4}>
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
              removeStamp(editing.id);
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
  const hueName: Record<StampHue, string> = { orange: tr("Orange"), blue: tr("Blue"), purple: tr("Purple"), green: tr("Green"), yellow: tr("Yellow"), pink: tr("Pink") };
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!st.name.trim()) return setErr(tr("Give it a short name, like Early or Night."));
        onSave({ ...st, name: st.name.trim().slice(0, MAX_STAMP_NAME) });
      }}
    >
      <VStack gap={4}>
        <Heading level={2}>{initial.id ? tr("Edit button") : tr("New button")}</Heading>
        <TextInput label={tr("Name")} value={st.name} onChange={(v) => { set({ name: v.slice(0, MAX_STAMP_NAME) }); setErr(""); }} placeholder={tr("Early, Night, Gym, Class…")} hasAutoFocus={!initial.id} />
        <SegmentedControl label={tr("Counts as")} value={st.status} onChange={(v) => set({ status: v as Stamp["status"] })} layout="fill">
          <SegmentedControlItem value="busy" label={tr("Busy")} />
          <SegmentedControlItem value="free" label={tr("Free")} />
        </SegmentedControl>
        <HStack gap={3}>
          <TimeInput label={tr("From")} value={asTime(st.from)} onChange={(v) => v && set({ from: v })} width="100%" hourFormat={clockFormat()} />
          <TimeInput label={tr("To")} value={asTime(st.to)} onChange={(v) => v && set({ to: v })} width="100%" hourFormat={clockFormat()} />
        </HStack>
        <Text type="supporting" color="secondary">{overnight(st) ? (st.from === st.to ? tr("Runs a full 24 hours.") : tr("Ends the next morning: the night counts on the day it starts.")) : tr("An end before the start runs past midnight.")}</Text>
        <div className="paint-swatches" role="radiogroup" aria-label={tr("Colour")}>
          {STAMP_HUES.map((h) => (
            <button key={h} type="button" role="radio" aria-checked={st.hue === h} aria-label={hueName[h]} className={`paint-swatch hue-${h}`} {...pressable} onClick={() => set({ hue: h })} />
          ))}
        </div>
        {err && <div role="alert"><Banner status="error" title={err} /></div>}
        <Button type="submit" variant="primary" size="lg" width="100%" label={tr("Save")} />
        {canDelete && <Button variant="ghost" size="md" label={tr("Delete button")} onClick={onDelete} />}
        <Text type="supporting" color="secondary">{tr("Deleting a button keeps the days you painted with it.")}</Text>
      </VStack>
    </form>
  );
}

/**
 * Copy one cycle forward: pick where it starts and how many days it runs. With a rota saved it starts from that one,
 * so a day that was swapped isn't copied (WCW-252); another start or length reads the painted days again.
 */
function RepeatRota({ firstPainted, saved, show, stepFor, canKeep, onApply }: {
  firstPainted: string;
  saved: { start: string; days: Stamp[][] } | null;
  show: (d: string) => Stamp | "other" | null;
  stepFor: (start: string, cycle: number, weeks: number, days?: Stamp[][]) => PaintStep | null;
  canKeep: boolean;
  onApply: (step: PaintStep | null, start: string, cycle: number, weeks: number, keep: boolean, days?: Stamp[][]) => void;
}) {
  const [start, setStart] = useState(saved?.start ?? firstPainted);
  const [keep, setKeep] = useState(true);
  const [cycle, setCycle] = useState(saved?.days.length ?? 7);
  const [weeks, setWeeks] = useState("8");
  const days = saved && saved.start === start && saved.days.length === cycle ? saved.days : undefined;
  const pattern = days?.map((d) => d[0] ?? null) ?? Array.from({ length: Math.min(cycle, 28) }, (_, i) => show(addDays(start, i)));
  const painted = pattern.filter((x) => x && x !== "other").length;
  const step = stepFor(start, cycle, Number(weeks), days);
  const replaced = daysReplaced(step);
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); onApply(step, start, cycle, Number(weeks), canKeep && keep, days); }}>
      <VStack gap={4}>
        <VStack gap={0.5}>
          <Heading level={2}>{tr("Repeat a rota")}</Heading>
          <Text color="secondary">{days ? tr("This is your saved rota, without the days you swapped. New rota? Stop this one on the page first, then repeat the new one.") : tr("Paint one cycle, then copy it forward. Days you left empty in the cycle stay as they are.")}</Text>
        </VStack>
        <DateInput label={tr("Cycle starts")} value={asDate(start)} onChange={(v) => v && setStart(v)} format="date_weekday" />
        <NumberInput label={tr("Days in one cycle")} description={tr("7 for a weekly rota, 8 for 4 on 4 off, 14 for Pitman, 28 for DuPont.")} value={cycle} min={1} max={28} onChange={(v) => setCycle(Math.max(1, Math.min(28, Math.round(v || 1))))} />
        <div className="paint-cycle" aria-label={tr("One cycle")}>
          {pattern.map((on, i) => {
            const st = on && on !== "other" ? on : null;
            return <span key={i} className={`paint-cycle-day${st ? ` hue-${st.hue}` : ""}`}>{st ? st.name : "–"}</span>;
          })}
        </div>
        <FitSegmented label={tr("Copy for")} value={weeks} onChange={setWeeks} options={["4", "8", "12"].map((w) => ({ value: w, label: trn(Number(w), "{n} week", "{n} weeks") }))} />
        {canKeep && <CheckboxInput label={tr("Keep it going: fill the weeks ahead by itself")} value={keep} onChange={setKeep} />}
        {replaced > 0 && <Text type="supporting" color="secondary" data-testid="repeat-replaces">{trn(replaced, "{n} day that looks different now will be replaced. Undo brings it back.", "{n} days that look different now will be replaced. Undo brings them back.")}</Text>}
        <Button type="submit" variant="primary" size="lg" width="100%" label={painted ? trn(painted, "Repeat {n} painted day", "Repeat {n} painted days") : tr("Paint a day in the cycle first")} isDisabled={!painted} />
      </VStack>
    </form>
  );
}

/** The rota that repeats by itself (roadmap A2): what it is, and a way to stop it. A shift that changed is just a tap on that day. */
function RotaRunning() {
  const rota = useRota();
  if (!rota) return null;
  const name = (r: SavedRota) => (r.kind === "preset" ? tr(rotationById(r.id)?.label ?? "") : tr("Your {n}-day cycle", { n: r.days.length }));
  return (
    <Card padding={3} variant="muted" data-testid="rota-running">
      <VStack gap={2}>
        <HStack gap={2} justify="between" vAlign="center" wrap="wrap">
          <VStack gap={0}>
            <Text weight="semibold">{tr("{rota} keeps going", { rota: name(rota) })}</Text>
            <Text type="supporting" color="secondary">{tr("The weeks ahead fill in by themselves, up to six weeks out. Filled to {date}.", { date: fmtDateUntil(rota.filledTo) })}</Text>
          </VStack>
          <Button variant="ghost" size="md" label={tr("Stop")} onClick={() => { setRota(null); haptic("soft"); }} />
        </HStack>
        <Text type="supporting" color="secondary">{tr("Shift changed? Pick a button and tap that day. If it clashes with a plan, you’ll see a new best bet here and on Today.")}</Text>
      </VStack>
    </Card>
  );
}
