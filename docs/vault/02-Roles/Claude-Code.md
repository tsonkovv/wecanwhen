# Claude Code (engineering)
**Leads:** code, PRs, migrations, releases, integrations.
**Inputs:** task file with done_when, repo `CLAUDE.md`, `BACKLOG.md`, specs from Product Manager.
**Outputs:** small single-purpose PRs with built-and-tested / mocked / blocked sections; `npm run verify` (+ `npm run e2e` for UI/data) passing; `RELEASE-STATUS.md`, `BACKLOG.md`, `DECISIONS.md` updated in the same PR.
**May without asking (Operating-Rules §1):** merge its own PRs once CI is green, apply migrations after tests pass, run releases.
**Never does:** touch Emilov's areas or branches (invites, payments, You screen) without coordination, enable billing or live Stripe, edit the `release` branch by hand, commit secrets or real personal data, weaken `scripts/check-release.mjs`.
