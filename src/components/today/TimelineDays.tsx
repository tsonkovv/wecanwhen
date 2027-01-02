"use client";
/**
 * Today's Timeline top (WCW-069 step 11, founder 2026-12-16): your next seven days, then one
 * small row of your buttons. Tap a day and a bubble about half the screen tall grows out of
 * that day, to mark it with one of your buttons; a button in the row marks today. The buttons
 * are Paint's own (src/lib/stamps.ts), most used and most lately first, then everyday ideas
 * like Free tonight and Gym (src/lib/dayButtons.ts). Every mark has Undo.
 *
 * Motion: the bubble is drawn from the tapped day (FLIP: starts at the day's box, grows to
 * its own) and goes back into it, on the same path. WAAPI, so a tap mid-way reverses it from
 * where it is. Reduced motion: a plain cross-fade.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Button } from "@astryxdesign/core/Button";
import { HStack } from "@astryxdesign/core/HStack";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Icon } from "@astryxdesign/core/Icon";
import { Text } from "@astryxdesign/core/Text";
import { glyph } from "@/components/ui/glyph";
import { IdeaRows } from "@/components/app/add/Chips";
import { withMark } from "@/components/ui/MomentMark";
import { Keep } from "@/components/ui/Sheet";
import { showToast } from "@/components/ui/toast";
import { momentFeel } from "@/lib/moments";
import { atLocal, fmtDateLong, fmtTimeShort, fmtWeekdayNarrow, parseISODate } from "@/lib/dates";
import { rankDayButtons } from "@/lib/dayButtons";
import { liftStamp, paintDay, stampsOn, type Stamp, type Target } from "@/lib/paint";
import { pressable } from "@/lib/press";
import { haptic, prefersReducedMotion } from "@/lib/prefs";
import { useProSpaces } from "@/lib/proSpaces";
import { EASE_OUT } from "@/lib/spring";
import { adoptStamp, recordStampUse, swapWords, useStampUses, useStamps } from "@/lib/stamps";
import { actions, getState, ME, type State } from "@/lib/store";
import { tr } from "@/lib/i18n";
import { tipDone } from "@/lib/tips";

export type DayMark = "free" | "busy" | "mixed" | "unknown";

function targets(s: Pick<State, "spaces">, pro: ReadonlySet<string>): Target[] {
  // Written for you in every space you're in; Pro spaces also carry the button's name.
  return s.spaces.filter((x) => x.members.some((m) => m.id === ME)).map((x) => ({ spaceId: x.id, memberId: ME, label: pro.has(x.id) }));
}

const range = (st: Stamp) => `${fmtTimeShort(atLocal("2026-01-05", st.from))}–${fmtTimeShort(atLocal("2026-01-05", st.to))}`;

/** Puts a button on a day (or takes it off), with Undo. */
function markDay(day: string, today: string, stamp: Stamp, pro: ReadonlySet<string>, lift = false) {
  const s = getState();
  const t = targets(s, pro);
  const own = lift ? stamp : adoptStamp({ ...stamp, name: tr(stamp.name) });
  const step = lift ? liftStamp(s.availability, t, day, own) : paintDay(s.availability, t, day, own);
  if (!step) return;
  const added = actions.swapAvailability(step.remove.map((a) => a.id), step.add);
  if (!lift) recordStampUse(own.id);
  if (lift) haptic("tap"); else momentFeel("shift");
  const when = day === today ? tr("today") : fmtDateLong(day);
  const beside = step.beside ?? [];
  const body = lift ? tr("{name} taken off {day}", { name: own.name, day: when }) : beside.length ? swapWords(own.name, beside) : tr("{name}: {day}", { name: own.name, day: when });
  const dismiss = showToast({
    body: lift ? body : withMark("shift", body),
    uniqueID: "undo",
    endContent: (
      <HStack gap={1}>
        <Button label={tr("Undo")} variant="ghost" size="md" onClick={() => { actions.swapAvailability(added, step.remove); dismiss(); }} />
        {beside.length > 0 && <Button label={tr("Keep both")} variant="ghost" size="md" onClick={() => { actions.swapAvailability([], beside); dismiss(); }} />}
      </HStack>
    ),
  });
}

