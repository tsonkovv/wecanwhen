/**
 * Sign-up funnel steps (WCW-105, WCW-D84). The founders' switch: counting
 * changes what the privacy page says, so nothing is counted until this is true
 * and 20261215210000_signup_counts.sql is applied on live. The privacy
 * paragraph follows the same switch. No framework imports.
 * On since 2026-12-15: Plamen approved the privacy paragraph and switch-on,
 * Emilov approved the live migration (applied 23:08 UTC).
 */
export const SIGNUP_COUNT_ON = true;

export const SIGNUP_STEPS = ["signup_cta", "signup_code_sent", "signup_done", "signup_space"] as const;
export type SignupStep = (typeof SIGNUP_STEPS)[number];
