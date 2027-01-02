// Both people's changes stay (WCW-267), on two signed-in phones against a LOCAL Supabase stack: while one of them has no
// connection to the account, both change the same plan, grocery item and to-do, write down the same payment and close the
// same poll. Afterwards every change is there, and what was done twice counts once. Runs from scripts/e2e-sync-local.sh.
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const { createClient } = require('@supabase/supabase-js');
const { BASE_URL: B, SB_URL, SB_KEY, E2E_A, E2E_B, E2E_PASSWORD, E2E_SHOTS } = process.env;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const until = async (fn, what, ms = 20000) => {
  let last;
  for (const t = Date.now(); Date.now() - t < ms; await new Promise((r) => setTimeout(r, 300))) { try { last = await fn(); if (last === true) return ok(true, what); } catch (e) { last = e.message; } }
  throw new Error(`FAIL (timeout): ${what} (${typeof last === 'string' ? last : JSON.stringify(last)})`);
};
const must = ({ data, error }) => { if (error) throw error; return data; };
const sheet = (p) => p.getByRole('dialog').filter({ visible: true }).last();
/** Day `n` from today at an hour, in Prague's winter time. */
const at = (n, hour) => { const d = new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10); return `${d}T${String(hour - 1).padStart(2, '0')}:00:00.000Z`; };
const dayOf = (iso) => iso.slice(0, 10);

async function login(email) {
  const c = createClient(SB_URL, SB_KEY, { auth: { persistSession: false } });
  return { c, session: must(await c.auth.signInWithPassword({ email, password: E2E_PASSWORD })).session };
}

