// WCW-249: the smaller points of the mobile audit of 26 December 2026, at the sizes they were met.
//   1. Paint your days: every shift is in view as you come in, Night and Off too, and its words are whole.
//   2. /t: the name comes before the optional ideas, the rota opens clear of the button at the bottom, the column
//      heads stay in view down two weeks, no two boxes have the same name, the quick answers say which days they mark,
//      and the note under a link says everything it shows.
//   3. A kept week: the plan starts with what they picked, and a time reads the same in the form and around it.
//   4. Calendar: the week over New Year stands whole in its heading; a day somebody is busy isn't "a free day".
//   5. Today: "Plan it" never lies on the hours it would plan, and the calendar card's button says all of its words.
//   All of it in five languages at 320 px, and in English at 390.
//   BASE_URL=http://localhost:3000 node e2e/small-phone.cjs   (ONLY=paint,link,kept,calendar,today  LANGS=en,cs,…)
const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');
const { quiet, WIDEST } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR;
const DICT = { en: {} };
for (const l of ['cs', 'pl', 'uk', 'bg']) DICT[l] = JSON.parse(fs.readFileSync(path.join(__dirname, `../src/lib/i18n/messages/${l}.json`), 'utf8'));
let n = 0;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); n++; console.log('✓', m); };
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const REGION = { en: 'en-US', cs: 'cs-CZ', pl: 'pl-PL', uk: 'uk-UA', bg: 'bg-BG' };

