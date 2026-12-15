"use client";
import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Card } from "@astryxdesign/core/Card";
import { Grid } from "@astryxdesign/core/Grid";
import { Step, Stepper } from "@astryxdesign/core/Stepper";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import { actions } from "@/lib/store";
import { setPrefs } from "@/lib/prefs";
import { AREA_MAX, cleanArea, type AgeRange, type Work } from "@/lib/aboutYou";
import { cloudEnabled } from "@/lib/cloud/client";
import { AccountSection } from "./AccountSection";
import { BRAND } from "@/lib/brand";
import type { SpaceKind } from "@/lib/domain/entitlements";
import { AgePicker, SetupPreview, WhoForStep, WorkStep } from "./SetupSteps";

/**
 * Three short steps on a named Stepper (goal-gradient: you see how close you are),
 * in one raised card like the app's own cards; on wide screens a live preview of
 * Today fills in beside it as you answer, the way the landing shows the app.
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
  const [kind, setKind] = useState<SpaceKind | "solo" | null>(null);
  const [nameErr, setNameErr] = useState("");
  // Two columns (form + live preview) only where there is room; phones get the form alone.
  const wide = useMediaQuery("(min-width: 960px)");
  const next = () => {
    if (!name.trim()) return setNameErr("Add your first name.");
    if (!age) return setNameErr("");
    setStep(1);
  };

  const form = (
    <VStack gap={5} width="100%">
      <HStack gap={2} vAlign="center">
        <img src="/brand/mark.svg" alt="" width={36} height={30} />
        <Text weight="semibold" size="lg">{BRAND.wordmark}</Text>
      </HStack>
      <Stepper activeStep={step} label="Setup progress" density="compact" onStepClick={(i) => { if (i < step) setStep(i); }}>
        <Step step={0} label="You" />
        <Step step={1} label="Work" />
        <Step step={2} label="People" />
      </Stepper>
      <Card padding={6} elevation="med">
        {step === 0 && (
          <form key="s0" className="onboard-step" noValidate onSubmit={(e) => { e.preventDefault(); next(); }}>
            <VStack gap={5}>
              <VStack gap={2}>
                <Heading level={1} type="display-2" textWrap="balance">Welcome to WeCanWhen</Heading>
                <Text size="lg" color="secondary" textWrap="pretty">Find time. Make plans. Do life together. A few quick questions and you’re in.</Text>
              </VStack>
              <TextInput
                label="What should we call you?"
                value={name}
                onChange={(v) => { setName(v); if (nameErr) setNameErr(""); }}
                placeholder="Your first name"
                autoComplete="given-name"
                hasAutoFocus
                enterKeyHint="next"
                size="lg"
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
                size="lg"
              />
              <Button type="submit" variant="primary" size="lg" width="100%" label="Continue" isDisabled={!name.trim() || !age} />
              <VStack gap={1}>
                <Button variant="ghost" width="100%" label="Just exploring? Try it with demo data" onClick={() => actions.loadDemo(name.trim())} />
                {cloudEnabled && !signIn && <Button variant="ghost" width="100%" label="Already have an account? Sign in" onClick={() => setSignIn(true)} />}
              </VStack>
            </VStack>
          </form>
        )}

        {step === 1 && <WorkStep name={name.trim()} value={work} onPick={(w) => { setWork(w); setStep(2); }} />}

        {step === 2 && (
          <WhoForStep
            onKind={setKind}
            onBack={() => setStep(1)}
            onCreate={(choice) => {
              setPrefs({ ageRange: age, work, area: cleanArea(area) });
              actions.completeOnboarding(name.trim(), choice);
            }}
          />
        )}
      </Card>
      {step === 0 && signIn && <AccountSection />}
      <Text type="supporting" color="secondary" justify="center">No account needed: without one, your data stays on this device. No tracking.</Text>
    </VStack>
  );

  return (
    <div className="onboard" data-wide={wide || undefined}>
      {wide ? (
        <Grid columns={2} gap={10} align="center" maxWidth={1040}>
          {form}
          <SetupPreview name={name} work={work} kind={step === 2 ? (kind ?? "couple") : null} area={area} />
        </Grid>
      ) : form}
    </div>
  );
}
