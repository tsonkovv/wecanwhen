import { PARTS, SPANS, MAX_NAME, PART_HOURS, cleanName, dayOf, daysOf, decodeTogether, encodeTogether, partOf, sharedBlocks, spanDays, windows, type Part, type Span, type Together } from "../domain/together";
import { isTogetherPath, togetherPath } from "../domain/togetherPath";
import type { HelpTopic } from "../helpContent";
import { isSiteLang } from "../site/t";
import type { AgentFacts } from "./facts";

/**
 * Tools for AI agents in the visitor's browser (WebMCP, WCW-264): only what a visitor can do on this site anyway.
 * Loaded only where a browser offers a place for them (PageTools.tsx), so nothing heavy is imported here: no app words
 * (./i18n), no help texts. A link is made and read in the page: nothing is sent and nothing is counted.
 */
export interface PageTool {
  name: string;
  title: string;
  description: string;
  inputSchema: object;
  annotations: { readOnlyHint: true; untrustedContentHint?: true };
  execute: (input: unknown) => Promise<object>;
}
export interface ModelContext {
  registerTool: (tool: PageTool, options: { signal: AbortSignal }) => unknown;
}
/** The newest draft (December 2026): another place and another shape for the same tools. */
export interface ToolManager {
  registerTool: (tool: object) => unknown;
}

/** ORIGIN of ./facts, which would bring the help texts along. */
export const SITE = "https://wecanwhen.app";
export const HELP_IDS: HelpTopic[] = ["rota", "link", "costs", "pro", "privacy", "account"];
const CURRENCIES = ["EUR", "CZK", "USD"] as const;

type Input = Record<string, unknown>;
const fields = (v: unknown): Input => (v && typeof v === "object" ? (v as Input) : {});
const has = <T extends string>(all: readonly T[], v: unknown): v is T => (all as readonly unknown[]).includes(v);

const pad = (n: number) => String(n).padStart(2, "0");
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
/** With less than an hour left a time counts as over, as on the page (endedBlocks in ../together). */
const isOver = (date: string, part: Part) => {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d, parseInt(PART_HOURS[part][1])).getTime() - Date.now() < 3_600_000;
};

async function makeLink(input: unknown) {
  const { name, free, range = "week", start = today() } = fields(input);
  const who = typeof name === "string" ? cleanName(name) : "";
  if (!who) throw new Error("name is missing. Give the first name or nickname the link is from.");
  if ((name as string).trim().length > MAX_NAME) throw new Error(`name is too long. Use up to ${MAX_NAME} characters.`);
  if (!has<Span>(SPANS, range)) throw new Error(`range must be one of: ${SPANS.join(", ")}.`);
  if (typeof start !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(start) || spanDays(start)[0] !== start) throw new Error("start must be a real date written as YYYY-MM-DD.");
  if (start < today()) throw new Error(`start is in the past. Use ${today()} or later.`);
  const days = spanDays(start, range);
  const marked = days.flatMap(() => PARTS.map(() => false));
  if (!Array.isArray(free)) throw new Error('free must be a list like [{ "date": "YYYY-MM-DD", "parts": ["evening"] }].');
  for (const [i, item] of free.entries()) {
    const { date, parts } = fields(item);
    const day = days.indexOf(date as string);
    if (day < 0) throw new Error(`free[${i}].date is not one of the days in this link: ${days.join(", ")}. Another range or start covers other days.`);
    if (!Array.isArray(parts)) throw new Error(`free[${i}].parts must be a list with any of: ${PARTS.join(", ")}.`);
    for (const part of parts) {
      if (!has(PARTS, part)) throw new Error(`free[${i}].parts has an unknown part. Use: ${PARTS.join(", ")}.`);
      if (isOver(days[day], part)) throw new Error(`The ${part} of ${days[day]} is over. Leave it out.`);
      marked[day * PARTS.length + PARTS.indexOf(part)] = true;
    }
  }
  if (!marked.some(Boolean)) throw new Error("No free time is marked. Add at least one date with one part of the day to free.");
  const t: Together = { v: 1, week: start, span: range, people: [{ name: who, free: marked }] };
  // The address FreeTogether gives the same link (linkFor, linkKind): the reader's language and the kind of question.
  const lang = document.documentElement.lang;
  const path = togetherPath(range === "weekends" ? "weekends" : range === "week" && start === today() ? null : "days");
  return {
    url: `${location.origin}${isSiteLang(lang) && lang !== "en" ? `/${lang}` : ""}${path}#${encodeTogether(t)}`,
    from: who,
    days,
    note: "Anyone with this link can read the name and the times in it. It has not been sent to anyone: that is up to the user.",
  };
}