(async () => {
  const [alex, robin] = [await login(E2E_A), await login(E2E_B)];
  const home = must(await alex.c.rpc('create_space', { p_name: 'Both test', p_kind: 'couple', p_people: ['Robin'] }));
  const people = must(await alex.c.from('space_members').select('id, display_name').eq('space_id', home));
  const robinM = people.find((m) => m.display_name === 'Robin').id, alexM = people.find((m) => m.id !== robinM).id;
  must(await robin.c.rpc('claim_invitation', { p_token: must(await alex.c.rpc('create_invitation', { p_space: home, p_member: robinM })) }));
  const make = async (table, row) => must(await alex.c.from(table).insert({ space_id: home, ...row }).select('id'))[0].id;
  const plan = await make('events', { title: 'Dinner', starts_at: at(2, 18), ends_at: at(2, 20) });
  const milk = await make('shopping_items', { title: 'Milk', qty: '1 l' });
  const bins = await make('tasks', { title: 'Bins', due_on: dayOf(at(2, 12)) });
  const poll = await make('polls', { question: 'Cinema?' });
  const sat = await make('poll_options', { poll_id: poll, label: 'Saturday', starts_at: at(5, 18), ends_at: at(5, 20), position: 0 });
  await make('poll_options', { poll_id: poll, label: 'Sunday', starts_at: at(6, 18), ends_at: at(6, 20), position: 1 });
  for (const [who, member_id] of [[alex, alexM], [robin, robinM]]) must(await who.c.from('poll_votes').insert({ space_id: home, option_id: sat, member_id }));
  must(await robin.c.rpc('save_expense', { p_id: crypto.randomUUID(), p_space: home, p_title: 'Tickets', p_paid_by: robinM, p_currency: 'CZK', p_total: 80000, p_spent_on: dayOf(at(0, 12)), p_shares: [{ member_id: alexM, amount_minor: 40000 }, { member_id: robinM, amount_minor: 40000 }] }));
  const row = async (table, id, columns = '*') => must(await alex.c.from(table).select(columns).eq('id', id))[0];

  const b = await chromium.launch();
  const errors = [];
  const phone = async (who) => {
    const ctx = await quiet(b, { ...devices['iPhone 13'], locale: 'en-GB', timezoneId: 'Europe/Prague' });
    ctx.setDefaultTimeout(15000);
    await ctx.addInitScript((s) => { if (!localStorage.getItem('wcw-auth')) localStorage.setItem('wcw-auth', s); }, JSON.stringify(who.session));
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(`${B}/app`);
    await p.getByRole('navigation', { name: 'Main' }).waitFor();
    return p;
  };
  const [A, R] = await Promise.all([phone(alex), phone(robin)]);
  /** The pages still open, only the account can't be reached: a train, a lift, a bad network. */
  const cutOff = (p) => p.context().route(`${SB_URL}/**`, (r) => r.abort());
  const back = async (p) => { await p.context().unroute(`${SB_URL}/**`); await p.evaluate(() => window.dispatchEvent(new Event('online'))); };
  const here = (p, key) => p.evaluate((k) => JSON.parse(localStorage.getItem('wcw-data-v1'))[k], key);
  const waits = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('wcw-outbox-v1') || '[]').length);
  const choose = async (p, more, what) => {
    await p.getByRole('button', { name: more }).first().tap();
    const item = p.getByRole('menuitem', { name: what, exact: true });
    await item.waitFor();
    await p.waitForTimeout(600); // the menu is still opening: a tap now lands beside it and closes it
    await item.tap();
  };
  const tab = (name) => `${B}/app/space?id=${home}&tab=${name}`;
  try {
    for (const p of [A, R]) await until(async () => (await here(p, 'events')).length === 1 && (await here(p, 'polls')).length === 1 && (await here(p, 'expenses')).length === 1, 'the phone has the plan, the poll and the cost');

    // Alex has no connection to the account, and changes a word of the plan, how much milk, and ticks the to-do.
    await cutOff(A);
    await A.goto(`${B}/app/calendar?date=${dayOf(at(2, 18))}`);
    await choose(A, 'More for Dinner', 'Edit');
    await sheet(A).getByRole('textbox', { name: 'What' }).fill('Late dinner');
    await sheet(A).getByRole('button', { name: 'Save' }).tap();
    await until(async () => (await here(A, 'events'))[0].title === 'Late dinner', 'a plan renamed without a connection');
    await A.goto(tab('shopping'));
    await choose(A, 'More for Milk', 'Edit');
    await sheet(A).getByRole('textbox', { name: 'Item' }).fill('2 l Milk');
    await sheet(A).getByRole('button', { name: 'Save' }).tap();
    await until(async () => (await here(A, 'shopping'))[0].qty === '2 l', 'and the amount of milk changed');
    await A.goto(tab('tasks'));
    await A.getByRole('checkbox', { name: /Bins/ }).first().tap();
    await until(async () => (await here(A, 'tasks'))[0].done === true, 'and the to-do ticked');

    // Meanwhile Robin moves the plan, buys the milk, and gives the to-do another name and day.
    must(await robin.c.from('events').update({ starts_at: at(3, 19), ends_at: at(3, 21) }).eq('id', plan));
    must(await robin.c.from('shopping_items').update({ done: true, done_at: new Date().toISOString() }).eq('id', milk));
    must(await robin.c.from('tasks').update({ title: 'Bins and glass', due_on: dayOf(at(4, 12)) }).eq('id', bins));
    await back(A);
    await until(async () => await waits(A) === 0, 'back online, everything goes up');
    const same = (a, b2) => Date.parse(a) === Date.parse(b2);
    const now = { plan: await row('events', plan), milk: await row('shopping_items', milk), bins: await row('tasks', bins) };
    ok(now.plan.title === 'Late dinner' && same(now.plan.starts_at, at(3, 19)) && same(now.plan.ends_at, at(3, 21)), 'the plan has Alex’s name and Robin’s day');
    ok(now.milk.qty === '2 l' && now.milk.done, 'the milk has the new amount and stays bought');
    ok(now.bins.title === 'Bins and glass' && now.bins.due_on === dayOf(at(4, 12)) && now.bins.done, 'the to-do has the new name and day, and is done');
    await until(async () => { const [e] = await here(A, 'events'), [t] = await here(A, 'tasks'); return e.start === Date.parse(at(3, 19)) && t.title === 'Bins and glass' && t.done; }, 'and Alex’s phone shows the same');

    // Alex paid Robin back. Each of them writes it down, and each closes the poll, without hearing of the other.
    await Promise.all([cutOff(A), cutOff(R)]);
    for (const [p, who] of [[A, 'Alex'], [R, 'Robin']]) {
      await p.goto(tab('money'));
      await p.getByRole('button', { name: 'Mark paid' }).first().tap();
      const ask = p.getByRole('alertdialog');
      await ask.waitFor();
      await p.waitForTimeout(600);
      await ask.getByRole('button', { name: 'Record payment' }).tap();
      await until(async () => (await here(p, 'settlements')).length === 1, `${who} writes the payment down`);
      await p.goto(tab('polls'));
      await p.getByRole('button', { name: 'Close poll', exact: true }).tap();
      await until(async () => (await here(p, 'events')).some((e) => e.fromPollId), `${who} closes the poll, and has its plan`);
    }
    await back(A);
    await until(async () => await waits(A) === 0, 'Alex is online again first');
    await back(R);
    await until(async () => await waits(R) === 0, 'then Robin');
    const paid = must(await alex.c.from('settlements').select('id, amount_minor').eq('space_id', home));
    ok(paid.length === 1 && paid[0].amount_minor === 40000, 'the payment counts once');
    const made = must(await alex.c.from('events').select('id').eq('from_poll_id', poll));
    ok(made.length === 1 && (await row('polls', poll)).event_id === made[0].id, 'the poll has one plan, and knows it');
    for (const [p, who] of [[A, 'Alex'], [R, 'Robin']]) {
      await until(async () => (await here(p, 'settlements')).map((x) => x.id).join() === paid[0].id && (await here(p, 'events')).filter((e) => e.fromPollId).map((e) => e.id).join() === made[0].id, `the same on ${who}’s phone`);
      await p.goto(tab('money'));
      await until(async () => /settled up/i.test(await p.locator('main').innerText()), 'which says that nobody owes anything');
    }

    // Once more the same amount, on purpose: that is a second payment.
    const again = crypto.randomUUID();
    must(await robin.c.rpc('save_expense', { p_id: again, p_space: home, p_title: 'More tickets', p_paid_by: robinM, p_currency: 'CZK', p_total: 80000, p_spent_on: dayOf(at(0, 12)), p_shares: [{ member_id: alexM, amount_minor: 40000 }, { member_id: robinM, amount_minor: 40000 }] }));
    await A.getByRole('button', { name: 'Mark paid' }).first().waitFor();
    await A.getByRole('button', { name: 'Mark paid' }).first().tap();
    await A.getByRole('alertdialog').waitFor();
    await A.waitForTimeout(600);
    await A.getByRole('alertdialog').getByRole('button', { name: 'Record payment' }).tap();
    await until(async () => must(await alex.c.from('settlements').select('id').eq('space_id', home)).length === 2, 'the same amount paid once more on the same day is a second payment');
    ok(!errors.length, `no page errors ${errors.join(' | ')}`);
    console.log('BOTH PEOPLE’S CHANGES PASSED');
  } catch (e) {
    if (E2E_SHOTS) for (const [n, p] of [['alex', A], ['robin', R]]) await p.screenshot({ path: `${E2E_SHOTS}/both-two-${n}.png` }).catch(() => {});
    throw e;
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
