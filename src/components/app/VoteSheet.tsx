"use client";
/**
 * "Invite to vote" on an open poll (WCW-153), from the poll itself or right after it was added (WCW-259): a sheet with the poll
 * drawn as a card and its vote link: Share sends both into the group chat, Copy
 * link copies only the link. Whoever opens the link votes in the browser by typing
 * their name, with no app and no account (/vote). Anyone in the group can share the
 * same link again, or turn it off. Without an account the card still goes, with
 * no link, and the sheet says signing in adds one.
 */
import { useEffect, useState } from "react";
import { BottomSheet } from "@astryxdesign/core/BottomSheet";
import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { FitSegmented } from "@/components/ui/FitSegmented";
import { glyph } from "@/components/ui/glyph";
import { useToast } from "@/components/ui/toast";
import { cloud } from "@/lib/cloud/client";
import { isUuid } from "@/lib/cloud/mapping";
import { voteLink } from "@/lib/guestPoll";
import { activeLang, langPath, useI18n } from "@/lib/i18n";
import { pressable } from "@/lib/press";
import { haptic } from "@/lib/prefs";
import { spaceById, useAppState, type Poll, type State } from "@/lib/store";
import { syncNow } from "@/lib/cloud/sync";
import type { CardSheetProps } from "./ShareCards";

const appIsDark = () => {
  const root = document.documentElement;
  return root.dataset.theme === "dark" || (root.dataset.theme !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches);
};

type Link = { state: "loading" } | { state: "ready"; url: string } | { state: "none"; why: "signed-out" | "not-saved" | "failed" };

async function fetchLink(pollId: string, isFresh = true): Promise<string> {
  const c = await cloud();
  if (!c) throw new Error("no cloud");
  const { data, error } = await c.rpc("poll_link", { p_poll: pollId });
  // Added a moment ago: it goes up first, then it has a link.
  if (error && isFresh && /not found/i.test(error.message)) {
    await syncNow();
    return fetchLink(pollId, false);
  }
  if (error || typeof data !== "string") throw new Error(error?.message ?? "no link");
  return voteLink(window.location.origin, data, langPath(activeLang()));
}

export function VoteSheet({ of, isOpen: open, onClose }: CardSheetProps<{ pollId: string }>) {
  const s = useAppState()!;
  // Decided or deleted meanwhile: the card stays as it was until it is put away.
  const now = s.polls.find((p) => p.id === of.pollId);
  const [poll] = useState(now);
  return poll ? <Vote s={s} poll={now ?? poll} open={open} onClose={onClose} /> : null;
}

