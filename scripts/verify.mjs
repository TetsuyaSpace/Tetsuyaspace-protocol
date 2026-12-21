// Gate + hygiene verification. Mutation anchors are state-independent: the harness reads the
// CURRENT register record at runtime and flips it, so it works whichever state the repo ships in.
import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { printWeight } from './weight.mjs';

const root = resolve(import.meta.dirname, '..');
const tmp = join(root, '.tmp-verify');
let pass = 0, fail = 0;
const t = (name, ok, extra = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const randAddr = () => Array.from({ length: 44 }, () => B58[Math.floor(Math.random() * B58.length)]).join('');
const base = JSON.parse(readFileSync(join(root, 'src/register.json'), 'utf8'));

// flip(record): stated -> absent, anything else -> stated (with a runtime-generated value)
const synth = { ca: () => ({ value: randAddr() }), x: () => ({ url: 'https://x.com/tetsuya_test' }), github: () => ({ url: 'https://github.com/tetsuya-test/site' }) };
const flipped = {};
for (const k of ['ca', 'x', 'github']) {
  const cur = base[k];
  flipped[k] = cur.state === 'stated' ? { state: 'absent', ...Object.fromEntries(Object.keys(synth[k]()).map((f) => [f, null])) } : { state: 'stated', ...synth[k]() };
}

rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true });
writeFileSync(join(tmp, 'flip.json'), JSON.stringify(flipped));
execFileSync('node', ['scripts/build.mjs', '--out', '.tmp-verify/asis'], { cwd: root, stdio: 'pipe' });
execFileSync('node', ['scripts/build.mjs', '--out', '.tmp-verify/flip', '--register', '.tmp-verify/flip.json'], { cwd: root, stdio: 'pipe' });

const load = async (d) => ({ g: await import(pathToFileURL(join(tmp, d, 'js/gates.js')).href), r: (await import(pathToFileURL(join(tmp, d, 'js/register.js')).href)).REGISTER });
const A = await load('asis'), F = await load('flip');
const stateOf = (k) => (base[k].state === 'stated' ? 'stated' : 'inert');

console.log('--- gate branches (shipped state: ca=%s x=%s github=%s) ---', base.ca.state, base.x.state, base.github.state);
const gates = [];
const gate = (id, name, fn) => { gates.push(id); let ok = false, why = ''; try { ok = fn(); } catch (e) { why = e.message; } t(`${id} ${name}`, ok, why); };

gate('G1', 'ca-slot: both branches', () => {
  const a = A.g.caGate(A.r), f = F.g.caGate(F.r);
  const stated = [a, f].find((x) => x.mode === 'stated'), inert = [a, f].find((x) => x.mode === 'inert');
  const unconf = A.g.caGate({ ...A.r, ca: { state: 'unconfirmed', value: randAddr() } });
  const bad = A.g.caGate({ ...A.r, ca: { state: 'stated', value: '0xnotbase58' } });
  return stated && inert && stated.value.length >= 32 && inert.value === null && unconf.mode === 'inert' && bad.mode === 'inert';
});
gate('G2', 'own-token-row: placeholder vs live', () => {
  const a = A.g.ownGate(A.r), f = F.g.ownGate(F.r);
  const live = [a, f].find((x) => x.mode === 'live'), ph = [a, f].find((x) => x.mode === 'placeholder');
  return live && ph && live.dexUrl.endsWith(live.ca) && live.pumpUrl.endsWith(live.ca) && live.dexUrl.includes('/latest/dex/tokens/') && live.pumpUrl.includes('frontend-api.pump.fun/coins/') && ph.ca === null;
});
for (const [id, k] of [['G3', 'x'], ['G4', 'github']]) {
  gate(id, `${k}-link: href only when stated`, () => {
    const a = A.g.linkGate(A.r[k]), f = F.g.linkGate(F.r[k]);
    const live = [a, f].find((x) => x.mode === 'live'), inert = [a, f].find((x) => x.mode === 'inert');
    const http = A.g.linkGate({ state: 'stated', url: 'http://insecure.example/x' });
    const unconf = A.g.linkGate({ state: 'unconfirmed', url: 'https://x.com/someone' });
    return live && inert && live.href.startsWith('https://') && !!live.handle && inert.href === null && inert.handle === null && http.mode === 'inert' && unconf.mode === 'inert' && stateOf(k) === a.mode;
  });
}
gate('G5', 'address-scanner: 0x never blanket-rejected, matched to registry', () => {
  const ca = [A.g.caGate(A.r), F.g.caGate(F.r)].find((x) => x.mode === 'stated').value;
  const reg = [A.r, F.r].find((r) => A.g.caGate(r).mode === 'stated' || F.g.caGate(r).mode === 'stated');
  const hex = '0x' + 'ab12'.repeat(10);
  const h = F.g.scanText(`send to ${hex} now`, reg);
  const own = F.g.scanText(`CA ${ca}`, reg);
  const stray = F.g.scanText(`junk ${randAddr()}`, reg);
  const none = F.g.scanText('plain words only', reg);
  return h.length === 1 && h[0].kind === 'hex' && h[0].listed === false && own.length === 1 && own[0].listed === true && stray.length === 1 && stray[0].listed === false && none.length === 0
    && F.g.cleanExternal(hex, reg).flagged === true && F.g.cleanExternal('FROGBOY', reg).flagged === false;
});
gate('G6', 'market-source: identical in both CA states (zero CA effect)', () => {
  const a = A.g.marketGate(A.r), f = F.g.marketGate(F.r);
  return a.mode === 'live' && eq(a, f) && a.boosts.endsWith('/token-boosts/top/v1') && a.tokens.endsWith('/tokens/v1/solana/') && a.take === 10 && a.pollMs === 60000;
});

