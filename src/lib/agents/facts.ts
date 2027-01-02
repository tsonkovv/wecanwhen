import { BRAND } from "../brand";
import { parseCloudConfig } from "../cloud/config";
import { OFFER } from "../domain/offer";
import { TRIAL_DAYS } from "../domain/proExperiment";
import { LADDER_PRICES, LIFETIME_EARLY_PRICES, type LadderCurrency } from "../domain/priceLadder";
import { HELP, HELP_TOPICS } from "../helpContent";
import { CALENDAR_IMPORT } from "../calendarImportFlag";
import { INTENT_LINKS } from "../intentPages";
import { SITE_LANG_INFO, SITE_LANGS } from "../site/t";

/**
 * The public facts AI agents ask for (WCW-264), from the same sources the website and the app read:
 * nothing is written here that a visitor can't read on the site. Built into /md/facts.json; llms.txt,
 * the page tools (WebMCP), the MCP server (public/mcp.php) and the Markdown pages all answer from it.
 */
export const ORIGIN = "https://wecanwhen.app";

/** Profiles that are ours for sure. Instagram: read from the account itself on 2027-01-02. Add one only after checking it. */
export const PROFILES = ["https://www.instagram.com/wecanwhen.app/"] as const;

const fill = (text: string) => text.replaceAll("{pro}", String(OFFER.pro.people)).replaceAll("{mail}", BRAND.contactEmail);

const prices = (c: LadderCurrency) => ({
  free: 0,
  proMonthly: LADDER_PRICES[c].monthly,
  proYearly: LADDER_PRICES[c].annual,
  proYearlyFounding: LADDER_PRICES[c].foundingAnnual,
  lifetimeFoundingFirst: LIFETIME_EARLY_PRICES[c],
  lifetimeFounding: LADDER_PRICES[c].foundingLifetime,
});

/** Whether Pro can be bought, as billingEnv() says it (that one lives with the app's hooks; facts.test.ts keeps them equal). */
const onSale = () => process.env.NEXT_PUBLIC_BILLING_ENABLED === "true"
  && !!parseCloudConfig(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);

export function agentFacts() {
  return {
    name: BRAND.name,
    url: `${ORIGIN}/`,
    summary: BRAND.description,
    contact: BRAND.contactEmail,
    profiles: [...PROFILES],
    accounts: "Answering a free-time link needs no account. Joining a shared space needs a free account: a name, an email and a one-time code, no password.",
    languages: SITE_LANGS.map((l) => ({ code: l, name: SITE_LANG_INFO[l].name, url: ORIGIN + SITE_LANG_INFO[l].path })),
    plans: {
      free: { sharedSpaces: OFFER.free.spaces, peopleInBigSpace: OFFER.free.bigSpace, peopleInSmallSpace: OFFER.free.smallSpace },
      pro: { per: "shared space, paid by one person; everyone in the space gets it", people: OFFER.pro.people, canBeBoughtNow: onSale(), trial: { days: TRIAL_DAYS, cardNeeded: false } },
      founding: { yearlyForFirstGroups: OFFER.founding.annualCap, yearlyPriceStays: "for as long as the subscription runs without a break", lifetimePlaces: OFFER.founding.lifetimeCap, lifetimeFirstPlaces: OFFER.founding.lifetimeEarlyCap, until: OFFER.founding.ends },
      /** Which currency somebody pays in (WCW-D97). */
      currencyRule: "CZK in Czechia, EUR in every other EU country, USD elsewhere",
      prices: { EUR: prices("EUR"), CZK: prices("CZK"), USD: prices("USD") },
    },
    uses: INTENT_LINKS.map((l) => ({ name: l.label, url: ORIGIN + l.href })),
    help: HELP.filter((h) => h.when !== "calendarImport" || CALENDAR_IMPORT).map((h) => ({
      id: h.id,
      topic: h.topic,
      topicTitle: HELP_TOPICS.find((x) => x.id === h.topic)!.title,
      q: h.q,
      a: fill(h.a),
      ...(h.link ? { url: ORIGIN + h.link.href } : {}),
    })),
  };
}
export type AgentFacts = ReturnType<typeof agentFacts>;
