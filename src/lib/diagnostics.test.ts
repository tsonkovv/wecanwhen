import { describe, expect, it } from "vitest";
import { isThisRelease } from "./diagnostics";

// WCW-231: a page asks for no update when the waiting worker is of the release it already runs.
describe("isThisRelease", () => {
  const worker = "0.7.1-9896da63b6bb82bc"; // as scripts/stamp-release.mjs names it

  it("knows the worker of the page's own release", () => {
    expect(isThisRelease(worker, "0.7.1")).toBe(true);
    expect(isThisRelease("0.0.0-ci.412-9896da63b6bb82bc", "0.0.0-ci.412")).toBe(true);
  });

  it("another release is another release, also when its number starts the same", () => {
    expect(isThisRelease(worker, "0.7.0")).toBe(false);
    expect(isThisRelease("0.7.10-9896da63b6bb82bc", "0.7.1")).toBe(false);
    expect(isThisRelease("0.7.1-9896da63b6bb82bc", "0.7.10")).toBe(false);
    expect(isThisRelease("0.0.0-dev-9896da63b6bb82bc", "dev")).toBe(false);
  });

  it("no answer, or a name that no release has, is no", () => {
    expect(isThisRelease(null, "0.7.1")).toBe(false);
    expect(isThisRelease("unstamped", "unstamped")).toBe(false);
    expect(isThisRelease(`${worker}-next`, "0.7.1")).toBe(false);
  });
});
