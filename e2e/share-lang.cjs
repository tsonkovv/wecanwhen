// WCW-211: a link made in Czech previews in Czech. /cs/t (and pl, uk, bg) hold the preview texts and the
// words shown before the script runs; the page itself still follows the reader's language. Also the
// offline page and the 404 page in Czech. Dummy names only.
//   BASE_URL=http://localhost:3000 node e2e/share-lang.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const CS = require('../src/lib/i18n/messages/cs.json');

async function phone(b, locale, width = 390) {
  const ctx = await quiet(b, { ...devices['iPhone 13'], viewport: { width, height: 760 }, locale, timezoneId: 'Europe/Prague' });
  for (const rpc of ['count_together_step', 'count_funnel_segment', 'count_funnel_step']) await ctx.route(`**/rest/v1/rpc/${rpc}`, (r) => r.fulfill({ status: 204, body: '' }));
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  return { ctx, p, errors };
}

(async () => {
  const b = await chromium.launch();
  const req = (await b.newContext()).request;

  for (const l of ['cs', 'pl', 'uk', 'bg']) {
    const dict = require(`../src/lib/i18n/messages/${l}.json`);
    const t = await req.get(`${B}/${l}/t`);
    const html = await t.text();
    ok(t.status() === 200 && html.includes(`content="${dict['When are we both free this week?']}"`) && html.includes(`/og/together-${l}.png`), `${l}: /${l}/t previews in its language`);
    ok(html.includes(dict['No account, no app']) && !html.includes('No account, no app'), `${l}: the words before the script runs are in its language`);
    const v = await req.get(`${B}/${l}/vote`);
    ok(v.status() === 200 && (await v.text()).includes(`content="${dict['You’re invited to vote']}"`), `${l}: /${l}/vote previews in its language`);
    ok((await (await req.get(`${B}/${l}`)).text()).includes(`/og/landing-${l}.png`), `${l}: the home page has its own preview picture`);
    for (const n of ['landing', 'together']) ok((await req.get(`${B}/og/${n}-${l}.png`)).status() === 200, `${l}: ${n} picture is served`);
  }

  // What crawlers and messengers read: real words, never "Loading…" (WCW-213).
  const words = (html) => html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ');
  for (const l of ['', '/cs', '/pl', '/uk', '/bg']) {
    const dict = l ? require(`../src/lib/i18n/messages${l}.json`) : {};
    const say = (k) => dict[k] ?? k;
    const t = words(await (await req.get(`${B}${l}/t`)).text());
    ok(t.includes(say('Their times stay hidden until you answer')) && !t.includes(say('Loading…')), `${l || '/en'}/t: the promise is in the HTML, no "Loading…"`);
    const v = words(await (await req.get(`${B}${l}/vote`)).text());
    ok(v.includes(say('You’re invited to vote')) && !v.includes(say('Loading…')), `${l || '/en'}/vote: says what it is in the HTML, no "Loading…"`);
  }

  // Czech sender -> English partner -> the same overlap
  const A = await phone(b, 'cs-CZ', 320);
  await A.p.goto(B + '/t');
  await A.p.locator('form.ft-form').waitFor();
  for (const i of [6, 14, 26]) await A.p.locator('button.ft-cell').nth(i).click();
  await A.p.getByLabel(CS['Your name']).fill('Ana');
  await A.p.getByRole('button', { name: CS['Get my link'] }).click();
  const box = A.p.getByRole('textbox', { name: CS['Link'], exact: true });
  await box.waitFor();
  const link = await box.inputValue();
  ok(new URL(link).pathname === '/cs/t', `a link made in Czech is ${new URL(link).pathname}#…`);
  if (SHOTS) await A.p.screenshot({ path: `${SHOTS}/share-lang-cs-link-320.png` });

  const P = await phone(b, 'en-GB');
  await P.p.goto(link);
  await P.p.getByRole('button', { name: 'Pick exact days instead' }).click();
  await P.p.getByLabel('Your name').fill('Petr');
  for (const i of [6, 14, 26]) await P.p.locator('button.ft-cell').nth(i).click();
  await P.p.getByRole('button', { name: 'Show our overlap' }).click();
  await P.p.getByTestId('best-bet').waitFor();
  ok(await P.p.locator('span.ft-cell.is-shared').count() === 3, 'an English phone opens the Czech link in English and gets the 3 shared evenings');
  const back = await P.p.getByRole('textbox', { name: 'Link', exact: true }).inputValue();
  ok(new URL(back).pathname === '/t/result', 'and answers with an English link');
  await A.p.goto(link);
  await A.p.getByRole('heading', { level: 1 }).waitFor();
  await A.p.reload();
  ok(await A.p.evaluate(() => innerWidth === 320 && document.documentElement.scrollWidth <= 320), '/cs/t fits 320 px');

  // Offline and 404 pages
  for (const [path, want] of [['/offline', 'You’re offline'], ['/cs/nic-tu-neni', 'This page doesn’t exist']]) {
    await A.p.goto(B + path);
    await A.p.getByRole('heading', { name: CS[want] }).waitFor({ timeout: 8000 });
    ok(await A.p.evaluate(() => document.documentElement.scrollWidth <= 320), `${path} is in Czech and fits 320 px`);
    if (SHOTS) await A.p.screenshot({ path: `${SHOTS}/share-lang-cs${path.replaceAll('/', '-')}.png` });
  }
  ok(!A.errors.length && !P.errors.length, `no page errors ${A.errors.concat(P.errors).join(' | ')}`);
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
