"use client";
import { countStep } from "@/lib/togetherCount";
import { hasShared, mayActFor, notJoined, othersWithAccount } from "@/lib/people";
import { cloudEnabled } from "@/lib/cloud/client";
import { NudgeTimes } from "@/components/app/NudgeTimes";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { BottomSheet, Keep, useLeaving } from "@/components/ui/Sheet";
import { Pager } from "@/components/ui/Pager";
import { BookedNote } from "@/components/app/add/BookedNote";
import { Swap } from "@/components/ui/Swap";
import { FormSheet } from "@/components/ui/FormSheet";
import { Button } from "@astryxdesign/core/Button";
import { AffordableIdeas } from "@/components/app/costs/AffordableIdeas";
import { COSTS_TOGETHER } from "@/lib/domain/costsTogether";
import { spaceCurrency } from "@/lib/domain/costs";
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
import { FitSegmented } from "@/components/ui/FitSegmented";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { TimeInput } from "@astryxdesign/core/TimeInput";
import { ToggleButton } from "@astryxdesign/core/ToggleButton";
import { VStack } from "@astryxdesign/core/VStack";
import { useToast } from "@/components/ui/toast";
import { glyph } from "@/components/ui/glyph";
import { hueFor } from "@/components/ui/spaceHue";
import { asTime } from "@/components/ui/dateTypes";
import { PageHeader, SectionHeader } from "@/components/ui/kit";
import type { CandidateWindow } from "@/lib/domain/availability";
import { addDays, atLocal, clockFormat, dayBounds, dayPicked, endsTooEarly, fmtDateLong, fmtDayShort, fmtHours, fmtRange, fmtTime, fmtWeekdayNarrow, hhmmFromMs, intervalFrom, isoFromMs, todayISO, weekDays, fmtTimeRange, LONGEST_NIGHT } from "@/lib/dates";
import { pollAdded } from "@/lib/nudge";
import { busyDuring, localHour, memberDay, participantsFor, plansDuring, recoveryOf, slotIn, slotsToAsk, stillTicked, takenByPlans, weekPlan } from "@/lib/plan";
import { goldenStart, RECOVERY_MS } from "@/lib/domain/recovery";
import { addPlan } from "@/lib/savePlan";
import { useSpacePro } from "@/lib/todayPro";
import { WhatIf } from "@/components/app/WhatIf";
import { RescuePrompt } from "@/components/today/Countdown";
import { ActionError, actions, memberName, useAppState, ME, type AvailabilityEntry, type State } from "@/lib/store";
import { openInvite } from "@/lib/shareCards";
import { celebrate } from "@/lib/celebrate";
import { copyDayForward, repeatLastWeek, type NewEntry } from "@/lib/fill";
import { pressable } from "@/lib/press";
import { haptic, usePrefs } from "@/lib/prefs";
import { CALENDAR_IMPORT } from "@/lib/calendarImportFlag";
import { useImports } from "@/lib/importStore";
import { DayTimeline } from "@/components/app/DayTimeline";
import { formatLocale, msg, tr, trc, trn } from "@/lib/i18n";
import { spaceLabel } from "@/lib/spaceName";
import { ideaFor, ideaUsed } from "@/lib/keptIdea";
import { SIMPLIFY } from "@/lib/simplify";
import { useNow } from "@/lib/useNow";
import "./find-time.css";

