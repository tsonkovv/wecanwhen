// WCW-248: the three high findings of the mobile audit of 26 December 2026, as somebody meets them.
//   1. A copied link says "Copied", never "Sent": on the link screen, after an answer, and on /t later on. Sharing it
//      says "Sent". Once they answered, "See our overlap" opens the link that came back.
//   2. No time together leads on: "Compare next week" with your own times on the grid, looked at before anything is
//      sent, or "Edit my times"; the picture to post is further down.
//   3. Closing a poll asks when votes are missing or something is planned then, can be undone at once and opened
//      again later; the plan it made goes and comes back with it.
//   4. Somebody else closed the poll while the question stood open: it says with what, and Undo isn't offered. Opened
//      again after its closing date, a poll can be voted on, and its plan goes though the poll had forgotten it (WCW-251).
//   5. What a second reading found on /t (WCW-251): a link works until its last marked time (over); an answer that wasn't
//      sent is one step back from the next week, which carries your own votes (later); two links of a day are two (pair);
//      "can't see this until you send it back" and "me" belong to the phone that answered (mine); an idea still in its box
//      goes along, and tonight's night isn't tomorrow (small).
//   What these say fits a 320 px phone in five languages.
//   BASE_URL=http://localhost:3000 node e2e/recover.cjs   (ONLY=copied,none,over,later,pair,last,mine,small,polls,again,words)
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

