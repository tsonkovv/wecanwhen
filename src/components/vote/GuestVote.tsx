"use client";
/**
 * Voting from a link (WCW-153). Someone in a group taps "Invite to vote" on a poll
 * and sends the link; whoever opens it ticks answers, types a name and votes, in
 * the browser, with no app and no account. The browser keeps a random key and the
 * name for this poll, so coming back shows the vote and lets them change it.
 * After voting: the result so far, and a way to start their own plans (the loop).
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Waiting } from "@/components/together/Waiting";
import { DoneMark, holdDone } from "@/components/ui/DoneMark";
import { MorphText } from "@/components/ui/MorphText";
import { RollingNumber } from "@/components/ui/RollingNumber";
import { BRAND } from "@/lib/brand";
import { parseCloudConfig } from "@/lib/cloud/config";
import { fmtDayShort, fmtTime, parseISODate } from "@/lib/dates";
import { cleanGuestName, parseGuestPoll, rpcRequest, TOKEN, type GuestPoll } from "@/lib/guestPoll";
import { useI18n } from "@/lib/i18n";
import { haptic } from "@/lib/prefs";

const config = parseCloudConfig(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
const NAME_KEY = "wcw-together-name"; // shared with Free Together: type your name once

const subscribeHash = (cb: () => void) => {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
};
const useHash = () => useSyncExternalStore(subscribeHash, () => window.location.hash.slice(1), () => null as string | null);

interface Mine { key: string; name: string; picked: string[]; voted: boolean }
function loadMine(token: string): Mine {
  try {
    const raw = JSON.parse(localStorage.getItem(`wcw-vote:${token}`) ?? "null");
    if (raw && typeof raw.key === "string") return { key: raw.key, name: String(raw.name ?? ""), picked: Array.isArray(raw.picked) ? raw.picked : [], voted: !!raw.voted };
  } catch {}
  let name = "";
  try { name = localStorage.getItem(NAME_KEY) ?? ""; } catch {}
  return { key: crypto.randomUUID(), name, picked: [], voted: false };
}
function saveMine(token: string, m: Mine) {
  try {
    localStorage.setItem(`wcw-vote:${token}`, JSON.stringify(m));
    localStorage.setItem(NAME_KEY, m.name);
  } catch {}
}

async function call(fn: "guest_poll" | "guest_poll_vote", args: Record<string, unknown>): Promise<unknown> {
  if (!config) throw new Error("offline");
  const { url, init } = rpcRequest(config, fn, args);
  const res = await fetch(url, init);
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(typeof body?.message === "string" ? body.message : "failed");
  return body;
}

/** Before the script runs, and what the HTML holds: what this link is (WCW-213). `before` = the link's language. */
export function GuestVote({ before }: { before?: { lang: string; title: string; lead: string } } = {}) {
  const hash = useHash();
  const { tr } = useI18n();
  if (hash === null) {
    return (
      <Shell>
        <div className="ft-fallback" lang={before?.lang}>
          <h1>{before?.title ?? tr("You’re invited to vote")}</h1>
          <p className="ft-lead">{before?.lead ?? tr("Tap your answer and type your name. No app, no sign-up.")}</p>
          <Waiting />
        </div>
      </Shell>
    );
  }
  if (!TOKEN.test(hash)) return <Gone title={tr("This link looks damaged")} body={tr("Part of it may have been cut off when it was copied. Ask for the link again.")} />;
  return <Ballot key={hash} token={hash} />;
}

