"use client";
/**
 * Free Together (WCW-032): one link to find when you're free together this week.
 * The sender marks their week and shares the link; whoever opens it marks theirs
 * in the browser (no app, no account) and sees the overlap, which they can save
 * as a picture, add to a calendar, send back, or keep as a space in the planner.
 * The week lives only in the link's #fragment, so it never reaches a server.
 */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/Icon";
import { BRAND } from "@/lib/brand";
import { useDocTitle } from "@/lib/useDocTitle";
import { celebrate } from "@/lib/celebrate";
import { downloadPlanIcs } from "@/lib/calendarFile";
import { countStep } from "@/lib/togetherCount";
import { landingArm } from "@/lib/landingArm";
import { ARM_LINK } from "@/lib/domain/landingDemo";
import { FUNNEL_COUNT_ON } from "@/lib/domain/funnelCount";
import { holdConsent, trackEvent } from "@/lib/posthog";
import type { TogetherStep } from "@/lib/domain/togetherSteps";
import { addDays, fmtDateLong, fmtDateUntil, fmtTimeRange, isoFromMs, parseISODate, todayISO } from "@/lib/dates";
import { answerBucket, lastDay, linkKey, whoAnswered, type Went } from "@/lib/domain/togetherSent";
import { togetherPath } from "@/lib/domain/togetherPath";
import { answeredBefore, canTakeApart, firstLook, forgetAllSent, hasAnswered, isFresh, knownSince, loadSent, madeHere, nameIn, noteCorrected, noteFresh, noteJoined, noteMade, noteOpened, noteSent, noteWent, othersWhoAnswered, sentHere, sentStatus, takeApart, withMyNewest } from "@/lib/togetherSent";
import { haptic, prefersReducedMotion } from "@/lib/prefs";
import {
  MAX_IDEA, MAX_IDEAS, MAX_PEOPLE, SPANS, cleanIdea, extendTogether, cleanName, daysOf, marksOf, rankIdeas, spanDays, withIdeas, withMarks, type DayMarks, type Span, decodeTogether, emptyWeek, encodeTogether, isOver, sharedBlocks, verdict, votesWith, withPerson, type Person, type Together,
} from "@/lib/domain/together";
import { ahead, datesOf, endedBlocks, endsTonight, isThisWeek, lastAhead, linkKind, namesLine, nightDay, planTimes, spanWords, topWindows, untilWindow, verdictText, windowLabel, windowTimes } from "@/lib/together";
import { cardFile, shareOrSave, type CardShape } from "@/lib/togetherCard";
import { listenForSync } from "@/lib/cloud/outsideApp";
import { nameHere } from "@/lib/nameHere";
import { ActionError, actions, getState, keepBlock, keptAs, spaceOfLink } from "@/lib/store";
import { Waiting } from "./Waiting";
import { WeekGrid } from "./WeekGrid";
import { chipBlocks, chipsFor, draftKey, freeFrom, type AnswerChip, type AnswerDraft } from "@/lib/domain/answerChips";
import { clearDraft, loadDraft, saveDraft } from "@/lib/togetherDraft";
import { keepIdea } from "@/lib/keptIdea";
import { InstallAfter } from "./InstallAfter";
import { markAha } from "@/lib/installAha";
import { SIMPLIFY } from "@/lib/simplify";
import { useNow } from "@/lib/useNow";
import { activeLang, langPath, list, msg, tr, trn, useI18n, useLangReady } from "@/lib/i18n";
import { rotationById } from "@/lib/domain/rotation";
import { SAMPLE_PEOPLE, isTemplateId, sampleOverlap, searchIdeas, startOptions, templateFree, templates, type TemplateId } from "@/lib/domain/togetherTemplates";

/** WCW-204 counter steps (sample, templates, ideas search): off until FUNNEL_COUNT_ON, once per page load. */
const countSample = (step: "sample_view" | "sample_convert" | "template_use" | "idea_search") => {
  if (FUNNEL_COUNT_ON) countStep(step);
};

const NAME_KEY = "wcw-together-name";

/** Links opened in this tab. A step on a screen (setHash below) isn't one: only the browser's own event is trusted. */
let opened = 0;
const subscribeHash = (cb: () => void) => {
  const on = (e: HashChangeEvent) => { if (e.isTrusted) opened++; cb(); };
  window.addEventListener("hashchange", on);
  return () => window.removeEventListener("hashchange", on);
};
/** The code in the address, after the number of the opened link it belongs to: "2#1W10…". */
const useHash = () => useSyncExternalStore(subscribeHash, () => `${opened}${window.location.hash || "#"}`, () => null as string | null);

/** Set by setHash: the next screen came from a tap here, not from opening a link. */
let moved = false;
/**
 * Another code is another screen, so it starts at its top: after a long week, "Get my link" left "Now send it" above the fold (WCW-239).
 * `keep`: the screen before stays one Back away (WCW-251).
 * The path stays as it was opened, also /t/result under a new link: with another one, Back is a new page to the router and
 * what this one knew is gone. What gets sent has its own address (`linkFor`, WCW-263).
 */
function setHash(code: string, keep = false) {
  moved = true;
  history[keep ? "pushState" : "replaceState"](null, "", code ? `#${code}` : window.location.pathname);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
  window.scrollTo(0, 0);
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
/**
 * The name to fill in where one is asked for: the one given on a link, else the app's. Only the first one says whose a
 * link is, as two people can have one name (WCW-252).
 */
const nameToFill = () => savedName() || cleanName(nameHere());
/**
 * "Edit times" (funnel brief 2026-12-19): the link screen goes back to the grid with
 * everything still marked. Kept in memory for the one hop back to Create, which holds it from then on.
 */
interface EditDraft {
  span: Span; week: string; marks: DayMarks; name: string;
  /** ideas of one's own, and those that came along with one's vote on each (WCW-251) */
  ideas: string[]; asked?: { ideas: string[]; votes: boolean[] };
  /** a link of its own about later days; `back`: there is a result to go back to */
  fresh?: true; back?: true;
  /** a link of one's own about the same days, for somebody else (WCW-263) */
  mine?: true;
  /** the link that is being corrected */
  was?: Together;
  /** a first week, no link yet: held only so that a reload doesn't lose it (WCW-253) */
  begun?: true;
}
let editDraft: EditDraft | null = null;
/** That grid as it is filled in, held in its entry of the browser's history: Forward or a reload shows it again, not an empty week (WCW-251). */
const heldDraft = () => (history.state as { ftDraft?: EditDraft } | null)?.ftDraft ?? null;
function holdDraft(d: EditDraft) {
  // Safari refuses more than a hundred of these in a short time; the next change is held again.
  try { history.replaceState({ ...history.state, ftDraft: d }, ""); } catch {}
}
/** "Edit my times" half done, held the same way with the link it changes: a reload lost it without a word (WCW-252). */
interface HeldEdit { code: string; name: string; taps: boolean[]; votes: boolean[]; added: string[] }
const heldEdit = (code: string) => { const e = (history.state as { ftEdit?: HeldEdit } | null)?.ftEdit; return e?.code === code ? e : null; };
function holdEdit(ftEdit?: HeldEdit) {
  try { history.replaceState({ ...history.state, ftEdit }, ""); } catch {}
}
/** The result somebody left for later days without being in it: Back shows it again, not the questions (WCW-251). */
let leftResult = "";
/** Everything marked before the link was made, on the days outside it too (WCW-247). */
let markedDays: DayMarks = {};
/** How many of its ideas came along from the link before it: those after them are one's own, to take back. The link remembers it too, for after a reload (WCW-251). */
let cameAlong = 0;
const keepMarked = (marks: DayMarks, along: number) => { markedDays = marks; cameAlong = along; };
function editAgain(t: Together) {
  const days = daysOf(t);
  const p = t.people[0];
  // The days outside this link come back too, when it is the one that was just made here.
  const mine = marksOf(markedDays, days).every((f, i) => f === p.free[i]);
  const ideas = t.ideas ?? [], votes = ideas.map((_, i) => !!p.votes?.[i]);
  const first = madeHere(encodeTogether(t))?.came ?? (mine ? cameAlong : 0), along = votes.slice(first).every(Boolean) ? first : ideas.length;
  editDraft = { span: t.span ?? "week", week: t.week, marks: withMarks(mine ? markedDays : {}, days, p.free), ideas: ideas.slice(along), asked: { ideas: ideas.slice(0, along), votes: votes.slice(0, along) }, name: p.name, was: t };
}
/**
 * "Compare next week" when nothing matched (WCW-248): the days after this link's, with your own
 * times carried over by weekday, on the grid first: nothing is sent before you have looked at them.
 * `result`: the link on screen. It may hold an answer nobody has seen yet, so it stays one step back (WCW-251).
 */
function compareNext(t: Together, me: Person | undefined, result = "") {
  const today = todayISO(), after = addDays(lastDay(t), 1);
  const next = extendTogether(t, after > today ? after : today, me ?? null);
  const ideas = next.ideas ?? [];
  editDraft = { span: next.span ?? "week", week: next.week, marks: me ? withMarks({}, daysOf(next), next.people[0].free) : {}, ideas: [], asked: { ideas, votes: ideas.map((_, i) => !!me?.votes?.[i]) }, name: me?.name ?? nameToFill(), fresh: true, ...(result ? { back: true } : {}) };
  leftResult = result;
  haptic("tap");
  setHash("", !!result);
}
/**
 * Whoever answered has marked these days already, so their own link for somebody else starts with them (WCW-263). It asked
 * for all of it again, on a page they had to find first. The result stays one step back.
 */
function askSomeoneElse(t: Together, me: Person, result: string) {
  const today = todayISO();
  editDraft = { span: t.span ?? "week", week: t.week > today ? t.week : today, marks: withMarks({}, daysOf(t), me.free), ideas: [], name: me.name, fresh: true, mine: true, back: true };
  leftResult = result;
  haptic("tap");
  setHash("", true);
}
/** How many people are in one link on this phone: the third and the fourth say whether a group gets anywhere (WCW-263). */
function countGroup(before: number, after: number) {
  if (before < 3 && after >= 3) countStep("three_in");
  if (before < 4 && after >= 4) countStep("four_in");
}
const nextLabel = (t: Together) => ((t.span ?? "week") === "week" ? tr("Compare next week") : tr("Compare later days"));
/** /t?preview=1#… shows the sender exactly what the person they send it to will see. */
const isPreview = () => {
  try {
    return new URLSearchParams(window.location.search).get("preview") === "1";
  } catch {
    return false;
  }
};
/** "Europe/Prague": the grid's mornings and evenings are the viewer's own clock. */
const zoneName = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone?.replace(/_/g, " ") ?? "";
  } catch {
    return "";
  }
};
/** Scrolls a field that needs fixing into view (above the sticky button) and puts the cursor in it. */
function showProblem(el: HTMLElement | null) {
  if (!el) return;
  el.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  if (el instanceof HTMLInputElement) el.focus({ preventScroll: true });
}
/**
 * What a link opens to: itself, or what this phone knows came of it, one's own newest times included. The preview stays
 * what the other person sees, and the link "Get my link" has just made stays itself until something came of it: the same
 * times may go to a second person, whatever the first one answered (WCW-252).
 */
