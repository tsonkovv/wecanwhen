"use client";
/**
 * "Robin asks: Pizza, Fri 1 Jan. Are you coming?" (Drop it in, WCW-259): what the others asked, one question at a time,
 * with Yes, Change and No as big as buttons get. One tap answers and brings the next one. Under it, what I asked and who
 * is still quiet. An answer only ever speaks for me; Undo takes it back.
 */
import { useState, type ReactNode } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { List, ListItem } from "@astryxdesign/core/List";
import { StackItem } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { TimeInput } from "@astryxdesign/core/TimeInput";
import { VStack } from "@astryxdesign/core/VStack";
import { DayRow, weekFrom } from "@/components/app/add/DayRow";
import { asTime } from "@/components/ui/dateTypes";
import { Face } from "@/components/ui/Face";
import { Fold } from "@/components/ui/Fold";
import { glyph } from "@/components/ui/glyph";
import { useUndoToast } from "@/components/ui/kit";
import { metaLine } from "@/components/ui/MetaLine";
import { Reflow } from "@/components/ui/Reflow";
import { Swap } from "@/components/ui/Swap";
import { sayChange, sayNo, sayYes, type Answered, type Change } from "@/lib/askAnswer";
import { freeSlots, mineThen } from "@/lib/bestSlot";
import { celebrate } from "@/lib/celebrate";
import { cloudEnabled } from "@/lib/cloud/client";
import { atLocal, clockFormat, endsTooEarly, fmtDateShort, fmtDayShort, fmtTimeRange, hhmmFromMs, intervalFrom, isoFromMs } from "@/lib/dates";
import { askedByMe, waitingForMe, type AskKind, type AskView, type Said } from "@/lib/domain/asks";
import { amountText, formatMoney, parseAmountMinor } from "@/lib/domain/money";
import { namesOf, whenText } from "@/lib/dropText";
import { formatLocale, tr, trc, trn } from "@/lib/i18n";
import { haptic } from "@/lib/prefs";
import { notifyMoment } from "@/lib/push";
import { spaceLabel } from "@/lib/spaceName";
import { ME, memberName, spaceById, type State } from "@/lib/store";
import { countWave1 } from "@/lib/togetherCount";

const TAB: Record<Exclude<AskKind, "event">, string> = { task: "tasks", shopping: "shopping", poll: "polls", expense: "money" };
const ICON = { event: "calendar", task: "checkCircle", shopping: "cart", poll: "poll", expense: "coins" } as const;
/** Open questions of my own shown at once; the rest is where it lives. */
const MINE = 3;

const hrefOf = (v: AskView) => v.ask.kind === "event" ? `/app/calendar?date=${isoFromMs(v.when ?? 0)}` : `/app/space?id=${v.ask.spaceId}&tab=${TAB[v.ask.kind]}`;

/** What it is, when, and what I have said about that time: enough to answer without opening it. */
function about(s: State, v: AskView): { line?: string; note?: string; question: string } {
  const id = v.ask.items[0], name = memberName(s, v.ask.by), sp = spaceById(s, v.ask.spaceId);
  switch (v.ask.kind) {
    case "event": {
      const e = s.events.find((x) => x.id === id);
      if (!e) return { question: "" };
      const w = v.ask.start && v.ask.end ? { start: v.ask.start, end: v.ask.end } : e;
      const mine = sp && !("allDay" in w && w.allDay) ? mineThen(s, sp, w, e.id) : undefined;
      const said = !mine ? "" : "title" in mine ? tr("There’s already a plan then: {title}", { title: mine.title }) : mine.is === "free" ? tr("You’re free then") : tr("You’re busy then");
      return v.ask.start
        ? { line: whenText(w), note: [tr("Instead of {when}", { when: whenText(e) }), said].filter(Boolean).join(". "), question: tr("Does that work for you?") }
        : { line: whenText(e), note: said, question: tr("Are you coming?") };
    }
    case "task": {
      const t = s.tasks.find((x) => x.id === id);
      return { line: t?.due ? fmtDateShort(t.due) : undefined, question: tr("Can you do it?") };
    }
    case "shopping": return { line: tr("On the shopping list"), question: tr("Can you get it?") };
    case "poll": return { question: tr("What do you say?") };
    case "expense": {
      const c = s.expenses.find((x) => x.id === id);
      if (!c) return { question: "" };
      const fmt = (n: number) => formatMoney({ amountMinor: n, currency: c.currency }, formatLocale()), part = c.shares.find((x) => x.memberId === ME)?.amountMinor;
      return { line: [tr("{name} paid", { name: c.paidBy === ME ? trc("person", "You") : memberName(s, c.paidBy) || name }), fmt(c.totalMinor)].join(" · "), note: part ? tr("Your part: {amount}", { amount: fmt(part) }) : undefined, question: tr("Is this right?") };
    }
  }
}

