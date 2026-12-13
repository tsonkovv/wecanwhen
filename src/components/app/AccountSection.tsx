"use client";
/**
 * Early-access account: sign in with a one-time email code.
 * Renders nothing unless the cloud backend is configured at build time.
 * Signing in does not upload anything yet; on-device data stays on the device.
 */
import { useState } from "react";
import { cloudEnabled } from "@/lib/cloud/client";
import { AuthError, sendCode, signOut, useAccount, verifyCode } from "@/lib/cloud/auth";

export function AccountSection() {
  const { ready, session } = useAccount();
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
          <p className="caption">Sharing and sync across devices are being switched on step by step. Your data on this device is unchanged.</p>
          <button className="btn secondary" disabled={busy} onClick={() => run(async () => { await signOut(); setSentTo(null); setCode(""); })}>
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
