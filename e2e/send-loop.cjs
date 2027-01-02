// WCW-239: the free-time link between two phones, at the points where people stopped.
//  - after "Get my link" the screen starts at its top with Send on it (the week above it used to keep the scroll)
//  - the link screen says how the answer comes back: only when the other person sends the link back
//  - whoever answered is asked to send it back first, the calendar second; the phone that sent the link isn't asked
//  - the sender in another browser (a chat app's own) finds the result at the top, not under the questions
//  - what /cs/t says before its script runs is all Czech; "Za 5 dní"
//   BASE_URL=http://localhost:3000 node e2e/send-loop.cjs
const { chromium, devices } = require('playwright');
const { quiet, WIDEST } = require('./quiet-guide.cjs');
const fs = require('node:fs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR;
const fails = [];
const ok = (c, m) => { if (c) return console.log('✓', m); fails.push(m); console.log('✗', m); };
const LOCALE = { en: 'en-GB', cs: 'cs-CZ', pl: 'pl-PL', uk: 'uk-UA', bg: 'bg-BG' };
const dictOf = (l) => (l === 'en' ? {} : require(`../src/lib/i18n/messages/${l}.json`));

async function phone(b, lang, [width, height] = [390, 664], more = {}) {
  const ctx = await quiet(b, { ...devices['iPhone 13'], viewport: { width, height }, locale: LOCALE[lang], timezoneId: 'Europe/Prague', ...more }, { early: true });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  // Counters never reach a real project; a look at PostHog has its own suite.
  const counts = [];
  await ctx.route('**/rest/v1/rpc/count_*', (r) => { counts.push(JSON.parse(r.request().postData() || '{}')); return r.fulfill({ status: 204, body: '' }); });
  await ctx.route(/posthog\.com/, (r) => r.abort());
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const t = (k, v = {}) => Object.entries(v).reduce((s, [x, y]) => s.replace(`{${x}}`, y), dictOf(lang)[k] ?? k);
  return { ctx, p, t, errors, counts };
}
const button = (P, k) => P.p.getByRole('button', { name: P.t(k), exact: true });
/** With the two hours it puts there under it (WCW-252). */
const planIt = (P) => P.p.getByRole('button', { name: P.t('Plan it: add to my calendar') });
const linkBox = (P) => P.p.getByRole('textbox', { name: P.t('Link'), exact: true });
/** Fully on the first screen, with nothing on top of its middle. */
const onScreen = (loc) => loc.evaluate((el) => {
  const r = el.getBoundingClientRect();
  const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return { y: Math.round(r.top), ok: r.top >= 0 && r.bottom <= innerHeight && r.height > 0 && (el === top || el.contains(top)) };
});
const shot = async (P, name) => { if (SHOTS) await P.p.screenshot({ path: `${SHOTS}/send-loop-${name}.png` }); };

async function makeLink(P, name, cells = [6, 14, 22]) {
  await P.p.goto(B + '/t');
  await P.p.locator('form.ft-form').waitFor();
  for (const i of cells) await P.p.locator('button.ft-cell').nth(i).click();
  await P.p.getByLabel(P.t('Your name')).fill(name);
  await button(P, 'Get my link').click();
  await linkBox(P).waitFor();
  await P.p.waitForTimeout(500);
  return linkBox(P).inputValue();
}
async function answer(P, link, name, cells = [6, 14]) {
  await P.p.goto(link);
  await button(P, 'Pick exact days instead').click();
  for (const i of cells) await P.p.locator('button.ft-cell').nth(i).click();
  await P.p.getByLabel(P.t('Your name')).fill(name);
  await button(P, 'Show our overlap').click();
  await P.p.locator('.ft-cell.is-shared, .ft-grid, .ft-keep').first().waitFor();
  await P.p.waitForTimeout(700);
}

(async () => {
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch(WIDEST);
  const all = [];
  const runs = [['en', [390, 664]], ['cs', [390, 664]], ['en', [320, 553]], ['cs', [360, 560]], ['pl', [320, 553]], ['uk', [320, 553]], ['bg', [320, 553]]];
  for (const [lang, size] of runs) {
    const tag = `${lang} ${size.join('x')}`;
    const A = await phone(b, lang, size);
    const link = await makeLink(A, 'Ana');
    const h1 = await onScreen(A.p.getByRole('heading', { level: 1 }));
    const send = await onScreen(button(A, 'Send the link'));
    ok(h1.ok && send.ok, `${tag}: after "Get my link" the heading and Send are both on the screen (heading ${h1.y}, Send ${send.y})`);
    ok(await A.p.getByText(A.t('They tap their times and send the link back to you. That link shows when you’re both free.')).count() === 1, `${tag}: says that the answer comes back as a link`);
    ok(await A.p.evaluate(() => document.activeElement?.tagName) === 'H1', `${tag}: the new screen has the reader's focus`);
    ok(await A.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${tag}: nothing wider than the phone`);
    await shot(A, `${lang}-${size[0]}-1-link`);
    await button(A, 'Copy').click();

    const P = await phone(b, lang, size);
    await answer(P, link, 'Petr');
    const back = button(P, 'Send it back');
    const has = await back.count();
    const y = has ? await onScreen(back) : { y: -1, ok: false };
    ok(y.ok, `${tag}: whoever answered sees Send it back on the first screen (${y.y})`);
    if (has) {
      const plan = await planIt(P).boundingBox();
      ok(plan && (await back.boundingBox()).y < plan.y, `${tag}: before the calendar button`);
      ok(await P.p.getByText(P.t('{who} can’t see this until you send it back.', { who: 'Ana' })).isVisible(), `${tag}: says why`);
      ok(await linkBox(P).count() === 1, `${tag}: one link to send, not two`);
    }
    ok(await P.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${tag}: the result is no wider than the phone`);
    await shot(P, `${lang}-${size[0]}-2-answered`);
    const backLink = await linkBox(P).inputValue();
    if (has) {
      await button(P, 'Copy').click();
      await P.p.getByText(P.t('Link copied. Paste it into your chat.')).waitFor();
      ok(!(await P.p.getByText(P.t('{who} can’t see this until you send it back.', { who: 'Ana' })).count()), `${tag}: once it is copied the reminder makes way for what is left: paste it`);
    }

    // The sender opens what came back: straight to the result, nobody left to send it to first.
    await A.p.goto(backLink);
    await A.p.getByTestId('best-bet').waitFor();
    ok((await onScreen(planIt(A))).ok && !(await button(A, 'Send it back').count()), `${tag}: the sender gets the result with the calendar first`);

    // The same link in another browser of the sender's (no name known there).
    const X = await phone(b, lang, size);
    await X.p.goto(backLink);
    const skip = button(X, 'Already answered? See the result');
    await skip.waitFor();
    const s = await onScreen(skip);
    ok(s.ok, `${tag}: in another browser the way to the result is on the first screen (${s.y})`);
    await shot(X, `${lang}-${size[0]}-3-other-browser`);
    await skip.click();
    await X.p.getByTestId('best-bet').waitFor();
    ok(!(await button(X, 'Send it back').count()), `${tag}: somebody who only looks isn't asked to send anything first`);
    all.push(A, P, X);
    for (const Y of [A, P, X]) await Y.ctx.close();
  }

  // Three people: the third one's answer is news for both others.
  const A = await phone(b, 'en');
  const link = await makeLink(A, 'Ana');
  const P = await phone(b, 'en');
  await answer(P, link, 'Petr');
  const K = await phone(b, 'en');
  await answer(K, await linkBox(P).inputValue(), 'Kim', [6]);
  ok(await K.p.getByText('The others can’t see this until you send it back.').isVisible(), 'three people: the others are named together');
  // No shared time at all: sending back is still the first thing.
  const Z = await phone(b, 'en', [390, 664], { colorScheme: 'dark' });
  await answer(Z, link, 'Zoe', [0]);
  ok((await onScreen(button(Z, 'Send it back'))).ok, 'no overlap: Send it back is on the first screen too');
  await shot(Z, 'en-390-4-none-dark');

  // Two people on one phone: the phone that sent the link has nothing to send back to itself.
  await button(A, 'Copy').click();
  await A.p.goto(await linkBox(P).inputValue());
  await button(A, 'Add someone else on this phone').click();
  await A.p.getByRole('button', { name: /^Evenings/ }).click();
  await A.p.getByLabel('Your name').fill('Lea');
  await button(A, 'Show our overlap').click();
  await A.p.getByTestId('best-bet').waitFor();
  ok(!(await button(A, 'Send it back').count()), 'someone added on the sender’s own phone: no "send it back" first');
  all.push(A, P, K, Z);

  // The counter knows the reader's language from the first page, /cs/t and /t alike (only in a build with an account backend).
  for (const [locale, path] of [['cs', '/cs/t'], ['cs', '/t'], ['en', '/cs/t']]) {
    const C = await phone(b, locale);
    await C.p.goto(link.replace(/^.*\/t#/, `${B}${path}#`));
    await C.p.locator('form.ft-form').waitFor();
    await C.p.waitForTimeout(400);
    const seg = C.counts.filter((x) => x.p_lang);
    if (seg.length) ok(seg.every((x) => x.p_lang === locale), `${path} on a ${locale} phone counts as ${locale} (${seg.map((x) => `${x.p_step}:${x.p_lang}`).join(', ')})`);
    all.push(C);
  }

  // Before the script runs, /cs/t and the others hold no English.
  for (const l of ['cs', 'pl', 'uk', 'bg']) {
    const J = await b.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 664 } });
    const j = await J.newPage();
    await j.goto(`${B}/${l}/t`);
    const words = await j.locator('.ft').innerText();
    ok(!/Your week stays|Privacy|\bOpen\b|stores nothing/.test(words) && words.includes('WeCanWhen'), `${l}: /${l}/t before its script says nothing in English`);
    await J.close();
  }

  // Czech counts five and more as "dní".
  const inDays = require('../src/lib/i18n/messages/cs.json')['In {n} days'];
  ok(inDays[new Intl.PluralRules('cs').select(5)] === 'Za {n} dní' && inDays[new Intl.PluralRules('cs').select(3)] === 'Za {n} dny', 'Czech: Za 3 dny, Za 5 dní');

  const errs = all.flatMap((x) => x.errors);
  ok(errs.length === 0, `no page errors ${errs.join(' | ')}`);
  await b.close();
  if (fails.length) { console.error(`\nFAIL (${fails.length}):\n- ` + fails.join('\n- ')); process.exit(1); }
})().catch((e) => { console.error(e); process.exit(1); });
