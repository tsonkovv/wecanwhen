import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { expect, it } from "vitest";

/** Said the same in every language: names, addresses, a currency, a code's shape. */
const SAME = /^(WeCanWhen( Pro| ·)?|We|Can|When|Pro|Google|Apple|Outlook|Free Together|Kč|support@wecanwhen\.app|wecanwhen\.app\S*|you@example\.com|ABCD-EFGH-JKLM)$/;
/** English on purpose: the website has its own texts, and this one stands in the privacy page. */
const ENGLISH = /components\/landing\/|components\/growth\/AnalyticsConsent/;
const SAID = new Set(["label", "title", "placeholder", "aria-label", "description", "alt"]);

const screens = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => {
  const path = join(dir, f.name);
  return f.isDirectory() ? screens(path) : f.name.endsWith(".tsx") && !ENGLISH.test(path) ? [path] : [];
});

// "All day: Holiday" stood on the Timeline in English for everyone: the other checks only see texts that go through tr().
it("no app screen writes English straight into its page (WCW-226)", () => {
  const bare = ["src/app/app", "src/components"].flatMap(screens).flatMap((file) => {
    const page = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const found: string[] = [];
    const visit = (n: ts.Node) => {
      const said = ts.isJsxText(n) ? n.text : ts.isJsxAttribute(n) && SAID.has(n.name.getText()) && n.initializer && ts.isStringLiteral(n.initializer) ? n.initializer.text : "";
      const words = said.replace(/&\w+;/g, " ").replace(/\s+/g, " ").trim();
      if (/\p{L}{2}/u.test(words) && !SAME.test(words)) found.push(`${file}:${page.getLineAndCharacterOfPosition(n.getStart()).line + 1} ${words}`);
      ts.forEachChild(n, visit);
    };
    visit(page);
    return found;
  });
  expect(bare).toEqual([]);
});