// Saturday 26 December 2026, ten in the morning in Prague. The week after goes over New Year.
const WHEN = new Date('2026-12-26T10:00:00+01:00');
let demo = '';
async function phone(b, { lang = 'en', width = 390, height = 780, empty = false } = {}) {
  const ctx = await quiet(b, { ...devices['iPhone 13'], viewport: { width, height }, locale: REGION[lang], timezoneId: 'Europe/Prague' });
  await ctx.route(/supabase\.co|posthog\.com|stripe\.com/, (r) => r.abort());
  await ctx.addInitScript(([lang, demo]) => {
    if (!localStorage.getItem('wcw-prefs')) localStorage.setItem('wcw-prefs', JSON.stringify({ language: lang }));
    if (demo && !localStorage.getItem('wcw-data-v1')) localStorage.setItem('wcw-data-v1', demo);
  }, [lang, empty ? '' : demo]);
  const p = await ctx.newPage();
  p.setDefaultTimeout(15000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.clock.setFixedTime(WHEN);
  const t = (k, v = {}) => Object.entries(v).reduce((s, [x, y]) => s.replace(`{${x}}`, y), DICT[lang][k] ?? k);
  return { ctx, p, errors, t, at: `${lang} ${width}` };
}
const shot = async (P, name) => { if (SHOTS) { await P.p.waitForTimeout(400); await P.p.screenshot({ path: `${SHOTS}/small-${name}-${P.at.replace(' ', '-')}.png` }); } };
const fits = (P) => P.p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const quietEnd = (P) => { ok(!P.errors.length, `${P.at}: no page errors (${P.errors.join('; ')})`); return P.ctx.close(); };
// Words that don't fit their own box, by what they say.
const cut = (loc) => loc.evaluateAll((all) => all.filter((e) => !e.closest('[aria-hidden="true"]') && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
// What starts inside this but ends outside of it.
const out = (loc, inner) => loc.evaluateAll((all, inner) => all.flatMap((box) => {
  const r = box.getBoundingClientRect();
  return [...box.querySelectorAll(inner)].filter((e) => { const q = e.getBoundingClientRect(); return !e.closest('[aria-hidden="true"]') && q.width && (q.left < r.left - 0.5 || q.right > r.right + 0.5 || q.top < r.top - 0.5 || q.bottom > r.bottom + 0.5); }).map((e) => e.textContent);
}), inner);

async function paint(b, o) {
  const P = await phone(b, o);
  await P.p.goto(B + '/app/paint');
  const pots = P.p.locator('.paint-pot');
  await pots.first().waitFor();
  await P.p.waitForTimeout(500);
  const [seen, all] = await pots.evaluateAll((els) => [els.filter((e) => { const r = e.getBoundingClientRect(); const dock = e.closest('.paint-dock').getBoundingClientRect(); return r.left >= dock.left && r.right <= dock.right && r.top >= 0 && r.bottom <= innerHeight; }).length, els.length]);
  ok(all === 4 && seen === 4, `${P.at}: all four shifts are in view as you come in (${seen} of ${all})`);
  const words = [...await cut(P.p.locator('.paint-pot-text strong')), ...await out(P.p.locator('.paint-pot > button'), '.paint-pot-text > *')];
  ok(!words.length, `${P.at}: name and hours stand whole (${words.join(', ')})`);
  const rows = await P.p.locator('.paint-actions > button').evaluateAll((els) => new Set(els.map((e) => Math.round(e.getBoundingClientRect().top))).size);
  ok(rows === 1, `${P.at}: Eraser to Undo take one row (${rows})`);
  ok(await fits(P), `${P.at}: nothing is wider than the phone`);
  await shot(P, 'paint');
  if (/^en 3[26]0$/.test(P.at)) {
    // The longest hours there are, on a 12-hour clock: they stay inside their buttons (WCW-251).
    await P.p.evaluate(() => localStorage.setItem('wcw-stamps', JSON.stringify([['early', '06:15', '14:45'], ['late', '10:30', '22:45'], ['night', '22:15', '06:30'], ['off', '08:00', '22:00'], ['gym', '18:15', '19:45']].map(([id, from, to]) => ({ id, name: id, status: 'busy', from, to, hue: 'blue' })))));
    await P.p.reload();
    await pots.nth(4).waitFor();
    const words = [...await cut(P.p.locator('.paint-pot-text strong')), ...await out(P.p.locator('.paint-pot > button'), '.paint-pot-text > *')];
    ok(!words.length, `${P.at}: five buttons with long hours stand whole (${words.join(', ')})`);
    ok(await fits(P), `${P.at}: and the page doesn't move sideways`);
    const third = await P.p.locator('.paint-tools').evaluate((row) => { const r = row.children[4].getBoundingClientRect(), q = row.getBoundingClientRect(); return q.right - r.left; });
    ok(third > 12 || P.at === 'en 320', `${P.at}: and the third column shows there is more (${Math.round(third)} px)`);
    await shot(P, 'paint5');
  }
  if (/ 390$/.test(P.at)) {
    const names = [...new Set(await P.p.locator('.paint-pot-text strong').allTextContents())];
    // Four side by side with quarter hours, on a 12-hour clock in English: the hours go on two lines, none is cut (WCW-253).
    await P.p.evaluate((names) => localStorage.setItem('wcw-stamps', JSON.stringify([['early', '06:45', '14:45', 'yellow'], ['late', '10:15', '22:45', 'orange'], ['night', '22:15', '06:45', 'blue'], ['off', '08:00', '22:00', 'green']].map(([id, from, to, hue], i) => ({ id, name: names[i], status: 'busy', from, to, hue })))), names);
    await P.p.reload();
    await pots.nth(3).waitFor();
    await P.p.waitForTimeout(400);
    const long = [...await cut(P.p.locator('.paint-pot-text strong, .paint-pot-text span')), ...await out(P.p.locator('.paint-pot > button'), '.paint-pot-text > *')];
    ok(!long.length, `${P.at}: four buttons with quarter hours stand whole (${long.join(', ')})`);
    await shot(P, 'paint4');
    // A fifth button doesn't push the others off: it peeks in from the side.
    await P.p.evaluate((names) => localStorage.setItem('wcw-stamps', JSON.stringify([['early', '06:00', '14:00', 'yellow'], ['late', '14:00', '22:00', 'orange'], ['night', '22:00', '06:00', 'blue'], ['off', '08:00', '22:00', 'green'], ['gym', '17:00', '18:00', 'pink']].map(([id, from, to, hue], i) => ({ id, name: names[i] ?? 'Gym', status: 'busy', from, to, hue })))), names);
    await P.p.reload();
    await pots.nth(4).waitFor();
    const words = [...await cut(P.p.locator('.paint-pot-text strong')), ...await out(P.p.locator('.paint-pot > button'), '.paint-pot-text > *')];
    ok(!words.length, `${P.at}: with five buttons name and hours stand whole too (${words.join(', ')})`);
    await shot(P, 'paint5');
    const x = await pots.evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.right]; }));
    const right = await P.p.locator('.paint-tools').evaluate((e) => e.getBoundingClientRect().right);
    ok(x[3][1] <= right && x[4][0] < right - 12 && x[4][1] > right, `with five, four are whole and the fifth shows there is more (${JSON.stringify(x.map(([l, r]) => [Math.round(l), Math.round(r)]))} in ${Math.round(right)})`);
  }
  return quietEnd(P);
}

