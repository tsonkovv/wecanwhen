"use client";
import { Suspense, useState } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Selector } from "@astryxdesign/core/Selector";
import { Switch } from "@astryxdesign/core/Switch";
import { TextArea } from "@astryxdesign/core/TextArea";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Icon, type IconName } from "@/components/Icon";
import { useRouter, useSearchParams } from "next/navigation";
import { SpaceSelect, defaultSpaceId } from "@/components/app/SpaceSwitcher";
import { intervalFrom, todayISO } from "@/lib/dates";
import { splitEqually, type Currency } from "@/lib/domain/money";
import { ActionError, actions, spaceById, useAppState, ME, type State } from "@/lib/store";

type Kind = "event" | "task" | "shopping" | "note" | "poll" | "expense";
const tabs: { k: Kind; label: string; icon: IconName }[] = [
  { k: "event", label: "Plan", icon: "calendar" },
  { k: "task", label: "Task", icon: "checkCircle" },
  { k: "shopping", label: "Shopping", icon: "cart" },
  { k: "poll", label: "Poll", icon: "poll" },
  { k: "expense", label: "Expense", icon: "coins" },
  { k: "note", label: "Note", icon: "note" },
];

export default function AddPage() {
  return (
    <Suspense fallback={<div className="skeleton" />}>
      <AddRouter />
    </Suspense>
  );
}

function AddRouter() {
  const params = useSearchParams();
  const type = (params.get("type") as Kind) || "event";
  const date = params.get("date") ?? "";
  // Remount when the URL asks for a different form (pages stay alive between visits).
  return <AddInner key={`${type}|${date}`} initial={type} date={date || todayISO()} />;
}

function AddInner({ initial, date }: { initial: Kind; date: string }) {
  const s = useAppState()!;
  const router = useRouter();
  const [kind, setKind] = useState<Kind>(initial);
  const [nonce, setNonce] = useState(0);
  // After saving: clear the form (it stays mounted in the background), then navigate.
  const done = (path: string) => {
    setNonce((n) => n + 1);
    router.push(path);
  };
  return (
    <>
      <header className="page-head"><h1>Add</h1></header>
      <div className="add-tabs" role="tablist" aria-label="What to add">
        {tabs.map((t) => (
          <button key={t.k} type="button" role="tab" aria-selected={kind === t.k} className="add-tab" onClick={() => setKind(t.k)}>
            <Icon name={t.icon} size={22} />{t.label}
          </button>
        ))}
      </div>
      <div className="card" role="tabpanel" key={`${kind}-${nonce}`}>
        {kind === "event" && <EventForm s={s} date={date} done={done} />}
        {kind === "task" && <TaskForm s={s} done={done} />}
        {kind === "shopping" && <ShoppingForm s={s} done={done} />}
        {kind === "note" && <NoteForm s={s} done={done} />}
        {kind === "poll" && <PollForm s={s} done={done} />}
        {kind === "expense" && <ExpenseForm s={s} done={done} />}
      </div>
    </>
  );
}

type Done = (path: string) => void;

function EventForm({ s, date, done }: { s: State; date: string; done: Done }) {
  const [spaceId, setSpaceId] = useState(defaultSpaceId(s));
  const [title, setTitle] = useState("");
  const [d, setD] = useState(date);
  const [allDay, setAllDay] = useState(false);
  const [from, setFrom] = useState("18:00");
  const [to, setTo] = useState("20:00");
  return (
    <form className="stack" onSubmit={(e) => {
      e.preventDefault();
      const iv = allDay ? intervalFrom(d, "00:00", "00:00") : intervalFrom(d, from, to);
      actions.addEvent({ spaceId, title: title.trim(), allDay, ...iv });
      done("/app/calendar");
    }}>
      <TextInput label="What" value={title} onChange={setTitle} hasAutoFocus isRequired placeholder="Dinner at ours" width="100%" />
      <SpaceSelect s={s} value={spaceId} onChange={setSpaceId} />
      <label className="field"><span>Date</span><input type="date" value={d} onChange={(e) => setD(e.target.value)} required /></label>
      <Switch label="All day" value={allDay} onChange={setAllDay} />
      {!allDay && (
        <div className="grid-2">
          <label className="field"><span>From</span><input type="time" value={from} onChange={(e) => setFrom(e.target.value)} required /></label>
          <label className="field"><span>To</span><input type="time" value={to} onChange={(e) => setTo(e.target.value)} required /></label>
        </div>
      )}
      <Button type="submit" variant="primary" size="lg" width="100%" label="Add plan" isDisabled={!title.trim() || !d} />
    </form>
  );
}

