import { REGISTER } from './register.js';
import { caGate, ownGate, linkGate, scanDom, marketGate } from './gates.js';
import { createMarket } from './market.js';
import { initReveal, initParallax, initSpotlight, initProgress, numberCell, reduced, ticker, onScreen, watchOffscreen } from './motion.js';
import { MOTION } from './motion-tokens.js';
import { initIntro, initSplitTitles, initField, initCursorGlow, initMagnetic, initTilt, initFlow, initFaq, initStage } from './fx.js';
import { esc, fmtPrice, fmtPct, fmtUsd } from './format.js';

const $ = (s, r = document) => r.querySelector(s);
const cssVar = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

/* head colour from the token layer */
{ const m = document.createElement('meta'); m.name = 'theme-color'; m.content = cssVar('--c-void'); document.head.appendChild(m); }

/* toast */
const toastEl = $('#toast'); let toastT = 0;
function toast(msg) { toastEl.textContent = msg; toastEl.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { toastEl.hidden = true; }, 1800); }
async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const t = document.createElement('textarea'); t.value = text; t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch { ok = false; } t.remove(); return ok;
  }
}

/* G1 — contract slot (top bar + token card + call-to-action all follow the same record) */
const ca = caGate(REGISTER);
const own = ownGate(REGISTER);
function wireCopy(btn, act, restore) {
  let t = 0;
  btn.addEventListener('click', async () => {
    const ok = await copy(ca.value);
    btn.classList.add('copied'); act.textContent = ok ? 'COPIED' : 'PRESS CTRL+C';
    toast(ok ? 'Contract address copied' : 'Select and copy manually');
    clearTimeout(t); t = setTimeout(() => { btn.classList.remove('copied'); act.textContent = restore; }, 1600);
  });
}
(function wireCa() {
  if (ca.mode !== 'stated') return; // every slot stays inert, already rendered as such
  for (const [sel, cls, valId, actId] of [['#ca', 'ca-slot', 'caValue', 'caAct'], ['#caCard', 'ca-card', 'caCardValue', 'caCardAct']]) {
    const old = $(sel); if (!old) continue;
    const btn = document.createElement('button');
    btn.type = 'button'; btn.id = old.id; btn.className = cls; btn.setAttribute('aria-label', 'Copy contract address');
    if (old.hasAttribute('data-gate-exempt')) btn.setAttribute('data-gate-exempt', '');
    btn.innerHTML = `<span class="ca-label">CONTRACT ADDRESS</span><span class="ca-value" id="${valId}">${esc(ca.value)}</span><span class="ca-act" id="${actId}">COPY</span>`;
    wireCopy(btn, $('#' + actId, btn), 'COPY'); old.replaceWith(btn);
  }
  const cta = $('#ctaCopy');
  if (cta) { cta.classList.remove('is-inert'); cta.removeAttribute('aria-disabled'); cta.textContent = 'COPY CONTRACT'; wireCopy(cta, cta, 'COPY CONTRACT'); }
})();

/* G3/G4 — socials (store URL, derive handle, no href unless stated) */
for (const kind of ['x', 'github']) {
  const g = linkGate(REGISTER[kind]); const el = $(`[data-social="${kind}"]`);
  if (g.mode !== 'live' || !el) continue;
  const a = document.createElement('a');
  a.className = 'social'; a.dataset.social = kind; a.href = g.href; a.target = '_blank'; a.rel = 'noopener noreferrer';
  a.setAttribute('aria-label', `${kind === 'x' ? 'X' : 'GitHub'}${g.handle ? ' — ' + g.handle : ''}`);
  a.innerHTML = el.innerHTML; el.replaceWith(a);
}

for (const kind of ['x', 'github']) {
  const g = linkGate(REGISTER[kind]); const card = $(`[data-soc="${kind}"]`);
  if (g.mode !== 'live' || !card) continue;
  const a = document.createElement('a'); a.className = 'soc-card spot'; a.dataset.soc = kind; a.href = g.href; a.target = '_blank'; a.rel = 'noopener noreferrer';
  a.innerHTML = card.innerHTML; const p = a.querySelector('[data-soc-text]'); if (p) p.textContent = (kind === 'x' ? '@' : '') + (g.handle || '') + ' — opens in a new tab.';
  card.replaceWith(a);
}

