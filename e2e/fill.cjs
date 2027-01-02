// Fast availability entry (WCW-041): copy a day to the rest of the week, repeat
// last week; Import my calendar opens the import page (WCW-198, e2e/calendar-import.cjs). Undo works.
// Shift pattern (WCW-049, now Paint shifts → Common rotas) fills 4 weeks from a rota; /shifts and /promise render (WCW-050/051).
//   BASE_URL=http://localhost:3000 node e2e/fill.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const fs = require('node:fs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR || 'docs/screenshots';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

const pad = (n) => String(n).padStart(2, '0');
const icsDate = (d, hh) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(hh)}0000`;

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch();
  const ctx = await quiet(b, { ...devices['iPhone 13'] });
  const p = await ctx.newPage();
  const errors = [];
  const bodies = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('request', (r) => bodies.push(r.url() + ' ' + (r.postData() || '')));
  const toast = (re) => p.getByRole('region', { name: 'Notifications' }).getByText(re).last().waitFor();

  await p.goto(B + '/app');
  await p.click('text=Try it with demo data');
  await p.goto(B + '/app/find-time');
  await p.waitForSelector('.avail');
  const youRow = p.locator('.avail-row').filter({ has: p.locator('.avail-who', { hasText: /^You$/ }) });
  ok(await youRow.count() === 1, 'demo space has a "You" row');
  const youCells = youRow.locator('.avail-cell');
  const states = async () => Promise.all((await youCells.all()).map(async (c) => (await c.getAttribute('class')).replace('avail-cell is-', '')));

  // ---------- copy a day to the rest of the week ----------
  await p.getByRole('button', { name: 'Next week' }).click();
  await youCells.nth(0).click();
  await p.getByRole('button', { name: /^Free evening/ }).click();
  await p.getByRole('button', { name: 'Copy to the rest of the week' }).click();
  await toast(/Copied to \d+ more days/);
  ok(!(await p.getByRole('button', { name: 'Copy to the rest of the week' }).isVisible()), 'the day sheet closes after copying');
  const after = await states();
  ok(after.every((s) => s !== 'unknown'), `whole week filled from one day (${after.join(' ')})`);
  await p.getByRole('button', { name: 'Undo' }).click();
  const undone = await states();
  ok(undone.slice(1).filter((s) => s === 'unknown').length >= 1, 'Undo takes the copies back');

  // ---------- repeat last week ----------
  // Fill this week's Monday-ish first square, go a week ahead, repeat.
  await youCells.nth(2).click();
  await p.getByRole('button', { name: /^Free all day/ }).click();
  await p.getByRole('button', { name: 'Done' }).click();
  await p.getByRole('button', { name: 'Next week' }).click();
  const beforeRepeat = await states();
  await p.getByRole('button', { name: 'Repeat last week' }).click();
  await toast(/Copied last week into \d+ empty days/);
  const repeated = await states();
  ok(beforeRepeat[2] === 'unknown' && repeated[2] !== 'unknown', 'Repeat last week fills the same weekday a week later');
  await p.getByRole('button', { name: 'Repeat last week' }).click();
  await toast(/Nothing to repeat/);
  ok(true, 'repeating again changes nothing');
  // Fresh page: earlier toasts gone (the data stays on the device).
  await p.reload();
  await p.waitForSelector('.avail');

  // ---------- import (WCW-198): the button opens the import page, tested in e2e/calendar-import.cjs ----------
  ok(await p.getByRole('link', { name: 'Import my calendar' }).getAttribute('href') === '/app/import', 'Import my calendar opens the import page');

  // ---------- shift pattern (WCW-049), now under Paint shifts → Common rotas ----------
  // Fresh demo data for the rota.
  await p.evaluate(() => localStorage.clear());
  await p.goto(B + '/app');
  await p.click('text=Try it with demo data');
  await p.goto(B + '/app/paint');
  await p.waitForSelector('.paint-grid');
  const other = () => p.locator('.paint-day.is-other, .paint-day.is-painted').count();
  ok(await other() === 0, 'nothing filled yet');
  const openRota = async () => {
    await p.getByRole('button', { name: 'Common rotas' }).click();
    await p.getByRole('heading', { name: 'Shift pattern' }).waitFor();
  };
  await openRota();
  ok(await p.locator('.rota-day').count() === 7, 'a one-week preview of the rota is shown');
  // It asked for "the first working day of your current block" and counted from the pattern's first day (WCW-258).
  ok(await p.getByText('The day this whole pattern last started.').isVisible(), 'the first day it asks for is the one it counts from');
  await p.screenshot({ path: `${SHOTS}/app-find-time-shifts.png` });
  await p.getByRole('button', { name: 'Fill and keep going' }).click();
  await p.waitForFunction(() => document.querySelectorAll('.paint-day.is-other, .paint-day.is-painted').length > 0);
  ok(await other() > 0, 'the rota fills days on the paint calendar');
  await p.getByRole('button', { name: 'Undo' }).click();
  ok(await other() === 0, 'Undo takes the whole rota back');
  await openRota();
  await p.getByRole('button', { name: 'Fill and keep going' }).click();
  await p.waitForFunction(() => document.querySelectorAll('.paint-day.is-other, .paint-day.is-painted').length > 0);
  await p.goto(B + '/app/find-time');
  await p.waitForSelector('.avail');
  ok(await p.getByRole('button', { name: 'Shift pattern' }).count() === 0, 'Find time no longer has its own Shift pattern sheet');
  for (let i = 0; i < 3; i++) await p.getByRole('button', { name: 'Next week' }).click();
  const rota = await states();
  ok(rota.every((s) => s !== 'unknown'), `three weeks ahead is filled from the rota (${rota.join(' ')})`);
  ok(rota.includes('mixed') && rota.includes('free'), 'day shifts are busy with the evening free after (mixed), days off are free');

  // ---------- a day off is a day off in every language: it said "Vypnuto", like a switch (WCW-258) ----------
  const cz = await (await quiet(b, { ...devices['iPhone 13'], locale: 'cs-CZ' })).newPage();
  cz.on('pageerror', (e) => errors.push(e.message));
  await cz.goto(B + '/app');
  await cz.getByLabel('Jak ti máme říkat?').fill('Pat');
  await cz.getByRole('button', { name: 'Pokračovat' }).click();
  await cz.getByRole('radio', { name: 'Na směny' }).check({ force: true });
  await cz.getByRole('button', { name: 'Pokračovat', exact: true }).click();
  await cz.getByRole('button', { name: /^Volno/ }).click();
  await cz.locator('.setup-day').first().click();
  ok((await cz.locator('.setup-day').first().innerText()).includes('Volno') && await cz.getByText('Vypnuto').count() === 0, 'Czech setup: a day off is "Volno"');
  await cz.goto(B + '/app');
  await cz.getByText('Vyzkoušej to s ukázkovými daty').click();
  await cz.goto(B + '/app/paint');
  await cz.getByRole('button', { name: 'Běžné rozpisy' }).click();
  await cz.locator('.rota-day.is-off').first().waitFor();
  ok((await cz.locator('.rota-day.is-off').first().innerText()).includes('Volno'), 'Czech rota preview: a day off is "Volno"');

  // ---------- shift-worker landing test page (WCW-050) ----------
  await p.goto(B + '/shifts');
  ok(await p.getByRole('heading', { level: 1, name: /Opposite shifts/ }).isVisible(), '/shifts page renders');
  ok(await p.getByRole('cell', { name: 'Both off' }).count() >= 1, 'the rota example shows shared days off');
  ok(await p.locator('a[href="/t?from=shifts"]').count() === 1, '/shifts hands over to Free Together with from=shifts');
  const robots = await p.locator('meta[name="robots"]').getAttribute('content');
  ok(!robots || !robots.includes('noindex'), '/shifts is open to search (WCW-127)');
  // Mobile audit 2026-12-26: "Add my rota" opened Find time, where there is no rota to add.
  await p.getByRole('link', { name: 'Add my rota' }).click();
  await p.getByRole('heading', { name: 'Shift pattern' }).waitFor();
  ok(new URL(p.url()).pathname === '/app/paint', 'Add my rota opens the shift pattern on Paint your days');
  await p.waitForFunction(() => !location.search.includes('open='));
  await p.reload();
  await p.getByRole('button', { name: 'Common rotas' }).waitFor();
  ok(await p.getByRole('heading', { name: 'Shift pattern' }).count() === 0, 'a reload, or coming back, does not open the shift pattern again');
  await p.goto(B + '/promise');
  ok(await p.getByRole('heading', { level: 1, name: 'Our promise' }).isVisible(), '/promise page renders');
  ok(await p.getByRole('note').filter({ hasText: /not been checked by a lawyer/ }).isVisible(), '/promise still says it is a draft');

  ok(errors.length === 0, `no page errors (${errors.join('; ')})`);
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
