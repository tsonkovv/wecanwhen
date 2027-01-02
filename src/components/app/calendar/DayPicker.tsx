"use client";
/**
 * The days on top of the calendar: one week, or the whole month on a tap of its dates (WCW-226).
 * Each day says what is on it before you open it: a dot for a plan, a ring for a to-do, a green
 * date when everyone is free. The arrows, a sideways swipe and "Back to today" turn whichever
 * is open, and the calendar opens the way you left it.
 */
import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { MakeRoom } from "@/components/ui/MakeRoom";
import { Pager } from "@/components/ui/Pager";
import { SlidingPill } from "@/components/ui/SlidingPill";
import { Swap } from "@/components/ui/Swap";
import { addDays, fmtDateLong, fmtMonth, fmtRange, fmtWeekdayNarrow, startOfWeek, weekDays } from "@/lib/dates";
import { dayMarks } from "@/lib/dayMarks";
import { WEEK_PICTURE } from "@/lib/domain/weekPictureFlag";
import { useI18n } from "@/lib/i18n";
import { addMonths, monthGrid, type Stamp } from "@/lib/paint";
import { haptic, prefersReducedMotion, setPrefs, usePrefs, weekStartDay } from "@/lib/prefs";
import { pressable } from "@/lib/press";
import { openWeekPicture } from "@/lib/shareCards";
import { EASE_OUT } from "@/lib/spring";
import type { State } from "@/lib/store";
import { pictureSpaces } from "@/lib/weekPicture";
import "./calendar.css";

type Props = {
  s: State;
  /** The clock: "everyone's free" goes when that time has passed. */
  now: number;
  today: string;
  selected: string;
  onSelect: (day: string) => void;
  /** Your painted shift on a day (WCW-056), so a week reads like a rota. */
  shiftOn: (day: string) => Stamp | null;
};

const daysOf = (page: string): string[] => (page.length === 7 ? monthGrid(page, 1).filter((d): d is string => !!d) : weekDays(page));

export function DayPicker({ s, now, today, selected, onSelect, shiftOn }: Props) {
  const { tr } = useI18n();
  const prefs = usePrefs();
  const first = weekStartDay(prefs);
  const month = prefs.calendarMonth;
  const id = useId();
  // A page is a week ("2026-12-21", its first day) or a month ("2026-12"). It follows the chosen day.
  const page = month ? selected.slice(0, 7) : startOfWeek(selected, first);
  const next = (n: number) => (month ? addMonths(page, n) : addDays(page, 7 * n));
  // It opens on today when today is in it, else on its first day.
  const opensOn = (p: string) => { const days = daysOf(p); return days.includes(today) ? today : days[0]; };
  const away = !daysOf(page).includes(today);
  // The day that was open on the page you just left: it leaves the screen looking as it did.
  const [left, setLeft] = useState<{ page: string; day: string } | null>(null);
  const turnTo = (p: string) => { setLeft({ page, day: selected }); onSelect(opensOn(p)); };
  const go = (n: number) => turnTo(next(n));
  const box = useUnfold(month, page);
  const canShare = WEEK_PICTURE && pictureSpaces(s).length > 0; // two in words fit beside each other on a phone, with drawings they don't

  const shows = month ? fmtMonth(page) : fmtRange(page, addDays(page, 6));
  return (
    <Card padding={3}>
      <VStack gap={2}>
        <HStack justify="between" vAlign="center">
          <IconButton size="lg" label={month ? tr("Previous month") : tr("Previous week")} variant="ghost" icon={<Icon icon="chevronLeft" />} onClick={() => go(-1)} />
          <Button
            variant="ghost"
            size="lg"
            className="days-title"
            label={month ? tr("{dates}, show one week", { dates: shows }) : tr("{dates}, show the whole month", { dates: shows })}
            aria-expanded={month}
            aria-controls={id}
            onClick={() => { haptic("tap"); setPrefs({ calendarMonth: !month }); }}
            endContent={<Icon icon="chevronDown" size="sm" />}
          >
            <Swap id={page}>{shows}</Swap>
          </Button>
          <IconButton size="lg" label={month ? tr("Next month") : tr("Next week")} variant="ghost" icon={<Icon icon="chevronRight" />} onClick={() => go(1)} />
        </HStack>
        <div id={id} ref={box} className="days-box">
          <Pager key={month ? "month" : "week"} id={page} before={next(-1)} after={next(1)} onSwipe={go}>
            {(p, live) => (
              <Days key={p} s={s} now={now} page={p} first={first} today={today} on={live ? selected : left?.page === p ? left.day : opensOn(p)} onSelect={onSelect} shiftOn={shiftOn} />
            )}
          </Pager>
        </div>
        <MakeRoom id={away ? "away" : "here"}>
          <HStack justify="center" gap={2} wrap="wrap">
            {away && <Button variant="ghost" label={tr("Back to today")} onClick={() => turnTo(month ? today.slice(0, 7) : startOfWeek(today, first))} />}
            <Button variant="ghost" label={tr("Paint my days")} href="/app/paint" icon={canShare ? undefined : <Icon icon={glyph("pencil")} />} />
            {/* A week that is over has nothing left to ask anybody. */}
            {canShare && addDays(startOfWeek(selected, first), 6) >= today && <Button variant="ghost" data-tour="share-week" label={tr("Share your week")} onClick={() => { haptic("tap"); openWeekPicture({ week: startOfWeek(selected, first) }); }} />}
          </HStack>
        </MakeRoom>
      </VStack>
    </Card>
  );
}

