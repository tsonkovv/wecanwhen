import { describe, expect, it } from "vitest";
import { CHANNELS, channelOf, tagged, withoutSource } from "./channels";
import { TOGETHER_STEPS } from "./togetherSteps";

const host = "wecanwhen.app";

describe("channelOf", () => {
  it("reads a known ?s= tag", () => {
    expect(channelOf("?s=tiktok", "", host)).toBe("tiktok");
    expect(channelOf("?x=1&s=Plan", "https://www.google.com/", host)).toBe("plan");
  });
  it("ignores unknown tags, even from a search engine", () => {
    expect(channelOf("?s=evil", "https://www.google.com/", host)).toBeNull();
  });
  it("counts search engines when there is no tag", () => {
    for (const r of ["https://www.google.cz/", "https://search.seznam.cz/?q=x", "https://www.bing.com/", "https://duckduckgo.com/"])
      expect(channelOf("", r, host)).toBe("search");
  });
  it("does not count our own pages, other sites or look-alike hosts", () => {
    expect(channelOf("", "https://wecanwhen.app/t", host)).toBeNull();
    expect(channelOf("", "https://example.com/", host)).toBeNull();
    expect(channelOf("", "https://google.com.evil.example/", host)).toBeNull();
    expect(channelOf("", "not a url", host)).toBeNull();
    expect(channelOf("", "", host)).toBeNull();
  });
});

describe("links", () => {
  it("drops only the tag", () => {
    expect(withoutSource("?s=tiktok")).toBe("");
    expect(withoutSource("?a=1&s=tiktok")).toBe("?a=1");
    expect(withoutSource("?a=1")).toBe("?a=1");
  });
  it("tags our share links", () => {
    expect(tagged("https://wecanwhen.app/", "/", "plan")).toBe("https://wecanwhen.app/?s=plan");
    expect(tagged("https://wecanwhen.app", "/t", "card")).toBe("https://wecanwhen.app/t?s=card");
  });
  it("has a visit and a sign-up step for every channel", () => {
    for (const c of CHANNELS) {
      expect(TOGETHER_STEPS).toContain(`from_${c}`);
      expect(TOGETHER_STEPS).toContain(`join_${c}`);
    }
  });
});
