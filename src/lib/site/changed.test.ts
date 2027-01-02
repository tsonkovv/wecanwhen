import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { lastChanged, PAGE_SOURCES, routeFile } from "./changed";

const repo = mkdtempSync(join(tmpdir(), "wcw-changed-"));
const shallow = mkdtempSync(join(tmpdir(), "wcw-shallow-"));
const git = (args: string[], date = "2026-12-01T10:00:00+01:00") =>
  execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", "-c", "commit.gpgsign=false", ...args], { cwd: repo, stdio: "ignore", env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } });
const write = (file: string, text: string) => { mkdirSync(dirname(join(repo, file)), { recursive: true }); writeFileSync(join(repo, file), text); };
const commit = (date: string) => { git(["add", "-A"]); git(["commit", "--no-verify", "-m", "x"], date); };

describe("when a page last changed (WCW-264)", () => {
  beforeAll(() => {
    git(["init", "-q"]);
    write("src/app/couples-planner/page.tsx", "one");
    write("src/app/[lang]/guides/[slug]/page.tsx", "one");
    for (const f of PAGE_SOURCES["/cs"]) write(f, "one");
    commit("2026-12-01T10:00:00+01:00");
    write("src/lib/site/messages/cs.json", "two");
    commit("2026-12-02T10:00:00+01:00");
    write("README.md", "nothing a visitor reads");
    commit("2026-12-03T10:00:00+01:00");
  });
  afterAll(() => { for (const d of [repo, shallow]) rmSync(d, { recursive: true, force: true }); });

  it("is the newest commit that touched the page's own words", () => {
    expect(lastChanged("/", repo)).toBe("2026-12-01T10:00:00+01:00");
    expect(lastChanged("/cs", repo)).toBe("2026-12-02T10:00:00+01:00");
  });
  it("falls back to the route file, also in folders like [lang]", () => {
    expect(lastChanged("/couples-planner", repo)).toBe("2026-12-01T10:00:00+01:00");
    expect(lastChanged("/cs/guides/nights", repo)).toBe("2026-12-01T10:00:00+01:00");
    expect(routeFile("/", ["src/app/[lang]/page.tsx", "src/app/page.tsx"])).toBe("src/app/page.tsx");
    expect(routeFile("/new", ["src/app/[lang]/page.tsx", "src/app/new/page.tsx"])).toBe("src/app/new/page.tsx");
  });
  it("gives no date rather than a wrong one", () => {
    expect(lastChanged("/nowhere/at/all/here", repo)).toBeUndefined();
    expect(lastChanged("/about", repo)).toBeUndefined();
    write("src/app/new/page.tsx", "not committed");
    expect(lastChanged("/new", repo)).toBeUndefined();
    write("src/app/couples-planner/page.tsx", "changed, not committed");
    expect(lastChanged("/couples-planner", repo)).toBeUndefined();
    execFileSync("git", ["clone", "-q", "--depth", "1", `file://${repo}`, shallow], { stdio: "ignore" });
    expect(lastChanged("/cs", shallow)).toBeUndefined();
  });
  it("every file named for a page exists", () => {
    expect([...new Set(Object.values(PAGE_SOURCES).flat())].filter((f) => !existsSync(f))).toEqual([]);
  });
});
