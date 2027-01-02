import { m, siteT, type SiteLang } from "@/lib/site";

/*
 * Legal pages are English only (WCW-D88). A visitor whose website or browser
 * language is Czech, Polish, Ukrainian or Bulgarian gets one line in their own
 * language saying so (Plamen's card 2026-12-20, WCW-190). All four lines are in
 * the HTML, hidden; an inline script shows the right one before paint, so no
 * extra client code and nothing for search crawlers (they ask for English).
 */
const LOCAL: SiteLang[] = ["cs", "pl", "uk", "bg"];
const KEY = "wcw-site-lang";
const LINE = m("This page is only available in English.");

export function EnglishOnlyNote() {
  const js = `try{var s=localStorage.getItem(${JSON.stringify(KEY)});if(!s){var n=navigator.languages&&navigator.languages.length?navigator.languages:[navigator.language||""];s=String(n[0]||"").toLowerCase().split(/[-_]/)[0]}var e=document.querySelector('.lp-english-only[data-for="'+s+'"]');if(e)e.hidden=false}catch(x){}`;
  return (
    <>
      {LOCAL.map((l) => (
        <p key={l} className="lp-english-only" data-for={l} lang={l} role="note" hidden>{siteT(l)(LINE)}</p>
      ))}
      <script dangerouslySetInnerHTML={{ __html: js }} />
    </>
  );
}