/* route card + datasheet (all from the register) */
$('#routeCa').textContent = ca.mode === 'stated' ? 'Stated' : 'Awaiting';
(function sheet() {
  const x = linkGate(REGISTER.x), gh = linkGate(REGISTER.github);
  const row = (k, v) => `<tr><th>${k}</th><td>${v}</td></tr>`;
  const off = (t) => `<span class="off">${t}</span>`;
  $('#sheet').innerHTML = [
    row('Chain', `${esc(REGISTER.chain.name)} ${esc(REGISTER.chain.cluster)}`),
    row('RPC', esc(REGISTER.chain.rpc)),
    row('Contract', ca.mode === 'stated' ? `<span data-gate-exempt>${esc(ca.value)}</span>` : off('Not stated yet')),
    row('X', x.mode === 'live' ? `<a href="${esc(x.href)}" target="_blank" rel="noopener noreferrer">@${esc(x.handle)}</a>` : off('Not stated yet')),
    row('GitHub', gh.mode === 'live' ? `<a href="${esc(gh.href)}" target="_blank" rel="noopener noreferrer">${esc(gh.handle)}</a>` : off('Not stated yet')),
    row('Market feed', 'DexScreener boosts, Solana only'),
  ].join('');
})();

/* ---------- market board ---------- */
const market = createMarket(REGISTER);
const rowsEl = $('#rows'), ownEl = $('#ownRow'), msgEl = $('#boardMsg');
const BOARD_MAX = 10; // rank 1 = own token, ranks 2..10 = trending
let sort = 'boost';
const cells = new WeakMap();

const skelRow = (i) => `<div class="row sk-row" style="--i:${i}" aria-hidden="true"><span class="c-rank"><i class="skel" style="width:20px;height:12px"></i></span><span class="c-token"><i class="skel tile-logo"></i><span class="c-name"><i class="skel" style="width:90px;height:14px"></i></span></span><span class="c-num"><i class="skel" style="width:70px;height:12px;margin-left:auto"></i></span><span class="c-num"><i class="skel" style="width:50px;height:12px;margin-left:auto"></i></span><span class="c-num"><i class="skel" style="width:60px;height:12px;margin-left:auto"></i></span><span class="c-num"><i class="skel" style="width:60px;height:12px;margin-left:auto"></i></span></div>`;
rowsEl.innerHTML = Array.from({ length: BOARD_MAX - 1 }, (_, i) => skelRow(i)).join('');
$('#tickerTrack').innerHTML = `<span class="tk"><i class="skel tk sk"></i></span>`.repeat(8);

function letterTile(sym) { const s = String(sym || '?').replace(/[^A-Za-z0-9]/g, ''); const i = (s.charCodeAt(0) || 0) % 6; return `<span class="tile-logo letter tl${i}" aria-hidden="true">${esc((s[0] || '?').toUpperCase())}</span>`; }
function logoBox(box, candidates, sym) {
  const list = candidates.filter(Boolean);
  const tryNext = () => {
    const src = list.shift();
    if (!src) { box.outerHTML = letterTile(sym); return; }
    const img = new Image(); img.alt = ''; img.decoding = 'async'; img.referrerPolicy = 'no-referrer';
    img.onload = () => { box.textContent = ''; box.classList.remove('letter'); box.appendChild(img); };
    img.onerror = tryNext; img.src = src;
  };
  tryNext();
}
function buildRow({ inert, href, rank, cls = '' }) {
  const el = document.createElement(inert ? 'div' : 'a');
  el.className = `row spot ${cls}`;
  if (inert) el.setAttribute('aria-disabled', 'true'); else { el.href = href; el.target = '_blank'; el.rel = 'noopener noreferrer'; }
  el.innerHTML = `<span class="c-rank">${String(rank).padStart(2, '0')}</span><span class="c-token"><span class="tile-logo" data-logo></span><span class="c-name"><b data-sym></b><small data-name></small></span></span>`
    + `<span class="c-num c-price" data-label="Price" data-k="price"></span><span class="c-num c-chg" data-label="24h" data-k="change"></span><span class="c-num c-vol" data-label="Vol" data-k="volume"></span><span class="c-num c-liq" data-label="Liq" data-k="liquidity"></span>`;
  const c = {};
  for (const [k, f] of [['price', fmtPrice], ['change', fmtPct], ['volume', fmtUsd], ['liquidity', fmtUsd]]) c[k] = numberCell(el.querySelector(`[data-k="${k}"]`), f);
  cells.set(el, c); return el;
}
function fillRow(el, r) {
  const c = cells.get(el);
  el.querySelector('[data-sym]').textContent = r.symbol; el.querySelector('[data-name]').textContent = r.name;
  el.classList.toggle('is-flag', !!r.flagged);
  for (const k of ['price', 'change', 'volume', 'liquidity']) c[k].set(r[k]);
  const chg = el.querySelector('[data-k="change"]'); chg.classList.toggle('pos', r.change > 0); chg.classList.toggle('neg', r.change < 0);
}
function setLogo(el, key, candidates, sym) {
  const box = el.querySelector('[data-logo]'); if (!box || box.dataset.key === key) return;
  box.dataset.key = key; logoBox(box, candidates, sym);
}

