import { describe, expect, it } from "vitest";
import { friendLinkTarget } from "./friendLink";

const O = "https://wecanwhen.app";

describe("friendLinkTarget", () => {
  it("opens Free Together links as a guest", () => {
    expect(friendLinkTarget("https://wecanwhen.app/t#abc123", O)).toBe("/t#abc123");
    expect(friendLinkTarget("  wecanwhen.app/t/#abc123  ", O)).toBe("/t#abc123");
    for (const l of ["cs", "pl", "uk", "bg"]) expect(friendLinkTarget(`https://wecanwhen.app/${l}/t#abc123`, O)).toBe("/t#abc123");
    expect(friendLinkTarget("https://wecanwhen.app/de/t#abc123", O)).toBeNull();
  });
  it("opens invite links on the join page", () => {
    expect(friendLinkTarget("https://www.wecanwhen.app/app/join#t=tok%2Fx", O)).toBe("/app/join#t=tok%2Fx");
    for (const l of ["cs", "pl", "uk", "bg"]) expect(friendLinkTarget(`https://wecanwhen.app/app/join/${l}#t=tok&n=Home`, O)).toBe("/app/join#t=tok");
    expect(friendLinkTarget("https://wecanwhen.app/app/join/de#t=tok", O)).toBeNull();
  });
  it("takes the link out of a pasted message", () => {
    // The kind of preview a link has in the chat (WCW-263) is nothing to the page.
    for (const k of ["/t/result", "/cs/t/weekends", "/t/days/"]) expect(friendLinkTarget(`https://wecanwhen.app${k}#abc123`, O)).toBe("/t#abc123");
    expect(friendLinkTarget("https://wecanwhen.app/t/other#abc123", O)).toBeNull();
    expect(friendLinkTarget("https://wecanwhen.app/t#zz when are you free?", O)).toBe("/t#zz");
    expect(friendLinkTarget("When are you free? wecanwhen.app/t#zz", O)).toBe("/t#zz");
  });
  it("accepts the current site (local or preview builds)", () => {
    expect(friendLinkTarget("http://localhost:3100/t#q", "http://localhost:3100")).toBe("/t#q");
  });
  it("refuses other sites, other pages and empty links", () => {
    expect(friendLinkTarget("https://evil.example/t#abc", O)).toBeNull();
    expect(friendLinkTarget("https://wecanwhen.app.evil.example/t#abc", O)).toBeNull();
    expect(friendLinkTarget("javascript:alert(1)", O)).toBeNull();
    expect(friendLinkTarget("https://wecanwhen.app/app", O)).toBeNull();
    expect(friendLinkTarget("https://wecanwhen.app/t", O)).toBeNull();
    expect(friendLinkTarget("https://wecanwhen.app/app/join#x=1", O)).toBeNull();
    expect(friendLinkTarget("", O)).toBeNull();
  });
});