// Saturday 26 December 2026, ten in the morning in Prague.
const at = (day, time = '10:00') => new Date(`2026-12-${day}T${time}:00+01:00`);
async function phone(b, { lang = 'en', width = 390, height = 780, when = at(26), share = false, runs = false } = {}) {
  const ctx = await quiet(b, { ...devices['iPhone 13'], viewport: { width, height }, locale: 'en-GB', timezoneId: 'Europe/Prague' });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  await ctx.route(/supabase\.co|posthog\.com|stripe\.com/, (r) => r.abort());
  await ctx.addInitScript(([lang, share]) => {
    if (!localStorage.getItem('wcw-prefs')) localStorage.setItem('wcw-prefs', JSON.stringify({ language: lang }));
    window.__shared = [];
    // A share sheet that takes what it is given, or none at all, as on a desktop.
    Object.defineProperty(navigator, 'share', { configurable: true, value: share ? async (d) => { window.__shared.push(d); } : undefined });
  }, [lang, share]);
  const p = await ctx.newPage();
  p.setDefaultTimeout(15000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  // A clock that isn't the real one stops a dialog on its way in: polls, where no day matters, go by the real one.
  if (!runs) await p.clock.setFixedTime(when);
  const t = (k, v = {}) => Object.entries(v).reduce((s, [x, y]) => s.replace(`{${x}}`, y), DICT[lang][k] ?? k);
  return { ctx, p, errors, t };
}
const button = (P, k, v) => P.p.getByRole('button', { name: P.t(k, v), exact: true });
/** With the two hours it puts there under it (WCW-252). */
const planIt = (P) => P.p.getByRole('button', { name: P.t('Plan it: add to my calendar') });
const text = (P, k, v) => P.p.getByText(P.t(k, v), { exact: true });
const h1 = (P) => P.p.locator('h1').innerText();
const cells = (P) => P.p.locator('button.ft-cell');
const pressed = (P) => cells(P).evaluateAll((all) => all.flatMap((c, i) => (c.getAttribute('aria-pressed') === 'true' ? [i] : [])));
const linkBox = (P) => P.p.getByRole('textbox', { name: P.t('Link'), exact: true });
const said = async (loc) => (await loc.innerText()).replace(/\u2060/g, '').replace(/\s+/g, ' ');
const shot = async (P, name) => { if (SHOTS) { await P.p.waitForTimeout(400); await P.p.screenshot({ path: `${SHOTS}/recover-${name}.png` }); } };
const fits = (P) => P.p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const quietEnd = (P) => { ok(!P.errors.length, `no page errors (${P.errors.join('; ')})`); return P.ctx.close(); };
const inLink = (url) => {
  const [v, body] = [url.split('#')[1][0], JSON.parse(Buffer.from(url.split('#')[1].slice(1), 'base64url').toString('utf8'))];
  return v === '1' ? { week: body[0], people: body[1] } : { week: body[0], span: body[1], people: body[2], ideas: body[3] };
};

async function makeLink(P, name, marks) {
  await P.p.goto(B + '/t');
  await P.p.locator('form.ft-form').waitFor();
  for (const i of marks) await cells(P).nth(i).click();
  await P.p.getByLabel(P.t('Your name')).fill(name);
  await button(P, 'Get my link').click();
  await linkBox(P).waitFor();
  return linkBox(P).inputValue();
}
async function answer(P, link, name, marks) {
  await P.p.goto(link);
  // Asked by the same person about the same days once before: the times are filled in, day by day (WCW-263).
  const filled = P.p.getByTestId('filled-in'), exact = button(P, 'Pick exact days instead');
  await filled.or(exact).first().waitFor();
  if (await filled.count()) for (const i of await pressed(P)) await cells(P).nth(+i).click();
  else await exact.click();
  for (const i of marks) await cells(P).nth(i).click();
  await P.p.getByLabel(P.t('Your name')).fill(name);
  await button(P, 'Show our overlap').click();
  await P.p.locator('.ft-keep').waitFor();
}

// ---------- 1. copied ----------

async function copied(b) {
  const A = await phone(b);
  const link = await makeLink(A, 'Ana', [6, 14]);
  await button(A, 'Copy').click();
  await text(A, 'Link copied. Paste it into your chat.').waitFor();
  ok(!(await A.p.getByText(/\bSent\b/).count()), 'a copied link: “Link copied. Paste it into your chat.”, nothing about sent');
  const card = A.p.getByTestId('link-status');
  await A.p.goto(B + '/t');
  await card.waitFor();
  const first = await said(card);
  ok(/^Your link is ready Copied Answered Copied just now\. Paste it into your chat if you haven’t yet\./.test(first) && !/Sent|Send again/.test(first), `later on /t: ${first}`);
  ok(await card.locator('li.is-done').innerText() === 'Copied' && await button(A, 'Send the link').isVisible(), 'its one done step is Copied, and the button sends it');
  await shot(A, 'copied');
  await A.p.clock.setFixedTime(at(27, '11:30'));
  await A.p.reload();
  await card.waitFor();
  const day = await said(card);
  ok(/Copied 1 day ago\./.test(day) && !/No answer yet|Nudge|Sent/.test(day), 'a day later: no nudge about a link that may never have been pasted');

  // Through the share sheet it is sent, from then on.
  await A.p.evaluate(() => Object.defineProperty(navigator, 'share', { configurable: true, value: async (d) => { window.__shared.push(d); } }));
  await button(A, 'Send the link').click();
  await A.p.getByRole('heading', { name: 'Waiting on your link' }).waitFor();
  const sent = await said(card);
  ok(/Sent just now\./.test(sent) && !/Copied/.test(sent) && await button(A, 'Send again').isVisible(), 'shared: “Sent just now.”, Send again');
  ok((await A.p.evaluate(() => window.__shared[0].url)) === link, 'and it was the same link');

  // Closing the sheet sends nothing, and says nothing.
  const X = await phone(b);
  await makeLink(X, 'Ana', [6]);
  await X.p.evaluate(() => Object.defineProperty(navigator, 'share', { configurable: true, value: async () => { throw new DOMException('no', 'AbortError'); } }));
  await button(X, 'Send the link').click();
  await X.p.goto(B + '/t');
  await X.p.locator('form.ft-form').waitFor();
  ok(!(await X.p.getByTestId('link-status').count()), 'a share sheet that was closed leaves no “Sent” behind');
  await quietEnd(X);

  // Whoever answers: the same words.
  const S = await phone(b);
  await answer(S, link, 'Sam', [6]);
  const note = S.p.getByTestId('send-note');
  ok(await note.innerText() === 'Ana can’t see this until you send it back.', 'an answer isn’t back until it is sent');
  await button(S, 'Copy').click();
  await S.p.waitForFunction(() => /copied/i.test(document.querySelector('[data-testid="send-note"]').textContent));
  ok(await note.innerText() === 'Link copied. Paste it into your chat.' && !(await S.p.getByText('Sent just now.').count()), 'copied: pasting it is still to do');
  await S.p.evaluate(() => Object.defineProperty(navigator, 'share', { configurable: true, value: async () => {} }));
  await button(S, 'Send it back').click();
  await S.p.waitForFunction(() => /Sent just now/.test(document.querySelector('[data-testid="send-note"]').textContent));
  ok(true, 'shared: “Sent just now.”');
  const back = await linkBox(S).inputValue();
  await quietEnd(S);

  // Once the answer was opened, the card leads to it, not to the link as it went out.
  await A.p.goto(back);
  await A.p.getByTestId('best-bet').waitFor();
  await A.p.goto(B + '/t');
  await A.p.getByRole('link', { name: 'See our overlap' }).click();
  await A.p.getByTestId('best-bet').waitFor();
  ok(/Sun evening/.test(await A.p.getByTestId('best-bet').innerText()), 'See our overlap shows the overlap');
  await quietEnd(A);
}

// ---------- 2. no time together ----------

async function none(b) {
  const A = await phone(b);
  const link = await makeLink(A, 'Ana', [6, 14]); // Sunday and Tuesday evening
  const S = await phone(b, { share: true });
  const { p } = S;
  await answer(S, link, 'Sam', [9, 18]); // Monday afternoon, Wednesday evening
  ok(await h1(S) === 'No time together this week' && await text(S, 'That’s okay. Let’s see if next week works better.').isVisible(), 'no time together: said kindly, and what comes next');
  const y = async (loc) => Math.round((await loc.boundingBox()).y);
  const next = button(S, 'Compare next week');
  ok(await y(next) < await y(button(S, 'Send it back')) && await y(button(S, 'Send it back')) < await y(p.getByRole('heading', { name: 'Post your result' })), 'Compare next week comes first, sending it back second, a picture to post last');
  ok(await y(p.getByRole('button', { name: 'Send it back' })) < 700, 'both on the first screen');
  ok((await p.locator('main .btn:not(.secondary)').allInnerTexts())[0].trim() === 'Compare next week', 'one main button at the top');
  await shot(S, 'none');

  // A tap that was missed: change it, and nothing else is lost.
  await button(S, 'Edit my times').click();
  ok(await h1(S) === 'Change your times' && (await pressed(S)).join() === '9,18', 'Edit my times shows what was marked');
  await cells(S).nth(20).click();
  await button(S, 'Back to the result').click();
  ok(await h1(S) === 'No time together this week', 'Back to the result changes nothing');
  await button(S, 'Send it back').click();
  await text(S, 'Sent just now.').waitFor();
  await button(S, 'Edit my times').click();
  await button(S, 'Back to the result').click();
  ok(await p.getByTestId('send-note').innerText() === 'Sent just now.', 'and what was sent is still sent');
  await button(S, 'Edit my times').click();
  await cells(S).nth(14).click();
  await button(S, 'Show our overlap').click();
  await p.getByTestId('best-bet').waitFor();
  ok(await h1(S) === 'One evening together this week' && /Tue evening/.test(await p.getByTestId('best-bet').innerText()), 'Tuesday evening added: that is the best bet');
  ok(await p.getByTestId('send-note').innerText() === 'Ana can’t see this until you send it back.', 'the changed times are news again');
  const changed = inLink(await linkBox(S).inputValue());
  ok(changed.people.map((x) => x[0]).join() === 'Ana,Sam', 'still two people in the link, not three');
  await button(S, 'Send it back').click();
  await text(S, 'Sent just now.').waitFor();

  // Next week: your own times come along by weekday and are looked at before anything is sent.
  // As if Tuesday had never been added here: this phone leads his older answer to the changed one (WCW-252).
  await p.evaluate(() => localStorage.removeItem('wcw-together-made'));
  await p.goto(link.replace(/#.*/, '#') + (await (async () => { const Z = await phone(b); await answer(Z, link, 'Sam', [9, 18]); const u = await linkBox(Z).inputValue(); await Z.ctx.close(); return u.split('#')[1]; })()));
  await button(S, 'Compare next week').waitFor();
  await p.evaluate(() => { window.__shared = []; });
  await button(S, 'Compare next week').click();
  await p.locator('form.ft-form').waitFor();
  ok(await h1(S) === 'When are we both free, 2 Jan – 8 Jan?', `the days are named: ${await h1(S)}`);
  ok((await pressed(S)).join() === '9,18' && await cells(S).nth(9).getAttribute('aria-label') === 'Monday 4 January, Afternoon 12–18: free', 'Monday afternoon and Wednesday evening are marked in the new week too');
  ok(await text(S, 'Your free times are copied over by weekday. Check them, then get the new link.').isVisible() && await p.getByLabel('Your name').inputValue() === 'Sam', 'it says so, and knows the name');
  ok(!(await p.evaluate(() => window.__shared.length)) && !(await linkBox(S).count()), 'nothing is sent yet, and there is no link before you have looked');
  await shot(S, 'next-week');
  await cells(S).nth(9).click();
  await button(S, 'Get my link').click();
  await linkBox(S).waitFor();
  const made = inLink(await linkBox(S).inputValue());
  ok(made.week === '2027-01-02' && made.people.map((x) => x[0]).join() === 'Sam', 'the new link: from 2 January, with Sam’s times alone');
  await button(S, 'Send the link').click();
  ok(await p.evaluate(() => window.__shared[0].text) === 'When are we both free, 2 Jan – 8 Jan? Tap yours, it takes 10 seconds, no app:', 'the message names the days');
  await button(S, 'Edit times').click();
  ok(await h1(S) === 'When are we both free, 2 Jan – 8 Jan?' && (await pressed(S)).join() === '18', 'Edit times stays in that week');
  await button(S, 'Update my link').click();
  await linkBox(S).waitFor();
  const second = await linkBox(S).inputValue();

  // The other one answers about the next week: nobody calls it "this week".
  await answer(A, second, 'Ana', [18]);
  ok(await h1(A) === 'One evening together', 'a match next week isn’t “this week”');

  // The one who made the link, when it came back without a match: the same way on, and their change is news too.
  const C = await phone(b);
  const own = await makeLink(C, 'Ana', [6]);
  const D = await phone(b);
  await answer(D, own, 'Sam', [9]);
  await C.p.goto(await linkBox(D).inputValue());
  await button(C, 'Compare next week').waitFor();
  ok(!(await C.p.getByTestId('send-note').count()), 'the sender has nothing to send back');
  await button(C, 'Edit my times').click();
  await cells(C).nth(9).click();
  await button(C, 'Show our overlap').click();
  await C.p.getByTestId('best-bet').waitFor();
  ok(await C.p.getByTestId('send-note').innerText() === 'Sam can’t see this until you send it back.', 'until their times change: then Sam needs the new link');
  for (const P of [A, S, C, D]) await quietEnd(P);

  // Two weeks and weekends: "next week" would be wrong there.
  const W = await phone(b);
  await W.p.goto(`${B}/t#2${Buffer.from(JSON.stringify(['2026-12-26', 'f', [['Ana', '04000000000000', '0'], ['Sam', '00400000000000', '0']], ['Dinner']])).toString('base64url')}`);
  await button(W, 'Already answered? See the result').click();
  ok(await h1(W) === 'No time together on these days' && await button(W, 'Compare later days').isVisible() && !(await button(W, 'Edit my times').count()), 'two weeks: “Compare later days”; somebody who only looks has no times to edit');
  await button(W, 'Compare later days').click();
  ok(await h1(W) === 'When are we both free, 9 Jan – 22 Jan?' && !(await pressed(W)).length, 'the two weeks after, with nobody else’s times on the grid');
  await quietEnd(W);
}

// ---------- 4. what a second reading found (WCW-251) ----------

const card = (P) => P.p.getByTestId('link-status');
const note = (P) => P.p.getByTestId('send-note');
const shared = (P) => P.p.evaluate(() => window.__shared[window.__shared.length - 1]);
const kept = (P) => P.p.evaluate(() => JSON.parse(localStorage.getItem('wcw-together-sent') || '[]'));
async function start(P, when) {
  if (when) await P.p.clock.setFixedTime(when);
  await P.p.goto(B + '/t');
  await P.p.locator('form.ft-form').waitFor();
}
/** The link screen, sent through the share sheet. */
const send = async (P) => { await button(P, 'Send the link').click(); await P.p.waitForFunction(() => window.__shared.length > 0); };

async function over(b) {
  const A = await phone(b, { share: true });
  const link = await makeLink(A, 'Ana', [2]); // Saturday evening, today
  ok(/This link works until 26 December/.test(await said(A.p.locator('main'))), 'one evening marked: the link works until that evening, not for a week');
  await send(A);
  await start(A);
  ok(/Works until tonight\./.test(await said(card(A))) && await button(A, 'Send again').isVisible(), 'the card says the same: until tonight');
  await start(A, at(27, '11:00'));
  const gone = await said(card(A));
  ok(/^These times have passed Sent Answered Sent 1 day ago\. Every free time in this link is over by now\./.test(gone) && !/Nudge|Works until|Open my link|No answer yet/.test(gone), `the day after: ${gone}`);
  await shot(A, 'over');
  await button(A, 'Compare next week').click();
  ok(await h1(A) === 'When are we both free, 2 Jan – 8 Jan?' && (await pressed(A)).join() === '2' && await A.p.getByLabel('Your name').inputValue() === 'Ana', 'new days, with the Saturday evening carried over');
  ok(!(await button(A, 'Back to the result').count()) && !(await card(A).count()), 'there is no result to go back to, and the card has done its part');
  // Opened by its sender, and by somebody else.
  await A.p.goto(link);
  await A.p.getByRole('heading', { name: 'These times have passed' }).waitFor();
  ok(!/Ask for a fresh link/.test(await said(A.p.locator('main'))), 'the sender isn’t told to ask for a fresh link');
  await button(A, 'Compare next week').click();
  ok((await pressed(A)).join() === '2', 'and goes on with their own times too');
  const S = await phone(b, { when: at(27, '11:00') });
  await S.p.goto(link);
  await S.p.getByRole('heading', { name: 'These times have passed' }).waitFor();
  ok(/Ask for a fresh link/.test(await said(S.p.locator('main'))) && await button(S, 'Start a new link').isVisible(), 'whoever got it asks for a fresh one');
  // With a time still to come there is something to nudge about.
  const C = await phone(b, { share: true });
  await makeLink(C, 'Ana', [2, 14]);
  await send(C);
  await start(C, at(27, '11:00'));
  ok(/Works until 29 December\./.test(await said(card(C))) && await button(C, 'Nudge them').isVisible(), 'Tuesday evening is ahead: works until 29 December, Nudge them');
  for (const P of [A, S, C]) await quietEnd(P);
}

async function later(b) {
  const A = await phone(b);
  await start(A);
  await button(A, 'Dinner').click();
  await A.p.getByLabel('Add an idea').fill('Cinema');
  await button(A, 'Add').click();
  await cells(A).nth(6).click();
  await A.p.getByLabel('Your name').fill('Ana');
  await button(A, 'Get my link').click();
  const link = await linkBox(A).inputValue();

  const S = await phone(b, { share: true });
  const { p } = S;
  await p.goto(link);
  await button(S, 'Pick exact days instead').click();
  await cells(S).nth(9).click();
  await button(S, 'Dinner').click();
  await p.getByLabel('Your name').fill('Sam');
  await button(S, 'Show our overlap').click();
  await button(S, 'Compare next week').waitFor();
  const mine = await linkBox(S).inputValue();
  await button(S, 'Compare next week').click();
  await p.locator('form.ft-form').waitFor();
  ok(await button(S, 'Back to the result').isVisible(), 'the next week has a way back to the answer that wasn’t sent');
  ok(await button(S, 'Dinner').getAttribute('aria-pressed') === 'true' && await button(S, 'Cinema').getAttribute('aria-pressed') === 'false', 'Sam’s own votes came along: Dinner yes, Cinema no');
  await shot(S, 'later');
  await button(S, 'Back to the result').click();
  await button(S, 'Send it back').waitFor();
  ok(await h1(S) === 'No time together this week' && await linkBox(S).inputValue() === mine && await note(S).innerText() === 'Ana can’t see this until you send it back.', 'Back to the result: the same answer, still to be sent');
  await button(S, 'Compare next week').click();
  await p.locator('form.ft-form').waitFor();
  await p.goBack();
  await button(S, 'Send it back').waitFor();
  ok(await linkBox(S).inputValue() === mine, 'and so does the browser’s Back');

  await button(S, 'Send it back').click();
  await text(S, 'Sent just now.').waitFor();
  ok((await shared(S)).text === 'No time together yet. Here’s when each of us is free:', `the message promises nothing: ${(await shared(S)).text}`);

  await button(S, 'Compare next week').click();
  await button(S, 'Get my link').click();
  await linkBox(S).waitFor();
  const next = await linkBox(S).inputValue();
  const made = inLink(next);
  ok(made.ideas.join() === 'Dinner,Cinema' && made.people.length === 1 && made.people[0][2] === '1', 'the new link: Sam is in for Dinner, not for Cinema');
  ok(await S.p.locator('.ft-summary li').first().innerText() === 'Mon 4 Jan afternoon', 'a week still to come is named with its dates');
  await button(S, 'Edit times').click();
  ok(await button(S, 'Cinema').getAttribute('aria-pressed') === 'false', 'Edit times keeps the votes as they were');
  await button(S, 'Update my link').click();
  await linkBox(S).waitFor();
  ok(await linkBox(S).inputValue() === next, 'nothing changed, the same link');
  await p.goBack();
  await button(S, 'Compare next week').waitFor();
  ok(await h1(S) === 'No time together this week', 'Back leads to the first answer from there too');

  await answer(A, next, 'Ana', [6, 9, 18]);
  const best = await said(A.p.getByTestId('best-bet'));
  ok(/Mon 4 Jan afternoon/.test(best), `best bet in that week: ${best.slice(0, 60)}`);

  // Two weeks: the second week stays the second.
  const W = await phone(b);
  await start(W);
  await W.p.evaluate(() => localStorage.setItem('wcw-together-name', 'Ana'));
  await W.p.goto(`${B}/t#2${Buffer.from(JSON.stringify(['2026-12-26', 'f', [['Ana', '40400000004400', '0'], ['Sam', '04000000000000', '0']], ['Dinner']])).toString('base64url')}`);
  await button(W, 'Compare later days').click();
  ok((await pressed(W)).join() === '2,10,42,46', 'two weeks: Saturday and Monday of the first, Tuesday and Wednesday of the second');
  // Somebody who only looked isn't in the link: Back is the result again, not the questions.
  const X = await phone(b);
  await X.p.goto(mine);
  await button(X, 'Already answered? See the result').click();
  await button(X, 'Compare next week').click();
  await button(X, 'Back to the result').click();
  await button(X, 'Compare next week').waitFor();
  ok(await h1(X) === 'No time together this week', 'for somebody who only looked too');
  for (const P of [A, S, W, X]) await quietEnd(P);
}

async function pair(b) {
  const A = await phone(b, { share: true });
  const first = await makeLink(A, 'Ana', [6, 14]);
  await send(A);
  const S = await phone(b, { share: true });
  await answer(S, first, 'Sam', [6]);
  const sams = await linkBox(S).inputValue();
  await A.p.clock.setFixedTime(at(26, '12:00'));
  await A.p.goto(sams);
  await A.p.getByTestId('best-bet').waitFor();
  // Another link for Robin, the same day.
  await A.p.clock.setFixedTime(at(26, '15:00'));
  const second = await makeLink(A, 'Ana', [10]);
  await send(A);
  await start(A);
  const now = await said(card(A));
  ok(/^Waiting on your link .*Sent just now\./.test(now), `a second link that day is a link of its own: ${now.slice(0, 60)}`);
  ok((await kept(A)).length === 2 && await A.p.getByRole('link', { name: 'Open my link' }).evaluate((a) => a.href) === second, 'both are kept, and the card is about the new one');
  // Corrected: it takes the place of its own old one.
  await A.p.getByRole('link', { name: 'Open my link' }).click();
  await button(A, 'Edit times').click();
  await cells(A).nth(11).click();
  await button(A, 'Update my link').click();
  await linkBox(A).waitFor();
  const third = await linkBox(A).inputValue();
  await send(A);
  await A.p.waitForFunction((u) => JSON.parse(localStorage.getItem('wcw-together-sent'))[0].code === u, third.split('#')[1]);
  ok((await kept(A)).map((x) => x.code).join() === [third, sams].map((u) => u.split('#')[1]).join(), 'a corrected link replaces its own old one, not Sam’s');
  // Robin had answered the version before it.
  const R = await phone(b);
  await answer(R, second, 'Robin', [10]);
  await A.p.goto(await linkBox(R).inputValue());
  await A.p.getByTestId('best-bet').waitFor();
  await start(A);
  ok(/^They answered/.test(await said(card(A))), 'an answer to the version before is an answer to this link');

  // Two answers to one link, opened in one tab.
  await answer(R, first, 'Robin', [14]);
  await A.p.goto(sams);
  await A.p.getByTestId('best-bet').waitFor();
  await Promise.all([A.p.waitForEvent('download'), planIt(A).click()]);
  await A.p.getByText(/^Added\./).waitFor();
  await A.p.goto(await linkBox(R).inputValue());
  await A.p.waitForFunction(() => /Robin/.test(document.querySelector('.ft-kicker').textContent));
  ok(!(await A.p.getByText(/^Added\./).count()), 'Robin’s answer in the same tab: nothing is “Added” yet');
  await S.p.goto(first);
  await S.p.getByTestId('best-bet').waitFor();
  ok(await note(S).innerText() === 'Ana can’t see this until you send it back.' && await linkBox(S).inputValue() === sams, 'the first link opened again where it was answered, and not sent back yet: Sam’s own answer, still to be sent (WCW-253)');
  await button(S, 'Send it back').click();
  await text(S, 'Sent just now.').waitFor();
  await S.p.goto(first);
  await S.p.getByTestId('best-bet').waitFor();
  ok(/together/.test(await h1(S)) && /Sam/.test(await S.p.locator('.ft-kicker').first().innerText()), `and once it went back: still the answer and the result, not the questions (${await h1(S)}) (WCW-252)`);
  for (const P of [A, S, R]) await quietEnd(P);
}

/** What the last reading before the release found on /t (WCW-253): nobody has to start again, and nothing is out of sight. */
async function last(b) {
  const A = await phone(b, { share: true });
  const link = await makeLink(A, 'Ana', [6, 14]);
  await send(A);
  const S = await phone(b);
  await answer(S, link, 'Ben', [6, 10]);
  // Ana has a match, and changes her own times: they take the place of the old ones.
  await A.p.goto(await linkBox(S).inputValue());
  await A.p.getByTestId('best-bet').waitFor();
  await button(A, 'Edit my times').click();
  ok((await pressed(A)).join() === '6,14', 'with a match too: “Edit my times” opens one’s own');
  await cells(A).nth(6).click();
  await cells(A).nth(10).click();
  await button(A, 'Show our overlap').click();
  await A.p.waitForFunction(() => /can’t see this/.test(document.querySelector('[data-testid="send-note"]')?.textContent ?? ''));
  const changed = inLink(await linkBox(A).inputValue()).people.map((x) => x[0]);
  ok(changed.join() === 'Ana,Ben' && /Mon evening/.test(await A.p.locator('.ft-bestbet-when').innerText()) && await button(A, 'Send it back').isVisible(), `once each in the link, the new time is the best bet, and it is still to be sent: ${changed.join()}`);
  await shot(A, 'edit-with-match');

  // Exact days, and a reload before the answer is given: they are on the screen again.
  const T = await phone(b);
  await T.p.goto(link);
  await button(T, 'Pick exact days instead').click();
  for (const i of [5, 9, 14]) await cells(T).nth(i).click();
  await T.p.reload();
  await cells(T).first().waitFor();
  ok((await pressed(T)).join() === '5,9,14', 'exact days are still open after a reload, with what was marked');
  await cells(T).nth(9).click();
  await T.p.getByLabel('Your name').fill('Tom');
  await button(T, 'Show our overlap').click();
  await T.p.locator('.ft-keep').waitFor();
  await T.p.reload();
  await T.p.getByTestId('best-bet').waitFor();
  await button(T, 'Edit my times').click();
  ok((await pressed(T)).join() === '5,14', 'and one taken off is not in the answer');
  const Q = await phone(b);
  await Q.p.goto(link);
  await Q.p.locator('.ft-form').getByRole('button', { name: /Evenings/ }).first().click();
  await Q.p.reload();
  await Q.p.getByRole('button', { name: /^Check the \d+ times you marked/ }).waitFor();
  ok(await Q.p.locator('.ft-form [aria-pressed="true"]').count() === 1, 'a quick answer comes back as one');

  // A first week is there after a reload, and still a first one.
  const F = await phone(b);
  await F.p.goto(B + '/t');
  await F.p.locator('form.ft-form').waitFor();
  for (const i of [2, 6, 11]) await cells(F).nth(i).click();
  await F.p.getByLabel('Your name').fill('Fay');
  await F.p.reload();
  await F.p.locator('form.ft-form').waitFor();
  ok((await pressed(F)).join() === '2,6,11' && await F.p.getByLabel('Your name').inputValue() === 'Fay' && await button(F, 'Get my link').isVisible(), 'a week being filled in is there after a reload, with the name');
  await button(F, 'Get my link').click();
  await linkBox(F).waitFor();
  await button(F, 'Start over').click();
  await F.p.locator('form.ft-form').waitFor();
  ok((await pressed(F)).length === 0, '“Start over” starts with an empty one');

  // The phone lets a page neither share nor copy: the link opens where it can be copied by hand.
  const D = await phone(b, { share: true });
  await makeLink(D, 'Dan', [6, 26]);
  await send(D);
  await D.p.clock.setFixedTime(at(31, '10:00'));
  const startRefused = async () => {
    await D.p.goto(B + '/t');
    await D.p.getByTestId('link-status').waitFor();
    await D.p.evaluate(() => {
      Object.defineProperty(navigator, 'share', { configurable: true, value: async () => { throw new DOMException('no', 'NotAllowedError'); } });
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => { throw new DOMException('no', 'NotAllowedError'); } } });
    });
  };
  await startRefused();
  await button(D, 'Keep it going another week').click();
  await linkBox(D).waitFor();
  const next = inLink(await linkBox(D).inputValue());
  ok(next.week === '2026-12-31' && next.people.length === 1 && await h1(D) === 'Now send it to your person', 'neither share sheet nor clipboard: the new week’s own screen, with the link to copy by hand');
  // The week begun below the card is one step back.
  await startRefused();
  for (const [name, i] of [['Nudge them', 9], ['Keep it going another week', 10]]) {
    await cells(D).nth(i).click();
    await button(D, name).click();
    await linkBox(D).waitFor();
    await D.p.goBack();
    await cells(D).first().waitFor();
    ok((await pressed(D)).join() === (i === 9 ? '9' : '9,10'), `“${name}” without a share sheet: Back shows the week that was being filled in`);
  }
  for (const P of [A, S, T, Q, F, D]) await quietEnd(P);
}