console.log('--- built output, as shipped ---');
const html = readFileSync(join(tmp, 'asis/index.html'), 'utf8');
const walk = (d, o = []) => { for (const n of readdirSync(d)) { const p = join(d, n); statSync(p).isDirectory() ? walk(p, o) : o.push(p); } return o; };
t('dist/brand/logo.png exists in build output', existsSync(join(root, 'dist/brand/logo.png')) && statSync(join(root, 'dist/brand/logo.png')).size > 10000);
t('index.html references brand/logo.png (relative)', html.includes('src="brand/logo.png"'));
t('favicon is 32x32 SVG', /width="32" height="32" viewBox="0 0 32 32"/.test(readFileSync(join(root, 'src/assets/favicon.svg'), 'utf8')));
t('both social icons present, no href when unstated', (html.match(/data-social="/g) || []).length === 2 && !/<a[^>]*data-social/.test(html));
t('CA slot is first content in <body> after progress bar', html.indexOf('id="ca"') < html.indexOf('class="banner"'));

console.log('--- hygiene ---');
const srcFiles = walk(join(root, 'src')).filter((f) => /\.(html|css|js|json)$/.test(f));
const lit = srcFiles.filter((f) => !f.endsWith('tokens.css') && /#[0-9a-fA-F]{3,8}\b(?![\w-])/.test(readFileSync(f, 'utf8').replace(/&#\d+;/g, '')));
t('colour literals only in tokens.css', lit.length === 0, lit.map((f) => f.replace(root, '')).join(' '));
t('no ch units', !srcFiles.some((f) => /\d\s?ch\b/.test(readFileSync(f, 'utf8'))));
const visible = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, ' ');
t('no dates/timestamps in page copy', !/\b(19|20)\d{2}\b|\b\d{1,2}:\d{2}\b|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d/i.test(visible) && !/as of|checked|updated/i.test(visible));
t('no Date usage in src/js (nothing to render clocks)', !srcFiles.filter((f) => f.endsWith('.js')).some((f) => /new Date|Date\.now|toLocale(Date|Time)/.test(readFileSync(f, 'utf8'))));
const everything = walk(root).filter((f) => !/node_modules|\.tmp-verify|[\\/]brand[\\/]|[\\/]reference[\\/]|package-lock|\.png$|\.jpe?g$/.test(f));
t('no CLAUDE.md / .claude / AI attribution', !existsSync(join(root, 'CLAUDE.md')) && !existsSync(join(root, '.claude')) && !everything.some((f) => /claude|anthropic|co-authored-by|generated with/i.test(readFileSync(f, 'utf8')) && !f.endsWith('verify.mjs')));

console.log('--- depth/motion gates ---');
const dist = join(root, 'dist');
const cssFiles = readdirSync(join(dist, 'css')).map((f) => readFileSync(join(dist, 'css', f), 'utf8'));
const css = cssFiles.join('\n');
const jsAll = walk(join(dist, 'js')).map((f) => readFileSync(f, 'utf8')).join('\n');
const distHtml = readFileSync(join(dist, 'index.html'), 'utf8');
const gate2 = (id, name, fn) => { gates.push(id); let ok = false, why = ''; try { const r = fn(); ok = r === true; why = ok ? '' : String(r); } catch (e) { why = e.message; } t(`${id} ${name}`, ok, why); };

gate2('G7', 'every @keyframes is referenced by a rule whose selector exists in the markup or scripts', () => {
  const names = [...css.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]);
  const markup = distHtml + jsAll; const bad = [];
  for (const n of names) {
    const rules = [...css.matchAll(new RegExp('([^{}]+)\\{[^{}]*animation(?:-name)?\\s*:[^;}]*\\b' + n + '\\b', 'g'))];
    if (!rules.length) { bad.push(n + ' (unused)'); continue; }
    const ok = rules.some((r) => { const sels = r[1].split(',').map((s) => s.trim()); return sels.some((s) => { const cl = [...s.matchAll(/\.([\w-]+)/g)].map((x) => x[1]); return cl.length === 0 || cl.every((c) => c === 'off' || markup.includes(c)); }); });
    if (!ok) bad.push(n + ' (selector not in markup)');
  }
  console.log('     keyframes:', names.length, names.join(' '));
  return bad.length ? bad.join(', ') : true;
});
gate2('G8', 'reduced-motion block kills all animation/transition + canvas/effect fallbacks', () => {
  const m = css.match(/@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?)\n\}/);
  if (!m) return 'no reduced-motion block';
  const b = m[1];
  if (!/\*, \*::before, \*::after\s*\{[^}]*animation:\s*none\s*!important/.test(b) || !/transition:\s*none\s*!important/.test(b)) return 'universal kill missing';
  if (!/\.cursor-glow/.test(b) || !/\.wi\s*\{/.test(b)) return 'glow/word fallback missing';
  const files = ['main.js', 'fx.js', 'motion.js'].map((f) => [f, readFileSync(join(dist, 'js', f), 'utf8')]);
  const need = files.filter(([f, s]) => /getContext\(|ticker\.add|requestAnimationFrame|spring\(/.test(s) && f !== 'motion.js' && !/reduced\(\)/.test(s)).map(([f]) => f);
  const fx = files.find(([f]) => f === 'fx.js')[1];
  if (!/function initField[\s\S]*?reduced\(\)/.test(fx) || !/function initCursorGlow[\s\S]*?reduced\(\)/.test(fx) || !/function initTilt[\s\S]*?reduced\(\)/.test(fx) || !/function initMagnetic[\s\S]*?reduced\(\)/.test(fx) || !/function initIntro[\s\S]*?reduced\(\)/.test(fx)) return 'an effect lacks a reduced() branch';
  return need.length ? 'no reduced() in ' + need.join(',') : true;
});
gate2('G9', 'no external image/font/css/script: everything referenced is copied into dist/', () => {
  const ext = [...distHtml.matchAll(/<(?:link|script|img|source)\b[^>]*(?:src|href)="(https?:)?\/\/[^"]+"/g)].map((m) => m[0]);
  const cssExt = [...css.replace(/url\(\s*"data:[^"]*"\s*\)/g, '').matchAll(/url\(\s*["']?(https?:)?\/\/[^"')]+/g)].map((m) => m[0]);
  const imp = /@import/.test(css);
  const fonts = ['russo-one-latin-400-normal.woff2', 'share-tech-mono-latin-400-normal.woff2'].every((f) => existsSync(join(dist, 'assets/fonts', f)));
  return ext.length || cssExt.length || imp || !fonts ? JSON.stringify({ ext, cssExt, imp, fonts }) : true;
});
gate2('G10', 'page weight reported and within budget (JS+CSS <= 120 KB gzip)', () => {
  const w = printWeight(dist); return w.r.js[1] + w.r.css[1] <= 120 * 1024 ? true : 'over budget';
});
gate2('G11', 'copy: no safety/audit/partner claims, no affiliation wording, no buy/swap link or control', () => {
  const text = (distHtml.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, ' ') + ' ' + (jsAll.match(/(["'`])(?:(?!\1)[^\\\n]|\\.)*\1/g) || []).join(' '));
  const claim = text.match(/\b(audited|secure[ds]?|security|safe|safely|safety|guarantee[ds]?|verified|partner(?:ed|ship|s)?|endorse[ds]?|official(?:ly)?)\b/i);
  const act = [...distHtml.matchAll(/<(a|button)\b[^>]*>([\s\S]*?)<\/\1>/g)].filter((m) => /^\s*(?:▶\s*)?(buy|swap|trade|purchase)\b/i.test(m[2].replace(/<[^>]+>/g, '')));
  return claim ? 'claim word: ' + claim[0] : act.length ? 'buy/swap control present' : true;
});
gate2('G12', 'no audio on the page (so nothing can autoplay)', () => !/new Audio|AudioContext|<audio|\.play\(/.test(distHtml + jsAll) || 'audio found');
gate2('G13', 'pointer-only effects are fine-pointer gated; hero loop is one shared rAF', () => {
  const fx = readFileSync(join(dist, 'js/fx.js'), 'utf8'), mo = readFileSync(join(dist, 'js/motion.js'), 'utf8'), mn = readFileSync(join(dist, 'js/main.js'), 'utf8');
  const raf = (mn + fx).match(/requestAnimationFrame/g) || [];
  const gated = ['initCursorGlow', 'initMagnetic', 'initTilt'].every((f) => new RegExp('function ' + f + '[\\s\\S]*?finePointer\\(\\)').test(fx));
  const pauses = /document\.hidden/.test(mo) && /IntersectionObserver/.test(mo) && /onScreen\(/.test(fx + mn);
  return gated && pauses && /ticker\.add/.test(mn) && /ticker\.add/.test(fx) ? true : JSON.stringify({ gated, pauses, rafInMainFx: raf.length });
});

rmSync(tmp, { recursive: true, force: true });
console.log(`\nGATES: ${gates.length} (${gates.join(', ')}), two-branch proofs: 12 (G1-G6), single-state checks: ${gates.length - 6} (G7+)\nRESULT: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
