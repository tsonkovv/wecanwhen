/**
 * A row you tick stays where it is for a beat before it moves on (WCW-219).
 *
 * The data changes at once (counts, sync, Undo); only the list you are looking at waits.
 * Without the beat the row was gone in the same frame as the tap: the tick never drew, the
 * green seal landed on whatever row slid up into its place, and the list jumped under the
 * thumb. Like Reminders on iPhone, ticking the next one starts the beat again, so several
 * ticked in a row leave together and nothing moves while you are still tapping.
 */
import { useSyncExternalStore } from "react";

/** The beat: the tick draws, the line goes through the words, the seal is on its way out. */
export const BEAT_MS = 650;
/** After a finger that was still down at the end of the beat lets go. */
const AFTER_TOUCH_MS = 300;

export type Row = { id: string; done: boolean };
/** How a row is drawn while it waits, what it was before, and which section it still sits in. */
export type Held = { row: Row; before: Row; sitsDone: boolean };
export type HeldRows = ReadonlyMap<string, Held>;

const NONE: HeldRows = new Map();
let held: HeldRows = NONE;
let timer: ReturnType<typeof setTimeout> | undefined;
let touching = false;
const watchers = new Set<() => void>();
const goodbyes = new Set<(rows: Held[]) => void>();

const set = (next: HeldRows) => {
  held = next;
  watchers.forEach((w) => w());
};

function wait(ms: number) {
  clearTimeout(timer);
  timer = setTimeout(() => {
    // Never move a list under a finger: it goes once the finger is up.
    if (touching) return;
    listen(false);
    goodbyes.forEach((tell) => tell([...held.values()]));
    set(NONE);
  }, ms);
}

const down = () => { touching = true; };
const up = () => { touching = false; if (held.size) wait(AFTER_TOUCH_MS); };
function listen(on: boolean) {
  if (typeof document === "undefined") return;
  touching = false;
  const change = on ? "addEventListener" : "removeEventListener";
  document[change]("pointerdown", down, true);
  document[change]("pointerup", up, true);
  document[change]("pointercancel", up, true);
}

/** Keeps a row in its place, drawn as ticked (or unticked), until the beat is over. */
export function holdRow(before: Row): void {
  if (!held.size) listen(true);
  const next = new Map(held);
  next.set(before.id, { row: { ...before, done: !before.done }, before, sitsDone: before.done });
  set(next);
  wait(BEAT_MS);
}

/** Lets one row go at once (Undo, or a second tap on the same box). Returns it as it was. */
export function letGo(id: string): Row | undefined {
  const was = held.get(id)?.before;
  if (!was) return undefined;
  const next = new Map(held);
  next.delete(id);
  if (!next.size) { clearTimeout(timer); listen(false); }
  set(next.size ? next : NONE);
  return was;
}

/** The rows to draw: those waiting look ticked, with everything else as it was before the tap. */
export function drawn<T extends Row>(items: T[], waiting: HeldRows): T[] {
  return waiting.size ? items.map((x) => (waiting.get(x.id)?.row as T | undefined) ?? x) : items;
}

/** Which section a row sits in: where it was until the beat is over, then where it belongs. */
export const sitsDone = (x: Row, waiting: HeldRows): boolean => waiting.get(x.id)?.sitsDone ?? x.done;

const watch = (w: () => void) => {
  watchers.add(w);
  return () => { watchers.delete(w); };
};

/**
 * Tells you the moment the beat is over, while the rows are still where they were ticked: the last
 * chance to see where something sets off from (useIntoBasket.ts). Not for rows taken back meanwhile.
 */
export function onLeave(tell: (rows: Held[]) => void): () => void {
  goodbyes.add(tell);
  return () => { goodbyes.delete(tell); };
}

/** The rows waiting right now. */
export const useHeldRows = (): HeldRows => useSyncExternalStore(watch, () => held, () => NONE);