const sorters = {
  boost: (a, b) => b.boost - a.boost,
  change: (a, b) => (Number.isFinite(b.change) ? b.change : -Infinity) - (Number.isFinite(a.change) ? a.change : -Infinity),
  volume: (a, b) => (Number.isFinite(b.volume) ? b.volume : -1) - (Number.isFinite(a.volume) ? a.volume : -1),
  liquidity: (a, b) => (Number.isFinite(b.liquidity) ? b.liquidity : -1) - (Number.isFinite(a.liquidity) ? a.liquidity : -1),
};

/* own row — placeholder branch uses the brand logo (never a letter tile) */
let ownBuilt = null;
function renderOwn(st) {
  if (own.mode !== 'live') {
    if (ownBuilt === 'placeholder') return;
    ownEl.innerHTML = `<div class="row is-inert" aria-disabled="true" id="ownPlaceholder"><span class="c-rank">01</span><span class="c-token"><span class="tile-logo"><img src="brand/logo.png" alt="" width="40" height="40" decoding="async"></span><span class="c-name"><b>TETSUYA</b><small>Contract pending</small></span></span><span class="c-num c-price" data-label="Price">· · · · ·</span><span class="c-num c-chg" data-label="24h">· · · · ·</span><span class="c-num c-vol" data-label="Vol">· · · · ·</span><span class="c-num c-liq" data-label="Liq">· · · · ·</span></div>`;
    ownBuilt = 'placeholder'; return;
  }
  if (ownBuilt !== 'live') {
    const el = buildRow({ inert: false, href: own.page, rank: 1, cls: 'is-own' });
    el.id = 'ownLive'; ownEl.textContent = ''; ownEl.appendChild(el); ownBuilt = 'live';
    el.querySelector('[data-sym]').textContent = 'TETSUYA'; el.querySelector('[data-name]').textContent = 'Loading';
    setLogo(el, 'init', [cssBrand()], 'T');
  }
  const el = $('#ownLive'); const o = st.own; if (!o) return;
  fillRow(el, { ...o, flagged: false });
  setLogo(el, `${o.pumpImage}|${o.dexImage}`, [o.pumpImage, o.dexImage, cssBrand()], o.symbol);
}
const cssBrand = () => 'brand/logo.png';

function renderBoard(st) {
  renderOwn(st);
  if (st.hasData || st.status === 'error') {
    const list = st.trending.filter((r) => !(own.mode === 'live' && r.address === own.ca)); // dedup
    const shown = [...list].sort(sorters[sort]).slice(0, BOARD_MAX - 1);
    const first = rowsEl.querySelector('.sk-row');
    if (first) rowsEl.textContent = '';
    const keep = new Set();
    shown.forEach((r, i) => {
      let el = [...rowsEl.children].find((e) => e.dataset.addr === r.address);
      if (!el) { el = buildRow({ inert: !r.url, href: r.url, rank: i + 2 }); el.dataset.addr = r.address; el.style.setProperty('--i', i); }
      el.querySelector('.c-rank').textContent = String(i + 2).padStart(2, '0');
      fillRow(el, r); setLogo(el, r.image || 'none', [r.image], r.symbol);
      keep.add(el); rowsEl.appendChild(el);
    });
    [...rowsEl.children].forEach((e) => { if (!keep.has(e)) e.remove(); });
    if (st.status === 'error' && !shown.length) {
      rowsEl.innerHTML = Array.from({ length: BOARD_MAX - 1 }, (_, i) => `<div class="row sk-row" style="--i:${i}"><span class="c-rank">${String(i + 2).padStart(2, '0')}</span><span class="c-token"><span class="tile-logo letter tl5">—</span><span class="c-name"><b>—</b><small>—</small></span></span><span class="c-num c-price">—</span><span class="c-num c-chg">—</span><span class="c-num c-vol">—</span><span class="c-num c-liq">—</span></div>`).join('');
    }
  }
  msgEl.hidden = st.status !== 'error';
  if (st.status === 'error') msgEl.textContent = 'Market feed is unreachable. Retrying on its own.';
  scanDom($('#market'), REGISTER);
}

