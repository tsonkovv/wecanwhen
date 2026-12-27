// Tool stack Phase 1a (WCW-193): PostHog EU, consent first, in English and Czech.
// Smoke: homepage → /t → partner answers → overlap → plan → sign-up screen. Stops before any code is
// sent or anything is paid. Dummy names only. PostHog and Supabase are intercepted: nothing reaches a
// real project.
//
// Two modes, picked from the build:
//  - PostHog on (NEXT_PUBLIC_POSTHOG_PREVIEW=1 + NEXT_PUBLIC_POSTHOG_KEY=phc_…, or POSTHOG_ON): the consent
//    card shows, nothing is sent before "Yes", the seven events carry only allow-listed values;
//  - off (the default build): no card, no PostHog script and no request to PostHog, whatever happens.
//   Build: NEXT_PUBLIC_SUPABASE_URL=https://e2e-test.supabase.co NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_test \
//          NEXT_PUBLIC_POSTHOG_PREVIEW=1 NEXT_PUBLIC_POSTHOG_KEY=phc_e2eDummyKey0000 npm run build:release
//   Run:   BASE_URL=http://localhost:3000 node e2e/posthog.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const { appCached } = require('./offline-ready.cjs');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR || 'docs/screenshots';
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

const builtJs = fs.readdirSync('out/_next/static/chunks', { recursive: true }).filter((f) => String(f).endsWith('.js'))
  .map((f) => fs.readFileSync(path.join('out/_next/static/chunks', String(f)), 'utf8')).join('\n');
// On when the build carries a project key and either the founder's switch or the preview flag (set it for the run too).
// A build without a key is the off case, whatever the switch says (posthogLive).
const ON = /phc_[A-Za-z0-9]{8,}/.test(builtJs) && (!/POSTHOG_ON: boolean = false/.test(fs.readFileSync('src/lib/domain/posthog.ts', 'utf8')) || process.env.NEXT_PUBLIC_POSTHOG_PREVIEW === '1');
console.log(`build: ${/phc_[A-Za-z0-9]{8,}/.test(builtJs) ? 'has a PostHog key' : 'no PostHog key (analytics cannot run)'}`);

const ALLOWED = new Set(['surface', 'lang', 'device', 'channel', 'medium', 'campaign', 'app_version',
  'token', 'distinct_id', '$lib', '$lib_version', '$insert_id', '$time', '$session_id', '$window_id', '$device_id',
  '$current_url', '$pathname', '$process_person_profile', '$geoip_disable', '$ip', '$exception_list', '$exception_level', '$exception_fingerprint']);
const DUMMY = ['Ana', 'Petr', 'Alex', 'Sam', 'smoke-a@example.com'];

/** PostHog bodies: JSON, gzip (compression=gzip-js) or base64 form data. Returns a list of events. */
function decode(req) {
  const buf = req.postDataBuffer();
  if (!buf) return [];
  let text;
  try { text = zlib.gunzipSync(buf).toString('utf8'); } catch { text = buf.toString('utf8'); }
  if (/^data=/.test(text)) text = Buffer.from(decodeURIComponent(text.slice(5)), 'base64').toString('utf8');
  try {
    const j = JSON.parse(text);
    return Array.isArray(j) ? j : Array.isArray(j.batch) ? j.batch : [j];
  } catch { return [{ event: '?unparsed', raw: text.slice(0, 200) }]; }
}

async function phone(b, locale) {
  const ctx = await quiet(b, { ...devices['iPhone 13'], locale, timezoneId: 'Europe/Prague' });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  // PostHog drops events from automated browsers (navigator.webdriver); look like a person's phone.
  await ctx.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }));
  const ph = { events: [], urls: [] };
  await ctx.route(/eu\.i\.posthog\.com|posthog\.com/, (route) => {
    ph.urls.push(route.request().url());
    ph.events.push(...decode(route.request()));
    route.fulfill({ status: 200, contentType: 'application/json', body: '{"status":1}' });
  });
  for (const rpc of ['count_together_step', 'count_funnel_segment', 'count_funnel_step']) await ctx.route(`**/rest/v1/rpc/${rpc}`, (r) => r.fulfill({ status: 204, body: '' }));
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  return { ctx, p, ph, errors };
}