function MarkButton({ stamp, onClick, time = false }: { stamp: Stamp; onClick: () => void; time?: boolean }) {
  return (
    <button type="button" className="tl-mark" {...pressable} onClick={onClick}>
      <i className={`tl-mark-swatch hue-${stamp.hue}`} data-status={stamp.status} aria-hidden />
      <span className="tl-mark-text">
        <span>{tr(stamp.name)}</span>
        {time && <span className="tl-mark-time">{range(stamp)}</span>}
      </span>
    </button>
  );
}

export function TimelineDays({ week, today, labelFor }: { week: { day: string; mark: DayMark }[]; today: string; labelFor: (day: string, mark: DayMark) => string }) {
  const stamps = useStamps();
  const uses = useStampUses();
  const pro = useProSpaces();
  const [open, setOpen] = useState<{ day: string; from: HTMLElement; closing?: boolean } | null>(null);
  const shut = useCallback(() => setOpen((o) => (o ? { ...o, closing: true } : o)), []);
  const gone = useCallback(() => setOpen(null), []);
  const [now] = useState(() => Date.now());
  const ranked = rankDayButtons(stamps, uses, now);
  return (
    <>
      <ol className="week-strip" aria-label={tr("Your next seven days")}>
        {week.map(({ day, mark }) => (
          <li key={day} className={`week-day week-${mark}`} data-open={open?.day === day && !open.closing ? "" : undefined}>
            <button
              type="button"
              className="week-day-btn"
              {...pressable}
              aria-label={labelFor(day, mark)}
              aria-haspopup="dialog"
              onClick={(e) => { haptic("select"); tipDone("day-tap"); setOpen({ day, from: e.currentTarget }); }}
            >
              <span className="week-letter" aria-hidden>{fmtWeekdayNarrow(day)}</span>
              <span className="week-cell" aria-hidden>{parseISODate(day).getDate()}</span>
            </button>
          </li>
        ))}
      </ol>
      <IdeaRows label={tr("Mark today")} rows={1} pinLast className="tl-marks">
        {ranked.slice(0, 6).map((st) => <MarkButton key={st.id} stamp={st} onClick={() => markDay(today, today, st, pro)} />)}
        <button type="button" className="tl-mark tl-mark-more" {...pressable} aria-label={tr("More buttons for today")} onClick={(e) => setOpen({ day: today, from: e.currentTarget })}>
          <Icon icon={glyph("plus")} size="sm" />
        </button>
      </IdeaRows>
      {open && (
        <DayBubble from={open.from} closing={!!open.closing} onRequestClose={shut} onClosed={gone} title={open.day === today ? `${tr("Today")} · ${fmtDateLong(open.day)}` : fmtDateLong(open.day)}>
          <DayChoices day={open.day} today={today} ranked={ranked} pro={pro} done={shut} />
        </DayBubble>
      )}
    </>
  );
}

function DayChoices({ day, today, ranked, pro, done }: { day: string; today: string; ranked: Stamp[]; pro: ReadonlySet<string>; done: () => void }) {
  const s = getState();
  const t = targets(s, pro)[0];
  const on = t ? stampsOn(s.availability, ranked, t, day) : { stamps: [], other: false, labels: [] };
  return (
    <>
      {(on.stamps.length > 0 || on.other) && (
        <div className="day-bubble-on">
          <Text type="supporting" color="secondary">{tr("On this day")}</Text>
          <div className="day-bubble-on-row">
            {on.stamps.map((st) => (
              <Button key={st.id} variant="secondary" label={tr(st.name)} icon={<Icon icon={glyph("x")} />} aria-label={tr("Take {name} off", { name: tr(st.name) })} onClick={() => { markDay(day, today, st, pro, true); done(); }} />
            ))}
            {on.other && <Text type="supporting" color="secondary">{tr("and times marked another way")}</Text>}
          </div>
        </div>
      )}
      <div className="day-bubble-grid" role="group" aria-label={tr("Mark this day")}>
        {ranked.map((st) => <MarkButton key={st.id} stamp={st} time onClick={() => { markDay(day, today, st, pro); done(); }} />)}
      </div>
      <Button variant="ghost" label={tr("Paint more days")} icon={<Icon icon={glyph("arrowRight")} />} href="/app/paint" />
    </>
  );
}

