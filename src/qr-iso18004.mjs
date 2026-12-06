// Standard ISO/IEC 18004 Byte-mode QR Code encoder (Error Correction Level L, Versions 1-12, zero external dependencies).

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();

function gfMul(a, b) {
  return a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]];
}

function rsPoly(ecCount) {
  let poly = [1];
  for (let i = 0; i < ecCount; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data, ecCount) {
  const gen = rsPoly(ecCount);
  const res = new Uint8Array(data.length + ecCount);
  res.set(data);
  for (let i = 0; i < data.length; i++) {
    const coef = res[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j++) {
        res[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return res.slice(data.length);
}

// ECL-L specs for versions 1..12: [dataBytes, blocksSpec: [[count, dataPerBlock, ecPerBlock], ...], alignmentCenters]
const VERSION_SPECS = {
  1:  { data: 19,  blocks: [[1, 19, 7]],  align: [] },
  2:  { data: 34,  blocks: [[1, 34, 10]], align: [6, 18] },
  3:  { data: 55,  blocks: [[1, 55, 15]], align: [6, 22] },
  4:  { data: 80,  blocks: [[1, 80, 20]], align: [6, 26] },
  5:  { data: 108, blocks: [[1, 108, 26]], align: [6, 30] },
  6:  { data: 136, blocks: [[2, 68, 18]], align: [6, 34] },
  7:  { data: 156, blocks: [[2, 78, 20]], align: [6, 22, 38] },
  8:  { data: 194, blocks: [[2, 97, 24]], align: [6, 24, 42] },
  9:  { data: 232, blocks: [[2, 116, 30]], align: [6, 26, 46] },
  10: { data: 274, blocks: [[2, 68, 18], [2, 69, 18]], align: [6, 28, 50] },
  11: { data: 324, blocks: [[4, 81, 20]], align: [6, 30, 54] },
  12: { data: 370, blocks: [[2, 92, 24], [2, 93, 24]], align: [6, 32, 58] },
};

function encodeCodewords(bytes) {
  let ver = 1;
  while (ver <= 12) {
    const cap = VERSION_SPECS[ver].data;
    const headerBytes = ver < 10 ? 2 : 3; // mode(4) + count(8 or 16) + terminator(4) -> ceil/bytes
    if (bytes.length + headerBytes <= cap) break;
    ver++;
  }
  if (ver > 12) throw new Error(`QR payload too long (${bytes.length} bytes > 367)`);

  const spec = VERSION_SPECS[ver];
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };

  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, ver < 10 ? 8 : 16);
  for (const b of bytes) pushBits(b, 8);
  const maxBits = spec.data * 8;
  for (let i = 0; i < 4 && bits.length < maxBits; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataWords = [];
  for (let i = 0; i < bits.length; i += 8) {
    let v = 0;
    for (let j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
    dataWords.push(v);
  }
  let padIdx = 0;
  while (dataWords.length < spec.data) {
    dataWords.push(padIdx++ % 2 === 0 ? 0xec : 0x11);
  }

  const dataBlocks = [];
  const ecBlocks = [];
  let offset = 0;
  for (const [count, dLen, ecLen] of spec.blocks) {
    for (let b = 0; b < count; b++) {
      const slice = new Uint8Array(dataWords.slice(offset, offset + dLen));
      offset += dLen;
      dataBlocks.push(slice);
      ecBlocks.push(rsEncode(slice, ecLen));
    }
  }

  const interleaved = [];
  const maxD = Math.max(...dataBlocks.map((b) => b.length));
  for (let i = 0; i < maxD; i++) {
    for (const blk of dataBlocks) if (i < blk.length) interleaved.push(blk[i]);
  }
  const maxEc = Math.max(...ecBlocks.map((b) => b.length));
  for (let i = 0; i < maxEc; i++) {
    for (const blk of ecBlocks) if (i < blk.length) interleaved.push(blk[i]);
  }
  return { ver, codewords: interleaved };
}

function bchFormatInfo(ecLevelBits, maskId) {
  let d = (ecLevelBits << 3) | maskId; // ECL-L = 0b01
  let c = d << 10;
  const poly = 0b10100110111;
  for (let i = 14; i >= 10; i--) {
    if ((c >> i) & 1) c ^= poly << (i - 10);
  }
  return ((d << 10) | c) ^ 0b101010000010010;
}

function bchVersionInfo(ver) {
  let c = ver << 12;
  const poly = 0b1111100100101;
  for (let i = 17; i >= 12; i--) {
    if ((c >> i) & 1) c ^= poly << (i - 12);
  }
  return (ver << 12) | c;
}

export function encodeQrMatrix(text) {
  const bytes = new TextEncoder().encode(text);
  const { ver, codewords } = encodeCodewords(bytes);
  const size = ver * 4 + 17;
  const grid = Array.from({ length: size }, () => Array(size).fill(false));
  const reserved = Array.from({ length: size }, () => Array(size).fill(false));

  const setMod = (r, c, val, lock = true) => {
    grid[r][c] = Boolean(val);
    if (lock) reserved[r][c] = true;
  };

  const placeFinder = (r0, c0) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = r0 + r;
        const cc = c0 + c;
        if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
        const on = r >= 0 && r <= 6 && c >= 0 && c <= 6 && (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
        setMod(rr, cc, on, true);
      }
    }
  };
  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  const centers = VERSION_SPECS[ver].align;
  for (const r0 of centers) {
    for (const c0 of centers) {
      if ((r0 === 6 && c0 === 6) || (r0 === 6 && c0 === size - 7) || (r0 === size - 7 && c0 === 6)) continue;
      for (let r = -2; r <= 2; r++) {
        for (let c = -2; c <= 2; c++) {
          const on = Math.abs(r) === 2 || Math.abs(c) === 2 || (r === 0 && c === 0);
          setMod(r0 + r, c0 + c, on, true);
        }
      }
    }
  }

  for (let i = 8; i < size - 8; i++) {
    setMod(6, i, i % 2 === 0, true);
    setMod(i, 6, i % 2 === 0, true);
  }
  setMod(size - 8, 8, true, true); // Dark module

  // Reserve format info cells
  for (let i = 0; i < 9; i++) {
    if (i !== 6) {
      reserved[8][i] = true;
      reserved[i][8] = true;
    }
  }
  for (let i = 0; i < 8; i++) {
    reserved[8][size - 1 - i] = true;
    reserved[size - 1 - i][8] = true;
  }

  if (ver >= 7) {
    const vInfo = bchVersionInfo(ver);
    for (let i = 0; i < 18; i++) {
      const bit = Boolean((vInfo >> i) & 1);
      const r = Math.floor(i / 3);
      const c = size - 11 + (i % 3);
      setMod(r, c, bit, true);
      setMod(c, r, bit, true);
    }
  }

  // Place bitstream zigzag
  const bitStream = [];
  for (const w of codewords) {
    for (let b = 7; b >= 0; b--) bitStream.push((w >> b) & 1);
  }
  let bitIdx = 0;
  let dir = -1;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let step = 0; step < size; step++) {
      const row = dir === -1 ? size - 1 - step : step;
      for (let dx = 0; dx < 2; dx++) {
        const c = col - dx;
        if (!reserved[row][c]) {
          const bit = bitIdx < bitStream.length ? bitStream[bitIdx++] : 0;
          // Apply standard QR Mask 0: (row + col) % 2 === 0
          const masked = ((row + c) % 2 === 0) ? (bit ^ 1) : bit;
          grid[row][c] = Boolean(masked);
        }
      }
    }
    dir = -dir;
  }

  // Write Format Information (ECL L=01, Mask 0=000)
  const fmt = bchFormatInfo(0b01, 0);
  const coordsA = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
  const coordsB = [[size - 1, 8], [size - 2, 8], [size - 3, 8], [size - 4, 8], [size - 5, 8], [size - 6, 8], [size - 7, 8], [8, size - 8], [8, size - 7], [8, size - 6], [8, size - 5], [8, size - 4], [8, size - 3], [8, size - 2], [8, size - 1]];
  for (let i = 0; i < 15; i++) {
    const bit = Boolean((fmt >> (14 - i)) & 1);
    grid[coordsA[i][0]][coordsA[i][1]] = bit;
    grid[coordsB[i][0]][coordsB[i][1]] = bit;
  }

  return { ver, size, grid };
}
