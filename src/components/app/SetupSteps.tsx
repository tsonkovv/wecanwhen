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

export const kinds: { kind: SpaceKind; label: string; hint: string; icon: IconName; hue: "orange" | "green" | "purple" | "blue" }[] = [
  { kind: "couple", label: "Couple", hint: "Two schedules, one life", icon: "heart", hue: "orange" },
  { kind: "household", label: "Home", hint: "Groceries, chores, shifts", icon: "home", hue: "green" },
  { kind: "friends", label: "Friends", hint: "Polls, plans, split costs", icon: "users", hue: "purple" },
  { kind: "family", label: "Family", hint: "Everyone in the loop", icon: "layers", hue: "blue" },
];

/**
 * First shared space to create, or null for "Just me" (personal space only).
 * budget: what the group shares each month, if they answered (WCW-082, optional).
 */
export type FirstSpace = { name: string; kind: SpaceKind; people: string[]; budget?: { monthlyMinor: number; categories: BudgetCategory[] } } | null;

/** Kinds of space that get asked what they share each month at setup. */
const BUDGET_ASKED = new Set<SpaceKind>(["couple", "household", "family"]);

/**
 * Age as a range, never a birth date; "Prefer not to say" always allowed.
 * Round pills like the space filter on Today, so setup already feels like the app.
 */
