import Link from "next/link";
import type { ReactNode } from "react";
import { LegalPage } from "@/components/landing/LegalPage";
import { SiteLangBoot } from "@/components/landing/SiteLangBoot";
import { GUIDE_WEEKS, GUIDE_WORDS, GUIDES, guidePath, tidy, type Block, type Guide, type GuideLang } from "@/lib/guides";
import { WeekKey, WeekPicture } from "./WeekPicture";
import "./guides.css";

/** `**bold**` in a guide's text. */
function Words({ text, lang }: { text: string; lang: GuideLang }): ReactNode {
  return tidy(text, lang).split("**").map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part));
}

function Body({ block, lang }: { block: Block; lang: GuideLang }) {
  if ("p" in block) return <p><Words text={block.p} lang={lang} /></p>;
  if ("ul" in block) return <ul>{block.ul.map((x) => <li key={x}><Words text={x} lang={lang} /></li>)}</ul>;
  if ("ol" in block) return <ol>{block.ol.map((x) => <li key={x}><Words text={x} lang={lang} /></li>)}</ol>;
  const { head, rows } = block.table;
  return (
    <table className="gd-table">
      <thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
      <tbody>
        {rows.map(([first, ...rest]) => (
          <tr key={first}>
            <th scope="row"><Words text={first} lang={lang} /></th>
            {rest.map((c, i) => <td key={i}><Words text={c} lang={lang} /></td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Shell({ lang, title, intro, children }: { lang: GuideLang; title: string; intro: ReactNode; children: ReactNode }) {
  return (
    <>
      {/* Czech pages say so to screen readers and remember the choice, like /cs. English ones never send anyone away. */}
      {lang === "cs" && <SiteLangBoot lang="cs" />}
      <LegalPage title={tidy(title, lang)} lang={lang} intro={intro}>{children}</LegalPage>
    </>
  );
}

export function GuidePage({ guide, lang }: { guide: Guide; lang: GuideLang }) {
  const t = guide[lang];
  const w = GUIDE_WORDS[lang];
  const weeks = GUIDE_WEEKS[guide.id];
  const other: GuideLang = lang === "en" ? "cs" : "en";
  return (
    <Shell lang={lang} title={t.h1} intro={<>
      <p className="lp-lead">{tidy(t.lead, lang)}</p>
      <figure className="gd-pic">
        <WeekKey weeks={weeks} lang={lang} />
        <div className="gd-weeks">
          {weeks.map((week, i) => <WeekPicture key={i} week={week} lang={lang} label={t.weeks?.[i]} />)}
        </div>
        <figcaption>{tidy(t.caption, lang)}</figcaption>
      </figure>
      <div className="gd-go">
        <Link href={w.tool} className="lp-btn">{t.cta}</Link>
        <p className="lp-muted">{w.under}</p>
      </div>
    </>}>
      {t.sections.map((s) => (
        <section key={s.h}>
          <h2>{tidy(s.h, lang)}</h2>
          {s.body.map((b, i) => <Body key={i} block={b} lang={lang} />)}
        </section>
      ))}
      <section>
        <h2>{tidy(t.own.h, lang)}</h2>
        <p><Words text={t.own.body} lang={lang} /></p>
        <div className="lp-cta-row"><Link href={w.tool} className="lp-btn">{t.cta}</Link></div>
      </section>
      <section>
        <h2>{w.questions}</h2>
        {t.faq.map((f) => (
          <div key={f.q} className="gd-q">
            <h3>{tidy(f.q, lang)}</h3>
            <p>{tidy(f.a, lang)}</p>
          </div>
        ))}
      </section>
      <nav className="gd-more" aria-label={w.name}>
        <h2>{w.name}</h2>
        <ul>
          {GUIDES.filter((g) => g.id !== guide.id).map((g) => <li key={g.id}><Link href={guidePath(g, lang)}>{tidy(g[lang].h1, lang)}</Link></li>)}
          <li><Link href={w.path}>{w.all}</Link></li>
        </ul>
        {/* A full page load, like the footer's languages: <html lang> is set by a script that a <Link> would not run. */}
        <p><a href={guidePath(guide, other)} lang={other} hrefLang={other}>{w.other}</a></p>
      </nav>
    </Shell>
  );
}

export function GuideList({ lang }: { lang: GuideLang }) {
  const w = GUIDE_WORDS[lang];
  const other: GuideLang = lang === "en" ? "cs" : "en";
  return (
    <Shell lang={lang} title={w.title} intro={<p className="lp-lead">{tidy(w.lead, lang)}</p>}>
      {GUIDES.map((g) => (
        <section key={g.id}>
          <h2><Link href={guidePath(g, lang)}>{tidy(g[lang].h1, lang)}</Link></h2>
          <p>{tidy(g[lang].description, lang)}</p>
        </section>
      ))}
      <div className="gd-more">
        <p><a href={GUIDE_WORDS[other].path} lang={other} hrefLang={other}>{w.other}</a></p>
      </div>
    </Shell>
  );
}
