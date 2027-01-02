// WCW-221 / WCW-D135: the website wears the app's look. One sky and one glass on every page
// outside the app; the first screen is words, one button and the app's own card with tomorrow's
// date; lime is only ever time you share; three plans at a glance, one opened at a time; drawings
// play once and always end finished; a picture on every page made for search.
//   BASE_URL=http://localhost:3000 node e2e/site-look.cjs
const { chromium, devices } = require('playwright');
const B = process.env.BASE_URL || 'http://localhost:3000';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const phone = { ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, locale: 'en-GB', timezoneId: 'Europe/Prague' };
// WCW-240: the guides, in both languages, and their two lists.
const GUIDES = ['/guides', '/guides/one-of-you-works-nights', '/guides/2-2-3-schedule-days-off-together', '/guides/share-your-shifts-with-your-partner', '/guides/opposite-shifts-with-children',
  '/cs/navody', '/cs/navody/kdyz-jeden-chodi-na-nocni', '/cs/navody/kratky-a-dlouhy-tyden-kdy-mate-oba-volno', '/cs/navody/jak-sdilet-smeny-s-partnerem', '/cs/navody/opacne-smeny-s-detmi'];
const wide = { viewport: { width: 1440, height: 900 }, locale: 'en-GB', timezoneId: 'Europe/Prague' };

