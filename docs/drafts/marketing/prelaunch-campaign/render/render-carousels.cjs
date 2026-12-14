// Renders carousels C1–C5 to 1080×1350 PNGs in ../assets/carousels using brand v2 tokens.
// Usage (from this folder): node render-carousels.cjs [C1 C2 …]
// Needs Playwright with Chromium. Fonts: Plus Jakarta Sans (OFL, ./fonts) + Inter (system or fallback).
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");
const carousels = require("./carousels.cjs");

const ROOT = path.resolve(__dirname, "../../../../..");
const OUT = path.resolve(__dirname, "../assets/carousels");
const mark = fs.readFileSync(path.join(ROOT, "public/brand/mark.svg"), "utf8");
const lockup = fs.readFileSync(path.join(ROOT, "public/brand/logo-lockup.svg"), "utf8");
const font = (w) => `url(data:font/woff2;base64,${fs.readFileSync(path.join(__dirname, `fonts/plus-jakarta-sans-latin-${w}-normal.woff2`)).toString("base64")})`;

const T = {
  canvas: "#FFF7F3", surface: "#FFFFFF", ink: "#2E1649", plum: "#3F2766", violet: "#7C5CEB",
  lilac: "#C9A7F2", lilacSoft: "#F1E8FC", coral: "#FF9F7F", coralSoft: "#FFE6DC", cream: "#FDEDC5",
  lime: "#E6F29A", limeSoft: "#F2F8C9", sky: "#ADE4FB", skySoft: "#E1F3FC", muted: "#6B5A80", line: "#EADFF0",
};
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
const icon = {
  check: `<svg viewBox="0 0 24 24" width="1em" height="1em"><path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  pencil: `<svg viewBox="0 0 24 24" width="1em" height="1em"><path d="M4 20l4.5-1L19 8.5 15.5 5 5 15.5 4 20z" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/></svg>`,
  clock: `<svg viewBox="0 0 24 24" width="1em" height="1em"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M12 7.5V12l3 2" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>`,
  arrow: `<svg viewBox="0 0 24 24" width="1em" height="1em"><path d="M5 12h13m-5-6 6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
};
const chip = (c) => {
  const st = c.status === "released" ? { bg: T.lime, ic: icon.check } : c.status === "concept" ? { bg: T.coralSoft, ic: icon.pencil } : { bg: T.lilacSoft, ic: icon.clock };
  return `<div class="chip" style="background:${st.bg}">${st.ic}<span>${esc(c.text)}</span></div>`;
};

const cellStyle = (v) => {
  if (v === "?") return `background:repeating-linear-gradient(45deg,#EEE9F2 0 10px,#F8F5FA 10px 20px);color:${T.muted}`;
  if (v.startsWith("Free")) return `background:${T.lilacSoft};color:${T.ink}`;
  if (v === "Night") return `background:${T.plum};color:${T.cream}`;
  return `background:#F3EEEA;color:${T.muted}`;
};
function ui(u) {
  if (u.kind === "findtime") {
    const cols = u.days.length;
    const head = `<div class="ft-row"><div class="ft-name"></div>${u.days.map((d, i) => `<div class="ft-day ${i === u.hit ? "hit" : ""}">${d}</div>`).join("")}</div>`;
    const rows = u.rows.map((r) => `<div class="ft-row"><div class="ft-name">${esc(r.name)}</div>${r.cells.map((c, i) => `<div class="ft-cell ${i === u.hit ? "hitcell" : ""}" style="${cellStyle(c)}">${esc(c === "?" ? "? no answer" : c)}</div>`).join("")}</div>`).join("");
    const foot = u.hitLabel ? `<div class="ft-hit">${icon.check}<span>${esc(u.hitLabel)}</span></div>` : u.possibleLabel ? `<div class="ft-possible">${icon.clock}<span>${esc(u.possibleLabel)}</span></div>` : "";
    return `<div class="card ft" style="--cols:${cols}"><div class="card-title">Find time</div>${head}${rows}${foot}</div>`;
  }
  if (u.kind === "presets") {
    return `<div class="card"><div class="card-title">Thursday · tap to set</div><div class="presets">${u.items.map((p) => `<div class="preset" style="${cellStyle(p === "Night shift" ? "Night" : p.startsWith("Free") ? "Free" : "Busy")}">${esc(p)}</div>`).join("")}</div></div>`;
  }
  if (u.kind === "poll") {
    const max = Math.max(...u.options.map((o) => o.v));
    return `<div class="card"><div class="card-title">Date poll · ${esc(u.title)}</div>${u.options.map((o) => `<div class="poll-opt"><div class="poll-bar" style="width:${(o.v / max) * 100}%;background:${o.v === max ? T.lilac : T.lilacSoft}"></div><span>${esc(o.t)}</span><b>${o.v} vote${o.v === 1 ? "" : "s"}</b>${o.v === max ? `<em>Confirm</em>` : ""}</div>`).join("")}<div class="poll-note">${esc(u.note)}</div></div>`;
  }
  if (u.kind === "flat") {
    return `<div class="card"><div class="card-title">Shopping</div>${u.list.map((i) => `<div class="li ${i.done ? "done" : ""}"><span class="box">${i.done ? icon.check : ""}</span><span>${esc(i.t)}</span><b>${esc(i.q)}</b></div>`).join("")}<div class="card-title" style="margin-top:26px">Expenses</div>${u.balances.map((b) => `<div class="li"><span>${esc(b.t)}</span><b>${esc(b.s)}</b></div>`).join("")}</div>`;
  }
  return "";
}

function slide(s, i, total, c) {
  const foot = `<div class="foot"><span class="brand">${mark}<span>wecanwhen</span></span><span>${i + 1}/${total}</span></div>`;
  if (s.type === "cover") {
    return `<section class="cover"><div class="kicker">${esc(s.kicker)}</div><h1>${esc(s.headline)}</h1>${s.swipe ? `<div class="swipe">Swipe ${icon.arrow}</div>` : ""}<div class="cover-mark">${mark}</div></section>`;
  }
  if (s.type === "end") {
    return `<section class="end"><div class="lockup">${lockup}</div><h2>${esc(s.line)}</h2><div class="cta">${esc(s.cta)}</div><div class="handle">[HANDLE]</div></section>`;
  }
  let body = "";
  if (s.type === "text") body = `${s.body ? `<p class="body">${esc(s.body)}</p>` : ""}${s.note ? `<div class="sticky">${esc(s.note)}</div>` : ""}`;
  if (s.type === "chat") body = `<div class="chat">${s.bubbles.map((b) => b.meta ? `<div class="meta">${esc(b.text)}</div>` : `<div class="bub ${b.out ? "out" : ""}">${b.who ? `<i>${esc(b.who)}</i>` : ""}${esc(b.text)}</div>`).join("")}</div>`;
  if (s.type === "ui") body = `${s.body ? `<p class="body small">${esc(s.body)}</p>` : ""}${ui(s.ui)}<div class="chips">${s.chips.map(chip).join("")}</div>`;
  if (s.type === "list") {
    const st = s.status === "released" ? { bg: T.lime, ic: icon.check } : s.status === "concept" ? { bg: T.coralSoft, ic: icon.pencil } : { bg: T.lilacSoft, ic: icon.clock };
    return `<section class="plain"><div class="listhead" style="background:${st.bg}">${st.ic}<span>${esc(s.label)}</span></div><ul class="biglist">${s.items.map((x) => `<li><span class="dot" style="background:${st.bg}">${st.ic}</span>${esc(x)}</li>`).join("")}</ul>${foot}</section>`;
  }
  if (s.type === "status") {
    return `<section class="plain"><h2 class="h">${esc(s.headline)}</h2><div class="stat">${chip({ status: "released", text: "Early preview · works on one phone today" })}<p>${esc(s.released)}</p></div><div class="stat">${chip({ status: "concept", text: "Concept preview · in development" })}<p>${esc(s.concept)}</p></div>${foot}</section>`;
  }
  return `<section class="plain ${s.type}">${s.n ? `<div class="num">${esc(s.n)}</div>` : ""}<h2 class="h">${esc(s.headline)}</h2>${body}${foot}</section>`;
}

const css = `
@font-face{font-family:Jakarta;font-weight:600;src:${font(600)}}
@font-face{font-family:Jakarta;font-weight:700;src:${font(700)}}
@font-face{font-family:Jakarta;font-weight:800;src:${font(800)}}
*{box-sizing:border-box;margin:0;padding:0}
body{width:1080px;height:1350px;font-family:Inter,system-ui,sans-serif;color:${T.ink};-webkit-font-smoothing:antialiased}
section{width:1080px;height:1350px;position:relative;padding:110px 96px;display:flex;flex-direction:column;overflow:hidden}
h1,h2,.num,.kicker,.cta,.listhead{font-family:Jakarta,Inter,sans-serif}
.cover{background:${T.plum};color:${T.cream};justify-content:center}
.cover .kicker{font-size:38px;font-weight:700;color:${T.lilac};margin-bottom:34px;letter-spacing:.5px}
.cover h1{font-size:104px;line-height:1.04;font-weight:800;letter-spacing:-2px}
.cover .swipe{position:absolute;left:96px;bottom:110px;font-size:34px;font-weight:600;color:${T.lilac};display:flex;gap:12px;align-items:center}
.cover-mark{position:absolute;right:96px;bottom:96px;width:120px}
.cover-mark svg,.brand svg{width:100%;height:auto;display:block}
.plain{background:${T.canvas};justify-content:center;padding-bottom:170px}
.num{width:96px;height:96px;border-radius:30px;background:${T.lilacSoft};color:${T.plum};font-size:52px;font-weight:800;display:flex;align-items:center;justify-content:center;margin-bottom:44px}
.h{font-size:80px;line-height:1.08;font-weight:800;letter-spacing:-1.5px;margin-bottom:36px}
.ui .h{font-size:60px;margin-bottom:22px}
.ui .num{width:80px;height:80px;font-size:44px;margin-bottom:26px}
.body{font-size:44px;line-height:1.35;color:${T.muted};font-weight:500}
.body.small{font-size:36px;margin-bottom:30px}
.sticky{margin-top:30px;align-self:flex-start;background:${T.cream};padding:44px 52px;font-size:54px;font-weight:600;transform:rotate(-2.5deg);box-shadow:0 14px 30px rgba(46,22,73,.12);font-family:"Comic Neue","Segoe Print",Jakarta,sans-serif}
.chat{display:flex;flex-direction:column;gap:18px;margin-top:10px}
.bub{align-self:flex-start;background:${T.lilacSoft};padding:22px 32px;border-radius:34px 34px 34px 10px;font-size:42px;font-weight:500;max-width:82%}
.bub i{font-style:normal;font-weight:700;font-size:26px;color:${T.muted};display:block;margin-bottom:4px}
.bub.out{align-self:flex-end;background:${T.coralSoft};border-radius:34px 34px 10px 34px}
.meta{font-size:32px;color:${T.muted};padding-left:20px}
.card{background:${T.surface};border-radius:40px;padding:40px;box-shadow:0 18px 50px rgba(46,22,73,.10);border:2px solid ${T.line}}
.card-title{font-size:28px;font-weight:700;color:${T.muted};text-transform:uppercase;letter-spacing:1.5px;margin-bottom:22px}
.ft-row{display:grid;grid-template-columns:150px repeat(var(--cols),1fr);gap:12px;margin-bottom:12px;align-items:center}
.ft-name{font-size:32px;font-weight:700}
.ft-day{font-size:28px;font-weight:700;color:${T.muted};text-align:center;padding:6px 0;border-radius:14px}
.ft-day.hit{background:${T.lime};color:${T.ink}}
.ft-cell{font-size:27px;font-weight:600;text-align:center;padding:18px 6px;border-radius:20px;white-space:nowrap}
.ft-cell.hitcell{outline:5px solid ${T.lime};outline-offset:-5px}
.ft-hit,.ft-possible{margin-top:20px;display:flex;align-items:center;gap:14px;font-size:34px;font-weight:700;padding:22px 28px;border-radius:24px}
.ft-hit{background:${T.lime}}
.ft-possible{background:#F3EEEA;color:${T.ink};border:3px dashed ${T.lilac}}
.presets{display:grid;grid-template-columns:1fr 1fr;gap:18px}
.preset{font-size:36px;font-weight:600;text-align:center;padding:40px 10px;border-radius:26px}
.poll-opt{position:relative;display:flex;align-items:center;gap:20px;font-size:36px;font-weight:600;padding:26px 24px;margin-bottom:14px;border-radius:22px;background:#FAF6FC;overflow:hidden}
.poll-bar{position:absolute;left:0;top:0;bottom:0;border-radius:22px}
.poll-opt span,.poll-opt b,.poll-opt em{position:relative}
.poll-opt b{margin-left:auto;font-size:30px}
.poll-opt em{font-style:normal;font-size:26px;background:${T.plum};color:#fff;padding:10px 18px;border-radius:16px}
.poll-note{font-size:28px;color:${T.muted};margin-top:8px}
.li{display:flex;align-items:center;gap:18px;font-size:36px;font-weight:500;padding:16px 0;border-bottom:2px solid ${T.line}}
.li b{margin-left:auto;font-weight:700;font-size:32px}
.li .box{width:44px;height:44px;border-radius:12px;border:3px solid ${T.lilac};display:flex;align-items:center;justify-content:center;font-size:30px}
.li.done span:nth-child(2){text-decoration:line-through;color:${T.muted}}
.li.done .box{background:${T.lime};border-color:${T.lime}}
.chips{display:flex;flex-direction:column;gap:14px;margin-top:28px;align-items:flex-start}
.chip{display:inline-flex;align-items:center;gap:14px;font-size:32px;font-weight:700;padding:16px 26px;border-radius:999px;color:${T.ink}}
.chip svg{flex:none;font-size:34px}
.listhead{align-self:flex-start;display:flex;align-items:center;gap:16px;font-size:54px;font-weight:800;padding:22px 36px;border-radius:999px;margin-bottom:50px}
.biglist{list-style:none;display:flex;flex-direction:column;gap:34px}
.biglist li{display:flex;align-items:center;gap:26px;font-size:46px;font-weight:600;line-height:1.2}
.biglist .dot{flex:none;width:64px;height:64px;border-radius:20px;display:flex;align-items:center;justify-content:center;font-size:36px}
.stat{margin-bottom:56px}.stat p{font-size:50px;font-weight:700;line-height:1.25;margin-top:22px;font-family:Jakarta,Inter,sans-serif}
.foot{position:absolute;left:96px;right:96px;bottom:64px;display:flex;justify-content:space-between;align-items:center;font-size:28px;font-weight:600;color:${T.muted}}
.brand{display:flex;align-items:center;gap:14px;font-family:Jakarta,sans-serif;font-weight:800;color:${T.ink}}
.brand svg{width:56px}
.end{background:${T.canvas};align-items:center;justify-content:center;text-align:center}
.end .lockup{width:620px;margin-bottom:80px}.end .lockup svg{width:100%;height:auto}
.end h2{font-size:76px;line-height:1.1;font-weight:800;letter-spacing:-1.5px;max-width:860px}
.end .cta{margin-top:60px;background:${T.plum};color:#fff;font-size:40px;font-weight:700;padding:30px 52px;border-radius:999px;max-width:880px}
.end .handle{margin-top:40px;font-size:32px;color:${T.muted};font-weight:600}
`;

(async () => {
  const only = process.argv.slice(2);
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1080, height: 1350 }, deviceScaleFactor: 1 });
  for (const c of carousels) {
    if (only.length && !only.includes(c.id)) continue;
    for (let i = 0; i < c.slides.length; i++) {
      const html = `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>${slide(c.slides[i], i, c.slides.length, c)}</body></html>`;
      await page.setContent(html, { waitUntil: "load" });
      await page.evaluate(() => document.fonts.ready);
      const file = path.join(OUT, `${c.id}-${String(i + 1).padStart(2, "0")}.png`);
      await page.screenshot({ path: file, clip: { x: 0, y: 0, width: 1080, height: 1350 } });
      console.log(path.relative(ROOT, file));
    }
  }
  await browser.close();
})();
