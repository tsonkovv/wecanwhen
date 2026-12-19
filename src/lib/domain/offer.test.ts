import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { OFFER } from "./offer";

/**
 * One numbers source (Plamen 2026-12-19): copy never writes a plan number itself.
 * Limits, caps and prices go into a string as {placeholders} filled from OFFER,
 * so the landing banner, pricing and the app can't say two different things.
 */
const NUMBER_CLAIM = /\b\d[\d,. ]*\s*(people|persons|shared spaces|free spaces|spaces|groups|places|lidí|osób|людей|души)\b|\bfirst \d|[€$]\s?\d|\d\s?Kč|Founding \d/i;

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return files(p);
    return /\.(tsx?|mjs)$/.test(f) && !/\.test\./.test(f) ? [p] : [];
  });

/** Words people read: the first argument of tr/trn/trc/t/msg. */
const CALL = /\b(?:tr|trn|t|msg)\(\s*"((?:[^"\\]|\\.)*)"/g;
// Alt text of screenshots describes a fictional picture, not the offer.
const PICTURE = /^WeCanWhen .*:/;

describe("plan numbers come from one source", () => {
  it("derives Free as 2 spaces and 6 people from the limits (WCW-D71)", () => {
    expect(OFFER.free).toMatchObject({ spaces: 2, people: 6 });
    expect(OFFER.pro.people).toBe(8);
    expect(OFFER.founding.lifetimeEarlyCap).toBeLessThan(OFFER.founding.lifetimeCap);
  });

  it("no user-facing string writes a limit, cap or price as a literal number", () => {
    const hits: string[] = [];
    for (const f of files(join(process.cwd(), "src"))) {
      for (const m of readFileSync(f, "utf8").matchAll(CALL)) {
        if (NUMBER_CLAIM.test(m[1]) && !PICTURE.test(m[1])) hits.push(`${f.replace(process.cwd() + "/", "")}: ${m[1]}`);
      }
    }
    expect(hits).toEqual([]);
  });
});
