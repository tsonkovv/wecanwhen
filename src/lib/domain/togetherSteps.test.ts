import { describe, expect, it } from "vitest";
import { counterRequest, isTogetherStep, TOGETHER_STEPS } from "./togetherSteps";
import { readFileSync } from "node:fs";

const cfg = { url: "https://example.supabase.co", key: "sb_publishable_test" };

describe("Free Together counter request", () => {
  it("posts only the step name to the RPC", () => {
    const { url, init } = counterRequest(cfg, "answered");
    expect(url).toBe("https://example.supabase.co/rest/v1/rpc/count_together_step");
    expect(JSON.parse(init.body as string)).toEqual({ p_step: "answered" });
    expect(init.credentials).toBe("omit");
    expect(init.referrerPolicy).toBe("no-referrer");
  });
  it("sends a publishable key only as apikey", () => {
    const h = counterRequest(cfg, "kept").init.headers as Record<string, string>;
    expect(h.apikey).toBe(cfg.key);
    expect(h.Authorization).toBeUndefined();
  });
  it("also sends a legacy anon JWT as a bearer token", () => {
    const h = counterRequest({ ...cfg, key: "eyJabc.def.ghi" }, "kept").init.headers as Record<string, string>;
    expect(h.Authorization).toBe("Bearer eyJabc.def.ghi");
  });
  it("refuses unknown steps", () => {
    expect(isTogetherStep("evil")).toBe(false);
    expect(() => counterRequest(cfg, "evil" as never)).toThrow();
  });
  it("matches the steps the database accepts", () => {
    const parse = (f: string) =>
      [...readFileSync(`supabase/migrations/${f}`, "utf8").matchAll(/in \(('link_made'[^)]*)\)/g)].map((m) =>
        m[1].replace(/'/g, "").split(/,\s*/),
      );
    // The first migration accepted the original loop steps; the newest one accepts every step.
    const first = parse("20261214070000_together_counter.sql");
    expect(first.length).toBe(2);
    for (const l of first) expect(TOGETHER_STEPS.slice(0, l.length)).toEqual(l);
    const latest = parse("20261215010000_together_shift_steps.sql");
    expect(latest.length).toBe(2);
    for (const l of latest) expect(l).toEqual([...TOGETHER_STEPS]);
  });
});
