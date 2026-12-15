/**
 * Sign-up (WCW-043): set when a new account is requested on first run, so
 * AppGate shows "Who do you make time for?" once the account has loaded.
 * Session-only: a closed tab simply lands in the app.
 */
const KEY = "wcw-setup-space";

export function markSetupPending() {
  try { sessionStorage.setItem(KEY, "1"); } catch { /* blocked storage: skip the step */ }
}
export function setupPending(): boolean {
  try { return sessionStorage.getItem(KEY) === "1"; } catch { return false; }
}
export function clearSetupPending() {
  try { sessionStorage.removeItem(KEY); } catch { /* nothing to clear */ }
}
