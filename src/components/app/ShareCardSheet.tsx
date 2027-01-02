"use client";
/**
 * The sheet a picture card is shared from (WCW-146, WCW-228, WCW-256): the card as it will look, drawn on
 * this phone; Light or Dark, names or only initials, then the share sheet (or a download on a
 * computer). Nothing is uploaded. A decided poll, a split bill, a plan and a week use it.
 */
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { Switch } from "@astryxdesign/core/Switch";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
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
  /** Under the title: whose it is. */
  about?: string;
  /** Between the title and the picture: which one it is of. */
  top?: ReactNode;
  /** The link beside it in the chat. With one, Share stands right under the picture, and the picture and the link can be taken one by one. */
  link?: string;
  /** What its button says, where "the link" could be taken for one to the picture or into the space. */
  linkLabel?: string;
  /** What can be on it, first among the looks. */
  options?: ReactNode;
  /** There is nothing to draw: this stands in its place, with no Share. */
  empty?: ReactNode;
  /** It left this phone. */
  onSent?: () => void;
}

const copied = async (text: string) => {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
};
/** A browser that can't hand a picture to another app keeps it instead, and says so on the button. */
const canHandOver = () => !!navigator.canShare?.({ files: [new File([""], "a.png", { type: "image/png" })] });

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

function Card({ title, draw, alt, text, note, hasStory, isNameless, about, top, link, linkLabel, options, empty, onSent, onClose }: ShareCard & { onClose: () => void }) {
  const { tr } = useI18n();
  const showToast = useToast();
  const [dark, setDark] = useState(appIsDark);
  const [shape, setShape] = useState<CardLook["shape"]>("post");
  const [initialsOnly, setInitials] = useState(false);
  const [shown, setShown] = useState<{ look: string; draw: ShareCard["draw"]; url: string; file: File; alt: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [canShare] = useState(canHandOver);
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
  const send = async (isKept = false) => {
    if (!isReady) return;
    haptic("tap");
    setBusy(true);
    try {
      // A computer keeps the picture; the link goes on the clipboard, to paste beside it.
      const isCopied = !!link && !canShare && (await copied(text));
      const { savePicture, shareOrSave } = await import("@/lib/togetherCard");
      const how = isKept ? await savePicture(shown.file) : await shareOrSave(shown.file, text);
      if (how === "saved") showToast({ body: isCopied ? tr("Picture saved and link copied. Drop both in the group chat.") : tr("Picture saved. Drop it in the group chat.") });
      if (how !== "cancelled") { onSent?.(); onClose(); }
    } catch {
      showToast({ body: tr("Couldn’t make the picture on this device.") });
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    haptic("tap");
    showToast({ body: (await copied(link!)) ? tr("Link copied") : link! });
  };

  const shareButton = (
    <Button
      variant="primary"
      width="100%"
      label={link && !canShare ? tr("Save the picture") : tr("Share")}
      icon={<Icon icon={glyph(link && !canShare ? "download" : "share")} />}
      isLoading={busy}
      isDisabled={!isReady}
      onClick={() => void send()}
    />
  );
  const head = <SheetHead title={title} onClose={onClose}>{about && <Text color="secondary">{about}</Text>}</SheetHead>;
  if (empty) return <VStack gap={3}>{head}{top}{empty}</VStack>;
  return (
    <VStack gap={3}>
      {head}
      {top}
      <div className="poll-card-preview" aria-busy={!isReady && !failed}>
        {failed ? <Text type="supporting" color="secondary">{tr("Couldn’t make the picture on this device.")}</Text>
          // eslint-disable-next-line @next/next/no-img-element -- a blob drawn on this device, not a remote image
          : shown && <img src={shown.url} alt={shown.alt} />}
      </div>
      {link && (
        <>
          {shareButton}
          <HStack gap={2} wrap="wrap">
            {canShare && <Button variant="secondary" label={tr("Save the picture")} icon={<Icon icon={glyph("download")} />} isDisabled={!isReady || busy} onClick={() => void send(true)} />}
            <Button variant="secondary" className="wrap-label" label={linkLabel ?? tr("Copy link")} icon={<Icon icon={glyph("link")} />} onClick={() => void copy()} />
          </HStack>
        </>
      )}
      {options}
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
      {!link && shareButton}
      <Text type="supporting" color="secondary">{note}</Text>
    </VStack>
  );
}
