// WCW-198: the import count request carries only fixed-list values, never calendar content.
import { describe, expect, it } from "vitest";
import { IMPORT_COUNT_ON, importCountRequest, validCount, type ImportCount } from "./importCount";

const cfg = { url: "https://x.supabase.co", key: "sb_publishable_x" };
const c: ImportCount = { event: "import_completed", source: "ics", bucket: "10-49", weeks: 8, reason: "none", lang: "cs", device: "phone" };

describe("import counts", () => {
  it("sends only the fixed-list fields, no credentials or cookies", () => {
    const { url, init } = importCountRequest(cfg, c);
    expect(url).toBe("https://x.supabase.co/rest/v1/rpc/count_import_event");
    expect(Object.keys(JSON.parse(init.body as string)).sort()).toEqual(["p_bucket", "p_device", "p_event", "p_lang", "p_reason", "p_source", "p_weeks"]);
    expect(init.credentials).toBe("omit");
  });
  it("refuses anything outside the lists (a title can't ride along)", () => {
    expect(validCount({ ...c, source: "Dentist.ics" as never })).toBe(false);
    expect(validCount({ ...c, weeks: 9 as never })).toBe(false);
    expect(() => importCountRequest(cfg, { ...c, bucket: "17" as never })).toThrow();
  });
  it("is on since the privacy sentence was approved and published", () => {
    expect(IMPORT_COUNT_ON).toBe(true);
  });
});
