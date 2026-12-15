/**
 * Facts the privacy policy and terms need that only the founder can give (T-015).
 * Fill a value here once and both pages pick it up. While any value is null, or
 * `lawyerReviewed` is false, the pages show the "Draft" note and stay out of search.
 * Never invent these: an empty value renders as a visible [blank].
 */
export const LEGAL = {
  /** Legal name of the operating company, e.g. "Example s.r.o.". */
  companyName: null as string | null,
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
  /** Checked 2026-12-15: Supabase Auth logs in to this Hostinger mailbox over SMTP (Hostinger mail access log). */
  /** Who sends the sign-in code emails, e.g. "Hostinger (our mailbox provider), through Supabase". */
  emailSender: "Hostinger, our email provider, from no-reply@wecanwhen.app" as string | null,
  /** Hostinger support article "How long Hostinger keeps website access logs": up to 7 days. */
  /** How long Hostinger keeps website access logs, e.g. "30 days". */
  hostingLogRetention: "up to 7 days" as string | null,
  /** Supabase Free plan (checked 2026-12-15) has no automatic backups; Pro keeps 7 daily ones. Update if WCW-D30 buys backups. */
  /** How long database backups are kept, e.g. "7 days" (depends on the Supabase plan). */
  backupRetention: "none on our current database plan; if we turn on daily backups, each one expires within 7 days" as string | null,
  /** Out-of-court consumer dispute body, e.g. "the Czech Trade Inspection Authority (ČOI), adr.coi.cz". */
  adrBody: null as string | null,
  /** Proposed by Claude (T-033), founder to confirm. */
  /** How long support and privacy emails are kept after the matter is closed, e.g. "12 months". */
  supportRetention: "12 months" as string | null,
  /** Date these texts take effect, e.g. "16 December 2026". */
  effectiveDate: null as string | null,
  /** Set true only after a lawyer has read both pages. */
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

/** The value, or "[label]" so a missing fact is visible on the page. */
export function legal(key: Key): string {
  const v = LEGAL[key];
  return v === null || v === "" ? `[${LABELS[key]}]` : String(v);
}

/** Labels of the facts still missing, in page order. */
export function missingLegalFacts(): string[] {
  return (Object.keys(LABELS) as Key[]).filter((k) => LEGAL[k] === null || LEGAL[k] === "").map((k) => LABELS[k]);
}

/** True while the pages must keep the Draft note and stay out of search engines. */
export const legalDraft = missingLegalFacts().length > 0 || !LEGAL.lawyerReviewed;
