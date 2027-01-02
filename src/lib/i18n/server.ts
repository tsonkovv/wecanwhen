/**
 * App texts at build time, for prerendered pages and link previews in one language (WCW-211).
 * Server components only: importing this in client code would bundle every language.
 */
import cs from "./messages/cs.json";
import pl from "./messages/pl.json";
import uk from "./messages/uk.json";
import bg from "./messages/bg.json";
import type { Lang, Messages } from "./index";

const DICTS: Record<Exclude<Lang, "en">, Messages> = { cs, pl, uk, bg };

export function serverTr(lang: Lang): (text: string) => string {
  return (text) => {
    const hit = lang === "en" ? undefined : DICTS[lang][text];
    return typeof hit === "string" && hit ? hit : text;
  };
}
