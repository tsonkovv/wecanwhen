# Phase 0 — audit, gaps and risks (Developer agent)
13 December 2026 · input: founder kit v3 · **no production repository attached**

## What was audited
Founder kit v3: product contract v2.0, brand guide v2.0, developer, CEO and social briefs, governance files, tokens, icons, canonical UI reference, and the original app screenshots (`reference/original-screens`). The kit has no application code, schema, data or credentials.

## Blocker (P0)
**The original Czech household app is not available.** The screenshots show a working app (Czech UI, dark theme, shared shift timeline, "Společné volno", shopping, notes, daily photo, Domů/Nákup nav). The brief requires preserving its features and data. Until its repository, schema and hosting are attached I cannot:
- choose between extending that stack and the greenfield ADR below,
- plan the data migration (dry run, rollback, legacy entitlement D005),
- list existing features exactly.

This scaffold is therefore **greenfield and disposable where it conflicts with the real stack**. The domain modules (`src/lib/domain`) are framework-free and portable.

## Gaps and contradictions in the contract (decision needed)
| # | Issue | Proposal | Owner |
|---|---|---|---|
| G1 | The past-due grace period isn't defined. | 7 days after period end (`PAST_DUE_GRACE_MS`), then premium writes stop. Data is kept. | CEO → founder |
| G2 | Trial eligibility isn't defined (per customer? per space? after a refund?). | One trial per Stripe customer, ever. Annual plan only. | CEO → founder |
| G3 | The UK annual price saves ~37% (£29.99 vs 12 × £3.99 = £47.88). EU, US and CZ save ~33%. The contract says "no misleading savings". | Show the computed saving for each locale, never a fixed "33%" claim. | CEO |
| G4 | "Transparent transfer rules" for the sponsored space aren't specified. | Sponsor can move Pro to another space they admin at renewal. Mid-period moves need a decision. | CEO → founder |
| G5 | Free storage, rate and abuse limits have no numbers. | Define them before beta. Enforce them separately from plan gates. | Developer + CEO |
| G6 | "Possible" windows: the contract says unknown ≠ free but doesn't define partial knowledge. | Implemented: confirmed = everyone published free. Possible = nobody busy, ≥1 free, others unknown (named). Time nobody shared is never a candidate. | Founder to confirm |
| G7 | Czech localisation is in v1 scope, but the brand line "We can when" may not carry over to Czech. | Brand guide already asks for comprehension testing. Keep it in the CEO backlog. | CEO |
| G8 | Hosting/region isn't chosen. GDPR expects EU data residency for household/medical-adjacent data. | ADR-001: EU region for DB and functions. | Founder |

## Risk register (top)
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Cross-space data leak (RLS gap, guest link scope, push payload) | Med | Critical | RLS on every tenant table. Tenant-isolation test suite in CI. Payload redaction tests. |
| Migration loses or corrupts household data | Med | Critical | Read-only export, dry run on a copy, checksums, rollback plan. Founder sign-off. |
| Stripe entitlement drift (out-of-order webhooks, redirect trust) | Med | High | Webhook-only grants. Provider reconciliation job. Idempotency keys. Replay tests. |
| iOS PWA limits (push only when installed, storage eviction) | High | Med | Server is source of truth. No private offline cache. Install guide. Test on real devices. |
| Unknown shown as free (trust-breaking) | Low | High | Domain rule plus unit tests (done). UI labels every state in text. |
| Name not cleared | Med | Med | Brand centralized in `src/lib/brand.ts` and `public/icons`. |
| DST / overnight shift errors | Med | Med | UTC instants + IANA zone. DST test fixtures (Prague Mar/Oct). |

## Estimates (ranges, one senior engineer, assumptions: Supabase + Vercel, existing app is small)
- Phase 0 remainder (repo audit, migration dry run): 3–6 days after access
- Phase 1 (auth, spaces, RLS, invites, household core, Today/Calendar, cs/en): 4–7 weeks
- Phase 2 (friends events, polls, RSVP, guest links, expenses): 3–5 weeks
- Phase 3 (Stripe test mode, entitlements, Pro modules): 3–5 weeks
- Phase 4 (beta hardening, device/security/a11y testing): 2–4 weeks
