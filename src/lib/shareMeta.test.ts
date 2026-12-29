import { existsSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { inviteMetadata, ogImage, togetherMetadata, voteMetadata } from "./shareMeta";
import { surfaceOf } from "./domain/posthog";
import { SITE_LANGS } from "./site/t";

const langs = SITE_LANGS.filter((l) => l !== "en");

describe("link previews in the sender's language (WCW-211)", () => {
  it("Free Together, vote and invite links have no English left in any language", () => {
    for (const l of langs) for (const m of [togetherMetadata(l), voteMetadata(l), inviteMetadata(l)]) {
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
    for (const l of SITE_LANGS) for (const n of ["landing", "together", "invite"] as const) expect(existsSync(`public${ogImage(n, l)}`), ogImage(n, l)).toBe(true);
    for (const l of SITE_LANGS) expect(statSync(`public${ogImage("invite", l)}`).size, l).toBeLessThan(300_000);
  });
  it("analytics sees /cs/t and /cs/vote as the same screens as /t and /vote", () => {
    for (const l of langs) expect([surfaceOf(`/${l}/t`), surfaceOf(`/${l}/vote`), surfaceOf(`/${l}`)]).toEqual(["t", "vote", "landing"]);
    expect(surfaceOf("/de/t")).toBe("other");
  });
});
