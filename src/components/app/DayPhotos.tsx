"use client";
/* eslint-disable @next/next/no-img-element -- signed, short-lived Storage URLs; next/image needs a server to optimise */
/**
 * Photo of the day (WCW-061, WCW-D69). Group chats fill up with pet photos; this
 * gives them one calm place per shared space: one photo each per day, a heart,
 * no comments, no notifications. Earlier days stay for 30 days, then go.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { BottomSheet } from "@astryxdesign/core/BottomSheet";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { FieldStatus } from "@astryxdesign/core/FieldStatus";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { ToggleButton } from "@astryxdesign/core/ToggleButton";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { SectionHeader } from "@/components/ui/kit";
import { useToast } from "@/components/ui/toast";
import { fmtDateLong, fmtTime, todayISO } from "@/lib/dates";
import { CAPTION_MAX, daysLeft, hasPosted, heartLine, memoryRoll, photosOn, REPORT_REASONS, type DayPhoto, type ReportReason } from "@/lib/domain/dayPhotos";
import { cloudEnabled } from "@/lib/cloud/client";
import {
  myMemberId, photoSpaces, postPhoto, refreshPhotos, removePhoto, reportPhoto, saveName, toggleHeartOn, useDayPhotos,
} from "@/lib/cloud/dayPhotos";
import { haptic } from "@/lib/prefs";
import { ME, memberName, spaceById, type State } from "@/lib/store";
import "./day-photos.css";

const errText = (e: unknown) => (e instanceof Error && e.message ? e.message : "Something went wrong. Try again in a moment.");

export function DayPhotos({ s }: { s: State }) {
  const all = photoSpaces(s);
  const spaces = s.activeSpaceId ? all.filter((x) => x.id === s.activeSpaceId) : all;
  const sharedInScope = s.spaces.filter((x) => x.kind !== "personal" && (!s.activeSpaceId || x.id === s.activeSpaceId));
  const key = spaces.map((x) => x.id).join(",");
  const st = useDayPhotos();
  const [now, setNow] = useState(() => Date.now());
  const today = todayISO();
  const fileRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<{ file: File; url: string } | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const [rollOpen, setRollOpen] = useState(false);

  useEffect(() => {
    if (!key) return;
    void refreshPhotos(key.split(","));
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, [key]);

  const inScope = useMemo(() => st.photos.filter((p) => spaces.some((x) => x.id === p.spaceId)), [st.photos, key]); // eslint-disable-line react-hooks/exhaustive-deps
  const todays = photosOn(inScope, today, now);
  const roll = memoryRoll(inScope, today, now);
  const openFor = spaces.filter((sp) => !hasPosted(inScope, sp.id, myMemberId(s, sp.id) ?? "", today));
  const viewed = inScope.find((p) => p.id === viewing) ?? null;

  if (!cloudEnabled || !sharedInScope.length) return null;

  if (!spaces.length) {
    return (
      <VStack gap={3} as="section" aria-labelledby="photo-h">
        <SectionHeader id="photo-h" title="Photo of the day" />
        <Card variant="muted" padding={4}>
          <HStack gap={3} vAlign="center">
            <span className="dp-ico" aria-hidden><Icon icon={glyph("camera")} /></span>
            <VStack gap={1}>
              <Text weight="semibold">One photo a day, from each of you</Text>
              <Text color="secondary">The cat on the windowsill goes here instead of the group chat. Sign in to share with {sharedInScope.length === 1 ? sharedInScope[0].name : "your spaces"}.</Text>
              <HStack><Button variant="secondary" label="Sign in" href="/app/you" /></HStack>
            </VStack>
          </HStack>
        </Card>
      </VStack>
    );
  }

  const pick = () => fileRef.current?.click();
  const name = (p: DayPhoto) => (p.mine ? "You" : memberName(s, p.memberId));

  return (
    <VStack gap={3} as="section" aria-labelledby="photo-h">
      <SectionHeader
        id="photo-h"
        title="Photo of the day"
        action={roll.length ? <Button variant="ghost" label="Earlier" onClick={() => setRollOpen(true)} /> : undefined}
      />
      <div className="dp-strip" role="list" aria-label="Today’s photos">
        {openFor.length > 0 && (
          <div role="listitem" className="dp-cell">
            <button type="button" className="dp-tile dp-add" onClick={pick}>
              <span className="dp-add-in"><Icon icon={glyph("camera")} /><span>Add yours</span></span>
            </button>
          </div>
        )}
        {todays.map((p) => (
          <div role="listitem" className="dp-cell" key={p.id}>
            <button type="button" className="dp-tile" onClick={() => setViewing(p.id)}
              aria-label={`${name(p)}${p.caption ? `: ${p.caption}` : ""}${p.hearts.length ? `, ${p.hearts.length} heart${p.hearts.length === 1 ? "" : "s"}` : ""}`}>
              {st.urls[p.id] ? <img src={st.urls[p.id]} alt="" loading="lazy" decoding="async" /> : <span className="dp-blank" />}
              <span className="dp-who">{name(p)}</span>
              {p.hearts.length > 0 && <span className="dp-hearts"><Icon icon={glyph("heart")} size="sm" />{p.hearts.length}</span>}
            </button>
          </div>
        ))}
        {todays.length === 0 && (
          <Text color="secondary" className="dp-empty">
            {openFor.length ? "Nobody’s shared today yet. One photo each, nothing more." : "Nothing here yet today."}
          </Text>
        )}
      </div>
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
          s={s}
          draft={draft}
          spaceIds={openFor.map((x) => x.id)}
          onClose={() => { URL.revokeObjectURL(draft.url); setDraft(null); }}
        />
      )}

      <PhotoSheet key={viewed?.id ?? "none"} s={s} photo={viewed} url={viewed ? st.urls[viewed.id] : undefined} now={now} onClose={() => setViewing(null)} />

      <BottomSheet isOpen={rollOpen} onOpenChange={setRollOpen} label="Earlier photos" height="capped" padding={4}>
        <VStack gap={5}>
          <VStack gap={1}>
            <Heading level={2}>Earlier</Heading>
            <Text color="secondary">Photos stay for 30 days, then they’re deleted. Save the ones you love to your phone.</Text>
          </VStack>
          {roll.map((d) => (
            <VStack gap={2} key={d.day}>
              <Text weight="semibold">{fmtDateLong(d.day)}</Text>
              <div className="dp-grid">
                {d.photos.map((p) => (
                  <button type="button" key={p.id} className="dp-tile dp-tile-sm" onClick={() => setViewing(p.id)} aria-label={`${name(p)}, ${fmtDateLong(p.day)}`}>
                    {st.urls[p.id] ? <img src={st.urls[p.id]} alt="" loading="lazy" decoding="async" /> : <span className="dp-blank" />}
                  </button>
                ))}
              </div>
            </VStack>
          ))}
        </VStack>
      </BottomSheet>
    </VStack>
  );
}

function ShareSheet({ s, draft, spaceIds, onClose }: { s: State; draft: { file: File; url: string }; spaceIds: string[]; onClose: () => void }) {
  const [spaceId, setSpaceId] = useState(spaceIds[0] ?? "");
  const [caption, setCaption] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const toast = useToast();
  const sp = spaceById(s, spaceId);
  return (
    <BottomSheet isOpen onOpenChange={(o) => !o && !busy && onClose()} label="Share today’s photo" purpose="form" height="hug" padding={4}>
      <VStack gap={4}>
        <Heading level={2}>Today’s photo</Heading>
        <div className="dp-preview"><img src={draft.url} alt="Your photo" /></div>
        {spaceIds.length > 1 && (
          <SegmentedControl label="Share with" value={spaceId} onChange={setSpaceId} layout="fill">
            {spaceIds.map((id) => <SegmentedControlItem key={id} value={id} label={spaceById(s, id)?.name ?? ""} />)}
          </SegmentedControl>
        )}
        <TextInput label="A few words" isOptional value={caption} onChange={(v) => setCaption(v.slice(0, CAPTION_MAX))} placeholder="Morning, from the windowsill" />
        <Text type="supporting" color="secondary">
          Everyone in {sp?.name ?? "this space"} sees it for 30 days. Location and camera details are removed on your phone before it’s sent.
        </Text>
        {err && <FieldStatus type="error" variant="detached" message={err} />}
        <Button
          variant="primary"
          size="lg"
          width="100%"
          label={sp ? `Share with ${sp.name}` : "Share"}
          isLoading={busy}
          isDisabled={!spaceId}
          onClick={async () => {
            setBusy(true);
            setErr("");
            try {
              await postPhoto(s, spaceId, draft.file, caption);
              haptic("success");
              toast({ body: `Shared with ${sp?.name ?? "your space"}.` });
              onClose();
            } catch (e) {
              setErr(errText(e));
            } finally {
              setBusy(false);
            }
          }}
        />
      </VStack>
    </BottomSheet>
  );
}

function PhotoSheet({ s, photo, url, now, onClose }: { s: State; photo: DayPhoto | null; url?: string; now: number; onClose: () => void }) {
  const [mode, setMode] = useState<"view" | "report" | "remove">("view");
  const [err, setErr] = useState("");
  const toast = useToast();
  if (!photo) return <BottomSheet isOpen={false} onOpenChange={onClose} label="Photo"><span /></BottomSheet>;
  const sp = spaceById(s, photo.spaceId);
  const me = myMemberId(s, photo.spaceId);
  const hearted = !!me && photo.hearts.includes(me);
  // "You and Robin love this": you first, then everyone else in hearting order.
  const names = [...(hearted ? ["You"] : []), ...photo.hearts.filter((id) => id !== me).map((id) => memberName(s, id))];
  const who = photo.mine ? s.profile.name : memberName(s, photo.memberId);
  const canRemove = photo.mine || sp?.owner === ME;
  const left = daysLeft(photo, now);

  const save = async () => {
    if (!url) return;
    try {
      const blob = await (await fetch(url)).blob();
      const file = new File([blob], saveName(photo), { type: "image/jpeg" });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
      else {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = saveName(photo);
        a.click();
        URL.revokeObjectURL(a.href);
      }
    } catch (e) {
      if ((e as Error)?.name !== "AbortError") toast({ body: "Couldn’t save the photo on this device." });
    }
  };

  return (
    <BottomSheet isOpen onOpenChange={(o) => !o && onClose()} label={`Photo from ${who}`} height="capped" padding={4}>
      <VStack gap={4}>
        <div className="dp-full" style={photo.width && photo.height ? { aspectRatio: `${photo.width} / ${photo.height}` } : undefined}>
          {url ? <img src={url} alt={photo.caption ?? `Photo from ${who}`} /> : <span className="dp-blank" />}
        </div>
        <VStack gap={1}>
          {photo.caption && <Text size="lg" weight="semibold">{photo.caption}</Text>}
          <Text color="secondary" hasTabularNumbers>
            {who} · {sp?.name} · {photo.day === todayISO() ? fmtTime(photo.createdAt) : fmtDateLong(photo.day)}
          </Text>
          {photo.hidden && <Text color="secondary">Hidden from the space after reports. Only you can see it.</Text>}
        </VStack>

        {mode === "view" && (
          <>
            <HStack gap={2} vAlign="center" wrap="wrap">
              {!photo.mine && !photo.hidden && (
                <ToggleButton
                  className="dp-heart"
                  label={hearted ? "Hearted" : "Heart"}
                  isPressed={hearted}
                  icon={<Icon icon={glyph("heart")} />}
                  onPressedChange={async () => {
                    haptic("tap");
                    try { await toggleHeartOn(s, photo); } catch (e) { toast({ body: errText(e) }); }
                  }}
                >
                  {hearted ? "Hearted" : "Heart"}
                </ToggleButton>
              )}
              {names.length > 0 && <Text color="secondary">{heartLine(names)} {names.length === 1 && names[0] !== "You" ? "loves" : "love"} this</Text>}
            </HStack>
            <HStack gap={2} wrap="wrap">
              <Button variant="secondary" label="Save to phone" icon={<Icon icon={glyph("download")} />} onClick={save} isDisabled={!url} />
              {canRemove && <Button variant="ghost" label={photo.mine ? "Delete" : "Remove"} icon={<Icon icon={glyph("trash")} />} onClick={() => setMode("remove")} />}
              {!photo.mine && <Button variant="ghost" label="Report" icon={<Icon icon={glyph("flag")} />} onClick={() => setMode("report")} />}
            </HStack>
            <Text type="supporting" color="secondary">
              {left === 0 ? "Deleted later today." : `Deleted in ${left} day${left === 1 ? "" : "s"}.`}
            </Text>
          </>
        )}

        {mode === "remove" && (
          <VStack gap={3}>
            <Text>{photo.mine ? "Delete your photo for everyone? You can share another one today." : `Remove ${who}’s photo from ${sp?.name}? It’s deleted for everyone.`}</Text>
            {err && <FieldStatus type="error" variant="detached" message={err} />}
            <HStack gap={2}>
              <Button variant="destructive" label={photo.mine ? "Delete photo" : "Remove photo"} onClick={async () => {
                try { await removePhoto(photo); toast({ body: photo.mine ? "Photo deleted." : "Photo removed." }); onClose(); } catch (e) { setErr(errText(e)); }
              }} />
              <Button variant="ghost" label="Keep it" onClick={() => setMode("view")} />
            </HStack>
          </VStack>
        )}

        {mode === "report" && (
          <VStack gap={3}>
            <Text>What’s wrong with it? It’s hidden for you straight away. If two people report it, it’s hidden for everyone until we look at it.</Text>
            {err && <FieldStatus type="error" variant="detached" message={err} />}
            <VStack gap={2}>
              {REPORT_REASONS.map((r) => (
                <Button key={r.id} variant="secondary" width="100%" label={r.label} onClick={async () => {
                  try { await reportPhoto(photo, r.id as ReportReason); toast({ body: "Thanks. It’s hidden for you." }); onClose(); } catch (e) { setErr(errText(e)); }
                }} />
              ))}
            </VStack>
            <Button variant="ghost" label="Cancel" onClick={() => setMode("view")} />
          </VStack>
        )}
      </VStack>
    </BottomSheet>
  );
}

export default DayPhotos;
