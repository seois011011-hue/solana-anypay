#!/usr/bin/env node
import { PAY_TOKENS, fetchMultiFiatRates, fetchTokenPoolLiquidity, computeCheckoutQuote } from '../src/coingecko.mjs';
import { buildSolanaPayUri, verifyMintSafetyOnChain, generateDeterministicReference } from '../src/solana-pay.mjs';

function argVal(name, defVal) {
  const idx = process.argv.indexOf(name);
  return idx >= 0 && process.argv[idx + 1] ? process.argv[idx + 1] : defVal;
}

async function main() {
  const fiatCode = argVal('--fiat', 'EUR').toUpperCase();
  const fiatAmount = Number(argVal('--amount', '25'));
  const paySymbol = argVal('--pay-token', 'SOL').toUpperCase();
  const recipient = argVal('--to', '4fYNw3dojWmQ4dXtSGE9epjRGy9pFSx62YypT7avPYvA');

  const token = PAY_TOKENS.find((t) => t.symbol.toUpperCase() === paySymbol);
  if (!token) {
    console.error(`Unknown pay token: ${paySymbol}. Supported: ${PAY_TOKENS.map((t) => t.symbol).join(', ')}`);
    process.exit(1);
  }

  const [fxTable, poolLiquidity, mintSafety] = await Promise.all([
    fetchMultiFiatRates(),
    fetchTokenPoolLiquidity(token.mint),
    verifyMintSafetyOnChain(token.mint),
  ]);

  const quote = computeCheckoutQuote({ fiatCode, fiatAmount, token, fxTable, poolLiquidity });
  const uri = buildSolanaPayUri({
    recipient,
    amount: quote.payTokenAmount,
    splToken: token.mint,
    reference: generateDeterministicReference(),
    label: 'AnyPay SOL CLI Checkout',
    message: `Invoice ${fiatAmount} ${fiatCode}`,
  });

  console.log(JSON.stringify({
    attribution: 'Data by CoinGecko API',
    source: fxTable.sourceLabel,
    fetchedAtUtc: fxTable.fetchedAtUtc,
    quote,
    mintSafety,
    solanaPayUri: uri,
  }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
