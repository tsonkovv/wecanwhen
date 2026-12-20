import { afterEach, describe, expect, it, vi } from "vitest";

// WCW-186: a new plan counts every time, other funnel steps once per page load.
async function load() {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
  const fetch = vi.fn(() => Promise.resolve(new Response(null, { status: 204 })));
  vi.stubGlobal("fetch", fetch);
  vi.stubGlobal("window", { sessionStorage: new Map() });
  const mod = await import("./togetherCount");
  const sent = () => fetch.mock.calls.map((c) => JSON.parse((c as unknown as [string, RequestInit])[1].body as string).p_step);
  return { ...mod, sent };
}
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("full-funnel steps in the browser", () => {
  it("counts every new plan, and other steps once per page load", async () => {
    const { countFunnelStep, sent } = await load();
    countFunnelStep("plan_made");
    countFunnelStep("plan_made");
    countFunnelStep("sunday_shown");
    countFunnelStep("sunday_shown");
    countFunnelStep("sunday_planned");
    countFunnelStep("rota_saved");
    expect(sent()).toEqual(["plan_made", "plan_made", "sunday_shown", "sunday_planned", "rota_saved"]);
  });
});
