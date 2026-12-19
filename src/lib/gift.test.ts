import { describe, expect, it } from "vitest";
import { cleanCode, codeFromHash, formatCode, giftLink, giftsOn, redeemMessage, redeemRefusal } from "./gift";

describe("gift codes (WCW-165)", () => {
  it("reads typed codes whatever the case, spaces or dashes", () => {
    expect(cleanCode("abcd-efgh-jkmn")).toBe("ABCDEFGHJKMN");
    expect(cleanCode(" ABCD EFGH JKMN ")).toBe("ABCDEFGHJKMN");
    expect(cleanCode("ABCD-EFGH-JKM")).toBeNull(); // too short
    expect(cleanCode("ABCD-EFGH-JKM0")).toBeNull(); // 0 and O, 1 and I are never used
    expect(cleanCode("")).toBeNull();
  });
  it("formats in three groups and links with the code in the #fragment only", () => {
    expect(formatCode("ABCDEFGHJKMN")).toBe("ABCD-EFGH-JKMN");
    const link = giftLink("https://wecanwhen.app", "ABCDEFGHJKMN");
    expect(link).toBe("https://wecanwhen.app/app/gift#ABCD-EFGH-JKMN");
    expect(new URL(link).search).toBe("");
    expect(codeFromHash(new URL(link).hash)).toBe("ABCDEFGHJKMN");
    expect(codeFromHash("#nothing")).toBeNull();
  });
  it("is off unless switched on at build time", () => {
    expect(giftsOn(undefined)).toBe(false);
    expect(giftsOn("1")).toBe(false);
    expect(giftsOn("true")).toBe(true);
  });
  it("says plainly why a code didn't work", () => {
    expect(redeemMessage({ ok: false, error: "bad_code" })).toMatch(/doesn’t work/);
    expect(redeemRefusal("This gift was already used")).toMatch(/already used/);
    expect(redeemRefusal("This space already has Pro. Pick another space, or use the gift when Pro ends.")).toMatch(/already has Pro/);
    expect(redeemRefusal("Too many tries. Try again in an hour.")).toMatch(/hour/);
    expect(redeemRefusal("boom")).toMatch(/Something went wrong/);
  });
});
