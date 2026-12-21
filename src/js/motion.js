// Motion kit: damped-spring solver, scroll reveal, parallax, spotlight, progress bar.
// Reduced motion = instant end state everywhere.
import { MOTION } from './motion-tokens.js';
const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
export const reduced = () => mq.matches;

/* Damped harmonic oscillator, semi-implicit Euler at fixed 1/120s substeps. */
export function spring({ from = 0, to = 1, stiffness = 170, damping = 22, mass = 1, onUpdate, onDone }) {
  if (reduced()) { onUpdate(to); onDone && onDone(); return () => {}; }
  let x = from, v = 0, last = performance.now(), raf = 0, dead = false;
  const dt = 1 / 120;
  const frame = (now) => {
    if (dead) return;
    let acc = Math.min(0.064, (now - last) / 1000); last = now;
    while (acc > 0) {
      const a = (-stiffness * (x - to) - damping * v) / mass;
      v += a * dt; x += v * dt; acc -= dt;
    }
    if (Math.abs(x - to) < 0.0005 && Math.abs(v) < 0.0005) { onUpdate(to); onDone && onDone(); return; }
    onUpdate(x); raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return () => { dead = true; cancelAnimationFrame(raf); };
}

/* Scroll reveal with per-group stagger, spring travel. */
export function initReveal() {
  const els = [...document.querySelectorAll('[data-reveal]')];
  const show = (el, delay) => {
    const apply = (p) => { el.style.opacity = String(Math.max(0, Math.min(1, p))); el.style.transform = `translate3d(0, ${(1 - p) * MOTION.reveal.travel}px, 0)`; };
    if (reduced()) { el.style.opacity = '1'; el.style.transform = 'none'; el.dataset.revealed = '1'; return; }
    setTimeout(() => spring({ from: 0, to: 1, stiffness: MOTION.reveal.stiffness, damping: MOTION.reveal.damping, onUpdate: apply, onDone: () => { el.style.transform = 'none'; el.style.willChange = 'auto'; el.dataset.revealed = '1'; } }), delay);
  };
  if (!('IntersectionObserver' in window)) { els.forEach((e) => show(e, 0)); return; }
  const queue = new Map();
  const io = new IntersectionObserver((entries) => {
    const batch = entries.filter((e) => e.isIntersecting);
    batch.forEach((e, i) => { io.unobserve(e.target); show(e.target, i * MOTION.reveal.stagger + (Number(e.target.dataset.revealDelay) || 0)); });
  }, { threshold: 0.08, rootMargin: '0px 0px -4% 0px' });
  els.forEach((el) => io.observe(el));
  void queue;
}

/* Parallax: pointer + scroll, both spring-smoothed in one rAF loop. */
export function initParallax(scope) {
  const layers = [...scope.querySelectorAll('[data-depth]')];
  if (!layers.length) return;
  const tgt = { px: 0, py: 0, sy: 0 }, cur = { px: 0, py: 0, sy: 0 }, vel = { px: 0, py: 0, sy: 0 };
  let raf = 0, on = false;
  const paint = () => {
    for (const l of layers) {
      const d = Number(l.dataset.depth);
      l.style.transform = `translate3d(${(cur.px * d * -18).toFixed(2)}px, ${(cur.py * d * -12 + cur.sy * d * 42).toFixed(2)}px, 0)`;
    }
  };
  const step = () => {
    let moving = false;
    for (const k of ['px', 'py', 'sy']) {
      const a = -120 * (cur[k] - tgt[k]) - 18 * vel[k];
      vel[k] += a / 60; cur[k] += vel[k] / 60;
      if (Math.abs(cur[k] - tgt[k]) > 0.001 || Math.abs(vel[k]) > 0.001) moving = true;
    }
    paint();
    if (moving) raf = requestAnimationFrame(step); else on = false;
  };
  const kick = () => { if (reduced()) return; if (!on) { on = true; raf = requestAnimationFrame(step); } };
  scope.addEventListener('pointermove', (e) => {
    const r = scope.getBoundingClientRect();
    tgt.px = ((e.clientX - r.left) / r.width - 0.5) * 2; tgt.py = ((e.clientY - r.top) / r.height - 0.5) * 2; kick();
  });
  scope.addEventListener('pointerleave', () => { tgt.px = 0; tgt.py = 0; kick(); });
  const onScroll = () => {
    const r = scope.getBoundingClientRect();
    tgt.sy = Math.max(-1, Math.min(1, -r.top / Math.max(1, r.height))); kick();
  };
  window.addEventListener('scroll', onScroll, { passive: true }); onScroll();
  void raf;
}

/* Spotlight: delegated pointer tracking on .spot elements. */
export function initSpotlight() {
  document.addEventListener('pointermove', (e) => {
    const t = e.target.closest && e.target.closest('.spot');
    if (!t) return;
    const r = t.getBoundingClientRect();
    t.style.setProperty('--mx', `${e.clientX - r.left}px`);
    t.style.setProperty('--my', `${e.clientY - r.top}px`);
  }, { passive: true });
}

export function initProgress(bar) {
  let q = false;
  const upd = () => {
    q = false;
    const h = document.documentElement.scrollHeight - window.innerHeight;
    bar.style.transform = `scaleX(${h > 0 ? Math.min(1, window.scrollY / h) : 0})`;
  };
  window.addEventListener('scroll', () => { if (!q) { q = true; requestAnimationFrame(upd); } }, { passive: true });
  window.addEventListener('resize', upd); upd();
}

/* Number cell: count-up on first value, spring tween + directional flash on change. */
export function numberCell(el, fmt) {
  let shown = null, stop = null;
  return {
    set(value) {
      if (!Number.isFinite(value)) { if (stop) stop(); el.textContent = '—'; shown = null; return; }
      const from = shown === null ? 0 : shown;
      if (shown !== null && value === shown) return;
      if (shown !== null) {
        el.classList.remove('flash-up', 'flash-down'); void el.offsetWidth;
        el.classList.add(value > shown ? 'flash-up' : 'flash-down');
      }
      if (stop) stop();
      const target = value;
      stop = spring({ from, to: target, stiffness: (shown === null ? MOTION.count.first : MOTION.count.change).stiffness, damping: (shown === null ? MOTION.count.first : MOTION.count.change).damping,
        onUpdate: (x) => { el.textContent = fmt(x); }, onDone: () => { el.textContent = fmt(target); } });
      shown = target;
    },
  };
}

/* ---------- shared frame loop: ONE requestAnimationFrame for every continuous canvas/effect ---------- */
const tasks = new Set(); let loopRaf = 0;
function frame(ts) {
  loopRaf = requestAnimationFrame(frame);
  let any = false;
  for (const t of tasks) {
    if (t.active && !t.active()) continue;
    any = true;
    if (t.fps && ts - (t.last || 0) < 1000 / t.fps) continue;
    t.last = ts; t.run(ts);
  }
  if (!any) { cancelAnimationFrame(loopRaf); loopRaf = 0; }
}
export const ticker = {
  add(task) { tasks.add(task); this.wake(); return task; },
  remove(task) { tasks.delete(task); },
  wake() { if (!loopRaf && !document.hidden && !reduced()) loopRaf = requestAnimationFrame(frame); },
};
document.addEventListener('visibilitychange', () => { if (document.hidden) { cancelAnimationFrame(loopRaf); loopRaf = 0; } else ticker.wake(); });
mq.addEventListener('change', () => { if (reduced()) { cancelAnimationFrame(loopRaf); loopRaf = 0; } else ticker.wake(); });

/* visibility flag for an element (IntersectionObserver) */
export function onScreen(el, margin = '80px') {
  const s = { visible: true };
  if (!('IntersectionObserver' in window)) return s;
  new IntersectionObserver((es) => { s.visible = es[es.length - 1].isIntersecting; if (s.visible) ticker.wake(); }, { rootMargin: margin }).observe(el);
  s.visible = false; return s;
}
/* pause CSS animations of [data-watch] blocks while they are off-screen */
export function watchOffscreen() {
  if (!('IntersectionObserver' in window)) return;
  const io = new IntersectionObserver((es) => es.forEach((e) => e.target.classList.toggle('off', !e.isIntersecting)), { rootMargin: '60px' });
  document.querySelectorAll('[data-watch]').forEach((el) => io.observe(el));
}
export const finePointer = () => matchMedia('(hover: hover) and (pointer: fine)').matches;
