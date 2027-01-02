"use client";
/**
 * Follow my sleep (WCW-203): turns this person's own busy times (every space, member "me")
 * into quiet stretches after night shifts and saves them with their notification choices,
 * so the server holds alerts while they sleep. Only clock times leave the device.
 */
import { addDays, atLocal, hhmmFromMs, isoFromMs } from "./dates";
import { sleepQuietDays, sameQuiet, type Clock, type QuietDays } from "./domain/notifyCentre";
import { localHour } from "./plan";
import { loadNotifyPrefs, saveNotifyPrefs } from "./push";
import { ME, type State } from "./store";

export const deviceClock: Clock = {
  hourOf: localHour,
  dayOf: isoFromMs,
  hhmmOf: hhmmFromMs,
  nextMidnight: (ms) => atLocal(addDays(isoFromMs(ms), 1), "00:00"),
};

/** Quiet stretches for the next two weeks from what's on this device. */
export function myQuietDays(s: State, now: number): QuietDays {
  const mine = s.availability.filter((a) => a.memberId === ME).map(({ start, end, status }) => ({ start, end, status }));
  // Look back a day so a shift that ended this morning still counts.
  return sleepQuietDays(mine, deviceClock, now - 86_400_000);
}

/**
 * After the first sync of a visit (so this device has the account's shifts): refresh the
 * saved stretches when Follow my sleep is on and they changed.
 */
export async function syncSleepQuiet(s: State): Promise<void> {
  const p = await loadNotifyPrefs();
  if (!p || !p.sleep_aware) return;
  const q = myQuietDays(s, Date.now());
  if (!sameQuiet(p.quiet_days, q)) await saveNotifyPrefs({ ...p, quiet_days: q });
}
