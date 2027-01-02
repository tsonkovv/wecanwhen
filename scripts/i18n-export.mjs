#!/usr/bin/env node
/**
 * Every app string per language, for a native reviewer (WCW-099):
 * one CSV per language with screen, English, translation and empty
 * "Looks right?" / "Better wording" columns. Opens in Excel, Numbers or Sheets.
 *
 *   node scripts/i18n-export.mjs [outDir]     (default: i18n-review/)
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { collectKeys } from "./i18n-keys.mjs";

const out = process.argv[2] ?? "i18n-review";
const { singles, plurals } = collectKeys();
const where = (file) => {
  const f = file.replace(/^src\//, "");
  const page = f.match(/^app\/app\/([^/]+)\/page\.tsx$/);
  if (f === "app/app/page.tsx" || f.startsWith("components/today/")) return "Today";
  if (f === "app/app/you/page.tsx" || f.startsWith("components/app/profile/")) return "Settings (profile and list)";
  if (f.startsWith("components/app/budget/")) return "Budget";
  if (f.startsWith("components/app/remind/")) return "Reminders";
  if (page) return page[1].replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());
  const name = f.replace(/\.(tsx?|mjs)$/, "").split("/").pop();
  return AREA[name] ?? "Shared (several screens)";
};
const AREA = {
  remindText: "Reminders",
  BudgetFields: "Budget", budget: "Budget", CostsSummary: "Costs",
  togetherLine: "Today", streakStamps: "Today", settingParts: "Settings", todayLayout: "Today (Arrange)", dates: "Today", kit: "Lists (to-dos, shopping)", ListWho: "Lists (to-dos, shopping)",
  repeatText: "Lists (to-dos, shopping)", taskDetails: "Lists (to-dos, shopping)", ItemMenu: "Lists (to-dos, shopping)",
  NotificationSettings: "Settings (notifications)", NotifyAsk: "Notifications prompt", prefs: "Settings", ThemeControl: "Settings", aboutYou: "Settings (about you)",
  guideContent: "Guide / tour", Guide: "Guide / tour", Spotlight: "Guide / tour", Nav: "Tab bar", store: "Messages and errors", error: "Messages and errors", counts: "Spaces",
};
const cell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
mkdirSync(out, { recursive: true });
for (const lang of ["cs", "pl", "uk", "bg"]) {
  const dict = JSON.parse(readFileSync(new URL(`../src/lib/i18n/messages/${lang}.json`, import.meta.url), "utf8"));
  const rows = [];
  for (const [key, file] of singles) {
    const [context, text] = key.includes("|") ? key.split("|") : ["", key];
    rows.push([where(file), context ? `${text} (meaning: ${context})` : text, dict[key] ?? "", ""]);
  }
  for (const [other, { one, file }] of plurals) {
    const forms = dict[other] ?? {};
    for (const form of Object.keys(forms).length ? Object.keys(forms) : ["other"]) {
      rows.push([where(file), form === "one" ? one : other, forms[form] ?? "", `count form: ${form}`]);
    }
  }
  rows.sort((a, b) => a[0].localeCompare(b[0]));
  const csv = [["Screen", "English", "Translation", "Note", "Looks right? (yes/no)", "Better wording"], ...rows]
    .map((r) => [...r, ...Array(6 - r.length).fill("")].map(cell).join(",")).join("\r\n");
  writeFileSync(join(out, `wecanwhen-${lang}.csv`), "﻿" + csv + "\r\n");
  console.log(`${lang}: ${rows.length} rows → ${join(out, `wecanwhen-${lang}.csv`)}`);
}
