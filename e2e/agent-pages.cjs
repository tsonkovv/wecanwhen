// WCW-264: About and Contact in the website's five languages, at 320 and 390 px, light and dark:
// each in its own language with one headline, nothing wider than the phone, full tap targets, and the
// footer of every landing leads to them.
//   BASE_URL=http://localhost:3000 [SCREENSHOT_DIR=…] node e2e/agent-pages.cjs
const { chromium, devices } = require('playwright');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

const MAIL = 'support@wecanwhen.app';
const LANGS = {
  en: { home: '/', about: 'About WeCanWhen', contact: 'Contact', links: ['About', 'Contact'], says: ['What it costs', 'Billing and refunds'] },
  cs: { home: '/cs', about: 'O WeCanWhen', contact: 'Kontakt', links: ['O nás', 'Kontakt'], says: ['Co to stojí', 'Platby a vrácení peněz'] },
  pl: { home: '/pl', about: 'O WeCanWhen', contact: 'Kontakt', links: ['O nas', 'Kontakt'], says: ['Ile to kosztuje', 'Płatności i zwroty'] },
  uk: { home: '/uk', about: 'Про WeCanWhen', contact: 'Контакти', links: ['Про нас', 'Контакти'], says: ['Скільки це коштує', 'Оплата й повернення коштів'] },
  bg: { home: '/bg', about: 'За WeCanWhen', contact: 'Контакти', links: ['За нас', 'Контакти'], says: ['Колко струва', 'Плащания и връщане на пари'] },
};
const at = (lang, page) => `${lang === 'en' ? '' : '/' + lang}/${page}`;

(async () => {
  const b = await chromium.launch();
  const open = async (opts) => {
    const ctx = await b.newContext({ ...devices['iPhone 13'], locale: 'en-GB', timezoneId: 'Europe/Prague', ...opts });
    const p = await ctx.newPage(); const errors = [];
    p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && /hydrat|React/i.test(m.text()) && errors.push(m.text().slice(0, 200)));
    return { ctx, p, errors };
  };

  for (const width of [320, 390]) for (const colorScheme of ['light', 'dark']) {
    const { ctx, p, errors } = await open({ viewport: { width, height: 844 }, colorScheme });
    const wrong = [];
    for (const [lang, want] of Object.entries(LANGS)) for (const [i, page] of ['about', 'contact'].entries()) {
      const path = at(lang, page);
      const r = await p.goto(B + path, { waitUntil: 'networkidle' });
      const say = (m) => wrong.push(`${path}: ${m}`);
      if (!r.ok() || new URL(p.url()).pathname !== path) say(`opened ${p.url()} (${r.status()})`);
      const h1 = await p.locator('h1').allInnerTexts();
      if (h1.length !== 1 || h1[0] !== want[page]) say(`headline ${h1.join(' | ')}`);
      if (await p.locator('.lp-sheet h2', { hasText: want.says[i] }).count() !== 1) say(`no "${want.says[i]}"`);
      const seen = await p.evaluate(() => {
        const box = (e) => e.getBoundingClientRect();
        return {
          html: document.documentElement.lang, lp: document.querySelector('.lp').lang,
          over: document.documentElement.scrollWidth - innerWidth,
          wide: [...document.querySelectorAll('.lp *')].filter((e) => box(e).width && (box(e).right > innerWidth + 1 || box(e).left < -1)).map((e) => e.className || e.tagName).slice(0, 3),
          small: [...document.querySelectorAll('.lp-top a, .lp-btn, .lp-links a, .lp-foot a')].filter((e) => box(e).height < 44 || box(e).width < 24).map((e) => `${e.textContent.trim()} ${Math.round(box(e).width)}x${Math.round(box(e).height)}`).slice(0, 3),
        };
      });
      if (seen.html !== lang || seen.lp !== lang) say(`says it is ${seen.html}/${seen.lp}`);
      if (seen.over > 0 || seen.wide.length) say(`wider than the phone (${seen.over}px, ${seen.wide.join(', ')})`);
      if (seen.small.length) say(`small taps: ${seen.small.join(', ')}`);
      if (await p.locator(page === 'about' ? 'main a.lp-btn[href="/t"]' : `main a.lp-btn[href="mailto:${MAIL}"]`).count() !== 1 || await p.locator('main .lp-btn').count() !== 1) say('not exactly one main button');
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/${page}-${lang}-${width}-${colorScheme}.png`, fullPage: true });
    }
    ok(wrong.length === 0, `${width}px ${colorScheme}: ten pages in their language, one headline, one main button, fit the phone, full taps (${wrong.join('; ') || 'all'})`);
    ok(errors.length === 0, `${width}px ${colorScheme}: no script errors (${errors.slice(0, 2).join(' | ')})`);
    await ctx.close();
  }

  // What search engines and agents read in the head: the page itself, its four translations, its Markdown copy.
  {
    const { ctx, p } = await open();
    for (const lang of ['en', 'cs']) for (const page of ['about', 'contact']) {
      await p.goto(B + at(lang, page), { waitUntil: 'load' });
      const head = await p.evaluate(() => ({
        canonical: new URL(document.querySelector('link[rel="canonical"]').href).pathname,
        alts: [...document.querySelectorAll('link[rel="alternate"][hreflang]')].map((l) => l.getAttribute('hreflang')).sort().join(' '),
        md: document.querySelector('link[rel="alternate"][type="text/markdown"]')?.getAttribute('href') ?? '',
        ld: [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent).join(''),
      }));
      ok(head.canonical === at(lang, page) && head.alts === 'bg cs en pl uk x-default' && head.md.endsWith(`${at(lang, page)}.md`) && head.ld.includes(page === 'about' ? 'AboutPage' : 'ContactPage'), `${at(lang, page)}: canonical, hreflang (${head.alts}), Markdown copy (${head.md}) and structured data`);
    }
    await ctx.close();
  }

  // The footer of the landing leads there, in the same language; About leads on to Contact.
  for (const [lang, want] of Object.entries(LANGS)) {
    const { ctx, p, errors } = await open();
    for (const [i, page] of ['about', 'contact'].entries()) {
      await p.goto(B + want.home, { waitUntil: 'networkidle' });
      const link = p.locator('.lp-foot-links.is-legal a').nth(i);
      const label = await link.innerText();
      await link.click();
      await p.waitForURL(B + at(lang, page));
      ok(label === want.links[i] && (await p.locator('h1').innerText()) === want[page], `${want.home}: the footer's "${label}" opens ${at(lang, page)}`);
    }
    await p.goto(B + at(lang, 'about'), { waitUntil: 'networkidle' });
    await p.locator(`main a[href="${at(lang, 'contact')}"]`).click();
    await p.waitForURL(B + at(lang, 'contact'));
    ok((await p.locator('main').innerText()).includes(MAIL) && errors.length === 0, `${at(lang, 'about')} leads to Contact, no script errors (${errors[0] ?? ''})`);
    await ctx.close();
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