function TaskForm({ s, done }: { s: State; done: Done }) {
  const [spaceId, setSpaceId] = useState(defaultSpaceId(s));
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const [assignee, setAssignee] = useState("");
  const go = (id: string) => done(`/app/space?id=${id}&tab=tasks`);
  const sp = spaceById(s, spaceId);
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); actions.addTask(spaceId, title, due || undefined, assignee || undefined); go(spaceId); }}>
      <TextInput label="Task" value={title} onChange={setTitle} hasAutoFocus isRequired placeholder="Take out recycling" width="100%" />
      <SpaceSelect s={s} value={spaceId} onChange={(id) => { setSpaceId(id); setAssignee(""); }} />
      <div className="grid-2">
        <label className="field"><span>Due (optional)</span><input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></label>
        <Selector label="Who" width="100%" value={assignee || "anyone"} onChange={(v) => setAssignee(!v || v === "anyone" ? "" : v)}
          options={[{ value: "anyone", label: "Anyone" }, ...(sp?.members ?? []).map((m) => ({ value: m.id, label: m.id === ME ? "Me" : m.name }))]} />
      </div>
      <Button type="submit" variant="primary" size="lg" width="100%" label="Add task" isDisabled={!title.trim()} />
    </form>
  );
}

function ShoppingForm({ s, done }: { s: State; done: Done }) {
  const [spaceId, setSpaceId] = useState(defaultSpaceId(s));
  const [text, setText] = useState("");
  const go = (id: string) => done(`/app/space?id=${id}&tab=shopping`);
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); actions.addShopping(spaceId, text.split(/\n|,/)); go(spaceId); }}>
      <TextArea label="Items" description="One per line, or separated by commas" rows={4} value={text} onChange={setText} isRequired placeholder={"2 oat milk\nbread, eggs"} />
      <SpaceSelect s={s} value={spaceId} onChange={setSpaceId} />
      <Button type="submit" variant="primary" size="lg" width="100%" label="Add to list" isDisabled={!text.trim()} />
    </form>
  );
}

function NoteForm({ s, done }: { s: State; done: Done }) {
  const [spaceId, setSpaceId] = useState(defaultSpaceId(s));
  const [text, setText] = useState("");
  const go = (id: string) => done(`/app/space?id=${id}&tab=notes`);
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); actions.addNote(spaceId, text); go(spaceId); }}>
      <TextArea label="Note" rows={5} value={text} onChange={setText} isRequired maxLength={2000} />
      <SpaceSelect s={s} value={spaceId} onChange={setSpaceId} />
      <Button type="submit" variant="primary" size="lg" width="100%" label="Save note" isDisabled={!text.trim()} />
    </form>
  );
}

