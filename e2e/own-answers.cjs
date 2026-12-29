// Everybody answers for themselves (WCW-256). With accounts on: a name nobody has joined as can't be answered for.
// The plan says so and has the way to invite them; the plan's card asks the question, is seen before it is sent, and
// arrives as a picture named after the plan. 390 px in light and dark, 320 px in five languages.
//   BASE_URL=http://localhost:3000 node e2e/own-answers.cjs     (a build with accounts, see scripts/e2e-cloud.mjs)
const { chromium, devices } = require('playwright');
const { quiet, WIDEST } = require('./quiet-guide.cjs');
const fs = require('node:fs');
const path = require('node:path');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const DICT = Object.fromEntries(['cs', 'pl', 'uk', 'bg'].map((l) => [l, JSON.parse(fs.readFileSync(path.join(__dirname, `../src/lib/i18n/messages/${l}.json`), 'utf8'))]));
const say = (lang, key, vars = {}) => Object.entries(vars).reduce((t, [k, v]) => t.replace(`{${k}}`, v), DICT[lang]?.[key] ?? key);
const pad = (n) => String(n).padStart(2, '0');
const soon = new Date(); soon.setDate(soon.getDate() + 3); soon.setHours(19, 0, 0, 0);
const day = `/app/calendar?date=${soon.getFullYear()}-${pad(soon.getMonth() + 1)}-${pad(soon.getDate())}`;
const NOOR = '00000000-0000-4000-8000-0000000000a1';
const people = { name: [{ id: 'robin', name: 'Robin' }], joined: [{ id: NOOR, name: 'Noor', account: true }], both: [{ id: NOOR, name: 'Noor', account: true }, { id: 'robin', name: 'Robin' }, { id: 'gone', name: 'Former member' }] };
const state = (who, rsvp = {}, title = 'Dinner') => ({
  v: 1, profile: { name: 'Alex', onboarded: true, currency: 'EUR' }, activeSpaceId: null,
  spaces: [{ id: 'c', name: 'Couple', kind: 'couple', owner: 'me', createdAt: 2, members: [{ id: 'me', name: 'Alex' }, ...people[who]] }],
  events: [{ id: 'e', spaceId: 'c', title, start: soon.getTime(), end: soon.getTime() + 7_200_000, allDay: false, rsvp }],
  tasks: [], shopping: [], notes: [], polls: [], expenses: [], settlements: [], availability: [],
});

