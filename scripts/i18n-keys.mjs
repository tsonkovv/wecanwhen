// App text keys (WCW-099): finds every tr("…"), trNode("…"), msg("…"), trc("context", "…") and
// trn(n, "one", "other") in src/, so a language file can be checked against them.
// `node scripts/i18n-keys.mjs` prints coverage; `--missing cs` lists what cs lacks.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const STR = String.raw`"((?:[^"\\]|\\.)*)"`;
const SINGLE = new RegExp(String.raw`\b(?:tr|trNode|msg)\(\s*` + STR, "g");
const CONTEXT = new RegExp(String.raw`\btrc\(\s*` + STR + String.raw`,\s*` + STR, "g");
const PLURAL = new RegExp(String.raw`\btrn\(\s*[^,()]+(?:\([^()]*\))?[^,()]*,\s*` + STR + String.raw`,\s*` + STR, "g");
// A key built at runtime can't be found or translated: tr(`…${x}`) or tr(variable) with a template.
const TEMPLATE = /\b(?:tr|trNode|msg)\(\s*`[^`]*\$\{/g;

const unescape = (s) => JSON.parse(`"${s}"`);

function files(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return f === "messages" || f === "i18n" ? [] : files(p);
    return /\.(tsx?|mjs)$/.test(f) && !/\.test\./.test(f) ? [p] : [];
  });
}

/** { singles: Map<key, file>, plurals: Map<otherKey, {one, file}>, templates: string[] } */
export function collectKeys(srcDir = join(root, "src")) {
  const singles = new Map();
  const plurals = new Map();
  const templates = [];
  for (const f of files(srcDir)) {
    const text = readFileSync(f, "utf8");
    const rel = relative(root, f);
    for (const m of text.matchAll(SINGLE)) if (!singles.has(unescape(m[1]))) singles.set(unescape(m[1]), rel);
    for (const m of text.matchAll(CONTEXT)) { const k = `${unescape(m[1])}|${unescape(m[2])}`; if (!singles.has(k)) singles.set(k, rel); }
    for (const m of text.matchAll(PLURAL)) plurals.set(unescape(m[2]), { one: unescape(m[1]), file: rel });
    for (const m of text.matchAll(TEMPLATE)) templates.push(`${rel}: ${m[0]}`);
  }
  return { singles, plurals, templates };
}

/** Placeholders in a string: "{n} of {total}" → ["n", "total"], sorted. */
export const holes = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

/** Plural categories a language uses for whole numbers (what counts of things can hit). */
export function integerCategories(lang) {
  const r = new Intl.PluralRules(lang);
  return [...new Set(Array.from({ length: 200 }, (_, i) => r.select(i)))].sort();
}

export function report(messages, keys) {
  const missing = [];
  for (const k of keys.singles.keys()) if (typeof messages[k] !== "string" || !messages[k]) missing.push(k);
  for (const k of keys.plurals.keys()) if (!messages[k] || typeof messages[k] !== "object") missing.push(k);
  const known = new Set([...keys.singles.keys(), ...keys.plurals.keys()]);
  const unused = Object.keys(messages).filter((k) => !known.has(k));
  return { missing, unused, total: known.size };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const keys = collectKeys();
  const want = process.argv[process.argv.indexOf("--missing") + 1];
  for (const lang of ["cs", "pl", "uk", "bg"]) {
    const { default: messages } = await import(join(root, "src/lib/i18n/messages", `${lang}.json`), { with: { type: "json" } });
    const r = report(messages, keys);
    console.log(`${lang}: ${r.total - r.missing.length}/${r.total} translated, ${r.unused.length} unused`);
    if (process.argv.includes("--missing") && want === lang) for (const k of r.missing) console.log(`  ${JSON.stringify(k)}  (${keys.singles.get(k) ?? keys.plurals.get(k)?.file})`);
  }
  if (keys.templates.length) console.log(`runtime-built keys (not translatable):\n  ${keys.templates.join("\n  ")}`);
}