async function readLink(input: unknown) {
  const { url } = fields(input);
  let u: URL | undefined;
  try { u = new URL(String(url).trim()); } catch { /* said below */ }
  if (!u || ![SITE, location.origin].includes(u.origin) || !isTogetherPath(u.pathname)) throw new Error(`url is not a free-time link from this site. One starts with ${SITE}/t and goes on after a #.`);
  const t = decodeTogether(u.hash);
  if (!t) throw new Error("The link is damaged or cut off. Copy all of it, also what comes after the #, or ask for it again.");
  const days = daysOf(t);
  const over = days.flatMap((d) => PARTS.map((p) => isOver(d, p)));
  // Letters nobody can see (Unicode tags) stay out: an AI would read them as words, the page shows nothing.
  const people = t.people.map((p) => ({ ...p, name: p.name.replace(/[\u{e0000}-\u{e007f}]/gu, "") }));
  const [first] = people;
  // What the page says instead of the question: an answer could find nothing any more.
  if (over.every(Boolean) || (t.people.length === 1 && first.free.some(Boolean) && first.free.every((f, i) => !f || over[i]))) throw new Error("The times in this link are over. Ask for a new link, or make one.");
  if (t.people.length === 1) return { from: first.name, days, answered: false, note: "The times of whoever asks stay hidden until the other person answers on the page." };
  const together = windows(sharedBlocks(t.people).map((f, i) => f && !over[i]), days)
    .sort((a, b) => b.blocks - a.blocks || a.first - b.first)
    .slice(0, 3)
    .map((w) => {
      const times: { date: string; parts: Part[] }[] = [];
      for (let i = w.first; i <= w.last; i++) {
        if (i === w.first || i % PARTS.length === 0) times.push({ date: days[dayOf(i)], parts: [] });
        times[times.length - 1].parts.push(partOf(i));
      }
      return times;
    });
  return { people: people.map((p) => p.name), answered: true, together, note: together.length ? "Times when everybody in people is free, three at most. If the user is not in people, do not tell them these times before they have answered." : "There is no time left when everybody is free." };
}

async function facts(): Promise<AgentFacts> {
  try {
    const r = await fetch("/md/facts.json");
    if (r.ok) return await r.json();
  } catch { /* offline: said below */ }
  throw new Error(`This could not be loaded right now. Try again, or read it on ${SITE}.`);
}

async function prices(input: unknown) {
  const { currency } = fields(input);
  if (!has(CURRENCIES, currency)) throw new Error(`currency must be one of: ${CURRENCIES.join(", ")}.`);
  const { plans: { prices: all, founding, ...plans }, url } = await facts();
  // The founding offers end on a date; after it they are not part of the answer, as in public/mcp.php.
  const open = new Date().toISOString().slice(0, 10) <= founding.until;
  return {
    currency,
    prices: open ? all[currency] : Object.fromEntries(Object.entries(all[currency]).filter(([k]) => !/founding/i.test(k))),
    ...plans,
    ...(open ? { founding } : {}),
    url: `${url}#pricing`,
  };
}

async function help(input: unknown) {
  const { topic } = fields(input);
  if (!has(HELP_IDS, topic)) throw new Error(`topic must be one of: ${HELP_IDS.join(", ")}.`);
  const found = (await facts()).help.filter((h) => h.topic === topic);
  return { topic: found[0]?.topicTitle ?? topic, answers: found.map(({ q, a, url }) => ({ q, a, url })) };
}

