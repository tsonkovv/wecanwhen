#!/usr/bin/env node
/**
 * ID guard (T-031). Fails when a backlog ID (WCW-0xx) or decision ID (WCW-Dnn) has
 * two rows in operations/BACKLOG.md or operations/DECISIONS.md. Two parallel PRs taking
 * the same next number, or a union merge (.gitattributes) keeping both copies of an edited
 * row, both show up here. Claim IDs in the brain's 01-Company/ID-Claims.md before use.
 */
import { readFileSync } from "node:fs";

const ROW = /^\|\s*(WCW-D?\d+[a-z]?)\s*\|/;
let bad = 0;
for (const file of ["operations/BACKLOG.md", "operations/DECISIONS.md"]) {
  const seen = new Map();
  readFileSync(file, "utf8").split("\n").forEach((line, i) => {
    const m = ROW.exec(line);
    if (!m) return;
    if (seen.has(m[1])) {
      console.error(`✗ ${file}:${i + 1}: ${m[1]} already used on line ${seen.get(m[1])}. Take the next free ID (brain ID-Claims) or drop the stale copy.`);
      bad++;
    } else seen.set(m[1], i + 1);
  });
}
if (bad) process.exit(1);
console.log("✓ id check passed: no duplicate WCW- or WCW-D rows");
