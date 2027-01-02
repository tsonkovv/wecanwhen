"use client";
/**
 * The "Add" forms, built from Astryx inputs. Each saves straight to the
 * on-device store (optimistic: it is there the moment you tap) and reports what
 * it added so the sheet can confirm it with a toast that offers View and Undo.
 * Inputs are forgiving (Postel's law): "2 oat milk, bread" becomes two items with
 * a quantity, amounts accept "12,50", "€ 1 234,50" or "1,234.50" and show what
 * was understood before saving.
 */
import { countStep } from "@/lib/togetherCount";
import { notifyMoment } from "@/lib/push";
import { Fragment, useMemo, useState, type ReactNode } from "react";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Collapsible } from "@astryxdesign/core/Collapsible";
import { DateInput } from "@astryxdesign/core/DateInput";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Selector } from "@astryxdesign/core/Selector";
import { Switch } from "@astryxdesign/core/Switch";
import { Text } from "@astryxdesign/core/Text";
import { TextArea } from "@astryxdesign/core/TextArea";
import { TextInput } from "@astryxdesign/core/TextInput";
import { TimeInput } from "@astryxdesign/core/TimeInput";
import { ToggleButton } from "@astryxdesign/core/ToggleButton";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { useToast } from "@/components/ui/toast";
import { asDate, asTime } from "@/components/ui/dateTypes";
import { defaultSpaceId } from "@/components/app/SpaceSwitcher";
import { correctCost } from "@/lib/askAnswer";
import { addDays, atLocal, clockFormat, daysFrom, endsTooEarly, fmtDateShort, fmtDayShort, fmtWeekdayShort, fmtTime, hhmmFromMs, intervalFrom, isoFromMs, movedPlan, todayISO } from "@/lib/dates";
import { asksForDate, optionIdeas, questionIdeas } from "@/lib/domain/pollIdeas";
import { dayOf, nextWeekday, parseQuickExpense, parseQuickPlan, parseQuickTask, removeSpans, stillAhead, usualSlot, type QuickPlan, type QuickSpan, type QuickTask, type QuickTaskSpan, type RepeatPick } from "@/lib/domain/quickEntry";
import { amountText, formatMoney, parseAmountMinor, splitEqually, type Currency } from "@/lib/domain/money";
import { costLine, lineByKey, MAX_LINES, missingPresets, monthOf, OTHER_ID, sameLine, splitByItems, type BudgetCategory } from "@/lib/domain/budget";
import { costsIn } from "@/lib/domain/budgetInsights";
import { billOf, sameBill } from "@/lib/domain/bill";
import { type RepeatUnit } from "@/lib/domain/repeat";
import { clean, DEFAULT_MINS, LENGTHS, LIMITS, TASK_KINDS } from "@/lib/domain/taskDetails";
import { taskKindText } from "@/lib/kindText";
import { useCanAddDetails } from "@/lib/taskPro";
import { useSpacePro } from "@/lib/todayPro";
import { downloadPlanIcs, savedCopy } from "@/lib/calendarFile";
import { KIND_ICON } from "./kinds";
import { BookedNote } from "./BookedNote";
import { BuyAgain } from "./BuyAgain";
import { Form, useEditing, useField } from "./Form";
import { ideaFor, ideaUsed } from "@/lib/keptIdea";
import { pollAdded } from "@/lib/nudge";
import { busyDuring, plansDuring } from "@/lib/plan";
import { addPlan, answersAt, changePlan } from "@/lib/savePlan";
import { ReminderForm } from "@/components/app/remind/ReminderForm";
import { ChipRow, ChipStrip, IdeaRows, QtyPicker, SpaceChoice } from "./Chips";
import { CategoryRow } from "./CategoryRow";
import { CURRENCY_OPTIONS } from "./currencies";
import { fullText, NewCategoryField, readNew, type NewCategory } from "./NewCategory";
import { nobodyYet, SplitWith, withPeople, type Newcomer } from "./SplitWith";
import { PaidByRow, usePersonLabel, useTakers, WhenRow } from "./CostParts";
import { monthName } from "@/components/app/budget/read";
import { countOf, withCount } from "@/lib/domain/qty";
import { sinceOpened, votesClearedBy, type OptionDraft } from "@/lib/domain/pollEdit";
import { ActionError, actions, FORMER_MEMBER, getState, memberBlock, memberRemovalBlock, spaceById, ME, parseQty, type Expense, type State } from "@/lib/store";
import { noSeatText, useSyncStatus } from "@/lib/cloud/sync";
import { spaceCurrency, splitBetween } from "@/lib/domain/costs";
import { COSTS_TOGETHER } from "@/lib/domain/costsTogether";
import { PlanCostForm, planSplit, TurnHint } from "@/components/app/costs/PlanCost";
import { MiniReceipt } from "@/components/app/costs/MiniReceipt";
import { haptic, weekStartDay } from "@/lib/prefs";
import { formatLocale, msg, tr, trc, trn } from "@/lib/i18n";
import { spaceLabel } from "@/lib/spaceName";
import { repeatText } from "@/lib/repeatText";

/** "45 min", "1 h 30 min" in the app language. */
const lengthText = (mins: number) => {
  const h = Math.floor(mins / 60), m = mins % 60;
  return mins < 60 ? tr("{m} min", { m }) : m ? tr("{h} h {m} min", { h, m }) : tr("{h} h", { h });
};

export type AddKind = "event" | "task" | "shopping" | "poll" | "expense" | "note" | "reminder";
export type Added = { message: string; href: string; undo?: () => void; celebrate?: boolean; /** The new item's id, when saving takes you to its list (WCW-216). */ landOn?: string; /** A cost that is split: its receipt can be shared from the message (WCW-228). */ receipt?: string; /** Saved with "Add and share the receipt": it opens right away (WCW-244). */ share?: boolean; /** A plan at another time: the others said yes to the old one, so the message offers to tell them (WCW-252). */ moved?: string; /** What is new, for asking the others about it (WCW-259). */ ids?: string[] };
export type AddOptions = {
  date?: string;
  spaceId?: string;
  /** Expense from a plan (WCW-052): what it was for, and who to split it between (the people going). */
  title?: string;
  among?: string[];
  /** Opened with "Split a bill": it asks who with from the start (WCW-244). */
  split?: boolean;
  /** A cost for this category of the budget (a `categoryKey`, WCW-227): only the amount is still needed. */
  category?: string;
  /** Open an existing to-do to see and change its details (WCW-058). */
  taskId?: string;
  /** Open an existing plan, cost or shopping item to change it (WCW-069). */
  eventId?: string;
  expenseId?: string;
  shopId?: string;
  pollId?: string;
  noteId?: string;
  /** A cost from this plan (WCW-217): only the amount is asked; the plan knows the name, the day and who was there. */
  planId?: string;
  /** A ready-made long-term reminder (REMINDER_IDEAS) to start the form from (WCW-224). */
  idea?: string;
  /** Opened from a card that shows the result itself (the budget): saving stays there. */
  stay?: boolean;
  /** Opened from inside a space (its tab): the space is given, so the form doesn't ask. */
  inSpace?: boolean;
  /** The day in view when the sheet opened (the calendar, WCW-247): where a new plan or to-do starts, until another day is typed or picked. */
  day?: string;
  /** Plan in a free stretch (Today by hour, WCW-066): start and end as HH:MM on `date`. */
  from?: string;
  to?: string;
  /** What Drop it in read (WCW-259), so "More options" opens the form filled in. */
  allDay?: boolean;
  repeat?: RepeatPick;
  who?: string;
  time?: string;
  items?: string;
  answers?: Omit<OptionDraft, "from">[];
  amount?: string;
  currency?: Currency;
  /** The card had "Ask" on: the others are asked about it once it is added. */
  ask?: boolean;
  /** Opened from a shown free time together (Today countdown, Timeline): saving counts overlap → plan (roadmap A3). */
  fromOverlap?: boolean;
};
export type FormProps = { s: State; opts: AddOptions; onDone: (a: Added) => void; /** Puts the form away when a button in it leads to another page. Not needed where the form is the page. */ onLeave?: () => void };

export function AddForm({ kind, ...p }: FormProps & { kind: AddKind }) {
  switch (kind) {
    case "event": return <EventForm {...p} />;
    case "task": return <TaskForm {...p} />;
    case "shopping": return p.opts.shopId ? <ShopItemForm {...p} /> : <ShoppingForm {...p} />;
    case "poll": return <PollForm {...p} />;
    case "expense": return COSTS_TOGETHER && p.opts.planId ? <PlanExpense {...p} /> : <ExpenseForm {...p} />;
    case "note": return <NoteForm {...p} />;
    case "reminder": return <ReminderForm {...p} />;
  }
}

const nameOf = (s: State, id: string) => (id === ME ? trc("person", "Me") : s.spaces.flatMap((x) => x.members).find((m) => m.id === id)?.name ?? FORMER_MEMBER);

/** What the line was read as: tap to take it out again (the words leave the line too). */
function ReadChip({ icon, label, from, onRemove }: { icon: ReactNode; label: string; from: string; onRemove: () => void }) {
  return (
    <span className="quick-chip">
      <Button variant="secondary" icon={icon} label={tr("{label}, from “{from}”. Remove", { label, from: from.trim() })} endContent={<Icon icon={glyph("x")} />} onClick={() => { haptic("tap"); onRemove(); }}>
        {label}
      </Button>
    </span>
  );
}

/** A time in these forms, on the clock the app writes in, like the fields under it (WCW-251). Any winter day will do: no clock skips an hour then. */
const clockText = (hhmm: string) => fmtTime(atLocal("2026-01-05", hhmm));

