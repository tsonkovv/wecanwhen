// The picture of a week to share (WCW-262), beta build only (NEXT_PUBLIC_WEEK_PICTURE=beta): from the calendar, Today, "Your week
// together" and the Sunday minute to the share sheet. It reads what is really drawn (every text, where it stands, and the mark),
// so it can say that nobody's name, no clock time and no plan nobody picked is on it, in five languages, light and dark, for a
// chat and for a story; then a week with nothing in it, a computer that saves instead, an iPhone that saves, and a no.
// With WEEK_OFF=1 it checks a normal build instead: no way to it anywhere.
//   BASE_URL=http://localhost:3000 node e2e/week-picture.cjs
const fs = require('fs');
const { chromium, devices } = require('playwright');
const { quiet, WIDEST } = require('./quiet-guide.cjs');
const B = process.env.BASE_URL || 'http://localhost:3000';
const SHOTS = process.env.SCREENSHOT_DIR;
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const until = async (fn, what) => { for (const t = Date.now(); Date.now() - t < 8000; await new Promise((r) => setTimeout(r, 50))) if (await fn()) return ok(true, what); throw new Error('FAIL (timeout): ' + what); };
const WED = '2027-03-10T15:00:00+01:00', SUN = '2027-03-14T10:00:00+01:00', LATE = '2027-03-14T23:10:00+01:00';
const at = (day, time) => +new Date(`2027-03-${String(day).padStart(2, '0')}T${time}:00+01:00`);
const shot = async (p, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await p.waitForTimeout(700); await p.screenshot({ path: `${SHOTS}/week-${name}.png` }); };

const sheet = (p) => p.getByRole('dialog').filter({ has: p.locator('.poll-card-preview') }).last();
const img = (p) => sheet(p).locator('.poll-card-preview img');
const button = (p, name) => sheet(p).getByRole('button', { name, exact: true });

/** Every text that lands on a picture, with its box in the picture's own pixels, and every drawing. */
function watch() {
  const C = CanvasRenderingContext2D.prototype, fill = C.fillText, image = C.drawImage;
  const all = (window.__pictures = new Map());
  const of = (ctx) => { if (!all.has(ctx.canvas)) all.set(ctx.canvas, { texts: [], images: [] }); return all.get(ctx.canvas); };
  C.fillText = function (t, x, y, ...rest) {
    const w = this.measureText(t).width, m = this.getTransform(), size = parseFloat(/(\d+(\.\d+)?)px/.exec(this.font)[1]);
    const from = this.textAlign === 'right' ? x - w : this.textAlign === 'center' ? x - w / 2 : x;
    const a = m.transformPoint({ x: from, y }), b = m.transformPoint({ x: from + w, y });
    of(this).texts.push({ t, left: a.x, right: b.x, top: Math.min(a.y, b.y) - size * 0.72, foot: Math.max(a.y, b.y), size, font: this.font });
    return fill.call(this, t, x, y, ...rest);
  };
  C.drawImage = function (el, ...rest) { of(this).images.push({ src: el.src ?? '', box: rest }); return image.call(this, el, ...rest); };
}
/** What is on the picture that is shown now. */
const drawn = (p) => p.evaluate(() => { const [canvas, x] = [...window.__pictures].filter(([c]) => c.width === 1080).at(-1); const texts = x.texts.map((i) => ({ ...i, t: i.t.replace(/\u00a0/g, ' ') })); return { ...x, texts, W: canvas.width, H: canvas.height, text: texts.map((i) => i.t).join('\n') }; });
/** Changes something and waits until the picture shows it. */
async function redrawn(p, change) {
  const was = await img(p).getAttribute('src');
  await change();
  await p.waitForFunction((s) => { const el = document.querySelector('dialog[open] .poll-card-preview img, [role="dialog"] .poll-card-preview img'); return el && el.getAttribute('src') !== s; }, was);
  return drawn(p);
}
/** What sticks out or lies over something else. */
function untidy({ texts, W, H }) {
  const out = texts.filter((x) => x.left < 60 || x.right > W - 60 || x.top < 20 || x.foot > H - 10).map((x) => `${x.t} sticks out`);
  texts.forEach((a, i) => texts.slice(i + 1).forEach((b) => { if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.foot, b.foot) - Math.max(a.top, b.top) > 2) out.push(`${a.t} over ${b.t}`); }));
  return out;
}

const WEEK = {
  busy: [...[8, 9, 10].map((d) => ['me', at(d, '22:00'), at(d + 1, '06:00')]), ...[8, 9, 10, 11, 12].map((d) => ['demo-jamie', at(d, '06:00'), at(d, '14:00')])],
  free: [[at(11, '17:00'), at(11, '23:00')], [at(13, '08:00'), at(13, '23:30')], [at(14, '08:00'), at(14, '22:00')]],
  plans: [['Pizza and a film', at(11, '18:15'), at(11, '21:45')], ['Lunch at Marta’s', at(13, '12:00'), at(13, '14:00')]],
};
/** Five kinds of shifts and four plans: as much as one picture will ever have to hold. */
const FULL = {
  busy: [...WEEK.busy.slice(0, 5), ['me', at(11, '14:00'), at(11, '22:00')], ['me', at(12, '14:00'), at(12, '22:00')], ['demo-jamie', at(12, '07:00'), at(12, '19:00')], ['demo-jamie', at(14, '08:00'), at(15, '08:00')]],
  free: [8, 9, 10, 11, 12, 13].map((d) => [at(d, '15:00'), at(d, '21:00')]).filter(([a]) => new Date(a).getDate() < 11 || new Date(a).getDate() === 13),
  plans: [...WEEK.plans, ['A walk with everybody and their dogs, then cake at our place', at(10, '17:00'), at(10, '19:00')], ['Ice skating', at(14, '14:00'), at(14, '16:00')]],
};
const PLANS_ONLY = { busy: [], free: [], plans: WEEK.plans };

