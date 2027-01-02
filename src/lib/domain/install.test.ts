import { describe, expect, it } from "vitest";
import { INSTALL_STEPS } from "../guideContent";
import { EMPTY_INSTALL, MAX_NOT_NOW, badgeDays, installBrowser, isAhaStep, parseInstallState, platformOf, shouldOfferInstall, week4Return, withAha, withNotNow, type InstallBrowser } from "./install";

const UA = {
  iosSafari: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1",
  iosChrome: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1",
  iosEdge: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 EdgiOS/131.2903.68 Mobile/15E148 Safari/605.1.15",
  iosFirefox: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/133.0 Mobile/15E148 Safari/605.1.15",
  iosInstagram: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 360.0.0.30.109",
  iosWebView: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
  ipad: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15",
  androidChrome: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  samsung: "Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36",
  androidFirefox: "Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0",
  androidEdge: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 EdgA/131.0.2903.87",
  androidFacebook: "Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/490.0.0.0;]",
  macSafari: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15",
  winChrome: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  winFirefox: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0",
};

describe("installBrowser (WCW-205)", () => {
  it("tells the browsers apart", () => {
    const want: [string, InstallBrowser, number?][] = [
      [UA.iosSafari, "ios-safari"], [UA.iosChrome, "ios-chrome"], [UA.iosEdge, "ios-edge"], [UA.iosFirefox, "ios-firefox"],
      [UA.iosInstagram, "ios-inapp"], [UA.iosWebView, "ios-inapp"], [UA.ipad, "ios-safari", 5],
      [UA.androidChrome, "android-chrome"], [UA.samsung, "android-samsung"], [UA.androidFirefox, "android-firefox"],
      [UA.androidEdge, "android-edge"], [UA.androidFacebook, "android-inapp"],
      [UA.macSafari, "mac-safari"], [UA.winChrome, "desktop-chromium"], [UA.winFirefox, "desktop-other"],
    ];
    for (const [ua, b, touch] of want) expect(installBrowser(ua, touch ?? 0), ua).toBe(b);
  });
  it("never gives Safari's steps outside Safari", () => {
    for (const b of Object.keys(INSTALL_STEPS) as InstallBrowser[]) {
      const text = INSTALL_STEPS[b].join(" ");
      if (b === "ios-safari" || b === "mac-safari") continue;
      expect(text, b).not.toMatch(/In Safari|Open as Web App/);
    }
    for (const b of ["ios-chrome", "ios-edge", "ios-firefox", "android-samsung", "android-firefox", "android-edge"] as InstallBrowser[]) {
      expect(INSTALL_STEPS[b].join(" "), b).not.toMatch(/Chrome, tap the ⋮/);
    }
    expect(INSTALL_STEPS["ios-chrome"][0]).toMatch(/^In Chrome/);
  });
  it("keeps the coarse platform for the alerts code", () => {
    expect(platformOf("ios-chrome")).toBe("ios");
    expect(platformOf("ios-inapp")).toBe("ios-inapp");
    expect(platformOf("android-samsung")).toBe("android");
    expect(platformOf("mac-safari")).toBe("desktop");
  });
});

