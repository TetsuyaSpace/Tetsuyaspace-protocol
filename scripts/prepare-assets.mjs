// One-off asset prep. Reads brand/ (never modified) and writes derived web assets into src/.
// Colour type of brand/LOGO TETSUYA PNG...png is 6 (RGBA) and it holds pure-black fully/partly transparent
// pixels, so every resize below is premultiplied (RGB weighted by alpha before filtering) to avoid dark fringes.
import sharp from 'sharp';
import { writeFileSync, mkdirSync } from 'node:fs';

const SRC = 'brand/LOGO TETSUYA PNG...png';
mkdirSync('src/brand', { recursive: true });
mkdirSync('src/assets', { recursive: true });

async function premulResize(input, w, h, fit = 'contain') {
  // explicit premultiply -> resize -> unpremultiply
  const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const pm = Buffer.from(data);
  for (let i = 0; i < pm.length; i += 4) {
    const a = pm[i + 3] / 255;
    pm[i] = Math.round(pm[i] * a); pm[i + 1] = Math.round(pm[i + 1] * a); pm[i + 2] = Math.round(pm[i + 2] * a);
  }
  const out = await sharp(pm, { raw: { width: info.width, height: info.height, channels: 4 } })
    .resize(w, h, { fit, background: { r: 0, g: 0, b: 0, alpha: 0 }, kernel: 'lanczos3' })
    .raw().toBuffer({ resolveWithObject: true });
  const px = out.data;
  for (let i = 0; i < px.length; i += 4) {
    const a = px[i + 3] / 255;
    if (a > 0) { px[i] = Math.min(255, Math.round(px[i] / a)); px[i + 1] = Math.min(255, Math.round(px[i + 1] / a)); px[i + 2] = Math.min(255, Math.round(px[i + 2] / a)); }
  }
  return sharp(px, { raw: { width: out.info.width, height: out.info.height, channels: 4 } });
}

// 1) web logo
await (await premulResize(SRC, 720, 720)).png({ palette: true, quality: 92, effort: 10, compressionLevel: 9 }).toFile('src/brand/logo.png');

// 2) favicon traced from real 32x32 pixel grid of the head-and-shoulders crop
const meta = await sharp(SRC).metadata();
const { data, info } = await sharp(SRC).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
let minX = info.width, maxX = 0, minY = info.height;
for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
  if (data[(y * info.width + x) * 4 + 3] > 128) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; }
}
const side = Math.round((maxX - minX) * 0.82);
const cropLeft = Math.max(0, Math.round((minX + maxX) / 2 - side / 2));
const crop = await sharp(SRC).extract({ left: cropLeft, top: minY, width: Math.min(side, meta.width - cropLeft), height: side }).toBuffer();
const small = await (await premulResize(crop, 32, 32)).raw().toBuffer();
const q = (v) => Math.min(255, Math.round(v / 8) * 8); // 5-bit steps keep the pixel grid, shrink the file
const hex = (r, g, b) => '#' + [r, g, b].map((v) => q(v).toString(16).padStart(2, '0')).join('');
const groups = new Map();
for (let y = 0; y < 32; y++) {
  let x = 0;
  while (x < 32) {
    const i = (y * 32 + x) * 4; const a = small[i + 3];
    if (a < 96) { x++; continue; }
    const c = hex(small[i], small[i + 1], small[i + 2]); let run = 1;
    while (x + run < 32) { const j = (y * 32 + x + run) * 4; if (small[j + 3] >= 96 && hex(small[j], small[j + 1], small[j + 2]) === c) run++; else break; }
    groups.set(c, (groups.get(c) || '') + `M${x} ${y}h${run}v1h-${run}z`);
    x += run;
  }
}
let rects = '';
for (const [c, d] of groups) rects += `<path fill="${c}" d="${d}"/>`;
writeFileSync('src/assets/favicon.svg', `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32" shape-rendering="crispEdges">${rects}</svg>\n`);

// 3) touch icon (flattened on sampled deep background #010131) and social card
const bg = { r: 0x01, g: 0x01, b: 0x31, alpha: 1 };
await (await premulResize(SRC, 180, 180)).flatten({ background: bg }).png().toFile('src/assets/apple-touch-icon.png');
const art = await (await premulResize(SRC, 560, 560)).png().toBuffer();
await sharp({ create: { width: 1200, height: 630, channels: 4, background: bg } })
  .composite([{ input: art, left: 320, top: 35 }]).png({ palette: true, quality: 90 }).toFile('src/assets/og.png');

// fringe check: partial-alpha pixels must not be near-black after resize
const chk = await sharp('src/brand/logo.png').raw().toBuffer({ resolveWithObject: true });
let partial = 0, dark = 0;
for (let i = 0; i < chk.data.length; i += 4) { const a = chk.data[i + 3]; if (a > 0 && a < 255) { partial++; if (chk.data[i] + chk.data[i + 1] + chk.data[i + 2] < 24) dark++; } }
console.log(`logo.png ${chk.info.width}x${chk.info.height} partial-alpha px ${partial}, near-black among them ${dark}; favicon colour groups ${groups.size}`);
