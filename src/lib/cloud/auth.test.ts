import { describe, expect, it } from "vitest";
import { friendly } from "./auth";

describe("friendly auth errors", () => {
  it("separates a bad address from a bad code", () => {
    expect(friendly("Email address \"x@y\" is invalid", "email_address_invalid")).toMatch(/email address/);
    expect(friendly("Token has expired or is invalid", "otp_expired")).toMatch(/code is wrong/);
  });
  it("explains rate limits", () => {
    expect(friendly("email rate limit exceeded", "over_email_send_rate_limit")).toMatch(/wait a minute/);
  });
  it("falls back to a generic message", () => {
    expect(friendly("fetch failed")).toMatch(/connection/);
  });
});
