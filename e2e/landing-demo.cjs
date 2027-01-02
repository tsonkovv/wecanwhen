// Homepage demo (Muse queue item 8, P0-3, WCW-195): the example chat, the one link, the
// visitor's evenings, the partner's sealed answer, the reveal with the best bet, one button
// to a real link. A/B per page load: ?lp= forces an arm (never counted); a normal load puts
// its arm on the /t links.
//   BASE_URL=http://localhost:3000 node e2e/landing-demo.cjs
const { chromium, devices } = require('playwright');
const B = process.env.BASE_URL || 'http://localhost:3000';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

(async () => {
  const b = await chromium.launch();
  const open = async (opts = {}) => { const ctx = await b.newContext({ ...devices['iPhone 13'], locale: 'en-GB', ...opts }); const p = await ctx.newPage(); const errors = []; p.on('pageerror', (e) => errors.push(e.message)); return { ctx, p, errors }; };

  // Demo arm, English.
  let { ctx, p, errors } = await open();
  await p.goto(B + '/?lp=demo&lang=en', { waitUntil: 'networkidle' });
  ok(await p.evaluate(() => document.documentElement.dataset.lpArm) === 'demo', '?lp=demo forces the demo arm');
  const demo = p.locator('#demo');
  ok(await demo.isVisible(), 'the demo panel is on the page');
  ok((await demo.locator('.lp-demo-tag').textContent()).trim() === 'Example', 'the panel is labelled as an example');
  ok(/47 messages/.test(await demo.locator('h2').innerText()), 'hook 1: 47 messages. One link.');
  ok(await p.locator('.lp-ex-pair').isHidden(), 'the static before/after is skipped in the demo arm');
  ok(await demo.locator('.lp-demo-cell[data-sealed]').count() === 7, "the partner's answer is sealed until you answer");
  await demo.locator('button.lp-demo-cta').click();
  ok(/at least one evening/.test(await demo.locator('.lp-demo-sealed').innerText()), 'revealing with nothing tapped asks for an evening first');
  await demo.getByRole('button', { name: 'Thursday' }).click();
  ok(await demo.getByRole('button', { name: 'Thursday' }).getAttribute('aria-pressed') === 'true', 'a tapped evening is pressed');
  // The answer, frame by frame: your own day stays where it is, and your partner's stay
  // sealed until their turn (WCW-221).
  const frames = await demo.evaluate((el) => new Promise((done) => {
    const out = []; const t0 = performance.now(); el.querySelector('button.lp-demo-cta').click();
    const look = () => {
      const day = el.querySelector('.lp-demo-day[aria-pressed="true"]'), cell = [...el.querySelectorAll('.lp-demo-cell')][3];
      out.push({ t: performance.now() - t0, day: getComputedStyle(day).opacity, seal: getComputedStyle(cell, '::after').opacity });
      if (performance.now() - t0 < 1200) requestAnimationFrame(look); else done(out);
    };
    requestAnimationFrame(look);
  }));
  ok(frames.every((f) => f.day === '1'), `your own evening never blinks out while the answer opens (${frames.length} frames)`);
  ok(frames[0].seal === '1' && frames.at(-1).seal === '0', 'the partner’s evenings come open, one after the other');
  ok(await demo.locator('.lp-demo-cell[data-sealed]').count() === 0, 'the reveal opens the partner row');
  ok((await demo.locator('.lp-demo-best').innerText()).trim() === 'Thursday evening: you’re both free.', 'hook 2: an evening, as the real link says it, not an hour');
  const cta = demo.locator('a.lp-demo-cta');
  ok(/^\/t(\?|$)/.test(await cta.getAttribute('href')) && /Make my free-time link/.test(await cta.innerText()), 'then one button: Make my free-time link → /t');
  await demo.locator('.lp-demo-again').click();
  await demo.getByRole('button', { name: 'Monday' }).click();
  await demo.locator('button.lp-demo-cta').click();
  ok(/No evening in common/.test(await demo.locator('.lp-demo-sealed').innerText()), 'no overlap says so, no fake result');
  ok(await p.evaluate(() => [...document.querySelectorAll('.lp a[href^="/t?ab="]')].length) === 0, 'a forced load is never counted (no arm on its links)');
  const primary = await p.locator('main .lp-btn-main').evaluateAll((l) => [...new Set(l.map((a) => a.textContent.trim()))]);
  ok(primary.length === 1, `one primary call to action on the page (${primary.join(' | ')})`);
  ok(await p.locator('.lp-final .lp-btn-main').count() === 1, 'the closing call to action is there');
  ok(errors.length === 0, 'no script errors');
  await ctx.close();

  // Control arm: the landing as before.
  ({ ctx, p, errors } = await open());
  await p.goto(B + '/?lp=control&lang=en', { waitUntil: 'networkidle' });
  ok(await p.locator('#demo').isHidden() && await p.locator('.lp-ex-pair').isVisible(), 'control arm: no demo, the before/after stays');
  await ctx.close();

  // A normal load: one arm, carried on every /t link (to count the link made there).
  ({ ctx, p, errors } = await open());
  await p.goto(B + '/?lang=en', { waitUntil: 'networkidle' });
  const arm = await p.evaluate(() => document.documentElement.dataset.lpArm);
  ok(arm === 'demo' || arm === 'control', `a normal load gets one arm (${arm})`);
  const hrefs = await p.locator('main a[href^="/t"]').evaluateAll((l) => l.filter((a) => a.offsetParent).map((a) => a.getAttribute('href')).filter((h) => /^\/t(\?|$)/.test(h)));
  ok(hrefs.length > 0 && hrefs.every((h) => h.includes('ab=' + arm)), `every visible /t link carries ab=${arm}`);
  await ctx.close();

  // Czech parity, dark, smallest phone, reduced motion: finished, nothing sideways.
  ({ ctx, p, errors } = await open({ viewport: { width: 320, height: 640 }, colorScheme: 'dark', reducedMotion: 'reduce', locale: 'cs-CZ' }));
  await p.goto(B + '/cs?lp=demo', { waitUntil: 'networkidle' });
  ok(/47 zpráv/.test(await p.locator('#demo h2').innerText()), 'Czech hook');
  await p.locator('#demo').getByRole('button', { name: 'čtvrtek' }).click();
  await p.locator('#demo button.lp-demo-cta').click();
  ok(/^Čtvrtek večer: oba máte volno/.test((await p.locator('.lp-demo-best').innerText()).trim()), 'Czech result starts with a capital day');
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing wider than a 320 px screen');
  ok(await p.locator('#demo .lp-demo-bubble').first().evaluate((e) => getComputedStyle(e).opacity) === '1', 'reduced motion: the chat is shown finished');
  ok(errors.length === 0, 'no script errors on /cs');
  await ctx.close();

  await b.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
