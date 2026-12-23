"use client";
/**
 * First-run questions (WCW-061, WCW-167), shared by every setup flow: on-device
 * setup and the steps after a new account's code. When you work, then your next
 * 7 days (shifts painted or free evenings tapped), then who it's for. No age
 * (funnel brief 2026-12-19). Answers about you go to device prefs only.
 */
import { Fragment, useEffect, useState } from "react";
import { SIMPLIFY } from "@/lib/simplify";
import { CALENDAR_IMPORT } from "@/lib/calendarImportFlag";
import { HINT_KEY, setFlag } from "@/lib/importStore";
import { readEntryKind } from "@/lib/entryKind";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { SelectableCard } from "@astryxdesign/core/SelectableCard";
import { SelectableCardGroup } from "@astryxdesign/core/SelectableCardGroup";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { ToggleButton } from "@astryxdesign/core/ToggleButton";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { VStack } from "@astryxdesign/core/VStack";
import { useAccount } from "@/lib/cloud/auth";
import type { IconName } from "@/components/Icon";
import { glyph } from "@/components/ui/glyph";
import { Tile } from "@/components/ui/kit";
import { hueFor } from "@/components/ui/spaceHue";
import { atLocal, fmtDateLong, fmtDateShort, fmtTimeShort, fmtWeekdayShort, greeting, parseISODate, todayISO } from "@/lib/dates";
import { pressable } from "@/lib/press";
import { haptic } from "@/lib/prefs";
import type { Stamp } from "@/lib/paint";
import { EVENING, nextDays, SETUP_STAMPS, type WeekDraft } from "@/lib/setupWeek";
import { WORK, type Work } from "@/lib/aboutYou";
import { PLAN_LIMITS, type SpaceKind } from "@/lib/domain/entitlements";
import { msg, tr, trc } from "@/lib/i18n";

export const kinds: { kind: SpaceKind; label: string; hint: string; icon: IconName; hue: "orange" | "green" | "purple" | "blue" }[] = [
  { kind: "couple", label: msg("Couple"), hint: msg("Two schedules, one life"), icon: "heart", hue: "orange" },
  { kind: "household", label: msg("Home"), hint: msg("Groceries, chores, shifts"), icon: "home", hue: "green" },
  { kind: "friends", label: msg("Friends"), hint: msg("Polls, plans, split costs"), icon: "users", hue: "purple" },
  { kind: "family", label: msg("Family"), hint: msg("Everyone in the loop"), icon: "layers", hue: "blue" },
];

/** A kind's name in the app's language; "Home" is the household, not the home screen (WCW-099). */
const kindText = (k: (typeof kinds)[number]) => (k.kind === "household" ? trc("space", "Home") : tr(k.label));

/**
 * First shared space to create, or null for "Just me" (personal space only).
 * The monthly budget is no longer asked here: it comes as an offer after the
 * first kept plan (funnel brief 2026-12-19).
 */
export type FirstSpace = { name: string; kind: SpaceKind; people: string[] } | null;

/** On two lines, a hyphened word stays in one piece: not "free-" over "time link". */
const wholeWords = (text: string) => text.split(" ").map((w, i) => <Fragment key={i}>{i > 0 && " "}{w.includes("-") ? <span className="nobr">{w}</span> : w}</Fragment>);

/** When you work: a tap picks, Continue moves on (no jump on a mis-tap); Skip is always there. */
const WORK_LOOK: Record<Work, { icon: IconName; hue: "orange" | "green" | "purple" | "blue" | "yellow" }> = {
  days: { icon: "sun", hue: "yellow" },
  shifts: { icon: "clock", hue: "orange" },
  nights: { icon: "star", hue: "purple" },
  varies: { icon: "sliders", hue: "blue" },
  none: { icon: "home", hue: "green" },
};

/** Shift-like answers paint their week; the rest tap free evenings. */
export const paintsShifts = (w: Work | null) => w === "shifts" || w === "nights" || w === "varies";

