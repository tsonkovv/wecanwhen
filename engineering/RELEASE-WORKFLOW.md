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
1. **GitHub → Settings → General → Danger zone → Change visibility → Private.**
2. **Hostinger hPanel → Websites → wecanwhen.app → Advanced → GIT** (or *Deploy from GitHub*) → **Connect GitHub** and allow access to `tsonkovv/wecanwhen`. A private repository can only be pulled once this is connected.
3. Then the agent connects `wecanwhen.app` to the `release` branch as a **static** auto-deploy. This replaces the current site (the v0.0.4 demo and the leftover `demo/` and `wecanwhen-hostinger-demo/` folders). The founder approved this on 2026-12-13; the old files are kept in `history/legacy-v0.0.4/`.

Approval gate: the Release workflow refuses to run unless the repository owner starts it (`github.actor == github.repository_owner`). GitHub Free does not offer environment reviewers or branch protection on private repositories; `CLAUDE.md` rules (PRs only, no direct pushes to `main` or `release`) apply instead. Upgrading to GitHub Pro (about $4/month) enables both; it is optional.

## Releasing
1. Merge approved PRs to `main` (CI green).
2. Founder: Actions → *Release to release branch* → Run workflow → version + note.
3. (Founder starts the run; nobody else can.)
4. Hostinger pulls `release`; check https://wecanwhen.app, `/app`, `/manifest.webmanifest`, install on iPhone and Android, offline launch.

## Deploy without the Hostinger–GitHub connection (current method)
The agent zips the exact `release` tree (`git archive origin/release`), runs the guard on it, uploads it with Hostinger's upload URL (TUS) and runs *Deploy static site archive*. That replaces the whole site, and Hostinger removes the uploaded archive. This needs the agent environment to allow the account's file server host.

## Rollback
Run nothing new; on GitHub revert the last commit on `release` (`git revert` via PR or Actions re-run on an older tag: check out tag `vX.Y.Z` content into `release`). Hostinger redeploys the previous files. The service worker version in `public/sw.js` must increase on each release that changes it so phones pick up the change.

## What the website can never contain
Enforced by `scripts/check-release.mjs`: no `docs/`, `operations/`, `product/`, `engineering/`, `history/`, source, `.md`, maps, env/key files, or secret-looking strings; required PWA files must exist.