const typedTime = (x: QuickPlan) => (x.allDay ? "all day" : x.timeGuessed || !x.from ? "" : `${x.from}-${x.to}`);
const typedDay = (x: QuickPlan) => (x.dateGuessed ? undefined : x.date);
type Pick = { date?: string; from?: string; to?: string; allDay?: boolean };
export const SLOT_CHIPS: { label: string; from: string; to: string }[] = [
  { label: msg("Morning"), from: "09:00", to: "12:00" },
  { label: msg("Lunch"), from: "12:30", to: "13:30" },
  { label: msg("Afternoon"), from: "15:00", to: "17:00" },
  { label: msg("Evening"), from: "19:00", to: "21:00" },
];

/**
 * New plan (WCW-069). One line does most of it: "Dinner Fri 7pm" sets the day and the
 * time as you type, and shows what it understood as chips you can take off again.
 * Day and time chips cover the usual picks in one tap; the pickers stay for the rest.
 * Whatever you touched last wins: picking a day after typing "Fri" keeps your pick.
 */
function EventForm({ s, opts, onDone }: FormProps) {
  // The clock when the sheet opened: enough for "later today", and keeps render pure.
  const [{ today, now }] = useState(() => ({ today: todayISO(), now: hhmmFromMs(Date.now()) }));
  // Changing a saved plan: its name is not read for days and times.
  const { editing, isGone } = useEditing(opts.eventId ? s.events.find((e) => e.id === opts.eventId) : undefined);
  const [spaceId, setSpaceId] = useState(editing?.spaceId ?? opts.spaceId ?? defaultSpaceId(s));
  // A free stretch picked on Today (WCW-066) arrives as a day, a from and a to: kept as picks. Today itself is
  // only where the form starts: a time typed there that has passed still means tomorrow, as with + (WCW-251).
  // One that comes from a week kept from a link knows what it is for (WCW-252).
  const [idea] = useState(() => (opts.fromOverlap && !opts.title ? ideaFor(spaceId) : ""));
  const [line, setLine] = useField(editing?.title ?? opts.title ?? idea);
  const [pick, setPick] = useState<Pick>(() => editing
    ? {} // only what is picked here: the rest is as the plan stands
    : { date: opts.date === today && !idea ? undefined : opts.date, ...(opts.from && opts.to ? { from: opts.from, to: opts.to } : {}), ...(opts.allDay ? { allDay: true } : {}) });
  const [err, setErr] = useState("");
  const parsed = useMemo(() => parseQuickPlan(line, today, now), [line, today, now]);
  const q: QuickPlan = editing ? { title: line, spans: [] } : parsed;
  const usual = useMemo(
    () => usualSlot([...s.events].filter((e) => !e.allDay).sort((a, b) => b.start - a.start).map((e) => ({ from: hhmmFromMs(e.start), to: hhmmFromMs(e.end) }))),
    [s.events],
  );
  // The day it was opened for: a time typed on its own leaves it alone, a typed day replaces it, and taken out again it is back.
  const dayIn = (x: QuickPlan) => dayOf(x, opts.date ?? opts.day, today);
  // A saved plan is when it stands now until something is picked here: somebody may move it while the form is open (WCW-268).
  const stands: Pick = !editing ? {} : editing.allDay ? { date: isoFromMs(editing.start), allDay: true } : { date: isoFromMs(editing.start), from: hhmmFromMs(editing.start), to: hhmmFromMs(editing.end), allDay: false };
  const own = editing && !Object.keys(pick).length ? editing : undefined;
  const date = pick.date ?? stands.date ?? dayIn(q) ?? today;
  const allDay = pick.allDay ?? stands.allDay ?? q.allDay ?? false;
  const fallback = stillAhead(usual, date === today, now);
  const from = pick.from ?? stands.from ?? q.from ?? fallback.from;
  const to = pick.to ?? stands.to ?? q.to ?? fallback.to;
  const title = (q.title || line).trim();
  // A plan over midnight keeps the day it ends on; on one of a day and more a time chip means its own hours (WCW-251).
  const [oneDay, setOneDay] = useState(false);
  const moved = useMemo(() => (allDay || oneDay || !editing || editing.allDay ? undefined : movedPlan(editing, date, from, to)), [allDay, oneDay, editing, date, from, to]);
  const days = moved && moved.end - moved.start >= 24 * 3_600_000 ? moved : undefined;
  const early = !own && !allDay && !moved && endsTooEarly(from, to);
  // What is in the calendar at that time already (WCW-247), and who is busy then (WCW-252). Nothing to say while the end is before the start.
  const over = useMemo(() => {
    if (allDay || early) return { plans: [], busy: [] };
    const iv = own ?? moved ?? intervalFrom(date, from, to);
    return { plans: plansDuring(s, spaceId, iv.start, iv.end, opts.eventId), busy: busyDuring(s, spaceId, iv.start, iv.end, editing && answersAt(editing, iv)) };
  }, [s, spaceId, date, from, to, allDay, early, moved, opts.eventId, editing, own]);

  const type = (v: string) => {
    const next = editing ? q : parseQuickPlan(v, today, now);
    // Typing a new day or time takes over from an earlier pick; the pickers win otherwise.
    setPick((p) => ({
      ...p,
      ...(typedDay(next) !== typedDay(q) ? { date: undefined } : {}),
      // A guessed slot ("dinner" → 19:00) never overrides a time you picked.
      ...(typedTime(next) !== typedTime(q) ? { from: undefined, to: undefined, allDay: undefined } : {}),
    }));
    setLine(v);
    setErr("");
  };
  const unread = (span: QuickSpan) => type(removeSpans(line, [span]).trim());
  // Today, slots that are already over drop out; a household habit gets its own chip.
  const slotChips = [
    ...(usual.from !== "18:00" && !SLOT_CHIPS.some((c) => c.from === usual.from && c.to === usual.to) ? [{ label: tr("Usual {time}", { time: clockText(usual.from) }), ...usual }] : []),
    ...SLOT_CHIPS,
  ].filter((c) => date !== today || c.to > now || (from === c.from && to === c.to));
  const dayChips = [today, addDays(today, 1), ...[6, 0].map((wd) => nextWeekday(today, wd))].filter((d, i, a) => a.indexOf(d) === i);
  const dayChipLabel = (d: string) => (d === today ? tr("Today") : d === addDays(today, 1) ? tr("Tomorrow") : fmtWeekdayShort(d));

  return (
    <Form
      submit={over.plans.length || over.busy.length ? (editing ? tr("Save anyway") : tr("Add anyway")) : editing ? tr("Save") : tr("Add plan")}
      isGone={isGone}
      onSubmit={() => {
        if (!title) return setErr(line.trim() ? tr("Add what the plan is, like “Dinner”.") : tr("Give the plan a name."));
        if (early) return setErr(tr("End after it starts (or before 06:00 for overnight)."));
        // Whole days stay as many as they were.
        const iv = own ? { start: own.start, end: own.end } : allDay ? daysFrom(date, editing?.allDay ? editing : { start: 0, end: 0 }) : moved ?? intervalFrom(date, from, to);
        const t = title.charAt(0).toUpperCase() + title.slice(1);
        if (editing) {
          // Same plan, same id: where it came from stays with it, and who's in too while its time does.
          const { moved: isMoved, undo } = changePlan(editing, { ...editing, title: t, allDay, ...iv });
          const isShared = (spaceById(s, spaceId)?.members.length ?? 0) > 1;
          return onDone({ message: tr("Saved “{title}”", { title: t }), href: `/app/calendar?date=${date}`, undo, moved: isMoved && isShared ? editing.id : undefined });
        }
        const id = addPlan({ spaceId, title: t, allDay, ...iv });
        if (opts.fromOverlap) countStep("plan_from_overlap");
        ideaUsed(spaceId);
        notifyMoment("plan");
        onDone({ message: tr("“{title}” is in the calendar", { title: t }), href: `/app/calendar?date=${date}`, undo: () => actions.deleteEvent(id), celebrate: true, ids: [id] });
      }}
    >
      <VStack gap={2}>
        <TextInput
          label={tr("What")}
          value={line}
          onChange={type}
          placeholder={tr("Dinner Fri 7pm")}
          description={editing || q.spans.length || q.timeGuessed ? undefined : tr("Add a day or time to the name and it fills in below.")}
          hasAutoFocus={!editing}
          enterKeyHint="done"
          autoComplete="off"
          status={err ? { type: "error", message: err } : undefined}
        />
        {(q.spans.length > 0 || q.timeGuessed) && (
          <HStack gap={2} wrap="wrap" vAlign="center" aria-live="polite">
            {q.spans.map((sp) => (
              <Fragment key={`${sp.kind}-${line.slice(sp.start, sp.end)}`}>
                <ReadChip icon={<Icon icon={glyph(sp.kind === "day" ? "calendar" : "clock")} />} label={sp.kind === "day" ? fmtDateShort(q.date!) : sp.kind === "allDay" ? tr("All day") : `${clockText(q.from!)}–${clockText(q.to!)}`} from={line.slice(sp.start, sp.end)} onRemove={() => unread(sp)} />
              </Fragment>
            ))}
            {q.timeGuessed && pick.from === undefined && (
              <span className="quick-chip"><Text type="supporting" color="secondary" hasTabularNumbers>{tr("Usually {from}–{to}", { from: clockText(q.from!), to: clockText(q.to!) })}</Text></span>
            )}
          </HStack>
        )}
      </VStack>
      {!editing && !opts.inSpace && <SpaceChoice s={s} value={spaceId} onChange={setSpaceId} />}
      <VStack gap={2}>
        <DateInput label={tr("Day")} value={asDate(date)} onChange={(v) => v && setPick((p) => ({ ...p, date: v }))} format="date_weekday" weekStartsOn={weekStartDay()} />
        <ChipStrip>
          <HStack gap={2} role="group" aria-label={tr("Quick days")}>
          {dayChips.map((d) => (
            <ToggleButton key={d} label={dayChipLabel(d)} isPressed={date === d} onPressedChange={() => { haptic("tap"); setPick((p) => ({ ...p, date: d })); }} />
          ))}
          </HStack>
        </ChipStrip>
      </VStack>
      <VStack gap={2}>
        <ChipStrip>
          <HStack gap={2} role="group" aria-label={tr("Quick times")}>
          {slotChips.map((c) => (
            <ToggleButton key={c.label} label={tr(c.label)} isPressed={!allDay && !days && from === c.from && to === c.to} onPressedChange={() => { haptic("tap"); if (days) setOneDay(true); setPick((p) => ({ ...p, from: c.from, to: c.to, allDay: false })); }} />
          ))}
          <ToggleButton label={tr("All day")} isPressed={allDay} onPressedChange={(on) => { haptic("tap"); setPick((p) => ({ ...p, allDay: on })); }} />
          </HStack>
        </ChipStrip>
        {!allDay && (
          <HStack gap={3}>
            <TimeInput label={tr("From")} value={asTime(from)} onChange={(v) => v && setPick((p) => ({ ...p, from: v, to: p.to ?? to, allDay: false }))} width="100%" hourFormat={clockFormat()} />
            <TimeInput label={tr("To")} value={asTime(to)} onChange={(v) => v && setPick((p) => ({ ...p, to: v, from: p.from ?? from, allDay: false }))} width="100%" hourFormat={clockFormat()} />
          </HStack>
        )}
        {days && <Text color="secondary" hasTabularNumbers data-testid="plan-days">{`${fmtDayShort(days.start)} ${fmtTime(days.start)} – ${fmtDayShort(days.end)} ${fmtTime(days.end)}`}</Text>}
      </VStack>
      <BookedNote s={s} {...over} />
    </Form>
  );
}

