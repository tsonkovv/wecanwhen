// WeCanEat (WCW-212), beta build only (NEXT_PUBLIC_WECANEAT=beta): offered in a shared space, nothing
// until turned on; pick a dinner for a shared evening, one shopping list, cook, rough estimate, split
// by portions, own meal, download, delete. English and Czech at 390 px, Ukrainian at 320 px.
// With MEALS_OFF=1 it checks a normal build instead: no way in, and the page says not yet.
//   BASE_URL=http://localhost:3000 node e2e/meals.cjs
const fs = require('fs');
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

const T = {
  en: { demo: /demo data/i, on: 'Turn on Meals', pick: /^Pick a meal for/, dish: /Schnitzel with potatoes/, dish2: /Potato pancakes/, plan: 'Plan this dinner', more: 'More for Jamie', list: 'Make a shopping list for 2 meals', potatoes: 'Potatoes · 1.2 kg', add: /^Add \d+ things to the list$/, open: 'Open the shopping list', costSw: 'Show rough cost', kcalSw: 'Show rough calories', cooked: 'We cooked it', split: 'Split the cost', price: /What it cost/, splitDo: /^Split .*300/, addMeal: 'Add a meal', name: 'Name', ing: 'Ingredients', save: 'Save meal', dl: 'Download meals', del: 'Delete all meals', qty: '1.2 kg', est: /Rough estimate/, off: 'Meals isn’t available yet', settings: 'Meals (beta)' },
  cs: { on: 'Zapnout Jídla', pick: /^Vybrat jídlo: /, dish: /Řízek s bramborem/, dish2: /Bramboráky/, plan: 'Naplánovat tuhle večeři', more: 'Více: Jamie', list: 'Vytvořit nákupní seznam pro 2 jídla', potatoes: 'Brambory · 1,2 kg', add: /^Přidat na seznam \d+ věcí$/, open: 'Otevřít nákupní seznam', costSw: 'Zobrazit hrubou cenu', kcalSw: 'Zobrazit hrubé kalorie', cooked: 'Uvařili jsme', split: 'Rozdělit útratu', price: /Kolik to stálo/, splitDo: /^Rozdělit .*300/, addMeal: 'Přidat jídlo', name: 'Název', ing: 'Suroviny', save: 'Uložit jídlo', dl: 'Stáhnout jídla', del: 'Smazat všechna jídla', qty: '1,2 kg', est: /Hrubý odhad/ },
};

const store = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')));
/** Demo data; Home only holds shared evenings (today to the day after tomorrow, 17:30 to 21:30), no plans, no groceries, CZK. */
const seed = (p) => p.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('wcw-data-v1'));
  const home = s.spaces.find((x) => x.kind === 'household');
  const at = (d, h, m) => { const t = new Date(); t.setHours(h, m, 0, 0); t.setDate(t.getDate() + d); return t.getTime(); };
  s.profile.currency = 'CZK';
  s.activeSpaceId = home.id;
  s.events = []; s.expenses = []; s.settlements = []; s.budgets = [];
  s.shopping = s.shopping.filter((x) => x.spaceId !== home.id);
  s.availability = [0, 1, 2].flatMap((d) => ['me', 'demo-jamie'].map((memberId) => ({ id: `e-${d}-${memberId}`, spaceId: home.id, memberId, status: 'free', start: at(d, 17, 30), end: at(d, 21, 30) })));
  localStorage.setItem('wcw-data-v1', JSON.stringify(s));
  return home.id;
});
async function open(b, opts, lang) {
  const ctx = await quiet(b, { ...opts, locale: 'en-GB', timezoneId: 'Europe/Prague', acceptDownloads: true });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  // Morning, so today's dinner can still be planned and cooked.
  await p.clock.setFixedTime(new Date('2027-03-10T09:00:00+01:00'));
  await p.goto(B + '/app');
  await p.getByRole('button', { name: T.en.demo }).click();
  await p.waitForSelector('main .today-widget');
  const home = await seed(p);
  if (lang !== 'en') await p.evaluate((l) => { const x = JSON.parse(localStorage.getItem('wcw-prefs') || '{}'); localStorage.setItem('wcw-prefs', JSON.stringify({ ...x, language: l })); }, lang);
  return { ctx, p, errors, home };
}
const fits = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const shot = async (p, name) => {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await p.waitForTimeout(700);
  await p.screenshot({ path: `${SHOTS}/meals-${name}.png` });
};

