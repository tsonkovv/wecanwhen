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
import type { SpaceKind } from "@/lib/domain/entitlements";

const kinds: { kind: SpaceKind; label: string; hint: string; icon: IconName; hue: "orange" | "green" | "purple" | "blue" }[] = [
  { kind: "couple", label: "Couple", hint: "Two schedules, one life", icon: "heart", hue: "orange" },
  { kind: "household", label: "Home", hint: "Groceries, chores, shifts", icon: "home", hue: "green" },
  { kind: "friends", label: "Friends", hint: "Polls, plans, split costs", icon: "users", hue: "purple" },
  { kind: "family", label: "Family", hint: "Everyone in the loop", icon: "layers", hue: "blue" },
];

/**
 * Three short steps with a progress bar that fills as you go (goal-gradient):
 * your name, who the space is for, who's in it. A demo is one tap away for
 * people who just want to look around.
 */
export function Onboarding() {
  const [step, setStep] = useState(0);
  const [signIn, setSignIn] = useState(false);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<SpaceKind>("couple");
  const [spaceName, setSpaceName] = useState("");
  const [people, setPeople] = useState<string[]>([""]);

  return (
    <VStack gap={6} maxWidth={460} className="onboard">
      <HStack justify="between" vAlign="center">
        <img src="/brand/mark.svg" alt="WeCanWhen" width={56} height={46} />
        <Text type="supporting" color="secondary" hasTabularNumbers>Step {step + 1} of 3</Text>
      </HStack>
      <ProgressBar label="Setup progress" isLabelHidden value={((step + 1) / 3) * 100} />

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
        <VStack key="s1" gap={4} className="onboard-step">
          <Heading level={1} type="display-3" textWrap="balance">Who do you make time for, {name.trim()}?</Heading>
          <Text color="secondary" textWrap="pretty">Create your first shared space. You’ll also get a private personal space.</Text>
          <SelectableCardGroup
            label="Space type"
            isLabelHidden
            value={kind}
            onChange={(v: string) => {
              const k = kinds.find((x) => x.kind === v)!;
              setKind(k.kind);
              setSpaceName((n) => (n && !kinds.some((x) => x.label === n) ? n : k.label));
            }}
          >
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
          <Button variant="primary" size="lg" width="100%" label="Continue" onClick={() => { if (!spaceName) setSpaceName(kinds.find((k) => k.kind === kind)!.label); setStep(2); }} />
          <Button variant="ghost" width="100%" label="Skip for now, just me" onClick={() => actions.completeOnboarding(name.trim(), null)} />
        </VStack>
      )}

      {step === 2 && (
        <form key="s2" className="onboard-step" noValidate onSubmit={(e) => { e.preventDefault(); actions.completeOnboarding(name.trim(), { name: spaceName.trim() || "Home", kind, people }); }}>
          <VStack gap={4}>
            <Heading level={1} type="display-3">Who’s in it?</Heading>
            <Text color="secondary" textWrap="pretty">Add people by name so you can plan around them. They can join from their own phones later.</Text>
            <TextInput label="Space name" value={spaceName} onChange={setSpaceName} />
            {people.map((p, i) => (
              <TextInput
                key={i}
                label={`Person ${i + 1}`}
                isOptional={i > 0}
                value={p}
                placeholder={i === 0 ? (kind === "couple" ? "Partner’s name" : "Name") : "Name"}
                onChange={(v) => setPeople((ps) => ps.map((x, j) => (j === i ? v : x)))}
                hasAutoFocus={i === people.length - 1 && i > 0}
              />
            ))}
            {people.length < 7 && <Button variant="ghost" label="Add another person" icon={<Icon icon={glyph("plus")} />} onClick={() => setPeople((p) => [...p, ""])} />}
            <Button type="submit" variant="primary" size="lg" width="100%" label={`Create ${spaceName.trim() || "space"}`} />
            <Button variant="ghost" width="100%" label="Back" onClick={() => setStep(1)} />
          </VStack>
        </form>
      )}
      <Text type="supporting" color="secondary" justify="center">No account needed: without one, your data stays on this device. No tracking.</Text>
    </VStack>
  );
}
