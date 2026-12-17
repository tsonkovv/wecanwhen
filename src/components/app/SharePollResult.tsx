"use client";
/**
 * Share a decided poll as a little card (WCW-146). "Share the result" on a
 * decided poll opens a sheet with the card drawn on this phone: Light or Dark,
 * names or initials only, then the share sheet (or a download on a computer).
 * Nothing is uploaded; the card holds only what everyone in the space already
 * sees on the poll.
 */
import { useEffect, useMemo, useState } from "react";
import { BottomSheet } from "@astryxdesign/core/BottomSheet";
import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Switch } from "@astryxdesign/core/Switch";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { FitSegmented } from "@/components/ui/FitSegmented";
import { glyph } from "@/components/ui/glyph";
import { useToast } from "@/components/ui/toast";
import { pollResult } from "@/lib/domain/pollResult";
import { useI18n } from "@/lib/i18n";
import { pollShareText } from "@/lib/pollCardText";
import { haptic } from "@/lib/prefs";
import { ME, memberAvatar, memberName, spaceById, type Poll, type State } from "@/lib/store";
import type { PollCardInput, PollCardPerson } from "@/lib/pollCard";

const appIsDark = () => {
  const root = document.documentElement;
  return root.dataset.theme === "dark" || (root.dataset.theme !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches);
};

export function SharePollResult({ s, poll, variant = "secondary" }: { s: State; poll: Poll; variant?: "primary" | "secondary" }) {
  const { tr, trc } = useI18n();
  const showToast = useToast();
  const [open, setOpen] = useState(false);
  const [dark, setDark] = useState(false);
  const [initials, setInitials] = useState(false);
  const [preview, setPreview] = useState<{ key: string; url: string; file: File } | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const input = useMemo((): Omit<PollCardInput, "dark" | "initialsOnly"> | null => {
    const result = pollResult(poll);
    if (!result) return null;
    const sp = spaceById(s, poll.spaceId);
    const people: Record<string, PollCardPerson> = {};
    for (const id of new Set(poll.options.flatMap((o) => o.votes))) {
      people[id] = { id, name: id === ME ? s.profile.name || trc("person", "You") : memberName(s, id), avatar: memberAvatar(s, id) };
    }
    return { result, space: sp?.name ?? "", people, me: ME };
  }, [s, poll, trc]);

  const key = `${dark}|${initials}|${tr("Decided")}`;
  useEffect(() => {
    if (!open || !input) return;
    let gone = false;
    (async () => {
      try {
        const { pollCardFile } = await import("@/lib/pollCard");
        const file = await pollCardFile({ ...input, dark, initialsOnly: initials });
        if (gone) return;
        setFailed(false);
        setPreview({ key, url: URL.createObjectURL(file), file });
      } catch {
        if (!gone) setFailed(true);
      }
    })();
    return () => { gone = true; };
  }, [open, input, dark, initials, key]);
  // The previous picture's URL is let go once a new one shows (and when the poll leaves the screen).
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);

  if (!input) return null;
  const ready = preview?.key === key ? preview : null;
  const close = (o: boolean) => { if (!o) haptic("soft"); setOpen(o); };

  return (
    <>
      <Button
        variant={variant}
        label={tr("Share the result")}
        icon={<Icon icon={glyph("share")} />}
        onClick={() => { haptic("tap"); setDark(appIsDark()); setOpen(true); }}
      />
      <BottomSheet isOpen={open} onOpenChange={close} label={tr("Share the result")} height="hug" padding={4}>
        <VStack gap={3}>
          <HStack gap={2} vAlign="center" hAlign="between">
            <Heading level={2}>{tr("Share the result")}</Heading>
            <IconButton size="lg" label={tr("Close")} variant="ghost" icon={<Icon icon={glyph("x")} />} onClick={() => close(false)} />
          </HStack>
          <div className="poll-card-preview" aria-busy={!ready}>
            {ready ? (
              // eslint-disable-next-line @next/next/no-img-element -- a blob drawn on this device, not a remote image
              <img src={ready.url} alt={tr("Card: {question} {winner}", { question: input.result.question, winner: input.result.winner.label })} />
            ) : failed ? (
              <Text type="supporting" color="secondary">{tr("Couldn’t make the picture on this device.")}</Text>
            ) : null}
          </div>
          <FitSegmented
            label={tr("Card colours")}
            value={dark ? "dark" : "light"}
            onChange={(v) => { haptic("select"); setDark(v === "dark"); }}
            options={[{ value: "light", label: tr("Light") }, { value: "dark", label: tr("Dark") }]}
          />
          <Switch label={tr("Show initials instead of names")} value={initials} onChange={(on) => setInitials(on)} />
          <Button
            variant="primary"
            width="100%"
            label={tr("Share")}
            icon={<Icon icon={glyph("share")} />}
            isLoading={busy}
            isDisabled={!ready}
            onClick={async () => {
              if (!ready) return;
              haptic("tap");
              setBusy(true);
              try {
                const { shareOrSave } = await import("@/lib/togetherCard");
                const how = await shareOrSave(ready.file, pollShareText(input.result.question, input.result.winner.label));
                if (how === "saved") showToast({ body: tr("Picture saved. Drop it in the group chat.") });
                if (how !== "cancelled") close(false);
              } catch {
                showToast({ body: tr("Couldn’t make the picture on this device.") });
              } finally {
                setBusy(false);
              }
            }}
          />
          <Text type="supporting" color="secondary">{tr("Made on this phone. Only what the poll shows: the question, the answers and who voted.")}</Text>
        </VStack>
      </BottomSheet>
    </>
  );
}