async function open(b, opts, { lang, now = WED, week = WEEK, all = false, share = 'yes', prefs = {} } = {}) {
  const ctx = await quiet(b, { ...opts, locale: 'en-GB', timezoneId: 'Europe/Prague' });
  const p = await ctx.newPage(), errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.clock.install({ time: new Date(now) });
  await p.addInitScript(watch);
  await p.addInitScript((how) => {
    window.__shared = [];
    navigator.canShare = how === 'none' ? undefined : () => true;
    navigator.share = async (d) => { if (window.__no) throw new DOMException('no', 'AbortError'); window.__shared.push({ text: d.text, name: d.files?.[0]?.name, type: d.files?.[0]?.type, size: d.files?.[0]?.size }); };
  }, share);
  await p.goto(`${B}/app`);
  await p.getByRole('button', { name: /demo data/i }).click();
  await p.waitForSelector('main .today-widget');
  await p.evaluate(([w, o, x]) => {
    localStorage.setItem('wcw-prefs', JSON.stringify({ ...JSON.parse(localStorage.getItem('wcw-prefs') || '{}'), ...x, ...(o.lang ? { language: o.lang } : {}) }));
    const s = JSON.parse(localStorage.getItem('wcw-data-v1')), home = s.spaces.find((x) => x.members.some((m) => m.id === 'demo-jamie'));
    s.activeSpaceId = o.all ? null : home.id;
    s.availability = []; s.events = []; s.tasks = []; s.polls = [];
    let n = 0;
    const said = (memberId, status, start, end) => s.availability.push({ id: `a${n++}`, spaceId: home.id, memberId, status, start, end });
    w.busy.forEach(([who, a, b]) => said(who, 'busy', a, b));
    w.free.forEach(([a, b]) => home.members.forEach((m) => said(m.id, 'free', a, b)));
    w.plans.forEach(([title, start, end], i) => s.events.push({ id: `p${i}`, spaceId: home.id, title, start, end, allDay: false }));
    localStorage.setItem('wcw-data-v1', JSON.stringify(s));
  }, [week, { lang, all }, prefs]);
  await p.reload();
  await p.waitForSelector('main .today-widget');
  return { ctx, p, errors };
}
const done = async ({ ctx, errors }, what) => { ok(!errors.length, `${what}: no page errors ${errors.join(' | ')}`); await ctx.close(); };

async function off(b) {
  const x = await open(b, devices['iPhone 13'], { now: SUN, prefs: { sundayMinute: true }, week: { ...WEEK, plans: [['Dinner', at(4, '19:00'), at(4, '21:00')], ['Dinner out', at(16, '19:00'), at(16, '21:00')]] } }), { p } = x;
  await p.getByTestId('sunday-minute').getByText('This week has a plan').waitFor();
  ok(!(await p.getByRole('button', { name: /share your week/i }).count()), 'a normal build has no way to it on Today, the Sunday minute too');
  await p.goto(`${B}/app/calendar`);
  await p.getByRole('link', { name: 'Paint my days' }).waitFor();
  ok(!(await p.getByRole('button', { name: /share your week/i }).count()), 'nor in the calendar');
  await done(x, 'a normal build');
}

