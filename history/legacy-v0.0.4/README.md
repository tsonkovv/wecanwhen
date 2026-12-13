# WeCanWhen — founder engineering workspace

**Version 0.0.4 / local sample / Phase 0 partial.** Make time for your people.
This is the rebranded historical Folkspan scaffold, not the original Czech household repository. No production service, accounts, payment or data. Fictional fixtures only. Do not enter private information.

## Start here
- RELEASE-STATUS.md — actual delivery, tests and blockers.
- operations/BACKLOG.md — single proposed backlog (not the missing founder-approved BACKLOG.md).
- operations/DECISIONS.md — approved directives and provisional choices.
- product/SCOPE-PROPOSED.md — scope summary; not a replacement for PRODUCT-CONTRACT.md.
- product/ACCEPTANCE.md — release and local acceptance checks.
- engineering/DEPLOY-DEMO.md — Hostinger upload and smoke checks.
- ADR-001.md, ADR-002.md, ADR-003.md — architecture and branding history.
- design-reference/ — user-provided reference boards and historical screenshots, not new screenshots.

## Run locally
Python 3, from this folder:
```
python -m http.server 8765 --bind 127.0.0.1
```
Open http://127.0.0.1:8765. No dependencies or secret keys needed for the demo. Node.js 22:
```
node --test domain.test.mjs
node --check app.mjs
node --check pwa.mjs
node --check sw.js
```
Optional browser verification: `python -m pip install playwright` then `python -m playwright install chromium` (or use installed Chromium with CHROMIUM_PATH). Start the local server and run `python browser-smoke.py`. It writes screenshots only if it can navigate. The current environment blocked navigation.

## Demo scope
Home and Weekend crew only; scoped lists, tasks, event list and creation, voting and explicit tie confirmation. Find time accepts sample participants and UTC date range; unknown availability blocks results; verified fictional intersections can create timed events or a poll when at least two windows exist. Candidate poll IDs are deterministic to prevent duplicate local creation. Previous local sample poll is preserved in a multi-poll collection. Light/dark, partial Czech/English, localStorage and static shell service worker. No server security, real collaboration, guest access, production billing, push, original data migration, or full feature parity. Local UI filtering is not authorization.

## Founder inputs
Original repository, actual PRODUCT-CONTRACT.md and BRAND-GUIDE.md, DECISIONS.md, BACKLOG.md, CEO brief, sanitized schema and migration history. Do not provide secret keys or identifiable records.

## Workspace separation
The supplied Wear the Save workspace was reviewed only as an organizational example. Its offer, data, tests and product logic do not apply. It is not modified or bundled here. All previous Folkspan files remain historical references.
