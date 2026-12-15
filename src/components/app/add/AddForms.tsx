"use client";
/**
 * The six "Add" forms, built from Astryx inputs. Each saves straight to the
 * on-device store (optimistic: it is there the moment you tap) and reports what
 * it added so the sheet can confirm it with a toast that offers View and Undo.
 * Inputs are forgiving (Postel's law): "2 oat milk, bread" becomes two items with
 * a quantity, amounts accept "12,50", "€ 1 234,50" or "1,234.50" and show what
 * was understood before saving.
 */
import { notifyMoment } from "@/lib/push";
import { useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@astryxdesign/core/Button";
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
import { asDate, asTime } from "@/components/ui/dateTypes";
import { defaultSpaceId } from "@/components/app/SpaceSwitcher";
import { intervalFrom, todayISO } from "@/lib/dates";
import { formatMoney, parseAmountMinor, splitEqually, type Currency } from "@/lib/domain/money";
import { repeatLabel, type RepeatUnit } from "@/lib/domain/repeat";
import { ActionError, actions, FORMER_MEMBER, spaceById, ME, type State } from "@/lib/store";
import { weekStartDay } from "@/lib/prefs";

export type AddKind = "event" | "task" | "shopping" | "poll" | "expense" | "note";
export type Added = { message: string; href: string; undo?: () => void; celebrate?: boolean };
export type AddOptions = {
  date?: string;
  spaceId?: string;
  /** Expense from a plan (WCW-052): what it was for, and who to split it between (the people going). */
  title?: string;
  among?: string[];
};
type FormProps = { s: State; opts: AddOptions; onDone: (a: Added) => void };

export function AddForm({ kind, ...p }: FormProps & { kind: AddKind }) {
  switch (kind) {
    case "event": return <EventForm {...p} />;
    case "task": return <TaskForm {...p} />;
    case "shopping": return <ShoppingForm {...p} />;
    case "poll": return <PollForm {...p} />;
    case "expense": return <ExpenseForm {...p} />;
    case "note": return <NoteForm {...p} />;
  }
}

function Form({ onSubmit, children, submit }: { onSubmit: () => void; children: ReactNode; submit: string }) {
  return (
    <form
      noValidate
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <VStack gap={4}>
        {children}
        <Button type="submit" variant="primary" size="lg" label={submit} width="100%" />
      </VStack>
    </form>
  );
}

function SpaceField({ s, value, onChange, sharedOnly = false }: { s: State; value: string; onChange: (id: string) => void; sharedOnly?: boolean }) {
  const options = s.spaces.filter((x) => !sharedOnly || x.kind !== "personal").map((x) => ({ value: x.id, label: x.name }));
  return <Selector label="Space" options={options} value={value} onChange={(v) => v && onChange(v)} presentation="adaptive" />;
}

const nameOf = (s: State, id: string) => (id === ME ? "Me" : s.spaces.flatMap((x) => x.members).find((m) => m.id === id)?.name ?? FORMER_MEMBER);

function EventForm({ s, opts, onDone }: FormProps) {
  const [spaceId, setSpaceId] = useState(opts.spaceId ?? defaultSpaceId(s));
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(opts.date ?? todayISO());
  const [allDay, setAllDay] = useState(false);
  const [from, setFrom] = useState("18:00");
  const [to, setTo] = useState("20:00");
  const [err, setErr] = useState("");
  return (
    <Form
      submit="Add plan"
      onSubmit={() => {
        if (!title.trim()) return setErr("Give the plan a name.");
        if (!allDay && to <= from && !(to < "06:00")) return setErr("End after it starts (or before 06:00 for overnight).");
        const iv = allDay ? intervalFrom(date, "00:00", "00:00") : intervalFrom(date, from, to);
        const id = actions.addEvent({ spaceId, title: title.trim(), allDay, ...iv });
        notifyMoment("plan");
        onDone({ message: `“${title.trim()}” is in the calendar`, href: "/app/calendar", undo: () => actions.deleteEvent(id), celebrate: true });
      }}
    >
      <TextInput label="What" value={title} onChange={(v) => { setTitle(v); setErr(""); }} placeholder="Dinner at ours" hasAutoFocus enterKeyHint="next" status={err ? { type: "error", message: err } : undefined} />
      <SpaceField s={s} value={spaceId} onChange={setSpaceId} />
      <DateInput label="Day" value={asDate(date)} onChange={(v) => v && setDate(v)} format="date_weekday" weekStartsOn={weekStartDay()} />
      <Switch label="All day" value={allDay} onChange={setAllDay} labelSpacing="spread" labelPosition="start" />
      {!allDay && (
        <HStack gap={3}>
          <TimeInput label="From" value={asTime(from)} onChange={(v) => v && setFrom(v)} width="100%" hourFormat="24h" />
          <TimeInput label="To" value={asTime(to)} onChange={(v) => v && setTo(v)} width="100%" hourFormat="24h" />
        </HStack>
      )}
    </Form>
  );
}

function TaskForm({ s, opts, onDone }: FormProps) {
  const [spaceId, setSpaceId] = useState(opts.spaceId ?? defaultSpaceId(s));
  const [title, setTitle] = useState("");
  const [due, setDue] = useState<string | undefined>(opts.date);
  const [who, setWho] = useState("");
  const [repeat, setRepeat] = useState("never");
  const [turns, setTurns] = useState(false);
  const [err, setErr] = useState("");
  const sp = spaceById(s, spaceId);
  const members = sp?.members ?? [];
  const canTakeTurns = repeat !== "never" && members.length > 1;
  return (
    <Form
      submit="Add task"
      onSubmit={() => {
        if (!title.trim()) return setErr("What needs doing?");
        const rule = REPEATS.find((r) => r.value === repeat)?.rule;
        // taking turns: everyone in the space, in order, starting with Who (or the first person)
        const rotate = rule && canTakeTurns && turns ? members.map((m) => m.id) : undefined;
        const owner = who || (rotate ? rotate[0] : undefined);
        const id = actions.addTask(spaceId, title, due || undefined, owner, rule ? { ...rule, ...(rotate ? { rotate } : {}) } : undefined);
        onDone({ message: `Added “${title.trim()}”${rule ? `, ${repeatLabel(rule).toLowerCase()}` : ""}`, href: `/app/space?id=${spaceId}&tab=tasks`, undo: () => actions.deleteTask(id) });
      }}
    >
      <TextInput label="Task" value={title} onChange={(v) => { setTitle(v); setErr(""); }} placeholder="Take out recycling" hasAutoFocus status={err ? { type: "error", message: err } : undefined} />
      <SpaceField s={s} value={spaceId} onChange={(id) => { setSpaceId(id); setWho(""); }} />
      <DateInput label="Due" isOptional value={due ? asDate(due) : undefined} onChange={(v) => setDue(v)} hasClear format="date_weekday" weekStartsOn={weekStartDay()} />
      <Selector
          label="Who"
          presentation="adaptive"
          value={who || "anyone"}
          onChange={(v) => setWho(!v || v === "anyone" ? "" : v)}
          options={[{ value: "anyone", label: "Anyone" }, ...(sp?.members ?? []).map((m) => ({ value: m.id, label: nameOf(s, m.id) }))]}
        />
      <Selector
        label="Repeats"
        presentation="adaptive"
        value={repeat}
        onChange={(v) => setRepeat(v || "never")}
        options={REPEATS.map(({ value, label }) => ({ value, label }))}
      />
      {repeat !== "never" && !due && <Text type="supporting" color="secondary">Starts today. Pick a due day to start on another day.</Text>}
      {canTakeTurns && (
        <Switch label="Take turns" description={`Passes to the next person each time it’s done: ${members.map((m) => nameOf(s, m.id)).join(", ")}`} value={turns} onChange={setTurns} labelSpacing="spread" labelPosition="start" />
      )}
    </Form>
  );
}

const REPEATS: { value: string; label: string; rule?: { every: RepeatUnit; interval: number } }[] = [
  { value: "never", label: "Doesn’t repeat" },
  { value: "day", label: "Every day", rule: { every: "day", interval: 1 } },
  { value: "week", label: "Every week", rule: { every: "week", interval: 1 } },
  { value: "2week", label: "Every 2 weeks", rule: { every: "week", interval: 2 } },
  { value: "month", label: "Every month", rule: { every: "month", interval: 1 } },
];

function ShoppingForm({ s, opts, onDone }: FormProps) {
  const [spaceId, setSpaceId] = useState(opts.spaceId ?? defaultSpaceId(s));
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  return (
    <Form
      submit="Add to list"
      onSubmit={() => {
        const ids = actions.addShopping(spaceId, text.split(/\n|,/));
        if (!ids.length) return setErr("Type at least one item.");
        onDone({
          message: ids.length === 1 ? "1 item added" : `${ids.length} items added`,
          href: `/app/space?id=${spaceId}&tab=shopping`,
          undo: () => ids.forEach((id) => actions.deleteShopping(id)),
        });
      }}
    >
      <TextArea
        label="Items"
        description="One per line or separated by commas. “2 oat milk” keeps the quantity."
        rows={4}
        value={text}
        onChange={(v) => { setText(v); setErr(""); }}
        placeholder={"2 oat milk\nbread, eggs"}
        status={err ? { type: "error", message: err } : undefined}
      />
      <SpaceField s={s} value={spaceId} onChange={setSpaceId} />
    </Form>
  );
}

function NoteForm({ s, opts, onDone }: FormProps) {
  const [spaceId, setSpaceId] = useState(opts.spaceId ?? defaultSpaceId(s));
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  return (
    <Form
      submit="Save note"
      onSubmit={() => {
        if (!text.trim()) return setErr("The note is empty.");
        const id = actions.addNote(spaceId, text);
        onDone({ message: "Note saved", href: `/app/space?id=${spaceId}&tab=notes`, undo: () => actions.deleteNote(id) });
      }}
    >
      <TextArea label="Note" rows={5} value={text} onChange={(v) => { setText(v); setErr(""); }} maxLength={2000} placeholder="Wi-Fi password, door code, gift ideas…" status={err ? { type: "error", message: err } : undefined} />
      <SpaceField s={s} value={spaceId} onChange={setSpaceId} />
    </Form>
  );
}

function PollForm({ s, opts, onDone }: FormProps) {
  const shared = s.spaces.filter((x) => x.kind !== "personal");
  const [spaceId, setSpaceId] = useState(opts.spaceId && shared.some((x) => x.id === opts.spaceId) ? opts.spaceId : defaultSpaceId(s));
  const [q, setQ] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const [deadline, setDeadline] = useState<string | undefined>();
  const [err, setErr] = useState("");
  if (!shared.length) return <Text color="secondary">Polls are for shared spaces. Create one in Spaces first.</Text>;
  return (
    <Form
      submit="Create poll"
      onSubmit={() => {
        if (!q.trim()) return setErr("Ask a question.");
        try {
          const id = actions.addPoll(spaceId, q, options.map((label) => ({ label })), deadline);
          notifyMoment("poll");
          onDone({ message: "Poll created. Everyone can vote now.", href: `/app/space?id=${spaceId}&tab=polls`, undo: () => actions.deletePoll(id) });
        } catch (x) {
          setErr(x instanceof ActionError ? x.message : "Couldn’t create the poll.");
        }
      }}
    >
      <TextInput label="Question" value={q} onChange={(v) => { setQ(v); setErr(""); }} placeholder="Where should we eat?" hasAutoFocus status={err ? { type: "error", message: err } : undefined} />
      <SpaceField s={s} value={spaceId} onChange={setSpaceId} sharedOnly />
      {options.map((o, i) => (
        <TextInput key={i} label={`Option ${i + 1}`} value={o} onChange={(v) => setOptions((p) => p.map((x, j) => (j === i ? v : x)))} placeholder={i === 0 ? "Pizza" : i === 1 ? "Ramen" : "Another idea"} />
      ))}
      {options.length < 8 && <Button label="Add option" variant="ghost" icon={<Icon icon={glyph("plus")} />} onClick={() => setOptions((p) => [...p, ""])} />}
      <DateInput label="Voting closes" isOptional value={deadline ? asDate(deadline) : undefined} onChange={setDeadline} hasClear format="date" weekStartsOn={weekStartDay()} />
      <Text type="supporting" color="secondary">Choosing between dates? Use Find time: its options turn into calendar plans.</Text>
    </Form>
  );
}

const CURRENCIES: Currency[] = ["EUR", "CZK", "GBP", "USD"];

function ExpenseForm({ s, opts, onDone }: FormProps) {
  const shared = s.spaces.filter((x) => x.kind !== "personal");
  const [spaceId, setSpaceId] = useState(shared.find((x) => x.id === (opts.spaceId ?? s.activeSpaceId))?.id ?? shared[0]?.id ?? "");
  const sp = spaceById(s, spaceId);
  const [title, setTitle] = useState(opts.title ?? "");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState<Currency>(s.profile.currency);
  const [paidBy, setPaidBy] = useState(ME);
  const fromPlan = opts.among?.filter((id) => sp?.members.some((m) => m.id === id));
  const [among, setAmong] = useState<string[]>(fromPlan?.length ? fromPlan : sp?.members.map((m) => m.id) ?? []);
  const [err, setErr] = useState<{ field: "title" | "amount" | "split"; msg: string } | null>(null);
  const minor = parseAmountMinor(amount);
  const fmt = (n: number) => formatMoney({ amountMinor: n, currency }, typeof navigator !== "undefined" ? navigator.language : "en");
  if (!sp) return <Text color="secondary">Costs are split inside a shared space. Create one in Spaces first.</Text>;
  return (
    <Form
      submit="Add expense"
      onSubmit={() => {
        if (!title.trim()) return setErr({ field: "title", msg: "What was it for?" });
        if (minor === null) return setErr({ field: "amount", msg: "Enter an amount like 12,50 or 12.50." });
        if (minor <= 0) return setErr({ field: "amount", msg: "Enter an amount above zero." });
        if (among.length === 0) return setErr({ field: "split", msg: "Pick at least one person." });
        const id = actions.addExpense({ spaceId, title: title.trim(), paidBy, currency, totalMinor: minor, shares: splitEqually(minor, among), date: todayISO() });
        onDone({ message: `“${title.trim()}”, ${fmt(minor)}, split between ${among.length}`, href: `/app/space?id=${spaceId}&tab=money`, undo: () => actions.deleteExpense(id) });
      }}
    >
      <TextInput label="What for" value={title} onChange={(v) => { setTitle(v); setErr(null); }} placeholder="Pizza night" hasAutoFocus={!opts.title} status={err?.field === "title" ? { type: "error", message: err.msg } : undefined} />
      <SpaceField
        s={s}
        sharedOnly
        value={spaceId}
        onChange={(id) => { setSpaceId(id); setAmong(spaceById(s, id)?.members.map((m) => m.id) ?? []); setPaidBy(ME); }}
      />
      <HStack gap={3}>
        <TextInput label="Amount" value={amount} onChange={(v) => { setAmount(v); setErr(null); }} inputMode="decimal" placeholder="0.00" width="100%" description={minor ? `= ${fmt(minor)}` : "Like 12,50 or 12.50"} status={err?.field === "amount" ? { type: "error", message: err.msg } : undefined} />
        <Selector label="Currency" value={currency} onChange={(v) => v && setCurrency(v as Currency)} options={CURRENCIES} presentation="adaptive" />
      </HStack>
      <Selector label="Paid by" value={paidBy} onChange={(v) => v && setPaidBy(v)} options={sp.members.map((m) => ({ value: m.id, label: nameOf(s, m.id) }))} presentation="adaptive" />
      <VStack gap={2}>
        <Text type="label">Split equally between</Text>
        {fromPlan?.length ? <Text type="supporting" color="secondary">The people going to “{opts.title}”. Tap to change.</Text> : null}
        <HStack gap={2} wrap="wrap">
          {sp.members.map((m) => (
            <ToggleButton
              key={m.id}
              label={nameOf(s, m.id)}
              isPressed={among.includes(m.id)}
              onPressedChange={(on) => { setAmong((a) => (on ? [...a, m.id] : a.filter((x) => x !== m.id))); setErr(null); }}
            >
              {nameOf(s, m.id)}
            </ToggleButton>
          ))}
        </HStack>
        {err?.field === "split" && <Text color="inherit" type="supporting" role="alert">{err.msg}</Text>}
      </VStack>
    </Form>
  );
}
