"use client";
/**
 * Photo of the day (WCW-064, WCW-D69), the network side. Photos are not part of
 * the on-device planner data: they live only in Supabase (rows in day_photos,
 * files in the private `day-photos` bucket) and are fetched for the shared
 * spaces this account is in. Rules are enforced by the database; see
 * supabase/migrations/20261215050000_day_photos.sql.
 */
import { useSyncExternalStore } from "react";
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { cloud, cloudEnabled } from "./client";
import { addDays, todayISO } from "../dates";
import { cleanCaption, KEEP_DAYS, photoPath, toggleHeart, type DayPhoto, type ReportReason } from "../domain/dayPhotos";
import { preparePhoto, PhotoError } from "../photoResize";
import { tr } from "../i18n";
import type { Space, State } from "../store";

export { PhotoError };

/** Shared spaces where this account can post: synced, not personal, with its own member row. */
export function photoSpaces(s: State): Space[] {
  return cloudEnabled ? eligibleSpaces(s) : [];
}
/** Pure part of photoSpaces, for tests. */
export const eligibleSpaces = (s: State): Space[] =>
  s.cloud ? s.spaces.filter((sp) => sp.kind !== "personal" && !!s.cloud?.me[sp.id]) : [];

/** This account's member id in a space (cloud id), or null. */
export const myMemberId = (s: State, spaceId: string) => s.cloud?.me[spaceId] ?? null;

/* ---------------- state ---------------- */

export interface PhotoState {
  photos: DayPhoto[];
  /** photo id -> URL to show (signed, short-lived). */
  urls: Record<string, string>;
  loading: boolean;
  error?: string;
}
let snap: PhotoState = { photos: [], urls: {}, loading: false };
const listeners = new Set<() => void>();
function set(p: Partial<PhotoState>) {
  snap = { ...snap, ...p };
  listeners.forEach((l) => l());
}
export function useDayPhotos(): PhotoState {
  return useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    () => snap,
    () => snap,
  );
}

/** Words a person can act on. Exported for tests. */
export function photoMessage(e: { message?: string; code?: string } | null | undefined): string {
  const msg = e?.message ?? "";
  if (e?.code === "P0001" && msg) return msg;
  if (e?.code === "23505" || /duplicate key/i.test(msg)) return tr("You’ve already shared today’s photo here. Delete it to share another.");
  if (/row-level security|42501/i.test(msg) || e?.code === "42501") return tr("You can’t do that in this space.");
  if (/JWT|not authenticated|sign in/i.test(msg)) return tr("Your sign-in has expired. Sign in again and retry.");
  if (/fetch|network|Load failed/i.test(msg)) return tr("You seem to be offline. Connect and try again.");
  if (/exceeded the maximum|too large|payload/i.test(msg)) return tr("That photo is too big to share.");
  return tr("Something went wrong. Try again in a moment.");
}

async function client(): Promise<SupabaseClient> {
  const c = await cloud()?.catch(() => null);
  if (!c) throw new PhotoError(tr("Photos need a connection to your account."));
  return c;
}

interface Row { id: string; space_id: string; member_id: string; posted_by: string; day: string; caption: string | null; width: number | null; height: number | null; created_at: string; expires_at: string; hidden_at: string | null }
interface HeartRow { photo_id: string; member_id: string }

/** Pure: rows -> photos. Exported for tests. */
export function toPhotos(rows: Row[], hearts: HeartRow[], userId: string | null): DayPhoto[] {
  const by = new Map<string, string[]>();
  for (const h of hearts) by.set(h.photo_id, [...(by.get(h.photo_id) ?? []), h.member_id]);
  return rows.map((r) => ({
    id: r.id,
    spaceId: r.space_id,
    memberId: r.member_id,
    day: r.day,
    caption: r.caption ?? undefined,
    width: r.width ?? undefined,
    height: r.height ?? undefined,
    createdAt: Date.parse(r.created_at),
    expiresAt: Date.parse(r.expires_at),
    hidden: !!r.hidden_at,
    hearts: by.get(r.id) ?? [],
    mine: !!userId && r.posted_by === userId,
  }));
}

