import { afterEach, describe, expect, it, vi } from "vitest";
import { billingEnv } from "../billing";
import { agentFacts } from "./facts";

afterEach(() => vi.unstubAllEnvs());

describe("public facts for AI agents (WCW-264)", () => {
  it("says Pro is on sale exactly when the website does", () => {
    for (const on of ["true", "false"]) for (const url of ["https://e2e-test.supabase.co", ""]) {
      vi.stubEnv("NEXT_PUBLIC_BILLING_ENABLED", on);
      vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", url);
      vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
      expect(agentFacts().plans.pro.canBeBoughtNow).toBe(billingEnv().enabled);
    }
  });
  it("leaves no placeholder in an answer", () => {
    for (const h of agentFacts().help) expect(h.a).not.toMatch(/[{}]/);
  });
});