function PollForm({ s, done }: { s: State; done: Done }) {
  const [spaceId, setSpaceId] = useState(defaultSpaceId(s));
  const [q, setQ] = useState("");
  const [opts, setOpts] = useState(["", ""]);
  const [deadline, setDeadline] = useState("");
  const [err, setErr] = useState("");
  const go = (id: string) => done(`/app/space?id=${id}&tab=polls`);
  return (
    <form className="stack" onSubmit={(e) => {
      e.preventDefault();
      try { actions.addPoll(spaceId, q, opts.map((label) => ({ label })), deadline || undefined); go(spaceId); }
      catch (x) { setErr(x instanceof ActionError ? x.message : "Couldn’t create poll."); }
    }}>
      <TextInput label="Question" value={q} onChange={setQ} hasAutoFocus isRequired placeholder="Where should we eat?" width="100%" />
      <SpaceSelect s={s} value={spaceId} onChange={setSpaceId} excludePersonal />
      {opts.map((o, i) => (
        <TextInput key={i} label={`Option ${i + 1}`} value={o} onChange={(v) => setOpts((p) => p.map((x, j) => (j === i ? v : x)))} width="100%" />
      ))}
      {opts.length < 8 && <Button variant="secondary" width="100%" label="Add option" icon={<Icon name="plus" size={18} />} onClick={() => setOpts((p) => [...p, ""])} />}
      <label className="field"><span>Closes (optional)</span><input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} /></label>
      <p className="caption">Tip: for dates, use Find time. Its options become calendar plans automatically.</p>
      {err && <Banner status="error" title={err} />}
      <Button type="submit" variant="primary" size="lg" width="100%" label="Create poll" isDisabled={!q.trim()} />
    </form>
  );
}

function ExpenseForm({ s, done }: { s: State; done: Done }) {
  const shared = s.spaces.filter((x) => x.kind !== "personal");
  const [spaceId, setSpaceId] = useState(shared.find((x) => x.id === s.activeSpaceId)?.id ?? shared[0]?.id ?? "");
  const sp = spaceById(s, spaceId);
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState<Currency>(s.profile.currency);
  const [paidBy, setPaidBy] = useState(ME);
  const [among, setAmong] = useState<string[]>(sp?.members.map((m) => m.id) ?? []);
  const [err, setErr] = useState("");
  const go = (id: string) => done(`/app/space?id=${id}&tab=money`);
  if (!sp) return <p className="empty">Expenses are split inside a shared space. Create one first.</p>;
  return (
    <form className="stack" onSubmit={(e) => {
      e.preventDefault();
      const minor = Math.round(Number(amount.replace(",", ".")) * 100);
      if (!Number.isFinite(minor) || minor <= 0) return setErr("Enter an amount above zero.");
      if (among.length === 0) return setErr("Pick at least one person to split with.");
      actions.addExpense({ spaceId, title: title.trim(), paidBy, currency, totalMinor: minor, shares: splitEqually(minor, among), date: todayISO() });
      go(spaceId);
    }}>
      <TextInput label="What for" value={title} onChange={setTitle} hasAutoFocus isRequired placeholder="Pizza night" width="100%" />
      <Selector label="Space" width="100%" value={spaceId} options={shared.map((x) => ({ value: x.id, label: x.name }))}
        onChange={(v) => { if (!v) return; setSpaceId(v); setAmong(spaceById(s, v)?.members.map((m) => m.id) ?? []); setPaidBy(ME); }} />
      <div className="grid-2">
        <TextInput label="Amount" inputMode="decimal" value={amount} onChange={setAmount} isRequired placeholder="0.00" width="100%" />
        <Selector label="Currency" width="100%" value={currency} onChange={(v) => v && setCurrency(v as Currency)} options={["EUR", "CZK", "GBP", "USD"]} />
      </div>
      <Selector label="Paid by" width="100%" value={paidBy} onChange={(v) => v && setPaidBy(v)} options={sp.members.map((m) => ({ value: m.id, label: m.id === ME ? "Me" : m.name }))} />
      <fieldset className="field">
        <legend>Split equally between</legend>
        <div className="chips">
          {sp.members.map((m) => (
            <button key={m.id} type="button" className="chip" aria-pressed={among.includes(m.id)}
              onClick={() => setAmong((a) => (a.includes(m.id) ? a.filter((x) => x !== m.id) : [...a, m.id]))}>
              {m.id === ME ? "Me" : m.name}
            </button>
          ))}
        </div>
      </fieldset>
      {err && <Banner status="error" title={err} />}
      <Button type="submit" variant="primary" size="lg" width="100%" label="Add expense" isDisabled={!title.trim() || !amount.trim()} />
    </form>
  );
}