/** Another time for a plan: times everybody shares first, each one tap, and any other below. */
function OtherTime({ s, v, now, onPick }: { s: State; v: AskView; now: number; onPick: (to: Change) => void }) {
  const e = s.events.find((x) => x.id === v.ask.items[0]), sp = spaceById(s, v.ask.spaceId);
  const near = e?.allDay || !e ? { start: atLocal(isoFromMs(e?.start ?? now), "18:00"), end: atLocal(isoFromMs(e?.start ?? now), "20:00") } : e;
  const [day, setDay] = useState(isoFromMs(near.start));
  const [from, setFrom] = useState(hhmmFromMs(near.start));
  const [to, setTo] = useState(hhmmFromMs(near.end));
  const free = sp ? freeSlots(s, sp, { near, now, exceptId: e?.id }) : [];
  const [own, setOwn] = useState(!free.length);
  const w = intervalFrom(day, from, to), today = isoFromMs(now);
  const wrong = endsTooEarly(from, to) ? tr("End after it starts (or before 06:00 for overnight).") : w.end <= now ? tr("That time has passed.") : "";
  return (
    <VStack gap={2}>
      {free.map((x) => <Button key={x.start} variant="secondary" size="lg" width="100%" className="wrap-label" label={`${fmtDayShort(x.start)} · ${fmtTimeRange(x.start, x.end)}`} icon={<Icon icon={glyph("sparkles")} />} onClick={() => onPick(x)} />)}
      {own ? (
        <VStack gap={3}>
          <DayRow days={weekFrom(today)} value={day} today={today} onPick={(d) => d && setDay(d)} />
          <HStack gap={3}>
            <TimeInput label={tr("From")} value={asTime(from)} onChange={(x) => x && setFrom(x)} width="100%" hourFormat={clockFormat()} />
            <TimeInput label={tr("To")} value={asTime(to)} onChange={(x) => x && setTo(x)} width="100%" hourFormat={clockFormat()} />
          </HStack>
          {wrong && <Text type="supporting" color="secondary" role="status">{wrong}</Text>}
          <Button variant="primary" size="lg" width="100%" label={tr("Suggest this time")} isDisabled={!!wrong} onClick={() => onPick(w)} />
        </VStack>
      ) : <Button variant="ghost" label={tr("Another time")} onClick={() => { haptic("tap"); setOwn(true); }} />}
    </VStack>
  );
}

/** One line to put right: the things to buy, another answer, the amount. */
function OtherWords({ label, submit, was = "", isAmount, read, onPick }: { label: string; submit: string; was?: string; isAmount?: boolean; read: (text: string) => Change | string; onPick: (to: Change) => void }) {
  const [text, setText] = useState(was);
  const [err, setErr] = useState("");
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); const to = read(text); if (typeof to === "string") { haptic("error"); setErr(to); } else onPick(to); }}>
      <VStack gap={2}>
        <TextInput label={label} value={text} onChange={(x) => { setText(x); setErr(""); }} hasAutoFocus inputMode={isAmount ? "decimal" : undefined} enterKeyHint="done" autoComplete="off" status={err ? { type: "error", message: err } : undefined} />
        <Button type="submit" variant="primary" size="lg" width="100%" label={submit} />
      </VStack>
    </form>
  );
}

function ChangeIt({ s, v, now, onPick }: { s: State; v: AskView; now: number; onPick: (to: Change) => void }): ReactNode {
  const id = v.ask.items[0], today = isoFromMs(now);
  switch (v.ask.kind) {
    case "event": return <OtherTime s={s} v={v} now={now} onPick={onPick} />;
    case "task": return <VStack gap={2}><Text type="label">{tr("I can do it on")}</Text><DayRow days={weekFrom(today)} today={today} value={undefined} onPick={(day) => day && onPick({ day })} /></VStack>;
    case "shopping": return <OtherWords label={tr("What should it say?")} submit={tr("Save")} was={v.titles.join(", ")} read={(x) => (x.trim() ? { items: x } : tr("Type at least one item."))} onPick={onPick} />;
    case "poll": return <OtherWords label={tr("Another answer")} submit={tr("Suggest it")} read={(x) => (!x.trim() ? tr("Type an answer.") : { answer: x.trim() })} onPick={onPick} />;
    case "expense": {
      const c = s.expenses.find((x) => x.id === id);
      return <OtherWords label={tr("The right amount")} submit={tr("Save")} was={c ? amountText(c.totalMinor) : ""} isAmount read={(x) => { const minor = parseAmountMinor(x); return minor === null ? tr("Enter an amount like 12,50 or 12.50.") : minor <= 0 ? tr("Enter an amount above zero.") : { minor }; }} onPick={onPick} />;
    }
  }
}

