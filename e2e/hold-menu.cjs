// Press and hold for an item's menu (WCW-093): holding a to-do opens its menu at the
// finger without also opening or ticking it; a short tap still opens it; a sideways
// drag is still the swipe and a vertical drag still scrolls, neither opens a menu.
// Plans, costs and notes swap their row of icons for one three-dot button with the
// same menu; right-click opens it with a mouse.
//   BASE_URL=http://localhost:3000 node e2e/hold-menu.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const fs = require('node:fs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR || 'docs/screenshots';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch();
  const ctx = await quiet(b, { ...devices['iPhone 13'] });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const cdp = await ctx.newCDPSession(p);
  let t0 = 0, n = 0;
  const touch = (type, x, y) => {
    if (type === 'touchStart') { t0 = Date.now() / 1000; n = 0; }
    return cdp.send('Input.dispatchTouchEvent', { type, timestamp: t0 + n++ * 0.012, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  };
  const centre = async (loc) => { await loc.evaluate((e) => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(150); const r = await loc.boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
  const hold = async (loc, ms = 750) => {
    const [x, y] = await centre(loc);
    await touch('touchStart', x, y);
    await p.waitForTimeout(ms);
    await touch('touchEnd');
    await p.waitForTimeout(350);
  };
  const drag = async (loc, dx, dy) => {
    const [x, y] = await centre(loc);
    await touch('touchStart', x, y);
    for (let k = 1; k <= 10; k++) await touch('touchMove', x + (dx * k) / 10, y + (dy * k) / 10);
    await p.waitForTimeout(600);
    await touch('touchEnd');
    await p.waitForTimeout(500);
  };
  const menu = p.getByRole('menu');
  const sheet = p.getByRole('dialog').filter({ has: p.getByRole('heading', { name: 'Change task' }) });

  await p.goto(B + '/app');
  await p.click('text=Try it with demo data');
  await p.getByRole('link', { name: /Spaces/ }).first().waitFor();
  const home = await p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')).spaces.find((s) => s.name === 'Home').id);
  await p.goto(`${B}/app/space?id=${home}&tab=tasks`);
  const row = p.getByRole('listitem').filter({ hasText: 'Car service' });
  await row.waitFor();
  const doneBefore = await p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')).tasks.find((t) => t.title === 'Car service').done);

  // Hold: the menu opens, the row neither opens nor ticks.
  await hold(row.getByText('Car service', { exact: true }));
  await menu.waitFor({ timeout: 2000 });
  const items = await menu.getByRole('menuitem').allInnerTexts();
  ok(items.join('|').includes('Edit') && items.join('|').includes('Done') && items.join('|').includes('Delete'), `holding a to-do opens its menu (${items.join(', ')})`);
  ok(!(await sheet.isVisible()), 'the lift that ends the hold does not also open the to-do');
  // QA gate: the menu hangs off the item, never over it, and clears the tab bar;
  // the rest of the screen dims while it's open.
  const clear = async (itemBox) => {
    const m = await menu.boundingBox();
    const nav = await p.locator('.shell .nav').boundingBox();
    const overlaps = m.y < itemBox.y + itemBox.height - 1 && m.y + m.height > itemBox.y + 1;
    return { overlaps, onNav: m.y + m.height > nav.y };
  };
  const held = await p.locator('[data-menu-open]').boundingBox();
  const c1 = await clear(held);
  ok(!c1.overlaps, 'the menu does not cover the item it is about');
  ok(!c1.onNav, 'the menu clears the tab bar');
  ok(await p.locator('.item-spotlight').isVisible(), 'the rest of the screen dims while the menu is open');
  const doneAfter = await p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')).tasks.find((t) => t.title === 'Car service').done);
  ok(doneAfter === doneBefore, 'the hold does not tick the to-do');
  await p.screenshot({ path: `${SHOTS}/app-hold-menu-task.png` });
  await menu.getByRole('menuitem', { name: 'Done' }).click();
  await p.getByText('Done: Car service').first().waitFor();
  ok(true, 'Done from the menu finishes it, with Undo');
  await p.getByRole('button', { name: 'Undo' }).first().click();
  await p.waitForTimeout(400);

  // A short tap still opens the to-do.
  const row2 = p.getByRole('listitem').filter({ hasText: 'Car service' });
  const [tx, ty] = await centre(row2.getByText('Car service', { exact: true }));
  await touch('touchStart', tx, ty); await p.waitForTimeout(80); await touch('touchEnd');
  await sheet.waitFor({ timeout: 3000 });
  ok(!(await menu.isVisible()), 'a short tap opens the to-do, no menu');
  await p.keyboard.press('Escape');
  await sheet.waitFor({ state: 'hidden' });
  await p.waitForTimeout(400);

  // A sideways drag is the swipe, a vertical one scrolls: no menu either way.
  await drag(row2.getByText('Car service', { exact: true }), -140, 0);
  ok(!(await menu.isVisible()), 'swiping a row does not open its menu');
  ok(await p.getByRole('button', { name: 'Delete' }).first().isVisible(), 'the swipe still uncovers Delete');
  await p.mouse.click(5, 5).catch(() => {});
  await p.waitForTimeout(400);
  await drag(row2.getByText('Car service', { exact: true }), 0, -120);
  ok(!(await menu.isVisible()), 'scrolling over a row does not open its menu');

  // Groceries: hold an item.
  await p.goto(`${B}/app/space?id=${home}&tab=shopping`);
  const item = p.locator('[data-hold-key]').first();
  await item.waitFor();
  await hold(item);
  await menu.waitFor({ timeout: 2000 });
  const shop = await menu.getByRole('menuitem').allInnerTexts();
  ok(shop.includes('Got it') && shop.includes('Remove'), `holding a grocery item opens its menu (${shop.join(', ')})`);
  await p.keyboard.press('Escape');

  // Today: its to-do cards offer the same hold menu.
  await p.goto(`${B}/app`);
  const todayRow = p.locator('[data-hold-key]').first();
  await todayRow.waitFor();
  await hold(todayRow);
  await menu.waitFor({ timeout: 2000 });
  ok((await menu.getByRole('menuitem').allInnerTexts()).some((t) => t === 'Edit' || t === 'Got it'), 'holding an item on Today opens its menu');
  await p.keyboard.press('Escape');

  // Plans: one three-dot button instead of save + delete icons.
  const ev = await p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')).events[0]);
  const d = new Date(ev.start);
  const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  await p.goto(`${B}/app/calendar?date=${iso}`);
  const evRow = p.getByRole('listitem').filter({ hasText: ev.title }).first();
  await evRow.waitFor();
  ok(!(await evRow.getByRole('button', { name: /^Delete / }).count()), 'a plan row has no loose delete icon');
  await evRow.getByRole('button', { name: `More for ${ev.title}` }).click();
  await menu.waitFor();
  const evItems = await menu.getByRole('menuitem').allInnerTexts();
  ok(evItems.includes('Save to your calendar app') && evItems.includes('Delete plan'), `the three-dot button opens the plan's menu (${evItems.join(', ')})`);
  await p.screenshot({ path: `${SHOTS}/app-hold-menu-plan.png` });
  await p.keyboard.press('Escape');

  // Notes near the bottom: the menu flips above, clear of the tab bar.
  const hid = await p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')).spaces.find((s) => s.name === 'Home').id);
  await p.goto(`${B}/app/space?id=${hid}&tab=notes`);
  const noteMore = p.getByRole('button', { name: 'More for this note' }).first();
  if (await noteMore.count()) {
    await noteMore.evaluate((e) => { const r = e.getBoundingClientRect(); window.scrollBy(0, r.bottom - (innerHeight - 110)); });
    await p.waitForTimeout(200);
    await noteMore.click();
    await menu.waitFor();
    const nb = await p.locator('[data-menu-open]').boundingBox();
    const c2 = await clear(nb);
    ok(!c2.onNav, 'a menu near the bottom flips above, clear of the tab bar');
    ok(await p.locator('.item-spotlight').isVisible(), 'the three-dot menu dims the rest of the screen too');
    await p.keyboard.press('Escape');
  }

  // Costs: three-dot replaces the trash icon; delete keeps Undo.
  await p.goto(`${B}/app/space?id=${home}&tab=money`);
  const cost = p.getByRole('button', { name: /^More for / }).first();
  if (await cost.count()) {
    await cost.click();
    await menu.waitFor();
    ok((await menu.getByRole('menuitem').allInnerTexts()).includes('Delete cost'), 'a cost has Delete in its menu');
    await p.keyboard.press('Escape');
  }

  // A mouse: right-click opens the same menu.
  const desk = await quiet(b, { viewport: { width: 1200, height: 900 } });
  const dp = await desk.newPage();
  await dp.goto(B + '/app');
  await dp.click('text=Try it with demo data');
  await dp.getByRole('link', { name: /Spaces/ }).first().waitFor();
  const dhome = await dp.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')).spaces.find((s) => s.name === 'Home').id);
  await dp.goto(`${B}/app/space?id=${dhome}&tab=tasks`);
  const dRow = dp.getByRole('listitem').filter({ hasText: 'Car service' });
  await dRow.waitFor();
  await dRow.getByText('Car service', { exact: true }).click({ button: 'right' });
  await dp.getByRole('menu').waitFor({ timeout: 2000 });
  ok(true, 'right-click opens the menu with a mouse');
  await dp.waitForTimeout(300);
  ok(await dp.evaluate(() => document.activeElement?.getAttribute('role') !== 'menuitem'), 'a right-click menu shows no keyboard ring on its first row');

  ok(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join('; ') : ''}`);
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
