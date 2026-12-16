"use client";
/**
 * First-run questions (WCW-061), shared by every setup flow: on-device setup and
 * the step after a new account's code. Each is one tap where it can be:
 * age range on the name screen, working time moves on by itself, and "who is
 * it for" creates the space. Answers about you go to device prefs only.
 */
import { useState } from "react";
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
import { VStack } from "@astryxdesign/core/VStack";
import { useAccount } from "@/lib/cloud/auth";
import type { IconName } from "@/components/Icon";
import { glyph } from "@/components/ui/glyph";
import { Tile } from "@/components/ui/kit";
import { hueFor } from "@/components/ui/spaceHue";
import { fmtDateLong, greeting, todayISO } from "@/lib/dates";
import { AGE_RANGES, WORK, type AgeRange, type Work } from "@/lib/aboutYou";
import { PLAN_LIMITS, type SpaceKind } from "@/lib/domain/entitlements";
import type { BudgetCategory } from "@/lib/domain/budget";
import type { Currency } from "@/lib/domain/money";
import { BudgetFields, readDraft, startingDraft, type BudgetDraft } from "@/components/app/BudgetFields";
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
 * budget: what the group shares each month, if they answered (WCW-082, optional).
 */
export type FirstSpace = { name: string; kind: SpaceKind; people: string[]; budget?: { monthlyMinor: number; categories: BudgetCategory[] } } | null;

/** Kinds of space that get asked what they share each month at setup. */
const BUDGET_ASKED = new Set<SpaceKind>(["couple", "household", "family"]);

/**
 * Age as a range, never a birth date, and optional (new-user review 2026-12-16):
 * nothing waits on it. Tapping the picked range again clears it.
 * Round pills like the space filter on Today, so setup already feels like the app.
 */
export function AgePicker({ value, onChange }: { value: AgeRange | null; onChange: (a: AgeRange | null) => void }) {
  return (
    <VStack gap={2}>
      <HStack gap={2} vAlign="center">
        <Text type="label" id="age-label">{tr("Your age")}</Text>
        <Text type="supporting" color="secondary">{tr("Optional")}</Text>
      </HStack>
      <HStack gap={2} wrap="wrap" role="group" aria-labelledby="age-label" className="btn-wrap">
        {AGE_RANGES.map((a) => (
          <ToggleButton key={a.id} label={tr(a.label)} size="md" isPressed={value === a.id} pressedIcon={<Icon icon={glyph("check")} />} onPressedChange={() => onChange(value === a.id ? null : a.id)}>
            {tr(a.label)}
          </ToggleButton>
        ))}
      </HStack>
    </VStack>
  );
}

/** When you work: one tap picks and moves on; null = skipped. */
const WORK_LOOK: Record<Work, { icon: IconName; hue: "orange" | "green" | "purple" | "blue" | "yellow" }> = {
  days: { icon: "sun", hue: "yellow" },
  shifts: { icon: "clock", hue: "orange" },
  nights: { icon: "star", hue: "purple" },
  varies: { icon: "sliders", hue: "blue" },
  none: { icon: "home", hue: "green" },
};

export function WorkStep({ name, value, onPick }: { name: string; value: Work | null; onPick: (w: Work | null) => void }) {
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
      {value && <Button variant="primary" size="lg" width="100%" label={tr("Continue")} onClick={() => onPick(value)} />}
      <Button variant="ghost" width="100%" label={tr("Skip this one")} onClick={() => onPick(null)} />
    </VStack>
  );
}

/**
 * Personal or group use. Group types name the space after the type (rename any
 * time, WCW-042) and ask for the people in it, all on this one screen.
 */
