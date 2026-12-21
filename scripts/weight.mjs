// Page weight: raw + gzip per class, for a built output dir.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, extname, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
export function weight(dir) {
  const rows = { html: [0, 0], js: [0, 0], css: [0, 0], fonts: [0, 0], images: [0, 0], other: [0, 0] };
  (function walk(d) { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) { walk(p); continue; }
    const b = readFileSync(p), g = gzipSync(b).length, e = extname(n);
    const k = e === '.html' ? 'html' : e === '.js' ? 'js' : e === '.css' ? 'css' : e === '.woff2' ? 'fonts' : ['.png', '.svg', '.jpg'].includes(e) ? 'images' : 'other';
    rows[k][0] += b.length; rows[k][1] += g; } })(dir);
  return rows;
}
export function printWeight(dir) {
  const r = weight(dir); let tr = 0, tg = 0;
  for (const [k, [raw, gz]] of Object.entries(r)) { tr += raw; tg += gz; console.log(`  ${k.padEnd(7)} ${(raw / 1024).toFixed(1).padStart(7)} KB raw  ${(gz / 1024).toFixed(1).padStart(7)} KB gzip`); }
  console.log(`  ${'TOTAL'.padEnd(7)} ${(tr / 1024).toFixed(1).padStart(7)} KB raw  ${(tg / 1024).toFixed(1).padStart(7)} KB gzip`);
  return { r, tr, tg };
}
if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) printWeight(resolve(process.argv[2] || 'dist'));