/** Which link leads to an answer that hasn't gone back yet, and what can still be put right in it (WCW-253). */
async function owed(b) {
  const people = { ana: ['Ana', '0400400', '1'], ben: ['Ben', '0400000', '1'] };
  const made = (who, ideas) => `${B}/t#2${Buffer.from(JSON.stringify(['2026-12-26', 'w', who, ideas])).toString('base64url')}`;
  const both = made([people.ana, people.ben], ['Dinner']);
  const names = async (P) => inLink(await linkBox(P).inputValue()).people.map((x) => x[0]).join();
  const owes = async (P) => { await linkBox(P).waitFor(); return /can’t see this until you send it back/.test(await note(P).innerText()); };
  // From the chat again: a page of its own. The router writes back an address that changes right after a page has loaded.
  const reopen = async (P, link) => { await P.p.goto(B + '/privacy'); await P.p.goto(link); };

  // A name with a typing mistake, before it goes back.
  const S = await phone(b, { share: true });
  await answer(S, both, 'Sma', [6]);
  await reopen(S, both);
  ok(await owes(S) && await names(S) === 'Ana,Ben,Sma', 'the link opened again leads to the answer that hasn’t gone back');
  await button(S, 'Edit my times').click();
  const name = S.p.getByLabel('Your name');
  ok(await name.inputValue() === 'Sma' && (await pressed(S)).join() === '6', 'nobody has seen it yet, so the name can be put right there too');
  await name.fill('ana');
  await button(S, 'Show our overlap').click();
  await S.p.getByRole('alert').filter({ hasText: 'Someone in this link is already called ana.' }).waitFor();
  await name.fill('Sam');
  await shot(S, 'rename');
  await button(S, 'Show our overlap').click();
  ok(await owes(S) && await names(S) === 'Ana,Ben,Sam' && await S.p.evaluate(() => localStorage.getItem('wcw-together-name')) === 'Sam', 'Sam takes the place of Sma, with the same times');
  await reopen(S, both);
  ok(await owes(S) && await names(S) === 'Ana,Ben,Sam', 'and the link leads to Sam’s answer');
  await button(S, 'Add someone else on this phone').click();
  ok(await name.inputValue() === '', 'somebody else on this phone starts without a name, not with the mistake');
  await S.p.goBack();
  await reopen(S, both);
  await linkBox(S).waitFor();

  // The next link from them has something new in it: that is what it shows.
  await reopen(S, made([people.ana, ['Ben', '0400000', '3']], ['Dinner', 'Bowling']));
  await S.p.getByRole('button', { name: 'Bowling', exact: true }).waitFor();
  ok(await h1(S) === 'Ana & Ben want to find time this week', 'a newer link with one more idea shows the questions, with that idea');
  await reopen(S, both);
  ok(await owes(S), 'and the link before it still leads to the answer');
  await button(S, 'Send it back').click();
  await text(S, 'Sent just now.').waitFor();
  await button(S, 'Edit my times').click();
  ok(!(await name.count()), 'once it went, the others know the name: only the times can be changed');
  await cells(S).nth(18).click();
  await button(S, 'Show our overlap').click();
  ok(await owes(S), 'changed times are news');
  await button(S, 'Edit my times').click();
  ok(!(await name.count()), 'the name isn’t, however often they are changed');
  await button(S, 'Back to the result').click();
  const changed = await linkBox(S).inputValue();
  await reopen(S, both);
  ok(await owes(S) && await linkBox(S).inputValue() === changed, 'and the link leads to them until they went too');

  // Two versions of one link, an answer to each, and only the later one went back.
  const T = await phone(b, { share: true });
  const first = made([people.ana], ['Dinner']);
  await answer(T, first, 'Tom', [6]);
  await answer(T, both, 'Tom', [6, 18]);
  await reopen(T, first);
  ok(await owes(T) && await names(T) === 'Ana,Ben,Tom', 'two answers waiting: the later one, with everybody in it');
  await button(T, 'Send it back').click();
  await text(T, 'Sent just now.').waitFor();
  await reopen(T, first);
  await T.p.getByTestId('best-bet').waitFor();
  ok(await names(T) === 'Ana,Ben,Tom' && !(await button(T, 'Send it back').count()) && !(await T.p.getByText(/can’t see this until/).count()), 'once that one went, nobody is waiting for the earlier one');

  // The answer opened in the tab the link was made in, and the browser's Back: the address is what is on the screen (WCW-254).
  const A = await phone(b);
  const own = await makeLink(A, 'Ana', [6, 14]);
  await button(A, 'Copy').click();
  await text(A, 'Link copied. Paste it into your chat.').waitFor();
  await A.p.reload();
  await linkBox(A).waitFor();
  ok(await names(A) === 'Ana', 'the link just made stays itself after a reload');
  const V = await phone(b);
  await answer(V, own, 'Vic', [6]);
  const vics = await linkBox(V).inputValue(), tab = await A.ctx.newPage();
  await tab.clock.setFixedTime(at(26));
  await tab.goto(vics);
  await tab.getByTestId('best-bet').waitFor();
  await A.p.reload();
  await A.p.getByTestId('best-bet').waitFor();
  ok(new URL(A.p.url()).hash === new URL(vics).hash, 'and leads to the answer once that was opened in another tab');
  const E = await phone(b);
  await makeLink(E, 'Ana', [6, 14]);
  await button(E, 'Copy').click();
  await text(E, 'Link copied. Paste it into your chat.').waitFor();
  await E.p.evaluate((h) => { window.location.hash = h; }, vics.split('#')[1]);
  await E.p.getByTestId('best-bet').waitFor();
  await E.p.goBack();
  await E.p.waitForTimeout(300);
  ok(await E.p.getByTestId('best-bet').isVisible() && new URL(E.p.url()).hash === new URL(vics).hash, 'Back after an answer in the same tab: the overlap, and its address');

  // Put right on another link: the answer still waiting under the old name is theirs all the same.
  const N = await phone(b, { share: true });
  await answer(N, first, 'Sma', [6]);
  await answer(N, made([['Zoe', '0400000', '1']], ['Cinema']), 'Sam', [6]);
  await reopen(N, first);
  ok(await owes(N) && await names(N) === 'Ana,Sma', 'the first link leads to the answer with the mistake in it');
  await button(N, 'Edit my times').click();
  const its = N.p.getByLabel('Your name');
  ok(await its.inputValue() === 'Sma', 'it can be changed there');
  await its.fill('Sam');
  await button(N, 'Show our overlap').click();
  ok(await owes(N) && await names(N) === 'Ana,Sam', 'and put right');
  // The answer to the version with Ben in it holds everybody the first message asks about.
  const U = await phone(b);
  await answer(U, both, 'Uma', [6]);
  await reopen(U, first);
  ok(await owes(U) && await names(U) === 'Ana,Ben,Uma', 'an older message of the same chat leads to the waiting answer too');

  // “Evenings” and an idea of one's own on one version, then the version that has no ideas: every mark can be taken off.
  const Q = await phone(b);
  const plain = (who) => `${B}/t#1${Buffer.from(JSON.stringify(['2026-12-26', who])).toString('base64url')}`;
  await Q.p.goto(made([['Ana', '0400400', '0'], people.ben], ['Dinner']));
  await Q.p.locator('.ft-form').getByRole('button', { name: /Evenings/ }).first().click();
  await Q.p.getByRole('textbox', { name: 'Add an idea' }).fill('Sauna');
  await button(Q, 'Add').click();
  await Q.p.goto(plain([['Ana', (2 ** 6 + 2 ** 18).toString(36)]]));
  await cells(Q).first().waitFor();
  const evenings = await pressed(Q);
  ok(evenings.length > 5 && evenings.includes(6), `the evenings came along: ${evenings.join()}`);
  await cells(Q).nth(6).click();
  ok(!(await pressed(Q)).includes(6), 'one of them can be taken off');
  await button(Q, 'Clear').click();
  ok(!(await pressed(Q)).length, 'and all of them');
  for (const P of [S, T, A, V, E, N, U, Q]) await quietEnd(P);
}

