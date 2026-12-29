import { cloudEnabled } from "./cloud/client";
import { tr } from "./i18n";
import { notJoined, othersHere } from "./people";
import type { Space } from "./store";

/** Hands a short message and a link into the app to the phone's share sheet, or copies them. We never send anything ourselves. Returns what to say about it. */
export async function sendNudge(text: string, path = "/app"): Promise<string> {
  const url = `${window.location.origin}${path}`;
  if (navigator.share) {
    try {
      await navigator.share({ text, url });
      return tr("Nudge ready to send");
    } catch (e) {
      if ((e as DOMException)?.name === "AbortError") return tr("Nudge not sent");
    }
  }
  try {
    await navigator.clipboard.writeText(`${text} ${url}`);
    return tr("Nudge copied. Paste it into your chat.");
  } catch {
    return tr("Couldn’t open sharing on this device.");
  }
}

/** The same for plain words without a link. Returns what to say, or null: a share sheet says enough by itself. */
export async function shareWords(text: string): Promise<string | null> {
  if (navigator.share) {
    try {
      await navigator.share({ text });
      return null;
    } catch (e) {
      if ((e as DOMException)?.name === "AbortError") return null;
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    return tr("Copied. Paste it in your chat.");
  } catch {
    return tr("Couldn’t open sharing on this device.");
  }
}

/** What to say when a poll is there: who can vote now, or whom to invite, for a name you typed hasn't joined yet (WCW-252). */
export function pollAdded(space: Space | undefined, canJoin = cloudEnabled): string {
  if (!space || space.kind === "personal") return tr("Poll added");
  const waiting = canJoin ? notJoined(space) : [];
  if (waiting.length === 1) return tr("Poll added. Invite {name} to vote.", { name: waiting[0].name });
  return waiting.length || !othersHere(space, canJoin).size ? tr("Poll added. Invite the others to vote.") : tr("Poll added. Everyone can vote now.");
}
