"use client";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Link } from "@astryxdesign/core/Link";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { Skeleton } from "@astryxdesign/core/Skeleton";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AccountSection } from "@/components/app/AccountSection";
import { SpaceInvitation } from "@/components/app/SpaceInvitation";
import { useAccount } from "@/lib/cloud/auth";
import { cloudEnabled } from "@/lib/cloud/client";
import { claimInvite, InviteError } from "@/lib/cloud/sync";
import { actions, useAppState } from "@/lib/store";
import { alreadyIn, readInviteHash } from "@/lib/domain/inviteLink";
import { useI18n } from "@/lib/i18n";
import { noteJoined } from "@/components/app/JoinMoments";
import { nameHere } from "@/lib/nameHere";
import { codeSent } from "@/lib/codeSent";
import { joinedWith, noteJoinedLink } from "@/lib/joinedLinks";
import { spaceLabel } from "@/lib/spaceName";

const KEY = "wcw-invite";
const NAMES = "wcw-invite-names";

/**
 * Where an invite link opens (/app/join#t=TOKEN, or /app/join/cs and so on, WCW-257). The token stays in the URL
 * fragment, so it never reaches a server log. On top lies the invitation, as whoever sent it saw it.
 */
export function JoinPage() {
  const router = useRouter();
  const s = useAppState();
  const { ready, session } = useAccount();
  const { tr, trNode } = useI18n();
  // undefined: the link isn't read yet, so nothing can be said about it.
  const [token, setToken] = useState<string | null>();
  const [names, setNames] = useState({ space: "", by: "", to: "" });
  // The name given on a free-time link isn't asked for again (WCW-252).
  const [name, setName] = useState(nameHere);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [isDead, setIsDead] = useState(false);
  const [nameErr, setNameErr] = useState("");
  // Set when the name was typed with the email on this page: then signing in
  // joins straight away. Someone already signed in still confirms with one tap.
  const autoJoin = useRef(false);
  // Typed here, or sent along with the email: from then on it isn't filled in from the account any more.
  const given = useRef(false);

  useEffect(() => {
    const h = readInviteHash(window.location.hash);
    const fromHash = h.token;
    if (fromHash) {
      sessionStorage.setItem(KEY, fromHash);
      sessionStorage.setItem(NAMES, JSON.stringify({ space: h.space, by: h.by, to: h.to }));
      history.replaceState(null, "", window.location.pathname);
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the URL / session on mount
    setToken(fromHash ?? sessionStorage.getItem(KEY));
    // The page was reloaded while the code was looked up: the name stands, and joining goes on after the code (WCW-252).
    const typed = codeSent()?.name;
    if (typed) { given.current = autoJoin.current = true; setName(typed); }
    try {
      const saved = JSON.parse(sessionStorage.getItem(NAMES) ?? "null") as { space?: unknown; by?: unknown; to?: unknown } | null;
      // Labels only, read back through the same cleaner as the link.
      if (saved) setNames(readInviteHash(`#n=${encodeURIComponent(String(saved.space ?? ""))}&by=${encodeURIComponent(String(saved.by ?? ""))}&to=${encodeURIComponent(String(saved.to ?? ""))}`));
    } catch { /* no names: the plain greeting */ }
  }, []);

  const linked = !!session && s?.cloud?.userId === session.user.id;
  useEffect(() => {
    if (linked && !given.current && s?.profile.name) setName(s.profile.name);
  }, [linked, s?.profile.name]);

  // Joined with this very link before: it is the way back in.
  const spaces = s?.spaces;
  const joined = token && !busy ? spaces?.find((sp) => sp.id === joinedWith(token))?.id : undefined;
  useEffect(() => { if (joined) router.replace(`/app/space?id=${joined}`); }, [joined, router]);

  // Signed in with the name already given: join without another tap (WCW-042).
  // Only once, so an error leaves the form below to retry.
  useEffect(() => {
    if (!linked || !token || !autoJoin.current || !name.trim()) return;
    autoJoin.current = false;
    void join();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when the account is ready, not on every keystroke
  }, [linked, token, name === ""]);

  if (!s || joined || token === undefined) return <Skeleton height={160} />;
  const inside = linked ? alreadyIn(s.spaces, spaceLabel, s.profile.name, names) : undefined;

  async function join() {
    if (!token || busy || !name.trim()) return;
    setBusy(true);
    setMsg("");
    try {
      if (name.trim() !== s?.profile.name) actions.setName(name.trim());
      const spaceId = await claimInvite(token, names);
      noteJoinedLink(token, spaceId);
      // Today shows the space they came for, not a copy this phone had kept from a link: plans made there reached nobody (WCW-252).
      actions.setActiveSpace(spaceId);
      sessionStorage.removeItem(KEY);
      sessionStorage.removeItem(NAMES);
      // The space greets them on arrival (JoinMoments, T-056 step 3).
      noteJoined(spaceId, names.space, names.by);
      router.push(`/app/space?id=${spaceId}`);
    } catch (e) {
      const kind = e instanceof InviteError ? e.kind : undefined;
      if (kind === "dead") setIsDead(true);
      else if (!kind) setMsg(e instanceof InviteError ? e.message : tr("Couldn’t join. Check your connection and try again."));
      setBusy(false);
    }
  }

  // Goal-gradient: show how close the person is to being in the space.
  const step = !session ? 1 : 2;
  const nameField = (
    <TextInput
      label={tr("Your name")}
      value={name}
      onChange={(v) => { given.current = true; setName(v.slice(0, 40)); if (nameErr) setNameErr(""); }}
      placeholder={tr("What should they call you?")}
      autoComplete="given-name"
      enterKeyHint="next"
      width="100%"
      size="lg"
      status={nameErr ? { type: "error", message: nameErr } : undefined}
    />
  );

  return (
    <VStack gap={5}>
      {token && <SpaceInvitation space={names.space} by={names.by} to={names.to} place="page" />}
      {inside ? (
        <Card variant="muted">
          <EmptyState isCompact headingLevel={2} title={tr("You’re already in this space")} description={tr("The link works only once. Leave it for the person it’s for.")} actions={<Button variant="secondary" label={tr("Open the space")} href={`/app/space?id=${encodeURIComponent(inside.id)}`} />} />
        </Card>
      ) : isDead ? (
        <Card variant="muted">
          <EmptyState isCompact headingLevel={2} title={tr("This link no longer works")} description={tr("Ask the person who invited you for a new link.")} actions={<Button variant="secondary" label={tr("Open the app")} href="/app" />} />
        </Card>
      ) : !token ? (
        <Card variant="muted">
          <EmptyState isCompact headingLevel={1} title={tr("This invite link is incomplete")} description={tr("Ask the person who invited you for a new link.")} actions={<Button variant="secondary" label={tr("Open the app")} href="/app" />} />
        </Card>
      ) : !cloudEnabled ? (
        <Card variant="muted">
          <EmptyState isCompact title={tr("Joining isn’t switched on yet")} description={tr("Joining needs an account, which isn’t available in this version yet.")} />
        </Card>
      ) : !ready ? (
        <Skeleton height={160} />
      ) : (
        <>
          <VStack gap={1}>
            <Text type="supporting" color="secondary" className="tnum">{tr("Step {step} of {total}", { step, total: 2 })} · {step === 1 ? tr("Your name and email") : tr("Joining")}</Text>
            <ProgressBar label={tr("Joining progress")} isLabelHidden value={step === 1 ? 33 : 75} />
          </VStack>
          {!session ? (
            <>
              <AccountSection embedded lead={nameField} name={name} beforeSend={() => (given.current = autoJoin.current = !!name.trim()) || (setNameErr(tr("Add your name so they know it’s you.")), false)} />
              {/* The code joins straight away, so what that means stands here, before it. */}
              <VStack gap={2}>
                <Text type="supporting" color="secondary" textWrap="pretty">{tr("Members of a space see its calendar, lists, polls and costs. Your personal space stays private.")}</Text>
                <Text type="supporting" color="secondary" textWrap="pretty">
                  {trNode("Free, no card needed. No ads. See our {terms} and {privacy}.", { terms: <Link href="/terms" type="supporting">{tr("Terms")}</Link>, privacy: <Link href="/privacy" type="supporting">{tr("Privacy Policy")}</Link> })}
                </Text>
              </VStack>
            </>
          ) : !linked ? (
            <Card><Text color="secondary" aria-busy="true">{tr("Getting your account ready…")}</Text></Card>
          ) : busy && !msg ? (
            <Card><Text color="secondary" aria-busy="true" role="status">{tr("Joining the space…")}</Text></Card>
          ) : (
            <Card>
              <form noValidate onSubmit={(e) => { e.preventDefault(); void join(); }}>
                <VStack gap={3}>
                  <TextInput
                    label={tr("Your name in this space")}
                    value={name}
                    onChange={(v) => { setName(v.slice(0, 40)); if (msg) setMsg(""); }}
                    autoComplete="given-name"
                    enterKeyHint="go"
                    isRequired
                    width="100%"
                    size="lg"
                    status={msg ? { type: "error", message: msg } : undefined}
                  />
                  <Button type="submit" variant="primary" size="lg" width="100%" label={tr("Join space")} isLoading={busy} isDisabled={!name.trim()} />
                  <Text type="supporting" color="secondary" textWrap="pretty">{tr("Members of a space see its calendar, lists, polls and costs. Your personal space stays private.")}</Text>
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
