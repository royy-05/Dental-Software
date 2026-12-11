/**
 * Pure TypeScript QR Code (Byte mode, Reed-Solomon ECC-L, versions 1..10) SVG renderer.
 * Used for offline TOTP enrollment without leaking secrets to external image services.
 */

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGenerator(degree: number): number[] {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array<number>(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsRemainder(data: number[], eccLen: number): number[] {
  const gen = rsGenerator(eccLen);
  const res = [...data, ...new Array<number>(eccLen).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const coef = res[i];
    if (coef === 0) continue;
    for (let j = 0; j < gen.length; j++) {
      res[i + j] ^= gfMul(gen[j], coef);
    }
  }
  return res.slice(data.length);
}

interface VersionSpec {
  size: number;
  totalCodewords: number;
  eccPerBlock: number;
  blocks: [number, number][]; // [count, dataCodewordsPerBlock]
  align: number[];
}

// Level L capacity tables (versions 1..10) handle up to 271 bytes cleanly.
const VERSIONS: Record<number, VersionSpec> = {
  1: { size: 21, totalCodewords: 26, eccPerBlock: 7, blocks: [[1, 19]], align: [] },
  2: { size: 25, totalCodewords: 44, eccPerBlock: 10, blocks: [[1, 34]], align: [6, 18] },
  3: { size: 29, totalCodewords: 70, eccPerBlock: 15, blocks: [[1, 55]], align: [6, 22] },
  4: { size: 33, totalCodewords: 100, eccPerBlock: 20, blocks: [[1, 80]], align: [6, 26] },
  5: { size: 37, totalCodewords: 134, eccPerBlock: 26, blocks: [[1, 108]], align: [6, 30] },
  6: { size: 41, totalCodewords: 172, eccPerBlock: 18, blocks: [[2, 68]], align: [6, 34] },
  7: { size: 45, totalCodewords: 196, eccPerBlock: 20, blocks: [[2, 78]], align: [6, 22, 38] },
  8: { size: 49, totalCodewords: 242, eccPerBlock: 24, blocks: [[2, 97]], align: [6, 24, 42] },
  9: { size: 53, totalCodewords: 292, eccPerBlock: 30, blocks: [[2, 116]], align: [6, 26, 46] },
  10: { size: 57, totalCodewords: 346, eccPerBlock: 18, blocks: [[2, 68], [2, 69]], align: [6, 28, 50] },
};

function selectVersion(byteLen: number): number {
  for (let v = 1; v <= 10; v++) {
    const spec = VERSIONS[v];
    const dataCap = spec.blocks.reduce((sum, [cnt, d]) => sum + cnt * d, 0);
    const charBits = v >= 10 ? 16 : 8;
    const neededBytes = Math.ceil((4 + charBits + byteLen * 8) / 8);
    if (neededBytes <= dataCap) return v;
  }
  throw new Error("QR payload too long");
}

function encodeCodewords(bytes: Uint8Array, version: number): number[] {
  const spec = VERSIONS[version];
  const dataCap = spec.blocks.reduce((sum, [cnt, d]) => sum + cnt * d, 0);
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };

  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, version >= 10 ? 16 : 8);
  for (const b of bytes) pushBits(b, 8);

  const capBits = dataCap * 8;
  const term = Math.min(4, capBits - bits.length);
  for (let i = 0; i < term; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
    data.push(byte);
  }
  const pads = [0xec, 0x11];
  let p = 0;
  while (data.length < dataCap) data.push(pads[p++ % 2]);

  const dataBlocks: number[][] = [];
  const eccBlocks: number[][] = [];
  let offset = 0;
  for (const [count, len] of spec.blocks) {
    for (let i = 0; i < count; i++) {
      const slice = data.slice(offset, offset + len);
      offset += len;
      dataBlocks.push(slice);
      eccBlocks.push(rsRemainder(slice, spec.eccPerBlock));
    }
  }

  const out: number[] = [];
  const maxData = Math.max(...dataBlocks.map((b) => b.length));
  for (let i = 0; i < maxData; i++) {
    for (const blk of dataBlocks) if (i < blk.length) out.push(blk[i]);
  }
  for (let i = 0; i < spec.eccPerBlock; i++) {
    for (const blk of eccBlocks) out.push(blk[i]);
  }
  return out;
}

