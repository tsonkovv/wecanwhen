// A split bill shares as a mini receipt (WCW-228): from the message right after it is added, from the cost's
// menu, from the slip of paper on its form, and as one receipt for what evens a whole space out. The words and
// sums on it are in src/lib/billText.test.ts and src/lib/domain/bill.test.ts.
//   BASE_URL=http://localhost:3000 node e2e/receipt.cjs
const { chromium, devices } = require('playwright');
const { quiet, WIDEST } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR;
const ONLY = process.env.ONLY?.split(','); // ONLY=slip,space while working on one part
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

/** The sample planner, with a few costs of its own in Home (with Jamie) and in the group. `change` runs on the saved data. */
async function open(b, { lang, change, ...opts } = {}) {
  const ctx = await quiet(b, { ...devices['iPhone 13'], locale: 'en-GB', ...opts });
  ctx.setDefaultTimeout(10000);
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  // Record what goes to the share sheet instead of opening one.
  await p.addInitScript(() => {
    window.__shared = [];
    navigator.canShare = () => true;
    navigator.share = async (d) => { window.__shared.push({ text: d.text, name: d.files?.[0]?.name, type: d.files?.[0]?.type, size: d.files?.[0]?.size }); };
  });
  await p.goto(B + '/app');
  await p.getByRole('button', { name: /demo data/i }).click();
  await p.waitForSelector('main .today-widget');
  const at = await p.evaluate(([l, src]) => {
    if (l) localStorage.setItem('wcw-prefs', JSON.stringify({ ...JSON.parse(localStorage.getItem('wcw-prefs') || '{}'), language: l }));
    const d = JSON.parse(localStorage.getItem('wcw-data-v1'));
    const home = d.spaces.find((x) => x.name === 'Home'), group = d.spaces.find((x) => x.members.length > 3);
    const split = (total, ids) => ids.map((memberId, i) => ({ memberId, amountMinor: Math.floor(total / ids.length) + (i < total % ids.length ? 1 : 0) }));
    const cost = (id, sp, title, paidBy, totalMinor, ids, more = {}) => d.expenses.unshift({ id, spaceId: sp.id, title, paidBy, currency: 'EUR', totalMinor, date: '2026-12-01', shares: split(totalMinor, ids), ...more });
    const jamie = home.members.find((m) => m.id !== 'me').id, all = group.members.map((m) => m.id);
    d.expenses = [];
    d.settlements = [];
    cost('own', home, 'New shoes', 'me', 8000, ['me']);
    cost('treat', home, 'Cinema', 'me', 2400, ['me'], { treat: true });
    cost('shop', home, 'Weekly shop', jamie, 4650, ['me', jamie]);
    cost('pizza', group, 'Pizza night', all[1], 6000, all);
    cost('hockey', group, 'Tickets for the ice hockey game on Saturday evening', 'me', 9100, all.slice(0, 3));
    if (src) new Function('d', 'home', 'group', 'cost', src)(d, home, group, cost);
    localStorage.setItem('wcw-data-v1', JSON.stringify(d));
    return { home: home.id, group: group.id, names: group.members.map((m) => (m.id === 'me' ? d.profile.name : m.name)) };
  }, [lang, change]);
  return { ctx, p, errors, ...at };
}
const costsOf = async (p, id) => { await p.goto(`${B}/app/space?id=${id}&tab=money`); await p.locator('main [data-hold-key]').first().waitFor(); };
const done = async ({ ctx, errors }, tag) => { ok(!errors.length, `${tag}: no page errors ${errors.join(' | ')}`); await ctx.close(); };
const sheetOf = (p) => p.getByRole('dialog').filter({ has: p.locator('.poll-card-preview') }).last();
/** The picture as it stands, once it has been drawn. */
const picture = async (p) => {
  const img = sheetOf(p).locator('.poll-card-preview img');
  await img.waitFor();
  return { alt: await img.getAttribute('alt'), src: await img.getAttribute('src'), size: await img.evaluate((el) => el.decode().then(() => [el.naturalWidth, el.naturalHeight])), corner: await img.evaluate((el) => { const c = document.createElement('canvas'); c.width = c.height = 4; const x = c.getContext('2d'); x.drawImage(el, 0, 0, 4, 4); return [...x.getImageData(0, 0, 1, 1).data.slice(0, 3)].reduce((n, v) => n + v, 0); }) };
};
const redrawn = async (p, before) => { await p.waitForFunction((s) => document.querySelector('.poll-card-preview img')?.getAttribute('src') !== s, before.src); return picture(p); };
/** Gone, not only going: until then it still takes every key and tap. */
const sheetGone = (p) => p.waitForFunction(() => !document.querySelector('dialog[open] .poll-card-preview'));
const closeSheet = async (p) => { await sheetOf(p).getByRole('button', { name: 'Close' }).tap(); await sheetGone(p); };
const rowMenu = async (p, title) => { await p.getByRole('button', { name: `More for ${title}` }).tap(); await p.getByRole('menu').last().waitFor(); };
const items = (p) => p.getByRole('menu').last().getByRole('menuitem').allInnerTexts().then((xs) => xs.map((x) => x.trim()));

