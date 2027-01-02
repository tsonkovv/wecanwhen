/**
 * Free Together funnel steps (WCW-033, WCW-D49). The browser reports only the
 * step name to the aggregate counter: never a name, the week, the link, an ID
 * or anything else. Keep this list in step with
 * supabase/migrations/20261214070000_together_counter.sql, 20261215010000_together_shift_steps.sql
 * 20261215130000_channel_counts.sql, 20261215210000_signup_counts.sql, 20261219160100_app_funnel.sql, 20261220060000_loop_metrics.sql, 20261220070000_recipient_moment.sql, 20261220090000_plan_intent.sql, 20261220110000_full_funnel.sql 20261220131349_landing_demo.sql, 20261220170000_weekly_streak.sql, 20261220190000_limit_hits.sql, 20261220210000_sample_templates.sql and 20261221090000_install_after_aha.sql, 20261230090500_wave1_counts.sql, 20261230190000_group_links.sql.
 * No framework imports.
 */
export const TOGETHER_STEPS = ["link_made", "link_sent", "link_opened", "answered", "result_shared", "card_saved", "kept", "shifts_viewed", "shifts_link_made",
  // WCW-079 channel steps: a visit that arrived from a channel, and a sign-up finished in that same visit.
  "from_tiktok", "from_instagram", "from_facebook", "from_reddit", "from_youtube", "from_search", "from_plan", "from_card",
  "join_tiktok", "join_instagram", "join_facebook", "join_reddit", "join_youtube", "join_search", "join_plan", "join_card",
  // WCW-080 search intent pages: the page was opened.
  "page_groups", "page_trips", "page_groceries", "page_couples",
  // WCW-105 sign-up funnel (T-030): "Create your free account" tapped, code emailed, account made, first shared space.
  "signup_cta", "signup_code_sent", "signup_done", "signup_space",
  // WCW-158 app funnel (T-069): first plan on a device, a plan marked as kept, a Free Together nudge sent.
  "first_plan", "plan_kept", "link_nudged",
  // Roadmap 2026-12-20 Batch A loop metrics: 10-second answer (A1), rota autofill and rescued plans (A2),
  // countdown seen once a day, overlap shown and turned into a plan (A3).
  "answer_fast", "answer_chips", "answer_resumed", "rota_autofilled", "plan_rescued", "today_open", "overlap_shown", "plan_from_overlap",
  // P0-1 recipient moment: time to answer in buckets, best bet planned from the result, link kept going.
  "answer_under_30s", "answer_under_60s", "answer_slow", "result_planned", "link_extended",
  // WCW-184 plan intent (Muse P0-2): pricing seen, a plan picked, the sign-up gate shown and finished with a paid plan,
  // the checkout summary seen (and seen with a plan carried from pricing). Off until PLAN_COUNT_ON (domain/planCount.ts).
  "pricing_view", "plan_free", "plan_monthly", "plan_annual", "plan_lifetime", "intent_gate", "intent_signup_done", "checkout_view", "intent_checkout_view",
  // WCW-186 full funnel (T-080): a visit, every new plan, the Sunday minute shown / used, a shift pattern saved.
  // Off until FUNNEL_COUNT_ON (domain/funnelCount.ts).
  "visit", "plan_made", "sunday_shown", "sunday_planned", "rota_saved",
  // WCW-195 homepage demo A/B (Muse P0-3): landing seen per arm, demo started / revealed, a tap on a
  // /t link per arm, a link made on /t per arm. Off until FUNNEL_COUNT_ON (domain/landingDemo.ts).
  "demo_seen", "control_seen", "demo_start", "demo_complete", "cta_demo", "cta_control", "link_made_demo", "link_made_control",
  // WCW-199 weekly streak (Muse item 9): the streak row seen (once a day), seen while a quiet week is covered,
  // a covered week repaired by a kept plan, a milestone (2/4/8/12) reached, thanks sent to the other person,
  // the month's recap picture shared. Off until FUNNEL_COUNT_ON.
  "streak_view", "streak_frozen", "streak_repaired", "streak_milestone", "kudos", "recap_share",
  // WCW-201 limit hits (WCW-D120, metered-limits spec PR 1): "New space" tapped while already running the Free
  // shared spaces, a person not added because the Free space is full. Once per page load, off until FUNNEL_COUNT_ON.
  "limit_hit_space_cap", "limit_hit_member_cap",
  // WCW-204 sample + templates (Muse item 13): the example overlap seen, "Make my own link" from it, a week filled
  // from a rota template, an idea picked from what matched the typed text. Off until FUNNEL_COUNT_ON.
  "sample_view", "sample_convert", "template_use", "idea_search",
  // WCW-205 install after the aha (Muse item 14): the Home Screen offer shown / opened, the app installed
  // (once per device), and the week-4 return of a device split by installed or browser. Off until FUNNEL_COUNT_ON.
  "install_offer_shown", "install_offer_tap", "app_installed", "w4_back_installed", "w4_back_browser",
  // WCW-259 Wave 1: a typed line read and shown as a card, that card added, another person's question answered, a lighter
  // day shown / taken, something ticked off on Today, the week's picture sent. Off until WAVE1_COUNT_ON (domain/waveCount.ts).
  "drop_created", "drop_confirmed", "partner_answered", "low_battery_proposed", "low_battery_accepted", "score_tick", "week_picture_shared",
  // WCW-263 groups on a free-time link: the third and the fourth person in one link, a link made by somebody who answered one.
  "three_in", "four_in", "own_link"] as const;
export type TogetherStep = (typeof TOGETHER_STEPS)[number];

export const isTogetherStep = (s: unknown): s is TogetherStep => typeof s === "string" && (TOGETHER_STEPS as readonly string[]).includes(s);

/** The one request the counter sends. Pure, so it can be tested without a network. */
export function counterRequest(cfg: { url: string; key: string }, step: TogetherStep): { url: string; init: RequestInit } {
  if (!isTogetherStep(step)) throw new Error("unknown step");
  const headers: Record<string, string> = { "Content-Type": "application/json", apikey: cfg.key };
  // Legacy anon keys are JWTs and also go in Authorization; new publishable keys must not.
  if (cfg.key.startsWith("eyJ")) headers.Authorization = `Bearer ${cfg.key}`;
  return {
    url: `${cfg.url}/rest/v1/rpc/count_together_step`,
    init: { method: "POST", headers, body: JSON.stringify({ p_step: step }), keepalive: true, credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store" },
  };
}
