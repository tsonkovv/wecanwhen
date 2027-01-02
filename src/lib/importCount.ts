"use client";
/** Sends one aggregate import count (WCW-198, src/lib/domain/importCount.ts). Failures are ignored. */
import { parseCloudConfig } from "./cloud/config";
import { FUNNEL_COUNT_ON } from "./domain/funnelCount";
import { IMPORT_COUNT_ON, importCountRequest, type ImportCount } from "./domain/importCount";
import { segmentNow } from "./funnelCount";

const config = parseCloudConfig(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);

export function countImport(c: Omit<ImportCount, "lang" | "device" | "source" | "bucket" | "weeks" | "reason"> & Partial<Pick<ImportCount, "source" | "bucket" | "weeks" | "reason">>): void {
  if (!IMPORT_COUNT_ON || !FUNNEL_COUNT_ON || !config || typeof window === "undefined") return;
  try {
    const seg = segmentNow();
    const { url, init } = importCountRequest(config, { source: "none", bucket: "none", weeks: 0, reason: "none", ...c, lang: seg.lang, device: seg.device });
    fetch(url, init).catch(() => {});
  } catch {}
}
