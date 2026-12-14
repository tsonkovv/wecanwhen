"use client";
import { useState, type ReactNode } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Divider } from "@astryxdesign/core/Divider";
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
import { actions, ActionError, useAppState } from "@/lib/store";
import { cloudEnabled } from "@/lib/cloud/client";
import { useAccount } from "@/lib/cloud/auth";
import { friendLinkTarget } from "@/lib/friendLink";
import { AccountSection } from "./AccountSection";
import { markSetupPending } from "./setupFlag";
import type { SpaceKind } from "@/lib/domain/entitlements";

const kinds: { kind: SpaceKind; label: string; hint: string; icon: IconName; hue: "orange" | "green" | "purple" | "blue" }[] = [
  { kind: "couple", label: "Couple", hint: "Two schedules, one life", icon: "heart", hue: "orange" },
  { kind: "household", label: "Home", hint: "Groceries, chores, shifts", icon: "home", hue: "green" },
  { kind: "friends", label: "Friends", hint: "Polls, plans, split costs", icon: "users", hue: "purple" },
  { kind: "family", label: "Family", hint: "Everyone in the loop", icon: "layers", hue: "blue" },
];

type Mode = "signup" | "signin" | "local";

const initialMode = (): Mode => {
  if (!cloudEnabled) return "local";
  try {
    return new URLSearchParams(window.location.search).get("mode") === "signin" ? "signin" : "signup";
  } catch {
    return "signup";
  }
};

/**
 * First run (WCW-043). With accounts switched on, creating a free account is
 * the one primary path: name + email, then the 6-digit code confirms the
 * email, then the first shared space (`setupOnly`, shown by AppGate once the
 * new account has loaded). Two quieter ways out: open a link a friend sent
 * (Free Together answers need no account) or keep everything on this device.
 * Without accounts (local builds) it is the on-device setup: name, then space.
 */
export function Onboarding({ setupOnly = false, onDone }: { setupOnly?: boolean; onDone?: () => void }) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [step, setStep] = useState(0);
  const [stage, setStage] = useState<"email" | "code">("email");
  const [name, setName] = useState("");
  const [nameErr, setNameErr] = useState("");
  const { session } = useAccount();
  const profileName = useAppState()?.profile.name ?? "";

  if (setupOnly) {
    return (
      <Shell step={3} of={3}>
        <SpaceStep
          name={profileName}
          onCreate={(label, kind, people) => { actions.createSpace(label, kind, people); onDone?.(); }}
          onSkip={() => onDone?.()}
        />
      </Shell>
    );
  }

  if (mode === "local") {
    return (
      <Shell step={step + 1} of={2} footer={cloudEnabled ? "Everything stays on this device. You can create an account later in You." : "No account needed: without one, your data stays on this device. No tracking."}>
        {step === 0 ? (
          <form key="s0" className="onboard-step" noValidate onSubmit={(e) => { e.preventDefault(); if (name.trim()) setStep(1); }}>
            <VStack gap={4}>
              <Heading level={1} type="display-2" textWrap="balance">Welcome to WeCanWhen</Heading>
              <Text size="lg" color="secondary" textWrap="pretty">Find time. Make plans. Do life together. Let’s set you up in under a minute.</Text>
              <TextInput label="What should we call you?" value={name} onChange={setName} placeholder="Your first name" autoComplete="given-name" hasAutoFocus enterKeyHint="next" />
              <Button type="submit" variant="primary" size="lg" width="100%" label="Continue" isDisabled={!name.trim()} />
              {!cloudEnabled && <Button variant="ghost" width="100%" label="Just exploring? Try it with demo data" onClick={() => actions.loadDemo(name.trim())} />}
              {cloudEnabled && <Button variant="ghost" width="100%" label="Create a free account instead" onClick={() => setMode("signup")} />}
            </VStack>
          </form>
        ) : (
          <SpaceStep
            name={name.trim()}
            onCreate={(label, kind, people) => actions.completeOnboarding(name.trim(), { name: label, kind, people })}
            onSkip={() => actions.completeOnboarding(name.trim(), null)}
          />
        )}
      </Shell>
    );
  }

  // Signed in: the account's spaces are loading; AppGate moves on when they arrive.
  if (session) {
    return (
      <Shell step={mode === "signup" ? 2 : 1} of={mode === "signup" ? 3 : 1}>
        <Card><Text color="secondary" aria-busy="true" role="status">Setting up your account…</Text></Card>
      </Shell>
    );
  }

  const signup = mode === "signup";
  const nameField = (
    <TextInput
      label="Your first name"
      value={name}
      onChange={(v) => { setName(v.slice(0, 40)); if (nameErr) setNameErr(""); }}
      placeholder="What should we call you?"
      autoComplete="given-name"
      enterKeyHint="next"
      hasAutoFocus
      width="100%"
      size="lg"
      status={nameErr ? { type: "error", message: nameErr } : undefined}
    />
  );

  return (
    <Shell
      step={signup ? (stage === "email" ? 1 : 2) : stage === "email" ? 1 : 2}
      of={signup ? 3 : 2}
      footer={signup ? "Free, no card needed. No ads, no tracking. Your account is stored in the EU." : undefined}
    >
      <VStack key={mode} gap={4} className="onboard-step">
        <Heading level={1} type="display-2" textWrap="balance">
          {signup ? (stage === "email" ? "Create your free account" : "Confirm your email") : "Welcome back"}
        </Heading>
        <Text size="lg" color="secondary" textWrap="pretty">
          {signup
            ? stage === "email"
              ? "Find time. Make plans. Do life together. Your plans stay in sync on every phone, and with everyone you invite."
              : "One last check that the email is yours. Then you’re in."
            : "Enter your email and we’ll send you a sign-in code. No password."}
        </Text>
        {signup ? (
          <AccountSection
            embedded
            lead={nameField}
            displayName={name}
            submitLabel="Create my account"
            codeLabel="Enter the 6-digit code"
            onStage={setStage}
            beforeSend={() => {
              if (!name.trim()) { setNameErr("Add your first name so your people know it’s you."); return false; }
              actions.setName(name.trim());
              markSetupPending();
              return true;
            }}
          />
        ) : (
          <AccountSection embedded submitLabel="Email me a sign-in code" codeLabel="Enter the 6-digit code" onStage={setStage} />
        )}
        {stage === "email" && (
          <Button variant="ghost" width="100%" label={signup ? "Already have an account? Sign in" : "New here? Create a free account"} onClick={() => setMode(signup ? "signin" : "signup")} />
        )}
      </VStack>
      {stage === "email" && (
        <>
          <Divider label="or" />
          <FriendLink />
          <Button variant="ghost" size="sm" label="Use it on this device without an account" onClick={() => setMode("local")} />
        </>
      )}
    </Shell>
  );
}

