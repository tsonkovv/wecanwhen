"use client";
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Divider } from "@astryxdesign/core/Divider";
import { FieldStatus } from "@astryxdesign/core/FieldStatus";
import { Link } from "@astryxdesign/core/Link";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Grid } from "@astryxdesign/core/Grid";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { Step, Stepper } from "@astryxdesign/core/Stepper";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { actions, ActionError, getState, useAppState } from "@/lib/store";
import { cloudEnabled } from "@/lib/cloud/client";
import { AuthAside, AuthPeek } from "./AuthVisual";
import { AuthError, sendCode, useAccount, verifyCode } from "@/lib/cloud/auth";
import { noteSignUp } from "@/lib/channelCount";
import { noteSignupStep } from "@/lib/signupCount";
import { CodeInput } from "@/components/ui/CodeInput";
import { InAppBrowserNotice } from "@/components/InAppBrowserNotice";
import "@/components/ui/refine.css";
import { friendLinkTarget } from "@/lib/friendLink";
import { markSetupPending } from "./setupFlag";
import { noteSetupCard } from "./setupGrow";
import { moment } from "@/lib/moments";
import type { SpaceKind } from "@/lib/domain/entitlements";
import { setPrefs } from "@/lib/prefs";
import { AREA_MAX, cleanArea, type AgeRange, type Work } from "@/lib/aboutYou";
import { BRAND } from "@/lib/brand";
import { isStandalone } from "@/lib/installPrompt";
import { AgePicker, SetupPreview, WhoForStep, WorkStep, type FirstSpace } from "./SetupSteps";
import { activeLang, tr, trNode } from "@/lib/i18n";
import { visitorCurrency } from "@/lib/billing";

/** Saves the monthly budget answered at setup (WCW-082) on the space just made. Never blocks setup. */
function withBudget(spaceId: string, first: FirstSpace) {
  if (!first?.budget) return;
  try {
    actions.setBudget(spaceId, getState().profile.currency, first.budget.monthlyMinor, first.budget.categories);
  } catch {
    /* the space is made; the budget can be set from its Money tab */
  }
}

type Mode = "signup" | "signin" | "local";

/**
 * Opened from the Home Screen (start_url /app?source=pwa): iPhone gives the installed
 * app its own storage, so someone who signed up in Safari arrives signed out. Sign-in
 * comes first there, so nobody creates a second account; "New here?" stays one tap away.
 */
const fromHomeScreen = (): boolean => {
  try {
    return isStandalone() || new URLSearchParams(window.location.search).get("source") === "pwa";
  } catch {
    return false;
  }
};

const initialMode = (): Mode => {
  if (!cloudEnabled) return "local";
  try {
    return new URLSearchParams(window.location.search).get("mode") === "signin" || fromHomeScreen() ? "signin" : "signup";
  } catch {
    return "signup";
  }
};

/**
 * First run (WCW-043). With accounts switched on, creating a free account is
 * the one primary path: name + email, then the emailed code confirms the
 * email, then the first shared space (`setupOnly`, shown by AppGate once the
 * new account has loaded). Two quieter ways out: open a link a friend sent
 * (Free Together answers need no account) or keep everything on this device.
 * Without accounts (local builds) it is the on-device setup: name, then space.
 */
