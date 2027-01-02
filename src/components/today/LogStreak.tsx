"use client";
/**
 * Logging streak on Today, under your days (WCW-223, WCW-250; Plamen 2026-12-24: "add also logging
 * streak with reward system"): the last seven days as a small ticket, and on its stub the next stamp, printed
 * a little further every day you log something. A tap opens the whole card: four weeks, every
 * stamp, days off and what counts. The rules, and why it never scolds, are in domain/logStreak.ts.
 */
import { useEffect, useRef, useState } from "react";
import { ClickableCard } from "@astryxdesign/core/ClickableCard";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Switch } from "@astryxdesign/core/Switch";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { BottomSheet, useLeaving } from "@/components/ui/Sheet";
import { Stamp } from "@/components/ui/Stamp";
import { celebrate } from "@/lib/celebrate";
import { addDays, fmtDateShort, fmtWeekdayNarrow, startOfWeek } from "@/lib/dates";
import { TOGETHER_SCORE } from "@/lib/domain/scoreFlag";
import { logRow, nextReward, REWARDS, type LogMark, type LogStreak as Streak, type Reward } from "@/lib/domain/logStreak";
import { looked, takeJustLogged, useLogStreak } from "@/lib/logDays";
import { logOwner } from "@/lib/logWatch";
import { haptic, prefersReducedMotion, setPrefs, usePrefs, weekStartDay } from "@/lib/prefs";
import { STAMPS } from "@/lib/streakStamps";
import type { State } from "@/lib/store";
import { tr, trc, trn } from "@/lib/i18n";
import "./log-streak.css";

/** When a stamp is yours if you log something every day from now: "Today", "Tomorrow", "In 3 days". */
function whenWords(st: Streak, r: Reward): string {
  const n = r.at - st.days - (st.today ? 0 : 1);
  return n <= 0 ? tr("Today") : n === 1 ? tr("Tomorrow") : trn(n, "In {n} day", "In {n} days");
}

/** A streak is there from the second day in a row, and from then on: "1 day in a row" is a day, and setup itself had made it one (WCW-252). */
const hasStreak = (st: Streak) => st.best > 1;

/** "12 days in a row", or the invitation to begin one: the same words on Today, in the sheet and on your profile. */
export const headWords = (st: Streak) => !hasStreak(st) ? tr("Start a streak") : st.days ? trn(st.days, "{n} day in a row", "{n} days in a row") : tr("Start a new streak");

function Day({ mark, now, children }: { mark: LogMark | "ahead"; now?: boolean; children?: string }) {
  return <span className="ls-day" data-mark={mark} data-now={now || undefined}>{children}</span>;
}

export function LogStreak({ s, today }: { s: State; today: string }) {
  const prefs = usePrefs();
  const who = logOwner(s);
  const st = useLogStreak(who, today);
  const [open, setOpen] = useState(false);
  const leaving = useLeaving(open);
  const [landed, setLanded] = useState<Reward | undefined>();
  const box = useRef<HTMLSpanElement>(null);
  const { today: logged, fresh } = st;
  const show = prefs.logStreak && hasStreak(st);
  // The first thing you log today is stamped in front of you: at once if this is in view, else once you
  // scroll to it, clear of the tab bar (it stands below your days, WCW-250).
  useEffect(() => {
    const el = box.current;
    if (!show || !logged || !el || typeof IntersectionObserver === "undefined") return;
    const seen = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      seen.disconnect();
      if (!takeJustLogged(today)) return;
      el.setAttribute("data-just", "");
      if (fresh) celebrate(el.querySelector(".stamp"));
    }, { threshold: 0.6, rootMargin: "0px 0px -90px 0px" });
    seen.observe(el);
    return () => seen.disconnect();
  }, [show, logged, today, fresh]);
  if (!show && !open && !leaving) return null; // switched off in its own sheet: that stays until you close it
  const next = nextReward(st);
  const stamp = fresh ?? next ?? REWARDS[REWARDS.length - 1];
  const caption = fresh ? tr("New stamp") : next ? whenWords(st, next) : tr("All yours");
  const title = headWords(st);
  const label = [title, logged ? tr("Today is logged") : tr("Nothing logged today yet"), fresh ? `${tr("New stamp")}: ${tr(STAMPS[fresh.id].name)}` : next && `${tr("Next stamp")}: ${tr(STAMPS[next.id].name)}, ${whenWords(st, next)}`].filter(Boolean).join(". ");
  const openSheet = () => { haptic("select"); setLanded(fresh); setOpen(true); looked(who); };
  return (
    <>
      {show && <ClickableCard label={label} onClick={openSheet} padding={0} elevation="low" data-testid="log-streak" data-tour="log-streak" data-days={st.days} data-today={logged || undefined}>
        <span className="ls" ref={box}>
          <span className="ls-main">
            <Text weight="semibold">{title}</Text>
            <span className="ls-week" aria-hidden>
              {logRow(st, today, 7).map((d) => <Day key={d.day} mark={d.mark} now={d.day === today}>{fmtWeekdayNarrow(d.day)}</Day>)}
            </span>
          </span>
          <span className="ls-stub" data-new={fresh ? "" : undefined}>
            <Stamp id={stamp.id} inked={fresh || !next ? 1 : st.days / stamp.at} />
            <span className="ls-when">{caption}</span>
          </span>
        </span>
      </ClickableCard>}
      <LogSheet st={st} today={today} landed={landed} isOpen={open} onOpenChange={setOpen} />
    </>
  );
}

