# Video and still renderer (WCW-046)

Turns the app's pictures (fictional demo data) into 9:16 video ads and a story card in brand v2 (Figtree, plum/lilac/lime, gradient glow). Every frame is drawn from a timeline, so a re-render looks the same.

**Draft tooling only.** Nothing here is part of the site build, and nothing it makes is approved for posting. It is not a campaign plan: the January campaign (company task T-116) uses no social media and was set aside on 2026-12-29. Posting and ad spend need the founder (Plamen).

## Run
```
./prep.sh                                        # copy app pictures and brand files into ./assets
node render.cjs night1 en 12.6 out/WCW-night1-en.mp4  # video: id, lang (en|cs), seconds, output
node render.cjs night1 en 12.6 out/check --frames 1,6,12   # a few PNG frames to check
node stills.cjs                                  # one story card into ./out
```
Needs Node, Playwright's Chromium and ffmpeg (libx264). Output: H.264, 1080x1920, 30 fps, CRF 16, no audio (add a commercially cleared track in CapCut or the platform's library).

## Videos
| id | Length | Angle | Pictures |
|---|---|---|---|
| app1 | 12 s | Couples and groups | Today, Find time |
| night1 | 12.6 s | Shift couples, dark | Find time, Today |

Both have Czech text with `lang=cs` and use the Czech pictures. The Czech copy addresses people formally, the app informally: have a native speaker decide and proofread.

## What the app pictures cover
Only Today and Find time exist (`public/images/app/`, made by `scripts/app-screens.mjs`). The December videos, carousels and cards that showed Free Together, polls, chores and costs were removed, because those pictures are gone. They are in this file's git history.

## Editing
- Copy lives in `ad.html` inside `VIDEOS.<id>` (`T('English','Czech')`). Each cut is `{img, cap, dur, zoom:[scale, x, y, delay], taps:[[t, x, y]]}`, with x/y in the 780x1688 picture.
- Keep text in y 250-520 px (clear of the top 14% and bottom 35% platform UI).
- New pictures: after a change to Today or Find time, whoever builds the site runs `scripts/app-screens.mjs`; then run `./prep.sh`.
- Claims: only what `RELEASE-STATUS.md` lists as live. Prices are in `src/lib/domain/priceLadder.ts`, free limits in `src/lib/domain/entitlements.ts`.

Font: Figtree (SIL Open Font License 1.1, `fonts/OFL-LICENSE.txt`; keep that file beside the fonts).
