import { describe, expect, it } from "vitest";
import { eventOfStep, PH_EVENTS, POSTHOG_HOST, POSTHOG_ON, posthogLive, scrubEvent, scrubText, surfaceOf, validKey, parseConsent } from "./posthog";

describe("PostHog Phase 1a (WCW-193)", () => {
  it("is live only with the switch (or a preview) AND a project key, and only ever the EU host", () => {
    expect(POSTHOG_ON).toBe(true); // Plamen's legal yes 2026-12-20
    expect(posthogLive(undefined, false)).toBe(false); // switch on, no key in the build: off
    expect(posthogLive("", false)).toBe(false);
    expect(posthogLive("phc_abcdEFGH1234", false)).toBe(true);
    expect(posthogLive("phc_abcdEFGH1234", false, false)).toBe(false); // rollback
    expect(posthogLive("phc_abcdEFGH1234", true, false)).toBe(true); // preview build
    expect(POSTHOG_HOST).toBe("https://eu.i.posthog.com");
  });

  it("maps exactly the seven funnel steps", () => {
    const mapped = ["visit", "link_made", "answered", "overlap_shown", "plan_made", "checkout_view"].map(eventOfStep);
    expect(mapped).toEqual(PH_EVENTS.filter((e) => e !== "signup_started"));
    for (const s of ["link_opened", "signup_done", "result_planned", "toString", "__proto__", "from_tiktok"]) expect(eventOfStep(s)).toBeNull();
  });

  it("cuts addresses to a surface", () => {
    expect(surfaceOf("/")).toBe("landing");
    expect(surfaceOf("/cs")).toBe("landing");
    expect(surfaceOf("/t")).toBe("t");
    expect(surfaceOf("/t.html")).toBe("t");
    expect(surfaceOf("/app/find-time")).toBe("app");
    expect(surfaceOf("/app/pro")).toBe("pricing");
    expect(surfaceOf("/shifts")).toBe("intent_page");
    expect(surfaceOf("/privacy")).toBe("legal");
    expect(surfaceOf("/whatever")).toBe("other");
  });

  it("drops every property outside the allow-list and rewrites the URL", () => {
    const ev = scrubEvent(
      {
        event: "link_created",
        properties: {
          surface: "t", lang: "cs", device: "phone", channel: "direct", medium: "none", campaign: "none",
          name: "Alex", email: "a@b.cz", $current_url: "https://wecanwhen.app/t#w=2026-12-21&p=Alex.111", $referrer: "https://instagram.com/x",
          $screen_width: 390, $raw_user_agent: "x", $set: { email: "a@b.cz" }, distinct_id: "abc", token: "phc_x",
        },
        $set: { email: "a@b.cz" },
      },
      "t",
    );
    expect(ev).not.toBeNull();
    const p = ev!.properties as Record<string, unknown>;
    expect(p.$current_url).toBe("https://wecanwhen.app/t");
    expect(p.$pathname).toBe("/t");
    expect(p.$geoip_disable).toBe(true);
    expect(p.$process_person_profile).toBe(false);
    for (const k of ["name", "email", "$referrer", "$screen_width", "$raw_user_agent", "$set"]) expect(p).not.toHaveProperty(k);
    expect(ev).not.toHaveProperty("$set");
    expect(JSON.stringify(ev)).not.toMatch(/Alex|a@b\.cz|instagram/);
  });

  it("drops events that are not ours (pageviews, autocapture, identify)", () => {
    for (const e of ["$pageview", "$autocapture", "$identify", "$pageleave", "$set", "$snapshot", "custom"]) expect(scrubEvent({ event: e, properties: {} }, "app")).toBeNull();
    expect(scrubEvent(null, "app")).toBeNull();
  });

  it("scrubs errors: emails, numbers, link fragments, keys and source", () => {
    expect(scrubText("Failed for jana.novak@example.cz at +420 777 123 456")).toBe("Failed for [email] at [number]");
    expect(scrubText("GET https://wecanwhen.app/t?x=1#w=2026&p=Alex failed")).toBe("GET https://wecanwhen.app/t failed");
    expect(scrubText("token eyJhbGciOi.eyJzdWIiOi.abc123 sk_live_abc")).toBe("token [key] [key]");
    const ev = scrubEvent(
      {
        event: "$exception",
        properties: {
          $exception_list: [{ type: "TypeError", value: "x for a@b.cz", stacktrace: { type: "raw", frames: [{ filename: "https://wecanwhen.app/_next/a.js?v=1", function: "f", lineno: 1, colno: 2, context_line: "const email = 'a@b.cz'", vars: { pw: 1 } }] } }],
        },
      },
      "app",
    );
    const s = JSON.stringify(ev);
    expect(s).not.toMatch(/a@b\.cz|context_line|vars|\?v=1/);
    expect(s).toMatch(/TypeError/);
  });

  it("needs a real-looking project key and a clear consent", () => {
    expect(validKey(undefined)).toBe(false);
    expect(validKey("")).toBe(false);
    expect(validKey("phc_abcdEFGH1234")).toBe(true);
    expect(validKey("sk_live_abc")).toBe(false);
    expect(parseConsent("yes")).toBe("yes");
    expect(parseConsent("no")).toBe("no");
    expect(parseConsent("maybe")).toBeNull();
  });
});
