// You and every setting, behind the button on Today (WCW-223): you among your people, one ring per
// shared space; the settings as a list where each group opens on its own; your streak; someone with
// nobody in their spaces yet. In every language at 320 px.
//   BASE_URL=http://localhost:3000 [SCREENSHOT_DIR=…] node e2e/you.cjs
const fs = require('fs');
const path = require('path');
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const LANGS = ['en', 'cs', 'pl', 'uk', 'bg'];

async function start(b, extra = {}, lang = 'en') {
  const ctx = await quiet(b, { ...devices['iPhone 13'], locale: 'en-GB', ...extra });
  ctx.setDefaultTimeout(10000);
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(B + '/app');
  await p.getByRole('button', { name: /demo data/i }).click();
  await p.waitForSelector('main .today-widget');
  if (lang !== 'en') { await p.evaluate((l) => localStorage.setItem('wcw-prefs', JSON.stringify({ ...JSON.parse(localStorage.getItem('wcw-prefs') || '{}'), language: l })), lang); await p.reload(); await p.waitForSelector('main .today-widget'); }
  return { ctx, p, errors };
}

/** Every face on its ring: inside the card, none over another or over you. */
const crowding = (p) => p.getByTestId('profile-circle').evaluate((el) => {
  const card = el.getBoundingClientRect();
  const all = [...el.querySelectorAll('.circle-seat, .circle-me')].map((e) => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 }; });
  const out = all.filter((a) => a.x - a.r < card.left || a.x + a.r > card.right || a.y - a.r < card.top).length;
  let over = 0;
  all.forEach((a, i) => all.slice(i + 1).forEach((c) => { if (Math.hypot(a.x - c.x, a.y - c.y) < a.r + c.r - 0.5) over++; }));
  return { faces: all.length, out, over };
});