/** Everything about the streak in one sheet. Opened from Today and from your profile. */
export function LogSheet({ st, today, landed, isOpen, onOpenChange }: { st: Streak; today: string; /** a stamp that is new since you last looked */ landed?: Reward; isOpen: boolean; onOpenChange: (open: boolean) => void }) {
  const prefs = usePrefs();
  const next = nextReward(st);
  const first = addDays(startOfWeek(today, weekStartDay(prefs)), -21);
  const days = logRow(st, addDays(first, 27), 28);
  const kept = days.filter((d) => d.mark === "logged").length;
  const have = REWARDS.filter((r) => st.earned[r.at]);
  const longest = tr("Your streak is kept on this device. Your longest: {days}.", { days: trn(st.best, "{n} day", "{n} days") });
  return (
    <BottomSheet isOpen={isOpen} onOpenChange={onOpenChange} label={tr("Your streak")} padding={4}>
      <VStack gap={5} data-testid="log-sheet">
        <HStack gap={2} vAlign="center" hAlign="between">
          <Heading level={2}>{tr("Your streak")}</Heading>
          <IconButton size="lg" label={tr("Close")} variant="ghost" icon={<Icon icon={glyph("x")} />} onClick={() => { haptic("soft"); onOpenChange(false); }} />
        </HStack>
        <VStack gap={1}>
          <span className="ls-count">{headWords(st)}</span>
          <Text color="secondary" textWrap="pretty">{tr("A day counts when you add, change or tick off anything: a plan, free time, a task, groceries, a note, a cost or a vote.")}</Text>
        </VStack>
        <VStack gap={3}>
          <div className="ls-month" role="img" aria-label={trn(kept, "{n} day logged in the last four weeks", "{n} days logged in the last four weeks")}>
            {days.slice(0, 7).map((d) => <span key={d.day} className="ls-letter">{fmtWeekdayNarrow(d.day)}</span>)}
            {days.map((d) => <Day key={d.day} mark={d.day > today ? "ahead" : d.mark} now={d.day === today}>{String(Number(d.day.slice(8)))}</Day>)}
          </div>
          <HStack gap={4} wrap="wrap">
            <span className="ls-key"><Day mark="logged" /><Text type="supporting" color="secondary">{tr("Logged")}</Text></span>
            <span className="ls-key"><Day mark="off" /><Text type="supporting" color="secondary">{trc("streak", "Day off")}</Text></span>
          </HStack>
          <Text type="supporting" color="secondary" textWrap="pretty">
            {tr("A missed day is covered by a day off. You have {n} left.", { n: st.off })}{" "}
            {tr("Seven logged days in a row earn one more, two at most.")}
          </Text>
        </VStack>
        <VStack gap={3}>
          <HStack gap={2} vAlign="center" hAlign="between">
            <Heading level={3}>{tr("Your stamps")}</Heading>
            <Text type="supporting" color="secondary" hasTabularNumbers>{tr("{n} of {total}", { n: have.length, total: REWARDS.length })}</Text>
          </HStack>
          <ul className="ls-stamps">
            {REWARDS.map((r) => {
              const on = st.earned[r.at];
              return (
                <li key={r.id} data-land={landed?.id === r.id || undefined} ref={landed?.id === r.id ? land : undefined}>
                  <Stamp id={r.id} inked={on ? 1 : r === next ? st.days / r.at : 0} />
                  <Text type="supporting" weight="semibold" textWrap="balance" justify="center">{tr(STAMPS[r.id].name)}</Text>
                  <Text type="supporting" color="secondary" justify="center">{on ? fmtDateShort(on) : r === next ? whenWords(st, r) : trn(r.at, "{n} day", "{n} days")}</Text>
                </li>
              );
            })}
          </ul>
        </VStack>
        {/* With "Today together" (WCW-261) the stamps have their place on your profile, not on Today. */}
        {TOGETHER_SCORE ? <Text type="supporting" color="secondary" textWrap="pretty">{longest}</Text> : <Switch label={tr("Show on Today")} description={longest} labelPosition="start" labelSpacing="spread" value={prefs.logStreak} onChange={(v) => { haptic("tap"); setPrefs({ logStreak: v }); }} />}
      </VStack>
    </BottomSheet>
  );
}

/** The new stamp comes down once the sheet is up, and is celebrated where it lands. */
function land(el: HTMLElement | null) {
  if (!el || el.dataset.done) return;
  el.dataset.done = "1";
  const wait = prefersReducedMotion() ? 0 : 420;
  const t = setTimeout(() => { el.scrollIntoView({ block: "nearest" }); el.dataset.land = "now"; celebrate(el.querySelector(".stamp")); }, wait);
  return () => { clearTimeout(t); delete el.dataset.done; };
}