async function link(b, o) {
  o = { ...o, empty: true };
  const P = await phone(b, o);
  const { p, t } = P;
  await p.goto(B + '/t');
  await p.locator('form.ft-form').waitFor();
  const top = (sel) => p.locator(sel).first().evaluate((e) => e.getBoundingClientRect().top + scrollY);
  ok(await top('.ft-field input') < await top('.ft-ideas'), `${P.at}: the name comes before the optional ideas`);

  await p.getByTestId('rota-open').click();
  await p.waitForTimeout(700);
  const [rota, bar] = await p.evaluate(() => ['.ft-rota', '.ft-bar'].map((s) => document.querySelector(s).getBoundingClientRect().toJSON()));
  ok(rota.bottom <= bar.top, `${P.at}: the rota opens clear of the button at the bottom (${Math.round(rota.bottom)} over ${Math.round(bar.top)})`);
  await p.getByTestId('rota-open').click();

  await p.getByRole('radio', { name: t('2 weeks'), exact: true }).click();
  const names = await p.locator('button.ft-cell').evaluateAll((all) => all.map((e) => e.getAttribute('aria-label')));
  ok(names.length === 56 && new Set(names).size === 56, `${P.at}: 56 boxes, 56 names, such as “${names[6]}”`);
  await p.locator('button.ft-cell').last().scrollIntoViewIfNeeded();
  await p.locator('button.ft-cell').nth(50).evaluate((e) => window.scrollTo(0, e.getBoundingClientRect().top + scrollY - 300));
  await p.waitForTimeout(200);
  const heads = await p.locator('.ft-colhead').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('.ft-colhead') === e; }));
  ok(heads.every(Boolean), `${P.at}: the names of the columns stay over the second week`);
  await shot(P, 'heads');
  const wide = await cut(p.locator('.ft-colhead'));
  ok(!wide.length, `${P.at}: and their hours fit (${wide.join(', ')})`);
  await p.getByRole('radio', { name: t('1 week'), exact: true }).click();

  for (const i of [6, 10, 14]) await p.locator('button.ft-cell').nth(i).click();
  // What to do next stands on a ground of its own: the ideas run under the bar at 320 px (WCW-251).
  await p.getByRole('button', { name: t('Get my link') }).click();
  const said = p.locator('.ft-bar .error');
  await said.waitFor();
  const [ink, ground] = await said.evaluate((e) => { const c = getComputedStyle(e); return [c.color, c.backgroundColor]; });
  ok(/^rgb\(/.test(ground) && ink !== ground, `${P.at}: “${await said.innerText()}” can be read over the ideas (${ink} on ${ground})`);
  await shot(P, 'name');
  await p.getByLabel(t('Your name')).fill('Ana');
  await p.getByRole('button', { name: t('Dinner'), exact: true }).click();
  await p.getByRole('button', { name: t('Get my link') }).click();
  await p.getByRole('textbox', { name: t('Link'), exact: true }).waitFor();
  ok(await p.getByText(t('Anyone with this link can see the names, free times, ideas and votes in it, nothing else.')).isVisible(), `${P.at}: the note names all that a link shows`);
  const url = await p.getByRole('textbox', { name: t('Link'), exact: true }).inputValue();
  await quietEnd(P);

  const G = await phone(b, o);
  await G.p.goto(url);
  const chips = G.p.locator('.ft-answer-chip');
  await chips.first().waitFor();
  const days = await G.p.locator('.ft-answer-chip small').allInnerTexts();
  ok(days.length === 5 && days.every((d) => /\d/.test(d)) && days[1] !== days[0], `${G.at}: every quick answer says its days (${days.slice(0, 2).join(' | ')})`);
  ok(!(await out(chips, 'span, small')).length && await fits(G), `${G.at}: in its own box`);
  await shot(G, 'answer');
  await chips.first().click();
  if (G.at === 'en 390') await kept(G);
  return quietEnd(G);
}

