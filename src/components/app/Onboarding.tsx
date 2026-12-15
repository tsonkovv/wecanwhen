"use client";
import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import { actions } from "@/lib/store";
import { setPrefs } from "@/lib/prefs";
import { AREA_MAX, cleanArea, type AgeRange, type Work } from "@/lib/aboutYou";
import { cloudEnabled } from "@/lib/cloud/client";
import { AccountSection } from "./AccountSection";
import { AgePicker, WhoForStep, WorkStep } from "./SetupSteps";

/**
 * Three short steps with a progress bar that fills as you go (goal-gradient):
 * 1 your name and age range, 2 when you work (one tap moves on), 3 who it's
 * for: just you, or a couple, home, friends or family with the people in it
 * (WCW-061, founder ask 2026-12-15). Age and working time stay on this device
 * (prefs) and set defaults; nothing else is asked. A demo is one tap away for
 * people who just want to look around.
 */
export function Onboarding() {
  const [step, setStep] = useState(0);
  const [signIn, setSignIn] = useState(false);
  const [name, setName] = useState("");
  const [age, setAge] = useState<AgeRange | null>(null);
  const [work, setWork] = useState<Work | null>(null);
  const [area, setArea] = useState("");
  const [nameErr, setNameErr] = useState("");
  const next = () => {
    if (!name.trim()) return setNameErr("Add your first name.");
    if (!age) return setNameErr("");
    setStep(1);
  };

  return (
    <VStack gap={6} maxWidth={460} className="onboard">
      <HStack justify="between" vAlign="center">
        <img src="/brand/mark.svg" alt="WeCanWhen" width={56} height={46} />
        <Text type="supporting" color="secondary" hasTabularNumbers>Step {step + 1} of 3</Text>
      </HStack>
      <ProgressBar label="Setup progress" isLabelHidden value={((step + 1) / 3) * 100} />

      {step === 0 && (
        <form key="s0" className="onboard-step" noValidate onSubmit={(e) => { e.preventDefault(); next(); }}>
          <VStack gap={4}>
            <Heading level={1} type="display-2" textWrap="balance">Welcome to WeCanWhen</Heading>
            <Text size="lg" color="secondary" textWrap="pretty">Find time. Make plans. Do life together. A few quick questions and you’re in.</Text>
            <TextInput
              label="What should we call you?"
              value={name}
              onChange={(v) => { setName(v); if (nameErr) setNameErr(""); }}
              placeholder="Your first name"
              autoComplete="given-name"
              hasAutoFocus
              enterKeyHint="next"
              status={nameErr ? { type: "error", message: nameErr } : undefined}
            />
            <AgePicker value={age} onChange={setAge} />
            <TextInput
              label="Your town or area"
              isOptional
              description="For your time zone and places to meet. A town is enough, no street address."
              value={area}
              onChange={(v) => setArea(v.slice(0, AREA_MAX))}
              placeholder="Town or neighbourhood"
              autoComplete="address-level2"
              enterKeyHint="next"
            />
            <Button type="submit" variant="primary" size="lg" width="100%" label="Continue" isDisabled={!name.trim() || !age} />
            <Button variant="ghost" width="100%" label="Just exploring? Try it with demo data" onClick={() => actions.loadDemo(name.trim())} />
            {cloudEnabled && !signIn && <Button variant="ghost" width="100%" label="Already have an account? Sign in" onClick={() => setSignIn(true)} />}
          </VStack>
        </form>
      )}
      {step === 0 && signIn && <AccountSection />}

      {step === 1 && <WorkStep name={name.trim()} value={work} onPick={(w) => { setWork(w); setStep(2); }} />}

      {step === 2 && (
        <WhoForStep
          onBack={() => setStep(1)}
          onCreate={(choice) => {
            setPrefs({ ageRange: age, work, area: cleanArea(area) });
            actions.completeOnboarding(name.trim(), choice);
          }}
        />
      )}
      <Text type="supporting" color="secondary" justify="center">No account needed: without one, your data stays on this device. No tracking.</Text>
    </VStack>
  );
}
