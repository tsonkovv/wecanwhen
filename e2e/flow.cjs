const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const { appCached } = require('./offline-ready.cjs');
const B = process.env.BASE_URL || 'http://localhost:3100';
const out = process.env.SCREENSHOT_DIR || require('path').join(__dirname, '../docs/screenshots');
require('fs').mkdirSync(out, { recursive: true });
// Visible now, or within a few seconds (pages read on-device data right after they load).
const visIn = (pg) => async (sel) => pg.locator(sel).filter({ visible: true }).first().waitFor({ timeout: 5000 }).then(() => true, () => false);
const cspWatch = (pg, errors) => pg.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) errors.push('CSP: ' + m.text()); });
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
// Scroll a control to the middle of the screen (clear of the floating tab bar), then tick it.
// A real finger tap at the centre of an element (how people use the Add tiles).
const tap = async (pg, loc) => { const b = await loc.boundingBox(); await pg.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); };
const tick = async (loc) => { await loc.evaluate((e) => e.scrollIntoView({ block: 'center' })); await loc.check(); };
(async () => {
  const b = await chromium.launch();
  const errors = [];
  const ctx = await quiet(b, { ...devices['iPhone 13'] });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push(e.message));
  cspWatch(p, errors);
  const vis = visIn(p);

  // Landing
  await p.goto(B + '/', { waitUntil: 'networkidle' });
  ok(await vis('h1:has-text("You live together")'), 'landing hero renders');
  await p.screenshot({ path: `${out}/landing-mobile.png`, fullPage: true });
  ok(await p.getByText('Try the demo').count() === 0, 'landing leads to the app, not a demo (WCW-043)');

  // Onboarding
  // One main button (the link, WCW-185); the planner door is the top bar ("Open app" where accounts
  // are off, "Sign in" where they are on, WCW-D135).
  ok(await p.locator('.lp-hero .lp-btn').count() === 1, 'one main button in the hero');
  await p.click('.lp-top-cta');
  await p.waitForURL('**/app');
  await p.getByLabel('What should we call you?').fill('Pat');
  await p.waitForFunction(() => document.title === 'Welcome to WeCanWhen');
  ok(true, 'setup has its own tab title, not "Today" (funnel brief P2)');
  ok(await p.getByRole('button', { name: /age/i }).count() === 0 && await p.getByText('Your age').count() === 0, 'no age question (funnel brief 2026-12-19)');
  ok(await p.getByText(/town/i).count() === 0, 'no question about a town, which nothing uses (WCW-252)');
  await p.getByRole('button', { name: 'Continue' }).click();
  await p.getByRole('radio', { name: 'Shifts' }).check({ force: true });
  await p.waitForTimeout(300);
  ok(await p.getByRole('heading', { name: /When do you work/ }).isVisible(), 'picking a working time does not jump ahead on its own');
  await p.getByRole('button', { name: 'Continue', exact: true }).click();
  await p.getByRole('heading', { name: 'Paint your next 7 days' }).waitFor();
  await p.getByRole('button', { name: /^Night/ }).click();
  const days = p.locator('.setup-day');
  ok(await days.count() === 7, 'shift workers paint the next 7 days');
  await days.nth(1).click();
  await days.nth(2).click();
  await p.getByRole('button', { name: /^Off/ }).click();
  await days.nth(3).click();
  ok(await days.nth(1).getAttribute('aria-pressed') === 'true' && (await days.nth(1).innerText()).includes('Night'), 'a tapped day shows its shift');
  await p.getByRole('button', { name: 'Back' }).first().click();
  ok(await p.getByRole('radio', { name: 'Shifts', checked: true }).count() === 1, 'Back keeps the answer');
  await p.getByRole('button', { name: 'Continue', exact: true }).click();
  ok(await days.nth(2).getAttribute('aria-pressed') === 'true', 'and the painted days');
  await p.getByRole('button', { name: 'Continue', exact: true }).click();
  await p.getByRole('heading', { name: 'Who is it for?' }).waitFor();
  ok(await p.getByRole('radio', { checked: true }).count() === 0, 'nothing is picked for you on Who is it for');
  await p.getByRole('radio', { name: 'Couple' }).check({ force: true });
  ok(await p.getByText('They join from an invite link').count() + await p.getByText('create a free account later in Settings').count() === 1, 'the partner field says how they join');
  await p.getByLabel('Name your space').fill('Us two');
  await p.getByLabel('Your partner').fill('Robin');
  await p.screenshot({ path: `${out}/app-onboarding.png` });
  await p.getByRole('button', { name: /^Create/ }).click();
  ok(await vis('h1:has-text("Pat")'), 'onboarding completes into Today');
  const about = await p.evaluate(() => JSON.parse(localStorage.getItem('wcw-prefs') || '{}'));
  ok(about.work === 'shifts' && !about.ageRange && !about.area, 'working time kept in device prefs, no age');
  const data = await p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')));
  ok(!JSON.stringify(data).includes('shifts'), 'setup answers stay out of planner data (no sync, no backup)');
  const us = data.spaces.find((x) => x.kind === 'couple');
  ok(us?.name === 'Us two', 'the space has the name given at setup');
  const painted = data.availability.filter((a) => a.memberId === 'me' || a.memberId === data.spaces[0].members[0].id);
  ok(painted.filter((a) => a.spaceId === us.id).length === 3 && painted.some((a) => a.status === 'free'), 'the painted week is in the new space: 2 nights busy, 1 day off free');
  ok(await p.locator('main').isVisible(), 'Today is shown');
  // Launch curtain (WCW-108): in the page's own HTML, lifted once the first real screen is drawn.
  await p.addInitScript(() => { const t = {}; window.__t = t; new MutationObserver(() => { const d = document.documentElement; if (d.hasAttribute('data-app-ready') && !t.ready) t.ready = performance.now(); if (d.hasAttribute('data-launch-hello') && !t.hello) t.hello = performance.now(); }).observe(document, { attributes: true, subtree: true }); document.addEventListener('animationstart', (e) => { if (t.anim == null && e.target.classList?.contains('launch-mark')) { const a = e.target.getAnimations?.()[0]; t.anim = typeof a?.startTime === 'number' ? a.startTime : e.timeStamp; } }, true); });
  await p.reload();
  await p.waitForSelector('main h1');
  // Hello (WCW-148): the mark grins and hops on every cold start, then the curtain lifts.
  const hello = await p.evaluate(() => [...document.styleSheets].flatMap((ss) => { try { return [...ss.cssRules]; } catch { return []; } }).filter((r) => r.type === 7).map((r) => r.name));
  ok(['launch-crouch', 'launch-leap', 'launch-grin', 'launch-shine', 'launch-spark', 'launch-rise', 'launch-through'].every((k) => hello.includes(k)), 'launch hello: the two leap and land, sparks, shine, the name rises, the icon zooms through');
  await p.waitForFunction(() => { const c = document.querySelector('.launch'); return c && getComputedStyle(c).visibility === 'hidden'; }, null, { timeout: 4000 });
  const lift = await p.evaluate(() => ({ at: performance.now(), fcp: performance.getEntriesByType('paint').find((e) => e.name === 'first-contentful-paint')?.startTime ?? 0, hello: document.documentElement.hasAttribute('data-launch-hello'), t: window.__t }));
  ok(lift.hello && lift.t.hello - (lift.t.anim ?? lift.fcp) >= 1580 && lift.at - lift.t.hello >= 250 && lift.at < 3000, 'launch curtain waits for the hello, then lifts ' + JSON.stringify(lift));
  const curtain = await p.evaluate(() => { const c = document.querySelector('.launch'); return { inHtml: !!c, ready: document.documentElement.hasAttribute('data-app-ready'), hidden: !!c && getComputedStyle(c).visibility === 'hidden', blocks: !!c && getComputedStyle(c).pointerEvents !== 'none', fadeMs: c ? parseFloat(getComputedStyle(c).animationDuration) * 1000 : 0, iconMs: c ? parseFloat(getComputedStyle(c.querySelector('.launch-mark')).animationDuration) * 1000 : 0 }; });
  ok(curtain.inHtml && curtain.ready && curtain.hidden && !curtain.blocks && curtain.fadeMs <= 600 && curtain.iconMs <= 600, 'launch curtain shows on load, lifts when Today is drawn, never takes taps ' + JSON.stringify(curtain));

  // Find time: next week, Wednesday, both free all day
  const sheet = () => p.getByRole('dialog').filter({ visible: true }).last();
  await p.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Calendar' }).click(); await p.waitForURL('**/calendar');
  await p.getByRole('link', { name: 'Find time' }).click();
  await p.waitForURL('**/find-time');
  const setDay = async (who, day, preset) => {
    await p.click(`button[aria-label^="${who}, ${day}"]`);
    await sheet().getByRole('button', { name: new RegExp(preset) }).click();
    await p.keyboard.press('Escape');
    await sheet().waitFor({ state: 'hidden' }).catch(() => {});
  };
  // Next week, as the comment says: today's Wednesday evening has too little of the day left to count.
  await p.getByRole('button', { name: 'Next week' }).click();
  await setDay('You', 'Wednesday', 'Free all day');
  await setDay('Robin', 'Wednesday', 'Free all day');
  await setDay('You', 'Friday', 'Free evening');
  const conf = p.locator('section[aria-labelledby="conf-h"]');
  const poss = p.locator('section[aria-labelledby="poss-h"]');
  ok(await vis('text=Everyone’s free') && (await conf.getByRole('checkbox').count()) === 1, 'confirmed window found for Wednesday');
  ok((await poss.getByRole('checkbox').count()) >= 1, 'Friday shown as possible (Robin unknown)');
  await p.screenshot({ path: `${out}/app-find-time.png`, fullPage: true });

  // Poll from two windows
  await tick(conf.getByRole('checkbox').first());
  await tick(poss.getByRole('checkbox').first());
  await p.getByRole('button', { name: 'Create a poll with 2 times' }).click();
  await sheet().getByRole('textbox', { name: 'What’s the plan?' }).fill('Movie night');
  await sheet().getByRole('button', { name: /^Add poll/ }).click();
  await p.getByRole('button', { name: 'View' }).click();
  await p.waitForURL('**/space?**');
  ok(await vis('text=Movie night'), 'poll created from Find time');
  const option = () => p.getByRole('tabpanel').getByRole('checkbox').first();
  await tick(option());
  // Close the loop (WCW-045): whoever hasn't voted gets a ready-made nudge for the share sheet
  await p.getByRole('button', { name: 'Nudge Robin' }).click();
  ok(await vis('text=/Nudge (ready|copied|not sent)|Couldn’t open sharing/'), 'nudge for the one who hasn’t voted');
  // I vote for myself only, so with Robin's vote still to come it asks before it closes (WCW-256, WCW-248).
  ok(!(await p.getByRole('combobox', { name: 'Voting as' }).count()), 'nobody votes for somebody else');
  await p.getByRole('button', { name: 'Close poll', exact: true }).click();
  await p.getByRole('alertdialog').getByRole('button', { name: 'Close poll' }).click();
  ok(await vis('text=See it in the calendar'), 'poll confirmed into an event');
  ok((await p.getByRole('tabpanel').getByRole('checkbox').count()) === 0, 'a decided poll shows its result, not greyed-out checkboxes');
  // Confirmed plan saved as an .ics file for Apple/Google/Outlook, made on the device (WCW-030)
  const icsReqs = [];
  const onReq = (r) => { if (!r.url().startsWith('blob:') && !r.url().startsWith('data:')) icsReqs.push(r.url()); };
  p.on('request', onReq);
  const [icsDl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Save to your calendar app' }).click()]);
  p.off('request', onReq);
  const ics = require('fs').readFileSync(await icsDl.path(), 'utf8');
  ok(/\.ics$/.test(icsDl.suggestedFilename()) && ics.startsWith('BEGIN:VCALENDAR\r\n') && /\r\nBEGIN:VEVENT\r\n/.test(ics) && /\r\nDTSTART:\d{8}T\d{6}Z\r\n/.test(ics) && /\r\nTRIGGER:-PT1H\r\n/.test(ics), `confirmed plan downloads as ${icsDl.suggestedFilename()}`);
  ok(icsReqs.length === 0, 'calendar file is made on the device (no network request)');
  // The plan as a picture (WCW-055): seen first (WCW-256), then shared; without a share sheet it downloads. Made on the device.
  const cardReqs = [];
  const onCardReq = (r) => { if (!r.url().startsWith('blob:') && !r.url().startsWith('data:') && !r.url().includes('/_next/')) cardReqs.push(r.url()); };
  p.on('request', onCardReq);
  await p.getByRole('button', { name: 'Share the plan' }).first().click();
  await p.getByRole('img', { name: /^Card: Movie night, / }).waitFor({ timeout: 10000 });
  const [cardDl] = await Promise.all([p.waitForEvent('download'), sheet().getByRole('button', { name: 'Share', exact: true }).click()]);
  p.off('request', onCardReq);
  const png = require('fs').readFileSync(await cardDl.path());
  ok(/^Movie night, .+\.png$/.test(cardDl.suggestedFilename()) && png.slice(1, 4).toString() === 'PNG' && png.readUInt32BE(16) === 1080 && png.readUInt32BE(20) >= 1080 && png.readUInt32BE(20) <= 1350, `confirmed plan shares as a picture between square and 4:5, named after it (${cardDl.suggestedFilename()}, ${png.readUInt32BE(20)} high)`);
  ok(cardReqs.length === 0, 'plan picture is made on the device (no network request) ' + JSON.stringify(cardReqs));
  if (process.env.WCW_CARD_OUT) require('fs').writeFileSync(process.env.WCW_CARD_OUT, png);
  await p.screenshot({ path: `${out}/app-poll.png`, fullPage: true });

  // Plan directly from find time
  await p.goto(B + '/app/find-time');
  await p.getByRole('button', { name: 'Next week' }).click();
  await poss.waitFor();
  // The poll asked about 18:00 to 20:00 of that day (WCW-252): the hours around it are still free for both.
  const left = (await conf.innerText()).replace(/\u2060/g, '').replace(/\s+/g, ' ');
  ok(/8 AM–6 PM/.test(left) && /8 PM–10 PM/.test(left) && !/8 AM–10 PM/.test(left), 'the hours that are a plan now aren’t offered again (WCW-247), the rest of that Wednesday is');
  await setDay('Robin', 'Friday', 'Free evening');
  await conf.getByRole('button', { name: 'Plan', exact: true }).first().click();
  await sheet().getByLabel('What’s the plan?').fill('Picnic in the park');
  await sheet().getByRole('button', { name: 'Add to calendar' }).click();
  await p.getByRole('button', { name: 'View' }).click();
  await p.waitForURL('**/calendar**');
  ok(await vis('text=Picnic in the park'), 'planned event appears in calendar');
  await p.getByRole('button', { name: 'More for Picnic in the park' }).click();
  ok(await p.getByRole('menuitem', { name: 'Save to your calendar app' }).isVisible(), 'calendar offers each plan as an .ics file (in its menu, WCW-093)');
  await p.keyboard.press('Escape');
  await p.screenshot({ path: `${out}/app-calendar.png`, fullPage: true });

  // Shopping, added from the Add sheet without leaving the page
  await p.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Add' }).click();
  await p.waitForTimeout(500); await tap(p, sheet().getByRole('button', { name: /^Shopping/ }));
  await sheet().getByLabel('Items').fill('2 oat milk\nbread, eggs');
  await sheet().getByRole('button', { name: 'Add 3 items' }).click();
  ok(await vis('text=3 items added'), 'added from the sheet, confirmed by a toast');
  await p.getByRole('button', { name: 'View' }).click();
  await p.waitForURL('**tab=shopping');
  await p.getByRole('checkbox', { name: 'In the basket: oat milk' }).waitFor();
  ok(await vis('text=× 2'), 'quantity parsed: 2 × oat milk');
  ok((await p.getByRole('checkbox', { name: /^In the basket:/ }).count()) === 3, 'three shopping items added');
  await tick(p.getByRole('checkbox', { name: 'In the basket: bread' }));
  ok(await vis('text=In the basket · 1'), 'item checked off');

  // Repeating chore that takes turns (WCW-031): ticking it moves it to next week and to Robin
  await p.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Add' }).click();
  await p.waitForTimeout(500); await tap(p, sheet().getByRole('button', { name: /^Task/ }));
  // Typed as one line (WCW-069): "weekly" sets Repeats and leaves "Bins" as the name.
  await sheet().getByLabel('Task', { exact: true }).fill('Bins weekly');
  ok(await sheet().getByRole('group', { name: 'Repeats' }).getByRole('button', { name: 'Weekly', pressed: true }).count() === 1, '"Bins weekly" sets Repeats to Weekly');
  await sheet().getByRole('switch', { name: /Take turns/ }).click();
  await sheet().getByRole('button', { name: 'Add task' }).click();
  ok(await vis('text=Added “Bins”, every week'), 'repeating task added from the sheet');
  await p.getByRole('button', { name: 'View' }).click();
  await p.waitForURL('**tab=tasks');
  ok(await vis('text=Weekly, in turns'), 'task row says it repeats and takes turns');
  const bins = p.getByRole('checkbox', { name: 'Done: Bins' });
  await bins.evaluate((e) => e.scrollIntoView({ block: 'center' })); await bins.click(); // stays unticked: check() would fail
  ok(await vis('text=/Done: Bins\\. Next: .*Robin’s turn/'), 'ticking it passes the turn to Robin, shown in the toast');
  // It shows its tick for a beat (WCW-219), then it is open again, for Robin.
  let again = false;
  for (let i = 0; i < 20 && !again; i++) { await p.waitForTimeout(150); again = !(await p.getByRole('checkbox', { name: 'Done: Bins' }).isChecked()); }
  ok(again, 'the chore stays open for the next turn');

  // Expense
  await p.goto(B + '/app/add?type=expense');
  await p.getByLabel('What for').fill('Groceries');
  await p.getByLabel('Amount').fill('$ 45,50');
  ok(await p.getByRole('button', { name: 'Add $45.50' }).count() === 1, 'messy amount "$ 45,50" understood (US phone: setup picked $, WCW-D97) and shown back on the button before saving');
  await p.getByRole('button', { name: 'Add $45.50' }).click();
  await p.waitForURL('**tab=money');
  ok(await vis('text=You get back $22.75') , 'expense split into balances (Robin owes $22.75)');
  const money = p.url();
  await p.goto(money.replace('tab=money', 'tab=people'));
  await p.getByRole('button', { name: 'More for Robin' }).click();
  await p.getByRole('menuitem', { name: 'Remove from space' }).click();
  ok(await vis('text=Robin still owes or is owed money here'), 'QA-08: cannot remove someone with an open balance');
  ok(!(await p.getByRole('alertdialog').isVisible()), 'QA-08: no remove dialog while a balance is open');
  await p.goto(money);
  await p.getByRole('button', { name: 'Mark paid' }).click();
  await p.getByRole('alertdialog').getByRole('button', { name: 'Record payment' }).click();
  ok(await vis('text=All settled up'), 'settlement recorded after confirming');
  ok(await vis('text=Robin paid you $22.75'), 'recorded payment is listed');
  await p.getByRole('button', { name: /^More for payment:/ }).click();
  await p.getByRole('menuitem', { name: 'Delete payment' }).click();
  ok(await vis('text=You get back $22.75'), 'QA-08: deleting a payment reopens the balance');
  await p.getByRole('button', { name: 'Undo' }).click();
  ok(await vis('text=All settled up'), 'undo puts the payment back');

  // Persistence
  await p.goto(B + '/app'); await p.reload();
  ok(await vis('h1:has-text("Pat")'), 'data persists after reload');
  await p.screenshot({ path: `${out}/app-today.png`, fullPage: true });

  // Offline: the app was opened on this device, so the worker keeps all of it (WCW-225)
  ok(await appCached(p) === true, 'the app is cached for offline use');
  await ctx.setOffline(true);
  await p.goto(B + '/app/calendar');
  ok(await vis('h1:has-text("Calendar")'), 'offline: calendar opens from cache');
  await p.goto(B + '/app/space?id=x');
  ok(await vis('text=isn’t on this device'), 'offline: space route served');
  await p.goto(B + '/app');
  ok(await vis('h1:has-text("Pat")'), 'offline: Today works with local data');
  await p.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Add' }).click();
  ok(await vis('text=Add something'), 'offline: the Add sheet opens');
  await p.keyboard.press('Escape');
  await ctx.setOffline(false);
  await ctx.close();

  // Home-screen launch on "/" (iOS may open the page it was added from) -> must open app
  const sctx = await quiet(b, { ...devices['iPhone 13'] });
  await sctx.addInitScript(() => { const mm = window.matchMedia.bind(window); window.matchMedia = (q) => q.includes('display-mode: standalone') ? { matches: true, media: q, addEventListener() {}, removeEventListener() {} } : mm(q); });
  const sp = await sctx.newPage();
  await sp.goto(B + '/'); await sp.waitForURL('**/app', { timeout: 5000 });
  ok(sp.url().endsWith('/app'), 'installed launch on / redirects to the app');
  await sctx.close();

  {
  // QA-06: damaged on-device data opens the planner; a damaged backup is refused, data unchanged
  const qctx = await quiet(b, { ...devices['iPhone 13'] });
  await qctx.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('wcw-data-v1', JSON.stringify({ v: 1, profile: { name: 'Quinn', onboarded: true, currency: 'EUR' }, spaces: [], events: null }));
    }
  });
  const qp = await qctx.newPage(); qp.on('pageerror', e => errors.push('QA-06: ' + e.message)); cspWatch(qp, errors);
  await qp.goto(B + '/app/calendar'); await qp.waitForLoadState('networkidle');
  ok(!(await qp.getByText('couldn’t').count()), 'damaged stored data: calendar opens instead of crashing');
  const aside = await qp.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('wcw-data-v1-unreadable-')).length);
  ok(aside === 1, 'damaged stored data: original kept aside');
  await qp.goto(B + '/app/you'); await qp.waitForSelector('h1:has-text("Quinn")');
  await qp.setInputFiles('input[type=file]', { name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ v: 1, profile: { name: 'X', onboarded: true, currency: 'EUR' }, spaces: [], events: null })) });
  await qp.getByRole('button', { name: 'Restore', exact: true }).click();
  await qp.getByText('This backup is damaged').first().waitFor({ timeout: 5000 });
  ok(await qp.locator('h1:has-text("Quinn")').count() === 1, 'damaged backup refused, current data unchanged');
  await qctx.close();
  }
  // QA-07: when this device can't save (storage full or blocked), the user is told and offered a backup
  const qctx = await quiet(b, { ...devices['iPhone 13'], acceptDownloads: true });
  await qctx.addInitScript(() => {
    const real = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) { if (k === 'wcw-data-v1') throw new DOMException('full', 'QuotaExceededError'); return real.call(this, k, v); };
  });
  const qp = await qctx.newPage(); qp.on('pageerror', e => errors.push(e.message));
  await qp.goto(B + '/app'); await qp.click('text=Try it with demo data');
  await qp.waitForSelector('h1:has-text("Alex")');
  ok(await visIn(qp)('text=Your changes aren’t being saved'), 'failed save shows a warning instead of losing data silently');
  const [dl] = await Promise.all([qp.waitForEvent('download'), qp.getByRole('button', { name: 'Download backup' }).click()]);
  ok(/wecanwhen-export-.*\.json$/.test(dl.suggestedFilename()), 'warning offers a backup download');
  await qctx.close();

  // Manifest
  const m = await (await fetch(B + '/manifest.webmanifest')).json();
  ok(m.start_url.startsWith('/app') && m.display === 'standalone', 'manifest start_url=/app, standalone');

  // Desktop + dark screenshots, demo data
  const d = await quiet(b, { viewport: { width: 1360, height: 900 }, deviceScaleFactor: 2 });
  const dp = await d.newPage(); dp.on('pageerror', e => errors.push(e.message)); cspWatch(dp, errors);
  await dp.goto(B + '/', { waitUntil: 'networkidle' }); await dp.waitForTimeout(1600);
  await dp.screenshot({ path: `${out}/landing-desktop-hero.png` });
  await dp.screenshot({ path: `${out}/landing-desktop-full.png`, fullPage: true });
  await dp.goto(B + '/app'); await dp.click('text=Try it with demo data');
  await dp.waitForSelector('h1:has-text("Alex")');
  await dp.screenshot({ path: `${out}/app-desktop-demo.png` });
  const dk = await quiet(b, { ...devices['iPhone 13'], colorScheme: 'dark' });
  const kp = await dk.newPage(); kp.on('pageerror', e => errors.push(e.message)); cspWatch(kp, errors);
  await kp.goto(B + '/', { waitUntil: 'networkidle' }); await kp.waitForTimeout(1600);
  await kp.screenshot({ path: `${out}/landing-mobile-dark-hero.png` });
  await kp.goto(B + '/app'); await kp.click('text=Try it with demo data');
  await kp.goto(B + '/app/find-time'); await kp.waitForSelector('.avail');
  await kp.screenshot({ path: `${out}/app-dark-find-time.png`, fullPage: true });
  ok(errors.length === 0, 'no page errors: ' + JSON.stringify(errors));
  await b.close();
})().catch(async (e) => { console.error(e.message); process.exit(1); });
