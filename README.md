# AnyPay SOL — Pay With Any Solana Token, Settle in Local Fiat / USDC

Plain-language multi-fiat **Solana Pay checkout**, **pool liquidity safety guard**, and **Solana Action / Blink** (`actions.json`). Merchants price in their own currency (`EUR`, `GBP`, `JPY`, `CAD`, `AUD`, `SGD`, `MYR`, `NGN`, `PHP`, `CHF`, `USD`); customers pay with whatever Solana token they hold (`SOL`, `JUP`, `BONK`, `WIF`, `JitoSOL`, `RAY`, or `USDC`) after live CoinGecko FX quoting + GeckoTerminal DEX liquidity verification.

Built from scratch starting **December 7, 2026** for the **Superteam x CoinGecko: Long Tail Hackathon** (**Consumer Apps** track).

- **Live Web Checkout & Blink:** https://seois011011-hue.github.io/solana-anypay/
- **HD Walkthrough Video (1080p):** https://youtu.be/BkVncUNmwGc (source: [`demo/anypay-demo.mp4`](./demo/anypay-demo.mp4) & Release `v1.0.0`)
- **Solana Actions Descriptor:** https://seois011011-hue.github.io/solana-anypay/actions.json

> **Data by CoinGecko API** — Every multi-fiat checkout quote, DEX liquidity verdict, and rate ticker explicitly attributes [CoinGecko API](https://www.coingecko.com/en/api).

---

## Screenshots

![AnyPay SOL Shopper Checkout](./docs/screenshots/01-shopper-pay.png)
![AnyPay SOL Token Liquidity Check](./docs/screenshots/02-bonk-liquidity-check.png)
![AnyPay SOL Merchant Link Builder](./docs/screenshots/03-merchant-checkout.png)

---

## How CoinGecko API is Used

- **Multi-Fiat Checkout Pricing (`src/coingecko.mjs`):** Queries `api.coingecko.com/api/v3/simple/price` across 11 settlement currencies (`eur`, `gbp`, `usd`, `jpy`, `chf`, `cad`, `aud`, `sgd`, `myr`, `php`, `ngn`) for `SOL`, `USDC`, `JUP`, `BONK`, `WIF`, `JitoSOL`, and `RAY`.
- **Pre-Payment DEX Pool Liquidity & Slippage Check (`src/coingecko.mjs`):** Queries `api.geckoterminal.com/api/v2/networks/solana/tokens/{mint}/pools?page=1` to compute constant-product swap price impact + safety buffer and warn non-technical shoppers in plain English if liquidity is too thin (`READY` / `CAUTION` / `RISKY`).
- **Zero Leaked Keys:** Public endpoints work out of the box; optional CLI rate-limit keys read strictly from `.env` (`COINGECKO_API_KEY`) and never ship in client bundles.

---

## How Solana is Used

- **Solana Pay URIs & Deterministic QR (`src/solana-pay.mjs`):** Encodes standard `solana:<recipient>?amount=...&spl-token=...&reference=...&label=...&message=...` checkout URIs and renders dependency-free crisp SVG QR codes.
- **Browser Wallet Connect & Balances (`src/solana-pay.mjs`, `app.js`):** Connects Phantom / Solflare / Backpack, queries live `getBalance` + `getTokenAccountsByOwner` (both SPL Token & Token-2022) via Solana Mainnet RPC, and lets users check `mintAuthority` / `freezeAuthority` on-chain before paying.
- **Solana Actions (`actions.json`):** Serves root `actions.json` rules compatible with Solana Actions & Blinks.

---

## Quick Start

```bash
# 1. Run unit tests
node --test tests/anypay.test.mjs

# 2. Run live CLI checkout quote (EUR 25 paid in SOL)
node cli/anypay.mjs quote --fiat EUR --amount 25 --pay-token SOL

# 3. Serve locally
python -m http.server 8082
```

MIT License.
