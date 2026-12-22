import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ogImage, togetherMetadata, voteMetadata } from "./shareMeta";
import { surfaceOf } from "./domain/posthog";
import { SITE_LANGS } from "./site/t";

const langs = SITE_LANGS.filter((l) => l !== "en");

describe("link previews in the sender's language (WCW-211)", () => {
  it("Free Together and vote links have no English left in any language", () => {
    for (const l of langs) for (const m of [togetherMetadata(l), voteMetadata(l)]) {
      const text = JSON.stringify([m.title, m.description, m.openGraph]).replaceAll("Free Together", "");
      expect(text, l).not.toMatch(/\b(When|Answer|account|vote on|invited|Tap|your)\b/);
      expect(text, l).toContain(`-${l}.png`);
    }
    expect(togetherMetadata("cs").openGraph?.title).toBe("Kdy máme tento týden oba volno?");
  });
  it("every language has both pictures", () => {
    for (const l of SITE_LANGS) for (const n of ["landing", "together"] as const) expect(existsSync(`public${ogImage(n, l)}`), ogImage(n, l)).toBe(true);
  });
  it("analytics sees /cs/t and /cs/vote as the same screens as /t and /vote", () => {
    for (const l of langs) expect([surfaceOf(`/${l}/t`), surfaceOf(`/${l}/vote`), surfaceOf(`/${l}`)]).toEqual(["t", "vote", "landing"]);
    expect(surfaceOf("/de/t")).toBe("other");
  });
});
