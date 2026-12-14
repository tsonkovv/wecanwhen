"use client";
import { actions } from "./store";

/** Downloads everything on this device as a JSON backup file. */
export function downloadBackup() {
  const blob = new Blob([actions.exportJSON()], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `wecanwhen-export-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}
