"use client";
/**
 * Free Together (WCW-032): one link to find when you're free together this week.
 * The sender marks their week and shares the link; whoever opens it marks theirs
 * in the browser (no app, no account) and sees the overlap, which they can save
 * as a picture, add to a calendar, send back, or keep as a space in the planner.
 * The week lives only in the link's #fragment, so it never reaches a server.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/Icon";
import { BRAND } from "@/lib/brand";
import { celebrate } from "@/lib/celebrate";
import { downloadPlanIcs } from "@/lib/calendarFile";
import { countStep } from "@/lib/togetherCount";
import type { TogetherStep } from "@/lib/domain/togetherSteps";
import { parseISODate, todayISO } from "@/lib/dates";
import { haptic } from "@/lib/prefs";
import {
  DAYS, MAX_PEOPLE, cleanName, decodeTogether, emptyWeek, encodeTogether, isOver, sharedBlocks, verdict, withPerson, type Together,
} from "@/lib/domain/together";
import { blockRange, dayDate, namesLine, topWindows, verdictText, windowLabel } from "@/lib/together";
import { cardFile, shareOrSave, type CardShape } from "@/lib/togetherCard";
import { ActionError, actions } from "@/lib/store";
import { WeekGrid } from "./WeekGrid";
import { tr, trc, trNode, useI18n } from "@/lib/i18n";

const NAME_KEY = "wcw-together-name";

const subscribeHash = (cb: () => void) => {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
};
const useHash = () => useSyncExternalStore(subscribeHash, () => window.location.hash.slice(1), () => null as string | null);

function setHash(code: string) {
  history.replaceState(null, "", code ? `#${code}` : window.location.pathname);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}
function savedName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
}
function saveName(name: string) {
  try {
    localStorage.setItem(NAME_KEY, name);
  } catch {}
}
const sameName = (a: string, b: string) => !!a && a.toLowerCase() === b.toLowerCase();
const linkFor = (code: string) => `${window.location.origin}/t#${code}`;

async function shareLink(text: string, url: string): Promise<string> {
  if (navigator.share) {
    try {
      await navigator.share({ text, url });
      return "";
    } catch (e) {
      if ((e as DOMException)?.name === "AbortError") return "";
    }
  }
  try {
    await navigator.clipboard.writeText(`${text} ${url}`);
    return tr("Link copied. Paste it into your chat.");
  } catch {
    return tr("Couldn’t open sharing. Copy the link below instead.");
  }
}

export function FreeTogether() {
  const hash = useHash();
  // Re-renders the page when its language arrives; English while hydrating (WCW-099).
  const { tr } = useI18n();
  if (hash === null) return <Shell><p className="ft-muted">{tr("Loading…")}</p></Shell>;
  if (!hash) return <Create />;
  const t = decodeTogether(hash);
  if (!t) return <Problem title={tr("This link looks damaged")} body={tr("Part of it may have been cut off when it was copied. Ask for the link again, or start your own.")} />;
  if (isOver(t, todayISO())) return <Problem title={tr("This week is over")} body={tr("Free time changes every week, so these links do too. Start a fresh one for the week ahead.")} />;
  return <Linked t={t} code={hash} />;
}

function Shell({ children }: { children: React.ReactNode }) {
  const { tr, trNode } = useI18n();
  return (
    <div className="ft">
      <header className="ft-top">
        <Link href="/" className="ft-logo" aria-label={tr("{brand} home", { brand: BRAND.name })}>
          <img src="/brand/mark.svg" alt="" width={34} height={29} />
          <span>{BRAND.wordmark}</span>
        </Link>
        {/* Short label under 360 px: "Отвори приложението" pushed the page past 320 px (design gate 2026-12-16). */}
        <Link href="/app" className="chip ft-open" aria-label={tr("Open app")}>
          <span className="ft-open-long">{tr("Open app")}</span>
          <span className="ft-open-short">{trc("button, short for Open app", "Open")}</span>
        </Link>
      </header>
      <main className="ft-main" id="main">{children}</main>
      <footer className="ft-foot">
        {trNode("Your week stays inside the link. {brand} stores nothing about it. {privacy}", { brand: BRAND.name, privacy: <Link href="/privacy">{tr("Privacy")}</Link> })}
      </footer>
    </div>
  );
}

function Problem({ title, body }: { title: string; body: string }) {
  return (
    <Shell>
      <h1>{title}</h1>
      <p className="ft-lead">{body}</p>
      <button type="button" className="btn block" onClick={() => setHash("")}>{tr("Start a new link")}</button>
    </Shell>
  );
}

