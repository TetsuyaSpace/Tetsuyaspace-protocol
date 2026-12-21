// Live market data. Reads ONLY the market-source and own-token gates.
import { marketGate, ownGate, cleanExternal } from './gates.js';
import { REGISTER } from './register.js';
import { num } from './format.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* fetch JSON with timeout + exponential backoff (base 600ms, x2, jitter, 4 attempts) */
export async function getJson(url, { attempts = 4, base = 600, timeout = 9000, signal } = {}) {
  let err;
  for (let i = 0; i < attempts; i++) {
    if (signal && signal.aborted) throw new Error('aborted');
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeout);
    const onAbort = () => ctl.abort();
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
    try {
      const res = await fetch(url, { signal: ctl.signal, headers: { accept: 'application/json' } });
      if (!res.ok) throw new Error('http ' + res.status);
      return await res.json();
    } catch (e) {
      err = e;
      if (signal && signal.aborted) throw e;
      if (i < attempts - 1) await sleep(base * 2 ** i + Math.random() * 250);
    } finally { clearTimeout(t); if (signal) signal.removeEventListener('abort', onAbort); }
  }
  throw err;
}

export function bestPair(pairs) {
  if (!Array.isArray(pairs) || !pairs.length) return null;
  return [...pairs].sort((a, b) => (num(b?.volume?.h24) || 0) - (num(a?.volume?.h24) || 0))[0];
}
export function toRow(pair, extra = {}) {
  const b = pair.baseToken || {};
  const name = cleanExternal(b.name || '', REGISTER), sym = cleanExternal(b.symbol || '', REGISTER);
  return {
    address: b.address || extra.address || '',
    symbol: sym.text || '—', name: name.text || '—', flagged: name.flagged || sym.flagged,
    price: num(pair.priceUsd), change: num(pair.priceChange?.h24), volume: num(pair.volume?.h24), liquidity: num(pair.liquidity?.usd),
    image: pair.info?.imageUrl || null, url: pair.url || null, boost: extra.boost ?? 0,
  };
}

/* store: one object, subscribers get a snapshot. */
export function createMarket(reg = REGISTER) {
  const subs = new Set();
  const st = { status: 'loading', trending: [], own: null, ownMode: ownGate(reg).mode, hasData: false };
  const emit = () => subs.forEach((f) => f(st));
  let ctl = null, timer = 0, running = false, visible = !document.hidden;

  async function loadTrending(signal) {
    const g = marketGate(reg);
    if (g.mode !== 'live') throw new Error('market source not stated');
    const boosts = await getJson(g.boosts, { signal });
    const seen = new Set();
    const top = (Array.isArray(boosts) ? boosts : [])
      .filter((b) => b.chainId === 'solana' && b.tokenAddress && !seen.has(b.tokenAddress) && seen.add(b.tokenAddress))
      .sort((a, b) => (num(b.totalAmount) || 0) - (num(a.totalAmount) || 0)).slice(0, g.take);
    const prev = new Map(st.trending.map((r) => [r.address, r]));
    const rows = await Promise.all(top.map(async (b) => {
      try {
        const pair = bestPair(await getJson(g.tokens + b.tokenAddress, { signal, attempts: 3 }));
        if (!pair) throw new Error('no pair');
        return toRow(pair, { address: b.tokenAddress, boost: num(b.totalAmount) });
      } catch (e) {
        if (signal.aborted) throw e;
        return prev.get(b.tokenAddress) || { address: b.tokenAddress, symbol: '—', name: '—', price: NaN, change: NaN, volume: NaN, liquidity: NaN, image: null, url: b.url || null, boost: num(b.totalAmount), failed: true };
      }
    }));
    return rows;
  }
  async function loadOwn(signal) {
    const g = ownGate(reg);
    if (g.mode !== 'live') return null;
    // DexScreener and pump.fun run in parallel; neither waits for the other.
    const dex = getJson(g.dexUrl, { signal, attempts: 3 }).then((j) => bestPair(j?.pairs)).catch(() => null);
    const pump = getJson(g.pumpUrl, { signal, attempts: 2 }).catch(() => null);
    const apply = (patch) => { st.own = { ...(st.own || { address: g.ca, symbol: '—', name: '—', price: NaN, change: NaN, volume: NaN, liquidity: NaN, dexImage: null, pumpImage: null, url: g.page }), ...patch }; emit(); };
    const pDex = dex.then((pair) => { if (pair) { const r = toRow(pair, { address: g.ca }); apply({ symbol: r.symbol, name: r.name, price: r.price, change: r.change, volume: r.volume, liquidity: r.liquidity, dexImage: r.image, url: g.page }); } });
    const pPump = pump.then((c) => { if (c && c.image_uri) apply({ pumpImage: c.image_uri, ...(st.own && st.own.symbol !== '—' ? {} : { symbol: c.symbol || '—', name: c.name || '—' }) }); });
    await Promise.allSettled([pDex, pPump]);
    if (!st.own) apply({});
    return st.own;
  }

  async function tick() {
    if (!visible) return;
    ctl && ctl.abort(); ctl = new AbortController();
    const signal = ctl.signal;
    const [t] = await Promise.allSettled([loadTrending(signal), loadOwn(signal)]);
    if (signal.aborted) return;
    if (t.status === 'fulfilled') { st.trending = t.value; st.hasData = true; st.status = 'live'; }
    else st.status = st.hasData ? 'retrying' : 'error';
    emit();
  }
  function schedule(delay) {
    clearTimeout(timer);
    if (!running || !visible) return;
    timer = setTimeout(async () => { await tick(); schedule(st.status === 'live' ? marketGate(reg).pollMs : 15000); }, delay);
  }
  document.addEventListener('visibilitychange', () => {
    visible = !document.hidden;
    if (!running) return;
    if (!visible) { clearTimeout(timer); ctl && ctl.abort(); }
    else schedule(0); // fetch immediately on return
  });
  return {
    state: st,
    subscribe(f) { subs.add(f); f(st); return () => subs.delete(f); },
    start() { running = true; schedule(0); },
  };
}