describe("install only after the aha (WCW-205)", () => {
  const phone = { today: "2026-12-21", standalone: false, browser: "ios-safari" as InstallBrowser, canPrompt: false };
  it("is never offered before value", () => {
    expect(shouldOfferInstall(EMPTY_INSTALL, phone)).toBe(false);
    expect(shouldOfferInstall(withAha(EMPTY_INSTALL, "2026-12-21"), phone)).toBe(true);
  });
  it("only these steps count as the aha", () => {
    for (const s of ["overlap_shown", "plan_from_overlap", "plan_kept", "result_planned", "kept"]) expect(isAhaStep(s)).toBe(true);
    for (const s of ["visit", "link_made", "link_sent", "first_plan", "signup_done", "today_open"]) expect(isAhaStep(s)).toBe(false);
  });
  it("never in the installed app, nor on a computer that can't install", () => {
    const s = withAha(EMPTY_INSTALL, "2026-12-20");
    expect(shouldOfferInstall(s, { ...phone, standalone: true })).toBe(false);
    expect(shouldOfferInstall({ ...s, installed: true }, phone)).toBe(false);
    expect(shouldOfferInstall(s, { ...phone, browser: "desktop-other" })).toBe(false);
    expect(shouldOfferInstall(s, { ...phone, browser: "desktop-chromium" })).toBe(false);
    expect(shouldOfferInstall(s, { ...phone, browser: "desktop-chromium", canPrompt: true })).toBe(true);
  });
  it("on an iPhone waits for the account that carries a shared space over to the Home Screen (WCW-252)", () => {
    const s = withAha(EMPTY_INSTALL, "2026-12-20");
    for (const browser of ["ios-safari", "ios-chrome"] as const) {
      expect(shouldOfferInstall(s, { ...phone, browser, onlyHere: true })).toBe(false);
      expect(shouldOfferInstall(s, { ...phone, browser, onlyHere: false })).toBe(true);
    }
    expect(shouldOfferInstall(s, { ...phone, browser: "android-chrome", onlyHere: true })).toBe(true);
  });
  it("Not now waits 14 days, and twice is final", () => {
    let s = withNotNow(withAha(EMPTY_INSTALL, "2026-12-01"), "2026-12-21");
    expect(shouldOfferInstall(s, { ...phone, today: "2027-01-03" })).toBe(false);
    expect(shouldOfferInstall(s, { ...phone, today: "2027-01-04" })).toBe(true);
    s = withNotNow(s, "2027-01-04");
    expect(s.notNow).toBe(MAX_NOT_NOW);
    expect(shouldOfferInstall(s, { ...phone, today: "2027-06-01" })).toBe(false);
  });
  it("reads a broken record as empty", () => {
    expect(parseInstallState("{bad")).toEqual(EMPTY_INSTALL);
    expect(parseInstallState(JSON.stringify({ aha: "yesterday", notNow: 99, installed: "yes" }))).toEqual({ notNow: MAX_NOT_NOW, aha: undefined, until: undefined, installed: undefined, first: undefined, w4: undefined });
  });
});

describe("week-4 return", () => {
  it("counts once, 21-34 days after the first open, split by installed", () => {
    const a = week4Return(EMPTY_INSTALL, "2026-12-01", false);
    expect(a.step).toBeNull();
    expect(a.next.first).toBe("2026-12-01");
    expect(week4Return(a.next, "2026-12-21", false).step).toBeNull();
    const b = week4Return(a.next, "2026-12-22", true);
    expect(b.step).toBe("w4_back_installed");
    expect(week4Return(b.next, "2026-12-23", true).step).toBeNull();
    expect(week4Return({ ...a.next, installed: true }, "2026-12-30", false).step).toBe("w4_back_installed");
    expect(week4Return(a.next, "2027-01-04", false).step).toBe("w4_back_browser");
    const late = week4Return(a.next, "2027-01-05", false);
    expect(late.step).toBeNull();
    expect(late.next.w4).toBe(true);
  });
});

describe("days to together on the icon (WCW-207)", () => {
  const at = (d: string, h = 12) => new Date(`${d}T${String(h).padStart(2, "0")}:00:00`).getTime();
  it("counts calendar days, nothing on the day or with none", () => {
    expect(badgeDays(null, at("2026-12-21"))).toBe(0);
    expect(badgeDays(at("2026-12-21", 19), at("2026-12-21", 9))).toBe(0);
    expect(badgeDays(at("2026-12-22", 1), at("2026-12-21", 23))).toBe(1);
    expect(badgeDays(at("2026-12-24", 19), at("2026-12-21", 9))).toBe(3);
    expect(badgeDays(at("2027-01-04", 19), at("2026-12-21", 9))).toBe(14);
    expect(badgeDays(at("2026-12-20", 19), at("2026-12-21", 9))).toBe(0);
  });
});
