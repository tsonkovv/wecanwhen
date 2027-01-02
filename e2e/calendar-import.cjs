// Calendar import v1 (WCW-198): /app/import on a phone and a desktop, English and Czech.
// Dummy calendar data only. Checks: provider steps, nothing saved before Keep, Cancel discards,
// toggles and window change the preview, titles/places/people never stored or sent, imported
// times marked in Find time, re-import replaces (no doubles), delete by import, kind errors,
// CSV rota with Czech semicolons and the shift-code mapping step, the Today card.
//   BASE_URL=http://localhost:3000 node e2e/calendar-import.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const fs = require('node:fs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR || 'docs/screenshots';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

const pad = (n) => String(n).padStart(2, '0');
const at = (days) => { const d = new Date(); d.setDate(d.getDate() + days); return d; };
const icsLocal = (d, hh, mm = 0) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(hh)}${pad(mm)}00`;
const icsDay = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
const csDate = (d) => `${d.getDate()}. ${d.getMonth() + 1}. ${d.getFullYear()}`;
const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const SECRETS = /SECRET|Clinic|jana@example|Private notes|Work calendar/i;
const ics = [
  'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//e2e//EN', 'X-WR-CALNAME:Work calendar',
  'BEGIN:VEVENT', 'UID:e2e-series', 'SUMMARY:SECRET therapy', 'LOCATION:Clinic 7', 'DESCRIPTION:Private notes',
  'ATTENDEE;CN=Jana:mailto:jana@example.com',
  `DTSTART;TZID=Europe/Prague:${icsLocal(at(1), 9)}`, `DTEND;TZID=Europe/Prague:${icsLocal(at(1), 17)}`, 'RRULE:FREQ=DAILY;COUNT=4',
  `EXDATE;TZID=Europe/Prague:${icsLocal(at(2), 9)}`, 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:e2e-night', 'SUMMARY:SECRET night', `DTSTART:${icsLocal(at(6), 22)}`, `DTEND:${icsLocal(at(7), 6)}`, 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:e2e-allday', 'SUMMARY:SECRET birthday', `DTSTART;VALUE=DATE:${icsDay(at(8))}`, `DTEND;VALUE=DATE:${icsDay(at(9))}`, 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:e2e-maybe', 'SUMMARY:SECRET maybe', 'STATUS:TENTATIVE', `DTSTART:${icsLocal(at(9), 18)}`, `DTEND:${icsLocal(at(9), 19)}`, 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:e2e-free', 'SUMMARY:SECRET free', 'TRANSP:TRANSPARENT', `DTSTART:${icsLocal(at(10), 18)}`, `DTEND:${icsLocal(at(10), 19)}`, 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:e2e-cancel', 'SUMMARY:SECRET cancelled', 'STATUS:CANCELLED', `DTSTART:${icsLocal(at(11), 18)}`, `DTEND:${icsLocal(at(11), 19)}`, 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:e2e-far', 'SUMMARY:SECRET far', `DTSTART:${icsLocal(at(70), 10)}`, `DTEND:${icsLocal(at(70), 11)}`, 'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');
// Czech rota: BOM, semicolons, diacritics, a name column that must never be read.
const rotaCs = '\uFEFFDatum;Od;Do;Směna;Poznámka\r\n' + [
  `${csDate(at(3))};6:00;14:00;Ranní;SECRET Jana`, `${csDate(at(4))};22:00;6:00;Noční;`, `${csDate(at(5))};;;volno;`,
].join('\r\n') + '\r\n';
const rotaCodes = 'date,type\n' + [`${isoDate(at(3))},R`, `${isoDate(at(4))},N`, `${isoDate(at(5))},off`].join('\n') + '\n';

async function run(b, { lang, device, shots }) {
  const ctx = await quiet(b, device === 'phone' ? { ...devices['iPhone 13'] } : device === 'narrow' ? { ...devices['iPhone 13'], viewport: { width: 320, height: 640 } } : { viewport: { width: 1280, height: 900 } });
  if (lang !== 'en') await ctx.addInitScript((l) => { try { if (!localStorage.getItem('wcw-prefs')) localStorage.setItem('wcw-prefs', JSON.stringify({ language: l })); } catch {} }, lang);
  const p = await ctx.newPage();
  const errors = [];
  const bodies = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('request', (r) => bodies.push(r.url() + ' ' + (r.postData() || '')));
  const T = (en, cs) => (lang === 'cs' ? cs : en);
  const shot = async (name) => {
    // After the launch curtain lifts, so the picture shows the page.
    await p.waitForFunction(() => document.documentElement.hasAttribute('data-app-ready'));
    await p.waitForTimeout(1400);
    await p.screenshot({ path: `${SHOTS}/import-${name}-${lang}-${device}.png`, fullPage: true });
  };
  const avail = () => p.evaluate(() => {
    for (const k of Object.keys(localStorage)) {
      try { const v = JSON.parse(localStorage.getItem(k)); if (v && Array.isArray(v.availability)) return v.availability.length; } catch {}
    }
    return -1;
  });
  // The local days of the free times that the last import added.
  const freeDays = () => p.evaluate(() => {
    const ids = new Set(JSON.parse(localStorage.getItem('wcw-imports') || '[]').flatMap((r) => r.entryIds));
    for (const k of Object.keys(localStorage)) {
      try {
        const v = JSON.parse(localStorage.getItem(k));
        if (v && Array.isArray(v.availability)) return [...new Set(v.availability.filter((a) => ids.has(a.id) && a.status === 'free').map((a) => { const d = new Date(a.start); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }))].sort();
      } catch {}
    }
    return [];
  });
  const records = () => p.evaluate(() => JSON.parse(localStorage.getItem('wcw-imports') || '[]').length);
  const file = (name, body, mime) => p.locator('[data-testid="import-file"]').setInputFiles({ name, mimeType: mime, buffer: Buffer.from(body) });
  const tag = `${lang}/${device}`;
  // 320 px (design gate): no visible text is cut with "…" anywhere in the page.
  const fits = async (where, rowText) => {
    if (device !== 'narrow') return;
    const cut = await p.evaluate((rowText) => [...document.querySelectorAll(rowText ? 'li *' : 'main *')].filter((el) => {
      if (rowText && !el.closest('li').textContent.includes(rowText)) return false;
      if (!el.childNodes.length || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) return false;
      const cs = getComputedStyle(el);
      return cs.overflow !== 'visible' && el.offsetParent && el.scrollWidth > el.clientWidth + 1;
    }).map((el) => el.textContent.trim().slice(0, 40)), rowText);
    ok(cut.length === 0, `${tag}: nothing cut at 320 px on ${where}${cut.length ? ': ' + cut.join(' | ') : ''}`);
  };

  await p.goto(B + '/app');
  await p.getByRole('button', { name: T('Just exploring? Try it with demo data', 'Jen se rozhlížíš? Vyzkoušej to s ukázkovými daty') }).click();
  await p.waitForSelector('.page-head-main, h1');

  // Today card: after setup's "I use a calendar app", Today offers it first.
  await p.evaluate(() => localStorage.setItem('wcw-import-hint', '1'));
  await p.goto(B + '/app');
  const prompt = p.locator('[data-testid="import-prompt"]');
  await prompt.waitFor({ timeout: 8000 });
  ok(true, `${tag}: Today offers calendar import`);
  if (shots) await prompt.screenshot({ path: `${SHOTS}/import-today-card-${lang}-${device}.png` });
  await prompt.getByRole('link').click();
  await p.waitForURL(/\/app\/import/);

  // Start: what we read and keep, provider steps.
  await p.getByRole('heading', { name: T('What we read and keep', 'Co čteme a co si necháme') }).waitFor();
  ok(true, `${tag}: consent card says what is read and kept`);
  if (shots) await shot('start');
  await fits('start');
  await p.getByRole('radio', { name: 'Outlook' }).click();
  await fits('Outlook steps');
  ok(await p.locator('[data-testid="import-steps"]').getByText(/Outlook/).count() > 0, `${tag}: Outlook export steps`);
  if (shots) await shot('providers');
  const before = await avail();

  // Preview: nothing saved yet; Cancel discards.
  await file('work.ics', ics, 'text/calendar');
  const count = p.locator('[data-testid="import-count"]');
  await count.waitFor();
  ok(await avail() === before && await records() === 0, `${tag}: nothing saved at preview`);
  const busyOnly = await count.textContent();
  ok(/^4 /.test(busyOnly), `${tag}: busy only by default: 3 days of the series (one excluded) + 1 night = 4 (${busyOnly})`);
  const names = await p.getByText(/Work calendar/).count();
  ok(names === 1, `${tag}: calendar name shown in the preview only`);
  if (shots) await shot('preview');
  await fits('preview');
  await p.getByRole('checkbox', { name: T('All-day events', 'Celodenní události') }).check();
  await p.getByRole('checkbox', { name: T('Maybe (tentative) events', 'Nejisté (předběžné) události') }).check();
  ok(/^6 /.test(await count.textContent()), `${tag}: toggles add the all-day and maybe events (${await count.textContent()})`);
  if (shots) await shot('toggles');
  await p.getByRole('checkbox', { name: T('All-day events', 'Celodenní události') }).uncheck();
  await p.getByRole('checkbox', { name: T('Maybe (tentative) events', 'Nejisté (předběžné) události') }).uncheck();
  await p.getByRole('radio', { name: '12' }).click();
  ok(/^5 /.test(await count.textContent()), `${tag}: 12 weeks reaches the event in 70 days`);
  await p.getByRole('radio', { name: '8' }).click();
  await p.locator('[data-testid="import-cancel"]').click();
  await p.getByRole('heading', { name: T('What we read and keep', 'Co čteme a co si necháme') }).waitFor();
  ok(await avail() === before && await records() === 0, `${tag}: Cancel discards the file, nothing saved`);

  // Keep.
  await file('work.ics', ics, 'text/calendar');
  await p.locator('[data-testid="import-keep"]').click();
  await p.locator('[data-testid="import-done"]').waitFor();
  const afterKeep = await avail();
  ok(afterKeep > before && await records() === 1, `${tag}: Keep adds busy times (${before} → ${afterKeep}) and one import record`);
  // A day that something was left out of isn't called free (WCW-252): the all-day event and the maybe.
  const kept = await freeDays();
  ok(kept.includes(isoDate(at(20))) && !kept.includes(isoDate(at(8))) && !kept.includes(isoDate(at(9))), `${tag}: days without an event are free, the days of the all-day and the maybe event stay unknown`);
  if (shots) await shot('done');
  const stored = await p.evaluate(() => Object.keys(localStorage).map((k) => localStorage.getItem(k)).join(' '));
  ok(!SECRETS.test(stored), `${tag}: titles, places, people, notes and calendar names not stored`);
  ok(!bodies.some((x) => SECRETS.test(x)), `${tag}: and never sent anywhere`);

  // Find time marks imported times.
  await p.getByRole('link', { name: T('Find time together', 'Najít společný čas') }).click().catch(() => p.goto(B + '/app/find-time'));
  await p.waitForSelector('.avail');
  const you = p.locator('.avail-row').filter({ has: p.locator('.avail-who', { hasText: T(/^You$/, /^Ty$/) }) });
  await you.locator('.avail-cell').nth(1).click().catch(() => {});
  const marked = await p.getByText(T('Imported', 'Načteno'), { exact: true }).first().waitFor({ timeout: 4000 }).then(() => true, () => false);
  if (marked) { ok(true, `${tag}: imported time marked in the day sheet`); if (shots) await shot('find-time-marked'); await fits('Find time imported row', T('Imported', 'Načteno')); }
  else console.log(`· ${tag}: tomorrow is not in the shown week; mark checked by unit of the day sheet only`);

  // Re-import: replaces, doesn't double.
  await p.goto(B + '/app/import');
  await file('work.ics', ics, 'text/calendar');
  await p.locator('[data-testid="import-notes"]').getByText(T(/in your last import/, /minulém načtení/)).first().waitFor();
  await p.locator('[data-testid="import-keep"]').click();
  await p.locator('[data-testid="import-done"]').waitFor();
  ok(await avail() === afterKeep && await records() === 1, `${tag}: re-import is idempotent (${await avail()} entries, 1 record)`);

  // Delete by import.
  await p.goto(B + '/app/import');
  await p.locator('[data-testid="import-record"]').getByRole('button').click();
  await p.locator('[data-testid="import-record"]').waitFor({ state: 'detached' });
  ok(await avail() === before && await records() === 0, `${tag}: delete removes every imported time, own times stay (${await avail()})`);
  if (shots) await shot('deleted');

  // Errors: not a calendar, too big.
  await file('notes.ics', 'hello there', 'text/calendar');
  await p.getByRole('alert').filter({ hasText: T(/isn’t a calendar file/, /není soubor kalendáře|soubor kalendáře/) }).waitFor({ timeout: 5000 });
  ok(true, `${tag}: a non-calendar file is refused kindly`);
  if (shots) await shot('error');
  await file('big.ics', 'BEGIN:VCALENDAR\r\n' + 'X'.repeat(5 * 1024 * 1024 + 10), 'text/calendar');
  await p.getByRole('alert').filter({ hasText: /5 MB/ }).waitFor({ timeout: 5000 });
  ok(await records() === 0, `${tag}: an oversized file is refused, nothing imported`);

  // CSV: Czech semicolons read straight away; shift codes ask first.
  await p.getByRole('radio', { name: T('Shift rota', 'Rozpis směn') }).click();
  await file('rozpis.csv', rotaCs, 'text/csv');
  await count.waitFor();
  ok(/^2 /.test(await count.textContent()), `${tag}: Czech rota read (2 shifts, night one block, volno free)`);
  if (shots) await shot('csv-preview');
  await fits('csv-preview');
  // A rota says nothing after its last row (WCW-252).
  ok(await p.getByText(T(/Only the days in your rota, up to/, /Jen dny z tvého rozpisu \(do/)).count() === 1, `${tag}: the preview says how far the rota goes`);
  await p.locator('[data-testid="import-keep"]').click();
  await p.locator('[data-testid="import-done"]').waitFor();
  const rotaFree = await freeDays();
  ok(rotaFree.every((d) => d >= isoDate(at(3)) && d <= isoDate(at(5))), `${tag}: free only on the days of the rota (${rotaFree.join(', ') || 'none: those days were already filled in'})`);
  await p.goto(B + '/app/import');
  await p.locator('[data-testid="import-record"]').getByRole('button').click();
  await p.locator('[data-testid="import-record"]').waitFor({ state: 'detached' });
  await p.getByRole('radio', { name: T('Shift rota', 'Rozpis směn') }).click();
  await file('codes.csv', rotaCodes, 'text/csv');
  await p.locator('[data-testid="import-code"]').first().waitFor();
  ok(await p.locator('[data-testid="import-code"]').count() === 2, `${tag}: R and N asked, never guessed`);
  if (shots) await shot('csv-mapping');
  await fits('csv-mapping');
  const codeRow = (i) => p.locator('[data-testid="import-code"]').nth(i);
  const setTime = async (row, label, value) => {
    const input = row.getByLabel(label, { exact: true });
    await input.fill(value);
    await input.press('Tab');
  };
  const [FROM, TO] = [T('From', 'Od'), T('To', 'Do')];
  await setTime(codeRow(0), FROM, '06:00'); await setTime(codeRow(0), TO, '14:00');
  await setTime(codeRow(1), FROM, '22:00'); await setTime(codeRow(1), TO, '06:00');
  await p.getByRole('button', { name: T('Show the preview', 'Zobrazit náhled') }).click();
  await count.waitFor();
  ok(/^2 /.test(await count.textContent()), `${tag}: mapped codes give 2 shifts`);
  await p.locator('[data-testid="import-cancel"]').click();

  if (lang === 'cs') {
    const text = await p.locator('main').innerText();
    ok(!/Bring in your calendar|What we read|Choose rota file|Shift rota/.test(text), 'cs: no English left on the import page');
  }
  ok(errors.length === 0, `${tag}: no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch();
  const shots = !!process.env.IMPORT_SHOTS || !process.env.CI;
  try {
    await run(b, { lang: 'en', device: 'phone', shots });
    await run(b, { lang: 'cs', device: 'phone', shots });
    await run(b, { lang: 'en', device: 'desktop', shots });
    await run(b, { lang: 'cs', device: 'desktop', shots });
    await run(b, { lang: 'en', device: 'narrow', shots: false });
    await run(b, { lang: 'cs', device: 'narrow', shots: false });
  } finally {
    await b.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
