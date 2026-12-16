import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Every website string (t("…") and m("…") in the landing's files), for the
 * language test and `node scripts/site-i18n.mjs`. Node only; never bundled.
 */
export const SITE_FILES = [
  ...readdirSync("src/components/landing").filter((f) => f.endsWith(".tsx")).map((f) => join("src/components/landing", f)),
  "src/components/motion/PlanLoop.tsx",
  "src/lib/site/meta.ts",
];

const STR = String.raw`"((?:[^"\\]|\\.)*)"`;
const CALL = new RegExp(String.raw`\b(?:t|m)\(\s*` + STR, "g");

export function siteKeys(files: readonly string[] = SITE_FILES): string[] {
  const keys = new Set<string>();
  for (const f of files) {
    const src = readFileSync(f, "utf8");
    for (const mm of src.matchAll(CALL)) keys.add(JSON.parse(`"${mm[1]}"`));
  }
  return [...keys].sort();
}
