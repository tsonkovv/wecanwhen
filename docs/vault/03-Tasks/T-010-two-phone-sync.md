---
id: T-010
title: Two-phone sync test against the live project
lead: QA and Security
supporting: [Claude Code]
priority: P0
status: blocked
blocked_by: [Plamen: approve resetting the two fictional test accounts while at the screen]
done_when: sync e2e passes against the live Supabase project with two devices (sign-in, invite, join, realtime, offline queue)
deadline: none
links: [WCW-009]
---
## Context
Passes 20/20 against a local Supabase stack (RELEASE-STATUS). Live run deferred by Plamen on 2026-12-14; the reset SQL triggers a confirm prompt that timed out unanswered once. Real email-code sign-in on live is also untested (needs the Auth email template with `{{ .Token }}`).
## Log
- 2026-12-14 seeded.
