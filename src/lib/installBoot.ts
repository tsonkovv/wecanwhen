/**
 * Runs in the page head, before any other script (WCW-209). Chrome and Edge offer the
 * install prompt once per page load; keep it for lib/installPrompt.ts, which may load later.
 */
export const BIP_BOOT = `addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__wcwBip=e})`;
