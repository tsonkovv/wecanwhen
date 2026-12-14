"use client";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { Skeleton } from "@astryxdesign/core/Skeleton";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import { PageHeader } from "@/components/ui/kit";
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

  if (!s) return <Skeleton height={160} />;

  const join = async () => {
    if (!token || busy || !name.trim()) return;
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

  // Goal-gradient: show how close the person is to being in the space.
  const step = !session ? 1 : 2;

  return (
    <VStack gap={5}>
      <PageHeader title="Join a shared space" subtitle="Someone invited you to plan together on WeCanWhen." />
      {!token ? (
        <Card variant="muted">
          <EmptyState isCompact title="This invite link is incomplete" description="Ask the person who invited you for a new link." actions={<Button variant="secondary" label="Open the app" href="/app" />} />
        </Card>
      ) : !cloudEnabled ? (
        <Card variant="muted">
          <EmptyState isCompact title="Joining isn’t switched on yet" description="Joining needs an account, which isn’t available in this version yet." />
        </Card>
      ) : !ready ? (
        <Skeleton height={160} />
      ) : (
        <>
          <VStack gap={1}>
            <Text type="supporting" color="secondary" className="tnum">Step {step} of 2 · {step === 1 ? "Sign in" : "Your name"}</Text>
            <ProgressBar label="Joining progress" isLabelHidden value={step === 1 ? 33 : 75} />
          </VStack>
          {!session ? (
            <AccountSection embedded />
          ) : !linked ? (
            <Card><Text color="secondary" aria-busy="true">Getting your account ready…</Text></Card>
          ) : (
            <Card>
              <form noValidate onSubmit={(e) => { e.preventDefault(); void join(); }}>
                <VStack gap={3}>
                  <TextInput
                    label="Your name in this space"
                    value={name}
                    onChange={(v) => { setName(v.slice(0, 40)); if (msg) setMsg(""); }}
                    autoComplete="given-name"
                    enterKeyHint="go"
                    isRequired
                    width="100%"
                    size="lg"
                    status={msg ? { type: "error", message: msg } : undefined}
                  />
                  <Button type="submit" variant="primary" size="lg" width="100%" label="Join space" isLoading={busy} isDisabled={!name.trim()} />
                  <Text type="supporting" color="secondary" textWrap="pretty">Members of a space see its calendar, lists, polls and expenses. Your personal space stays private.</Text>
                </VStack>
              </form>
            </Card>
          )}
        </>
      )}
      {msg && (!session || !linked) && <Text role="alert" color="secondary">{msg}</Text>}
    </VStack>
  );
}