function TaskForm({ s, opts, onDone }: FormProps) {
  const { editing, isGone } = useEditing(opts.taskId ? s.tasks.find((t) => t.id === opts.taskId) : undefined);
  const d = editing ? clean(editing as unknown as Record<string, unknown> & { due?: string }) : {};
  const [spaceId, setSpaceId] = useState(editing?.spaceId ?? opts.spaceId ?? defaultSpaceId(s));
  const labelOf = usePersonLabel(s);
  const toast = useToast();
  const [{ today, now }] = useState(() => ({ today: todayISO(), now: hhmmFromMs(Date.now()) }));
  // A line handed in (a suggestion chip, "Bins every Tue Sam") fills in like a typed one.
  const [given] = useState(() => {
    if (editing || !opts.title) return undefined;
    const ppl = (spaceById(s, spaceId)?.members ?? []).filter((m) => m.id !== ME).map((m) => ({ id: m.id, name: nameOf(s, m.id) }));
    return parseQuickTask(opts.title, today, now, ppl, true);
  });
  const [title, setTitle] = useField(editing?.title ?? opts.title ?? "");
  // Like a plan's day: a time typed on its own leaves the day it was opened for alone (WCW-247).
  const dueOf = (x?: QuickTask) => dayOf({ date: x?.due, dateGuessed: x?.dueGuessed }, opts.date ?? opts.day, today);
  const [due, setDue] = useField(editing ? editing.due : dueOf(given));
  const [who, setWho] = useField(editing?.assignee ?? opts.who ?? given?.who ?? "");
  const [repeat, setRepeat] = useState(opts.repeat ?? given?.repeat ?? "never");
  const [turns, setTurns] = useState(false);
  const [kind, setKind] = useField(d.kind);
  const [timed, setTimed] = useField(!!d.time || !!opts.time || !!given?.time);
  const [time, setTime] = useField(d.time ?? opts.time ?? given?.time ?? "09:00");
  const [mins, setMins] = useField(d.mins ?? DEFAULT_MINS);
  const [place, setPlace] = useField(d.place ?? "");
  const [note, setNote] = useField(d.note ?? "");
  const [onlyMe, setOnlyMe] = useField(!!d.private);
  // Rarely used fields wait behind one row; an edit that already has them opens it.
  const [more, setMore] = useState(!!(d.kind || d.time || d.place || d.note || d.private || opts.time || given?.time));
  const [picking, setPicking] = useState(false);
  const [err, setErr] = useState("");
  const sp = spaceById(s, spaceId);
  const members = sp?.members ?? [];
  const shared = !!sp && sp.kind !== "personal";
  const mine = s.spaces.filter((x) => x.members.some((m) => m.id === ME)).map((x) => x.id);
  const pro = useCanAddDetails(spaceId, mine);
  // Only the person who added a to-do can make it theirs alone (the database checks too).
  const canHide = shared && (!editing || !editing.by || editing.by === ME);
  const canTakeTurns = !editing && repeat !== "never" && members.length > 1;
  const takers = useTakers(s, members, editing);
  // A new to-do reads its line (WCW-069): "Bins every Tue Sam" sets repeat, day and who.
  const people = members.filter((m) => m.id !== ME).map((m) => ({ id: m.id, name: nameOf(s, m.id) }));
  const read = (v: string) => parseQuickTask(v, today, now, people, pro);
  const q = editing ? undefined : read(title);
  const typeTitle = (v: string) => {
    setTitle(v);
    setErr("");
    if (editing) return;
    const next = read(v);
    // Only what the line changed moves a field, so a chip or picker tapped earlier stays.
    // A day that is only a guess for the typed time doesn't move one that was picked.
    if (dueOf(next) !== dueOf(q) && !(next.dueGuessed && due !== dueOf(q))) setDue(dueOf(next));
    if (next.repeat !== q?.repeat) setRepeat(next.repeat ?? "never");
    if (next.who !== q?.who) setWho(next.who ?? "");
    if (next.time !== q?.time && next.time) { setTimed(true); setTime(next.time); setMore(true); }
  };
  const name = (q?.title || title).trim();
  const spanLabel = (k: QuickTaskSpan["kind"]) =>
    k === "day" ? (due ? fmtDateShort(due) : "") : k === "time" ? clockText(time) : k === "repeat" ? (repeat === "week" && due ? tr("Every {day}", { day: fmtWeekdayShort(due) }) : tr(REPEATS.find((r) => r.value === repeat)?.label ?? "")) : k === "who" ? (who ? nameOf(s, who) : "") : "";
  // Two days and "Pick day" fit one row on a phone; any other day is one tap away.
  const dueChips: [string, string][] = [[today, tr("Today")], [addDays(today, 1), tr("Tomorrow")]];
  // A day none of the chips name (typed "every Thu", picked, or an edit) shows in the last chip.
  const offChip = !!due && !dueChips.some(([x]) => x === due);
  const moreSummary = [kind && taskKindText(kind), due && timed && clockText(time), place.trim(), note.trim() && tr("Note"), canHide && onlyMe && tr("Only me")].filter(Boolean).join(" · ");
  const details = pro
    ? { kind, ...(due && timed ? { time, mins } : {}), place, note, private: canHide && onlyMe }
    : editing ? { kind: d.kind, time: d.time, mins: d.mins, place: d.place, note: d.note, private: d.private } : {};
  return (
    <Form
      submit={editing ? tr("Save") : tr("Add task")}
      isGone={isGone}
      onSubmit={() => {
        if (!name) return setErr(title.trim() ? tr("Add what needs doing, like “Bins”.") : tr("What needs doing?"));
        if (editing) {
          const undo = actions.editTask(editing.id, { title, due: due || undefined, assignee: who || undefined, ...details });
          return onDone({ message: tr("Saved “{title}”", { title: title.trim() }), href: `/app/space?id=${spaceId}&tab=tasks`, undo });
        }
        const rule = REPEATS.find((r) => r.value === repeat)?.rule;
        // taking turns: everyone in the space, in order, starting with Who (or the first person)
        const rotate = rule && canTakeTurns && turns ? members.map((m) => m.id) : undefined;
        const owner = who || (rotate ? rotate[0] : undefined);
        const t = name.charAt(0).toUpperCase() + name.slice(1);
        const id = actions.addTask(spaceId, t, due || undefined, owner, rule ? { ...rule, ...(rotate ? { rotate } : {}) } : undefined, details);
        onDone({ message: rule ? tr("Added “{title}”, {when}", { title: t, when: repeatText(rule).toLocaleLowerCase() }) : tr("Added “{title}”", { title: t }), href: `/app/space?id=${spaceId}&tab=tasks`, undo: () => actions.unadd("tasks", [id]), ids: [id] });
      }}
    >
      <VStack gap={2}>
        <TextInput
          label={tr("Task")}
          value={title}
          onChange={typeTitle}
          placeholder={editing ? undefined : tr("Recycling every Tue")}
          description={!editing && !q?.spans.length ? tr("Add a day, “every week” or a name and it fills in below.") : undefined}
          hasAutoFocus={!editing}
          autoComplete="off"
          status={err ? { type: "error", message: err } : undefined}
        />
        {!!q?.spans.length && (
          <HStack gap={2} wrap="wrap" vAlign="center" aria-live="polite">
            {q.spans.map((sp) => (
              <Fragment key={`${sp.kind}-${title.slice(sp.start, sp.end)}`}>
                <ReadChip icon={<Icon icon={glyph(sp.kind === "day" ? "calendar" : sp.kind === "time" ? "clock" : sp.kind === "who" ? "users" : "repeat")} />} label={spanLabel(sp.kind) || title.slice(sp.start, sp.end).trim()} from={title.slice(sp.start, sp.end)} onRemove={() => typeTitle(removeSpans(title, [sp]).trim())} />
              </Fragment>
            ))}
          </HStack>
        )}
      </VStack>
      {!editing && !opts.inSpace && <SpaceChoice s={s} value={spaceId} onChange={(id) => { setSpaceId(id); setWho(""); setOnlyMe(false); }} />}
      <VStack gap={2}>
        <Text type="label">{pro ? tr("Day") : tr("Due")}</Text>
        <ChipStrip>
          <HStack gap={2} role="group" aria-label={tr("Quick days")}>
          {dueChips.filter(([d], i, a) => a.findIndex(([x]) => x === d) === i).map(([d, label]) => (
            <ToggleButton key={label} label={label} isPressed={due === d && !picking} onPressedChange={(on) => { haptic("tap"); setPicking(false); setDue(on ? d : undefined); }} />
          ))}
          <ToggleButton label={(picking || offChip) && due && !dueChips.some(([x]) => x === due) ? `${fmtWeekdayShort(due)} ${Number(due.slice(8))}` : tr("Pick day")} icon={<Icon icon={glyph("calendar")} />} isPressed={picking || offChip} onPressedChange={(on) => { haptic("tap"); if (offChip && !picking) return setPicking(true); setPicking(on); if (!on && offChip) setDue(undefined); }} />
          </HStack>
        </ChipStrip>
        {(picking || (offChip && !q?.spans.some((x) => x.kind === "day"))) && <DateInput label={pro ? tr("Day") : tr("Due")} isLabelHidden value={due ? asDate(due) : undefined} onChange={(v) => setDue(v)} hasClear format="date_weekday" weekStartsOn={weekStartDay()} />}
      </VStack>
      {!editing && (
        <VStack gap={2}>
          <Text type="label" id="task-repeat">{tr("Repeats")}</Text>
          <HStack gap={2} wrap="wrap" role="group" aria-labelledby="task-repeat">
            {REPEATS.filter((r) => r.chip).map((r) => (
              <ToggleButton key={r.value} label={tr(r.chip!)} isPressed={repeat === r.value || (r.value === "week" && repeat === "2week")} onPressedChange={(on) => { haptic("tap"); setRepeat(on ? r.value : "never"); }} />
            ))}
          </HStack>
          {(repeat === "week" || repeat === "2week") && (
            <Switch label={tr("Every other week")} value={repeat === "2week"} onChange={(on) => setRepeat(on ? "2week" : "week")} labelSpacing="spread" labelPosition="start" />
          )}
          {repeat !== "never" && <Text type="supporting" color="secondary">{due ? (repeat === "week" ? tr("Starts {date}, then every {day}.", { date: fmtDateShort(due), day: fmtWeekdayShort(due) }) : repeat === "2week" ? tr("Starts {date}, then every other {day}.", { date: fmtDateShort(due), day: fmtWeekdayShort(due) }) : tr("Starts {date}.", { date: fmtDateShort(due) })) : tr("Starts today. Pick a day to start on another day.")}</Text>}
        </VStack>
      )}
      {!(pro && onlyMe) && members.length > 1 && (members.length <= 6 ? (
        <VStack gap={2}>
          <Text type="label" id="task-who">{tr("Who")}</Text>
          <ChipStrip>
            <HStack gap={2} role="group" aria-labelledby="task-who">
            {[{ value: "", label: tr("Anyone") }, ...takers].map((o) => (
              <ToggleButton key={o.value || "anyone"} label={o.label} isPressed={who === o.value} onPressedChange={() => { haptic("tap"); setWho(o.value); }} />
            ))}
            </HStack>
          </ChipStrip>
          {shared && who && who !== ME && <Text type="supporting" color="secondary">{tr("No alerts go out. It shows as new on their list until they look.")}</Text>}
        </VStack>
      ) : (
        <Selector
          label={tr("Who")}
          presentation="adaptive"
          value={who || "anyone"}
          onChange={(v) => setWho(!v || v === "anyone" ? "" : v)}
          description={shared && who && who !== ME ? tr("No alerts go out. It shows as new on their list until they look.") : undefined}
          options={[{ value: "anyone", label: tr("Anyone") }, ...takers]}
        />
      ))}
      {canTakeTurns && (
        <Switch label={tr("Take turns")} description={tr("Passes to the next person each time it’s done: {people}", { people: members.map((m) => labelOf(m.id)).join(", ") })} value={turns} onChange={setTurns} labelSpacing="spread" labelPosition="start" />
      )}
      {pro && (
        <Collapsible
          isOpen={more}
          onOpenChange={setMore}
          trigger={
            <VStack gap={0.5}>
              <Text weight="semibold">{tr("More details")}</Text>
              <Text type="supporting" color="secondary">{moreSummary || (canHide ? tr("Type, time, place, notes, only me") : tr("Type, time, place, notes"))}</Text>
            </VStack>
          }
        >
          <VStack gap={4} paddingBlockStart={3}>
            <VStack gap={2}>
              <Text type="label" id="task-kind">{tr("Type")}</Text>
              <ChipStrip>
                <HStack gap={2} role="group" aria-labelledby="task-kind">
                {TASK_KINDS.map((k) => (
                  <ToggleButton key={k} label={taskKindText(k)} icon={<Icon icon={glyph(KIND_ICON[k])} />} pressedIcon={<Icon icon={glyph("check")} />} isPressed={kind === k} onPressedChange={(on) => { haptic("tap"); setKind(on ? k : undefined); }} />
                ))}
                </HStack>
              </ChipStrip>
            </VStack>
            {due ? (
              <>
                <Switch label={tr("At a set time")} value={timed} onChange={setTimed} labelSpacing="spread" labelPosition="start" />
                {timed && (
                  <HStack gap={3}>
                    <TimeInput label={tr("Starts")} value={asTime(time)} onChange={(v) => v && setTime(v)} width="100%" hourFormat={clockFormat()} />
                    <Selector label={tr("Takes")} presentation="adaptive" width="100%" value={String(mins)} onChange={(v) => v && setMins(Number(v))} options={LENGTHS.map((m) => ({ value: String(m), label: lengthText(m) }))} />
                  </HStack>
                )}
              </>
            ) : (
              <Text type="supporting" color="secondary">{tr("Pick a day above to give it a time.")}</Text>
            )}
            <TextInput label={tr("Where")} isOptional value={place} onChange={(v) => setPlace(v.slice(0, LIMITS.place))} placeholder={tr("Clinic, school, garage…")} />
            <TextArea label={tr("Notes")} isOptional rows={2} value={note} onChange={setNote} maxLength={LIMITS.note} placeholder={tr("Bring the vaccine card")} />
            {canHide && (
              <Switch label={tr("Only me")} description={onlyMe ? tr("Nobody else in {space} can see it.", { space: sp ? spaceLabel(sp) : "" }) : tr("Everyone in the space can see it.")} value={onlyMe} onChange={setOnlyMe} labelSpacing="spread" labelPosition="start" />
            )}
          </VStack>
        </Collapsible>
      )}
      {!pro && editing && (d.kind || d.time || d.place || d.note) && (
        <Card variant="muted" padding={3}><VStack gap={1} aria-label={tr("Details")}>
          {d.kind && <HStack gap={2} vAlign="center"><Icon icon={glyph(KIND_ICON[d.kind])} color="secondary" /><Text>{taskKindText(d.kind)}</Text></HStack>}
          {d.time && <HStack gap={2} vAlign="center"><Icon icon={glyph("clock")} color="secondary" /><Text>{editing.due ? fmtTime(atLocal(editing.due, d.time)) : d.time}{d.mins ? ` · ${lengthText(d.mins)}` : ""}</Text></HStack>}
          {d.place && <HStack gap={2} vAlign="center"><Icon icon={glyph("pin")} color="secondary" /><Text>{d.place}</Text></HStack>}
          {d.note && <HStack gap={2} vAlign="start"><Icon icon={glyph("note")} color="secondary" /><Text>{d.note}</Text></HStack>}
        </VStack></Card>
      )}
      {!pro && (
        <Card variant="muted" padding={3}>
          <HStack gap={2} vAlign="start">
            <Icon icon={glyph("lock")} color="secondary" />
            <VStack gap={0.5}>
              <HStack gap={2} vAlign="center"><Text type="supporting" weight="medium">{tr("Vet, doctor and school visits")}</Text><Badge label="Pro" variant="purple" /></HStack>
              <Text type="supporting" color="secondary">{tr("Add a time, a place and notes, or a task only you can see. Plain tasks and chores stay free.")}</Text>
            </VStack>
          </HStack>
        </Card>
      )}
      {editing && pro && due && timed && (
        <Button
          variant="secondary"
          label={tr("Save to your calendar app")}
          icon={<Icon icon={glyph("download")} />}
          onClick={() => {
            const start = atLocal(due, time);
            downloadPlanIcs({ id: editing.id, title: title.trim() || editing.title, start, end: start + mins * 60_000, allDay: false, note: note.trim() || undefined, location: place.trim() || undefined });
            toast({ body: savedCopy() });
          }}
        />
      )}
    </Form>
  );
}