async function mine(b) {
  const A = await phone(b, { share: true });
  const link = await makeLink(A, 'Ana', [6, 14]);
  await send(A);
  const S = await phone(b, { share: true });
  await answer(S, link, 'Sam', [6]);
  const back = await linkBox(S).inputValue();
  await S.p.reload();
  await S.p.getByTestId('best-bet').waitFor();
  ok(await note(S).innerText() === 'Ana can’t see this until you send it back.', 'opened again before it was sent: still to be sent');
  await button(S, 'Send it back').click();
  await text(S, 'Sent just now.').waitFor();
  await S.p.reload();
  await S.p.getByTestId('best-bet').waitFor();
  ok(!(await note(S).count()) && !(await S.p.getByText(/can’t see this until/).count()) && await button(S, 'Share the result').isVisible(), 'sent, and opened again: nobody is waiting for it');

  // Robin on Ana's phone, without a match for the three.
  await A.p.goto(back);
  await button(A, 'Add someone else on this phone').click();
  await button(A, 'Pick exact days instead').click();
  await cells(A).nth(9).click();
  await A.p.getByLabel('Your name').fill('Robin');
  await button(A, 'Show our overlap').click();
  await button(A, 'Edit my times').waitFor();
  ok(await A.p.evaluate(() => localStorage.getItem('wcw-together-name')) === 'Ana', 'Robin added on Ana’s phone: it is still Ana’s');
  const all = await linkBox(A).inputValue();
  await button(A, 'Edit my times').click();
  ok((await pressed(A)).join() === '6,14', 'Edit my times: Ana’s, not Robin’s');
  await button(A, 'Back to the result').click();
  await button(A, 'Compare next week').click();
  await A.p.locator('form.ft-form').waitFor();
  ok(await A.p.getByLabel('Your name').inputValue() === 'Ana' && (await pressed(A)).join() === '6,14', 'Compare next week: Ana’s too');

  // It goes round, also to the phone Sam answered from.
  await S.p.goto(all);
  await S.p.waitForFunction(() => /Robin/.test(document.querySelector('.ft-kicker').textContent));
  ok(!(await S.p.getByText(/can’t see this until/).count()) && !(await button(S, 'Send it back').count()), 'a finished link that came from somebody else: nothing to send back');
  for (const P of [A, S]) await quietEnd(P);
}

