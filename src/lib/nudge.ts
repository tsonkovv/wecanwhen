import { tr } from "./i18n";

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