const REPEATS: { value: string; label: string; chip?: string; rule?: { every: RepeatUnit; interval: number } }[] = [
  { value: "never", label: msg("Doesn’t repeat") },
  { value: "day", label: msg("Every day"), chip: msg("Daily"), rule: { every: "day", interval: 1 } },
  { value: "week", label: msg("Every week"), chip: msg("Weekly"), rule: { every: "week", interval: 1 } },
  { value: "2week", label: msg("Every 2 weeks"), rule: { every: "week", interval: 2 } },
  { value: "month", label: msg("Every month"), chip: msg("Monthly"), rule: { every: "month", interval: 1 } },
];

/** One item on the list, changed (WCW-069): name and amount in one line, as it was typed. */
function ShopItemForm({ s, opts, onDone }: FormProps) {
  const item = s.shopping.find((x) => x.id === opts.shopId);
  const [opened] = useState(() => (item ? (item.qty ? `${item.qty} ${item.title}` : item.title) : ""));
  const [text, setText] = useState(opened);
  const [err, setErr] = useState("");
  if (!item) return <Text color="secondary">{tr("This item is no longer on the list.")}</Text>;
  const { title, qty } = parseQty(text);
  const count = countOf(text);
  return (
    <Form
      submit={tr("Save")}
      onSubmit={() => {
        if (!title) return setErr(tr("What should it say?"));
        // One field holds both: of the name and the amount, the one that wasn't changed here stays as it stands now (WCW-268).
        const was = parseQty(opened);
        const next = { ...item, title: title === was.title ? item.title : title, qty: qty === was.qty ? item.qty : qty };
        if (!next.qty) delete next.qty;
        const undo = actions.editShopping(next);
        onDone({ message: tr("Saved {title}", { title: next.qty ? `${next.qty} ${next.title}` : next.title }), href: `/app/space?id=${item.spaceId}&tab=shopping`, undo });
      }}
    >
      <TextInput
        label={tr("Item")}
        description={tr("Put the amount first: “2 oat milk”, “500 g flour”.")}
        value={text}
        onChange={(v) => { setText(v); setErr(""); }}
        autoComplete="off"
        enterKeyHint="done"
        status={err ? { type: "error", message: err } : undefined}
      />
      {title && count !== null && <QtyPicker value={count} onChange={(k) => { setText(withCount(text, k)); setErr(""); }} />}
      {qty && title && count === null && (
        <Text type="supporting" color="secondary" hasTabularNumbers aria-live="polite"><span key={qty} className="quick-chip">{title}, × {qty}</span></Text>
      )}
    </Form>
  );
}