function Create() {
  const [week] = useState(todayISO);
  const [name, setName] = useState(savedName);
  const [free, setFree] = useState(emptyWeek);
  const [error, setError] = useState("");
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const n = cleanName(name);
    if (!n) return setError(tr("Add your name (or a nickname) so they know who it’s from."));
    if (!free.some(Boolean)) return setError(tr("Tap at least one time you’re free."));
    saveName(n);
    countStep("link_made");
    // WCW-050: links made after arriving from the /shifts landing test.
    if (new URLSearchParams(window.location.search).get("from") === "shifts") countStep("shifts_link_made");
    setHash(encodeTogether({ v: 1, week, people: [{ name: n, free }] }));
  };
  return (
    <Shell>
      <p className="ft-kicker">Free Together</p>
      <h1>{tr("When are we both free this week?")}</h1>
      <p className="ft-lead">{tr("Tap your free times, send one link, see your overlap. No sign-up.")}</p>
      <form className="ft-form" onSubmit={submit} noValidate>
        <WeekPicker week={week} free={free} onChange={setFree} />
        <label className="ft-field">
          <span>{tr("Your name")}</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={24} autoComplete="given-name" placeholder={tr("e.g. Alex")} />
        </label>
        <SubmitBar free={free} error={error} label={tr("Get my link")} icon="arrowRight" />
      </form>
    </Shell>
  );
}

function WeekPicker({ week, free, onChange }: { week: string; free: boolean[]; onChange: (f: boolean[]) => void }) {
  // One-tap fills for the usual answers; tapping again clears them. A day or a column name fills it too.
  const evenings = Array.from({ length: DAYS }, (_, d) => d * 4 + 2);
  const weekend = Array.from({ length: DAYS }, (_, d) => d).filter((d) => [0, 6].includes(parseISODate(dayDate(week, d)).getDay())).flatMap((d) => [0, 1, 2, 3].map((k) => d * 4 + k));
  const fill = (blocks: number[]) => {
    const on = !blocks.every((i) => free[i]);
    const next = free.slice();
    blocks.forEach((i) => (next[i] = on));
    haptic(on ? "tap" : "select");
    onChange(next);
  };
  const pressed = (blocks: number[]) => blocks.length > 0 && blocks.every((i) => free[i]);
  return (
    <fieldset className="ft-pick">
      <legend>{tr("When are you free?")} <span className="ft-muted">{tr("Tap a day or a column to fill it.")}</span></legend>
      <div className="ft-quick" role="group" aria-label={tr("Quick fill")}>
        <button type="button" className="chip" aria-pressed={pressed(evenings)} onClick={() => fill(evenings)}>{tr("Every evening")}</button>
        {weekend.length > 0 && <button type="button" className="chip" aria-pressed={pressed(weekend)} onClick={() => fill(weekend)}>{tr("The weekend")}</button>}
        {free.some(Boolean) && <button type="button" className="chip" onClick={() => { haptic("select"); onChange(emptyWeek()); }}>{tr("Clear")}</button>}
      </div>
      <WeekGrid week={week} free={free} onChange={onChange} />
    </fieldset>
  );
}

/** Stays at the bottom of the screen while you tap down the week, with how many times are marked. */
function SubmitBar({ free, error, label, icon }: { free: boolean[]; error: string; label: string; icon: "arrowRight" | "sparkles" }) {
  const marked = free.filter(Boolean).length;
  return (
    <div className="ft-bar">
      {error && <p className="error" role="alert">{error}</p>}
      <button type="submit" className="btn block ft-go">{label} <Icon name={icon} size={18} /></button>
      <p className="ft-muted" aria-live="polite">{marked === 0 ? tr("Nothing marked yet.") : tr("{n} of 28 times marked free.", { n: marked })}</p>
    </div>
  );
}

function Linked({ t, code }: { t: Together; code: string }) {
  const [me] = useState(savedName);
  const inLink = t.people.some((p) => sameName(p.name, me));
  const [view, setView] = useState<"answer" | "result">(inLink ? "result" : "answer");
  const [reveal, setReveal] = useState(false);
  useEffect(() => {
    if (!inLink) countStep("link_opened");
  }, [inLink]);
  if (view === "answer") {
    return (
      <Answer
        t={t}
        initialName={inLink ? "" : me}
        onDone={(next) => {
          countStep("answered");
          setHash(encodeTogether(next));
          setReveal(true);
          setView("result");
        }}
        onSkip={t.people.length >= 2 ? () => setView("result") : undefined}
      />
    );
  }
  return <Result t={t} code={code} reveal={reveal} onAdd={t.people.length < MAX_PEOPLE ? () => { setReveal(false); setView("answer"); } : undefined} />;
}

