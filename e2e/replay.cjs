// "While you were away" (WCW-078): changes from someone else replay when a list
// opens; your own changes don't; a tap skips; Reduce Motion lands at once.
//   BASE_URL=http://localhost:3000 node e2e/replay.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

// Another person's edit arriving by sync: written to the stored data, not through the app.
const remote = (p, kind) => p.evaluate((kind) => {
  const d = JSON.parse(localStorage.getItem('wcw-data-v1'));
  const sp = d.spaces.find((x) => x.name === 'Home').id;
  if (kind === 'buy-and-add') {
    d.shopping.find((x) => x.spaceId === sp && !x.done).done = true;
    d.shopping.push({ id: 'remote-limes', spaceId: sp, title: 'Limes', done: false, createdAt: Date.now() });
  } else for (const x of d.shopping.filter((y) => y.spaceId === sp)) x.done = true;
  localStorage.setItem('wcw-data-v1', JSON.stringify(d));
}, kind);

(async () => {
  const b = await chromium.launch();
  for (const reduced of [false, true]) {
    const ctx = await quiet(b, { ...devices['iPhone 13'], reducedMotion: reduced ? 'reduce' : 'no-preference' });
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(B + '/app');
    await p.click('text=Try it with demo data');
    const spaceId = await p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')).spaces.find((x) => x.name === 'Home').id);
    const url = `${B}/app/space?id=${spaceId}&tab=shopping`;
    await p.goto(url);
    await p.getByRole('heading', { name: 'Home' }).first().waitFor();
    await p.waitForTimeout(300);
    ok(await p.getByText(/^Since you last looked/).count() === 0, `${reduced ? '[reduced] ' : ''}first visit is the baseline: nothing replays`);

    // Leave, Jamie buys the first open item and adds Limes, then come back.
    await p.goto(B + '/app');
    const bought = await p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')).shopping.find((x) => !x.done).title);
    await remote(p, 'buy-and-add');
    // A short window: since WCW-220 the list starts above the fold on a phone, and this is about one that doesn't.
    if (!reduced) await p.setViewportSize({ width: 390, height: 400 });
    await p.goto(url);
    const line = p.getByText(/^Since you last looked/);
    await line.waitFor();
    ok(/1 bought · 1 added/.test(await line.innerText()), `${reduced ? '[reduced] ' : ''}says what changed: "${await line.innerText()}"`);
    const basket = p.getByRole('heading', { name: /^In the basket/ });
    if (!reduced) {
      // Before the replay plays, the bought item still sits in the open list and Limes isn't there.
      const was = p.getByRole('checkbox', { name: `In the basket: ${bought}` });
      ok(await was.count() === 1 && !(await was.isChecked()), 'the bought item starts where it was, not ticked');
      await p.waitForTimeout(1200);
      ok(!(await was.isChecked()), 'nothing plays while the list is still below the fold');
      await line.evaluate((e) => window.scrollTo(0, e.getBoundingClientRect().top + scrollY - 120)); // a scroll, not a tap: doesn't skip
      let ticked = false;
      for (let i = 0; i < 30 && !ticked; i++) { await p.waitForTimeout(100); ticked = (await was.count()) === 1 && (await was.isChecked()); }
      ok(ticked, 'then it ticks in place');
      ok(await p.getByText('Limes', { exact: true }).count() === 0, 'the new item has not arrived yet');
      await p.getByText('Limes', { exact: true }).waitFor({ timeout: 4000 });
      ok(true, 'then the new item slides in');
    } else {
      ok(await p.getByText('Limes', { exact: true }).count() === 1, '[reduced] the end state shows at once');
    }
    await basket.waitFor();
    ok(true, `${reduced ? '[reduced] ' : ''}the bought item ends in the basket`);

    // My own tick is not news: no replay next time.
    await p.waitForTimeout(500);
    const box = p.getByRole('checkbox', { name: /^In the basket: Limes/ });
    await box.check();
    await p.goto(B + '/app');
    await p.goto(url);
    await p.getByRole('heading', { name: 'Home' }).first().waitFor();
    await p.waitForTimeout(400);
    ok(await p.getByText(/^Since you last looked/).count() === 0, `${reduced ? '[reduced] ' : ''}your own changes don't replay`);

    if (!reduced) {
      // A tap skips a replay to the end.
      await p.goto(B + '/app');
      await remote(p, 'buy-all');
      await p.goto(url);
      await p.getByText(/^Since you last looked/).waitFor();
      await p.getByText(/^Since you last looked/).scrollIntoViewIfNeeded();
      await p.waitForTimeout(200);
      const t0 = Date.now();
      await p.mouse.click(5, 300);
      await p.getByRole('heading', { name: 'Nothing to buy yet' }).waitFor({ timeout: 3000 });
      ok(Date.now() - t0 < 900, `a tap skips straight to the end (${Date.now() - t0} ms)`);
    }
    ok(errors.length === 0, `no page errors (${errors.join('; ')})`);
    await ctx.close();
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