export function WhoForStep({ onCreate, onBack, onKind, currency }: { onCreate: (first: FirstSpace) => void; onBack?: () => void; onKind?: (k: SpaceKind | "solo") => void; currency: Currency }) {
  const { session } = useAccount();
  const [kind, setKindState] = useState<SpaceKind | "solo">("couple");
  const setKind = (k: SpaceKind | "solo") => { setKindState(k); onKind?.(k); };
  const [people, setPeople] = useState<string[]>([""]);
  const solo = kind === "solo";
  const label = solo ? "" : kindText(kinds.find((k) => k.kind === kind)!);
  // Optional: what the group shares each month. Closed until asked; closing it again skips it.
  const [budget, setBudget] = useState<BudgetDraft | null>(null);
  const read = budget ? readDraft(budget) : null;
  const asked = !solo && BUDGET_ASKED.has(kind as SpaceKind);
  const who = kind === "couple" ? people.slice(0, 1) : people;
  const create = () => {
    if (read && !read.ok) return; // the field shows what can't be read
    const answer = asked && read?.ok && read.monthlyMinor > 0 ? { monthlyMinor: read.monthlyMinor, categories: read.categories.filter((c) => c.plannedMinor > 0) } : undefined;
    onCreate(solo ? null : { name: label, kind, people: who, ...(answer ? { budget: answer } : {}) });
  };

  return (
    <form className="onboard-step" noValidate onSubmit={(e) => { e.preventDefault(); create(); }}>
      <VStack gap={4}>
        <Heading level={1} type="display-3" textWrap="balance">{tr("Who is it for?")}</Heading>
        <Text color="secondary" textWrap="pretty">{solo ? tr("Your own calendar, lists and plans. Add people any time.") : tr("A shared space for you and your people. You also get a private personal space.")}</Text>
        <SelectableCardGroup label={tr("Who it’s for")} isLabelHidden value={kind} onChange={(v: string) => setKind(v as SpaceKind | "solo")}>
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
        {!solo && people.map((p, i) => (
          <TextInput
            key={i}
            label={i === 0 ? (kind === "couple" ? tr("Your partner") : tr("Who else is in it?")) : tr("Person {n}", { n: i + 1 })}
            isOptional
            value={p}
            placeholder={i === 0 && kind === "couple" ? tr("Partner’s name") : tr("Name")}
            onChange={(v) => setPeople((ps) => ps.map((x, j) => (j === i ? v : x)))}
            hasAutoFocus={i === people.length - 1 && i > 0}
            enterKeyHint="go"
          />
        ))}
        {!solo && kind !== "couple" && people.length < PLAN_LIMITS.free.membersPerSharedSpace - 1 && <Button variant="ghost" label={tr("Add another person")} icon={<Icon icon={glyph("plus")} />} onClick={() => setPeople((p) => [...p, ""])} />}
        {asked && (budget ? (
          <Card padding={3} elevation="low">
            <VStack gap={3}>
              <HStack justify="between" vAlign="start" gap={2}>
                <VStack gap={0.5}>
                  <Text weight="semibold">{tr("What do you share each month?")}</Text>
                  <Text type="supporting" color="secondary" textWrap="pretty">{tr("Rough is fine. You’ll see it fill up as costs come in.")}</Text>
                </VStack>
                <span className="no-shrink"><Button variant="ghost" label={tr("Skip")} onClick={() => setBudget(null)} /></span>
              </HStack>
              <BudgetFields value={budget} onChange={setBudget} currency={currency} people={Math.max(kind === "couple" ? 2 : 1, 1 + who.filter((p) => p.trim()).length)} kind={kind} ringSize={96} />
            </VStack>
          </Card>
        ) : (
          <Button variant="ghost" width="100%" label={tr("Add what you share each month (optional)")} icon={<Icon icon={glyph("coins")} />} onClick={() => setBudget(startingDraft(kind))} />
        ))}
        <Button type="submit" variant="primary" size="lg" width="100%" label={solo ? tr("Start planning") : tr("Create {space}", { space: label })} isDisabled={!!read && !read.ok} />
        {!solo && <Text type="supporting" color="secondary" textWrap="pretty">{session ? tr("They can join from their own phones later.") : tr("To invite them from their own phones, sign in later on the You tab.")} {tr("You can rename the space any time.")}</Text>}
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
