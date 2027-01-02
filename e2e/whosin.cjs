// Who's in (WCW-052): answer a plan with going / maybe / can't, then split a cost
// between the people going without picking them again.
//   BASE_URL=http://localhost:3000 node e2e/whosin.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const fs = require('node:fs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR || 'docs/screenshots';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const pad = (n) => String(n).padStart(2, '0');

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch();
  const ctx = await quiet(b, { ...devices['iPhone 13'] });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));

  await p.goto(B + '/app');
  await p.click('text=Try it with demo data');
  const d = new Date(); d.setDate(d.getDate() + 3);
  await p.goto(`${B}/app/calendar?date=${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`);
  const row = p.getByText('Board games at Noor’s');
  await row.waitFor();
  ok(await p.getByText(/2 going · 1 maybe · 1 can’t/).isVisible(), 'the plan shows who answered in the list');

  await row.click();
  ok(await p.getByRole('heading', { name: 'Board games at Noor’s' }).isVisible(), 'tapping the plan opens Who’s in');
  // WCW-068: the plan opens as an invitation card: stamp with the day, the time under the pen line, a tear line.
  ok(await p.locator('.ic .ic-stamp-big').textContent() === String(d.getDate()), 'the invitation stamp shows the plan’s day');
  ok(await p.locator('.ic .ic-when-text').isVisible() && await p.locator('.ic .ic-tear').count() === 1, 'the time is marked and the answers sit under a tear line');
  const mine = p.getByTestId('my-answer');
  ok(await mine.getByText('Are you coming?').isVisible() && await p.getByRole('button', { name: /: (Going|Maybe|Can’t)$/ }).count() === 3, 'it asks me, and only me (WCW-256)');
  await mine.getByRole('button', { name: /: Going$/ }).click();
  await p.getByText(/^3 going · 1 maybe · 1 can’t/).waitFor();
  ok(true, 'my answer counts straight away');
  await mine.getByRole('button', { name: /: Going$/ }).click();
  await p.getByText(/^2 going · 1 maybe · 1 can’t · 1 not answered/).waitFor();
  ok(true, 'tapping the same answer again takes it back');
  await mine.getByRole('button', { name: /: Going$/ }).click();
  await p.getByText(/^3 going/).waitFor();
  await p.screenshot({ path: `${SHOTS}/app-whos-in.png` });

  // The short way, one amount, is in costs-together.cjs; the whole form is one tap further (WCW-217).
  await p.getByRole('button', { name: 'Add what it cost' }).click();
  await p.getByRole('button', { name: 'More options' }).click();
  const what = p.getByRole('textbox', { name: 'What for' });
  await what.waitFor();
  ok(await what.inputValue() === 'Board games at Noor’s', 'the cost is named after the plan');
  await p.waitForTimeout(400); await p.screenshot({ path: `${SHOTS}/app-whos-in-split.png` });
  const pressed = await p.getByRole('group', { name: 'Split equally between' }).locator('button[aria-pressed="true"]').count();
  ok(pressed === 3, `only the 3 people going are picked (${pressed})`);
  await p.getByRole('textbox', { name: 'Amount' }).fill('30');
  await p.getByRole('button', { name: /^Add (cost|€)/ }).click();
  await p.getByText(/split between 3/).first().waitFor();
  ok(true, 'the cost is split between the people going');

  ok(errors.length === 0, `no page errors (${errors.join('; ')})`);
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
