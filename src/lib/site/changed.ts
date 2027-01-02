import { execFileSync } from "node:child_process";
import { INFO_PAGES, infoPath } from "./infoPages";
import { SITE_LANG_INFO, SITE_LANGS, type SiteLang } from "./t";

/**
 * When a page's words last changed, for <lastmod> in the sitemap (WCW-264): the date of the newest commit
 * that touched the files its words are in. Node only, while the site is built. No date is better than a
 * wrong one, so without git, in a shallow clone, or with a file not committed yet, a page gets none.
 */
const landing = (file: string) => `src/components/landing/${file}`;
const messages = (lang: SiteLang) => (lang === "en" ? [] : [`src/lib/site/messages/${lang}.json`]);

const LANDING = [...["Landing.tsx", "StoryFlow.tsx", "LandingDemo.tsx", "PricingPlans.tsx", "LifetimeTicket.tsx"].map(landing), "src/lib/domain/priceLadder.ts"];

/** Pages whose words are not in their route file. Every other page is dated by its route file. */
export const PAGE_SOURCES: Record<string, readonly string[]> = {
  ...Object.fromEntries(SITE_LANGS.map((l) => [SITE_LANG_INFO[l].path, [...LANDING, ...messages(l)]])),
  ...Object.fromEntries(SITE_LANGS.flatMap((l) => INFO_PAGES.map((p) => [infoPath(l, p), [landing(p === "about" ? "AboutPage.tsx" : "ContactPage.tsx"), ...messages(l)]]))),
  "/shifts": ["src/app/shifts/page.tsx", "src/lib/domain/rotation.ts"],
  "/t": ["src/components/together/FreeTogether.tsx", "src/app/t/page.tsx"],
};

/** The route file of an address among `files`, also through folders like [lang]; a folder with the very name wins. */
export function routeFile(path: string, files: readonly string[]): string | undefined {
  const parts = path.split("/").filter(Boolean);
  const holes = (f: string) => f.split("[").length;
  return files
    .filter((f) => {
      const dirs = f.split("/").slice(2, -1).filter((d) => !d.startsWith("("));
      return /\/page\.\w+$/.test(f) && dirs.length === parts.length && dirs.every((d, i) => d === parts[i] || /^\[\w+\]$/.test(d));
    })
    .sort((a, b) => holes(a) - holes(b))[0];
}

export function lastChanged(path: string, cwd = process.cwd()): string | undefined {
  const git = (...args: string[]) => execFileSync("git", ["--literal-pathspecs", ...args], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  try {
    if (git("rev-parse", "--is-shallow-repository") !== "false") return undefined;
    const files = PAGE_SOURCES[path] ?? [routeFile(path, git("ls-files", "--cached", "--others", "--exclude-standard", "--", "src/app").split("\n"))!];
    git("ls-files", "--error-unmatch", "--", ...files); // throws for a file git doesn't know
    if (git("status", "--porcelain", "--", ...files)) return undefined;
    return git("log", "-1", "--format=%cI", "--", ...files) || undefined;
  } catch {
    return undefined;
  }
}
