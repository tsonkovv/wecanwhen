// Fast availability entry (WCW-041): copy a day to the rest of the week, repeat
// last week, import busy times from an .ics file read on the device.
// Also: the calendar file's event titles never leave the device, Undo works.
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
  await p.getByRole('button', { name: 'Copy this day to the rest of the week' }).click();
  await toast(/Copied to \d+ more days/);
  ok(!(await p.getByRole('button', { name: 'Copy this day to the rest of the week' }).isVisible()), 'the day sheet closes after copying');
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

  // ---------- import an .ics file ----------
  const day = new Date(); day.setDate(day.getDate() + 1);
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//e2e//EN',
    'BEGIN:VEVENT', 'UID:e2e-1', 'SUMMARY:Secret therapy session', 'LOCATION:Private clinic',
    `DTSTART:${icsDate(day, 9)}`, `DTEND:${icsDate(day, 17)}`, 'RRULE:FREQ=DAILY;COUNT=3', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:e2e-2', 'SUMMARY:Birthday', 'DTSTART;VALUE=DATE:20270101', 'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  await p.getByRole('button', { name: 'Import my calendar' }).click();
  ok(await p.getByText(/only when you’re busy is saved/i).isVisible(), 'import explains that only busy is kept');
  await p.locator('[data-testid="ics-file"]').setInputFiles({ name: 'work.ics', mimeType: 'text/calendar', buffer: Buffer.from(ics) });
  await toast(/Added [1-3] busy times? for the next 4 weeks \(skipped 1 all-day\)/);
  ok(true, 'repeating busy times imported (minus what was already busy), all-day event skipped');
  const imported = await states();
  ok(imported.slice(1, 4).every((s) => s !== 'unknown'), `the imported days are no longer unknown (${imported.join(' ')})`);
  await p.screenshot({ path: `${SHOTS}/app-find-time-import.png`, fullPage: true });

  // Nothing about the events left the device, and the stored data has no titles.
  ok(!bodies.some((x) => /therapy|clinic/i.test(x)), 'event titles never sent anywhere');
  const stored = await p.evaluate(() => Object.keys(localStorage).map((k) => localStorage.getItem(k)).join(' '));
  ok(!/therapy|clinic/i.test(stored), 'event titles not stored on the device either');

  // A file that isn't a calendar is refused with a clear message.
  await p.getByRole('button', { name: 'Import my calendar' }).click();
  await p.locator('[data-testid="ics-file"]').setInputFiles({ name: 'notes.ics', mimeType: 'text/calendar', buffer: Buffer.from('hello') });
  // The file is read asynchronously, so wait for the message instead of checking once.
  const refused = await p.getByRole('alert').filter({ hasText: /isn’t a calendar file/ })
    .waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false);
  ok(refused, 'a non-calendar file is refused');

  // ---------- shift pattern (WCW-049), now under Paint shifts → Common rotas ----------
  // Fresh demo data: the import above already counted the next 4 weeks as free.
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

  // ---------- shift-worker landing test page (WCW-050) ----------
  await p.goto(B + '/shifts');
  ok(await p.getByRole('heading', { level: 1, name: /Opposite shifts/ }).isVisible(), '/shifts page renders');
  ok(await p.getByRole('cell', { name: 'Both off' }).count() >= 1, 'the rota example shows shared days off');
  ok(await p.locator('a[href="/t?from=shifts"]').count() === 1, '/shifts hands over to Free Together with from=shifts');
  const robots = await p.locator('meta[name="robots"]').getAttribute('content');
  ok(!robots || !robots.includes('noindex'), '/shifts is open to search (WCW-127)');
  await p.goto(B + '/promise');
  ok(await p.getByRole('heading', { level: 1, name: 'Our promise' }).isVisible(), '/promise page renders');
  ok(await p.getByRole('note').filter({ hasText: /not been checked by a lawyer/ }).isVisible(), '/promise still says it is a draft');

  ok(errors.length === 0, `no page errors (${errors.join('; ')})`);
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
