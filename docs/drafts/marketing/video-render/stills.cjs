// Renders 4:5 carousel slides and 9:16 story cards from real app screens.
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const show = async (pg, html) => { const f = path.join(__dirname, '_tmp.html'); fs.writeFileSync(f, html); await pg.goto('file://' + f); };
const A = 'file://' + path.join(__dirname, 'assets') + '/';
const F = 'file://' + path.join(__dirname, 'fonts') + '/';
const css = `
@font-face{font-family:F;src:url(${F}figtree-latin-700-normal.woff2);font-weight:700}
@font-face{font-family:F;src:url(${F}figtree-latin-800-normal.woff2);font-weight:800}
*{margin:0;box-sizing:border-box}body{font-family:F,Inter,sans-serif;-webkit-font-smoothing:antialiased;overflow:hidden;position:relative}
.light{background:#FFF7F3;color:#2E1649}.dark{background:#1A1225;color:#FBF7FF}
.g{position:absolute;border-radius:50%;filter:blur(90px)}
.k{font-weight:800;font-size:30px;letter-spacing:4px;text-transform:uppercase;color:#7C5CEB}
.dark .k{color:#C9A7F2}
h1{font-weight:800;letter-spacing:-1.5px;line-height:1.03;text-wrap:balance}
p{font-weight:700;opacity:.8;line-height:1.25;text-wrap:balance}
.ph{position:absolute;padding:12px;border-radius:66px;background:#120c1a;box-shadow:0 50px 100px rgba(46,22,73,.3)}
.ph .s{border-radius:54px;overflow:hidden;position:relative}
.ph img{display:block;width:100%}
.foot{position:absolute;bottom:56px;left:80px;right:80px;display:flex;justify-content:space-between;align-items:center;font-weight:800;font-size:30px}
.foot img{height:44px}
.n{font-weight:800;color:#7C5CEB}
`;
const glow = (dark) => `<div class="g" style="width:800px;height:800px;left:-260px;top:-300px;background:${dark ? '#7C5CEB' : '#C9A7F2'};opacity:.5"></div><div class="g" style="width:700px;height:700px;right:-300px;bottom:-260px;background:${dark ? '#E59BE0' : '#FFB38C'};opacity:${dark ? .28 : .45}"></div>`;
// phone showing a crop of a screen: crop = [topPx, heightPx] in 780-wide screenshot space
const phone = (img, { left, top, width, crop }) => {
  const sc = (width - 24) / 780, h = crop ? crop[1] * sc : 1688 * sc;
  return `<div class="ph" style="left:${left}px;top:${top}px;width:${width}px"><div class="s" style="height:${h}px"><img src="${A}${img}.webp" style="margin-top:${crop ? -crop[0] * sc : 0}px"></div></div>`;
};
const foot = (i, dark) => `<div class="foot"><img src="${A}logo-lockup.svg" style="${dark ? 'filter:brightness(0) invert(1)' : ''}"><span>${i ? i + ' / 6' : ''}</span></div>`;
const slides = [
  { dark: false, html: `<div style="position:absolute;left:80px;top:110px;right:80px"><div class="k">#WhenAreWeFree</div><h1 style="font-size:92px;margin-top:24px">How to find a free evening with someone on opposite shifts</h1></div>${phone('together-card'.replace('-card', '-result'), { left: 300, top: 690, width: 480, crop: [0, 860] })}${foot(1)}` },
  { dark: true, html: `<div style="position:absolute;left:80px;top:110px;width:500px"><div class="n" style="font-size:160px;line-height:1;color:#C9A7F2">1</div><h1 style="font-size:70px;margin-top:20px">Tap the free week.</h1><p style="font-size:38px;margin-top:28px">Morning, afternoon, evening, night. Night runs 0–6, for after-shift hours.</p></div>${phone('together-pick-dark', { left: 600, top: 110, width: 420, crop: [0, 1688] })}${foot(2, true)}` },
  { dark: false, html: `<div style="position:absolute;left:80px;top:110px;width:500px"><div class="n" style="font-size:160px;line-height:1">2</div><h1 style="font-size:70px;margin-top:20px">Send one link.</h1><p style="font-size:38px;margin-top:28px">They tap their times in the browser and send it back. No app, no sign-up.</p></div>${phone('together-link', { left: 600, top: 110, width: 420, crop: [0, 1688] })}${foot(3)}` },
  { dark: true, html: `<div style="position:absolute;left:80px;top:110px;width:500px"><div class="n" style="font-size:160px;line-height:1;color:#C9A7F2">3</div><h1 style="font-size:70px;margin-top:20px">See the overlap.</h1><p style="font-size:38px;margin-top:28px">Lime means you’re both free. The best bet is on top.</p></div>${phone('together-result-dark', { left: 600, top: 110, width: 420, crop: [0, 1688] })}${foot(4, true)}` },
  { dark: false, html: `<div style="position:absolute;left:80px;top:110px;right:80px"><h1 style="font-size:76px">Make it a plan.</h1><p style="font-size:38px;margin-top:20px">Add it to your calendar, or save the card.</p></div>${phone('together-result', { left: 80, top: 430, width: 440, crop: [400, 780] })}<img src="${A}together-card.webp" style="position:absolute;left:580px;top:380px;width:420px;border-radius:36px;box-shadow:0 40px 90px rgba(46,22,73,.3);transform:rotate(3deg)">${foot(5)}` },
  { dark: true, html: `<div style="position:absolute;left:80px;top:150px;right:80px;text-align:center"><img src="${A}mark.svg" style="width:220px"><h1 style="font-size:84px;margin-top:40px">When are we free?</h1><p style="font-size:40px;margin-top:30px">Your week stays inside the link. Anyone with the link sees the names, free times, ideas and votes in it, nothing else.</p><div style="display:inline-block;margin-top:56px;padding:24px 52px;border-radius:999px;background:#C9A7F2;color:#1A1225;font-weight:800;font-size:52px">wecanwhen.app/t</div></div>${foot(6, true)}` },
];
const stories = [
  { name: 'story-which-evening', dark: false, html: `<div style="position:absolute;left:90px;right:90px;top:300px;text-align:center"><div class="k">Free Together</div><h1 style="font-size:88px;margin-top:24px">Which evening works?</h1></div><img src="${A}together-card.webp" style="position:absolute;left:225px;top:620px;width:630px;border-radius:44px;box-shadow:0 50px 110px rgba(46,22,73,.35);transform:rotate(-2deg)">` },
  { name: 'story-make-yours', dark: true, html: `<div style="position:absolute;left:90px;right:90px;top:300px;text-align:center"><div class="k">#WhenAreWeFree</div><h1 style="font-size:96px;margin-top:24px">Find your best bet this week.</h1></div>${phone('together-pick-dark', { left: 270, top: 680, width: 540, crop: [0, 1300] })}<div style="position:absolute;left:0;right:0;top:1660px;text-align:center"><span style="display:inline-block;padding:24px 52px;border-radius:999px;background:#C9A7F2;color:#1A1225;font-weight:800;font-size:50px">wecanwhen.app/t</span></div>` },
  { name: 'story-night-column', dark: true, html: `<div style="position:absolute;left:90px;right:90px;top:300px;text-align:center"><h1 style="font-size:96px">Night shifts count too.</h1><p style="font-size:44px;margin-top:30px">There’s a Night column, 0–6.</p></div>${phone('together-pick-dark', { left: 190, top: 780, width: 700, crop: [965, 723] })}` },
];
(async () => {
  const b = await chromium.launch();
  const out = path.join(__dirname, 'out');
  fs.mkdirSync(out, { recursive: true });
  let p = await b.newPage({ viewport: { width: 1080, height: 1350 } });
  for (const [i, s] of slides.entries()) {
    await show(p, `<html><head><style>${css}</style></head><body class="${s.dark ? 'dark' : 'light'}" style="width:1080px;height:1350px">${glow(s.dark)}${s.html}</body></html>`);
    await p.evaluate(() => document.fonts.ready); await p.evaluate(() => Promise.all([...document.images].map(i => i.decode()))); await p.waitForTimeout(200);
    await p.screenshot({ path: `${out}/WCW-carousel-${i + 1}.png` });
  }
  p = await b.newPage({ viewport: { width: 1080, height: 1920 } });
  for (const s of stories) {
    await show(p, `<html><head><style>${css}</style></head><body class="${s.dark ? 'dark' : 'light'}" style="width:1080px;height:1920px">${glow(s.dark)}${s.html}</body></html>`);
    await p.evaluate(() => document.fonts.ready); await p.evaluate(() => Promise.all([...document.images].map(i => i.decode()))); await p.waitForTimeout(200);
    await p.screenshot({ path: `${out}/WCW-${s.name}.png` });
  }
  await b.close();
})();
