// Empty lists that teach (WCW-162): every empty module in a space shows one example you can add in one tap.
//   BASE_URL=http://localhost:3000 node e2e/empty-examples.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR;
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
  const id = await p.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('wcw-data-v1'));
    const me = s.spaces[0].members[0];
    s.spaces.push({ id: 'empty-sp', name: 'Cabin trip', kind: 'friends', owner: me.id, createdAt: Date.now(), members: [me, { id: 'demo-kai', name: 'Kai' }] });
    localStorage.setItem('wcw-data-v1', JSON.stringify(s));
    return 'empty-sp';
  });

  await p.goto(`${B}/app/space?id=${id}&tab=shopping`);
  await p.getByRole('button', { name: 'Try it: milk, bread, eggs' }).click();
  ok(await p.getByText('Eggs', { exact: true }).isVisible(), 'shopping: one tap adds an example list');

  await p.goto(`${B}/app/space?id=${id}&tab=tasks`);
  if (SHOTS) { await p.waitForTimeout(2500); await p.screenshot({ path: `${SHOTS}/empty-tasks.png` }); }
  await p.getByRole('button', { name: 'Try it: take the bins out' }).click();
  ok(await p.getByText('Take the bins out').first().isVisible(), 'to-dos: one tap adds an example');

  await p.goto(`${B}/app/space?id=${id}&tab=polls`);
  await p.getByRole('button', { name: 'Try it: where should we eat?' }).click();
  const dlg = p.getByRole('dialog');
  await dlg.waitFor();
  ok(await dlg.getByText(/Where should we eat on Friday\?/).count() > 0 || (await dlg.locator('input, textarea').first().inputValue()).includes('Where should we eat'), 'polls: example opens the poll form filled in');
  await p.keyboard.press('Escape');

  await p.goto(`${B}/app/space?id=${id}&tab=notes`);
  await p.getByRole('button', { name: 'Write the first note' }).click();
  await p.getByRole('dialog').waitFor();
  ok(true, 'notes: one tap opens a new note');
  ok(!errors.length, 'no page errors ' + errors.join(' | '));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
