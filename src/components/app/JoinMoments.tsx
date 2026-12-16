"use client";
/**
 * Joining is a moment on both sides (brain T-056 step 3).
 * - The person who joins lands in the shared space with the burst and a toast
 *   that names the space and who invited them (the join page leaves a note in
 *   this tab's sessionStorage; the space page itself is untouched).
 * - The person who invited gets the burst and "Noor joined Home" the next time
 *   their app sees a new member with an account. Who was already there is kept
 *   per device (`wcw-members-seen`, member ids only), so nothing is announced on
 *   a first look, a new device or a space you just joined yourself.
 * Reduced motion: celebrate() is haptic only; the toast still says it.
 * Toasts wait for the chosen language's words (useLangReady).
 */
import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useUndoToast } from "@/components/ui/kit";
import { celebrate } from "@/lib/celebrate";
import { newJoiners, parseSeenMembers } from "@/lib/domain/joiners";
import { useI18n, useLangReady } from "@/lib/i18n";
import { ME, useAppState } from "@/lib/store";

const SEEN = "wcw-members-seen";
export const WELCOME = "wcw-join-welcome";

/** Left by the join page right before it opens the space it joined. */
export function noteJoined(spaceId: string, space: string, by: string) {
  try { sessionStorage.setItem(WELCOME, JSON.stringify({ spaceId, space, by, at: Date.now() })); } catch { /* no welcome, still joined */ }
}

export function JoinMoments() {
  const s = useAppState();
  const path = usePathname();
  const params = useSearchParams();
  const toast = useUndoToast();
  // Toasts speak the app's language: wait until its words have arrived (design gate on #226).
  const { tr, trn } = useI18n();
  const langReady = useLangReady();
  const signedIn = !!s?.cloud;
  const spaces = s?.spaces;
  const openId = path?.startsWith("/app/space") ? params.get("id") : null;

  // The joiner: welcome on arrival in the space they just joined.
  useEffect(() => {
    if (!openId || !spaces || !langReady) return;
    let note: { spaceId?: string; space?: string; by?: string; at?: number } | null = null;
    try { note = JSON.parse(sessionStorage.getItem(WELCOME) ?? "null"); } catch { /* none */ }
    if (!note || note.spaceId !== openId) return;
    sessionStorage.removeItem(WELCOME);
    if (Date.now() - (note.at ?? 0) > 60_000) return;
    const space = spaces.find((x) => x.id === openId)?.name || note.space || "";
    celebrate();
    toast(note.by ? tr("You’re in {space} with {name}", { space, name: note.by }) : tr("You’re in {space}", { space }));
  }, [openId, spaces, toast, tr, langReady]);

  // The inviter: someone new with an account in one of your shared spaces.
  useEffect(() => {
    if (!signedIn || !spaces || !langReady) return;
    let seen = null;
    try { seen = parseSeenMembers(localStorage.getItem(SEEN)); } catch { return; }
    const { joined, next } = newJoiners(spaces, seen, [ME]);
    try { localStorage.setItem(SEEN, JSON.stringify(next)); } catch { /* announce once more next time */ }
    const first = joined[0];
    if (!first) return;
    const who = first.names.length === 1 ? first.names[0] : trn(first.names.length - 1, "{list} and {n} more", "{list} and {n} more", { list: first.names[0] });
    celebrate();
    toast(tr("{name} joined {space}", { name: who, space: first.space }));
  }, [signedIn, spaces, toast, tr, trn, langReady]);

  return null;
}
