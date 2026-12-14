# Lessons

Format: what happened · why · rule that prevents it.

- **L-001 Supabase confirm prompts time out.** `apply_migration` and reset SQL show Plamen a confirm prompt that expires after ~60 s; it timed out unanswered at least twice on 2026-12-14. · Asked while he was away. · Run prompt-gated Supabase steps only when Plamen says he is at the screen; otherwise hand him the SQL file.
- **L-002 Live site lags `main`.** Screenshots of wecanwhen.app showed an old landing already replaced on main; releases reached the `release` branch but not Hostinger (no Git auto-deploy). · Deploy is a manual archive upload. · Before "fixing" anything seen on the live site, check main and the live `version.json`; never report "live" from the release branch alone.
- **L-003 Production monitor false green.** Monitor runs before PR #61 piped the smoke test into `tee` without `pipefail`, so an unreachable site passed. A one-off runner `ETIMEDOUT` also opened a false alert (#35). · Exit codes swallowed; single-try checks. · Treat a green check as evidence only if its failure path was tested; re-run once before calling the site down.
- **L-004 Conflicts on shared docs.** Parallel sessions append to `RELEASE-STATUS.md`, `BACKLOG.md`, `DECISIONS.md`; PRs collided on lines and on decision/backlog/migration IDs (e.g. duplicate D-IDs, billing migration version reuse). · Several sessions, no claim step. · Fetch and merge before push, take IDs only after checking main and all open PR branches, never force-push another session's branch.
- **L-005 Stale status in briefs.** The seeding brief said six live migrations were pending; the live list showed one. · Status copied from memory, not checked. · Verify every status against GitHub/Supabase before it goes on the Board.
