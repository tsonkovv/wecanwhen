"use client";
/* eslint-disable @next/next/no-img-element -- signed, short-lived Storage URLs; next/image needs a server to optimise */
/**
 * Photo of the day (WCW-064, WCW-D69). Group chats fill up with pet photos; this
 * gives them one calm place per shared space: one photo each per day, a heart,
 * no comments, no notifications. Earlier days stay for 30 days, then go.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { AlertDialog } from "@/components/ui/AlertDialog";
import { AspectRatio } from "@astryxdesign/core/AspectRatio";
import { BottomSheet, LEAVING_MS } from "@/components/ui/Sheet";
import { FormSheet } from "@/components/ui/FormSheet";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Carousel } from "@astryxdesign/core/Carousel";
import { FieldStatus } from "@astryxdesign/core/FieldStatus";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Lightbox } from "@astryxdesign/core/Lightbox";
import { MoreMenu } from "@astryxdesign/core/MoreMenu";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { useSnapPaging } from "@astryxdesign/core/SnapPaging";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Thumbnail } from "@astryxdesign/core/Thumbnail";
import { ToggleButton } from "@astryxdesign/core/ToggleButton";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { SectionHeader } from "@/components/ui/kit";
import { useToast } from "@/components/ui/toast";
import { fmtDateLong, fmtTime, todayISO } from "@/lib/dates";
import { CAPTION_MAX, hasPosted, memoryRoll, photosOn, REPORT_REASONS, weekAgo, type DayPhoto, type ReportReason } from "@/lib/domain/dayPhotos";
import { cloudEnabled } from "@/lib/cloud/client";
import {
  myMemberId, photoSpaces, postPhoto, refreshPhotos, removePhoto, reportPhoto, saveName, toggleHeartOn, useDayPhotos,
} from "@/lib/cloud/dayPhotos";
import { genie, grow } from "@/lib/genie";
import { pressable } from "@/lib/press";
import { haptic, prefersReducedMotion } from "@/lib/prefs";
import { withMark } from "@/components/ui/MomentMark";
import { DoneButton, holdDone } from "@/components/ui/DoneButton";
import { ME, memberName, spaceById, type State } from "@/lib/store";
import { tr, trc, trn, useI18n } from "@/lib/i18n";
import "./day-photos.css";
import { spaceLabel } from "@/lib/spaceName";

const errText = (e: unknown) => (e instanceof Error && e.message ? e.message : tr("Something went wrong. Try again in a moment."));
const heartsText = (n: number) => trn(n, "{n} heart", "{n} hearts");

/** Who hearted a photo, in the active language. Gender-neutral: "Likes it: Ana, Ben". */
function lovesText(hearted: boolean, others: string[]): string {
  if (!hearted && !others.length) return "";
  if (hearted && !others.length) return tr("You love it");
  if (!hearted && others.length === 1) return tr("{name} loves it", { name: others[0] });
  const names = [...(hearted ? [trc("person", "You")] : []), ...others];
  const list = names.length === 2 ? tr("{a} and {b}", { a: names[0], b: names[1] })
    : names.length === 3 ? tr("{a}, {b} and {c}", { a: names[0], b: names[1], c: names[2] })
    : tr("{a}, {b} and {others}", { a: names[0], b: names[1], others: trn(names.length - 2, "{n} other", "{n} others") });
  return tr("{names} love it", { names: list });
}

/** The open viewer, its photo, and the small one on the screen that the photo belongs to (WCW-255). */
function opened() {
  const viewer = document.querySelector<HTMLDialogElement>("dialog.astryx-lightbox[open]");
  const photo = viewer?.querySelector<HTMLImageElement>("[data-current] img");
  // Opened from Earlier, it belongs to the small one in that sheet, not to the same photo on the page under it.
  const sheet = [...document.querySelectorAll("dialog[open]")].filter((d) => d !== viewer).at(-1) ?? null;
  const room = sheet?.getBoundingClientRect() ?? { top: 0, bottom: window.innerHeight };
  const print = photo && [...document.images].filter((i) => i.src === photo.src && i.closest("dialog[open]") === sheet).find((i) => {
    const r = i.getBoundingClientRect();
    return r.width && r.bottom > Math.max(0, room.top) && r.top < Math.min(window.innerHeight, room.bottom);
  });
  return { viewer, photo, print };
}