(async () => {
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch();
  const { ctx, p, errors } = await start(b);

  // ---------- the way in ----------
  const gear = p.locator('main').getByRole('link', { name: 'Settings', exact: true });
  ok(await gear.count() === 1 && await p.locator('main h1').evaluate((h) => !h.closest('.astryx-hstack')?.querySelector('.astryx-avatar')), 'Today has one Settings button where the picture was');
  const g = await gear.boundingBox();
  ok(g.width >= 44 && g.height >= 44, `a full thumb target (${Math.round(g.width)} × ${Math.round(g.height)} px)`);
  await gear.tap();
  await p.waitForURL('**/app/you');
  await p.waitForFunction(() => document.title === 'Settings · WeCanWhen');
  ok(await p.getByRole('link', { name: 'Back to Today' }).isVisible(), 'it opens your profile and settings, with the way back to Today');
  ok((await p.locator('.nav [aria-current="page"]').innerText()).trim() === 'Today', 'and Today stays lit in the tab bar');

  // ---------- your circle ----------
  const circle = p.getByTestId('profile-circle');
  await p.waitForTimeout(700);
  ok(await circle.getByRole('img', { name: 'You plan with Jamie, Sam, Noor, Eli and Mira' }).count() === 1, 'your people stand around you, and a screen reader hears who');
  ok(await circle.locator('.circle-ring').count() === 2, 'one ring for each shared space');
  const c = await crowding(p);
  ok(c.faces === 6 && c.out === 0 && c.over === 0, `every face whole, none over another (${JSON.stringify(c)})`);
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/you-390.png` });
  await p.getByRole('list', { name: 'Spaces' }).getByRole('link', { name: 'Thursday crew' }).tap();
  await p.waitForURL(/\/app\/space\?id=/);
  ok(await p.getByRole('heading', { level: 1, name: 'Thursday crew' }).isVisible(), 'a ring’s name opens its space');
  await p.locator('.back-link a').filter({ visible: true }).first().tap();
  await p.waitForURL('**/app/you');
  await circle.getByRole('link', { name: 'Change your picture' }).tap();
  await p.waitForURL('**/app/settings?show=picture');
  ok(await p.getByRole('heading', { level: 1, name: 'Your picture' }).isVisible(), 'your picture leads to the pictures');
  await p.locator('.back-link a').filter({ visible: true }).first().tap();
  await p.waitForURL('**/app/you');

  // ---------- your name, in place ----------
  await p.getByRole('button', { name: 'Edit your name' }).tap();
  await p.getByRole('textbox', { name: 'Your name' }).fill('Alexandra');
  await p.getByRole('button', { name: 'Save', exact: true }).tap();
  ok(await p.getByRole('heading', { level: 1, name: 'Alexandra' }).isVisible(), 'your name changes where it stands');

  // ---------- your streak ----------
  const streak = p.getByTestId('profile-streak');
  // One logged day, which setup itself makes, is no streak yet: the same as on Today (WCW-252).
  ok(/Start a streak/.test(await streak.innerText()) && !/in a row/.test(await streak.innerText()) && /0 of 6 stamps/.test(await streak.innerText()), 'your streak and stamps are on your profile, and one day is no streak yet');
  await streak.tap();
  await p.getByTestId('log-sheet').waitFor();
  ok(await p.getByTestId('log-sheet').locator('.ls-stamps li').count() === 6, 'it opens the card with all six stamps');
  await p.getByRole('button', { name: 'Close' }).tap();
  await p.getByTestId('log-sheet').waitFor({ state: 'hidden' });

  // ---------- settings: a list, one group per screen ----------
  const list = p.locator('section[aria-labelledby="g-settings"]');
  const row = (name) => list.getByRole('listitem').filter({ has: p.getByRole('link', { name, exact: true }) });
  ok(/Automatic/.test(await row('Appearance').innerText()) && /English/.test(await row('Language').innerText()), 'a row says what it is set to');
  const parts = ['Appearance', 'Language', 'Calendar and time', 'Today and start screen', 'Features you use', 'About you'];
  for (const part of parts) {
    await list.getByRole('link', { name: part, exact: true }).tap();
    await p.waitForURL(/\/app\/settings\?show=/);
    await p.getByRole('heading', { level: 1, name: part }).waitFor();
    const others = await p.locator('main').getByRole('heading').allInnerTexts();
    ok(others.join() === part, `${part}: on a screen of its own, named once`);
    const back = p.getByRole('link', { name: 'Back to Settings' });
    ok((await back.boundingBox()).height >= 44, `${part}: the way back is a full thumb target`);
    await back.tap();
    await p.waitForURL('**/app/you');
  }
  ok(await list.getByRole('link', { name: 'Notifications' }).getAttribute('href') === '/app/notifications', 'Notifications are in the same list');
  ok(await p.locator('main a.you-pro').getAttribute('href') === '/app/pro', 'the Pro card still leads to the Pro page');

  // The usual way out of a setting you regret, only once there is something to put back.
  ok(await list.getByText('Reset all settings').count() === 0, 'nothing changed, nothing to reset');
  await list.getByRole('link', { name: 'Appearance', exact: true }).tap();
  await p.getByRole('radio', { name: 'Ocean' }).tap();
  await p.getByRole('link', { name: 'Back to Settings' }).tap();
  await p.waitForURL('**/app/you');
  await list.getByText('Reset all settings').tap();
  // Colours cross-fade (easeColours), so they change a frame or more after the tap: wait for it, don't read once.
  await p.waitForFunction(() => !document.documentElement.dataset.accent);
  ok(true, 'after a change, one row puts every setting back');

  // ---------- costs switched off ----------
  const nav = p.getByRole('navigation', { name: 'Main' });
  ok(await nav.getByRole('link', { name: 'Budget' }).count() === 1, 'the tab bar has Budget');
  await list.getByRole('link', { name: 'Features you use', exact: true }).tap();
  await p.getByRole('switch', { name: /^Costs/ }).tap();
  await p.waitForTimeout(300);
  ok(await nav.getByRole('link', { name: 'Budget' }).count() === 0 && await nav.locator('.tab').count() === 3, 'with Costs switched off its tab goes too');
  await p.goto(B + '/app/settings?show=home');
  await p.getByRole('combobox', { name: /Open the app on/ }).tap();
  await p.getByRole('option', { name: 'Spaces' }).waitFor();
  ok(await p.getByRole('option', { name: 'Spaces' }).count() === 1 && await p.getByRole('option', { name: 'Budget' }).count() === 0, 'nor can the app open on it');
  await p.keyboard.press('Escape');
  await p.goto(B + '/app');
  await p.waitForSelector('main .today-widget');
  ok(await p.locator('.today-widget[data-widget="budget"], .today-widget[data-widget="balances"]').count() === 0, 'and Today shows no money cards');
  ok(!errors.length, 'no page errors ' + errors.join(' | '));
  await ctx.close();

  // ---------- 320 px, every language ----------
  await Promise.all(LANGS.map(async (lang) => {
    const { ctx: lc, p: l, errors: le } = await start(b, { viewport: { width: 320, height: 640 } }, lang);
    await l.goto(B + '/app/you');
    await l.getByTestId('profile-circle').waitFor();
    await l.waitForTimeout(700);
    const at = await crowding(l);
    ok(at.out === 0 && at.over === 0, `${lang} 320 px: every face whole, none over another (${JSON.stringify(at)})`);
    const fit = await l.evaluate(() => {
      const wide = document.documentElement.scrollWidth - innerWidth;
      const cut = [...document.querySelectorAll('main .profile-body .astryx-text, main .you-name, main .circle-space, section[aria-labelledby="g-settings"] .astryx-text')].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map((e) => e.textContent);
      return { wide, cut };
    });
    ok(fit.wide <= 0 && !fit.cut.length, `${lang} 320 px: nothing cut off or wider than the phone (${fit.cut.join(' | ')})`);
    if (SHOTS) await l.screenshot({ path: `${SHOTS}/you-320-${lang}.png`, fullPage: true });
    ok(!le.length, `${lang}: no page errors ${le.join(' | ')}`);
    await lc.close();
  }));

  // ---------- nobody has joined you yet ----------
  {
    const a = await (await quiet(b, { ...devices['iPhone 13'], locale: 'en-GB' })).newPage();
    await a.goto(B + '/app');
    await a.getByLabel('What should we call you?').fill('Sam');
    await a.getByRole('button', { name: 'Continue' }).click();
    await a.getByRole('button', { name: /^Skip, I/ }).click();
    await a.getByRole('radio', { name: 'Just me' }).check({ force: true });
    await a.getByRole('button', { name: 'Start planning' }).click();
    await a.waitForSelector('.nav');
    await a.goto(B + '/app/you');
    const invite = a.getByTestId('profile-circle').getByRole('link', { name: 'Invite someone to a space' });
    await invite.waitFor();
    ok(await invite.isVisible() && await invite.evaluate((e) => e.offsetWidth) >= 44, // its own size: it grows in
      'alone, the seat beside you invites someone');
    ok(/Start a streak/.test(await a.getByTestId('profile-streak').innerText()), 'and the streak waits for its first day');
    if (SHOTS) await a.screenshot({ path: `${SHOTS}/you-alone.png` });
    await a.context().close();
  }

  await b.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
