import { describe, expect, it, vi } from "vitest";

const signInWithOtp = vi.hoisted(() => vi.fn());
vi.mock("./client", () => ({ cloud: () => Promise.resolve({ auth: { signInWithOtp } }) }));

import { friendly, resendWait, sendCode } from "./auth";

describe("resend wait", () => {
  it("one minute per address, only after a code really went out", async () => {
    signInWithOtp.mockResolvedValueOnce({ error: { message: "email rate limit exceeded", code: "over_email_send_rate_limit" } });
    await expect(sendCode("ann@example.com")).rejects.toThrow(/in an hour/);
    expect(resendWait("ann@example.com")).toBe(0);
    signInWithOtp.mockResolvedValueOnce({ error: null });
    await sendCode("ann@example.com");
    const now = Date.now();
    expect(resendWait("ann@example.com", now)).toBeGreaterThan(58);
    expect(resendWait("ann@example.com", now + 61_000)).toBe(0);
    expect(resendWait("ben@example.com", now)).toBe(0);
    expect(resendWait(null, now)).toBe(0);
  });
});

describe("friendly auth errors", () => {
  it("separates a bad address from a bad code", () => {
    expect(friendly("Email address \"x@y\" is invalid", "email_address_invalid")).toMatch(/email address/);
    expect(friendly("Token has expired or is invalid", "otp_expired")).toMatch(/code is wrong/);
  });
  it("explains rate limits", () => {
    expect(friendly("Request rate limit reached", "over_request_rate_limit")).toMatch(/wait a minute/);
  });
  it("tells one address asking again too soon from the app's hourly email limit", () => {
    expect(friendly("For security purposes, you can only request this after 37 seconds.", "over_email_send_rate_limit")).toMatch(/just sent you a code/);
    expect(friendly("email rate limit exceeded", "over_email_send_rate_limit")).toMatch(/in an hour/);
  });
  it("falls back to a generic message", () => {
    expect(friendly("fetch failed")).toMatch(/connection/);
  });
});
