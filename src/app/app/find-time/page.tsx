"use client";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@astryxdesign/core/Button";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { IconButton } from "@astryxdesign/core/IconButton";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { Selector } from "@astryxdesign/core/Selector";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Modal } from "@/components/app/Modal";
import type { CandidateWindow } from "@/lib/domain/availability";
import {
  addDays, dayBounds, fmtDateLong, fmtDayShort, fmtHours, fmtRange, fmtTime, fmtWeekdayNarrow, hhmmFromMs, intervalFrom, todayISO, weekDays,
} from "@/lib/dates";
import { memberDay, weekPlan } from "@/lib/plan";
import { actions, memberName, useAppState, ME, type State } from "@/lib/store";

const cellClass = { confirmed: "bg-shared", free: "bg-peri", busy: "bg-social", mixed: "bg-mixed", unknown: "bg-unknown" } as const;
const cellText = { confirmed: "✓", free: "free", busy: "busy", mixed: "part", unknown: "?" } as const;

export default function FindTimePage() {
  const s = useAppState()!;
  const router = useRouter();
  const shared = s.spaces.filter((x) => x.kind !== "personal");
  const initial = shared.find((x) => x.id === s.activeSpaceId) ?? shared.find((x) => x.members.length > 1) ?? shared[0];
  const [spaceId, setSpaceId] = useState(initial?.id ?? "");
  const [week, setWeek] = useState(todayISO()); // rolling: next 7 days from today
  const [minHours, setMinHours] = useState(2);
  const [editing, setEditing] = useState<{ memberId: string; date: string } | null>(null);
  const [planning, setPlanning] = useState<CandidateWindow | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [polling, setPolling] = useState(false);
  const [pollQ, setPollQ] = useState("When works for everyone?");

  const space = shared.find((x) => x.id === spaceId);
  const plan = space ? weekPlan(s, space, week, minHours) : [];

  if (!space) {
    return (
      <>
        <header className="page-head"><h1>Find time</h1></header>
        <div className="hero bg-peri">
          <h2>You need a shared space first</h2>
          <p>Find time compares when people in a space are free.</p>
          <Link className="cta" href="/app/spaces">Create a space <Icon name="arrowRight" size={18} /></Link>
        </div>
      </>
    );
  }

  const confirmed = plan.flatMap((d) => d.windows.filter((w) => w.kind === "confirmed"));
  const possible = plan.flatMap((d) => d.windows.filter((w) => w.kind === "possible"));
  const days = weekDays(week);
  const keyOf = (w: CandidateWindow) => `${w.kind}-${w.start}`;
  const togglePick = (k: string) => setPicked((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]));
  const allWindows = [...confirmed, ...possible];

  return (
    <>
      <header className="page-head">
        <h1>Find time</h1>
        <p className="caption">Tap a square to share when someone is free or busy.</p>
      </header>

      {shared.length > 1 && (
        <div className="chips scroll-x" role="group" aria-label="Space">
          {shared.map((sp) => (
            <button key={sp.id} type="button" className="chip" aria-pressed={sp.id === spaceId} onClick={() => { setSpaceId(sp.id); setPicked([]); }}>{sp.name}</button>
          ))}
        </div>
      )}

      <section className="card stack" aria-label="Week availability">
        <div className="row-between">
          <IconButton label="Previous week" variant="ghost" icon={<Icon name="chevronLeft" size={20} />} isDisabled={week <= todayISO()} onClick={() => { setWeek(addDays(week, -7)); setPicked([]); }} />
          <strong>{week === todayISO() ? "Next 7 days" : fmtRange(days[0], days[6])}</strong>
          <IconButton label="Next week" variant="ghost" icon={<Icon name="chevronRight" size={20} />} onClick={() => { setWeek(addDays(week, 7)); setPicked([]); }} />
        </div>
        {space.members.length < 2 ? (
          <p className="empty">Add at least one more person to {space.name} to compare times. <Link href={`/app/space?id=${space.id}&tab=people`}>Add people</Link></p>
        ) : (
          <div className="week" role="table" aria-label={`${space.name} availability`}>
            <div role="row" style={{ display: "contents" }}>
              <span role="columnheader" />
              {days.map((d) => (
                <span key={d} role="columnheader" className="dh">{fmtWeekdayNarrow(d)}<br />{Number(d.slice(8))}</span>
              ))}
            </div>
            {space.members.map((m) => (
              <div key={m.id} role="row" style={{ display: "contents" }}>
                <span role="rowheader" className="who">{m.id === ME ? "You" : m.name}</span>
                {days.map((d, i) => {
                  const st = plan[i]?.confirmed ? "confirmed" : memberDay(s, space.id, m.id, d);
                  return (
                    <button
                      key={d}
                      type="button"
                      role="cell"
                      className={`cell ${cellClass[st]}`}
                      aria-label={`${m.id === ME ? "You" : m.name}, ${fmtDateLong(d)}: ${st}. Edit`}
                      onClick={() => setEditing({ memberId: m.id, date: d })}
                    >
                      {cellText[st]}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        )}
        <div className="legend" aria-hidden>
          <span><i className="bg-shared" />everyone free</span>
          <span><i className="bg-peri" />free</span>
          <span><i className="bg-social" />busy</span>
          <span><i className="bg-unknown" />? unknown</span>
        </div>
      </section>

      <div className="row-gap wrap">
        <span className="caption">At least</span>
        <SegmentedControl label="Minimum length" value={String(minHours)} onChange={(v) => setMinHours(Number(v))} size="sm">
          {[1, 2, 3, 4].map((h) => <SegmentedControlItem key={h} value={String(h)} label={`${h} h`} />)}
        </SegmentedControl>
      </div>

      <section className="section" aria-labelledby="conf-h">
        <header><h2 id="conf-h">Everyone’s free</h2></header>
        {confirmed.length === 0 && <p className="empty">No confirmed overlap of {minHours} h this week yet. Fill in the unknown squares above.</p>}
        {confirmed.map((w) => (
          <WindowCard key={w.start} w={w} s={s} picked={picked.includes(keyOf(w))} onPick={() => togglePick(keyOf(w))} onPlan={() => setPlanning(w)} />
        ))}
      </section>

      {possible.length > 0 && (
        <section className="section" aria-labelledby="poss-h">
          <header><h2 id="poss-h">Possible, not confirmed</h2></header>
          {possible.map((w) => (
            <WindowCard key={`p${w.start}`} w={w} s={s} picked={picked.includes(keyOf(w))} onPick={() => togglePick(keyOf(w))} onPlan={() => setPlanning(w)} />
          ))}
        </section>
      )}

      {picked.length >= 2 && (
        <div className="floating">
          <Button variant="primary" size="lg" width="100%" elevation="med" label={`Create poll with ${picked.length} options`} onClick={() => setPolling(true)} />
        </div>
      )}

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing ? `${editing.memberId === ME ? "You" : memberName(s, editing.memberId)} · ${fmtDateLong(editing.date)}` : ""}>
        {editing && <AvailabilityEditor s={s} spaceId={space.id} memberId={editing.memberId} date={editing.date} />}
      </Modal>

      <Modal open={!!planning} onClose={() => setPlanning(null)} title="Plan it">
        {planning && (
          <PlanForm
            w={planning}
            onSubmit={(title, start, end) => {
              actions.addEvent({ spaceId: space.id, title, start, end, allDay: false });
              setPlanning(null);
              router.push("/app/calendar");
            }}
          />
        )}
      </Modal>

      <Modal open={polling} onClose={() => setPolling(false)} title="New date poll">
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            const q = pollQ.trim() || "When works for everyone?";
            const opts = allWindows
              .filter((w) => picked.includes(keyOf(w)))
              .sort((a, b) => a.start - b.start)
              .map((w) => ({ label: `${fmtDayShort(w.start)} ${fmtTime(w.start)}–${fmtTime(w.end)}`, start: w.start, end: w.end }));
            actions.addPoll(space.id, q, opts);
            setPolling(false);
            setPicked([]);
            router.push(`/app/space?id=${space.id}&tab=polls`);
          }}
        >
          <TextInput label="Question" value={pollQ} onChange={setPollQ} width="100%" />
          <p className="caption">{picked.length} time options from Find time.</p>
          <Button type="submit" variant="primary" size="lg" width="100%" label="Create poll" />
        </form>
      </Modal>
    </>
  );
}

function WindowCard({ w, s, picked, onPick, onPlan }: { w: CandidateWindow; s: State; picked: boolean; onPick: () => void; onPlan: () => void }) {
  return (
    <div className={`card window ${w.kind === "confirmed" ? "bg-shared" : ""}`}>
      <span className="pick"><CheckboxInput label="Add to poll" isLabelHidden value={picked} onChange={onPick} /></span>
      <div className="body">
        <p className="strong">{fmtDayShort(w.start)} · {fmtTime(w.start)}–{fmtTime(w.end)}</p>
        <p className="caption-inherit">
          {fmtHours(w.end - w.start)}
          {w.unknownParticipants.length > 0 && ` · ${w.unknownParticipants.map((id) => (id === ME ? "you" : memberName(s, id))).join(" and ")} unknown`}
        </p>
      </div>
      <Button variant="primary" size="sm" label="Plan" onClick={onPlan} />
    </div>
  );
}

function PlanForm({ w, onSubmit }: { w: CandidateWindow; onSubmit: (title: string, start: number, end: number) => void }) {
  const [title, setTitle] = useState("");
  const [from, setFrom] = useState(hhmmFromMs(w.start));
  const [to, setTo] = useState(hhmmFromMs(Math.min(w.end, w.start + 2 * 3_600_000)));
  const date = new Date(w.start);
  const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        const { start, end } = intervalFrom(iso, from, to);
        onSubmit(title.trim() || "Time together", start, end);
      }}
    >
      <p className="caption">{fmtDayShort(w.start)} · window {fmtTime(w.start)}–{fmtTime(w.end)}</p>
      <TextInput label="What’s the plan?" value={title} onChange={setTitle} hasAutoFocus placeholder="Dinner, walk, movie night…" width="100%" />
      <div className="grid-2">
        <label className="field"><span>From</span><input type="time" value={from} onChange={(e) => setFrom(e.target.value)} required /></label>
        <label className="field"><span>To</span><input type="time" value={to} onChange={(e) => setTo(e.target.value)} required /></label>
      </div>
      <Button type="submit" variant="primary" size="lg" width="100%" label="Add to calendar" />
    </form>
  );
}