function ShoppingForm({ s, opts, onDone }: FormProps) {
  const [spaceId, setSpaceId] = useState(opts.spaceId ?? defaultSpaceId(s));
  const [text, setText] = useState(opts.items ?? "");
  const [err, setErr] = useState("");
  const typed = text.split(/\n|,/).map((x) => x.trim().replace(/^\d+\s*(x\s+)?/i, "")).filter(Boolean);
  const onList = [...s.shopping.filter((x) => x.spaceId === spaceId && !x.done).map((x) => x.title), ...typed];
  const single = typed.length === 1 && !/[\n,]/.test(text.trim());
  const count = single ? countOf(text) : null;
  return (
    <Form
      submit={typed.length > 1 ? trn(typed.length, "Add {n} item", "Add {n} items") : tr("Add to list")}
      onSubmit={() => {
        const ids = actions.addShopping(spaceId, text.split(/\n|,/));
        if (!ids.length) return setErr(tr("Type at least one item."));
        onDone({
          message: trn(ids.length, "{n} item added", "{n} items added"),
          href: `/app/space?id=${spaceId}&tab=shopping`,
          undo: () => actions.unaddShopping(ids),
          ids,
        });
      }}
    >
      <TextArea
        label={tr("Items")}
        description={tr("One per line or separated by commas. “2 oat milk” keeps the quantity.")}
        rows={4}
        value={text}
        onChange={(v) => { setText(v); setErr(""); }}
        placeholder={tr("2 oat milk\nbread, eggs")}
        status={err ? { type: "error", message: err } : undefined}
      />
      {/* One item typed: how many, by tap (WCW-069). A list of several keeps its typed counts. */}
      {single && count !== null && <QtyPicker value={count} onChange={(k) => { setText(withCount(text, k)); setErr(""); }} />}
      <BuyAgain spaceId={spaceId} onList={onList} onPick={(t) => { setText((v) => (v.trim() ? `${v.replace(/[\s,]+$/, "")}, ${t}` : t)); setErr(""); }} />
      {!opts.inSpace && <SpaceChoice s={s} value={spaceId} onChange={setSpaceId} />}
    </Form>
  );
}

function NoteForm({ s, opts, onDone }: FormProps) {
  // Changing a note (WCW-101): its words come back, saved in place with Undo.
  const { editing, isGone } = useEditing(opts.noteId ? s.notes.find((n) => n.id === opts.noteId) : undefined);
  const [spaceId, setSpaceId] = useState(editing?.spaceId ?? opts.spaceId ?? defaultSpaceId(s));
  const [text, setText] = useField(editing?.text ?? "");
  const [err, setErr] = useState("");
  return (
    <Form
      submit={editing ? tr("Save note") : tr("Add note")}
      isGone={isGone}
      onSubmit={() => {
        if (!text.trim()) return setErr(tr("The note is empty."));
        if (editing) {
          const before = actions.editNote(editing.id, text);
          return onDone({ message: tr("Note saved"), href: `/app/space?id=${editing.spaceId}&tab=notes`, undo: () => { if (before) actions.editNote(before.id, before.text); } });
        }
        const id = actions.addNote(spaceId, text);
        onDone({ message: tr("Note added"), href: `/app/space?id=${spaceId}&tab=notes`, undo: () => actions.deleteNote(id), landOn: id });
      }}
    >
      <TextArea label={tr("Note")} rows={5} value={text} onChange={(v) => { setText(v); setErr(""); }} maxLength={2000} placeholder={tr("Wi-Fi password, door code, gift ideas…")} status={err ? { type: "error", message: err } : undefined} />
      {!opts.inSpace && !editing && <SpaceChoice s={s} value={spaceId} onChange={setSpaceId} />}
    </Form>
  );
}

function PollForm({ s, opts, onDone }: FormProps) {
  const shared = s.spaces.filter((x) => x.kind !== "personal");
  // Changing a poll (WCW-069): its words come back; reworded options lose their votes.
  // Decided or deleted while the form is open: it stays the form of that poll and says so, it doesn't become a new one (WCW-253).
  const saved = opts.pollId ? s.polls.find((p) => p.id === opts.pollId) : undefined;
  const [opened] = useState(saved);
  const editing = saved && !saved.confirmedOptionId ? saved : opened;
  const [spaceId, setSpaceId] = useState(editing?.spaceId ?? (opts.spaceId && shared.some((x) => x.id === opts.spaceId) ? opts.spaceId : shared.find((x) => x.id === defaultSpaceId(s))?.id ?? shared[0]?.id ?? ""));
  const [q, setQ] = useState(editing?.question ?? opts.title ?? "");
  const [options, setOptions] = useState<OptionDraft[]>(() => {
    const was: OptionDraft[] = editing ? editing.options.map((o) => ({ from: o.id, label: o.label })) : [...(opts.answers ?? []), { label: "" }, { label: "" }].slice(0, Math.min(8, Math.max(2, (opts.answers?.length ?? 0) + 1)));
    return editing && was.length < 8 ? [...was, { label: "" }] : was;
  });
  const [deadline, setDeadline] = useState<string | undefined>(editing?.deadline);
  const [hidden, setHidden] = useState(false);
  const [picking, setPicking] = useState(false);
  const [err, setErr] = useState("");
  const [today] = useState(todayISO);
  // Options grow by themselves (WCW-069): filling the last one opens the next, up to 8;
  // pasting "Pizza, Ramen, Tacos" into one makes three. A poll that grew past 8 by suggestions keeps them all, and a
  // paste takes the room there is, never another answer's place (WCW-253).
  const setOption = (i: number, v: string) =>
    setOptions((p) => {
      const max = Math.max(8, p.length);
      const isOther = (o: OptionDraft, k: number) => k !== i && !!o.label.trim();
      const parts = (/[,\n]/.test(v) ? v.split(/[,\n]/).map((x) => x.trim()).filter(Boolean) : [v]).slice(0, Math.max(1, max - p.filter(isOther).length));
      const rows: OptionDraft[] = (parts.length ? parts : [""]).map((label, k) => ({ label, ...(k === 0 && p[i]?.from ? { from: p[i].from } : {}) }));
      const next = [...p.slice(0, i), ...rows, ...p.slice(i + 1)];
      for (let k = next.length - 1; k >= 0 && next.length > max; k--) if (!next[k].label.trim() && (k < i || k >= i + rows.length)) next.splice(k, 1);
      if (next.length < 8 && next[next.length - 1].label.trim()) next.push({ label: "" });
      return next;
    });
  const labels = options.map((o) => o.label);
  // An idea fills the first empty option (and the list grows behind it, as when typing).
  const takeIdea = (label: string) => { haptic("tap"); const i = labels.findIndex((o) => !o.trim()); setOption(i < 0 ? options.length - 1 : i, label); setErr(""); };
  // What this space asked before, and what those polls offered (WCW-069).
  const past = useMemo(() => s.polls.filter((p) => p.spaceId === spaceId && p.id !== editing?.id).map((p) => ({ question: p.question, options: p.options.map((o) => o.label), createdAt: p.createdAt })), [s.polls, spaceId, editing?.id]);
  const asks = q.trim() || editing ? [] : questionIdeas(past);
  // With no question yet, ideas follow the first suggested one, so the sheet reads the same
  // from + as from a space's Polls tab (WCW-069). The chips carry the ideas; placeholders stay
  // neutral so no idea is said twice (QA gate, L-008).
  const about = q.trim() || (editing ? "" : asks[0] ?? "");
  // A date poll from Find time is changed by its words only: no food or film ideas for it.
  const ideas = editing?.options.some((o) => o.start) ? [] : optionIdeas(about, past, labels).slice(0, options.length >= 8 ? 0 : 5);
  // Two closing days and "Pick day" fit one row on a phone.
  const fri = nextWeekday(addDays(today, 1), 5);
  const closeChips: [string, string][] = [[fri, fri === addDays(today, 1) ? tr("Tomorrow") : fmtWeekdayShort(fri)], [addDays(today, 7), tr("In a week")]];
  const offChip = !!deadline && !closeChips.some(([d]) => d === deadline);
  const filled = labels.filter((o) => o.trim()).length;
  // Said before saving, not after: how many votes this change takes away.
  // On the poll as it is now: an answer somebody added while this was open stays (WCW-253).
  const edit = editing && opened ? sinceOpened(opened, editing, q, options, deadline) : undefined;
  const clearing = editing && edit ? votesClearedBy(editing, edit.drafts) : 0;
  if (!shared.length) return <Text color="secondary">{tr("Polls are for shared spaces. Create one in Spaces first.")}</Text>;
  return (
    <Form
      submit={editing ? tr("Save poll") : filled >= 2 ? trn(filled, "Add poll with {n} option", "Add poll with {n} options") : tr("Add poll")}
      onSubmit={() => {
        if (!q.trim()) return setErr(tr("Ask a question."));
        try {
          if (editing && edit) {
            const cleared = actions.editPoll(editing.id, edit.question, edit.drafts, edit.deadline);
            const after = getState().polls.find((p) => p.id === editing.id) ?? editing;
            onDone({ message: cleared ? trn(cleared, "Poll saved. {n} vote cleared.", "Poll saved. {n} votes cleared.") : tr("Poll saved"), href: `/app/space?id=${editing.spaceId}&tab=polls`, undo: () => actions.putPollBack(editing, after) });
            return;
          }
          const id = actions.addPoll(spaceId, q, options.map((o) => ({ label: o.label, ...(o.start !== undefined ? { start: o.start, end: o.end } : {}) })), deadline, hidden);
          notifyMoment("poll");
          onDone({ message: hidden ? tr("Hidden poll added") : pollAdded(spaceById(getState(), spaceId)), href: `/app/space?id=${spaceId}&tab=polls`, undo: () => actions.deletePoll(id), ids: [id] });
        } catch (x) {
          setErr(x instanceof ActionError ? x.message : tr("Couldn’t save the poll."));
        }
      }}
    >
      <VStack gap={2}>
        <TextInput label={tr("Question")} value={q} onChange={(v) => { setQ(v); setErr(""); }} placeholder={tr("Ask anything")} hasAutoFocus={!opts.title && !editing} autoComplete="off" status={err ? { type: "error", message: err } : undefined} />
        {asks.length > 0 && (
          // Whole questions wrap onto rows: a sideways strip cut them off mid-word.
          <HStack gap={2} wrap="wrap" role="group" aria-label={tr("Things people often ask")}>
            {asks.map((a) => <span key={a} className="quick-chip"><Button variant="secondary" label={a} onClick={() => { haptic("tap"); setQ(a); setErr(""); }} /></span>)}
          </HStack>
        )}
        {!editing && asksForDate(q) && <Text type="supporting" color="secondary">{tr("Picking a date? Find time compares everyone’s free days and turns the winner into a plan.")}</Text>}
      </VStack>
      {!opts.inSpace && !editing && <SpaceChoice s={s} value={spaceId} onChange={setSpaceId} sharedOnly />}
      <VStack gap={2}>
        <Text type="label">{tr("Options")}</Text>
        {options.map((o, i) => (
          <span key={i} className={i > 1 ? "quick-chip opt-row" : undefined}>
            <TextInput label={tr("Option {n}", { n: i + 1 })} isLabelHidden value={o.label} onChange={(v) => { setOption(i, v); setErr(""); }} placeholder={i === 0 ? tr("An answer") : i === 1 ? tr("Another answer") : tr("Add an option")} autoComplete="off" />
          </span>
        ))}
        {clearing > 0 && <Text type="supporting" color="secondary">{trn(clearing, "Saving clears {n} vote on the options you changed or removed.", "Saving clears {n} votes on the options you changed or removed.")}</Text>}
        {ideas.length > 0 && (
          <IdeaRows label={tr("Option ideas")}>
            {ideas.map((a) => <span key={a} className="quick-chip"><Button variant="secondary" icon={<Icon icon={glyph("plus")} />} label={a} onClick={() => takeIdea(a)} /></span>)}
          </IdeaRows>
        )}
      </VStack>
      <VStack gap={2}>
        <Text type="label">{tr("Voting closes")} <Text as="span" type="supporting" color="secondary">· {tr("Optional")}</Text></Text>
        <ChipStrip>
          <HStack gap={2} role="group" aria-label={tr("Quick closing days")}>
          {/* On a Friday next Friday is also "In a week": keep that label (the later chip). */}
          {closeChips.filter(([d], i, a) => a.findLastIndex(([x]) => x === d) === i).map(([d, label]) => (
            <ToggleButton key={label} label={label} isPressed={deadline === d && !picking} onPressedChange={(on) => { haptic("tap"); setPicking(false); setDeadline(on ? d : undefined); }} />
          ))}
          <ToggleButton label={offChip && deadline ? `${fmtWeekdayShort(deadline)} ${Number(deadline.slice(8))}` : tr("Pick day")} icon={<Icon icon={glyph("calendar")} />} isPressed={picking || offChip} onPressedChange={(on) => { haptic("tap"); if (offChip && !picking) return setPicking(true); setPicking(on); if (!on && offChip) setDeadline(undefined); }} />
          </HStack>
        </ChipStrip>
        {picking && <DateInput label={tr("Voting closes")} isLabelHidden value={deadline ? asDate(deadline) : undefined} onChange={setDeadline} hasClear format="date_weekday" weekStartsOn={weekStartDay()} />}
      </VStack>
      {/* Set once, when asking: turning it on later would hide votes people already saw. */}
      {!editing && (
        <Switch label={tr("Hide votes until you vote")} description={tr("Nobody sees what others picked before choosing.")} value={hidden} onChange={(on) => { haptic("tap"); setHidden(on); }} labelSpacing="spread" labelPosition="start" />
      )}
      {editing?.hidden && <Text type="supporting" color="secondary">{tr("Votes stay hidden until each person votes.")}</Text>}
    </Form>
  );
}

