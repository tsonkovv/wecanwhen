import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { campaignOf, channelOrDirect, deviceOf, DEVICES, followsReader, FUNNEL_COUNT_ON, isVisit, langOf, mediumOf, MEDIUMS, SEGMENT_LANGS, SEGMENT_STEPS, segmentRequest, tagsOf } from "./funnelCount";
import { CHANNELS } from "./channels";
import { TOGETHER_STEPS } from "./togetherSteps";

const cfg = { url: "https://example.supabase.co", key: "sb_publishable_test" };
const seg = { lang: "cs", device: "phone", channel: "tiktok", medium: "paid", campaign: "founding300" } as const;
const sql = readFileSync("supabase/migrations/20261220110000_full_funnel.sql", "utf8");
const listIn = (col: string) => sql.match(new RegExp(`${col} text not null check \\(${col} in \\(([^)]*)\\)\\)`))![1].replace(/'/g, "").split(/,\s*/);

describe("full-funnel segment counter (WCW-186)", () => {
  it("is on since Plamen's yes (WCW-D110)", () => {
    expect(FUNNEL_COUNT_ON).toBe(true);
  });
  it("posts only fixed-list values to the RPC", () => {
    const { url, init } = segmentRequest(cfg, "visit", seg);
    expect(url).toBe("https://example.supabase.co/rest/v1/rpc/count_funnel_segment");
    expect(JSON.parse(init.body as string)).toEqual({ p_step: "visit", p_lang: "cs", p_device: "phone", p_channel: "tiktok", p_medium: "paid", p_campaign: "founding300" });
    expect(init.credentials).toBe("omit");
    expect(init.referrerPolicy).toBe("no-referrer");
  });
  it("refuses steps that are not segmented", () => {
    expect(() => segmentRequest(cfg, "plan_made" as never, seg)).toThrow();
  });
  it("matches the lists the database accepts", () => {
    expect(listIn("step")).toEqual([...SEGMENT_STEPS]);
    expect(listIn("lang")).toEqual([...SEGMENT_LANGS]);
    expect(listIn("device")).toEqual([...DEVICES]);
    expect(listIn("channel")).toEqual(["direct", ...CHANNELS]);
    expect(listIn("medium")).toEqual([...MEDIUMS]);
    for (const s of SEGMENT_STEPS) expect(TOGETHER_STEPS).toContain(s);
  });
  it("reads the language from the page", () => {
    expect(langOf("cs-CZ")).toBe("cs");
    expect(langOf("uk")).toBe("uk");
    expect(langOf("de")).toBe("en");
    expect(langOf(null)).toBe("en");
  });
  it("knows the pages that follow the reader's phone, whatever their address says (WCW-239)", () => {
    for (const p of ["/t", "/cs/t", "/bg/t", "/vote", "/uk/vote", "/app", "/app/join"]) expect(followsReader(p)).toBe(true);
    for (const p of ["/", "/cs", "/shifts", "/terms", "/de/t", "/together", "/cs/split-trip-costs"]) expect(followsReader(p)).toBe(false);
  });
  it("sends a device class, never a size", () => {
    expect(deviceOf(390, true)).toBe("phone");
    expect(deviceOf(820, true)).toBe("tablet");
    expect(deviceOf(390, false)).toBe("desktop");
  });
  it("buckets utm_medium", () => {
    expect(mediumOf("CPC")).toBe("paid");
    expect(mediumOf("social")).toBe("social");
    expect(mediumOf("newsletter")).toBe("email");
    expect(mediumOf("whatever")).toBe("other");
    expect(mediumOf(null)).toBe("none");
  });
  it("keeps only campaign tags shaped like ours", () => {
    expect(campaignOf("Founding300")).toBe("founding300");
    expect(campaignOf("ph-launch_2")).toBe("ph-launch_2");
    expect(campaignOf("ann@example.com")).toBe("other");
    expect(campaignOf("Ann Smith")).toBe("other");
    expect(campaignOf("a".repeat(33))).toBe("other");
    expect(campaignOf("")).toBe("none");
    expect(tagsOf("?utm_source=ig&utm_medium=paid_social&utm_campaign=founding300")).toEqual({ medium: "paid", campaign: "founding300" });
  });
  it("names an unknown channel direct", () => {
    expect(channelOrDirect("tiktok")).toBe("tiktok");
    expect(channelOrDirect(null)).toBe("direct");
    expect(channelOrDirect("evil")).toBe("direct");
  });
});

describe("what a visit is (WCW-252)", () => {
  it.each([
    ["/", "", true], ["/cs", "", true], ["/t", "", true], ["/cs/t", "", true], ["/t", "#main", true], ["/apps-for-couples", "", true],
    ["/app", "", false], ["/app/find-time", "", false], ["/t", "#2WyIyMDI2", false], ["/cs/t/", "#1WyIyMDI2", false], ["/t/result", "#2WyIyMDI2", false], ["/cs/t/weekends", "#2WyIyMDI2", false], ["/t/result", "", true],
  ])("%s%s: %s", (path, hash, want) => expect(isVisit(path, hash)).toBe(want));
});
