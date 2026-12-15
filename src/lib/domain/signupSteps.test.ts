import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { SIGNUP_COUNT_ON, SIGNUP_STEPS } from "./signupSteps";
import { counterRequest, TOGETHER_STEPS } from "./togetherSteps";

describe("sign-up funnel steps (WCW-105)", () => {
  it("every sign-up step is a counter step the server accepts", () => {
    const sql = readFileSync("supabase/migrations/20261215210000_signup_counts.sql", "utf8");
    for (const s of SIGNUP_STEPS) {
      expect(TOGETHER_STEPS).toContain(s);
      expect(sql).toContain(`'${s}'`);
    }
  });

  it("sends only the step name", () => {
    const { init } = counterRequest({ url: "https://x.supabase.co", key: "sb_publishable_x" }, "signup_done");
    expect(JSON.parse(String(init.body))).toEqual({ p_step: "signup_done" });
    expect(init.credentials).toBe("omit");
  });

  it("stays off until the founders switch it on (privacy line + live migration)", () => {
    expect(SIGNUP_COUNT_ON).toBe(false);
  });
});
