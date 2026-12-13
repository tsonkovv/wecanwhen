# ADR-005 — GitHub as source of truth; generated `release` branch deployed by Hostinger
Status: **Accepted (founder directive 2026-12-13)**. Implementation: `.github/workflows/`, `scripts/check-release.mjs`, `engineering/RELEASE-WORKFLOW.md`.

- `main` holds the complete workspace, including internal documentation.
- Feature branches → PR → `main`, gated by CI (lint, unit tests, static build, release guard, typecheck).
- `release` holds only generated public website files. It is written only by the Release action, which only the repository owner (founder) can start, and is tagged `vX.Y.Z`.
- Hostinger deploys `release` to wecanwhen.app (static Git auto-deploy).
- The release guard fails if internal docs, source, maps, env/key files or secret-like strings would be published.
- Claude and ChatGPT coordinate through issues, PRs and the shared files named in `CLAUDE.md`.

The repository is private (WCW-D16). GitHub Free has no environment reviewers or branch protection for private repos, so the gate is the owner-only check in the workflow plus the PR rules in CLAUDE.md.