function renderTicker(st) {
  const items = [...(own.mode === 'live' && st.own ? [st.own] : []), ...st.trending.filter((r) => !(own.mode === 'live' && r.address === own.ca))];
  if (!items.length) return;
  const one = items.map((r) => `<span class="tk"><b>${esc(r.symbol)}</b><span>${esc(fmtPrice(r.price))}</span><span class="${r.change < 0 ? 'down' : 'up'}">${esc(fmtPct(r.change))}</span></span>`).join('');
  const track = $('#tickerTrack');
  const sig = one;
  if (track.dataset.sig === sig) return; track.dataset.sig = sig;
  track.innerHTML = one + one; // duplicated for a seamless loop
  track.style.setProperty('--ticker-dur', `${Math.max(30, items.length * 6)}s`);
}

const segs = $('#routeSegs');
segs.innerHTML = Array.from({ length: 10 }, (_, i) => `<i style="--n:${i}"></i>`).join('');
function renderStatus(st) {
  const pill = $('#statusPill'), txt = $('#statusText');
  const label = { loading: 'SYNCING', live: 'LIVE', retrying: 'RETRYING', error: 'OFFLINE' }[st.status];
  txt.textContent = `${REGISTER.chain.name.toUpperCase()} MAINNET · ${label}`;
  pill.classList.toggle('warn', st.status === 'error' || st.status === 'retrying');
  $('#routeFeed').textContent = { loading: 'Syncing', live: 'Live', retrying: 'Retrying', error: 'Offline' }[st.status];
  const n = st.trending.length; [...segs.children].forEach((s, i) => s.classList.toggle('on', i < n));
  $("#tileRows").textContent = n ? `${Math.min(BOARD_MAX, n + 1)} rows` : `${BOARD_MAX} rows`;
}
market.subscribe((st) => { renderBoard(st); renderTicker(st); renderStatus(st); });

$('#sortTabs').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-sort]'); if (!b) return;
  sort = b.dataset.sort; [...$('#sortTabs').children].forEach((x) => x.classList.toggle('on', x === b));
  renderBoard(market.state);
});

/* ---------- spaceforms library ---------- */
const FORMS = [
  { n: 'Cabin Loop', k: 'orbit', a: 3, b: 2, d: 0.5 }, { n: 'Jet Stream', k: 'orbit', a: 5, b: 4, d: 1.1 }, { n: 'Halo Gate', k: 'ring', a: 1, b: 1, d: 0.0 },
  { n: 'Twin Halo', k: 'ring', a: 2, b: 2, d: 0.8 }, { n: 'Silk Knot', k: 'knot', a: 3, b: 5, d: 0.3 }, { n: 'Wing Knot', k: 'knot', a: 5, b: 6, d: 1.4 },
  { n: 'Night Orbit', k: 'orbit', a: 2, b: 3, d: 0.9 }, { n: 'Apex Knot', k: 'knot', a: 7, b: 4, d: 0.6 },
];
const lissa = (f) => { let d = ''; for (let i = 0; i <= 240; i++) { const t = (i / 240) * Math.PI * 2; d += (i ? 'L' : 'M') + (100 + 86 * Math.sin(f.a * t + f.d)).toFixed(1) + ' ' + (60 + 48 * Math.sin(f.b * t)).toFixed(1); } return d; };
const formRow = $('#formRow');
function renderForms(filter = 'all') {
  formRow.innerHTML = FORMS.filter((f) => filter === 'all' || f.k === filter).map((f) => `<div class="card spot"><svg viewBox="0 0 200 120" aria-hidden="true"><path d="${lissa(f)}"/></svg><span>${esc(f.n)}<em>${esc(f.k)}</em></span></div>`).join('');
}
renderForms();
$('#formTabs').addEventListener('click', (e) => { const b = e.target.closest('button[data-filter]'); if (!b) return; [...$('#formTabs').children].forEach((x) => x.classList.toggle('on', x === b)); renderForms(b.dataset.filter); });
$('#formPrev').addEventListener('click', () => formRow.scrollBy({ left: -340, behavior: 'smooth' }));
$('#formNext').addEventListener('click', () => formRow.scrollBy({ left: 340, behavior: 'smooth' }));