async function small(b) {
  const A = await phone(b);
  await start(A);
  await cells(A).nth(6).click();
  await A.p.getByLabel('Your name').fill('Ana');
  await A.p.getByLabel('Add an idea').fill('Bowling');
  await button(A, 'Get my link').click();
  await linkBox(A).waitFor();
  const link = await linkBox(A).inputValue();
  ok((inLink(link).ideas ?? []).join() === 'Bowling' && inLink(link).people[0][2] === '1', 'an idea still in its box goes into the link');
  const S = await phone(b);
  await S.p.goto(link);
  await S.p.getByRole('button', { name: /^Evenings/ }).click();
  await S.p.getByLabel('Add an idea').fill('Karaoke');
  await S.p.getByLabel('Your name').fill('Sam');
  await button(S, 'Show our overlap').click();
  await S.p.getByTestId('best-bet').waitFor();
  const back = inLink(await linkBox(S).inputValue());
  ok(back.ideas.join() === 'Bowling,Karaoke' && back.people.map((x) => x[2]).join() === '1,2', 'and one typed with the answer, too');
  // Thursday 31 December, 23:20: Thursday's night starts in 40 minutes.
  const N = await phone(b, { when: at(31, '23:20') });
  const night = await makeLink(N, 'Ana', [3]);
  const M = await phone(b, { when: at(31, '23:20') });
  await answer(M, night, 'Sam', [3]);
  const best = await said(M.p.getByTestId('best-bet'));
  ok(/Thu night/.test(best) && / · In 40 minutes$/.test(await M.p.getByTestId('best-until').innerText()), `tonight’s night isn’t tomorrow: ${best.slice(0, 40)}`);
  // Help names the button a copied link has, in every language as it is written there.
  const H = await phone(b, { runs: true });
  await H.p.goto(B + '/app');
  await H.p.getByRole('button', { name: /demo data/i }).click();
  await H.p.waitForSelector('main .today-widget');
  await H.p.goto(B + '/app/help');
  await H.p.getByText('My partner hasn’t answered my link', { exact: true }).click();
  const help = (await said(H.p.getByTestId('help-link-no-answer')));
  const key = Object.keys(DICT.cs).find((k) => /Nudge them sends/.test(k) && help.includes(k));
  ok(!!key && ['en', 'cs', 'pl', 'uk', 'bg'].every((l) => ['Nudge them', 'Send the link'].every((k) => (DICT[l][key] ?? key).includes(DICT[l][k] ?? k))), 'Help names both buttons, for a sent link and for a copied one');
  for (const P of [A, S, N, M, H]) await quietEnd(P);
}

