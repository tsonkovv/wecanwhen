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
    const sql = readFileSync("supabase/migrations/20261214070000_together_counter.sql", "utf8");
    const lists = [...sql.matchAll(/in \(('link_made'[^)]*)\)/g)].map((m) => m[1].replace(/'/g, "").split(/,\s*/));
    expect(lists.length).toBe(2);
    for (const l of lists) expect(l).toEqual([...TOGETHER_STEPS]);
  });
});