const ROOM = [[390, 844], [375, 667], [320, 640]];
async function fromCalendar(b) {
  const x = await open(b, devices['iPhone 13']), { p } = x;
  await p.goto(`${B}/app/calendar`);
  await p.getByRole('button', { name: 'Share your week' }).click();
  await img(p).waitFor();
  const alt = await img(p).getAttribute('alt');
  ok(alt === 'Our week, 8 – 14 Mar. Early shifts: 5. Night shifts: 3. Still free together: Saturday and Sunday.', `it says what it shows: ${alt}`);
  let d = await drawn(p);
  ok(d.W === 1080 && d.H >= 1080 && d.H <= 1350, `for a chat or a post: ${d.W} × ${d.H}`);
  for (const t of ['Our week', '8 – 14 Mar', 'Early shifts', 'Night shifts', 'Still free together', 'Saturday and Sunday', 'Somebody’s busy', 'Free together', 'A plan', 'When are you all free?', 'wecanwhen.app']) ok(d.texts.some((i) => i.t === t), `on it: ${t}`);
  const names = await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('wcw-data-v1')); return s.spaces.flatMap((sp) => [sp.name, ...sp.members.map((m) => m.name)]).concat(s.name ?? [], s.profile?.name ?? []).filter((n) => n && n.length > 1); });
  ok(names.length > 3 && !names.some((n) => d.text.includes(n)), `nobody’s name and no space’s (${[...new Set(names)].length} looked for)`);
  ok(!/\d\d?:\d\d/.test(d.text) && !/Pizza|Lunch/.test(d.text), 'no clock time, and no plan’s name before one is picked');
  ok(!/demo|example|sample|dramati/i.test(d.text), 'and nothing that calls it an example');
  const mark = await p.evaluate(async (src) => { const file = await (await fetch('/brand/mark.svg')).text(), used = await (await fetch(src)).text(); return used.replace(' width="480" height="400"', '') === file.trimEnd(); }, d.images.at(-1).src);
  const [, , w, h] = d.images.at(-1).box;
  ok(mark && d.images.length === 1 && Math.abs(w / h - await p.evaluate(async () => { const v = /viewBox="([^"]+)"/.exec(await (await fetch('/brand/mark.svg')).text())[1].split(/\s+/).map(Number); return v[2] / v[3]; })) < 0.01, `the mark is the logo file as it is, in its own proportions (${Math.round(w)} × ${Math.round(h)})`);
  ok(!untidy(d).length, `nothing sticks out or lies over something else ${untidy(d).join(' | ')}`);
  await shot(p, 'sheet');

  for (const [width, height] of ROOM) {
    await p.setViewportSize({ width, height });
    await p.waitForTimeout(400);
    const box = await button(p, 'Share').boundingBox(), pic = await img(p).boundingBox();
    ok(box.y + box.height <= height && pic.y >= 0 && pic.y + pic.height <= box.y, `${width} × ${height}: the picture and Share are on the screen without scrolling`);
  }
  await p.setViewportSize({ width: 390, height: 844 });

  d = await redrawn(p, () => button(p, 'Sat: Lunch at Marta’s').click());
  ok(/Lunch at Marta’s/.test(d.text) && /Sat 13/.test(d.text) && !/Pizza/.test(d.text), 'a plan that is tapped is named on it, the other isn’t');
  ok(/Saturday: Lunch at Marta’s\./.test(await img(p).getAttribute('alt')), 'and read out');
  d = await redrawn(p, () => sheet(p).getByRole('radio', { name: 'Dark' }).click());
  ok(!untidy(d).length && /Lunch/.test(d.text), 'dark: the same week');
  d = await redrawn(p, () => sheet(p).getByRole('radio', { name: 'Story' }).click());
  const all = d.texts.map((i) => [i.top, i.foot]).flat();
  ok(d.H === 1920 && Math.min(...all) >= 250 && Math.max(...all) <= 1580, `a story keeps clear of the phone’s own bars (${Math.round(Math.min(...all))} to ${Math.round(Math.max(...all))} of 1920)`);
  await shot(p, 'story');

  await p.evaluate(() => { window.__no = true; });
  await button(p, 'Share').click();
  await p.waitForTimeout(500);
  ok(await sheet(p).isVisible() && await p.evaluate(() => window.__shared.length) === 0, 'a no in the phone’s own sheet: it stays, nothing is sent');
  await p.evaluate(() => { window.__no = false; });
  await button(p, 'Share').click();
  await p.waitForFunction(() => window.__shared.length === 1);
  const sent = (await p.evaluate(() => window.__shared))[0];
  ok(sent.type === 'image/png' && sent.size > 40_000 && sent.name === 'Our week, 8 – 14 Mar.png', `Share hands over the picture (${sent.name}, ${Math.round(sent.size / 1024)} KB)`);
  ok(sent.text === 'Our week. When are you all free? wecanwhen.app/?s=card', `with a line and the link: ${sent.text}`);
  await until(async () => !(await p.locator('.poll-card-preview').count()) || !(await sheet(p).isVisible()), 'and the sheet closes');
  await done(x, 'from the calendar');
}

/** This week, the next, one further on; and one with nothing in it. */
async function weeks(b) {
  const x = await open(b, devices['iPhone 13']), { p } = x;
  await p.goto(`${B}/app/calendar`);
  await p.getByRole('button', { name: 'Share your week' }).click();
  await img(p).waitFor();
  await sheet(p).getByRole('radio', { name: 'Next week' }).click();
  const box = p.getByRole('dialog').filter({ hasText: 'Nothing here yet' });
  await box.waitFor();
  ok(/15 – 21 Mar/.test(await box.innerText()) && !(await box.locator('.poll-card-preview').count()) && !(await box.getByRole('button', { name: /^Share$|Save/ }).count()), 'a week with nothing in it: it says so, no picture and no Share');
  await shot(p, 'empty');
  await box.getByRole('button', { name: 'Add plan' }).click();
  await p.getByRole('dialog').getByLabel(/What|Title/i).first().waitFor();
  ok(await p.evaluate(() => [...document.querySelectorAll('dialog[open] input, [role="dialog"] input')].some((i) => i.value === '2027-03-15')) || /15 Mar/.test(await p.getByRole('dialog').last().innerText()), 'Add plan opens on its first day');
  await p.goto(`${B}/app/calendar`);
  await p.getByRole('button', { name: 'Next week' }).click();
  await p.getByRole('button', { name: 'Share your week' }).click();
  await box.getByRole('link', { name: 'Paint my days' }).click();
  await p.waitForURL(/\/app\/paint\?space=.+&day=2027-03-15/);
  ok(true, 'and Paint my days on that week');
  await p.goto(`${B}/app/paint?day=2027-05-03`);
  await p.getByText(/May 2027/).first().waitFor();
  ok(true, 'the month it is asked for opens');

  await p.goto(`${B}/app/calendar`);
  for (let i = 0; i < 2; i++) await p.getByRole('button', { name: 'Next week' }).click();
  await p.getByRole('button', { name: 'Share your week' }).click();
  await box.waitFor();
  ok(/22 – 28 Mar/.test(await box.innerText()) && !(await box.getByRole('radio').count()), 'a week further on is just that one');

  await p.goto(`${B}/app/calendar`);
  await p.getByRole('button', { name: 'Previous week' }).click();
  await p.getByRole('button', { name: 'Back to today' }).waitFor();
  await until(async () => !(await p.getByRole('button', { name: 'Share your week' }).count()) && await p.getByRole('link', { name: 'Paint my days' }).count() > 0, 'a week that is over has no way to it');
  await done(x, 'weeks');
}

/** The public page for shift workers, and its copy for AI apps, promise only what the picture keeps: it counts "Night shift" by the hours. */
async function promise(b, now, before) {
  const p = await (await quiet(b, { locale: 'en-GB' })).newPage();
  await p.goto(`${B}/shifts`);
  for (const [what, text] of [['/shifts', await p.locator('main').innerText()], ['its copy for AI apps', await (await fetch(`${B}/md/shifts.markdown`)).text()]]) ok(text.includes(now) && !text.includes(before), `${what} says: ${now}`);
  await p.context().close();
}
const CALLED = 'never where you work or what you call the shift.', IS = 'never where you work or what the shift is.';

/** Opened a second time it starts afresh: nothing from the last time goes out by accident. */
async function again(b) {
  let x = await open(b, devices['iPhone 13'], { all: true }), p = x.p;
  const door = p.locator('[data-widget="shifts"]').getByRole('button', { name: 'Share your week' }), whose = p.getByRole('dialog', { name: 'Whose week?' });
  await door.click();
  await whose.getByRole('button', { name: /Home/ }).click();
  await img(p).waitFor();
  await redrawn(p, () => button(p, 'Sat: Lunch at Marta’s').click());
  await sheet(p).getByRole('button', { name: 'Close' }).click();
  await until(async () => !(await p.locator('.poll-card-preview').count()) || !(await sheet(p).isVisible()), 'put away');
  await door.click();
  await until(() => whose.isVisible(), 'with all spaces in view it asks again whose week it is');
  await whose.getByRole('button', { name: /Home/ }).click();
  await img(p).waitFor();
  ok(!/Lunch/.test(await img(p).getAttribute('alt')) && !(await sheet(p).locator('[role="group"] button[aria-pressed="true"]').count()), 'and no plan’s name is on it from the last time');
  await done(x, 'opened again');

  x = await open(b, devices['iPhone 13'], { week: { ...WEEK, free: [...WEEK.free, [at(20, '10:00'), at(20, '22:00')]] } }); p = x.p;
  const today = p.locator('[data-widget="shifts"]').getByRole('button', { name: 'Share your week' });
  await today.click();
  await img(p).waitFor();
  ok(/8 – 14 Mar/.test(await img(p).getAttribute('alt')), 'on Wednesday it is of this week');
  await sheet(p).getByRole('button', { name: 'Close' }).click();
  await until(async () => !(await p.locator('.poll-card-preview').count()) || !(await sheet(p).isVisible()), 'put away');
  await p.clock.fastForward(8 * 24 * 3_600_000);
  await p.waitForTimeout(500);
  await today.click();
  await img(p).waitFor();
  await until(async () => /15 – 21 Mar/.test(await img(p).getAttribute('alt')), 'eight days later, with the app never closed, of the week that is on then');
  await done(x, 'days later');
}

/** Somebody hasn't said anything, and more names than one picture holds. */
async function gaps(b) {
  const mine = [['me', at(8, '22:00'), at(9, '06:00')], ['me', at(9, '22:00'), at(10, '06:00')]];
  let x = await open(b, devices['iPhone 13'], { week: { busy: mine, free: [], plans: WEEK.plans } }), p = x.p;
  await p.goto(`${B}/app/calendar`);
  await p.getByRole('button', { name: 'Share your week' }).click();
  await img(p).waitFor();
  const note = sheet(p).getByText(/^Nothing marked for these days yet: Jamie\./), pic = await img(p).boundingBox();
  ok(await note.count() === 1 && (await note.boundingBox()).y < pic.y, 'somebody who hasn’t said anything is named in the sheet, above the picture');
  let d = await drawn(p);
  ok(/Not sure yet/.test(d.text) && !/Jamie|Free together/.test(d.text) && !untidy(d).length, 'and on the picture blank time is “not sure”, without a name');
  for (const [width, height] of ROOM) {
    await p.setViewportSize({ width, height });
    await p.waitForTimeout(400);
    const box = await button(p, 'Share').boundingBox();
    ok(box.y + box.height <= height, `${width} × ${height}: with that line Share is still on the screen`);
  }
  await shot(p, 'silent');
  await done(x, 'somebody silent');

  // A plan of mine somewhere else, inside time everybody here has marked free: said where somebody who shares at once sees it.
  x = await open(b, devices['iPhone 13']); p = x.p;
  await p.evaluate(([a, z]) => { const s = JSON.parse(localStorage.getItem('wcw-data-v1')); s.events.push({ id: 'elsewhere', spaceId: s.spaces.find((q) => q.kind === 'personal').id, title: 'Dentist', start: a, end: z, allDay: false }); localStorage.setItem('wcw-data-v1', JSON.stringify(s)); }, [at(13, '15:00'), at(13, '18:00')]);
  for (const [lang, words] of [['en', /^The picture only knows what everyone can see\./], ['bg', /^Картинката знае само/]]) {
    await p.evaluate((l) => localStorage.setItem('wcw-prefs', JSON.stringify({ ...JSON.parse(localStorage.getItem('wcw-prefs') || '{}'), language: l })), lang);
    await p.goto(`${B}/app/calendar`);
    await p.getByRole('button', { name: WORDS[lang][0] }).click();
    await img(p).waitFor();
    const warning = sheet(p).getByText(words);
    for (const [width, height] of ROOM) {
      await p.setViewportSize({ width, height });
      await p.waitForTimeout(400);
      const said = await warning.boundingBox(), shown = await img(p).boundingBox(), go = await button(p, WORDS[lang][2]).boundingBox();
      ok(said.y >= 0 && said.y + said.height <= shown.y && go.y + go.height <= height, `${lang}, ${width} × ${height}: “check your own plans” stands above the picture, and Share is still on the screen`);
    }
    ok(!/Dentist/.test((await drawn(p)).text), `${lang}: and that plan is not on it`);
    await shot(p, `mine-elsewhere-${lang}`);
  }
  await done(x, 'a plan of mine elsewhere');

  x = await open(b, devices['iPhone 13'], { week: { busy: [], free: [], plans: [] } }); p = x.p;
  await p.evaluate(([a, z]) => { const s = JSON.parse(localStorage.getItem('wcw-data-v1')); s.availability.push({ id: 'mine', spaceId: s.activeSpaceId, memberId: 'me', status: 'free', start: a, end: z }); localStorage.setItem('wcw-data-v1', JSON.stringify(s)); }, [at(13, '10:00'), at(13, '20:00')]);
  await p.goto(`${B}/app/calendar`);
  await p.getByRole('button', { name: 'Share your week' }).click();
  const box = p.getByRole('dialog', { name: 'Share your week' });
  await box.getByRole('button', { name: 'Add plan' }).waitFor();
  ok(/Nothing marked for these days yet: Jamie\./.test(await box.innerText()) && !(await box.getByRole('link', { name: 'Paint my days' }).count()), 'my days are in and Jamie’s aren’t: it says so, and doesn’t send me to paint again');
  await shot(p, 'empty-waiting');
  // Jamie has nights and I have only said when I'm free: her hours stay off, and nobody has to paint anything again.
  await p.evaluate(([a, z]) => { const s = JSON.parse(localStorage.getItem('wcw-data-v1')); s.availability.push({ id: 'hers', spaceId: s.activeSpaceId, memberId: 'demo-jamie', status: 'busy', start: a, end: z }); localStorage.setItem('wcw-data-v1', JSON.stringify(s)); }, [at(9, '22:00'), at(10, '06:00')]);
  await p.goto(`${B}/app/calendar`);
  await p.getByRole('button', { name: 'Share your week' }).click();
  await box.getByText(/You’re not all free at the same time yet/).waitFor();
  ok(!(await box.getByRole('link', { name: 'Paint my days' }).count()) && await box.getByRole('button', { name: 'Add plan' }).isVisible() && !/Jamie/.test(await box.innerText()), 'only Jamie is busy and I marked when I’m free: it says what is missing, and a plan is what’s left to add');
  await shot(p, 'empty-theirs');
  await done(x, 'only mine');

  const many = ['Breakfast', 'A swim', 'Lunch at Marta’s', 'The market', 'Board games', 'A film'];
  x = await open(b, devices['iPhone 13'], { week: { ...WEEK, plans: many.map((t, i) => [t, at(13, `${10 + 2 * i}:00`), at(13, `${11 + 2 * i}:00`)]) } }); p = x.p;
  await p.goto(`${B}/app/calendar`);
  await p.getByRole('button', { name: 'Share your week' }).click();
  await img(p).waitFor();
  for (const t of many) await redrawn(p, () => button(p, `Sat: ${t}`).click());
  d = await drawn(p);
  const on = many.filter((t) => d.texts.some((i) => i.t === t)), alt = await img(p).getAttribute('alt');
  ok(on.length === 3 && /\+ 3 more/.test(d.text) && !untidy(d).length, `six names picked: ${on.length} are on it, and “+ 3 more”`);
  ok(many.every((t) => alt.includes(`: ${t}.`) === on.includes(t)), 'only those are read out');
  await sheet(p).getByText('Not every name fits. The rest stand as “+ 3 more”.').waitFor();
  ok(true, 'and the sheet says that not every name fits');
  await done(x, 'many names');
}

/** The other ways to it: Today's timeline, "Your week together", the Sunday minute. */
async function doors(b) {
  let x = await open(b, devices['iPhone 13'], { all: true }), p = x.p;
  await p.locator('[data-widget="shifts"]').getByRole('button', { name: 'Share your week' }).click();
  const whose = p.getByRole('dialog', { name: 'Whose week?' });
  await whose.waitFor();
  ok(!/Personal/.test(await whose.innerText()) && /Home/.test(await whose.innerText()), 'with all spaces in view it asks whose week, never a space of my own');
  await shot(p, 'whose');
  await whose.getByRole('button', { name: /Home/ }).click();
  await img(p).waitFor();
  ok(/^Home, 8 – 14 Mar$/m.test(await sheet(p).innerText()), 'and says whose it is above the picture, not on it');
  await sheet(p).getByRole('button', { name: 'Close' }).click();
  await until(() => p.locator('[data-widget="shifts"]').getByRole('button', { name: 'Share your week' }).evaluate((el) => el === document.activeElement), 'put away, the keyboard carries on where it was opened');
  await p.locator('[data-widget="shifts"]').getByRole('button', { name: 'Share your week' }).click();
  await whose.getByRole('button', { name: /Home/ }).click();
  await img(p).waitFor();
  // Another window leaves the space: a picture of it can't stay, nor turn into one of another space.
  const other = await x.ctx.newPage();
  await other.goto(`${B}/version.json`);
  await other.evaluate(() => { const s = JSON.parse(localStorage.getItem('wcw-data-v1')); s.spaces = s.spaces.filter((y) => !y.members.some((m) => m.id === 'demo-jamie') || y.kind === 'personal'); localStorage.setItem('wcw-data-v1', JSON.stringify(s)); });
  await until(async () => !(await p.locator('.poll-card-preview').count()) && !(await whose.isVisible()), 'the space is gone: so is the sheet, and it doesn’t ask about another one');
  await p.waitForTimeout(1200);
  ok(!(await p.getByRole('dialog').filter({ visible: true }).count()), 'and nothing comes up later');
  await other.close();
  await done(x, 'Today');

  x = await open(b, devices['iPhone 13'], { now: LATE, week: { ...WEEK, free: [...WEEK.free, [at(17, '17:00'), at(17, '22:00')]] } }); p = x.p;
  await p.locator('[data-widget="shifts"]').getByRole('button', { name: 'Share your week' }).click();
  await img(p).waitFor();
  ok(/15 – 21 Mar/.test(await img(p).getAttribute('alt')) && await sheet(p).getByRole('radio', { name: 'Next week' }).isChecked(), 'on a Sunday night this week has nothing left, so it opens on the next');
  await done(x, 'Sunday night');

  x = await open(b, devices['iPhone 13']); p = x.p;
  await p.getByTestId('score').click();
  const week = p.getByTestId('week-sheet');
  await week.getByRole('button', { name: 'Share your week' }).click();
  await img(p).waitFor();
  await until(async () => !(await week.isVisible()), 'from “Your week together”: that sheet makes room');
  ok(/8 – 14 Mar/.test(await img(p).getAttribute('alt')), 'and the picture is of the week it is about');
  await sheet(p).getByRole('button', { name: 'Close' }).click();
  await until(() => p.evaluate(() => document.activeElement?.getAttribute('data-testid') === 'score'), 'put away, the keyboard carries on at the row that opened that sheet');
  await done(x, 'Your week together');

  x = await open(b, devices['iPhone 13'], { now: SUN, prefs: { sundayMinute: true }, week: { ...WEEK, plans: [['Dinner', at(4, '19:00'), at(4, '21:00')], ['Dinner out', at(16, '19:00'), at(16, '21:00')]] } }); p = x.p;
  await p.evaluate(() => { window.__offers = []; addEventListener('wcw-pro-trigger', (e) => window.__offers.push(e.detail.trigger)); });
  const minute = p.getByTestId('sunday-minute');
  await minute.getByText('This week has a plan').waitFor();
  await p.waitForTimeout(2500);
  ok(await p.evaluate(() => window.__offers.length) === 0, 'the Sunday minute: no offer of Pro comes over the button');
  await minute.scrollIntoViewIfNeeded();
  await shot(p, 'sunday');
  await minute.getByRole('button', { name: 'Share your week' }).click();
  await img(p).waitFor();
  ok(/15 – 21 Mar/.test(await img(p).getAttribute('alt')) && /Plans together: Tuesday/.test(await img(p).getAttribute('alt')), 'it opens on the week that comes, with its plan');
  await sheet(p).getByRole('button', { name: 'Close' }).click();
  await minute.getByRole('button', { name: 'Done for this Sunday' }).click();
  await until(async () => (await p.evaluate(() => window.__offers)).join() === 'sunday', 'once the card is put away, Pro may ask as before');
  await done(x, 'the Sunday minute');
  x = await open(b, { ...devices['iPhone 13'], viewport: { width: 320, height: 640 } }, { now: SUN, prefs: { sundayMinute: true }, week: { ...WEEK, plans: [['Dinner', at(4, '19:00'), at(4, '21:00')], ['Dinner out', at(16, '19:00'), at(16, '21:00')]] } }); p = x.p;
  for (const [lang, [door]] of Object.entries(WORDS)) {
    await p.evaluate((l) => localStorage.setItem('wcw-prefs', JSON.stringify({ ...JSON.parse(localStorage.getItem('wcw-prefs')), language: l })), lang);
    await p.reload();
    const say = p.getByTestId('sunday-minute').getByRole('button', { name: door });
    await say.waitFor();
    ok(await say.evaluate((el) => { const box = el.getBoundingClientRect(), words = document.createRange(); words.selectNodeContents(el); const w = words.getBoundingClientRect(); return box.right <= innerWidth && w.right <= box.right - 4 && w.bottom <= box.bottom && [...el.querySelectorAll('*')].every((y) => y.scrollWidth <= y.clientWidth || getComputedStyle(y).textOverflow !== 'ellipsis'); }), `${lang}: the button in the Sunday minute is whole at 320 px`);
  }
  await done(x, 'the Sunday minute');

  x = await open(b, devices['iPhone 13']); p = x.p;
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('wcw-data-v1')); s.activeSpaceId = s.spaces.find((y) => y.kind === 'personal').id; localStorage.setItem('wcw-data-v1', JSON.stringify(s)); });
  await p.goto(`${B}/app/calendar`);
  await p.getByRole('link', { name: 'Paint my days' }).waitFor();
  ok(!(await p.getByRole('button', { name: 'Share your week' }).count()), 'in a space of my own there is no week of ours');
  await done(x, 'Personal');
}

