/**
 * Link previews of the pages people send each other, in the sender's language (WCW-211).
 * Messengers read only the HTML, never the #fragment or our script, so each language needs its own
 * address: /t and /vote in English, /cs/t, /cs/vote and so on for the rest. An invite to a space is
 * /app/join and /app/join/cs (WCW-257); it says nothing about who or which space, those stay in the fragment.
 */
import type { Metadata } from "next";
import { BRAND } from "./brand";
import { serverTr } from "./i18n/server";
import { SITE_LANG_INFO, type SiteLang } from "./site/t";
import { togetherPath, type LinkKind } from "./domain/togetherPath";

export type OgPicture = "landing" | "together" | "invite" | "vote" | `together-${LinkKind}`;
export const ogImage = (name: OgPicture, lang: SiteLang) => `/og/${name}${lang === "en" ? "" : `-${lang}`}.png`;

/**
 * What a free-time link says of itself in the chat, by its address (WCW-263): every one of them asked about "this week",
 * the answer that came back and a link about four weekends too.
 */
export function togetherMetadata(lang: SiteLang, kind: LinkKind | null = null): Metadata {
  const tr = serverTr(lang);
  const title = kind === "result" ? tr("The answers are in") : kind === "weekends" ? tr("Which weekend works for us?") : kind === "days" ? tr("When are we both free?") : tr("When are we both free this week?");
  const description = kind === "result"
    ? `${tr("See when it works. Not in yet? Add your times.")} ${tr("No account, no app")}.`
    : `${tr("Answer in 10 seconds")}. ${tr("No account, no app")}. ${tr("Their times stay hidden until you answer")}.`;
  const image = ogImage(kind ? `together-${kind}` : "together", lang);
  return {
    title: `${tr("When are we free?")} · Free Together`,
    description,
    alternates: { canonical: "/t", types: { "text/markdown": "/t.md" } },
    openGraph: { type: "website", url: `${lang === "en" ? "" : `/${lang}`}${togetherPath(kind)}`, siteName: BRAND.name, locale: SITE_LANG_INFO[lang].og, title, description, images: [{ url: image, width: 1200, height: 630, alt: title }] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

export function voteMetadata(lang: SiteLang): Metadata {
  const tr = serverTr(lang);
  const title = tr("You’re invited to vote");
  const description = tr("Tap your answer and type your name. No app, no sign-up.");
  const image = ogImage("vote", lang);
  return {
    title,
    description,
    robots: { index: false, follow: false },
    openGraph: { type: "website", url: `${lang === "en" ? "" : `/${lang}`}/vote`, siteName: BRAND.name, locale: SITE_LANG_INFO[lang].og, title, description, images: [{ url: image, width: 1200, height: 630, alt: title }] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

export function inviteMetadata(lang: SiteLang): Metadata {
  const tr = serverTr(lang);
  const title = tr("You’re invited to plan together");
  const description = tr("Free times, plans, lists and costs in one shared place. Join with your name and email, no password.");
  const image = ogImage("invite", lang);
  return {
    title: tr("Join a shared space"),
    description,
    openGraph: { type: "website", url: lang === "en" ? "/app/join" : `/app/join/${lang}`, siteName: BRAND.name, locale: SITE_LANG_INFO[lang].og, title, description, images: [{ url: image, width: 1200, height: 630, alt: tr("You’re invited") }] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}
