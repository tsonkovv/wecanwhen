"use client";
/**
 * Drop it in (Wave 1, slice 1, WCW-259): type "pizza Fri?", "milk" or "rent 4500" at the top of + and it comes back as a
 * card: what it is, its name, when, for whom. Everything on it changes with one tap, and nothing is saved, or shown to
 * anybody, before the card's own button. The words never leave the phone: they are read here (src/lib/domain/drop.ts).
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import { defaultSpaceId } from "@/components/app/SpaceSwitcher";
import { boughtBefore } from "@/lib/buys";
import { cloudEnabled } from "@/lib/cloud/client";
import { isUuid } from "@/lib/cloud/mapping";
import { useSyncStatus } from "@/lib/cloud/sync";
import { hhmmFromMs, todayISO } from "@/lib/dates";
import { fold } from "@/lib/domain/dayWords";
import { DROP_KINDS, readDrop, type DropKind } from "@/lib/domain/drop";
import { asksFor, rememberAsk } from "@/lib/dropAsk";
import { draftOf, keepPicks, missingIn, saveDraft, type Draft, type DropPicks, type Missing } from "@/lib/dropDraft";
import { activeLang, tr } from "@/lib/i18n";
import { pollAdded } from "@/lib/nudge";
import { usePrefs } from "@/lib/prefs";
import { notifyMoment } from "@/lib/push";
import { ActionError, getState, ME, memberName, spaceById, type State } from "@/lib/store";
import { useCanAddDetails } from "@/lib/taskPro";
import { countWave1 } from "@/lib/togetherCount";
import type { Added, AddOptions } from "./AddForms";
import { DropCard, toSubmit } from "./DropCard";
import { visibleKinds } from "./kinds";

/** Typing has paused: what the line became is a proposal by now, not half a word. */
const PAUSED = 1000;

/** The same thing in the whole form, filled in. */
function optionsOf(d: Draft): AddOptions {
  const same = { spaceId: d.space?.id, title: d.title };
  switch (d.kind) {
    case "event": return { ...same, date: d.date, ...(d.allDay ? { allDay: true } : { from: hhmmFromMs(d.start!), to: hhmmFromMs(d.end!) }) };
    case "task": return { ...same, date: d.date, who: d.who, repeat: d.repeat, time: d.time };
    case "shopping": return { spaceId: same.spaceId, items: d.items.join(", ") };
    case "poll": return { ...same, answers: d.options };
    case "expense": return { ...same, date: d.date, who: d.who, amount: d.amount, currency: d.currency };
  }
}

/** What the message says once it is in. */
function saidOf(d: Draft, s: State, asked: boolean, plain: string): string {
  if (!asked) return d.kind === "poll" ? pollAdded(spaceById(getState(), d.space?.id ?? "")) : plain;
  if (d.kind === "shopping" && d.items.length > 2) return `${plain}. ${d.askable.length === 1 ? tr("{name} gets asked.", { name: memberName(s, d.askable[0]) }) : tr("The others get asked.")}`;
  const title = d.kind === "shopping" ? d.items.join(", ") : d.title;
  return d.askable.length === 1 ? tr("“{title}” added. {name} gets asked.", { title, name: memberName(s, d.askable[0]) }) : tr("“{title}” added. The others get asked.", { title });
}

