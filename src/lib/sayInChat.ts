/** A few words for the chat they already have: the phone's share sheet, else copied. False: they closed the sheet, or neither works. */
export async function sayInChat(text: string, onCopied: () => void): Promise<boolean> {
  try {
    if (navigator.share) await navigator.share({ text });
    else { await navigator.clipboard.writeText(text); onCopied(); }
    return true;
  } catch (e) {
    if ((e as DOMException)?.name === "AbortError") return false;
    try { await navigator.clipboard.writeText(text); onCopied(); return true; } catch { return false; }
  }
}
