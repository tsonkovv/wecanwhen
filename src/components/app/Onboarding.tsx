"use client";
import { useId, useState, type ReactNode } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Divider } from "@astryxdesign/core/Divider";
import { FieldStatus } from "@astryxdesign/core/FieldStatus";
import { Link } from "@astryxdesign/core/Link";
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
import { AuthAside, AuthPeek } from "./AuthVisual";
import { AuthError, sendCode, useAccount, verifyCode } from "@/lib/cloud/auth";
import { CodeInput } from "@/components/ui/CodeInput";
import "@/components/ui/refine.css";
import { friendLinkTarget } from "@/lib/friendLink";
import { markSetupPending } from "./setupFlag";
import { PLAN_LIMITS, type SpaceKind } from "@/lib/domain/entitlements";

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
  const [codeSent, setCodeSent] = useState(false);
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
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
      <Shell>
        <Card padding={6} elevation="med" width="100%">
          <Text color="secondary" aria-busy="true" role="status" justify="center">Setting up your account…</Text>
        </Card>
      </Shell>
    );
  }

  return (
    <Shell wide>
      <div className="auth-layout">
        <AuthAside />
        <VStack gap={5} hAlign="stretch">
          {mode === "signup" && !codeSent && <AuthPeek />}
          <AuthCard key={mode} mode={mode} onMode={(m) => { setCodeSent(false); setMode(m); }} onSent={setCodeSent} />
          <VStack gap={2} hAlign="center" width="100%">
            <Text type="supporting" color="secondary" justify="center" textWrap="pretty">
              Free, no card needed. No ads. See our <Link href="/terms" type="supporting">Terms</Link> and <Link href="/privacy" type="supporting">Privacy Policy</Link>.
            </Text>
            <Text type="supporting" color="secondary" justify="center">
              <button type="button" className="inline-link quiet-link" onClick={() => setMode("local")}>Use it on this device without an account</button>
            </Text>
          </VStack>
        </VStack>
      </div>
    </Shell>
  );
}

/**
 * Sign-up / sign-in card (Astryx Login Card pattern): brand above, one raised
 * card with a centred header, large fields, one primary button, an "or"
 * divider, the guest path and the switch to the other mode at the bottom.
 * Step 1 asks name + email; step 2 the 6-digit code, which confirms the email
 * and signs in on its last digit; step 3 (first space) follows in AppGate.
 */
