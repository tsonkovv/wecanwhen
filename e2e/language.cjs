// App languages (WCW-099): a phone set to a translated language gets it from the
// first screen, any language can be chosen in Settings, applies at once with dates
// in that language, survives a reload without flashing English, and Ukrainian and
// Bulgarian get a Cyrillic font.
//   BASE_URL=http://localhost:3000 node e2e/language.cjs
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };

(async () => {
  const b = await chromium.launch();
  const ctx = await quiet(b, { ...devices['iPhone 13'], locale: 'cs-CZ' });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(B + '/app');
  // A Czech phone: the first screen is already Czech, demo data included.
  await p.getByRole('button', { name: /ukázkovými daty/ }).click();
  await p.waitForSelector('.nav');
  ok(await p.locator('.nav').getByRole('link', { name: 'Dnes' }).count() === 1, 'a Czech phone gets Czech from the first screen');

  await p.goto(B + '/app/settings');
  await p.getByRole('heading', { name: 'Nastavení' }).waitFor();
  ok(true, 'Settings in Czech on a Czech phone');
  // The languages are a list you see at once (WCW-226): one tap anywhere on a row, no menu to open first.
  const languages = (label) => p.getByRole('radiogroup', { name: label }).getByRole('radio');
  const pick = async (label, name) => {
    const row = p.locator('.lang-list > *').filter({ has: p.getByRole('radio', { name, exact: true }) });
    const { width, height } = await row.boundingBox();
    ok(height >= 44 && await languages(label).count() === 6, `${name}: in view with the others, ${Math.round(height)} px tall`);
    await row.click({ position: { x: width - 14, y: height / 2 } });
  };
  ok(await p.getByRole('radio', { name: 'Automaticky (Čeština)' }).isChecked(), 'Automatic is chosen, and says which language it uses');

  await pick('Jazyk aplikace', 'English');
  await p.getByRole('heading', { name: 'Settings' }).waitFor({ timeout: 5000 });
  ok(true, 'English can still be chosen on a Czech phone');
  ok(await p.getByRole('radio', { name: 'English', exact: true }).isChecked(), 'and it is the one marked');
  ok(await p.getByRole('radio', { name: /partly translated/ }).count() === 0, 'no language is marked partly translated');
  await pick('App language', 'Čeština');
  await p.getByRole('heading', { name: 'Nastavení' }).waitFor({ timeout: 5000 });
  ok(true, 'choosing Čeština translates the screen at once');
  ok(await p.evaluate(() => document.documentElement.lang) === 'cs', '<html lang> follows');
  ok(await p.locator('.nav').getByRole('link', { name: 'Rozpočet' }).count() === 1 && await p.locator('.nav').getByText('Dnes').isVisible(), 'tab bar in Czech'); // Settings open from Today, so that tab is lit
  ok(await p.getByText(/Příští týden začne/).isVisible(), 'preview line in Czech');
  ok(await p.getByText(/zatím anglicky/).count() === 0, 'no "still in English" note for a complete language');
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/language-cs.png`, fullPage: true });

  // Reload: no English heading on the way
  await p.reload();
  const firstHeading = await p.waitForFunction(() => document.querySelector('main h1')?.textContent || null).then((h) => h.jsonValue());
  ok(firstHeading === 'Nastavení', `reload shows Czech first (saw "${firstHeading}")`);

  // Polish plural-free strings and Ukrainian font
  await pick('Jazyk aplikace', 'Українська');
  await p.getByRole('heading', { name: 'Налаштування' }).waitFor({ timeout: 5000 });
  ok(true, 'Ukrainian applies');
  const font = await p.$eval('main h1', (e) => getComputedStyle(e).fontFamily);
  ok(/^"?Inter/i.test(font), `Ukrainian headings use Inter, which has Cyrillic (${font})`);
  ok(await p.evaluate(() => document.fonts.check('700 20px Inter', 'Налаштування')), 'the Cyrillic Inter face has loaded');
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/language-uk.png`, fullPage: true });

  await pick('Мова застосунку', 'Polski');
  await p.getByRole('heading', { name: 'Ustawienia' }).waitFor({ timeout: 5000 });
  ok(true, 'Polish applies');

  // Other screens follow (step 2: Calendar, Spaces, plurals)
  await p.goto(B + '/app/calendar');
  await p.getByRole('heading', { name: 'Kalendarz', level: 1 }).waitFor({ timeout: 5000 });
  const dayLabel = await p.locator('.weekday').first().getAttribute('aria-label');
  ok(/plan(y|ów)?\b/.test(dayLabel), `calendar day labels count plans in Polish ("${dayLabel}")`);
  await p.goto(B + '/app/spaces');
  await p.getByRole('heading', { name: 'Przestrzenie', level: 1 }).waitFor({ timeout: 5000 });
  ok(await p.getByText(/\d+ (osoby|osób|osoba)/).first().isVisible(), 'space sizes use Polish plural forms');
  ok(await p.getByText(/^Dom · /).first().isVisible() && !(await p.getByText(/Ekran startowy/).count()), 'the Home space kind reads Dom, not the home screen');
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/language-pl-spaces.png`, fullPage: true });
  await p.goto(B + '/app/find-time');
  await p.getByRole('heading', { name: 'Znajdź czas', level: 1 }).waitFor({ timeout: 5000 });
  ok(await p.getByText(/Najbliższe 7 dni|Dodaj osoby|Najpierw/).first().isVisible(), 'Find time is in Polish');
  ok(await p.getByText(/Find time|Next 7 days|Add people/).count() === 0, 'no English left on Find time');
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/language-pl-find-time.png`, fullPage: true });
  await p.goto(B + '/t');
  await p.getByRole('heading', { name: 'Kiedy w tym tygodniu oboje mamy czas?', level: 1 }).waitFor({ timeout: 5000 });
  ok(await p.getByRole('button', { name: /Pobierz mój link/ }).isVisible(), 'the Free Together link page is in Polish');
  await p.getByRole('button', { name: /Pobierz mój link/ }).click();
  ok(await p.getByText(/Stuknij co najmniej jedną porę/).isVisible(), 'its errors are in Polish too');
  await p.goto(B + '/app');
  await p.getByRole('heading', { name: /^(Dzień dobry|Dobry wieczór)/, level: 1 }).waitFor({ timeout: 5000 });
  ok(true, 'Today greets in Polish');
  const todayText = await p.locator('main').innerText();
  const english = todayText.match(/\b(Coming up|To do|Shopping|Costs|Arrange Today|Next shared time|Tonight|Waiting for your vote|Add task|Plan it)\b/);
  ok(!english, `no English left on Today${english ? ` (saw "${english[0]}")` : ''}`);
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/language-pl-today.png`, fullPage: true });
  await p.goto(B + '/app/settings');
  await p.getByRole('heading', { name: 'Ustawienia' }).waitFor({ timeout: 5000 });

  // Bulgarian: Cyrillic in Inter, like Ukrainian
  await pick('Język aplikacji', 'Български');
  await p.getByRole('heading', { name: 'Настройки' }).waitFor({ timeout: 5000 });
  ok(/^"?Inter/.test(await p.getByRole('heading', { name: 'Настройки' }).evaluate((h) => getComputedStyle(h).fontFamily)), 'Bulgarian headings use Inter with Cyrillic');
  await p.goto(B + '/app');
  await p.getByRole('heading', { name: /^(Добро утро|Добър ден|Добър вечер)/, level: 1 }).waitFor({ timeout: 5000 });
  ok(true, 'Today greets in Bulgarian');
  await p.goto(B + '/app/settings');
  await p.getByRole('heading', { name: 'Настройки' }).waitFor({ timeout: 5000 });
  await pick('Език на приложението', 'Polski');
  await p.getByRole('heading', { name: 'Ustawienia' }).waitFor({ timeout: 5000 });

  // Reset keeps the language
  await p.getByRole('radio', { name: 'Ocean' }).click();
  await p.getByRole('button', { name: 'Przywróć wszystkie ustawienia' }).click();
  await p.waitForTimeout(300);
  ok(await p.getByRole('heading', { name: 'Ustawienia' }).isVisible(), 'Reset all settings keeps the language');

  // No cut-off labels in segmented controls, in any language or text size (QA gate, PR 173):
  // a set that can't fit its words becomes a Selector (FitSegmented).
  const cutLabels = () => p.evaluate(() => [...document.querySelectorAll('main [role="radio"] *')]
    .filter((e) => e.children.length === 0 && e.textContent.trim() && e.scrollWidth > e.clientWidth + 1)
    .map((e) => e.textContent.trim()));
  for (const [language, textSize] of [['cs', 'm'], ['pl', 'm'], ['uk', 'm'], ['en', 'xl'], ['uk', 'xl']]) {
    await p.evaluate(([l, t]) => localStorage.setItem('wcw-prefs', JSON.stringify({ language: l, textSize: t })), [language, textSize]);
    await p.reload();
    await p.waitForSelector('main h1');
    await p.waitForTimeout(400);
    const cut = await cutLabels();
    ok(cut.length === 0, `${language}, text ${textSize}: no cut-off segment labels${cut.length ? ' (' + cut.join(', ') + ')' : ''}`);
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/segments-${language}-${textSize}.png`, fullPage: true });
  }
  await p.evaluate(() => localStorage.setItem('wcw-prefs', JSON.stringify({ language: 'pl' })));
  await p.reload();
  await p.getByRole('heading', { name: 'Ustawienia' }).waitFor({ timeout: 5000 });

  // Back to automatic: the phone's Czech
  await pick('Język aplikacji', 'Automatycznie (Čeština)');
  await p.getByRole('heading', { name: 'Nastavení' }).waitFor({ timeout: 5000 });
  ok(await p.evaluate(() => document.documentElement.lang) === 'cs', 'Automatic goes back to the phone language');

  ok(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await b.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
