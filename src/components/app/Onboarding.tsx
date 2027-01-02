"use client";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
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
import { actions, ActionError, getState, ME, useAppState } from "@/lib/store";
import { cloudEnabled } from "@/lib/cloud/client";
import { AuthAside, AuthPeek } from "./AuthVisual";
import { AuthError, sendCode, useAccount, useResendWait, verifyCode } from "@/lib/cloud/auth";
import { noteSignUp } from "@/lib/channelCount";
import { noteSignupStep } from "@/lib/signupCount";
import { CodeInput } from "@/components/ui/CodeInput";
import { normalizeEmail } from "@/lib/cloud/config";
import { InAppBrowserNotice } from "@/components/InAppBrowserNotice";
import { codeSent as codeWaiting, noteCodeSent } from "@/lib/codeSent";
import { nameHere } from "@/lib/nameHere";
import "@/components/ui/refine.css";
import { friendLinkTarget } from "@/lib/friendLink";
import { markSetupPending } from "./setupFlag";
import { noteSetupCard } from "./setupGrow";
import { moment } from "@/lib/moments";
import type { SpaceKind } from "@/lib/domain/entitlements";
import { pressableText } from "@/lib/press";
import { setPrefs } from "@/lib/prefs";
import type { Work } from "@/lib/aboutYou";
import { weekEntries, type WeekDraft } from "@/lib/setupWeek";
import { BRAND } from "@/lib/brand";
import { isStandalone } from "@/lib/installPrompt";
import { paintsShifts, SetupPreview, WeekStep, WhoForStep, WorkStep, type FirstSpace } from "./SetupSteps";
import { activeLang, msg, tr, trNode } from "@/lib/i18n";
import { visitorCurrency } from "@/lib/billing";
import { startCurrency } from "@/lib/startCurrency";
import { intentPrice, useFounding, useIntent } from "@/lib/planIntent";
import { planHeadline } from "./CheckoutSummary";
import { countStep } from "@/lib/togetherCount";
import { trackEvent } from "@/lib/posthog";
import { PLAN_COUNT_ON } from "@/lib/domain/planCount";
import type { PaidIntent } from "@/lib/domain/planIntent";

type Mode = "signup" | "signin" | "local";

/** The done moment on a finished step: its number, or its bar where a phone draws no numbers. */
const landOn = (stepper: Element | null, i: number) => {
  const s = stepper?.querySelectorAll(".astryx-step")[i];
  moment("done", s?.querySelector(".astryx-step-indicator") ?? s?.querySelector(".astryx-step-bar") ?? null);
};
/** Set by a right sign-up code; the setup screen that follows lands "Code" once. */
let codeLanded = false;

/**
 * A new account is these steps, counted the same on every screen (funnel brief
 * 2026-12-19, "1 of 3" then "1 of 2" before; Muse P0-2: one state machine).
 * The sign-up card's "Step n of N" and the setup Stepper both read this list.
 * The week is part of Work. Sign-in has no steps.
 */
const ACCOUNT_STEPS = [msg("Email"), msg("Code"), msg("Work"), msg("People")] as const;
const SIGNUP_STEPS = ACCOUNT_STEPS.length;

