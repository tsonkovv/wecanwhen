// WCW-252: a time the app offers is one everybody can really make, and an agreed time never changes without saying so.
//   1. New plan, Change plan and "Plan it" on Find time name whose busy hours a time lies in, before it is saved,
//      and what was named there raises no alarm afterwards.
//   2. Busy hours that land on a plan later do: on Today, at the top of Find time and, once the stroke is over, on
//      Paint. The same evening is suggested first. In another space too, by its name.
//   3. A plan at another time keeps the answer of whoever moved it only, offers Share, and Undo brings all back.
//   4. A shift painted over another replaces it, and "Repeat a rota" starts from the saved one and counts what it replaces.
//      One that takes hours away and lands on a plan says both.
//   5. A plan is for the day its card names, also when the free time runs on into the next one, and two times ticked
//      on one day make a poll about two (WCW-254).
//   What these say fits a 320 px phone in five languages.
//   BASE_URL=http://localhost:3000 node e2e/agreed.cjs
const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');
const { quiet, WIDEST } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR;
const DICT = { en: {} };
for (const l of ['cs', 'pl', 'uk', 'bg']) DICT[l] = JSON.parse(fs.readFileSync(path.join(__dirname, `../src/lib/i18n/messages/${l}.json`), 'utf8'));
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

// Sunday 3 January 2027, nine in the morning in Prague. Made-up people.
const ms = (d, h) => new Date(`2027-01-${String(d).padStart(2, '0')}T${h}:00+01:00`).getTime();
const HOME = { id: 'home', name: 'Home', kind: 'couple', createdAt: 1, owner: 'me', members: [{ id: 'me', name: 'Pat' }, { id: 'sam', name: 'Sam' }] };
const CREW = { id: 'crew', name: 'Crew', kind: 'friends', createdAt: 1, owner: 'me', members: [{ id: 'me', name: 'Pat' }, { id: 'kim', name: 'Kim' }] };
let id = 0;
const said = (memberId, status, d, from, to, spaceId = 'home') => ({ id: `a${++id}`, spaceId, memberId, status, start: ms(d, from), end: ms(to <= from ? d + 1 : d, to) });
const both = (d, from = '17:00', to = '23:00') => [said('me', 'free', d, from, to), said('sam', 'free', d, from, to)];
const DINNER = { id: 'dinner', spaceId: 'home', title: 'Dinner', start: ms(6, '18:00'), end: ms(6, '20:00'), allDay: false, rsvp: { me: 'going', sam: 'going' } };
const data = (over) => ({ v: 1, profile: { name: 'Pat', onboarded: true, currency: 'EUR' }, spaces: [HOME], activeSpaceId: 'home', events: [], availability: [], tasks: [], shopping: [], notes: [], polls: [], expenses: [], settlements: [], budgets: [], activity: [], meals: [], mealTemplates: [], ...over });