// ---------- 3. polls ----------

/** A space with Robin, one poll about food and one about a time that is already taken. */
async function space(P) {
  await P.p.goto(B + '/app');
  await P.p.getByRole('button', { name: /demo data/i }).click();
  await P.p.waitForSelector('main .today-widget');
  const id = await P.p.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('wcw-data-v1'));
    const t = (hhmm) => Date.parse(`2026-12-30T${hhmm}:00+01:00`);
    s.spaces = [{ ...s.spaces[0], id: 'sp1', name: 'Home', kind: 'couple', members: [{ id: 'me', name: '' }, { id: 'robin', name: 'Robin' }] }];
    s.activeSpaceId = undefined;
    for (const k of ['tasks', 'shopping', 'notes', 'availability', 'expenses', 'settlements', 'activity']) s[k] = [];
    s.events = [{ id: 'ev1', spaceId: 'sp1', title: 'Cinema', start: t('19:00'), end: t('21:00'), allDay: false }];
    s.polls = [
      { id: 'food', spaceId: 'sp1', question: 'Where should we eat?', createdAt: 2, options: [{ id: 'o1', label: 'Pizza', votes: ['me'] }, { id: 'o2', label: 'Ramen', votes: [] }] },
      { id: 'when', spaceId: 'sp1', question: 'Dinner?', createdAt: 1, options: [{ id: 'd1', label: 'Wed 30 Dec', votes: ['me', 'robin'], start: t('18:00'), end: t('20:00') }, { id: 'd2', label: 'Thu 31 Dec', votes: [] }] },
    ];
    localStorage.setItem('wcw-data-v1', JSON.stringify(s));
    return 'sp1';
  });
  await P.p.goto(`${B}/app/space?id=${id}&tab=polls`);
  await P.p.locator('.ic').first().waitFor();
}
const state = (P) => P.p.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('wcw-data-v1'));
  return { polls: Object.fromEntries(s.polls.map((p) => [p.id, p])), events: s.events.map((e) => e.title).sort().join() };
});

