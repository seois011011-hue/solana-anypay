// Live CoinGecko multi-fiat FX + GeckoTerminal Solana pool liquidity client with 45s TTL cache & labeled fallback.

const CG_BASE = 'https://api.coingecko.com/api/v3';
const CG_PRO_BASE = 'https://pro-api.coingecko.com/api/v3';
const GT_BASE = 'https://api.geckoterminal.com/api/v2';

const CACHE = new Map();
const CACHE_TTL_MS = 45_000;

export const SUPPORTED_FIATS = [
  { code: 'EUR', symbol: '€', label: 'Euro (EUR)' },
  { code: 'GBP', symbol: '£', label: 'British Pound (GBP)' },
  { code: 'USD', symbol: '$', label: 'US Dollar (USD)' },
  { code: 'JPY', symbol: '¥', label: 'Japanese Yen (JPY)' },
  { code: 'CHF', symbol: 'CHF ', label: 'Swiss Franc (CHF)' },
  { code: 'CAD', symbol: 'C$', label: 'Canadian Dollar (CAD)' },
  { code: 'AUD', symbol: 'A$', label: 'Australian Dollar (AUD)' },
  { code: 'SGD', symbol: 'S$', label: 'Singapore Dollar (SGD)' },
  { code: 'MYR', symbol: 'RM ', label: 'Malaysian Ringgit (MYR)' },
  { code: 'PHP', symbol: '₱', label: 'Philippine Peso (PHP)' },
  { code: 'NGN', symbol: '₦', label: 'Nigerian Naira (NGN)' },
];

export const PAY_TOKENS = [
  {
    symbol: 'USDC',
    name: 'USD Coin',
    coingeckoId: 'usd-coin',
    mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
    decimals: 6,
  },
  {
    symbol: 'SOL',
    name: 'Solana',
    coingeckoId: 'solana',
    mint: 'So11111111111111111111111111111111111111112',
    decimals: 9,
  },
  {
    symbol: 'JUP',
    name: 'Jupiter',
    coingeckoId: 'jupiter-exchange-solana',
    mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
    decimals: 6,
  },
  {
    symbol: 'BONK',
    name: 'Bonk',
    coingeckoId: 'bonk',
    mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
    decimals: 5,
  },
  {
    symbol: 'WIF',
    name: 'dogwifhat',
    coingeckoId: 'dogwifcoin',
    mint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm',
    decimals: 6,
  },
  {
    symbol: 'JitoSOL',
    name: 'Jito Staked SOL',
    coingeckoId: 'jito-staked-sol',
    mint: 'J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn',
    decimals: 9,
  },
  {
    symbol: 'RAY',
    name: 'Raydium',
    coingeckoId: 'raydium',
    mint: '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R',
    decimals: 6,
  },
];

export const FALLBACK_FX = {
  sourceLabel: 'Offline Snapshot (Fallback)',
  isFallback: true,
  fetchedAtUtc: '2026-12-07T00:00:00Z',
  prices: {
    'usd-coin': { usd: 1.0, eur: 0.924, gbp: 0.77, jpy: 160.6, chf: 0.88, cad: 1.40, aud: 1.54, sgd: 1.34, myr: 4.42, php: 64.0, ngn: 1355.0 },
    solana: { usd: 60.53, eur: 55.93, gbp: 46.61, jpy: 9721.0, chf: 53.27, cad: 84.74, aud: 93.22, sgd: 81.11, myr: 267.5, php: 3873.0, ngn: 82018.0 },
    'jupiter-exchange-solana': { usd: 0.145, eur: 0.134, gbp: 0.112, jpy: 23.3, chf: 0.128, cad: 0.203, aud: 0.223, sgd: 0.194, myr: 0.641, php: 9.28, ngn: 196.5 },
    bonk: { usd: 0.0000059, eur: 0.00000545, gbp: 0.00000454, jpy: 0.000948, chf: 0.00000519, cad: 0.00000826, aud: 0.00000909, sgd: 0.0000079, myr: 0.000026, php: 0.000378, ngn: 0.008 },
    dogwifcoin: { usd: 0.24, eur: 0.222, gbp: 0.185, jpy: 38.5, chf: 0.211, cad: 0.336, aud: 0.37, sgd: 0.322, myr: 1.06, php: 15.36, ngn: 325.2 },
    'jito-staked-sol': { usd: 71.2, eur: 65.79, gbp: 54.82, jpy: 11434.0, chf: 62.66, cad: 99.68, aud: 109.65, sgd: 95.4, myr: 314.7, php: 4556.8, ngn: 96476.0 },
    raydium: { usd: 0.62, eur: 0.573, gbp: 0.477, jpy: 99.6, chf: 0.546, cad: 0.868, aud: 0.955, sgd: 0.831, myr: 2.74, php: 39.68, ngn: 840.1 },
  },
};

