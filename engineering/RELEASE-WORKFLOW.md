# GitHub → Hostinger release workflow

```
feat/* ──PR──▶ main ──(Release action, founder approves)──▶ release ──(Hostinger Git auto-deploy)──▶ wecanwhen.app
          CI on every PR            static export + guard                public files only
```

## Pieces
- **CI** (`.github/workflows/ci.yml`): every PR and push to `main` runs lint, unit tests, static build, release guard, typecheck.
- **Release** (`.github/workflows/release.yml`): manual *Run workflow* on `main` with a version. Uses the `production` environment, so it **waits for the founder's approval**, then builds, re-runs the guard and commits `out/` to the `release` branch with a `vX.Y.Z` tag. `release` has its own history (no source, no docs).
- **Hostinger**: the website `wecanwhen.app` is set to deploy the `release` branch (static) on every push to it.

## One-time setup (founder)
1. GitHub → Settings → Environments → **New environment `production`** → *Required reviewers*: yourself; *Deployment branches*: `main` only.
2. GitHub → Settings → Branches → protect `main`: require PR, require status check **CI / verify**, no force pushes. Protect `release`: allow only GitHub Actions to push (or restrict pushers to admins).
3. GitHub → Settings → Actions → General → *Workflow permissions*: **Read and write** (the Release job pushes to `release`).
4. Hostinger hPanel → connect GitHub once (Git section) so it can watch the repository.
5. After the first approved release exists, connect `wecanwhen.app` to branch `release` as a **static** Git deployment. ⚠ This replaces the current site contents (the v0.0.4 demo, plus the leftover `demo/` and `wecanwhen-hostinger-demo/` folders). Do it only with founder approval; the v0.0.4 files remain in `history/legacy-v0.0.4/`.

## Releasing
1. Merge approved PRs to `main` (CI green).
2. Actions → *Release to release branch* → Run workflow → version + note.
3. Founder approves the pending `production` deployment.
4. Hostinger pulls `release`; check https://wecanwhen.app, `/app`, `/manifest.webmanifest`, install on iPhone and Android, offline launch.

## Rollback
Run nothing new; on GitHub revert the last commit on `release` (`git revert` via PR or Actions re-run on an older tag: check out tag `vX.Y.Z` content into `release`). Hostinger redeploys the previous files. The service worker version in `public/sw.js` must increase on each release that changes it so phones pick up the change.

## What the website can never contain
Enforced by `scripts/check-release.mjs`: no `docs/`, `operations/`, `product/`, `engineering/`, `history/`, source, `.md`, maps, env/key files, or secret-looking strings; required PWA files must exist.