function openedAs(hash: string): string {
  if (!hash || isPreview() || isFresh(hash)) return hash;
  const known = knownSince(hash) ?? hash;
  return withMyNewest(known) ?? known;
}
const sameName = (a: string, b: string) => !!a && a.toLowerCase() === b.toLowerCase();
/**
 * While this part is on screen the analytics question steps aside, so it never lies over the button
 * in it (WCW-214, WCW-239). Held from the first moment: the observer only answers a frame later.
 */
function useConsentAside(part: React.RefObject<HTMLElement | null>, on = true) {
  useEffect(() => {
    const el = part.current;
    if (!on || !el || typeof IntersectionObserver === "undefined") return;
    let release: (() => void) | null = holdConsent();
    const io = new IntersectionObserver((entries) => {
      const onScreen = entries[entries.length - 1].isIntersecting;
      if (onScreen && !release) release = holdConsent();
      else if (!onScreen && release) { release(); release = null; }
    });
    io.observe(el);
    return () => { io.disconnect(); release?.(); };
  }, [part, on]);
}
/** In the sender's language, so the preview in the chat reads like the message around it (WCW-211), and of the kind the link is (WCW-263). */
const linkFor = (code: string) => {
  const t = decodeTogether(code);
  return `${window.location.origin}${langPath(activeLang())}${togetherPath(t && linkKind(t, Date.now()))}#${code}`;
};

/**
 * Share sheet, else the clipboard. `onDone` runs only when the link really went to one of them (not on Cancel), and says which.
 * `onRefused`: the phone allowed neither, and there is no link on this screen to copy by hand.
 */
async function shareLink(text: string, url: string, onDone?: (how: Went) => void, onRefused?: () => void): Promise<string> {
  if (navigator.share) {
    try {
      await navigator.share({ text, url });
      onDone?.("shared");
      return "";
    } catch (e) {
      if ((e as DOMException)?.name === "AbortError") return "";
    }
  }
  try {
    await navigator.clipboard.writeText(`${text} ${url}`);
    onDone?.("copied");
    return tr("Link copied. Paste it into your chat.");
  } catch {
    onRefused?.();
    return onRefused ? "" : tr("Couldn’t open sharing. Copy the link below instead.");
  }
}

/** Texts shown before the script runs on a page built in one language (/cs/t…). */
export interface BeforeTexts { lang: string; title: string; lead: string; promises: string[]; open: string; openShort: string; foot: string; privacy: string }

export function FreeTogether({ before }: { before?: BeforeTexts } = {}) {
  const at = useHash();
  const [link, hash] = useMemo(() => (at === null ? ["", null] : [at.slice(0, at.indexOf("#")), openedAs(at.slice(at.indexOf("#") + 1))]), [at]);
  // The address is the link on the screen: the browser's own Share and a reload take it from there. The step back stays the same one (WCW-252).
  useEffect(() => {
    if (hash && window.location.hash !== `#${hash}`) history.replaceState(null, "", `${window.location.pathname}${window.location.search}#${hash}`);
  }, [at, hash]);
  const [round, setRound] = useState(0);
  const now = useNow();
  // Re-renders the page when its language arrives; English while hydrating (WCW-099).
  const { tr } = useI18n();
  // Until it has arrived the page waits: with the words it was built with, or, tapped from a website page,
  // with none, so a Czech visitor never reads English for a second (WCW-252).
  const langReady = useLangReady();
  const [tapped] = useState(at !== null);
  const [begun, setBegun] = useState(false); // from then on a change of language only changes the words
  if (langReady && at !== null && !begun) setBegun(true);
  // Tab title in the page language (funnel brief P2: a title per screen).
  useDocTitle(`${tr("When are we free?")} · Free Together · ${BRAND.name}`);
  // P0-1: what a link opens to before the script runs (and what the prerendered HTML holds):
  // who this is for, how long it takes, that no account is needed. The privacy line is the footer.
  if (hash === null || !(begun || langReady)) {
    if (tapped) return <Shell before={before} quiet><div className="ft-fallback"><Waiting /></div></Shell>;
    return (
      <Shell before={before}>
        <div className="ft-fallback" lang={before?.lang}>
          <p className="ft-kicker">Free Together</p>
          <h1>{before?.title ?? tr("When are we both free?")}</h1>
          <p className="ft-lead">{before?.lead ?? tr("Got a link from someone? Tap when you’re usually free and see your overlap.")}</p>
          <ul className="ft-promise">
            {(before?.promises ?? [tr("Answer in 10 seconds"), tr("No account, no app"), tr("Their times stay hidden until you answer")]).map((x) => <li key={x}>{x}</li>)}
          </ul>
          <Waiting />
        </div>
      </Shell>
    );
  }
  if (!hash) return <Create key={round} now={now} onNext={() => setRound(round + 1)} />;
  const t = decodeTogether(hash);
  if (!t) return <Problem title={tr("This link looks damaged")} body={tr("Part of it may have been cut off when it was copied. Ask for the link again, or start your own.")} />;
  if (isOver(t, nightDay(now))) return <Problem title={tr("This week is over")} body={tr("Free time changes every week, so these links do too. Start a fresh one for the week ahead.")} />;
  // Nobody has answered and every time in it has passed: an answer could find nothing any more (WCW-247).
  if (t.people.length === 1 && t.people[0].free.some(Boolean) && !ahead(t, now).people[0].free.some(Boolean)) {
    // Whoever sent it has nobody to ask for a fresh one, but times to go on with (WCW-251).
    if (sameName(t.people[0].name, savedName())) return <Problem title={tr("These times have passed")} body={tr("Every free time in this link is over by now. Look at new days: your own times come along.")} label={nextLabel(t)} onNext={() => compareNext(t, t.people[0])} />;
    return <Problem title={tr("These times have passed")} body={tr("Every free time in this link is over by now. Ask for a fresh link, or start your own.")} />;
  }
  // Every link opened in this tab starts from its own beginning, also another one of the same conversation (WCW-248, WCW-251).
  return <Linked key={link} t={t} code={hash} now={now} />;
}

function Shell({ children, before, quiet }: { children: React.ReactNode; before?: BeforeTexts; quiet?: boolean }) {
  const { tr, trc, trNode } = useI18n();
  const words = quiet ? { visibility: "hidden" as const } : undefined;
  return (
    <div className="ft site">
      <header className="ft-top">
        <Link href="/" className="ft-logo" aria-label={tr("{brand} home", { brand: BRAND.name })}>
          <img src="/brand/mark.svg" alt="" width={34} height={29} />
          <span>{BRAND.wordmark}</span>
        </Link>
        {/* Short label under 420 px: "Отвори приложението" pushed the page past 320 px (design gate 2026-12-16). */}
        <Link prefetch={false} href="/app" className="chip ft-open" style={words} aria-label={before?.open ?? tr("Open app")}>
          <span className="ft-open-long">{before?.open ?? tr("Open app")}</span>
          <span className="ft-open-short">{before?.openShort ?? trc("button, short for Open app", "Open")}</span>
        </Link>
      </header>
      <main className="ft-main" id="main">{children}</main>
      <footer className="ft-foot" style={words}>
        {before ? <>{before.foot} <Link href="/privacy">{before.privacy}</Link></> : trNode("Your week stays inside the link. {brand} stores nothing about it. {privacy}", { brand: BRAND.name, privacy: <Link href="/privacy">{tr("Privacy")}</Link> })}
      </footer>
    </div>
  );
}

function Problem({ title, body, label = tr("Start a new link"), onNext = () => setHash("") }: { title: string; body: string; label?: string; onNext?: () => void }) {
  return (
    <Shell>
      <h1>{title}</h1>
      <p className="ft-lead">{body}</p>
      <button type="button" className="btn block" onClick={onNext}>{label}</button>
    </Shell>
  );
}

const SPAN_LABEL: Record<Span, string> = { week: msg("1 week"), fortnight: msg("2 weeks"), weekends: msg("Weekends") };
const SUGGESTIONS = [msg("Dinner"), msg("Drinks"), msg("Cinema"), msg("A walk")];
const titleFor = (span: Span, later: string) =>
  later ? tr("When are we both free, {days}?", { days: later }) : span === "weekends" ? tr("Which weekend works for us?") : span === "fortnight" ? tr("When are we both free in the next two weeks?") : tr("When are we both free this week?");

