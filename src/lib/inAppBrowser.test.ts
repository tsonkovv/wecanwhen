import { describe, expect, it } from "vitest";
import { inAppBrowser, openInBrowserHref } from "./inAppBrowser";

// Real user-agent strings, shortened only where they repeat.
const UA = {
  instagramIos: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 Instagram 359.0.0.28.90 (iPhone15,2; iOS 18_1; en_US; en; scale=3.00; 1179x2556; 665655213)",
  instagramAndroid: "Mozilla/5.0 (Linux; Android 14; SM-S918B Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.135 Mobile Safari/537.36 Instagram 361.0.0.46.88 Android (34/14; 480dpi; 1080x2340; samsung; SM-S918B; dm3q; qcom; en_GB; 674675155)",
  facebookIos: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21G80 [FBAN/FBIOS;FBAV/480.0.0.34.107;FBBV/640466542;FBDV/iPhone14,5;FBMD/iPhone;FBSN/iOS;FBSV/17.6;FBSS/3;FBID/phone;FBLC/en_GB;FBOP/5;FBRV/643005270]",
  facebookAndroid: "Mozilla/5.0 (Linux; Android 13; Pixel 7 Build/TQ3A.230901.001; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.6723.107 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/489.0.0.66.81;]",
  messengerIos: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21F90 [FBAN/MessengerForiOS;FBAV/470.0.0.34.108;FBBV/620000000;FBDV/iPhone13,2;FBMD/iPhone;FBSN/iOS;FBSV/17.5;FBSS/3;FBCR/;FBID/phone;FBLC/cs_CZ;FBOP/5]",
  messengerAndroid: "Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A.240805.005; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/128.0.6613.127 Mobile Safari/537.36 [FB_IAB/Orca-Android;FBAV/475.0.0.45.109;]",
  tiktokIos: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 musical_ly_34.1.0 JsSdk/2.0 NetType/WIFI Channel/App Store ByteLocale/en Region/CZ BytedanceWebview/d8a21c6",
  tiktokAndroid: "Mozilla/5.0 (Linux; Android 13; SM-A536B Build/TP1A.220624.014; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0.6478.134 Mobile Safari/537.36 trill_340105 JsSdk/1.0 NetType/WIFI Channel/googleplay AppName/trill app_version/34.1.5 ByteLocale/en BytedanceWebview/d8a21c6",
  linkedinIos: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [LinkedInApp]/9.29.8156",
  snapchatIos: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Snapchat/12.92.0.46 (like Safari/8618.2.12.10.9, panda)",
  safariIos: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  chromeIos: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1",
  chromeAndroid: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  samsungInternet: "Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36",
  chromeDesktop: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
};

describe("inAppBrowser (WCW-097)", () => {
  it("names the app whose built-in browser this is", () => {
    expect(inAppBrowser(UA.instagramIos)).toEqual({ app: "Instagram", os: "ios" });
    expect(inAppBrowser(UA.instagramAndroid)).toEqual({ app: "Instagram", os: "android" });
    expect(inAppBrowser(UA.facebookIos)).toEqual({ app: "Facebook", os: "ios" });
    expect(inAppBrowser(UA.facebookAndroid)).toEqual({ app: "Facebook", os: "android" });
    expect(inAppBrowser(UA.tiktokIos)).toEqual({ app: "TikTok", os: "ios" });
    expect(inAppBrowser(UA.tiktokAndroid)).toEqual({ app: "TikTok", os: "android" });
    expect(inAppBrowser(UA.linkedinIos)).toEqual({ app: "LinkedIn", os: "ios" });
    expect(inAppBrowser(UA.snapchatIos)).toEqual({ app: "Snapchat", os: "ios" });
  });

  it("tells Messenger from Facebook", () => {
    expect(inAppBrowser(UA.messengerIos)).toEqual({ app: "Messenger", os: "ios" });
    expect(inAppBrowser(UA.messengerAndroid)).toEqual({ app: "Messenger", os: "android" });
  });

  it("leaves real browsers alone", () => {
    for (const ua of [UA.safariIos, UA.chromeIos, UA.chromeAndroid, UA.samsungInternet, UA.chromeDesktop, ""]) {
      expect(inAppBrowser(ua), ua).toBeNull();
    }
  });
});

describe("openInBrowserHref (WCW-097)", () => {
  it("gives Android a link that hands the page to the phone's own browser", () => {
    expect(openInBrowserHref("https://wecanwhen.app/app/join?c=AB12#x", "android")).toBe(
      "intent://wecanwhen.app/app/join?c=AB12#Intent;scheme=https;S.browser_fallback_url=https%3A%2F%2Fwecanwhen.app%2Fapp%2Fjoin%3Fc%3DAB12;end",
    );
  });
  it("has no such link on iPhone, where only the app's own menu can do it", () => {
    expect(openInBrowserHref("https://wecanwhen.app/app", "ios")).toBeNull();
    expect(openInBrowserHref("not a url", "android")).toBeNull();
  });
});
