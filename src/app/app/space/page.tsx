"use client";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { SpaceBadge } from "@/components/app/SpaceBadge";
import { celebrate } from "@/lib/celebrate";
import { atLocal, fmtDayShort, fmtTime, todayISO } from "@/lib/dates";
import { balances, formatMoney, suggestSettlements, type Currency } from "@/lib/domain/money";
import { memberCap } from "@/lib/domain/entitlements";
import { ActionError, actions, memberName, spaceById, useAppState, ME, type Space, type State } from "@/lib/store";
import { createInviteLink, InviteError } from "@/lib/cloud/sync";
import { cloudEnabled } from "@/lib/cloud/client";

type Tab = "shopping" | "tasks" | "polls" | "money" | "notes" | "people";

export default function SpacePage() {
  return (
    <Suspense fallback={<div className="skeleton" />}>
      <SpaceRouter />
    </Suspense>
  );
}

function SpaceRouter() {
  const params = useSearchParams();
  const id = params.get("id");
  const tab = params.get("tab");
  // Pages stay alive between visits: remount when a link targets another space or tab.
  return <SpaceInner key={`${id}|${tab}`} id={id} requested={tab as Tab | null} />;
}

function SpaceInner({ id, requested }: { id: string | null; requested: Tab | null }) {
  const s = useAppState()!;
  const sp = spaceById(s, id);
  const isShared = sp && sp.kind !== "personal";
  const tabs: { k: Tab; label: string }[] = [
    { k: "shopping", label: "Shopping" },
    { k: "tasks", label: "Tasks" },
    ...(isShared ? [{ k: "polls" as Tab, label: "Polls" }, { k: "money" as Tab, label: "Expenses" }] : []),
    { k: "notes", label: "Notes" },
    ...(isShared ? [{ k: "people" as Tab, label: "People" }] : []),
  ];
  const fallback: Tab = sp?.kind === "friends" ? "polls" : "shopping";
  const [tab, setTab] = useState<Tab>(requested && tabs.some((t) => t.k === requested) ? requested : fallback);

  if (!sp) {
    return <p className="empty">This space doesn’t exist on this device. <Link href="/app/spaces">All spaces</Link></p>;
  }
  return (
    <>
      <header className="page-head">
        <Link href="/app/spaces" className="back">‹ Spaces</Link>
        <div className="row">
          <h1>{sp.name}</h1>
          <SpaceBadge space={sp} large />
        </div>
        <p className="caption">{sp.kind === "personal" ? "Only you" : sp.members.map((m) => (m.id === ME ? "You" : m.name)).join(", ")} · Private space</p>
      </header>
      {isShared && sp.members.length > 1 && (
        <Link href="/app/find-time" className="card item bg-shared" onClick={() => actions.setActiveSpace(sp.id)}>
          <span className="dot soft-lilac"><Icon name="calendarCheck" size={20} /></span>
          <div className="body"><p>Find time together</p><p className="caption-inherit">See when everyone is free</p></div>
          <span className="trail"><Icon name="arrowRight" size={18} /></span>
        </Link>
      )}
      <div className="chips scroll-x" role="tablist" aria-label="Sections">
        {tabs.map((t) => (
          <button key={t.k} type="button" role="tab" className="chip" aria-selected={tab === t.k}
            onClick={() => { setTab(t.k); window.history.replaceState(null, "", `/app/space?id=${sp.id}&tab=${t.k}`); }}>
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {tab === "shopping" && <Shopping s={s} sp={sp} />}
        {tab === "tasks" && <Tasks s={s} sp={sp} />}
        {tab === "polls" && <Polls s={s} sp={sp} />}
        {tab === "money" && <Money s={s} sp={sp} />}
        {tab === "notes" && <Notes s={s} sp={sp} />}
        {tab === "people" && <People sp={sp} />}
      </div>
    </>
  );
}

function QuickAdd({ placeholder, onAdd, label }: { placeholder: string; onAdd: (v: string) => void; label: string }) {
  const [v, setV] = useState("");
  return (
    <form className="quick-add" onSubmit={(e) => { e.preventDefault(); if (v.trim()) { onAdd(v); setV(""); } }}>
      <input value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} aria-label={label} maxLength={100} />
      <button className="btn small" aria-label={label}>Add</button>
    </form>
  );
}

function Shopping({ s, sp }: { s: State; sp: Space }) {
  const items = s.shopping.filter((x) => x.spaceId === sp.id);
  const open = items.filter((x) => !x.done);
  const bought = items.filter((x) => x.done);
  return (
    <div className="stack">
      <QuickAdd placeholder="2 milk, bread…" label="Add shopping items" onAdd={(v) => actions.addShopping(sp.id, v.split(","))} />
      {open.length === 0 && <p className="empty">Nothing to buy right now.</p>}
      <ul className="list">
        {open.map((x) => (
          <li key={x.id} className="card item tight">
            <button type="button" className="check" aria-label={`Bought ${x.title}`} onClick={() => actions.toggleShopping(x.id)} />
            <div className="body"><p>{x.title}</p></div>
            {x.qty && <span className="badge">{x.qty}</span>}
          </li>
        ))}
      </ul>
      {bought.length > 0 && (
        <>
          <div className="row-between"><h3>In the basket ({bought.length})</h3><button className="btn ghost small" onClick={() => actions.clearBought(sp.id)}>Clear</button></div>
          <ul className="list">
            {bought.map((x) => (
              <li key={x.id} className="card item tight done">
                <button type="button" className="check on" aria-label={`Put back ${x.title}`} onClick={() => actions.toggleShopping(x.id)}><Icon name="check" size={16} strokeWidth={2.5} /></button>
                <div className="body"><p>{x.title}</p></div>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function Tasks({ s, sp }: { s: State; sp: Space }) {
  const today = todayISO();
  const tasks = s.tasks.filter((t) => t.spaceId === sp.id).sort((a, b) => Number(a.done) - Number(b.done) || (a.due ?? "9").localeCompare(b.due ?? "9"));
  return (
    <div className="stack">
      <QuickAdd placeholder="New task" label="Add task" onAdd={(v) => actions.addTask(sp.id, v)} />
      {tasks.length === 0 && <p className="empty">No tasks yet.</p>}
      <ul className="list">
        {tasks.map((t) => (
          <li key={t.id} className={`card item tight ${t.done ? "done" : ""}`}>
            <button type="button" className={`check ${t.done ? "on" : ""}`} aria-label={t.done ? `Reopen ${t.title}` : `Complete ${t.title}`} onClick={() => actions.toggleTask(t.id)}>{t.done && <Icon name="check" size={16} strokeWidth={2.5} />}</button>
            <div className="body">
              <p>{t.title}</p>
              {(t.due || t.assignee) && (
                <p className="caption">
                  {t.due ? (t.due < today && !t.done ? "Overdue" : t.due === today ? "Today" : fmtDayShort(atLocal(t.due, "12:00"))) : ""}
                  {t.due && t.assignee ? " · " : ""}{t.assignee ? memberName(s, t.assignee) : ""}
                </p>
              )}
            </div>
            <button type="button" className="icon-btn" aria-label={`Delete ${t.title}`} onClick={() => actions.deleteTask(t.id)}><Icon name="x" size={18} /></button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Polls({ s, sp }: { s: State; sp: Space }) {
  const polls = s.polls.filter((p) => p.spaceId === sp.id);
  const [voter, setVoter] = useState(ME);
  return (
    <div className="stack">
      <div className="row-between">
        <label className="row-gap">
          <span className="caption">Voting as</span>
          <select value={voter} onChange={(e) => setVoter(e.target.value)} className="inline-select">
            {sp.members.map((m) => <option key={m.id} value={m.id}>{m.id === ME ? "Me" : m.name}</option>)}
          </select>
        </label>
        <Link href="/app/add?type=poll" className="btn small">+ Poll</Link>
      </div>
      {polls.length === 0 && <p className="empty">No polls yet. Pick times in Find time, or ask any question.</p>}
      {polls.map((p) => {
        const total = p.options.reduce((n, o) => n + o.votes.length, 0);
        const max = Math.max(...p.options.map((o) => o.votes.length));
        return (
          <section key={p.id} className="card stack">
            <div className="row-between">
              <h3>{p.question}</h3>
              <button type="button" className="icon-btn" aria-label="Delete poll" onClick={() => confirm("Delete this poll?") && actions.deletePoll(p.id)}><Icon name="x" size={18} /></button>
            </div>
            <p className="caption">
              {p.confirmedOptionId ? "Decided" : `${total} vote${total === 1 ? "" : "s"}${p.deadline ? ` · closes ${fmtDayShort(atLocal(p.deadline, "12:00"))}` : ""}`}
            </p>
            {p.options.map((o) => {
              const mine = o.votes.includes(voter);
              const win = p.confirmedOptionId === o.id;
              return (
                <div key={o.id} className={`poll-opt ${win ? "bg-shared" : ""}`}>
                  <button type="button" className="poll-vote" aria-pressed={mine} disabled={!!p.confirmedOptionId} onClick={() => actions.toggleVote(p.id, o.id, voter)}>
                    <span className="row-between">
                      <strong className="row-gap">{win && <Icon name="checkCircle" size={18} />}{o.label}</strong>
                      <span className="caption-inherit">{o.votes.length}{mine ? " · your vote" : ""}</span>
                    </span>
                    <span className="bar"><i style={{ width: `${total ? (o.votes.length / total) * 100 : 0}%` }} /></span>
                    {o.votes.length > 0 && <span className="caption-inherit voters">{o.votes.map((v) => (v === ME ? "you" : memberName(s, v))).join(", ")}</span>}
                  </button>
                  {!p.confirmedOptionId && o.votes.length === max && max > 0 && (
                    <button type="button" className="btn small" onClick={(e) => { const at = e.currentTarget.getBoundingClientRect(); actions.confirmPoll(p.id, o.id); celebrate(at); }}>
                      {o.start ? "Confirm & add to calendar" : "Confirm"}
                    </button>
                  )}
                </div>
              );
            })}
            {p.eventId && <Link href="/app/calendar" className="caption">Added to the calendar</Link>}
          </section>
        );
      })}
    </div>
  );
}

function Money({ s, sp }: { s: State; sp: Space }) {
  const expenses = s.expenses.filter((e) => e.spaceId === sp.id);
  const settlements = s.settlements.filter((e) => e.spaceId === sp.id);
  const currencies = [...new Set([...expenses.map((e) => e.currency), ...settlements.map((x) => x.currency)])] as Currency[];
  const loc = typeof navigator !== "undefined" ? navigator.language : "en";
  const fmt = (n: number, c: Currency) => formatMoney({ amountMinor: n, currency: c }, loc);
  return (
    <div className="stack">
      <Link href="/app/add?type=expense" className="btn block">+ Add expense</Link>
      {expenses.length === 0 && <p className="empty">No shared costs yet. WeCanWhen keeps track of who owes whom. It never moves money.</p>}
      {currencies.map((c) => {
        const bal = balances(c, expenses, settlements);
        const sugg = suggestSettlements(c, bal);
        return (
          <section key={c} className="stack">
            <h3>Balances · {c}</h3>
            <ul className="card stack plain">
              {[...bal].filter(([, v]) => v !== 0).sort((a, b) => b[1] - a[1]).map(([id, v]) => (
                <li key={id} className="row-between">
                  <span>{id === ME ? "You" : memberName(s, id)}</span>
                  <strong className={v > 0 ? "pos" : "neg"}>{v > 0 ? `gets back ${fmt(v, c)}` : `owes ${fmt(-v, c)}`}</strong>
                </li>
              ))}
              {[...bal].every(([, v]) => v === 0) && <li className="row-gap"><Icon name="checkCircle" size={18} /> All settled up</li>}
            </ul>
            {sugg.map((x, i) => (
              <div key={i} className="card item tight">
                <div className="body"><p className="row-gap">{memberName(s, x.from)} <Icon name="arrowRight" size={16} /> {memberName(s, x.to)}</p><p className="caption">{fmt(x.amountMinor, c)}</p></div>
                <button className="btn small secondary" onClick={() => actions.addSettlement({ ...x, spaceId: sp.id, date: todayISO() })}>Mark paid</button>
              </div>
            ))}
          </section>
        );
      })}
      {expenses.length > 0 && <h3>Expenses</h3>}
      <ul className="list">
        {expenses.map((e) => (
          <li key={e.id} className="card item tight">
            <div className="body">
              <p>{e.title}</p>
              <p className="caption">{memberName(s, e.paidBy)} paid · split {e.shares.length} ways · {fmtDayShort(atLocal(e.date, "12:00"))}</p>
            </div>
            <strong>{fmt(e.totalMinor, e.currency)}</strong>
            <button type="button" className="icon-btn" aria-label={`Delete ${e.title}`} onClick={() => confirm(`Delete “${e.title}”?`) && actions.deleteExpense(e.id)}><Icon name="x" size={18} /></button>
          </li>
        ))}
      </ul>
      {settlements.length > 0 && (
        <p className="caption">{settlements.length} settlement{settlements.length === 1 ? "" : "s"} recorded.</p>
      )}
    </div>
  );
}

function Notes({ s, sp }: { s: State; sp: Space }) {
  const notes = s.notes.filter((n) => n.spaceId === sp.id);
  return (
    <div className="stack">
      <QuickAdd placeholder="Write a note" label="Add note" onAdd={(v) => actions.addNote(sp.id, v)} />
      {notes.length === 0 && <p className="empty">No notes yet.</p>}
      {notes.map((n) => (
        <div key={n.id} className="card note">
          <p>{n.text}</p>
          <div className="row-between">
            <span className="caption">{fmtDayShort(n.createdAt)} · {fmtTime(n.createdAt)}</span>
            <button type="button" className="icon-btn" aria-label="Delete note" onClick={() => actions.deleteNote(n.id)}><Icon name="x" size={18} /></button>
          </div>
        </div>
      ))}
    </div>
  );
}

function People({ sp }: { sp: Space }) {
  const router = useRouter();
  const s = useAppState()!;
  const linked = !!s.cloud;
  const [err, setErr] = useState("");
  const [link, setLink] = useState("");
  const invite = async (memberId?: string, who?: string) => {
    setErr("");
    setLink("");
    try {
      const url = await createInviteLink(sp.id, memberId);
      setLink(url);
      await share(url, who);
    } catch (x) {
      setErr(x instanceof InviteError ? x.message : "Couldn’t create an invite link. Check your connection.");
    }
  };
  const [name, setName] = useState(sp.name);
  return (
    <div className="stack">
      <ul className="list">
        {sp.members.map((m) => (
          <li key={m.id} className="card item tight">
            <span className="dot bg-peri" aria-hidden>{m.name[0]?.toUpperCase()}</span>
            <div className="body"><p>{m.id === ME ? `${m.name} (you)` : m.name}</p><p className="caption">{m.id === sp.owner ? "Owner" : m.account ? "Member" : linked ? "Not joined yet" : "Member"}</p></div>
            {linked && m.id !== ME && !m.account && sp.owner === ME && (
              <button type="button" className="btn small secondary" onClick={() => invite(m.id, m.name)}>Invite</button>
            )}
            {m.id !== ME && (
              <button type="button" className="icon-btn" aria-label={`Remove ${m.name}`} onClick={() => confirm(`Remove ${m.name}? Their shared availability in this space is removed too.`) && actions.removeMember(sp.id, m.id)}><Icon name="x" size={18} /></button>
            )}
          </li>
        ))}
      </ul>
      <QuickAdd placeholder="Add a person by name" label="Add person" onAdd={(v) => { try { actions.addMember(sp.id, v); setErr(""); } catch (x) { setErr(x instanceof ActionError ? x.message : "Couldn’t add."); } }} />
      {err && <p className="error" role="alert">{err}</p>}
      <p className="caption">{sp.members.length}/{memberCap(false)} people on Free.</p>
      {linked ? (
        sp.owner === ME && <button type="button" className="btn secondary" onClick={() => invite()}>Invite someone new</button>
      ) : cloudEnabled ? (
        <p className="caption"><Link href="/app/you">Sign in</Link> to send invite links, so people can join from their own phones.</p>
      ) : null}
      {link && (
        <div className="card stack" role="status">
          <p className="caption">One-time link, valid for 7 days. Send it privately:</p>
          <input readOnly value={link} aria-label="Invite link" onFocus={(e) => e.currentTarget.select()} />
          <button type="button" className="btn small" onClick={() => share(link)}>Share link</button>
        </div>
      )}
      <h3>Settings</h3>
      <form className="quick-add" onSubmit={(e) => { e.preventDefault(); if (name.trim()) actions.renameSpace(sp.id, name.trim()); }}>
        <input value={name} onChange={(e) => setName(e.target.value)} aria-label="Space name" maxLength={40} />
        <button className="btn small secondary">Rename</button>
      </form>
      <button className="btn danger" onClick={() => {
        const leaving = linked && sp.owner !== ME;
        const q = leaving
          ? `Leave “${sp.name}”? You’ll need a new invite to come back.`
          : linked
            ? `Delete “${sp.name}” and everything in it for everyone in it? This can’t be undone.`
            : `Delete “${sp.name}” and everything in it from this device? This can’t be undone.`;
        if (confirm(q)) { actions.deleteSpace(sp.id); router.push("/app/spaces"); }
      }}>{linked && sp.owner !== ME ? "Leave space" : "Delete space"}</button>
    </div>
  );
}

async function share(url: string, who?: string) {
  const text = who ? `${who}, join our shared space on WeCanWhen` : "Join our shared space on WeCanWhen";
  try {
    if (navigator.share) return await navigator.share({ title: "WeCanWhen invite", text, url });
    await navigator.clipboard.writeText(url);
  } catch {
    /* cancelled or not allowed: the link stays visible to copy */
  }
}