export function AgePicker({ value, onChange }: { value: AgeRange | null; onChange: (a: AgeRange) => void }) {
  return (
    <VStack gap={2}>
      <Text type="label" id="age-label">Your age</Text>
      <HStack gap={2} wrap="wrap" role="group" aria-labelledby="age-label">
        {AGE_RANGES.map((a) => (
          <ToggleButton key={a.id} label={a.label} size="md" isPressed={value === a.id} pressedIcon={<Icon icon={glyph("check")} />} onPressedChange={() => onChange(a.id)}>
            {a.label}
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
      <Heading level={1} type="display-3" textWrap="balance">{name ? `When do you work, ${name}?` : "When do you work?"}</Heading>
      <Text color="secondary" textWrap="pretty">So free time is easier to find. You can change it in Settings.</Text>
      <SelectableCardGroup label="When you work" isLabelHidden value={value ?? ""} onChange={(v: string) => onPick(v as Work)}>
        {WORK.map((w) => (
          <SelectableCard key={w.id} value={w.id} label={w.label} padding={3} width="100%">
            <HStack gap={3} vAlign="center">
              <Tile hue={WORK_LOOK[w.id].hue}><Icon icon={glyph(WORK_LOOK[w.id].icon)} /></Tile>
              <VStack gap={0.5}>
                <Text weight="semibold">{w.label}</Text>
                <Text type="supporting" color="secondary">{w.hint}</Text>
              </VStack>
            </HStack>
          </SelectableCard>
        ))}
      </SelectableCardGroup>
      {value && <Button variant="primary" size="lg" width="100%" label="Continue" onClick={() => onPick(value)} />}
      <Button variant="ghost" width="100%" label="Skip this one" onClick={() => onPick(null)} />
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
  const label = solo ? "" : kinds.find((k) => k.kind === kind)!.label;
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
        <Heading level={1} type="display-3" textWrap="balance">Who is it for?</Heading>
        <Text color="secondary" textWrap="pretty">{solo ? "Your own calendar, lists and plans. Add people any time." : "A shared space for you and your people. You also get a private personal space."}</Text>
        <SelectableCardGroup label="Who it’s for" isLabelHidden value={kind} onChange={(v: string) => setKind(v as SpaceKind | "solo")}>
          <SelectableCard value="solo" label="Just me" padding={3} width="100%">
            <HStack gap={3} vAlign="center">
              <Tile hue="orange"><Icon icon={glyph("calendar")} /></Tile>
              <VStack gap={0.5}>
                <Text weight="semibold">Just me</Text>
                <Text type="supporting" color="secondary">Personal use for now</Text>
              </VStack>
            </HStack>
          </SelectableCard>
          {kinds.map((k) => (
            <SelectableCard key={k.kind} value={k.kind} label={k.label} padding={3} width="calc(50% - 6px)">
              <VStack gap={1.5}>
                <Tile hue={k.hue}><Icon icon={glyph(k.icon)} /></Tile>
                <Text weight="semibold">{k.label}</Text>
                <Text type="supporting" color="secondary">{k.hint}</Text>
              </VStack>
            </SelectableCard>
          ))}
        </SelectableCardGroup>
        {!solo && people.map((p, i) => (
          <TextInput
            key={i}
            label={i === 0 ? (kind === "couple" ? "Your partner" : "Who else is in it?") : `Person ${i + 1}`}
            isOptional
            value={p}
            placeholder={i === 0 && kind === "couple" ? "Partner’s name" : "Name"}
            onChange={(v) => setPeople((ps) => ps.map((x, j) => (j === i ? v : x)))}
            hasAutoFocus={i === people.length - 1 && i > 0}
            enterKeyHint="go"
          />
        ))}
        {!solo && kind !== "couple" && people.length < PLAN_LIMITS.free.membersPerSharedSpace - 1 && <Button variant="ghost" label="Add another person" icon={<Icon icon={glyph("plus")} />} onClick={() => setPeople((p) => [...p, ""])} />}
        {asked && (budget ? (
          <Card padding={3} elevation="low">
            <VStack gap={3}>
              <HStack justify="between" vAlign="start" gap={2}>
                <VStack gap={0.5}>
                  <Text weight="semibold">What do you share each month?</Text>
                  <Text type="supporting" color="secondary" textWrap="pretty">Rough is fine. You’ll see it fill up as costs come in.</Text>
                </VStack>
                <span className="no-shrink"><Button variant="ghost" label="Skip" onClick={() => setBudget(null)} /></span>
              </HStack>
              <BudgetFields value={budget} onChange={setBudget} currency={currency} people={Math.max(kind === "couple" ? 2 : 1, 1 + who.filter((p) => p.trim()).length)} kind={kind} ringSize={96} />
            </VStack>
          </Card>
        ) : (
          <Button variant="ghost" width="100%" label="Add what you share each month (optional)" icon={<Icon icon={glyph("coins")} />} onClick={() => setBudget(startingDraft(kind))} />
        ))}
        <Button type="submit" variant="primary" size="lg" width="100%" label={solo ? "Start planning" : `Create ${label}`} isDisabled={!!read && !read.ok} />
        {!solo && <Text type="supporting" color="secondary" textWrap="pretty">{session ? "They can join from their own phones later." : "To invite them from their own phones, sign in later on the You tab."} You can rename the space any time.</Text>}
        {onBack && <Button variant="ghost" width="100%" label="Back" onClick={onBack} />}
      </VStack>
    </form>
  );
}

const WORK_LINE: Record<Work, string> = {
  days: "Evenings and weekends, lined up with your people.",
  shifts: "Your rota goes in once. Everyone sees when you’re off.",
  nights: "Your nights and their days, finally on one screen.",
  varies: "Mark free time as it comes. We’ll find the overlap.",
  none: "More time to give. Let’s fill it with plans.",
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
          <Heading level={2} type="display-3" textWrap="balance">{`${greeting()}, ${name.trim() || "you"}.`}</Heading>
          <Text color="secondary" textWrap="pretty">{work ? WORK_LINE[work] : "Find time. Make plans. Do life together."}</Text>
        </VStack>
        <HStack gap={2} wrap="wrap">
          <Badge label="Personal" icon={<span className="swatch-dot hue-purple" />} />
          {space && <Badge label={space.label} icon={<span className={`swatch-dot hue-${hueFor(space.kind)}`} />} />}
        </HStack>
        <Card variant={space ? "green" : "purple"} padding={5}>
          <VStack gap={2}>
            <Text type="label" color="secondary">{space ? "Next shared time" : "Your week"}</Text>
            <Heading level={3}>{space ? "When are you all free?" : "Plans, lists and to-dos in one place"}</Heading>
            <Text color="secondary" textWrap="pretty">
              {space ? "Add free and busy times and we’ll find the overlap." : "Add people whenever you’re ready."}
              {area.trim() ? ` Places to meet near ${area.trim()}.` : ""}
            </Text>
          </VStack>
        </Card>
      </VStack>
    </Card>
  );
}
