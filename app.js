import {
  SUPPORTED_FIATS,
  PAY_TOKENS,
  fetchMultiFiatRates,
  fetchTokenPoolLiquidity,
  computeCheckoutQuote,
} from './src/coingecko.mjs';
import {
  buildSolanaPayUri,
  generateDeterministicReference,
  renderSolanaPayQrSvg,
  verifyMintSafetyOnChain,
  fetchWalletBalances,
} from './src/solana-pay.mjs';

const state = {
  fxTable: null,
  poolCache: new Map(),
  mintSafetyCache: new Map(),
  walletPubkey: null,
  walletBalances: null,
  lastQuote: null,
  lastUri: '',
  reference: generateDeterministicReference(),
};

const els = {
  fiat: document.getElementById('mFiat'),
  amount: document.getElementById('mAmount'),
  label: document.getElementById('mLabel'),
  recipient: document.getElementById('mRecipient'),
  message: document.getElementById('mMessage'),
  payToken: document.getElementById('payTokenSelect'),
  merchantSection: document.getElementById('merchantSection'),
  shopperSection: document.getElementById('shopperSection'),
  sMerchant: document.getElementById('sMerchant'),
  sDue: document.getElementById('sDue'),
  sUsdc: document.getElementById('sUsdc'),
  verdictBox: document.getElementById('verdictBox'),
  verdictTitle: document.getElementById('verdictTitle'),
  verdictText: document.getElementById('verdictText'),
  mPayAmount: document.getElementById('mPayAmount'),
  mImpact: document.getElementById('mImpact'),
  mPoolTvl: document.getElementById('mPoolTvl'),
  mWalletBal: document.getElementById('mWalletBal'),
  qrWrap: document.getElementById('qrWrap'),
  solanaPayUri: document.getElementById('solanaPayUri'),
  mintSafetyRow: document.getElementById('mintSafetyRow'),
  fxMiniTable: document.getElementById('fxMiniTable'),
  dataSourceBanner: document.getElementById('dataSourceBanner'),
  payStatus: document.getElementById('payStatus'),
  shareUrlBox: document.getElementById('shareUrlBox'),
  connectBtn: document.getElementById('connectWalletBtn'),
};

function populateSelectors() {
  for (const f of SUPPORTED_FIATS) {
    const opt = document.createElement('option');
    opt.value = f.code;
    opt.textContent = f.label;
    els.fiat.appendChild(opt);
  }
  for (const t of PAY_TOKENS) {
    const opt = document.createElement('option');
    opt.value = t.symbol;
    opt.textContent = `${t.symbol} — ${t.name}`;
    els.payToken.appendChild(opt);
  }

  const params = new URLSearchParams(window.location.search);
  els.fiat.value = (params.get('fiat') || 'EUR').toUpperCase();
  els.amount.value = params.get('amt') || '25.00';
  if (params.get('to')) els.recipient.value = params.get('to');
  if (params.get('label')) els.label.value = params.get('label');
  if (params.get('memo')) els.message.value = params.get('memo');
  els.payToken.value = params.get('token') || 'SOL';
}

