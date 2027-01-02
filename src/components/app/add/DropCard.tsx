"use client";
/**
 * The card a typed line becomes (WCW-259). What will be saved stands on top, in the colour of its kind; under it, what
 * is most often read wrong, each one tap away: the type, the day, the time, the space. The button says what happens.
 */
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { DateInput } from "@astryxdesign/core/DateInput";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Selector } from "@astryxdesign/core/Selector";
import { Switch } from "@astryxdesign/core/Switch";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { TimeInput } from "@astryxdesign/core/TimeInput";
import { ToggleButton } from "@astryxdesign/core/ToggleButton";
import { VStack } from "@astryxdesign/core/VStack";
import { asTime } from "@/components/ui/dateTypes";
import { glyph } from "@/components/ui/glyph";
import { addDays, atLocal, clockFormat, fmtDateShort, fmtTime, hhmmFromMs, isoFromMs } from "@/lib/dates";
import type { DropKind } from "@/lib/domain/drop";
import { formatMoney, type Currency } from "@/lib/domain/money";
import { linkTimes, ruleOf, type Draft, type DropPicks, type Missing } from "@/lib/dropDraft";
import { namesOf, otherText, slotText, whenText } from "@/lib/dropText";
import { formatLocale, tr, trc } from "@/lib/i18n";
import { pressable } from "@/lib/press";
import { haptic } from "@/lib/prefs";
import { repeatText } from "@/lib/repeatText";
import { ME, memberName, type State } from "@/lib/store";
import { SLOT_CHIPS } from "./AddForms";
import { ChipStrip } from "./Chips";
import { CURRENCY_OPTIONS } from "./currencies";
import { DayRow, weekFrom } from "./DayRow";
import { Form } from "./Form";
import type { ADD_KINDS } from "./kinds";
import { SpaceChoice } from "./SpaceChoice";

type Kind = (typeof ADD_KINDS)[number];
const MAX_ANSWERS = 8;
/** What one of it is called: the tiles say what you do ("Naplánovat", "Costs"), the card what it is ("Plán", "Cost"). */
const kindWord = (k: Kind) => (k.k === "event" ? trc("kind", "Plan") : k.k === "shopping" ? trc("kind", "Shopping") : k.k === "expense" ? trc("kind", "Cost") : tr(k.label));

/** The words are done: on to the button that saves them. It closes the keyboard, and only the button itself saves. */
export function toSubmit(from: Element | null) {
  const button = from?.closest('[role="dialog"]')?.querySelector<HTMLElement>('form button[type="submit"]');
  if (button) button.focus({ preventScroll: true }); else (from as HTMLElement | null)?.blur();
}

/** What the card is by now, said once the typing has paused. */
function Aloud({ text }: { text: string }) {
  const [said, setSaid] = useState("");
  useEffect(() => { const t = setTimeout(() => setSaid(text), 900); return () => clearTimeout(t); }, [text]);
  return <span className="sr-only" role="status">{said}</span>;
}

/** Something read from the line that can go again: "Every week ×", "Sam ×". */
function Removable({ icon, label, onRemove }: { icon: ReactNode; label: string; onRemove: () => void }) {
  return <span className="quick-chip"><Button variant="secondary" size="sm" icon={icon} label={tr("Remove {card}", { card: label })} endContent={<Icon icon={glyph("x")} size="sm" />} onClick={() => { haptic("tap"); onRemove(); }}>{label}</Button></span>;
}

function TimeRow({ d, today, clock, onChange }: { d: Draft; today: string; clock: string; onChange: (p: DropPicks) => void }) {
  const [picking, setPicking] = useState(false);
  const from = d.allDay || !d.start ? "19:00" : hhmmFromMs(d.start), to = d.allDay || !d.end ? "21:00" : hhmmFromMs(d.end);
  const chips = SLOT_CHIPS.filter((c) => d.date !== today || c.to > clock || (from === c.from && to === c.to));
  return (
    <VStack gap={2}>
      <ChipStrip>
        <HStack gap={2} role="group" aria-label={tr("Quick times")}>
          {chips.map((c) => <ToggleButton key={c.label} label={tr(c.label)} isPressed={!d.allDay && from === c.from && to === c.to} onPressedChange={() => { haptic("tap"); setPicking(false); onChange({ from: c.from, to: c.to, allDay: false, date: d.date }); }} />)}
          <ToggleButton label={tr("All day")} isPressed={d.allDay} onPressedChange={(on) => { haptic("tap"); setPicking(false); onChange({ allDay: on, ...(d.dayFound ? { date: d.date } : {}) }); }} />
          <ToggleButton label={tr("Pick time")} icon={<Icon icon={glyph("clock")} />} isPressed={picking} onPressedChange={(on) => { haptic("tap"); setPicking(on); if (on && d.allDay) onChange({ allDay: false }); }} />
        </HStack>
      </ChipStrip>
      {picking && !d.allDay && (
        <HStack gap={3}>
          <TimeInput label={tr("From")} value={asTime(from)} onChange={(v) => v && onChange({ from: v, to, allDay: false, date: d.date })} width="100%" hourFormat={clockFormat()} />
          <TimeInput label={tr("To")} value={asTime(to)} onChange={(v) => v && onChange({ from, to: v, allDay: false, date: d.date })} width="100%" hourFormat={clockFormat()} />
        </HStack>
      )}
    </VStack>
  );
}

