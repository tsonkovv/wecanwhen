"use client";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { useState } from "react";
import { SpaceSwitcher, accentFor } from "@/components/app/SpaceSwitcher";
import { addDays, atLocal, fmtDateLong, fmtDayShort, fmtHours, fmtTime, greeting, todayISO } from "@/lib/dates";
import { nextSharedTime } from "@/lib/plan";
import { actions, inScope, memberName, spaceById, useAppState, ME } from "@/lib/store";

export default function TodayPage() {
  const s = useAppState()!;
  const today = todayISO();
  const [now] = useState(() => Date.now());
  const horizon = atLocal(addDays(today, 7), "00:00");
  const next = nextSharedTime(s);
  const events = inScope(s, s.events).filter((e) => e.end > now && e.start < horizon).sort((a, b) => a.start - b.start).slice(0, 5);
  const tasks = inScope(s, s.tasks).filter((t) => !t.done).sort((a, b) => (a.due ?? "9") .localeCompare(b.due ?? "9")).slice(0, 5);
  const shopping = inScope(s, s.shopping).filter((x) => !x.done);
  const polls = inScope(s, s.polls).filter((p) => !p.confirmedOptionId);
  const sharedSpaces = s.spaces.filter((x) => x.kind !== "personal");

  return (
    <>
      <header className="page-head">
        <h1>{greeting()}, {s.profile.name}.</h1>
        <p className="caption">{fmtDateLong(today)}</p>
      </header>
      <SpaceSwitcher s={s} />

      {next ? (
        <Link href="/app/find-time" className="hero bg-shared hero-link">
          <p className="eyebrow">Next shared time · confirmed</p>
          <h2>{fmtDayShort(next.window.start)}</h2>
          <p>
            {next.space.members.map((m) => m.id === ME ? s.profile.name : m.name).join(" & ")} · {fmtTime(next.window.start)}–{fmtTime(next.window.end)} · {fmtHours(next.window.end - next.window.start)}
          </p>
          <span className="cta">Plan something <Icon name="arrowRight" size={18} /></span>
        </Link>
      ) : sharedSpaces.length ? (
        <Link href="/app/find-time" className="hero bg-unknown hero-link">
          <p className="eyebrow">No confirmed shared time yet</p>
          <h2>When are you free?</h2>
          <p>Add free and busy times for everyone, and we’ll find the overlap. Unknown never counts as free.</p>
          <span className="cta">Find time <Icon name="arrowRight" size={18} /></span>
        </Link>
      ) : (
        <Link href="/app/spaces" className="hero bg-peri hero-link">
          <p className="eyebrow">Get started</p>
          <h2>Create a shared space</h2>
          <p>For your partner, your home or your friends.</p>
          <span className="cta">Create space <Icon name="arrowRight" size={18} /></span>
        </Link>
      )}

      <section className="section" aria-labelledby="up-h">
        <header><h2 id="up-h">Coming up</h2><Link href="/app/calendar">Calendar</Link></header>
        {events.length === 0 ? (
          <p className="empty">Nothing planned this week. <Link href="/app/add?type=event">Add a plan</Link></p>
        ) : (
          <ul className="list">
            {events.map((e) => {
              const sp = spaceById(s, e.spaceId);
              return (
                <li key={e.id} className="card item">
                  <span className={`dot ${accentFor(sp?.kind ?? "")}`} aria-hidden>{new Date(e.start).getDate()}</span>
                  <div className="body">
                    <p>{e.title}</p>
                    <p className="caption">{fmtDayShort(e.start)} · {e.allDay ? "All day" : fmtTime(e.start)} · {sp?.name}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {polls.length > 0 && (
        <section className="section" aria-labelledby="poll-h">
          <header><h2 id="poll-h">Open polls</h2></header>
          <ul className="list">
            {polls.map((p) => {
              const votes = p.options.reduce((n, o) => n + o.votes.length, 0);
              return (
                <li key={p.id}>
                  <Link href={`/app/space?id=${p.spaceId}&tab=polls`} className="card item">
                    <span className="dot soft-coral"><Icon name="poll" size={20} /></span>
                    <div className="body"><p>{p.question}</p><p className="caption">{spaceById(s, p.spaceId)?.name} · {votes} votes</p></div>
                    <span className="trail"><Icon name="arrowRight" size={18} /></span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="section" aria-labelledby="task-h">
        <header><h2 id="task-h">To do</h2></header>
        {tasks.length === 0 ? (
          <p className="empty">All clear. <Link href="/app/add?type=task">Add a task</Link></p>
        ) : (
          <ul className="list">
            {tasks.map((t) => (
              <li key={t.id} className="card item">
                <button type="button" className="check" aria-label={`Mark “${t.title}” done`} onClick={() => actions.toggleTask(t.id)} />
                <div className="body">
                  <p>{t.title}</p>
                  <p className="caption">
                    {spaceById(s, t.spaceId)?.name}
                    {t.due ? ` · ${t.due < today ? "overdue" : t.due === today ? "today" : fmtDayShort(atLocal(t.due, "12:00"))}` : ""}
                    {t.assignee ? ` · ${memberName(s, t.assignee)}` : ""}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="section" aria-labelledby="shop-h">
        <header><h2 id="shop-h">Shopping</h2></header>
        {shopping.length === 0 ? (
          <p className="empty">The list is empty. <Link href="/app/add?type=shopping">Add items</Link></p>
        ) : (
          <Link href={`/app/space?id=${shopping[0].spaceId}&tab=shopping`} className="card item">
            <span className="dot soft-lilac"><Icon name="cart" size={20} /></span>
            <div className="body">
              <p>{shopping.length} item{shopping.length === 1 ? "" : "s"} to buy</p>
              <p className="caption ellipsis">{shopping.slice(0, 4).map((x) => x.title).join(", ")}{shopping.length > 4 ? "…" : ""}</p>
            </div>
            <span className="trail"><Icon name="arrowRight" size={18} /></span>
          </Link>
        )}
      </section>
    </>
  );
}