const presets = [
  { label: "Free all day", from: "08:00", to: "22:00", status: "free" as const },
  { label: "Free evening", from: "17:00", to: "22:00", status: "free" as const },
  { label: "Day shift", from: "07:00", to: "19:00", status: "busy" as const },
  { label: "Night shift", from: "19:00", to: "07:00", status: "busy" as const },
];

function AvailabilityEditor({ s, spaceId, memberId, date }: { s: State; spaceId: string; memberId: string; date: string }) {
  const [from, setFrom] = useState("09:00");
  const [to, setTo] = useState("17:00");
  const [status, setStatus] = useState<"free" | "busy">("free");
  const { rangeStart, rangeEnd } = dayBounds(date);
  const entries = s.availability
    .filter((a) => a.spaceId === spaceId && a.memberId === memberId && a.end > rangeStart && a.start < rangeEnd)
    .sort((a, b) => a.start - b.start);
  const add = (f: string, t: string, st: "free" | "busy") => actions.addAvailability({ spaceId, memberId, status: st, ...intervalFrom(date, f, t) });

  return (
    <div className="stack">
      <div className="grid-2">
        {presets.map((p) => (
          <button key={p.label} type="button" className={`preset ${p.status === "free" ? "bg-peri" : "bg-social"}`} onClick={() => add(p.from, p.to, p.status)}>
            <strong>{p.label}</strong>
            <span>{p.from}–{p.to}</span>
          </button>
        ))}
      </div>
      <form
        className="custom-range"
        onSubmit={(e) => {
          e.preventDefault();
          add(from, to, status);
        }}
      >
        <Selector label="Status" isLabelHidden size="sm" value={status} onChange={(v) => v && setStatus(v as "free" | "busy")} options={[{ value: "free", label: "Free" }, { value: "busy", label: "Busy" }]} />
        <input type="time" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From" required />
        <input type="time" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To" required />
        <Button type="submit" variant="primary" size="sm" label="Add" />
      </form>
      <p className="caption">An end time earlier than the start runs past midnight. Only “free” or “busy” is shared, never what you’re doing.</p>
      {entries.length > 0 ? (
        <ul className="stack plain">
          {entries.map((a) => (
            <li key={a.id} className="row-between card tight">
              <span><span className={`badge ${a.status}`}>{a.status === "free" ? "Free" : "Busy"}</span> {fmtTime(a.start)}–{fmtTime(a.end)}</span>
              <IconButton label="Remove" variant="ghost" size="sm" icon={<Icon name="x" size={18} />} onClick={() => actions.deleteAvailability(a.id)} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="empty">Nothing shared for this day, so it counts as unknown.</p>
      )}
    </div>
  );
}