const TONE = { good: { icon: "checkCircle", color: "green" }, open: { icon: "clock", color: "secondary" }, busy: { icon: "ban", color: "orange" } } as const;

/** The second line: when, or what it costs. */
function facts(s: State, d: Draft, money: (minor: number) => string): string {
  switch (d.kind) {
    case "event": return d.needsDay ? tr("No day yet") : whenText({ start: d.start ?? 0, end: d.end ?? 0, allDay: d.allDay });
    case "task": return d.date ? `${fmtDateShort(d.date)}${d.time ? ` · ${fmtTime(atLocal(d.date, d.time))}` : ""}` : tr("No day yet");
    case "shopping": return tr("On the shopping list");
    case "poll": return "";
    case "expense": {
      const each = d.shares.map((x) => x.amountMinor), low = Math.min(...each), high = Math.max(...each);
      return [d.who && d.who !== ME ? tr("{name} paid", { name: memberName(s, d.who) }) : tr("You paid"),
        each.length < 2 ? "" : low === high ? tr("{amount} each", { amount: money(low) }) : tr("{low} or {high} each", { low: money(low), high: money(high) })].filter(Boolean).join(" · ");
    }
  }
}

function submitOf(d: Draft, ask: boolean, byLink: boolean, money: (minor: number) => string): string {
  if (byLink) return tr("Add and get the link");
  if (ask) return tr("Add and ask");
  switch (d.kind) {
    case "event": return tr("Add plan");
    case "task": return tr("Add task");
    case "shopping": return tr("Add to list");
    case "poll": return tr("Add poll");
    case "expense": return d.minor && d.minor > 0 ? tr("Add {amount}", { amount: money(d.minor) }) : tr("Add cost");
  }
}

