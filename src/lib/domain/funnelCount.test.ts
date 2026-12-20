import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { campaignOf, channelOrDirect, deviceOf, DEVICES, FUNNEL_COUNT_ON, langOf, mediumOf, MEDIUMS, SEGMENT_LANGS, SEGMENT_STEPS, segmentRequest, tagsOf } from "./funnelCount";
import { CHANNELS } from "./channels";
import { TOGETHER_STEPS } from "./togetherSteps";

const cfg = { url: "https://example.supabase.co", key: "sb_publishable_test" };
const seg = { lang: "cs", device: "phone", channel: "tiktok", medium: "paid", campaign: "founding300" } as const;
const sql = readFileSync("supabase/migrations/20261220110000_full_funnel.sql", "utf8");
const listIn = (col: string) => sql.match(new RegExp(`${col} text not null check \\(${col} in \\(([^)]*)\\)\\)`))![1].replace(/'/g, "").split(/,\s*/);

describe("full-funnel segment counter (WCW-186)", () => {
  it("is off in release builds until Plamen says yes", () => {
    expect(process.env.NEXT_PUBLIC_FUNNEL_PREVIEW).toBeUndefined();
    expect(FUNNEL_COUNT_ON).toBe(false);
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