function Answer({ t, initialName, onDone, onSkip }: { t: Together; initialName: string; onDone: (t: Together) => void; onSkip?: () => void }) {
  const [name, setName] = useState(initialName);
  const [free, setFree] = useState(emptyWeek);
  const [error, setError] = useState("");
  const who = namesLine(t);
  const one = t.people.length === 1;
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const n = cleanName(name);
    if (!n) return setError(tr("Add your name (or a nickname) so the others know who answered."));
    const mine = savedName();
    if (t.people.some((p) => sameName(p.name, n)) && !sameName(n, mine)) return setError(tr("Someone in this link is already called {name}. Add an initial, like “{name} B.”", { name: n }));
    if (!t.people.some((p) => sameName(p.name, n)) && t.people.length >= MAX_PEOPLE) return setError(tr("This link already has {n} people, the most it can hold.", { n: MAX_PEOPLE }));
    saveName(n);
    onDone(withPerson(t, { name: n, free }));
  };
  return (
    <Shell>
      <p className="ft-kicker">Free Together</p>
      <h1>{one ? tr("{who} wants to know when you’re both free", { who }) : tr("{who} want to find time this week", { who })}</h1>
      <p className="ft-lead">
        {tr("Tap your free times to see the overlap.")} {one ? tr("{who}’s times stay hidden until you answer.", { who }) : tr("Their times stay hidden until you answer.")}
      </p>
      <form className="ft-form" onSubmit={submit} noValidate>
        <WeekPicker week={t.week} free={free} onChange={setFree} />
        <label className="ft-field">
          <span>{tr("Your name")}</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={24} autoComplete="given-name" placeholder={tr("e.g. Sam")} />
        </label>
        <SubmitBar free={free} error={error} label={tr("Show our overlap")} icon="sparkles" />
        {onSkip && <button type="button" className="ft-linkbtn" onClick={onSkip}>{tr("Already answered? See the result")}</button>}
      </form>
    </Shell>
  );
}

