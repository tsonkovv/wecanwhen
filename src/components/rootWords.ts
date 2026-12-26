import { serverTr } from "@/lib/i18n/server";
import type { Lang } from "@/lib/i18n";

/**
 * The few words the root layout can show on any page, in every language. Built into the page (about 1 KB),
 * because fetching the app's dictionary for them cost a visitor on a Czech phone 89 KB (WCW-252). Used by
 * src/app/layout.tsx only, on the server.
 */
export type InEveryLang<T> = Record<Lang, T>;
export type ConsentWords = { title: string; text: string; more: string; no: string; yes: string };
export type UpdateWords = { ready: string; update: string };

type Tr = (text: string) => string;
const everyLang = <T,>(words: (tr: Tr) => T): InEveryLang<T> => ({
  en: words((text) => text), cs: words(serverTr("cs")), pl: words(serverTr("pl")), uk: words(serverTr("uk")), bg: words(serverTr("bg")),
});

export const consentWords = everyLang<ConsentWords>((tr) => ({
  title: tr("Help us make WeCanWhen better?"),
  text: tr("With your OK we send PostHog (EU) seven anonymous steps, like “link made” or “plan added”. Never your name, email, plans or shifts. No ads."),
  more: tr("How we handle data"),
  no: tr("No thanks"),
  yes: tr("Yes, that’s fine"),
}));

export const updateWords = everyLang<UpdateWords>((tr) => ({
  ready: tr("A new version of WeCanWhen is ready. Your plans stay on this device."),
  update: tr("Update"),
}));