function AuthCard({ mode, onMode, onSent }: { mode: "signup" | "signin"; onMode: (m: Mode) => void; onSent: (sent: boolean) => void }) {
  const signup = mode === "signup";
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [nameErr, setNameErr] = useState("");
  const [msg, setMsg] = useState("");
  const errId = useId();

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setMsg("");
    try {
      await fn();
    } catch (e) {
      setMsg(e instanceof AuthError ? e.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  };
  const send = () => {
    if (signup && !name.trim()) { setNameErr("Add your first name so your people know it’s you."); return; }
    void run(async () => {
      const to = await sendCode(email, signup ? name.trim() : undefined);
      if (signup) { actions.setName(name.trim()); markSetupPending(); }
      setSentTo(to);
      setCode("");
      onSent(true);
    });
  };
  const verify = (c = code) => { if (sentTo) void run(() => verifyCode(sentTo, c)); };
  const step = !sentTo ? 1 : 2;

  return (
    <Card padding={6} elevation="med" width="100%">
      <VStack gap={5} hAlign="stretch">
        {signup && <ProgressBar label={`Step ${step} of 3`} isLabelHidden value={(step / 3) * 100} />}
        <VStack gap={1.5} hAlign="center">
          <Heading level={1} type="display-3" textWrap="balance" justify="center">
            {sentTo ? "Check your email" : signup ? "Create your free account" : "Welcome back"}
          </Heading>
          <Text color="secondary" justify="center" textWrap="pretty">
            {sentTo
              ? <>Enter the 6-digit code we sent to <strong>{sentTo}</strong>.</>
              : signup ? "Find time, make plans, do life together. In sync on every phone." : "Sign in with a code we email you. No password."}
          </Text>
        </VStack>

        {!sentTo ? (
          <form noValidate onSubmit={(e) => { e.preventDefault(); send(); }}>
            <VStack gap={3}>
              {signup && (
                <TextInput
                  label="First name"
                  isLabelHidden
                  placeholder="First name"
                  value={name}
                  onChange={(v) => { setName(v.slice(0, 40)); if (nameErr) setNameErr(""); }}
                  autoComplete="given-name"
                  enterKeyHint="next"
                  hasAutoFocus
                  width="100%"
                  size="lg"
                  status={nameErr ? { type: "error", message: nameErr } : undefined}
                />
              )}
              <TextInput
                type="email"
                label="Email"
                isLabelHidden
                placeholder="Email address"
                value={email}
                onChange={(v) => { setEmail(v); if (msg) setMsg(""); }}
                autoComplete="email"
                inputMode="email"
                autoCapitalize="off"
                hasAutoCorrect={false}
                hasSpellCheck={false}
                enterKeyHint="send"
                hasAutoFocus={!signup}
                width="100%"
                size="lg"
                status={msg ? { type: "error", message: msg } : undefined}
              />
              <Button type="submit" variant="primary" size="lg" width="100%" label={signup ? "Create account" : "Email me a code"} isLoading={busy} />
            </VStack>
          </form>
        ) : (
          <form noValidate onSubmit={(e) => { e.preventDefault(); verify(); }}>
            <VStack gap={4} hAlign="center">
              <CodeInput
                label="Sign-in code"
                value={code}
                onChange={(c) => { setCode(c); if (msg) setMsg(""); }}
                isInvalid={!!msg}
                isDisabled={busy}
                describedBy={msg ? errId : undefined}
                onComplete={(c) => verify(c)}
                autoFocus
              />
              {msg && <FieldStatus type="error" variant="detached" id={errId} message={msg} />}
              <Button type="submit" variant="primary" size="lg" width="100%" label={signup ? "Verify email" : "Sign in"} isLoading={busy} isDisabled={code.length < 6} />
              <VStack gap={2} hAlign="center">
                <Text type="supporting" color="secondary" justify="center">
                  Nothing yet? Check spam, or <button type="button" className="inline-link" disabled={busy} onClick={send}>send a new code</button>
                </Text>
                <Text type="supporting" color="secondary" justify="center">
                  Wrong address? <button type="button" className="inline-link" disabled={busy} onClick={() => { setSentTo(null); setCode(""); setMsg(""); onSent(false); }}>Change email</button>
                </Text>
              </VStack>
            </VStack>
          </form>
        )}

        {!sentTo && (
          <>
            <Divider label="or" />
            <FriendLink />
            <Text type="supporting" color="secondary" justify="center">
              {signup ? "Already have an account? " : "New here? "}
              <button type="button" className="inline-link" onClick={() => onMode(signup ? "signin" : "signup")}>{signup ? "Sign in" : "Create a free account"}</button>
            </Text>
          </>
        )}
      </VStack>
    </Card>
  );
}

/** Brand centred above the content; local setup and the space step keep their progress bar. */
function Shell({ step, of, footer, wide = false, children }: { step?: number; of?: number; footer?: string; wide?: boolean; children: ReactNode }) {
  return (
    <VStack gap={6} maxWidth={wide ? 980 : 420} hAlign="stretch" className="onboard">
      <HStack gap={2} vAlign="center" justify="center">
        <img src="/brand/mark.svg" alt="" width={40} height={33} />
        <Text weight="bold" size="lg">WeCanWhen</Text>
      </HStack>
      {step && of ? <ProgressBar label={`Step ${step} of ${of}`} isLabelHidden value={(step / of) * 100} /> : null}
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
        {kind !== "couple" && people.length < PLAN_LIMITS.free.membersPerSharedSpace - 1 && <Button variant="ghost" label="Add another person" icon={<Icon icon={glyph("plus")} />} onClick={() => setPeople((p) => [...p, ""])} />}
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
  if (!open) {
    return (
      <VStack gap={2}>
        <Button variant="secondary" size="lg" width="100%" label="Open a friend’s link" icon={<Icon icon={glyph("link")} />} onClick={() => setOpen(true)} />
        <Text type="supporting" color="secondary" justify="center">Got a free-time link? Answer as a guest, no account.</Text>
      </VStack>
    );
  }
  return (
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
          size="lg"
          status={err ? { type: "error", message: err } : undefined}
        />
        <Button type="submit" variant="secondary" size="lg" width="100%" label="Open link" isDisabled={!link.trim()} />
        <Text type="supporting" color="secondary" justify="center" textWrap="pretty">Free-time links open as a guest. An invite to a shared space asks for your email.</Text>
      </VStack>
    </form>
  );
}
