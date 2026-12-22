// Launch smoke, EN + CS, phone + desktop (lane B item 4): the whole first-visit path in one run.
//   homepage → "Make my free-time link" → /t (mark, name, link) → partner opens the link in a fresh
//   browser → answers → overlap → "Plan it: add to my calendar" (.ics) → "Keep it in WeCanWhen" →
//   Find time with the same evenings; and homepage pricing → founding lifetime → sign-up card naming the plan.
// It stops at the account form: no account is created, no code is sent, no payment page opens.
// Fictional names only (Ana, Petr). Supabase is intercepted; any checkout call fails the run.
// Run against a cloud-configured build (see scripts/e2e-cloud.mjs):
//   BASE_URL=http://127.0.0.1:3100 node e2e/smoke-funnel.cjs
// SCREENSHOT_DIR=<dir> keeps a shot of each step per language and form factor.
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const fs = require('node:fs');
const path = require('node:path');
const B = process.env.BASE_URL || 'http://localhost:3100';
const SB = 'https://e2e-test.supabase.co';
const SHOTS = process.env.SCREENSHOT_DIR || 'docs/screenshots';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const read = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'));

const LANGS = {
  en: { home: '/', locale: 'en-GB', app: {}, site: {} },
  cs: { home: '/cs', locale: 'cs-CZ', app: read('src/lib/i18n/messages/cs.json'), site: read('src/lib/site/messages/cs.json') },
};
// Evenings of days 1, 3 and 6 of the link (always in the future, whatever time the test runs).
const EVENINGS = [1 * 4 + 2, 3 * 4 + 2, 6 * 4 + 2];

async function open(b, lang, form) {
  const dev = form === 'phone' ? { ...devices['iPhone 13'] } : { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 };
  const ctx = await quiet(b, { ...dev, locale: LANGS[lang].locale, timezoneId: 'Europe/Prague', acceptDownloads: true });
  const st = { checkout: 0, otp: 0 };
  const cors = { 'access-control-allow-origin': '*' };
  await ctx.route(`${SB}/**`, (route) => {
    const r = route.request();
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    const p = new URL(r.url()).pathname;
    if (p.includes('checkout')) st.checkout++;
    if (p === '/auth/v1/otp') st.otp++;
    if (p === '/rest/v1/rpc/billing_founding_status') {
      return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ ends: '2027-03-31', annual_sold: 0, annual_cap: 1000, annual_open: true, lifetime_sold: 0, lifetime_cap: 300, lifetime_open: true, lifetime_early_cap: 100 }) });
    }
    return route.fulfill({ status: p.startsWith('/auth/') ? 401 : 200, contentType: 'application/json', headers: cors, body: p.startsWith('/rest/v1/rpc/') ? 'null' : '{}' });
  });
  await ctx.route(/stripe\.com/, (route) => { st.checkout++; return route.abort(); });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  return { ctx, p, st, errors };
}

// The fonts the browser really used for these elements (the CSS only says which it asked for).
async function drawnWith(p, selectors) {
  const cdp = await p.context().newCDPSession(p);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  const { root } = await cdp.send('DOM.getDocument');
  const fonts = [];
  for (const selector of selectors) {
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector });
    fonts.push(...(await cdp.send('CSS.getPlatformFontsForNode', { nodeId })).fonts);
  }
  await cdp.detach();
  return fonts;
}