(async () => {
  const b = await chromium.launch();
  const open = async (opts, at) => {
    const ctx = await b.newContext(opts); const p = await ctx.newPage(); const errors = [];
    p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && /hydrat|React/i.test(m.text()) && errors.push(m.text().slice(0, 200)));
    if (at) await p.clock.setFixedTime(new Date(at));
    return { ctx, p, errors };
  };
  const PAGES = ['/', '/cs', '/couples-planner', '/plan-with-friends', '/shared-grocery-list', '/split-trip-costs', '/shifts', ...GUIDES, '/about', '/contact', '/privacy', '/terms', '/promise', '/t', '/vote', '/offline', '/no-such-page'];

  // 1. The same sky as the app, on every page, light and dark.
  for (const colorScheme of ['light', 'dark']) {
    const { ctx, p, errors } = await open({ ...phone, colorScheme });
    await p.goto(B + '/app', { waitUntil: 'networkidle' });
    const read = (sel) => p.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const c = getComputedStyle(e, '::before'); return { sky: c.backgroundImage, still: c.position === 'fixed', base: getComputedStyle(document.body).backgroundColor }; }, sel);
    await p.waitForSelector('.shell');
    const app = await read('.shell');
    ok(app.sky.split('radial-gradient').length === 5, `${colorScheme}: the app's sky is four glows`);
    const other = [];
    for (const path of PAGES) {
      await p.goto(B + path, { waitUntil: 'load' });
      const site = await read('.site');
      if (!site || site.sky !== app.sky || site.base !== app.base || !site.still) other.push(path);
      const w = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (w > 0) other.push(`${path} is ${w}px too wide`);
    }
    ok(other.length === 0, `${colorScheme}: ${PAGES.length} pages outside the app have that sky and fit the phone (${other.join(', ') || 'all'})`);
    ok(errors.length === 0, `${colorScheme}: no script errors (${errors.slice(0, 2).join(' | ')})`);
    await ctx.close();
  }

  // 2. The first screen: as Plamen picked it. The day on the card is always tomorrow's.
  {
    const { ctx, p, errors } = await open(phone, '2027-03-27T21:30:00+01:00'); // the night the clocks change
    await p.goto(B + '/?lp=control&lang=en', { waitUntil: 'networkidle' });
    const y = (s) => p.locator(s).first().boundingBox();
    const [h1, go, card] = [await y('h1'), await y('.lp-hero .lp-btn'), await y('.ac-evening')];
    ok(h1.y < go.y && go.y + go.height < card.y && card.y + card.height <= 844, `headline, button and the whole card are on the first screen (card ends at ${Math.round(card.y + card.height)})`);
    ok(/Example\s*Tomorrow\s*Sun,? 28 Mar · 18:00–24:00/.test(await p.locator('.ac-evening').innerText()), 'the card is an example, with tomorrow’s date and an evening as the link counts it');
    ok(await p.locator('.lp-hero a').count() === 2 && await p.locator('.lp-hero button').count() === 0, 'nothing drawn pretends to be a button: the card is one link');
    ok((await p.locator('.lp-hero a').evaluateAll((l) => l.every((a) => /^\/t(\?|$)/.test(a.getAttribute('href'))))), 'the button and the card lead to the same place, /t');
    ok(await p.locator('.lp-lifebar, .lp-menu').count() === 0, 'no price bar over the logo, no menu to open');
    ok(errors.length === 0, `no script errors (${errors[0] ?? ''})`);
    // With the script held back, the date is already there: it is filled in before the first paint.
    const early = await ctx.newPage();
    await early.clock.setFixedTime(new Date('2027-03-27T21:30:00+01:00'));
    await early.route(/_next\/static\/.*\.js/, (r) => r.abort());
    await early.goto(B + '/?lp=control&lang=en', { waitUntil: 'load' });
    ok(/28 Mar/.test(await early.locator('.ac-when').innerText()), 'the date is there before the page’s script runs');
    await ctx.close();
  }

  // 3. Lime is time you share, nothing else (brand rule).
  for (const colorScheme of ['light', 'dark']) {
    const { ctx, p } = await open({ ...phone, colorScheme });
    await p.goto(B + '/?lp=demo&lang=en', { waitUntil: 'networkidle' });
    await p.locator('#demo').getByRole('button', { name: 'Thursday' }).click();
    await p.locator('#demo button.lp-demo-cta').click();
    const stray = await p.evaluate(() => {
      const probe = document.createElement('i'); probe.style.background = 'var(--lime)'; document.querySelector('.site').append(probe);
      const lime = getComputedStyle(probe).backgroundColor; probe.remove();
      return [...document.querySelectorAll('.site *')].filter((e) => getComputedStyle(e).backgroundColor === lime && !e.matches('.ac-both > b, [data-on="both"], [data-both], .lp-story-best')).map((e) => e.className || e.tagName);
    });
    ok(stray.length === 0, `${colorScheme}: lime only marks shared time (${stray.join(', ') || 'nothing else'})`);
    await ctx.close();
  }

  // 4. Prices on a phone: three plans at a glance, each with its button; one opens at a time.
  {
    const { ctx, p } = await open(phone);
    await p.goto(B + '/?lp=control&lang=en', { waitUntil: 'networkidle' });
    const plans = p.locator('.lp-plan');
    ok(await plans.count() === 3, 'Free, Pro and the founding lifetime are three plans side by side');
    const box = await p.locator('.lp-pricing').boundingBox();
    ok(box.height < 664, `all three with price and button fit one screen (${Math.round(box.height)} px)`);
    for (let i = 0; i < 3; i++) ok(await plans.nth(i).locator('.lp-price').isVisible() && await plans.nth(i).locator('a.lp-btn').isVisible() && !(await plans.nth(i).locator('.lp-plan-in > :first-child').isVisible()), `plan ${i + 1}: price and button in sight, the rest closed`);
    const more = (i) => plans.nth(i).locator('.lp-plan-more');
    await more(1).click();
    ok(await more(1).getAttribute('aria-expanded') === 'true' && await p.locator('.lp-founding').isVisible() && await p.locator('.lp-refund a').isVisible(), 'Pro opens: founding price, what is in it, refund terms');
    await p.getByRole('button', { name: 'Monthly' }).click();
    ok(/month/.test(await plans.nth(1).locator('.lp-price').innerText()) && await plans.nth(1).locator('a.lp-btn').getAttribute('href') === '/app/pro?plan=monthly', 'Monthly changes the price and the button');
    await more(0).click();
    ok(await more(1).getAttribute('aria-expanded') === 'false' && await more(0).getAttribute('aria-expanded') === 'true', 'opening Free closes Pro');
    await more(0).click();
    ok(await more(0).getAttribute('aria-expanded') === 'false', 'the same button closes it');
    await more(1).click();
    await p.locator('.lp-life-link').click();
    ok(await more(2).getAttribute('aria-expanded') === 'true' && await p.getByRole('link', { name: 'Lifetime terms' }).isVisible(), '"Or pay once" opens the lifetime offer');
    await p.goto(B + '/privacy', { waitUntil: 'networkidle' });
    await p.goto(B + '/?lp=control&lang=en#lifetime', { waitUntil: 'networkidle' });
    await p.waitForFunction(() => document.querySelector('#lifetime .lp-plan-more')?.getAttribute('aria-expanded') === 'true');
    ok(await p.locator('#lifetime').evaluate((e) => { const r = e.getBoundingClientRect(); return r.top >= -4 && r.top < innerHeight * .6; }), 'a link to /#lifetime lands on the offer, open');
    await ctx.close();

    const d = await open(wide);
    await d.p.goto(B + '/?lp=control&lang=en', { waitUntil: 'networkidle' });
    ok(await d.p.locator('.lp-plan-more:visible').count() === 0 && await d.p.locator('.lp-founding').isVisible() && await d.p.locator('.lp-ticket-ends').isVisible(), 'on a computer all three are open and there is nothing to open');
    const [a, c] = [await d.p.locator('.lp-plan').nth(0).boundingBox(), await d.p.locator('.lp-plan').nth(2).boundingBox()];
    ok(Math.abs(a.y - c.y) < 2 && Math.abs(a.height - c.height) < 2, 'three cards in a row, starting and ending together');
    ok(await d.p.locator('.lp-hero-more .ac').count() === 2 && await d.p.locator('.lp-hero-more').isVisible(), 'the wide first screen also shows the list and a poll');
    await d.ctx.close();
  }

  // 5. Drawings play once, when you get there, and then rest. Nothing is ever left hidden.
  {
    const hidden = () => [...document.querySelectorAll('.lp-g-scene *, .lp-ex-week i, .lp-demo-bubble, .lp-demo-link')].filter((e) => { const c = getComputedStyle(e); return e.getClientRects().length && (c.opacity !== '1' || (c.transform !== 'none' && !/^matrix\(1, 0, 0, 1, 0, 0\)$/.test(c.transform))); }).length;
    const { ctx, p } = await open(phone);
    await p.goto(B + '/?lp=demo&lang=en', { waitUntil: 'networkidle' });
    ok(await p.evaluate(hidden) === 0, 'before any scroll every drawing is finished (a full-page picture has no gaps)');
    await p.evaluate(() => scrollTo(0, 30));
    await p.waitForFunction(() => document.querySelectorAll('.lp-story li.is-armed').length === 5);
    ok(await p.evaluate(hidden) > 0, 'after the first scroll the ones still below the screen wait to play');
    const H = await p.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y < H; y += 300) { await p.evaluate((v) => scrollTo(0, v), y); await p.waitForTimeout(120); }
    await p.waitForTimeout(3200);
    ok(await p.evaluate(hidden) === 0 && await p.locator('.lp-story li.is-play').count() === 5, 'scrolled past, each has played once and rests finished');
    ok(await p.evaluate(() => document.getAnimations().filter((x) => x.playState === 'running').length) === 0, 'nothing keeps moving');
    await ctx.close();
    const r = await open({ ...phone, reducedMotion: 'reduce' });
    await r.p.goto(B + '/?lp=demo&lang=en', { waitUntil: 'networkidle' });
    await r.p.evaluate(() => scrollTo(0, 400));
    await r.p.waitForTimeout(300);
    ok(await r.p.locator('.is-armed').count() === 0 && await r.p.evaluate(hidden) === 0, 'less motion: everything simply stands finished');
    await r.ctx.close();
  }

  // 6. Small phones, long languages: every page of the landing fits, no label is cut.
  for (const [lang, width] of [['en', 320], ['cs', 320], ['pl', 320], ['uk', 320], ['bg', 320], ['bg', 360]]) {
    const { ctx, p } = await open({ ...phone, viewport: { width, height: 640 } });
    await p.goto(B + (lang === 'en' ? '/?lang=en&lp=demo' : `/${lang}?lp=demo`), { waitUntil: 'networkidle' });
    for (const x of await p.locator('.lp-plan-more').all()) { await x.click(); await p.waitForTimeout(60); }
    const bad = await p.evaluate(() => {
      const out = []; if (document.documentElement.scrollWidth > innerWidth) out.push('page');
      for (const e of document.querySelectorAll('.site :is(a, button, b, span, p, h1, h2, h3, summary, small)')) {
        if (e.closest('.sr-only') || !e.getClientRects().length) continue;
        const r = e.getBoundingClientRect(); if (r.right > innerWidth + 1 || r.left < -1) out.push((e.className || e.tagName) + ': ' + e.textContent.slice(0, 24));
      }
      return out.slice(0, 4);
    });
    ok(bad.length === 0, `${lang} at ${width} px: nothing runs off the screen (${bad.join(' | ')})`);
    await ctx.close();
  }

  // Long names next to prices, a weekday beside a long word, a heading beside a card: no words on
  // top of other words, none that touch or leave the edge of their card, none hidden behind
  // something, from the smallest phone to a wide screen.
  const clashes = (p) => p.evaluate(() => {
    const lines = []; const walk = document.createTreeWalker(document.querySelector('.site'), NodeFilter.SHOW_TEXT);
    for (let n; (n = walk.nextNode());) {
      const e = n.parentElement; const t = n.textContent.trim();
      if (!t || e.closest('.sr-only, script, style, .lp-top') || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const r = document.createRange(); r.selectNodeContents(n);
      for (const b of r.getClientRects()) if (b.width > 3 && b.height > 3) lines.push({ e, t: t.slice(0, 24), l: b.left + 1, r: b.right - 1, top: b.top + b.height * .22, end: b.bottom - b.height * .22 });
    }
    const bad = new Set();
    lines.forEach((a, i) => {
      for (const c of lines.slice(i + 1)) if (a.e !== c.e && a.l < c.r && c.l < a.r && a.top < c.end && c.top < a.end) bad.add(`"${a.t}" on "${c.t}"`);
      const box = a.e.closest('.lp-btn, .lp-plan, .lp-card, .ac-card, .lp-sheet, .lp-rota, .lp-g-poll, .lp-g-bill, .lp-gift')?.getBoundingClientRect();
      if (box && Math.min(a.l - box.left, box.right - a.r) < 3) bad.add(`"${a.t}" at the edge of its card`);
    });
    // What a finger would hit where a word stands has to be that word, not something over it.
    document.documentElement.style.scrollBehavior = 'auto';
    const bar = document.querySelector('.lp-top'); if (bar) bar.style.display = 'none';
    const words = [...document.querySelectorAll('.site :is(h1, h2, h3, p, b, i, em, span, small, a, button, summary, li)')]
      .filter((e) => !e.closest('.sr-only') && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
    for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight * .8) {
      scrollTo(0, y);
      for (const e of words) {
        const r = document.createRange(); r.selectNodeContents(e);
        for (const q of r.getClientRects()) {
          if (q.width < 4 || q.top < 4 || q.bottom > innerHeight - 4) continue;
          for (const x of [q.left + 2, (q.left + q.right) / 2, q.right - 2]) {
            const hit = document.elementFromPoint(x, (q.top + q.bottom) / 2);
            if (hit && !hit.contains(e) && !e.contains(hit)) bad.add(`"${e.textContent.trim().slice(0, 24)}" hidden behind ${(hit.className || hit.tagName).toString().slice(0, 24)}`);
          }
        }
      }
    }
    return [...bad];
  });
  for (const width of [320, 360, 390, 768, 1024, 1040, 1280]) {
    const { ctx, p } = await open({ ...(width < 800 ? phone : wide), viewport: { width, height: 800 }, reducedMotion: 'reduce' });
    const bad = [];
    for (const at of ['/?lang=en&lp=demo', '/cs?lp=demo', '/pl?lp=demo', '/uk?lp=demo', '/bg?lp=demo', '/shifts', '/split-trip-costs', ...GUIDES.filter((g) => width < 400 || /2-2-3|kratky/.test(g))]) {
      await p.goto(B + at, { waitUntil: 'networkidle' });
      // measure the page's own fonts, not the wider stand-in shown until they arrive
      await p.evaluate(async () => { await Promise.all([...document.fonts].filter((f) => f.status === 'loading').map((f) => f.loaded.catch(() => {}))); await document.fonts.ready; });
      const c = await clashes(p); if (c.length) bad.push(`${at}: ${c.slice(0, 3).join(', ')}`);
    }
    ok(bad.length === 0, `${width} px, five languages: no words on top of others, over the edge of a card or hidden (${bad.join(' | ')})`);
    await ctx.close();
  }

  // 7. Every page made for search has a picture of what it talks about, and one way on.
  {
    const { ctx, p } = await open(phone);
    for (const [path, what] of [['/couples-planner', 'Next evening together'], ['/plan-with-friends', 'Weekend dinner?'], ['/shared-grocery-list', 'Oat milk'], ['/split-trip-costs', 'Cabin'], ['/shifts', 'Together']]) {
      await p.goto(B + path, { waitUntil: 'networkidle' });
      const pic = p.locator('.lp-intro-pic > *');
      ok((await pic.innerText()).includes(what) && ((await pic.getAttribute('aria-label')) ?? '').length > 20, `${path}: a drawing with "${what}", described for screen readers`);
      ok(await p.locator('.lp-intro .lp-btn:not(.lp-btn-ghost)').count() === 1, `${path}: one main button at the top`);
    }
    await ctx.close();
  }

  // 7b. The guides (WCW-240): in the page's language, the same week in words for screen readers, one
  // way on, and the button opens the free-time link in that language.
  {
    const { ctx, p } = await open(phone);
    for (const path of GUIDES.filter((g) => !/(guides|navody)$/.test(g))) {
      const cs = path.startsWith('/cs');
      await p.goto(B + path, { waitUntil: 'networkidle' });
      const d = await p.evaluate(() => ({ lang: document.documentElement.lang, days: document.querySelectorAll('.gd-pic .sr-only li').length, weeks: document.querySelectorAll('.gd-week').length, shared: document.querySelectorAll('.gd-lanes [data-both]').length,
        twin: document.querySelector(`link[rel="alternate"][hreflang="${document.documentElement.lang === 'cs' ? 'en' : 'cs'}"]`)?.href ?? '', self: document.querySelector('link[rel="canonical"]')?.href ?? '' }));
      ok(d.lang === (cs ? 'cs' : 'en') && d.self.endsWith(path) && d.twin.includes(cs ? '/guides/' : '/cs/navody/'), `${path}: its own language, itself and its twin named for search`);
      ok(d.days === 7 * d.weeks && d.shared >= 2, `${path}: ${d.weeks} week(s) drawn, ${d.days} days in words`);
      ok(await p.locator('.lp-intro .lp-btn').count() === 1, `${path}: one button at the top`);
    }
    await ctx.close();
    // /cs/t follows the reader's phone (WCW-211), so this needs a Czech one
    const czech = await open({ ...phone, locale: 'cs-CZ' });
    await czech.p.goto(B + '/cs/navody/kdyz-jeden-chodi-na-nocni', { waitUntil: 'networkidle' });
    await czech.p.locator('.lp-intro .lp-btn').click();
    await czech.p.waitForURL(/\/cs\/t$/);
    await czech.p.getByText('Kdy máme tento týden oba volno?').first().waitFor({ timeout: 10000 });
    ok(true, 'the button opens the free-time link, in Czech on a Czech phone');
    await czech.ctx.close();
  }

  // 8. Keyboard: every control on the landing can be reached and shows it.
  {
    const { ctx, p } = await open(wide);
    await p.goto(B + '/?lp=control&lang=en', { waitUntil: 'networkidle' });
    await p.evaluate(() => document.querySelector('.consent-card')?.remove());
    let dull = 0, n = 0;
    for (; n < 40; n++) {
      await p.keyboard.press('Tab');
      const f = await p.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return null; const c = getComputedStyle(e); return { in: !!e.closest('.site'), ring: c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) >= 2 }; });
      if (!f || !f.in) break;
      if (!f.ring) dull++;
    }
    ok(n >= 25 && dull === 0, `${n} stops with Tab, each with a visible ring`);
    await ctx.close();
  }

  await b.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
