import { existsSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { inviteMetadata, ogImage, togetherMetadata, voteMetadata } from "./shareMeta";
import { surfaceOf } from "./domain/posthog";
import { LINK_KINDS } from "./domain/togetherPath";
import { SITE_LANGS } from "./site/t";

const langs = SITE_LANGS.filter((l) => l !== "en");

describe("link previews in the sender's language (WCW-211)", () => {
  it("Free Together, vote and invite links have no English left in any language", () => {
    for (const l of langs) for (const m of [togetherMetadata(l), ...LINK_KINDS.map((k) => togetherMetadata(l, k)), voteMetadata(l), inviteMetadata(l)]) {
      const text = JSON.stringify([m.title, m.description, m.openGraph]).replaceAll("Free Together", "");
      expect(text, l).not.toMatch(/\b(When|Answer|account|vote on|invited|Tap|your)\b/);
      expect(text, l).toContain(`-${l}.png`);
    }
    expect(togetherMetadata("cs").openGraph?.title).toBe("Kdy máme tento týden oba volno?");
  });
  it("an invite to a space calls itself that, not Today, and says nothing about who (WCW-257)", () => {
    expect(inviteMetadata("en")).toMatchObject({ title: "Join a shared space", openGraph: { title: "You’re invited to plan together", url: "/app/join", images: [{ url: "/og/invite.png" }] } });
    expect(inviteMetadata("cs")).toMatchObject({ openGraph: { title: "Máš pozvánku ke společnému plánování", url: "/app/join/cs", locale: "cs_CZ" } });
  });
  it("every language has all pictures, small enough for a messenger to show", () => {
    for (const l of SITE_LANGS) for (const n of ["landing", "together", ...LINK_KINDS.map((k) => `together-${k}` as const), "vote", "invite"] as const) expect(existsSync(`public${ogImage(n, l)}`), ogImage(n, l)).toBe(true);
    for (const l of SITE_LANGS) for (const n of [...LINK_KINDS.map((k) => `together-${k}` as const), "vote", "invite"] as const) expect(statSync(`public${ogImage(n, l)}`).size, ogImage(n, l)).toBeLessThan(300_000);
  });
  it("the preview says which days are asked about, and that answers are in, without a name (WCW-263)", () => {
    const seen = (["days", "weekends", "result", null] as const).map((k) => togetherMetadata("en", k).openGraph as { title: string; images: { url: string }[]; url: string });
    expect(seen.map((o) => o.title)).toEqual(["When are we both free?", "Which weekend works for us?", "The answers are in", "When are we both free this week?"]);
    expect(seen.map((o) => o.images[0].url)).toEqual(["/og/together-days.png", "/og/together-weekends.png", "/og/together-result.png", "/og/together.png"]);
    // These addresses belong to one link each; the page people should find by searching stays /t.
    for (const l of SITE_LANGS) for (const k of LINK_KINDS) expect(togetherMetadata(l, k), `${l} ${k}`).toMatchObject({ alternates: { canonical: "/t" } });
  });
  it("analytics sees /cs/t and /cs/vote as the same screens as /t and /vote", () => {
    for (const l of langs) expect([surfaceOf(`/${l}/t`), surfaceOf(`/${l}/vote`), surfaceOf(`/${l}`)]).toEqual(["t", "vote", "landing"]);
    expect(surfaceOf("/de/t")).toBe("other");
  });
});
