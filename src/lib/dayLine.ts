import { fmtTime, dayBounds } from "./dates";
import { needsDecision } from "./domain/pollLoop";
import { tr, trn } from "./i18n";
import { inScope, ME, type CalEvent, type Poll, type State, type Task } from "./store";

/** Polls people wait for you in: open, not past their day, and no vote of yours yet. */
export const votesWaiting = (polls: readonly Poll[], today: string) =>
  polls.filter((p) => !p.confirmedOptionId && !needsDecision(p, today) && !p.options.some((o) => o.votes.includes(ME))).length;

/** The same words on Today and in the Spaces list. */
export const votesText = (n: number) => trn(n, "{n} poll is waiting for your vote", "{n} polls are waiting for your vote");

/** What a card right under the line shows already ("Today together", WCW-261): the line leaves that to it. */
export interface ShownBelow { plan: (e: CalEvent) => boolean; task: (t: Task) => boolean }

/**
 * The line under Today's greeting (WCW-226): what the day holds, before you scroll.
 * The time you're all free has its own card right below, so this line used to say the
 * same thing twice. Two facts at most, each a sentence of its own, so no language has
 * to glue them: the next plan, then your to-dos, then a vote people wait for.
 * Null in an empty planner: there the first cards say how to start.
 */
export function dayLine(s: State, today: string, now = Date.now(), under?: ShownBelow): string | null {
  const events = inScope(s, s.events);
  const tasks = inScope(s, s.tasks);
  const polls = inScope(s, s.polls);
  if (!events.length && !tasks.length && !polls.length) return null;

  const { rangeStart, rangeEnd } = dayBounds(today);
  const plans = events.filter((e) => e.end > rangeStart && e.start < rangeEnd);
  const left = plans.filter((e) => e.end > now && !under?.plan(e)).sort((a, b) => Number(a.allDay) - Number(b.allDay) || a.start - b.start);
  const mine = tasks.filter((t) => !t.done && t.due === today && (!t.assignee || t.assignee === ME)), todos = mine.filter((t) => !under?.task(t)).length;
  const votes = votesWaiting(polls, today);

  const facts = [
    left.length > 0 && planText(left[0], now),
    todos > 0 && trn(todos, "{n} task for today", "{n} tasks for today"),
    votes > 0 && votesText(votes),
  ].filter((x): x is string => !!x);
  if (facts.length) return facts.slice(0, 2).map(sentence).join(" ");
  if (under && (mine.length > 0 || plans.some((e) => e.end > now))) return null; // it isn't an empty day: the card says so
  return plans.length ? tr("Nothing else planned today.") : tr("Nothing planned today.");
}

function planText({ title, start, end, allDay }: { title: string; start: number; end: number; allDay: boolean }, now: number): string {
  if (allDay) return tr("Today: {title}", { title });
  return start > now ? tr("Today at {time}: {title}", { time: fmtTime(start), title }) : tr("Until {time}: {title}", { time: fmtTime(end), title });
}

/** A full stop, unless the text ends with a mark of its own ("Sushi?"). */
const sentence = (text: string) => (/[.!?…]$/.test(text) ? text : `${text}.`);
