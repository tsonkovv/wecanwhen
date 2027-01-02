// One template for every WeCanWhen carousel (4:5, 1080x1350).
// Same grid on every slide: header row (logo + page), kicker, title, body, phone that bleeds off the bottom.
// Cover and last slide are plum; content slides are cream. Each series has one accent colour.
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const A = 'file://' + path.join(__dirname, 'assets') + '/';
const F = 'file://' + path.join(__dirname, 'fonts') + '/';

const css = `
@font-face{font-family:F;src:url(${F}figtree-latin-600-normal.woff2);font-weight:600}
@font-face{font-family:F;src:url(${F}figtree-latin-700-normal.woff2);font-weight:700}
@font-face{font-family:F;src:url(${F}figtree-latin-800-normal.woff2);font-weight:800}
*{margin:0;box-sizing:border-box}
body{width:1080px;height:1350px;overflow:hidden;position:relative;font-family:F,Inter,sans-serif;-webkit-font-smoothing:antialiased}
.light{background:#FFF7F3;color:#2E1649}.dark{background:#1A1225;color:#FBF7FF}
.g{position:absolute;border-radius:50%;filter:blur(100px)}
.head{position:absolute;left:80px;right:80px;top:64px;display:flex;justify-content:space-between;align-items:center;font-weight:700;font-size:28px}
.head img{height:40px}
.page{opacity:.6;font-variant-numeric:tabular-nums}
.kick{position:absolute;left:80px;top:170px;display:flex;align-items:center;gap:18px;font-weight:800;font-size:28px;letter-spacing:3px;text-transform:uppercase}
.badge{width:64px;height:64px;border-radius:20px;display:flex;align-items:center;justify-content:center;font-size:36px;letter-spacing:0;color:#2E1649}
.title{position:absolute;left:80px;right:80px;top:260px;font-weight:800;font-size:66px;line-height:1.03;letter-spacing:-1.5px;text-wrap:balance}
.body{position:absolute;left:80px;right:120px;font-weight:600;font-size:36px;line-height:1.28;opacity:.8;text-wrap:balance}
.ph{position:absolute;left:250px;width:580px;padding:12px;border-radius:66px 66px 0 0;background:#120c1a;box-shadow:0 40px 100px rgba(46,22,73,.28)}
.ph .s{border-radius:54px 54px 0 0;overflow:hidden;height:2000px}
.ph img{display:block;width:556px}
.cover .title{top:300px;font-size:96px}
.cover .body{top:640px;font-size:40px}
.swipe{position:absolute;left:80px;bottom:90px;display:flex;align-items:center;gap:16px;font-weight:800;font-size:34px}
.swipe span{display:inline-flex;width:72px;height:72px;border-radius:50%;align-items:center;justify-content:center;font-size:40px}
.cta{display:inline-block;margin-top:44px;padding:24px 52px;border-radius:999px;font-weight:800;font-size:50px}
.dots{position:absolute;left:0;right:0;bottom:40px;display:flex;justify-content:center;gap:12px}
.dots i{width:12px;height:12px;border-radius:50%;background:currentColor;opacity:.25}.dots i.on{opacity:.9;width:36px;border-radius:6px}
.label{position:absolute;right:80px;top:180px;font-weight:700;font-size:22px;padding:8px 16px;border-radius:999px;opacity:.75}
`;
const glow = (dark, accent) => `<div class="g" style="width:820px;height:820px;left:-300px;top:-320px;background:${dark ? '#7C5CEB' : accent};opacity:${dark ? .5 : .55}"></div><div class="g" style="width:720px;height:720px;right:-320px;bottom:-280px;background:${dark ? '#E59BE0' : '#FFB38C'};opacity:${dark ? .28 : .35}"></div>`;
const head = (i, n, dark) => `<div class="head"><img src="${A}logo-lockup.svg" style="${dark ? 'filter:brightness(0) invert(1)' : ''}"><span class="page">${i} / ${n}</span></div>`;
const dots = (i, n) => `<div class="dots">${Array.from({ length: n }, (_, k) => `<i class="${k + 1 === i ? 'on' : ''}"></i>`).join('')}</div>`;

function slideHtml(series, s, i, n) {
  const dark = s.type !== 'step';
  const acc = series.accent;
  let inner = '';
  if (s.type === 'cover') {
    inner = `<div class="kick" style="color:${acc}">${series.kicker}</div><div class="title">${s.title}</div><div class="body">${s.body}</div>
      <div class="swipe"><span style="background:${acc};color:#1A1225">→</span>Swipe</div>`;
  } else if (s.type === 'step') {
    inner = `<div class="kick"><span class="badge" style="background:${acc}">${s.n}</span>${series.kicker}</div>
      <div style="position:absolute;left:80px;right:110px;top:260px"><div class="title" style="position:static">${s.title}</div><div class="body" style="position:static;margin-top:20px">${s.body}</div></div>
      <div class="ph" style="top:610px"><div class="s"><img src="${A}${s.img}.webp" style="margin-top:${-(s.crop || 0)}px"></div></div>`;
  } else {
    inner = `<div style="position:absolute;left:80px;right:80px;top:300px;text-align:center">
      <img src="${A}mark.svg" style="width:200px"><div class="title" style="position:static;margin-top:40px;font-size:84px">${s.title}</div>
      <div class="body" style="position:static;margin-top:28px">${s.body}</div>
      <div class="cta" style="background:${acc};color:#1A1225">${s.cta}</div></div>`;
  }
  return `<html><head><style>${css}</style></head><body class="${dark ? 'dark' : 'light'} ${s.type}">${glow(dark, acc)}${head(i, n, dark)}${inner}${s.type === 'step' ? '' : dots(i, n)}</body></html>`;
}

