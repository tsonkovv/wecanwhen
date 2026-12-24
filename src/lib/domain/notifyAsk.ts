/**
 * When to ask for notifications (WCW-059). Never on first load: only right
 * after something worth hearing back about (a plan, a poll, a Who's in answer),
 * at most three times, a week apart, and never again after a yes, a "No thanks"
 * or a browser-level block. No framework imports: unit-tested.
 */
/** "install": the first launch from the Home Screen, where iPhones can show alerts at all. */
export type Moment = "plan" | "poll" | "answer" | "task" | "reminder" | "install";

export interface AskState {
  asks: number;
  lastAsk: number | null;
  /** "No thanks" or a yes: stop asking on this device. */
  done: boolean;
}

export const ASK_LIMIT = 3;
export const ASK_GAP_MS = 7 * 24 * 60 * 60 * 1000;

export type Support =
  /** Push works here. */
  | "ok"
  /** iPhone/iPad in Safari: alerts work once the app is on the Home Screen (iOS 16.4+). */
  | "needs-install"
  | "unsupported";

export interface AskInput {
  state: AskState | null;
  now: number;
  support: Support;
  permission: NotificationPermission | "unsupported";
  /** Alerts need the shared copy of plans on the server. */
  signedIn: boolean;
  /** What just happened. Right after installing, people who can sign in may say yes first; the device is saved when they do. */
  moment?: Moment;
  /** This build can sync (sign-in exists). */
  canSync?: boolean;
  /** The first-run tour or another guide is on screen. */
  busy: boolean;
}

export function shouldAsk(i: AskInput): boolean {
  const mayAsk = i.signedIn || (i.moment === "install" && i.canSync === true);
  if (!mayAsk || i.busy || i.support === "unsupported") return false;
  if (i.permission === "granted" || i.permission === "denied") return false;
  const s = i.state;
  if (!s) return true;
  if (s.done || s.asks >= ASK_LIMIT) return false;
  return s.lastAsk === null || i.now - s.lastAsk >= ASK_GAP_MS;
}

export function afterAsk(s: AskState | null, now: number, outcome: "later" | "never" | "yes"): AskState {
  const asks = (s?.asks ?? 0) + 1;
  return { asks, lastAsk: now, done: outcome !== "later" || asks >= ASK_LIMIT };
}

export function parseAskState(raw: string | null): AskState | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<AskState>;
    if (typeof v !== "object" || v === null) return null;
    return {
      asks: Number.isFinite(v.asks) ? Math.max(0, Math.floor(v.asks as number)) : 0,
      lastAsk: Number.isFinite(v.lastAsk) ? (v.lastAsk as number) : null,
      done: v.done === true,
    };
  } catch {
    return null;
  }
}

/** iOS 16.4+ supports Web Push only for Home Screen apps; older iOS not at all. */
export function pushSupport(env: { hasPush: boolean; ios: boolean; iosVersion: number | null; standalone: boolean }): Support {
  if (env.ios) {
    if (env.iosVersion !== null && env.iosVersion < 16.4) return "unsupported";
    return env.standalone && env.hasPush ? "ok" : env.standalone ? "unsupported" : "needs-install";
  }
  return env.hasPush ? "ok" : "unsupported";
}

/** "OS 17_2" / "Version/17.2" → 17.2 */
export function iosVersionOf(ua: string): number | null {
  const m = ua.match(/OS (\d+)_(\d+)/) ?? ua.match(/Version\/(\d+)\.(\d+)/);
  return m ? Number(`${m[1]}.${m[2]}`) : null;
}

/** VAPID public key (base64url) to the bytes pushManager.subscribe wants. */
export function keyBytes(base64url: string): Uint8Array {
  const b64 = base64url.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(base64url.length / 4) * 4, "=");
  const bin = typeof atob === "function" ? atob(b64) : Buffer.from(b64, "base64").toString("binary");
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
