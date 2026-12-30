// WCW-252: what two people worked out on a free-time link is theirs: never lost, never asked twice, one clear next step.
//   reopen  The first link opened again after an answer shows the answer, on both phones, an edited link too.
//   step    One dark button at a time: send it back, then keep it; extras are below it and the count of controls is lower.
//   hours   The best time shows its hours, and Plan it names the two hours that go into the calendar file.
//   again   Kept again with the same person: the same space with the newer answer; a day painted by the hour stays as painted.
//   late    Less than two hours left tonight: Find time names the same best time as the link.
//   idea    What they picked on the link comes along into the first plan, wherever it is started.
//   later   The last version of a link wins: earlier ones lead to it, the address with them, and never bring older times back.
//   fixed   An answer to a link that was corrected since gets the sender's newest times, to be sent back.
//   copied  An answer that was only copied still says so after a reload.
//   room    Where the week can't be kept, the calendar is the dark button and the reason is there before the tap.
//   kept    Kept already: it says where, and the button goes there.
//   edit    A reload in the middle of "Edit my times" loses nothing.
//   name    The app's name is filled in on /t, and makes nobody else's link one's own.
//   words   Nothing cut at 320 px in five languages, light and dark.
//   BASE_URL=http://localhost:3000 node e2e/yours.cjs   (ONLY=reopen,step,…; ALL=1 goes on after a failure)
const { chromium, devices } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { quiet, WIDEST } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const DICT = { en: {} };
for (const l of ['cs', 'pl', 'uk', 'bg']) DICT[l] = JSON.parse(fs.readFileSync(path.join(__dirname, `../src/lib/i18n/messages/${l}.json`), 'utf8'));
const fails = [];
const ok = (c, m) => {
  if (c) return console.log('✓', m);
  if (!process.env.ALL) throw new Error('FAIL: ' + m);
  fails.push(m);
  console.log('✗', m);
};

