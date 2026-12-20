"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { useSiteT } from "@/components/landing/SiteLang";
import { SITE_LANG_INFO } from "@/lib/site";
import { countStep } from "@/lib/togetherCount";
import { setLandingArm } from "@/lib/landingArm";
import { FUNNEL_COUNT_ON } from "@/lib/domain/funnelCount";
import { ARM_CTA, ARM_SEEN, DEMO_HOUR, PARTNER_FREE, bestBet, demoMode, isArm, overlap, withArm, type DemoArm } from "@/lib/domain/landingDemo";

/*
 * The homepage demo (Muse queue item 8, P0-3, WCW-195). One night panel right under the
 * hero, in two beats:
 * 1. Hook: an example group chat (labelled "Example"; "47 messages" is the example's
 *    number, never a measured claim) and then the one link that replaces it.
 * 2. Overlap reveal: the visitor taps the evenings they're free. The example partner has
 *    already answered, but their answer stays sealed until the visitor answers too, as on a
 *    real Free Together link. Then the shared evenings light up, best bet first, and the one
 *    button makes a real link (/t), no account.
 * Built from what the app does today (domain/landingDemo.ts holds the example week).
 * Motion: CSS only (motion.css "Homepage demo"); the chat plays once when it scrolls into
 * view and never hides anything already on screen; reduced motion shows it finished.
 */

const MODE = demoMode(process.env.NEXT_PUBLIC_LANDING_DEMO);

/** Before the landing paints: picks this load's arm (demo or control) and marks <html>. */
export function DemoArmBoot() {
  const js = `try{var d=document.documentElement,q=new URLSearchParams(location.search).get("lp"),m=${JSON.stringify(MODE)},a=(q==="demo"||q==="control")?q:m==="off"?"control":m==="on"?"demo":(Math.random()<.5?"demo":"control");d.dataset.lpArm=a;if(q==="demo"||q==="control")d.dataset.lpForced="1"}catch(e){}`;
  return <script dangerouslySetInnerHTML={{ __html: js }} />;
}

function armOf(): DemoArm | null {
  const a = document.documentElement.dataset.lpArm;
  return isArm(a) ? a : null;
}
const forced = () => document.documentElement.dataset.lpForced === "1";
const count = (step: Parameters<typeof countStep>[0]) => {
  if (FUNNEL_COUNT_ON && !forced()) countStep(step);
};

/**
 * After the landing loads: counts the visit for its arm, remembers the arm in this tab and
 * puts it on every link to /t (for a new tab), so a link made there is counted for the arm,
 * and counts a tap on any of them.
 */