/** `onNext`: the card moved on to later days, so this screen starts again with them. */
function Create({ now, onNext }: { now: number; onNext: () => void }) {
  const [held] = useState(() => { const d = editDraft ?? heldDraft(); editDraft = null; return d; });
  const draft = held?.begun ? null : held;
  // A link about days to come keeps them when its times are edited (WCW-248).
  const [week] = useState(() => { const today = todayISO(); return draft && draft.week > today ? draft.week : today; });
  // No analytics question over the week being filled in: on a phone the card covered the grid and
  // "Get my link" (live check 2026-12-22). It waits for the finished link, like it does for an answer.
  useEffect(() => holdConsent(), []);
  const [span, setSpan] = useState<Span>(held?.span ?? "week");
  const days = spanDays(week, span);
  const later = week > isoFromMs(now) ? spanWords(days) : "";
  const [name, setName] = useState(() => held?.name ?? nameToFill());
  const ended = endedBlocks(days, now);
  const [marks, setMarks] = useState<DayMarks>(() => held?.marks ?? {});
  const free = marksOf(marks, days).map((f, i) => f && !ended[i]);
  const setFree = (f: boolean[]) => setMarks((m) => withMarks(m, days, f));
  const [ideas, setIdeas] = useState<string[]>(held?.ideas ?? []);
  const asked = draft?.asked?.ideas ?? [];
  const [votes, setVotes] = useState<boolean[]>(draft?.asked?.votes ?? []);
  const [typed, setTyped] = useState("");
  useEffect(() => {
    if (draft) holdDraft({ ...draft, span, week, marks, name, ideas, ...(draft.asked ? { asked: { ...draft.asked, votes } } : {}) });
    else if (held || span !== "week" || Object.keys(marks).length || ideas.length || name !== nameToFill()) holdDraft({ span, week, marks, name, ideas, begun: true });
  }, [held, draft, span, week, marks, name, ideas, votes]);
  const [error, setError] = useState("");
  const [bad, setBad] = useState<"name" | "times" | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  // WCW-204: the example overlap, before anything is marked (also opens from /t?example).
  const [sample, setSample] = useState(() => !held && new URLSearchParams(window.location.search).has("example"));
  const openSample = () => { haptic("select"); setSample(true); window.scrollTo({ top: 0 }); };
  const makeMine = () => {
    haptic("tap");
    countSample("sample_convert");
    setSample(false);
    // One tap from the example to your own (empty) week: nothing of the example is carried over.
    requestAnimationFrame(() => gridRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
  };
  // Another range shows other days; what is marked stays with its day (WCW-247).
  const pickSpan = (next: Span) => {
    if (next === span) return;
    setSpan(next);
    haptic("select");
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const n = cleanName(name);
    if (!free.some(Boolean)) { setBad("times"); showProblem(gridRef.current); return setError(tr("Tap at least one time you’re free.")); }
    if (!n) { setBad("name"); showProblem(nameRef.current); return setError(tr("Add your name (or a nickname) so they know who it’s from.")); }
    setBad(null);
    saveName(n);
    keepMarked(withMarks(marks, days, free), asked.length);
    const newLink = !draft || draft.fresh;
    if (newLink) countStep("link_made");
    // One's own link after answering somebody else's: whether the loop goes round (WCW-263).
    if (newLink && hasAnswered()) countStep("own_link");
    // WCW-195 homepage demo A/B: the landing arm (demo or control) that sent this visitor here.
    const arm = landingArm();
    if (newLink && arm && FUNNEL_COUNT_ON) countStep(ARM_LINK[arm]);
    // WCW-050: links made after arriving from the /shifts landing test.
    if (new URLSearchParams(window.location.search).get("from") === "shifts") countStep("shifts_link_made");
    // The sender is in for every idea they put on the card, also the one still in the box. Those that came along keep their own vote (WCW-251).
    const base = withIdeas({ v: 1, week, span, people: [{ name: n, free }] }, [...asked, ...ideas, typed]);
    const t: Together = { ...base, people: base.people.map((p) => ({ ...p, votes: base.ideas && votesWith(base.ideas, votes, [...ideas, typed]) })) };
    if (draft?.was) noteCorrected(draft.was, t);
    const code = encodeTogether(t);
    noteMade(code, draft?.was ? encodeTogether(draft.was) : "", { came: asked.length });
    noteFresh(code);
    setHash(code);
  };
  if (sample) return <Sample days={days} ended={ended} onMine={makeMine} />;
  return (
    <Shell>
      <p className="ft-kicker">Free Together</p>
      <h1>{titleFor(span, later)}</h1>
      {draft?.back && <button type="button" className="ft-linkbtn ft-sample-open" onClick={() => { moved = true; history.back(); }}>{tr("Back to the result")}</button>}
      <p className="ft-lead">{draft?.mine && free.some(Boolean) ? tr("Your free times are filled in. Check them, then get your link.") : draft?.fresh && free.some(Boolean) ? tr("Your free times are copied over by weekday. Check them, then get the new link.") : tr("Tap your free times, send the link, get your overlap back. No sign-up.")}</p>
      {!draft && !free.some(Boolean) && (
        <button type="button" className="ft-linkbtn ft-sample-open" onClick={openSample} data-testid="sample-open">{tr("See an example first")}</button>
      )}
      {!draft?.fresh && <LinkStatusCard now={now} onNext={onNext} />}
      <form className="ft-form" onSubmit={submit} noValidate>
        <div className="ft-span" role="radiogroup" aria-label={tr("How far ahead")}>
          {SPANS.map((sp) => (
            <button key={sp} type="button" role="radio" aria-checked={span === sp} className="ft-span-opt" onClick={() => pickSpan(sp)}>{tr(SPAN_LABEL[sp])}</button>
          ))}
        </div>
        <div ref={gridRef} className={bad === "times" ? "ft-needs" : undefined}>
          <WeekPicker days={days} free={free} ended={ended} onChange={(f) => { setFree(f); if (bad === "times") { setBad(null); setError(""); } }} />
        </div>
        {/* What the link needs comes first; what it is for is optional and stood between the week and the name (WCW-249). */}
        <label className={bad === "name" ? "ft-field ft-needs" : "ft-field"}>
          <span>{tr("Your name")}</span>
          <input ref={nameRef} value={name} onChange={(e) => { setName(e.target.value); if (bad === "name") { setBad(null); setError(""); } }} maxLength={24} autoComplete="given-name" placeholder={tr("e.g. Alex")} aria-invalid={bad === "name" || undefined} />
        </label>
        <IdeasPicker ideas={asked} votes={votes} onVotes={setVotes} added={ideas} onAdded={setIdeas} typed={typed} onTyped={setTyped} />
        <SubmitBar free={free} ended={ended} error={error} label={draft && !draft.fresh ? tr("Update my link") : tr("Get my link")} icon="arrowRight" />
      </form>
    </Shell>
  );
}

function WeekPicker({ days, free, ended, onChange }: { days: string[]; free: boolean[]; ended: boolean[]; onChange: (f: boolean[]) => void }) {
  // One-tap fills for the usual answers; tapping again clears them. A day or a column name fills it too.
  const open = (blocks: number[]) => blocks.filter((i) => !ended[i]);
  const evenings = open(days.map((_, d) => d * 4 + 2));
  const allWeekend = days.every((iso) => [0, 6].includes(parseISODate(iso).getDay()));
  const weekend = allWeekend ? [] : open(days.flatMap((iso, d) => ([0, 6].includes(parseISODate(iso).getDay()) ? [0, 1, 2, 3].map((k) => d * 4 + k) : [])));
  const fill = (blocks: number[]) => {
    const on = !blocks.every((i) => free[i]);
    const next = free.slice();
    blocks.forEach((i) => (next[i] = on));
    haptic(on ? "tap" : "select");
    onChange(next);
  };
  const pressed = (blocks: number[]) => blocks.length > 0 && blocks.every((i) => free[i]);
  const [rota, setRota] = useState(false);
  return (
    <fieldset className="ft-pick">
      <legend>{tr("When are you free?")} <span className="ft-muted">{tr("Tap a day or a column to fill it.")}</span></legend>
      <div className="ft-quick" role="group" aria-label={tr("Quick fill")}>
        {evenings.length > 0 && <button type="button" className="chip" aria-pressed={pressed(evenings)} onClick={() => fill(evenings)}>{tr("Every evening")}</button>}
        {weekend.length > 0 && <button type="button" className="chip" aria-pressed={pressed(weekend)} onClick={() => fill(weekend)}>{days.length > 7 ? tr("Weekends") : tr("The weekend")}</button>}
        <button type="button" className="chip" aria-expanded={rota} aria-controls="ft-rota" onClick={() => { haptic("select"); setRota(!rota); }} data-testid="rota-open">
          <Icon name="repeat" size={16} /> {tr("From my rota")}
        </button>
        {free.some(Boolean) && <button type="button" className="chip" onClick={() => { haptic("select"); onChange(emptyWeek(free.length)); }}>{tr("Clear")}</button>}
      </div>
      {rota && <RotaFill days={days} onFill={(f) => { onChange(f.map((on, i) => on && !ended[i])); setRota(false); }} />}
      <WeekGrid days={days} free={free} ended={ended} onChange={onChange} />
      {zoneName() && <p className="ft-muted ft-zone">{tr("Mornings and evenings are each person’s own local time. Yours: {zone}.", { zone: zoneName() })}</p>}
    </fieldset>
  );
}

/**
 * WCW-204 rota templates: pick your rota and the day the whole pattern last started, and the week
 * fills in (sleep-aware: no mornings after nights). Fills the grid only; every block stays
 * tappable afterwards, and nothing about the rota is kept or sent.
 */
function RotaFill({ days, onFill }: { days: string[]; onFill: (free: boolean[]) => void }) {
  const list = templates();
  const [id, setId] = useState<TemplateId>("pitman");
  const r = rotationById(id)!;
  const starts = startOptions(r, days[0]);
  const [start, setStart] = useState(days[0]);
  const startOk = starts.includes(start) ? start : days[0];
  // It opens clear of the button that stays at the bottom, which lay over its last lines (WCW-249).
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.scrollIntoView({ block: "nearest", behavior: prefersReducedMotion() ? "auto" : "smooth" }); }, []);
  const fill = () => {
    haptic("tap");
    countSample("template_use");
    onFill(templateFree(r, startOk, days));
  };
  return (
    <div ref={box} className="ft-rota" id="ft-rota" data-testid="rota-fill">
      <label className="ft-field">
        <span>{tr("Your rota")}</span>
        <select value={id} onChange={(e) => { if (isTemplateId(e.target.value)) setId(e.target.value); }}>
          {list.map((t) => <option key={t.id} value={t.id}>{tr(t.label)}</option>)}
        </select>
      </label>
      <p className="ft-muted">{tr(r.hint)}</p>
      {starts.length > 0 && (
        <label className="ft-field">
          <span>{tr("Day this pattern last started")}</span>
          <select value={startOk} onChange={(e) => setStart(e.target.value)}>
            {starts.map((d) => <option key={d} value={d}>{fmtDateLong(d)}</option>)}
          </select>
        </label>
      )}
      <button type="button" className="btn block" onClick={fill}>{tr("Fill my week")}</button>
      <p className="ft-muted">{tr("Free evenings after day shifts, afternoons before nights, no mornings after them. Change any block after.")}</p>
    </div>
  );
}

/**
 * WCW-204 sample: what an overlap looks like, from two fictional rotas, before you mark anything.
 * Clearly an example (kicker, label, note), never written to a link, a draft or a space.
 */