function buildHeaders(opts = {}) {
  const headers = { Accept: 'application/json' };
  const apiKey = opts.apiKey || (typeof process !== 'undefined' ? process.env?.COINGECKO_API_KEY : '');
  const isPro = Boolean(opts.isPro || (typeof process !== 'undefined' && process.env?.COINGECKO_PRO === '1'));
  if (apiKey) {
    headers[isPro ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key'] = apiKey;
  }
  return { headers, isPro };
}

async function fetchJsonCached(url, headers = {}) {
  const hit = CACHE.get(url);
  if (hit && Date.now() - hit.ts < CACHE_TTL_MS) return hit.data;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 9000);
  try {
    const res = await fetch(url, { headers, signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    CACHE.set(url, { ts: Date.now(), data });
    return data;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchMultiFiatRates(opts = {}) {
  const { headers, isPro } = buildHeaders(opts);
  const base = isPro ? CG_PRO_BASE : CG_BASE;
  const ids = PAY_TOKENS.map((t) => t.coingeckoId).join(',');
  const vs = SUPPORTED_FIATS.map((f) => f.code.toLowerCase()).join(',');
  const url = `${base}/simple/price?ids=${ids}&vs_currencies=${vs}&include_24hr_change=true`;
  try {
    const json = await fetchJsonCached(url, headers);
    return {
      sourceLabel: `Live CoinGecko API`,
      sourceUrl: url,
      isFallback: false,
      fetchedAtUtc: new Date().toISOString(),
      prices: json,
    };
  } catch {
    return { ...FALLBACK_FX, sourceUrl: url };
  }
}

export async function fetchTokenPoolLiquidity(mint) {
  const url = `${GT_BASE}/networks/solana/tokens/${mint}/pools?page=1`;
  try {
    const json = await fetchJsonCached(url);
    const list = Array.isArray(json?.data) ? json.data : [];
    const top = list[0]?.attributes || {};
    const topDex = list[0]?.relationships?.dex?.data?.id || 'solana-dex';
    const topTvlUsd = Number(top.reserve_in_usd || 0);
    const vol24Usd = Number(top.volume_usd?.h24 || 0);
    const tokenPriceUsd = Number(top.base_token_price_usd || 0);
    return {
      mint,
      topPoolAddress: top.address || '',
      topPoolName: top.name || 'Solana DEX Pool',
      topDex,
      topTvlUsd,
      vol24Usd,
      tokenPriceUsd,
      poolCount: list.length,
      sourceUrl: url,
      fetchedAtUtc: new Date().toISOString(),
      isFallback: false,
    };
  } catch {
    return {
      mint,
      topPoolAddress: '',
      topPoolName: 'Fallback Liquidity Estimate',
      topDex: 'orca',
      topTvlUsd: 1_000_000,
      vol24Usd: 500_000,
      tokenPriceUsd: 0,
      poolCount: 0,
      sourceUrl: url,
      fetchedAtUtc: new Date().toISOString(),
      isFallback: true,
    };
  }
}

export function computeCheckoutQuote({ fiatCode, fiatAmount, token, fxTable, poolLiquidity }) {
  const fiatLower = fiatCode.toLowerCase();
  const tokenRates = fxTable?.prices?.[token.coingeckoId] || {};
  const usdcRates = fxTable?.prices?.['usd-coin'] || {};

  const tokenPriceInFiat = Number(tokenRates[fiatLower] || 0);
  const usdcPriceInFiat = Number(usdcRates[fiatLower] || 0);
  const tokenUsd = Number(tokenRates.usd || poolLiquidity?.tokenPriceUsd || 0);

  if (tokenPriceInFiat <= 0 || fiatAmount <= 0) {
    throw new Error('Unable to compute quote for invalid amount or missing FX rate');
  }

  const merchantUsdcTarget = usdcPriceInFiat > 0 ? fiatAmount / usdcPriceInFiat : fiatAmount;
  const tvlUsd = Number(poolLiquidity?.topTvlUsd || 0);
  const swapUsd = merchantUsdcTarget;

  // Constant-product impact proxy: ~ (swapUsd / (2 * effectiveDepth)) + typical DEX fee 0.25%
  const estimatedImpactPct = token.symbol === 'USDC'
    ? 0
    : tvlUsd > 0
      ? Math.min(25, (swapUsd / Math.max(tvlUsd, 1)) * 100 * 1.5 + 0.25)
      : 0.5;

  const safetyMultiplier = 1 + estimatedImpactPct / 100;
  const payTokenAmount = (fiatAmount / tokenPriceInFiat) * safetyMultiplier;

  let verdict = 'READY';
  let plainReason = `Good liquidity ($${Math.round(tvlUsd).toLocaleString()} pool TVL). Estimated swap buffer is ${estimatedImpactPct.toFixed(2)}%, settling $${merchantUsdcTarget.toFixed(2)} USDC to merchant.`;
  if (token.symbol === 'USDC') {
    plainReason = `Direct USDC settlement — zero swap slippage ($${merchantUsdcTarget.toFixed(2)} USDC).`;
  } else if (tvlUsd < 10_000) {
    verdict = 'RISKY';
    plainReason = `Pool liquidity is very thin ($${Math.round(tvlUsd).toLocaleString()}). Pick SOL or USDC so your payment does not suffer heavy slippage.`;
  } else if (estimatedImpactPct > 2.0) {
    verdict = 'CAUTION';
    plainReason = `Pool price impact is ${estimatedImpactPct.toFixed(2)}% for this order size. Consider splitting or paying in SOL/USDC.`;
  }

  return {
    fiatCode: fiatCode.toUpperCase(),
    fiatAmount,
    payToken: token.symbol,
    payMint: token.mint,
    payDecimals: token.decimals,
    tokenPriceInFiat,
    tokenUsd,
    payTokenAmount,
    merchantUsdcTarget,
    estimatedImpactPct,
    poolTvlUsd: tvlUsd,
    topPoolName: poolLiquidity?.topPoolName || '',
    topDex: poolLiquidity?.topDex || '',
    verdict,
    plainReason,
  };
}