export function DemoArmCount() {
  useEffect(() => {
    const arm = armOf();
    // A forced arm (?lp=, previews and audits) is never counted.
    if (!arm || forced()) return;
    count(ARM_SEEN[arm]);
    setLandingArm(arm);
    const links = [...document.querySelectorAll<HTMLAnchorElement>('.lp a[href="/t"], .lp a[href^="/t?"]')];
    for (const a of links) a.setAttribute("href", withArm(a.getAttribute("href") ?? "/t", arm));
    // Any tap on a link to /t, the demo's own button included (it appears after the reveal).
    const onClick = (e: MouseEvent) => {
      const href = (e.target as Element | null)?.closest?.(".lp a[href]")?.getAttribute("href") ?? "";
      if (/^\/t(\?|$)/.test(href)) count(ARM_CTA[arm]);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);
  return null;
}

function weekdays(tag: string, width: "narrow" | "short" | "long") {
  const f = new Intl.DateTimeFormat(tag, { weekday: width, timeZone: "UTC" });
  return Array.from({ length: 7 }, (_, i) => f.format(new Date(Date.UTC(2026, 11, 14 + i))));
}

const cap = (s: string) => s.charAt(0).toLocaleUpperCase() + s.slice(1);

/** When each chat bubble lands, ms after the chat starts playing. motion.css times the rest. */
const CHAT_AT = [0, 700, 1400];

export function LandingDemo() {
  const { lang, t } = useSiteT();
  const tag = SITE_LANG_INFO[lang].tag;
  const short = weekdays(tag, "short");
  // Phones show one letter, like the app's own week grids: "Mon" and "niedz." don't fit a 1/7 column at 320 px.
  const narrow = weekdays(tag, "narrow").map(cap);
  const long = weekdays(tag, "long");
  const [mine, setMine] = useState<boolean[]>(() => Array(7).fill(false));
  const [shown, setShown] = useState(false);
  const [hint, setHint] = useState(false);
  const started = useRef(false);
  const done = useRef(false);
  const ref = useRef<HTMLElement>(null);

  // Hook 1 plays like a real chat, once, when it scrolls into view (HookPlay pattern, PR 271):
  // armed only after a scroll while the panel is still fully below the screen, so a full-page
  // capture, a deep link, reduced motion or no script all see it finished.
  useEffect(() => {
    const root = ref.current;
    if (!root || typeof IntersectionObserver === "undefined") return;
    const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "reduced";
    if (reduced()) return;
    let io: IntersectionObserver | null = null;
    const arm = () => {
      window.removeEventListener("scroll", arm);
      if (root.getBoundingClientRect().top < window.innerHeight || reduced()) return;
      root.classList.add("is-armed");
      io = new IntersectionObserver((e) => {
        if (e.some((x) => x.isIntersecting)) { root.classList.add("is-play"); io?.disconnect(); }
      }, { threshold: 0.3 });
      io.observe(root.querySelector(".lp-demo-chat") ?? root);
    };
    window.addEventListener("scroll", arm, { passive: true });
    return () => { window.removeEventListener("scroll", arm); io?.disconnect(); };
  }, []);

  const toggle = (i: number) => {
    if (!started.current) { started.current = true; count("demo_start"); }
    setHint(false);
    setShown(false);
    setMine((m) => m.map((v, k) => (k === i ? !v : v)));
  };
  const reveal = () => {
    if (!mine.some(Boolean)) return setHint(true);
    setShown(true);
    if (!done.current) { done.current = true; count("demo_complete"); }
  };
  const reset = () => { setMine(Array(7).fill(false)); setShown(false); setHint(false); };

  const both = overlap(mine);
  const best = bestBet(mine);
  const chat = [
    { who: "M", text: t("When are you off next week?") },
    { who: "A", text: t("Tue late, Wed night. Thu maybe?") },
    { who: "M", text: t("Thu I’m on earlies. Fri?") },
  ];

  return (
    <section ref={ref} id="demo" className="lp-section lp-demo" aria-labelledby="lp-demo-h">
      <p className="lp-demo-tag">{t("Example")}</p>
      <h2 id="lp-demo-h">{t("47 messages. One link.")}</h2>

      <div className="lp-demo-hook">
        <div className="lp-demo-chat" aria-label={t("Example group chat")}>
          {chat.map((c, i) => (
            <p key={i} className={`lp-demo-bubble${i % 2 ? " is-them" : ""}`} style={{ "--d": `${CHAT_AT[i]}ms` } as CSSProperties}>
              <i aria-hidden>{c.who}</i><span>{c.text}</span>
            </p>
          ))}
          <p className="lp-demo-count">{t("… 47 messages, still no plan.")}</p>
        </div>
        <p className="lp-demo-link"><Icon name="link" size={16} /><span>wecanwhen.app/t</span><b>{t("One link. 10 seconds each.")}</b></p>
      </div>

      <div className="lp-demo-try">
        <p className="lp-demo-ask">{t("Your turn: tap the evenings you’re free.")}</p>
        <div className="lp-demo-grid" role="group" aria-label={t("Example week")}>
          <span className="lp-demo-who">{t("Your evenings")}</span>
          {short.map((d, i) => (
            <button key={d + i} type="button" className="lp-demo-day" aria-pressed={mine[i]} aria-label={long[i]} data-both={shown && both.includes(i) ? "" : undefined} onClick={() => toggle(i)}>
              <span className="lp-demo-d">{d}</span><span className="lp-demo-n" aria-hidden>{narrow[i]}</span>
              {mine[i] && <Icon name="check" size={14} />}
            </button>
          ))}
          <span className="lp-demo-who">{t("Your partner’s evenings")}</span>
          {PARTNER_FREE.map((free, i) => (
            <span key={i} className="lp-demo-cell" data-sealed={shown ? undefined : ""} data-free={shown && free ? "" : undefined} data-both={shown && both.includes(i) ? "" : undefined}>
              {shown ? (free ? <Icon name="check" size={14} /> : <i aria-hidden>–</i>) : <Icon name="lock" size={13} />}
              <span className="sr-only">{shown ? (free ? t("free") : t("busy")) : t("hidden")}</span>
            </span>
          ))}
        </div>
        <p className="lp-demo-sealed" aria-live="polite">
          {shown
            ? best !== null
              ? <b className="lp-demo-best">{t("{day}, {time}: you’re both free.", { day: cap(long[best]), time: DEMO_HOUR })}</b>
              : <span>{t("No evening in common this week. Tap another day.")}</span>
            : hint
              ? <span className="lp-demo-hint">{t("Tap at least one evening first.")}</span>
              : <span>{t("Your partner has answered. Their times stay hidden until you answer too.")}</span>}
        </p>
        {shown && best !== null
          ? <Link href="/t" className="lp-btn lp-btn-lg lp-btn-light lp-demo-cta">{t("Make my free-time link")} <Icon name="arrowRight" size={18} /></Link>
          : <button type="button" className="lp-btn lp-btn-lg lp-btn-ghost lp-demo-cta" onClick={reveal}>{t("Show our overlap")}</button>}
        {shown && <button type="button" className="lp-demo-again" onClick={reset}>{t("Try again")}</button>}
        <p className="lp-demo-note">{t("Example week, fictional partner. A real link works the same: no app, no account.")}</p>
      </div>
    </section>
  );
}