/** Where the bubble sits: below the day when it's high on the screen, above when low; never under the tab bar. */
function placeFor(from: HTMLElement) {
  const r = from.getBoundingClientRect();
  const vw = window.innerWidth, vh = window.innerHeight;
  const width = Math.min(vw - 24, 420);
  const left = Math.max(12, Math.min(r.left + r.width / 2 - width / 2, vw - width - 12));
  const floor = vh - 96;
  if (r.bottom + 8 + 200 <= floor || r.top < vh / 2) return { top: r.bottom + 8, left, width, maxHeight: Math.max(220, Math.min(vh * 0.55, floor - r.bottom - 8)) };
  return { bottom: vh - r.top + 8, left, width, maxHeight: Math.min(vh * 0.55, r.top - 8 - 12) };
}

/** The day's own box, as a cut-out of the bubble: where the bubble grows from and goes back to. */
function dayInside(el: HTMLElement, from: HTMLElement) {
  const b = { left: el.offsetLeft, top: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight }; // at rest, whatever is moving
  const c = from.getBoundingClientRect();
  return `inset(${c.top - b.top}px ${b.left + b.width - c.right}px ${b.top + b.height - c.bottom}px ${c.left - b.left}px round 12px)`;
}

/** A bubble that grows out of `from` to about half the screen and goes back into it. */
function DayBubble({ from, title, closing, onRequestClose, onClosed, children }: { from: HTMLElement; title: string; closing: boolean; onRequestClose: () => void; onClosed: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  const [place] = useState(() => placeFor(from));

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    if (prefersReducedMotion()) {
      el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, fill: "both" });
    } else {
      // Revealed from the day's own box (a clip, so the words never stretch): the bubble is that day, grown.
      el.animate(
        [
          { clipPath: dayInside(el, from), transform: "scale(0.98)" },
          { clipPath: "inset(-64px -64px -64px -64px round 88px)", transform: "none" }, // past its edges, so its shadow is there too
        ],
        { duration: 410, easing: EASE_OUT, fill: "both" },
      );
      // Its words, the heading too, once there is room for them: in the first frames they'd be cut off by the edge.
      for (const words of el.children) words.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, delay: 60, easing: EASE_OUT, fill: "backwards" });
    }
    scrim.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, fill: "both" });
    el.querySelector<HTMLElement>("button, a")?.focus({ preventScroll: true });
  }, [from]);

  useEffect(() => {
    const el = box.current;
    if (!closing || !el) return;
    haptic("soft");
    const done = () => { onClosed(); from.focus({ preventScroll: true }); };
    const quick = prefersReducedMotion();
    scrim.current?.animate([{ opacity: getComputedStyle(scrim.current).opacity }, { opacity: 0 }], { duration: quick ? 150 : 200, easing: "ease-out", fill: "both" });
    if (quick) { el.animate([{ opacity: 0 }], { duration: 150, fill: "both" }).onfinish = done; return; }
    // Back into its day from wherever it is right now, and quicker than it came. Its own way out, not the
    // way in played backwards: that begins with the slow end, so nothing seemed to happen at first (WCW-219).
    const now = getComputedStyle(el);
    const back = el.animate(
      [{ clipPath: now.clipPath, transform: now.transform }, { clipPath: dayInside(el, from), transform: "scale(0.98)" }],
      { duration: 260, easing: EASE_OUT, fill: "both" },
    );
    for (const words of el.children) words.animate([{ opacity: 0 }], { duration: 90, easing: "ease-out", fill: "both" });
    el.animate([{ opacity: 1 }, { opacity: 1, offset: 0.4 }, { opacity: 0 }], { duration: 260, fill: "both" });
    back.onfinish = done;
  }, [closing, from, onClosed]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onRequestClose(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onRequestClose]);

  return createPortal(
    <>
      <div ref={scrim} className="day-bubble-scrim" onClick={onRequestClose} aria-hidden />
      <div ref={box} role="dialog" aria-modal="true" aria-label={title} className="day-bubble" style={place}>
        <div className="day-bubble-head">
          <Text weight="semibold">{title}</Text>
          <IconButton size="lg" label={tr("Close")} variant="ghost" icon={<Icon icon={glyph("x")} />} onClick={onRequestClose} />
        </div>
        {/* What you marked is on the day itself; the bubble leaves as it was. */}
        <div className="day-bubble-body"><Keep frozen={closing}>{children}</Keep></div>
      </div>
    </>,
    document.body,
  );
}
