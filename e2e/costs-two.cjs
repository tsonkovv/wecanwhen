// Costs without the debt talk on two signed-in phones (WCW-217), against a LOCAL Supabase stack:
// a plan's cost and a treat reach the other person, their thanks comes back, the balances agree,
// and taking thanks back reaches the payer too. A bill split with somebody who isn't in the space yet
// is there for them once they join (WCW-244), also when an open invite link holds the last seat (WCW-245).
// Runs from scripts/e2e-sync-local.sh, after sync.cjs.
const { chromium, devices } = require('playwright');
const { quiet } = require('./quiet-guide.cjs');
const { createClient } = require('@supabase/supabase-js');
const { BASE_URL: B, SB_URL, SB_KEY, E2E_A, E2E_B, E2E_PASSWORD } = process.env;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const until = async (fn, what, ms = 20000) => {
  for (const t = Date.now(); Date.now() - t < ms; await new Promise((r) => setTimeout(r, 300))) { try { if (await fn()) return ok(true, what); } catch {} }
  throw new Error('FAIL (timeout): ' + what);
};
const must = ({ data, error }) => { if (error) throw error; return data; };
const H = 3_600_000;
const sheet = (p) => p.getByRole('dialog').filter({ visible: true }).last();

async function login(email) {
  const c = createClient(SB_URL, SB_KEY, { auth: { persistSession: false } });
  return { c, session: must(await c.auth.signInWithPassword({ email, password: E2E_PASSWORD })).session };
}