function Result({ t, code, reveal, onAdd }: { t: Together; code: string; reveal: boolean; onAdd?: () => void }) {
  const [status, setStatus] = useState("");
  const headRef = useRef<HTMLHeadingElement>(null);
  const solo = t.people.length < 2;
  const v = verdict(t.people);
  const shared = sharedBlocks(t.people);
  const counts = shared.map((_, i) => t.people.filter((p) => p.free[i]).length);
  const best = topWindows(shared, 3);

  useEffect(() => {
    if (!reveal) return;
    headRef.current?.focus();
    if (v.kind !== "none" && v.kind !== "solo") setTimeout(() => celebrate(headRef.current), 450);
  }, [reveal, v.kind]);

  if (solo) {
    const text = tr("When are we both free this week? Tap yours, it takes 30 seconds, no app:");
    return (
      <Shell>
        <p className="ft-kicker">{tr("Your link is ready")}</p>
        <h1 ref={headRef} tabIndex={-1}>{tr("Now send it to your person")}</h1>
        <p className="ft-lead">{tr("When they tap their times, you’ll both see when you’re free together. Open the link again any time to check.")}</p>
        <ShareBox code={code} text={text} label={tr("Send the link")} step="link_sent" setStatus={setStatus} />
        <p className="ft-status" aria-live="polite">{status}</p>
        <button type="button" className="ft-linkbtn" onClick={() => setHash("")}>{tr("Start over")}</button>
      </Shell>
    );
  }

  return (
    <Shell>
      <p className="ft-kicker">{namesLine(t)}</p>
      <h1 ref={headRef} tabIndex={-1} className={reveal ? "ft-pop" : undefined}>{verdictText(v)}</h1>
      {best.length > 0 && v.kind !== "all-week" && <p className="ft-lead">{trNode("Best bet: {window}", { window: <b>{windowLabel(t.week, best[0])}</b> })}</p>}
      {v.kind === "none" && <p className="ft-lead">{tr("Not one shared block this week. Compare next week, or send this to prove a point.")}</p>}

      <WeekGrid week={t.week} counts={counts} total={t.people.length} reveal={reveal} />

      {best.length > 0 && (
        <section className="ft-section" aria-labelledby="ft-plan">
          <h2 id="ft-plan">{tr("Make it a plan")}</h2>
          <ul className="ft-windows">
            {best.map((w) => {
              const start = blockRange(t.week, w.first).start;
              const end = blockRange(t.week, w.last).end;
              return (
                <li key={w.first}>
                  <span>{windowLabel(t.week, w)}</span>
                  <button
                    type="button"
                    className="chip"
                    onClick={() => downloadPlanIcs({ id: `together-${t.week}-${w.first}`, spaceId: "", title: tr("Together: {names}", { names: namesLine(t) }), start, end, allDay: false, note: tr("Found with {brand} Free Together", { brand: BRAND.name }) })}
                  >
                    <Icon name="calendar" size={16} /> {tr("Add to calendar")}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <CardMaker t={t} setStatus={setStatus} />

      <section className="ft-section" aria-labelledby="ft-send">
        <h2 id="ft-send">{tr("Send it back")}</h2>
        <ShareBox code={code} text={t.people.length === 2 ? tr("Here’s when we’re free together this week:") : tr("Here’s when we’re all free this week. Not in yet? Add your times:")} label={tr("Share the result")} step="result_shared" setStatus={setStatus} />
        {onAdd && <button type="button" className="btn secondary block" onClick={onAdd}>{tr("Add someone else on this phone")}</button>}
      </section>
      <p className="ft-status" aria-live="polite">{status}</p>

      <KeepIt t={t} />
    </Shell>
  );
}

function ShareBox({ code, text, label, step, setStatus }: { code: string; text: string; label: string; step: TogetherStep; setStatus: (s: string) => void }) {
  const url = linkFor(code);
  return (
    <div className="ft-share">
      <button type="button" className="btn block" onClick={async () => { countStep(step); setStatus(await shareLink(text, url)); }}>
        <Icon name="share" size={18} /> {label}
      </button>
      <div className="ft-copy">
        <input readOnly value={url} aria-label={tr("Link")} onFocus={(e) => e.currentTarget.select()} />
        <button
          type="button"
          className="chip"
          onClick={async () => {
            countStep(step);
            try {
              await navigator.clipboard.writeText(url);
              setStatus(tr("Link copied."));
            } catch {
              setStatus(tr("Select the link and copy it."));
            }
          }}
        >
          <Icon name="link" size={16} /> {tr("Copy")}
        </button>
      </div>
      <p className="ft-muted">{tr("Anyone with this link can see the names and free times in it, nothing else.")}</p>
    </div>
  );
}

function CardMaker({ t, setStatus }: { t: Together; setStatus: (s: string) => void }) {
  const [initials, setInitials] = useState(false);
  const [busy, setBusy] = useState<CardShape | null>(null);
  const make = async (shape: CardShape) => {
    setBusy(shape);
    try {
      const root = document.documentElement;
      const dark = root.dataset.theme === "dark" || (root.dataset.theme !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches);
      const file = await cardFile(t, { shape, dark, initialsOnly: initials });
      const how = await shareOrSave(file, `${verdictText(verdict(t.people))} #WhenAreWeFree wecanwhen.app/t?s=card`);
      countStep("card_saved");
      setStatus(how === "saved" ? tr("Picture saved. Post it to your story or send it to your person.") : "");
    } catch {
      setStatus(tr("Couldn’t make the picture on this device. A screenshot works too."));
    } finally {
      setBusy(null);
    }
  };
  return (
    <section className="ft-section" aria-labelledby="ft-card">
      <h2 id="ft-card">{tr("Post your result")}</h2>
      <p className="ft-muted">{tr("A picture of your week together, for your story or the group chat. Made on this phone.")}</p>
      <div className="ft-cardbtns">
        <button type="button" className="btn" onClick={() => make("story")} disabled={!!busy} aria-busy={busy === "story"}>
          <Icon name="download" size={18} /> {tr("Save for story")}
        </button>
        <button type="button" className="btn secondary" onClick={() => make("square")} disabled={!!busy} aria-busy={busy === "square"}>
          <Icon name="download" size={18} /> {tr("Save square")}
        </button>
      </div>
      <label className="ft-check">
        <input type="checkbox" checked={initials} onChange={(e) => setInitials(e.target.checked)} /> {tr("Show initials instead of names")}
      </label>
    </section>
  );
}

function KeepIt({ t }: { t: Together }) {
  const router = useRouter();
  const [me, setMe] = useState(() => t.people.findIndex((p) => sameName(p.name, savedName())));
  const [error, setError] = useState("");
  const keep = () => {
    if (me < 0) return setError(tr("Pick which one is you."));
    try {
      actions.importTogether(t, me);
      countStep("kept");
      router.push("/app/find-time");
    } catch (e) {
      setError(e instanceof ActionError ? e.message : tr("Couldn’t save it on this device."));
    }
  };
  return (
    <section className="ft-section ft-keep" aria-labelledby="ft-keep">
      <h2 id="ft-keep">{tr("Do this every week")}</h2>
      <p>{tr("Keep your times in {brand}: a private shared space with Find time, plans, lists and costs. Free, works offline, nothing to install.", { brand: BRAND.name })}</p>
      <div className="chips" role="group" aria-label={tr("Which one is you?")}>
        <span className="ft-muted">{tr("I’m")}</span>
        {t.people.map((p, i) => (
          <button key={p.name} type="button" aria-pressed={me === i} className="chip" onClick={() => { setMe(i); setError(""); }}>
            {p.name}
          </button>
        ))}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <button type="button" className="btn block" onClick={keep}>{tr("Keep it in {brand}", { brand: BRAND.name })} <Icon name="arrowRight" size={18} /></button>
    </section>
  );
}
