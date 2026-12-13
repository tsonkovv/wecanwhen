## What and why
<!-- Backlog ID(s), e.g. WCW-007 -->

## Built / mocked / blocked
- Built and tested:
- Mocked or sample-only:
- Blocked:

## Checks
- [ ] `npm run verify` (lint, unit tests, stamped release build + guard, typecheck, migration guard)
- [ ] `npm run e2e` if UI, service worker or stored data changed (CI runs it too)
- [ ] Stored data shape changed? Migration + test in `src/lib/domain/schema.ts`
- [ ] Database migration? Additive (expand/contract); destructive SQL references a founder decision
- [ ] RELEASE-STATUS.md, operations/BACKLOG.md and operations/DECISIONS.md updated

## Founder decisions needed
<!-- Pricing, caps, privacy, scope, deployment, spending — or "none" -->