export function DropCard({ s, d, typed, kinds, today, clock, isSpaceGiven, onChange, ask, onAsk, byLink, onByLink, error, now, onSave, onMore }: {
  s: State;
  d: Draft;
  /** The name, or the things to buy, exactly as typed here: a space at the end is on its way to the next word. */
  typed?: string;
  kinds: Kind[];
  today: string;
  clock: string;
  isSpaceGiven: boolean;
  onChange: (p: DropPicks) => void;
  ask: boolean;
  onAsk: (on: boolean) => void;
  /** Undefined where a link can't do it. */
  byLink?: boolean;
  onByLink: (on: boolean) => void;
  error?: Missing;
  /** For the times a link asks about. */
  now: number;
  onSave: () => void;
  /** Undefined where the form can't hold what the card has. */
  onMore?: () => void;
}) {
  const [naming, setNaming] = useState(false);
  const look = kinds.find((k) => k.k === d.kind) ?? kinds[0];
  const money = (minor: number) => formatMoney({ amountMinor: minor, currency: d.currency }, formatLocale());
  const isList = d.kind === "shopping";
  const name = isList ? d.items.join(", ") : d.title;
  const status = d.kind === "event" && d.slot ? slotText(s, d.space, d.slot) : undefined;
  const answers = [...d.options.map((o) => o.label), ...(d.options.length < MAX_ANSWERS ? [""] : []), ...(d.options.length ? [] : [""])];
  const setAnswer = (i: number, v: string) => { const next = answers.map((a, k) => (k === i ? v : a)); while (next.length && !next[next.length - 1].trim()) next.pop(); onChange({ answers: next }); };
  const nameOf = (id: string) => memberName(s, id);
  const nobody = !d.askable.length && d.waiting.length > 0;
  const field = useRef<HTMLButtonElement>(null), back = useRef(false), body = useRef<HTMLElement>(null);
  const isNaming = naming || error?.field === "title";
  const wrong = (at: Missing["field"]) => (error?.field === at ? { type: "error" as const, message: error.message } : undefined);
  // What was under the finger is gone (the name's field, "Both free"): the keyboard and the screen reader go on from the name.
  useEffect(() => { if (back.current && !isNaming) { back.current = false; field.current?.focus({ preventScroll: true }); } });
  // Refused: into the field that says why.
  useEffect(() => { if (error) body.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus({ preventScroll: true }); }, [error]);
  /** Enter in a field finishes the word, not the card: the next empty answer, or the button. */
  const onEnter = (e: KeyboardEvent) => {
    const at = e.target as HTMLElement;
    if (e.key !== "Enter" || e.nativeEvent.isComposing || !(at instanceof HTMLInputElement) || at.type === "checkbox") return;
    e.preventDefault();
    const next = [...(at.closest(".drop-answers")?.querySelectorAll("input") ?? [])].find((x) => !x.value);
    if (next && next !== at) next.focus(); else toSubmit(at);
  };

  return (
    <VStack gap={3} ref={body} onKeyDown={onEnter}>
      <Aloud text={[kindWord(look), [name, facts(s, d, money)].filter(Boolean).join(", ")].join(": ")} />
      <Form submit={submitOf(d, ask, !!byLink, money)} onSubmit={onSave} isPinned>
        <VStack gap={2}>
          <HStack gap={1} role="group" aria-label={tr("What it is")} className="drop-kinds">
            {kinds.map((k) => (
              <ToggleButton key={k.k} label={kindWord(k)} isPressed={k.k === d.kind} onPressedChange={() => { haptic("tap"); setNaming(false); onChange({ kind: k.k as DropKind }); }}>
                <VStack gap={0.5} hAlign="center">
                  <Icon icon={glyph(k.icon)} size="sm" />
                  <span className="kind-word" data-long={kindWord(k).length > 8 || undefined}>{kindWord(k)}</span>
                </VStack>
              </ToggleButton>
            ))}
          </HStack>
          {!d.sure && <Text type="supporting" color="secondary">{tr("A guess. Tap another type if it’s wrong.")}</Text>}
        </VStack>
        <Card variant={look.hue} padding={3} data-testid="drop-card" data-kind={d.kind}>
          <VStack gap={2}>
            <HStack gap={3} vAlign="start">
              <Icon icon={glyph(look.icon)} size="lg" color={look.hue} />
              <VStack gap={0.5} className="grow">
                {isNaming ? (
                  <TextInput
                    label={isList ? tr("Items") : d.kind === "poll" ? tr("Question") : tr("Name")}
                    isLabelHidden
                    value={typed ?? name}
                    onChange={(v) => onChange(isList ? { items: v } : { title: v })}
                    hasAutoFocus
                    enterKeyHint="done"
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); back.current = true; setNaming(false); } }}
                    autoComplete="off"
                    status={wrong("title")}
                  />
                ) : (
                  <button ref={field} type="button" className="drop-name" {...pressable} aria-label={tr("Change the name: {name}", { name: name || tr("No name yet") })} onClick={() => { haptic("tap"); setNaming(true); }}>
                    <Text type="large" weight="semibold" color={name ? "primary" : "secondary"} textWrap="pretty">{name || tr("No name yet")}</Text>
                    <Icon icon={glyph("pencil")} size="sm" color="secondary" />
                  </button>
                )}
                {facts(s, d, money) && <Text weight="medium" hasTabularNumbers>{facts(s, d, money)}</Text>}
                {status && (
                  <HStack gap={1.5} vAlign="center" data-testid="drop-status" data-tone={status.tone}>
                    <Icon icon={glyph(TONE[status.tone].icon)} size="sm" color={TONE[status.tone].color} />
                    <Text type="supporting" color="secondary" textWrap="pretty">{status.text}</Text>
                  </HStack>
                )}
              </VStack>
            </HStack>
            {(d.repeat || (d.who && d.who !== ME)) && (
              <HStack gap={2} wrap="wrap">
                {d.repeat && <Removable icon={<Icon icon={glyph("repeat")} size="sm" />} label={repeatText(ruleOf(d.repeat))} onRemove={() => onChange({ repeat: null })} />}
                {d.who && d.who !== ME && <Removable icon={<Icon icon={glyph("users")} size="sm" />} label={nameOf(d.who)} onRemove={() => onChange({ who: null })} />}
              </HStack>
            )}
            {d.onlyOnce && <Text type="supporting" color="secondary" textWrap="pretty">{tr("Plans don’t repeat. This adds only this one.")}</Text>}
            {d.other && <Button variant="secondary" width="100%" className="wrap-label" label={otherText(d.space, d.other)} icon={<Icon icon={glyph("sparkles")} />} onClick={() => { haptic("select"); back.current = true; onChange({ date: isoFromMs(d.other!.start), from: hhmmFromMs(d.other!.start), to: hhmmFromMs(d.other!.end), allDay: false }); }} />}
          </VStack>
        </Card>

        {d.kind === "poll" && (
          <VStack gap={2} className="drop-answers">
            {answers.slice(0, MAX_ANSWERS).map((a, i) => (
              <TextInput key={i} label={tr("Option {n}", { n: i + 1 })} isLabelHidden value={a} onChange={(v) => setAnswer(i, v)} placeholder={i === 0 ? tr("An answer") : i === 1 ? tr("Another answer") : tr("Add an option")} autoComplete="off" enterKeyHint="next" status={!a.trim() && i === answers.findIndex((x) => !x.trim()) ? wrong("answers") : undefined} />
            ))}
          </VStack>
        )}
        {d.kind === "expense" && (
          <HStack gap={3}>
            <TextInput label={tr("Amount")} value={d.amount} onChange={(v) => onChange({ amount: v })} inputMode="decimal" placeholder="0.00" width="100%" autoComplete="off" enterKeyHint="done" status={wrong("amount")} />
            <span className="no-shrink">
              <Selector label={tr("Currency")} value={d.currency} onChange={(v) => v && onChange({ currency: v as Currency })} options={CURRENCY_OPTIONS.map((o) => ({ ...o, description: tr(o.description) }))} renderValue={(o) => o.label} presentation="adaptive" width={112} />
            </span>
          </HStack>
        )}
        {(d.kind === "event" || d.kind === "task") && <DayRow key={d.kind} Field={DateInput} days={weekFrom(today)} value={d.date} today={today} canClear={d.kind === "task"} onPick={(day) => onChange({ date: day })} />}
        {d.kind === "expense" && <DayRow key="paid" Field={DateInput} days={[addDays(today, -1), today]} value={d.date} today={today} onPick={(day) => onChange({ date: day })} />}
        {d.kind === "event" && <TimeRow d={d} today={today} clock={clock} onChange={onChange} />}
        {!isSpaceGiven && d.space && <SpaceChoice s={s} value={d.space.id} onChange={(id) => onChange({ spaceId: id })} sharedOnly={d.kind === "poll"} isLabelHidden />}

        {d.askable.length > 0 && (
          <Switch
            label={d.askable.length === 1 ? tr("Ask {name}", { name: nameOf(d.askable[0]) }) : tr("Ask the others")}
            description={d.kind === "poll" ? tr("They vote with one tap.") : tr("They answer with one tap: Yes, Change or No.")}
            value={ask}
            onChange={(on) => { haptic("tap"); onAsk(on); }}
            labelSpacing="spread"
            labelPosition="start"
          />
        )}
        {byLink !== undefined && (
          <Switch
            label={d.waiting.length === 1 ? tr("Ask {name} with a link", { name: d.waiting[0].name }) : tr("Ask the others with a link")}
            description={d.kind === "poll" ? tr("They vote in the browser. No app, no account.") : tr("It becomes a poll with up to 3 times. They vote in the browser: no app, no account.")}
            value={byLink}
            onChange={(on) => { haptic("tap"); onByLink(on); }}
            labelSpacing="spread"
            labelPosition="start"
          />
        )}
        {byLink && d.kind === "event" && <Text type="supporting" color="secondary" textWrap="pretty" data-testid="link-times">{tr("They choose from: {times}", { times: linkTimes(s, d, now).map((w) => whenText(w)).join("; ") })}</Text>}
        {!nobody && d.waiting.length > 0 && !byLink && <Text type="supporting" color="secondary" textWrap="pretty">{tr("Can’t answer yet: {names}", { names: namesOf(s, d.waiting.map((m) => m.id)) })}</Text>}
        {nobody && !byLink && <Text type="supporting" color="secondary" textWrap="pretty">{d.waiting.length === 1 ? tr("Only you see this so far. {name} can answer once they join.", { name: d.waiting[0].name }) : tr("Only you see this so far. The others can answer once they join.")}</Text>}
        {error && (error.field === "time" || error.field === "space") && <div role="alert"><Banner status="error" title={error.message} /></div>}
      </Form>
      {onMore && <Button variant="ghost" size="lg" width="100%" label={tr("More options")} onClick={() => { haptic("tap"); onMore(); }} />}
    </VStack>
  );
}