function Ballot({ token }: { token: string }) {
  const { tr, trn } = useI18n();
  const [poll, setPoll] = useState<GuestPoll | null | "loading" | "error">("loading");
  // Ballot renders only in the browser (the hash is null while prerendering), so storage is there.
  const [mine, setMine] = useState<Mine>(() => loadMine(token));
  const [editing, setEditing] = useState(() => !mine.voted);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState(false); // the button says "Voted" for a moment before the thanks (WCW-255)
  const [err, setErr] = useState("");

  const [round, setRound] = useState(0);
  const load = () => setRound((n) => n + 1);

  useEffect(() => {
    let gone = false;
    call("guest_poll", { p_token: token })
      .then((r) => { if (!gone) setPoll(parseGuestPoll(r)); })
      .catch(() => { if (!gone) setPoll("error"); });
    return () => { gone = true; };
  }, [token, round]);

  if (poll === "loading") return <Shell><p className="ft-muted">{tr("Loading…")}</p></Shell>;
  if (poll === "error") {
    return (
      <Shell>
        <h1>{tr("Couldn’t open the poll")}</h1>
        <p className="ft-lead">{tr("Check your connection and try again.")}</p>
        <button type="button" className="btn block" onClick={() => { setPoll("loading"); load(); }}>{tr("Try again")}</button>
      </Shell>
    );
  }
  if (!poll) return <Gone title={tr("This poll isn’t open to the link any more")} body={tr("The link was turned off, or the poll was deleted. Ask whoever sent it for a new one.")} />;

  const canVote = poll.open && editing;
  const showNames = !poll.hidden;
  const label = (o: GuestPoll["options"][number]) => (o.start !== undefined ? `${fmtDayShort(o.start)} · ${fmtTime(o.start)}` : o.label);
  const toggle = (id: string, on: boolean) => {
    if (busy || said) return; // on its way with what was ticked; the boxes stay as they are and keep the focus
    haptic(on ? "tap" : "soft");
    setMine({ ...mine, picked: on ? [...new Set([...mine.picked, id])] : mine.picked.filter((x) => x !== id) });
    setErr("");
  };

  const submit = async () => {
    if (busy || said) return;
    const name = cleanGuestName(mine.name);
    if (!name) return setErr(tr("Type your name, so the group knows who voted."));
    if (!mine.picked.length) return setErr(tr("Tick at least one answer."));
    setBusy(true);
    setErr("");
    try {
      const saved = await call("guest_poll_vote", { p_token: token, p_key: mine.key, p_name: name, p_options: mine.picked });
      const next = { ...mine, name: typeof saved === "string" ? saved : name, voted: true };
      saveMine(token, next);
      setMine((m) => ({ ...m, name: next.name }));
      setSaid(true);
      // Fetched while the button says so: the count goes up beside the thanks.
      const counted = call("guest_poll", { p_token: token }).then(parseGuestPoll);
      counted.catch(() => undefined);
      await holdDone();
      setMine(next);
      setEditing(false);
      setSaid(false);
      counted.then(setPoll, () => setPoll("error"));
    } catch (e) {
      const m = (e as Error).message;
      setErr(/already/i.test(m) ? tr("Someone already voted under that name. Add your surname or an initial.")
        : /closed/i.test(m) ? tr("Voting has closed.")
          : /50 votes/.test(m) ? tr("This poll has taken all the votes its link allows.")
            : tr("Couldn’t save your vote. Check your connection and try again."));
    } finally {
      setBusy(false);
    }
  };

  const closes = poll.closesOn ? fmtDayShort(parseISODate(poll.closesOn).getTime()) : "";
  return (
    <Shell>
      <form className="gv-paper" noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        {poll.space && <p className="gv-from">{tr("From {space}", { space: poll.space })}</p>}
        <h1>{poll.question}</h1>
        {poll.decided ? (
          <p className="gv-done" role="status">{tr("Decided: {answer}", { answer: poll.decided })}</p>
        ) : !poll.open ? (
          <p className="gv-done" role="status">{tr("Voting has closed.")}</p>
        ) : mine.voted && !editing ? (
          <p className="gv-done" role="status">{tr("Thanks, {name}. Your vote is in.", { name: mine.name })}</p>
        ) : (
          <p className="ft-muted">{closes ? tr("Tick every answer that works for you. Voting closes {day}.", { day: closes }) : tr("Tick every answer that works for you.")}</p>
        )}
        <fieldset className="gv-options" disabled={!canVote} aria-disabled={busy || said || undefined}>
          <legend className="sr-only">{tr("Answers")}</legend>
          {poll.options.map((o) => {
            const win = !!poll.decided && poll.decided === o.label;
            return (
              <label key={o.id} className={`gv-opt${win ? " is-win" : ""}`}>
                <input type="checkbox" checked={mine.picked.includes(o.id)} onChange={(e) => toggle(o.id, e.target.checked)} />
                <span className="gv-label">
                  {label(o)}
                  {showNames && o.names.length > 0 && <span className="gv-names">{o.names.join(", ")}</span>}
                </span>
                {showNames && <span className="gv-count" aria-label={trn(o.votes, "{n} vote", "{n} votes")}><RollingNumber value={String(o.votes)} /></span>}
              </label>
            );
          })}
        </fieldset>
        {poll.hidden && <p className="ft-muted">{tr("Votes stay hidden until the poll is decided.")}</p>}
        {canVote && (
          <>
            <label className="ft-field">
              {tr("Your name")}
              <input
                value={mine.name}
                readOnly={busy || said}
                onChange={(e) => { setMine({ ...mine, name: e.target.value }); setErr(""); }}
                maxLength={40}
                autoComplete="given-name"
                enterKeyHint="done"
                placeholder={tr("So the group knows who voted")}
              />
            </label>
            {err && <p className="gv-error" role="alert">{err}</p>}
            <button type="submit" className="btn block ft-go" aria-busy={busy || undefined}>
              {(busy || said) && <DoneMark state={said ? "done" : "busy"} />}
              <MorphText text={said ? tr("Voted") : mine.voted ? tr("Save my vote") : tr("Vote")} />
            </button>
            <span className="sr-only" role="status">{said ? tr("Voted") : busy ? tr("Saving…") : ""}</span>
            <p className="ft-muted">{tr("No app, no account. Only your name and your answers go to the group.")}</p>
          </>
        )}
        {poll.open && !editing && (
          <button type="button" className="ft-linkbtn" onClick={() => { haptic("tap"); setEditing(true); }}>{tr("Change my vote")}</button>
        )}
      </form>
      {mine.voted && (
        <section className="gv-loop" aria-labelledby="gv-loop-h">
          <h2 id="gv-loop-h">{tr("Plan the next one yourself")}</h2>
          <p className="ft-muted">{tr("Polls, shared lists and a calendar for your people. Free, in your browser or on your Home Screen.")}</p>
          <Link prefetch={false} className="btn block" href="/app">{tr("Try {brand} free", { brand: BRAND.name })}</Link>
          <Link className="ft-linkbtn" href="/t">{tr("Or find when you’re free together")}</Link>
        </section>
      )}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  const { tr, trc, trNode } = useI18n();
  return (
    <div className="ft site">
      <header className="ft-top">
        <Link href="/" className="ft-logo" aria-label={tr("{brand} home", { brand: BRAND.name })}>
          {/* eslint-disable-next-line @next/next/no-img-element -- static brand mark */}
          <img src="/brand/mark.svg" alt="" width={34} height={29} />
          <span>{BRAND.wordmark}</span>
        </Link>
        <Link prefetch={false} href="/app" className="chip ft-open" aria-label={tr("Open app")}>
          <span className="ft-open-long">{tr("Open app")}</span>
          <span className="ft-open-short">{trc("button, short for Open app", "Open")}</span>
        </Link>
      </header>
      <main className="ft-main" id="main">{children}</main>
      <footer className="ft-foot">
        {trNode("Your name and answers go only to this group. {privacy}", { privacy: <Link href="/privacy">{tr("Privacy")}</Link> })}
      </footer>
    </div>
  );
}

function Gone({ title, body }: { title: string; body: string }) {
  const { tr } = useI18n();
  return (
    <Shell>
      <h1>{title}</h1>
      <p className="ft-lead">{body}</p>
      <Link className="btn block" href="/t">{tr("Find when you’re free together")}</Link>
    </Shell>
  );
}
