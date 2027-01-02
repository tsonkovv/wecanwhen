// One swipe rule on every list (WCW-101): right to left deletes (with Undo),
// left to right shows Edit (and More for the rest of the menu). Checked on
// to-dos, groceries, Today, plans, costs, notes and people (each row also has
// its three-dot button), plus: a long swipe
// right on a row whose only verb is Edit opens it, More opens the hold menu,
// a vertical drag still scrolls and a drag from the screen's edge moves no row.
//   BASE_URL=http://localhost:3000 node e2e/swipe-rule.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

(async () => {
  const b = await chromium.launch();
  const ctx = await quiet(b, { ...devices['iPhone 13'] });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const cdp = await ctx.newCDPSession(p);
  let t0 = 0, n = 0;
  const touch = (type, x, y) => {
    if (type === 'touchStart') { t0 = Date.now() / 1000; n = 0; }
    return cdp.send('Input.dispatchTouchEvent', { type, timestamp: t0 + n++ * 0.016, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  };
  const centre = async (loc) => { await loc.evaluate((e) => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(150); const r = await loc.boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
  // A slow, deliberate drag (no fling), then let go.
  const dragAt = async (x, y, dx, dy, steps = 12) => {
    await touch('touchStart', x, y);
    for (let k = 1; k <= steps; k++) await touch('touchMove', x + (dx * k) / steps, y + (dy * k) / steps);
    await p.waitForTimeout(300);
    await touch('touchEnd');
    await p.waitForTimeout(450);
  };
  const drag = async (loc, dx, dy = 0) => { const [x, y] = await centre(loc); await dragAt(x, y, dx, dy); };
  // A finger tap where the button is (a scroll would close the open row).
  const tap = async (loc) => { const r = await loc.boundingBox(); const x = r.x + r.width / 2, y = r.y + r.height / 2; await touch('touchStart', x, y); await p.waitForTimeout(60); await touch('touchEnd'); await p.waitForTimeout(400); };
  const btn = (row, name) => row.getByRole('button', { name, exact: true });
  // Uncovered, not just in the DOM: the button is what a finger would hit there.
  const shown = async (loc) => {
    if (!(await loc.count()) || !(await loc.isVisible())) return false;
    return loc.evaluate((el) => { const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!hit && el.contains(hit); });
  };
  // A finger tap on empty page closes an open row, as on a phone.
  const shut = async () => {
    await touch('touchStart', 6, 70); await p.waitForTimeout(60); await touch('touchEnd');
    // Let the row spring fully home, so the next drag starts on a closed row.
    await p.waitForTimeout(700);
  };
  const menu = p.getByRole('menu');
  const data = () => p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')));

  await p.goto(B + '/app');
  await p.click('text=Try it with demo data');
  await p.getByRole('link', { name: /Spaces/ }).first().waitFor();
  const s0 = await data();
  const home = s0.spaces.find((s) => s.name === 'Home').id;

  // To-dos: right to left uncovers Delete; left to right uncovers Edit and More.
  await p.goto(`${B}/app/space?id=${home}&tab=tasks`);
  const row = p.getByRole('listitem').filter({ hasText: 'Car service' });
  await row.waitFor();
  const title = row.getByText('Car service', { exact: true });
  await drag(title, -140);
  ok(await shown(btn(row, 'Delete')), 'to-do: right to left uncovers Delete');
  await shut();
  await drag(title, 140);
  ok(await shown(btn(row, 'Edit')) && await shown(btn(row, 'More')), 'to-do: left to right uncovers Edit and More');
  ok(!(await menu.isVisible()), 'to-do: the swipe opens no menu by itself');
  await tap(btn(row, 'More'));
  await menu.waitFor({ timeout: 2000 });
  const items = await menu.getByRole('menuitem').allInnerTexts();
  ok(items.includes('Done') && items.includes('Delete'), `to-do: More opens its menu (${items.join(', ')})`);
  await p.keyboard.press('Escape');
  await p.waitForTimeout(300);
  await drag(title, 140);
  await tap(btn(row, 'Edit'));
  await p.getByRole('dialog').filter({ has: p.getByRole('heading', { name: 'Change task' }) }).waitFor({ timeout: 3000 });
  ok(true, 'to-do: Edit opens it');
  await p.keyboard.press('Escape');
  await p.waitForTimeout(500);
  // Delete from the swipe, with Undo.
  await drag(title, -140);
  await tap(btn(row, 'Delete'));
  await p.getByText('Deleted “Car service”').first().waitFor({ timeout: 3000 });
  ok(!(await data()).tasks.some((t) => t.title === 'Car service'), 'to-do: Delete removes it');
  await p.getByRole('button', { name: 'Undo' }).first().click();
  await p.waitForTimeout(400);
  ok((await data()).tasks.some((t) => t.title === 'Car service'), 'to-do: Undo brings it back');

  // A drag that starts at the screen's edge (iOS back) moves no row.
  const [, ey] = await centre(title);
  await dragAt(2, ey, 160, 0);
  ok(!(await shown(btn(row, 'Edit'))) && !(await menu.isVisible()), 'a drag from the screen edge moves no row');
  // A vertical drag still scrolls.
  await drag(title, 0, -120);
  ok(!(await shown(btn(row, 'Edit'))) && !(await shown(btn(row, 'Delete'))), 'a vertical drag scrolls, no swipe');

  // Groceries: same rule.
  await p.goto(`${B}/app/space?id=${home}&tab=shopping`);
  const g = p.locator('li[data-hold-key]').first();
  await g.waitFor();
  await drag(g, -140);
  ok(await shown(btn(g, 'Remove')), 'grocery: right to left uncovers Remove');
  await shut();
  await drag(g, 140);
  ok(await shown(btn(g, 'Edit')) && await shown(btn(g, 'More')), 'grocery: left to right uncovers Edit and More');
  await shut();

  // Costs: one you share can also go out as a receipt, so More stands beside Edit.
  await p.goto(`${B}/app/space?id=${home}&tab=money`);
  const cost = p.locator('li[data-hold-key]').first();
  await cost.waitFor();
  await drag(cost, -140);
  ok(await shown(btn(cost, 'Delete')), 'cost: right to left uncovers Delete');
  await shut();
  await drag(cost, 140);
  ok(await shown(btn(cost, 'Edit')) && await shown(btn(cost, 'More')), 'shared cost: left to right uncovers Edit and More');
  await tap(btn(cost, 'More'));
  ok(await menu.getByRole('menuitem', { name: 'Share as a receipt' }).isVisible(), 'shared cost: More has its receipt');
  await p.keyboard.press('Escape');
  await p.waitForTimeout(500);
  // One of your own has Edit alone, so a long swipe right opens it.
  const own = await p.evaluate(([space, me]) => {
    const d = JSON.parse(localStorage.getItem('wcw-data-v1'));
    const e = d.expenses.filter((x) => x.spaceId === space).sort((a, b) => b.date.localeCompare(a.date))[0];
    e.paidBy = me;
    e.shares = [{ memberId: me, amountMinor: e.totalMinor }];
    localStorage.setItem('wcw-data-v1', JSON.stringify(d));
    return e.id;
  }, [home, 'me']);
  await p.reload();
  const mine = p.locator(`li[data-hold-key="${own}"]`);
  await mine.waitFor();
  await drag(mine, 300);
  await p.getByRole('dialog').first().waitFor({ timeout: 3000 });
  ok(await p.getByRole('dialog').first().isVisible(), 'cost of your own: a long swipe right opens Edit');
  await p.keyboard.press('Escape');
  await p.waitForTimeout(500);

  // Notes: Copy and Delete.
  await p.goto(`${B}/app/space?id=${home}&tab=notes`);
  const note = p.locator('li[data-hold-key]').first();
  await note.waitFor();
  await drag(note, -140);
  ok(await shown(btn(note, 'Delete')), 'note: right to left uncovers Delete');
  await shut();
  await drag(note, 140);
  ok(await shown(btn(note, 'Edit')) && await shown(btn(note, 'More')), 'note: left to right uncovers Edit and More, like every list');
  await tap(btn(note, 'Edit'));
  const box = p.getByRole('dialog').getByRole('textbox', { name: 'Note' });
  await box.waitFor({ timeout: 3000 });
  ok((await box.inputValue()).length > 0, 'note: Edit brings its words back');
  await box.fill('Spare key is with the neighbours');
  await p.getByRole('button', { name: 'Save note' }).click();
  await p.getByText('Note saved').first().waitFor({ timeout: 3000 });
  ok((await data()).notes.some((x) => x.text === 'Spare key is with the neighbours'), 'note: saved in place');
  await p.waitForTimeout(600);

  // People: Remove asks first, so the row stays.
  await p.goto(`${B}/app/space?id=${home}&tab=people`);
  const person = p.locator('li[data-hold-key]').first();
  await person.waitFor();
  await drag(person, -140);
  ok(await shown(btn(person, 'Remove')), 'person: right to left uncovers Remove');
  await tap(btn(person, 'Remove'));
  // It asks first, or says why not yet (demo: Jamie still has money to settle).
  await p.getByRole('alertdialog').or(p.getByText('Settle up first')).first().waitFor({ timeout: 3000 });
  ok((await data()).spaces.find((s) => s.id === home).members.length === 2, 'person: Remove asks first, nobody is removed by a swipe');
  await p.keyboard.press('Escape');
  await p.waitForTimeout(400);

  // The quiet three-dot is on every row that swipes, on every list.
  for (const tab of ['tasks', 'shopping', 'money', 'notes']) {
    await p.goto(`${B}/app/space?id=${home}&tab=${tab}`);
    const rows = p.locator('li[data-hold-key]');
    await rows.first().waitFor();
    const n = await rows.count();
    const dots = await p.locator('li[data-hold-key]').filter({ has: p.getByRole('button', { name: /^More for / }) }).count();
    ok(n > 0 && dots === n, `${tab}: every row has its three-dot button (${dots}/${n})`);
  }

  // Today and Calendar use the same rows.
  await p.goto(`${B}/app`);
  const t = p.locator('li[data-hold-key]').first();
  await t.waitFor();
  await drag(t, -140);
  ok(await shown(t.getByRole('button', { name: /^(Delete|Remove)$/ })), 'Today: right to left uncovers Delete');
  await shut();
  const ev = (await data()).events[0];
  const d = new Date(ev.start);
  const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  await p.goto(`${B}/app/calendar?date=${iso}`);
  const plan = p.getByRole('listitem').filter({ hasText: ev.title }).first();
  await plan.waitFor();
  await drag(plan, 140);
  ok(await shown(btn(plan, 'Edit')) && await shown(btn(plan, 'More')), 'plan: left to right uncovers Edit and More');
  await shut();
  ok(!(await shown(btn(plan, 'Edit'))), 'plan: a tap elsewhere closes it');
  await drag(plan, -140);
  ok(await shown(btn(plan, 'Delete')), 'plan: right to left uncovers Delete');

  ok(errors.length === 0, `no page errors (${errors.join('; ')})`);
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
