"use client";
/** Your own edits are not news (WCW-078): they update this device's list snapshots as you make them. */
import { onLocalChange, type State } from "./store";
import type { ReplayItem } from "./domain/replay";
import { readAll, writeAll, type ListName } from "./seenLists";

const rows = (s: State, spaceId: string, list: ListName): ReplayItem[] =>
  (list === "shopping" ? s.shopping : s.tasks).filter((x) => x.spaceId === spaceId).map((x) => ({ id: x.id, done: x.done, title: x.title }));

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
        if (a && b && a.done === b.done && a.title === b.title) continue;
        if (b) seen[id] = [b.done ? 1 : 0, b.title];
        else delete seen[id];
        touched = true;
      }
      all[key] = seen;
    }
    if (touched) writeAll(all);
  });
}
