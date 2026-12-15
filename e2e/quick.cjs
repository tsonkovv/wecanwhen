// Smarter Add forms (WCW-069): a plan typed as one line fills the day and time,
// shows what it read as chips that can be taken off, and day/time chips set the pickers.
//   BASE_URL=http://localhost:3000 node e2e/quick.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const fs = require('node:fs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR || 'docs/screenshots';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch();
  const ctx = await quiet(b, { ...devices['Pixel 7'] });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(B + '/app');
  await p.click('text=Try it with demo data');
  await p.waitForTimeout(1200);

  await p.goto(B + '/app/add');
  const what = p.getByRole('textbox', { name: 'What' }).first();
  await what.fill('dinner at Luigi’s fri 7:30pm');
  const chips = p.locator('.quick-chip');
  await chips.first().waitFor();
  ok((await chips.count()) === 2, 'day and time read from the line show as two chips');
  ok((await chips.nth(1).innerText()).includes('19:30'), 'time chip says 19:30');
  ok((await p.getByRole('group', { name: 'Quick times' }).getByRole('button', { pressed: true }).count()) === 0, 'no slot chip pressed for 19:30');
  await p.screenshot({ path: `${SHOTS}/wcw-069-quick-plan.png` });

  // Take the time chip off: the words go from the line, the time falls back.
  await chips.nth(1).getByRole('button').last().click();
  ok(!(await what.inputValue()).includes('7:30pm'), 'removing the time chip takes "7:30pm" out of the line');

  // A day chip wins over the typed day until the line's day changes again.
  await p.getByRole('group', { name: 'Quick days' }).getByRole('button', { name: 'Tomorrow' }).click();
  ok(await p.getByRole('group', { name: 'Quick days' }).getByRole('button', { name: 'Tomorrow', pressed: true }).count() === 1, 'Tomorrow chip is pressed after a tap');
  await p.getByRole('group', { name: 'Quick times' }).getByRole('button', { name: 'Evening' }).click();
  ok(await p.getByRole('group', { name: 'Quick times' }).getByRole('button', { name: 'Evening', pressed: true }).count() === 1, 'Evening chip sets 19:00–21:00');

  await p.getByRole('button', { name: 'Add plan' }).click();
  await p.waitForTimeout(800);
  const saved = await p.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('wcw-data-v1') || '{}');
    const ev = (s.events || []).find((e) => e.title === 'Dinner at Luigi’s');
    return ev ? { h: new Date(ev.start).getHours(), d: new Date(ev.start).getDate() } : null;
  });
  const tomorrow = new Date(Date.now() + 86_400_000).getDate();
  ok(saved && saved.h === 19 && saved.d === tomorrow, 'saved as “Dinner at Luigi’s”, tomorrow 19:00, title capitalised');

  // Name alone: a usual slot is guessed and said so.
  await p.goto(B + '/app/add');
  await p.getByRole('textbox', { name: 'What' }).first().fill('Lunch with Sam');
  ok(await p.getByText('Usually 12:30–13:30').count() === 1, 'lunch guesses 12:30–13:30');
  ok(errors.length === 0, 'no page errors: ' + errors.join(' | '));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
