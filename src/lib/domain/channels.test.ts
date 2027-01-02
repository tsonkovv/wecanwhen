import { describe, expect, it } from "vitest";
import { CHANNELS, arrivalReferrer, channelOf, tagged, withoutSource } from "./channels";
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

describe("UTM tags (WCW-166)", () => {
  it("reads utm_source when there is no ?s=, mapping common names", () => {
    expect(channelOf("?utm_source=instagram&utm_medium=paid", "", "wecanwhen.app")).toBe("instagram");
    expect(channelOf("?utm_source=IG", "", "wecanwhen.app")).toBe("instagram");
    expect(channelOf("?utm_source=fb&utm_campaign=founding", "", "wecanwhen.app")).toBe("facebook");
    expect(channelOf("?utm_source=google", "", "wecanwhen.app")).toBe("search");
    expect(channelOf("?utm_source=newsletter", "https://www.google.com/", "wecanwhen.app")).toBeNull();
    expect(channelOf("?s=tiktok&utm_source=instagram", "", "wecanwhen.app")).toBe("tiktok");
  });
  it("drops every utm_ tag from the address bar, keeps the rest", () => {
    expect(withoutSource("?utm_source=ig&utm_medium=paid&utm_campaign=x")).toBe("");
    expect(withoutSource("?plan=lifetime&utm_source=ig")).toBe("?plan=lifetime");
    expect(withoutSource("?s=card&utm_content=a&from=trial")).toBe("?from=trial");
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

describe("the referrer the language redirect keeps (WCW-222)", () => {
  const origin = "https://wecanwhen.app";
  it("counts it only when the page was reached from our home page", () => {
    expect(arrivalReferrer("https://www.google.cz", "https://wecanwhen.app/", origin)).toBe("https://www.google.cz");
    expect(arrivalReferrer("https://www.google.cz", "https://wecanwhen.app/?utm_source=ig#pricing", origin)).toBe("https://www.google.cz");
    expect(channelOf("", arrivalReferrer("https://www.google.cz", "https://wecanwhen.app/", origin), host)).toBe("search");
  });
  it("keeps a visit without a referrer direct", () => {
    expect(arrivalReferrer("", "https://wecanwhen.app/", origin)).toBe("");
    expect(channelOf("", arrivalReferrer("", "https://wecanwhen.app/", origin), host)).toBeNull();
  });
  it("never lets a leftover value follow a later visit from somewhere else", () => {
    expect(arrivalReferrer("https://www.google.cz", "https://www.instagram.com/", origin)).toBe("https://www.instagram.com/");
    expect(arrivalReferrer("", "https://www.google.cz/", origin)).toBe("https://www.google.cz/");
    expect(arrivalReferrer("https://www.google.cz", "https://wecanwhen.app/shifts", origin)).toBe("https://wecanwhen.app/shifts");
    expect(arrivalReferrer("https://www.google.cz", "https://example.com/", origin)).toBe("https://example.com/");
    expect(arrivalReferrer("https://www.google.cz", "", origin)).toBe("");
  });
  it("uses the browser's referrer when nothing was kept", () => {
    expect(arrivalReferrer(null, "https://www.google.cz/", origin)).toBe("https://www.google.cz/");
    expect(arrivalReferrer(null, "", origin)).toBe("");
  });
});