(async () => {
  const b = await chromium.launch(WIDEST);
  const errors = [];
  const phone = async (opts = {}) => {
    const ctx = await quiet(b, { ...devices['iPhone 13'], locale: 'en-GB', timezoneId: 'Europe/Prague', ...opts });
    // No project behind this build: what it asks for is answered with nothing.
    await ctx.route('https://e2e-test.supabase.co/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
    const p = await ctx.newPage();
    p.setDefaultTimeout(12000);
    p.on('pageerror', (e) => errors.push(e.message));
    await p.addInitScript(() => {
      window.__shared = [];
      navigator.canShare = () => true;
      navigator.share = async (d) => { window.__shared.push({ text: d.text, name: d.files?.[0]?.name, type: d.files?.[0]?.type, size: d.files?.[0]?.size }); };
    });
    return p;
  };
  const open = async (p, s, lang = 'en') => {
    await p.goto(B + '/privacy');
    await p.evaluate(([s, lang]) => { localStorage.setItem('wcw-data-v1', JSON.stringify(s)); localStorage.setItem('wcw-prefs', JSON.stringify({ language: lang })); }, [s, lang]);
    await p.goto(B + day);
    await p.getByText(s.events[0].title).first().click();
    await p.getByTestId('my-answer').waitFor();
  };
  const stored = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')).events[0].rsvp ?? {});
  const answers = (p) => p.getByRole('button', { name: /: (Going|Maybe|Can’t)$/ });
  const row = (p, name) => p.getByRole('list', { name: 'Who’s in' }).getByRole('listitem').filter({ hasText: name });
  const shot = async (p, name) => { if (SHOTS) { await p.waitForTimeout(900); await p.screenshot({ path: path.join(SHOTS, `own-answers-${name}.png`) }); } };

  // ---------- a name nobody has joined as ----------
  let p = await phone();
  // An earlier version let me say Going for Robin. On a phone without an account that stayed as Robin's word.
  await open(p, state('name', { robin: 'going' }));
  ok(await answers(p).count() === 3 && await p.getByTestId('my-answer').getByText('Are you coming?').isVisible(), 'the plan asks me, and only me');
  ok(await row(p, 'Robin').getByText('Not joined yet').isVisible(), 'Robin hasn’t joined yet, and the plan says so');
  ok(await p.getByText('Only you see this so far. Robin can answer once they join.').isVisible() && !(await p.getByRole('status').filter({ hasText: /going/ }).count()), 'and that Robin can answer after joining; there is nothing to count yet');
  await p.getByRole('button', { name: 'Alex: Going' }).click();
  await p.waitForFunction(() => JSON.parse(localStorage.getItem('wcw-data-v1')).events[0].rsvp?.me === 'going');
  ok(JSON.stringify(await stored(p)) === '{"me":"going"}', 'my answer is mine alone');
  await shot(p, 'name');
  await row(p, 'Robin').getByRole('link', { name: 'Invite Robin' }).or(row(p, 'Robin').getByRole('button', { name: 'Invite Robin' })).click();
  await p.waitForURL(/\/app\/space\?id=c&tab=people/);
  ok(true, 'Invite leads to the people of the space, where the link is made');

  // ---------- somebody who has joined ----------
  await open(p, state('both', { me: 'going', [NOOR]: 'maybe' }));
  ok(await row(p, 'Noor').getByText('Maybe').isVisible() && !(await row(p, 'Noor').getByRole('button').count()) && await answers(p).count() === 3, 'Noor has joined: that answer is there to read, not to tap');
  ok(await p.getByText(/^1 going · 1 maybe · 0 can’t$/).count() === 1 && !(await p.getByText(/not answered/).count()), 'whoever can’t answer yet isn’t counted as “not answered”');
  ok(!(await p.getByText(/Only you see this so far/).count()), 'and the plan is on Noor’s phone too, so nothing says only I see it');

  ok(await p.getByRole('list', { name: 'Who’s in' }).getByRole('listitem').count() === 2, 'somebody who has deleted their account isn’t waited for');

  // ---------- the card ----------
  await p.getByRole('button', { name: 'Share the plan' }).click();
  const card = p.getByRole('img', { name: /^Card: Dinner, / });
  await card.waitFor();
  const size = await card.evaluate((el) => [el.naturalWidth, el.naturalHeight]);
  ok(size[0] === 1080 && size[1] >= 1080 && size[1] <= 1350, `the card shows before it is sent (${size.join('×')})`);
  await shot(p, 'card');
  const sheet = p.getByRole('dialog').filter({ has: p.getByRole('heading', { name: 'Share the plan' }) });
  await sheet.getByRole('button', { name: 'Share', exact: true }).click();
  await p.waitForFunction(() => window.__shared.length > 0);
  const [sent] = await p.evaluate(() => window.__shared);
  ok(sent.type === 'image/png' && sent.size > 20000 && /^Dinner, .+\.png$/.test(sent.name), `it goes as a picture, and its name says what it is (${sent.name})`);
  ok(/^Dinner, .+\. Are you coming\? wecanwhen\.app\/\?s=plan$/.test(sent.text), `the line with it asks (${sent.text})`);
  await sheet.waitFor({ state: 'hidden' });
  ok(await p.getByTestId('my-answer').isVisible(), 'sent: back on the plan');
  await open(p, state('joined', { me: 'going', [NOOR]: 'going' }));
  await p.getByRole('button', { name: 'Share the plan' }).click();
  await card.waitFor();
  await sheet.getByRole('button', { name: 'Share', exact: true }).click();
  await p.waitForFunction(() => window.__shared.length > 0);
  const [settled] = await p.evaluate(() => window.__shared);
  ok(/^It’s a plan: Dinner, /.test(settled.text), `everybody has answered: it no longer asks (${settled.text})`);
  await p.context().close();

  // ---------- dark, and small phones in five languages ----------
  p = await phone({ colorScheme: 'dark' });
  await open(p, state('both', { me: 'going' }));
  await shot(p, 'dark');
  await p.context().close();
  const bad = [];
  p = await phone({ viewport: { width: 320, height: 640 } });
  for (const lang of ['en', 'cs', 'pl', 'uk', 'bg']) {
    await open(p, state('both', { [NOOR]: 'maybe' }, 'Board games at home with everybody'), lang);
    await p.waitForTimeout(400);
    const cut = (scope) => p.evaluate((sel) => {
      const root = document.querySelector(sel).closest('dialog, [role=dialog]');
      const out = document.documentElement.scrollWidth > innerWidth ? ['the page'] : [];
      for (const el of root.querySelectorAll('button, a, .astryx-badge, .whosin-row *')) if (el.getClientRects().length && (el.getBoundingClientRect().right > innerWidth || (el.clientWidth > 1 && el.scrollWidth > el.clientWidth + 1))) out.push(el.textContent);
      return out;
    }, scope);
    const plan = await cut('[data-testid=my-answer]');
    if (SHOTS) await shot(p, `${lang}-320`);
    await p.getByRole('button', { name: say(lang, 'Share the plan') }).click();
    await p.locator('.poll-card-preview img').waitFor();
    const card = await cut('.poll-card-preview');
    if (plan.length || card.length) bad.push(`${lang}: ${JSON.stringify({ plan, card })}`);
    if (SHOTS) await shot(p, `card-${lang}-320`);
  }
  ok(!bad.length, `320 px in five languages: nothing cut ${bad.join(' | ')}`);
  ok(errors.length === 0, `no page errors (${errors.join('; ')})`);
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
