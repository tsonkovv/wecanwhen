"use client";
/**
 * Fire-and-forget Free Together counter (WCW-033). Sends only the step name,
 * once per step per page load, and only when cloud is configured. No cookies,
 * no storage, no IDs; failures are ignored so the feature never depends on it.
 */
import { parseCloudConfig } from "./cloud/config";
import { counterRequest, type TogetherStep } from "./domain/togetherSteps";
import { FUNNEL_COUNT_ON } from "./domain/funnelCount";
import { WAVE1_COUNT_ON, type Wave1Step } from "./domain/waveCount";
import { countSegment } from "./funnelCount";
import { trackStep } from "./posthog";
import { isAhaStep } from "./domain/install";
import { markAha } from "./installAha";

const config = parseCloudConfig(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
const sent = new Set<TogetherStep>();

/** `repeat`: count every time (each new plan), not once per page load. */
export function countStep(step: TogetherStep, repeat = false): void {
  if (typeof window === "undefined" || (!repeat && sent.has(step))) return;
  sent.add(step);
  // WCW-205: an overlap seen or a plan made from one / kept is the moment the Home Screen may be offered.
  if (isAhaStep(step)) markAha();
  // WCW-193: seven of the steps also go to PostHog EU, only after a yes on the consent card (off until POSTHOG_ON).
  trackStep(step);
  if (!config) return;
  try {
    const { url, init } = counterRequest(config, step);
    fetch(url, init).catch(() => {});
  } catch {}
  // WCW-186: the key steps also get a number split by language, device class and channel (off until FUNNEL_COUNT_ON).
  countSegment(step);
}

type FunnelStep = Extract<TogetherStep, "visit" | "plan_made" | "sunday_shown" | "sunday_planned" | "rota_saved"
  | "streak_view" | "streak_frozen" | "streak_repaired" | "streak_milestone" | "kudos" | "recap_share"
  | "limit_hit_space_cap" | "limit_hit_member_cap"
  | "install_offer_shown" | "install_offer_tap" | "app_installed" | "w4_back_installed" | "w4_back_browser">;

/** The full-funnel steps (WCW-186): counted only once FUNNEL_COUNT_ON, with their privacy paragraph. */
export function countFunnelStep(step: FunnelStep): void {
  if (FUNNEL_COUNT_ON) countStep(step, step === "plan_made" || step === "kudos" || step === "recap_share");
}

/** Wave 1 steps (WCW-259): every time one happens, once WAVE1_COUNT_ON. */
export function countWave1(step: Wave1Step): void {
  if (FUNNEL_COUNT_ON && WAVE1_COUNT_ON) countStep(step, true);
}