const names = (ph) => ph.events.map((e) => e.event);
const settle = (p, ms = 900) => p.waitForTimeout(ms);
/** Keep it is right under the best time (WCW-252): on a result the question comes once that is off the screen. */
const pageEnd = (p) => p.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
async function consent(P, t, shot) {
  const card = P.p.getByTestId('analytics-consent');
  await card.waitFor();
  await settle(P.p, 400);
  if (shot) await P.p.screenshot({ path: path.join(SHOTS, shot) });
  await card.getByRole('button', { name: t('Yes, that’s fine') }).click();
  await card.waitFor({ state: 'detached' });
  await settle(P.p, 3500); // PostHog sends in small batches every few seconds
}
/** Waits until PostHog has sent `event` (batches go out every few seconds). */
async function sent(P, event) {
  for (let i = 0; i < 20 && !names(P.ph).includes(event); i++) await P.p.waitForTimeout(500);
  return names(P.ph).includes(event);
}

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch();
  console.log(ON ? 'mode: PostHog on (preview build, dummy key, requests intercepted)' : 'mode: PostHog off');
  const evidence = [];

  for (const [lang, locale, home] of [['en', 'en-GB', '/'], ['cs', 'cs-CZ', '/cs']]) {
    const dict = lang === 'en' ? {} : JSON.parse(fs.readFileSync(path.join(__dirname, `../src/lib/i18n/messages/${lang}.json`), 'utf8'));
    const t = (k) => dict[k] || k;
    const site = lang === 'en' ? {} : JSON.parse(fs.readFileSync(path.join(__dirname, `../src/lib/site/messages/${lang}.json`), 'utf8'));
    const st = (k) => site[k] || k;
    const brand = (k) => t(k).replace('{brand}', 'WeCanWhen');

    // ---------- sender: homepage, from an ad ----------
    const A = await phone(b, locale);
    await A.p.goto(B + home + '?utm_source=ig&utm_medium=paid_social&utm_campaign=smoke');
    await settle(A.p, 1200);
    if (!ON) {
      ok(!(await A.p.getByTestId('analytics-consent').count()), `${lang}: off build: no consent card`);
    } else {
      ok(A.ph.urls.length === 0, `${lang}: nothing sent to PostHog before a choice`);
      ok(!(await A.p.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('ph_')))), `${lang}: no PostHog storage before a choice`);
      await consent(A, t, `posthog-${lang}-1-consent-home.png`);
      ok(await sent(A, 'visitor_landing'), `${lang}: visitor_landing sent once the person said yes`);
    }
    await A.p.screenshot({ path: path.join(SHOTS, `posthog-${lang}-2-home.png`) });

    // homepage → /t
    await A.p.locator('main a[href="/t"], main a[href^="/t?"]').first().click();
    await A.p.waitForURL(/\/t(\.html)?(\?|#|$)/);
    await A.p.locator('form.ft-form').waitFor();
    const cells = A.p.locator('button.ft-cell');
    for (const i of [6, 14, 26]) await cells.nth(i).click();
    await A.p.getByLabel(t('Your name')).fill('Ana');
    await A.p.getByRole('button', { name: t('Get my link') }).click();
    const linkBox = A.p.getByRole('textbox', { name: t('Link'), exact: true });
    await linkBox.waitFor();
    const link = await linkBox.inputValue();
    await settle(A.p);
    await A.p.screenshot({ path: path.join(SHOTS, `posthog-${lang}-3-link.png`) });
    if (ON) ok(await sent(A, 'link_created'), `${lang}: link_created`);

    // ---------- partner: opens, answers, sees the overlap ----------
    const P = await phone(b, locale);
    await P.p.goto(link);
    await P.p.getByRole('button', { name: t('Pick exact days instead') }).click();
    if (ON) ok(!(await P.p.getByTestId('analytics-consent').count()), `${lang}: no analytics question over the partner's answer`);
    await P.p.getByLabel(t('Your name')).fill('Petr');
    const pc = P.p.locator('button.ft-cell');
    for (const i of [6, 14, 26]) await pc.nth(i).click();
    await P.p.getByRole('button', { name: t('Show our overlap') }).click();
    await P.p.getByTestId('best-bet').waitFor();
    if (ON) {
      // WCW-239: the answer goes back to the sender first; the question waits until the link has gone.
      await settle(P.p, 600);
      ok(!(await P.p.getByTestId('analytics-consent').count()), `${lang}: no analytics question over Send it back`);
      await P.p.getByRole('button', { name: t('Copy'), exact: true }).click();
      await pageEnd(P.p);
    }
    if (ON) await consent(P, t, `posthog-${lang}-4-consent-partner-result.png`);
    await settle(P.p);
    await P.p.screenshot({ path: path.join(SHOTS, `posthog-${lang}-5-overlap.png`) });
    if (ON) ok(await sent(P, 'partner_answered') && await sent(P, 'overlap_shown'), `${lang}: partner_answered + overlap_shown`);
    const back = await P.p.getByRole('textbox', { name: t('Link'), exact: true }).inputValue();

    // ---------- partner keeps it and makes a plan from the overlap ----------
    await P.p.getByRole('button', { name: brand('Keep it in {brand}') }).click();
    await P.p.waitForURL(/\/app\/find-time/);
    const section = P.p.locator('section[aria-labelledby="conf-h"]');
    await section.waitFor();
    await settle(P.p, 1500);
    await section.getByRole('button', { name: t('Plan'), exact: true }).first().click();
    await P.p.getByRole('textbox', { name: t('What’s the plan?') }).fill(lang === 'en' ? 'Dinner' : 'Večeře');
    await P.p.getByRole('button', { name: t('Add to calendar') }).click();
    await settle(P.p, 1200);
    await P.p.screenshot({ path: path.join(SHOTS, `posthog-${lang}-6-plan.png`) });
    if (ON) ok(await sent(P, 'plan_created'), `${lang}: plan_created`);

    // ---------- sender sees the overlap, then starts sign-up (stops before the code) ----------
    await A.p.goto(back);
    await A.p.getByTestId('best-bet').waitFor();
    await A.p.goto(B + home);
    await settle(A.p);
    let codeAsked = false;
    await A.ctx.route('**/auth/v1/otp**', (r) => { codeAsked = true; r.abort(); });
    // Since Simplify the landing has one button (Free Together); sign-up is "Start free" on pricing.
    await A.p.locator('a[href="/app"]').filter({ hasText: st('Start free') }).first().click();
    await A.p.waitForURL(/\/app/);
    await A.p.getByRole('textbox', { name: t('Email'), exact: true }).waitFor();
    await settle(A.p);
    await A.p.screenshot({ path: path.join(SHOTS, `posthog-${lang}-7-signup.png`) });
    ok(!codeAsked, `${lang}: stopped on the sign-up screen, no code asked, nothing paid`);
    if (ON) ok(await sent(A, 'signup_started'), `${lang}: signup_started`);

    // ---------- what left the browser ----------
    const all = [...A.ph.events, ...P.ph.events];
    if (!ON) {
      ok(A.ph.urls.length + P.ph.urls.length === 0, `${lang}: off build: no request to PostHog at all`);
    } else {
      const ours = all.filter((e) => !String(e.event).startsWith('$'));
      ok(all.every((e) => !String(e.event).startsWith('$') || e.event === '$exception'), `${lang}: no automatic events (${[...new Set(all.map((e) => e.event))].join(', ')})`);
      ok(A.ph.urls.concat(P.ph.urls).every((u) => u.startsWith('https://eu.i.posthog.com/')), `${lang}: EU host only`);
      for (const e of ours) {
        const keys = Object.keys(e.properties || {});
        const extra = keys.filter((k) => !ALLOWED.has(k));
        ok(!extra.length, `${lang} ${e.event}: only allow-listed properties ${extra.length ? extra.join(',') : ''}`);
        ok(/^https:\/\/wecanwhen\.app\/(t|app|intent|vote|legal|other)?$/.test(e.properties.$current_url) && !('$set' in e) && e.properties.$process_person_profile === false && e.properties.$geoip_disable === true,
          `${lang} ${e.event}: URL cut to "${e.properties.$current_url}", no person profile, no GeoIP`);
      }
      const blob = JSON.stringify(all);
      ok(!DUMMY.some((d) => blob.includes(d)) && !blob.includes(link.split('#')[1] || '§') && !blob.includes('#'), `${lang}: no names, emails, link codes or #fragments in any payload`);
      ok(ours.find((e) => e.event === 'visitor_landing')?.properties.campaign === 'smoke' && ours.find((e) => e.event === 'visitor_landing')?.properties.medium === 'paid',
        `${lang}: visitor_landing keeps the ad's bucketed medium + campaign tag`);
      for (const e of ours) evidence.push({ lang, event: e.event, properties: Object.fromEntries(Object.entries(e.properties).filter(([k]) => !['token', 'distinct_id', '$insert_id', '$time', '$session_id', '$window_id', '$device_id', '$lib_version'].includes(k))) });
      // "No" after "Yes" removes PostHog's storage and stops sending
      await A.p.goto(B + '/privacy');
      const choice = A.p.getByTestId('analytics-choice');
      await choice.waitFor();
      await A.p.locator('#analytics').scrollIntoViewIfNeeded();
      await A.p.screenshot({ path: path.join(SHOTS, `posthog-${lang}-8-privacy-choice.png`) });
      await choice.getByRole('button', { name: 'Turn analytics off' }).click();
      const n = A.ph.events.length;
      ok(!(await A.p.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('ph_')))), `${lang}: "off" removes PostHog's storage`);
      await A.p.goto(B + home);
      await settle(A.p);
      ok(A.ph.events.length === n && !(await A.p.getByTestId('analytics-consent').count()), `${lang}: after "off", nothing more is sent and the card stays away`);
    }
    ok(!A.errors.length && !P.errors.length, `${lang}: no page errors ${A.errors.concat(P.errors).join(' | ')}`);
    await A.ctx.close();
    await P.ctx.close();
  }

  if (ON) {
    // "No" sends nothing and never loads PostHog
    const N = await phone(b, 'en-GB');
    await N.p.goto(B + '/');
    await N.p.getByTestId('analytics-consent').getByRole('button', { name: 'No thanks' }).click();
    await N.p.goto(B + '/t');
    await N.p.locator('form.ft-form').waitFor();
    await settle(N.p);
    ok(N.ph.urls.length === 0 && !(await N.p.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('ph_')))), '"No thanks": no request and no PostHog storage');
    await N.ctx.close();
    // Straight to /t (live check 2026-12-22): the question used to cover the week and "Get my link" on a phone.
    const S = await phone(b, 'cs-CZ');
    const csT = JSON.parse(fs.readFileSync(path.join(__dirname, '../src/lib/i18n/messages/cs.json'), 'utf8'));
    await S.p.goto(B + '/t');
    await S.p.locator('form.ft-form').waitFor();
    await settle(S.p, 1500);
    ok(!(await S.p.getByTestId('analytics-consent').count()), 'no analytics question over the week being filled in');
    await S.p.locator('button.ft-cell').nth(6).click();
    await S.p.getByLabel(csT['Your name']).fill('Ana');
    await S.p.getByRole('button', { name: csT['Get my link'] }).click();
    await S.p.getByRole('button', { name: csT['Send the link'] }).waitFor();
    await settle(S.p, 800);
    ok(!(await S.p.getByTestId('analytics-consent').count()), 'nor over Send the link (WCW-239)');
    await S.p.getByRole('button', { name: csT['Copy'], exact: true }).click();
    await S.p.getByTestId('analytics-consent').waitFor();
    ok(S.ph.urls.length === 0, 'it comes once the link has gone, and nothing is sent before the answer');
    await S.p.screenshot({ path: path.join(SHOTS, 'posthog-cs-9-consent-after-link.png') });
    // Live check of 0.5.65/0.5.66 (WCW-214): the question must never lie over "Keep it" under the result, wherever
    // the scroll stops. Before the fix the button was fully under the card as soon as it came on screen.
    const answer = await S.p.getByRole('textbox', { name: csT['Link'], exact: true }).inputValue();
    let back = '';
    for (const [w, h] of [[1280, 900], [768, 1024], [390, 664], [320, 568]]) for (const lang of ['en', 'cs', 'uk', 'bg']) {
      const dict = lang === 'en' ? {} : JSON.parse(fs.readFileSync(path.join(__dirname, `../src/lib/i18n/messages/${lang}.json`), 'utf8'));
      const kt = (x) => dict[x] || x;
      const K = await quiet(b, { viewport: { width: w, height: h }, locale: { en: 'en-GB', cs: 'cs-CZ', uk: 'uk-UA', bg: 'bg-BG' }[lang], timezoneId: 'Europe/Prague' });
      const sent = [];
      await K.route(/posthog\.com|supabase\.co/, (r) => { if (r.request().url().includes('posthog.com')) sent.push(r.request().url()); return r.fulfill({ status: 204, body: '' }); });
      const k = await K.newPage();
      await k.goto(answer);
      await k.getByRole('button', { name: kt('Pick exact days instead') }).click();
      await k.getByLabel(kt('Your name')).fill('Petr');
      await k.locator('button.ft-cell').nth(6).click();
      await k.getByRole('button', { name: kt('Show our overlap') }).click();
      const card = k.getByTestId('analytics-consent');
      back ||= await k.getByRole('textbox', { name: kt('Link'), exact: true }).inputValue();
      await k.getByRole('textbox', { name: kt('Link'), exact: true }).evaluate((el) => el.dispatchEvent(new ClipboardEvent('copy', { bubbles: true })));
      await pageEnd(k);
      await card.waitFor();
      await settle(k, 500);
      const keep = k.getByRole('button', { name: kt('Keep it in {brand}').replace('{brand}', 'WeCanWhen') });
      // Stop the scroll with the button at the bottom edge, in the middle, and at the very end of the page.
      for (const stop of ['end', 'center', 'page end']) {
        await k.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
        await settle(k, 150);
        if (stop === 'page end') await pageEnd(k);
        else await keep.evaluate((el, block) => el.scrollIntoView({ block, behavior: 'instant' }), stop);
        await settle(k, 250);
        const under = await keep.evaluate((el) => {
          const r = el.getBoundingClientRect();
          const pts = [0.05, 0.5, 0.95].flatMap((x) => [0.2, 0.5, 0.8].map((y) => [r.left + r.width * x, r.top + r.height * y]));
          return pts.filter(([x, y]) => document.elementFromPoint(x, y)?.closest('.consent-card')).length;
        });
        if (stop === 'end' && (lang === 'cs' || lang === 'en')) await k.screenshot({ path: path.join(SHOTS, `posthog-${lang}-10-keep-clear-${w}.png`) });
        ok(under === 0, `${lang} ${w}x${h}, scroll stops at ${stop}: nothing of the analytics card over "Keep it" (${under} of 9 points covered)`);
      }
      // The question only waits: it is back away from the button, still unanswered, with nothing sent.
      await pageEnd(k);
      await card.waitFor();
      await keep.evaluate((el) => el.scrollIntoView({ block: 'end', behavior: 'instant' }));
      await settle(k, 250);
      const box = await keep.boundingBox();
      await k.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await k.waitForURL(/\/app\/find-time/);
      await card.waitFor();
      ok(sent.length === 0 && await k.evaluate(() => localStorage.getItem('wcw-analytics')) === null, `${lang} ${w}x${h}: the tap keeps the week; the question comes on the next page and nothing was sent`);
      // WCW-242: Today asks to invite the other person; the tab it leads to has the sign-in, never under the question.
      await k.goto(B + '/app');
      await k.getByTestId('invite-first').getByRole('link').evaluate((el) => el.click());
      await k.waitForURL(/tab=people/);
      const signIn = k.getByRole('button', { name: kt('Sign in with email') });
      await signIn.waitFor();
      await settle(k, 900);
      ok(!(await card.count()), `${lang} ${w}x${h}: no analytics question over the sign-in where you invite`);
      if (w === 390 && lang === 'en') {
        // WCW-243: one thing at a time. A tip waits while the question is open (on a small phone it lay over both answers).
        const list = await k.evaluate(() => {
          const d = JSON.parse(localStorage.getItem('wcw-data-v1')), sp = d.spaces.find((x) => x.kind !== 'personal');
          for (const [i, title] of ['Milk', 'Bread', 'Eggs'].entries()) d.shopping.push({ id: `tip-${i}`, spaceId: sp.id, title, done: false, createdAt: Date.now() + i, addedBy: 'me' });
          localStorage.setItem('wcw-data-v1', JSON.stringify(d));
          localStorage.setItem('wcw-tips', JSON.stringify({ seen: [], tried: [], lastAt: 0, off: false }));
          return `/app/space?id=${sp.id}&tab=shopping`;
        });
        await k.goto(B + list);
        await card.waitFor();
        await k.locator('[data-hold-key]').first().waitFor();
        await settle(k, 3500);
        ok(!(await k.locator('.tip-card').count()), 'no tip while the analytics question is open');
        await card.getByRole('button', { name: 'No thanks' }).click();
        // A tip waits for a touch of one's own on the screen (WCW-252); the answer to the question isn't one.
        await card.waitFor({ state: 'detached' });
        await k.getByRole('heading').first().click();
        await k.locator('.tip-card').waitFor({ timeout: 10000 });
        ok(true, 'and it comes once the question is answered and the screen is touched');
      }
      await K.close();
    }
    // WCW-242 (live check of 0.7.2): the sender opens what came back. On a phone of 320 px the question covered the
    // calendar button. In the tab the link was made in only the # changes; from a chat it is a new page.
    for (const [width, height] of [[320, 553], [390, 664]]) {
      const A = await phone(b, 'en-GB');
      await A.p.setViewportSize({ width, height });
      await A.p.goto(B + '/t');
      await A.p.locator('form.ft-form').waitFor();
      await A.p.locator('button.ft-cell').nth(6).click();
      await A.p.getByLabel('Your name').fill('Ana');
      await A.p.getByRole('button', { name: 'Get my link' }).click();
      await A.p.getByRole('button', { name: 'Send the link' }).waitFor();
      // The router writes the address once more just after the link is made (about 15 ms). An answer opened
      // before that was put back to the own link: open it at a person's pace.
      await settle(A.p);
      for (const way of ['the same tab', 'a new page']) {
        if (way === 'a new page') await A.p.goto('about:blank');
        await A.p.goto(back);
        const plan = A.p.getByRole('button', { name: 'Plan it: add to my calendar' });
        await plan.waitFor();
        await settle(A.p, 1200);
        ok(await plan.evaluate((el) => { const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); }), `the sender's result at ${width}x${height}, ${way}: nothing lies over the calendar button`);
      }
      await A.ctx.close();
    }
    // WCW-239: signing up and joining by an invite are never under the question either.
    for (const [w, h] of [[390, 664], [320, 553]]) for (const [url, what] of [['/app', 'sign-up'], ['/app/join#t=testtoken123', 'joining']]) {
      const J = await quiet(b, { ...devices['iPhone 13'], viewport: { width: w, height: h }, locale: 'cs-CZ', timezoneId: 'Europe/Prague' });
      await J.route(/posthog\.com|supabase\.co/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: 'null' }));
      const j = await J.newPage();
      await j.goto(B + url);
      await j.locator('input[type="email"]').first().waitFor();
      await settle(j, 900);
      ok(!(await j.getByTestId('analytics-consent').count()), `${url} at ${w}x${h}: no analytics question over ${what}`);
      await J.close();
    }
    await S.p.getByTestId('analytics-consent').getByRole('button', { name: csT['Yes, that’s fine'] }).click();
    ok(await sent(S, 'link_created'), 'link_created still counted after a yes');
    await S.ctx.close();
    // WCW-225: the analytics files are never downloaded before a Yes, by the page or the service worker,
    // also once the worker has cached all of the app. After the Yes the page loads them itself.
    const never = JSON.parse(/const NEVER = new Set\((\[[^\]]*\])\);/.exec(fs.readFileSync('out/sw.js', 'utf8'))?.[1] ?? '[]');
    ok(never.length >= 2, `sw.js lists the analytics files it never caches (${never.length})`);
    const W = await phone(b, 'en-GB');
    const asked = [];
    W.ctx.on('request', (r) => { const u = new URL(r.url()).pathname; if (never.includes(u)) asked.push(`${r.serviceWorker() ? 'worker' : 'page'} ${u}`); });
    await W.p.goto(B + '/');
    await W.p.getByTestId('analytics-consent').waitFor();
    await W.p.goto(B + '/app');
    ok(await appCached(W.p) === true, 'the worker has cached all of the app');
    ok(asked.length === 0, 'before a Yes, no analytics file is requested, by the page or the worker');
    await W.p.goto(B + '/'); // sign-up never asks (WCW-239), the website does
    await consent(W, (k) => k);
    ok(asked.some((a) => a.startsWith('page ')), `after the Yes the page loads them (${[...new Set(asked)].join(', ')})`);
    await W.ctx.close();
    // An uncaught error is reported with the personal parts cut out
    const E = await phone(b, 'en-GB');
    await E.p.goto(B + '/');
    await consent(E, (k) => k);
    await E.p.evaluate(() => setTimeout(() => { throw new Error('Sync failed for jana.novak@example.com on https://wecanwhen.app/t#w=2026-12-21&n=Alex call +420 777 123 456'); }, 0));
    for (let i = 0; i < 20 && !names(E.ph).includes('$exception'); i++) await E.p.waitForTimeout(500);
    const ex = E.ph.events.find((e) => e.event === '$exception');
    const exs = JSON.stringify(ex || {});
    ok(ex && /Sync failed for \[email\]/.test(exs) && !/jana|Alex|#w=|777 123/.test(exs) && !Object.keys(ex.properties).some((k) => !ALLOWED.has(k)),
      `error report scrubbed: ${ex ? JSON.stringify(ex.properties.$exception_list?.[0]?.value) : 'none'}`);
    if (ex) evidence.push({ lang: 'en', event: '$exception', properties: { $exception_list: ex.properties.$exception_list?.map((x) => ({ type: x.type, value: x.value, frames: (x.stacktrace?.frames || []).length })) } });
    await E.ctx.close();
    fs.writeFileSync(path.join(SHOTS, 'posthog-events.json'), JSON.stringify(evidence, null, 2));
    console.log(`events captured: ${evidence.length} (written to ${path.join(SHOTS, 'posthog-events.json')})`);
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
