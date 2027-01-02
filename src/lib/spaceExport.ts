/**
 * Download one space (WCW-206, Muse queue item 15): everything this device holds
 * for that space, as JSON a spreadsheet or another app can read. It is the same
 * data the person already sees in the space, read from this device only: no
 * server call, nothing uploaded, and nothing about other spaces or the account
 * (that is "Download account data" on You, WCW-013).
 */
import type { State } from "./store";

/** Bumped when the shape below changes, so a reader can tell versions apart. */
export const SPACE_EXPORT_FORMAT = 1;

/** File name like wecanwhen-space-weekend-crew-2026-12-21.json (ASCII, safe on every phone). */
export function spaceExportFileName(name: string, d = new Date()): string {
  const slug = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return `wecanwhen-space-${slug || "space"}-${d.toISOString().slice(0, 10)}.json`;
}

/** The export object for one space, or null when this device doesn't have it. */
export function spaceExport(s: State, spaceId: string, now = new Date()) {
  const sp = s.spaces.find((x) => x.id === spaceId);
  if (!sp) return null;
  const mine = <T extends { spaceId: string }>(rows: T[]) => rows.filter((r) => r.spaceId === spaceId);
  return {
    format: "wecanwhen-space",
    formatVersion: SPACE_EXPORT_FORMAT,
    exportedAt: now.toISOString(),
    space: {
      id: sp.id,
      name: sp.name,
      kind: sp.kind,
      createdAt: new Date(sp.createdAt).toISOString(),
      owner: sp.owner,
      // Names as shown in the space; no emails or account ids live on this device.
      members: sp.members.map((m) => ({ id: m.id, name: m.name, joinedWithAccount: !!m.account })),
    },
    plans: mine(s.events),
    freeAndBusy: mine(s.availability),
    tasks: mine(s.tasks),
    shopping: mine(s.shopping),
    notes: mine(s.notes),
    polls: mine(s.polls),
    costs: mine(s.expenses),
    payments: mine(s.settlements),
    budgets: mine(s.budgets),
    history: mine(s.activity),
  };
}

/** Saves the space as a JSON file through the browser. False if the space isn't here. */
export function downloadSpace(s: State, spaceId: string): boolean {
  const data = spaceExport(s, spaceId);
  if (!data) return false;
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = spaceExportFileName(data.space.name);
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 0);
  return true;
}
