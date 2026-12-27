"use client";
/**
 * Early-access account: sign in with a one-time email code.
 * Renders nothing unless the cloud backend is configured at build time.
 *
 * Flow (goal-gradient): 1 email → 2 code → signed in (the 6th digit or a paste
 * signs in, no extra tap). One primary action per
 * step, loading state on the button itself, errors next to the field, and the
 * code accepts a paste with spaces (Postel).
 */
import { useId, useState, type ReactNode } from "react";
import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { Avatar } from "@astryxdesign/core/Avatar";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { FieldStatus } from "@astryxdesign/core/FieldStatus";
import { HStack } from "@astryxdesign/core/HStack";
import { StatusDot } from "@astryxdesign/core/StatusDot";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import { CodeInput } from "@/components/ui/CodeInput";
import "@/components/ui/refine.css";
import { SectionHeader } from "@/components/ui/kit";
import { pressableText } from "@/lib/press";
import { cloudEnabled } from "@/lib/cloud/client";
import { AuthError, sendCode, signOut, useAccount, useResendWait, verifyCode } from "@/lib/cloud/auth";
import { codeSent, noteCodeSent, wasSigningIn } from "@/lib/codeSent";
import { useSyncStatus, syncNow } from "@/lib/cloud/sync";
import { formatLocale, tr, trn, useI18n } from "@/lib/i18n";

/**
 * `embedded`: shown inside another flow (Join) that has its own heading and progress.
 * `lead`: extra fields shown above the email (Join asks your name on the same
 * screen); `beforeSend` returning false stops the code request (it shows its own error).
 * `name`: what Join asked for with the email, held with the code for after a reload.
 */
export function AccountSection({ embedded = false, lead, beforeSend, name }: { embedded?: boolean; lead?: ReactNode; beforeSend?: () => boolean; name?: string }) {
  const { ready, session } = useAccount();
  const sync = useSyncStatus();
  // A reload while the code is looked up in the mail app comes back to the code (WCW-252).
  const [sentTo, setSentTo] = useState<string | null>(() => (wasSigningIn() ? codeSent()!.to : null));
  const [email, setEmail] = useState(sentTo ?? "");
  const wait = useResendWait(sentTo);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [confirmOut, setConfirmOut] = useState(false);
  const errId = useId();
  const { tr, trn, trNode } = useI18n();

  if (!cloudEnabled) return null;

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

  const requestCode = () => run(async () => {
    if (beforeSend && !beforeSend()) return;
    const to = await sendCode(email);
    setSentTo(to);
    noteCodeSent({ to, mode: "signin", ...(name?.trim() ? { name: name.trim() } : {}) });
    setCode("");
  });
  const submitCode = (c = code) => sentTo && run(async () => { await verifyCode(sentTo, c); noteCodeSent(null); });
  // FieldStatus announces itself through Astryx's live region; a role="alert" wrapper made screen readers read it twice.
  const doSignOut = () => run(async () => { await signOut(); noteCodeSent(null); setSentTo(null); setCode(""); });
  const error = msg ? <FieldStatus type="error" variant="detached" id={errId} message={msg} /> : null;

  return (
    <VStack gap={3} as="section" aria-labelledby="account-h">
      {embedded ? <h2 id="account-h" className="sr-only">{tr("Account")}</h2> : <SectionHeader id="account-h" title={tr("Account")} action={<Badge variant="neutral" label={tr("Early access")} />} />}
      <Card>
        {!ready ? (
          <Text color="secondary" aria-busy="true">{tr("Checking…")}</Text>
        ) : session ? (
          <VStack gap={4}>
            <HStack gap={3} vAlign="center">
              <Avatar name={session.user.email ?? "You"} size="lg" tooltip={false} />
              <VStack gap={0.5}>
                <Text color="secondary" type="supporting">{tr("Signed in as")}</Text>
                <Text weight="semibold">{session.user.email}</Text>
              </VStack>
            </HStack>
            <HStack gap={2} vAlign="center">
              <StatusDot variant={syncVariant(sync.phase)} label={sync.phase} isPulsing={sync.phase === "syncing"} />
              <Text type="supporting" role="status" className="tnum">{syncLabel(sync)}</Text>
            </HStack>
            {(sync.phase === "error" || sync.phase === "offline") && (
              <HStack><Button variant="secondary" size="sm" label={tr("Sync now")} onClick={() => void syncNow()} /></HStack>
            )}
            <Text color="secondary" type="supporting" textWrap="pretty">
              {tr("Your spaces sync to your account (stored in the EU) and to everyone you invite into a shared space. Signing out removes them from this device; they stay in your account.")}
            </Text>
            <Button
              variant="secondary"
              width="100%"
              label={tr("Sign out on this device")}
              isLoading={busy}
              onClick={() => (sync.pending + sync.held > 0 ? setConfirmOut(true) : doSignOut())}
            />
          </VStack>
        ) : !sentTo ? (
          <form noValidate onSubmit={(e) => { e.preventDefault(); requestCode(); }}>
            <VStack gap={3}>
              {!lead && <StepLabel step={1} text={tr("Your email")} showCount={!embedded} />}
              {lead}
              <TextInput
                type="email"
                label={tr("Email")}
                isLabelHidden={!lead}
                value={email}
                onChange={(v) => { setEmail(v); if (msg) setMsg(""); }}
                placeholder="you@example.com"
                autoComplete="email"
                inputMode="email"
                autoCapitalize="off"
                hasAutoCorrect={false}
                hasSpellCheck={false}
                enterKeyHint="send"
                width="100%"
                size="lg"
                status={msg ? { type: "error", message: msg } : undefined}
              />
              <Button type="submit" variant="primary" size="lg" width="100%" label={tr("Email me a code")} isLoading={busy} />
              <Text color="secondary" type="supporting">{tr("No password. New here? The same code creates your account.")}</Text>
            </VStack>
          </form>
        ) : (
          <form noValidate onSubmit={(e) => { e.preventDefault(); submitCode(); }}>
            <VStack gap={3}>
              <StepLabel step={2} text={tr("Enter the code")} showCount={!embedded} />
              <Text type="supporting" textWrap="pretty">
                {trNode("We sent a sign-in code to {email}. It expires in about an hour.", { email: <strong>{sentTo}</strong> })}{" "}
                <button type="button" className="inline-link" {...pressableText} disabled={busy} onClick={() => { noteCodeSent(null); setSentTo(null); setCode(""); setMsg(""); }}>{tr("Change email")}</button>
              </Text>
              <CodeInput
                label={tr("Sign-in code")}
                value={code}
                onChange={(c) => { setCode(c); if (msg) setMsg(""); }}
                isInvalid={!!msg}
                isDisabled={busy}
                describedBy={msg ? errId : undefined}
                onComplete={(c) => void submitCode(c)}
                autoFocus
              />
              {error}
              <Button type="submit" variant="primary" size="lg" width="100%" label={tr("Sign in")} isLoading={busy} isDisabled={code.length < 6} />
              <Button variant="ghost" size="sm" label={wait > 0 ? tr("Send a new code in {n} s", { n: wait }) : tr("Send a new code")} isDisabled={busy || wait > 0} onClick={requestCode} />
            </VStack>
          </form>
        )}
      </Card>
      <AlertDialog
        isOpen={confirmOut}
        onOpenChange={setConfirmOut}
        title={tr("Sign out with changes waiting?")}
        description={trn(sync.pending + sync.held, "{n} change hasn’t uploaded yet. It stays on this device until you sign in again.", "{n} changes haven’t uploaded yet. They stay on this device until you sign in again.")}
        actionLabel={tr("Sign out anyway")}
        actionVariant="destructive"
        onAction={() => { setConfirmOut(false); void doSignOut(); }}
      />
    </VStack>
  );
}