function Vote({ s, poll, open, onClose }: { s: State; poll: Poll; open: boolean; onClose: () => void }) {
  const { tr } = useI18n();
  const showToast = useToast();
  const [dark, setDark] = useState(appIsDark);
  const [link, setLink] = useState<Link>({ state: "loading" });
  const [picture, setPicture] = useState<{ key: string; url: string; file: File } | null>(null);
  const [busy, setBusy] = useState(false);
  const space = spaceById(s, poll.spaceId);
  const online = !!s.cloud?.userId && isUuid(poll.spaceId) && isUuid(poll.id);
  const key = `${dark}|${poll.question}|${poll.options.map((o) => o.label).join("|")}`;

  useEffect(() => {
    if (!open || !online) return;
    let gone = false;
    fetchLink(poll.id)
      .then((url) => { if (!gone) setLink({ state: "ready", url }); })
      .catch((e: Error) => { if (!gone) setLink({ state: "none", why: /not found/i.test(e.message) ? "not-saved" : "failed" }); });
    return () => { gone = true; };
  }, [open, online, poll.id]);

  useEffect(() => {
    if (!open) return;
    let gone = false;
    (async () => {
      try {
        const { askCardFile } = await import("@/lib/pollCard");
        const file = await askCardFile({ question: poll.question, options: poll.options.map((o) => o.label), space: space?.name ?? "", dark });
        if (!gone) setPicture({ key, url: URL.createObjectURL(file), file });
      } catch {}
    })();
    return () => { gone = true; };
  }, [open, dark, key, poll.question, poll.options, space?.name]);
  useEffect(() => () => { if (picture) URL.revokeObjectURL(picture.url); }, [picture]);

  if (!space || space.kind === "personal") return null;
  const ready = picture?.key === key ? picture : null;
  const shown: Link = online ? link : { state: "none", why: "signed-out" };
  const url = shown.state === "ready" ? shown.url : "";
  const close = (o: boolean) => { if (o) return; haptic("soft"); onClose(); };
  const message = url ? tr("Vote on “{question}”: {link}", { question: poll.question, link: url }) : poll.question;

  const copy = async () => {
    if (!url) return;
    haptic("tap");
    try {
      await navigator.clipboard.writeText(url);
      showToast({ body: tr("Link copied. Paste it into your chat.") });
    } catch {
      showToast({ body: tr("Couldn’t copy. Press and hold the link to copy it.") });
    }
  };

  const turnOff = async () => {
    const c = await cloud();
    if (!c || !url) return;
    haptic("tap");
    const { error } = await c.from("poll_links").update({ revoked_at: new Date().toISOString() }).eq("poll_id", poll.id).is("revoked_at", null);
    if (error) { showToast({ body: tr("Couldn’t turn the link off. Try again.") }); return; }
    showToast({ body: tr("Link turned off. Votes already in stay.") });
    close(false);
  };

  return (
    <BottomSheet isOpen={open} onOpenChange={close} label={tr("Invite to vote")} height="hug" padding={4}>
      <VStack gap={3}>
        <HStack gap={2} vAlign="center" hAlign="between">
          <Heading level={2}>{tr("Invite to vote")}</Heading>
          <IconButton size="lg" label={tr("Close")} variant="ghost" icon={<Icon icon={glyph("x")} />} onClick={() => close(false)} />
        </HStack>
        <div className="poll-card-preview" aria-busy={!ready}>
          {ready && (
            // eslint-disable-next-line @next/next/no-img-element -- a blob drawn on this device, not a remote image
            <img src={ready.url} alt={tr("Card: {question}", { question: poll.question })} />
          )}
        </div>
        <FitSegmented
          label={tr("Card colours")}
          value={dark ? "dark" : "light"}
          onChange={(v) => { haptic("select"); setDark(v === "dark"); }}
          options={[{ value: "light", label: tr("Light") }, { value: "dark", label: tr("Dark") }]}
        />
        {url ? (
          <button type="button" className="vote-link" {...pressable} onClick={copy} aria-label={tr("Copy link")}>
            <span className="vote-link-url">{url.replace(/^https?:\/\//, "")}</span>
            <Icon icon={glyph("link")} size="sm" />
          </button>
        ) : shown.state === "none" ? (
          <Text type="supporting" color="secondary" role="status">
            {shown.why === "signed-out"
              ? tr("Sign in to add a vote link: then anyone can vote by name, without the app.")
              : shown.why === "not-saved"
                ? tr("The poll is still saving. Close this and try again in a moment.")
                : tr("Couldn’t get the link. Check your connection and try again.")}
          </Text>
        ) : null}
        <Button
          variant="primary"
          width="100%"
          label={tr("Share")}
          icon={<Icon icon={glyph("share")} />}
          isLoading={busy || shown.state === "loading"}
          isDisabled={!ready}
          onClick={async () => {
            if (!ready) return;
            haptic("tap");
            setBusy(true);
            try {
              const { shareOrSave } = await import("@/lib/togetherCard");
              const how = await shareOrSave(ready.file, message);
              if (how === "saved") {
                // A computer saves the picture; the link goes on the clipboard to paste beside it.
                if (url) { try { await navigator.clipboard.writeText(message); } catch {} }
                showToast({ body: url ? tr("Picture saved and link copied. Drop both in the group chat.") : tr("Picture saved. Drop it in the group chat.") });
              }
              if (how !== "cancelled") close(false);
            } catch {
              showToast({ body: tr("Couldn’t make the picture on this device.") });
            } finally {
              setBusy(false);
            }
          }}
        />
        {url && <Button variant="secondary" width="100%" label={tr("Copy link")} icon={<Icon icon={glyph("link")} />} onClick={copy} />}
        <Text type="supporting" color="secondary">
          {url
            ? tr("Anyone with the link can vote by typing their name. No app, no account. Their votes show here.")
            : tr("Made on this phone. Only the question and the answers.")}
        </Text>
        {url && <Button variant="ghost" label={tr("Turn off this link")} onClick={turnOff} />}
      </VStack>
    </BottomSheet>
  );
}