/* ---------- nav active state ---------- */
{
  const links = [...document.querySelectorAll('.nav-btn')];
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) links.forEach((l) => l.classList.toggle('active', l.getAttribute('href') === '#' + e.target.id)); }), { rootMargin: '-30% 0px -60% 0px' });
  links.forEach((l) => { const t = document.querySelector(l.getAttribute('href')); if (t) io.observe(t); });
}

/* ---------- display controls (beam colour, glow, trail) ---------- */
const display = { color: '--c-cyan', glow: 0.65, trail: 0.28 };
const SWATCHES = [['--c-cyan', 'Cyan'], ['--c-cyan-hi', 'Ice'], ['--c-violet-hi', 'Violet'], ['--c-magenta', 'Magenta'], ['--c-text', 'Sky']];
const beamApi = { redraw() {} };
(function displayControls() {
  const box = $('#swatches');
  box.innerHTML = SWATCHES.map(([v, n], i) => `<button class="swatch" type="button" role="radio" aria-checked="${i === 0}" aria-label="${n}" data-v="${v}" style="--sw: var(${v})"></button>`).join('');
  const segs = (id, val) => { const el = $(id); if (!el.children.length) el.innerHTML = '<i></i>'.repeat(18); [...el.children].forEach((s, i) => s.classList.toggle('on', i < Math.round(val * 18))); };
  const paint = () => { segs('#glowSegs', display.glow); segs('#trailSegs', display.trail); $('#glow').value = Math.round(display.glow * 100); $('#trailRange').value = Math.round(display.trail * 100); [...box.children].forEach((b) => b.setAttribute('aria-checked', String(b.dataset.v === display.color))); beamApi.redraw(); };
  box.addEventListener('click', (ev) => { const b = ev.target.closest('.swatch'); if (!b) return; display.color = b.dataset.v; paint(); });
  $('#glow').addEventListener('input', (ev) => { display.glow = ev.target.value / 100; paint(); });
  $('#trailRange').addEventListener('input', (ev) => { display.trail = ev.target.value / 100; paint(); });
  $('#displayReset').addEventListener('click', () => { display.color = '--c-cyan'; display.glow = 0.65; display.trail = 0.28; paint(); });
  paint();
})();

