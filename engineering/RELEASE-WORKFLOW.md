# GitHub → Hostinger release workflow (continuous delivery)

```
feat/* ──PR──▶ main ──(Release, founder starts)──▶ release ──(Hostinger pulls)──▶ wecanwhen.app
       CI + e2e + preview     full gate, version, notes       public files only        live check + monitor
```

The architecture is unchanged (ADR-005): `main` holds everything, `release` holds only the generated public site, and only the founder can write to `release`. This runbook makes each release one button press plus a phone check.

## Pieces
| Workflow | When | What |
|---|---|---|
| `ci.yml` | every PR, every push to `main` (fewer checks while the repository is private: *Going private* below) | lint · unit tests · stamped static build · release guard · typecheck · migration guard · **e2e** (core journey, offline, installed launch, PWA update and rollback), in seven parts side by side, each on its own machine (`browser-tests.yml`) · smoke + browser check against the build · **preview artifact** + screenshots |
| `release.yml` | founder: *Run workflow* | next version from tags → the same gate again, the browser tests side by side from the same file as a pull request → publish the exact tested build to `release`, tag `vX.Y.Z` → private **GitHub Release** with notes and the site archive → wait until wecanwhen.app serves it → HTTP smoke test and real-browser check |
| `two-phones.yml` | PRs that touch the sync, the store or the database, or on demand | starts a throwaway Supabase with the branch's migrations and lets two made-up people share a space in two browsers: sync and invites, costs, the budget, Drop it in, Take it easy, Today together. Here: `npm run e2e:sync:local` (needs Docker) |
| `rollback.yml` | founder: *Run workflow* | restores an earlier tag's exact files on `release` as a new commit → live check |
| `production-monitor.yml` | every 6 h, or on demand | smoke-tests wecanwhen.app; opens a `production-alert` issue on failure, closes it when healthy |

