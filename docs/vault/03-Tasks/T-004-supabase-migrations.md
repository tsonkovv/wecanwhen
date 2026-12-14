---
id: T-004
title: Apply pending live Supabase migrations
lead: Claude Code
supporting: [QA and Security]
priority: P3
status: blocked
blocked_by: [WCW-D54 founder decision]
done_when: every migration in supabase/migrations on main is listed by the live project's migration list
deadline: none
links: [WCW-037, WCW-D54]
---
## Context
Verified 2026-12-14 22:35 UTC with the Supabase migration list for project `wecanwhen`: 10 applied (core_schema, fk_indexes, sync_support, account_privacy, harden_rls, billing, act_as_self, task_repeat, archived_space_cap, together_counter). **The "six pending" note is out of date.** Only `20261214090000_founder_hq.sql` (Founder HQ backend, WCW-037) is on main and not applied; its decision WCW-D54 is still Proposed. Open PRs #73/#76/#78 add no migrations.
## Log
- 2026-12-14 seeded; corrected count after checking live.
