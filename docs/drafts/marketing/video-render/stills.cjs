// Renders a 9:16 story card from a real app screen.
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
`;
const glow = (dark) => `<div class="g" style="width:800px;height:800px;left:-260px;top:-300px;background:${dark ? '#7C5CEB' : '#C9A7F2'};opacity:.5"></div><div class="g" style="width:700px;height:700px;right:-300px;bottom:-260px;background:${dark ? '#E59BE0' : '#FFB38C'};opacity:${dark ? .28 : .45}"></div>`;
// phone showing a crop of a screen: crop = [topPx, heightPx] in 780-wide screenshot space
const phone = (img, { left, top, width, crop }) => {
  const sc = (width - 24) / 780, h = crop ? crop[1] * sc : 1688 * sc;
  return `<div class="ph" style="left:${left}px;top:${top}px;width:${width}px"><div class="s" style="height:${h}px"><img src="${A}${img}.webp" style="margin-top:${crop ? -crop[0] * sc : 0}px"></div></div>`;
};
const stories = [
  { name: 'story-make-yours', dark: true, html: `<div style="position:absolute;left:90px;right:90px;top:300px;text-align:center"><div class="k">#WhenAreWeFree</div><h1 style="font-size:96px;margin-top:24px">When are we all free?</h1></div>${phone('find-time-dark', { left: 270, top: 660, width: 540, crop: [0, 1360] })}<div style="position:absolute;left:0;right:0;top:1660px;text-align:center"><span style="display:inline-block;padding:24px 52px;border-radius:999px;background:#C9A7F2;color:#1A1225;font-weight:800;font-size:50px">wecanwhen.app</span></div>` },
];
(async () => {
  const b = await chromium.launch();
  const out = path.join(__dirname, 'out');
  fs.mkdirSync(out, { recursive: true });
  const p = await b.newPage({ viewport: { width: 1080, height: 1920 } });
  for (const s of stories) {
    await show(p, `<html><head><style>${css}</style></head><body class="${s.dark ? 'dark' : 'light'}" style="width:1080px;height:1920px">${glow(s.dark)}${s.html}</body></html>`);
    await p.evaluate(() => document.fonts.ready);
    await p.evaluate(() => Promise.all([...document.images].map(i => i.decode())));
    await p.waitForTimeout(200);
    await p.screenshot({ path: `${out}/WCW-${s.name}.png` });
  }
  await b.close();
})();
