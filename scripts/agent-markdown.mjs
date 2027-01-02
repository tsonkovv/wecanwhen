#!/usr/bin/env node
/**
 * Markdown copies of the public pages for AI agents (WCW-264): every page of the built
 * sitemap.xml, plus About, Contact, Privacy and Terms, as md/<page>.markdown with the same words
 * the page shows. Drawings, buttons and the landing's example cards are left out, and the price
 * cards become one table from md/facts.json. public/.htaccess serves them at <page>.md and to
 * whoever asks for text/markdown. md/index.json lists them. Runs in build:release after the build.
 * Usage: node scripts/agent-markdown.mjs out
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const VOID = new Set(["area", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const RAW = new Set(["script", "style", "title", "textarea"]);
const BLOCK = new Set(["address", "article", "aside", "blockquote", "dd", "details", "div", "dl", "dt", "figcaption", "figure", "footer", "h1", "h2", "h3", "h4", "h5", "h6", "header", "hr", "li", "main", "ol", "p", "pre", "section", "summary", "table", "ul"]);
/** Pictures and controls: nothing in them reads as text. */
const SKIP = new Set(["button", "iframe", "input", "nav", "noscript", "script", "select", "style", "svg", "template", "textarea"]);
/** The app drawn as example cards, the landing's demo, and the price cards' numbers (the table has them, in every currency). */
const SKIP_CLASS = new Set(["ac", "lp-hero-app", "lp-demo", "lp-intro-pic", "lp-plan-tag", "lp-price", "lp-free-line", "lp-plan-acts", "lp-toggle", "lp-founding", "lp-life-link", "lp-ticket-step", "lp-ticket-ends"]);

const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decode = (s) => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) => (hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(Number(dec)) : NAMED[name] ?? all));

