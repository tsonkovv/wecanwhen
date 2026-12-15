// Empty Today sections (WCW-088): a compact row you type into, not a big empty box.
// Type "milk, eggs" and press Return: both land on the list, with Undo.
//   BASE_URL=http://localhost:3000 node e2e/today-empty.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

(async () => {
  const b = await chromium.launch();
  const ctx = await quiet(b, { ...devices['iPhone 13'], locale: 'en-GB' });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(B + '/app');
  await p.getByRole('button', { name: /demo data/i }).click();
  await p.waitForSelector('main .today-widget');
  // Empty the lists so Today shows its empty states.
  await p.evaluate(() => { const k = 'wcw-data-v1'; const s = JSON.parse(localStorage.getItem(k)); s.tasks = []; s.shopping = []; s.polls = []; s.expenses = []; localStorage.setItem(k, JSON.stringify(s)); });
  await p.reload();
  await p.waitForSelector('main .today-widget');

  const hollow = await p.evaluate(() => [...document.querySelectorAll('main .today-widget')]
    .filter((w) => getComputedStyle(w).display !== 'none' && w.getBoundingClientRect().height === 0).map((w) => w.dataset.widget));
  ok(hollow.length === 0, `a card with nothing to show (Balances, no costs) leaves no empty slot ${JSON.stringify(hollow)}`);

  const shop = p.locator('.today-widget[data-widget="shopping"]');
  const box = shop.locator('.quick-add');
  ok(await box.isVisible(), 'an empty Shopping card is one row to type into');
  const h = (await box.boundingBox()).height;
  ok(h < 80, `the row is compact (${Math.round(h)} px)`);
  await shop.getByRole('textbox', { name: 'Add to the list' }).fill('milk, eggs');
  await p.keyboard.press('Enter');
  await shop.getByText('Milk', { exact: true }).waitFor({ timeout: 3000 });
  ok(await shop.getByText('Eggs', { exact: true }).isVisible(), 'Return adds both items to the list');
  await p.getByRole('button', { name: 'Undo' }).click();
  await shop.locator('.quick-add').waitFor({ timeout: 3000 });
  ok(true, 'Undo takes them back off');

  const chores = p.locator('.today-widget[data-widget="chores"]');
  await chores.getByRole('textbox', { name: 'Add a chore' }).fill('Bins every Tue');
  await chores.getByRole('button', { name: 'Add', exact: true }).click();
  await chores.getByText('Bins', { exact: true }).waitFor({ timeout: 3000 });
  ok(true, 'a chore typed as one line is added');

  ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