export function WorkStep({ name, value, onPick, onContinue, onSkip, onBack }: { name: string; value: Work | null; onPick: (w: Work) => void; onContinue: () => void; onSkip: () => void; onBack?: () => void }) {
  const skip = tr("Skip, I’ll send a free-time link instead");
  return (
    <VStack gap={4} className="onboard-step">
      <Heading level={1} type="display-3" textWrap="balance">{name ? tr("When do you work, {name}?", { name }) : tr("When do you work?")}</Heading>
      <Text color="secondary" textWrap="pretty">{tr("So free time is easier to find. You can change it in Settings.")}</Text>
      <SelectableCardGroup label={tr("When you work")} isLabelHidden value={value ?? ""} onChange={(v: string) => onPick(v as Work)}>
        {WORK.map((w) => (
          <SelectableCard key={w.id} value={w.id} label={tr(w.label)} padding={3} width="100%">
            <HStack gap={3} vAlign="center">
              <Tile hue={WORK_LOOK[w.id].hue}><Icon icon={glyph(WORK_LOOK[w.id].icon)} /></Tile>
              <VStack gap={0.5}>
                <Text weight="semibold">{tr(w.label)}</Text>
                <Text type="supporting" color="secondary">{tr(w.hint)}</Text>
              </VStack>
            </HStack>
          </SelectableCard>
        ))}
      </SelectableCardGroup>
      <Button variant="primary" size="lg" width="100%" label={tr("Continue")} isDisabled={!value} onClick={onContinue} />
      <VStack className="btn-wrap"><Button variant="ghost" width="100%" label={skip} onClick={onSkip}>{wholeWords(skip)}</Button></VStack>
      {onBack && <Button variant="ghost" width="100%" label={tr("Back")} onClick={onBack} />}
    </VStack>
  );
}

const STAMP_WORD: Record<string, string> = { early: msg("Early"), late: msg("Late"), night: msg("Night"), off: msg("Off") };
const stampTime = (st: Stamp) => `${fmtTimeShort(atLocal("2026-01-05", st.from))}–${fmtTimeShort(atLocal("2026-01-05", st.to))}`;

/**
 * Your next 7 days, right inside setup. Shifts: pick Early, Late, Night or Off,
 * then tap the days (tap again to clear), and "same next week" copies it on.
 * Regular hours: tap the evenings you're usually free. Both can be skipped.
 */
export function WeekStep({ mode, value, onChange, repeat, onRepeat, onDone, onSkip, onBack }: { mode: "shifts" | "evenings"; value: WeekDraft; onChange: (d: WeekDraft) => void; repeat: boolean; onRepeat: (r: boolean) => void; onDone: () => void; onSkip: () => void; onBack: () => void }) {
  const [brush, setBrush] = useState(SETUP_STAMPS[0].id);
  const days = nextDays(todayISO());
  const shifts = mode === "shifts";
  const tap = (d: string) => {
    const id = shifts ? brush : EVENING.id;
    const next = { ...value };
    if (next[d] === id) delete next[d];
    else next[d] = id;
    haptic("tap");
    onChange(next);
  };
  const count = Object.keys(value).length;
  return (
    <VStack gap={4} className="onboard-step">
      <Heading level={1} type="display-3" textWrap="balance">{shifts ? tr("Paint your next 7 days") : tr("Which evenings are you usually free?")}</Heading>
      <Text color="secondary" textWrap="pretty">{shifts ? tr("Pick a shift, then tap the days. Tap a day again to clear it.") : tr("Tap them. Your people see free or busy, never what you do.")}</Text>
      {shifts && (
        <HStack gap={2} wrap="wrap" role="group" aria-label={tr("Shift")} className="btn-wrap">
          {SETUP_STAMPS.map((st) => (
            <ToggleButton key={st.id} label={`${tr(STAMP_WORD[st.id] ?? st.name)} ${stampTime(st)}`} size="md" isPressed={brush === st.id} onPressedChange={() => setBrush(st.id)}>
              <span className={`setup-swatch hue-${st.hue}`} aria-hidden="true" />{tr(STAMP_WORD[st.id] ?? st.name)}
            </ToggleButton>
          ))}
        </HStack>
      )}
      <div className="setup-week" role="group" aria-label={tr("Next 7 days")}>
        {days.map((d) => {
          const id = value[d];
          const st = id ? (id === EVENING.id ? EVENING : SETUP_STAMPS.find((x) => x.id === id)) : null;
          const word = st ? (st.id === EVENING.id ? tr("Free") : tr(STAMP_WORD[st.id] ?? st.name)) : "";
          return (
            <button key={d} type="button" className={`setup-day${st ? ` is-set hue-${st.hue}` : ""}`} {...pressable} aria-pressed={!!st} aria-label={`${fmtDateShort(d)}${word ? `: ${word}` : ""}`} onClick={() => tap(d)}>
              <span>{fmtWeekdayShort(d)}</span>
              <strong>{parseISODate(d).getDate()}</strong>
              <small>{word || "\u00a0"}</small>
            </button>
          );
        })}
      </div>
      <CheckboxInput label={tr("Same again next week")} value={repeat} onChange={onRepeat} />
      <Button variant="primary" size="lg" width="100%" label={count ? tr("Continue") : tr("Continue without")} onClick={onDone} />
      {/* Calendar import (WCW-198): never inside setup; Today offers it first once you're in. */}
      {CALENDAR_IMPORT && !count && (
        <Button variant="ghost" width="100%" label={tr("I keep a calendar app: bring it in after setup")} data-testid="setup-calendar"
          onClick={() => { setFlag(HINT_KEY, true); onSkip(); }} />
      )}
      <HStack gap={2} justify="between">
        <Button variant="ghost" label={tr("Back")} onClick={onBack} />
        <Button variant="ghost" label={tr("Skip")} onClick={onSkip} />
      </HStack>
    </VStack>
  );
}

