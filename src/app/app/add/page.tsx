"use client";
import { Suspense, useState } from "react";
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
      <label className="field"><span>What</span><input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={80} placeholder="Dinner at ours" /></label>
      <SpaceSelect s={s} value={spaceId} onChange={setSpaceId} />
      <label className="field"><span>Date</span><input type="date" value={d} onChange={(e) => setD(e.target.value)} required /></label>
      <label className="toggle"><input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} /> All day</label>
      {!allDay && (
        <div className="grid-2">
          <label className="field"><span>From</span><input type="time" value={from} onChange={(e) => setFrom(e.target.value)} required /></label>
          <label className="field"><span>To</span><input type="time" value={to} onChange={(e) => setTo(e.target.value)} required /></label>
        </div>
      )}
      <button className="btn block">Add plan</button>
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
      <label className="field"><span>Task</span><input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={100} placeholder="Take out recycling" /></label>
      <SpaceSelect s={s} value={spaceId} onChange={(id) => { setSpaceId(id); setAssignee(""); }} />
      <div className="grid-2">
        <label className="field"><span>Due (optional)</span><input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></label>
        <label className="field"><span>Who</span>
          <select value={assignee} onChange={(e) => setAssignee(e.target.value)}>
            <option value="">Anyone</option>
            {sp?.members.map((m) => <option key={m.id} value={m.id}>{m.id === ME ? "Me" : m.name}</option>)}
          </select>
        </label>
      </div>
      <button className="btn block">Add task</button>
    </form>
  );
}

function ShoppingForm({ s, done }: { s: State; done: Done }) {
  const [spaceId, setSpaceId] = useState(defaultSpaceId(s));
  const [text, setText] = useState("");
  const go = (id: string) => done(`/app/space?id=${id}&tab=shopping`);
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); actions.addShopping(spaceId, text.split(/\n|,/)); go(spaceId); }}>
      <label className="field"><span>Items (one per line, or comma-separated)</span>
        <textarea autoFocus rows={4} value={text} onChange={(e) => setText(e.target.value)} required placeholder={"2 oat milk\nbread, eggs"} />
      </label>
      <SpaceSelect s={s} value={spaceId} onChange={setSpaceId} />
      <button className="btn block">Add to list</button>
    </form>
  );
}

function NoteForm({ s, done }: { s: State; done: Done }) {
  const [spaceId, setSpaceId] = useState(defaultSpaceId(s));
  const [text, setText] = useState("");
  const go = (id: string) => done(`/app/space?id=${id}&tab=notes`);
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); actions.addNote(spaceId, text); go(spaceId); }}>
      <label className="field"><span>Note</span><textarea autoFocus rows={5} value={text} onChange={(e) => setText(e.target.value)} required maxLength={2000} /></label>
      <SpaceSelect s={s} value={spaceId} onChange={setSpaceId} />
      <button className="btn block">Save note</button>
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
      <label className="field"><span>Question</span><input autoFocus value={q} onChange={(e) => setQ(e.target.value)} required maxLength={80} placeholder="Where should we eat?" /></label>
      <SpaceSelect s={s} value={spaceId} onChange={setSpaceId} excludePersonal />
      {opts.map((o, i) => (
        <label key={i} className="field"><span>Option {i + 1}</span>
          <input value={o} onChange={(e) => setOpts((p) => p.map((x, j) => (j === i ? e.target.value : x)))} maxLength={60} />
        </label>
      ))}
      {opts.length < 8 && <button type="button" className="btn secondary" onClick={() => setOpts((p) => [...p, ""])}>+ Add option</button>}
      <label className="field"><span>Closes (optional)</span><input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} /></label>
      <p className="caption">Tip: for dates, use Find time. Its options become calendar plans automatically.</p>
      {err && <p className="error" role="alert">{err}</p>}
      <button className="btn block">Create poll</button>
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
      <label className="field"><span>What for</span><input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={60} placeholder="Pizza night" /></label>
      <label className="field"><span>Space</span>
        <select value={spaceId} onChange={(e) => { setSpaceId(e.target.value); setAmong(spaceById(s, e.target.value)?.members.map((m) => m.id) ?? []); setPaidBy(ME); }}>
          {shared.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
      </label>
      <div className="grid-2">
        <label className="field"><span>Amount</span><input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required placeholder="0.00" pattern="[0-9]+([.,][0-9]{1,2})?" /></label>
        <label className="field"><span>Currency</span>
          <select value={currency} onChange={(e) => setCurrency(e.target.value as Currency)}>
            {(["EUR", "CZK", "GBP", "USD"] as const).map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
      </div>
      <label className="field"><span>Paid by</span>
        <select value={paidBy} onChange={(e) => setPaidBy(e.target.value)}>
          {sp.members.map((m) => <option key={m.id} value={m.id}>{m.id === ME ? "Me" : m.name}</option>)}
        </select>
      </label>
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
      {err && <p className="error" role="alert">{err}</p>}
      <button className="btn block">Add expense</button>
    </form>
  );
}
