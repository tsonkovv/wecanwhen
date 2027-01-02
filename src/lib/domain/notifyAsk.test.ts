import { describe, expect, it } from "vitest";
import { ASK_GAP_MS, afterAsk, iosVersionOf, keyBytes, parseAskState, pushSupport, shouldAsk, type AskInput } from "./notifyAsk";

const base: AskInput = { state: null, now: 1_000_000_000_000, support: "ok", permission: "default", signedIn: true, busy: false };

describe("asking for notifications", () => {
  it("asks after a first meaningful action", () => expect(shouldAsk(base)).toBe(true));
  it("never without an account, during a guide, or where push can't work", () => {
    expect(shouldAsk({ ...base, signedIn: false })).toBe(false);
    expect(shouldAsk({ ...base, busy: true })).toBe(false);
    expect(shouldAsk({ ...base, support: "unsupported" })).toBe(false);
  });
  it("right after installing, asks even before sign-in where sign-in exists", () => {
    expect(shouldAsk({ ...base, signedIn: false, moment: "install", canSync: true })).toBe(true);
    expect(shouldAsk({ ...base, signedIn: false, moment: "install", canSync: false })).toBe(false);
    expect(shouldAsk({ ...base, signedIn: false, moment: "plan", canSync: true })).toBe(false);
  });
  it("never once the browser has an answer", () => {
    expect(shouldAsk({ ...base, permission: "granted" })).toBe(false);
    expect(shouldAsk({ ...base, permission: "denied" })).toBe(false);
  });
  it("waits a week after Not now, stops after three or No thanks", () => {
    const once = afterAsk(null, base.now, "later");
    expect(shouldAsk({ ...base, state: once, now: base.now + ASK_GAP_MS - 1 })).toBe(false);
    expect(shouldAsk({ ...base, state: once, now: base.now + ASK_GAP_MS })).toBe(true);
    const thrice = afterAsk(afterAsk(once, base.now, "later"), base.now, "later");
    expect(thrice.done).toBe(true);
    expect(afterAsk(null, base.now, "never").done).toBe(true);
    expect(afterAsk(null, base.now, "yes").done).toBe(true);
  });
  it("reads stored state defensively", () => {
    expect(parseAskState("nonsense")).toBeNull();
    expect(parseAskState('{"asks":2,"lastAsk":5,"done":false}')).toEqual({ asks: 2, lastAsk: 5, done: false });
    expect(parseAskState('{"asks":"x"}')).toEqual({ asks: 0, lastAsk: null, done: false });
  });
});

describe("push support", () => {
  it("iPhone needs the Home Screen and iOS 16.4+", () => {
    expect(pushSupport({ hasPush: false, ios: true, iosVersion: 17.2, standalone: false })).toBe("needs-install");
    expect(pushSupport({ hasPush: true, ios: true, iosVersion: 17.2, standalone: true })).toBe("ok");
    expect(pushSupport({ hasPush: false, ios: true, iosVersion: 16.1, standalone: false })).toBe("unsupported");
    expect(pushSupport({ hasPush: true, ios: false, iosVersion: null, standalone: false })).toBe("ok");
  });
  it("reads the iOS version", () => {
    expect(iosVersionOf("Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X)")).toBe(17.2);
    expect(iosVersionOf("Mozilla/5.0 (Linux; Android 14)")).toBeNull();
  });
  it("decodes the server key", () => {
    expect([...keyBytes("AQID")]).toEqual([1, 2, 3]);
    expect(keyBytes("BN4G").length).toBe(3);
  });
});
