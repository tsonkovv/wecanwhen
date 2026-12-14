"use client";
import { Button } from "@astryxdesign/core/Button";
import { IconButton } from "@astryxdesign/core/IconButton";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { useState } from "react";
import { SpaceSwitcher, accentFor } from "@/components/app/SpaceSwitcher";
import { addDays, dayBounds, fmtDateLong, fmtRange, fmtTime, fmtWeekdayNarrow, startOfWeek, todayISO, weekDays } from "@/lib/dates";
import { actions, inScope, memberName, spaceById, useAppState } from "@/lib/store";

export default function CalendarPage() {
  const s = useAppState()!;
  const today = todayISO();
  const [week, setWeek] = useState(startOfWeek(today));
  const [selected, setSelected] = useState(today);
  const days = weekDays(week);
  const events = inScope(s, s.events);
  const avail = inScope(s, s.availability);
  const evOn = (d: string) => {
    const { rangeStart, rangeEnd } = dayBounds(d);
    return events.filter((e) => e.end > rangeStart && e.start < rangeEnd).sort((a, b) => a.start - b.start);
  };
  const { rangeStart, rangeEnd } = dayBounds(selected);
  const dayAvail = avail.filter((a) => a.end > rangeStart && a.start < rangeEnd).sort((a, b) => a.start - b.start);
  const dayEvents = evOn(selected);

  return (
    <>
      <header className="page-head">
        <div className="row">
          <h1>Calendar</h1>
          <Button href="/app/find-time" label="Find time" variant="secondary" size="sm" />
        </div>
      </header>
      <SpaceSwitcher s={s} />

      <div className="card stack">
        <div className="row-between">
          <IconButton label="Previous week" variant="ghost" icon={<Icon name="chevronLeft" size={20} />} onClick={() => setWeek(addDays(week, -7))} />
          <strong>{fmtRange(days[0], days[6])}</strong>
          <IconButton label="Next week" variant="ghost" icon={<Icon name="chevronRight" size={20} />} onClick={() => setWeek(addDays(week, 7))} />
        </div>
        <div className="daystrip" role="group" aria-label="Days">
          {days.map((d) => {
            const n = evOn(d).length;
            return (
              <button key={d} type="button" className="day" aria-pressed={d === selected} aria-label={`${fmtDateLong(d)}, ${n} plans`} onClick={() => setSelected(d)}>
                <span className="caption">{fmtWeekdayNarrow(d)}</span>
                <strong className={d === today ? "is-today" : undefined}>{Number(d.slice(8))}</strong>
                <span className="pips" aria-hidden>{Array.from({ length: Math.min(n, 3) }, (_, i) => <i key={i} />)}</span>
              </button>
            );
          })}
        </div>
        {week !== startOfWeek(today) && (
          <Button label="Back to today" variant="ghost" size="sm" type="button" onClick={() => { setWeek(startOfWeek(today)); setSelected(today); }} />
        )}
      </div>

      <section className="section" aria-labelledby="day-h">
        <header>
          <h2 id="day-h">{fmtDateLong(selected)}</h2>
          <Link href={`/app/add?type=event&date=${selected}`}>+ Add</Link>
        </header>
        {dayEvents.length === 0 && <p className="empty">No plans.</p>}
        <ul className="list">
          {dayEvents.map((e) => {
            const sp = spaceById(s, e.spaceId);
            return (
              <li key={e.id} className="card item">
                <span className={`bar-v ${accentFor(sp?.kind ?? "")}`} aria-hidden />
                <div className="body">
                  <p>{e.title}</p>
                  <p className="caption">{e.allDay ? "All day" : `${fmtTime(e.start)}–${fmtTime(e.end)}`} · {sp?.name}{e.fromPollId ? " · from poll" : ""}</p>
                </div>
                <IconButton label={`Delete ${e.title}`} variant="ghost" size="sm" icon={<Icon name="trash" size={18} />} onClick={() => confirm(`Delete “${e.title}”?`) && actions.deleteEvent(e.id)} />
              </li>
            );
          })}
        </ul>
        {dayAvail.length > 0 && (
          <>
            <h3>Shared free / busy</h3>
            <ul className="card stack plain">
              {dayAvail.map((a) => (
                <li key={a.id} className="row-gap">
                  <span className={`badge ${a.status === "free" ? "free" : "busy"}`}>{a.status === "free" ? "Free" : "Busy"}</span>
                  <strong>{memberName(s, a.memberId)}</strong>
                  <span className="caption">{fmtTime(a.start)}–{fmtTime(a.end)}{a.end > rangeEnd || a.start < rangeStart ? " (overnight)" : ""}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </>
  );
}