/* ---------- beam canvas: trail + beam layers, shared frame loop, 30 fps, 90 Hz retrace, 4-pass glow ---------- */
(function beam() {
  const tc = $('#trail'), bc = $('#beam'), tx = tc.getContext('2d'), bx = bc.getContext('2d');
  const bg = cssVar('--c-void'), c2 = cssVar('--c-magenta'), hot = cssVar('--c-cyan-hi');
  const B = MOTION.beam; const vis = onScreen($('#screen'));
  const WIDTHS = [16, 7, 2.6, 1.15], ALPHAS = [0.05, 0.12, 0.4, 0.95];
  let w = 0, h = 0, dpr = 1, t = 0;
  const curves = () => [{ col: cssVar(display.color), a: 3, b: 2, ph: 0 }, { col: c2, a: 5, b: 4, ph: 1.2 }];
  const fit = () => { const r = bc.getBoundingClientRect(); dpr = Math.min(2, devicePixelRatio || 1); w = Math.round(r.width * dpr); h = Math.round(r.height * dpr); tc.width = bc.width = w; tc.height = bc.height = h; };
  const P = (c, u) => { const q = u * Math.PI * 2; return [w * (0.6 + 0.22 * Math.sin(c.a * q + c.ph + t)), h * (0.5 + 0.34 * Math.sin(c.b * q + t * 0.7))]; };
  function figure(cs) {
    bx.clearRect(0, 0, w, h); bx.lineJoin = 'round'; bx.lineCap = 'round';
    const g = 0.45 + display.glow;
    for (const c of cs) for (let p = 0; p < 4; p++) {
      bx.beginPath(); for (let i = 0; i <= 240; i++) { const [x, y] = P(c, i / 240); i ? bx.lineTo(x, y) : bx.moveTo(x, y); }
      bx.strokeStyle = c.col; bx.globalAlpha = Math.min(1, ALPHAS[p] * g) * 0.7; bx.lineWidth = WIDTHS[p] * dpr * 0.5 * (0.55 + display.glow); bx.stroke();
    }
    bx.globalAlpha = 1;
  }
  function comet(cs, beamU) {
    tx.globalCompositeOperation = 'destination-out'; tx.globalAlpha = 0.18 + (1 - display.trail) * 0.62; tx.fillStyle = bg; tx.fillRect(0, 0, w, h);
    tx.globalCompositeOperation = 'lighter'; tx.globalAlpha = 0.25 + display.trail * 0.55; tx.lineWidth = (2.2 + display.trail * 6) * dpr * 0.6; tx.lineJoin = 'round'; tx.lineCap = 'round';
    for (const c of cs) {
      tx.beginPath(); for (let i = 0; i <= B.steps; i++) { const [x, y] = P(c, (beamU - ((B.steps - i) / B.steps) * 0.035 + 1) % 1); i ? tx.lineTo(x, y) : tx.moveTo(x, y); }
      tx.strokeStyle = c.col; tx.stroke();
      const [hx, hy] = P(c, beamU); bx.fillStyle = hot; bx.beginPath(); bx.arc(hx, hy, 2.4 * dpr, 0, 7); bx.fill();
    }
    tx.globalCompositeOperation = 'source-over'; tx.globalAlpha = 1;
  }
  function still() { t = 0.6; const cs = curves(); figure(cs); tx.clearRect(0, 0, w, h); comet(cs, 0.35); }
  fit(); new ResizeObserver(() => { fit(); if (reduced()) still(); }).observe(bc);
  beamApi.redraw = () => { if (reduced()) still(); };
  ticker.add({ fps: B.fps, active: () => vis.visible && !reduced(), run() { t += 0.02; const cs = curves(); figure(cs); comet(cs, ((performance.now() / 1000) * B.retrace) % 1); } });
  if (reduced()) still();
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => { if (reduced()) still(); });
})();

/* ---------- live stat strip: derived ONLY from fetched market rows ---------- */
const stRows = numberCell($('#stRows'), (x) => String(Math.round(x)));
const stVol = numberCell($('#stVol'), fmtUsd), stMove = numberCell($('#stMove'), fmtPct), stLiq = numberCell($('#stLiq'), fmtUsd);
function renderStats(st) {
  if (!st.hasData) return;
  const rows = [...st.trending, ...(own.mode === 'live' && st.own ? [st.own] : [])].filter((r) => Number.isFinite(r.price));
  if (!rows.length) return;
  stRows.set(rows.length);
  stVol.set(rows.reduce((s, r) => s + (Number.isFinite(r.volume) ? r.volume : 0), 0));
  const up = rows.filter((r) => Number.isFinite(r.change)).sort((a, b) => Math.abs(b.change) - Math.abs(a.change))[0];
  if (up) { stMove.set(up.change); $('#stMoveSym').textContent = up.symbol; }
  const deep = rows.filter((r) => Number.isFinite(r.liquidity)).sort((a, b) => b.liquidity - a.liquidity)[0];
  if (deep) { stLiq.set(deep.liquidity); $('#stLiqSym').textContent = deep.symbol; }
}
market.subscribe(renderStats);

/* motion kit + live start */
initIntro();
initSplitTitles();
initProgress($('#progress'));
initSpotlight();
initReveal();
initParallax($('#banner'));
initParallax($('#screen'));
initParallax($('#cta'));
initField($('#field'), $('#screen'));
initCursorGlow($('#cursorGlow'));
initMagnetic();
initTilt();
initFlow($('#flow'));
initFaq($('#faqList'));
initStage($('#screen'), $('#stageBtn'));
watchOffscreen();
if (marketGate(REGISTER).mode === 'live') market.start();
window.__tetsuya = { ca, own, market: market.state };