Scripts (`npm run …` where listed): `build:release` (next build → `stamp-release.mjs` → `check-release.mjs`), `verify` (everything CI's first job runs), `e2e`, `smoke`, `check:migrations`, `serve:out`, plus `scripts/release-meta.mjs` (versions, notes) and `scripts/smoke-browser.cjs`.

## Releasing (routine)
1. Merge approved PRs to `main` (CI green, including e2e).
2. List everything merged since the live version, not only your own work: `git log --first-parent --oneline "$(curl -s https://wecanwhen.app/version.json | jq -r .commit)"..origin/main`. A yes for the release covers that whole list, so name all of it when you ask and when you report, the website included.
3. Founder: **Actions → Release to release branch → Run workflow** on `main`. Leave *bump* on `patch` (or pick `minor`/`major`, or type an exact version). The optional one-line note is **public** (it goes into `RELEASE.txt`); the full notes are generated privately.
4. The run tests everything again (about as long as a pull request's checks, because it is the same file run the same way; the first release after WCW-270 shows the real time), publishes, tags, and writes the GitHub Release (notes + `wecanwhen-site-vX.Y.Z.zip`).
5. Put it on the site: Hostinger holds a Git clone of `release`, so run *Deploy website Git repository* (Hostinger connector `hosting_git_deploy-website-repository`: domain, this repository's HTTPS address, branch `release`, no directory). It pulls within seconds. Then run *Production monitor*.
6. With `wait_for_live` on, the *live* job waits up to 15 minutes for https://wecanwhen.app/version.json to report the new version, then runs the smoke test and the browser check. Green = done.
7. Founder phone check when the release touched install, icons or offline behaviour: open the installed app → data still there, and the new version's number at the foot of Settings. If “A new version of WeCanWhen is ready” shows (the app was still open, or the connection slow), tap **Update** first.

If the pull is not possible, deploy the archive (*Manual deploy*) instead.

### Versioning
- Git tags `vX.Y.Z` are the source of truth. The workflow refuses an existing or older version, so a release is never overwritten.
- `patch`: fixes and small changes · `minor`: new features · `major`: breaking change for users (e.g. accounts replacing on-device-only data).
- The version is built into the app (the button at the top right of Today → Diagnostics), into `/version.json` and into the service worker.
- `package.json` `version` is informational; it is not used for releases.

### Features that are on by a switch
Drop it in, Take it easy, Today together and the new costs are in the site because `release.yml` turns their switches on. `npm run build:release` does the same on every machine (`scripts/lib/shipped.mjs`; a test fails when the two lists differ), so what you build and test here is what visitors get.
- **A new one goes live:** in one pull request, its switch in `release.yml`, in `browser-tests.yml` (accounts and Pro) and in `scripts/lib/shipped.mjs`. `scripts/release-switches.test.mjs` names what is missing.
- **Taking one back:** set the repository variable of the same name to `off` and release. The on-device suites keep testing it switched on, so they can't stop that release. That nothing of it shows is tested on every pull request: `node scripts/shipped.mjs --off npm run build:release && npm run e2e -- --off`.

### Release notes
Generated by `scripts/release-meta.mjs notes` from `main`'s history since the previous release (PR titles), grouped into changes, fixes and internal. Each note also states whether the service worker logic changed, whether the on-device data schema changed, and which database migrations are new. They live only in the private GitHub Release, never on the website.

### In-app highlights (What's new)
Before releasing a version with changes people can see, add an entry at the top of `RELEASE_NOTES` in `src/lib/guideContent.ts` with the version you are about to release (use the `minor` bump or an exact version so the number matches) and two to four highlights. Each device shows entries it hasn't shown yet once, after it updates, and the Settings button on Today → *What's new* replays the newest. A highlight about a part people can switch off carries its `feature`, so it stays away from those who did. How to point a highlight at a screen is described in that file (WCW-034, WCW-D50).

## Preview deployments
Every CI run uploads the built site as **site-preview-&lt;sha&gt;** (14 days, private to the repository) and the e2e screenshots as **e2e-screenshots-0** to **-6**, one per part. To look at a PR: download, unzip into `out/`, `node scripts/serve-static.mjs out 3000`, open http://localhost:3000 (same clean URLs and headers as Hostinger).
Hosted previews would need a second public site (for example a Hostinger subdomain such as `preview.wecanwhen.app` with password protection and `noindex`). That is a founder decision (WCW-D38); no other provider is used.

## Hostinger: automatic deployment
Checked through the Hostinger API on 2026-12-13 for `wecanwhen.app` (account `u102914934`, static site, document root `public_html`):
- SSL active (Hostinger lifetime certificate), HTTPS redirect on, CDN off, server cache off.
- **No Git auto-deployment is configured, no Git repository is linked, and no Git SSH key exists.** Every deploy so far was an archive upload.

**Since then (checked 2026-12-24):** the document root is a Git clone of `release` over HTTPS, which works while this repository is public. A push to `release` does not deploy by itself (0.6.0 was still not live seven minutes after its push), so every release needs one pull (step 5 above). Before the repository goes private, set up option B, or the next pull fails.

Hostinger supports three ways to get approved releases onto the site. No other host is needed.

| Option | How it works | Founder steps | Trade-offs |
|---|---|---|---|
| **A. GitHub auto-deploy (recommended)** | Hostinger's GitHub integration deploys branch `release` as a static site on every push to it. The Release and Rollback workflows push `release`, so deploys become automatic. | hPanel → Websites → wecanwhen.app → **Git / Deploy from GitHub** → Connect GitHub, and in GitHub's app settings grant it **only `tsonkovv/wecanwhen`**. Then the agent (or founder) sets the site to static, branch `release` (Hostinger API `hosting_deploy`). | Hostinger's GitHub app can read the private repository (including `main`), not only `release`. The release guard still controls what is served. |
| B. SSH deploy key | Hostinger clones `release` over SSH with a read-only deploy key and pulls on request. | Generate the Hostinger Git SSH key, add it as a read-only deploy key on the repository. | Not triggered by pushes without extra webhooks. Clones into `public_html`, so a `.git` folder sits in the web root. `.htaccess` now refuses every dot-directory and the smoke test checks `/.git/config`, but option A is cleaner. |
| C. Archive upload (fallback) | The exact `release` tree is uploaded and deployed with *Deploy static site archive*, which replaces the site. | none; an agent or the founder does it per release. | Manual step each release. |

Whichever option deploys, the *live* job only goes green when the site serves the new `version.json`, so a silent deploy failure cannot be missed.

### Manual deploy (option C)
1. Download `wecanwhen-site-vX.Y.Z.zip` from the GitHub Release (it is the exact published tree, already guarded).
2. Hostinger: upload the zip to the site root and run *Deploy static site archive* (hPanel File Manager, the Hostinger API, or `hostinger up` on an unzipped copy). It replaces the whole site.
3. Re-run the *live* job of the Release run (or run *Production monitor*).

## Users get updates without reinstalling
- `scripts/stamp-release.mjs` writes `VERSION` in `sw.js` as `<version>-<content hash>`. Any change to any shipped file produces a new service worker; an identical rebuild does not. Nobody has to remember to bump it.
- `.htaccess` serves `sw.js` with `no-store` and HTML, the manifest and `version.json` with `no-cache`, so phones see new releases at once; hashed `/_next/static/*` files are immutable.
- The app checks for a new release when it returns to the foreground (at most hourly) and shows “A new version of WeCanWhen is ready. Your plans stay on this device.” with **Update**. Nothing swaps mid-session.
- On a device where the app has been opened, the new worker precaches every app page and its scripts, so the app works offline straight after an update, then deletes only its own older `wcw-*` caches. A device that has only visited public pages since WCW-225 gets the offline page only; a device that ran an earlier version keeps the whole app. Analytics files are never precached (WCW-225, WCW-D139).
- The service worker never touches on-device data, and the guard fails a build whose `sw.js` mentions `localStorage` or deletes IndexedDB.
- The manifest `id` (`/app`) and `scope` (`/`) must never change: changing them makes phones treat it as a different app (reinstall, data left behind). The guard and the smoke test enforce both.
- `e2e/update.cjs` proves the whole path in CI on every PR: install, create data, publish a new worker, update, data byte-identical, old caches gone, an unvisited page works offline; then the same for a rollback.
- Opened after a release, the app is usually the new version already, because pages come from the network first. Then there is nothing to offer: the page sees that the waiting worker is of its own release, and that worker takes over by itself, without the card and without loading anything again (WCW-231, `e2e/update-fresh.cjs`). The card is for a page that still is the older version (left open, or opened from the device's own copy on a slow connection), and for two open windows, because a takeover loads an older window again.

## Data safety
### On-device data (today)
- The schema version is `CURRENT_SCHEMA` in `src/lib/domain/schema.ts`. To change the shape: bump it, add `migrations[n]` (n → n+1), add a unit test.
- Migrations are **additive** (new fields with defaults). Removing or renaming user data needs two releases: stop using it, then remove it later.
- Before saving migrated data the store keeps the original under `wcw-data-v1-backup-schema<n>`. Unreadable data is moved to `wcw-data-v1-unreadable-<time>` instead of being overwritten.
- Data from a newer release (after a rollback) is used as-is and never downgraded; unknown fields are kept when saving. Backups from a newer version are refused with a clear message.

### Database (Supabase, from WCW-018)
`scripts/check-migrations.mjs` runs in CI against the PR base and in Release against the previous release. It enforces:
1. names `YYYYMMDDHHMMSS_snake_case.sql`, unique, and new ones sort last;
2. **append-only**: a migration already on `main` is never edited, renamed or deleted (fix forward);
3. destructive SQL (`DROP …`, `TRUNCATE`, `DELETE`/`UPDATE` without `WHERE`, column type changes, renames) needs `-- destructive-approved: WCW-Dnn` naming a founder decision in `operations/DECISIONS.md`;
4. every new `public` table enables row level security in the same migration;
5. no service-role keys, JWTs or passwords.

Release order for schema changes (expand/contract): 1) apply the additive migration to production (founder-approved; dry-run on a Supabase branch first and take a backup), 2) release the app that uses it, 3) only in a later release, after a founder decision, drop what is no longer used. Because each app release works with the previous and the next schema, a site rollback never needs a database rollback. Applying production migrations is not automated yet; it gets its own founder-started workflow with WCW-018.

## Rollback
1. Founder: **Actions → Rollback release branch → Run workflow** on `main`, with the tag to restore (e.g. `v0.3.1`) and a reason.
2. It puts that tag's exact files on `release` as a new commit (nothing rebuilt, history kept), re-checks them with the guard, and waits for wecanwhen.app to serve that version.
3. Installed apps update to the restored version the normal way; data stays.
   Restoring a release from before WCW-225 also restores its service worker: every device that visits during the rollback, new or returning, downloads the whole app, analytics files included. Those files stay in the browser's own cache after the next release, and those devices keep the whole app on every later release. /privacy's "PostHog is not even loaded" is then not true for the files on those devices. Prefer a tag from WCW-225 on, or fix forward.
4. Fix forward on `main`, then release a new version. The next Release continues from the highest tag, so it is always newer than anything served before.
Without Hostinger auto-deploy, deploy the restored tag's archive from its GitHub Release (releases before 0.3.2 have none: `git archive vX.Y.Z` gives the same tree).
Database migrations are not reverted; see expand/contract above.

## Monitoring and errors
- **Availability:** *Production monitor* every 6 hours: pages, `version.json`, stamped `sw.js`, manifest identity, security headers, 404s, and that `.htaccess`, `.git`, `.env`, source and internal docs are not public. A failure opens one `production-alert` issue (GitHub also emails the owner about the failed run). Note: GitHub pauses scheduled workflows in repositories without activity for 60 days.
- **After each deploy:** the HTTP smoke test and a Chromium check (no JavaScript errors, no broken scripts or styles, service worker at the new version, offline shell).
- **In the app:** uncaught errors are kept on the device only (last 20). Users can copy a report from Settings → Diagnostics to send to support. No third-party error reporter: WeCanWhen promises data stays on the device; adding one is a founder decision (WCW-D39).

### When production is unhealthy
1. Open the `production-alert` issue or the failed run and read which check failed.
2. Site down or pages failing: check Hostinger status and hPanel; if the last release caused it, run **Rollback** to the previous tag.
3. Internal file public: treat as an incident; remove it from the server, find how it got there, fix the guard.
4. Record what happened in the issue; close it (the monitor also closes it when healthy).

## Going private (WCW-241)
The repository has been public since 2026-12-13 although WCW-D16 says private. In this order, or the next release does not reach the site:
1. **Hostinger's key.** The founder adds the hosting account's public key (Hostinger connector `hosting_git_ssh-public-key`) as a read-only deploy key: repository → Settings → Deploy keys. Hostinger can then read the repository over SSH. The address it has now (HTTPS) only works while the repository is public.
2. **Prove it** while the repository is still public: pull `release` over SSH with nothing new on it; `version.json` stays the same and *Production monitor* is green.
3. **Room for build files.** Free storage for private repositories is 500 MB, and the test runs of the last two weeks hold about 43 GB. GitHub does not say if files from the public time count. If they do, uploads are refused and a release cannot finish, so delete them first or wait until they expire (14 days).
4. **The founder switches it:** Settings → General → Danger Zone → Change visibility.
5. **Prove it again:** the same pull, *Production monitor*, and one pull request.

While it is private (WCW-D148):
- GitHub Free pays for 2,000 minutes a month for all private repositories together, the brain's nightly database backup included. When they are used up, nothing starts any more until the next month: no release, no backup. See what is left under the account's Settings → Billing.
- A pull request runs `verify` (about 3 minutes), and `database` (about 2) only when it touches the database. A push to `main` runs nothing.
- Every browser test runs in *Release* before anything is published: about 65 counted minutes, spread over seven machines. A failure there costs a whole run, so run `npm run e2e` before you merge a change to UI, service worker or data code, and write the result in the PR.
- To run everything on GitHub for one branch (about 70 counted minutes): Actions → CI → *Run workflow* → the branch.
- Secret scanning and push protection by GitHub are for public repositories only on the Free plan. Nothing secret goes into the repository, private or not.

## One-time setup (founder)
1. Repository private (WCW-D16): see *Going private* above.
2. Optional but recommended: Hostinger option A above (WCW-D38).
3. Optional: GitHub Pro (about $4/month) adds required reviewers on the `production` environment and branch protection on private repositories. Without it, the owner-only check in the workflows is the gate.

## What the website can never contain
Enforced by `scripts/check-release.mjs` on every CI run, again on the exact publish tree, and on every rollback: no `docs/`, `operations/`, `product/`, `engineering/`, `history/`, `supabase/`, source, `.git`, `.md`, `.sql`, maps, env/key files, or secret-looking strings; required PWA files present; `sw.js` stamped and not touching on-device data; manifest `id` and `scope` unchanged.
