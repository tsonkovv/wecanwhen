import { describe, expect, it } from "vitest";
import { normalizeCode, normalizeEmail, parseCloudConfig } from "./config";

describe("parseCloudConfig", () => {
  it("is off unless both values are set", () => {
    expect(parseCloudConfig(undefined, undefined)).toBeNull();
    expect(parseCloudConfig("https://x.supabase.co", "")).toBeNull();
    expect(parseCloudConfig("", "sb_publishable_abc")).toBeNull();
  });
  it("accepts https and normalises to the origin", () => {
    expect(parseCloudConfig("https://x.supabase.co/", " sb_publishable_abc ")).toEqual({ url: "https://x.supabase.co", key: "sb_publishable_abc" });
  });
  it("rejects plain http except for local development", () => {
    expect(parseCloudConfig("http://x.supabase.co", "k")).toBeNull();
    expect(parseCloudConfig("http://127.0.0.1:54321", "k")).toEqual({ url: "http://127.0.0.1:54321", key: "k" });
    expect(parseCloudConfig("not a url", "k")).toBeNull();
  });
  it("refuses secret keys so they can never ship to a browser", () => {
    expect(parseCloudConfig("https://x.supabase.co", "sb_secret_abc")).toBeNull();
    const jwt = (role: string) => `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ role })).toString("base64url")}.sig`;
    expect(parseCloudConfig("https://x.supabase.co", jwt("anon"))).not.toBeNull();
    expect(parseCloudConfig("https://x.supabase.co", jwt("service" + "_role"))).toBeNull();
    expect(parseCloudConfig("https://x.supabase.co", "eyJnot-a-jwt")).toBeNull();
  });
});

describe("normalizeEmail / normalizeCode", () => {
  it("normalises emails", () => {
    expect(normalizeEmail("  Pat@Example.COM ")).toBe("pat@example.com");
    expect(normalizeEmail("pat@example")).toBeNull();
    expect(normalizeEmail("pat example.com")).toBeNull();
  });
  it("accepts 6–10 digit codes, ignoring spaces", () => {
    expect(normalizeCode("123 456")).toBe("123456");
    expect(normalizeCode("12345")).toBeNull();
    expect(normalizeCode("12345a")).toBeNull();
  });
});
