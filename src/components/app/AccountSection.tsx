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
import { cloudEnabled } from "@/lib/cloud/client";
import { AuthError, sendCode, signOut, useAccount, verifyCode } from "@/lib/cloud/auth";
import { useSyncStatus, syncNow } from "@/lib/cloud/sync";

/**
 * `embedded`: shown inside another flow (Join) that has its own heading and progress.
 * `lead`: extra fields shown above the email (Join asks your name on the same
 * screen); `beforeSend` returning false stops the code request (it shows its own error).
 */
/**
 * Sign-up (first run, WCW-043): `displayName` names a new account, `submitLabel`
 * and `codeLabel` reword the two steps, `onStage` tells the host which step shows.
 */
export function AccountSection({ embedded = false, lead, beforeSend, displayName, submitLabel = "Email me a code", codeLabel = "Enter the code", onStage }: {
  embedded?: boolean;
  lead?: ReactNode;
  beforeSend?: () => boolean;
  displayName?: string;
  submitLabel?: string;
  codeLabel?: string;
  onStage?: (stage: "email" | "code") => void;
}) {
  const { ready, session } = useAccount();
  const sync = useSyncStatus();
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [confirmOut, setConfirmOut] = useState(false);
  const errId = useId();

  if (!cloudEnabled) return null;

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

  const requestCode = () => run(async () => {
    if (beforeSend && !beforeSend()) return;
    setSentTo(await sendCode(email, displayName));
    setCode("");
    onStage?.("code");
  });
  const submitCode = (c = code) => sentTo && run(() => verifyCode(sentTo, c));
  // FieldStatus announces itself through Astryx's live region; a role="alert" wrapper made screen readers read it twice.
  const doSignOut = () => run(async () => { await signOut(); setSentTo(null); setCode(""); });
  const error = msg ? <FieldStatus type="error" variant="detached" id={errId} message={msg} /> : null;

  return (
    <VStack gap={3} as="section" aria-labelledby="account-h">
      {embedded ? <h2 id="account-h" className="sr-only">Account</h2> : <SectionHeader id="account-h" title="Account" action={<Badge variant="neutral" label="Early access" />} />}
      <Card>
        {!ready ? (
          <Text color="secondary" aria-busy="true">Checking…</Text>
        ) : session ? (
          <VStack gap={4}>
            <HStack gap={3} vAlign="center">
              <Avatar name={session.user.email ?? "You"} size="lg" tooltip={false} />
              <VStack gap={0.5}>
                <Text color="secondary" type="supporting">Signed in as</Text>
                <Text weight="semibold">{session.user.email}</Text>
              </VStack>
            </HStack>
            <HStack gap={2} vAlign="center">
              <StatusDot variant={syncVariant(sync.phase)} label={sync.phase} isPulsing={sync.phase === "syncing"} />
              <Text type="supporting" role="status" className="tnum">{syncLabel(sync)}</Text>
            </HStack>
            {(sync.phase === "error" || sync.phase === "offline") && (
              <HStack><Button variant="secondary" size="sm" label="Sync now" onClick={() => void syncNow()} /></HStack>
            )}
            <Text color="secondary" type="supporting" textWrap="pretty">
              Your spaces sync to your account (stored in the EU) and to everyone you invite into a shared space. Signing out removes them from this device; they stay in your account.
            </Text>
            <Button
              variant="secondary"
              width="100%"
              label="Sign out on this device"
              isLoading={busy}
              onClick={() => (sync.pending + sync.held > 0 ? setConfirmOut(true) : doSignOut())}
            />
          </VStack>
        ) : !sentTo ? (
          <form noValidate onSubmit={(e) => { e.preventDefault(); requestCode(); }}>
            <VStack gap={3}>
              {!lead && <StepLabel step={1} text="Your email" showCount={!embedded} />}
              {lead}
              <TextInput
                type="email"
                label="Email"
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
              <Button type="submit" variant="primary" size="lg" width="100%" label={submitLabel} isLoading={busy} />
              <Text color="secondary" type="supporting">No password. New here? The same code creates your account.</Text>
            </VStack>
          </form>
        ) : (
          <form noValidate onSubmit={(e) => { e.preventDefault(); submitCode(); }}>
            <VStack gap={3}>
              <StepLabel step={2} text={codeLabel} showCount={!embedded} />
              <Text type="supporting" textWrap="pretty">
                We sent a sign-in code to <strong>{sentTo}</strong>. It expires in about an hour.{" "}
                <button type="button" className="inline-link" disabled={busy} onClick={() => { setSentTo(null); setCode(""); setMsg(""); onStage?.("email"); }}>Change email</button>
              </Text>
              <CodeInput
                label="Sign-in code"
                value={code}
                onChange={(c) => { setCode(c); if (msg) setMsg(""); }}
                isInvalid={!!msg}
                isDisabled={busy}
                describedBy={msg ? errId : undefined}
                onComplete={(c) => void submitCode(c)}
                autoFocus
              />
              {error}
              <Button type="submit" variant="primary" size="lg" width="100%" label="Sign in" isLoading={busy} isDisabled={code.length < 6} />
              <Button variant="ghost" size="sm" label="Send a new code" isDisabled={busy} onClick={requestCode} />
            </VStack>
          </form>
        )}
      </Card>
      <AlertDialog
        isOpen={confirmOut}
        onOpenChange={setConfirmOut}
        title="Sign out with changes waiting?"
        description={`${sync.pending + sync.held} change${sync.pending + sync.held === 1 ? "" : "s"} haven’t uploaded yet. They stay on this device until you sign in again.`}
        actionLabel="Sign out anyway"
        actionVariant="destructive"
        onAction={() => { setConfirmOut(false); void doSignOut(); }}
      />
    </VStack>
  );
}

function StepLabel({ step, text, showCount }: { step: number; text: string; showCount: boolean }) {
  return (
    <HStack gap={2} vAlign="center">
      <span className="step-dot tnum" aria-hidden="true">{step}</span>
      <Text type="label">{text}</Text>
      {showCount && <Text type="supporting" color="secondary" className="tnum">Step {step} of 2</Text>}
    </HStack>
  );
}

function syncVariant(phase: ReturnType<typeof useSyncStatus>["phase"]) {
  return phase === "synced" ? "success" : phase === "error" ? "error" : phase === "offline" ? "warning" : "accent";
}

function syncLabel(s: ReturnType<typeof useSyncStatus>): string {
  const waiting = s.pending ? ` · ${s.pending} change${s.pending === 1 ? "" : "s"} waiting` : "";
  switch (s.phase) {
    case "syncing": return "Syncing…";
    case "synced": return `Synced${s.lastSync ? ` at ${new Date(s.lastSync).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : ""}${waiting}`;
    case "offline": return `Offline: changes are saved here and upload when you’re back online${waiting}`;
    case "error":
      // Retried or held changes are still on this device (WCW-036): only a refused change means the shared copy won.
      if (s.error?.endsWith("Retrying shortly")) return `Couldn’t sync yet: ${s.error}.${waiting}`;
      if (s.held) return `${s.error ?? "Some changes couldn’t be uploaded"}.${waiting}`;
      return `Some changes couldn’t be saved: ${s.error ?? "unknown error"}. The shared copy was kept.`;
    default: return "Connecting…";
  }
}
