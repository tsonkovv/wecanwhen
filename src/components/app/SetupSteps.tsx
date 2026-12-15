"use client";
/**
 * First-run questions (WCW-061), shared by every setup flow: on-device setup and
 * the step after a new account's code. Each is one tap where it can be:
 * age range on the name screen, working time moves on by itself, and "who is
 * it for" creates the space. Answers about you go to device prefs only.
 */
import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { SelectableCard } from "@astryxdesign/core/SelectableCard";
import { SelectableCardGroup } from "@astryxdesign/core/SelectableCardGroup";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import type { IconName } from "@/components/Icon";
import { glyph } from "@/components/ui/glyph";
import { Tile } from "@/components/ui/kit";
import { AGE_RANGES, WORK, type AgeRange, type Work } from "@/lib/aboutYou";
import type { SpaceKind } from "@/lib/domain/entitlements";

export const kinds: { kind: SpaceKind; label: string; hint: string; icon: IconName; hue: "orange" | "green" | "purple" | "blue" }[] = [
  { kind: "couple", label: "Couple", hint: "Two schedules, one life", icon: "heart", hue: "orange" },
  { kind: "household", label: "Home", hint: "Groceries, chores, shifts", icon: "home", hue: "green" },
  { kind: "friends", label: "Friends", hint: "Polls, plans, split costs", icon: "users", hue: "purple" },
  { kind: "family", label: "Family", hint: "Everyone in the loop", icon: "layers", hue: "blue" },
];

/** First shared space to create, or null for "Just me" (personal space only). */
export type FirstSpace = { name: string; kind: SpaceKind; people: string[] } | null;

/** Age as a range, never a birth date; "Prefer not to say" always allowed. */
export function AgePicker({ value, onChange }: { value: AgeRange | null; onChange: (a: AgeRange) => void }) {
  return (
    <SelectableCardGroup label="Your age" value={value ?? ""} onChange={(v: string) => onChange(v as AgeRange)}>
      {AGE_RANGES.map((a) => (
        <SelectableCard key={a.id} value={a.id} label={a.label} padding={2} width={a.id === "skip" ? "100%" : "calc(33.333% - 8px)"}>
          <Text weight="semibold" justify="center" hasTabularNumbers>{a.label}</Text>
        </SelectableCard>
      ))}
    </SelectableCardGroup>
  );
}

/** When you work: one tap picks and moves on; null = skipped. */
export function WorkStep({ name, value, onPick }: { name: string; value: Work | null; onPick: (w: Work | null) => void }) {
  return (
    <VStack gap={4} className="onboard-step">
      <Heading level={1} type="display-3" textWrap="balance">{name ? `When do you work, ${name}?` : "When do you work?"}</Heading>
      <Text color="secondary" textWrap="pretty">So free time is easier to find. You can change it in Settings.</Text>
      <SelectableCardGroup label="When you work" isLabelHidden value={value ?? ""} onChange={(v: string) => onPick(v as Work)}>
        {WORK.map((w) => (
          <SelectableCard key={w.id} value={w.id} label={w.label} padding={3} width="100%">
            <VStack gap={0.5}>
              <Text weight="semibold">{w.label}</Text>
              <Text type="supporting" color="secondary">{w.hint}</Text>
            </VStack>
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
export function WhoForStep({ onCreate, onBack }: { onCreate: (first: FirstSpace) => void; onBack?: () => void }) {
  const [kind, setKind] = useState<SpaceKind | "solo">("couple");
  const [people, setPeople] = useState<string[]>([""]);
  const solo = kind === "solo";
  const label = solo ? "" : kinds.find((k) => k.kind === kind)!.label;
  const create = () => onCreate(solo ? null : { name: label, kind, people: kind === "couple" ? people.slice(0, 1) : people });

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
        {!solo && kind !== "couple" && people.length < 7 && <Button variant="ghost" label="Add another person" icon={<Icon icon={glyph("plus")} />} onClick={() => setPeople((p) => [...p, ""])} />}
        <Button type="submit" variant="primary" size="lg" width="100%" label={solo ? "Start planning" : `Create ${label}`} />
        {!solo && <Text type="supporting" color="secondary" textWrap="pretty">They can join from their own phones later. You can rename the space any time.</Text>}
        {onBack && <Button variant="ghost" width="100%" label="Back" onClick={onBack} />}
      </VStack>
    </form>
  );
}