// The answer to that link, kept: Dinner on an evening both have.
async function kept(G) {
  const { p } = G;
  await p.getByRole('button', { name: 'Dinner', exact: true }).click();
  await p.getByLabel('Your name').fill('Sam');
  await p.getByRole('button', { name: 'Show our overlap' }).click();
  await p.getByRole('button', { name: /^Keep / }).click();
  await p.waitForURL(/find-time/);
  const plan = p.getByRole('button', { name: 'Plan', exact: true }).first();
  await plan.click();
  const what = p.getByRole('textbox', { name: 'What’s the plan?' });
  await what.waitFor();
  ok(await what.inputValue() === 'Dinner', 'a kept week: the plan starts as Dinner, the thing they picked');
  const sheet = p.getByRole('dialog').filter({ has: what });
  const said = await sheet.innerText();
  await shot(G, 'plan');
  ok(/From\s+6:00\s?PM/.test(said) && !/18:00/.test(said), `and six in the evening is 6 PM in the fields too, not 18:00 (${said.replace(/\s+/g, ' ')})`);
  await sheet.getByRole('button', { name: 'Add to calendar' }).click();
  await p.getByText('“Dinner” is in the calendar').first().waitFor();
  await p.waitForTimeout(400);
  await p.getByRole('button', { name: 'Plan', exact: true }).first().click();
  await what.waitFor();
  ok(await what.inputValue() === '', 'the next plan is a new one');
}

/** Today's first card, with an evening both have free: the longest words and hours beside its button (WCW-253). */
async function today(b, o) {
  const P = await phone(b, o);
  const { p, t } = P;
  await p.goto(B + '/app');
  await p.waitForSelector('main .today-widget');
  await p.evaluate(() => localStorage.setItem('wcw-import-hint', '1')); // said in setup: "I use a calendar app"
  for (const day of ['26', '27', '30']) {
    await p.evaluate((day) => {
      const s = JSON.parse(localStorage.getItem('wcw-data-v1'));
      const home = s.spaces.find((x) => x.kind === 'household');
      s.spaces = [home];
      s.activeSpaceId = home.id;
      for (const k of ['tasks', 'polls', 'events']) s[k] = [];
      home.members = home.members.slice(0, 2);
      const at = (h, m = '00') => new Date(`2026-12-${day}T${h}:${m}:00+01:00`).getTime();
      s.availability = home.members.map((m, i) => ({ id: `a${i}`, spaceId: home.id, memberId: m.id, status: 'free', start: at('18', '15'), end: at('22', '45') }));
      localStorage.setItem('wcw-data-v1', JSON.stringify(s));
    }, day);
    await p.reload();
    const card = p.getByTestId('countdown');
    const go = card.getByRole('button', { name: t('Plan it'), exact: true });
    await go.waitFor();
    const [over, inside] = await go.evaluate((el) => {
      const r = el.getBoundingClientRect(), box = el.closest('[data-testid="countdown"]').getBoundingClientRect();
      const words = [...el.closest('[data-testid="countdown"]').querySelectorAll('.next-when *')].filter((e) => !e.children.length).map((e) => { const g = document.createRange(); g.selectNodeContents(e); return g.getBoundingClientRect(); });
      return [words.some((q) => q.left < r.right - 0.5 && q.right > r.left + 0.5 && q.top < r.bottom - 0.5 && q.bottom > r.top + 0.5), words.every((q) => q.left >= box.left && q.right <= box.right) && r.left >= box.left && r.right <= box.right];
    });
    ok(!over && inside, `${P.at}: ${day} December: “${t('Plan it')}” stands clear of the day and its hours (${(await card.locator('.next-when').innerText()).replace(/\s+/g, ' ')})`);
    if (day === '27') await shot(P, 'today');
  }
  const bring = p.getByRole('link', { name: t('Bring in my calendar'), exact: true });
  await bring.waitFor();
  ok(!(await cut(bring.locator('span, div'))).length && !(await cut(bring)).length, `${P.at}: “${t('Bring in my calendar')}” stands whole`);
  ok(await fits(P), `${P.at}: nothing is wider than the phone`);
  await bring.scrollIntoViewIfNeeded();
  await shot(P, 'bring');
  return quietEnd(P);
}