function makeMatrix(version: number): { grid: Int8Array; reserved: Uint8Array; size: number } {
  const spec = VERSIONS[version];
  const n = spec.size;
  const grid = new Int8Array(n * n);
  const reserved = new Uint8Array(n * n);

  const set = (r: number, c: number, dark: boolean) => {
    grid[r * n + c] = dark ? 1 : 0;
    reserved[r * n + c] = 1;
  };

  const placeFinder = (tr: number, tc: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = tr + r;
        const cc = tc + c;
        if (rr < 0 || rr >= n || cc < 0 || cc >= n) continue;
        const inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6 && (r === 0 || r === 6 || c === 0 || c === 6);
        const inCore = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        set(rr, cc, inOuter || inCore);
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, n - 7);
  placeFinder(n - 7, 0);

  for (let i = 8; i < n - 8; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }

  for (const r of spec.align) {
    for (const c of spec.align) {
      const overlapsFinder = (r < 9 && c < 9) || (r < 9 && c >= n - 8) || (r >= n - 8 && c < 9);
      if (overlapsFinder) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) === 2 || (dr === 0 && dc === 0);
          set(r + dr, c + dc, dark);
        }
      }
    }
  }

  // Reserve format info + dark module
  set(n - 8, 8, true);
  for (let i = 0; i < 9; i++) {
    if (i !== 6) {
      reserved[8 * n + i] = 1;
      reserved[i * n + 8] = 1;
    }
  }
  for (let i = 0; i < 8; i++) {
    reserved[8 * n + (n - 1 - i)] = 1;
    reserved[(n - 1 - i) * n + 8] = 1;
  }

  // Reserve version info for >= 7
  if (version >= 7) {
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 3; c++) {
        reserved[r * n + (n - 11 + c)] = 1;
        reserved[(n - 11 + c) * n + r] = 1;
      }
    }
    let verInfo = version << 12;
    let rem = verInfo;
    for (let i = 17; i >= 12; i--) {
      if ((rem >>> i) & 1) rem ^= 0x1f25 << (i - 12);
    }
    verInfo |= rem;
    for (let i = 0; i < 18; i++) {
      const bit = ((verInfo >>> i) & 1) === 1;
      const r = Math.floor(i / 3);
      const c = n - 11 + (i % 3);
      set(r, c, bit);
      set(c, r, bit);
    }
  }

  return { grid, reserved, size: n };
}

function placeData(grid: Int8Array, reserved: Uint8Array, size: number, codewords: number[]) {
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  let dirUp = true;
  for (let col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col--;
    for (let step = 0; step < size; step++) {
      const r = dirUp ? size - 1 - step : step;
      for (let dc = 0; dc < 2; dc++) {
        const c = col - dc;
        if (reserved[r * size + c]) continue;
        let dark = false;
        if (bitIdx < totalBits) {
          const cw = codewords[bitIdx >>> 3];
          dark = ((cw >>> (7 - (bitIdx & 7))) & 1) === 1;
          bitIdx++;
        }
        grid[r * size + c] = dark ? 1 : 0;
      }
    }
    dirUp = !dirUp;
  }
}

function applyFormat(grid: Int8Array, size: number, mask: number) {
  // ECC Level L = 01
  const data = (0b01 << 3) | mask;
  let rem = data << 10;
  for (let i = 14; i >= 10; i--) {
    if ((rem >>> i) & 1) rem ^= 0x537 << (i - 10);
  }
  const bits = ((data << 10) | rem) ^ 0x5412;
  for (let i = 0; i <= 5; i++) grid[8 * size + i] = (bits >>> (14 - i)) & 1;
  grid[8 * size + 7] = (bits >>> 8) & 1;
  grid[8 * size + 8] = (bits >>> 7) & 1;
  grid[7 * size + 8] = (bits >>> 6) & 1;
  for (let i = 9; i < 15; i++) grid[(14 - i) * size + 8] = (bits >>> (14 - i)) & 1;

  for (let i = 0; i < 8; i++) grid[8 * size + (size - 1 - i)] = (bits >>> i) & 1;
  for (let i = 0; i < 7; i++) grid[(size - 1 - i) * size + 8] = (bits >>> (14 - i)) & 1;
}

function maskBit(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
  }
}

export function qrToSvg(text: string): string {
  const bytes = new TextEncoder().encode(text);
  const version = selectVersion(bytes.length);
  const codewords = encodeCodewords(bytes, version);
  const { grid, reserved, size } = makeMatrix(version);
  placeData(grid, reserved, size, codewords);

  // Pick mask 0..7 with best module balance score (fast penalty check)
  let bestMask = 0;
  let bestScore = Infinity;
  for (let m = 0; m < 8; m++) {
    const candidate = new Int8Array(grid);
    let darkCount = 0;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!reserved[r * size + c] && maskBit(m, r, c)) candidate[r * size + c] ^= 1;
        if (candidate[r * size + c]) darkCount++;
      }
    }
    const ratio = Math.abs((darkCount * 100) / (size * size) - 50);
    if (ratio < bestScore) {
      bestScore = ratio;
      bestMask = m;
    }
  }

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!reserved[r * size + c] && maskBit(bestMask, r, c)) grid[r * size + c] ^= 1;
    }
  }
  applyFormat(grid, size, bestMask);

  const quiet = 4;
  const dim = size + quiet * 2;
  const rects: string[] = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (grid[r * size + c]) {
        rects.push(`<rect x="${c + quiet}" y="${r + quiet}" width="1" height="1" />`);
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" shape-rendering="crispEdges" role="img" aria-label="Authenticator QR code"><rect width="${dim}" height="${dim}" fill="#ffffff"/><g fill="#0B2E2B">${rects.join("")}</g></svg>`;
}