/** A small reader for React's own output: always closed tags, quoted attributes, escaped text. */
export function parse(html) {
  const root = { tag: "#root", attrs: {}, children: [] };
  const open = [root];
  const token = /<!--[\s\S]*?-->|<!doctype[^>]*>|<(\/?)([a-z][\w-]*)((?:"[^"]*"|'[^']*'|[^"'>])*)>|[^<]+|</gi;
  for (let m; (m = token.exec(html)); ) {
    const top = open.at(-1);
    if (!m[2]) {
      if (!m[0].startsWith("<!")) top.children.push(decode(m[0]));
      continue;
    }
    const tag = m[2].toLowerCase();
    if (m[1]) {
      const at = open.findLastIndex((n) => n.tag === tag);
      if (at > 0) open.length = at;
      continue;
    }
    const attrs = Object.fromEntries([...m[3].matchAll(/([^\s=/"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'))?/g)].map((a) => [a[1].toLowerCase(), decode(a[2] ?? a[3] ?? "")]));
    const node = { tag, attrs, children: [] };
    top.children.push(node);
    if (RAW.has(tag)) {
      const end = html.toLowerCase().indexOf(`</${tag}`, token.lastIndex);
      node.children.push(decode(html.slice(token.lastIndex, end < 0 ? html.length : end)));
      token.lastIndex = end < 0 ? html.length : html.indexOf(">", end) + 1;
    } else if (!VOID.has(tag) && !m[3].endsWith("/")) open.push(node);
  }
  return root;
}

const find = (node, test) => {
  for (const c of node.children) {
    if (typeof c === "string") continue;
    const hit = test(c) ? c : find(c, test);
    if (hit) return hit;
  }
  return null;
};
const left = (n) => SKIP.has(n.tag) || "hidden" in n.attrs || n.attrs["aria-hidden"] === "true" || (n.attrs.class ?? "").split(/\s+/).some((c) => SKIP_CLASS.has(c));
const escape = (s) => s.replace(/[\\*_[\]<`]/g, "\\$&");
// Word joiners hold an arrow on its line; they mean nothing in text.
const tidy = (s) => s.replace(/[\u2060\u200b\u00ad]/g, "").replace(/[ \t\r\n\u00a0]+/g, " ").replace(/ ([.,;:!?])(?=\s|$)/g, "$1").replace(/ ?\n ?/g, "\n").trim();

function inline(nodes, base) {
  let out = "";
  let before = null;
  for (const n of nodes) {
    if (typeof n === "string") {
      out += escape(n);
      if (n) before = null;
      continue;
    }
    if (left(n)) continue;
    const text = n.tag === "br" ? " " : n.tag === "img" ? (n.attrs.alt ? `![${escape(n.attrs.alt)}](${new URL(n.attrs.src, base)})` : "") : tidy(inline(n.children, base));
    if (!text) {
      if (n.children.some((c) => typeof c === "string" && /\s/.test(c))) out += " ";
      continue;
    }
    // Side by side on the page, often one under the other: "**Name**: what it does".
    if (before) out += /^(b|strong)$/.test(before) && n.tag === "span" && !/[.:!?…]\W*$/.test(out) ? ": " : " ";
    else if (/^(em|small)$/.test(n.tag) && /\S$/.test(out)) out += " ";
    if (n.tag === "a" && n.attrs.href) out += `[${text}](${new URL(n.attrs.href, base)})`;
    else if (n.tag === "b" || n.tag === "strong") out += `**${text}**`;
    else if (n.tag === "em") out += `*${text}*`;
    else if (n.tag === "small") out += `(${text})`;
    else if (n.tag === "code") out += `\`${text}\``;
    else out += text;
    before = n.tag;
  }
  return out;
}

const indent = (text, by) => text.split("\n").map((l, i) => (i && l ? " ".repeat(by) + l : l)).join("\n");
const row = (cells) => `| ${cells.map((c) => String(c).replaceAll("|", "\\|")).join(" | ")} |`;
const table = ([head, ...rows]) => [row(head), row(head.map(() => "---")), ...rows.map(row)].join("\n");

/** One string per paragraph, heading, list or table. */
function blocks(nodes, ctx) {
  const out = [];
  let run = [];
  const flush = () => {
    const text = tidy(inline(run, ctx.base));
    if (text) out.push(text.replace(/^([#>+-]|\d+\.)(?=\s)/, "\\$1"));
    run = [];
  };
  for (const n of nodes) {
    if (typeof n === "string" || !BLOCK.has(n.tag)) {
      run.push(n);
      continue;
    }
    flush();
    if (left(n)) continue;
    const heading = n.tag.match(/^h([1-6])$/);
    if (heading || n.tag === "summary") {
      const text = tidy(inline(n.children, ctx.base));
      if (text) out.push(`${"#".repeat(heading ? Number(heading[1]) : 3)} ${text}`);
    } else if (n.tag === "ul" || n.tag === "ol") {
      const items = n.children.filter((c) => c.tag === "li" && !left(c)).map((li) => blocks(li.children, ctx).join("\n")).filter(Boolean);
      if (items.length) out.push(items.map((t, i) => (n.tag === "ol" ? `${i + 1}. ${indent(t, 3)}` : `- ${indent(t, 2)}`)).join("\n"));
    } else if (n.tag === "table") {
      const rows = [];
      (function walk(x) {
        for (const c of x.children) if (c.tag === "tr") rows.push(c.children.filter((d) => d.tag === "td" || d.tag === "th").map((d) => tidy(inline(d.children, ctx.base)))); else if (c.tag) walk(c);
      })(n);
      if (rows.length) out.push(table(rows));
    } else if (n.tag === "dt") out.push(`**${tidy(inline(n.children, ctx.base))}**`);
    else if (n.tag === "hr") out.push("---");
    else {
      const inner = blocks(n.children, ctx);
      // The price cards: the table right under the section's own heading, then what each plan holds.
      if (n.attrs.id === "pricing") inner.splice(1, 0, ...priceBlocks(ctx.facts, ctx.language));
      if (n.tag === "blockquote") out.push(inner.join("\n\n").replace(/^/gm, "> "));
      else out.push(...inner);
    }
  }
  flush();
  return out;
}

const group = (n) => n.toLocaleString("en-US");

export function priceBlocks({ plans: { free, pro, founding, prices, currencyRule } }, language = "en") {
  const currencies = Object.keys(prices);
  // No comma for thousands: in Czech, Polish, Ukrainian and Bulgarian it is the decimal sign.
  const line = (name, key) => [name, ...currencies.map((c) => String(prices[c][key]))];
  return [
    ...(language === "en" ? [] : ["Prices and limits, in English:"]),
    table([
      ["Plan", ...currencies],
      line("Free", "free"),
      line("Pro, monthly", "proMonthly"),
      line("Pro, yearly, founding price", "proYearlyFounding"),
      line("Pro, yearly, for groups that start later", "proYearly"),
      line(`Founding lifetime, paid once, first ${group(founding.lifetimeFirstPlaces)} groups`, "lifetimeFoundingFirst"),
      line("Founding lifetime, paid once, groups after that", "lifetimeFounding"),
    ]),
    [
      `- Free: ${free.sharedSpaces} shared spaces, one for up to ${free.peopleInBigSpace} people and one for ${free.peopleInSmallSpace}.`,
      `- Pro: the price is per ${pro.per}. Up to ${pro.people} people.`,
      `- Founding yearly price: for the first ${group(founding.yearlyForFirstGroups)} groups that start by ${founding.until}. It stays the same ${founding.yearlyPriceStays}.`,
      `- Founding lifetime (the page calls it Founding patron): ${group(founding.lifetimePlaces)} places in all, until ${founding.until}.`,
      `- Currency: ${currencyRule}.`,
    ].join("\n"),
  ];
}

/** /t is a tool, not a text: what it does (as /privacy and the questions on the site say it), instead of its week of buttons. */
function togetherBlocks(facts) {
  return [
    "## How it works",
    [
      "1. Tap the times you are free and make a link. No account and no app.",
      "2. Send the link. Whoever opens it taps their own free times. Your times stay hidden from them until they answer.",
      "3. When they answer, they send it back to you with your overlap in it.",
    ].join("\n"),
    "## What is in the link",
    "Names, free times, ideas and votes are written into the part of the link after the #, which browsers never send to a server. WeCanWhen does not receive or store them. Anyone who has the link can read what is in it.",
    "## Questions",
    ...facts.help.filter((h) => h.topic === "link").flatMap((h) => [`### ${escape(h.q)}`, escape(h.a)]),
  ];
}

/** One exported page -> its Markdown and its line in md/index.json. */
export function toMarkdown(html, path, facts) {
  const origin = new URL(facts.url).origin;
  const url = origin + path;
  const doc = parse(html);
  const main = find(doc, (n) => n.tag === "main");
  const title = find(doc, (n) => n.tag === "title")?.children.join("").trim();
  const description = find(doc, (n) => n.tag === "meta" && n.attrs.name === "description")?.attrs.content ?? "";
  // <html lang> is "en" in the file for every language (a script sets it), so the address decides.
  const language = facts.languages.find((l) => l.code !== "en" && `${path}/`.startsWith(`${new URL(l.url).pathname}/`))?.code ?? "en";
  const body = main ? blocks(main.children, { base: url, facts, language }) : [];
  if (!title || !body.some((b) => b.startsWith("# "))) throw new Error(`${path}: no title or no <h1> in <main>, so no Markdown copy`);
  if (path === "/t") body.push(...togetherBlocks(facts));
  const head = Object.entries({ title, description, url, language }).map(([k, v]) => `${k}: ${JSON.stringify(v)}`);
  return {
    markdown: `---\n${head.join("\n")}\n---\n\n${body.join("\n\n")}\n`,
    entry: { path, url, md: `${origin}${path === "/" ? "/index" : path}.md`, title, description, language },
  };
}

export function writeMarkdown(dir) {
  const facts = JSON.parse(readFileSync(join(dir, "md/facts.json"), "utf8"));
  const fileOf = (path, ext) => `${path === "/" ? "index" : path.slice(1)}${ext}`;
  const listed = [...readFileSync(join(dir, "sitemap.xml"), "utf8").matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  const also = [...facts.languages.flatMap((l) => ["about", "contact"].map((p) => new URL(l.url).pathname.replace(/\/$/, "") + `/${p}`)), "/privacy", "/terms"];
  const paths = [...new Set([...listed, ...also.filter((p) => existsSync(join(dir, fileOf(p, ".html"))))])];
  const index = paths.map((path) => {
    const { markdown, entry } = toMarkdown(readFileSync(join(dir, fileOf(path, ".html")), "utf8"), path, facts);
    const file = join(dir, "md", fileOf(path, ".markdown"));
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, markdown);
    return entry;
  });
  writeFileSync(join(dir, "md/index.json"), JSON.stringify(index, null, 1) + "\n");
  return index;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dir = process.argv[2] ?? "out";
  console.log(`✓ ${writeMarkdown(dir).length} pages as Markdown in ${dir}/md`);
}