/** Saved instead of sent: a computer that can't hand a picture over, and an iPhone's photos. */
async function saves(b) {
  let x = await open(b, { viewport: { width: 1280, height: 860 }, permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true }, { share: 'none' }), p = x.p;
  await p.goto(`${B}/app/calendar`);
  await p.getByRole('button', { name: 'Share your week' }).click();
  await img(p).waitFor();
  ok(!(await button(p, 'Share').count()), 'a browser that can’t hand a picture over says Save, not Share');
  await shot(p, 'desktop');
  await button(p, 'Copy wecanwhen.app').click();
  await until(async () => await p.evaluate(() => navigator.clipboard.readText()) === 'https://wecanwhen.app/?s=card', 'Copy wecanwhen.app says where it goes, and copies one that works');
  const [file] = await Promise.all([p.waitForEvent('download'), button(p, 'Save the picture').click()]);
  ok(file.suggestedFilename() === 'Our week, 8 – 14 Mar.png' && fs.statSync(await file.path()).size > 40_000, `it is saved as ${file.suggestedFilename()}`);
  ok(await p.evaluate(() => navigator.clipboard.readText()) === 'Our week. When are you all free? wecanwhen.app/?s=card', 'with the line and the link on the clipboard');
  await p.getByText('Picture saved and link copied. Drop both in the group chat.').waitFor();
  await done(x, 'a computer');

  x = await open(b, devices['iPhone 13']); p = x.p;
  await p.goto(`${B}/app/calendar`);
  await p.getByRole('button', { name: 'Share your week' }).click();
  await img(p).waitFor();
  await button(p, 'Save the picture').click();
  await p.waitForFunction(() => window.__shared.length === 1);
  const kept = (await p.evaluate(() => window.__shared))[0];
  ok(kept.text === undefined && kept.type === 'image/png', 'an iPhone saves a picture from its own sheet, so it goes there alone');
  await done(x, 'an iPhone');
}