/**
 * Opened from the Home Screen (start_url /app?source=pwa): iPhone gives the installed
 * app its own storage, so someone who signed up in Safari arrives signed out. Sign-in
 * comes first there, so nobody creates a second account; "New here?" stays one tap away,
 * and the words fit somebody who never signed up too (WCW-252).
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
  const waiting = codeWaiting();
  if (waiting) return waiting.mode;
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
  const [codeSent, setCodeSent] = useState(() => cloudEnabled && !!codeWaiting());
  const { session } = useAccount();
  const profileName = useAppState()?.profile.name ?? "";

  if (setupOnly) {
    return (
      <SetupFlow
        knownName={profileName}
        onFinish={(first) => { if (first) { actions.createSpace(first.name, first.kind, first.people); noteSignupStep("signup_space"); } onDone?.(); }}
      />
    );
  }

  if (mode === "local") {
    return (
      <SetupFlow
        onFinish={(first, name) => { actions.completeOnboarding(name, first); }}
        onAccount={cloudEnabled ? () => setMode("signup") : undefined}
        footer={cloudEnabled ? tr("Everything stays on this device. You can create an account later in Settings.") : tr("No account needed: without one, your data stays on this device. No tracking.")}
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
          </VStack>
        </VStack>
      </div>
    </Shell>
  );
}

/**
 * Sign-up / sign-in card (Astryx Login Card pattern): brand above, one raised
 * card with a centred header, large fields, one primary button, the guest path,
 * an "or" divider, a friend's link and the switch to the other mode at the bottom.
 * Step 1 asks name + email; step 2 the emailed code, which confirms the email
 * and signs in on its last digit; step 3 (first space) follows in AppGate.
 */