/** Times that still wait for someone's answer: this many before "Show more". */
const FIRST_POSSIBLE = 2;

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
  const now = useNow();
  const today = isoFromMs(now);
  const [weekAt, setWeek] = useState(carried.from ?? today); // rolling: next 7 days from today
  const week = weekAt < today ? today : weekAt; // left open overnight, the seven days move on (WCW-251)
  /** The best bet the link named: one that is running starts a quarter later with every quarter hour that passes. */
  const holdsBest = (w: CandidateWindow) => w.kind === "confirmed" && !!carried.best && carried.best < w.end && w.start <= Math.max(carried.best, now + 900_000);
  // The link offers a time while an hour of it is left; at two hours, the one it called best wasn't here any more (WCW-252).
  const [minHours, setMinHours] = useState(() => {
    const here = (hours: number) => !!initial && weekPlan(s, initial, week, hours, undefined, now).some((d) => d.windows.some(holdsBest));
    return carried.best && !here(2) && here(1) ? 1 : 2;
  });
  const [editing, setEditing] = useState<{ memberId: string; date: string } | null>(null);
  const [planning, setPlanning] = useState<Offer | null>(null);
  const [planTitle, setPlanTitle] = useState("");
  const [picked, setPicked] = useState<CandidateWindow[]>([]);
  const [polling, setPolling] = useState(false);
  const [pollErr, setPollErr] = useState("");
  const [question, setQuestion] = useState("");
  const [whatIf, setWhatIf] = useState(false);
  const [openFor, setOpenFor] = useState("");

  const prefs = usePrefs();
  const space = shared.find((x) => x.id === spaceId);
  const plan = space ? weekPlan(s, space, week, minHours, undefined, now) : [];
  // What is ticked for a poll and still on offer: a time that was planned or moved meanwhile is out, and counted out (WCW-251).
  const keyOf = (w: CandidateWindow) => `${w.kind}-${w.start}`;
  const isSame = (p: CandidateWindow, w: CandidateWindow) => !!space && stillTicked(s, space, minHours, p, w);
  const isPicked = (w: CandidateWindow) => picked.some((p) => isSame(p, w));
  // Looked up in their own week: a tick stays while you look at another one, so a poll can ask about both (WCW-253).
  const chosen = !space ? [] : picked.flatMap((p) => weekPlan(s, space, isoFromMs(Math.max(p.start, now)), minHours, undefined, now).flatMap((d) => d.windows).filter((w) => isSame(p, w)).slice(0, 1))
    .filter((w, i, all) => all.findIndex((x) => keyOf(x) === keyOf(w)) === i);
  const pollBarLeaving = useLeaving(chosen.length > 0, 200);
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
        <PageHeader back title={tr("Find time")} />
        <Card variant="purple">
          <EmptyState title={tr("You need a shared space first")} description={tr("Find time compares when people in a space are free.")} actions={<HStack gap={2} wrap="wrap"><Button variant="primary" label={tr("Create a space")} href="/app/spaces" /><Button variant="secondary" label={tr("Send a Free Together link")} href="/t" /></HStack>} />
        </Card>
      </VStack>
    );
  }

  const confirmed = plan.flatMap((d) => d.windows.filter((w) => w.kind === "confirmed"));
  const possible = plan.flatMap((d) => d.windows.filter((w) => w.kind === "possible"));
  const days = weekDays(week);
  const shownFor = `${space.id} ${week} ${minHours}`;
  // Times that wait for someone's answer: the first two, the rest on a tap (WCW-226). One more isn't worth a tap.
  const rest = possible.length > FIRST_POSSIBLE + 1 ? possible.length - FIRST_POSSIBLE : 0;
  const restShown = rest === 0 || openFor === shownFor;
  // Sleep after someone's night shift inside the days shown: cut out of every window by weekPlan.
  const weekFrom = dayBounds(days[0]).rangeStart;
  const weekTo = dayBounds(days[days.length - 1]).rangeEnd;
  const allSleeps = recoveryOf(participantsFor(s, space));
  const sleeps = allSleeps.filter((r) => r.end > now && r.end > weekFrom && r.start < weekTo);
  // Pro: the best hour to start in each shared window, and which window is the best bet.
  const goldenOf = (w: CandidateWindow) => goldenStart(w, minHours * 3_600_000, localHour, allSleeps);
  const golden = new Map(pro ? confirmed.map((w) => [keyOf(w), goldenOf(w)] as const) : []);
  const bestKey = [...golden.entries()].reduce<[string, number] | null>((b, [k, g]) => (g.score > 0 && (!b || g.score > b[1]) ? [k, g.score] : b), null)?.[0];
  // Set, never flip: a card may report the same change more than once.
  const setPick = (w: CandidateWindow, on: boolean) => setPicked((p) => [...p.filter((x) => !isSame(x, w)), ...(on ? [w] : [])]);
  const allWindows = [...confirmed, ...possible];
  // "Plan" and a vote both offer hours of the length looked for inside a free time, not all of its nine (WCW-252). Pro starts at the golden hour.
  const slotOf = (w: CandidateWindow) => {
    // Of a week that isn't on screen too: a time ticked there is still asked about at its golden hour.
    const g = pro && w.kind === "confirmed" ? goldenOf(w) : undefined;
    return g?.score ? { start: g.at, end: Math.min(w.end, g.at + Math.max(2, minHours) * 3_600_000) } : slotIn(s, space.id, w, { atLeast: minHours * 3_600_000 });
  };
  const voteOn = slotsToAsk(chosen, minHours * 3_600_000, slotOf, (w) => slotIn(s, space.id, w, { atLeast: minHours * 3_600_000 })).map((o) => ({ label: `${fmtDayShort(o.start)} ${fmtTimeRange(o.start, o.end)}`, ...o }));
  /** Puts the ticked times to a vote. The times under an open sheet can pass, or be planned on another phone: then it says so (WCW-251). */
  const addPoll = () => {
    try {
      // The question is what the plan will be called once the vote is closed.
      return actions.addPoll(space.id, question.trim() || tr("Time together"), voteOn);
    } catch (x) {
      setPollErr(x instanceof ActionError ? x.message : tr("Couldn’t save the poll."));
      return null;
    }
  };
  // The best bet the link showed, when it is in these days and Pro hasn't named a golden hour.
  const linkBest = !bestKey && space.id === initial?.id ? confirmed.find(holdsBest) : undefined;
  // "Fill in the question-mark squares" only when there are question marks to fill in. Those of somebody who has
  // joined are theirs to fill in: then the way on is to ask them (WCW-252).
  const cellOf = (memberId: string, i: number): CellState => (plan[i]?.confirmed ? "confirmed" : memberDay(s, space.id, memberId, days[i]));
  const cells = new Set<CellState>(space.members.flatMap((m) => days.map((_, i) => cellOf(m.id, i))));
  const open = space.members.filter((m) => days.some((_, i) => cellOf(m.id, i) === "unknown"));
  const mine = space.members.filter((m) => mayActFor(space, m.id));
  const canFill = open.some((m) => mine.includes(m));
  const toAsk = !canFill && open.length === 1 ? open[0] : undefined;
  const taken = confirmed.length === 0 && takenByPlans(s, space, week, minHours, now);
  // The way to start, not to do again: with one's own days filled in, the times below are the next step (WCW-252).
  const mineEmpty = days.every((_, i) => cellOf(ME, i) === "unknown");
  const who = (id: string) => (id === ME ? trc("person", "You") : memberName(s, id));
  const fill = (list: NewEntry[], body: string, empty: string) => fillWithUndo(showToast, list, body, empty);
  // The square after the one being edited: same person's next day, then the next person's first day.
  const nextCell = (() => {
    if (!editing) return null;
    const di = days.indexOf(editing.date);
    const mi = mine.findIndex((m) => m.id === editing.memberId);
    if (di < 0 || mi < 0) return null;
    if (di < days.length - 1) return { memberId: editing.memberId, date: days[di + 1] };
    if (mi < mine.length - 1) return { memberId: mine[mi + 1].id, date: days[0] };
    return null;
  })();

  // A window: tick it to put it in a poll (label and box are one big target), or plan it now.
  const windowCard = (w: CandidateWindow) => {
    const g = golden.get(keyOf(w));
    return (
      <Card key={keyOf(w)} variant={w.kind === "confirmed" ? "green" : "default"} padding={3} data-testid={keyOf(w) === bestKey ? "golden-best" : undefined}>
        {keyOf(w) === bestKey && <span className="golden-tag"><Badge variant="success" label={tr("Golden hour")} /></span>}
        <HStack justify="between" vAlign="center" gap={2}>
          <CheckboxInput
            label={`${fmtDayShort(w.start).replace(/ /g, "\u00a0")}\u00a0· ${fmtTimeRange(w.start, w.end, true)}`}
            description={`${fmtHours(w.end - w.start)}${unknownNote(s, space.id, w)}${g && g.score > 0 ? ` · ${tr("Best start {time}", { time: fmtTime(g.at) })}` : ""}`}
            value={isPicked(w)}
            onChange={(on) => setPick(w, on)}
          />
          <span className="no-shrink"><Button variant={w.kind === "confirmed" ? "primary" : "secondary"} size="md" label={tr("Plan")} onClick={() => setPlanning({ ...slotOf(w), within: w })} /></span>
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
      <PageHeader back title={tr("Find time")} subtitle={mine.length > 1 ? tr("Tap a square to say when someone is free or busy.") : tr("Tap a square to say when you’re free or busy.")} />

      {/* The hours that landed on a plan are often marked on this very page (WCW-252). */}
      <RescuePrompt s={s} now={now} onFindTime />

      {shared.length > 1 && (
        <HStack gap={2} className="scroll-row" role="group" aria-label={tr("Space")}>
          {shared.map((sp) => (
            <ToggleButton key={sp.id} label={spaceLabel(sp)} isPressed={sp.id === spaceId} icon={<span className={`swatch-dot hue-${hueFor(sp.kind)}`} aria-hidden />} onPressedChange={() => { setSpaceId(sp.id); setPicked([]); }}>{spaceLabel(sp)}</ToggleButton>
          ))}
        </HStack>
      )}

      {/* Kept from a link a moment ago: that time first, at the hours the link named, and not the four ways to fill in a week (WCW-252). */}
      {linkBest && (
        <Card variant="green" padding={3} data-testid="carried-best">
          <span className="golden-tag"><Badge variant="success" label={tr("Best bet")} /></span>
          <HStack justify="between" vAlign="center" gap={3}>
            <VStack gap={0.5}>
              <Text weight="semibold" hasTabularNumbers>{`${fmtDayShort(linkBest.start)} · ${fmtTimeRange(linkBest.start, linkBest.end, true)}`}</Text>
              {ideaFor(space.id) && <Text type="supporting" color="secondary">{ideaFor(space.id)}</Text>}
            </VStack>
            <span className="no-shrink"><Button variant="primary" size="md" label={tr("Plan")} onClick={() => { const start = Math.max(linkBest.start, carried.best!); setPlanning({ start, end: Math.min(linkBest.end, start + 2 * 3_600_000), within: linkBest }); }} /></span>
          </HStack>
        </Card>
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
            <IconButton size="lg" label={tr("Previous week")} variant="ghost" icon={<Icon icon="chevronLeft" />} isDisabled={week <= today} onClick={() => setWeek(addDays(week, -7))} />
            <Swap id={week}><Text weight="semibold" hasTabularNumbers>{week === today ? tr("Next 7 days") : fmtRange(days[0], days[6])}</Text></Swap>
            <IconButton size="lg" label={tr("Next week")} variant="ghost" icon={<Icon icon="chevronRight" />} onClick={() => setWeek(addDays(week, 7))} />
          </HStack>
          {space.members.length < 2 ? (
            <EmptyState isCompact title={tr("Add one more person")} description={tr("Find time compares at least two people in {space}.", { space: spaceLabel(space) })} actions={<Button variant="secondary" label={tr("Add people")} href={`/app/space?id=${space.id}&tab=people`} />} />
          ) : (
            // The arrows turn the week like a page (WCW-219). No swipe here: a finger on a square is a tap on it.
            <Swap id={space.id}><Pager id={week}>
              {(w) => {
                const shown = weekDays(w);
                const planned = w === week ? plan : weekPlan(s, space, w, minHours, undefined, now);
                return (
                  <div className="avail" role="table" aria-label={tr("{space} availability", { space: spaceLabel(space) })}>
                    <div role="row" className="avail-row">
                      <span role="columnheader" />
                      {shown.map((d) => (
                        <span key={d} role="columnheader" className="avail-dh"><span>{fmtWeekdayNarrow(d)}</span><strong>{Number(d.slice(8))}</strong></span>
                      ))}
                    </div>
                    {space.members.map((m) => (
                      <div key={m.id} role="row" className="avail-row">
                        <span role="rowheader" className="avail-who">{who(m.id)}</span>
                        {shown.map((d, i) => {
                          const st: CellState = planned[i]?.confirmed ? "confirmed" : memberDay(s, space.id, m.id, d);
                          return (
                            <button key={d} type="button" role="cell" className={`avail-cell is-${st}`} {...pressable} aria-label={mine.includes(m) ? tr("{who}, {date}: {state}. Edit", { who: who(m.id), date: fmtDateLong(d), state: tr(cellLabel[st]) }) : `${who(m.id)}, ${fmtDateLong(d)}: ${tr(cellLabel[st])}`} onClick={() => setEditing({ memberId: m.id, date: d })}>
                              {st === "confirmed" ? <Icon icon={glyph("check")} size="sm" /> : st === "unknown" ? "?" : null}
                            </button>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                );
              }}
            </Pager></Swap>
          )}
          {space.members.length >= 2 && (
            <>
            {/* What the squares mean: only the kinds that are on the page (WCW-226). */}
            <div aria-hidden className="avail-legend is-even">
              {cells.has("confirmed") && <span><i className="is-confirmed"><Icon icon={glyph("check")} size="sm" /></i>{tr("everyone free")}</span>}
              {cells.has("free") && <span><i className="is-free" />{tr("free")}</span>}
              {cells.has("mixed") && <span><i className="is-mixed" />{tr("partly free")}</span>}
              {cells.has("busy") && <span><i className="is-busy" />{tr("busy")}</span>}
              {cells.has("unknown") && <span><i className="is-unknown">?</i>{tr("unknown")}</span>}
            </div>
            {/* Four ways to fill the squares, side by side. The last one is for someone without the app:
                it stood in the header and in a paragraph of its own (WCW-226). */}
            <div className="fill-ways" role="group" aria-label={tr("Fill in faster")}>
              <Button variant={mineEmpty ? "primary" : "secondary"} label={tr("Paint my days")} icon={<Icon icon={glyph("pencil")} />} href={`/app/paint?space=${space.id}`} />
              <Button
                variant="secondary"
                label={tr("Repeat last week")}
                icon={<Icon icon={glyph("repeat")} />}
                onClick={() => {
                  const list = repeatLastWeek(s.availability, space.id, mine.map((m) => m.id), days);
                  const people = new Set(list.map((e) => e.memberId)).size;
                  const n = new Set(list.map((e) => `${e.memberId}-${isoFromMs(e.start)}`)).size;
                  fill(list, people > 1 ? trn(n, "Copied last week into {n} empty day for {people} people", "Copied last week into {n} empty days for {people} people", { people }) : trn(n, "Copied last week into {n} empty day", "Copied last week into {n} empty days"), tr("Nothing to repeat: last week is empty, or these days are already filled in."));
                }}
              />
              {CALENDAR_IMPORT && space.members.some((m) => m.id === ME) && (
                <Button variant="secondary" label={tr("Import my calendar")} icon={<Icon icon={glyph("download")} />} href="/app/import" />
              )}
              <span data-tour="free-together"><Button variant="secondary" label={tr("Ask with a link")} icon={<Icon icon={glyph("link")} />} href="/t" /></span>
            </div>
            </>
          )}
        </VStack>
      </Card>

      <HStack gap={3} vAlign="center" wrap="wrap" className="at-least">
        <Text type="label">{tr("At least")}</Text>
        <FitSegmented label={tr("Minimum length")} value={String(minHours)} onChange={(v) => setMinHours(Number(v))} options={[1, 2, 3, 4].map((h) => ({ value: String(h), label: fmtHours(h * 3_600_000) }))} />
      </HStack>

      <VStack gap={3} as="section" aria-labelledby="conf-h">
        <SectionHeader id="conf-h" title={tr("Everyone’s free")} action={confirmed.length ? <Badge variant="success" label={String(confirmed.length)} /> : undefined} />
        {/* It stays while you tick: the times under it mustn't move from under your thumb. */}
        {allWindows.length > 1 && (
          <Text type="supporting" color="secondary">{tr("Tap Plan to put one in the calendar, or tick two or more to let everyone vote.")}</Text>
        )}
        {!SIMPLIFY && pro && bestKey && (
          <Text type="supporting" color="secondary">{tr("Golden hour: when everyone is rested and it is not too late.")}</Text>
        )}
        {/* Another week, length or space: the new times come in where the old ones were. */}
        <Swap id={shownFor}>
        {confirmed.length === 0 ? (
          <Card variant="muted"><EmptyState isCompact title={taken ? tr("The time you share is already planned") : tr("No {hours} h overlap yet", { hours: minHours })} description={canFill ? tr("Fill in the question-mark squares above. Unknown never counts as free.") : open.length ? tr("Some days aren’t marked yet. Unknown never counts as free.") : taken ? tr("Try a shorter length or the next week.") : tr("Nobody is free at the same time on these days. Try a shorter length or the next week.")} actions={toAsk && <NudgeTimes name={toAsk.name} variant="secondary" />} /></Card>
        ) : (
          <VStack gap={2}>{confirmed.map(windowCard)}</VStack>
        )}
        </Swap>
        {sleeps.length > 0 && (
          <Text type="supporting" color="secondary" data-testid="sleep-note">{trn(RECOVERY_MS / 3_600_000, "The {n} hour after a night shift is left out for sleep, so it is never offered as time together.", "The {n} hours after a night shift are left out for sleep, so they are never offered as time together.")}</Text>
        )}
        {/* With Simplify on, the what-if is on the best bet; with no best bet yet it stays here so Pro never loses it. */}
        {pro && space.members.length >= 2 && (!SIMPLIFY || !bestKey) && (
          <span><Button variant="secondary" size="md" label={tr("What if…?")} onClick={() => setWhatIf(true)} /></span>
        )}
      </VStack>

      {COSTS_TOGETHER && confirmed.length > 0 && space.members.length > 1 && (() => {
        const w = confirmed.find((x) => keyOf(x) === bestKey) ?? confirmed[0];
        return <AffordableIdeas w={w} people={space.members.length} currency={spaceCurrency(s.expenses, space.id, s.profile.currency)} onPick={(title, hours, within) => { setPlanTitle(title); setPlanning({ ...slotIn(s, space.id, within, { exactly: hours * 3_600_000 }), within: w }); }} />;
      })()}

      {possible.length > 0 && (
        <VStack gap={3} as="section" aria-labelledby="poss-h">
          <SectionHeader id="poss-h" title={tr("Possible, not confirmed")} />
          <Swap id={shownFor}>
            <VStack gap={2}>
              {possible.slice(0, FIRST_POSSIBLE).map(windowCard)}
              {restShown && <VStack gap={2} className="swap-in">{possible.slice(FIRST_POSSIBLE).map(windowCard)}</VStack>}
            </VStack>
          </Swap>
          {!restShown && <HStack className="edge-start"><Button variant="ghost" label={trn(rest, "Show {n} more", "Show {n} more")} onClick={() => { haptic("tap"); setOpenFor(shownFor); }} /></HStack>}
        </VStack>
      )}

      {/* On Free this is a lock with the way to Pro: it waits for their first time together, as on Today (WCW-252). */}
      {space.members.length >= 2 && (pro || hasShared(s, space)) && (
        <VStack gap={3} as="section" aria-labelledby="tl-h">
          <SectionHeader id="tl-h" title={tr("Day by day")} />
          <Card padding={3}>
            <DayTimeline
              s={s}
              space={space}
              days={days}
              who={who}
              onPlan={(title, start, end, within) => { setPlanTitle(title); setPlanning({ start, end, within }); }}
            />
          </Card>
        </VStack>
      )}

      {(chosen.length > 0 || pollBarLeaving) && (
        <div className="floating" data-leaving={chosen.length ? undefined : ""} inert={!chosen.length}>
          <Keep frozen={!chosen.length}>
            <Button
              variant="primary"
              size="lg"
              width="100%"
              elevation="high"
              isDisabled={voteOn.length < 2}
              label={voteOn.length < 2 ? tr("Pick one more time for a poll") : trn(voteOn.length, "Create a poll with {n} time", "Create a poll with {n} times")}
              onClick={() => { setPollErr(""); setQuestion((q) => q || ideaFor(space.id)); setPolling(true); }}
            />
          </Keep>
        </div>
      )}

      <BottomSheet isOpen={!!editing} onOpenChange={(o) => !o && setEditing(null)} label={tr("Free or busy")} height="hug" padding={4}>
        {editing && (
          <VStack gap={4}>
            <VStack gap={0.5}>
              <Heading level={2}>{who(editing.memberId)}</Heading>
              <Text color="secondary">{fmtDateLong(editing.date)}</Text>
            </VStack>
            {!mayActFor(space, editing.memberId) ? (
              <TheirDay s={s} spaceId={space.id} memberId={editing.memberId} date={editing.date} />
            ) : <>
            {editing.memberId !== ME && (
              <Button variant="secondary" size="md" label={tr("Paint {who}’s days", { who: who(editing.memberId) })} icon={<Icon icon={glyph("pencil")} />} href={`/app/paint?space=${space.id}&member=${encodeURIComponent(editing.memberId)}`} />
            )}
            <AvailabilityEditor key={`${editing.memberId}-${editing.date}`} s={s} spaceId={space.id} memberId={editing.memberId} date={editing.date} />
            {editing.date < days[days.length - 1] && (
              <Button
                variant="ghost"
                size="md"
                label={tr("Copy to the rest of the week")}
                onClick={() => {
                  const list = copyDayForward(s.availability, space.id, editing.memberId, editing.date, days);
                  // Done with this person's week: close so the toast (and its Undo) isn't over the sheet.
                  if (list.length) setEditing(null);
                  const n = new Set(list.map((e) => isoFromMs(e.start))).size;
                  fill(list, trn(n, "Copied to {n} more day", "Copied to {n} more days"), tr("Nothing to copy: add a time to this day first, or the later days are already filled in."));
                }}
              />
            )}
            </>}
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

      <FormSheet isOpen={!!planning} onOpenChange={(o) => { if (!o) { setPlanning(null); setPlanTitle(""); } }} label={tr("Plan it")} height="hug" padding={4}>
        {planning && (
          <PlanForm
            key={`${planning.start}-${planTitle}`}
            s={s}
            spaceId={space.id}
            w={planning}
            initialTitle={planTitle || ideaFor(space.id)}
            onSubmit={(title, start, end) => {
              const id = addPlan({ spaceId: space.id, title, start, end, allDay: false });
              countStep("plan_from_overlap");
              setPlanning(null);
              setPlanTitle("");
              ideaUsed(space.id);
              celebrate();
              // Nobody but me sees it until they have joined: it says so, with the invite that is there for it (WCW-252).
              const away = cloudEnabled ? notJoined(space) : [], alone = away.length > 0 && !othersWithAccount(space).size;
              const dismiss = showToast({
                body: !alone ? tr("“{title}” is in the calendar", { title }) : away.length === 1 ? tr("“{title}” is in the calendar. {name} sees it once they join.", { title, name: away[0].name }) : tr("“{title}” is in the calendar. The others see it once they join.", { title }),
                endContent: (
                  <HStack gap={1}>
                    <Button label={tr("Undo")} variant="ghost" size="md" onClick={() => { actions.deleteEvent(id); dismiss(); }} />
                    {alone
                      ? <Button label={tr("Invite")} variant="ghost" size="md" onClick={() => { dismiss(); if (s.cloud && space.owner === ME && away.length === 1) openInvite(space.id, away[0].id); else router.push(`/app/space?id=${space.id}&tab=people`); }} />
                      : <Button label={tr("View")} variant="ghost" size="md" onClick={() => { dismiss(); router.push(`/app/calendar?date=${isoFromMs(start)}`); }} />}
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
            const id = addPoll();
            if (!id) return;
            setPolling(false);
            setPicked([]);
            pollWithUndo(showToast, id, space, () => router.push(`/app/space?id=${space.id}&tab=polls`));
          }}
        >
          <VStack gap={4}>
            <Heading level={2}>{tr("New date poll")}</Heading>
            <TextInput label={tr("What’s the plan?")} value={question} onChange={setQuestion} placeholder={tr("Dinner, walk, movie night…")} />
            <VStack gap={1} data-testid="poll-times">
              {voteOn.map((o) => <Text key={o.label} hasTabularNumbers>{o.label}</Text>)}
              <Text type="supporting" color="secondary">{trn(voteOn.length, "{n} time from Find time. The winner goes straight into the calendar.", "{n} times from Find time. The winner goes straight into the calendar.")}</Text>
            </VStack>
            {pollErr && <div role="alert"><Banner status="error" title={pollErr} /></div>}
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

/** Says that the poll is there, with Undo and the way to it. */
function pollWithUndo(showToast: ReturnType<typeof useToast>, id: string, space: NonNullable<Parameters<typeof pollAdded>[0]>, view: () => void) {
  const dismiss = showToast({
    body: pollAdded(space),
    endContent: (
      <HStack gap={1}>
        <Button label={tr("Undo")} variant="ghost" size="md" onClick={() => { actions.deletePoll(id); dismiss(); }} />
        <Button label={tr("View")} variant="ghost" size="md" onClick={() => { dismiss(); view(); }} />
      </HStack>
    ),
  });
}

/** Hours to plan, and the free ones they were suggested in: those can be longer on both sides. */
interface Offer { start: number; end: number; within: { start: number; end: number } }

function PlanForm({ s, spaceId, w, initialTitle = "", onSubmit }: { s: State; spaceId: string; w: Offer; initialTitle?: string; onSubmit: (title: string, start: number, end: number) => void }) {
  const [title, setTitle] = useState(initialTitle);
  const [from, setFrom] = useState(hhmmFromMs(w.start));
  const [to, setTo] = useState(hhmmFromMs(w.end));
  const [endPicked, setEndPicked] = useState(false);
  const [err, setErr] = useState("");
  const now = useNow();
  // The sheet names the evening; the golden hour can lie on the morning after it.
  const iso = dayPicked(w.within, from, w.start, now), after = iso !== isoFromMs(w.within.start);
  // The offered hours are open; moved ones may run into a plan (WCW-247). Nothing to say while the end is before the start.
  const iv = intervalFrom(iso, from, to);
  // Hours that were offered can be planned to their end, also when that is in the morning. Moving only From past To means no such night (WCW-251).
  const early = endsTooEarly(from, to) && !(endPicked && iv.end <= w.within.end && iv.end - iv.start <= LONGEST_NIGHT * 3_600_000);
  const over = early ? { plans: [], busy: [] } : { plans: plansDuring(s, spaceId, iv.start, iv.end), busy: busyDuring(s, spaceId, iv.start, iv.end) };
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (early) return setErr(tr("End after it starts (or before 06:00 for overnight)."));
        onSubmit(title.trim() || tr("Time together"), iv.start, iv.end);
      }}
    >
      <VStack gap={4}>
        <VStack gap={0.5}>
          <Heading level={2}>{tr("Plan it")}</Heading>
          <Text color="secondary" hasTabularNumbers>{tr("{day} · free {time}", { day: fmtDayShort(w.within.start), time: fmtTimeRange(w.within.start, w.within.end) })}</Text>
        </VStack>
        <TextInput label={tr("What’s the plan?")} value={title} onChange={setTitle} placeholder={tr("Dinner, walk, movie night…")} hasAutoFocus />
        <HStack gap={3}>
          <TimeInput label={tr("From")} value={asTime(from)} onChange={(v) => { if (v) { setFrom(v); setErr(""); } }} width="100%" hourFormat={clockFormat()} />
          <TimeInput label={tr("To")} value={asTime(to)} onChange={(v) => { if (v) { setTo(v); setEndPicked(true); setErr(""); } }} width="100%" hourFormat={clockFormat()} />
        </HStack>
        {/* The sheet names the evening; hours after midnight are on the day after it. */}
        {after && !early && <Text color="secondary" hasTabularNumbers data-testid="plan-day">{`${fmtDayShort(iv.start)} · ${fmtTimeRange(iv.start, iv.end)}`}</Text>}
        {err && <div role="alert"><Banner status="error" title={err} /></div>}
        <BookedNote s={s} {...over} />
        <Button type="submit" variant="primary" size="lg" width="100%" label={over.plans.length || over.busy.length ? tr("Add anyway") : tr("Add to calendar")} />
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

interface DayOf { s: State; spaceId: string; memberId: string; date: string }

/** What somebody has said about a day, by the clock. */
function entriesOf({ s, spaceId, memberId, date }: DayOf) {
  const { rangeStart, rangeEnd } = dayBounds(date);
  return s.availability
    .filter((a) => a.spaceId === spaceId && a.memberId === memberId && a.end > rangeStart && a.start < rangeEnd)
    .sort((a, b) => a.start - b.start);
}

/** The day of somebody who has joined: what they said, and the way to ask them for more (WCW-252). */
function TheirDay(day: DayOf) {
  const name = memberName(day.s, day.memberId);
  return (
    <VStack gap={4} data-testid="their-day">
      <DayEntries entries={entriesOf(day)} />
      <Text color="secondary" textWrap="pretty">{tr("Only {name} can mark these days", { name })}</Text>
      <NudgeTimes name={name} variant="secondary" size="lg" width="100%" />
    </VStack>
  );
}

function DayEntries({ entries, note, onRemove }: { entries: AvailabilityEntry[]; note?: (a: AvailabilityEntry) => string | undefined; /** only where the days are yours to change */ onRemove?: (id: string) => void }) {
  if (!entries.length) return <Text color="secondary">{tr("Nothing shared for this day yet, so it counts as unknown.")}</Text>;
  return (
    <Card padding={0}>
      <List hasDividers density="compact">
        {entries.map((a) => (
          <ListItem
            key={a.id}
            startContent={<Badge variant={a.status === "free" ? "success" : "warning"} label={a.status === "free" ? tr("Free") : tr("Busy")} />}
            label={<Text hasTabularNumbers>{fmtTime(a.start)}–{fmtTime(a.end)}</Text>}
            description={note?.(a)}
            endContent={onRemove && <IconButton label={tr("Remove")} variant="ghost" size="lg" icon={<Icon icon={glyph("x")} />} onClick={() => onRemove(a.id)} />}
          />
        ))}
      </List>
    </Card>
  );
}

function AvailabilityEditor({ s, spaceId, memberId, date }: DayOf) {
  const [from, setFrom] = useState("09:00");
  const [to, setTo] = useState("17:00");
  const [status, setStatus] = useState<"free" | "busy">("free");
  const [err, setErr] = useState("");
  // Busy times brought in from a calendar file or rota (WCW-198) are marked, so they can be told apart.
  const imports = useImports();
  const imported = new Set(imports.flatMap((r) => r.entryIds));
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
          <button key={p.label} type="button" className={`preset-tile is-${p.status}`} {...pressable} onClick={() => add(p.from, p.to, p.status)}>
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
          <TimeInput label={tr("From")} value={asTime(from)} onChange={(v) => v && setFrom(v)} width="100%" hourFormat={clockFormat()} />
          <TimeInput label={tr("To")} value={asTime(to)} onChange={(v) => v && setTo(v)} width="100%" hourFormat={clockFormat()} />
          <span className="no-shrink"><Button variant="primary" label={tr("Add")} onClick={() => add(from, to, status)} /></span>
        </HStack>
        {err && <div role="alert"><Banner status="error" title={err} /></div>}
        <Text type="supporting" color="secondary">{tr("An end before the start runs past midnight. Only “free” or “busy” is shared, never what you’re doing.")}</Text>
      </VStack>
      <DayEntries entries={entriesOf({ s, spaceId, memberId, date })} note={(a) => (imported.has(a.id) ? tr("Imported") : undefined)} onRemove={actions.deleteAvailability} />
    </VStack>
  );
}

/**
 * Whose word a window still waits for: "· you haven't marked these hours", "· no times yet from Jamie or you".
 * Somebody who gave a part of it did say something: then it is the rest that is missing (WCW-252).
 */
function unknownNote(s: State, spaceId: string, w: CandidateWindow): string {
  const ids = w.unknownParticipants;
  if (!ids.length) return "";
  const part = ids.some((id) => s.availability.some((a) => a.spaceId === spaceId && a.memberId === id && a.end > w.start && a.start < w.end));
  if (ids.length === 1 && ids[0] === ME) return ` · ${part ? tr("you haven’t marked all of these hours") : tr("you haven’t marked these hours")}`;
  if (ids.length === 1 && part) return ` · ${tr("{who} hasn’t marked all of these hours", { who: memberName(s, ids[0]) })}`;
  const names = [...ids.filter((id) => id !== ME).map((id) => memberName(s, id)), ...(ids.includes(ME) ? [trc("person", "you")] : [])];
  const list = (type: "conjunction" | "disjunction") => (typeof Intl.ListFormat === "function" ? new Intl.ListFormat(formatLocale(), { type }).format(names) : names.join(", "));
  return ` · ${part ? tr("not all of these hours are marked yet: {who}", { who: list("conjunction") }) : tr("no times yet from {who}", { who: list("disjunction") })}`;
}
