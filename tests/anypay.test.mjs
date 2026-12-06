import test from 'node:test';
import assert from 'node:assert/strict';
import { PAY_TOKENS, FALLBACK_FX, computeCheckoutQuote } from '../src/coingecko.mjs';
import { buildSolanaPayUri, renderSolanaPayQrSvg } from '../src/solana-pay.mjs';

test('computeCheckoutQuote converts EUR invoice to SOL with liquidity buffer', () => {
  const sol = PAY_TOKENS.find((t) => t.symbol === 'SOL');
  const q = computeCheckoutQuote({
    fiatCode: 'EUR',
    fiatAmount: 55.93,
    token: sol,
    fxTable: FALLBACK_FX,
    poolLiquidity: { topTvlUsd: 10_000_000, topPoolName: 'SOL / USDC', topDex: 'orca' },
  });
  assert.equal(q.fiatCode, 'EUR');
  assert.equal(q.verdict, 'READY');
  assert.ok(q.payTokenAmount > 1.0 && q.payTokenAmount < 1.05);
  assert.ok(q.merchantUsdcTarget > 60 && q.merchantUsdcTarget < 61);
});

test('computeCheckoutQuote flags thin pool liquidity as RISKY', () => {
  const wif = PAY_TOKENS.find((t) => t.symbol === 'WIF');
  const q = computeCheckoutQuote({
    fiatCode: 'USD',
    fiatAmount: 50,
    token: wif,
    fxTable: FALLBACK_FX,
    poolLiquidity: { topTvlUsd: 2_500, topPoolName: 'WIF / SOL', topDex: 'raydium' },
  });
  assert.equal(q.verdict, 'RISKY');
});

test('buildSolanaPayUri encodes native SOL and SPL transfers accurately', () => {
  const nativeUri = buildSolanaPayUri({
    recipient: '4fYNw3dojWmQ4dXtSGE9epjRGy9pFSx62YypT7avPYvA',
    amount: 0.4512,
    splToken: 'So11111111111111111111111111111111111111112',
    label: 'Cafe',
  });
  assert.ok(nativeUri.startsWith('solana:4fYNw3dojWmQ4dXtSGE9epjRGy9pFSx62YypT7avPYvA?'));
  assert.ok(nativeUri.includes('amount=0.4512'));
  assert.ok(!nativeUri.includes('spl-token='));

  const jupUri = buildSolanaPayUri({
    recipient: '4fYNw3dojWmQ4dXtSGE9epjRGy9pFSx62YypT7avPYvA',
    amount: 120.5,
    splToken: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
  });
  assert.ok(jupUri.includes('spl-token=JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'));
});

test('renderSolanaPayQrSvg produces deterministic crisp SVG', () => {
  const svg = renderSolanaPayQrSvg('solana:4fYNw3dojWmQ4dXtSGE9epjRGy9pFSx62YypT7avPYvA?amount=1');
  assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'));
  assert.ok(svg.includes('<rect '));
});