async function calendar(b, o) {
  const P = await phone(b, o);
  const { p, t } = P;
  await p.goto(B + '/app/calendar?date=2026-12-30');
  const title = p.locator('.days-title');
  await title.waitFor();
  await p.waitForTimeout(500);
  const text = (await title.innerText()).trim();
  ok(!/202\d/.test(text) && /2[78]/.test(text) && /[23]/.test(text.slice(-7)), `${P.at}: the week over New Year is “${text.replace(/\s+/g, ' ')}”`);
  ok(!(await cut(p.locator('.days-title, .days-title *'))).length, `${P.at}: and stands whole in its heading`);
  // A day with nothing planned: free as long as nobody is busy, "No plans yet" once somebody is.
  await p.goto(B + '/app/calendar?date=2027-02-10');
  const free = p.getByText(t('A free day'), { exact: true });
  await free.waitFor();
  await p.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('wcw-data-v1'));
    const at = (h) => new Date(`2027-02-10T${h}:00:00+01:00`).getTime();
    // As Paint your days keeps it: once in each of your spaces, and all of them in view.
    s.activeSpaceId = null;
    s.spaces.forEach((x, i) => s.availability.push({ id: `busy-${i}`, spaceId: x.id, memberId: 'me', status: 'busy', start: at('09'), end: at('13') }));
    localStorage.setItem('wcw-data-v1', JSON.stringify(s));
  });
  await p.reload();
  await p.getByText(t('No plans yet'), { exact: true }).waitFor();
  ok(!await free.count() && await p.getByText(t('Nothing booked. Busy times are below.'), { exact: true }).isVisible(), `${P.at}: a day somebody is busy isn’t called a free day`);
  const busy = await p.getByText(t('Busy'), { exact: true }).count();
  ok(busy === 1, `${P.at}: the same hours in every space are one line (${busy})`);
  ok(await fits(P), `${P.at}: nothing is wider than the phone`);
  await shot(P, 'busy');
  return quietEnd(P);
}

(async () => {
  const b = await chromium.launch(WIDEST);
  const only = (process.env.ONLY || 'paint,link,calendar,today').split(',');
  const langs = (process.env.LANGS || 'en,cs,pl,uk,bg').split(',');
  // The demo is made once, by the button a new person sees, and carried to the other phones.
  const first = await phone(b);
  await first.p.goto(B + '/app');
  await first.p.getByRole('button', { name: /demo data/i }).click();
  await first.p.waitForSelector('main .today-widget');
  demo = await first.p.evaluate(() => localStorage.getItem('wcw-data-v1'));
  await first.ctx.close();
  const sizes = [...langs.map((lang) => ({ lang, width: 320, height: 568 })), ...(langs.includes('en') ? [{ lang: 'en' }] : []), ...langs.filter((l) => l !== 'en').map((lang) => ({ lang, width: 390 }))];
  for (const o of sizes) {
    if (only.includes('paint')) await paint(b, o);
    if (only.includes('paint') && o.lang === 'en' && !o.width) await paint(b, { ...o, width: 360 });
    if (only.includes('link') && (o.width === 320 || o.lang === 'en')) await link(b, o);
    if (only.includes('today')) await today(b, o);
    if (only.includes('today') && o.width === 390) await today(b, { ...o, width: 360 });
    if (only.includes('calendar') && (o.width === 320 || o.lang === 'en')) await calendar(b, o);
  }
  await b.close();
  console.log(`\nAll ${n} checks passed.`);
})().catch((e) => { console.error(e); process.exit(1); });
