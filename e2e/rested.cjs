// Roadmap 2026-12-20 Batch B1 in the app: sleep after a night shift is never offered as time
// together (Today countdown, Find time), and with Pro the golden hour is named and planned from.
//   BASE_URL=http://localhost:3000 node e2e/rested.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
/** A picture once the launch curtain has lifted and the cards have settled. */
const shot = async (p, file, el) => {
  if (!SHOTS) return;
  await p.waitForFunction(() => document.documentElement.hasAttribute('data-app-ready'));
  await p.waitForTimeout(1600);
  if (el) await el.evaluate((n) => n.scrollIntoView({ block: 'center' }));
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${SHOTS}/${file}` });
};

/** Home with only Jamie and me in view, no times, no plans: each step adds what it needs. */
const reset = (p) => p.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('wcw-data-v1'));
  const home = s.spaces.find((x) => x.kind === 'household');
  s.activeSpaceId = home.id;
  s.availability = [];
  s.events = [];
  s.tasks = s.tasks.filter((t) => t.spaceId !== home.id);
  localStorage.setItem('wcw-data-v1', JSON.stringify(s));
  localStorage.removeItem('wcw-rota');
});
/** Adds entries: [who, days from today, from, to, status] on the device's own clock. */
const add = (p, list, events = []) => p.evaluate(([list, events]) => {
  const s = JSON.parse(localStorage.getItem('wcw-data-v1'));
  const home = s.spaces.find((x) => x.kind === 'household');
  const at = (d, hhmm) => { const t = new Date(); t.setHours(0, 0, 0, 0); t.setDate(t.getDate() + d); const [h, m] = hhmm.split(':').map(Number); t.setHours(h, m); return t.getTime(); };
  const span = (d, a, b) => { const start = at(d, a); let end = at(d, b); if (end <= start) end = at(d + 1, b); return { start, end }; };
  list.forEach(([who, d, a, b, status], i) => s.availability.push({ id: `e2e-${Date.now()}-${i}`, spaceId: home.id, memberId: who, status, ...span(d, a, b) }));
  events.forEach(([id, title, d, a, b]) => s.events.push({ id, spaceId: home.id, title, allDay: false, ...span(d, a, b) }));
  localStorage.setItem('wcw-data-v1', JSON.stringify(s));
}, [list, events]);

async function run(b, opts, tag) {
  const ctx = await quiet(b, { ...opts, locale: 'en-GB', timezoneId: 'Europe/Prague' });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(B + '/app');
  await p.getByRole('button', { name: /demo data/i }).click();
  await p.waitForSelector('main .today-widget');

  // Jamie works nights 22:00–06:00; tomorrow both marked the whole day free from 08:00.
  await reset(p);
  await add(p, [['demo-jamie', 0, '22:00', '06:00', 'busy'], ['me', 1, '08:00', '23:00', 'free'], ['demo-jamie', 1, '08:00', '23:00', 'free']]);
  await p.reload();

  // ---------- B1 Today: the countdown never points at Jamie's sleep ----------
  const cd = p.getByTestId('countdown');
  await cd.waitFor();
  const cdText = await cd.innerText();
  ok(!/08:00/.test(cdText) && /13:00/.test(cdText), `${tag}: next time together starts after Jamie's sleep (13:00), not 08:00`);

  // ---------- B1 Find time ----------
  await p.goto(B + '/app/find-time');
  const conf = p.locator('section[aria-labelledby="conf-h"]');
  await conf.waitFor();
  await p.getByTestId('sleep-note').waitFor();
  ok(await p.getByTestId('sleep-note').isVisible(), `${tag}: Find time says sleep after a night shift is left out`);
  const confText = await conf.innerText();
  ok(/13:00/.test(confText) && !/08:00/.test(confText), `${tag}: the shared window starts at 13:00, after recovery`);
  const best = p.getByTestId('golden-best');
  if (await best.count()) {
    const t = await best.innerText();
    ok(/Golden hour/.test(t) && /Best start 18:00/.test(t), `${tag}: Pro names the golden hour, 18:00`);
    // Simplify item 6 (WCW-185): why it's the best bet and the what-if sit on the best card, one door.
    ok(await best.getByTestId('best-why').isVisible() && await best.getByRole('button', { name: 'What if I take a shift or swap one?' }).isVisible(), `${tag}: the best card says why and holds the what-if`);
    ok(await p.getByRole('button', { name: 'What if I take a shift or swap one?' }).count() === 1, `${tag}: no second what-if button below`);
    await best.getByRole('button', { name: 'Plan' }).click();
    const dialog = p.getByRole('dialog');
    await dialog.waitFor();
    ok(/18:00/.test(await dialog.innerText()), `${tag}: planning starts at the golden hour`);
    await p.keyboard.press('Escape');
  } else {
    ok(!/Golden hour/.test(confText), `${tag}: without Pro, no golden ranking (recovery only)`);
  }
  await shot(p, `rested-${tag}-find-time.png`, conf);

  // ---------- B2 what-if simulator (Pro) ----------
  const wi = p.getByRole('button', { name: 'What if I take a shift or swap one?' });
  if (await wi.count()) {
    const count = () => p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')).availability.length);
    const n0 = await count();
    await wi.click();
    const sheet = p.getByTestId('what-if');
    await sheet.waitFor();
    // Default: an extra shift tomorrow 17:00–23:00, which eats tomorrow's evening together.
    await sheet.getByText(/You’d lose 1 time together/).waitFor();
    const wt = await sheet.innerText();
    ok(/17:00\W*–\W*23:00/.test(wt), `${tag}: what-if shows the evening an extra shift would cost`);
    ok(await count() === n0, `${tag}: trying a change saves nothing`);
    await shot(p, `rested-${tag}-what-if.png`, sheet);
    await sheet.getByRole('radio', { name: 'Swap it off' }).click();
    await sheet.getByText(/No change to your time together|You’d gain/).first().waitFor();
    await sheet.getByRole('radio', { name: 'Extra shift' }).click();
    await sheet.getByRole('button', { name: 'Make the change' }).click();
    await p.getByText('Changed. Everyone sees your new times.').first().waitFor();
    const confAfter = await conf.innerText();
    ok(!/13:00\W*–\W*23:00/.test(confAfter), `${tag}: making the change updates time together`);
    await p.getByRole('button', { name: 'Undo' }).first().click();
    await p.waitForTimeout(300);
    ok(/13:00\W*–\W*23:00/.test(await conf.innerText()), `${tag}: Undo puts it back`);

    // The deep link still opens it (Simplify item 6).
    await p.goto(B + '/app/find-time?whatif=1');
    await p.getByTestId('what-if').waitFor();
    ok(true, `${tag}: /app/find-time?whatif=1 opens the what-if`);
  } else {
    ok(true, `${tag}: without Pro, no what-if simulator`);
  }

  ok(!errors.length, `${tag}: no page errors ${errors.join(' | ')}`);
  await ctx.close();
}

(async () => {
  const b = await chromium.launch();
  await run(b, devices['iPhone 13'], 'phone');
  await run(b, { ...devices['iPhone 13'], colorScheme: 'dark' }, 'phone-dark');
  await run(b, { viewport: { width: 1280, height: 860 } }, 'desktop');
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
