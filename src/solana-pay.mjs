// Solana Pay URI builder, ISO/IEC 18004 QR SVG generator, and read-only Mainnet RPC balance + mint safety verifier.
import { encodeQrMatrix } from './qr-iso18004.mjs';

export const DEFAULT_SOLANA_RPC = 'https://api.mainnet-beta.solana.com';
const FALLBACK_RPCS = ['https://api.mainnet-beta.solana.com', 'https://solana-rpc.publicnode.com'];

export function buildSolanaPayUri({ recipient, amount, splToken, reference, label, message, memo }) {
  if (!recipient || recipient.trim().length < 32) {
    throw new Error('Valid Solana recipient public key required');
  }
  const params = new URLSearchParams();
  if (amount != null && Number(amount) > 0) {
    const formatted = Number(amount).toFixed(Math.min(9, splToken ? 6 : 9)).replace(/\.?0+$/, '');
    params.set('amount', formatted);
  }
  if (splToken && splToken !== 'So11111111111111111111111111111111111111112') {
    params.set('spl-token', splToken);
  }
  if (reference) params.set('reference', reference);
  if (label) params.set('label', label);
  if (message) params.set('message', message);
  if (memo) params.set('memo', memo);
  const qs = params.toString();
  return `solana:${recipient.trim()}${qs ? `?${qs}` : ''}`;
}

export function generateDeterministicReference() {
  const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  let out = '';
  const bytes = new Uint8Array(32);
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 32; i++) bytes[i] = (i * 73 + Date.now()) & 0xff;
  }
  for (let i = 0; i < 44; i++) {
    out += alphabet[bytes[i % 32] % alphabet.length];
  }
  return out;
}

async function rpcPost(method, params, rpcUrl) {
  const urls = rpcUrl ? [rpcUrl, ...FALLBACK_RPCS.filter((u) => u !== rpcUrl)] : FALLBACK_RPCS;
  let lastErr;
  for (const u of urls) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 8500);
      const res = await fetch(u, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (json.error) throw new Error(json.error.message || 'RPC Error');
      return json.result;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('All Solana RPC endpoints failed');
}

export async function verifyMintSafetyOnChain(mint, rpcUrl = DEFAULT_SOLANA_RPC) {
  if (mint === 'So11111111111111111111111111111111111111112') {
    return { mint, mintAuthorityActive: false, freezeAuthorityActive: false, isNativeSol: true };
  }
  try {
    const info = await rpcPost('getAccountInfo', [mint, { encoding: 'jsonParsed' }], rpcUrl);
    const parsed = info?.value?.data?.parsed?.info || {};
    return {
      mint,
      mintAuthorityActive: Boolean(parsed.mintAuthority),
      freezeAuthorityActive: Boolean(parsed.freezeAuthority),
      decimals: parsed.decimals ?? null,
      isNativeSol: false,
    };
  } catch {
    return { mint, mintAuthorityActive: null, freezeAuthorityActive: null, isNativeSol: false };
  }
}

export async function fetchWalletBalances(walletAddress, rpcUrl = DEFAULT_SOLANA_RPC) {
  const balances = { SOL: 0 };
  const bal = await rpcPost('getBalance', [walletAddress], rpcUrl);
  balances.SOL = Number(bal?.value || 0) / 1e9;

  for (const prog of [
    'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
    'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',
  ]) {
    try {
      const tokRes = await rpcPost(
        'getTokenAccountsByOwner',
        [walletAddress, { programId: prog }, { encoding: 'jsonParsed' }],
        rpcUrl,
      );
      for (const item of tokRes?.value || []) {
        const info = item?.account?.data?.parsed?.info;
        const mint = info?.mint;
        const amt = Number(info?.tokenAmount?.uiAmount || 0);
        if (mint && amt > 0) {
          balances[mint] = (balances[mint] || 0) + amt;
        }
      }
    } catch {
      // Ignore Token-2022 fallback failures on strict RPCs
    }
  }
  return balances;
}

// Scannable standard ISO/IEC 18004 QR Code SVG generator (zero external CDN or package dependency)
export function renderSolanaPayQrSvg(text, sizePx = 220) {
  const { size, grid } = encodeQrMatrix(text);
  const quiet = 3;
  const total = size + quiet * 2;
  const rects = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (grid[r][c]) {
        rects.push(`<rect x="${c + quiet}" y="${r + quiet}" width="1" height="1" fill="#0b1120"/>`);
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${sizePx}" height="${sizePx}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="#ffffff"/>${rects.join('')}</svg>`;
}
