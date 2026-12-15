// Page-weight budget (WCW-098): what counts, and when the gate fails.
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { check, scriptsOf, weigh } from "./check-weight.mjs";

function site(chunks, html) {
  const dir = mkdtempSync(join(tmpdir(), "wcw-weight-"));
  mkdirSync(join(dir, "_next/static/chunks"), { recursive: true });
  for (const [name, bytes] of Object.entries(chunks)) writeFileSync(join(dir, "_next/static/chunks", name), randomBytes(bytes)); // random bytes do not compress
  writeFileSync(join(dir, "index.html"), html);
  return dir;
}
const HTML = `<html><head><script src="/_next/static/chunks/old.js" noModule=""></script><link rel="preload" as="script" href="/_next/static/chunks/a.js"/></head>
<body><script src="/_next/static/chunks/a.js" async=""></script><script>self.__next_f.push([1,"static/chunks/x \\"/_next/static/chunks/b.js\\""])</script></body></html>`;

describe("check-weight", () => {
  it("counts each script once, also those named only in the page data, and skips nomodule ones", () => {
    expect(scriptsOf(HTML)).toEqual(["/_next/static/chunks/a.js", "/_next/static/chunks/b.js"]);
  });

  it("adds up the compressed size of a page's scripts", () => {
    const dir = site({ "a.js": 20_000, "b.js": 10_000, "old.js": 500_000 }, HTML);
    const w = weigh(dir, "index.html");
    expect(w.files).toBe(2);
    expect(w.bytes).toBeGreaterThan(30_000);
    expect(w.bytes).toBeLessThan(31_000);
    expect(weigh(dir, "nope.html")).toBeNull();
  });

  it("fails a gated page over its budget, and only reports the others", () => {
    const dir = site({ "a.js": 20_000, "b.js": 10_000, "old.js": 1 }, HTML);
    const within = check(dir, [{ page: "/", file: "index.html", kb: 40, gate: true }]);
    expect(within.failed).toEqual([]);
    const over = check(dir, [{ page: "/", file: "index.html", kb: 20, gate: true }]);
    expect(over.failed.map((r) => r.page)).toEqual(["/"]);
    const reported = check(dir, [{ page: "/", file: "index.html", kb: 20, gate: false }]);
    expect(reported.failed).toEqual([]);
    expect(reported.rows[0].over).toBe(true);
  });

  it("fails when a gated page is missing from the build", () => {
    const dir = site({ "a.js": 1 }, HTML);
    expect(check(dir, [{ page: "/t", file: "t.html", kb: 10, gate: true }]).failed).toHaveLength(1);
  });
});
