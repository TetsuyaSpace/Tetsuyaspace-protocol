# TETSUYA

**Turn words into space.**

[![Live site](https://img.shields.io/badge/live-tetsuya.space-brightgreen)](https://tetsuya.space)
![Chain](https://img.shields.io/badge/chain-Solana-blueviolet)

## Overview

Tetsuya is a Solana signal station: a glowing deck up top, a live market board underneath. The board reads the ten most boosted Solana tokens from DexScreener and keeps them moving, whether or not the project's own contract has been announced.

| | |
|---|---|
| Chain | Solana mainnet (`https://solana-rpc.publicnode.com`) |
| Contract address (CA) | _not stated yet_ — placeholder `CA: TBA` |
| Site | https://tetsuya.space |

## Features

- **Contract slot** pinned to the top of every screen: full address, large type, click to copy with visible feedback. It stays locked until an address is stated.
- **Market board** with ticker: logo, symbol, name, price, 24h change, 24h volume and liquidity for the ten most boosted Solana tokens. Skeleton loaders, staggered fade-in, count-up numbers with a flash on change, exponential back-off, last good data kept when a refresh fails, 60 s polling that pauses while the tab is hidden.
- **Own-token row** pinned as row 1. Placeholder with the brand logo until a CA is stated; then DexScreener and pump.fun are queried in parallel and the row takes the highest-24h-volume pair.
- **Register-driven links.** Every outside fact (CA, X, GitHub) is one record that is `stated`, `absent` or `unconfirmed`. Anything not stated renders inert with no `href`.
- **Motion** built on a damped-spring solver: scroll reveal, pointer + scroll parallax, spotlight hover, scroll progress bar, animated mesh. `prefers-reduced-motion` turns all of it off.

## Links

- Website: https://tetsuya.space
- X: _not stated yet_
- GitHub: _not stated yet_
- Whitepaper: [docs/whitepaper.md](docs/whitepaper.md)

## Develop

```sh
npm install        # only needed for the one-off asset step
npm run build      # writes the site to dist/
npm run verify     # gate and hygiene checks, both register branches
npm run serve      # serves dist/ on http://localhost:4173
```

The single source of truth for outside facts is `src/register.json`. Colour literals live in `src/styles/tokens.css` only.

## License

MIT — see [LICENSE](LICENSE).