export function Onboarding({ setupOnly = false, onDone }: { setupOnly?: boolean; onDone?: () => void }) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [codeSent, setCodeSent] = useState(false);
  const { session } = useAccount();
  const profileName = useAppState()?.profile.name ?? "";

  if (setupOnly) {
    return (
      <SetupFlow
        knownName={profileName}
        onFinish={(first) => { if (first) { withBudget(actions.createSpace(first.name, first.kind, first.people), first); noteSignupStep("signup_space"); } onDone?.(); }}
      />
    );
  }

  if (mode === "local") {
    return (
      <SetupFlow
        onFinish={(first, name) => withBudget(actions.completeOnboarding(name, first), first)}
        onAccount={cloudEnabled ? () => setMode("signup") : undefined}
        footer={cloudEnabled ? tr("Everything stays on this device. You can create an account later in You.") : tr("No account needed: without one, your data stays on this device. No tracking.")}
      />
    );
  }

  // Signed in: the account's spaces are loading; AppGate moves on when they arrive.
  if (session) {
    return (
      <Shell>
        <Card padding={6} elevation="med" width="100%">
          <Text color="secondary" aria-busy="true" role="status" justify="center">{tr("Setting up your account…")}</Text>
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
              {trNode("Free, no card needed. No ads. See our {terms} and {privacy}.", { terms: <Link href="/terms" type="supporting">{tr("Terms")}</Link>, privacy: <Link href="/privacy" type="supporting">{tr("Privacy Policy")}</Link> })}
            </Text>
            <Text type="supporting" color="secondary" justify="center">
              <button type="button" className="inline-link quiet-link" onClick={() => setMode("local")}>{tr("Use it on this device without an account")}</button>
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
 * Step 1 asks name + email; step 2 the emailed code, which confirms the email
 * and signs in on its last digit; step 3 (first space) follows in AppGate.
 */
function AuthCard({ mode, onMode, onSent }: { mode: "signup" | "signin"; onMode: (m: Mode) => void; onSent: (sent: boolean) => void }) {
  const signup = mode === "signup";
  const [homeScreen] = useState(fromHomeScreen);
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
      setMsg(e instanceof AuthError ? e.message : tr("Something went wrong. Try again."));
    } finally {
      setBusy(false);
    }
  };
  const send = () => {
    if (signup && !name.trim()) { setNameErr(tr("Add your first name so your people know it’s you.")); return; }
    void run(async () => {
      const to = await sendCode(email, signup ? name.trim() : undefined);
      if (signup) { actions.setName(name.trim()); markSetupPending(); noteSignupStep("signup_code_sent"); }
      setSentTo(to);
      setCode("");
      onSent(true);
    });
  };
  const verify = (c = code) => { if (sentTo) void run(async () => { await verifyCode(sentTo, c); if (signup) { noteSignUp(); noteSignupStep("signup_done"); } }); };
  const step = !sentTo ? 1 : 2;

  return (
    <Card padding={6} elevation="med" width="100%">
      <VStack gap={5} hAlign="stretch">
        {signup && <ProgressBar label={tr("Step {step} of {total}", { step, total: 3 })} isLabelHidden value={(step / 3) * 100} />}
        <VStack gap={1.5} hAlign="center">
          <Heading level={1} type="display-3" textWrap="balance" justify="center">
            {sentTo ? tr("Check your email") : signup ? tr("Create your free account") : tr("Welcome back")}
          </Heading>
          <Text color="secondary" justify="center" textWrap="pretty">
            {sentTo
              ? trNode("Enter the code we sent to {email}.", { email: <strong>{sentTo}</strong> })
              : signup ? tr("Find time, make plans, do life together. In sync on every phone.") : homeScreen ? tr("Use the email you signed up with. We’ll send a code, no password.") : tr("Sign in with a code we email you. No password.")}
          </Text>
        </VStack>

        {!sentTo && <InAppBrowserNotice reason="signin" />}

        {!sentTo ? (
          <form noValidate onSubmit={(e) => { e.preventDefault(); send(); }}>
            <VStack gap={3}>
              {signup && (
                <TextInput
                  label={tr("First name")}
                  isLabelHidden
                  placeholder={tr("First name")}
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
                label={tr("Email")}
                isLabelHidden
                placeholder={tr("Email address")}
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
              <Button type="submit" variant="primary" size="lg" width="100%" label={signup ? tr("Create account") : tr("Email me a code")} isLoading={busy} />
            </VStack>
          </form>
        ) : (
          <form noValidate onSubmit={(e) => { e.preventDefault(); verify(); }}>
            <VStack gap={4} hAlign="center">
              <CodeInput
                label={tr("Sign-in code")}
                value={code}
                onChange={(c) => { setCode(c); if (msg) setMsg(""); }}
                isInvalid={!!msg}
                isDisabled={busy}
                describedBy={msg ? errId : undefined}
                onComplete={(c) => verify(c)}
                autoFocus
              />
              {msg && <FieldStatus type="error" variant="detached" id={errId} message={msg} />}
              <Button type="submit" variant="primary" size="lg" width="100%" label={signup ? tr("Verify email") : tr("Sign in")} isLoading={busy} isDisabled={code.length < 6} />
              <VStack gap={2} hAlign="center">
                <Text type="supporting" color="secondary" justify="center">
                  {trNode("Nothing yet? Check spam, or {resend}", { resend: <button type="button" className="inline-link" disabled={busy} onClick={send}>{tr("send a new code")}</button> })}
                </Text>
                <Text type="supporting" color="secondary" justify="center">
                  {trNode("Wrong address? {change}", { change: <button type="button" className="inline-link" disabled={busy} onClick={() => { setSentTo(null); setCode(""); setMsg(""); onSent(false); }}>{tr("Change email")}</button> })}
                </Text>
              </VStack>
            </VStack>
          </form>
        )}

        {!sentTo && (
          <>
            <Divider label={tr("or")} />
            <FriendLink />
            <Text type="supporting" color="secondary" justify="center">
              {trNode(signup ? "Already have an account? {link}" : "New here? {link}", { link: <button type="button" className="inline-link" onClick={() => onMode(signup ? "signin" : "signup")}>{signup ? tr("Sign in") : tr("Create a free account")}</button> })}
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
      {step && of ? <ProgressBar label={tr("Step {step} of {total}", { step, total: of })} isLabelHidden value={(step / of) * 100} /> : null}
      {children}
      {footer && <Text type="supporting" color="secondary" justify="center">{footer}</Text>}
    </VStack>
  );
}

/**
 * The first-run questions (WCW-061) on a named Stepper, in one raised card; on
 * wide screens a live preview of Today fills in beside it. 1 you: name (unless
 * the account already gave it), age range and area; 2 when you work (one tap
 * moves on); 3 who it's for: just you, or a couple, home, friends or family
 * with the people in it. Used for on-device setup and, after a new account's
 * code (WCW-043), as its last step. Age, area and working time stay on this
 * device (prefs).
 */
function SetupFlow({ knownName, onFinish, onAccount, footer }: { knownName?: string; onFinish: (first: FirstSpace, name: string) => void; onAccount?: () => void; footer?: string }) {
  // One currency rule everywhere (WCW-D97): Kč for Czech, € in the EU, $ elsewhere.
  // A new person's money starts in it (they can switch in You); it was € for everyone.
  const [currency] = useState(() => visitorCurrency(activeLang()));
  const [step, setStep] = useState(0);
  const [name, setName] = useState(knownName ?? "");
  const [age, setAge] = useState<AgeRange | null>(null);
  const [work, setWork] = useState<Work | null>(null);
  const [area, setArea] = useState("");
  const [kind, setKind] = useState<SpaceKind | "solo" | null>(null);
  const [nameErr, setNameErr] = useState("");
  const [err, setErr] = useState("");
  const askName = knownName === undefined;
  // Two columns (form + live preview) only where there is room; phones get the form alone.
  const wide = useMediaQuery("(min-width: 960px)");
  // Each step starts at its top: a long step otherwise leaves the next one half scrolled away.
  const firstStep = useRef(true);
  useLayoutEffect(() => {
    if (firstStep.current) { firstStep.current = false; return; }
    window.scrollTo(0, 0);
  }, [step]);
  const stepper = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  // A finished step gets the green done moment on its number in the stepper (T-056 step 2),
  // drawn after the next step has scrolled back to the top so the number is on screen.
  const advance = (to: number) => {
    const forward = to > step;
    setStep(to);
    if (forward) requestAnimationFrame(() => moment("done", stepper.current?.querySelectorAll(".astryx-step-indicator")[to - 1] ?? null));
  };
  const next = () => {
    if (askName && !name.trim()) return setNameErr(tr("Add your first name."));
    advance(1);
  };
  const finish = (first: FirstSpace) => {
    setPrefs({ ageRange: age, work, area: cleanArea(area) });
    actions.setCurrency(currency);
    // The card grows into Today once the app takes over (setupGrow.ts).
    noteSetupCard(card.current);
    try {
      onFinish(first, name.trim());
    } catch (e) {
      setErr(e instanceof ActionError ? e.message : tr("Couldn’t create the space. Try again."));
    }
  };

  const form = (
    <VStack gap={5} width="100%">
      <HStack gap={2} vAlign="center">
        <img src="/brand/mark.svg" alt="" width={36} height={30} />
        <Text weight="semibold" size="lg">{BRAND.wordmark}</Text>
      </HStack>
      <div ref={stepper}>
      <Stepper activeStep={step} label={tr("Setup progress")} density="compact" onStepClick={(i) => { if (i < step) setStep(i); }}>
        <Step step={0} label={tr("You")} />
        <Step step={1} label={tr("Work")} />
        <Step step={2} label={tr("People")} />
      </Stepper>
      </div>
      <div ref={card}>
      <Card padding={6} elevation="med">
        {step === 0 && (
          <form key="s0" className="onboard-step" noValidate onSubmit={(e) => { e.preventDefault(); next(); }}>
            <VStack gap={5}>
              <VStack gap={2}>
                <Heading level={1} type="display-2" textWrap="balance">{askName ? tr("Welcome to WeCanWhen") : tr("Welcome, {name}", { name })}</Heading>
                <Text size="lg" color="secondary" textWrap="pretty">{askName ? tr("Find time. Make plans. Do life together. A few quick questions and you’re in.") : tr("Your account is ready. A few quick questions and you’re in.")}</Text>
              </VStack>
              {askName && (
                <TextInput
                  label={tr("What should we call you?")}
                  value={name}
                  onChange={(v) => { setName(v); if (nameErr) setNameErr(""); }}
                  placeholder={tr("Your first name")}
                  autoComplete="given-name"
                  hasAutoFocus
                  enterKeyHint="next"
                  size="lg"
                  status={nameErr ? { type: "error", message: nameErr } : undefined}
                />
              )}
              <AgePicker value={age} onChange={setAge} />
              <TextInput
                label={tr("Your town or area")}
                isOptional
                description={tr("For your time zone and places to meet. A town is enough, no street address.")}
                value={area}
                onChange={(v) => setArea(v.slice(0, AREA_MAX))}
                placeholder={tr("Town or neighbourhood")}
                autoComplete="address-level2"
                enterKeyHint="next"
                size="lg"
              />
              <Button type="submit" variant="primary" size="lg" width="100%" label={tr("Continue")} isDisabled={askName && !name.trim()} />
              {askName && (
                <VStack gap={1} className="btn-wrap">
                  {!cloudEnabled && <Button variant="ghost" width="100%" label={tr("Just exploring? Try it with demo data")} onClick={() => actions.loadDemo(name.trim())} />}
                  {onAccount && <Button variant="ghost" width="100%" label={tr("Create a free account instead")} onClick={onAccount} />}
                </VStack>
              )}
            </VStack>
          </form>
        )}
        {step === 1 && <WorkStep name={name.trim()} value={work} onPick={(w) => { setWork(w); advance(2); }} />}
        {step === 2 && <WhoForStep currency={currency} onKind={setKind} onBack={() => setStep(1)} onCreate={finish} />}
        {err && <Text role="alert" color="secondary">{err}</Text>}
      </Card>
      </div>
      {footer && <Text type="supporting" color="secondary" justify="center">{footer}</Text>}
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

/** "Got a link from a friend?": answer a Free Together link as a guest, or open an invite. */
function FriendLink() {
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState("");
  const [err, setErr] = useState("");
  const go = () => {
    const to = friendLinkTarget(link, window.location.origin);
    if (!to) { setErr(tr("That isn’t a WeCanWhen link. Copy the whole link from the message.")); return; }
    window.location.assign(to);
  };
  if (!open) {
    return (
      <VStack gap={2}>
        <Button variant="secondary" size="lg" width="100%" label={tr("Open a friend’s link")} icon={<Icon icon={glyph("link")} />} onClick={() => setOpen(true)} />
        <Text type="supporting" color="secondary" justify="center">{tr("Got a free-time link? Answer as a guest, no account.")}</Text>
      </VStack>
    );
  }
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); go(); }}>
      <VStack gap={3}>
        <TextInput
          label={tr("Paste the link they sent you")}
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
        <Button type="submit" variant="secondary" size="lg" width="100%" label={tr("Open link")} isDisabled={!link.trim()} />
        <Text type="supporting" color="secondary" justify="center" textWrap="pretty">{tr("Free-time links open as a guest. An invite to a shared space asks for your email.")}</Text>
      </VStack>
    </form>
  );
}
