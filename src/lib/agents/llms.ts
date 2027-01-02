import { BRAND } from "../brand";
import { infoPath, mdPath } from "../site/infoPages";
import { SITE_LANG_INFO, type SiteLang } from "../site/t";
import { agentFacts, ORIGIN, type AgentFacts } from "./facts";

/**
 * /llms.txt (WCW-264): the website in one plain file for AI agents, in the llmstxt.org shape: name,
 * summary, a few facts, then lists of links. Every number and answer comes from agentFacts().
 * Plain ASCII: the host sends .txt without a character set, so a curly quote could arrive broken.
 */
const ASCII: [RegExp, string][] = [[/[\u2018\u2019]/g, "'"], [/[\u201c\u201d\u201e]/g, '"'], [/[\u2010-\u2014]/g, "-"], [/\u2026/g, "..."], [/\u00a0/g, " "], [/\u20ac ?/g, "EUR "]];
const ascii = (text: string) => ASCII.reduce((t, [from, to]) => t.replace(from, to), text);
const group = (n: number) => n.toLocaleString("en-US");
const link = (name: string, url: string, what?: string) => `- [${name}](${url})${what ? `: ${what}` : ""}`;
const english = new Intl.DisplayNames(["en"], { type: "language" });

export function llmsTxt(f: AgentFacts = agentFacts()): string {
  const { free, pro, founding, prices, currencyRule } = f.plans;
  const eur = (n: number) => `EUR ${group(n)}`;
  const names = f.languages.map((l) => english.of(l.code)!);
  const languages = `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  const section = (title: string, lines: string[]) => `## ${title}\n\n${lines.join("\n")}`;
  return ascii([
    `# ${f.name}`,
    `> ${f.summary}`,
    [
      `${f.name} runs in the browser and can be added to the home screen. There is no app store download.`,
      `The Free plan costs nothing: ${free.sharedSpaces} shared spaces, one for up to ${free.peopleInBigSpace} people and one for ${free.peopleInSmallSpace}.`,
      `Pro is priced per ${pro.per}, up to ${pro.people} people. It is ${eur(prices.EUR.proMonthly)} a month or ${eur(prices.EUR.proYearly)} a year. The founding price is ${eur(prices.EUR.proYearlyFounding)} a year for the first ${group(founding.yearlyForFirstGroups)} groups that start by ${founding.until}; it stays the same ${founding.yearlyPriceStays}.`,
      `Any shared space can try Pro free for ${pro.trial.days} days, with no card and nothing to cancel.`,
      `Currency: ${currencyRule}; every price is in facts.json below.${pro.canBeBoughtNow ? "" : " Buying Pro opens soon."}`,
      "In a shared space, members see each other's free and busy times and the plans, lists and costs in it. A free-time link shows the names, free times, ideas and votes in it to anyone who has it.",
      f.accounts,
      "With an account, spaces are stored in the EU (Frankfurt, Germany); without one, the planner keeps what you add on your device. No ads, and data is never sold.",
      `The website and the app are in ${languages}. The terms, the privacy policy, the pages about one use and the help answers below are in English only; in the app, the help and the names of the buttons are in the person's own language.`,
    ].join("\n"),
    section("Use it", [
      link("Free Together", `${ORIGIN}/t`, "mark when you are free and send one link. The others answer in their browser, with no app and no account, and send the answer back. Names and times are in the part of the link after the #, which browsers never send to a server."),
      link("The planner", `${ORIGIN}/app`, "shared calendar, find time, polls, lists, to-dos and cost splitting. It is an interactive app and needs JavaScript."),
    ]),
    section("Pages", [
      link("Home", ORIGIN + mdPath("/"), "what it does, prices and questions"),
      ...f.uses.map((u) => link(u.name, mdPath(u.url))),
      link("About", ORIGIN + mdPath(infoPath("en", "about"))),
      link("Contact", ORIGIN + mdPath(infoPath("en", "contact"))),
    ]),
    section("Languages", f.languages.map((l) => link(english.of(l.code)!, ORIGIN + mdPath(SITE_LANG_INFO[l.code as SiteLang].path)))),
    section("Help answers", f.help.map((h) => link(h.q, h.url ?? `${ORIGIN}/app/help`, h.a))),
    section("Machine-readable", [
      link("Facts", `${ORIGIN}/md/facts.json`, "plans, prices in every currency, languages and help answers, as JSON"),
      link("Sitemap", `${ORIGIN}/sitemap.xml`, "every page in it has a Markdown copy: the same address with .md at the end (/index.md for the home page)"),
      link("MCP server", `${ORIGIN}/mcp`, "the same facts and pages as tools, read only, no sign-in (Streamable HTTP, POST)"),
      link("MCP server card", `${ORIGIN}/.well-known/mcp/server-card.json`),
    ]),
    section("Policies", [link("Privacy policy", `${ORIGIN}/privacy`), link("Terms of use", `${ORIGIN}/terms`)]),
    section("Contact", [link(f.contact, `mailto:${f.contact}`, "questions, problems, refunds and privacy requests"), ...f.profiles.map((p) => link(`${BRAND.name} on ${new URL(p).hostname.replace(/^www\.|\.com$/g, "").replace(/^./, (c) => c.toUpperCase())}`, p))]),
  ].join("\n\n")) + "\n";
}
