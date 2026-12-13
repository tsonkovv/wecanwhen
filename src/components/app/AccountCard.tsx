"use client";
import { useState } from "react";
import { authErrorMessage, supabase } from "@/lib/supabase";
import { useSession } from "@/lib/useSession";

/**
 * Email sign-in with a 6-digit code (works inside an installed iPhone app,
 * unlike magic links, which open in Safari). Signing in is optional: the app
 * keeps working on this device without an account.
 */
export function AccountCard() {
  const session = useSession();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  if (session === undefined) return <div className="card"><p className="caption">Checking account…</p></div>;

  if (session) {
    return (
      <div className="card stack soft-lime">
        <div className="row-between">
          <div>
            <p className="strong">Signed in</p>
            <p className="caption">{session.user.email}</p>
          </div>
          <span className="badge free">Account</span>
        </div>
        <p className="caption">
          Your account and private cloud space are ready. Syncing your spaces between phones and inviting people is the next update; until then your plans stay on this device.
        </p>
        <button
          className="btn secondary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await supabase().auth.signOut();
            setBusy(false);
            setStep("email");
            setCode("");
            setMsg(null);
          }}
        >
          Sign out
        </button>
      </div>
    );
  }

  return (
    <div className="card stack">
      <div>
        <p className="strong">Create an account or sign in</p>
        <p className="caption">Optional. Needed soon to share spaces between phones. No password: we email you a 6-digit code.</p>
      </div>
      {step === "email" ? (
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setMsg(null);
            const { error } = await supabase().auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: true } });
            setBusy(false);
            if (error) return setMsg({ kind: "err", text: authErrorMessage(error) });
            setStep("code");
            setMsg({ kind: "ok", text: `We sent a code to ${email.trim()}. It can take a minute to arrive.` });
          }}
        >
          <label className="field">
            <span>Email</span>
            <input type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="you@example.com" />
          </label>
          <button className="btn" disabled={busy || !email.includes("@")}>{busy ? "Sending…" : "Email me a code"}</button>
        </form>
      ) : (
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setMsg(null);
            const { error } = await supabase().auth.verifyOtp({ email: email.trim(), token: code.trim(), type: "email" });
            setBusy(false);
            if (error) return setMsg({ kind: "err", text: authErrorMessage(error, "code") });
            setMsg(null);
          }}
        >
          <label className="field">
            <span>6-digit code</span>
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6,10}"
              maxLength={10}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              required
              autoFocus
            />
          </label>
          <button className="btn" disabled={busy || code.length < 6}>{busy ? "Checking…" : "Sign in"}</button>
          <button type="button" className="btn ghost" onClick={() => { setStep("email"); setCode(""); setMsg(null); }}>Use a different email</button>
        </form>
      )}
      {msg && <p role={msg.kind === "err" ? "alert" : "status"} className={msg.kind === "err" ? "error" : "caption"}>{msg.text}</p>}
      <p className="caption">By signing in you agree that we store your email and display name in the EU (Frankfurt) to run your account.</p>
    </div>
  );
}
