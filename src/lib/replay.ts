"use client";
/** Your own edits are not news (WCW-078): they update this device's list snapshots as you make them. */
import { onLocalChange, type State } from "./store";
import { todayISO } from "./dates";
import { resting } from "./domain/remind";
import { seenAs, type ReplayItem } from "./domain/replay";
import { readAll, writeAll, type ListName } from "./seenLists";

const rows = (s: State, spaceId: string, list: ListName): ReplayItem[] =>
  list === "shopping"
    ? s.shopping.filter((x) => x.spaceId === spaceId).map((x) => ({ id: x.id, done: x.done, title: x.title }))
    : s.tasks.filter((x) => x.spaceId === spaceId).map((x) => ({ id: x.id, done: x.done, title: x.title, quiet: resting(x, todayISO()) }));

let wired = false;
/** Your own edits are not news: fold them into every list snapshot this device keeps. */
export function wireReplay() {
  if (wired || typeof window === "undefined") return;
  wired = true;
  onLocalChange((prev, next) => {
    if (prev.shopping === next.shopping && prev.tasks === next.tasks) return;
    const all = readAll();
    let touched = false;
    for (const key of Object.keys(all)) {
      const [spaceId, list] = key.split(":") as [string, ListName];
      if (list !== "shopping" && list !== "tasks") continue;
      if (prev[list] === next[list]) continue;
      const before = new Map(rows(prev, spaceId, list).map((x) => [x.id, x]));
      const after = new Map(rows(next, spaceId, list).map((x) => [x.id, x]));
      const seen = { ...all[key] };
      for (const id of new Set([...before.keys(), ...after.keys()])) {
        const a = before.get(id), b = after.get(id);
        if (a && b && a.done === b.done && a.title === b.title && !a.quiet === !b.quiet) continue;
        if (b) seen[id] = seenAs(b);
        else delete seen[id];
        touched = true;
      }
      all[key] = seen;
    }
    if (touched) writeAll(all);
  });
}
