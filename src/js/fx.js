// Effects: intro, split titles, constellation field, cursor glow, magnetic buttons, tilt, flow path, FAQ, stage.
// Transform/opacity only. Every effect has a zero-motion fallback via reduced().
import { MOTION } from './motion-tokens.js';
import { reduced, ticker, onScreen, finePointer } from './motion.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const cssVar = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* ---- intro: under 1.6s, skippable, never blocks content (it only animates what is already in the DOM) ---- */
export function initIntro() {
  const root = document.documentElement;
  if (reduced()) return;
  root.classList.add('intro');
  const end = () => { root.classList.remove('intro'); root.classList.add('intro-done'); cleanup(); };
  const skip = () => { root.classList.add('intro-skip'); end(); };
  const t = setTimeout(end, MOTION.intro.budgetMs);
  const cleanup = () => { clearTimeout(t); removeEventListener('pointerdown', skip); removeEventListener('keydown', skip); removeEventListener('wheel', skip); };
  addEventListener('pointerdown', skip, { once: true }); addEventListener('keydown', skip, { once: true }); addEventListener('wheel', skip, { once: true, passive: true });
}

/* ---- word-by-word titles ---- */
export function initSplitTitles() {
  const els = $$('[data-split]');
  els.forEach((el) => {
    const text = el.textContent.trim(); el.setAttribute('aria-label', text); el.textContent = '';
    text.split(/\s+/).forEach((w, i) => {
      const o = document.createElement('span'); o.className = 'w'; o.setAttribute('aria-hidden', 'true');
      const n = document.createElement('span'); n.className = 'wi'; n.style.setProperty('--i', i); n.textContent = w;
      o.appendChild(n); el.appendChild(o); el.appendChild(document.createTextNode(' '));
    });
  });
  if (reduced() || !('IntersectionObserver' in window)) { els.forEach((e) => e.classList.add('in')); return; }
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.3 });
  els.forEach((e) => io.observe(e));
}

/* ---- constellation field with pointer attraction ---- */
export function initField(cv, host) {
  const ctx = cv.getContext('2d'); const F = MOTION.field;
  const colA = cssVar('--c-cyan'), colB = cssVar('--c-violet-hi');
  let w = 0, h = 0, dpr = 1, pts = [];
  const ptr = { x: -1e4, y: -1e4 };
  const vis = onScreen(host);
  const count = () => { const n = Math.round((w / dpr) / F.densityDivisor * ((h / dpr) / 300)); return Math.min((w / dpr) < 600 ? F.mobileCap : F.max, Math.max(F.min, n)); };
  function seed() { pts = Array.from({ length: count() }, () => ({ x: Math.random() * w, y: Math.random() * h, vx: (Math.random() - 0.5) * 0.22 * dpr, vy: (Math.random() - 0.5) * 0.22 * dpr, r: (0.8 + Math.random() * 1.4) * dpr })); }
  function fit() { const r = host.getBoundingClientRect(); dpr = Math.min(2, devicePixelRatio || 1); w = cv.width = Math.round(r.width * dpr); h = cv.height = Math.round(r.height * dpr); seed(); draw(); }
  function draw() {
    ctx.clearRect(0, 0, w, h); const L = F.link * dpr;
    ctx.lineWidth = dpr * 0.8;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      for (let j = i + 1; j < pts.length; j++) {
        const b = pts[j], d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d < L) { ctx.globalAlpha = (1 - d / L) * 0.32; ctx.strokeStyle = colA; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
      }
      const pd = Math.hypot(a.x - ptr.x, a.y - ptr.y);
      if (pd < F.pull * dpr) { ctx.globalAlpha = (1 - pd / (F.pull * dpr)) * 0.5; ctx.strokeStyle = colB; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(ptr.x, ptr.y); ctx.stroke(); }
    }
    ctx.fillStyle = colA; ctx.globalAlpha = 0.8;
    for (const p of pts) { ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.2832); ctx.fill(); }
    ctx.globalAlpha = 1;
  }
  function step() {
    const pull = F.pull * dpr;
    for (const p of pts) {
      const dx = ptr.x - p.x, dy = ptr.y - p.y, d = Math.hypot(dx, dy);
      if (d < pull && d > 1) { p.vx += (dx / d) * 0.012 * dpr; p.vy += (dy / d) * 0.012 * dpr; }
      p.vx *= 0.992; p.vy *= 0.992;
      const sp = Math.hypot(p.vx, p.vy), cap = 0.9 * dpr; if (sp > cap) { p.vx = (p.vx / sp) * cap; p.vy = (p.vy / sp) * cap; }
      p.x += p.vx; p.y += p.vy;
      if (p.x < 0) p.x = w; else if (p.x > w) p.x = 0; if (p.y < 0) p.y = h; else if (p.y > h) p.y = 0;
    }
    draw();
  }
  host.addEventListener('pointermove', (e) => { if (e.pointerType === 'touch' || reduced()) return; const r = host.getBoundingClientRect(); ptr.x = (e.clientX - r.left) * dpr; ptr.y = (e.clientY - r.top) * dpr; });
  host.addEventListener('pointerleave', () => { ptr.x = ptr.y = -1e4; });
  fit(); new ResizeObserver(fit).observe(host);
  ticker.add({ fps: 40, active: () => vis.visible && !reduced(), run: step });
}