function AuthCard({ mode, onMode, onSent }: { mode: "signup" | "signin"; onMode: (m: Mode) => void; onSent: (sent: boolean) => void }) {
  const signup = mode === "signup";
  const [homeScreen] = useState(fromHomeScreen);
  // The paid plan picked on the pricing section (WCW-184): echoed here, kept through setup.
  const intent = useIntent();
  const shownIntent = signup ? intent : null;
  useEffect(() => { if (shownIntent && PLAN_COUNT_ON) countStep("intent_gate"); }, [shownIntent]);
  // WCW-193: the sign-up screen shown (PostHog only, after consent).
  useEffect(() => { if (signup) trackEvent("signup_started"); }, [signup]);
  // The name given on a free-time link isn't asked for again, nor the step a reload interrupted (WCW-252).
  const [name, setName] = useState(nameHere);
  const [named] = useState(!!name);
  const [sentTo, setSentTo] = useState<string | null>(() => { const w = codeWaiting(); return w?.mode === mode ? w.to : null; });
  const [email, setEmail] = useState(sentTo ?? "");
  const wait = useResendWait(sentTo);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [nameErr, setNameErr] = useState("");
  const [emailErr, setEmailErr] = useState("");
  const [msg, setMsg] = useState("");
  const errId = useId();
  const form = useRef<HTMLFormElement>(null);
  const progress = useRef<HTMLDivElement>(null);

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
    // Both fields are checked at once, and the first one to fix is scrolled to and focused.
    const nErr = signup && !name.trim() ? tr("Add your first name so your people know it’s you.") : "";
    const eErr = !email.trim() ? tr("Add your email: we send the code there.") : !normalizeEmail(email) ? tr("Enter a valid email address.") : "";
    setNameErr(nErr);
    setEmailErr(eErr);
    if (nErr || eErr) {
      // Picked by which check failed, not by aria-invalid: that attribute may not be
      // rendered yet when the frame runs (seen on slower CI machines).
      requestAnimationFrame(() => {
        const bad = form.current?.querySelector<HTMLInputElement>(nErr ? 'input[autocomplete="given-name"]' : 'input[autocomplete="email"]');
        bad?.scrollIntoView({ block: "center", behavior: "smooth" });
        bad?.focus({ preventScroll: true });
      });
      return;
    }
    void run(async () => {
      const to = await sendCode(email, signup ? name.trim() : undefined);
      if (signup) { actions.setName(name.trim()); markSetupPending(); noteSignupStep("signup_code_sent"); }
      setSentTo(to);
      noteCodeSent({ to, mode });
      setCode("");
      onSent(true);
      // "Email" is done (not on a resend): the moment lands where the bar got to.
      if (signup && !sentTo) requestAnimationFrame(() => moment("done", progress.current?.querySelector('[role="progressbar"]') ?? null));
    });
  };
  const verify = (c = code) => { if (sentTo) void run(async () => { await verifyCode(sentTo, c); noteCodeSent(null); if (signup) { codeLanded = true; noteSignUp(); noteSignupStep("signup_done"); if (intent && PLAN_COUNT_ON) countStep("intent_signup_done"); } }); };
  const step = !sentTo ? 1 : 2;
  // Right under "Create account", where it is seen without scrolling: a quiet button, the account stays first (WCW-252).
  const guest = (
    <VStack gap={1}>
      <Button variant="ghost" size="lg" width="100%" label={tr("Try it without an account")} onClick={() => onMode("local")} />
      <Text type="supporting" color="secondary" justify="center">{tr("Everything stays on this phone. Add an account later.")}</Text>
    </VStack>
  );

  return (
    <Card padding={6} elevation="med" width="100%">
      <VStack gap={5} hAlign="stretch">
        {signup && (
          <div ref={progress}><ProgressBar label={tr("Step {step} of {total}", { step, total: SIGNUP_STEPS })} value={(step / SIGNUP_STEPS) * 100} /></div>
        )}
        {shownIntent && <IntentNote plan={shownIntent} />}
        <VStack gap={1.5} hAlign="center">
          <Heading level={1} type="display-3" textWrap="balance" justify="center">
            {sentTo ? tr("Check your email") : signup ? tr("Create your free account") : homeScreen ? tr("Sign in or start here") : tr("Welcome back")}
          </Heading>
          <Text color="secondary" justify="center" textWrap="pretty">
            {sentTo
              ? trNode("Enter the code we sent to {email}.", { email: <strong>{sentTo}</strong> })
              : signup ? (shownIntent ? tr("First your free account, no card yet. You’ll see the price and terms again before you pay.") : tr("We’ll email you a code. No password. Free forever, no card.")) : homeScreen ? tr("Signed up already? Use the same email. We’ll send a code, no password.") : tr("Sign in with a code we email you. No password.")}
          </Text>
        </VStack>

        {!sentTo && <InAppBrowserNotice reason="signin" />}

        {!sentTo ? (
          <form ref={form} noValidate onSubmit={(e) => { e.preventDefault(); send(); }}>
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
                  hasAutoFocus={!named}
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
                onChange={(v) => { setEmail(v); if (msg) setMsg(""); if (emailErr) setEmailErr(""); }}
                autoComplete="email"
                inputMode="email"
                autoCapitalize="off"
                hasAutoCorrect={false}
                hasSpellCheck={false}
                enterKeyHint="send"
                hasAutoFocus={!signup || named}
                width="100%"
                size="lg"
                status={emailErr || msg ? { type: "error", message: emailErr || msg } : undefined}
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
                  {trNode("Nothing yet? Check spam, or {resend}", { resend: <button type="button" className="inline-link tnum" {...pressableText} disabled={busy || wait > 0} onClick={send}>{wait > 0 ? tr("send a new code in {n} s", { n: wait }) : tr("send a new code")}</button> })}
                </Text>
                <Text type="supporting" color="secondary" justify="center">
                  {trNode("Wrong address? {change}", { change: <button type="button" className="inline-link" {...pressableText} disabled={busy} onClick={() => { noteCodeSent(null); setSentTo(null); setCode(""); setMsg(""); onSent(false); }}>{tr("Change email")}</button> })}
                </Text>
              </VStack>
            </VStack>
          </form>
        )}

        {!sentTo && (
          <>
            {signup && guest}
            <Divider label={tr("or")} />
            <FriendLink />
            {!signup && guest}
            <Text type="supporting" color="secondary" justify="center">
              {/* Two literal keys, so both reach the translators (they showed in English before, WCW-184). */}
              {signup
                ? trNode("Already have an account? {link}", { link: <button type="button" className="inline-link" {...pressableText} onClick={() => onMode("signin")}>{tr("Sign in")}</button> })
                : trNode("New here? {link}", { link: <button type="button" className="inline-link" {...pressableText} onClick={() => onMode("signup")}>{tr("Create a free account")}</button> })}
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
 * The first-run questions (WCW-061, WCW-167) on a named Stepper, in one raised
 * card; on wide screens a live preview of Today fills in beside it.
 * On this device: You (name) → Work → People. After a new account's code:
 * Email ✓ → Code ✓ → Work → People, so the count never restarts. Work is a pick
 * plus Continue (no jump on a mis-tap), then the next 7 days: shifts painted
 * from Early / Late / Night / Off, or free evenings tapped; both skippable.
 * Every step has Back. Working time stays on this device (prefs).
 */
function SetupFlow({ knownName, onFinish, onAccount, footer }: { knownName?: string; onFinish: (first: FirstSpace, name: string) => void; onAccount?: () => void; footer?: string }) {
  const askName = knownName === undefined;
  // One currency rule everywhere (WCW-D97): Kč for Czech, € in the EU, $ elsewhere.
  // A new person's money starts in it (they can switch in You); it was € for everyone.
  const [currency] = useState(() => startCurrency(activeLang()));
  // Steps: 0 You (device) / Email (account), 1 Code (account only), 2 Work, 3 Week, 4 People.
  const first = askName ? 0 : 2;
  const [step, setStep] = useState(first);
  const [name, setName] = useState(knownName ?? "");
  const [work, setWork] = useState<Work | null>(null);
  const [week, setWeek] = useState<WeekDraft>({});
  const [repeat, setRepeat] = useState(false);
  const [kind, setKind] = useState<SpaceKind | "solo" | null>(null);
  const [nameErr, setNameErr] = useState("");
  const [err, setErr] = useState("");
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
  // Stepper position: the week is part of Work.
  const shown = (i: number) => (askName ? (i === 0 ? 0 : i >= 4 ? 2 : 1) : i >= 4 ? 3 : 2);
  // A finished step gets the green done moment on its number in the stepper (T-056 step 2),
  // drawn after the next step has scrolled back to the top so the number is on screen.
  const advance = (to: number) => {
    const forward = shown(to) > shown(step);
    setStep(to);
    if (forward) requestAnimationFrame(() => landOn(stepper.current, shown(to) - 1));
  };
  useEffect(() => {
    if (askName || !codeLanded) return;
    codeLanded = false;
    requestAnimationFrame(() => landOn(stepper.current, 1));
  }, [askName]);
  const next = () => {
    if (askName && !name.trim()) {
      setNameErr(tr("Add your first name."));
      requestAnimationFrame(() => card.current?.querySelector<HTMLInputElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    advance(2);
  };
  const finish = (space: FirstSpace) => {
    setPrefs({ work });
    actions.setCurrency(currency);
    // The card grows into Today once the app takes over (setupGrow.ts).
    noteSetupCard(card.current);
    try {
      onFinish(space, name.trim());
    } catch (e) {
      setErr(e instanceof ActionError ? e.message : tr("Couldn’t create the space. Try again."));
      return;
    }
    // The week painted at setup, in every space the person is in now.
    const st = getState();
    const targets = st.spaces.filter((x) => x.members.some((m) => m.id === ME)).map((x) => ({ spaceId: x.id, memberId: ME }));
    const entries = weekEntries(week, targets, repeat);
    if (entries.length) actions.addAvailabilityMany(entries);
  };

  const form = (
    <VStack gap={5} width="100%">
      <HStack gap={2} vAlign="center">
        <img src="/brand/mark.svg" alt="" width={36} height={30} />
        <Text weight="semibold" size="lg">{BRAND.wordmark}</Text>
      </HStack>
      <div ref={stepper}>
      {askName ? (
        <Stepper activeStep={shown(step)} label={tr("Setup progress")} density="compact" onStepClick={(i) => { if (i < shown(step)) setStep(i === 0 ? 0 : 2); }}>
          <Step step={0} label={tr("You")} />
          <Step step={1} label={tr("Work")} />
          <Step step={2} label={tr("People")} />
        </Stepper>
      ) : (
        <Stepper activeStep={shown(step)} label={tr("Setup progress")} density="compact" onStepClick={(i) => { if (i === 2 && shown(step) > 2) setStep(2); }}>
          {ACCOUNT_STEPS.map((l, i) => <Step key={l} step={i} label={tr(l)} />)}
        </Stepper>
      )}
      </div>
      <div ref={card}>
      <Card padding={6} elevation="med">
        {step === 0 && (
          <form key="s0" className="onboard-step" noValidate onSubmit={(e) => { e.preventDefault(); next(); }}>
            <VStack gap={5}>
              <VStack gap={2}>
                <Heading level={1} type="display-2" textWrap="balance">{tr("Welcome to WeCanWhen")}</Heading>
                <Text size="lg" color="secondary" textWrap="pretty">{tr("Find time. Make plans. Do life together. A few quick questions and you’re in.")}</Text>
              </VStack>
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
              <Button type="submit" variant="primary" size="lg" width="100%" label={tr("Continue")} />
              <VStack gap={1} className="btn-wrap">
                {!cloudEnabled && <Button variant="ghost" width="100%" label={tr("Just exploring? Try it with demo data")} onClick={() => actions.loadDemo(name.trim())} />}
                {onAccount && <Button variant="ghost" width="100%" label={tr("Create a free account instead")} onClick={onAccount} />}
              </VStack>
            </VStack>
          </form>
        )}
        {step === 2 && (
          <WorkStep
            name={name.trim()}
            value={work}
            onPick={setWork}
            onContinue={() => advance(3)}
            onSkip={() => { setWork(null); setWeek({}); advance(4); }}
            onBack={askName ? () => setStep(0) : undefined}
          />
        )}
        {step === 3 && (
          <WeekStep
            mode={paintsShifts(work) ? "shifts" : "evenings"}
            value={week}
            onChange={setWeek}
            repeat={repeat}
            onRepeat={setRepeat}
            onDone={() => advance(4)}
            onSkip={() => { setWeek({}); advance(4); }}
            onBack={() => setStep(2)}
          />
        )}
        {step === 4 && <WhoForStep onKind={setKind} onBack={() => setStep(work ? 3 : 2)} onCreate={finish} />}
        {err && <Text role="alert" color="secondary">{err}</Text>}
      </Card>
      </div>
      {footer && <Text type="supporting" color="secondary" justify="center">{footer}</Text>}
      {!askName && <IntentNext />}
    </VStack>
  );

  return (
    <div className="onboard" data-wide={wide || undefined}>
      {wide ? (
        <Grid columns={2} gap={10} align="center" maxWidth={1040}>
          {form}
          <SetupPreview name={name} work={work} kind={step === 4 ? kind : null} />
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

/**
 * The plan someone picked on the pricing section, on the sign-up card (WCW-184,
 * Muse P0-2): "Founding lifetime · €99 once". The price is the one the Pro page
 * will ask (same helpers, same server count); without the count it shows the
 * plan name only, never a guessed price.
 */
function IntentNote({ plan }: { plan: PaidIntent }) {
  const { status } = useFounding();
  const [currency] = useState(() => visitorCurrency(activeLang()));
  const p = intentPrice(plan, currency, status);
  return (
    <div className="intent-note" role="note" aria-label={tr("Your plan")}>
      <Icon icon={glyph("star")} color="accent" />
      <VStack gap={0}>
        <Text type="label" color="secondary">{tr("Your plan")}</Text>
        <Text weight="semibold" className="tnum" textWrap="pretty">{planHeadline(plan, p.foundingAnnual, p.price)}</Text>
      </VStack>
    </div>
  );
}

/** Under setup, after a new account's code: the plan waits for them once the space exists. */
function IntentNext() {
  const plan = useIntent();
  if (!plan) return null;
  return <Text type="supporting" color="secondary" justify="center" textWrap="pretty">{tr("Next, after this: the plan you picked, with its price and terms before you pay.")}</Text>;
}