async function polls(b) {
  const P = await phone(b, { runs: true });
  const { p } = P;
  await space(P);
  const food = p.locator('.ic').filter({ hasText: 'Where should we eat?' });
  const when = p.locator('.ic').filter({ hasText: 'Dinner?' });
  const ask = p.getByRole('alertdialog');
  const undo = p.getByRole('button', { name: 'Undo', exact: true }).last();

  await food.getByRole('button', { name: 'Close poll', exact: true }).click();
  await ask.waitFor();
  ok(/Choose “Pizza” and close voting\?/.test(await said(ask)) && /1 of 2 voted\./.test(await said(ask)), 'one vote in: it asks first, “1 of 2 voted.”');
  await shot(P, 'close-poll');
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await ask.waitFor({ state: 'hidden' });
  ok(!(await state(P)).polls.food.confirmedOptionId, 'Cancel leaves it open');
  await food.getByRole('button', { name: 'Close poll', exact: true }).click();
  await ask.getByRole('button', { name: 'Close poll' }).click();
  await p.getByText('Poll closed: Pizza').first().waitFor();
  ok((await state(P)).polls.food.confirmedOptionId === 'o1' && !(await food.getByRole('checkbox').count()), 'Close poll closes it with Pizza');
  await undo.click();
  await food.getByRole('checkbox').first().waitFor();
  const open = (await state(P)).polls.food;
  ok(!open.confirmedOptionId && open.options[0].votes.join() === 'me', 'Undo opens it again, the vote still there');

  // Everyone has voted: no question, one tap.
  await food.getByRole('button', { name: 'Close poll', exact: true }).waitFor();
  await p.evaluate(() => { // Robin's own vote comes in
    const s = JSON.parse(localStorage.getItem('wcw-data-v1'));
    s.polls.find((x) => x.id === 'food').options[0].votes.push('robin');
    localStorage.setItem('wcw-data-v1', JSON.stringify(s));
  });
  await p.reload();
  await food.getByRole('button', { name: 'Close poll', exact: true }).click();
  await p.getByText('Poll closed: Pizza').first().waitFor();
  ok(!(await ask.count()), 'both voted: it closes at once');

  // Days later it can still be opened again.
  await p.reload();
  await food.getByRole('button', { name: 'More for “Where should we eat?”' }).click();
  await p.getByRole('menu').getByRole('menuitem', { name: /Open/ }).click();
  await p.getByText('The poll is open again.').first().waitFor();
  ok((await state(P)).polls.food.options[0].votes.length === 2 && await food.getByRole('checkbox').first().isVisible(), 'opened again from its menu, both votes kept');

  // A date that is taken already.
  await when.getByRole('button', { name: 'Close poll', exact: true }).click();
  await ask.waitFor();
  ok(/There’s already a plan then: Cinema, 19:00–21:00\./.test(await said(ask)) && !/voted/.test(await said(ask)), 'both voted for Wednesday, but there is a film then: it says so');
  await ask.getByRole('button', { name: 'Close poll' }).click();
  await when.getByRole('button', { name: 'Save to your calendar app' }).waitFor();
  ok((await state(P)).events === 'Cinema,Dinner', 'closing it anyway makes the plan');
  await when.getByRole('button', { name: 'More for “Dinner?”' }).click();
  await p.getByRole('menu').getByRole('menuitem', { name: /Open/ }).click();
  await p.getByText('The poll is open again. Its plan left the calendar.').first().waitFor();
  const gone = await state(P);
  ok(gone.events === 'Cinema' && !gone.polls.when.confirmedOptionId && !gone.polls.when.eventId, 'opened again: the plan it made is gone, the film isn’t');
  await undo.click();
  await when.getByRole('button', { name: 'Save to your calendar app' }).waitFor();
  const back = await state(P);
  ok(back.events === 'Cinema,Dinner' && back.polls.when.confirmedOptionId === 'd1', 'Undo brings back both');
  await quietEnd(P);
}

// ---------- 4. closed by somebody else, and opened again ----------

/** Changes the stored data as another window of the app would, and `P` hears of it. */
async function elsewhere(P, change) {
  const other = await P.ctx.newPage();
  await other.goto(B + '/privacy');
  await other.evaluate((change) => {
    const s = JSON.parse(localStorage.getItem('wcw-data-v1'));
    new Function('s', change)(s);
    localStorage.setItem('wcw-data-v1', JSON.stringify(s));
  }, change);
  await other.close();
  await P.p.bringToFront();
}
const FORGOTTEN = `const p = s.polls.find((x) => x.id === 'when'); p.deadline = '2020-01-01'; p.confirmedOptionId = 'd1';
  s.events.push({ id: 'plan', spaceId: 'sp1', title: 'Dinner', start: p.options[0].start, end: p.options[0].end, allDay: false, fromPollId: 'when' });`;

