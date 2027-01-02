// WCW-263: one link, a whole group. Each answer comes back as a link of its own; here they end up in one.
//   join    Two people answer the same link: the second answer offers the first, one tap puts both in one link, "Send it to everyone"; taken apart again until it's sent.
//   never   Nothing is joined by itself, nothing is offered to whoever isn't in it, and other days or another person's link stay out of it.
//   filled  Whoever answered opens somebody else's answer: their times are filled in, one tap to the result.
//   newest  Times somebody changed since win over their older ones, in the joined link and in what is filled in; a changed link can still be taken apart; who doesn't fit is named.
//   last    Somebody added after the answers were put together stays when they come apart; another name on one's own link asks nobody twice; a full link says so first; "someone else" starts empty.
//   own     After answering: Make my own link, with their times in it; the answer to theirs comes back to them.
//   card    The card on /t says who answered, and opens their answer.
//   preview Each kind of link has its own address, words and picture, in five languages; the old address still works, and offline too.
//   words   Nothing cut at 320 px in five languages, light and dark.
//   BASE_URL=http://localhost:3000 node e2e/group.cjs   (ONLY=join,own,…; ALL=1 goes on after a failure)
const { chromium, devices } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { quiet, WIDEST } = require('./quiet-guide.cjs');
const { appCached } = require('./offline-ready.cjs');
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

