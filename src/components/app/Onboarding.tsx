"use client";
import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { SelectableCard } from "@astryxdesign/core/SelectableCard";
import { SelectableCardGroup } from "@astryxdesign/core/SelectableCardGroup";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import type { IconName } from "@/components/Icon";
import { glyph } from "@/components/ui/glyph";
import { Tile } from "@/components/ui/kit";
import { actions } from "@/lib/store";
import { cloudEnabled } from "@/lib/cloud/client";
import { AccountSection } from "./AccountSection";
import { PLAN_LIMITS, type SpaceKind } from "@/lib/domain/entitlements";

const kinds: { kind: SpaceKind; label: string; hint: string; icon: IconName; hue: "orange" | "green" | "purple" | "blue" }[] = [
  { kind: "couple", label: "Couple", hint: "Two schedules, one life", icon: "heart", hue: "orange" },
  { kind: "household", label: "Home", hint: "Groceries, chores, shifts", icon: "home", hue: "green" },
  { kind: "friends", label: "Friends", hint: "Polls, plans, split costs", icon: "users", hue: "purple" },
  { kind: "family", label: "Family", hint: "Everyone in the loop", icon: "layers", hue: "blue" },
];

/**
 * Two short steps with a progress bar that fills as you go (goal-gradient):
 * your name, then who the space is for and who's in it, on one screen (WCW-042:
 * every extra tap before value costs sign-ups). A demo is one tap away for
 * people who just want to look around.
 */
export function Onboarding() {
  const [step, setStep] = useState(0);
  const [signIn, setSignIn] = useState(false);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<SpaceKind>("couple");
  const [people, setPeople] = useState<string[]>([""]);
  const spaceLabel = kinds.find((k) => k.kind === kind)!.label;
  // The space is named after its type; renaming lives in the space's settings,
  // so first run asks one question less (WCW-042).
  const create = () => actions.completeOnboarding(name.trim(), { name: spaceLabel, kind, people: kind === "couple" ? people.slice(0, 1) : people });

  return (
    <VStack gap={6} maxWidth={460} className="onboard">
      <HStack justify="between" vAlign="center">
        <img src="/brand/mark.svg" alt="WeCanWhen" width={56} height={46} />
        <Text type="supporting" color="secondary" hasTabularNumbers>Step {step + 1} of 2</Text>
      </HStack>
      <ProgressBar label="Setup progress" isLabelHidden value={((step + 1) / 2) * 100} />

      {step === 0 && (
        <form key="s0" className="onboard-step" noValidate onSubmit={(e) => { e.preventDefault(); if (name.trim()) setStep(1); }}>
          <VStack gap={4}>
            <Heading level={1} type="display-2" textWrap="balance">Welcome to WeCanWhen</Heading>
            <Text size="lg" color="secondary" textWrap="pretty">Find time. Make plans. Do life together. Let’s set you up in under a minute.</Text>
            <TextInput label="What should we call you?" value={name} onChange={setName} placeholder="Your first name" autoComplete="given-name" hasAutoFocus enterKeyHint="next" />
            <Button type="submit" variant="primary" size="lg" width="100%" label="Continue" isDisabled={!name.trim()} />
            <Button variant="ghost" width="100%" label="Just exploring? Try it with demo data" onClick={() => actions.loadDemo(name.trim())} />
            {cloudEnabled && !signIn && <Button variant="ghost" width="100%" label="Already have an account? Sign in" onClick={() => setSignIn(true)} />}
          </VStack>
        </form>
      )}
      {step === 0 && signIn && <AccountSection />}

      {step === 1 && (
        <form key="s1" className="onboard-step" noValidate onSubmit={(e) => { e.preventDefault(); create(); }}>
          <VStack gap={4}>
            <Heading level={1} type="display-3" textWrap="balance">Who do you make time for, {name.trim()}?</Heading>
            <Text color="secondary" textWrap="pretty">Create your first shared space. You’ll also get a private personal space.</Text>
            <SelectableCardGroup label="Space type" isLabelHidden value={kind} onChange={(v: string) => setKind(kinds.find((x) => x.kind === v)!.kind)}>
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
            {people.map((p, i) => (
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
            {kind !== "couple" && people.length < PLAN_LIMITS.free.membersPerSharedSpace - 1 && <Button variant="ghost" label="Add another person" icon={<Icon icon={glyph("plus")} />} onClick={() => setPeople((p) => [...p, ""])} />}
            <Button type="submit" variant="primary" size="lg" width="100%" label={`Create ${spaceLabel}`} />
            <Text type="supporting" color="secondary" textWrap="pretty">They can join from their own phones later. You can rename the space any time.</Text>
            <Button variant="ghost" width="100%" label="Skip for now, just me" onClick={() => actions.completeOnboarding(name.trim(), null)} />
          </VStack>
        </form>
      )}
      <Text type="supporting" color="secondary" justify="center">No account needed: without one, your data stays on this device. No tracking.</Text>
    </VStack>
  );
}