async function again(b) {
  const P = await phone(b, { runs: true });
  const { p } = P;
  await space(P);
  const food = p.locator('.ic').filter({ hasText: 'Where should we eat?' });
  const when = p.locator('.ic').filter({ hasText: 'Dinner?' });
  const ask = p.getByRole('alertdialog');
  const undo = p.getByRole('button', { name: 'Undo', exact: true });

  await food.getByRole('button', { name: 'Close poll', exact: true }).click();
  await ask.waitFor();
  await elsewhere(P, `s.polls.find((x) => x.id === 'food').confirmedOptionId = 'o2'`);
  await p.waitForFunction(() => document.querySelector('.poll-mini'));
  await ask.getByRole('button', { name: 'Close poll' }).click();
  await p.getByText('Decided: Ramen', { exact: true }).first().waitFor();
  ok(!(await p.getByText(/Poll closed/).count()) && !(await undo.count()) && !(await p.locator('.burst').count()), 'closed with Ramen on another phone meanwhile: it says so, without confetti and without an Undo');
  ok((await state(P)).polls.food.confirmedOptionId === 'o2' && await food.locator('.ic-when').innerText() === 'Ramen', 'and Ramen it stays, on the card too, though Pizza has more votes');
  await shot(P, 'faster');

  // Its closing date is long past, it was closed, and it no longer knows which plan was its own.
  await elsewhere(P, FORGOTTEN);
  const open = async () => {
    await when.getByRole('button', { name: 'More for “Dinner?”' }).click();
    await p.getByRole('menu').getByRole('menuitem', { name: /Open/ }).click();
    await p.getByText('The poll is open again. Its plan left the calendar.').first().waitFor();
  };
  await when.locator('.poll-mini').waitFor();
  await open();
  const now = await state(P);
  ok(now.events === 'Cinema' && !now.polls.when.deadline, 'opened again: the plan made from it goes all the same, and so does the closing date that has passed');
  ok(!/voting closed|Time to decide/.test(await said(when)) && await when.getByRole('button', { name: 'Close poll', exact: true }).isVisible(), 'so the card says it is open too');
  await shot(P, 'open-again');
  await undo.last().click();
  await when.locator('.poll-mini').waitFor();
  const back = await state(P);
  ok(back.events === 'Cinema,Dinner' && back.polls.when.deadline === '2020-01-01' && back.polls.when.confirmedOptionId === 'd1', 'Undo brings back the plan and the date');

  // Voting is over by itself: no question about closing it, only about the plan at that time.
  await elsewhere(P, `const p = s.polls.find((x) => x.id === 'when'); delete p.confirmedOptionId; s.events = s.events.filter((e) => e.id !== 'plan');`);
  await when.getByRole('button', { name: 'Close poll', exact: true }).click();
  await ask.waitFor();
  const words = await said(ask);
  ok(/Choose “Wed 30 Dec”\? There’s already a plan then: Cinema, 19:00–21:00\./.test(words) && !/voting|voted/.test(words), `after the closing date: ${words}`);
  await shot(P, 'over');
  await ask.getByRole('button', { name: 'Close poll' }).click();
  await p.getByText('Poll closed: Wed 30 Dec').first().waitFor();
  await undo.last().click();
  await when.getByRole('button', { name: 'Close poll', exact: true }).waitFor();
  const slip = await state(P);
  ok(slip.events === 'Cinema' && slip.polls.when.deadline === '2020-01-01', 'Undo of closing it: as it was, the date too');
  await elsewhere(P, `s.events = []`);
  await p.waitForFunction(() => !JSON.parse(localStorage.getItem('wcw-data-v1')).events.length);
  await when.getByRole('button', { name: 'Close poll', exact: true }).click();
  await p.getByText('Poll closed: Wed 30 Dec').first().waitFor();
  ok(!(await ask.count()), 'nothing planned then: it closes at once');
  await quietEnd(P);
}

// ---------- the words ----------

async function words(b) {
  for (const lang of (process.env.LANGS || 'en,cs,pl,uk,bg').split(',')) {
    const A = await phone(b, { lang, width: 320, height: 640 });
    const link = await makeLink(A, 'Ana', [6]);
    await button(A, 'Copy').click();
    await text(A, 'Link copied. Paste it into your chat.').waitFor();
    await A.p.goto(B + '/t');
    await card(A).waitFor();
    ok(await card(A).getByText(A.t('Copied'), { exact: true }).isVisible() && await fits(A), `${lang} 320 px: the copied link`);
    await shot(A, `${lang}-copied`);
    // Its Sunday evening is over (WCW-251).
    await start(A, at(28));
    ok(await card(A).getByRole('heading', { name: A.t('These times have passed') }).isVisible() && await button(A, 'Compare next week').isVisible() && await fits(A), `${lang}: ${(await said(card(A))).slice(0, 160)}`);
    await shot(A, `${lang}-over`);
    const S = await phone(b, { lang, width: 320, height: 640 });
    await answer(S, link, 'Sam', [9]);
    ok(await h1(S) === S.t('No time together this week') && await button(S, 'Compare next week').isVisible() && await fits(S), `${lang}: no time together`);
    const low = await button(S, 'Send it back').evaluate((el) => Math.round(el.getBoundingClientRect().bottom));
    ok(low <= 640, `${lang}: Send it back is on the first screen (${low})`);
    await shot(S, `${lang}-none`);
    await button(S, 'Edit my times').click();
    ok(await h1(S) === S.t('Change your times') && await fits(S), `${lang}: editing`);
    await button(S, 'Back to the result').click();
    await button(S, 'Compare next week').click();
    await S.p.locator('form.ft-form').waitFor();
    ok(await button(S, 'Back to the result').isVisible() && await fits(S), `${lang}: ${await h1(S)}`);
    await shot(S, `${lang}-next`);
    // A week still to come, with its dates in every line (WCW-251).
    await S.p.goto(`${B}/t#2${Buffer.from(JSON.stringify(['2027-01-02', 'w', [['Ana', 'c0730c0', '1'], ['Sam', 'c0730c0', '1']], ['Dinner']])).toString('base64url')}`);
    await S.p.getByTestId('best-bet').waitFor();
    const wide = await S.p.locator('.ft-bestbet-when, .ft-windows li > *').evaluateAll((all) => all.filter((e) => e.getBoundingClientRect().right > innerWidth - 16).map((e) => e.textContent));
    ok(!wide.length && await fits(S) && /4/.test(await S.p.getByTestId('best-bet').innerText()), `${lang}: ${await said(S.p.locator('.ft-bestbet-when'))} | ${(await S.p.locator('.ft-windows li > span').allInnerTexts()).join(' | ')} ${wide.join()}`);
    await shot(S, `${lang}-dates`);
    await quietEnd(A);
    await quietEnd(S);

    const P = await phone(b, { lang, width: 320, height: 640, runs: true });
    await P.p.goto(B + '/app');
    await P.p.evaluate(() => localStorage.setItem('wcw-prefs', JSON.stringify({ language: 'en' })));
    await P.p.reload();
    await space(P);
    await P.p.evaluate((lang) => localStorage.setItem('wcw-prefs', JSON.stringify({ language: lang })), lang);
    await P.p.reload();
    const food = P.p.locator('.ic').filter({ hasText: 'Where should we eat?' });
    await food.getByRole('button', { name: P.t('Close poll'), exact: true }).click();
    const ask = P.p.getByRole('alertdialog');
    await ask.waitFor();
    await P.p.waitForTimeout(400);
    const box = await ask.boundingBox();
    const cut = await ask.locator('button').evaluateAll((all) => all.filter((x) => x.scrollWidth > x.clientWidth + 1).map((x) => x.textContent));
    ok(box.x >= 0 && box.x + box.width <= 320 && !cut.length && await fits(P), `${lang}: ${await said(ask)}`);
    await shot(P, `${lang}-close`);
    await ask.locator('button').last().click();
    await ask.waitFor({ state: 'hidden' });
    await elsewhere(P, `s.polls.find((x) => x.id === 'when').deadline = '2020-01-01'`);
    const when = P.p.locator('.ic').filter({ hasText: 'Dinner?' });
    await when.getByText(P.t('Time to decide: “{option}” has the most votes', { option: 'Wed 30 Dec' })).waitFor();
    await when.getByRole('button', { name: P.t('Close poll'), exact: true }).click();
    await ask.getByRole('heading', { name: P.t('Choose “{option}”?', { option: 'Wed 30 Dec' }), exact: true }).waitFor();
    await P.p.waitForTimeout(400);
    const over = await ask.boundingBox();
    ok(over.x >= 0 && over.x + over.width <= 320 && await fits(P), `${lang}: ${await said(ask)}`);
    await shot(P, `${lang}-over`);
    await quietEnd(P);
  }
}

(async () => {
  const b = await chromium.launch(WIDEST);
  const parts = { copied, none, over, later, pair, last, owed, mine, small, polls, again, words };
  for (const k of (process.env.ONLY || Object.keys(parts).join()).split(',')) { console.log(`— ${k}`); await parts[k](b); }
  await b.close();
  console.log(`recover: ${n} checks passed`);
})().catch((e) => { console.error(e); process.exit(1); });
