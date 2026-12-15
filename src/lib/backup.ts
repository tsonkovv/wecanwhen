"use client";
import { actions } from "./store";
import { aboutYou } from "./prefs";

/** Downloads everything on this device as a JSON backup file. */
export function downloadBackup() {
  // Setup answers live in device prefs, not planner data: added so the copy holds everything about you here.
  const about = aboutYou();
  const json = about.work || about.ageRange || about.area ? JSON.stringify({ ...JSON.parse(actions.exportJSON()), aboutYou: about }, null, 2) : actions.exportJSON();
  const blob = new Blob([json], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `wecanwhen-export-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}
