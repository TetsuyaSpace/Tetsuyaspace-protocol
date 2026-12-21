// Pure gate logic — no DOM, no network. Every external fact is a register record:
//   { state: 'stated' | 'absent' | 'unconfirmed', ... }
// Anything that is not 'stated' renders inert (no href, no copy, no fetch).
import { REGISTER } from './register.js';

export const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const BASE58_FIND = /(?<![1-9A-HJ-NP-Za-km-z])[1-9A-HJ-NP-Za-km-z]{32,44}(?![1-9A-HJ-NP-Za-km-z])/g;
const HEX_FIND = /(?<![0-9A-Za-z])0x[0-9a-fA-F]{40}(?![0-9A-Za-z])/g;

export const isStated = (rec) => !!rec && rec.state === 'stated';

/* G1 — contract address slot */
export function caGate(reg = REGISTER) {
  const r = reg.ca;
  if (isStated(r) && typeof r.value === 'string' && BASE58.test(r.value)) return { mode: 'stated', value: r.value };
  return { mode: 'inert', value: null };
}

/* G2 — own token row (follows the CA record, nothing else) */
export function ownGate(reg = REGISTER) {
  const ca = caGate(reg);
  if (ca.mode !== 'stated') return { mode: 'placeholder', ca: null };
  return {
    mode: 'live',
    ca: ca.value,
    dexUrl: reg.own.dex + ca.value,
    pumpUrl: reg.own.pump + ca.value,
    page: reg.own.page + ca.value,
  };
}

/* G3 / G4 — outbound links: store URL, derive handle, no href for unstated records */
export function deriveHandle(url) {
  try {
    const u = new URL(url);
    const seg = u.pathname.split('/').filter(Boolean)[0];
    return seg ? seg.replace(/^@/, '') : null;
  } catch { return null; }
}
export function linkGate(rec) {
  if (isStated(rec) && typeof rec.url === 'string') {
    try {
      const u = new URL(rec.url);
      if (u.protocol === 'https:') return { mode: 'live', href: u.href, handle: deriveHandle(u.href) };
    } catch { /* fall through */ }
  }
  return { mode: 'inert', href: null, handle: null };
}

/* G5 — address scanner. Never rejects a 0x string by shape: it matches address-shaped
   strings against the stated registry and flags the ones that match nothing. */
export function statedAddresses(reg = REGISTER) {
  const set = new Set();
  const ca = caGate(reg);
  if (ca.mode === 'stated') set.add(ca.value); // base58 is case-sensitive: keep exact
  return set;
}
export function scanText(text, reg = REGISTER) {
  const known = statedAddresses(reg);
  const hits = [];
  const lowers = new Set([...known].map((k) => k.toLowerCase()));
  const grab = (re, kind) => {
    for (const m of String(text).matchAll(re)) {
      hits.push({ kind, value: m[0], listed: lowers.has(m[0].toLowerCase()) });
    }
  };
  const src = String(text);
  grab(HEX_FIND, 'hex');
  // blank out hex matches so their tail is not re-read as a base58 candidate
  const rest = src.replace(HEX_FIND, (m) => ' '.repeat(m.length));
  for (const m of rest.matchAll(BASE58_FIND)) hits.push({ kind: 'base58', value: m[0], listed: known.has(m[0]) });
  return hits;
}
export function shorten(addr) { return addr.length > 12 ? `${addr.slice(0, 4)}…${addr.slice(-4)}` : addr; }
/* external text (names, symbols) -> safe display string + flag */
export function cleanExternal(text, reg = REGISTER) {
  const s = String(text ?? '');
  const hits = scanText(s, reg).filter((h) => !h.listed);
  if (!hits.length) return { text: s, flagged: false };
  let out = s;
  for (const h of hits) out = out.replace(h.value, shorten(h.value));
  return { text: out, flagged: true };
}
export function scanDom(root, reg = REGISTER) {
  const found = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(n) {
      const p = n.parentElement;
      if (!p || p.closest('[data-gate-exempt], script, style, noscript')) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const hits = scanText(n.nodeValue, reg).filter((h) => !h.listed);
    if (hits.length) { n.parentElement.classList.add('gate-warn'); n.parentElement.title = 'Address-shaped text that matches no stated record'; found.push(...hits); }
  }
  return found;
}

/* G6 — market source. Reads ONLY its own record; the CA record is never consulted. */
export function marketGate(reg = REGISTER) {
  const m = reg.market;
  if (!isStated(m)) return { mode: 'inert' };
  return { mode: 'live', boosts: m.boosts, tokens: m.tokens, pollMs: m.pollMs, take: m.take };
}

export const GATES = [
  { id: 'G1', name: 'ca-slot', fn: caGate },
  { id: 'G2', name: 'own-token-row', fn: ownGate },
  { id: 'G3', name: 'x-link', fn: (r) => linkGate(r.x) },
  { id: 'G4', name: 'github-link', fn: (r) => linkGate(r.github) },
  { id: 'G5', name: 'address-scanner', fn: (r) => ({ stated: [...statedAddresses(r)] }) },
  { id: 'G6', name: 'market-source', fn: marketGate },
];
