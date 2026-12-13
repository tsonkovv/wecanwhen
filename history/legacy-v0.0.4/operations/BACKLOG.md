# WeCanWhen working backlog
Proposed engineering backlog; pending reconciliation with founder's missing canonical BACKLOG.md. Historical FS IDs remain mapped below. No implied approval for production work.

| ID | Priority | Owner | Status | Deliverable / acceptance | Dependency |
|---|---|---|---|---|---|
| WCW-001 (FS-001) | P0 | Engineering | Blocked | Original repo, stack, schema, auth, legacy feature map and contract audit | Founder repository + contract |
| WCW-002 (FS-002) | P0 | Engineering | Partial | Local demo runs; reproducible CI and staging pending | 001 |
| WCW-003 (FS-003) | P0 | Engineering | Blocked | Non-destructive migration dry run, count reconciliation, rollback | 001 |
| WCW-004 (FS-004–006) | P0 | Security | Blocked | Auth, membership, RLS, invites, roles/caps, concurrent joins | 001, contract |
| WCW-005 (FS-007) | P1 | UI | Partial | WeCanWhen brand, accessible bilingual UI and themes | Brand guide, browser checks |
| WCW-006 (FS-008) | P1 | Engineering | Blocked | Preserve legacy modules and data, regression inventory | 001, 003 |
| WCW-007 (FS-009–010) | P1 | Engineering | Partial | Local Find time, unknown states, candidate poll, timed event; production scheduler/RSVP pending | 004, real timezone tests |
| WCW-008 (FS-011) | P1 | Engineering | Pending | Ledger with integer allocations, recorded settlements, authorization | 004 |
| WCW-009 (FS-012–013) | P1 | Security | Pending | Offline private sync, scoped guest links, abuse tests | 004 |
| WCW-010 (FS-014) | P2 | Engineering | Blocked | Stripe test mode, scoped entitlements, webhooks, downgrade | Contract, 004 |
| WCW-011 (FS-016) | P1 | QA | Partial | Manifest, icons, app shell present; installed iOS/Android, updates/offline unverified | Device access, approved HTTPS |
| WCW-012 (FS-017) | P1 | Engineering | Pending | Opt-in web push, revoke, generic payloads | 004 |
| WCW-013 (FS-015,018) | P2 | QA | Blocked | Privacy, security, accessibility, backup/restore, launch gates | All critical release gates, founder approval |
| WCW-014 (FS-019) | P1 | Product | Pending | Consent-aware aggregate activation, retention, conversion, churn | 004, privacy review |
| WCW-015 | P1 | QA | Blocked | Browser smoke, screens at 320/390/480/768px, no private data | Runtime navigation/device access |
| WCW-016 | P1 | Engineering | Prepared | Static-only Hostinger demo ZIP and deployment guide | Founder target and deployment authorization |

Next engineering action: WCW-001. In parallel, WCW-015 local device verification and WCW-016 demo preview only after founder authorizes a target. No live billing or migrations.