async function phone(b, state, { lang = 'en', width = 390, rota, ...more } = {}) {
  const ctx = await quiet(b, { ...devices['iPhone 13'], viewport: { width, height: width === 320 ? 640 : 809 }, locale: 'en-GB', timezoneId: 'Europe/Prague', ...more });
  await ctx.route(/supabase\.co|posthog\.com|stripe\.com/, (r) => r.abort());
  await ctx.addInitScript(([state, lang, rota]) => {
    if (localStorage.getItem('wcw-data-v1')) return;
    localStorage.setItem('wcw-data-v1', JSON.stringify(state));
    localStorage.setItem('wcw-prefs', JSON.stringify({ language: lang }));
    if (rota) localStorage.setItem('wcw-rota', JSON.stringify(rota));
  }, [state, lang, rota]);
  const p = await ctx.newPage();
  p.setDefaultTimeout(15000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.clock.setFixedTime(new Date(ms(3, '09:00')));
  return { ctx, p, errors, lang, t: (k, v = {}) => Object.entries(v).reduce((s, [n, x]) => s.replaceAll(`{${n}}`, x), typeof DICT[lang][k] === 'object' ? DICT[lang][k].other : DICT[lang][k] ?? k) };
}
const close = async (P) => { ok(!P.errors.length, `no page errors (${P.errors.join('; ')})`); await P.ctx.close(); };
const words = async (loc) => (await loc.innerText()).replace(/[\u2060]/g, '').replace(/\s+/g, ' ');
const shot = async (P, name) => { if (SHOTS) { await P.p.waitForTimeout(500); await P.p.screenshot({ path: `${SHOTS}/agreed-${name}.png` }); } };
const stored = (P) => P.p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1')));
const dinner = async (P) => { const e = (await stored(P)).events.find((x) => x.id === 'dinner'); return `${new Date(e.start + 3600000).toISOString().slice(0, 16)} ${JSON.stringify(e.rsvp ?? {})}`; };
const card = (P) => P.p.getByTestId('rescue-prompt');
const cut = (loc) => loc.evaluate((el) => [el, ...el.querySelectorAll('*')].some((x) => { const r = x.getBoundingClientRect(); return r.width > 0 && (r.right > innerWidth + 1 || r.left < -1); }));
const time = async (P, box, name, v) => { const f = box.getByRole('combobox', { name: P.t(name), exact: true }).or(box.getByRole('textbox', { name: P.t(name), exact: true })).first(); await f.fill(v); await f.press('Tab'); };

/** 1. Whose busy hours a time lies in is said before it is saved, and is no news afterwards. */
async function before(b) {
  const P = await phone(b, data({ availability: [...both(6), said('sam', 'busy', 6, '09:00', '17:00'), said('me', 'busy', 7, '12:00', '20:00')] }), { hasTouch: false, isMobile: false });
  const { p } = P, sheet = p.getByRole('dialog');
  await p.goto(B + '/app/find-time');
  await p.locator('section[aria-labelledby="conf-h"]').getByRole('button', { name: 'Plan', exact: true }).click();
  const note = p.getByTestId('busy-note');
  ok(!(await note.count()), 'Find time: the hours on offer need no note');
  await time(P, sheet, 'From', '16:00');
  await note.waitFor();
  ok(/Busy then Sam 9:00–17:00$/.test(await words(note)) && await sheet.getByRole('button', { name: 'Add anyway' }).isVisible(), `moved into Sam’s work, it says so and the button too (${await words(note)})`);
  await shot(P, 'plan-it');
  await sheet.getByLabel('What’s the plan?').fill('Coffee');
  await sheet.getByRole('button', { name: 'Add anyway' }).click();
  await p.goto(B + '/app');
  await p.waitForSelector('main .today-widget');
  await p.waitForTimeout(500);
  ok(!(await card(P).count()), 'saved over it on purpose: no alarm on Today');

  // New plan and Change plan, the same note.
  await p.goto(B + '/app/calendar?date=2027-01-07');
  await p.getByRole('button', { name: 'Add plan' }).first().click();
  await sheet.getByLabel('What').first().fill('Gym 13:00-14:00');
  await note.waitFor();
  ok(/You 12:00–20:00/.test(await words(note)), 'New plan says it about you');
  await shot(P, 'new-plan');
  await sheet.getByRole('button', { name: 'Add anyway' }).click();
  await sheet.waitFor({ state: 'hidden' });
  await p.goto(B + '/app');
  await p.waitForSelector('main .today-widget');
  await p.waitForTimeout(500);
  ok(!(await card(P).count()), 'and Today stays quiet about that one too');
  await close(P);
}

/** 2. Busy hours that land on a plan later. */
async function after(b) {
  const list = [...both(6), said('me', 'busy', 6, '12:00', '20:00'), ...both(8)];
  let P = await phone(b, data({ availability: list, events: [DINNER] })), { p } = P;
  await p.goto(B + '/app');
  await card(P).waitFor();
  ok(/“Dinner” is in busy time now Wed 6 Jan, 18:00\. Busy: You 12:00–20:00\. New best bet: Wed 6 Jan, 20:00\. Move it Keep as is/.test(await words(card(P))), `Today: the same evening first, and no word of a shift (${await words(card(P))})`);
  await p.goto(B + '/app/find-time');
  await card(P).waitFor();
  const top = await card(P).evaluate((el) => el.getBoundingClientRect().top), grid = await p.getByText('Next 7 days').evaluate((el) => el.getBoundingClientRect().top);
  ok(top < grid, 'Find time says it above the week');
  await shot(P, 'find-time');
  await card(P).getByRole('button', { name: 'Move it' }).click();
  await p.getByText('Moved “Dinner” to Wed 6 Jan, 20:00').first().waitFor();
  ok(await dinner(P) === '2027-01-06T20:00 {"me":"going"}', 'moved: my answer stands, Sam said yes to another time');
  ok(await p.getByRole('button', { name: 'Share the plan' }).first().isVisible(), 'and the message offers to share the plan');
  await shot(P, 'moved');
  await p.getByRole('button', { name: 'Undo', exact: true }).first().click();
  ok(await dinner(P) === '2027-01-06T18:00 {"me":"going","sam":"going"}', 'Undo: the time and both answers are back');
  await card(P).getByRole('button', { name: 'Keep as is' }).click();
  await card(P).waitFor({ state: 'detached' });
  await p.reload();
  await p.getByText('Next 7 days').waitFor();
  await p.waitForTimeout(500);
  ok(!(await card(P).count()), 'kept as it is: not asked again');
  await close(P);

  // Nothing like it: no time is named, and Find time isn't offered on Find time.
  P = await phone(b, data({ availability: [said('sam', 'busy', 6, '12:00', '23:00'), ...both(8, '08:00', '12:00')], events: [DINNER] }), {}); p = P.p;
  await p.goto(B + '/app');
  await card(P).waitFor();
  ok(/No similar time is free for everyone in the next two weeks\. Find time Keep as is$/.test(await words(card(P))), 'only a morning is free: no dinner at nine is named, the way leads to Find time');
  await p.goto(B + '/app/find-time');
  await card(P).waitFor();
  ok(!(await card(P).getByRole('button', { name: 'Find time' }).count()) && !(await card(P).getByRole('link').count()), 'which has no button to itself');
  await close(P);

  // Another space is on show.
  P = await phone(b, data({ spaces: [HOME, CREW], activeSpaceId: 'crew', availability: [said('sam', 'busy', 6, '19:00', '07:00')], events: [DINNER] })); p = P.p;
  await p.goto(B + '/app');
  await card(P).waitFor();
  ok(/“Dinner” clashes with a shift now Wed 6 Jan, 18:00 · Home\. Busy: Sam 19:00–7:00\./.test(await words(card(P))), 'with Crew picked, a night shift on the dinner at Home is said by its space, and is called a shift');
  await close(P);
}

/** 3. Change plan. */
async function moved(b) {
  const P = await phone(b, data({ availability: both(6), events: [DINNER] }), { hasTouch: false, isMobile: false }), { p } = P;
  await p.goto(B + '/app/calendar?date=2027-01-06');
  const sheet = p.getByRole('dialog');
  const edit = async () => {
    await p.getByRole('listitem').filter({ hasText: 'Dinner' }).first().getByRole('button', { name: 'More for Dinner' }).click();
    await p.waitForTimeout(400);
    await p.getByRole('menu').getByRole('menuitem', { name: 'Edit' }).click();
    await sheet.getByRole('button', { name: 'Save' }).waitFor();
  };
  await edit();
  await sheet.getByLabel('What').first().fill('Pizza');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await p.getByText('Saved “Pizza”').first().waitFor();
  ok(await dinner(P) === '2027-01-06T18:00 {"me":"going","sam":"going"}' && !(await p.getByRole('button', { name: 'Share the plan' }).count()), 'another name: both still come, and there is nothing to tell');
  await p.getByRole('button', { name: 'Undo', exact: true }).first().click();
  await edit();
  await time(P, sheet, 'From', '19:00');
  await time(P, sheet, 'To', '21:00');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await p.getByText('Saved “Dinner”').first().waitFor();
  ok(await dinner(P) === '2027-01-06T19:00 {"me":"going"}' && await p.getByRole('button', { name: 'Share the plan' }).first().isVisible(), 'another time: only my answer stands, and the message offers to share it');
  await shot(P, 'change-plan');
  await p.getByRole('button', { name: 'Undo', exact: true }).first().click();
  ok(await dinner(P) === '2027-01-06T18:00 {"me":"going","sam":"going"}', 'Undo brings Sam’s answer back');
  await close(P);
}

/** 4. Paint: a swap, a clash, and the saved rota. */
async function paint(b) {
  const cycle = ['early', 'early', 'off', 'off'];
  const HOURS = { early: ['busy', '06:00', '14:00'], off: ['free', '08:00', '22:00'] };
  const painted = Array.from({ length: 28 }, (_, i) => { const [st, from, to] = HOURS[cycle[i % 4]]; return said('me', st, 1 + i, from, to); });
  const P = await phone(b, data({ availability: painted, events: [{ ...DINNER, start: ms(11, '18:00'), end: ms(11, '20:00') }] }), { rota: { kind: 'cycle', start: '2027-01-01', days: cycle.map((x) => [x]), filledTo: '2027-02-13' } }), { p } = P;
  await p.goto(B + '/app/paint');
  const day = (d) => p.locator(`[data-day="2027-01-${String(d).padStart(2, '0')}"]`);
  const names = async (d) => (await day(d).locator('.paint-name').allInnerTexts()).join('+');
  await day(5).waitFor();
  ok(await names(5) === 'Early' && await names(6) === 'Early', 'two early shifts on the 5th and 6th');
  await p.getByRole('button', { name: /^Night/ }).first().click();
  await day(5).click();
  ok(await names(5) === 'Early+Night', `Night eight hours after Early is a day with both (${await names(5)})`);
  await day(5).click();
  await p.getByRole('button', { name: /^Late/ }).first().click();
  await day(5).click();
  await p.getByText('Late instead of Early').first().waitFor();
  ok(await names(5) === 'Late', `Late right after Early is a swap, and it is said (${await names(5)})`);
  await shot(P, 'paint-swap');
  await p.locator('button').filter({ hasText: /^Undo$/ }).first().click();
  ok(await names(5) === 'Early', `its Undo leaves Early (${await names(5)})`);
  await day(5).click();
  await p.getByText('Late instead of Early').first().waitFor();
  await p.getByRole('button', { name: 'Keep both', exact: true }).first().click();
  await p.getByText('Late instead of Early').first().waitFor({ state: 'hidden' });
  ok(await names(5) === 'Early+Late', `Keep both brings Early back beside it (${await names(5)})`);
  const back = p.locator('.paint-actions').getByRole('button', { name: 'Undo', exact: true });
  await back.click();
  ok(await names(5) === 'Early', `Undo leaves Early once (${await names(5)})`);
  await day(5).click();
  await p.getByText('Late instead of Early').first().waitFor();
  ok(await names(5) === 'Late' && !(await p.getByText(/is in busy time now|clashes with a shift now/).count()), 'no plan there, no message about one');
  const at = () => day(11).evaluate((el) => Math.round(el.getBoundingClientRect().top + scrollY));
  const was = await at();
  await day(11).click();
  const news = p.getByRole('alert').or(p.getByRole('status')).filter({ hasText: '“Dinner” clashes with a shift now' }).first();
  await news.waitFor();
  await day(11).click();
  await news.waitFor({ state: 'hidden', timeout: 2500 });
  ok(await names(11) === 'Off', 'the shift taken off again takes its message along');
  await day(11).click();
  await news.waitFor();
  await p.waitForTimeout(600);
  ok(await at() === was, 'Late over a dinner: a message says so, and no day moves');
  await shot(P, 'paint-clash');
  await p.getByRole('button', { name: 'View', exact: true }).first().click();
  await p.waitForTimeout(900);
  const seen = await card(P).getByRole('button').first().evaluate((el) => { const r = el.getBoundingClientRect(); const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return el.contains(e) || e === el; });
  ok(seen, 'View brings the card with the way out in front, not behind the tools');
  await shot(P, 'paint-card');

  await p.getByRole('button', { name: 'Repeat a rota' }).click();
  const sheet = p.getByRole('dialog');
  await sheet.getByRole('heading', { name: 'Repeat a rota' }).waitFor();
  ok((await sheet.locator('.paint-cycle-day').allInnerTexts()).join() === 'Early,Early,Off,Off', 'it starts from the saved four days, without the swap');
  ok(/2 days that look different now will be replaced/.test(await words(sheet)), `and says how many days it replaces (${await words(sheet)})`);
  await shot(P, 'repeat');
  await sheet.getByRole('button', { name: /^Repeat \d+ painted days/ }).click();
  await sheet.waitFor({ state: 'hidden' });
  ok(await names(5) === 'Early' && await names(11) === 'Off' && await names(13) === 'Early' && await names(17) === 'Early', 'both swaps are replaced, and none is copied');
  const rota = await p.evaluate(() => JSON.parse(localStorage.getItem('wcw-rota')));
  ok(JSON.stringify(rota.days) === JSON.stringify(cycle.map((x) => [x])), 'the saved rota is still the rota');
  await close(P);
}

/** Typed hours that make way for a shift, on a day with a plan: the message says what went and what it lands on. */
async function bothSaid(b, lang, width) {
  const P = await phone(b, data({ availability: [said('me', 'busy', 9, '08:00', '13:30')], events: [{ ...DINNER, start: ms(9, '19:00'), end: ms(9, '21:00') }] }), { lang, width }), { p } = P;
  await p.goto(B + '/app/paint');
  const day = p.locator('[data-day="2027-01-09"]'), mine = async () => (await stored(P)).availability.filter((a) => a.memberId === 'me').length;
  await day.waitFor();
  await p.locator('.paint-pot').nth(1).getByRole('button').first().click();
  await day.click();
  const keep = p.getByRole('button', { name: P.t('Keep both'), exact: true }).first(), told = p.getByRole('alert').or(p.getByRole('status')).filter({ hasText: P.t('“{plan}” clashes with a shift now', { plan: 'Dinner' }) }).first();
  await told.waitFor();
  await p.waitForTimeout(500);
  if (lang === 'en') ok(/^Late instead of 8:00–13:30\. “Dinner” clashes with a shift now\b/.test(await words(told)), `a shift that takes typed hours away and lands on a dinner: one message says both (${await words(told)})`);
  ok(await mine() === 1 && !(await cut(keep)) && !(await cut(told)), `${lang}: it fits a ${width} px phone, with its button`);
  await shot(P, `paint-both-${lang}`);
  await keep.click();
  await p.waitForTimeout(300);
  ok(await mine() === 2, 'and Keep both brings the typed hours back');
  await close(P);
}

/** 5. A plan and a poll are for the day their card names. */
async function named(b) {
  const saved = async (P, title) => { const e = (await stored(P)).events.find((x) => x.title === title); return e && `${new Date(e.start + 3600000).toISOString().slice(8, 16)} ${(e.end - e.start) / 3600000}h`; };
  const desk = { hasTouch: false, isMobile: false };
  const free = (d, from, d2, to) => ['me', 'sam'].map((m) => ({ ...said(m, 'free', d, from, to), end: ms(d2, to) }));
  // Saturday evening, and both are free until Sunday at ten.
  let P = await phone(b, data({ availability: free(2, '16:00', 3, '22:00') }), desk), { p } = P, sheet = p.getByRole('dialog');
  await p.clock.setFixedTime(new Date(ms(2, '19:10')));
  await p.goto(B + '/app');
  const next = p.getByTestId('countdown');
  await next.waitFor();
  ok(/Free together now Home Until Sun 22:00/.test(await words(next)), `Today: free now, until the next evening (${await words(next)})`);
  await next.getByRole('button', { name: 'Plan it' }).click();
  await sheet.getByLabel('What').first().fill('Pizza');
  await sheet.getByRole('button', { name: 'Add plan', exact: true }).click();
  await sheet.waitFor({ state: 'hidden' });
  ok(await saved(P, 'Pizza') === '02T19:15 2h', `its button plans tonight, not Sunday (${await saved(P, 'Pizza')})`);
  await close(P);

  // They usually meet at ten in the morning. Free from Tuesday evening to Wednesday noon.
  const coffee = (id, d) => ({ ...DINNER, id, title: 'Coffee', start: ms(d, '10:00'), end: ms(d, '12:00') });
  P = await phone(b, data({ availability: free(5, '18:00', 6, '12:00'), events: [coffee('c1', 1), coffee('c2', 2)] }), desk); p = P.p; sheet = p.getByRole('dialog');
  await p.goto(B + '/app/find-time');
  const first = p.locator('section[aria-labelledby="conf-h"]').getByRole('button', { name: 'Plan', exact: true }).first();
  await first.click();
  await sheet.getByLabel('What’s the plan?').fill('Film');
  ok(!(await sheet.getByTestId('plan-day').count()), 'Find time: Tuesday’s card opens with hours on Tuesday');
  await sheet.getByRole('button', { name: 'Add to calendar' }).click();
  await sheet.waitFor({ state: 'hidden' });
  ok(await saved(P, 'Film') === '05T18:00 2h', `and saves them there (${await saved(P, 'Film')})`);
  await close(P);

  // Free all Tuesday, Sam from six: an evening for both, and a longer time that waits for Sam.
  P = await phone(b, data({ availability: [said('me', 'free', 5, '08:00', '22:00'), said('sam', 'free', 5, '18:00', '22:00')] }), desk); p = P.p; sheet = p.getByRole('dialog');
  await p.goto(B + '/app/find-time');
  const box = p.getByRole('checkbox', { name: /Tue 5 Jan/ });
  await box.first().waitFor();
  ok(await box.count() === 2, 'two cards for one Tuesday');
  for (let i = 0; i < 2; i++) await box.nth(i).check();
  await p.getByRole('button', { name: 'Create a poll with 2 times' }).click();
  await sheet.getByRole('button', { name: /poll/i }).last().waitFor();
  ok(/18:00–20:00/.test(await words(sheet)) && /8:00–10:00/.test(await words(sheet)), `both ticked: a poll about two times (${await words(sheet)})`);
  await shot(P, 'poll-two');
  await close(P);
}

/** 320 px, five languages: the notes, the card, the message with two buttons and the repeat sheet. */
async function narrow(b, lang) {
  const list = [...both(6), said('sam', 'busy', 6, '12:00', '20:00'), said('me', 'busy', 6, '16:00', '19:00')];
  const P = await phone(b, data({ spaces: [HOME, CREW], activeSpaceId: null, availability: list, events: [DINNER, { ...DINNER, id: 'film', title: 'Film', start: ms(6, '12:30'), end: ms(6, '14:00') }] }), { lang, width: 320, rota: { kind: 'cycle', start: '2027-01-01', days: [['early'], ['off']], filledTo: '2027-02-13' } }), { p } = P;
  await p.goto(B + '/app');
  await card(P).waitFor();
  await p.waitForTimeout(400);
  ok(!(await cut(card(P))), `${lang}: the card fits`);
  await shot(P, `card-${lang}`);
  await p.goto(B + '/app/calendar?date=2027-01-06');
  await p.waitForSelector('main');
  await p.getByRole('button', { name: P.t('Add plan'), exact: true }).first().click();
  await p.getByRole('dialog').getByLabel(P.t('What')).first().fill('Test 13:00-14:00');
  const note = p.getByTestId('busy-note');
  await note.waitFor();
  await note.scrollIntoViewIfNeeded();
  await p.waitForTimeout(300);
  ok(!(await cut(note)) && await note.evaluate((el) => el.scrollWidth <= el.clientWidth + 1) && (await words(note)).includes(P.t('Busy then')), `${lang}: the note about busy hours fits`);
  await shot(P, `note-${lang}`);
  await p.goto(B + '/app');
  await card(P).waitFor();
  // The film first: nothing like it is free. Kept, the dinner is next.
  await card(P).getByRole('button', { name: P.t('Keep as is') }).click();
  await card(P).getByRole('button', { name: P.t('Move it') }).click();
  const share = p.getByRole('button', { name: P.t('Share the plan') }).first();
  await share.waitFor();
  await p.waitForTimeout(500);
  ok(!(await cut(share)) && !(await cut(p.getByRole('button', { name: P.t('Undo'), exact: true }).first())), `${lang}: the message holds Undo and Share`);
  await shot(P, `moved-${lang}`);
  await p.goto(B + '/app/paint');
  await p.getByRole('button', { name: P.t('Repeat a rota') }).click();
  const sheet = p.getByRole('dialog');
  await sheet.locator('.paint-cycle-day').first().waitFor();
  await p.waitForTimeout(500);
  ok(!(await cut(sheet)), `${lang}: the repeat sheet fits`);
  await shot(P, `repeat-${lang}`);
  await close(P);
}

(async () => {
  const b = await chromium.launch(WIDEST);
  const only = process.env.ONLY?.split(',');
  const step = async (name, f) => { if (!only || only.includes(name)) await f(); };
  await step('before', () => before(b));
  await step('after', () => after(b));
  await step('moved', () => moved(b));
  await step('paint', () => paint(b));
  await step('both', () => bothSaid(b, 'en', 390));
  for (const lang of ['uk', 'bg']) await step('both', () => bothSaid(b, lang, 320));
  await step('named', () => named(b));
  for (const lang of ['en', 'cs', 'pl', 'uk', 'bg']) await step('narrow', () => narrow(b, lang));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
