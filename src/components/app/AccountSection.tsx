"use client";
/**
 * Early-access account: sign in with a one-time email code.
 * Renders nothing unless the cloud backend is configured at build time.
 * Signing in does not upload anything yet; on-device data stays on the device.
 */
import { useState } from "react";
import { cloudEnabled } from "@/lib/cloud/client";
import { AuthError, sendCode, signOut, useAccount, verifyCode } from "@/lib/cloud/auth";
import { useSyncStatus, syncNow } from "@/lib/cloud/sync";

export function AccountSection() {
  const { ready, session } = useAccount();
  const sync = useSyncStatus();
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  if (!cloudEnabled) return null;

  const run = async (fn: () => Promise<void>) => {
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

  return (
    <section className="section" aria-labelledby="account-h">
      <h2 id="account-h">Account <span className="caption">early access</span></h2>
      {!ready ? (
        <p className="caption" aria-busy="true">Checking…</p>
      ) : session ? (
        <>
          <p>Signed in as <strong>{session.user.email}</strong></p>
          <p className="caption" role="status">{syncLabel(sync)}</p>
          {(sync.phase === "error" || sync.phase === "offline") && <button className="btn small secondary" onClick={() => void syncNow()}>Sync now</button>}
          <p className="caption">Your spaces sync to your account (stored in the EU) and to everyone you invite into a shared space. Signing out removes them from this device; they stay in your account.</p>
          <button className="btn secondary" disabled={busy} onClick={() => run(async () => {
            if (sync.pending > 0 && !confirm(`${sync.pending} change(s) haven’t uploaded yet and stay on this device until you sign in again. Sign out anyway?`)) return;
            await signOut(); setSentTo(null); setCode("");
          })}>
            Sign out on this device
          </button>
        </>
      ) : !sentTo ? (
        <form className="quick-add" onSubmit={(e) => { e.preventDefault(); run(async () => { setSentTo(await sendCode(email)); }); }}>
          <input type="email" inputMode="email" autoComplete="email" required placeholder="you@example.com" aria-label="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <button className="btn small" disabled={busy}>Email me a code</button>
        </form>
      ) : (
        <>
          <p className="caption">We sent a sign-in code to <strong>{sentTo}</strong>. It expires in about an hour.</p>
          <form className="quick-add" onSubmit={(e) => { e.preventDefault(); run(() => verifyCode(sentTo, code)); }}>
            <input inputMode="numeric" autoComplete="one-time-code" required placeholder="123456" aria-label="Sign-in code" value={code} onChange={(e) => setCode(e.target.value)} maxLength={12} />
            <button className="btn small" disabled={busy}>Sign in</button>
          </form>
          <button className="btn secondary small" disabled={busy} onClick={() => { setSentTo(null); setCode(""); setMsg(""); }}>Use a different email</button>
        </>
      )}
      {!session && ready && <p className="caption">No password. New here? The same code creates your account.</p>}
      {msg && <p role="alert" className="caption">{msg}</p>}
    </section>
  );
}

function syncLabel(s: ReturnType<typeof useSyncStatus>): string {
  const waiting = s.pending ? ` · ${s.pending} change${s.pending === 1 ? "" : "s"} waiting` : "";
  switch (s.phase) {
    case "syncing": return "Syncing…";
    case "synced": return `Synced${s.lastSync ? ` at ${new Date(s.lastSync).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : ""}${waiting}`;
    case "offline": return `Offline: changes are saved here and upload when you’re back online${waiting}`;
    case "error": return `Some changes couldn’t be saved: ${s.error ?? "unknown error"}. The shared copy was kept.`;
    default: return "Connecting…";
  }
}