function Shell({ step, of, footer, children }: { step: number; of: number; footer?: string; children: ReactNode }) {
  return (
    <VStack gap={6} maxWidth={460} className="onboard">
      <HStack justify="between" vAlign="center">
        <img src="/brand/mark.svg" alt="WeCanWhen" width={56} height={46} />
        {of > 1 && <Text type="supporting" color="secondary" hasTabularNumbers>Step {step} of {of}</Text>}
      </HStack>
      {of > 1 && <ProgressBar label="Setup progress" isLabelHidden value={(step / of) * 100} />}
      {children}
      {footer && <Text type="supporting" color="secondary" justify="center">{footer}</Text>}
    </VStack>
  );
}

/** Who the first shared space is for and who's in it, on one screen (WCW-042). */
function SpaceStep({ name, onCreate, onSkip }: { name: string; onCreate: (label: string, kind: SpaceKind, people: string[]) => void; onSkip: () => void }) {
  const [kind, setKind] = useState<SpaceKind>("couple");
  const [people, setPeople] = useState<string[]>([""]);
  const [err, setErr] = useState("");
  const spaceLabel = kinds.find((k) => k.kind === kind)!.label;
  // The space is named after its type; renaming lives in the space's settings.
  const create = () => {
    try {
      onCreate(spaceLabel, kind, kind === "couple" ? people.slice(0, 1) : people);
    } catch (e) {
      setErr(e instanceof ActionError ? e.message : "Couldn’t create the space. Try again.");
    }
  };
  return (
    <form key="space" className="onboard-step" noValidate onSubmit={(e) => { e.preventDefault(); create(); }}>
      <VStack gap={4}>
        <Heading level={1} type="display-3" textWrap="balance">Who do you make time for{name ? `, ${name}` : ""}?</Heading>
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
        {kind !== "couple" && people.length < 7 && <Button variant="ghost" label="Add another person" icon={<Icon icon={glyph("plus")} />} onClick={() => setPeople((p) => [...p, ""])} />}
        {err && <Text role="alert" color="secondary">{err}</Text>}
        <Button type="submit" variant="primary" size="lg" width="100%" label={`Create ${spaceLabel}`} />
        <Text type="supporting" color="secondary" textWrap="pretty">They can join from their own phones later. You can rename the space any time.</Text>
        <Button variant="ghost" width="100%" label="Skip for now, just me" onClick={onSkip} />
      </VStack>
    </form>
  );
}

/** "Got a link from a friend?": answer a Free Together link as a guest, or open an invite. */
function FriendLink() {
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState("");
  const [err, setErr] = useState("");
  const go = () => {
    const to = friendLinkTarget(link, window.location.origin);
    if (!to) { setErr("That isn’t a WeCanWhen link. Copy the whole link from the message."); return; }
    window.location.assign(to);
  };
  return (
    <Card variant="muted">
      {!open ? (
        <VStack gap={2}>
          <Text weight="semibold">Got a link from a friend?</Text>
          <Text type="supporting" color="secondary" textWrap="pretty">Answer their free-time link as a guest. No account needed.</Text>
          <HStack><Button variant="secondary" label="Open a friend’s link" onClick={() => setOpen(true)} /></HStack>
        </VStack>
      ) : (
        <form noValidate onSubmit={(e) => { e.preventDefault(); go(); }}>
          <VStack gap={3}>
            <TextInput
              label="Paste the link they sent you"
              value={link}
              onChange={(v) => { setLink(v); if (err) setErr(""); }}
              placeholder="wecanwhen.app/t#…"
              inputMode="url"
              autoCapitalize="off"
              hasAutoCorrect={false}
              hasSpellCheck={false}
              enterKeyHint="go"
              hasAutoFocus
              width="100%"
              status={err ? { type: "error", message: err } : undefined}
            />
            <Button type="submit" variant="secondary" width="100%" label="Open link" isDisabled={!link.trim()} />
            <Text type="supporting" color="secondary" textWrap="pretty">Free-time links open as a guest. An invite to a shared space asks for your email so it stays in sync.</Text>
          </VStack>
        </form>
      )}
    </Card>
  );
}
