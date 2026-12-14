"use client";
/**
 * Fire-and-forget Free Together counter (WCW-033). Sends only the step name,
 * once per step per page load, and only when cloud is configured. No cookies,
 * no storage, no IDs; failures are ignored so the feature never depends on it.
 */
import { parseCloudConfig } from "./cloud/config";
import { counterRequest, type TogetherStep } from "./domain/togetherSteps";

const config = parseCloudConfig(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
const sent = new Set<TogetherStep>();

export function countStep(step: TogetherStep): void {
  if (!config || typeof window === "undefined" || sent.has(step)) return;
  sent.add(step);
  try {
    const { url, init } = counterRequest(config, step);
    fetch(url, init).catch(() => {});
  } catch {}
}