async function loop(b, lang) {
  const t = T[lang];
  const { ctx, p, errors, home } = await open(b, devices['iPhone 13'], lang);
  const btn = (name) => p.getByRole('button', { name });
  const sheet = () => p.getByRole('dialog').last();

  await p.goto(`${B}/app/space?id=${home}`);
  const door = p.getByTestId('meals-door');
  await door.waitFor();
  await door.scrollIntoViewIfNeeded();
  await shot(p, `${lang}-1-door`);
  await p.goto(`${B}/app/meals?space=${home}`);
  await p.getByTestId('meals-intro').waitFor();
  ok(await p.getByTestId('empty-day').count() === 0, `${lang}: nothing but the intro until it is turned on`);
  await shot(p, `${lang}-2-intro`);
  await btn(t.on).click();
  await p.getByTestId('empty-day').first().waitFor();
  ok(await p.getByTestId('empty-day').count() === 7, `${lang}: a week of days`);
  ok(await fits(p), `${lang}: no sideways scroll`);
  await shot(p, `${lang}-3-week`);

  // ---------- pick two dinners ----------
  await btn(t.pick).first().click();
  await sheet().getByText(t.dish).first().waitFor();
  await shot(p, `${lang}-4-pick`);
  await sheet().getByRole('button', { name: t.dish }).first().click();
  ok(/17:30/.test(await sheet().innerHTML()), `${lang}: dinner starts when everyone is free`);
  await shot(p, `${lang}-5-plan`);
  await btn(t.plan).click();
  await p.getByTestId('meal-row').first().waitFor();
  await btn(t.pick).first().click();
  await sheet().getByRole('button', { name: t.dish2 }).first().click();
  await btn(t.more).click();
  await btn(t.more).click(); // Jamie eats two
  await btn(t.plan).click();
  await p.getByTestId('meal-row').nth(1).waitFor();
  let s = await store(p);
  ok(s.events.length === 2 && s.meals.every((m) => s.events.some((e) => e.id === m.eventId)), `${lang}: both dinners are plans in the calendar`);

  // ---------- one list ----------
  // 2 × 250 g + 3 × 300 g = 1.4 kg; Jamie then drops to one: 1.1; use the store as the judge
  const grams = s.meals.reduce((n, m) => n + m.portions.reduce((a, x) => a + x.n, 0) * m.ingredients.find((i) => i.k === 'potatoes').qty, 0);
  ok(grams === 1400, `${lang}: portions per person count`);
  await btn(t.list).click();
  const lines = p.getByTestId('shop-lines');
  await lines.waitFor();
  const kg = lang === 'en' ? '1.4 kg' : '1,4 kg';
  ok((await lines.innerText()).includes(kg), `${lang}: potatoes for both dinners on one line`);
  await shot(p, `${lang}-6-list`);
  await btn(t.add).click();
  await btn(t.open).or(p.getByRole('link', { name: t.open })).first().waitFor();
  s = await store(p);
  const titles = s.shopping.map((x) => x.title.toLowerCase());
  ok(new Set(titles).size === titles.length && s.shopping.some((x) => x.qty === kg), `${lang}: every ingredient is on the shopping list once`);

  // ---------- estimates, cooked, split ----------
  await p.getByRole('switch', { name: t.costSw }).click();
  await p.getByRole('switch', { name: t.kcalSw }).click();
  await p.getByTestId('week-cost').waitFor();
  ok(t.est.test(await p.getByTestId('week-cost').innerText()), `${lang}: cost is named a rough estimate`);
  await p.evaluate(() => window.scrollTo(0, 0));
  await p.waitForTimeout(6000); // the toast leaves
  await shot(p, `${lang}-7-week-planned`);
  await p.getByTestId('meal-row').first().getByRole('button').first().click();
  await p.getByTestId('meal-estimate').waitFor();
  ok(t.est.test(await p.getByTestId('meal-estimate').innerText()), `${lang}: energy is named a rough estimate`);
  await shot(p, `${lang}-8-meal`);
  await btn(t.cooked).click();
  await btn(t.split).click();
  await sheet().getByRole('textbox', { name: t.price }).fill('300');
  await btn(t.splitDo).scrollIntoViewIfNeeded();
  await p.waitForTimeout(6000);
  await shot(p, `${lang}-9-split`);
  await btn(t.splitDo).click();
  await p.getByTestId('meal-cost').waitFor();
  s = await store(p);
  ok(s.expenses.length === 1 && s.expenses[0].shares.reduce((n, x) => n + x.amountMinor, 0) === 30000 && s.meals.some((m) => m.cookedAt && m.expenseId), `${lang}: cooked, and the cost split by portions`);
  await p.keyboard.press('Escape');
  await p.getByRole('dialog').first().waitFor({ state: 'hidden' });

  // ---------- own meal, download, delete ----------
  await btn(t.addMeal).click();
  await sheet().getByRole('textbox', { name: t.name, exact: true }).fill('Test soup');
  await sheet().getByRole('textbox', { name: t.ing }).fill('500 g rice\n2 leeks');
  await shot(p, `${lang}-10-own`);
  await btn(t.save).click();
  await p.getByText('Test soup', { exact: true }).first().waitFor();
  const [file] = await Promise.all([p.waitForEvent('download'), btn(t.dl).click()]);
  const data = JSON.parse(fs.readFileSync(await file.path(), 'utf8'));
  ok(data.meals.length === 2 && data.ownMeals[0].ingredients.length === 2, `${lang}: the download holds the dinners and the own meal`);
  await btn(t.dl).scrollIntoViewIfNeeded();
  await p.waitForTimeout(6000);
  await shot(p, `${lang}-11-data`);
  await btn(t.del).click();
  await p.getByRole('alertdialog').getByRole('button', { name: t.del }).click();
  await p.getByTestId('meal-row').first().waitFor({ state: 'detached' });
  s = await store(p);
  ok(!s.meals.length && !s.mealTemplates.length && !s.events.length && s.shopping.length > 0 && s.expenses.length === 1, `${lang}: delete clears the food data, groceries and costs stay`);
  ok(!errors.length, `${lang}: no page errors ${errors.join('; ')}`);
  await ctx.close();
}

