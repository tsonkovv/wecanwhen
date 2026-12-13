"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AccountSection } from "@/components/app/AccountSection";
import { useAccount } from "@/lib/cloud/auth";
import { cloudEnabled } from "@/lib/cloud/client";
import { claimInvite, InviteError } from "@/lib/cloud/sync";
import { actions, useAppState } from "@/lib/store";

const KEY = "wcw-invite";

/** /app/join#t=TOKEN — the token stays in the URL fragment, so it never reaches a server log. */
export default function JoinPage() {
  const router = useRouter();
  const s = useAppState();
  const { ready, session } = useAccount();
  const [token, setToken] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    const fromHash = new URLSearchParams(window.location.hash.slice(1)).get("t");
    if (fromHash) {
      sessionStorage.setItem(KEY, fromHash);
      history.replaceState(null, "", window.location.pathname);
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the URL / session on mount
    setToken(fromHash ?? sessionStorage.getItem(KEY));
  }, []);

  const linked = !!session && s?.cloud?.userId === session.user.id;
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- prefill once the account's profile has loaded
    if (linked && !name && s?.profile.name) setName(s.profile.name);
  }, [linked, name, s?.profile.name]);

  if (!s) return <div className="skeleton" aria-busy="true" />;

  const join = async () => {
    if (!token) return;
    setBusy(true);
    setMsg("");
    try {
      if (name.trim() && name.trim() !== s.profile.name) actions.setName(name.trim());
      const spaceId = await claimInvite(token);
      sessionStorage.removeItem(KEY);
      router.push(`/app/space?id=${spaceId}`);
    } catch (e) {
      setMsg(e instanceof InviteError ? e.message : "Couldn’t join. Check your connection and try again.");
      setBusy(false);
    }
  };

  return (
    <>
      <header className="page-head">
        <h1>Join a shared space</h1>
        <p className="caption">Someone invited you to plan together on WeCanWhen.</p>
      </header>
      {!token ? (
        <p className="empty">This invite link is incomplete. Ask for a new link. <Link href="/app">Open the app</Link></p>
      ) : !cloudEnabled ? (
        <p className="empty">Joining needs an account, which isn’t switched on in this version yet.</p>
      ) : !ready ? (
        <div className="skeleton" aria-busy="true" />
      ) : !session ? (
        <>
          <p>Sign in or create a free account with your email. We send you a code; no password.</p>
          <AccountSection />
        </>
      ) : !linked ? (
        <p className="caption" aria-busy="true">Getting your account ready…</p>
      ) : (
        <section className="section stack">
          <label className="field">
            <span>Your name in this space</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="given-name" required />
          </label>
          <button className="btn block" disabled={busy || !name.trim()} onClick={join}>{busy ? "Joining…" : "Join space"}</button>
          <p className="caption">Members of a space see its calendar, lists, polls and expenses. Your personal space stays private.</p>
        </section>
      )}
      {msg && <p role="alert" className="error">{msg}</p>}
    </>
  );
}
