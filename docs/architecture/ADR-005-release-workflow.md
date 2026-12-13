# ADR-005 — GitHub as source of truth; generated `release` branch deployed by Hostinger
Status: **Accepted (founder directive 2026-12-13)**. Implementation: `.github/workflows/`, `scripts/check-release.mjs`, `engineering/RELEASE-WORKFLOW.md`.

- `main` holds the complete workspace, including internal documentation.
- Feature branches → PR → `main`, gated by CI (lint, unit tests, static build, release guard, typecheck).
- `release` holds only generated public website files. It is written only by the Release action, which only the repository owner (founder) can start, and is tagged `vX.Y.Z`.
- Hostinger deploys `release` to wecanwhen.app (static Git auto-deploy).
- The release guard fails if internal docs, source, maps, env/key files or secret-like strings would be published.
- Claude and ChatGPT coordinate through issues, PRs and the shared files named in `CLAUDE.md`.

The repository is private (WCW-D16). GitHub Free has no environment reviewers or branch protection for private repos, so the gate is the owner-only check in the workflow plus the PR rules in CLAUDE.md.

## Addendum 2026-12-13: continuous delivery (WCW-021, WCW-D24)
Same branches and gate; more automation around them:
- CI adds Chromium e2e (core journey, offline, PWA update and rollback), a database-migration guard and a private preview artifact per PR.
- Release computes the version from tags, re-runs the full gate, publishes the exact tested build, writes private release notes and a site archive (GitHub Release), then waits for wecanwhen.app to serve the new `version.json` and smoke-tests it.
- Rollback restores an earlier tag's files on `release` as a new commit (owner-only).
- A scheduled monitor smoke-tests production every 6 hours.
- The service-worker version is stamped from the build content, so installed apps always receive updates in place.
- Hostinger stays the host. Automatic deploys use Hostinger's GitHub integration on branch `release` once the founder connects it (WCW-D25); until then the archive upload remains the deploy step.