/** Without a connection: whatever was opened once on this phone still makes its picture. */
async function offline(b) {
  const { appCached } = require('./offline-ready.cjs');
  const x = await open(b, devices['iPhone 13']), { ctx, p } = x;
  if (await appCached(p) !== true) { console.log('· no service worker here (a dev server): the offline part is left out'); return done(x, 'offline'); }
  await ctx.setOffline(true);
  await p.goto(`${B}/app/calendar`);
  await p.getByRole('button', { name: 'Share your week' }).click();
  await img(p).waitFor();
  const d = await drawn(p);
  ok(d.images.length === 1 && /Saturday and Sunday/.test(d.text), 'with no connection the picture is made all the same');
  await ctx.setOffline(false);
  await done(x, 'offline');
}

/** A slow connection: the letters come after the sheet has opened. The picture waits for them, also where the phone has no Arial. */
async function letters(b) {
  const x = await open(b, { ...devices['iPhone 13'], serviceWorkers: 'block' }), { p } = x;
  let come, held = 0;
  const here = new Promise((r) => { come = r; });
  await p.route(/\.woff2/, async (r) => { held++; await here; await r.continue(); });
  await p.goto(`${B}/app/calendar`, { waitUntil: 'commit' });
  await p.getByRole('button', { name: 'Share your week' }).click();
  await p.getByRole('dialog', { name: 'Share your week' }).waitFor();
  await p.waitForTimeout(1500);
  ok(held > 0 && !(await p.locator('.poll-card-preview img').count()), `while its letters are on the way there is no picture (${held} fonts held back)`);
  come();
  await img(p).waitFor();
  const { texts } = await drawn(p);
  const odd = await p.evaluate((all) => { const c = document.createElement('canvas').getContext('2d'); return all.filter((i) => { c.font = i.font; return Math.abs(c.measureText(i.t).width - (i.right - i.left)) > 3; }).map((i) => i.t); }, texts);
  ok(!odd.length, `then it is drawn in the app’s own ${odd.join(' | ')}`);
  await done(x, 'slow letters');
}