function StepLabel({ step, text, showCount }: { step: number; text: string; showCount: boolean }) {
  const { tr } = useI18n();
  return (
    <HStack gap={2} vAlign="center">
      <span className="step-dot tnum" aria-hidden="true">{step}</span>
      <Text type="label">{text}</Text>
      {showCount && <Text type="supporting" color="secondary" className="tnum">{tr("Step {step} of {total}", { step, total: 2 })}</Text>}
    </HStack>
  );
}

export function syncVariant(phase: ReturnType<typeof useSyncStatus>["phase"]) {
  return phase === "synced" ? "success" : phase === "error" ? "error" : phase === "offline" ? "warning" : "accent";
}

export function syncLabel(s: ReturnType<typeof useSyncStatus>): string {
  // Outside React: plain tr/trn read the active language (WCW-099).
  const waiting = s.pending ? ` · ${trn(s.pending, "{n} change waiting", "{n} changes waiting")}` : "";
  switch (s.phase) {
    case "syncing": return tr("Syncing…");
    case "synced": return `${s.lastSync ? tr("Synced at {time}", { time: new Date(s.lastSync).toLocaleTimeString(formatLocale(), { hour: "2-digit", minute: "2-digit" }) }) : tr("Synced")}${waiting}`;
    case "offline": return `${tr("Offline: changes are saved here and upload when you’re back online")}${waiting}`;
    case "error":
      // Retried or held changes are still on this device (WCW-036): only a refused change means the shared copy won.
      if (s.error?.endsWith("Retrying shortly")) return `${tr("Couldn’t sync yet: {error}.", { error: s.error })}${waiting}`;
      if (s.held) return `${s.error ?? tr("Some changes couldn’t be uploaded")}.${waiting}`;
      return tr("Some changes couldn’t be saved: {error}. The shared copy was kept.", { error: s.error ?? tr("unknown error") });
    default: return tr("Connecting…");
  }
}