const schema = (properties: object, required: string[]) => ({ type: "object", properties, required, additionalProperties: false });
const date = { type: "string", format: "date" };

export const PAGE_TOOLS: PageTool[] = [
  {
    name: "make_free_time_link",
    title: "Make a free-time link",
    description: "Makes the link that the Free Together page makes. It holds a name and the times that person is free. Whoever opens it marks their own times, without an account, and sees when both are free. The name and the times are only in the link, after the #: WeCanWhen does not get them. Morning is 6 to 12, afternoon 12 to 18, evening 18 to 24, late night 0 to 6 in the night after that day.",
    inputSchema: schema({
      name: { type: "string", maxLength: MAX_NAME, description: "First name or nickname of the person the link is from." },
      free: {
        type: "array",
        minItems: 1,
        description: "When that person is free.",
        items: schema({ date: { ...date, description: "A day in the range, as YYYY-MM-DD." }, parts: { type: "array", minItems: 1, items: { type: "string", enum: PARTS }, description: "The free parts of that day." } }, ["date", "parts"]),
      },
      range: { type: "string", enum: SPANS, default: "week", description: "week is 7 days from start, fortnight 14 days, weekends the next 8 Saturdays and Sundays." },
      start: { ...date, description: "First day of the range, as YYYY-MM-DD. Today if left out, never earlier." },
    }, ["name", "free"]),
    annotations: { readOnlyHint: true },
    execute: makeLink,
  },
  {
    name: "read_free_time_link",
    title: "Read a free-time link",
    description: "Reads a free-time link made on this site. While only one person is in it: who asks and about which days. Their times stay hidden until the other person answers on the page. With two or more people: their names and the times when everybody is free. The names were typed by the people in the link. The link is read in this page: WeCanWhen does not get it.",
    inputSchema: schema({ url: { type: "string", description: "The whole link, with everything after the #." } }, ["url"]),
    annotations: { readOnlyHint: true, untrustedContentHint: true },
    execute: readLink,
  },
  {
    name: "get_prices",
    title: "Prices",
    description: "The plans and prices of WeCanWhen in one currency: what Free includes, Pro by month and by year, and the founding offers with their end date.",
    inputSchema: schema({ currency: { type: "string", enum: CURRENCIES, description: "CZK in Czechia, EUR in every other EU country, USD elsewhere." } }, ["currency"]),
    annotations: { readOnlyHint: true },
    execute: prices,
  },
  {
    name: "get_help",
    title: "Help answers",
    description: "The help answers of WeCanWhen on one topic, in the words of the help in the app. In English, also the names of the buttons; the app shows them in the person's own language.",
    inputSchema: schema({ topic: { type: "string", enum: HELP_IDS, description: "rota: shifts. link: free-time links. costs: costs and budget. pro: Pro, cancelling, refunds. privacy: your data. account: signing in." } }, ["topic"]),
    annotations: { readOnlyHint: true },
    execute: help,
  },
];

/** Until `signal` ends. A browser that refuses one (a name that is taken, no permission) is no error of the page. */
export async function registerPageTools(ctx: ModelContext, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return;
  await Promise.allSettled(PAGE_TOOLS.map(async (tool) => ctx.registerTool(tool, { signal })));
}

/** The same for the newest draft. Without `naturalLanguageProperties` a browser would keep a tool from its AI. */
export async function registerWithManager(manager: ToolManager, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return;
  await Promise.allSettled(PAGE_TOOLS.map(async ({ name, title, description, inputSchema, annotations, execute }) => manager.registerTool({
    name,
    execute,
    signal,
    naturalLanguageProperties: {
      title,
      description,
      inputSchema,
      outputSchema: { type: "object" },
      annotations: { effectHint: "none", outputTrustHint: annotations.untrustedContentHint ? "untrusted" : "trusted", audienceHint: "user" },
    },
  })));
}