// ---------- right after adding ----------
async function adding(b) {
  const o = await open(b), { p } = o;
  await costsOf(p, o.home);
  await p.getByRole('button', { name: 'Add a cost' }).first().tap();
  const form = p.getByRole('dialog').last();
  await form.getByRole('textbox', { name: /^What for/ }).fill('Dinner 25');
  await form.locator('button[type="submit"]').tap();
  const toast = p.locator('.astryx-toast').last();
  await toast.waitFor();
  ok((await toast.getByRole('button').allInnerTexts()).map((x) => x.trim()).filter(Boolean).join(', ').startsWith('Undo, Share'), 'a split cost that was just added can be shared from its message');
  await toast.getByRole('button', { name: 'Share' }).tap();
  const first = await picture(p);
  ok(first.alt === 'Receipt: Dinner, €25. Jamie to Alex €12.50.', `the receipt says what it was, what it came to and what goes to whom: ${first.alt}`);
  ok(first.size[0] === 1080 && first.size[1] > 700 && first.size[1] < 1100, `the picture is as tall as the bill needs (${first.size.join('×')})`);
  const sheet = sheetOf(p);
  const round = await sheet.locator('.poll-card-preview img').evaluate((el) => { const [r, box] = [el, el.parentElement].map((x) => x.getBoundingClientRect()); return { gap: Math.round(r.left - box.left), radius: parseFloat(getComputedStyle(el).borderTopLeftRadius) }; });
  ok(round.radius > 8, `its corners are its own, so they are round also when it is narrower than its place (${JSON.stringify(round)})`);
  await toast.waitFor({ state: 'hidden' });
  ok(!(await sheet.getByRole('radio', { name: 'Story' }).count()), 'a receipt has one shape');
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/receipt-sheet.png` });
  const h = (await sheet.locator('.poll-card-preview').boundingBox()).height;
  await sheet.getByRole('radio', { name: 'Dark' }).tap();
  const dark = await redrawn(p, first);
  ok(dark.corner < first.corner - 200, `Dark draws it dark (${first.corner} → ${dark.corner})`);
  ok(Math.abs((await sheet.locator('.poll-card-preview').boundingBox()).height - h) < 1, 'and the sheet keeps its height');
  await sheet.getByRole('switch', { name: 'Show initials instead of names' }).tap();
  const initials = await redrawn(p, dark);
  ok(initials.alt === 'Receipt: Dinner, €25. J to A €12.50.', `initials only leaves the names off: ${initials.alt}`);
  await sheet.getByRole('button', { name: 'Share', exact: true }).tap();
  await p.waitForFunction(() => window.__shared.length > 0);
  const [shared] = await p.evaluate(() => window.__shared);
  ok(shared.type === 'image/png' && shared.size > 20000 && shared.name === 'Dinner.png', `Share hands over the PNG, named after the bill (${shared.name})`);
  ok(shared.text === 'Dinner: €25, split 2 ways. wecanwhen.app/?s=card', `with one line, no names and a tagged link: ${shared.text}`);
  await sheetGone(p);
  ok(true, 'the sheet closes after sharing');

  // Not split: nothing to share.
  await p.getByRole('button', { name: 'Add a cost' }).first().tap();
  await form.getByRole('textbox', { name: /^What for/ }).fill('Haircut 30');
  await form.getByRole('group', { name: 'Split the bill?' }).getByRole('button', { name: 'Not split' }).tap();
  await form.locator('button[type="submit"]').tap();
  await toast.filter({ hasText: 'Haircut' }).waitFor();
  ok(!(await toast.getByRole('button', { name: 'Share' }).count()), 'a cost that isn’t split has no receipt to share');
  await done(o, 'adding');
}

// ---------- on the Budget page, which shows its costs itself ----------
async function budget(b) {
  const o = await open(b), { p } = o;
  await p.goto(`${B}/app/budget?space=${o.home}`);
  await p.locator('main h1').waitFor();
  const form = p.getByRole('dialog').filter({ has: p.getByRole('textbox', { name: /^What for/ }) }).last();
  /** Saves the form; what the message about `title` offers. */
  const offers = async (title) => {
    await form.locator('button[type="submit"]').tap();
    const toast = p.locator('.astryx-toast').filter({ hasText: title }).last();
    await toast.waitFor();
    return (await toast.getByRole('button').allInnerTexts()).map((x) => x.trim()).filter(Boolean).join(', ');
  };
  const addCost = async (words) => { await p.getByRole('main').getByRole('button', { name: 'Add a cost' }).first().tap(); await form.getByRole('textbox', { name: /^What for/ }).fill(words); };
  const share = () => p.locator('.astryx-toast').last().getByRole('button', { name: 'Share' }).tap();

  await addCost('Dinner 25');
  const added = await offers('Dinner');
  ok(added.startsWith('Undo, Share') && new URL(p.url()).pathname === '/app/budget', `a split cost added here stays here, and its message shares it: ${added}`);
  await share();
  ok((await picture(p)).alt === 'Receipt: Dinner, €25. Jamie to Alex €12.50.', 'with the same receipt');
  await closeSheet(p);

  await p.getByRole('main').getByRole('button', { name: /^Change Dinner/ }).first().tap();
  await form.getByRole('textbox', { name: /^Amount/ }).fill('30');
  const changed = await offers('€30');
  ok(changed.startsWith('Undo, Share'), `so does one that was changed here: ${changed}`);
  await share();
  ok((await picture(p)).alt === 'Receipt: Dinner, €30. Jamie to Alex €15.', 'with its new amounts');
  await closeSheet(p);

  await addCost('Haircut 30');
  await form.getByRole('group', { name: 'Split the bill?' }).getByRole('button', { name: 'Not split' }).tap();
  const alone = await offers('Haircut');
  ok(alone.startsWith('Undo, View'), `a cost that isn’t split has no receipt: its message leads to it, as before (${alone})`);
  await done(o, 'budget');
}

// ---------- from the cost itself ----------
async function slip(b) {
  const o = await open(b), { p } = o;
  await costsOf(p, o.home);
  for (const title of ['New shoes', 'Cinema']) {
    await rowMenu(p, title);
    const has = await items(p);
    ok(has.includes('Edit') && !has.includes('Share as a receipt'), `${title}: nobody else has a part in it, so no receipt (${has.join(', ')})`);
    await p.keyboard.press('Escape');
    await p.getByRole('menu').waitFor({ state: 'hidden' });
  }
  await rowMenu(p, 'Weekly shop');
  await p.getByRole('menuitem', { name: 'Share as a receipt' }).tap();
  ok((await picture(p)).alt === 'Receipt: Weekly shop, €46.50. Alex to Jamie €23.25.', 'a split cost shares from its menu');
  await closeSheet(p);

  await p.locator('[data-hold-key="own"]').tap({ position: { x: 60, y: 20 } });
  const form = p.getByRole('dialog').filter({ has: p.getByRole('textbox', { name: /^What for/ }) }).last();
  await form.waitFor();
  ok(!(await form.locator('.bill-mini').count()), 'a cost of your own opens without the slip');
  await form.getByRole('button', { name: 'Close' }).tap();
  await p.waitForFunction(() => !document.querySelector('dialog[open]'));

  await p.locator('[data-hold-key="shop"]').tap({ position: { x: 60, y: 20 } });
  const paper = form.locator('.bill-mini'), says = async () => (await paper.innerText()).replace(/\s+/g, ' ').trim();
  await paper.waitFor();
  ok(/^Weekly shop €46\.50 .*€23\.25/.test(await says()), `the form of a split cost has its receipt on top: ${await says()}`);
  if (SHOTS) { await p.waitForTimeout(700); await p.screenshot({ path: `${SHOTS}/receipt-slip.png` }); }
  const tall = (await paper.boundingBox()).height;
  const amount = form.getByRole('textbox', { name: /^Amount/ });
  await amount.fill('60');
  ok(/€60 .*€30/.test(await says()), `it follows the form: ${await says()}`);
  ok(await paper.isDisabled() && !(await paper.locator('.bill-mini-share').isVisible()), 'and can’t be shared before that is saved');
  await form.getByRole('textbox', { name: /^What for/ }).fill('');
  await amount.fill('');
  ok(Math.abs((await paper.boundingBox()).height - tall) < 1, 'it keeps its height, whatever is typed');
  await form.getByRole('textbox', { name: /^What for/ }).fill('Weekly shop');
  await amount.fill('46.50');
  ok(await paper.isEnabled(), 'back to what is saved, it can be shared again');
  await paper.tap();
  ok((await picture(p)).alt === 'Receipt: Weekly shop, €46.50. Alex to Jamie €23.25.', 'a tap on the slip opens the picture');
  await closeSheet(p);
  ok(await paper.isVisible(), 'and closing that leaves the form as it was');
  await amount.fill('60');
  await form.locator('button[type="submit"]').tap();
  const toast = p.locator('.astryx-toast').last();
  await toast.getByRole('button', { name: 'Share' }).tap();
  const after = (await picture(p)).alt;
  ok(after === 'Receipt: Weekly shop, €60. Alex to Jamie €30.', `a changed bill shares with its new amounts: ${after}`);
  await done(o, 'slip');
}

// ---------- a whole space ----------
async function space(b) {
  const o = await open(b), { p } = o;
  await costsOf(p, o.group);
  await p.getByRole('main').getByRole('button', { name: 'Share as a receipt' }).tap();
  const { alt, size } = await picture(p);
  const [me, first, second, ...rest] = o.names;
  // Everyone had €12 of the pizza; the hockey was €91 for the first three (30.34, 30.33, 30.33).
  ok(alt.startsWith('Receipt: ') && alt.includes(`${second} to ${me} €42.33`) && rest.every((n) => alt.includes(`${n} to `)) && !alt.includes('€91'), `one receipt evens the whole space out: ${alt}`);
  ok(size[1] > 900, `and is longer, with a line each (${size.join('×')})`);
  ok(first && (await sheetOf(p).getByRole('button', { name: 'Share', exact: true }).isEnabled()), 'ready to share');
  await sheetOf(p).getByRole('button', { name: 'Share', exact: true }).tap();
  await p.waitForFunction(() => window.__shared.length > 0);
  const text = (await p.evaluate(() => window.__shared))[0].text;
  ok(/^.+\. This makes us even\. wecanwhen\.app\/\?s=card$/.test(text), `the line with it says what it is for: ${text}`);

  await costsOf(p, o.home);
  await p.getByTestId('costs-summary').getByRole('button', { name: 'Share as a receipt' }).tap();
  ok((await picture(p)).alt === 'Receipt: Home. Alex to Jamie €23.25.', 'between two people it stands beside Mark paid');
  await done(o, 'space');
}

// ---------- small phones, every language ----------
async function fits(b) {
  for (const lang of ['en', 'cs', 'pl', 'uk', 'bg']) {
    const o = await open(b, { lang, viewport: { width: 320, height: 640 }, colorScheme: 'dark' }), { p } = o;
    await costsOf(p, o.group);
    const wide = () => p.evaluate(() => document.documentElement.scrollWidth);
    await p.locator('[data-hold-key="hockey"]').tap({ position: { x: 40, y: 16 } });
    const paper = p.locator('.bill-mini');
    await paper.waitFor();
    const out = await paper.evaluate((el) => { const all = el.querySelector('.bill-mini-paper').getBoundingClientRect(); return [...el.querySelectorAll('.bill-mini-total, .bill-mini-sum, .bill-mini-share, .astryx-avatar')].filter((x) => { const r = x.getBoundingClientRect(); return r.width === 0 || r.left < all.left || r.right > all.right || r.bottom > all.bottom; }).map((x) => x.className); });
    ok(!out.length && (await wide()) <= 320, `${lang}: a long name, the total and three people fit on the slip at 320 px ${out.join(' ')}`);
    await paper.tap();
    await picture(p);
    ok((await wide()) <= 320, `${lang}: so does the sheet with the picture`);
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/receipt-320-${lang}.png` });
    await p.keyboard.press('Escape');
    await sheetGone(p);
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !document.querySelector('dialog[open]'));
    const add = lang === 'en' ? 'Add a cost' : require(`../src/lib/i18n/messages/${lang}.json`)['Add a cost'];
    await p.locator('main').getByRole('button', { name: add, exact: true }).first().tap();
    const form = p.getByRole('dialog').last();
    await form.locator('input').first().fill('Dinner 25');
    await form.locator('button[type="submit"]').tap();
    const toast = p.locator('.astryx-toast').last();
    await toast.getByRole('button').nth(1).waitFor();
    const room = await toast.locator('.toast-with-mark > span:last-child').evaluate((el) => el.getBoundingClientRect().width);
    const side = await toast.getByRole('button').evaluateAll((xs) => xs.filter((x) => x.offsetWidth).every((x) => x.getBoundingClientRect().right <= 320));
    ok(room >= 90 && side, `${lang}: the message has room beside Undo and Share (${Math.round(room)} px)`);
    await done(o, lang);
  }
}

const PARTS = { adding, budget, slip, space, fits };
(async () => {
  const b = await chromium.launch(WIDEST);
  for (const [name, part] of Object.entries(PARTS)) if (!ONLY || ONLY.includes(name)) { console.log(`\n${name}`); await part(b); }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