const settle = (p) => p.waitForTimeout(700);

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch();
  for (const lang of Object.keys(LANGS)) {
    const L = LANGS[lang];
    const t = (k) => L.app[k] || k;
    const s = (k) => L.site[k] || k;
    const brand = (k) => t(k).replace('{brand}', 'WeCanWhen');
    for (const form of ['phone', 'desktop']) {
      const tag = `${lang} ${form}`;
      const shot = (step, p) => p.screenshot({ path: path.join(SHOTS, `smoke-${lang}-${form}-${step}.png`) });

      // 1. Homepage → the one CTA → /t
      const A = await open(b, lang, form);
      await A.p.goto(B + L.home);
      await A.p.locator('h1').first().waitFor();
      ok((await A.p.getAttribute('html', 'lang')) === lang, `${tag}: homepage is lang=${lang}`);
      await shot('1-home', A.p);
      // WCW-210: longer words must still fit (375 px is the narrowest phone that shows the wordmark).
      // The pixels only mean something in the site's own font, so ask the browser which one it drew with.
      if (form === 'phone') {
        const size = A.p.viewportSize();
        await A.p.setViewportSize({ width: 375, height: size.height });
        const fit = await A.p.evaluate(async () => {
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          await document.fonts.ready;
          const chip = document.querySelector('.lp-story-best');
          return {
            gap: Math.round(document.querySelector('.lp-top-cta').getBoundingClientRect().left - document.querySelector('.lp-logo-word').getBoundingClientRect().right),
            cut: chip.scrollWidth - chip.clientWidth,
          };
        });
        const fonts = await drawnWith(A.p, ['.lp-logo-word', '.lp-top-cta', '.lp-story-best']);
        const drawn = fonts.map((f) => `${f.familyName}${f.isCustomFont ? '' : ' (from this machine)'}`).join(', ');
        if (fonts.every((f) => f.isCustomFont)) {
          ok(fit.gap >= 0, `${tag}: the top-bar button stays clear of the logo at 375 px (${fit.gap} px, ${drawn})`);
          ok(fit.cut <= 0, `${tag}: the best-bet chip isn't cut off at 375 px (${fit.cut} px over, ${drawn})`);
        } else {
          console.log(`! ${tag}: fit at 375 px NOT checked, the page isn't in the site's font: ${drawn} (gap ${fit.gap} px, chip ${fit.cut} px over)`);
        }
        await A.p.setViewportSize(size);
      }
      await A.p.getByRole('link', { name: s('Make my free-time link') }).first().click();
      await A.p.waitForURL(/\/t(\?|$)/);
      await A.p.locator('form.ft-form').waitFor();
      ok(true, `${tag}: the homepage CTA opens /t`);

      // 2. Sender marks three evenings and gets the link
      const cells = A.p.locator('button.ft-cell');
      for (const i of EVENINGS) await cells.nth(i).click();
      await A.p.getByLabel(t('Your name')).fill('Ana');
      await A.p.getByRole('button', { name: t('Get my link') }).click();
      const linkBox = A.p.getByRole('textbox', { name: t('Link'), exact: true });
      await linkBox.waitFor();
      const link = await linkBox.inputValue();
      ok(/\/t[/?#]/.test(link), `${tag}: a link is ready`);
      await settle(A.p);
      await shot('2-link', A.p);

      // 3. Partner opens it in a fresh browser (no account) and answers
      const P = await open(b, lang, form);
      await P.p.goto(link);
      await P.p.getByRole('button', { name: t('Pick exact days instead') }).click();
      await P.p.getByLabel(t('Your name')).fill('Petr');
      const pc = P.p.locator('button.ft-cell');
      for (const i of EVENINGS) await pc.nth(i).click();
      await shot('3-partner', P.p);
      await P.p.getByRole('button', { name: t('Show our overlap') }).click();

      // 4. Overlap
      await P.p.getByTestId('best-bet').waitFor();
      ok(await P.p.locator('span.ft-cell.is-shared').count() === 3, `${tag}: overlap shows the 3 shared evenings`);
      await settle(P.p);
      await shot('4-overlap', P.p);

      // 5. Plan: a calendar file for the best bet
      const [dl] = await Promise.all([
        P.p.waitForEvent('download'),
        P.p.getByRole('button', { name: t('Plan it: add to my calendar') }).click(),
      ]);
      const ics = fs.readFileSync(await dl.path(), 'utf8');
      ok(/\.ics$/.test(dl.suggestedFilename()) && /BEGIN:VEVENT/.test(ics) && /DTSTART/.test(ics), `${tag}: Plan it downloads ${dl.suggestedFilename()} with an event`);
      await settle(P.p);
      await shot('5-plan', P.p);

      // 6. Keep it → Find time on this phone, same 3 evenings (WCW-187), no account needed
      await P.p.getByRole('button', { name: brand('Keep it in {brand}') }).click();
      await P.p.waitForURL(/\/app\/find-time/);
      const both = P.p.locator('section[aria-labelledby="conf-h"]');
      await both.waitFor();
      await P.p.waitForTimeout(1500);
      ok(await both.locator('input[type="checkbox"]').count() === 3, `${tag}: Keep it carries the 3 evenings into Find time`);
      await both.scrollIntoViewIfNeeded();
      await shot('6-keep-findtime', P.p);

      // 7. Pricing → founding lifetime → sign-up card names the plan
      await A.p.goto(B + L.home + '#pricing');
      const ticket = A.p.getByRole('link', { name: s('Get founding lifetime') });
      await ticket.scrollIntoViewIfNeeded();
      await shot('7-pricing', A.p);
      await ticket.click();
      await A.p.waitForURL(/\/app\/pro\?plan=lifetime/);
      const note = A.p.getByRole('note', { name: t('Your plan') });
      await note.waitFor({ timeout: 15000 });
      const plan = await note.innerText();
      ok(plan.includes(t('Founding lifetime')), `${tag}: the sign-up card names "${t('Founding lifetime')}" (${plan.replace(/\s+/g, ' ').trim()})`);
      ok(await A.p.getByRole('textbox', { name: t('Email') }).count() > 0, `${tag}: lifetime stops at the account form`);
      await settle(A.p);
      await shot('8-lifetime-signup', A.p);

      ok(A.st.checkout + P.st.checkout === 0, `${tag}: no checkout call, no payment page`);
      ok(A.st.otp + P.st.otp === 0, `${tag}: no sign-in code sent`);
      ok(A.errors.length + P.errors.length === 0, `${tag}: no page errors ${[...A.errors, ...P.errors].join(' | ')}`);
      await A.ctx.close();
      await P.ctx.close();
    }
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