function Sample({ days, ended, onMine }: { days: string[]; ended: boolean[]; onMine: () => void }) {
  const { counts } = sampleOverlap(days);
  const shared = counts.map((n, i) => n === SAMPLE_PEOPLE.length && !ended[i]);
  const best = topWindows(shared, 1, days)[0];
  const headRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    countSample("sample_view");
    headRef.current?.focus();
  }, []);
  return (
    <Shell>
      <section className="ft-sample" aria-labelledby="ft-sample-h" data-testid="sample">
        <p className="ft-kicker"><span className="ft-sample-badge">{tr("Example")}</span></p>
        <h1 id="ft-sample-h" ref={headRef} tabIndex={-1}>{tr("This is what an overlap looks like")}</h1>
        <p className="ft-lead">{tr("Two example weeks, not real people. Lime is when both are free.")}</p>
        <ul className="ft-sample-who">
          {SAMPLE_PEOPLE.map((p) => <li key={p.rota}>{tr(p.label)}</li>)}
        </ul>
        {best && (
          <div className="ft-bestbet">
            <p className="ft-kicker">{tr("Best bet")}</p>
            <p className="ft-bestbet-when">{windowLabel(days, best)}</p>
          </div>
        )}
        <WeekGrid days={days} counts={counts} total={SAMPLE_PEOPLE.length} ended={ended} reveal />
        <button type="button" className="btn block" onClick={onMine} data-testid="sample-mine">{tr("Make my own link")} <Icon name="arrowRight" size={18} /></button>
        <p className="ft-muted">{tr("Your link starts empty. Nothing from the example goes into it.")}</p>
      </section>
    </Shell>
  );
}

const CHIP_LABEL: Record<AnswerChip, string> = {
  evenings: msg("Evenings"),
  weekend: msg("The weekend"),
  mornings: msg("Mornings"),
  afternoons: msg("Afternoons"),
  late: msg("Late nights"),
};

/**
 * The 10-second answer (roadmap A1): big chips for when you're usually free, any mix of
 * them; the grid ("Pick exact days") is there for anyone who wants to be precise.
 */
function QuickAnswer({ days, ended, free, chips, onChange, onExact }: { days: string[]; ended: boolean[]; free: boolean[]; chips: AnswerChip[]; onChange: (c: AnswerChip[]) => void; onExact: () => void }) {
  const offered = chipsFor(days, ended), marked = free.filter(Boolean).length;
  const on = (c: AnswerChip) => chips.includes(c);
  const toggle = (c: AnswerChip) => {
    haptic(on(c) ? "select" : "tap");
    onChange(on(c) ? chips.filter((x) => x !== c) : [...chips, c]);
  };
  return (
    <fieldset className="ft-pick ft-answer">
      <legend>{tr("When are you usually free?")} <span className="ft-muted">{tr("Pick any that fit.")}</span></legend>
      <div className="ft-answer-chips" role="group" aria-label={tr("Quick answer")}>
        {offered.map((c) => (
          <button key={c} type="button" className="ft-answer-chip" aria-pressed={on(c)} onClick={() => toggle(c)}>
            <span>{tr(CHIP_LABEL[c])} <small>{datesOf(days, chipBlocks(days, c).filter((i) => !ended[i]))}</small></span>
            {on(c) && <Tick />}
          </button>
        ))}
      </div>
      <button type="button" className="ft-linkbtn ft-exact" onClick={onExact}>{marked ? trn(marked, "Check the {n} time you marked", "Check the {n} times you marked") : tr("Pick exact days instead")}</button>
      {zoneName() && <p className="ft-muted ft-zone">{tr("Mornings and evenings are each person’s own local time. Yours: {zone}.", { zone: zoneName() })}</p>}
    </fieldset>
  );
}

/**
 * What to do together (WCW-144, Plamen's idea): the sender can put a few ideas on the link,
 * everyone who answers taps the ones they're up for and can add their own. All of it rides
 * in the link like the times, so there is still no sign-up and no group-chat back and forth.
 */
