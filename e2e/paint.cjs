// Paint shifts (WCW-056): pick a shift button, drag across days to paint, tap to
// take it off, eraser, Undo, make your own button. Painted days are ordinary
// busy/free, so Find time sees them. Touch drag paints without scrolling the page.
//   BASE_URL=http://localhost:3000 node e2e/paint.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const fs = require('node:fs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR || 'docs/screenshots';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch();
  const ctx = await quiet(b, { ...devices['iPhone 13'] }, { day: 10 });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));

  await p.goto(B + '/app');
  await p.click('text=Try it with demo data');
  await p.goto(B + '/app/find-time');
  await p.waitForSelector('.avail');
  await p.getByRole('link', { name: 'Paint my days' }).click();
  await p.waitForSelector('.paint-grid');
  ok(p.url().includes('/app/paint'), 'Find time opens the paint screen');
  ok(await p.getByRole('heading', { name: 'Timeline' }).isVisible(), 'the paint screen shows the Timeline too');
  ok(await p.getByRole('region', { name: /Timeline: today, hour by hour/ }).count() === 1, 'one hour strip for today');

  // Paint next month so the demo's own entries don't get in the way.
  await p.getByRole('button', { name: 'Next month' }).click();
  // Days by row of the month grid, so a sideways drag stays on one week.
  const rows = await p.locator('.paint-day').evaluateAll((els) => {
    const by = new Map();
    for (const el of els) { const y = Math.round(el.getBoundingClientRect().top); by.set(y, [...(by.get(y) || []), el.dataset.day]); }
    return [...by.values()];
  });
  const week2 = rows[1], week3 = rows[2], week4 = rows[3];
  const all = rows.flat();
  const day = (n) => p.locator(`.paint-day[data-day="${all[n]}"]`);
  const names = async (from, to) => Promise.all(Array.from({ length: to - from }, (_, i) => day(from + i).locator('.paint-names').count().then((c) => (c ? day(from + i).locator('.paint-names').textContent() : ''))));
  const at = (iso) => all.indexOf(iso);

  // ---------- drag with Night across 5 days ----------
  await p.getByRole('button', { name: /^Night/ }).click();
  const box = async (n) => { const r = await day(n).boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
  const a = await box(at(week2[0])), z = await box(at(week2[4]));
  await p.mouse.move(a.x, a.y);
  await p.mouse.down();
  for (let i = 1; i <= 8; i++) await p.mouse.move(a.x + ((z.x - a.x) * i) / 8, a.y, { steps: 2 });
  await p.mouse.up();
  ok((await names(at(week2[0]), at(week2[0]) + 5)).every((t) => t === 'Night'), 'one drag paints five nights');
  ok(await day(at(week2[0])).locator('.paint-band').evaluate((el) => Math.abs(parseFloat(el.style.top) + parseFloat(el.style.height) - 100) < 0.1), 'a night fills the bottom of its day, running on to the next morning');

  // ---------- touch drag paints and does not scroll ----------
  await p.getByRole('button', { name: /^Off/ }).click();
  const c = await box(at(week3[1])), d = await box(at(week3[3]));
  const cdp = await ctx.newCDPSession(p);
  const scrollBefore = await p.evaluate(() => scrollY);
  const touch = (type, pt) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pt ? [{ x: pt.x, y: pt.y }] : [] });
  await touch('touchStart', c);
  for (let i = 1; i <= 6; i++) await touch('touchMove', { x: c.x + ((d.x - c.x) * i) / 6, y: c.y });
  await touch('touchEnd');
  ok((await names(at(week3[1]), at(week3[1]) + 3)).every((t) => t === 'Off'), 'a finger drag paints three days off');
  ok(Math.abs((await p.evaluate(() => scrollY)) - scrollBefore) < 2, 'painting with a finger does not scroll the page');

  // ---------- tap again takes it off; Undo puts it back ----------
  await day(at(week3[2])).click();
  ok((await names(at(week3[2]), at(week3[2]) + 1))[0] === '', 'tapping a day that wears the chosen shift takes it off');
  await p.getByRole('button', { name: /^Undo/ }).click();
  ok((await names(at(week3[2]), at(week3[2]) + 1))[0] === 'Off', 'Undo puts it back');

  // ---------- eraser ----------
  await p.getByRole('button', { name: /^Eraser/ }).click();
  await day(at(week2[4])).click();
  ok((await names(at(week2[4]), at(week2[4]) + 1))[0] === '', 'the eraser clears a day');

  await p.screenshot({ path: `${SHOTS}/paint-shifts.png` });

  // ---------- your own button ----------
  await p.getByRole('button', { name: 'New', exact: true }).click();
  await p.getByLabel('Name').fill('Gym');
  await p.getByRole('radio', { name: 'Pink' }).click();
  await p.getByRole('button', { name: 'Save' }).click();
  ok(await p.getByRole('button', { name: /^Gym/ }).getAttribute('aria-pressed') === 'true', 'a new button is saved and picked');
  await day(at(week4[2])).click();
  ok((await names(at(week4[2]), at(week4[2]) + 1))[0] === 'Gym', 'the new button paints');
  // Things stack: Gym (busy) on a day off keeps the day off, each in its own hours.
  await day(at(week3[1])).click();
  ok((await names(at(week3[1]), at(week3[1]) + 1))[0] === 'OffGym', 'a second thing on a day stacks beside the first');
  const bands = await day(at(week3[1])).locator('.paint-band').evaluateAll((els) => els.map((e) => [e.className.match(/hue-(\w+)/)?.[1], parseFloat(e.style.top), parseFloat(e.style.height)]));
  ok(bands.length === 2 && bands[0][0] === 'green' && bands[1][0] === 'pink' && Math.abs(bands[1][1] - 12.5) < 0.1, `each fills its part of the day, 06:00 at the top (${JSON.stringify(bands)})`);
  await p.screenshot({ path: `${SHOTS}/paint-stacked.png` });
  await day(at(week3[1])).click();
  ok((await names(at(week3[1]), at(week3[1]) + 1))[0] === 'Off', 'tapping again takes off only the chosen one');
  await p.reload();
  await p.waitForSelector('.paint-grid');
  ok(await p.getByRole('button', { name: /^Gym/ }).count() === 1, 'buttons stay after a reload');

  // ---------- Repeat a rota (WCW-056): copy one painted week forward ----------
  await p.getByRole('button', { name: 'Next month' }).click();
  await p.getByRole('button', { name: 'Repeat a rota' }).click();
  await p.getByRole('heading', { name: 'Repeat a rota' }).waitFor();
  ok(await p.locator('.paint-cycle-day').count() === 7, 'the sheet previews one 7-day cycle');
  await p.screenshot({ path: `${SHOTS}/paint-repeat.png` });
  await p.getByRole('button', { name: /^Repeat \d+ painted days?$/ }).click();
  await p.getByRole('heading', { name: 'Repeat a rota' }).waitFor({ state: 'hidden' });
  ok((await names(at(week3[0]), at(week3[0]) + 4)).every((t) => t === 'Night'), 'the nights repeat the next week');
  ok((await names(at(week4[0]), at(week4[0]) + 4)).every((t) => t === 'Night'), 'and the week after');
  await p.getByRole('button', { name: /^Undo/ }).click();
  ok((await names(at(week3[0]), at(week3[0]) + 1))[0] === '' && (await names(at(week4[2]), at(week4[2]) + 1))[0] === 'Gym', 'one Undo takes the whole repeat back');

  // ---------- Common rotas lives here now (moved from Find time) ----------
  await p.getByRole('button', { name: 'Common rotas' }).click();
  ok(await p.getByRole('button', { name: 'Fill and keep going' }).isVisible(), 'Common rotas opens the shift pattern sheet (keep going on by default)');
  await p.keyboard.press('Escape');

  // ---------- shift buttons: hold for Edit/Delete, Edit shifts list, delete with Undo ----------
  const cdp2 = await ctx.newCDPSession(p);
  let t0 = 0, n = 0;
  const tp = (type, x, y) => {
    if (type === 'touchStart') { t0 = Date.now() / 1000; n = 0; }
    return cdp2.send('Input.dispatchTouchEvent', { type, timestamp: t0 + n++ * 0.012, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  };
  const gymChip = p.getByRole('button', { name: /^Gym/ });
  await gymChip.evaluate((e) => e.scrollIntoView({ block: 'nearest', inline: 'center' }));
  await p.waitForTimeout(300);
  const r = await gymChip.boundingBox();
  await tp('touchStart', r.x + r.width / 2, r.y + r.height / 2);
  await p.waitForTimeout(750);
  await tp('touchEnd');
  await p.waitForTimeout(400);
  const menu = p.getByRole('menu');
  await menu.waitFor({ timeout: 2000 });
  const held = await menu.getByRole('menuitem').allInnerTexts();
  ok(held.includes('Edit') && held.includes('Delete'), `holding a shift button offers Edit and Delete (${held.join(', ')})`);
  await p.keyboard.press('Escape');
  await menu.waitFor({ state: 'hidden' });
  ok(await p.getByRole('heading', { name: 'Edit button' }).count() === 0, 'the lift that ends the hold does not open the editor');

  ok(await p.getByRole('button', { name: /^Eraser/ }).isVisible() && await p.getByRole('button', { name: 'New', exact: true }).isVisible(), 'Eraser and New shift are in view without scrolling the shift row');
  await p.getByRole('button', { name: 'Edit', exact: true }).click();
  await p.getByRole('heading', { name: 'Your buttons', exact: true }).waitFor();
  const list = p.getByRole('dialog').getByRole('listitem');
  ok(await list.count() === 5, 'Edit shifts lists every shift button');
  await p.screenshot({ path: `${SHOTS}/paint-shifts-list.png` });
  await p.getByRole('button', { name: 'More for Gym' }).click();
  await p.getByRole('menuitem', { name: 'Delete' }).click();
  await p.getByRole('heading', { name: 'Your buttons', exact: true }).waitFor();
  await p.waitForFunction(() => !document.querySelector('.paint-tools')?.textContent.includes('Gym'));
  ok(await list.count() === 4, 'Delete takes the shift out of the list and the dock');
  ok(await day(at(week4[2])).evaluate((el) => el.classList.contains('is-other')), 'the day painted with it stays filled in');
  await p.getByRole('region', { name: 'Notifications' }).getByRole('button', { name: 'Undo' }).click();
  await p.waitForFunction(() => document.querySelector('.paint-tools')?.textContent.includes('Gym'));
  ok((await names(at(week4[2]), at(week4[2]) + 1))[0] === 'Gym', 'Undo in the toast brings the shift back, day and all');
  await p.keyboard.press('Escape');
  await p.getByRole('heading', { name: 'Your buttons', exact: true }).waitFor({ state: 'hidden' });

  // ---------- Find time sees painted shifts as busy ----------
  const store = await p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')));
  const mineBusy = store.availability.filter((x) => x.memberId === 'me' && x.status === 'busy');
  const hours = mineBusy.map((x) => (x.end - x.start) / 3600000);
  ok(hours.filter((h) => h === 8).length >= 4 * store.spaces.filter((s) => s.members.some((m) => m.id === 'me')).length, 'painted nights are saved as 8 h busy in each of your spaces');

  // ---------- Day timeline (WCW-062): Pro-only, open in a preview build ----------
  await p.goto(B + '/app/find-time');
  await p.waitForSelector('.avail');
  const locked = p.getByText('See everyone’s day on one line');
  if (process.env.PRO_PREVIEW === '1') {
    ok(await locked.count() === 0 && await p.locator('.tl-row').count() >= 3, 'preview build shows the day timeline with a row per person');
    // Find a day in the demo week with a free hour for everyone, then plan coffee there.
    const days = p.getByRole('group', { name: 'Day' }).getByRole('button');
    let found = false;
    for (let i = 0; i < await days.count() && !found; i++) {
      await days.nth(i).click();
      found = await p.getByRole('button', { name: 'Plan coffee' }).count() > 0;
    }
    ok(found && await p.locator('.tl-seg.is-together').count() > 0, 'a free hour together shows on the Together line');
    await p.locator('#tl-h').scrollIntoViewIfNeeded();
    await p.screenshot({ path: `${SHOTS}/day-timeline.png` });
    await p.getByRole('button', { name: 'Plan coffee' }).first().click();
    ok(await p.getByRole('textbox', { name: 'What’s the plan?' }).inputValue() === 'Coffee', 'planning that gap starts a plan called Coffee');
    await p.getByRole('button', { name: 'Add to calendar' }).click();
    await p.getByRole('region', { name: 'Notifications' }).getByText(/“Coffee” is in the calendar/).waitFor();
    ok(true, 'the coffee plan is in the calendar');
  } else {
    ok(await locked.count() === 1 && await p.getByRole('link', { name: 'See Pro' }).count() >= 1, 'without Pro the day timeline shows what it does and links to Pro');
  }

  // ---------- paint a partner's shifts from their row in Find time ----------
  await p.goto(B + '/app/find-time');
  await p.waitForSelector('.avail');
  await p.locator('.avail-cell:not([aria-label^="You,"])').first().click();
  const partner = p.getByRole('link', { name: /^Paint .+’s days$/ });
  const partnerName = (await partner.textContent()).trim().match(/^Paint (.+)’s days$/)[1];
  await partner.click();
  await p.waitForSelector('.paint-grid');
  ok(p.url().includes('member=') && await p.getByText(`For ${partnerName}.`, { exact: false }).count() === 1, `the paint screen opens for ${partnerName}`);
  await p.getByRole('button', { name: /^Night/ }).click();
  await p.getByRole('button', { name: 'Next month' }).click();
  const theirs = () => p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')).availability.filter((x) => x.memberId !== 'me' && x.end - x.start === 8 * 3600000).length);
  const before = await theirs();
  await day(at(week2[5])).click();
  ok(await theirs() === before + 1, 'a night painted for them is saved under their name, once');

  // ---------- shift workers are pointed at painting ----------
  await p.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('wcw-data-v1'));
    d.availability = d.availability.filter((a) => a.memberId !== 'me');
    localStorage.setItem('wcw-data-v1', JSON.stringify(d));
    const pr = JSON.parse(localStorage.getItem('wcw-prefs') || '{}');
    localStorage.setItem('wcw-prefs', JSON.stringify({ ...pr, work: 'shifts' }));
  });
  await p.goto(B + '/app/find-time');
  await p.waitForSelector('.avail');
  ok(await p.getByText('Working shifts?').count() === 1, 'someone who works shifts and has nothing filled in is offered Paint shifts first');

  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
