/**
 * Homepage demo (Muse queue item 8, P0-3, WCW-195): the landing shows the mechanism in
 * 20 seconds. Hook 1: an example group chat ("47 messages", labelled as an example, never a
 * measured number) collapses into one link. Hook 2: the overlap reveal. The visitor taps the
 * evenings they're free; the example partner's answer stays sealed until then, exactly like a
 * real Free Together link, where nothing of theirs shows until both have answered.
 *
 * A/B (kill rule: demo arm visitor→link below control after ≥500 visitors per arm → revert):
 * each landing load is put in one arm, demo or control, on the device and in memory only
 * (no cookie, no storage, no id). The arm rides along on the landing's /t links as ?ab=,
 * so a link made on /t is counted for the arm that sent the visitor there.
 *
 * Switch NEXT_PUBLIC_LANDING_DEMO: "ab" (default, 50/50), "on" (everyone sees the demo),
 * "off" (nobody does: the landing is exactly as before). ?lp=demo / ?lp=control on the
 * landing URL forces an arm for previews, audits and tests; forced loads are not counted.
 * No framework imports.
 */

export type DemoMode = "ab" | "on" | "off";
export type DemoArm = "demo" | "control";

export function demoMode(flag: string | undefined): DemoMode {
  const v = (flag ?? "").trim().toLowerCase();
  if (v === "off" || v === "0" || v === "false") return "off";
  if (v === "on" || v === "1" || v === "true" || v === "all") return "on";
  return "ab";
}

/** The arm for one landing load. `roll` is a number in [0, 1). A forced arm wins. */
export function pickArm(mode: DemoMode, roll: number, forced?: string | null): DemoArm {
  if (forced === "demo" || forced === "control") return forced;
  if (mode === "off") return "control";
  if (mode === "on") return "demo";
  return roll < 0.5 ? "demo" : "control";
}

export const isArm = (v: unknown): v is DemoArm => v === "demo" || v === "control";

/** Counter steps, per arm. Keep in step with togetherSteps.ts and the migration. */
export const ARM_SEEN = { demo: "demo_seen", control: "control_seen" } as const;
export const ARM_CTA = { demo: "cta_demo", control: "cta_control" } as const;
export const ARM_LINK = { demo: "link_made_demo", control: "link_made_control" } as const;
export const DEMO_STEPS = ["demo_seen", "control_seen", "demo_start", "demo_complete", "cta_demo", "cta_control", "link_made_demo", "link_made_control"] as const;

/** The /t link with the arm on it (keeps any other query and the hash). */
export function withArm(href: string, arm: DemoArm): string {
  const [path, hash = ""] = href.split("#");
  const [base, query = ""] = path.split("?");
  const q = new URLSearchParams(query);
  q.set("ab", arm);
  return `${base}?${q.toString()}${hash ? `#${hash}` : ""}`;
}

/**
 * The example partner's free evenings, Monday to Sunday (fictional). Thursday is free so the
 * hook line ("Thursday, 19:00") is what most visitors land on; Tuesday and Saturday give other
 * picks an overlap too; Monday, Wednesday, Friday and Sunday are their shifts.
 */
export const PARTNER_FREE: readonly boolean[] = [false, true, false, true, false, true, false];

/** The hour the demo proposes for an evening together. */
export const DEMO_HOUR = "19:00";

/** Days both are free (indexes 0 = Monday … 6 = Sunday). */
export function overlap(mine: readonly boolean[], theirs: readonly boolean[] = PARTNER_FREE): number[] {
  const out: number[] = [];
  for (let i = 0; i < 7; i++) if (mine[i] && theirs[i]) out.push(i);
  return out;
}

/** The best bet: the earliest shared evening of the week, or null when there is none. */
export function bestBet(mine: readonly boolean[], theirs: readonly boolean[] = PARTNER_FREE): number | null {
  const both = overlap(mine, theirs);
  return both.length ? both[0] : null;
}
