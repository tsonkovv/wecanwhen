// Drop it in on two signed-in phones (WCW-259), against a LOCAL Supabase stack: what one types and confirms asks the
// other, who answers with one tap; the answer comes back without a reload. A plan's other time moves it only after the
// asker's yes. Somebody without the app answers in the browser through the poll's link, with no account.
// Runs from scripts/e2e-sync-local.sh.
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const { createClient } = require('@supabase/supabase-js');
const { BASE_URL: B, SB_URL, SB_KEY, E2E_A, E2E_B, E2E_PASSWORD, SCREENSHOT_DIR: SHOTS } = process.env;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const until = async (fn, what, ms = 20000) => {
  for (const t = Date.now(); Date.now() - t < ms; await new Promise((r) => setTimeout(r, 200))) { try { if (await fn()) return ok(true, what); } catch {} }
  throw new Error('FAIL (timeout): ' + what);
};
const must = ({ data, error }) => { if (error) throw error; return data; };
const says = async (el) => (await el.innerText()).replace(/⁠/g, '');
const shot = async (p, name) => { if (SHOTS) { require('fs').mkdirSync(SHOTS, { recursive: true }); await p.waitForTimeout(500); await p.screenshot({ path: `${SHOTS}/two-${name}.png` }); } };

async function login(email) {
  const c = createClient(SB_URL, SB_KEY, { auth: { persistSession: false } });
  return { c, session: must(await c.auth.signInWithPassword({ email, password: E2E_PASSWORD })).session };
}