/** It comes out of its print, and what is around it fades in. */
function outOfPrint() {
  const { viewer, photo, print } = opened();
  if (!viewer || !print || prefersReducedMotion()) return;
  grow(photo, print);
  const fade = { duration: 200, easing: "ease-out", id: "come" };
  viewer.animate([{ opacity: 0 }, {}], { ...fade, pseudoElement: "::backdrop" });
  const words = viewer.querySelector("[data-current] [data-lightbox-caption]")?.parentElement;
  for (const e of [...viewer.querySelectorAll("[data-lightbox-chrome]"), words]) e?.animate([{ opacity: 0 }, {}], fade);
}

/** And goes back into it. */
function backToPrint() {
  const { viewer, photo, print } = opened();
  const around = viewer?.querySelector("[data-lightbox-chrome]");
  // Pulled away with a finger: it has left already, and its controls with it. (Closed at once, they are only on their way in.)
  if (!viewer || (around && Number(getComputedStyle(around).opacity) < 0.5 && !around.getAnimations().some((a) => a.id === "come"))) return;
  genie(photo, print, getComputedStyle(viewer, "::backdrop").backgroundColor);
}

export function DayPhotos({ s }: { s: State }) {
  useI18n();
  const all = photoSpaces(s);
  const spaces = s.activeSpaceId ? all.filter((x) => x.id === s.activeSpaceId) : all;
  const sharedInScope = s.spaces.filter((x) => x.kind !== "personal" && (!s.activeSpaceId || x.id === s.activeSpaceId));
  const key = spaces.map((x) => x.id).join(",");
  const st = useDayPhotos();
  const [now, setNow] = useState(() => Date.now());
  const today = todayISO();
  const fileRef = useRef<HTMLInputElement>(null);
  const paging = useSnapPaging({ pages: "item" });
  const toast = useToast();
  const [draft, setDraft] = useState<{ file: File; url: string } | null>(null);
  /** Photos in the open viewer (today's strip or one earlier day) and which one shows. */
  const [viewer, setViewer] = useState<{ ids: string[]; index: number } | null>(null);
  const isOpen = !!viewer;
  useEffect(() => { if (isOpen) try { outOfPrint(); } catch { /* a browser that can't animate a part of it: the photo is simply there */ } }, [isOpen]);
  const [rollOpen, setRollOpen] = useState(false);
  const [reporting, setReporting] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);

  useEffect(() => {
    if (!key) return;
    void refreshPhotos(key.split(","));
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, [key]);

  const inScope = useMemo(() => st.photos.filter((p) => spaces.some((x) => x.id === p.spaceId)), [st.photos, key]); // eslint-disable-line react-hooks/exhaustive-deps
  const todays = photosOn(inScope, today, now);
  const roll = memoryRoll(inScope, today, now);
  const lastWeek = weekAgo(inScope, today, now);
  const openFor = spaces.filter((sp) => !hasPosted(inScope, sp.id, myMemberId(s, sp.id) ?? "", today));
  const byId = (id: string | null) => inScope.find((p) => p.id === id) ?? null;

  if (!cloudEnabled || !sharedInScope.length) return null;

  if (!spaces.length) {
    return (
      <VStack gap={3} as="section" aria-labelledby="photo-h">
        <SectionHeader id="photo-h" title={tr("Photo of the day")} />
        <Card variant="muted" padding={4}>
          <HStack gap={3} vAlign="center">
            <div className="dp-print dp-print-ghost" aria-hidden><span className="dp-ghost-in"><Icon icon={glyph("camera")} /></span></div>
            <VStack gap={1}>
              <Text weight="semibold">{tr("One photo a day, from each of you")}</Text>
              <Text color="secondary">{sharedInScope.length === 1
                ? tr("The cat on the windowsill goes here instead of the group chat. Sign in to share with {space}.", { space: spaceLabel(sharedInScope[0]) })
                : tr("The cat on the windowsill goes here instead of the group chat. Sign in to share with your spaces.")}</Text>
              <HStack><Button variant="secondary" label={tr("Sign in")} href="/app/you" /></HStack>
            </VStack>
          </HStack>
        </Card>
      </VStack>
    );
  }

  const name = (p: DayPhoto) => (p.mine ? trc("person", "You") : memberName(s, p.memberId));
  const open = (list: DayPhoto[], id: string) => setViewer({ ids: list.map((p) => p.id), index: Math.max(0, list.findIndex((p) => p.id === id)) });
  const viewList = (viewer?.ids ?? []).map(byId).filter((p): p is DayPhoto => !!p);
  const reported = byId(reporting);
  const removal = byId(removing);

  const save = async (p: DayPhoto) => {
    const url = st.urls[p.id];
    if (!url) return;
    try {
      const blob = await (await fetch(url)).blob();
      const file = new File([blob], saveName(p), { type: "image/jpeg" });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
      else {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = saveName(p);
        a.click();
        URL.revokeObjectURL(a.href);
      }
    } catch (e) {
      if ((e as Error)?.name !== "AbortError") toast({ body: tr("Couldn’t save the photo on this device.") });
    }
  };

  return (
    <VStack gap={3} as="section" aria-labelledby="photo-h">
      <SectionHeader
        id="photo-h"
        title={tr("Photo of the day")}
        action={roll.length ? <Button variant="ghost" label={tr("Earlier")} onClick={() => setRollOpen(true)} /> : undefined}
      />
      {todays.length === 0 && openFor.length === 0 ? (
        <Text color="secondary">{tr("Nothing here yet today.")}</Text>
      ) : todays.length === 0 ? (
        // Nobody has posted yet: one compact row, not a tall empty frame (WCW-092).
        // Wraps: when the button won't fit beside the text (narrow phones, long
        // translations) it drops under it instead of being clipped by the card.
        <Card variant="muted" padding={3}>
          <HStack gap={3} vAlign="center" wrap="wrap" className="dp-empty">
            <div className="dp-print dp-print-ghost" aria-hidden><span className="dp-ghost-in"><Icon icon={glyph("camera")} /></span></div>
            <VStack gap={0.5} className="grow dp-empty-text">
              <Text weight="semibold">{tr("Today’s photo")}</Text>
              <Text color="secondary">{tr("One each, nothing more")}</Text>
            </VStack>
            <span className="no-shrink dp-empty-add"><Button variant="secondary" label={tr("Add yours")} icon={<Icon icon={glyph("camera")} />} onClick={() => fileRef.current?.click()} /></span>
          </HStack>
        </Card>
      ) : (
        <Carousel label={tr("Today’s photos")} hasSnap={paging} hasEdgeFade padding={0.5} className="dp-strip">
          {openFor.length > 0 && (
            <button type="button" className="dp-print dp-print-add" {...pressable} onClick={() => fileRef.current?.click()}>
              <span className="dp-add-in">
                <Icon icon={glyph("camera")} />
                <span>{tr("Add yours")}</span>
              </span>
            </button>
          )}
          {todays.map((p, i) => (
            <Print
              key={p.id}
              s={s}
              p={p}
              i={i}
              url={st.urls[p.id]}
              who={name(p)}
              onOpen={() => open(todays, p.id)}
              onSave={() => void save(p)}
              onRemove={() => setRemoving(p.id)}
              onReport={() => setReporting(p.id)}
            />
          ))}
        </Carousel>
      )}
      {lastWeek && (
        // WCW-161: once a week, on the same weekday, the photos from a week ago come back.
        <Card variant="muted" padding={3} data-testid="dp-week-ago">
          <VStack gap={2}>
            <VStack gap={0.5}>
              <Text weight="semibold">{tr("This day last week")}</Text>
              <Text type="supporting" color="secondary">{fmtDateLong(lastWeek.day)}</Text>
            </VStack>
            <div className="dp-grid">
              {lastWeek.photos.map((p) => (
                <Thumbnail key={p.id} src={st.urls[p.id]} alt={`${name(p)}, ${fmtDateLong(p.day)}`} label={name(p)} isLoading={!st.urls[p.id]} onClick={() => open(lastWeek.photos, p.id)} />
              ))}
            </div>
          </VStack>
        </Card>
      )}
      {st.error && <Text type="supporting" color="secondary" role="status">{st.error}</Text>}

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        data-testid="day-photo-file"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) setDraft({ file: f, url: URL.createObjectURL(f) });
        }}
      />

      {draft && (
        <ShareSheet
          key={draft.url}
          s={s}
          draft={draft}
          spaceIds={openFor.map((x) => x.id)}
          onClosed={() => { URL.revokeObjectURL(draft.url); setDraft((d) => (d === draft ? null : d)); }}
        />
      )}

      <Lightbox
        isOpen={!!viewer && viewList.length > 0}
        onOpenChange={(o) => { if (o) return; try { backToPrint(); } catch { /* it closes without the way back */ } setViewer(null); }}
        hasZoom
        media={viewList.map((p) => ({
          src: st.urls[p.id] ?? "",
          alt: p.caption ? `${name(p)}: ${p.caption}` : tr("Photo from {name}", { name: name(p) }),
          caption: `${name(p)} · ${spaceById(s, p.spaceId)?.name ?? ""} · ${p.day === today ? fmtTime(p.createdAt) : fmtDateLong(p.day)}${p.caption ? ` · ${p.caption}` : ""}${p.hearts.length ? ` · ${heartsText(p.hearts.length)}` : ""}`,
        }))}
        index={Math.min(viewer?.index ?? 0, Math.max(0, viewList.length - 1))}
        onIndexChange={(index) => setViewer((v) => (v ? { ...v, index } : v))}
      />

      <BottomSheet isOpen={rollOpen} onOpenChange={setRollOpen} label={tr("Earlier photos")} height="capped" padding={4}>
        <VStack gap={5}>
          <VStack gap={1}>
            <Heading level={2}>{tr("Earlier")}</Heading>
            <Text color="secondary">{tr("Photos stay for 30 days, then they’re deleted. Save the ones you love to your phone.")}</Text>
          </VStack>
          {roll.map((d) => (
            <VStack gap={2} key={d.day}>
              <Text weight="semibold">{fmtDateLong(d.day)}</Text>
              <div className="dp-grid">
                {d.photos.map((p) => (
                  <Thumbnail key={p.id} src={st.urls[p.id]} alt={`${name(p)}, ${fmtDateLong(p.day)}`} label={name(p)} isLoading={!st.urls[p.id]} onClick={() => open(d.photos, p.id)} />
                ))}
              </div>
            </VStack>
          ))}
        </VStack>
      </BottomSheet>

      <BottomSheet isOpen={!!reported} onOpenChange={(o) => !o && setReporting(null)} label={tr("Report photo")} height="hug" padding={4}>
        {reported && (
          <VStack gap={3}>
            <Heading level={2}>{tr("What’s wrong with it?")}</Heading>
            <Text color="secondary">{tr("It’s hidden for you straight away. If two people report it, it’s hidden for everyone until we look at it.")}</Text>
            <VStack gap={2}>
              {REPORT_REASONS.map((r) => (
                <Button key={r.id} variant="secondary" width="100%" label={tr(r.label)} onClick={async () => {
                  try { await reportPhoto(reported, r.id as ReportReason); toast({ body: tr("Thanks. It’s hidden for you.") }); setReporting(null); }
                  catch (e) { toast({ body: errText(e) }); }
                }} />
              ))}
            </VStack>
          </VStack>
        )}
      </BottomSheet>

      <AlertDialog
        isOpen={!!removal}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={removal?.mine ? tr("Delete your photo?") : tr("Remove {name}’s photo?", { name: removal ? memberName(s, removal.memberId) : "" })}
        description={removal?.mine ? tr("It’s deleted for everyone. You can share another one today.") : tr("It’s deleted for everyone in {space}.", { space: (removal && spaceById(s, removal.spaceId)?.name) || tr("the space") })}
        actionLabel={removal?.mine ? tr("Delete photo") : tr("Remove photo")}
        actionVariant="destructive"
        onAction={async () => {
          const p = removal;
          setRemoving(null);
          if (!p) return;
          try { await removePhoto(p); toast({ body: p.mine ? tr("Photo deleted.") : tr("Photo removed.") }); } catch (e) { toast({ body: errText(e) }); }
        }}
      />
    </VStack>
  );
}

