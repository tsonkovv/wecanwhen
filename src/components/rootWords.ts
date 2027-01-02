import { serverTr } from "@/lib/i18n/server";
import type { Lang } from "@/lib/i18n";

/**
 * The few words that a page can't wait for, in every language: what the root layout shows on any page
 * (src/app/layout.tsx) and the page without a connection (src/app/offline). Built into the page (about 1 KB),
 * because the app's dictionary is 89 KB and, offline, may never have been fetched (WCW-252). Server only.
 */
export type InEveryLang<T> = Record<Lang, T>;
export type ConsentWords = { title: string; text: string; more: string; no: string; yes: string };
export type UpdateWords = { ready: string; update: string };
export type OfflineWords = { title: string; text: string; planner: string; open: string };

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

export const offlineWords = everyLang<OfflineWords>((tr) => ({
  title: tr("You’re offline"),
  text: tr("This page isn’t available offline."),
  planner: tr("Your planner is: everything you’ve added is saved on this device."),
  open: tr("Open my planner"),
}));
