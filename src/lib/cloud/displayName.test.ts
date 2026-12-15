import { describe, expect, it } from "vitest";
import { isEmailName, pickProfileName } from "./displayName";

describe("email-derived names (founder report: Good morning, tsonkov.)", () => {
  it("spots the email's local part exactly as the server stores it", () => {
    expect(isEmailName("tsonkov", "tsonkov@example.com")).toBe(true);
    expect(isEmailName("tsonkov ", "tsonkov@example.com")).toBe(true);
    expect(isEmailName("Robin", "robin@example.com")).toBe(false); // a typed name, kept
    expect(isEmailName("Alex", "tsonkov@example.com")).toBe(false);
    expect(isEmailName("tsonkov", null)).toBe(false);
  });
  it("keeps a name typed on the device over the fallback and sends it up", () => {
    expect(pickProfileName("tsonkov", "Alex", "tsonkov@example.com")).toEqual({ name: "Alex", push: true });
  });
  it("shows no name rather than the email part", () => {
    expect(pickProfileName("tsonkov", "", "tsonkov@example.com")).toEqual({ name: "", push: false });
    expect(pickProfileName("tsonkov", "tsonkov", "tsonkov@example.com")).toEqual({ name: "", push: false });
  });
  it("a typed name that happens to match the email, capitalised, is kept", () => {
    expect(pickProfileName(null, "Robin", "robin@example.com")).toEqual({ name: "Robin", push: false });
  });
  it("a real server name wins as before", () => {
    expect(pickProfileName("Sam", "Alex", "tsonkov@example.com")).toEqual({ name: "Sam", push: false });
  });
});