export function DropIn({ s, opts, onTyped, onDone, onMore, children }: {
  s: State;
  opts: AddOptions;
  /** There is something in it: a stray swipe mustn't throw it away. */
  onTyped: (typed: boolean) => void;
  onDone: (a: Added & { vote?: string }, kind: DropKind) => void;
  onMore: (kind: DropKind, o: AddOptions) => void;
  /** The tiles, which stand here until something is typed. */
  children: ReactNode;
}) {
  const prefs = usePrefs();
  const { onlyHere } = useSyncStatus();
  const [{ now, today, clock, hasMouse }] = useState(() => ({ now: Date.now(), today: todayISO(), clock: hhmmFromMs(Date.now()), hasMouse: matchMedia("(pointer: fine)").matches }));
  const [line, setLine] = useState("");
  const [picks, setPicks] = useState<DropPicks>({});
  const [asks, setAsks] = useState<{ on?: boolean; byLink?: boolean }>({});
  const [err, setErr] = useState<Missing>();
  const kinds = visibleKinds(prefs).filter((k) => (DROP_KINDS as readonly string[]).includes(k.k));
  const given = opts.spaceId ?? defaultSpaceId(s), spaceId = picks.spaceId ?? given;
  const pro = useCanAddDetails(spaceId, s.spaces.filter((x) => x.members.some((m) => m.id === ME)).map((x) => x.id));

  const readAs = useMemo(() => {
    const people = (spaceById(s, spaceId)?.members ?? []).filter((m) => m.id !== ME).map((m) => ({ id: m.id, name: m.name }));
    const had = new Set(boughtBefore(spaceId).map(fold));
    return (text: string) => readDrop(text, { today, now: clock, lang: activeLang(), people, bought: (t) => had.has(fold(t)) });
  }, [s, spaceId, today, clock]);
  const read = useMemo(() => readAs(line), [readAs, line]);
  const isTyped = !!line.trim();
  // Something this person doesn't use (Settings → Features) isn't proposed: it is something to do, then.
  const kind = picks.kind ?? (kinds.some((k) => k.k === read.kind) ? undefined : "task");
  const d = draftOf(s, read, { ...picks, kind }, { now, canJoin: cloudEnabled, spaceId: given, day: opts.day ?? opts.date, canDetail: pro, onlyHere });

  // People here by name only: with an account, a poll's link lets them answer in the browser (WCW-153).
  const canLink = d.waiting.length > 0 && !!s.cloud?.userId && isUuid(d.space?.id ?? "") && (d.kind === "poll" || (d.kind === "event" && !d.allDay));
  // A question mark asks, also where asking was turned off for this kind before.
  const ask = d.askable.length > 0 && (asks.on ?? (/\?\s*$/.test(line) || asksFor(d.kind)));
  const byLink = canLink && !!asks.byLink;

  const counted = useRef(false);
  const count = () => { if (!counted.current) { counted.current = true; countWave1("drop_created"); } };
  useEffect(() => {
    if (!isTyped) return;
    const t = setTimeout(count, PAUSED);
    return () => clearTimeout(t);
  }, [isTyped, line]);

  const type = (typed: string) => {
    const text = typed.slice(0, 300);
    // Cleared: what was tapped belonged to the line that is gone. Where it goes doesn't.
    setPicks((p) => (text.trim() ? keepPicks(p, read, readAs(text)) : p.spaceId ? { spaceId: p.spaceId } : {}));
    if (!text.trim()) setAsks({});
    setLine(text);
    setErr(undefined);
    onTyped(!!text.trim());
  };
  const change = (p: DropPicks) => { setPicks((was) => ({ ...was, ...p })); setErr(undefined); };

  const save = () => {
    const missing = missingIn(d);
    if (missing) return setErr(missing);
    try {
      const done = saveDraft(d, ask, byLink);
      count();
      countWave1("drop_confirmed");
      if (done.kind === "event") notifyMoment("plan");
      if (done.kind === "poll") notifyMoment("poll");
      // What was asked about shows on Today, so there is no need to be taken to its list.
      onDone({ message: saidOf(d, s, ask, done.message), href: done.href, undo: done.undo, landOn: ask ? undefined : done.landOn, vote: done.poll }, done.kind);
    } catch (x) {
      setErr({ field: "space", message: x instanceof ActionError ? x.message : tr("Couldn’t save it. Try again.") });
    }
  };

  // As tall as it was at its tallest: trying another type mustn't move the types away from under the thumb.
  const box = useRef<HTMLElement>(null), tallest = useRef(0);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    if (!isTyped) { tallest.current = 0; el.style.minBlockSize = ""; return; }
    if (el.offsetHeight > tallest.current) { tallest.current = el.offsetHeight; el.style.minBlockSize = `${el.offsetHeight}px`; }
  });

  return (
    <VStack gap={4} ref={box}>
      <TextInput
        label={tr("Type it in a few words")}
        isLabelHidden
        size="lg"
        value={line}
        onChange={type}
        placeholder={tr("Pizza Fri? Milk. Rent 4500")}
        hasClear
        hasAutoFocus={hasMouse}
        enterKeyHint="done"
        onEnter={() => toSubmit(document.activeElement)}
        autoComplete="off"
      />
      {isTyped ? (
        <DropCard
          s={s}
          d={d}
          typed={d.kind === "shopping" ? picks.items : picks.title}
          kinds={kinds}
          today={today}
          clock={clock}
          isSpaceGiven={!!opts.inSpace}
          onChange={change}
          ask={ask}
          onAsk={(on) => { rememberAsk(d.kind, on); setAsks((a) => ({ ...a, on })); }}
          byLink={canLink ? byLink : undefined}
          onByLink={(on) => setAsks((a) => ({ ...a, byLink: on }))}
          error={err}
          now={now}
          onSave={save}
          onMore={d.until ? undefined : () => onMore(d.kind, { ...optionsOf(d), ask })}
        />
      ) : (
        <>
          <Text type="label">{tr("Or pick what it is")}</Text>
          {children}
        </>
      )}
    </VStack>
  );
}