const WORDS = {
  en: ['Share your week', 'Our week', 'Share', 'Dark', 'Story'], cs: ['Sdílet týden', 'Náš týden', 'Sdílet', 'Tmavý', 'Příběh'], pl: ['Udostępnij tydzień', 'Nasz tydzień', 'Udostępnij', 'Ciemny', 'Relacja'],
  uk: ['Поділитися тижнем', 'Наш тиждень', 'Поділитися', 'Темна', 'Історія'], bg: ['Сподели седмицата', 'Нашата седмица', 'Сподели', 'Тъмна', 'История'],
};
/** What's new after the update: one card that shows the button in the calendar, whole on the smallest phone, and nothing for somebody alone. */
async function news(b) {
  for (const lang of Object.keys(WORDS)) {
    const x = await open(b, { ...devices['iPhone 13'], viewport: { width: 320, height: 568 } }, { lang }), { p } = x, card = p.locator('.guide-card');
    const update = async () => { await p.evaluate(() => localStorage.setItem('wcw-guide', JSON.stringify({ tourDone: true, seen: '0.9.0' }))); await p.goto(`${B}/app`); };
    await update();
    await card.waitFor();
    await p.waitForTimeout(700);
    await card.getByRole('button').last().click(); // "Show me"
    await p.waitForURL(/\/app\/calendar/);
    await p.waitForTimeout(900);
    await shot(p, `news-${lang}`);
    const door = p.locator('[data-tour="share-week"]'), at = await door.boundingBox(), box = await card.boundingBox();
    ok((await card.getByRole('heading').innerText()).trim() === WORDS[lang][0] && await door.isVisible(), `${lang}: What’s new names the button in the calendar`);
    ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= 320 && box.y + box.height <= 568 && (box.y >= at.y + at.height || box.y + box.height <= at.y), `${lang}: its card is on the screen and not over the button`);
    const cut = await card.evaluate((el) => [el, ...el.querySelectorAll('*')].filter((n) => n.clientWidth && (n.scrollWidth > n.clientWidth + 1 || (/auto|scroll/.test(getComputedStyle(n).overflowY) && n.scrollHeight > n.clientHeight))).map((n) => n.textContent.slice(0, 30)));
    ok(!cut.length, `${lang}: whole, with nothing to scroll ${cut.join(' | ')}`);
    await card.getByRole('button').last().click();
    await card.waitFor({ state: 'detached' });
    if (lang === 'en') {
      await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('wcw-data-v1')); s.activeSpaceId = s.spaces.find((q) => q.kind === 'personal').id; localStorage.setItem('wcw-data-v1', JSON.stringify(s)); });
      await update();
      await p.waitForSelector('main .today-widget');
      await p.waitForTimeout(2500);
      ok(!(await card.count()), 'with only the personal space on screen, where the button isn’t, it is not named');
      await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('wcw-data-v1')); s.activeSpaceId = null; for (const q of s.spaces) for (const m of q.members) if (m.id !== 'me') m.name = 'Former member'; localStorage.setItem('wcw-data-v1', JSON.stringify(s)); });
      await update();
      await p.waitForSelector('main .today-widget');
      await p.waitForTimeout(2500);
      ok(!(await card.count()), 'nor where the others have deleted their accounts');
      await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('wcw-data-v1')); s.spaces = s.spaces.filter((q) => q.kind === 'personal'); s.activeSpaceId = null; localStorage.setItem('wcw-data-v1', JSON.stringify(s)); });
      await update();
      await p.waitForSelector('main .today-widget');
      await p.waitForTimeout(2500);
      ok(!(await card.count()), 'somebody alone is told nothing of it');
    }
    await done(x, `${lang}, what’s new`);
  }
}

