// WCW-222 (T-099): ad landings, before any paid ads.
// 1. An ad's tags survive the language redirect: a phone set to Czech, Polish, Ukrainian or
//    Bulgarian that opens /?utm_… lands on its language page with the same tags, and the visit is
//    remembered with the same channel, medium and campaign as on an English phone; a visit from a
//    search engine keeps its source the same way.
// 2. Public pages never prefetch the app: no /app route payload is fetched after load, even with
//    every link scrolled into view (service worker blocked, so only the page itself counts).
// 3. The app still opens from the landing's top bar; it loads on the tap.
// 4. A first visit to the website on a Czech or Ukrainian phone downloads every font file once and nothing
//    of the app's texts or its stored planner before the page has loaded, and an English page says so (WCW-252).
//   BASE_URL=http://localhost:3000 node e2e/ad-landing.cjs
const { chromium, devices } = require('playwright');
const { createHash } = require('node:crypto');
const B = process.env.BASE_URL || 'http://localhost:3000';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

const TAGS = 'utm_source=ig&utm_medium=paid_social&utm_campaign=founding300';
const same = (t) => !!t && t.channel === 'instagram' && t.medium === 'paid' && t.campaign === 'founding300';

(async () => {
  const b = await chromium.launch();
  const open = async (locale, opts = {}) => {
    const ctx = await b.newContext({ ...devices['Pixel 7'], locale, timezoneId: 'Europe/Prague', ...opts });
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    return { ctx, p, errors };
  };
  // What the root layout's ChannelArrival kept for this tab (src/lib/channelCount.ts, src/lib/funnelCount.ts).
  const visit = async (p) => {
    await p.waitForFunction(() => sessionStorage.getItem('wcw-visit') === '1', null, { timeout: 10000 });
    return p.evaluate(() => ({ channel: sessionStorage.getItem('wcw-channel'), tags: JSON.parse(sessionStorage.getItem('wcw-tags') || 'null'), path: location.pathname, search: location.search, hash: location.hash }));
  };

  // 1. The English phone is the reference.
  let { ctx, p, errors } = await open('en-GB');
  await p.goto(`${B}/?${TAGS}`, { waitUntil: 'networkidle' });
  let v = await visit(p);
  ok(v.path === '/' && v.channel === 'instagram' && same(v.tags), `en phone on /: channel ${v.channel}, tags ${JSON.stringify(v.tags)}`);
  ok(v.search === '' && errors.length === 0, 'en: the tags leave the address bar once read, no script errors');
  await ctx.close();

  for (const [locale, lang] of [['cs-CZ', 'cs'], ['pl-PL', 'pl'], ['uk-UA', 'uk'], ['bg-BG', 'bg']]) {
    ({ ctx, p, errors } = await open(locale));
    await p.goto(`${B}/?${TAGS}`, { waitUntil: 'networkidle' });
    v = await visit(p);
    ok(v.path === '/' + lang, `${locale} phone goes to /${lang}`);
    ok(v.channel === 'instagram' && same(v.tags), `/${lang} keeps the ad's tags, as on the en phone: channel ${v.channel}, tags ${JSON.stringify(v.tags)}`);
    ok(v.search === '' && errors.length === 0, `/${lang}: tags read, then gone from the address bar; no script errors`);
    await ctx.close();
  }
  // Our own ?s= tag and a #section go along too, in that order.
  ({ ctx, p, errors } = await open('cs-CZ'));
  await p.goto(`${B}/?s=tiktok#pricing`, { waitUntil: 'networkidle' });
  v = await visit(p);
  ok(v.path === '/cs' && v.hash === '#pricing' && v.channel === 'tiktok', `/?s=tiktok#pricing on a Czech phone lands on ${v.path}${v.hash}, channel ${v.channel}`);
  await ctx.close();
  // A visit from a search engine keeps its source as well: the redirect makes our own page the
  // referrer, so / keeps the real one's origin for the next page, which reads it once.
  for (const [locale, path] of [['en-GB', '/'], ['cs-CZ', '/cs'], ['uk-UA', '/uk']]) {
    ({ ctx, p, errors } = await open(locale));
    await p.goto(`${B}/`, { waitUntil: 'networkidle', referer: 'https://www.google.cz/' });
    v = await visit(p);
    const left = await p.evaluate(() => sessionStorage.getItem('wcw-from'));
    ok(v.path === path && v.channel === 'search' && v.tags?.channel === 'search', `${locale}: a visit from Google search lands on ${v.path} as ${v.channel}, as on the en phone`);
    ok(left === null && errors.length === 0, `${locale}: the kept referrer is read once and gone, no script errors`);
    await ctx.close();
  }
  // A kept referrer left behind (a redirect whose page never ran) must not follow a later visit
  // from elsewhere: it only counts on a page reached from our home page.
  ({ ctx, p, errors } = await open('cs-CZ'));
  await p.goto(`${B}/cs`, { waitUntil: 'networkidle' });
  await visit(p);
  await p.evaluate(() => sessionStorage.setItem('wcw-from', 'https://www.google.cz'));
  await p.goto(`${B}/t`, { waitUntil: 'networkidle', referer: 'https://www.instagram.com/' });
  await p.waitForFunction(() => sessionStorage.getItem('wcw-from') === null, null, { timeout: 10000 });
  const after = await p.evaluate(() => sessionStorage.getItem('wcw-channel'));
  ok(after === null && errors.length === 0, `a leftover kept referrer is dropped, not used, on a later page from Instagram (channel ${after})`);
  await ctx.close();
  // No referrer stays direct after the redirect (nothing invented).
  ({ ctx, p, errors } = await open('cs-CZ'));
  await p.goto(`${B}/`, { waitUntil: 'networkidle' });
  v = await visit(p);
  ok(v.path === '/cs' && v.channel === null && v.tags?.channel === null, `cs-CZ with no referrer and no tags lands on /cs as direct (${v.channel})`);
  await ctx.close();

  // 2. No prefetch of the app from public pages.
  const PUBLIC = [['/', 'en-GB'], ['/cs', 'cs-CZ'], ['/t', 'en-GB'], ['/shifts', 'en-GB'], ['/couples-planner', 'en-GB'],
    ['/plan-with-friends', 'en-GB'], ['/split-trip-costs', 'en-GB'], ['/shared-grocery-list', 'en-GB'], ['/promise', 'en-GB'],
    ['/vote', 'en-GB'], ['/privacy', 'en-GB'], ['/terms', 'en-GB'], ['/no-such-page', 'en-GB']];
  let prefetchOn = false;
  for (const [path, locale] of PUBLIC) {
    ({ ctx, p, errors } = await open(locale, { serviceWorkers: 'block' }));
    const app = [];
    const txt = [];
    p.on('request', (r) => {
      const u = new URL(r.url());
      if (u.pathname.endsWith('.txt')) txt.push(u.pathname);
      if (u.pathname === '/app' || u.pathname === '/app.txt' || u.pathname.startsWith('/app/')) app.push(u.pathname);
    });
    await p.goto(B + path, { waitUntil: 'networkidle' });
    await p.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight / 2) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 100)); } });
    await p.waitForTimeout(1500);
    if (path === '/') prefetchOn = txt.some((t) => t.startsWith('/t/'));
    ok(app.length === 0, `${path}: nothing of the app fetched after load (${[...new Set(app)].slice(0, 3).join(', ') || 'none'})`);
    await ctx.close();
  }
  // Without this the check above could pass only because prefetching never runs here.
  ok(prefetchOn, 'prefetching does run in this build: the landing still prefetches /t');

  // 3. The top bar still opens the app, loaded on the tap.
  ({ ctx, p, errors } = await open('en-GB', { serviceWorkers: 'block' }));
  await p.goto(B + '/', { waitUntil: 'networkidle' });
  const top = p.locator('header.lp-top a.lp-top-cta');
  ok(/^\/app(\?|$)/.test(await top.getAttribute('href')), `top bar link goes to ${await top.getAttribute('href')}`);
  await top.click();
  await p.waitForURL((u) => u.pathname === '/app', { timeout: 15000 });
  await p.waitForLoadState('networkidle');
  ok(await p.locator('main').count() > 0 && errors.length === 0, 'tapping it opens /app, no script errors');
  await ctx.close();

  // 4. What a first visit carries. The app's texts are known by a sentence only the planner has.
  for (const [path, locale, lang] of [['/cs', 'cs-CZ', 'cs'], ['/uk', 'uk-UA', 'uk'], ['/shifts', 'cs-CZ', 'en'], ['/privacy', 'uk-UA', 'en']]) {
    ({ ctx, p, errors } = await open(locale, { serviceWorkers: 'block' }));
    const fonts = [];
    const jobs = [];
    let texts = 0;
    let planner = 0;
    let loaded = false;
    p.on('load', () => { loaded = true; });
    p.on('response', (r) => {
      const early = !loaded;
      if (r.url().endsWith('.woff2')) jobs.push(r.body().then((x) => fonts.push(createHash('sha1').update(x).digest('hex'))));
      if (r.url().endsWith('.js')) jobs.push(r.text().then((x) => {
        if (early && (x.includes('Aktualizovat') || x.includes('Оновити'))) texts++;
        if (early && x.includes('wcw-currency-chosen')) planner++;
      }));
    });
    await p.goto(B + path, { waitUntil: 'networkidle' });
    await p.waitForTimeout(500);
    await Promise.all(jobs);
    ok(fonts.length > 0 && new Set(fonts).size === fonts.length, `${path} on a ${locale} phone: ${fonts.length} font files, none of them twice`);
    ok(texts === 0 && planner === 0, `${path}: none of the app's texts and no planner before the page has loaded`);
    ok(await p.evaluate(() => document.documentElement.lang) === lang && errors.length === 0, `${path} says it is written in ${lang}, whatever the phone's language`);
    await ctx.close();
  }

  // The website's main button leads to a page in the reader's language: never through an English one, also when
  // the finger is faster than the texts (WCW-252). Every headline that is drawn on the way is written down.
  for (const [path, locale, slow] of [['/cs', 'cs-CZ', false], ['/uk', 'uk-UA', false], ['/cs', 'cs-CZ', true]]) {
    ({ ctx, p, errors } = await open(locale, { serviceWorkers: 'block' }));
    let asked = 0;
    if (slow) await p.route('**/*.js', async (r) => {
      const res = await r.fetch();
      const x = await res.text();
      if (x.includes('Aktualizovat')) { asked++; await new Promise((f) => setTimeout(f, 2500)); }
      await r.fulfill({ response: res, body: x });
    });
    await p.goto(B + path, { waitUntil: slow ? 'load' : 'networkidle' });
    await p.evaluate(() => {
      window.__seen = new Set();
      const look = () => { if (location.pathname.endsWith('/t')) for (const e of document.querySelectorAll('.ft h1, .ft-open, .ft-foot')) if (e.checkVisibility({ visibilityProperty: true })) window.__seen.add(e.textContent.trim()); requestAnimationFrame(look); };
      look();
    });
    await p.locator('a.lp-btn[href="/t"], a.lp-btn[href$="/t"]').first().click();
    await p.waitForFunction(() => document.querySelector('.ft h1'), null, { timeout: 15000 });
    await p.waitForTimeout(600);
    const seen = await p.evaluate(() => [...window.__seen]);
    const latin = path === '/uk' ? seen.filter((x) => !/[а-яіїє]/i.test(x)) : seen.filter((x) => /\b(the|when|open|your|both)\b/i.test(x));
    ok(seen.length > 0 && latin.length === 0 && errors.length === 0, `${path}${slow ? ', texts 2.5 s late' : ''}: the button leads to /t with not a word of English on the way (${seen.length} texts seen${slow ? `, asked ${asked} times` : ''})${latin.length ? ': ' + latin.join(' | ') : ''}`);
    await ctx.close();
  }

  await b.close();
})().catch((e) => { console.error(e.message || e); process.exit(1); });
