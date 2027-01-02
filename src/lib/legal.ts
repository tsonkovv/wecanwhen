/**
 * Facts the privacy policy and terms need that only the founder can give (T-015).
 * Fill a value here once and both pages pick it up. A null value is left out of the
 * pages cleanly (no placeholder); filling it brings the sentence back. Never invent these.
 * Until `lawyerReviewed` is true the pages stay out of search engines.
 */
export const LEGAL = {
  /** Legal name of the operating company, e.g. "Example s.r.o.". */
  /** WeCanWhen: operator name chosen by Plamen 2026-12-19 (Phase 0). Replace with the registered legal name once there is one. */
  companyName: "WeCanWhen" as string | null,
  /** Registered office address. */
  address: null as string | null,
  /** Company registration number (IČO in Czechia) and the register it is in. */
  registration: null as string | null,
  /** VAT number, or "not VAT registered". */
  vat: null as string | null,
  /** Country whose law governs the terms, e.g. "the Czech Republic". */
  governingLaw: null as string | null,
  /** Lead data protection authority, e.g. "the Office for Personal Data Protection (ÚOOÚ), Czech Republic, www.uoou.gov.cz". */
  authority: null as string | null,
  /** Minimum age to create an account on your own (GDPR art. 8 lets each country set 13–16). */
  minimumAge: null as number | null,
  /** Checked 2026-12-16: Supabase Auth logs in to the Hostinger mailbox hello@wecanwhen.app over SMTP (sender = login, Hostinger refuses any other From). */
  /** Who sends the sign-in code emails, e.g. "Hostinger (our mailbox provider), through Supabase". */
  emailSender: "Hostinger, our email provider, from hello@wecanwhen.app" as string | null,
  /** Hostinger support article "How long Hostinger keeps website access logs": up to 7 days. */
  /** How long Hostinger keeps website access logs, e.g. "30 days". */
  hostingLogRetention: "up to 7 days" as string | null,
  /** WCW-D91 (2026-12-16): our own nightly encrypted backups (private brain repo, tools/db-backup), each deleted after 30 days. */
  /** How long database backups are kept, e.g. "7 days" (depends on the Supabase plan). */
  backupRetention: "encrypted copies, each deleted after 30 days, so data you delete is gone from backups within 30 days" as string | null,
  /** Out-of-court consumer dispute body, e.g. "the Czech Trade Inspection Authority (ČOI), adr.coi.cz". */
  adrBody: null as string | null,
  /** Proposed by Claude (T-033), founder to confirm. */
  /** How long support and privacy emails are kept after the matter is closed, e.g. "12 months". */
  supportRetention: "12 months" as string | null,
  /** Date these texts take effect, e.g. "16 December 2026". */
  effectiveDate: null as string | null,
  /** Set true only after a lawyer has read both pages. */
  // With true, the X-Robots-Tag block in public/.htaccess goes too (htaccess.test.mjs says so).
  lawyerReviewed: false,
};

type Key = Exclude<keyof typeof LEGAL, "lawyerReviewed">;

const LABELS: Record<Key, string> = {
  companyName: "company legal name",
  address: "registered address",
  registration: "registration number and register",
  vat: "VAT number",
  governingLaw: "governing law country",
  authority: "lead data protection authority",
  minimumAge: "minimum age",
  emailSender: "sign-in email sender",
  hostingLogRetention: "web server log retention",
  backupRetention: "backup retention",
  adrBody: "consumer dispute (ADR) body",
  supportRetention: "support email retention",
  effectiveDate: "effective date",
};

/** The value, or null when not given yet: pages then leave that sentence out (Plamen, 2026-12-15). */
export function fact(key: Key): string | null {
  const v = LEGAL[key];
  return v === null || v === "" ? null : String(v);
}

/** Labels of the facts still missing, in page order (for the PR and T-015 checklists). */
export function missingLegalFacts(): string[] {
  return (Object.keys(LABELS) as Key[]).filter((k) => fact(k) === null).map((k) => LABELS[k]);
}

/** Pages stay out of search engines until a lawyer has read them. No banner is shown. */
export const legalNoIndex = !LEGAL.lawyerReviewed;