const SERIES = [
  { id: 'A-shift-couples', kicker: 'Opposite shifts', accent: '#C9A7F2', slides: [
    { type: 'cover', title: 'Opposite shifts? Find your evenings.', body: 'How couples on different rotas see when they’re both free, in a few taps.' },
    { type: 'step', n: 1, lines: 1, title: 'Tap your free week.', body: 'Morning, afternoon, evening or night. Tap a column to fill it.', img: 'together-pick', crop: 420 },
    { type: 'step', n: 2, lines: 1, title: 'Send one link.', body: 'They tap theirs in the browser and send it back. No app, no sign-up.', img: 'together-link', crop: 140 },
    { type: 'step', n: 3, lines: 1, title: 'See your overlap.', body: 'Lime means you’re both free. The best bet is on top.', img: 'together-result', crop: 340 },
    { type: 'step', n: 4, lines: 2, title: 'Night shift? Past midnight counts.', body: 'In the app, a window from 22:00 to 02:00 stays one window.', img: 'find-time', crop: 230 },
    { type: 'end', title: 'When are we free?', body: 'Your week stays inside the link. Free, no app, no sign-up.', cta: 'wecanwhen.app/t' },
  ] },
  { id: 'B-friends-polls', kicker: 'Friend groups', accent: '#FF9F7F', slides: [
    { type: 'cover', title: '“Soon” is not a plan.', body: 'How a friend group gets from “we should hang out” to a date in the calendar.' },
    { type: 'step', n: 1, lines: 1, title: 'Put a few dates up.', body: 'Everyone votes for what works. No scrolling up the chat.', img: 'poll', crop: 0 },
    { type: 'step', n: 2, lines: 1, title: 'The vote closes.', body: 'Set a closing day. When it comes, close the poll. A tie? You pick.', img: 'poll', crop: 120 },
    { type: 'step', n: 3, lines: 1, title: 'It’s in the calendar.', body: 'Confirmed plans show up for everyone, next to the next shared time.', img: 'today', crop: 250 },
    { type: 'step', n: 4, lines: 1, title: 'Split the bill after.', body: 'Log who paid. It works out the fewest payments to settle.', img: 'split', crop: 0 },
    { type: 'end', title: 'Finally out of the group chat.', body: 'Free core, no ads. Friends who vote never pay.', cta: 'wecanwhen.app' },
  ] },
  { id: 'C-home-money', kicker: 'Shared home', accent: '#E6F29A', slides: [
    { type: 'cover', title: 'Less “who’s doing what?”', body: 'Chores, shopping and shared costs for couples and flatmates, without the nagging.' },
    { type: 'step', n: 1, lines: 1, title: 'Chores that take turns.', body: 'Set it to repeat weekly. Tick it off and it passes to the next person.', img: 'chores', crop: 0 },
    { type: 'step', n: 2, lines: 1, title: 'One shopping list.', body: 'Everyone adds to the same list. Tick it off in the shop.', img: 'home', crop: 230 },
    { type: 'step', n: 3, lines: 1, title: 'Shared costs, exact.', body: 'Log who paid and split it to the cent. Balances stay right when people leave.', img: 'split', crop: 0 },
    { type: 'step', n: 4, lines: 1, title: 'Settle up in a tap.', body: 'The fewest payments to get everyone even. Mark paid, with undo.', img: 'split', crop: 475 },
    { type: 'end', title: 'One home. Fewer reminders.', body: 'Free core, no ads. Your home’s plans stay private.', cta: 'wecanwhen.app' },
  ] },
];

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1080, height: 1350 } });
  const out = path.join(__dirname, 'out', 'carousels');
  fs.mkdirSync(out, { recursive: true });
  for (const series of SERIES) {
    const n = series.slides.length;
    for (const [k, s] of series.slides.entries()) {
      const f = path.join(__dirname, '_c.html');
      fs.writeFileSync(f, slideHtml(series, s, k + 1, n));
      await p.goto('file://' + f);
      await p.evaluate(() => document.fonts.ready); await p.evaluate(() => Promise.all([...document.images].map(i => i.decode()))); await p.waitForTimeout(150);
      await p.screenshot({ path: path.join(out, `WCW-carousel-${series.id}-${k + 1}.png`) });
    }
  }
  await b.close();
})();