/** Saturday 26 December 2026, ten in the morning in Prague, unless said otherwise. */
const at = (day, time = '10:00') => new Date(`${day}T${time}:00+01:00`);
async function phone(b, { lang = 'en', name = '', width = 390, height = 809, when = at('2026-12-26'), dark = false } = {}) {
  const ctx = await quiet(b, { ...devices['iPhone 13'], viewport: { width, height }, locale: 'en-GB', timezoneId: 'Europe/Prague', colorScheme: dark ? 'dark' : 'light', reducedMotion: 'reduce' });
  await ctx.route(/supabase\.co|posthog\.com|stripe\.com/, (r) => r.abort());
  await ctx.addInitScript(([lang, name]) => {
    try {
      if (!localStorage.getItem('wcw-prefs')) localStorage.setItem('wcw-prefs', JSON.stringify({ language: lang }));
      if (name && !localStorage.getItem('wcw-together-name')) localStorage.setItem('wcw-together-name', name);
    } catch {}
    Object.defineProperty(navigator, 'share', { configurable: true, value: async () => {} });
  }, [lang, name]);
  const p = await ctx.newPage();
  p.setDefaultTimeout(8000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.clock.setFixedTime(when);
  const t = (k, v = {}) => Object.entries(v).reduce((s, [x, y]) => s.replaceAll(`{${x}}`, y), DICT[lang][k] ?? k);
  return { ctx, p, errors, t };
}
const end = async (P) => { ok(!P.errors.length, `no page errors ${P.errors.join('; ')}`); await P.ctx.close(); };
/** A link as it is sent: people as [name, one hex digit a day, votes], 1 morning, 2 afternoon, 4 evening, 8 night. */
const linkOf = (people, ideas = [], week = '2026-12-26') => `${B}/t#2${Buffer.from(JSON.stringify([week, 'w', people, ideas])).toString('base64url')}`;
/** Opened from a chat: a page of its own. */
const open = async (P, url) => { await P.p.goto('about:blank'); await P.p.goto(url); await P.p.locator('.ft-main h1').waitFor(); await P.p.locator('.ft-fallback').waitFor({ state: 'detached' }); };
const button = (P, k, v) => P.p.getByRole('button', { name: P.t(k, v), exact: true });
const plan = (P) => P.p.getByRole('button', { name: P.t('Plan it: add to my calendar') });
const keepButton = (P) => P.p.getByRole('button', { name: P.t('Keep it in {brand}', { brand: 'WeCanWhen' }) });
const said = async (loc) => (await loc.innerText()).replace(/\u2060/g, '').replace(/\s+/g, ' ').trim();
const h1 = (P) => said(P.p.locator('h1'));
const linkIn = (P) => P.p.getByRole('textbox', { name: P.t('Link'), exact: true }).inputValue();
const shot = async (P, name, fullPage = false) => { if (SHOTS) { await P.p.waitForTimeout(400); await P.p.screenshot({ path: `${SHOTS}/yours-${name}.png`, fullPage }); } };
/** The dark buttons on the page, from the top. */
const dark = (P) => P.p.locator('main .btn:not(.secondary):not(.ghost)').evaluateAll((all) => all.filter((e) => e.offsetParent).map((e) => e.textContent.trim()));
/** Everything that can be tapped or filled in. */
const controls = (P) => P.p.locator('.ft :is(button, a[href], input, summary)').evaluateAll((all) => all.filter((e) => e.offsetParent && !e.closest('footer')).map((e) => (e.getAttribute('aria-label') || e.textContent.trim() || e.type)));
const data = (P) => P.p.evaluate(() => JSON.parse(localStorage.getItem('wcw-data-v1') || '{}'));

/** The questions answered with "Evenings". */
async function answer(P, link, name) {
  await open(P, link);
  await P.p.getByRole('button', { name: new RegExp(`^${P.t('Evenings')}`) }).click();
  await P.p.getByLabel(P.t('Your name')).fill(name);
  await button(P, 'Show our overlap').click();
  await P.p.getByTestId('best-bet').waitFor();
}
async function keep(P, link, name = 'Find time') {
  await open(P, link);
  await keepButton(P).click();
  await P.p.waitForURL(/\/app\/find-time/);
  await P.p.getByRole('heading', { name }).waitFor();
}

const STEPS = {
  async reopen(b) {
    // Ana's phone makes and sends a link, corrects it and sends that; Sam answers the corrected one.
    const A = await phone(b);
    await open(A, B + '/t');
    await A.p.locator('button.ft-cell').nth(2).click();
    await A.p.getByLabel('Your name').fill('Ana');
    await button(A, 'Get my link').click();
    const first = await linkIn(A);
    await button(A, 'Send the link').click();
    await button(A, 'Edit times').click();
    await A.p.locator('button.ft-cell').nth(14).click();
    await button(A, 'Update my link').click();
    const link = await linkIn(A);
    await button(A, 'Send the link').click();
    await A.p.waitForFunction(() => /"at"/.test(localStorage.getItem('wcw-together-sent') || ''));

    const S = await phone(b);
    await answer(S, link, 'Sam');
    const back = await linkIn(S);
    // Before it went back, and after.
    await open(S, link);
    ok(await h1(S) === '2 evenings together this week' && await button(S, 'Send it back').isVisible(), `Sam opens Ana’s link again: his answer and the result, still to be sent (${await h1(S)})`);
    if (await button(S, 'Send it back').count()) await button(S, 'Send it back').click();
    await S.p.waitForTimeout(200);
    await open(S, link);
    ok(await h1(S) === '2 evenings together this week' && !(await button(S, 'Send it back').count()), 'once it was sent, too: the result, and nobody is told to send it again');
    ok(await button(S, 'Edit my times').count() === 1, 'and his times can still be changed there');
    await shot(S, 'reopen-sam');

    await open(A, back);
    for (const [which, url] of [['her corrected link', link], ['the very first one', first]]) {
      await open(A, url);
      ok(await h1(A) === '2 evenings together this week', `Ana opens ${which} after the answer came: the result, not “Now send it to your person” (${await h1(A)})`);
      ok(!/Send it back|send the result back/i.test(await said(A.p.locator('main'))), 'she has the answer, so nothing tells her to send it back');
    }
    await plan(A).click();
    const after = await said(A.p.getByTestId('best-bet'));
    ok(/Added/.test(after) && !/Send the result back/.test(after), 'planned: “Added.”, without asking for what Sam has');
    await shot(A, 'reopen-ana');
    // Another link of Ana's that Sam hasn't answered is still a question.
    await open(S, linkOf([['Ana', '0404000', '0']]));
    ok(/wants to know/.test(await h1(S)), 'another link from Ana is asked as ever');
    // Preview keeps showing what the other person sees.
    await A.p.goto('about:blank');
    await A.p.goto(first.replace('/t#', '/t?preview=1#'));
    ok(await A.p.getByText('Preview: this is what they see.').isVisible(), 'See what they see is still their view');
    await end(A);
    await end(S);
  },

  async step(b) {
    const link = linkOf([['Alex', '4444444', '1']], ['Dinner']);
    const S = await phone(b);
    await answer(S, link, 'Sam');
    const before = await controls(S);
    ok((await dark(S)).join() === 'Send it back', `Sam has just answered: one dark button (${(await dark(S)).join(' | ')})`);
    ok(await button(S, 'Edit my times').count() === 1, 'Edit my times is there when there is a match');
    ok(!(await S.p.locator('.ft-install').count()), 'no Home Screen offer before anything is kept');
    await shot(S, 'step-1');
    await shot(S, 'step-1-all', true);
    await button(S, 'Send it back').click();
    await S.p.getByText('Sent just now.').waitFor();
    ok((await dark(S)).map((x) => x.trim()).join() === 'Keep it in WeCanWhen', `sent: now keeping it is the one dark button (${(await dark(S)).join(' | ')})`);
    const best = await S.p.getByTestId('best-until').boundingBox(), kept = await keepButton(S).boundingBox();
    ok(kept.y - (best.y + best.height) < 40 && kept.y > best.y, `right under the best time (${Math.round(kept.y - best.y - best.height)} px)`);
    ok(/It stays on this phone until you send an invite and Alex joins\./.test(await said(S.p.locator('main'))), 'and it says where it stays until Alex joins');
    ok(!/a private shared space/.test(await said(S.p.locator('main'))), 'nothing suggests that Alex has it already');
    await shot(S, 'step-2');
    await shot(S, 'step-2-all', true);
    console.log(`  controls of Sam’s result: ${before.length} before sending (${before.join(', ')}), ${(await controls(S)).length} after`);

    const A = await phone(b, { name: 'Alex' });
    await open(A, linkOf([['Alex', '4444444', '1'], ['Sam', '4444444', '1']], ['Dinner']));
    ok((await dark(A)).join() === 'Keep it in WeCanWhen', `Alex, who got the answer: one dark button (${(await dark(A)).join(' | ')})`);
    const order = await A.p.locator('main').evaluate((m) => ['.ft-keep', '[data-testid="best-bet"]', '#ft-card'].map((q) => m.querySelector(q)?.getBoundingClientRect().top));
    ok(order[0] < order[2], 'a picture to post comes after keeping it');
    await shot(A, 'step-alex-all', true);
    console.log(`  controls of Alex’s result: ${(await controls(A)).length} (${(await controls(A)).join(', ')})`);

    // Somebody whose name this phone doesn't know says who they are, and is told if they don't.
    const X = await phone(b);
    await open(X, linkOf([['Alex', '4444444', '1'], ['Sam', '4444444', '1']], ['Dinner']));
    await button(X, 'Already answered? See the result').click();
    await keepButton(X).click();
    ok(await X.p.locator('.ft-keep .error').innerText() === 'Pick which one is you.', 'an unknown phone asks which one is you');
    await button(X, 'Sam').click();
    await keepButton(X).click();
    await X.p.waitForURL(/\/app\/find-time/);
    ok((await data(X)).spaces.some((s) => s.name === 'Sam & Alex'), 'and keeps it as Sam');

    // The quick answers can be looked at, and say so.
    const Q = await phone(b);
    await open(Q, link);
    ok(await button(Q, 'Pick exact days instead').isVisible(), 'nothing marked yet: “Pick exact days instead”');
    await Q.p.getByRole('button', { name: /^Evenings/ }).click();
    await button(Q, 'Check the 7 times you marked').click();
    ok(await Q.p.locator('button.ft-cell[aria-pressed=true]').count() === 7, 'evenings marked: “Check the 7 times you marked” opens the week with them');
    for (const P of [S, A, X, Q]) await end(P);
  },

  async hours(b) {
    const file = async (P, tap) => {
      const [dl] = await Promise.all([P.p.waitForEvent('download'), tap.click()]);
      const ics = fs.readFileSync(await dl.path(), 'utf8');
      return ['DTSTART', 'DTEND'].map((k) => new RegExp(`${k}[^:]*:(\\S+)`).exec(ics)[1]).join(' ');
    };
    const both = (bits) => linkOf([['Alex', bits, '1'], ['Sam', bits, '1']], ['Dinner']);
    for (const [what, bits, window, two, dates] of [
      ['one evening', '0040000', '18:00–0:00', '18:00–20:00', '20261228T170000Z 20261228T190000Z'],
      ['a morning', '0010000', '6:00–12:00', '10:00–12:00', '20261228T090000Z 20261228T110000Z'],
      ['a whole day', '0070000', '6:00–0:00', '18:00–20:00', '20261228T170000Z 20261228T190000Z'],
      ['an evening and all of the next day', '00c7000', '18:00–0:00', '18:00–20:00', '20261228T170000Z 20261228T190000Z'],
    ]) {
      const P = await phone(b, { name: 'Alex' });
      await open(P, both(bits));
      const best = await said(P.p.getByTestId('best-bet'));
      ok(best.includes(window) && best.includes('In 2 days'), `${what}: the best time shows its hours, ${window} (${best.slice(0, 80)})`);
      ok((await said(plan(P))).includes(two), `${what}: Plan it names ${two} before the tap (${await said(plan(P))})`);
      const got = await file(P, plan(P));
      ok(got === dates, `${what}: and exactly those go into the calendar (${got})`);
      await end(P);
    }
    // One that is running starts at the next quarter hour, and the other times say theirs too.
    const R = await phone(b, { name: 'Alex', when: at('2026-12-26', '19:20') });
    await open(R, both('4400000'));
    ok(/19:30–0:00/.test(await said(R.p.getByTestId('best-bet'))) && (await said(plan(R))).includes('19:30–21:30'), `a time that is running: ${await said(plan(R))}`);
    const other = R.p.locator('.ft-windows li').first();
    ok(/18:00–20:00/.test(await said(other)), `another good time names its hours: ${await said(other)}`);
    ok(await file(R, other.getByRole('button')) === '20261227T170000Z 20261227T190000Z', 'and exactly those are added');
    await end(R);
  },

  async again(b) {
    const P = await phone(b, { name: 'Sam' });
    await keep(P, linkOf([['Alex', '4040000', '1'], ['Sam', '4040000', '1']], ['Dinner']));
    const one = await data(P), id = one.spaces.find((s) => s.kind === 'couple').id;
    const alex = one.spaces.find((s) => s.id === id).members.find((m) => m.name === 'Alex').id;
    // Sunday is painted by the hour meanwhile, by Sam.
    await P.p.evaluate(([id, start, end]) => {
      const s = JSON.parse(localStorage.getItem('wcw-data-v1'));
      s.availability = s.availability.flatMap((a) => (a.memberId !== 'me' || a.end <= start || a.start >= end ? [a] : [a.start < start && { ...a, end: start }, a.end > end && { ...a, id: a.id + 'x', start: end }].filter(Boolean)));
      s.availability.push({ id: 'shift', spaceId: id, memberId: 'me', status: 'busy', start: start + 3600_000, end: start + 9 * 3600_000 });
      localStorage.setItem('wcw-data-v1', JSON.stringify(s));
    }, [id, at('2026-12-27', '06:00').getTime(), at('2026-12-28', '06:00').getTime()]);
    // Both changed their minds: Monday evening is out, Wednesday evening is in.
    const newer = linkOf([['alex', '4400400', '1'], ['Sam', '4400400', '1']], ['Dinner']);
    await open(P, newer);
    ok(/Your times go into/.test(await said(P.p.locator('.ft-keep'))), `the card says where they go: ${await said(P.p.locator('.ft-keep'))}`);
    await keep(P, newer);
    const two = await data(P);
    ok(two.spaces.filter((s) => s.kind !== 'personal').length === 1 && two.activeSpaceId === id, `kept again with Alex: still one space (${two.spaces.map((s) => s.name).join(', ')})`);
    const day = (s, who, iso) => s.availability.filter((a) => a.spaceId === id && a.memberId === who && a.end > at(iso, '06:00').getTime() && a.start < at(iso, '06:00').getTime() + 86_400_000);
    const free = (s, who, iso) => day(s, who, iso).some((a) => a.status === 'free' && a.start <= at(iso, '18:00').getTime() && a.end >= at(iso, '23:00').getTime());
    ok(!free(two, 'me', '2026-12-28') && free(two, 'me', '2026-12-30') && !free(two, alex, '2026-12-28') && free(two, alex, '2026-12-30') && free(two, alex, '2026-12-27'), 'with the newer answer of both, in place of the older one');
    ok(day(two, 'me', '2026-12-27').map((a) => a.id).join() === 'shift', 'the day Sam painted by the hour stays as he painted it');
    const starts = two.availability.map((a) => `${a.memberId} ${a.start}`);
    ok(new Set(starts).size === starts.length, 'nothing is there twice');
    // Two later weeks: the Free plan's spaces aren't used up by one couple.
    for (const week of ['2027-01-02', '2027-01-09']) {
      await P.p.clock.setFixedTime(at(week));
      await keep(P, linkOf([['Alex', '4400000', '1'], ['Sam', '4400000', '1']], ['Dinner'], week));
    }
    const four = await data(P);
    ok(four.spaces.filter((s) => s.kind !== 'personal').length === 1 && free(four, 'me', '2027-01-09'), 'kept four times: one space, with every week in it');
    // Somebody else is somebody else.
    await keep(P, linkOf([['Kim', '4400000', '1'], ['Sam', '4400000', '1']], ['Dinner'], '2027-01-09'));
    ok((await data(P)).spaces.filter((s) => s.kind !== 'personal').map((s) => s.name).join() === 'Sam & Alex,Sam & Kim', 'another person gets a space of their own');
    await end(P);
  },

  async late(b) {
    for (const time of ['20:00', '22:05', '22:50']) {
      const P = await phone(b, { name: 'Sam', when: at('2026-12-26', time) });
      await keep(P, linkOf([['Alex', '4444444', '1'], ['Sam', '4444444', '1']], ['Dinner']));
      const best = P.p.getByTestId('carried-best');
      ok(await best.count() === 1 && /Sat 26 Dec/.test(await said(best)), `${time}: Find time names tonight, as the link does (${await best.count() ? await said(best) : 'no best time'})`);
      const all = await P.p.locator('section[aria-labelledby="conf-h"] input[type=checkbox]').count();
      ok(all === 7, `${time}: and lists all 7 evenings (${all})`);
      const box = await best.boundingBox(), grid = await P.p.locator('.avail').boundingBox();
      ok(box && box.y < grid.y && box.y + box.height < 700, `${time}: above the week, on the first screen (${Math.round(box?.y ?? -1)})`);
      if (time !== '20:00') await shot(P, `late-${time.replace(':', '')}`);
      await end(P);
    }
    // With less than an hour left it isn't named at all.
    const P = await phone(b, { name: 'Sam', when: at('2026-12-26', '23:10') });
    await open(P, linkOf([['Alex', '4400000', '1'], ['Sam', '4400000', '1']], ['Dinner']));
    ok(/Sun evening/.test(await said(P.p.getByTestId('best-bet'))), 'under an hour left: tomorrow evening is the best time');
    await end(P);
  },

  async idea(b) {
    const link = linkOf([['Alex', '4444444', '1'], ['Sam', '4444444', '1']], ['Dinner']);
    const what = (P) => P.p.getByRole('dialog').getByRole('textbox', { name: 'What' });
    const P = await phone(b, { name: 'Sam' });
    await keep(P, link);
    await P.p.locator('nav').getByRole('link', { name: 'Today' }).click();
    await P.p.getByTestId('countdown').getByRole('button', { name: 'Plan it' }).click();
    await what(P).waitFor();
    ok(await what(P).inputValue() === 'Dinner', `Plan it on Today knows what it is for (“${await what(P).inputValue()}”)`);
    await shot(P, 'idea-today');
    await P.p.getByRole('dialog').getByRole('button', { name: 'Add plan' }).click();
    await P.p.getByRole('dialog').waitFor({ state: 'detached' });
    const saved = (await data(P)).events[0];
    ok(saved.title === 'Dinner' && saved.start === at('2026-12-26', '18:00').getTime() && saved.end === at('2026-12-26', '20:00').getTime(), 'saved as Dinner, tonight 18:00–20:00');
    await P.p.getByTestId('countdown').waitFor();
    await P.p.goto(B + '/app/find-time');
    await P.p.getByRole('button', { name: 'Plan', exact: true }).first().click();
    ok(await what(P).inputValue() === '', 'the next plan starts empty: the idea was for the first one');
    await end(P);
    // From Find time, best time at the top, two hours of it filled in.
    const F = await phone(b, { name: 'Sam' });
    await keep(F, linkOf([['Alex', '7000000', '1'], ['Sam', '7000000', '1']], ['Dinner']));
    await F.p.getByTestId('carried-best').getByRole('button', { name: 'Plan' }).click();
    ok(await what(F).inputValue() === 'Dinner' && /18:00/.test(await F.p.getByRole('dialog').getByRole('textbox', { name: 'From' }).inputValue()), 'and on Find time: Dinner, at the hours the link named');
    await F.p.getByRole('dialog').getByRole('button', { name: 'Add to calendar' }).click();
    await F.p.getByTestId('carried-best').waitFor({ state: 'detached' });
    ok(true, 'planned, the best time makes way');
    await end(F);
  },

  async later(b) {
    const ana = (bits) => ['Ana', bits, '0'];
    const first = linkOf([ana('0040400')]);
    const S = await phone(b);
    await answer(S, first, 'Sam');
    const his = await linkIn(S);
    await button(S, 'Send it back').click();
    // Ana changes her times on her phone: Monday is out.
    const A = await phone(b, { name: 'Ana' });
    await open(A, his);
    await button(A, 'Edit my times').click();
    await A.p.locator('button.ft-cell').nth(10).click();
    await button(A, 'Show our overlap').click();
    await A.p.getByTestId('best-bet').waitFor();
    const changed = await linkIn(A);
    ok(changed !== his && await A.p.evaluate(() => location.href) === changed, 'Ana’s changed link is the address too');
    await button(A, 'Send it back').click();
    await open(A, his);
    ok(await linkIn(A) === changed || !/Mon/.test(await said(A.p.getByTestId('best-bet'))), `Ana opens Sam’s first answer again: her changed times (${await said(A.p.getByTestId('best-bet'))})`);
    await end(A);

    await keep(S, changed);
    const anas = async () => { const d = await data(S), sp = d.spaces.find((x) => x.kind === 'couple'), m = sp.members.find((x) => x.name === 'Ana').id; return d.availability.filter((a) => a.memberId === m && a.status === 'free').map((a) => new Date(a.start).getUTCDate()).join(); };
    ok(await anas() === '30', `Sam keeps it: Ana is free on Wednesday (${await anas()})`);
    for (const [which, url] of [['Ana’s very first link', first], ['his own first answer', his]]) {
      await open(S, url);
      ok(/Wed evening/.test(await said(S.p.getByTestId('best-bet'))) && await S.p.evaluate(() => location.href) === changed, `Sam opens ${which} again: the last version, also in the address (${await said(S.p.getByTestId('best-bet'))})`);
      const [box, depth] = [await linkIn(S), await S.p.evaluate(() => history.length)];
      ok(box === changed, 'and it is the link that would be shared');
      await S.p.reload();
      await S.p.getByTestId('best-bet').waitFor();
      ok(await linkIn(S) === changed && await S.p.evaluate(() => history.length) === depth, 'a reload changes nothing');
      await S.p.goBack();
      ok(await S.p.evaluate(() => location.href) === 'about:blank', 'one step back leaves it');
    }
    await open(S, first);
    await button(S, 'Open the space').click();
    await S.p.waitForURL(/\/app\/find-time/);
    ok(await anas() === '30' && (await data(S)).spaces.filter((x) => x.kind !== 'personal').length === 1, 'nothing brought Monday back');
    await end(S);
  },

  async fixed(b) {
    const E = await phone(b);
    await open(E, B + '/t');
    for (const i of [10, 18]) await E.p.locator('button.ft-cell').nth(i).click();
    await E.p.getByLabel('Your name').fill('Eva');
    await button(E, 'Get my link').click();
    const first = await linkIn(E);
    await button(E, 'Send the link').click();
    await button(E, 'Edit times').click();
    await E.p.locator('button.ft-cell').nth(10).click();
    await button(E, 'Update my link').click();
    await button(E, 'Send the link').click();
    const F = await phone(b);
    await answer(F, first, 'Fin');
    const back = await linkIn(F);
    await end(F);
    await open(E, back);
    const best = await said(E.p.getByTestId('best-bet'));
    ok(/Wed evening/.test(best) && !/Mon/.test(best), `Fin answered Eva’s first link: her newest times count (${best})`);
    ok(/Fin can’t see this until you send it back\./.test(best) && (await dark(E)).join() === 'Send it back', 'and Fin doesn’t have them yet, so it says to send it back');
    await shot(E, 'fixed', true);
    const now = await linkIn(E);
    await button(E, 'Send it back').click();
    for (const url of [back, first]) { await open(E, url); ok(await linkIn(E) === now && !(await button(E, 'Send it back').count()), 'opened again: that same one, sent'); }
    await end(E);
  },

  async copied(b) {
    const S = await phone(b);
    await S.ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
    await answer(S, linkOf([['Ana', '0040400', '0']]), 'Sam');
    await button(S, 'Copy').click();
    await S.p.getByText('Link copied. Paste it into your chat.').first().waitFor();
    const before = (await dark(S)).join();
    await S.p.reload();
    await S.p.getByTestId('best-bet').waitFor();
    ok(await button(S, 'Send it back').isVisible() && await S.p.getByText('Link copied. Paste it into your chat.').isVisible(), 'copied, then a reload: “Send it back” and the note are still there');
    ok((await dark(S)).join() === before && before === 'Keep it in WeCanWhen', `and one dark button, as before (${before})`);
    await shot(S, 'copied');
    await button(S, 'Send it back').click();
    await S.p.getByText('Sent just now.').waitFor();
    await S.p.reload();
    await S.p.getByTestId('best-bet').waitFor();
    ok(!(await button(S, 'Send it back').count()), 'sent through the share sheet: nothing left to send');
    await end(S);
  },

  async room(b) {
    const five = linkOf(['Ana', 'Sam', 'Kim', 'Leo', 'Mia'].map((n) => [n, '0040400', '0']));
    const P = await phone(b, { name: 'Ana', width: 320, height: 640 });
    await open(P, five);
    ok((await dark(P)).length === 1 && /^Plan it/.test((await dark(P))[0]) && !(await keepButton(P).count()), `five people: the calendar is the dark button (${(await dark(P)).join(' | ')})`);
    ok(/holds up to 4 people and this week has 5/.test(await said(P.p.locator('.ft-keep'))) && !/It stays on this phone/.test(await said(P.p.locator('main'))), 'and it says why the week can’t be kept');
    await shot(P, 'room-five', true);
    for (const n of ['Sam', 'Kim']) await keep(P, linkOf([['Ana', '0040400', '0'], [n, '0040400', '0']]));
    await open(P, linkOf([['Ana', '0040400', '0'], ['Lee', '0040400', '0']]));
    ok((await dark(P)).length === 1 && /^Plan it/.test((await dark(P))[0]) && /Free includes 2 shared spaces/.test(await said(P.p.locator('.ft-keep'))), 'no room for a third space: the same, with the reason');
    await shot(P, 'room-spaces', true);
    await P.p.locator('.ft-keep').getByRole('link', { name: 'Your spaces' }).click();
    await P.p.waitForURL(/\/app\/spaces/);
    ok(true, 'and the way to the spaces');
    await end(P);
  },

  async kept(b) {
    const link = linkOf([['Ana', '0040400', '1'], ['Sam', '0040400', '1']], ['Dinner']);
    const P = await phone(b, { name: 'Ana' });
    await keep(P, link);
    ok(await P.p.getByRole('link', { name: 'Paint my days' }).evaluate((e) => e.className) === await P.p.getByRole('link', { name: 'Ask with a link' }).evaluate((e) => e.className), 'her days are filled in: painting them isn’t the dark button');
    await open(P, link);
    const card = await said(P.p.locator('.ft-keep'));
    ok(/Kept in “Ana & Sam”\./.test(card) && !(await keepButton(P).count()) && (await dark(P)).join() === 'Open the space', `opened again: ${card}`);
    await shot(P, 'kept');
    await button(P, 'Open the space').click();
    await P.p.getByTestId('carried-best').getByRole('button', { name: 'Plan' }).click();
    const sheet = P.p.getByRole('dialog');
    ok(await sheet.getByRole('textbox', { name: 'What' }).inputValue() === 'Dinner', 'from there the plan still knows it is dinner');
    await sheet.getByRole('button', { name: 'Add to calendar' }).click();
    await P.p.getByTestId('carried-best').waitFor({ state: 'detached' });
    await open(P, link);
    ok(/Kept in “Ana & Sam”\./.test(await said(P.p.locator('.ft-keep'))) && (await dark(P)).join() === 'See it in the calendar', `planned: the button says so (${(await dark(P)).join(' | ')})`);
    await button(P, 'See it in the calendar').click();
    await P.p.waitForURL(/\/app\/calendar\?date=2026-12-28/);
    await P.p.getByText('Dinner').first().waitFor();
    ok(true, 'and leads to the plan');
    await end(P);
    // Nothing of one's own on these days yet: there painting is the way to start.
    const N = await phone(b, { name: 'Ana' });
    await keep(N, link);
    await N.p.evaluate(() => { const s = JSON.parse(localStorage.getItem('wcw-data-v1')); s.availability = []; localStorage.setItem('wcw-data-v1', JSON.stringify(s)); });
    await N.p.goto(B + '/app/find-time');
    ok(await N.p.getByRole('link', { name: 'Paint my days' }).evaluate((e) => e.className) !== await N.p.getByRole('link', { name: 'Ask with a link' }).evaluate((e) => e.className), 'with nothing marked it is');
    await end(N);
  },

  async edit(b) {
    const S = await phone(b);
    await answer(S, linkOf([['Ana', '4444444', '1']], ['Dinner']), 'Sam');
    await button(S, 'Send it back').click();
    await S.p.getByText('Sent just now.').waitFor();
    const link = await linkIn(S), marked = () => S.p.locator('button.ft-cell[aria-pressed=true]').count();
    await button(S, 'Edit my times').click();
    const was = await marked();
    for (const i of [0, 4, 8]) await S.p.locator('button.ft-cell').nth(i + 4).click();
    ok(await marked() === was + 3, `three more marked (${was} + 3)`);
    await S.p.reload();
    await S.p.locator('button.ft-cell').first().waitFor();
    ok(await h1(S) === 'Change your times' && await marked() === was + 3, 'a reload in the middle: still there');
    await shot(S, 'edit');
    await button(S, 'Back to the result').click();
    await S.p.reload();
    await S.p.getByTestId('best-bet').waitFor();
    ok(await linkIn(S) === link, 'left without changing: a reload shows the result');
    await button(S, 'Edit my times').click();
    ok(await marked() === was, 'and the times as they were');
    await S.p.locator('button.ft-cell').nth(4).click();
    await S.p.reload();
    await button(S, 'Show our overlap').click();
    await S.p.getByTestId('best-bet').waitFor();
    ok(await linkIn(S) !== link && await button(S, 'Send it back').isVisible(), 'finished after a reload: changed, and to be sent back');
    await S.p.reload();
    await S.p.getByTestId('best-bet').waitFor();
    ok(await button(S, 'Send it back').isVisible(), 'done means done: a reload shows the result');
    await end(S);
  },

  async name(b) {
    const P = await phone(b);
    // Somebody who uses the app and never made a link: a week was kept here as Ana, and /t has forgotten her.
    await open(P, linkOf([['Ana', '0040400', '0'], ['Sam', '0040400', '0']]));
    await button(P, 'Already answered? See the result').click();
    await button(P, 'Ana').click();
    await keepButton(P).click();
    await P.p.waitForURL(/\/app\/find-time/);
    const forget = () => P.p.evaluate(() => localStorage.removeItem('wcw-together-name'));
    await forget();
    const field = P.p.getByLabel('Your name');
    await open(P, B + '/t');
    ok(await field.inputValue() === 'Ana', `/t fills in the app’s name (${await field.inputValue()})`);
    await open(P, linkOf([['Zoe', '0040400', '0']]));
    ok(await field.inputValue() === 'Ana', 'and so does a link that is answered');
    await open(P, linkOf([['Ana', '0404000', '0']]));
    ok(/Ana wants to know/.test(await h1(P)) && await field.inputValue() === '', 'a link from another Ana is still a question, without a name that is taken');
    await P.p.evaluate(() => localStorage.setItem('wcw-together-name', 'Annie'));
    await open(P, B + '/t');
    ok(await field.inputValue() === 'Annie', 'the name given on a link wins');
    await end(P);
  },

  async words(b) {
    for (const lang of ['en', 'cs', 'pl', 'uk', 'bg']) {
      for (const isDark of lang === 'en' || lang === 'uk' ? [false, true] : [false]) {
        const P = await phone(b, { lang, width: 320, height: 640, dark: isDark });
        const tag = `${lang} 320${isDark ? ' dark' : ''}`;
        const cut = async (when) => {
          const bad = await P.p.evaluate(() => [
            ...(document.documentElement.scrollWidth > innerWidth ? ['the page is wider than the phone'] : []),
            // By the words themselves: a chip's larger touch area counts into its scrollWidth.
            ...[...document.querySelectorAll('main :is(.btn, .chip, .ft-linkbtn, .ft-muted, .ft-bestbet-when, li span, h1, h2)')].filter((e) => {
              if (!e.offsetParent || !e.textContent.trim()) return false;
              const words = document.createRange(), box = e.getBoundingClientRect();
              words.selectNodeContents(e);
              const w = words.getBoundingClientRect();
              return w.right > Math.min(box.right, innerWidth) + 1 || w.left < box.left - 1 || w.bottom > box.bottom + parseFloat(getComputedStyle(e).fontSize) / 4; // a tight heading's letters hang out of its lines
            }).map((e) => e.textContent.trim()),
            ...[...document.querySelectorAll('main :is(button, a[href])')].filter((e) => e.offsetParent && e.getBoundingClientRect().height < 44).map((e) => `under 44 px: ${e.textContent.trim()}`),
          ]);
          ok(!bad.length, `${tag}, ${when}: nothing is cut ${bad.join(' | ')}`);
        };
        await open(P, linkOf([['Alexandra', '4c44444', '1']], ['Dinner']));
        await P.p.getByRole('button', { name: new RegExp(`^${P.t('Evenings')}`) }).click();
        await cut('answering');
        await P.p.getByLabel(P.t('Your name')).fill('Sam');
        await button(P, 'Show our overlap').click();
        await P.p.getByTestId('best-bet').waitFor();
        await cut('answered');
        await shot(P, `words-${lang}${isDark ? '-dark' : ''}-1`);
        await button(P, 'Send it back').click();
        await P.p.getByText(P.t('Sent just now.')).waitFor();
        await cut('sent');
        await shot(P, `words-${lang}${isDark ? '-dark' : ''}-2`, true);
        if (lang !== 'en') ok(!/It stays|until you|Your times go/.test(await said(P.p.locator('main'))), `${tag}: no English left`);
        await keepButton(P).click();
        await P.p.waitForURL(/\/app\/find-time/);
        await P.p.getByTestId('carried-best').waitFor();
        ok(await P.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${tag}: Find time is no wider than the phone`);
        ok(await P.p.getByTestId('carried-best').evaluate((el) => { const box = el.getBoundingClientRect(); return [...el.querySelectorAll('*')].every((x) => x.getBoundingClientRect().right <= box.right + 0.5); }), `${tag}: and the best time’s button is all there`);
        await shot(P, `words-${lang}${isDark ? '-dark' : ''}-3`);
        // Kept, kept again with newer times, and too many people to keep.
        const two = (bits) => linkOf([['Alexandra', bits, '1'], ['Sam', bits, '1']], ['Dinner']);
        await keep(P, two('0040400'), P.t('Find time'));
        await keep(P, two('0040000'), P.t('Find time'));
        for (const [when, url, text] of [['kept', two('0040000'), 'Kept in “{space}”.'], ['kept since', two('0040400'), '“{space}” already has newer times for these days.'], ['too many', linkOf(['Sam', 'Ana', 'Kim', 'Leo', 'Mia'].map((n) => [n, '0040400', '1']), ['Dinner']), 'A Free space holds up to {cap} people and this week has {n}. Keep using the link with everyone, or start a space with fewer people.']]) {
          await open(P, url);
          ok((await said(P.p.locator('.ft-keep'))).includes(P.t(text, { space: 'Sam & Alexandra', cap: 4, n: 5 })), `${tag}, ${when}: ${await said(P.p.locator('.ft-keep'))}`);
          await cut(when);
          await shot(P, `words-${lang}${isDark ? '-dark' : ''}-${when.replace(' ', '-')}`);
        }
        await end(P);
      }
    }
  },
};

(async () => {
  const b = await chromium.launch(WIDEST);
  for (const k of process.env.ONLY?.split(',') ?? Object.keys(STEPS)) {
    console.log(`— ${k}`);
    try { await STEPS[k](b); } catch (e) { if (!process.env.ALL) throw e; fails.push(`${k}: ${e.message.split('\n')[0]}`); console.log('✗', k, e.message.split('\n').slice(0, 3).join(' ')); }
  }
  await b.close();
  if (fails.length) { console.error(`\nFAIL (${fails.length})`); process.exit(1); }
})().catch((e) => { console.error(e); process.exit(1); });