/** One page of days, with what its marks mean under it: only the marks that are on it. */
function Days({ s, now, page, first, today, on, onSelect, shiftOn }: Pick<Props, "s" | "now" | "today" | "onSelect" | "shiftOn"> & { page: string; first: 0 | 1 | 6; on: string }) {
  const { tr, trn } = useI18n();
  const month = page.length === 7;
  const days = useMemo(() => daysOf(page), [page]);
  const marks = useMemo(() => dayMarks(s, days, now), [s, days, now]);
  const has = { plans: false, todos: false, together: false };
  for (const m of marks.values()) { has.plans ||= m.plans > 0; has.todos ||= m.todos > 0; has.together ||= m.together; }
  const lead = month ? weekDays(startOfWeek(days[0], first)).indexOf(days[0]) : 0;
  return (
    <VStack gap={2}>
      <div>
        {month && <div className="days-names" aria-hidden>{weekDays(startOfWeek(days[0], first)).map((d) => <span key={d}>{fmtWeekdayNarrow(d)}</span>)}</div>}
        <div className={month ? "weekstrip is-month" : "weekstrip"} role="group" aria-label={tr("Days")}>
          {!month && <SlidingPill at={on} />}
          {days.map((d, i) => {
            const { plans, todos, together } = marks.get(d)!;
            const sh = shiftOn(d);
            // Three marks at most, and a to-do always keeps its place next to a full day of plans.
            const dots = Math.min(plans, todos ? 2 : 3);
            return (
              <button
                key={d}
                type="button"
                className="weekday"
                style={i === 0 && lead ? { gridColumnStart: lead + 1 } : undefined}
                {...pressable}
                aria-pressed={d === on}
                aria-label={[fmtDateLong(d), trn(plans, "{n} plan", "{n} plans"), todos ? trn(todos, "{n} task", "{n} tasks") : "", together ? tr("everyone free") : "", sh?.name].filter(Boolean).join(", ")}
                onClick={() => onSelect(d)}
              >
                {!month && <span className="weekday-name">{fmtWeekdayNarrow(d)}</span>}
                <span className={`weekday-num${d === today ? " is-today" : ""}${together ? " is-together" : ""}`}>{Number(d.slice(8))}</span>
                <span className="weekday-pips" aria-hidden>
                  {Array.from({ length: dots }, (_, k) => <i key={k} />)}
                  {todos > 0 && <i className="is-todo" />}
                </span>
                {sh && <span className={`weekday-shift hue-${sh.hue}`} aria-hidden>{sh.name}</span>}
              </button>
            );
          })}
        </div>
      </div>
      {(has.plans || has.todos || has.together) && (
        <HStack gap={3} justify="center" wrap="wrap" aria-hidden className="avail-legend days-legend">
          {has.plans && <span><i className="is-plan" />{tr("plan")}</span>}
          {has.todos && <span><i className="is-todo" />{tr("task")}</span>}
          {has.together && <span><i className="is-together" />{tr("everyone free")}</span>}
        </HStack>
      )}
    </VStack>
  );
}

/**
 * The month opens out of the week you were on, and folds back into it: the chosen day's row goes
 * to its place while the card makes room, so your eye never loses the day. A month with one more
 * row makes its room the same way. Less motion: it is simply there.
 */
function useUnfold(month: boolean, page: string) {
  const box = useRef<HTMLDivElement>(null);
  const was = useRef<{ month: boolean; high: number; row: number } | null>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const chosen = el.querySelector<HTMLElement>('.pager-strip > :first-child [aria-pressed="true"]');
    const now = { month, high: el.offsetHeight, row: chosen ? chosen.getBoundingClientRect().top - el.getBoundingClientRect().top : 0 };
    const before = was.current;
    was.current = now;
    if (!before || before.high === now.high || prefersReducedMotion() || typeof el.animate !== "function") return;
    const how = { duration: 320, easing: EASE_OUT };
    el.dataset.unfolding = "";
    const a = el.animate([{ height: `${before.high}px` }, { height: `${now.high}px` }], how);
    a.onfinish = a.oncancel = () => { delete el.dataset.unfolding; };
    if (before.month !== month) el.firstElementChild?.animate([{ transform: `translateY(${before.row - now.row}px)` }, { transform: "none" }], how);
  }, [month, page]);
  return box;
}