/* ---- cursor glow (fine pointers only) ---- */
export function initCursorGlow(el) {
  if (!el || reduced() || !finePointer()) { el && el.remove(); return; }
  let tx = innerWidth / 2, ty = innerHeight / 3, x = tx, y = ty, awake = false;
  const task = { active: () => awake, run() {
    x += (tx - x) * MOTION.glow.follow; y += (ty - y) * MOTION.glow.follow;
    el.style.transform = `translate3d(${x - 180}px, ${y - 180}px, 0)`;
    if (Math.abs(tx - x) < 0.4 && Math.abs(ty - y) < 0.4) awake = false;
  } };
  ticker.add(task);
  addEventListener('pointermove', (e) => { if (e.pointerType === 'touch') return; tx = e.clientX; ty = e.clientY; el.classList.add('on'); awake = true; ticker.wake(); }, { passive: true });
  document.addEventListener('mouseleave', () => el.classList.remove('on'));
}

/* ---- magnetic buttons ---- */
export function initMagnetic() {
  if (reduced() || !finePointer()) return;
  const M = MOTION.magnet;
  $$('.magnetic').forEach((b) => {
    b.addEventListener('pointermove', (e) => {
      const r = b.getBoundingClientRect(); const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      b.style.setProperty('--mx2', `${clamp(dx * M.pull, -M.cap, M.cap).toFixed(1)}px`); b.style.setProperty('--my2', `${clamp(dy * M.pull, -M.cap, M.cap).toFixed(1)}px`);
    });
    b.addEventListener('pointerleave', () => { b.style.setProperty('--mx2', '0px'); b.style.setProperty('--my2', '0px'); });
  });
}

/* ---- 3D tilt with moving spotlight ---- */
export function initTilt() {
  if (reduced() || !finePointer()) return;
  const T = MOTION.tilt; const cards = $$('.tilt').map((el) => ({ el, rx: 0, ry: 0, tx: 0, ty: 0, hot: false }));
  const task = { active: () => cards.some((c) => c.hot || Math.abs(c.rx) > 0.02 || Math.abs(c.ry) > 0.02), run() {
    for (const c of cards) {
      c.rx += (c.tx - c.rx) * T.follow; c.ry += (c.ty - c.ry) * T.follow;
      if (!c.hot && Math.abs(c.rx) < 0.02 && Math.abs(c.ry) < 0.02) { c.rx = c.ry = 0; c.el.style.transform = ''; continue; }
      c.el.style.transform = `perspective(${T.perspective}px) rotateX(${c.rx.toFixed(2)}deg) rotateY(${c.ry.toFixed(2)}deg)`;
    }
  } };
  ticker.add(task);
  cards.forEach((c) => {
    c.el.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      const r = c.el.getBoundingClientRect(), px = (e.clientX - r.left) / r.width - 0.5, py = (e.clientY - r.top) / r.height - 0.5;
      c.tx = -py * T.max * 2; c.ty = px * T.max * 2; c.hot = true; ticker.wake();
    });
    c.el.addEventListener('pointerleave', () => { c.tx = c.ty = 0; c.hot = false; ticker.wake(); });
  });
}

/* ---- scroll-drawn flow path ---- */
export function initFlow(section) {
  if (!section) return;
  const steps = $$('.step', section); let q = false;
  const paint = (p) => { section.style.setProperty('--p', p.toFixed(3)); steps.forEach((s, i) => s.classList.toggle('lit', p >= (i + 0.35) / steps.length)); };
  if (reduced()) { paint(1); return; }
  const upd = () => { q = false; const r = section.getBoundingClientRect(); const p = clamp((innerHeight * MOTION.flow.start - r.top) / (r.height * MOTION.flow.span), 0, 1); paint(p); };
  let on = false;
  new IntersectionObserver((es) => { on = es[es.length - 1].isIntersecting; if (on) upd(); }).observe(section);
  addEventListener('scroll', () => { if (on && !q) { q = true; requestAnimationFrame(upd); } }, { passive: true });
  addEventListener('resize', upd); upd();
}

/* ---- FAQ accordion (grid-rows height animation) ---- */
export function initFaq(root) {
  if (!root) return;
  $$('.faq-q', root).forEach((btn) => {
    const item = btn.closest('.faq-item');
    btn.addEventListener('click', () => {
      const open = item.classList.toggle('open'); btn.setAttribute('aria-expanded', String(open));
    });
  });
}

/* ---- stage (expanded deck) ---- */
export function initStage(screen, openBtn) {
  if (!screen || !openBtn) return;
  const set = (on) => { screen.classList.toggle('stage-open', on); document.documentElement.classList.toggle('stage-lock', on); openBtn.setAttribute('aria-pressed', String(on)); openBtn.setAttribute('aria-label', on ? 'Close stage' : 'Open stage'); openBtn.textContent = on ? '✕' : '⤢'; window.dispatchEvent(new Event('resize')); };
  openBtn.addEventListener('click', () => set(!screen.classList.contains('stage-open')));
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && screen.classList.contains('stage-open')) { set(false); openBtn.focus(); } });
}