function IdeasPicker({ ideas, votes, onVotes, added, onAdded, typed: draft, onTyped: setDraft }: { ideas: string[]; votes: boolean[]; onVotes: (v: boolean[]) => void; added: string[]; onAdded: (a: string[]) => void; /** still in the box: the form takes it along, "Add" or not (WCW-251) */ typed: string; onTyped: (s: string) => void }) {
  const total = ideas.length + added.length;
  const full = total >= MAX_IDEAS;
  const add = (raw: string) => {
    const text = cleanIdea(raw);
    const on = (list: string[]) => list.some((i) => i.toLowerCase() === text.toLowerCase());
    // On the list already: whoever writes it is in for it (WCW-251).
    if (on(ideas)) { haptic("tap"); onVotes(votesWith(ideas, votes, [text])); return setDraft(""); }
    if (!text || full || on(added)) return setDraft("");
    haptic("tap");
    onAdded([...added, text]);
    setDraft("");
  };
  const fresh = ideas.length === 0;
  // WCW-204: while typing, ideas from the library that match (in the page's language).
  const found = full ? [] : searchIdeas(draft, (k) => tr(k), [...ideas, ...added]);
  return (
    <fieldset className="ft-pick ft-ideas">
      <legend>
        {fresh ? tr("What for?") : tr("What should we do?")}{" "}
        <span className="ft-muted">{fresh ? tr("Optional. Friends can add theirs and vote.") : tr("Tap what you’re up for, or add your own.")}</span>
      </legend>
      {total > 0 && (
        <ul className="ft-idea-list">
          {ideas.map((idea, i) => (
            <li key={idea}>
              <button type="button" className="ft-idea" aria-pressed={!!votes[i]} onClick={() => { const next = votes.slice(); next[i] = !votes[i]; haptic(next[i] ? "tap" : "select"); onVotes(next); }}>
                <span>{idea}</span>
                {votes[i] && <Tick />}
              </button>
            </li>
          ))}
          {added.map((idea) => (
            <li key={idea}>
              <span className="ft-idea is-mine" aria-pressed="true">
                <span>{idea}</span>
                <button type="button" className="ft-idea-x" aria-label={tr("Remove {idea}", { idea })} onClick={() => onAdded(added.filter((a) => a !== idea))}>
                  <Icon name="x" size={14} />
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {!full && (
        <div className="ft-copy">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(draft); } }}
            maxLength={MAX_IDEA}
            aria-label={tr("Add an idea")}
            placeholder={tr("e.g. Bowling")}
            enterKeyHint="done"
          />
          <button type="button" className="chip" onClick={() => add(draft)} disabled={!draft.trim()}>
            <Icon name="plus" size={16} /> {tr("Add")}
          </button>
        </div>
      )}
      {found.length > 0 && (
        <div className="ft-quick" role="group" aria-label={tr("Matching ideas")} data-testid="idea-matches">
          {found.map((text) => (
            <button key={text} type="button" className="chip" onClick={() => { countSample("idea_search"); add(text); }}>{text}</button>
          ))}
        </div>
      )}
      {total === 0 && !found.length && (
        <div className="ft-quick" role="group" aria-label={tr("Ideas")}>
          {SUGGESTIONS.map((sg) => (
            <button key={sg} type="button" className="chip" onClick={() => add(tr(sg))}>{tr(sg)}</button>
          ))}
        </div>
      )}
    </fieldset>
  );
}

function Tick() {
  return (
    <svg className="ft-tick" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

/** Stays at the bottom of the screen while you tap down the week, with how many times are marked. */
function SubmitBar({ free, ended, error, label, icon, disabled = false }: { free: boolean[]; ended: boolean[]; error: string; label: string; icon: "arrowRight" | "sparkles"; disabled?: boolean }) {
  const marked = free.filter(Boolean).length;
  return (
    <div className="ft-bar">
      {error && <p className="error" role="alert">{error}</p>}
      <button type="submit" className="btn block ft-go" disabled={disabled}>{label} <Icon name={icon} size={18} /></button>
      <p className="ft-muted" aria-live="polite">{marked === 0 ? tr("Nothing marked yet.") : tr("{n} of {total} times marked free.", { n: marked, total: ended.filter((x) => !x).length })}</p>
    </div>
  );
}

function Linked({ t, code, now }: { t: Together; code: string; now: number }) {
  const [me] = useState(savedName);
  const [preview] = useState(isPreview);
  // The name this answer was given under, whatever the phone's owner calls themselves on a link of their own since (WCW-263).
  const inLink = t.people.some((p) => sameName(p.name, nameIn(t, code) ?? me));
  // The answer or the changed times made on this phone that hadn't gone back when this screen began: nobody else has them (WCW-251).
  // One that was only copied may still wait to be pasted, so it can go again (WCW-252).
  const [unsent, setUnsent] = useState(() => { const m = madeHere(code); return m && m.went !== "shared" && t.people.length > 1 ? code : ""; });
  // Whoever answered and found no room any more sees when it works without them, not a question they can't answer (WCW-263).
  const [view, setView] = useState<"answer" | "add" | "edit" | "result">(() => (preview ? "answer" : heldEdit(code) ? "edit" : inLink || unsent || leftResult === code || (t.people.length >= MAX_PEOPLE && answeredBefore(t)) ? "result" : "answer"));
  const [reveal, setReveal] = useState(false);
  // How this very link left the phone, if it did: kept here, so looking at the times again doesn't forget it (WCW-248).
  const [went, setWent] = useState<{ code: string; how: Went } | null>(() => { const m = madeHere(code); return m?.went ? { code, how: m.went } : null; });
  useEffect(() => {
    // Somebody who isn't in it, once in this tab, and never on the phone it went out from (WCW-252).
    // Nor for whoever answered it already and now opens somebody else's answer to it (WCW-263).
    if (!inLink && !preview && !sentHere(t) && answeredBefore(t)?.link !== linkKey(t) && firstLook(t)) countStep("link_opened", true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the link this screen opened with
  }, [inLink, preview]);
  // WCW-157: an answer coming back ends the wait for the link this phone sent.
  useEffect(() => {
    if (!preview) noteOpened(t, code);
  }, [t, code, preview]);
  if (preview) return <Answer t={t} now={now} initialName="" preview code={code} onDone={() => {}} />;
  // Whoever answered here under a name they put right since, on another link, is that person in this one (WCW-253).
  const kept = madeHere(code), own = nameIn(t, code) ?? savedName();
  // Answers that came back one by one, put together after a tap: news for everybody, until it goes (WCW-263).
  const join = (c: string, n: number) => {
    countGroup(t.people.length, n);
    noteJoined(c, code, t.people.find((p) => sameName(p.name, own))?.name);
    setUnsent(c);
    setHash(c);
    setReveal(true);
    setView("result");
  };
  const apart = () => {
    const back = takeApart(code), m = back ? madeHere(back) : null;
    if (!back) return;
    haptic("select");
    setUnsent(m && m.went !== "shared" ? back : "");
    setWent(m?.went ? { code: back, how: m.went } : null);
    setReveal(false);
    setHash(back);
  };
  const made = (next: Together, news: boolean, mine: { me?: string; isNew?: true }) => {
    const c = encodeTogether(next);
    countGroup(t.people.length, next.people.length);
    noteCorrected(t, next);
    if ((news || unsent === code) && c !== code) { noteMade(c, code, mine); setUnsent(c); }
    setHash(c);
    setReveal(true);
    setView("result");
  };
  if (view === "answer" || view === "add") {
    // Whoever looked at the result first has only "Add someone else" to answer with: until this phone's owner is in the link, it is theirs (WCW-251).
    const other = view === "add" && t.people.some((p) => sameName(p.name, own));
    // The questions, answered on the phone that made the link: its sender under another name, not somebody's answer (WCW-252).
    const mine = nameToFill();
    // The same person asked about the same days before: those times are filled in. To the very same link it isn't one more answer (WCW-263).
    const gave = other ? null : answeredBefore(t);
    const again = gave?.link === linkKey(t) || (view === "answer" && (sentHere(t) || !!madeHere(code)));
    return (
      <Answer
        t={t}
        now={now}
        gave={gave}
        initialName={other || t.people.some((p) => sameName(p.name, mine)) ? "" : mine}
        other={other}
        guest={view === "add"}
        again={again}
        onDone={(next, mine) => {
          if (!again) countStep("answered");
          // Somebody added on the phone that sent the link: it is where it belongs (WCW-239).
          made(next, !sentHere(t), mine ? { me: mine, isNew: true } : {});
        }}
        // Whoever is filled in already is one tap from a result with them in it; this way led to one without (WCW-263).
        onSkip={t.people.length >= 2 && !(view === "answer" && gave && t.people.length < MAX_PEOPLE) ? () => setView("result") : undefined}
      />
    );
  }
  if (view === "edit") {
    return (
      <Answer
        t={t}
        now={now}
        initialName={own}
        code={code}
        editing
        renames={unsent === code && !!kept?.isNew}
        // Times changed on this phone are news for the others too, whoever made the link (WCW-248).
        onDone={(next, mine) => made(next, true, mine ? { me: mine } : {})}
        onSkip={() => { holdEdit(); setReveal(false); setView("result"); }}
      />
    );
  }
  // `key`: another link is another result, so its heading is read out when answers were put together or taken apart.
  return <Result key={code} t={t} code={code} own={own} now={now} reveal={reveal} owes={unsent === code} went={went?.code === code ? went.how : null} onWent={(how) => { noteWent(code, how); setWent({ code, how }); }} onEdit={() => { window.scrollTo(0, 0); setView("edit"); }} onAnswer={t.people.length === 1 && !madeHere(code) && !sentHere(t) ? () => { window.scrollTo(0, 0); setView("answer"); } : undefined} onAdd={t.people.length < MAX_PEOPLE ? () => { setReveal(false); setView("add"); } : undefined} joined={kept?.apart !== undefined} onJoin={join} onApart={canTakeApart(kept) ? apart : undefined} />;
}

/** Whose answer to this link is in progress on this phone. */
const draftOf = (link: string, ideas: string[]) => loadDraft(link, undefined, ideas)?.name.toLowerCase();

/**
 * The answer to a link; `editing`: the times this person already has in it, open to change (WCW-248).
 * `other`: somebody else on this phone, which stays its owner's: their name isn't kept as "me" (WCW-251).
 * `renames`: nobody else has seen the name yet, so it can still be put right (WCW-253).
 * `guest`: came by "Add someone else", so a new name isn't the owner's either, as long as the phone knows one.
 */
function Answer({ t, now, initialName, onDone, onSkip, preview = false, editing = false, renames = false, other = false, guest = false, again = false, gave = null, code = "" }: { t: Together; now: number; initialName: string; /** `mine`: the name, when it is the owner's own answer */ onDone: (t: Together, mine?: string) => void; onSkip?: () => void; preview?: boolean; editing?: boolean; renames?: boolean; other?: boolean; guest?: boolean; /** not somebody's first answer, so it isn't counted */ again?: boolean; /** what they answered to this before, on another link (WCW-263) */ gave?: AnswerDraft | null; code?: string }) {
  const nameRef = useRef<HTMLInputElement>(null);
  const [bad, setBad] = useState(false);
  const days = daysOf(t);
  // Roadmap A1: an answer in progress is kept on this phone, so leaving and coming back carries on.
  // Somebody else on this phone has nothing to do with what its owner began for another link (WCW-251).
  const link = linkKey(t), about = draftKey(t);
  const [asked] = useState(() => t.ideas ?? []);
  const [begun] = useState(() => {
    const d = preview || editing ? null : loadDraft(link, other ? undefined : about, asked);
    // For somebody else, what its owner began here is none of theirs (WCW-263).
    return d && other && t.people.some((p) => sameName(p.name, d.name)) ? null : d;
  });
  const [past] = useState(() => (preview || editing || begun ? null : gave));
  const draft = begun ?? past;
  const [before] = useState(() => (editing ? t.people.find((p) => sameName(p.name, initialName)) : undefined));
  const [held] = useState(() => (editing ? heldEdit(code) : null));
  const isMine = (p: Person) => !!before && sameName(p.name, before.name);
  const blocks = days.length * 4;
  const [name, setName] = useState(() => held?.name ?? (draft?.name || initialName));
  // What was tapped: chips (each a set of blocks) and, once "Pick exact days" is open, the grid.
  // Chips first; the day-by-day grid is one tap away (and open if the saved answer used it).
  // An idea of one's own on a link without any is there as well: marks that count are never out of sight (WCW-253).
  const [onGrid] = useState(() => editing || (!!draft?.taps.some(Boolean) && draft.taps.length === blocks) || (!asked.length && !!draft?.added.length));
  const [chips, setChips] = useState<AnswerChip[]>(() => (onGrid ? [] : draft?.chips ?? []));
  const [taps, setTaps] = useState(() => held?.taps ?? before?.free ?? (draft && onGrid ? freeFrom(days, draft.chips, draft.taps.length === blocks ? draft.taps : emptyWeek(blocks)) : emptyWeek(blocks)));
  const ended = endedBlocks(days, now);
  const free = freeFrom(days, chips, taps).map((f, i) => f && !ended[i]);
  // Somebody without a free time last time finds nothing filled in.
  const [some] = useState(() => !!past && free.includes(true));
  const [votes, setVotes] = useState<boolean[]>(() => held?.votes ?? asked.map((idea, i) => (before ? !!before.votes?.[i] : !!draft?.votes.includes(idea))));
  const [added, setAdded] = useState<string[]>(() => held?.added ?? (draft?.added ?? []).slice(0, MAX_IDEAS - asked.length));
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");
  const [exact, setExact] = useState(onGrid);
  const [startedAt] = useState(() => Date.now());
  useEffect(() => {
    if (begun) countStep("answer_resumed");
  }, [begun]);
  // WCW-193: no analytics question over the 10-second answer; it waits for the result.
  useEffect(() => holdConsent(), []);
  // Times that were filled in and not touched are no answer in progress: kept as one, they came back over newer ones (WCW-263).
  const [start] = useState({ name, chips, taps, votes, added });
  const untouched = !!past && JSON.stringify([name, free, votes, added]) === JSON.stringify([start.name, freeFrom(days, start.chips, start.taps).map((f, i) => f && !ended[i]), start.votes, start.added]);
  useEffect(() => {
    if (preview || editing) return;
    if (untouched) return clearDraft(link);
    saveDraft({ link, about, name, chips, taps, votes: asked.filter((_, i) => votes[i]), added, at: Date.now() });
  }, [preview, editing, untouched, link, about, name, chips, taps, asked, votes, added]);
  useEffect(() => {
    if (editing) holdEdit({ code, name, taps, votes, added });
  }, [editing, code, name, taps, votes, added]);
  const who = namesLine(t);
  const one = t.people.length === 1;
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (preview) return;
    const n = cleanName(name);
    if (!n) { setBad(true); showProblem(nameRef.current); return setError(tr("Add your name (or a nickname) so the others know who answered.")); }
    // Also the name this phone knows: whoever answers here isn't in the link yet, and would take the other one's place (WCW-251).
    if ((!editing || renames) && t.people.some((p) => !isMine(p) && sameName(p.name, n))) return setError(tr("Someone in this link is already called {name}. Add an initial, like “{name} B.”", { name: n }));
    if (!before && !t.people.some((p) => sameName(p.name, n)) && t.people.length >= MAX_PEOPLE) return setError(tr("This link already has {n} people, the most it can hold.", { n: MAX_PEOPLE }));
    const owner = nameToFill();
    const mine = !other && !(guest && owner && !sameName(n, owner));
    // Changed times under a name that was put right on another link since don't bring the old one back (WCW-253).
    // Nor does the name that was filled in from an answer before.
    if (mine && n !== before?.name && !(gave && sameName(n, gave.name))) saveName(n);
    // Changed times are the newest there are: what the owner began on somebody else's answer before doesn't come back over them (WCW-263).
    if (!editing || (mine && draftOf(link, asked) === n.toLowerCase())) clearDraft(link);
    if (!editing && !again) {
      // Time to answer, as a bucket only (P0-1): under 10 s stays "answer_fast".
      countStep(answerBucket(Date.now() - startedAt));
      if (!exact) countStep("answer_chips");
    }
    // New ideas first (others get a "no" for them), then this person's votes: theirs plus every idea they added, also the one still in the box.
    const withNew = withIdeas(before ? { ...t, people: t.people.map((p) => (isMine(p) ? { ...p, name: n } : p)) } : t, [...added, typed]);
    onDone(withPerson(withNew, { name: n, free, votes: votesWith(withNew.ideas ?? [], votes, [...added, typed]) }), mine ? n : undefined);
  };
  return (
    <Shell>
      {preview && (
        <div className="ft-preview" role="note">
          <p><b>{tr("Preview: this is what they see.")}</b> {tr("Nothing you tap here is sent.")}</p>
          <a className="btn secondary" href={`/t#${code}`}>{tr("Back to my link")}</a>
        </div>
      )}
      <p className="ft-kicker">Free Together</p>
      <h1>{editing ? tr("Change your times") : one ? tr("{who} wants to know when you’re both free", { who }) : isThisWeek(t, now) ? tr("{who} want to find time this week", { who }) : tr("{who} want to find a time together", { who })}</h1>
      <p className="ft-lead">
        {editing ? tr("When you’re done, send the link again, so the change reaches everyone.") : <>{tr("Tap when you’re usually free. It takes ten seconds.")} {tr("No account, no app.")} {one ? tr("{who}’s times stay hidden until you answer.", { who }) : tr("Their times stay hidden until you answer.")}</>}
      </p>
      {/* The sender in another browser (a chat app's own) isn't known here: their result is one tap away, before the questions (WCW-239). */}
      {onSkip && <button type="button" className="ft-linkbtn ft-sample-open" onClick={onSkip}>{editing ? tr("Back to the result") : tr("Already answered? See the result")}</button>}
      {(begun || held) && <p className="ft-muted ft-resumed" role="status">{tr("Picked up where you left off.")}</p>}
      {/* In a group each answer comes as a link of its own: opening somebody else's asked for everything once more (WCW-263). */}
      {some && <p className="ft-muted ft-resumed" role="status" data-testid="filled-in">{tr("Your times are filled in from your earlier answer. Check them, then see when it works.")}</p>}
      {/* Said before the questions, not after them. */}
      {!preview && !editing && t.people.length >= MAX_PEOPLE && <p className="ft-muted ft-resumed" role="status">{tr("This link already has {n} people, the most it can hold.", { n: MAX_PEOPLE })}</p>}
      <form className="ft-form" onSubmit={submit} noValidate>
        {exact ? (
          <WeekPicker days={days} free={free} ended={ended} onChange={setTaps} />
        ) : (
          // Opening the grid carries everything the chips marked over as taps, so nothing is lost.
          <QuickAnswer days={days} ended={ended} free={free} chips={chips} onChange={setChips} onExact={() => { haptic("select"); setTaps(free); setChips([]); setExact(true); }} />
        )}
        {(t.ideas?.length ?? 0) > 0 && <IdeasPicker ideas={t.ideas!} votes={votes} onVotes={setVotes} added={added} onAdded={setAdded} typed={typed} onTyped={setTyped} />}
        {!t.ideas?.length && exact && <IdeasPicker ideas={[]} votes={[]} onVotes={() => {}} added={added} onAdded={setAdded} typed={typed} onTyped={setTyped} />}
        {(!editing || renames) && (
          <label className={bad ? "ft-field ft-needs" : "ft-field"}>
            <span>{tr("Your name")}</span>
            <input ref={nameRef} value={name} onChange={(e) => { setName(e.target.value); if (bad) { setBad(false); setError(""); } }} maxLength={24} autoComplete="given-name" placeholder={tr("e.g. Sam")} aria-invalid={bad || undefined} />
          </label>
        )}
        <SubmitBar free={free} ended={ended} error={error} label={tr("Show our overlap")} icon="sparkles" disabled={preview} />
      </form>
    </Shell>
  );
}

function Result({ t, code, own, now, reveal, owes, went, onWent, onEdit, onAnswer, onAdd, joined, onJoin, onApart }: { t: Together; code: string; /** the name of this phone's owner in it */ own: string; now: number; reveal: boolean; owes: boolean; went: Went | null; onWent: (how: Went) => void; onEdit: () => void; onAnswer?: () => void; onAdd?: () => void; /** several answers in one, put together on this phone (WCW-263) */ joined: boolean; onJoin: (code: string, people: number) => void; /** while nobody else has it */ onApart?: () => void }) {
  const [status, setStatus] = useState("");
  const headRef = useRef<HTMLHeadingElement>(null);
  const solo = t.people.length < 2;
  const days = daysOf(t);
  const week = (t.span ?? "week") === "week", thisWeek = isThisWeek(t, now);
  // Only what is still to come counts, also when an old link is opened again (WCW-247).
  const live = ahead(t, now);
  const ended = endedBlocks(days, now);
  const v = verdict(live.people, days);
  const shared = sharedBlocks(live.people);
  const counts = shared.map((_, i) => live.people.filter((p) => p.free[i]).length);
  const best = topWindows(shared, 3, days);
  // There was a time, and it is over: that isn't "no time together".
  const missed = v.kind === "none" ? topWindows(sharedBlocks(t.people), 1, days)[0] : undefined;
  const ranked = rankIdeas(t);
  // One tap from the result to a plan in their own calendar, no account (P0-1).
  const planIcs = (w: (typeof best)[number]) => {
    downloadPlanIcs({ id: `together-${t.week}-${w.first}`, spaceId: "", title: ranked[0]?.votes ? `${ranked[0].text}: ${namesLine(t)}` : tr("Together: {names}", { names: namesLine(t) }), ...planTimes(days, w, now), allDay: false, note: tr("Found with {brand} Free Together", { brand: BRAND.name }) });
  };
  // The two hours it puts there are on the button before the tap: "evening" went in as six hours nobody had seen (WCW-252).
  const hours = (of: typeof planTimes, w: (typeof best)[number]) => { const { start, end } = of(days, w, now); return fmtTimeRange(start, end); };
  const [planned, setPlanned] = useState(false);
  // WCW-239: the week lives only in the link, so whoever answered has to send it back: until then the
  // sender sees nothing. That comes first for them, the calendar second (`owes`). Not on the phone that sent the link.
  const me = t.people.findIndex((p) => sameName(p.name, own));
  // Whoever isn't in it answers first; for them the questions are the way in (WCW-263).
  const others = useMemo(() => (me >= 0 || sentHere(t) ? othersWhoAnswered(t) : null), [t, me]);
  const [backStatus, setBackStatus] = useState("");
  // One dark button at a time: the answer goes back first, and from then on, or for whoever has it, keeping it is next (WCW-252).
  const toSend = owes && !went, block = useMemo(() => (solo ? null : keepBlock(getState(), t, me)), [solo, t, me]);
  // Where there is no room to keep it, the calendar is that step: the dark button did nothing but say so (WCW-252).
  const isNext = best.length > 0 && !toSend, keepNext = isNext && !block;
  const [kept] = useState(() => !solo && me >= 0 && !!spaceOfLink(getState(), t, me));
  // For whoever sent the link the one step here is the calendar: on a small phone the analytics question lay over it (WCW-242).
  // The answer opened in the tab the link was made in keeps this component: it starts once there is a best bet.
  const bestRef = useRef<HTMLElement>(null);
  useConsentAside(bestRef, !solo && best.length > 0 && !owes && !planned);

  // WCW-193: the overlap itself on screen (PostHog only, after consent; the counter has result_* steps).
  const hasOverlap = v.kind !== "none" && v.kind !== "solo";
  useEffect(() => {
    if (!hasOverlap) return;
    trackEvent("overlap_shown");
    markAha(); // WCW-205: the Home Screen may be offered from here on

  }, [hasOverlap]);

  useEffect(() => {
    if (!moved) return;
    moved = false;
    headRef.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (!reveal) return;
    if (v.kind !== "none" && v.kind !== "solo") setTimeout(() => celebrate(headRef.current), 450);
  }, [reveal, v.kind]);

  if (solo) {
    const idea = t.ideas?.find((_, i) => t.people[0].votes?.[i]);
    const text = idea
      ? tr("{idea}? Tap when you’re free and vote, no app:", { idea })
      : thisWeek ? tr("When are we both free this week? Tap yours, it takes 10 seconds, no app:")
      : days[0] > isoFromMs(now) ? tr("When are we both free, {days}? Tap yours, it takes 10 seconds, no app:", { days: spanWords(days) })
      : tr("When are we both free? Tap yours, it takes 10 seconds, no app:");
    return (
      <Shell>
        <p className="ft-kicker">{tr("Your link is ready")}</p>
        <h1 ref={headRef} tabIndex={-1}>{tr("Now send it to your person")}</h1>
        <p className="ft-lead">{tr("They tap their times and send the link back to you. That link shows when you’re both free.")}</p>
        {/* Two people of one name: this phone neither made nor sent it, so it may well be the other one's (WCW-251). */}
        {onAnswer && <button type="button" className="ft-linkbtn ft-sample-open" onClick={onAnswer}>{tr("Is this link from someone else? Answer it")}</button>}
        <ShareBox code={code} text={text} label={tr("Send the link")} step="link_sent" setStatus={setStatus} onShared={(how) => noteSent(t, code, how)} />
        <p className="ft-status" aria-live="polite">{status}</p>
        <p className="ft-muted">{tr("Asking a group? Answers can come back one by one. Open each of them here to see when you’re all free.")}</p>
        <Until t={t} now={now} />
        <Summary t={t} now={now} />
        <a className="ft-linkbtn" href={`/t?preview=1#${code}`}>{tr("See what they see")}</a>
        <button type="button" className="ft-linkbtn" onClick={() => setHash("")}>{tr("Start over")}</button>
      </Shell>
    );
  }

  // Without a time together it doesn't promise one (WCW-251).
  const backText = v.kind === "none" ? tr("No time together yet. Here’s when each of us is free:") : !thisWeek ? tr("Here’s when we’re free together:") : t.people.length === 2 ? tr("Here’s when we’re free together this week:") : tr("Here’s when we’re all free this week. Not in yet? Add your times:");
  const toAll = joined || (me === 0 && t.people.length > 2);
  const sendBack = owes && (
    <ShareBox
      code={code} text={backText} label={toAll ? tr("Send it to everyone") : tr("Send it back")} step="result_shared" setStatus={setBackStatus} onShared={onWent} second={best.length === 0 || !toSend}
      note={backStatus || (went === "shared" ? tr("Sent just now.") : went === "copied" ? tr("Link copied. Paste it into your chat.") : toAll ? tr("Nobody else sees this until you send it.") : t.people.length === 2 ? tr("{who} can’t see this until you send it back.", { who: t.people[me === 0 ? 1 : 0].name }) : tr("The others can’t see this until you send it back."))}
    />
  );
  const keepApart = onApart && <button type="button" className="ft-linkbtn" onClick={onApart}>{tr("Keep the answers apart")}</button>;
  return (
    <Shell>
      <p className="ft-kicker">{namesLine(t)}</p>
      <h1 ref={headRef} tabIndex={-1} className={reveal ? "ft-pop" : undefined}>{missed ? tr("Your time together has passed") : verdictText(v, thisWeek)}</h1>
      {/* Each answer to a link comes back as a link of its own. All of them in one is a tap, never by itself: the same times
          may have gone to two people who don't know of each other (WCW-252, WCW-263). */}
      {others && (
        <section className="ft-others" data-testid="others-answered">
          <p>{trn(others.names.length, "{names} answered this link too.", "{names} answered this link too.", { names: list(others.names) })}</p>
          <button type="button" className="btn secondary block" onClick={() => { haptic("tap"); onJoin(others.code, t.people.length + others.names.length); }}>
            <Icon name="users" size={18} /> {tr("Put the answers together")}
          </button>
          <p className="ft-muted">{others.full.length ? tr("There’s no room for {names}: one link holds up to {n} people. Nobody else sees it until you send it.", { names: list(others.full), n: MAX_PEOPLE }) : tr("Everyone goes into one link. Nobody else sees it until you send it.")}</p>
          {others.twice.length > 0 && <p className="ft-muted">{tr("Each name counts once: {names}. Two different people? One of them needs another name.", { names: list(others.twice) })}</p>}
          {others.lost.length > 0 && <p className="ft-muted">{tr("One link holds up to {n} ideas. Left out: {list}.", { n: MAX_IDEAS, list: list(others.lost) })}</p>}
        </section>
      )}
      {best.length > 0 && (
        // P0-1: the best bet comes first, with the one tap that makes it a plan; sign-up waits until after.
        <section ref={bestRef} className="ft-bestbet" aria-labelledby="ft-best" data-testid="best-bet">
          <p className="ft-kicker" id="ft-best">{tr("Best bet")}</p>
          <p className="ft-bestbet-when">{windowLabel(days, best[0], now)}{ranked[0]?.votes ? ` · ${ranked[0].text}` : ""}</p>
          {/* Simplify item 12 (WCW-185): the countdown lives on Today and here, nowhere else. "Evening" is six hours, so it says which (WCW-252). */}
          <p className="ft-muted ft-bestbet-until" data-testid="best-until">{[hours(windowTimes, best[0]), ...(SIMPLIFY ? [untilWindow(days, best[0], now)] : [])].join(" · ")}</p>
          {keepNext && <KeepIt t={t} own={own} now={now} first />}
          {sendBack}
          {keepApart}
          <button type="button" className={keepNext || !isNext ? "btn secondary block ft-planit" : "btn block ft-planit"} onClick={() => { haptic("tap"); planIcs(best[0]); if (!planned) countStep("result_planned"); setPlanned(true); }}>
            <Icon name="calendar" size={18} /> <span>{tr("Plan it: add to my calendar")} <small>{hours(planTimes, best[0])}</small></span>
          </button>
          {planned && <p className="ft-muted" role="status">{toSend ? tr("Added. Send the result back so they have it too.") : tr("Added.")}</p>}
        </section>
      )}
      {missed && <p className="ft-lead">{t.people.length === 2 ? tr("You were both free then: {when}. Compare the days ahead with a fresh link.", { when: windowLabel(days, missed) }) : tr("You were all free then: {when}. Compare the days ahead with a fresh link.", { when: windowLabel(days, missed) })}</p>}
      {v.kind === "none" && !missed && <p className="ft-lead">{week ? tr("That’s okay. Let’s see if next week works better.") : tr("That’s okay. Let’s see if later days work better.")}</p>}
      {/* Nothing to plan here, so the step is on to other days, looked at before anything is sent (WCW-248). */}
      {best.length === 0 && (
        <div className="ft-cardbtns ft-next" data-testid="no-overlap">
          <button type="button" className="btn" onClick={() => compareNext(t, t.people[me], code)}><Icon name="calendar" size={18} /> {nextLabel(t)}</button>
          {me >= 0 && <button type="button" className="btn secondary" onClick={onEdit}>{tr("Edit my times")}</button>}
        </div>
      )}
      {best.length === 0 && sendBack}
      {best.length === 0 && keepApart}

      {ranked.length > 0 && (
        <section className="ft-section" aria-labelledby="ft-what">
          <h2 id="ft-what">{tr("What to do")}</h2>
          <ol className="ft-votes">
            {ranked.map((r, i) => (
              <li key={r.text} className={i === 0 && r.votes > 0 ? "is-top" : undefined}>
                <span className="ft-votes-text">{r.text}</span>
                <span className="ft-votes-n">{tr("{n} of {total} in", { n: r.votes, total: t.people.length })}</span>
                <span className="ft-votes-bar" aria-hidden style={{ "--share": `${(r.votes / t.people.length) * 100}%` } as React.CSSProperties} />
                {r.names.length > 0 && <small className="ft-muted">{r.names.join(", ")}</small>}
              </li>
            ))}
          </ol>
        </section>
      )}

      <WeekGrid days={days} counts={counts} total={t.people.length} ended={ended} reveal={reveal} />
      {/* Without a match it is up there, beside "Compare next week". With one there was no way back to a wrong tap (WCW-252). */}
      {best.length > 0 && me >= 0 && <button type="button" className="ft-linkbtn" onClick={onEdit}>{tr("Edit my times")}</button>}

      {best.length > 1 && (
        <section className="ft-section" aria-labelledby="ft-plan">
          <h2 id="ft-plan">{tr("Other good times")}</h2>
          <ul className="ft-windows">
            {best.slice(1).map((w) => (
              <li key={w.first}>
                <span>{windowLabel(days, w, now)} <small>{hours(planTimes, w)}</small></span>
                <button type="button" className="chip" onClick={() => planIcs(w)}>
                  <Icon name="calendar" size={16} /> {tr("Add to calendar")}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Below what is left to do: a picture to post stood above keeping what it shows (WCW-252). */}
      {best.length > 0 && !keepNext && <KeepIt t={t} own={own} now={now} />}
      <section className="ft-section">
        <Until t={t} now={now} />
        {!owes && <ShareBox code={code} text={backText} label={tr("Share the result")} step="result_shared" setStatus={setStatus} second />}
        {onAdd && <button type="button" className="btn secondary block" onClick={onAdd}>{tr("Add someone else on this phone")}</button>}
        {/* Whoever answered had no way to a link of their own from here (WCW-263). Once their answer has gone. */}
        {me > 0 && !toSend && (
          <>
            <button type="button" className="btn secondary block" onClick={() => askSomeoneElse(t, t.people[me], code)}>{tr("Make my own link")}</button>
            {live.people[me].free.some(Boolean) && <p className="ft-muted">{tr("Ask someone else when they’re free. Your times are filled in already.")}</p>}
          </>
        )}
      </section>
      <p className="ft-status" aria-live="polite">{status}</p>
      {!missed && <CardMaker t={live} setStatus={setStatus} />}
      {best.length === 0 && <KeepIt t={t} own={own} now={now} />}
      {/* WCW-205: only once there is something here to come back to: a week that was kept on this phone (WCW-252). */}
      {hasOverlap && kept && <InstallAfter />}
    </Shell>
  );
}

/** `second`: something else on the screen is the first step, so the button steps back. */
function ShareBox({ code, text, label, step, setStatus, onShared, note, second = false }: { code: string; text: string; label: string; step: TogetherStep; setStatus: (s: string) => void; onShared?: (how: Went) => void; note?: string; second?: boolean }) {
  const url = linkFor(code);
  // The one step this screen is for: the analytics question waits until the link has gone (WCW-239).
  const box = useRef<HTMLDivElement>(null);
  const [gone, setGone] = useState(false);
  useConsentAside(box, !gone);
  // Counted once it left the phone, not at the tap: a share sheet that was closed sent nothing (WCW-252).
  const went = (how: Went) => { countStep(step); setGone(true); onShared?.(how); };
  // A copied link is on the clipboard, not with anybody yet: it never says "sent" (WCW-248).
  const copied = () => { went("copied"); setStatus(tr("Link copied. Paste it into your chat.")); };
  return (
    <div className="ft-share" ref={box}>
      <button type="button" className={second ? "btn secondary block" : "btn block"} onClick={async () => setStatus(await shareLink(text, url, went))}>
        <Icon name="share" size={18} /> {label}
      </button>
      {note && <p className="ft-status" aria-live="polite" data-testid="send-note">{note}</p>}
      <div className="ft-copy">
        <input readOnly value={url} aria-label={tr("Link")} onFocus={(e) => e.currentTarget.select()} onCopy={copied} />
        <button
          type="button"
          className="chip"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(url);
              // Waiting on your link (WCW-157) starts only once the link really left this phone (fix batch 2026-12-20, item 7).
              copied();
            } catch {
              setStatus(tr("Select the link and copy it."));
            }
          }}
        >
          <Icon name="link" size={16} /> {tr("Copy")}
        </button>
      </div>
      <p className="ft-muted">{tr("Anyone with this link can see the names, free times, ideas and votes in it, nothing else.")}</p>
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
      const how = await shareOrSave(file, `${verdictText(verdict(t.people), isThisWeek(t, Date.now()))} #WhenAreWeFree wecanwhen.app/t?s=card`);
      if (how !== "cancelled") countStep("card_saved");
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
        <button type="button" className="btn secondary" onClick={() => make("story")} disabled={!!busy} aria-busy={busy === "story"}>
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

/**
 * What two people worked out on a link is theirs to keep, and to keep again: with the same people it goes into the
 * space they have. `first`: it is the next step, so it is the dark button (WCW-252).
 */
function KeepIt({ t, own, now, first = false }: { t: Together; own: string; now: number; first?: boolean }) {
  const router = useRouter();
  const [me, setMe] = useState(() => t.people.findIndex((p) => sameName(p.name, own)));
  // Whoever this phone knows isn't asked which one they are.
  const [known] = useState(me >= 0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const section = useRef<HTMLDivElement>(null);
  useConsentAside(section);
  const s = getState(), others = t.people.filter((_, i) => i !== me), who = me >= 0 && others.length === 1 ? others[0].name : "";
  const has = me >= 0 ? spaceOfLink(s, t, me) : undefined;
  // As it was when they came: what the tap itself does isn't news on the way to Find time.
  const { block, as } = useMemo(() => ({ block: keepBlock(getState(), t, me), as: me >= 0 ? keptAs(getState(), t, me) : null }), [t, me]);
  const days = daysOf(t);
  // Of a week that has newer times since, the best bet is an old one.
  const best = as === "later" ? undefined : topWindows(sharedBlocks(ahead(t, now).people), 1, days)[0];
  const slot = best && planTimes(days, best, now);
  const plan = as === "kept" && slot ? s.events.find((e) => e.spaceId === has?.id && e.start < slot.end && e.end > slot.start) : undefined;
  /** Find time on the link's own days with its best bet named, not on today's next 7 (fix batch 2026-12-20). */
  const show = (spaceId: string) => {
    const today = todayISO();
    // What they picked goes along, so the plan doesn't ask for it again (WCW-249).
    const top = rankIdeas(t)[0];
    if (as !== "later") keepIdea(top?.votes ? { spaceId, title: top.text } : null);
    let from = days[0] > today ? days[0] : today;
    if (slot && isoFromMs(slot.start) > addDays(from, 6)) from = isoFromMs(slot.start);
    router.push(`/app/find-time?from=${from}${slot ? `&best=${slot.start}` : ""}`);
  };
  const keep = async () => {
    if (me < 0) return setError(tr("Pick which one is you."));
    setBusy(true);
    try {
      // Before it is written: what the account doesn't hear about, it takes away again with the next download.
      await listenForSync();
    } catch {
      setBusy(false);
      return setError(tr("Couldn’t reach your account, so nothing is kept yet. Check your connection and try again."));
    }
    try {
      const spaceId = actions.importTogether(t, me);
      // They said which one they are: this link opens to its result from now on.
      if (!known) saveName(t.people[me].name);
      countStep("kept");
      show(spaceId);
    } catch (e) {
      setBusy(false);
      setError(e instanceof ActionError ? e.message : tr("Couldn’t save it on this device."));
    }
  };
  return (
    <div ref={section} className={first ? "ft-keep is-first" : "ft-keep"}>
      {!known && (me >= 0 || !block) && (
        <div className="chips" role="group" aria-label={tr("Which one is you?")}>
          <span className="ft-muted">{tr("I’m")}</span>
          {t.people.map((p, i) => (
            <button key={p.name} type="button" aria-pressed={me === i} className="chip" onClick={() => { setMe(i); setError(""); }}>
              {p.name}
            </button>
          ))}
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {block ? (
        <>
          <p className="ft-muted">{block.text}</p>
          {block.spaces && <Link className="ft-linkbtn" href="/app/spaces">{tr("Your spaces")}</Link>}
        </>
      ) : as && has ? (
        // Kept before: said once, and not counted a second time (WCW-252).
        <>
          <button type="button" className={first ? "btn block" : "btn secondary block"} onClick={() => { actions.setActiveSpace(has.id); if (plan) router.push(`/app/calendar?date=${isoFromMs(plan.start)}`); else show(has.id); }}>{plan ? tr("See it in the calendar") : tr("Open the space")} <Icon name="arrowRight" size={18} /></button>
          <p className="ft-muted">{as === "later" ? tr("“{space}” already has newer times for these days.", { space: has.name }) : tr("Kept in “{space}”.", { space: has.name })}</p>
        </>
      ) : (
        <>
          <button type="button" className={first ? "btn block" : "btn secondary block"} onClick={keep} disabled={busy} aria-busy={busy}>{tr("Keep it in {brand}", { brand: BRAND.name })} <Icon name="arrowRight" size={18} /></button>
          {/* It looked as if the other one had it already: who sees it, and from when. */}
          <p className="ft-muted">
            {has ? tr("Your times go into “{space}”, the space you already have.", { space: has.name })
              : s.cloud ? (who ? tr("It goes into your account. {name} sees it after joining with your invite.", { name: who }) : tr("It goes into your account. The others see it after joining with your invite."))
              : who ? tr("It stays on this phone until you send an invite and {name} joins.", { name: who }) : tr("It stays on this phone until you send an invite and they join.")}
          </p>
        </>
      )}
    </div>
  );
}

/**
 * What the link says before it goes (funnel brief 2026-12-19): the times marked,
 * in order, and the ideas, with one tap back to the grid to change them.
 */
function Summary({ t, now }: { t: Together; now: number }) {
  const days = daysOf(t);
  const p = t.people[0];
  const runs = topWindows(ahead(t, now).people[0].free, p.free.length, days).sort((a, b) => a.first - b.first);
  const edit = () => {
    editAgain(t);
    haptic("select");
    setHash("");
  };
  return (
    <section className="ft-section ft-summary" aria-labelledby="ft-sum">
      <h2 id="ft-sum">{tr("Your free times in this link")}</h2>
      <ul>
        {runs.slice(0, 6).map((w) => <li key={w.first}>{windowLabel(days, w, now)}</li>)}
        {runs.length > 6 && <li className="ft-muted">{trn(runs.length - 6, "and {n} more", "and {n} more")}</li>}
      </ul>
      {(t.ideas?.length ?? 0) > 0 && <p className="ft-muted">{tr("Ideas: {list}", { list: t.ideas!.join(", ") })}</p>}
      <button type="button" className="btn secondary" onClick={edit}><Icon name="calendar" size={16} /> {tr("Edit times")}</button>
    </section>
  );
}

/** WCW-157: how long a link works, so nobody wonders whether an old one still counts: until its last time has passed (WCW-251). */
function Until({ t, now }: { t: Together; now: number }) {
  const last = lastAhead(t, now);
  return last && <p className="ft-muted">{tr("This link works until {date}, then start a fresh one.", { date: fmtDateUntil(last) })}</p>;
}

/**
 * Creator status card (WCW-157, P0-1 recipient moment): the newest link this phone sent that
 * still runs. Sent or answered, a resend through the share sheet at any time (a nudge after a
 * day), how long the link works, and near its end one tap to keep it going another week. Once every
 * time in it has passed, the way on is new days with one's own times (WCW-251).
 * Device only.
 */
function LinkStatusCard({ now, onNext }: { now: number; onNext: () => void }) {
  // Create only renders in the browser (after the hash is read), so reading the device here is safe.
  const [sent, setSent] = useState(loadSent);
  const [status, setStatus] = useState("");
  const s = sentStatus(sent, now);
  if (!s) return null;
  const { link, hours, state } = s;
  const held = decodeTogether(link.code);
  const passed = s.passed ? held : null;
  // The version before WCW-251 kept the link that went out, also once it had seen the answer: there is no overlap in that one.
  const overlap = !!held && held.people.length > 1;
  // In a group they come one by one, each in a link of its own (WCW-263).
  const who = state === "answered" ? whoAnswered(link) : [];
  // The link the card opens holds the last of them, until they were put together there.
  const many = !overlap || who.length < 2 ? "" : held.people.length > Math.min(who.length, MAX_PEOPLE - 1) ? "all" : othersWhoAnswered(held) ? "apart" : "";
  // Copied is all this phone knows: it doesn't claim the link was sent, nor nudge about one that may still wait to be pasted (WCW-248).
  const copied = state === "waiting" && !!link.copied, nudge = s.nudge && !copied;
  const url = linkFor(link.code);
  const days = Math.floor(hours / 24);
  const ago = copied
    ? hours < 1 ? tr("Copied just now.") : hours < 24 ? trn(hours, "Copied {n} hour ago.", "Copied {n} hours ago.") : trn(days, "Copied {n} day ago.", "Copied {n} days ago.")
    : hours < 1 ? tr("Sent just now.") : hours < 24 ? trn(hours, "Sent {n} hour ago.", "Sent {n} hours ago.") : trn(days, "Sent {n} day ago.", "Sent {n} days ago.");
  const until = s.daysLeft === 0 && (!held || endsTonight(held, now)) ? tr("Works until tonight.") : tr("Works until {date}.", { date: fmtDateUntil(s.until) });
  const note = (t: Together, code: string, step?: TogetherStep) => (how: Went) => {
    if (step) countStep(step);
    noteSent(t, code, how);
    setSent(loadSent());
  };
  const resend = async () => {
    haptic("tap");
    const t = decodeTogether(link.code);
    setStatus(await shareLink(nudge ? tr("Quick one: when are you free? Tap yours, it takes 10 seconds:") : tr("When are we both free? Tap yours, it takes 10 seconds, no app:"), url, t ? note(t, link.code, nudge ? "link_nudged" : undefined) : undefined, () => setHash(link.code, true)));
  };
  // Another week from today, with the sender's own times kept by weekday; a new link to send.
  const extend = async () => {
    const old = decodeTogether(link.code);
    if (!old) return;
    const next = extendTogether(old, todayISO());
    const code = encodeTogether(next);
    haptic("tap");
    // The card follows the new link only once it left this phone: closing the share sheet sends nothing.
    setStatus(await shareLink(tr("New week, same question: when are you free? Tap yours, it takes 10 seconds:"), linkFor(code), note(next, code, "link_extended"), () => {
      // The new week opens on its own screen, where its link can be copied by hand; the week begun on this one is a step back (WCW-253).
      noteMade(code, "");
      setHash(code, true);
    }));
  };
  return (
    <section className={nudge ? "ft-wait is-nudge" : "ft-wait"} aria-labelledby="ft-wait-h" data-testid="link-status">
      <h2 id="ft-wait-h">{passed ? tr("These times have passed") : state === "answered" ? tr("They answered") : nudge ? tr("No answer yet?") : copied ? tr("Your link is ready") : tr("Waiting on your link")}</h2>
      <ol className="ft-steps" aria-label={tr("Your link")}>
        <li className="is-done">{copied ? tr("Copied") : tr("Sent")}</li>
        <li className={state === "answered" ? "is-done" : undefined}>{tr("Answered")}</li>
      </ol>
      <p className="ft-muted">
        {ago} {passed ? tr("Every free time in this link is over by now. Look at new days: your own times come along.") : state === "answered" ? (many === "all" ? tr("{names} have answered. Open your link to see when you’re all free.", { names: list(held!.people.slice(1).map((p) => p.name)) }) : many === "apart" ? tr("{names} have answered. Open your link and put the answers together to see when you’re all free.", { names: list(who) }) : overlap ? tr("Open your link to see when you’re both free.") : tr("Open the link they sent back to see your overlap.")) : copied ? tr("Paste it into your chat if you haven’t yet. The answer comes back as a link.") : nudge ? tr("Links get buried in busy chats. A short nudge usually does it.") : tr("When they answer, open the link they send back to see your overlap.")}
      </p>
      {!passed && <p className="ft-muted" data-testid="link-until">{until}</p>}
      <div className={passed ? "ft-cardbtns ft-next" : "ft-cardbtns"}>
        {passed
          ? <button type="button" className="btn" onClick={() => { compareNext(passed, passed.people[0]); onNext(); }}><Icon name="calendar" size={18} /> {nextLabel(passed)}</button>
          : state === "answered" ? <a className="btn" href={`#${link.code}`}>{overlap ? tr("See our overlap") : tr("Open my link")}</a>
          : <button type="button" className="btn" onClick={resend}><Icon name="share" size={18} /> {nudge ? tr("Nudge them") : copied ? tr("Send the link") : tr("Send again")}</button>}
        {s.canExtend
          ? <button type="button" className="btn secondary" onClick={extend}>{tr("Keep it going another week")}</button>
          : state !== "answered" && !passed && <a className="btn secondary" href={`#${link.code}`}>{tr("Open my link")}</a>}
      </div>
      <p className="ft-status" aria-live="polite">{status}</p>
      <button type="button" className="ft-linkbtn" onClick={() => { forgetAllSent(); setStatus(""); setSent(loadSent()); }}>{tr("Stop reminding me")}</button>
    </section>
  );
}
