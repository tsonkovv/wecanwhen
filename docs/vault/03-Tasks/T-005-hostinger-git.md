---
id: T-005
title: Connect Hostinger to GitHub (auto-deploy `release`)
lead: Claude Code
supporting: []
priority: P0
status: blocked
blocked_by: [Plamen: connect GitHub in Hostinger hPanel]
done_when: a push to `release` deploys to wecanwhen.app without an archive upload; live version.json matches the release branch
deadline: none
links: [WCW-016, WCW-021, WCW-D38, engineering/RELEASE-WORKFLOW.md]
---
## Context
Last checked 2026-12-14 ~16:30 UTC (project memory): no Git installation on Hostinger, live served 0.3.2. Current hPanel state: unknown. The `release` branch now holds 0.4.0 (main@8f6f7f4, built 19:58 UTC). The agent container can't reach wecanwhen.app or Hostinger's file host (proxy 403), so only the Hostinger API or the Production monitor workflow can check live.
## Log
- 2026-12-14 seeded.