/** How a saved cost was split: equally between some people, or by what each had. */
function splitOf(e: Expense): { byItem: false; among: string[] } | { byItem: true; items: Record<string, string> } {
  const among = e.shares.filter((x) => x.amountMinor > 0).map((x) => x.memberId);
  let equal: { memberId: string; amountMinor: number }[] = [];
  try { equal = among.length ? splitEqually(e.totalMinor, among) : []; } catch { /* odd data: show it by item */ }
  const same = equal.length > 0 && equal.every((x) => e.shares.find((y) => y.memberId === x.memberId)?.amountMinor === x.amountMinor);
  return same ? { byItem: false, among } : { byItem: true, items: Object.fromEntries(e.shares.map((x) => [x.memberId, amountText(x.amountMinor)])) };
}

/** A plan's cost starts with just the amount; "More options" opens the whole form with everything filled in. */
function PlanExpense(p: FormProps) {
  const [more, setMore] = useState<string | null>(null);
  const { onlyHere } = useSyncStatus();
  const plan = p.s.events.find((e) => e.id === p.opts.planId);
  if (!plan) return <ExpenseForm {...p} />;
  if (more === null) return <PlanCostForm s={p.s} plan={plan} onDone={p.onDone} onMore={setMore} />;
  return <ExpenseForm {...p} amount={more} opts={{ ...p.opts, spaceId: plan.spaceId, title: plan.title, among: planSplit(plan, spaceById(p.s, plan.spaceId), onlyHere) }} />;
}

/** What the category still holds once this cost is on it, before it is saved (WCW-227). */
function CategoryNote({ s, spaceId, lines, id, day, minor, currency, except }: { s: State; spaceId: string; lines: readonly BudgetCategory[]; id: string | null; day: string; minor: number; currency: Currency; /** the cost being changed */ except?: string }) {
  if (id === null) return <Text type="supporting" color="secondary">{tr("Read from the name, or pick one.")}</Text>;
  if (id === OTHER_ID) return <Text type="supporting" color="secondary">{tr("Counts in the month, in no category.")}</Text>;
  const plan = lines.find((c) => c.id === id)?.plannedMinor;
  if (!plan) return null;
  const others = costsIn(s.expenses.filter((e) => e.spaceId === spaceId && e.id !== except), currency, monthOf(day), { lines, id });
  const left = plan - minor - others.reduce((n, e) => n + e.totalMinor, 0);
  const fmt = (n: number) => formatMoney({ amountMinor: n, currency }, formatLocale());
  const of = { plan: fmt(plan), month: monthName(monthOf(day)) };
  const text = left < 0 ? tr("{over} over the {plan} for {month}.", { over: fmt(-left), ...of }) : minor ? tr("Leaves {left} of {plan} for {month}.", { left: fmt(left), ...of }) : tr("{left} of {plan} left for {month}.", { left: fmt(left), ...of });
  return <Text type="supporting" color={left < 0 ? "inherit" : "secondary"} className={left < 0 ? "money-neg" : undefined} hasTabularNumbers aria-live="polite">{text}</Text>;
}

