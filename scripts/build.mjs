// Zero-dependency build. Output is ALWAYS dist/ unless --out is given (verification builds only).
import { cpSync, rmSync, mkdirSync, readFileSync, writeFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const args = process.argv.slice(2);
const flag = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
const root = resolve(import.meta.dirname, '..');
const out = resolve(root, flag('--out') || 'dist');
const overrideFile = flag('--register');
const forceReduced = args.includes('--force-reduced'); // verification builds only: rewrites the media query so reduced motion can be exercised without an OS setting

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

// register: src/register.json is the source of truth; an optional override is deep-merged on top
const register = JSON.parse(readFileSync(join(root, 'src/register.json'), 'utf8'));
if (overrideFile) {
  const o = JSON.parse(readFileSync(resolve(overrideFile), 'utf8'));
  for (const k of Object.keys(o)) register[k] = { ...register[k], ...o[k] };
}
cpSync(join(root, 'src/js'), join(out, 'js'), { recursive: true });
writeFileSync(join(out, 'js/register.js'), `// generated from src/register.json\nexport const REGISTER = ${JSON.stringify(register, null, 2)};\n`);
cpSync(join(root, 'src/styles'), join(out, 'css'), { recursive: true });
cpSync(join(root, 'src/assets'), join(out, 'assets'), { recursive: true });
cpSync(join(root, 'src/index.html'), join(out, 'index.html'));

// logo: explicit copy of the brand asset, then verified
mkdirSync(join(out, 'brand'), { recursive: true });
cpSync(join(root, 'src/brand/logo.png'), join(out, 'brand/logo.png'));

const must = ['assets/fonts/russo-one-latin-400-normal.woff2', 'assets/fonts/share-tech-mono-latin-400-normal.woff2', 'css/sections.css', 'js/fx.js', 'js/motion-tokens.js', 'index.html', 'brand/logo.png', 'assets/favicon.svg', 'assets/apple-touch-icon.png', 'js/main.js', 'js/register.js', 'css/tokens.css', 'css/styles.css'];
const missing = must.filter((f) => !existsSync(join(out, f)));
if (missing.length) { console.error('BUILD FAIL — missing in output:', missing.join(', ')); process.exit(1); }
const html = readFileSync(join(out, 'index.html'), 'utf8');
const refs = [...html.matchAll(/(?:src|href)="([^"#:]+?)"/g)].map((m) => m[1]).filter((p) => !p.startsWith('http') && !p.startsWith('//'));
const dead = refs.filter((p) => !existsSync(join(out, p)));
if (dead.length) { console.error('BUILD FAIL — index.html references missing files:', dead.join(', ')); process.exit(1); }
if (!html.includes('src="brand/logo.png"')) { console.error('BUILD FAIL — index.html does not reference brand/logo.png'); process.exit(1); }
// every url() in the CSS must resolve inside the output; no remote assets
for (const f of readdirSync(join(out, 'css'))) {
  const css = readFileSync(join(out, 'css', f), 'utf8').replace(/url\(\s*"data:[^"]*"\s*\)/g, '');
  for (const m of css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) {
    const u = m[1]; if (u.startsWith('data:')) continue;
    if (/^(https?:)?\/\//.test(u) || !existsSync(join(out, 'css', u))) { console.error('BUILD FAIL — css url not local/missing:', f, u); process.exit(1); }
  }
}
if (forceReduced) {
  for (const d of ['css', 'js']) for (const f of readdirSync(join(out, d))) { const p = join(out, d, f); writeFileSync(p, readFileSync(p, 'utf8').replaceAll('(prefers-reduced-motion: reduce)', 'all')); }
  writeFileSync(join(out, 'index.html'), readFileSync(join(out, 'index.html'), 'utf8').replaceAll('(prefers-reduced-motion: reduce)', 'all'));
}
let files = 0, bytes = 0;
(function walk(d) { for (const n of readdirSync(d)) { const p = join(d, n); const s = statSync(p); if (s.isDirectory()) walk(p); else { files++; bytes += s.size; } } })(out);
console.log(`build ok -> ${out}  (${files} files, ${(bytes / 1024).toFixed(0)} KB, logo ${(statSync(join(out, 'brand/logo.png')).size / 1024).toFixed(0)} KB, ${refs.length} local refs resolved)`);
