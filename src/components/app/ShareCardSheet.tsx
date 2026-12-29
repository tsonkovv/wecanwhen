"use client";
/**
 * The sheet a picture card is shared from (WCW-146, WCW-228, WCW-256): the card as it will look, drawn on
 * this phone; Light or Dark, names or only initials, then the share sheet (or a download on a
 * computer). Nothing is uploaded. A decided poll, a split bill and a plan use it.
 */
import { useEffect, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { Switch } from "@astryxdesign/core/Switch";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { FitSegmented } from "@/components/ui/FitSegmented";
import { glyph } from "@/components/ui/glyph";
import { BottomSheet } from "@/components/ui/Sheet";
import { SheetHead } from "@/components/ui/SheetHead";
import { dismissToasts, useToast } from "@/components/ui/toast";
import { useI18n } from "@/lib/i18n";
import { haptic } from "@/lib/prefs";

export interface CardLook { dark: boolean; initialsOnly: boolean; shape: "post" | "story" }

const appIsDark = () => {
  const root = document.documentElement;
  return root.dataset.theme === "dark" || (root.dataset.theme !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches);
};

export interface ShareCard {
  title: string;
  /** Draws it. Keep the function the same (useCallback) while the card holds the same things. */
  draw: (look: CardLook) => Promise<File>;
  /** What the picture says, for people who can't see it. */
  alt: (initialsOnly: boolean) => string;
  /** The line that goes into the chat with it. */
  text: string;
  /** What is on it and what isn't, under the button. */
  note: string;
  /** Also offers the tall size for stories. */
  hasStory?: boolean;
  /** Nobody's name is on it, so there is nothing to turn into initials. */
  isNameless?: boolean;
}

export function ShareCardSheet({ isOpen, onClose, ...card }: ShareCard & { isOpen: boolean; onClose: () => void }) {
  // The message it was opened from ("Dinner, €25": Share) goes once the sheet is there, not before:
  // a toast on its way out when a sheet opens never finishes leaving.
  useEffect(() => { if (isOpen) dismissToasts(); }, [isOpen]);
  return (
    <BottomSheet isOpen={isOpen} onOpenChange={(open) => { if (!open) { haptic("soft"); onClose(); } }} label={card.title} height="hug" padding={4}>
      {isOpen && <Card {...card} onClose={onClose} />}
    </BottomSheet>
  );
}

function Card({ title, draw, alt, text, note, hasStory, isNameless, onClose }: ShareCard & { onClose: () => void }) {
  const { tr } = useI18n();
  const showToast = useToast();
  const [dark, setDark] = useState(appIsDark);
  const [shape, setShape] = useState<CardLook["shape"]>("post");
  const [initialsOnly, setInitials] = useState(false);
  const [shown, setShown] = useState<{ look: string; draw: ShareCard["draw"]; url: string; file: File; alt: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const look = `${dark}|${initialsOnly}|${shape}`;

  useEffect(() => {
    let gone = false;
    draw({ dark, initialsOnly, shape }).then(
      (file) => { if (!gone) { setFailed(false); setShown({ look, draw, url: URL.createObjectURL(file), file, alt: alt(initialsOnly) }); } },
      () => { if (!gone) setFailed(true); },
    );
    return () => { gone = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `alt` says what `draw` draws, and changes with it
  }, [draw, look]);
  // A picture's address is let go once the next one shows, and when the sheet has gone.
  useEffect(() => () => { if (shown) URL.revokeObjectURL(shown.url); }, [shown]);

  // While the next one is drawn the last one stays, so the sheet keeps its height; it can't be sent then.
  const isReady = shown?.look === look && shown.draw === draw && !failed;
  const share = async () => {
    if (!isReady) return;
    haptic("tap");
    setBusy(true);
    try {
      const { shareOrSave } = await import("@/lib/togetherCard");
      const how = await shareOrSave(shown.file, text);
      if (how === "saved") showToast({ body: tr("Picture saved. Drop it in the group chat.") });
      if (how !== "cancelled") onClose();
    } catch {
      showToast({ body: tr("Couldn’t make the picture on this device.") });
    } finally {
      setBusy(false);
    }
  };
  return (
    <VStack gap={3}>
      <SheetHead title={title} onClose={onClose} />
      <div className="poll-card-preview" aria-busy={!isReady && !failed}>
        {failed ? <Text type="supporting" color="secondary">{tr("Couldn’t make the picture on this device.")}</Text>
          // eslint-disable-next-line @next/next/no-img-element -- a blob drawn on this device, not a remote image
          : shown && <img src={shown.url} alt={shown.alt} />}
      </div>
      <FitSegmented
        label={tr("Card colours")}
        value={dark ? "dark" : "light"}
        onChange={(v) => { haptic("select"); setDark(v === "dark"); }}
        options={[{ value: "light", label: tr("Light") }, { value: "dark", label: tr("Dark") }]}
      />
      {hasStory && (
        <FitSegmented
          label={tr("Card size")}
          value={shape}
          onChange={(v) => { haptic("select"); setShape(v === "story" ? "story" : "post"); }}
          options={[{ value: "post", label: tr("Chat or post") }, { value: "story", label: tr("Story") }]}
        />
      )}
      {!isNameless && <Switch label={tr("Show initials instead of names")} value={initialsOnly} onChange={setInitials} />}
      <Button variant="primary" width="100%" label={tr("Share")} icon={<Icon icon={glyph("share")} />} isLoading={busy} isDisabled={!isReady} onClick={() => void share()} />
      <Text type="supporting" color="secondary">{note}</Text>
    </VStack>
  );
}
