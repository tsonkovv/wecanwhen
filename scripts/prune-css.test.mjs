import { mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { pruneBuild, pruneCss } from "./prune-css.mjs";

describe("prune-css", () => {
  const used = new Set(["x1used", "xabcd"]);

  it("drops rules whose StyleX classes no shipped file mentions", () => {
    const css = "@layer a{.x1used{color:red}.x9gone{color:blue}.x1used.x9gone{color:green}}";
    expect(pruneCss(css, used)).toBe("@layer a{.x1used{color:red}}");
  });

  it("keeps our own classes, element selectors, @property and keyframes", () => {
    const css = "@property --x-a{syntax:\"*\";inherits:false}.shell{color:red}html{color:red}@keyframes x9gone{0%{opacity:0}}.x9gone{animation:x9gone}";
    const out = pruneCss(css, used);
    expect(out).toContain(".shell{");
    expect(out).toContain("html{");
    expect(out).toContain("@property --x-a");
    expect(out).toContain("@keyframes x9gone");
    expect(out).not.toContain(".x9gone{");
  });

  it("trims a selector list and removes emptied @media blocks", () => {
    const css = "@media (min-width:1px){.x9gone{color:red}}.x1used,.x9gone{color:blue}";
    expect(pruneCss(css, used)).toBe(".x1used{color:blue}");
  });

  it("returns null when everything is used", () => {
    expect(pruneCss(".x1used{color:red}", used)).toBeNull();
  });

  it("renames a pruned sheet and rewrites every reference", () => {
    const dir = mkdtempSync(join(tmpdir(), "wcw-prune-"));
    mkdirSync(join(dir, "_next/static/chunks"), { recursive: true });
    writeFileSync(join(dir, "_next/static/chunks/app.css"), ".x1used{color:red}.x9gone{color:blue}");
    writeFileSync(join(dir, "_next/static/chunks/own.css"), ".shell{color:red}");
    writeFileSync(join(dir, "_next/static/chunks/a.js"), 'e("x1used")');
    writeFileSync(join(dir, "app.html"), '<link href="/_next/static/chunks/app.css"><link href="/_next/static/chunks/own.css">');
    pruneBuild(dir);
    const files = readdirSync(join(dir, "_next/static/chunks"));
    const renamed = files.find((f) => /^app-[0-9a-f]{8}\.css$/.test(f));
    expect(renamed).toBeTruthy();
    expect(files).toContain("app.css"); // kept for references split across flight chunks
    expect(files).toContain("own.css");
    expect(readFileSync(join(dir, "_next/static/chunks", renamed), "utf8")).toBe(".x1used{color:red}");
    expect(readFileSync(join(dir, "app.html"), "utf8")).toContain(`/_next/static/chunks/${renamed}`);
  });

  it("a name split across two flight chunks still loads (the original is kept)", () => {
    const dir = mkdtempSync(join(tmpdir(), "wcw-prune-"));
    mkdirSync(join(dir, "_next/static/chunks"), { recursive: true });
    writeFileSync(join(dir, "_next/static/chunks/app.css"), ".x1used{color:red}.x9gone{color:blue}");
    writeFileSync(join(dir, "_next/static/chunks/a.js"), 'e("x1used")');
    writeFileSync(join(dir, "app.html"), '<script>self.__next_f.push([1,"/_next/static/chunks/app.c"])</script><script>self.__next_f.push([1,"ss"])</script>');
    pruneBuild(dir);
    expect(readFileSync(join(dir, "_next/static/chunks/app.css"), "utf8")).toContain(".x9gone");
  });
});
