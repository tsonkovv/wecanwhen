import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isTogetherPath, LINK_KINDS, togetherPath } from "./togetherPath";

describe("the addresses of a free-time link (WCW-263)", () => {
  it("every kind has its own, in each language, and only those count", () => {
    for (const l of ["", "/cs", "/pl", "/uk", "/bg"]) for (const k of [null, ...LINK_KINDS]) expect(isTogetherPath(l + togetherPath(k)), l + togetherPath(k)).toBe(true);
    expect(isTogetherPath("/t/")).toBe(true);
    for (const p of ["/", "/tt", "/t/other", "/de/t", "/t/result/x", "/app/t", "/terms"]) expect(isTogetherPath(p), p).toBe(false);
  });
  it("the service worker, which can import nothing, knows the same kinds", () => {
    expect(readFileSync("public/sw.js", "utf8")).toContain(`(?:${LINK_KINDS.join("|")})`);
  });
});