(async () => {
  const [alex, robin] = [await login(E2E_A), await login(E2E_B)];
  // Alex, Robin (own account) and Sam (a name) share a space with a plan that ended an hour ago.
  const home = must(await alex.c.rpc('create_space', { p_name: 'Costs test', p_kind: 'couple', p_people: ['Robin', 'Sam'] }));
  const people = must(await alex.c.from('space_members').select('id, display_name').eq('space_id', home));
  const robinM = people.find((m) => m.display_name === 'Robin').id;
  must(await robin.c.rpc('claim_invitation', { p_token: must(await alex.c.rpc('create_invitation', { p_space: home, p_member: robinM })) }));
  must(await alex.c.from('events').insert({ space_id: home, title: 'Ramen night', starts_at: new Date(Date.now() - 3 * H).toISOString(), ends_at: new Date(Date.now() - H).toISOString() }));

  const b = await chromium.launch();
  const errors = [];
  const phone = async (who) => {
    const ctx = await quiet(b, { ...devices['iPhone 13'], locale: 'en-GB', timezoneId: 'Europe/Prague' });
    await ctx.addInitScript((s) => { if (!localStorage.getItem('wcw-auth')) localStorage.setItem('wcw-auth', s); }, JSON.stringify(who.session));
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(`${B}/app`);
    await p.getByRole('navigation', { name: 'Main' }).waitFor();
    return p;
  };
  const [A, R] = [await phone(alex), await phone(robin)];
  try {
    const costs = `${B}/app/space?id=${home}&tab=money`;
    await A.goto(costs);
    await A.getByTestId('plan-cost').getByRole('button', { name: 'Add what it cost' }).click();
    await sheet(A).getByLabel('What did it come to?').fill('900');
    await sheet(A).getByRole('button', { name: 'I covered it' }).click();
    const row = async (title) => must(await alex.c.from('expenses').select('id, treat, event_id, expense_shares(amount_minor)').eq('space_id', home).eq('title', title))[0];
    await until(async () => { const e = await row('Ramen night'); return e && !e.treat && e.event_id && e.expense_shares.length === 3; }, 'the plan’s cost is in the account, tied to its plan and split');

    await R.getByTestId('thanks-card').getByText('covered “Ramen night”').waitFor({ timeout: 20000 });
    ok(!/\d{3}/.test(await R.getByTestId('thanks-card').innerText()), 'the other phone gets a thank-you card, without an amount and without a reload');
    await R.getByTestId('thanks-card').getByRole('button', { name: 'Say thanks' }).click();
    await until(async () => /Thanks from Robin/.test(await A.locator('main').innerText()), 'the thanks shows on the payer’s phone');

    await A.getByRole('button', { name: 'Add a cost', exact: true }).first().click();
    await sheet(A).getByLabel('What for').fill('Tea');
    await sheet(A).getByLabel('Amount').fill('120');
    await sheet(A).getByRole('group', { name: 'Split the bill?' }).getByRole('button', { name: 'My treat' }).click();
    await sheet(A).locator('button[type=submit]').click();
    await until(async () => { const e = await row('Tea'); return e?.treat && e.expense_shares.length === 1; }, 'the treat is saved as a treat, all of it the payer’s');

    await R.goto(costs);
    await until(async () => /’s treat/.test(await R.locator('main').innerText()) && /Tea/.test(await R.locator('main').innerText()), 'the other phone sees it as a treat');
    ok(/300/.test(await R.getByTestId('costs-summary').innerText()) && /600/.test(await A.getByTestId('costs-summary').innerText()), 'both balances agree, and the treat is in neither');

    const mine = must(await robin.c.from('expense_thanks').select('expense_id').eq('space_id', home));
    ok(mine.length === 1, 'one thanks in the account');
    await R.getByRole('button', { name: 'More for Ramen night' }).click();
    const back = R.getByText('Take thanks back').filter({ visible: true }).first();
    await back.waitFor();
    await R.waitForTimeout(600); // the menu is still opening: a tap now lands beside it and closes it
    await back.click();
    await until(async () => !/Thanks from Robin/.test(await A.locator('main').innerText()), 'taking it back reaches the payer');

    // Alex alone in a second space splits a bill with somebody who isn't in it yet (WCW-244). Robin comes in with the cost, and finds it after joining.
    const trip = must(await alex.c.rpc('create_space', { p_name: 'Trip test', p_kind: 'couple', p_people: [] }));
    const openSpace = async (p, name, id, tab = 'money') => {
      await p.goto(`${B}/app/spaces`);
      await p.locator('main').getByText(name).first().waitFor(); // it is on this phone now
      await p.goto(`${B}/app/space?id=${id}&tab=${tab}`);
    };
    const openTrip = (p) => openSpace(p, 'Trip test', trip);
    await openTrip(A);
    await A.getByRole('button', { name: 'Split a bill', exact: true }).click();
    await sheet(A).getByLabel('What for').fill('Cabin');
    await sheet(A).getByLabel('Amount').fill('800');
    await sheet(A).getByRole('group', { name: 'Who with?' }).getByRole('textbox').fill('Robin');
    await sheet(A).locator('button[type=submit]').click();
    const typed = async () => must(await alex.c.from('space_members').select('id, user_id').eq('space_id', trip).eq('display_name', 'Robin'))[0];
    await until(async () => {
      const who = await typed(), [cost] = must(await alex.c.from('expenses').select('expense_shares(member_id, amount_minor)').eq('space_id', trip).eq('title', 'Cabin'));
      return who && !who.user_id && cost.expense_shares.length === 2 && cost.expense_shares.some((x) => x.member_id === who.id && x.amount_minor === 40000);
    }, 'somebody typed into a cost reaches the account with it, as a person who hasn’t joined');
    must(await robin.c.rpc('claim_invitation', { p_token: must(await alex.c.rpc('create_invitation', { p_space: trip, p_member: (await typed()).id })) }));
    await openTrip(R);
    await until(async () => /Cabin/.test(await R.locator('main').innerText()) && /400/.test(await R.getByTestId('costs-summary').innerText()), 'invited later, they find the cost and their part of it');

    // The usual way round: the invite link went out first and nobody has opened it yet. It holds the last seat, so the
    // account has none for a name typed into a bill (WCW-245). Both wait on this phone, and go over to whoever comes in by the link.
    must(await alex.c.from('spaces').delete().eq('id', trip));
    must(await robin.c.from('profiles').update({ display_name: 'Robin' }).eq('id', robin.session.user.id));
    const flat = must(await alex.c.rpc('create_space', { p_name: 'Flat test', p_kind: 'couple', p_people: [] }));
    const link = must(await alex.c.rpc('create_invitation', { p_space: flat, p_member: null }));
    const shot = async (name) => { if (process.env.E2E_SHOTS) { await A.waitForTimeout(900); await A.screenshot({ path: `${process.env.E2E_SHOTS}/costs-two-${name}.png` }); } };
    const said = (p) => p.locator('main').innerText(), onlyHere = async (p) => ((await said(p)).match(/Only on this device/g) ?? []).length;
    // On the smallest phone every word of it is there too: beside a long amount, and beside the button to invite.
    const small = async (where) => {
      const { width, height } = A.viewportSize();
      await A.setViewportSize({ width: 320, height });
      await until(() => A.locator('main').getByText('Only on this device', { exact: true }).first().evaluate((el) => {
        const text = document.createRange(); text.selectNodeContents(el);
        const words = text.getBoundingClientRect();
        for (let box = el; box.tagName !== 'MAIN'; box = box.parentElement) {
          const edge = box.getBoundingClientRect(), css = getComputedStyle(box);
          if ((css.overflowX !== 'visible' || css.clipPath !== 'none') && (words.left < edge.left - 1 || words.right > edge.right + 1)) return false;
        }
        return words.width > 0;
      }), `on the smallest phone the words aren’t cut ${where}`, 6000);
      await A.setViewportSize({ width, height });
    };
    const there = async () => ({ people: must(await alex.c.from('space_members').select('id, user_id, display_name').eq('space_id', flat)), costs: must(await alex.c.from('expenses').select('title, expense_shares(member_id, amount_minor)').eq('space_id', flat)) });
    await openSpace(A, 'Flat test', flat);
    await A.getByRole('button', { name: 'Split a bill', exact: true }).click();
    await sheet(A).getByLabel('What for').fill('Sofa');
    await sheet(A).getByLabel('Amount').fill('12480.50');
    await sheet(A).getByRole('group', { name: 'Who with?' }).getByRole('textbox').fill('Robin');
    await sheet(A).locator('button[type=submit]').click();
    await until(async () => await onlyHere(A) === 1 && /Sofa/.test(await said(A)), 'no seat for the typed name: the bill stays, and says that it is on this phone only');
    await A.reload();
    await until(async () => await onlyHere(A) === 1 && /Sofa/.test(await said(A)) && /6,240\.25/.test(await A.getByTestId('costs-summary').innerText()), 'also after opening the app again, with what is to be paid back');
    ok(await there().then((x) => x.people.length === 1 && !x.costs.length), 'the account has neither of them');
    await shot('only-here');
    await small('in the list of costs');
    await A.goto(`${B}/app/budget?space=${flat}`);
    await until(async () => await onlyHere(A) === 1 && /Sofa/.test(await said(A)), 'the Budget page says it as well');
    ok(await A.getByRole('button', { name: /^Change Sofa, .*12,480\.50\. Only on this device$/ }).count() === 1, 'also to a screen reader');
    await small('on the Budget page');
    await A.goto(`${B}/app/you`);
    await until(async () => (await A.getByRole('status').allTextContents()).some((t) => t.trim().startsWith('Only on this device: Robin, Sofa. Flat test is full: an unused invite link counts as a person for 7 days')), 'Settings says what waits, and why');
    await openSpace(A, 'Flat test', flat, 'people');
    await until(async () => await onlyHere(A) === 1, 'their name says it too');
    await small('beside their name');
    await A.getByRole('button', { name: 'Invite Robin', exact: true }).click();
    await A.getByRole('dialog', { name: 'Invite Robin' }).getByText('Flat test is full: an unused invite link counts as a person for 7 days.').waitFor();
    ok(true, 'and why they can’t be invited by name');

    // A to-do that takes turns passes by the name that waits: every tick counts, for the others too.
    await A.goto(`${B}/app/add?type=task&title=${encodeURIComponent('Bins weekly')}`);
    const form = A.locator('main');
    await form.getByRole('button', { name: 'Flat test', exact: true }).click();
    await form.getByRole('switch', { name: /Take turns/ }).click();
    ok(await form.getByRole('group', { name: 'Who' }).getByRole('button', { name: 'Robin (only on this device)' }).count() === 1, 'who does it: the name that waits says so');
    await form.locator('button[type=submit]').click();
    const bins = async () => must(await alex.c.from('tasks').select('title, due_on, assignee_id, repeat').eq('space_id', flat))[0];
    let was;
    await until(async () => (was = await bins())?.repeat?.rotate?.length === 2, 'a weekly to-do with turns is in the account');
    await openSpace(A, 'Flat test', flat, 'tasks');
    for (const n of ['once', 'twice']) {
      const before = was;
      await A.locator('main').getByRole('checkbox', { name: 'Done: Bins' }).click();
      await until(async () => (was = await bins()).due_on > before.due_on && was.assignee_id === before.assignee_id, `ticked off ${n}: it moves on in the account`);
      await A.waitForTimeout(2500); // the row leaves, the next download comes
      ok((await bins()).due_on === was.due_on && !(await said(A)).includes('Robin’s turn'), `and stays there (${was.due_on})`);
    }
    await A.locator('main .row-title').filter({ hasText: 'Bins' }).first().click();
    await sheet(A).getByRole('group', { name: 'Who' }).getByRole('button', { name: 'Me', exact: true }).waitFor();
    ok(!(await sheet(A).getByRole('group', { name: 'Who' }).getByRole('button', { name: /Robin/ }).count()), 'a to-do the others have can’t go to the name that waits');
    await A.goto(`${B}/app/you`);
    await until(async () => (await A.getByRole('status').allTextContents()).some((t) => t.trim().startsWith('Only on this device: Robin, Sofa.')), 'and the account line says no more than before');

    must(await robin.c.rpc('claim_invitation', { p_token: link }));
    await openSpace(R, 'Flat test', flat);
    await openSpace(A, 'Flat test', flat);
    await until(async () => (await there()).people.length === 2, 'Robin opens the link and takes the seat');
    await until(async () => await onlyHere(A) === 1 && /Sofa/.test(await said(A)), 'the bill is with the typed Robin still');
    ok(!/Sofa/.test(await said(R)), 'so the one who joined doesn’t see it');
    await A.getByText('Sofa').first().click();
    const between = sheet(A).getByRole('group', { name: 'Split equally between' });
    await between.getByRole('button', { name: 'Robin', exact: true }).waitFor();
    await sheet(A).getByText('Flat test is full. Until there is room, this cost is on this device only. Have they joined since? Tap their other name instead, and everyone sees it.').waitFor();
    ok(true, 'the cost says why it is only here, and what to do now that they are in');
    await between.scrollIntoViewIfNeeded();
    await shot('both-names');
    await sheet(A).getByRole('button', { name: 'By what each had', exact: true }).click();
    await sheet(A).getByLabel('Robin (only on this device) had').fill('100');
    await sheet(A).getByText(/Until there is room, this cost is on this device only\.$/).waitFor();
    ok(true, 'by what each had there is no name to tap, so it doesn’t say to tap one');
    await sheet(A).getByRole('button', { name: 'Equally', exact: true }).click();
    await between.getByRole('button', { name: 'Robin (only on this device)' }).click();
    await between.getByRole('button', { name: 'Robin', exact: true }).click();
    ok(!(await sheet(A).getByText(/Until there is room/).count()), 'with the other name the note goes');
    await sheet(A).locator('button[type=submit]').click();
    await until(async () => {
      const x = await there(), me = x.people.find((m) => m.user_id === robin.session.user.id);
      return x.people.length === 2 && x.costs.length === 1 && x.costs[0].expense_shares.length === 2 && x.costs[0].expense_shares.some((y) => y.member_id === me.id && Math.abs(y.amount_minor - 624025) <= 1);
    }, 'the bill goes up, with Robin’s half on the Robin who joined');
    await until(async () => /Sofa/.test(await said(R)) && /6,240\.2/.test(await R.getByTestId('costs-summary').innerText()), 'and is on their phone');
    ok(await onlyHere(A) === 0, 'the bill no longer says that it is only here');
    // The next one is between the two who are there, without a thought.
    await A.getByRole('button', { name: 'Add a cost', exact: true }).first().click();
    await sheet(A).getByLabel('What for').fill('Lamp');
    await sheet(A).getByLabel('Amount').fill('80');
    await sheet(A).locator('button[type=submit]').click();
    await until(async () => (await there()).costs.some((x) => x.title === 'Lamp' && x.expense_shares.length === 2 && x.expense_shares.every((y) => y.amount_minor === 4000)), 'the next cost is split between the two who are there, not with the name that waits');
    await openSpace(A, 'Flat test', flat, 'people');
    const waiting = A.getByRole('listitem').filter({ hasText: 'Only on this device' });
    await waiting.getByRole('button', { name: 'More for Robin' }).click();
    await A.waitForTimeout(600); // the menu slides in
    await A.getByText('Remove from space').filter({ visible: true }).first().click();
    await A.getByRole('alertdialog').getByRole('button', { name: /^Remove/ }).click();
    await until(async () => await onlyHere(A) === 0 && (await A.getByRole('listitem').filter({ hasText: 'Robin' }).count()) === 1, 'the typed name can go, now that nothing needs it');
    await A.goto(`${B}/app/you`);
    await until(async () => { const all = await A.getByRole('status').allTextContents(); return all.length && !all.some((t) => /Only on this device|couldn’t/.test(t)); }, 'and Settings has nothing left that waits');
    ok((await there()).people.length === 2, 'both are still in the space');
    ok(!errors.length, `no page errors ${errors.join(' | ')}`);
    console.log('COSTS ON TWO PHONES PASSED');
  } catch (e) {
    if (process.env.E2E_SHOTS) for (const [n, p] of [['alex', A], ['robin', R]]) await p.screenshot({ path: `${process.env.E2E_SHOTS}/costs-two-${n}.png`, fullPage: true }).catch(() => {});
    throw e;
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