/**
 * Personal or group use. Nothing is picked for you (funnel brief 2026-12-19); a
 * group gets an optional name and the people in it. Nobody gets an email here:
 * they join from the invite link you send once the space exists.
 */
export function WhoForStep({ onCreate, onBack, onKind }: { onCreate: (first: FirstSpace) => void; onBack?: () => void; onKind?: (k: SpaceKind | "solo") => void }) {
  const { session } = useAccount();
  // Simplify item 9 (WCW-185): preselected only when the page they came from says who it's for.
  const [kind, setKindState] = useState<SpaceKind | "solo" | null>(() => (SIMPLIFY ? readEntryKind() : null));
  const [err, setErr] = useState("");
  const setKind = (k: SpaceKind | "solo") => { setKindState(k); setErr(""); onKind?.(k); };
  // Tell the live preview about a preselected kind once.
  useEffect(() => { if (kind) onKind?.(kind); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [people, setPeople] = useState<string[]>([""]);
  const [spaceName, setSpaceName] = useState("");
  const solo = kind === "solo";
  const group = kind && !solo ? kinds.find((k) => k.kind === kind)! : null;
  const label = group ? kindText(group) : "";
  const who = kind === "couple" ? people.slice(0, 1) : people;
  const create = () => {
    if (!kind) { setErr(tr("Pick one to go on.")); return; }
    onCreate(solo ? null : { name: spaceName.trim().slice(0, 60) || label, kind: kind as SpaceKind, people: who });
  };

  return (
    <form className="onboard-step" noValidate onSubmit={(e) => { e.preventDefault(); create(); }}>
      <VStack gap={4}>
        <Heading level={1} type="display-3" textWrap="balance">{tr("Who is it for?")}</Heading>
        <Text color="secondary" textWrap="pretty">{solo ? tr("Your own calendar, lists and plans. Add people any time.") : tr("A shared space for you and your people. You also get a private personal space.")}</Text>
        <SelectableCardGroup label={tr("Who it’s for")} isLabelHidden value={kind ?? ""} onChange={(v: string) => setKind(v as SpaceKind | "solo")}>
          <SelectableCard value="solo" label={tr("Just me")} padding={3} width="100%">
            <HStack gap={3} vAlign="center">
              <Tile hue="orange"><Icon icon={glyph("calendar")} /></Tile>
              <VStack gap={0.5}>
                <Text weight="semibold">{tr("Just me")}</Text>
                <Text type="supporting" color="secondary">{tr("Personal use for now")}</Text>
              </VStack>
            </HStack>
          </SelectableCard>
          {kinds.map((k) => (
            <SelectableCard key={k.kind} value={k.kind} label={kindText(k)} padding={3} width="calc(50% - 6px)">
              <VStack gap={1.5}>
                <Tile hue={k.hue}><Icon icon={glyph(k.icon)} /></Tile>
                <Text weight="semibold">{kindText(k)}</Text>
                <Text type="supporting" color="secondary">{tr(k.hint)}</Text>
              </VStack>
            </SelectableCard>
          ))}
        </SelectableCardGroup>
        {err && <Text role="alert" color="secondary">{err}</Text>}
        {group && (
          <TextInput
            label={tr("Name your space")}
            isOptional
            value={spaceName}
            placeholder={label}
            onChange={(v) => setSpaceName(v.slice(0, 60))}
            enterKeyHint="next"
          />
        )}
        {group && people.map((p, i) => (
          <TextInput
            key={i}
            label={i === 0 ? (kind === "couple" ? tr("Your partner’s name") : tr("Who else is in it?")) : tr("Person {n}", { n: i + 1 })}
            isOptional
            description={i === 0 ? (session ? tr("Just so the space shows their name. They join from an invite link you send next, on their own phone.") : tr("Just so the space shows their name. To have them join from their own phone, create a free account later on the You tab.")) : undefined}
            value={p}
            placeholder={tr("First name")}
            onChange={(v) => setPeople((ps) => ps.map((x, j) => (j === i ? v : x)))}
            hasAutoFocus={i === people.length - 1 && i > 0}
            enterKeyHint="go"
          />
        ))}
        {group && kind !== "couple" && people.length < PLAN_LIMITS.free.membersPerSharedSpace - 1 && <Button variant="ghost" label={tr("Add another person")} icon={<Icon icon={glyph("plus")} />} onClick={() => setPeople((p) => [...p, ""])} />}
        <Button type="submit" variant="primary" size="lg" width="100%" label={solo ? tr("Start planning") : tr("Create space")} />
        {group && <Text type="supporting" color="secondary" textWrap="pretty">{tr("You can rename the space any time.")}</Text>}
        {onBack && <Button variant="ghost" width="100%" label={tr("Back")} onClick={onBack} />}
      </VStack>
    </form>
  );
}

const WORK_LINE: Record<Work, string> = {
  days: msg("Evenings and weekends, lined up with your people."),
  shifts: msg("Your rota goes in once. Everyone sees when you’re off."),
  nights: msg("Your nights and their days, finally on one screen."),
  varies: msg("Mark free time as it comes. We’ll find the overlap."),
  none: msg("More time to give. Let’s fill it with plans."),
};

/**
 * What the app will look like, filling in as you answer (desktop only): the
 * same greeting, space pills and "next shared time" card as Today.
 */
export function SetupPreview({ name, work, kind, area }: { name: string; work: Work | null; kind: SpaceKind | "solo" | null; area: string }) {
  const space = kind && kind !== "solo" ? kinds.find((k) => k.kind === kind) : null;
  return (
    <Card padding={6} elevation="high" aria-hidden="true">
      <VStack gap={5}>
        <VStack gap={1}>
          <Text type="supporting" color="secondary">{fmtDateLong(todayISO())}</Text>
          <Heading level={2} type="display-3" textWrap="balance">{greeting(name.trim())}</Heading>
          <Text color="secondary" textWrap="pretty">{work ? tr(WORK_LINE[work]) : tr("Find time. Make plans. Do life together.")}</Text>
        </VStack>
        <HStack gap={2} wrap="wrap">
          <Badge label={tr("Personal")} icon={<span className="swatch-dot hue-purple" />} />
          {space && <Badge label={kindText(space)} icon={<span className={`swatch-dot hue-${hueFor(space.kind)}`} />} />}
        </HStack>
        <Card variant={space ? "green" : "purple"} padding={5}>
          <VStack gap={2}>
            <Text type="label" color="secondary">{space ? tr("Next shared time") : tr("Your week")}</Text>
            <Heading level={3}>{space ? tr("When are you all free?") : tr("Plans, lists and to-dos in one place")}</Heading>
            <Text color="secondary" textWrap="pretty">
              {space ? tr("Add free and busy times and we’ll find the overlap.") : tr("Add people whenever you’re ready.")}
              {area.trim() ? ` ${tr("Places to meet near {area}.", { area: area.trim() })}` : ""}
            </Text>
          </VStack>
        </Card>
      </VStack>
    </Card>
  );
}