/** One print in the strip: the photo, who shared it, a one-tap heart and a small menu. */
function Print({ s, p, i, url, who, onOpen, onSave, onRemove, onReport }: {
  s: State; p: DayPhoto; i: number; url?: string; who: string;
  onOpen: () => void; onSave: () => void; onRemove: () => void; onReport: () => void;
}) {
  const toast = useToast();
  const me = myMemberId(s, p.spaceId);
  const hearted = !!me && p.hearts.includes(me);
  const canRemove = p.mine || spaceById(s, p.spaceId)?.owner === ME;
  const others = p.hearts.filter((id) => id !== me).map((id) => memberName(s, id));
  const loves = lovesText(hearted, others);
  return (
    <figure className="dp-print" style={{ "--dp-tilt": `${[-1.2, 0.9, -0.5, 1.3][i % 4]}deg` } as CSSProperties}>
      <button type="button" className="dp-photo" {...pressable} data-press="own" onClick={onOpen}
        aria-label={`${who}${p.caption ? `: ${p.caption}` : ""}${p.hearts.length ? `, ${heartsText(p.hearts.length)}` : ""}`}>
        <AspectRatio ratio={4 / 5} fit="cover">
          {url ? <img src={url} alt="" loading="lazy" decoding="async" /> : <span className="dp-blank" />}
        </AspectRatio>
      </button>
      <figcaption className="dp-cap">
        <Text weight="semibold" maxLines={1}>{who}</Text>
        {p.caption ? <Text type="supporting" color="secondary" maxLines={2}>{p.caption}</Text>
          : loves ? <Text type="supporting" color="secondary" maxLines={1}>{loves}</Text> : null}
        <HStack gap={0.5} vAlign="center" justify="between" className="dp-actions">
          <HStack gap={0.5} vAlign="center">
          {p.mine ? (
            p.hearts.length > 0 && <span className="dp-count" aria-label={heartsText(p.hearts.length)}><Icon icon={glyph("heart")} size="sm" />{p.hearts.length}</span>
          ) : (
            <ToggleButton
              className="dp-heart"
              label={hearted ? tr("Take back your heart for {name}’s photo", { name: who }) : tr("Heart {name}’s photo", { name: who })}
              isPressed={hearted}
              icon={<Icon icon={glyph("heart")} />}
              size="sm"
              isIconOnly
              onPressedChange={async () => {
                haptic("tap");
                try { await toggleHeartOn(s, p); } catch (e) { toast({ body: errText(e) }); }
              }}
            />
          )}
          {!p.mine && p.hearts.length > 0 && <span className="dp-count dp-count-tight" aria-hidden>{p.hearts.length}</span>}
          </HStack>
          <MoreMenu
            label={p.mine ? tr("More for your photo") : tr("More for {name}’s photo", { name: who })}
            size="sm"
            variant="ghost"
            items={[
              { id: "save", label: tr("Save to phone"), icon: <Icon icon={glyph("download")} />, onClick: onSave },
              ...(canRemove ? [{ id: "remove", label: p.mine ? tr("Delete") : tr("Remove"), icon: <Icon icon={glyph("trash")} />, variant: "destructive" as const, onClick: onRemove }] : []),
              ...(!p.mine ? [{ id: "report", label: tr("Report…"), icon: <Icon icon={glyph("flag")} />, onClick: onReport }] : []),
            ]}
          />
        </HStack>
      </figcaption>
    </figure>
  );
}

