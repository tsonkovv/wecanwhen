/** What /cs/t and its like say before their script runs, in the link's language (WCW-211). Server components only. */
import type { BeforeTexts } from "@/components/together/FreeTogether";
import { BRAND } from "./brand";
import { serverTr } from "./i18n/server";
import type { SiteLang } from "./site/t";

export function togetherBefore(lang: SiteLang): BeforeTexts {
  const tr = serverTr(lang);
  return {
    lang,
    title: tr("When are we both free?"),
    lead: tr("Got a link from someone? Tap when you’re usually free and see your overlap."),
    promises: [tr("Answer in 10 seconds"), tr("No account, no app"), tr("Their times stay hidden until you answer")],
    open: tr("Open app"),
    openShort: tr("button, short for Open app|Open"),
    foot: tr("Your week stays inside the link. {brand} stores nothing about it. {privacy}").replace("{brand}", BRAND.name).replace("{privacy}", "").trim(),
    privacy: tr("Privacy"),
  };
}