async function refreshQuote() {
  const token = PAY_TOKENS.find((t) => t.symbol === els.payToken.value) || PAY_TOKENS[1];
  const fiatCode = els.fiat.value || 'EUR';
  const fiatAmount = Math.max(0.01, Number(els.amount.value || 25));
  const fiatMeta = SUPPORTED_FIATS.find((f) => f.code === fiatCode) || SUPPORTED_FIATS[0];

  els.sMerchant.textContent = els.label.value || 'AnyPay Merchant';
  els.sDue.textContent = `${fiatMeta.symbol}${fiatAmount.toFixed(2)} ${fiatCode}`;

  if (!state.fxTable) {
    state.fxTable = await fetchMultiFiatRates();
    els.dataSourceBanner.textContent = `${state.fxTable.sourceLabel} • Fetched ${state.fxTable.fetchedAtUtc} • Data by CoinGecko API`;
  }

  let pool = state.poolCache.get(token.mint);
  if (!pool) {
    pool = await fetchTokenPoolLiquidity(token.mint);
    state.poolCache.set(token.mint, pool);
  }

  let safety = state.mintSafetyCache.get(token.mint);
  if (!safety) {
    safety = await verifyMintSafetyOnChain(token.mint);
    state.mintSafetyCache.set(token.mint, safety);
  }

  const quote = computeCheckoutQuote({
    fiatCode,
    fiatAmount,
    token,
    fxTable: state.fxTable,
    poolLiquidity: pool,
  });
  state.lastQuote = quote;

  els.sUsdc.textContent = `$${quote.merchantUsdcTarget.toFixed(2)} USDC`;
  els.mPayAmount.textContent = `${quote.payTokenAmount.toFixed(quote.payToken === 'BONK' ? 0 : 4)} ${quote.payToken}`;
  els.mImpact.textContent = `${quote.estimatedImpactPct.toFixed(2)}%`;
  els.mPoolTvl.textContent = quote.poolTvlUsd > 0 ? `$${Math.round(quote.poolTvlUsd).toLocaleString()} (${quote.topDex})` : 'Native USDC';

  els.verdictBox.className = `verdict ${quote.verdict.toLowerCase()}`;
  els.verdictTitle.textContent = quote.verdict === 'READY' ? 'Ready to Pay' : quote.verdict === 'CAUTION' ? 'Moderate Price Impact' : 'Thin Pool Liquidity Warning';
  els.verdictText.textContent = quote.plainReason;

  const uri = buildSolanaPayUri({
    recipient: els.recipient.value.trim(),
    amount: quote.payTokenAmount,
    splToken: token.mint,
    reference: state.reference,
    label: els.label.value.trim(),
    message: `${els.message.value.trim()} (${quote.fiatAmount} ${quote.fiatCode})`,
    memo: `anypay:${quote.fiatCode}:${quote.fiatAmount}`,
  });
  state.lastUri = uri;
  els.solanaPayUri.textContent = uri;
  els.qrWrap.innerHTML = renderSolanaPayQrSvg(uri, 210);

  const mAuth = safety.mintAuthorityActive === false ? 'Revoked' : safety.mintAuthorityActive ? 'ACTIVE' : 'Unknown';
  const fAuth = safety.freezeAuthorityActive === false ? 'Revoked' : safety.freezeAuthorityActive ? 'ACTIVE' : 'Unknown';
  els.mintSafetyRow.textContent = `${token.symbol} (${token.mint.slice(0, 6)}...${token.mint.slice(-4)}) • Mint Auth: ${mAuth} • Freeze Auth: ${fAuth}`;

  const rates = state.fxTable.prices?.[token.coingeckoId] || {};
  els.fxMiniTable.innerHTML = ['usd', 'eur', 'gbp', 'jpy', 'ngn', 'php']
    .filter((k) => rates[k])
    .map((k) => `<span><strong>1 ${token.symbol}</strong> = ${rates[k]} ${k.toUpperCase()}</span>`)
    .join('');

  if (state.walletBalances) {
    const bal = token.symbol === 'SOL' ? state.walletBalances.SOL : (state.walletBalances[token.mint] || 0);
    els.mWalletBal.textContent = `${Number(bal).toFixed(4)} ${token.symbol}`;
  }
}

document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const isCreate = btn.dataset.tab === 'create';
    els.merchantSection.classList.toggle('hidden', !isCreate);
    els.shopperSection.classList.toggle('hidden', isCreate);
  });
});

document.getElementById('shareLinkBtn').addEventListener('click', () => {
  const u = new URL(window.location.href);
  u.searchParams.set('fiat', els.fiat.value);
  u.searchParams.set('amt', els.amount.value);
  u.searchParams.set('to', els.recipient.value.trim());
  u.searchParams.set('label', els.label.value.trim());
  u.searchParams.set('memo', els.message.value.trim());
  u.searchParams.set('token', els.payToken.value);
  els.shareUrlBox.textContent = u.toString();
  els.shareUrlBox.classList.remove('hidden');
  refreshQuote();
});

els.connectBtn.addEventListener('click', async () => {
  const provider = window.solana || window.phantom?.solana || window.solflare;
  if (!provider?.connect) {
    els.payStatus.textContent = 'No browser Solana wallet detected — scan the QR with mobile wallet or open the Solana Pay URI.';
    return;
  }
  try {
    const resp = await provider.connect();
    state.walletPubkey = resp.publicKey.toString();
    els.connectBtn.textContent = `${state.walletPubkey.slice(0, 4)}...${state.walletPubkey.slice(-4)}`;
    state.walletBalances = await fetchWalletBalances(state.walletPubkey);
    refreshQuote();
  } catch (e) {
    els.payStatus.textContent = `Wallet connection canceled: ${e.message}`;
  }
});

document.getElementById('payWalletBtn').addEventListener('click', () => {
  if (!state.lastUri) return;
  els.payStatus.textContent = `Launching Solana Pay URI (${state.lastQuote.payTokenAmount.toFixed(4)} ${state.lastQuote.payToken} | Ref ${state.reference.slice(0, 8)}...)`;
  window.location.href = state.lastUri;
});

document.getElementById('downloadReceiptBtn').addEventListener('click', () => {
  if (!state.lastQuote) return;
  const receipt = {
    app: 'AnyPay SOL',
    attribution: 'Data by CoinGecko API',
    reference: state.reference,
    recipient: els.recipient.value.trim(),
    solanaPayUri: state.lastUri,
    quote: state.lastQuote,
    generatedAtUtc: new Date().toISOString(),
  };
  const blob = new Blob([JSON.stringify(receipt, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `anypay-receipt-${state.reference.slice(0, 8)}.json`;
  a.click();
});

[els.payToken, els.fiat, els.amount, els.label, els.recipient, els.message].forEach((el) => {
  el.addEventListener('change', refreshQuote);
});

populateSelectors();
refreshQuote();
