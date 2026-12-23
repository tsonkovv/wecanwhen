// Roadmap 2026-12-20 Batch A in the app: countdown to together on Today (A3), a plan a shift
// killed gets a new best bet and moves in one tap (A2), a rota that keeps going by itself (A2).
//   BASE_URL=http://localhost:3000 node e2e/loop.cjs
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

  // ---------- A3 countdown ----------
  await reset(p);
  await add(p, [['me', 2, '18:00', '23:00', 'free'], ['demo-jamie', 2, '19:00', '23:30', 'free'], ['demo-jamie', 0, '19:00', '07:00', 'busy']]);
  await p.reload();
  const cd = p.getByTestId('countdown');
  await cd.waitFor();
  ok(await cd.getByText('Next evening together').isVisible(), `${tag}: Today opens with the next evening together`);
  ok(await cd.getByRole('heading', { name: 'In 2 days' }).isVisible(), `${tag}: counted down in days`);
  ok(/19:00/.test(await cd.innerText()), `${tag}: from 19:00, when both are free (Prague time)`);
  await shot(p, `loop-${tag}-countdown.png`, cd);
  await cd.getByRole('button', { name: 'Plan something' }).click();
  const dialog = p.getByRole('dialog');
  await dialog.getByRole('textbox').first().fill('Dinner');
  await dialog.getByRole('button', { name: 'Add plan' }).click();
  await p.waitForTimeout(400);
  await p.reload();
  await cd.waitFor();
  ok(await cd.getByText('Next plan together').isVisible() && await cd.getByText('Dinner').isVisible(), `${tag}: the plan made from it takes over the countdown`);

  // ---------- A2 rescue ----------
  await reset(p);
  await add(p, [
    ['me', 2, '17:00', '23:00', 'free'], ['demo-jamie', 2, '19:00', '07:00', 'busy'],
    ['me', 4, '17:00', '23:00', 'free'], ['demo-jamie', 4, '17:00', '23:00', 'free'],
  ], [['plan-1', 'Dinner', 2, '19:00', '21:00']]);
  await p.reload();
  const rp = p.getByTestId('rescue-prompt');
  await rp.waitFor();
  ok(await rp.getByText('“Dinner” clashes with a shift now').isVisible(), `${tag}: a plan a shift now runs into is flagged`);
  ok(/New best bet: .*19:00/.test(await rp.innerText()), `${tag}: with a new best bet at the same time of day`);
  await shot(p, `loop-${tag}-rescue.png`, rp);
  await rp.getByRole('button', { name: 'Move it' }).click();
  await p.getByText(/Moved “Dinner” to/).first().waitFor();
  const moved = await p.evaluate(() => { const e = JSON.parse(localStorage.getItem('wcw-data-v1')).events.find((x) => x.id === 'plan-1'); const d = new Date(e.start); return [Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5), d.getHours()]; });
  ok(moved[0] === 4 && moved[1] === 19, `${tag}: Move puts it on the free evening at 19:00`);
  await rp.waitFor({ state: 'detached', timeout: 3000 }); // it folds away (WCW-219)
  ok(!(await rp.count()), `${tag}: and the alert goes`);

  // ---------- A2 rota keeps going ----------
  await reset(p);
  await p.goto(B + '/app/paint');
  await p.getByRole('button', { name: 'Common rotas' }).click();
  const sheet = p.getByRole('dialog');
  ok(await sheet.getByRole('checkbox', { name: /Keep it going/ }).isChecked(), `${tag}: keep it going is on by default`);
  await shot(p, `loop-${tag}-rota-sheet.png`);
  await sheet.getByRole('button', { name: 'Fill and keep going' }).click();
  await p.getByTestId('rota-running').waitFor();
  const rota = await p.evaluate(() => JSON.parse(localStorage.getItem('wcw-rota')));
  ok(rota && rota.kind === 'preset', `${tag}: the rota is saved on this phone`);
  await shot(p, `loop-${tag}-rota-running.png`, p.getByTestId('rota-running'));
  // A week later: pretend the last week was never filled, open the app, it fills by itself.
  const before = await p.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('wcw-data-v1'));
    const r = JSON.parse(localStorage.getItem('wcw-rota'));
    const cut = new Date(); cut.setHours(0, 0, 0, 0); cut.setDate(cut.getDate() + 35);
    s.availability = s.availability.filter((a) => a.start < cut.getTime());
    const y = new Date(cut); y.setDate(y.getDate() - 1);
    r.filledTo = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`;
    localStorage.setItem('wcw-data-v1', JSON.stringify(s));
    localStorage.setItem('wcw-rota', JSON.stringify(r));
    return s.availability.length;
  });
  await p.goto(B + '/app');
  await p.waitForSelector('main .today-widget');
  await p.waitForTimeout(500);
  const after = await p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')).availability.length);
  ok(after > before, `${tag}: opening the app fills the new week by itself (${before} → ${after} entries)`);
  const t0 = Date.now();
  await p.goto(B + '/app/paint');
  await p.getByRole('button', { name: 'Next month' }).click();
  await p.locator('.paint-day.is-painted').first().waitFor();
  ok(Date.now() - t0 < 30_000, `${tag}: next month is already painted`);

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
