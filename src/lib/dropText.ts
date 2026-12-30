/** What the card of a typed line, and the question on the other phone, say about a time (Drop it in, WCW-259). */
import type { Slot } from "./bestSlot";
import { fmtDayShort, fmtRange, fmtTimeRange, isoFromMs } from "./dates";
import { capital, list, tr, trc } from "./i18n";
import { ME, memberName, type Space, type State } from "./store";

export const namesOf = (s: State, ids: readonly string[]) => list(ids.map((id) => (id === ME ? trc("person", "You") : memberName(s, id))));

/** "Fri 1 Jan · 19:00–21:00", or the days of something that lasts all day. */
export function whenText(w: { start: number; end: number; allDay?: boolean }): string {
  if (!w.allDay) return capital(`${fmtDayShort(w.start)} · ${fmtTimeRange(w.start, w.end)}`);
  const first = isoFromMs(w.start), last = isoFromMs(w.end - 1);
  return capital(`${first === last ? fmtDayShort(w.start) : fmtRange(first, last)} · ${tr("All day")}`);
}

/** How sure a time is, in one line. Nobody is called free who hasn't said so. */
export function slotText(s: State, space: Pick<Space, "members"> | undefined, slot: Slot): { tone: "good" | "open" | "busy"; text: string } | undefined {
  switch (slot.kind) {
    case "solo": return undefined;
    case "confirmed": return { tone: "good", text: (space?.members.length ?? 0) === 2 ? tr("You’re both free then") : tr("Everyone is free then") };
    case "busy": return { tone: "busy", text: slot.over.length ? tr("There’s already a plan then: {title}", { title: slot.over[0] }) : tr("Busy then: {names}", { names: namesOf(s, slot.busy) }) };
    default: return { tone: "open", text: slot.missing.length && slot.missing.length < (space?.members.length ?? 0) ? tr("No free time marked then: {names}", { names: namesOf(s, slot.missing) }) : tr("Nobody has marked free time then") };
  }
}

/** The time offered instead: one tap takes it. */
export const otherText = (space: Pick<Space, "members"> | undefined, slot: Slot) => {
  // The day stays on one line: Czech "Oba máte volno: ne" with "10. 1." below it reads as "no" ("ne" is Sunday and no).
  const when = `${fmtDayShort(slot.start).replace(/ /g, "\u00a0")} ${fmtTimeRange(slot.start, slot.end)}`;
  return slot.kind !== "confirmed" ? tr("Could fit: {when}", { when }) : (space?.members.length ?? 0) === 2 ? tr("Both free: {when}", { when }) : tr("Everyone free: {when}", { when });
};

/** Why somebody offers a shorter evening or another day (WCW-260). Whoever asks sees this very line before it goes. */
export const whyText = (name: string, isToday: boolean) => (isToday ? tr("{name} is taking it easy today and still wants this time together.", { name }) : tr("{name} took it easy that day and still wants this time together.", { name }));