let lastSpaces: string[] = [];
let inflight: Promise<void> | null = null;
let channel: RealtimeChannel | null = null;
let refreshTimer: ReturnType<typeof setTimeout> | null = null;

/** Loads the last 30 days of photos for these spaces, and signed URLs for any not yet shown. */
export async function refreshPhotos(spaceIds: string[]): Promise<void> {
  lastSpaces = spaceIds;
  if (!spaceIds.length) { set({ photos: [], loading: false, error: undefined }); return; }
  if (inflight) return inflight;
  inflight = (async () => {
    set({ loading: true });
    try {
      const c = await client();
      const { data: sess } = await c.auth.getSession();
      const uid = sess.session?.user.id ?? null;
      const since = addDays(todayISO(), -(KEEP_DAYS + 1));
      const res = await c.from("day_photos").select("id,space_id,member_id,posted_by,day,caption,width,height,created_at,expires_at,hidden_at")
        .in("space_id", spaceIds).gte("day", since).gt("expires_at", new Date().toISOString()).order("created_at");
      if (res.error) throw res.error;
      const rows = (res.data ?? []) as Row[];
      const ids = rows.map((r) => r.id);
      const hres = ids.length ? await c.from("day_photo_hearts").select("photo_id,member_id").in("photo_id", ids) : { data: [], error: null };
      if (hres.error) throw hres.error;
      const photos = toPhotos(rows, (hres.data ?? []) as HeartRow[], uid);
      const missing = photos.filter((p) => !snap.urls[p.id]);
      const urls = { ...snap.urls };
      if (missing.length) {
        const signed = await c.storage.from("day-photos").createSignedUrls(missing.map(photoPath), 60 * 60);
        signed.data?.forEach((d, i) => { if (d.signedUrl) urls[missing[i].id] = d.signedUrl; });
      }
      set({ photos, urls, loading: false, error: undefined });
      listen(c);
    } catch (e) {
      set({ loading: false, error: photoMessage(e as { message?: string; code?: string }) });
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

/** Someone posting or hearting refreshes the strip (RLS decides what reaches this device). */
function listen(c: SupabaseClient) {
  if (channel) return;
  const later = () => {
    if (refreshTimer) clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => void refreshPhotos(lastSpaces), 600);
  };
  channel = c.channel("day-photos")
    .on("postgres_changes", { event: "*", schema: "public", table: "day_photos" }, later)
    .on("postgres_changes", { event: "*", schema: "public", table: "day_photo_hearts" }, later)
    .subscribe();
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") later(); });
  }
}

/** Shares today's photo in a space. Resizes on this device first (EXIF and location removed). */
export async function postPhoto(s: State, spaceId: string, file: Blob, caption?: string): Promise<void> {
  const memberId = myMemberId(s, spaceId);
  if (!memberId) throw new PhotoError(tr("Sign in and sync this space to share photos."));
  const { blob, width, height } = await preparePhoto(file);
  const c = await client();
  const ins = await c.from("day_photos")
    .insert({ space_id: spaceId, member_id: memberId, day: todayISO(), caption: cleanCaption(caption) ?? null, width, height })
    .select("id").single();
  if (ins.error) throw new PhotoError(photoMessage(ins.error));
  const id = (ins.data as { id: string }).id;
  const up = await c.storage.from("day-photos").upload(photoPath({ spaceId, id }), blob, { contentType: "image/jpeg", upsert: false, cacheControl: "3600" });
  if (up.error) {
    await c.from("day_photos").delete().eq("id", id); // no row without its file
    throw new PhotoError(photoMessage(up.error));
  }
  // Show it at once from the local copy; the next refresh brings a signed URL.
  set({ urls: { ...snap.urls, [id]: URL.createObjectURL(blob) } });
  await refreshPhotos(lastSpaces.includes(spaceId) ? lastSpaces : [...lastSpaces, spaceId]);
}

/** Your own photo: file and row. Someone else's (space admins): the row; the daily sweep removes the file. */
export async function removePhoto(p: DayPhoto): Promise<void> {
  const c = await client();
  if (p.mine) await c.storage.from("day-photos").remove([photoPath(p)]);
  const res = await c.from("day_photos").delete().eq("id", p.id).select("id");
  if (res.error) throw new PhotoError(photoMessage(res.error));
  if (!res.data?.length) throw new PhotoError(tr("Only the person who shared it or a space admin can remove it."));
  set({ photos: snap.photos.filter((x) => x.id !== p.id) });
}

/** One tap: heart on, tap again: off. Shown at once, undone if the server says no. */
export async function toggleHeartOn(s: State, p: DayPhoto): Promise<void> {
  const me = myMemberId(s, p.spaceId);
  if (!me) return;
  const was = snap.photos;
  const on = !p.hearts.includes(me);
  set({ photos: was.map((x) => (x.id === p.id ? toggleHeart(x, me) : x)) });
  const c = await client();
  const res = on
    ? await c.from("day_photo_hearts").insert({ photo_id: p.id, space_id: p.spaceId, member_id: me })
    : await c.from("day_photo_hearts").delete().eq("photo_id", p.id).eq("member_id", me);
  if (res.error && res.error.code !== "23505") {
    set({ photos: was });
    throw new PhotoError(photoMessage(res.error));
  }
}

/** Hides it for you at once; two reports hide it for everyone until it is reviewed. */
export async function reportPhoto(p: DayPhoto, reason: ReportReason): Promise<void> {
  const c = await client();
  const res = await c.from("day_photo_reports").insert({ photo_id: p.id, space_id: p.spaceId, reason });
  if (res.error && res.error.code !== "23505") throw new PhotoError(photoMessage(res.error));
  set({ photos: snap.photos.filter((x) => x.id !== p.id) });
}

/** A file name for saving a photo to the phone. */
export const saveName = (p: DayPhoto) => `wecanwhen-photo-${p.day}.jpg`;

/* ---------------- account data rights (WCW-013) ---------------- */

const toDataUrl = (b: Blob) => new Promise<string>((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result));
  r.onerror = () => rej(r.error);
  r.readAsDataURL(b);
});