async function narrow(b) {
  const { ctx, p, errors, home } = await open(b, { viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true }, 'uk');
  await p.goto(`${B}/app/meals?space=${home}`);
  await p.getByRole('button', { name: 'Увімкнути Страви' }).click();
  await p.getByTestId('empty-day').first().waitFor();
  ok(await fits(p), 'uk 320 px: the week fits');
  await shot(p, 'uk-320-week');
  await p.getByRole('button', { name: /^Обрати страву: / }).first().click();
  await p.getByRole('dialog').last().getByRole('button', { name: /Шніцель/ }).first().click();
  ok(await fits(p), 'uk 320 px: planning fits');
  await shot(p, 'uk-320-plan');
  await p.getByRole('button', { name: 'Запланувати цю вечерю' }).click();
  await p.getByTestId('meal-row').first().waitFor();
  await shot(p, 'uk-320-planned');
  ok(!errors.length, `uk 320 px: no page errors ${errors.join('; ')}`);
  await ctx.close();
}

async function off(b) {
  const { ctx, p, home } = await open(b, devices['iPhone 13'], 'en');
  await p.goto(`${B}/app/space?id=${home}`);
  await p.getByRole('main').getByRole('heading').first().waitFor();
  await p.waitForTimeout(500);
  ok(await p.getByTestId('meals-door').count() === 0, 'normal build: no way into Meals from a space');
  await p.goto(`${B}/app/settings`);
  await p.getByRole('main').getByRole('heading').first().waitFor();
  await p.waitForTimeout(500);
  ok(await p.getByText(T.en.settings).count() === 0, 'normal build: no Meals switch in Settings');
  await p.goto(`${B}/app/meals`);
  await p.getByRole('heading', { name: T.en.off }).waitFor(); // the text is also announced to screen readers
  ok(true, 'normal build: the address says it isn’t available yet');
  await ctx.close();
}

(async () => {
  const b = await chromium.launch();
  try {
    if (process.env.MEALS_OFF) await off(b);
    else await Promise.all([loop(b, 'en'), loop(b, 'cs'), narrow(b)]);
    console.log('MEALS PASSED');
  } catch (e) { console.error(e); process.exitCode = 1; } finally { await b.close(); }
})();