async function language(b, lang) {
  const [door, title] = WORDS[lang];
  for (const [what, week] of [['a week', WEEK], ['a very full week', FULL], ['only plans', PLANS_ONLY]]) {
    const x = await open(b, { ...devices['iPhone 13'], viewport: { width: 320, height: 640 } }, { lang, week, now: '2027-03-08T07:00:00+01:00' }), { p } = x;
    await p.goto(`${B}/app/calendar`);
    await p.getByRole('button', { name: door }).click();
    await img(p).waitFor();
    const more = sheet(p).locator('[role="group"] button[aria-pressed="false"]');
    while (await more.count()) await redrawn(p, () => more.first().click());
    const d = await drawn(p);
    ok(d.texts.some((i) => i.t === title) && !untidy(d).length, `${lang}, ${what}: every word has its place ${untidy(d).join(' | ')}`);
    ok(!/\.\.|\. \./.test(await img(p).getAttribute('alt')), `${lang}, ${what}: read out, every sentence ends once`);
    const cut = d.texts.filter((i) => i.t.endsWith('…') && !/^A walk/.test(i.t));
    ok(!cut.length, `${lang}, ${what}: none of our own words is cut short ${cut.map((i) => i.t).join(' | ')}`);
    if (lang !== 'en') { const left = d.texts.filter((i) => /shift|busy|free|week|together/i.test(i.t)); ok(!left.length, `${lang}, ${what}: no English left on it ${left.map((i) => i.t).join(' | ')}`); }
    const wide = await sheet(p).evaluate((el) => [...el.querySelectorAll('button, [role="radio"], .astryx-text, h2')].filter((n) => n.offsetParent && n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).overflowX !== 'visible').map((n) => n.innerText));
    ok(!wide.length && await p.evaluate(() => document.documentElement.scrollWidth) <= 320, `${lang}, ${what}: the sheet fits 320 px ${wide.join(' | ')}`);
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); const url = await img(p).evaluate(async (el) => { const c = document.createElement('canvas'); c.width = el.naturalWidth; c.height = el.naturalHeight; c.getContext('2d').drawImage(el, 0, 0); return c.toDataURL(); }); fs.writeFileSync(`${SHOTS}/picture-${lang}-${what.replace(/ /g, '-')}.png`, Buffer.from(url.split(',')[1], 'base64')); await shot(p, `sheet-${lang}-${what.replace(/ /g, '-')}`); }
    await done(x, `${lang}, ${what}`);
  }
  const x = await open(b, { ...devices['iPhone 13'], viewport: { width: 320, height: 568 } }, { lang, prefs: { textSize: 'xl' } }), { p } = x;
  await p.goto(`${B}/app/calendar`);
  await p.getByRole('button', { name: door }).click();
  await img(p).waitFor();
  const cut = await sheet(p).evaluate((el) => [...el.querySelectorAll('button, button *, h2')].filter((n) => n.clientWidth && n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).overflowX !== 'visible').map((n) => n.textContent));
  ok(!cut.length, `${lang}, with the largest text: every button can be read whole ${cut.join(' | ')}`);
  await shot(p, `largest-${lang}`);
  await done(x, `${lang}, the largest text`);
}

(async () => {
  // A machine without a language set would save every file with a “–” or a “č” in its name as “download”.
  const b = await chromium.launch({ ...WIDEST, env: { ...process.env, LC_ALL: 'C.UTF-8' } });
  const parts = { promise: (x) => promise(x, CALLED, IS), calendar: fromCalendar, weeks, again, gaps, doors, saves, letters, offline, news, ...Object.fromEntries(Object.keys(WORDS).map((l) => [l, (x) => language(x, l)])) };
  if (process.env.WEEK_OFF) { await off(b); await promise(b, IS, CALLED); }
  else for (const [name, run] of Object.entries(parts)) if (!process.env.WEEK_ONLY || process.env.WEEK_ONLY.split(',').includes(name)) await run(b);
  await b.close();
  console.log(process.env.WEEK_OFF ? '\n✓ the picture of a week stays hidden' : '\n✓ the picture of a week');
})().catch((e) => { console.error(e); process.exit(1); });