/** Saturday 26 December 2026, ten in the morning in Prague. */
async function phone(b, { lang = 'en', name = '', width = 390, height = 809, dark = false, when = new Date('2026-12-26T10:00:00+01:00'), workers = 'block' } = {}) {
  const ctx = await quiet(b, { ...devices['iPhone 13'], viewport: { width, height }, locale: 'en-GB', timezoneId: 'Europe/Prague', colorScheme: dark ? 'dark' : 'light', reducedMotion: 'reduce', serviceWorkers: workers });
  // With a worker, routes would keep the page's requests from it.
  if (workers === 'block') await ctx.route(/supabase\.co|posthog\.com|stripe\.com/, (r) => r.abort());
  await ctx.addInitScript(([lang, name]) => {
    try {
      if (!localStorage.getItem('wcw-prefs')) localStorage.setItem('wcw-prefs', JSON.stringify({ language: lang }));
      if (name && !localStorage.getItem('wcw-together-name')) localStorage.setItem('wcw-together-name', name);
    } catch {}
    Object.defineProperty(navigator, 'share', { configurable: true, value: async (d) => { window.__shared = d; } });
  }, [lang, name]);
  const p = await ctx.newPage();
  p.setDefaultTimeout(8000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.clock.setFixedTime(when);
  const t = (k, v = {}) => Object.entries(v).reduce((s, [x, y]) => s.replaceAll(`{${x}}`, y), DICT[lang][k] ?? k);
  /** `t` for a line that changes with a number: any of its forms. */
  const forms = (k, v = {}) => { const d = DICT[lang][k] ?? k; return (typeof d === 'string' ? [d] : Object.values(d)).map((x) => Object.entries(v).reduce((s, [y, z]) => s.replaceAll(`{${y}}`, z), x)); };
  return { ctx, p, errors, t, forms };
}
const end = async (...all) => { for (const P of all) { ok(!P.errors.length, `no page errors ${P.errors.join('; ')}`); await P.ctx.close(); } };
/** A link as it is sent: people as [name, one hex digit a day, votes], 1 morning, 2 afternoon, 4 evening, 8 night. */
const linkOf = (people, { ideas = [], week = '2026-12-26', kind = 'w', at = '/t' } = {}) => `${B}${at}#2${Buffer.from(JSON.stringify([week, kind, people.map(([n, f, v = '0']) => [n, f, v]), ideas])).toString('base64url')}`;
/** Opened from a chat: a page of its own. */
const open = async (P, url) => { await P.p.goto('about:blank'); await P.p.goto(url); await P.p.locator('.ft-main h1').waitFor(); await P.p.locator('.ft-fallback').waitFor({ state: 'detached' }); };
const button = (P, k, v) => P.p.getByRole('button', { name: P.t(k, v), exact: true });
const said = async (loc) => (await loc.innerText()).replace(/\u2060/g, '').replace(/\s+/g, ' ').trim();
const h1 = (P) => said(P.p.locator('h1'));
const names = (P) => said(P.p.locator('.ft-kicker').first());
const linkIn = (P) => P.p.getByRole('textbox', { name: P.t('Link'), exact: true }).inputValue();
const offer = (P) => P.p.getByTestId('others-answered');
const shot = async (P, name, fullPage = false) => { if (SHOTS) { await P.p.waitForTimeout(400); await P.p.screenshot({ path: `${SHOTS}/group-${name}.png`, fullPage }); } };
/** The dark buttons on the page, from the top. */
const dark = (P) => P.p.locator('main .btn:not(.secondary):not(.ghost)').evaluateAll((all) => all.filter((e) => e.offsetParent).map((e) => e.textContent.trim()));
/** Who is in the link on this page. */
const people = (P) => JSON.parse(Buffer.from(new URL(P.p.url()).hash.slice(2), 'base64url').toString())[+(new URL(P.p.url()).hash[1] === '2') + 1].map((x) => x[0]).join();
const pathOf = (url) => new URL(url).pathname;
/** How many times somebody has in the link on this page. */
const times = (P, who) => { const v = JSON.parse(Buffer.from(new URL(P.p.url()).hash.slice(2), 'base64url').toString()), two = new URL(P.p.url()).hash[1] === '2'; const f = v[two ? 2 : 1].find((x) => x[0] === who)[1]; return two ? [...f].reduce((n, h) => n + parseInt(h, 16).toString(2).replaceAll('0', '').length, 0) : parseInt(f, 36).toString(2).replaceAll('0', '').length; };

/** Alex's phone, with a link about the evenings that has gone out. */
async function sender(b, opts, who = 'Alex') {
  const A = await phone(b, opts);
  await open(A, B + '/t');
  await A.p.getByRole('button', { name: A.t('Every evening') }).click();
  await A.p.getByLabel(A.t('Your name')).fill(who);
  await button(A, 'Get my link').click();
  await button(A, 'Send the link').click();
  await A.p.waitForFunction(() => /"at"/.test(localStorage.getItem('wcw-together-sent') || ''));
  return [A, await linkIn(A)];
}
/** Answers a link with one of the quick answers; the link that comes back. */
async function answer(P, link, name, quick = 'Evenings', send = true) {
  await open(P, link);
  await P.p.getByRole('button', { name: new RegExp(`^${P.t(quick)}`) }).click();
  await P.p.getByLabel(P.t('Your name')).fill(name);
  await button(P, 'Show our overlap').click();
  await P.p.getByTestId('best-bet').waitFor();
  const back = await linkIn(P);
  if (send) { await button(P, 'Send it back').click(); await P.p.getByText(P.t('Sent just now.')).waitFor(); }
  return back;
}

const STEPS = {
  async join(b) {
    const [A, link] = await sender(b);
    ok(await A.p.getByText('Asking a group? Answers can come back one by one.').isVisible(), 'the sender reads how a group’s answers come back');
    const S = await phone(b), R = await phone(b), K = await phone(b);
    const sam = await answer(S, link, 'Sam'), robin = await answer(R, link, 'Robin', 'The weekend');
    ok(pathOf(link) === '/t' && pathOf(sam) === '/t/result', `an answer has the result’s own address (${pathOf(link)}, ${pathOf(sam)})`);

    await open(A, sam);
    ok(await names(A) === 'Alex & Sam' && !(await offer(A).count()), `the first answer opens as it did (${await names(A)})`);
    await open(A, robin);
    ok(await names(A) === 'Alex & Robin' && /^Sam answered this link too\./.test(await said(offer(A))), `the second one shows Robin, and says ${await said(offer(A))}`);
    await shot(A, 'offer', true);
    await button(A, 'Put the answers together').click();
    await A.p.waitForFunction(() => /Sam/.test(document.querySelector('.ft-kicker').textContent));
    ok(await names(A) === 'Alex, Robin & Sam' && !(await offer(A).count()), `one tap: all three in one (${await names(A)}, ${await h1(A)})`);
    ok((await dark(A)).join() === 'Send it to everyone' && await A.p.getByText('Nobody else sees this until you send it.').isVisible(), `then one thing to do: ${await dark(A)}`);
    await shot(A, 'joined', true);

    await button(A, 'Keep the answers apart').click();
    await A.p.waitForFunction(() => !/Sam/.test(document.querySelector('.ft-kicker').textContent));
    ok(await names(A) === 'Alex & Robin' && await offer(A).isVisible() && !(await button(A, 'Send it to everyone').count()), 'taken apart again: Robin’s answer as it came, nothing owed');
    await button(A, 'Put the answers together').click();
    await button(A, 'Send it to everyone').click();
    await A.p.getByText('Sent just now.').waitFor();
    const all = await linkIn(A);
    ok(await A.p.evaluate(() => window.__shared.url) === all && !(await button(A, 'Keep the answers apart').count()), 'sent: the link with everybody in it went out, and can’t be taken apart any more');

    // Everybody opens that one. Whoever is in it sees the result, whoever isn't adds themselves.
    await open(S, all);
    ok(/Robin/.test(await names(S)) && !(await S.p.getByLabel('Your name').count()), `Sam sees all three (${await names(S)}), and is asked nothing`);
    ok(!(await offer(S).count()), 'and is offered nothing');
    const four = await answer(K, all, 'Kim', 'Evenings', false);
    ok(await names(K) === 'Alex, Robin + 2' && (await button(K, 'Send it back').count()) === 1, `Kim answers the newest link and is the fourth (${await names(K)})`);
    await open(A, four);
    ok(await names(A) === 'Alex, Robin + 2' && people(A) === 'Alex,Robin,Sam,Kim' && !(await offer(A).count()), `Alex opens Kim’s: all four, nothing left to put together (${await names(A)})`);
    // The older answers lead to the newest one all of them are in.
    await open(A, robin);
    ok(people(A) === 'Alex,Robin,Sam,Kim', `Robin’s first answer again: everybody (${people(A)})`);
    await end(A, S, R, K);
  },
  async never(b) {
    // The same times went to two people who don't know of each other: each answer stays what it was.
    const [A, link] = await sender(b);
    const S = await phone(b), R = await phone(b);
    const sam = await answer(S, link, 'Sam'), robin = await answer(R, link, 'Robin');
    await open(A, sam);
    await open(A, robin);
    await A.p.waitForTimeout(300);
    ok(!/Sam/.test(await linkIn(A).catch(() => '')) && await names(A) === 'Alex & Robin', 'nothing is joined by itself');
    await open(A, sam);
    ok(await names(A) === 'Alex & Sam' && /^Robin answered/.test(await said(offer(A))), 'and Sam’s answer opens as Sam’s');
    // Robin only ever had their own: no word about Sam.
    await open(R, robin);
    ok(!/Sam/.test(await said(R.p.locator('main'))), 'Robin’s phone knows nothing of Sam');
    // Somebody new opens an answer: the questions, not an offer.
    const N = await phone(b);
    await open(N, robin);
    ok(!(await offer(N).count()) && await N.p.getByLabel('Your name').count() === 1, 'somebody new is asked, not offered');
    // Another link of the same day to somebody else, about other times.
    await open(A, linkOf([['Alex', '1111111'], ['Mia', '1111111']]));
    ok(await names(A) === 'Alex & Mia' && !(await offer(A).count()), 'an answer to another link stays out of it');
    await open(A, linkOf([['Sam', '4444444'], ['Robin', '4444444']]));
    ok(people(A) === 'Sam,Robin' && !(await offer(A).count()), 'and so does a link between other people');
    await end(A, S, R, N);
  },
  async filled(b) {
    const [A, link] = await sender(b);
    const S = await phone(b), R = await phone(b);
    const sam = await answer(S, link, 'Sam'), robin = await answer(R, link, 'Robin', 'The weekend');
    // In a group chat Sam taps on Robin's link too.
    await open(S, robin);
    ok(await S.p.getByTestId('filled-in').isVisible() && await S.p.getByLabel('Your name').inputValue() === 'Sam', `Sam opens Robin’s answer: ${await said(S.p.getByTestId('filled-in'))}`);
    await shot(S, 'filled');
    ok(!/both free|together this/.test(await h1(S)) && !(await button(S, 'Already answered? See the result').count()), 'the result still waits for the tap, and nothing leads to one without them');
    await button(S, 'Show our overlap').click();
    await S.p.getByTestId('best-bet').waitFor();
    ok(/Sam/.test(await names(S)) && /Robin/.test(await names(S)), `one tap and it is all three (${await names(S)})`);
    const all = await linkIn(S);
    await open(A, sam);
    await open(A, all);
    ok(/Robin/.test(await names(A)) && /Sam/.test(await names(A)) && !(await offer(A).count()), 'and Alex has everybody in the one that comes back');
    // Other days: Sam is asked as anybody.
    await open(S, linkOf([['Alex', '4444444']], { week: '2027-01-02' }));
    ok(await S.p.getByLabel('Your name').count() === 1 && !(await S.p.getByTestId('filled-in').count()), 'the week after is a new question');
    // Whoever had no free time finds nothing filled in, and isn't told so.
    const N = await phone(b);
    await open(N, link);
    await N.p.getByLabel('Your name').fill('Nina');
    await button(N, 'Show our overlap').click();
    await button(N, 'Send it back').click();
    await N.p.getByText('Sent just now.').waitFor();
    ok(await button(N, 'Make my own link').count() === 1 && !(await N.p.getByText('Your times are filled in already.').count()), 'no free time: a link of one’s own, without a promise');
    await open(N, robin);
    ok(!(await N.p.getByTestId('filled-in').count()) && await N.p.getByLabel('Your name').inputValue() === 'Nina', 'and on somebody else’s answer only the name is there');
    await end(A, S, R, N);
  },
  async newest(b) {
    const [A, link] = await sender(b);
    const S = await phone(b), R = await phone(b), K = await phone(b);
    const sam = await answer(S, link, 'Sam'), robin = await answer(R, link, 'Robin'), kim = await answer(K, link, 'Kim');
    await open(A, sam);
    await open(A, robin);
    await A.p.keyboard.press('Tab');
    await button(A, 'Put the answers together').focus();
    await A.p.keyboard.press('Enter');
    await button(A, 'Send it to everyone').waitFor();
    ok(await A.p.evaluate(() => document.activeElement.tagName) === 'H1', 'put together with the keyboard: the new heading is read out');
    // Times changed before it goes: still one tap apart, and it still says who sees it.
    await button(A, 'Edit my times').click();
    await A.p.getByRole('button', { name: 'Clear' }).click();
    await A.p.getByRole('button', { name: 'Every evening' }).click();
    await A.p.locator('button.ft-cell[aria-pressed="true"]').last().click();
    await button(A, 'Show our overlap').click();
    await button(A, 'Send it to everyone').waitFor();
    ok(times(A, 'Alex') === 6 && await A.p.getByText('Nobody else sees this until you send it.').isVisible(), 'changed before it goes: nobody else sees it until it’s sent');
    await button(A, 'Keep the answers apart').click();
    await button(A, 'Put the answers together').waitFor();
    ok(people(A) === 'Alex,Robin' && times(A, 'Alex') === 6 && await A.p.evaluate(() => document.activeElement.tagName) === 'H1', `taken apart: only Robin, with the times Alex changed (${people(A)})`);
    await button(A, 'Put the answers together').click();
    await button(A, 'Send it to everyone').click();
    await A.p.getByText('Sent just now.').waitFor();

    // Sam only looks at Robin's answer, then changes their own times.
    await open(S, robin);
    ok(await S.p.getByTestId('filled-in').isVisible(), 'Sam looks at Robin’s answer: filled in');
    await open(S, sam);
    await button(S, 'Edit my times').click();
    await S.p.getByRole('button', { name: 'Clear' }).click();
    await S.p.locator('button.ft-cell').nth(6).click();
    await button(S, 'Show our overlap').click();
    await button(S, 'Send it back').click();
    await S.p.getByText('Sent just now.').waitFor();
    const newer = await linkIn(S);
    ok(times(S, 'Sam') === 1, 'Sam is down to one evening');
    await open(S, robin);
    ok(await S.p.getByTestId('filled-in').isVisible() && !(await S.p.getByText('Picked up where you left off.').count()) && await S.p.locator('button.ft-cell[aria-pressed="true"]').count() === 1, 'and Robin’s answer is filled in with that one, not with the old ones');

    await open(A, newer);
    await open(A, kim);
    ok(/Sam/.test(await said(offer(A))) && (await said(offer(A))).includes('Each name counts once: Sam.'), `Kim’s answer: ${await said(offer(A))}`);
    await shot(A, 'newest', true);
    await button(A, 'Put the answers together').click();
    await button(A, 'Send it to everyone').waitFor();
    ok(times(A, 'Sam') === 1 && ['Alex', 'Kim', 'Robin', 'Sam'].every((n) => people(A).split(',').includes(n)), `all four, and Sam with the one evening (${people(A)})`);
    await end(A, S, R, K);

    // More people than a link holds.
    const [G, first] = await sender(b);
    void first;
    for (const n of ['Ben', 'Cleo', 'Dina', 'Emil', 'Finn', 'Gita', 'Hugo', 'Iva', 'Jan']) await open(G, linkOf([['Alex', '4444444'], [n, '4444444']]));
    ok(/no room for (Ben and Cleo|Cleo and Ben): one link holds up to 8 people/.test(await said(offer(G))), `nine answers: ${await said(offer(G))}`);
    await shot(G, 'full', true);
    await button(G, 'Put the answers together').click();
    await button(G, 'Send it to everyone').waitFor();
    await open(G, B + '/t');
    ok(/ have answered\. Open your link to see when you’re all free\./.test(await said(G.p.locator('main'))), 'and the card still speaks of all of them');
    await end(G);
  },
  async last(b) {
    const [A, link] = await sender(b);
    const S = await phone(b), R = await phone(b), M = await phone(b);
    const sam = await answer(S, link, 'Sam'), robin = await answer(R, link, 'Robin');
    // Sam, with a link of their own under another name.
    await button(S, 'Make my own link').click();
    await S.p.getByLabel('Your name').fill('Samuel');
    await button(S, 'Get my link').click();
    const own = await linkIn(S);
    await button(S, 'Send the link').click();
    const mia = await answer(M, own, 'Mia');

    // Somebody answers on Alex's phone after the answers went into one link.
    await open(A, sam);
    await open(A, robin);
    await button(A, 'Put the answers together').click();
    await button(A, 'Send it to everyone').waitFor();
    await button(A, 'Add someone else on this phone').click();
    await A.p.getByRole('button', { name: /^Evenings/ }).click();
    await A.p.getByLabel('Your name').fill('Dana');
    await button(A, 'Show our overlap').click();
    await button(A, 'Keep the answers apart').click();
    await button(A, 'Put the answers together').waitFor();
    ok(people(A) === 'Alex,Robin,Dana' && /^Sam answered this link too/.test(await said(offer(A))), `taken apart: Dana, added here since, is still in it (${people(A)})`);
    await button(A, 'Put the answers together').click();
    await button(A, 'Send it to everyone').click();
    await A.p.getByText('Sent just now.').waitFor();
    const all = await linkIn(A);
    ok(people(A) === 'Alex,Robin,Dana,Sam', `and goes out with all of them (${people(A)})`);

    // A name filled in from an answer isn't the one the phone goes by.
    await open(S, robin);
    ok(await S.p.getByLabel('Your name').inputValue() === 'Sam', 'Robin’s answer on Sam’s phone: Sam, as Alex knows them');
    await button(S, 'Show our overlap').click();
    await S.p.getByTestId('best-bet').waitFor();
    await open(S, mia);
    ok(await names(S) === 'Samuel & Mia' && !(await S.p.getByLabel('Your name').count()), `Mia’s answer to Samuel’s own link: the result (${await names(S)})`);
    await open(S, all);
    ok(/^Alex, /.test(await names(S)) && !(await S.p.getByLabel('Your name').count()), `the link with everybody, opened for the first time: the result, Sam is in it (${await names(S)})`);
    await end(A, S, R, M);

    // Older times that are opened last.
    const [B2, first] = await sender(b);
    const T = await phone(b);
    const old = await answer(T, first, 'Sam');
    await button(T, 'Edit my times').click();
    await T.p.getByRole('button', { name: 'Clear' }).click();
    await T.p.locator('button.ft-cell').nth(6).click();
    await button(T, 'Show our overlap').click();
    await button(T, 'Send it back').click();
    await T.p.getByText('Sent just now.').waitFor();
    for (const l of [old, await linkIn(T), linkOf([['Alex', '4444444'], ['Robin', '4444444']]), old]) await open(B2, l);
    await button(B2, 'Put the answers together').click();
    await button(B2, 'Send it to everyone').waitFor();
    ok(times(B2, 'Sam') === 1, 'the older answer opened last: Sam’s newest times go in all the same');

    // One tap on Robin's answer, then the phone goes to somebody else.
    await open(T, linkOf([['Alex', '4444444'], ['Robin', '4444444']]));
    await T.p.getByTestId('filled-in').waitFor();
    await T.p.locator('button.ft-cell').nth(2).click();
    await T.p.waitForFunction(() => /Sam/.test(localStorage.getItem('wcw-together-drafts') || ''));
    await open(T, old);
    await button(T, 'Add someone else on this phone').click();
    await button(T, 'Show our overlap').waitFor();
    ok(!(await T.p.locator('button.ft-cell[aria-pressed="true"]').count()) && !(await T.p.getByText('Picked up where you left off.').count()) && !/Sam/.test(await T.p.locator('form input, main input').evaluateAll((all) => all.map((e) => e.value).join())), 'someone else on this phone starts with nothing');

    // A link with no room left: for whoever answered already, and for somebody new.
    const full = linkOf(['Alex', 'Ben', 'Cleo', 'Dina', 'Emil', 'Finn', 'Gita', 'Hugo'].map((n) => [n, '4444444'])), N = await phone(b);
    await open(T, full);
    ok(await T.p.getByTestId('best-bet').isVisible() && !(await T.p.getByLabel('Your name').count()), 'a full link shows Sam, who found no room in it, when it works');
    await open(N, full);
    ok(await N.p.getByText('This link already has 8 people, the most it can hold.').isVisible(), 'and tells somebody new so before the questions');
    await shot(N, 'no-room');
    // Seven different ideas, and room for six.
    const dinner = { ideas: ['Dinner', 'Drinks', 'Cinema'] };
    await open(N, linkOf([['Zoe', '4444444', '7']], dinner));
    await N.p.getByRole('button', { name: /^Evenings/ }).click();
    await N.p.getByLabel('Your name').fill('Nina');
    for (const idea of ['Bowling', 'Karaoke']) { await N.p.getByPlaceholder('e.g. Bowling').fill(idea); await N.p.keyboard.press('Enter'); }
    await button(N, 'Show our overlap').click();
    await N.p.getByTestId('best-bet').waitFor();
    await open(N, linkOf([['Zoe', '4444444', '7'], ['Robin', '4444444', 'o']], { ideas: [...dinner.ideas, 'Chess', 'Skating'] }));
    await N.p.getByTestId('filled-in').waitFor();
    const main = await said(N.p.locator('main'));
    ok(/Bowling/.test(main) && !/Karaoke/.test(main), 'ideas are filled in as far as the link has room');
    await end(B2, T, N);
  },
  async own(b) {
    const [A, link] = await sender(b);
    const S = await phone(b), M = await phone(b);
    await open(S, link);
    await S.p.getByRole('button', { name: /^Evenings/ }).click();
    await S.p.getByLabel('Your name').fill('Sam');
    await button(S, 'Show our overlap').click();
    await S.p.getByTestId('best-bet').waitFor();
    ok(!(await button(S, 'Make my own link').count()), 'first the answer goes back');
    await button(S, 'Send it back').click();
    await S.p.getByText('Sent just now.').waitFor();
    const sam = await linkIn(S);
    await shot(S, 'own-offer', true);
    await button(S, 'Make my own link').click();
    await S.p.getByText('Your free times are filled in. Check them, then get your link.').waitFor();
    ok(await S.p.locator('button.ft-cell[aria-pressed="true"]').count() === 7 && await S.p.getByLabel('Your name').inputValue() === 'Sam', 'Sam’s own link starts with Sam’s evenings and name');
    ok(!S.p.url().includes('#'), 'on a page of its own, with nobody’s times in the address');
    await shot(S, 'own');
    await button(S, 'Get my link').click();
    const mine = await linkIn(S);
    ok(mine !== link && await h1(S) === 'Now send it to your person', `and it is Sam’s: ${await h1(S)}`);
    await button(S, 'Send the link').click();
    const back = await answer(M, mine, 'Mia');
    await open(S, back);
    ok(await names(S) === 'Sam & Mia', `Mia’s answer comes back to Sam (${await names(S)})`);
    ok(!/Alex/.test(await said(M.p.locator('main'))), 'and Mia hears nothing of Alex');
    // Back leads back to the result it was started from, whichever address that had.
    for (const from of [link, sam]) {
      await open(S, from);
      const was = await names(S);
      await button(S, 'Make my own link').click();
      await S.p.getByText('Your free times are filled in. Check them, then get your link.').waitFor();
      await button(S, 'Back to the result').click();
      await button(S, 'Make my own link').waitFor();
      ok(/Alex/.test(was) && await names(S) === was, `${pathOf(from)}: Back to the result (${was})`);
      await button(S, 'Make my own link').click();
      await button(S, 'Get my link').click();
      await button(S, 'Send the link').waitFor();
      await S.p.goBack();
      await button(S, 'Make my own link').waitFor();
      ok(await names(S) === was, 'also from the new link');
    }
    await end(A, S, M);
  },
  async card(b) {
    const [A, link] = await sender(b);
    const S = await phone(b), R = await phone(b);
    const sam = await answer(S, link, 'Sam'), robin = await answer(R, link, 'Robin');
    await open(A, sam);
    await open(A, B + '/t');
    ok(!/Robin/.test(await said(A.p.locator('main'))), 'one answer: the card as it was');
    await open(A, robin);
    await open(A, B + '/t');
    ok((await said(A.p.locator('main'))).includes('Robin and Sam have answered. Open your link and put the answers together to see when you’re all free.'), 'two answers: the card names both, and what is left to do');
    await shot(A, 'card');
    await A.p.getByRole('link', { name: 'See our overlap' }).click();
    await A.p.getByTestId('best-bet').waitFor();
    ok(await offer(A).isVisible(), 'and opens where they can be put together');
    await button(A, 'Put the answers together').click();
    await button(A, 'Send it to everyone').waitFor();
    await open(A, B + '/t');
    ok((await said(A.p.locator('main'))).includes('have answered. Open your link to see when you’re all free.'), 'put together: the link it opens has everybody');
    await end(A, S, R);
  },
  async preview(b) {
    const C = await b.newContext();
    const seen = new Set();
    for (const l of ['', '/cs', '/pl', '/uk', '/bg']) for (const k of ['', '/days', '/weekends', '/result']) {
      const res = await C.request.get(`${B}${l}/t${k}`), html = await res.text();
      const meta = (n) => (html.match(new RegExp(`<meta (?:property|name)="${n}" content="([^"]*)"`)) || [])[1];
      const img = meta('og:image'), title = meta('og:title');
      const pic = await C.request.get(B + new URL(img).pathname);
      ok(res.status() === 200 && pic.status() === 200 && pic.headers()['content-type'] === 'image/png' && meta('og:url').endsWith(`${l}/t${k}`) && meta('twitter:card') === 'summary_large_image', `${l}/t${k}: “${title}” with ${new URL(img).pathname}`);
      seen.add(title).add(img);
    }
    ok(seen.size === 40, `twenty different titles and pictures (${seen.size / 2})`);
    ok((await C.request.get(B + '/t/anything')).status() === 404, 'and no other address under /t');
    const vote = await (await C.request.get(B + '/vote')).text();
    ok(/og:image" content="[^"]*\/og\/vote\.png/.test(vote), 'a poll’s link has a poll on its picture');
    await C.close();
    // What the sender's phone puts into the chat, for each range.
    for (const [range, want] of [[null, '/t'], ['2 weeks', '/t/days'], ['Weekends', '/t/weekends']]) {
      const A = await phone(b);
      await open(A, B + '/t');
      if (range) await A.p.getByRole('radio', { name: range, exact: true }).click();
      await A.p.locator('button.ft-cell').nth(2).click();
      await A.p.getByLabel('Your name').fill('Alex');
      await button(A, 'Get my link').click();
      ok(pathOf(await linkIn(A)) === want, `${range ?? 'this week'}: ${pathOf(await linkIn(A))}`);
      await end(A);
    }
    // Czech, from the old address and from the new one, and with no network after the first visit.
    const P = await phone(b, { lang: 'cs', workers: 'allow' });
    await open(P, linkOf([['Alex', '4444444']], { at: '/cs/t' }));
    ok(await P.p.getByLabel(P.t('Your name')).count() === 1, 'a link made before still opens');
    await open(P, linkOf([['Alex', '4444444'], ['Mia', '4444444']], { at: '/cs/t/result' }));
    ok(/Alex/.test(await said(P.p.locator('main'))), 'and so does the new kind');
    await P.ctx.close();
  },
  async offline(b) {
    const P = await phone(b, { workers: 'allow' });
    // The app was opened here once, which keeps its pages and /t (WCW-225).
    await P.p.goto(B + '/app');
    ok(await appCached(P.p) === true, 'the app is cached for offline use');
    await P.ctx.setOffline(true);
    await open(P, linkOf([['Alex', '4444444'], ['Mia', '4444444']], { at: '/t/result' }));
    ok(/Alex/.test(await said(P.p.locator('main'))), 'an answer opens with no network, once the app was open here');
    await P.ctx.close();
  },
  async words(b) {
    for (const lang of ['en', 'cs', 'pl', 'uk', 'bg']) for (const isDark of lang === 'en' || lang === 'uk' ? [false, true] : [false]) {
      const [P, mine] = await sender(b, { lang, width: 320, height: 640, dark: isDark }, 'Alexandra');
      const tag = `${lang} 320${isDark ? ' dark' : ''}`;
      const cut = async (when) => {
        const bad = await P.p.evaluate(() => [
          ...(document.documentElement.scrollWidth > innerWidth ? ['the page is wider than the phone'] : []),
          ...[...document.querySelectorAll('main :is(.btn, .chip, .ft-linkbtn, .ft-muted, .ft-others p, .ft-bestbet-when, li span, h1, h2)')].filter((e) => {
            if (!e.offsetParent || !e.textContent.trim()) return false;
            const words = document.createRange(), box = e.getBoundingClientRect();
            words.selectNodeContents(e);
            const w = words.getBoundingClientRect();
            return w.right > Math.min(box.right, innerWidth) + 1 || w.left < box.left - 1 || w.bottom > box.bottom + parseFloat(getComputedStyle(e).fontSize) / 4;
          }).map((e) => e.textContent.trim()),
          ...[...document.querySelectorAll('main :is(button, a[href]):not(.chip)')].filter((e) => e.offsetParent && e.getBoundingClientRect().height < 44).map((e) => `under 44 px: ${e.textContent.trim()}`),
        ]);
        ok(!bad.length, `${tag}, ${when}: nothing is cut${bad.length ? `, but ${bad.join(' | ')}` : ''}`);
      };
      // Alexandra's link went out, three answers came back.
      await cut('the link');
      for (const [n, f] of [['Maximiliana', '4040404'], ['Bartholomew', '0444440']]) await open(P, linkOf([['Alexandra', '4444444'], [n, f]]));
      await open(P, linkOf([['Alexandra', '4444444'], ['Sam', '0040400']]));
      ok(P.forms('{names} answered this link too.', { names: '' }).some((x) => x.split(/[:.]/)[0].trim().length > 0) && /Maximiliana/.test(await said(offer(P))) && /Bartholomew/.test(await said(offer(P))), `${tag}: ${await said(offer(P).locator('p').first())}`);
      await cut('two more answers');
      await shot(P, `words-${lang}${isDark ? '-dark' : ''}-1`, true);
      await button(P, 'Put the answers together').click();
      await button(P, 'Send it to everyone').waitFor();
      await cut('together');
      await shot(P, `words-${lang}${isDark ? '-dark' : ''}-2`, true);
      if (lang !== 'en') ok(!/answered|answers|Nobody|everyone|Your times/i.test(await said(P.p.locator('main'))), `${tag}: no English left`);
      await open(P, B + '/t');
      await cut('the card');
      await end(P);
      // Somebody who answered: their own link, and another person's answer.
      const Q = await phone(b, { lang, width: 320, height: 640, dark: isDark });
      await answer(Q, mine, 'Sam');
      P.p = Q.p;
      await cut('answered and sent');
      await shot(Q, `words-${lang}${isDark ? '-dark' : ''}-3`, true);
      await open(Q, linkOf([['Alexandra', '4444444'], ['Bartholomew', '0444440']]));
      ok(await Q.p.getByTestId('filled-in').isVisible(), `${tag}: ${await said(Q.p.getByTestId('filled-in'))}`);
      await cut('times filled in');
      await button(Q, 'Show our overlap').click();
      await button(Q, 'Send it back').click();
      await button(Q, 'Make my own link').click();
      await Q.p.getByText(Q.t('Your free times are filled in. Check them, then get your link.')).waitFor();
      await cut('their own link');
      await end(Q);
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
