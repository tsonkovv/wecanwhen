// Website languages and the shorter landing (review 2026-12-16): /cs /pl /uk /bg are the
// landing in that language, / sends a browser that asks for one of them there (unless
// English was chosen), hreflang links, the D86 prices, no sticky bar, fewer sign-up buttons.
//   BASE_URL=http://localhost:3000 node e2e/site-languages.cjs
const { chromium, devices } = require('playwright');
const B = process.env.BASE_URL || 'http://localhost:3000';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

(async () => {
  const b = await chromium.launch();
  const open = async (locale, timezoneId = 'Europe/London') => { const ctx = await b.newContext({ ...devices['iPhone 13'], locale, timezoneId }); const p = await ctx.newPage(); const errors = []; p.on('pageerror', (e) => errors.push(e.message)); return { ctx, p, errors }; };

  // English stays English, with every language linked for search engines.
  let { ctx, p, errors } = await open('en-GB');
  await p.goto(B + '/', { waitUntil: 'networkidle' });
  ok(new URL(p.url()).pathname === '/', 'an English browser stays on /');
  const alts = await p.locator('link[rel="alternate"][hreflang]').evaluateAll((l) => l.map((x) => x.getAttribute('hreflang')).sort());
  ok(['bg', 'cs', 'en', 'pl', 'uk', 'x-default'].every((h) => alts.includes(h)), `hreflang links for every language (${alts.join(' ')})`);
  const proPrice = (await p.locator('.lp-plan-pro .lp-price').innerText()).replace(/\s+/g, ' ');
  // On a phone each plan shows its price and its button; "What you get" opens the rest (WCW-D135).
  await p.locator('.lp-plan-pro .lp-plan-more').click();
  const founding = await p.locator('.lp-plan-pro .lp-founding').innerText();
  // WCW-D89: outside the euro area (here Britain) prices lead with US dollars.
  ok(proPrice.startsWith('$39.99') && /\$59\.99/.test(await p.locator('.lp-plan-pro .lp-later-price').innerText()) && /\$43\.89 less than twelve monthly payments/.test(founding) && !(await p.locator('body').innerText()).includes('€4.99'), `D86/D89 prices: ${proPrice}, the price of today first, the later one named, one saving, no old €4.99`);
  // WCW-D97: one currency per visitor, never two.
  ok(!(await p.locator('#pricing').innerText()).includes('€'), 'pricing shows dollars only, no euro next to them');
  const ld = JSON.parse(await p.locator('script[type="application/ld+json"]').first().textContent())['@graph'].find((n) => n['@type'] === 'WebApplication');
  ok(Array.isArray(ld.offers) && ld.offers.some((o) => Number(o.price) > 0), `search data lists Pro's real price, not only 0 (${ld.offers?.map((o) => o.price + ' ' + o.priceCurrency).join(', ')})`);
  ok(await p.locator('.lp-sticky-cta').count() === 0, 'no sticky bottom bar over the sections');
  const screens = await p.evaluate(() => document.documentElement.scrollHeight / innerHeight);
  // With one plan open and either arm of the demo test: 12.4 before the app's look (WCW-D135), about 7 since.
  ok(screens < 8.8, `the landing is about ${screens.toFixed(1)} phone screens (was 23+, 15, then 12.4)`);
  ok(await p.locator('main a[href="/app"]').count() <= 4, 'at most four ways to the app in the page body');
  // WCW-214: without the server's count the founding ticket shows no number, and a build with gifts off never offers one.
  ok(await p.locator('.lp-ticket').count() === 1 && await p.locator('.lp-ticket-count').count() === 0, 'no server count: the founding ticket shows no claimed number');
  ok(await p.locator('a[href="/app/gift"]').count() === 0, 'gifts off in this build: no gift button on the homepage');
  ok(errors.length === 0, 'no script errors on /');
  await ctx.close();

  // An English browser in the euro area (Ireland) sees euro (WCW-D89).
  ({ ctx, p, errors } = await open('en-IE'));
  await p.goto(B + '/', { waitUntil: 'networkidle' });
  await p.waitForFunction(() => document.querySelector('.lp-plan-pro .lp-price')?.textContent?.startsWith('€39.99'), null, { timeout: 5000 }).catch(() => {});
  const ie = (await p.locator('.lp-plan-pro .lp-price').innerText()).replace(/\s+/g, ' ');
  ok(ie.startsWith('€39.99'), `an Irish browser sees euro: ${ie}`);
  await ctx.close();

  // WCW-D97: every EU country sees euro, not only the euro area (Poland here), and only euro.
  ({ ctx, p, errors } = await open('en-PL'));
  await p.goto(B + '/', { waitUntil: 'networkidle' });
  await p.waitForFunction(() => document.querySelector('.lp-plan-pro .lp-price')?.textContent?.startsWith('€39.99'), null, { timeout: 5000 }).catch(() => {});
  const plp = (await p.locator('.lp-plan-pro .lp-price').innerText()).replace(/\s+/g, ' ');
  ok(plp.startsWith('€39.99') && !(await p.locator('#pricing').innerText()).includes('$'), `a browser in Poland sees euro only: ${plp}`);
  await ctx.close();

  // A Czech browser lands on the Czech page; prices in koruna, the Czech way.
  ({ ctx, p, errors } = await open('cs-CZ'));
  await p.goto(B + '/', { waitUntil: 'networkidle' });
  ok(new URL(p.url()).pathname === '/cs', 'a Czech browser goes to /cs');
  ok((await p.locator('h1').innerText()).includes('Bydlíte spolu'), 'the Czech headline');
  ok(!/€|\$/.test(await p.locator('#pricing').innerText()), 'koruna only, no euro or dollars beside it');
  ok(await p.evaluate(() => document.documentElement.lang) === 'cs', 'the page says it is Czech');
  ok(/^799\sKč/.test(await p.locator('.lp-plan-pro .lp-price').innerText()), 'yearly price in koruna');
  ok(errors.length === 0, 'no script errors on /cs');
  // Fix batch 2026-12-20, item 2: a Czech visitor sees the app in Czech. Drawn now, not photographed (WCW-D135).
  const card = (await p.locator('.ac-evening').innerText()).replace(/\s+/g, ' ');
  ok(/Příští společný večer.*Ukázka.*Zítra.*18:00–24:00.*Večer.*Na přesném čase se domluvíte spolu/.test(card), `the first screen shows the app's card in Czech (${card})`);
  // Fix batch 2026-12-20, item 3: legal pages are English only. /cs/terms goes there instead of a 404,
  // and the English content says it is English even when the browser's language set <html lang> to cs.
  for (const page of ['terms', 'privacy']) {
    const r = await p.goto(B + '/cs/' + page, { waitUntil: 'networkidle' });
    ok(r.ok() && new URL(p.url()).pathname === '/' + page, `/cs/${page} lands on /${page}, not a 404`);
    ok(await p.locator('.lp[lang="en"]').count() === 1, `/${page} content is marked lang="en" (html lang: ${await p.evaluate(() => document.documentElement.lang)})`);
  }
  // English from the footer is remembered.
  await p.goto(B + '/?lang=en', { waitUntil: 'networkidle' });
  await p.goto(B + '/', { waitUntil: 'networkidle' });
  ok(new URL(p.url()).pathname === '/', 'after choosing English, / stays English');
  await ctx.close();

  for (const [lang, h1] of [['pl', 'Mieszkacie razem'], ['uk', 'Живете разом'], ['bg', 'Живеете заедно']]) {
    ({ ctx, p, errors } = await open('en-GB'));
    await p.goto(B + '/' + lang, { waitUntil: 'networkidle' });
    ok((await p.locator('h1').innerText()).includes(h1) && errors.length === 0, `/${lang} renders in its language`);
    const wide = await p.evaluate(() => [...document.querySelectorAll('main *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1 && !e.closest('.sr-only')).map((e) => e.className || e.tagName).slice(0, 3));
    ok(wide.length === 0, `/${lang}: nothing wider than the phone (${wide.join(', ')})`);
    await ctx.close();
  }

  // WCW-190 (Plamen's card 2026-12-20): the device time zone decides the currency first.
  for (const [locale, tz, want, not] of [['en-GB', 'Europe/Prague', 'Kč', /[$€]/], ['en-US', 'Europe/Berlin', '€', /[$]|Kč/]]) {
    ({ ctx, p, errors } = await open(locale, tz));
    await p.goto(B + '/', { waitUntil: 'networkidle' });
    await p.waitForFunction((w) => document.querySelector('.lp-plan-pro .lp-price')?.textContent.includes(w), want);
    const pricing = await p.locator('#pricing').innerText();
    const bill = await p.locator('.lp-g-bill').innerText();
    ok(pricing.includes(want) && !not.test(pricing) && bill.includes(want), `${locale} in ${tz}: pricing and the drawn bill in ${want} only`);
    await ctx.close();
  }

  // WCW-190: legal pages stay English, with one line in the visitor's language saying so.
  for (const [locale, line] of [['cs-CZ', 'Tato stránka je jen v angličtině.'], ['uk-UA', 'Ця сторінка доступна лише англійською.']]) {
    ({ ctx, p, errors } = await open(locale, 'Europe/Prague'));
    for (const page of ['/terms', '/privacy']) {
      await p.goto(B + page, { waitUntil: 'networkidle' });
      const shown = await p.locator('.lp-english-only:visible').allInnerTexts();
      ok(shown.length === 1 && shown[0] === line, `${locale} ${page}: one "only in English" line in its language (${shown.join(' | ')})`);
    }
    await ctx.close();
  }
  ({ ctx, p, errors } = await open('en-GB'));
  await p.goto(B + '/terms', { waitUntil: 'networkidle' });
  // WCW-214 (Plamen approved the removal, nothing else): the label is gone, the backup and data-loss warning stays.
  const termsText = (await p.locator('main').innerText()).replace(/\s+/g, ' ');
  ok(!/early preview/i.test(termsText) && termsText.includes('Without an account your data lives only on your device, and we cannot recover it if the device or its browser data is lost.'), 'terms: no "Early preview", the data warning is still there');
  ok(await p.locator('.lp-english-only:visible').count() === 0, 'an English visitor gets no such line');
  await ctx.close();

  // WCW-190: the Czech plan name is "Free", like "Pro".
  ({ ctx, p, errors } = await open('cs-CZ', 'Europe/Prague'));
  await p.goto(B + '/cs', { waitUntil: 'networkidle' });
  ok((await p.locator('#pricing h3').first().innerText()).startsWith('Free'), 'Czech pricing names the plan "Free"');
  await ctx.close();
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
