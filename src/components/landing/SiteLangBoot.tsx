import type { SiteLang } from "@/lib/site/t";
import { KEPT_REFERRER_KEY } from "@/lib/domain/channels";

/**
 * Runs inline before the landing paints (no flash, no client JS).
 * - On /cs, /pl, /uk, /bg: sets the page language (Cyrillic font, screen
 *   readers) and remembers it as the visitor's website language.
 * - On /: a visitor whose browser asks for Czech, Polish, Ukrainian or
 *   Bulgarian first goes to that page, unless they chose English (the footer's
 *   English link is /?lang=en, which is remembered). Search crawlers ask for
 *   English, so / stays the English page for them. The query string goes along
 *   (WCW-222): an ad's ?s= and utm_ tags are read on the page it lands on. So does
 *   where the visit came from: the redirect makes our own page the referrer, so the
 *   script keeps the real referrer's origin for that page, in this tab only
 *   (sessionStorage KEPT_REFERRER_KEY, read once by src/lib/channelCount.ts).
 */
const KEY = "wcw-site-lang";
const LOCAL = ["cs", "pl", "uk", "bg"];

export function SiteLangBoot({ lang }: { lang: SiteLang }) {
  const js = lang === "en"
    ? `try{var k=${JSON.stringify(KEY)},q=new URLSearchParams(location.search).get("lang"),s=localStorage.getItem(k);if(q==="en"){localStorage.setItem(k,"en");s="en"}if(!s){var n=navigator.languages&&navigator.languages.length?navigator.languages:[navigator.language||""];s=String(n[0]||"").toLowerCase().split(/[-_]/)[0]}if(${JSON.stringify(LOCAL)}.indexOf(s)>=0){try{var r=document.referrer;sessionStorage.setItem(${JSON.stringify(KEPT_REFERRER_KEY)},r?new URL(r).origin:"")}catch(e){}location.replace("/"+s+location.search+location.hash)}}catch(e){}`
    : `try{document.documentElement.lang=${JSON.stringify(lang)};localStorage.setItem(${JSON.stringify(KEY)},${JSON.stringify(lang)})}catch(e){}`;
  return <script dangerouslySetInnerHTML={{ __html: js }} />;
}
