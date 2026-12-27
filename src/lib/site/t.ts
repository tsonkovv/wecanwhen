/**
 * Website languages (review 2026-12-16, Plamen: "fix those points"): the
 * landing in English at / and in Czech, Polish, Ukrainian and Bulgarian at
 * /cs, /pl, /uk and /bg. English text is the key, like the app's i18n; a
 * missing string shows the English. Client-safe: no language files here.
 */
export const SITE_LANGS = ["en", "cs", "pl", "uk", "bg"] as const;
export type SiteLang = (typeof SITE_LANGS)[number];
export type SiteDict = Record<string, string>;
export type SiteT = (text: string, vars?: Record<string, string | number>) => string;

export const SITE_LANG_INFO: Record<SiteLang, { name: string; tag: string; path: string; og: string }> = {
  en: { name: "English", tag: "en-GB", path: "/", og: "en_GB" },
  cs: { name: "Čeština", tag: "cs-CZ", path: "/cs", og: "cs_CZ" },
  pl: { name: "Polski", tag: "pl-PL", path: "/pl", og: "pl_PL" },
  uk: { name: "Українська", tag: "uk-UA", path: "/uk", og: "uk_UA" },
  bg: { name: "Български", tag: "bg-BG", path: "/bg", og: "bg_BG" },
};

export const isSiteLang = (v: unknown): v is SiteLang => typeof v === "string" && (SITE_LANGS as readonly string[]).includes(v);

export function makeT(dict: SiteDict | undefined): SiteT {
  return (text, vars) => {
    const s = (dict && dict[text]) || text;
    return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s;
  };
}

/** A price as people in that language write it: "€6.99" / "$6.99" in English, "6,99 €" in Czech, "139 Kč". Never broken over two lines. */
export function sitePrice(lang: SiteLang, currency: "EUR" | "CZK" | "USD", amount: number): string {
  if (lang === "en" && currency !== "CZK") return `${currency === "USD" ? "$" : "€"}${Number.isInteger(amount) ? amount : amount.toFixed(2)}`;
  const tag = currency === "CZK" ? "cs-CZ" : SITE_LANG_INFO[lang].tag;
  return new Intl.NumberFormat(tag, { style: "currency", currency, currencyDisplay: "narrowSymbol", minimumFractionDigits: Number.isInteger(amount) ? 0 : 2, maximumFractionDigits: 2 }).format(amount).replace(/\s/g, "\u00a0");
}

/** Marks website text kept in a data list; shown through `t(...)`. Returns it unchanged. */
export const m = (text: string) => text;