(async () => {
  const [alex, robin] = [await login(E2E_A), await login(E2E_B)];
  const home = must(await alex.c.rpc('create_space', { p_name: 'Two phones', p_kind: 'couple', p_people: ['Robin'] }));
  const robinM = must(await alex.c.from('space_members').select('id, display_name').eq('space_id', home)).find((m) => m.display_name === 'Robin').id;
  must(await robin.c.rpc('claim_invitation', { p_token: must(await alex.c.rpc('create_invitation', { p_space: home, p_member: robinM })) }));
  const crew = must(await alex.c.rpc('create_space', { p_name: 'By name only', p_kind: 'friends', p_people: ['Sam'] }));

  const b = await chromium.launch(), errors = [];
  const phone = async (who, path = '/app') => {
    const ctx = await quiet(b, { ...devices['iPhone 13'], locale: 'en-GB', timezoneId: 'Europe/Prague' });
    if (who) await ctx.addInitScript((s) => { if (!localStorage.getItem('wcw-auth')) localStorage.setItem('wcw-auth', s); }, JSON.stringify(who.session));
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(B + path);
    if (who) await p.getByRole('navigation', { name: 'Main' }).waitFor();
    return p;
  };
  const [A, R] = [await phone(alex), await phone(robin)];
  const card = R.getByTestId('asked-card'), times = [];
  const drop = async (line, submit = 'Add and ask', space) => {
    await A.goto(`${B}/app`);
    await A.getByRole('button', { name: 'Add', exact: true }).first().click();
    const box = A.getByRole('textbox', { name: 'Type it in a few words' });
    await box.waitFor();
    await box.fill(line);
    const sheet = A.getByRole('dialog').filter({ visible: true }).last();
    if (space) await sheet.getByRole('button', { name: space, exact: true }).click();
    return { sheet, send: () => sheet.getByRole('button', { name: submit, exact: true }).click() };
  };
  /** One tap on the other phone, timed: from the tap to the question gone, and to the answer on the first phone. */
  const answer = async (kind, button, seen) => {
    const t = Date.now();
    await button.click();
    await R.locator(`[data-testid="asked-card"][data-kind="${kind}"]`).waitFor({ state: 'hidden' });
    const here = Date.now() - t;
    await until(async () => seen.test(await says(A.getByTestId('my-asks'))), `${kind}: the answer is on the first phone (${seen.source})`);
    times.push(`${kind}: ${here} ms here, ${Date.now() - t} ms there`);
  };
  try {
    await A.getByText('Two phones').first().waitFor();
    const start = Date.now();
    await (await drop('ramen tomorrow 7pm?', 'Add and ask', 'Two phones')).send();
    await R.locator('[data-testid="asked-card"][data-kind="event"]').waitFor({ timeout: 20000 });
    ok(/asks/.test(await says(card)) && /Ramen/.test(await says(card)) && /19:00–21:00/.test(await says(card)), `the plan asks on the other phone, without a reload (${Date.now() - start} ms after Add opened)`);
    await shot(R, 'asked');
    await answer('event', card.getByRole('button', { name: 'Yes', exact: true }), /Robin: yes/);
    await shot(A, 'answered');
    const ramen = must(await alex.c.from('events').select('id, starts_at').eq('space_id', home).eq('title', 'Ramen'))[0];
    ok(!!ramen, 'the plan is in the account');

    await (await drop('milk, eggs', 'Add and ask', 'Two phones')).send();
    await R.locator('[data-testid="asked-card"][data-kind="shopping"]').waitFor({ timeout: 20000 });
    await answer('shopping', card.getByRole('button', { name: 'Yes', exact: true }), /Milk, Eggs[\s\S]*Robin: yes/);

    await (await drop('bins tomorrow', 'Add and ask', 'Two phones')).send();
    await R.locator('[data-testid="asked-card"][data-kind="task"]').waitFor({ timeout: 20000 });
    await card.getByRole('button', { name: 'Change', exact: true }).click();
    const day = card.getByRole('group', { name: 'Quick days' }).getByRole('button').nth(3);
    await answer('task', day, /Bins[\s\S]*Robin: change/);
    await until(async () => must(await alex.c.from('tasks').select('assignee_id').eq('space_id', home).eq('title', 'Bins'))[0].assignee_id === robinM, 'Change with a day: the task is theirs on that day');

    await (await drop('rent 900', 'Add and ask', 'Two phones')).send();
    await R.locator('[data-testid="asked-card"][data-kind="expense"]').waitFor({ timeout: 20000 });
    await answer('expense', card.getByRole('button', { name: 'No', exact: true }), /Rent[\s\S]*Robin: no/);

    // Another time: the plan stays where it is until whoever made it says yes.
    await (await drop('cinema tomorrow 8pm?', 'Add and ask', 'Two phones')).send();
    await R.locator('[data-testid="asked-card"][data-kind="event"]').waitFor({ timeout: 20000 });
    const was = must(await alex.c.from('events').select('starts_at').eq('space_id', home).eq('title', 'Cinema'))[0].starts_at;
    await card.getByRole('button', { name: 'Change', exact: true }).click();
    const other = card.getByRole('button', { name: 'Another time', exact: true });
    if (await other.count()) await other.click();
    await card.getByRole('group', { name: 'Quick days' }).getByRole('button').nth(4).click();
    await card.getByRole('button', { name: 'Suggest this time' }).click();
    const mine = A.locator('[data-testid="asked-card"][data-kind="event"]');
    await mine.waitFor({ timeout: 20000 });
    ok(/suggests another time/.test(await says(mine)) && /Instead of/.test(await says(mine)), 'the asker is asked about the other time');
    await shot(A, 'other-time');
    ok(must(await alex.c.from('events').select('starts_at').eq('space_id', home).eq('title', 'Cinema'))[0].starts_at === was, 'the plan hasn’t moved');
    await mine.getByRole('button', { name: 'Yes', exact: true }).click();
    await until(async () => must(await robin.c.from('events').select('starts_at').eq('space_id', home).eq('title', 'Cinema'))[0].starts_at !== was, 'after the yes it has, for both');

    // Somebody who is only a name here: the poll's link, no app and no account.
    const p = await drop('ramen or sushi?', 'Add and get the link', 'By name only');
    await p.sheet.getByRole('switch', { name: 'Ask Sam with a link' }).click();
    await p.send();
    let link;
    await until(async () => { link = must(await alex.c.from('polls').select('id').eq('space_id', crew))[0]; return !!link; }, 'the poll is in the account');
    const vote = A.getByRole('dialog').filter({ visible: true }).last();
    let to = '';
    await until(async () => (to = (await vote.innerText()).match(/\/vote#[\w-]+/)?.[0] ?? ''), 'its link is on the screen');
    await shot(A, 'link');
    const guest = await phone(null, to);
    const sushi = guest.getByRole('button', { name: /Sushi/ }).or(guest.getByRole('checkbox', { name: /Sushi/ })).first();
    await sushi.waitFor();
    const t = Date.now();
    await sushi.click();
    await guest.getByLabel('Your name').fill('Sam');
    await guest.getByRole('button', { name: /^Vote|^Send/ }).first().click();
    await guest.getByText('Thanks, Sam. Your vote is in.').waitFor();
    const sam = must(await alex.c.from('space_members').select('id').eq('space_id', crew).eq('display_name', 'Sam'))[0].id;
    ok(must(await alex.c.from('poll_votes').select('member_id').eq('space_id', crew)).some((v) => v.member_id === sam), 'Sam’s vote is in, as Sam’s: a browser and a name, no app and no account');
    times.push(`guest: ${Date.now() - t} ms`);
    await shot(guest, 'guest');
    ok(!errors.length, `no page errors ${errors.join(' | ')}`);
    console.log('  timing:', times.join('; '));
  } catch (e) {
    await shot(A, 'fail-a'); await shot(R, 'fail-b');
    throw e;
  } finally { await b.close(); }
})().catch((e) => { console.error(e.message); process.exit(1); });