function Question({ s, v, now, more, onAnswer }: { s: State; v: AskView; now: number; more: number; onAnswer: (r: Answered, isPeak?: boolean) => void }) {
  const [changing, setChanging] = useState(false);
  const name = memberName(s, v.ask.by), { line, note, question } = about(s, v);
  const poll = v.ask.kind === "poll" ? s.polls.find((p) => p.id === v.ask.items[0]) : undefined;
  const spaces = s.spaces.filter((x) => x.kind !== "personal").length;
  const sp = spaceById(s, v.ask.spaceId);
  // Mine is the last yes a plan was waiting for: everybody is in, the moment Who's in celebrates too.
  const isPeak = v.ask.kind === "event" && v.waiting.length === 1 && Object.values(v.said).every((x) => x === "yes");
  return (
    <VStack gap={3}>
      <HStack gap={3} vAlign="start">
        <Face s={s} id={v.ask.by} size="md" tooltip={false} />
        <StackItem size="fill">
          <VStack gap={0.5}>
            <Text type="supporting" color="secondary">{metaLine([v.ask.start ? tr("{name} suggests another time", { name }) : tr("{name} asks", { name }), spaces > 1 && sp ? spaceLabel(sp) : "", more ? trn(more, "{n} more after this", "{n} more after this") : ""].filter(Boolean).join(" · "))}</Text>
            <Text type="large" weight="semibold" textWrap="pretty">{v.titles.join(", ")}</Text>
            {line && <Text weight="medium" hasTabularNumbers>{line}</Text>}
            {note && <Text type="supporting" color="secondary" textWrap="pretty">{note}</Text>}
          </VStack>
        </StackItem>
      </HStack>
      <Text weight="semibold" id={`ask-${v.ask.id}`}>{question}</Text>
      {poll ? (
        <VStack gap={2} role="group" aria-labelledby={`ask-${v.ask.id}`}>
          {poll.options.map((o) => <Button key={o.id} variant="secondary" size="lg" width="100%" className="wrap-label" label={o.label} onClick={() => onAnswer(sayYes(s, v, o.id))} />)}
          <HStack gap={2} className="asked-answers">
            <Button variant="secondary" size="lg" className="wrap-label" label={tr("Another answer")} aria-expanded={changing} onClick={() => { haptic("tap"); setChanging((x) => !x); }} />
            <Button variant="secondary" size="lg" className="wrap-label" label={tr("None of these")} onClick={() => onAnswer(sayNo(s, v))} />
          </HStack>
        </VStack>
      ) : (
        <HStack gap={2} role="group" aria-labelledby={`ask-${v.ask.id}`} className="asked-answers">
          <Button variant="primary" size="lg" label={trc("answer", "Yes")} onClick={() => onAnswer(sayYes(s, v), isPeak)} />
          <Button variant="secondary" size="lg" label={trc("answer", "Change")} aria-expanded={changing} onClick={() => { haptic("tap"); setChanging((x) => !x); }} />
          <Button variant="secondary" size="lg" label={trc("answer", "No")} onClick={() => onAnswer(sayNo(s, v))} />
        </HStack>
      )}
      {changing && <ChangeIt s={s} v={v} now={now} onPick={(to) => onAnswer(sayChange(s, v, to))} />}
    </VStack>
  );
}

const saidWord = (a: Said, name: string) => (a === "yes" ? tr("{name}: yes", { name }) : a === "no" ? tr("{name}: no", { name }) : a === "maybe" ? tr("{name}: maybe", { name }) : tr("{name}: change", { name }));
const answersOf = (s: State, v: AskView) => [
  ...v.asked.filter((id) => v.said[id]).map((id) => saidWord(v.said[id], memberName(s, id))),
  ...(v.waiting.length ? [tr("Waiting for {name}", { name: namesOf(s, v.waiting) })] : []),
].join(" · ");

export function AskedCard({ s, now }: { s: State; now: number }) {
  const say = useUndoToast();
  const waiting = waitingForMe(s, now, cloudEnabled), [first] = waiting;
  const mine = askedByMe(s, now, cloudEnabled).slice(0, MINE);
  const answered = (r: Answered, isPeak = false) => {
    if (r.gone) { haptic("error"); say(tr("Somebody deleted it meanwhile.")); return; }
    if (isPeak) celebrate(document.activeElement); else haptic("success");
    countWave1("partner_answered");
    notifyMoment("answer");
    say(tr("{name} will see your answer.", { name: memberName(s, first.ask.by) }), r.undo);
  };
  return (
    <>
      <Fold>
        {first && (
          <Card padding={4} elevation="med" data-testid="asked-card" data-kind={first.ask.kind}>
            <Reflow isOpen>
              <Swap id={first.ask.id}><Question s={s} v={first} now={now} more={waiting.length - 1} onAnswer={answered} /></Swap>
            </Reflow>
          </Card>
        )}
      </Fold>
      <Fold>
        {mine.length > 0 && (
          <Card padding={4} elevation="low" data-testid="my-asks">
            <VStack gap={1}>
              <Text type="label">{tr("You asked")}</Text>
              <List density="compact">
                {mine.map((v) => <ListItem key={v.ask.id} href={hrefOf(v)} startContent={<Icon icon={glyph(ICON[v.ask.kind])} color="secondary" />} label={<Text weight="medium" textWrap="pretty">{v.titles.join(", ")}</Text>} description={metaLine(answersOf(s, v))} />)}
              </List>
            </VStack>
          </Card>
        )}
      </Fold>
    </>
  );
}