/** Your photo rows, hearts and reports, plus each of your photo files as a data URL, for the account export. */
export async function exportMyPhotos(c: SupabaseClient): Promise<Record<string, unknown>> {
  const res = await c.rpc("export_my_photos");
  if (res.error) throw res.error;
  const data = (res.data ?? {}) as { day_photos?: { id: string; space_id: string }[] };
  const files: { photo_id: string; data_url: string }[] = [];
  for (const p of data.day_photos ?? []) {
    const f = await c.storage.from("day-photos").download(photoPath({ spaceId: p.space_id, id: p.id }));
    if (f.data) files.push({ photo_id: p.id, data_url: await toDataUrl(f.data) });
  }
  return { ...data, day_photo_files: files };
}

/** Deletes your photo files before the account goes (rows go with the account; the sweep catches anything left). */
export async function deleteMyPhotoFiles(c: SupabaseClient): Promise<void> {
  const { data: sess } = await c.auth.getSession();
  const uid = sess.session?.user.id;
  if (!uid) return;
  const res = await c.from("day_photos").select("id,space_id").eq("posted_by", uid);
  const names = ((res.data ?? []) as { id: string; space_id: string }[]).map((p) => photoPath({ spaceId: p.space_id, id: p.id }));
  for (let i = 0; i < names.length; i += 100) await c.storage.from("day-photos").remove(names.slice(i, i + 100));
}

/** Clears what this device holds (sign-out, account deletion). */
export function forgetPhotos() {
  for (const u of Object.values(snap.urls)) if (u.startsWith("blob:")) URL.revokeObjectURL(u);
  snap = { photos: [], urls: {}, loading: false };
  lastSpaces = [];
  listeners.forEach((l) => l());
}