function ExpenseForm({ s: stored, opts, onDone, onLeave, amount: given = opts.amount ?? "" }: FormProps & { amount?: string }) {
  const { onlyHere } = useSyncStatus();
  // Anyone can note a cost, also in their personal space; a shared one is offered first (WCW-216).
  const spaces = [...stored.spaces].sort((a, b) => Number(a.kind === "personal") - Number(b.kind === "personal"));
  // Changing a saved cost (WCW-069): everything comes back as it was split. Gone while the form is open
  // (somebody changed or deleted it): this stays the form of that cost, not one for a new cost (WCW-234).
  const saved = opts.expenseId ? stored.expenses.find((e) => e.id === opts.expenseId) : undefined;
  const [opened] = useState(saved);
  const editing = saved ?? opened;
  const was = editing ? splitOf(editing) : undefined;
  const [spaceId, setSpaceId] = useState(editing?.spaceId ?? spaces.find((x) => x.id === (opts.spaceId ?? stored.activeSpaceId))?.id ?? spaces[0]?.id ?? "");
  const here = spaceById(stored, spaceId);
  const isPersonal = here?.kind === "personal";
  const alone = (here?.members.length ?? 0) < 2;
  // "Split the bill?" (WCW-216, WCW-244): with others in the space yes, alone no, until someone says so. Not split, it belongs to whoever paid.
  const [answer, setAnswer] = useState<boolean | null>(was ? was.byItem || was.among.length !== 1 || was.among[0] !== editing!.paidBy : opts.split ?? null);
  const wantsSplit = answer ?? !alone;
  // Alone, you type who with. Whoever has a name counts as in the space already; saving the cost adds them.
  const [people, setPeople] = useState<Newcomer[]>(nobodyYet);
  const [wasAsked, setAsked] = useState(false);
  const joining = wantsSplit && alone && !isPersonal ? people.filter((x) => x.name.trim()) : [];
  const s = withPeople(stored, spaceId, joining);
  const sp = spaceById(s, spaceId);
  const split = wantsSplit && (sp?.members.length ?? 0) > 1;
  const [title, setTitle] = useState(editing?.title ?? opts.title ?? "");
  const [amount, setAmount] = useState(editing && !was?.byItem ? amountText(editing.totalMinor) : given);
  // Starts in the currency this space already uses, else your own; a pick or a typed "Kč" wins.
  const [pickedCurrency, setCurrency] = useState<Currency | null>(editing?.currency ?? opts.currency ?? null);
  const currency = pickedCurrency ?? spaceCurrency(s.expenses, spaceId, s.profile.currency);
  const [payer, setPaidBy] = useState(editing?.paidBy ?? opts.who ?? ME);
  // Someone typed in who isn't there any more (no name, not split) didn't pay either.
  const paidBy = people.some((x) => x.id === payer) && !joining.some((x) => x.id === payer) ? ME : payer;
  const fromPlan = opts.among?.filter((id) => here?.members.some((m) => m.id === id));
  const [chosen, setAmong] = useState<string[]>(was && !was.byItem ? was.among : fromPlan?.length ? fromPlan : splitBetween(here?.members ?? [], ME, onlyHere));
  const among = joining.length ? [ME, ...joining.map((x) => x.id)] : chosen;
  const [err, setErr] = useState<{ field: "title" | "amount" | "who" | "split" | "gone"; msg: string } | null>(null);
  // "My treat" (WCW-217): not split, and a gift.
  const [treatPicked, setTreat] = useState(!!editing?.treat);
  const treat = treatPicked && !split && !alone;
  const plan = editing ? editing.eventId : opts.planId ? s.events.find((x) => x.id === opts.planId) : undefined;
  const planId = typeof plan === "string" ? plan : plan?.id;
  const [day, setDay] = useState(editing?.date ?? (plan && typeof plan !== "string" ? isoFromMs(plan.start) : (opts.amount !== undefined && opts.date) || todayISO()));
  // The category it counts on (WCW-227): its name decides until someone taps one, and only that tap is kept.
  const [category, setCategory] = useState(editing?.category ?? opts.category);
  // Or one the budget doesn't have yet (WCW-244): it goes in together with the cost.
  const [newCategory, setNewCategory] = useState<NewCategory | null>(null);
  const [isFull, setFull] = useState(false);
  const extras = { ...(treat ? { treat: true } : {}), ...(planId ? { eventId: planId } : {}) };
  // Group order (WCW-077): who had what, plus delivery or tip shared by the people who ordered.
  const [byItemPicked, setByItem] = useState(!!was?.byItem);
  const byItem = byItemPicked && split;
  const [items, setItems] = useState<Record<string, string>>(was?.byItem ? was.items : {});
  const [extra, setExtra] = useState("");
  const typedMinor = parseAmountMinor(amount);
  const itemMinor = (id: string) => (items[id]?.trim() ? parseAmountMinor(items[id]) : 0);
  const badItem = byItem && sp ? sp.members.some((m) => itemMinor(m.id) === null) || (extra.trim() !== "" && parseAmountMinor(extra) === null) : false;
  const order = (() => {
    if (!byItem || !sp || badItem) return null;
    try {
      return splitByItems(sp.members.map((m) => ({ memberId: m.id, amountMinor: itemMinor(m.id) ?? 0 })), extra.trim() ? parseAmountMinor(extra) ?? 0 : 0);
    } catch { return null; }
  })();
  // By item, the items are the bill unless an Amount was typed too.
  const minor = byItem && !amount.trim() ? order?.totalMinor ?? null : typedMinor;
  const leftover = byItem && order && typedMinor ? typedMinor - order.totalMinor : 0;
  const fmt = (n: number) => formatMoney({ amountMinor: n, currency }, formatLocale());
  // "Pizza 24,50" in What for fills Amount (WCW-069); typing in Amount afterwards wins.
  const q = editing ? { title, span: undefined, amount: undefined, currency: undefined } : parseQuickExpense(title, parseAmountMinor);
  const typeTitle = (v: string) => {
    const next = editing ? q : parseQuickExpense(v, parseAmountMinor);
    if (next.amount !== q.amount) setAmount(next.amount ?? "");
    if (next.currency && next.currency !== q.currency && CURRENCY_OPTIONS.some((o) => o.value === next.currency)) setCurrency(next.currency);
    setTitle(v);
    setErr(null);
  };
  const typedName = (q.span ? q.title : title).trim();
  const pro = useSpacePro(spaceId);
  const lines = (pro && s.budgets.find((b) => b.spaceId === spaceId && b.monthlyMinor > 0 && b.currency === currency)?.categories) || [];
  const asked = lines.length && newCategory ? readNew(newCategory, missingPresets(lines, sp?.kind ?? "")) : null;
  const picked = asked ?? lineByKey(category, lines);
  const name = typedName || (picked?.name ?? ""); // a cost for Groceries needs no other name
  const lineId = typedName || category ? costLine({ title: typedName, category }, lines) ?? OTHER_ID : null;
  const between = split ? among : [paidBy];
  const shares = byItem ? order?.shares ?? [] : minor && between.length ? splitEqually(minor, between) : [];
  const each = split && !byItem ? shares.map((x) => x.amountMinor) : [];
  const eachText = each.length > 1 ? (Math.min(...each) === Math.max(...each) ? tr("{amount} each", { amount: fmt(each[0]) }) : tr("{low} or {high} each", { low: fmt(Math.min(...each)), high: fmt(Math.max(...each)) })) : "";
  /** Keeps what was typed. What came along with the cost (people, a new category) goes back with it. */
  const keep = (e: Omit<Expense, "id" | "category">, message: string, share: boolean) => {
    const came = joining.filter((x) => x.id === e.paidBy || e.shares.some((y) => y.memberId === x.id));
    for (const x of came) actions.addMember(spaceId, x.name, x.id);
    const { keys: [key], added } = asked ? actions.addCategories(spaceId, [asked]) : { keys: [], added: [] };
    const on = key ?? category;
    const cost = on ? { ...e, category: on } : e;
    const takeBack = () => {
      // Unless they are part of something else by now.
      for (const x of came) if (!memberRemovalBlock(getState(), spaceId, x.id)) actions.removeMember(spaceId, x.id);
      actions.removeCategories(spaceId, added);
    };
    const fixed = editing ? correctCost(editing.id, cost) : undefined, id = editing ? fixed?.id : actions.addExpense(cost);
    if (!id) {
      takeBack();
      return setErr({ field: "gone", msg: tr("Someone changed or deleted this cost while you had it open. Close this to see how it is now.") });
    }
    const undo = () => { if (fixed) fixed.undo(); else actions.deleteExpense(id); takeBack(); };
    onDone({ message, href: `/app/space?id=${spaceId}&tab=money`, undo, landOn: editing ? undefined : id, receipt: billOf(cost) ? id : undefined, share, ids: editing || !id ? undefined : [id] });
  };
  // Its receipt (WCW-228) stands on a cost that was shared when it opened, and follows the form from there.
  const savedBill = editing ? billOf(editing) : null;
  const bill = savedBill ? billOf({ title: name, currency, totalMinor: minor ?? 0, paidBy, shares, date: day, treat }) : null;
  const moveTo = (id: string) => {
    setSpaceId(id);
    setAmong(splitBetween(spaceById(stored, id)?.members ?? [], ME, onlyHere));
    setPaidBy(ME);
    setPeople(nobodyYet());
    setCategory(undefined);
    setNewCategory(null);
    setFull(false);
    setErr(null);
  };
  const reply = (v: string) => {
    if (v !== "split" && byItem && !amount.trim() && order) setAmount(amountText(order.totalMinor));
    if (v === "split" && among.length < 2) setAmong(splitBetween(sp?.members ?? [], ME, onlyHere));
    setAnswer(v === "split");
    setTreat(v === "treat");
    setAsked(true);
    setErr(null);
  };
  const save = (share = false) => {
    if (!name) return setErr({ field: "title", msg: tr("What was it for?") });
    if (minor === null) return setErr({ field: "amount", msg: tr("Enter an amount like 12,50 or 12.50.") });
    if (minor <= 0) return setErr({ field: "amount", msg: tr("Enter an amount above zero.") });
    if (wantsSplit && !split) return setErr({ field: "who", msg: isPersonal ? tr("Your personal space is just for you.") : tr("Type who you split it with.") });
    const noRoom = joining.length ? memberBlock(stored, spaceId, joining.length) : null;
    if (noRoom) return setErr({ field: "who", msg: noRoom });
    if (byItem) {
      if (badItem) return setErr({ field: "split", msg: tr("Enter each amount like 12,50 or 12.50.") });
      if (!order) return setErr({ field: "split", msg: tr("Put in what at least one person had.") });
      if (leftover !== 0) return setErr({ field: "split", msg: leftover > 0 ? tr("{amount} of the bill isn't anyone's yet.", { amount: fmt(leftover) }) : tr("The items come to {amount} more than the bill.", { amount: fmt(-leftover) }) });
    } else if (between.length === 0) return setErr({ field: "split", msg: tr("Pick at least one person.") });
    const t = name.charAt(0).toUpperCase() + name.slice(1), said = { title: t, amount: fmt(minor) };
    keep({ spaceId, title: t, paidBy, currency, totalMinor: minor, shares, date: day, ...extras },
      editing ? tr("Saved “{title}”, {amount}", said)
      : byItem ? tr("“{title}”, {amount}, by what each had", said)
      : treat && paidBy === ME ? tr("“{title}” is your treat", said)
      : between.length === 1 ? tr("“{title}”, {amount}, not split", said)
      : tr("“{title}”, {amount}, split between {n}", { ...said, n: between.length }), share);
  };
  const labelOf = usePersonLabel(s);
  if (!sp) return null;
  /** Has a part in it, or paid. */
  const isIn = (id: string) => id === paidBy || (byItem ? !!itemMinor(id) : between.includes(id));
  // Somebody in it won't see it in the app: the receipt is offered with the button itself, once there is something between people.
  const isBill = sp.members.some((m) => m.id !== paidBy && isIn(m.id));
  const canShare = !editing && split && isBill && sp.members.some((m) => m.id !== ME && !m.account && isIn(m.id));
  // With somebody the account has no room for (WCW-245), nobody else can see it. Somebody who isn't in it may be the same person, with their own account by now.
  const isWaiting = sp.members.some((m) => onlyHere.includes(m.id) && isIn(m.id));
  const isTwice = isWaiting && sp.members.some((m) => m.account && m.id !== ME && !isIn(m.id));
  const spaceChoice = <SpaceChoice s={stored} value={spaceId} onChange={moveTo} />;
  const isMoved = !editing && !!opts.inSpace && spaceId !== opts.spaceId;
  return (
    <Form
      submit={editing ? (minor && minor > 0 ? tr("Save {amount}", { amount: fmt(minor) }) : tr("Save")) : minor && minor > 0 ? tr("Add {amount}", { amount: fmt(minor) }) : tr("Add cost")}
      onSubmit={() => save()}
      also={canShare ? { label: tr("Add and share the receipt"), icon: <Icon icon={glyph("share")} />, onSubmit: () => save(true) } : undefined}
    >
      {savedBill && <MiniReceipt s={s} costId={editing!.id} title={name || tr("What for")} totalMinor={minor ?? 0} currency={currency} paidBy={paidBy} bill={bill} isSaved={sameBill(bill, savedBill)} />}
      <VStack gap={2}>
        <TextInput label={tr("What for")} isOptional={!!picked} value={title} onChange={typeTitle} placeholder={picked?.name ?? tr("Pizza night 36,50")} autoComplete="off" hasAutoFocus={!opts.title && !opts.category && !editing} status={err?.field === "title" ? { type: "error", message: err.msg } : undefined} />
        {q.span && minor ? (
          <HStack gap={2} aria-live="polite">
            <Fragment key={q.amount}>
              <ReadChip icon={<Icon icon={glyph("coins")} />} label={fmt(minor)} from={title.slice(q.span.start, q.span.end)} onRemove={() => typeTitle(removeSpans(title, [q.span!]).trim())} />
            </Fragment>
          </HStack>
        ) : null}
      </VStack>
      {!editing && !opts.inSpace && spaceChoice}
      <HStack gap={3}>
        <TextInput label={byItem ? tr("Bill total") : tr("Amount")} isOptional={byItem} hasAutoFocus={(!!opts.title || !!opts.category) && !editing} value={amount} onChange={(v) => { setAmount(v); setErr(null); }} inputMode="decimal" placeholder={byItem && order ? fmt(order.totalMinor) : "0.00"} width="100%" status={err?.field === "amount" ? { type: "error", message: err.msg } : undefined} />
        <span className="no-shrink">
          <Selector label={tr("Currency")} value={currency} onChange={(v) => v && setCurrency(v as Currency)} options={CURRENCY_OPTIONS.map((o) => ({ ...o, description: tr(o.description) }))} renderValue={(o) => o.label} presentation="adaptive" width={112} />
        </span>
      </HStack>
      {!alone && <PaidByRow s={s} sp={sp} value={paidBy} onChange={setPaidBy} />}
      {!(editing && isPersonal) && (
        <VStack gap={2}>
          {!editing && !wantsSplit && !alone && COSTS_TOGETHER && <TurnHint s={s} sp={sp} />}
          <ChipRow
            label={tr("Split the bill?")}
            isLabelShown
            chips={[
              { value: "split", label: tr("Split") },
              ...(COSTS_TOGETHER && !alone ? [{ value: "treat", label: paidBy === ME ? tr("My treat") : tr("{name}’s treat", { name: nameOf(s, paidBy) }) }] : []),
              { value: "own", label: tr("Not split") },
            ]}
            isPressed={(v) => v === (wantsSplit ? "split" : treat ? "treat" : "own")}
            onPress={reply}
          />
          {!wantsSplit && !alone && <Text type="supporting" color="secondary">{treat ? tr("A gift: it stays out of the balance.") : tr("It stays with whoever paid. Everyone here still sees it.")}</Text>}
        </VStack>
      )}
      {/* Nobody else can be in a personal space: the cost goes to one of the others, and the way back stays where it was tapped. */}
      {((wantsSplit && isPersonal) || isMoved) && (
        <VStack gap={2}>
          {isPersonal && wantsSplit && (
            <Text type="supporting" color={err?.field === "who" ? "inherit" : "secondary"} role={err?.field === "who" ? "alert" : undefined} textWrap="pretty">
              {tr("Your personal space is just for you.")} {spaces.length > 1 ? tr("Pick the space to split it in.") : tr("To split a bill, make a space for the two of you or your group first.")}
            </Text>
          )}
          {spaces.length > 1 ? spaceChoice : <HStack><Button variant="secondary" label={tr("Create a space")} href="/app/spaces" onClick={onLeave} /></HStack>}
        </VStack>
      )}
      {wantsSplit && alone && !isPersonal && <SplitWith sp={sp} people={people} onChange={(next) => { setPeople(next); setErr(null); }} error={err?.field === "who" ? err.msg : undefined} hasAutoFocus={wasAsked} full={(n) => memberBlock(stored, spaceId, n)} />}
      {split && alone && <PaidByRow s={s} sp={sp} value={paidBy} onChange={setPaidBy} />}
      {split && (
        <ChipRow
          label={tr("How to split")}
          isLabelShown
          chips={[{ value: "equal", label: tr("Equally") }, { value: "item", label: tr("By what each had") }]}
          isPressed={(v) => (v === "item") === byItem}
          onPress={(v) => { setByItem(v === "item"); setErr(null); }}
        />
      )}
      {split && byItem && (
        <VStack gap={2}>
          <Text type="supporting" color="secondary">{tr("Ordering in? Put in each person’s own part. Delivery or tip is shared by everyone who had something.")}</Text>
          {sp.members.map((m) => (
            <TextInput
              key={m.id}
              label={m.id === ME ? tr("You had") : tr("{name} had", { name: labelOf(m.id) })}
              value={items[m.id] ?? ""}
              onChange={(v) => { setItems((x) => ({ ...x, [m.id]: v })); setErr(null); }}
              inputMode="decimal"
              placeholder="0"
              autoComplete="off"
              status={itemMinor(m.id) === null ? { type: "error", message: tr("Like 12,50") } : undefined}
            />
          ))}
          <TextInput label={tr("Delivery, tip (shared)")} isOptional value={extra} onChange={(v) => { setExtra(v); setErr(null); }} inputMode="decimal" placeholder="0" autoComplete="off" />
          {order && (
            <Text type="supporting" color="secondary" hasTabularNumbers aria-live="polite">
              <span key={order.totalMinor} className="quick-chip">
                {order.shares.map((x) => `${x.memberId === ME ? trc("person", "You") : nameOf(s, x.memberId)} ${fmt(x.amountMinor)}`).join(" · ")}
              </span>
            </Text>
          )}
          {leftover > 0 && (
            <HStack><Button variant="secondary" label={tr("Share the other {amount} too", { amount: fmt(leftover) })} onClick={() => { setExtra(String(((parseAmountMinor(extra) ?? 0) + leftover) / 100)); setErr(null); }} /></HStack>
          )}
          {err?.field === "split" && <Text color="inherit" type="supporting" role="alert">{err.msg}</Text>}
        </VStack>
      )}
      {split && !byItem && <VStack gap={2}>
        {!alone && <Text type="label" id="split-between">{tr("Split equally between")}</Text>}
        {fromPlan?.length && !alone ? <Text type="supporting" color="secondary">{tr("The people going to “{title}”. Tap to change.", { title: opts.title ?? "" })}</Text> : null}
        {!alone && <ChipStrip>
          <HStack gap={2} role="group" aria-labelledby="split-between">
          {sp.members.map((m) => (
            <ToggleButton
              key={m.id}
              label={labelOf(m.id)}
              pressedIcon={<Icon icon={glyph("check")} />}
              isPressed={among.includes(m.id)}
              onPressedChange={(on) => { haptic("tap"); setAmong((a) => (on ? [...a, m.id] : a.filter((x) => x !== m.id))); setErr(null); }}
            >
              {labelOf(m.id)}
            </ToggleButton>
          ))}
          </HStack>
        </ChipStrip>}
        {eachText && <Text type="supporting" color="secondary" hasTabularNumbers aria-live="polite"><span key={eachText} className="quick-chip">{eachText}</span></Text>}
        {err?.field === "split" && <Text color="inherit" type="supporting" role="alert">{err.msg}</Text>}
      </VStack>}
      {isWaiting && (
        <Text type="supporting" color="secondary" role="status" textWrap="pretty">
          {noSeatText(spaceId)}. {tr("Until there is room, this cost is on this device only.")}{isTwice && !byItem && ` ${tr("Have they joined since? Tap their other name instead, and everyone sees it.")}`}
        </Text>
      )}
      {lines.length > 0 && (newCategory ? (
        <NewCategoryField value={newCategory} onChange={(n) => { setNewCategory(n); setErr(null); }} onClose={() => setNewCategory(null)} lines={lines} kind={sp.kind} note={asked && sameLine(asked, lines) ? tr("The budget has this one already.") : tr("It joins the budget with this cost.")} />
      ) : (
        <CategoryRow lines={lines} value={lineId} onPick={(key) => { setCategory(key); setFull(false); setErr(null); }} onNew={() => { if (lines.length < MAX_LINES) setNewCategory({ name: "" }); else setFull(true); }}>
          {isFull ? <Text type="supporting" color="secondary" role="status" textWrap="pretty">{fullText()}</Text> : <CategoryNote s={s} spaceId={spaceId} lines={lines} id={lineId} day={day} minor={minor ?? 0} currency={currency} except={editing?.id} />}
        </CategoryRow>
      ))}
      <WhenRow day={day} onChange={setDay} />
      {err?.field === "gone" && <div role="alert"><Banner status="error" title={tr("Not saved")} description={err.msg} /></div>}
    </Form>
  );
}