function ShareSheet({ s, draft, spaceIds: open, onClosed }: { s: State; draft: { file: File; url: string }; spaceIds: string[]; onClosed: () => void }) {
  // The spaces open for a photo as this sheet came up: sharing closes one, and the sheet is still leaving then.
  const [spaceIds] = useState(open);
  const [spaceId, setSpaceId] = useState(spaceIds[0] ?? "");
  const [caption, setCaption] = useState("");
  // Slides away first, and only then lets go of the photo (it used to vanish in one frame).
  const [isOpen, setIsOpen] = useState(true);
  const onClose = () => { setIsOpen(false); setTimeout(onClosed, LEAVING_MS); };
  const [busy, setBusy] = useState(false);
  const [shared, setShared] = useState(false);
  const [err, setErr] = useState("");
  const toast = useToast();
  const sp = spaceById(s, spaceId);
  return (
    <FormSheet isOpen={isOpen} onOpenChange={(o) => !o && !busy && onClose()} label={tr("Share today’s photo")} height="hug" padding={4}>
      <VStack gap={4}>
        <Heading level={2}>{tr("Today’s photo")}</Heading>
        <div className="dp-preview"><img src={draft.url} alt={tr("Your photo")} /></div>
        {spaceIds.length > 1 && (
          <SegmentedControl label={tr("Share with")} value={spaceId} onChange={setSpaceId} layout="fill">
            {spaceIds.map((id) => <SegmentedControlItem key={id} value={id} label={spaceById(s, id)?.name ?? ""} />)}
          </SegmentedControl>
        )}
        <TextInput label={tr("A few words")} isOptional value={caption} onChange={(v) => setCaption(v.slice(0, CAPTION_MAX))} placeholder={tr("Morning, from the windowsill")} />
        <Text type="supporting" color="secondary">
          {tr("Everyone in {space} sees it for 30 days. Location and camera details are removed on your phone before it’s sent.", { space: sp ? spaceLabel(sp) : tr("this space") })}
        </Text>
        {err && <FieldStatus type="error" variant="detached" message={err} />}
        <DoneButton
          variant="primary"
          size="lg"
          width="100%"
          label={sp ? tr("Share with {space}", { space: spaceLabel(sp) }) : tr("Share")}
          isDone={shared}
          doneLabel={tr("Shared")}
          isLoading={busy}
          isDisabled={!spaceId}
          onClick={async () => {
            setBusy(true);
            setErr("");
            try {
              await postPhoto(s, spaceId, draft.file, caption);
              // The button says it's done (T-060), then the print develops in the toast (WCW-100).
              setShared(true);
              await holdDone();
              toast({ body: withMark("photo", tr("Shared with {space}.", { space: sp ? spaceLabel(sp) : tr("your space") })) });
              onClose();
            } catch (e) {
              setErr(errText(e));
            } finally {
              setBusy(false);
            }
          }}
        />
      </VStack>
    </FormSheet>
  );
}

export default DayPhotos;
