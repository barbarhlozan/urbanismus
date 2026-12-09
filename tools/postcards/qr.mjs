// A QR code for a short text (a link), with nothing to install: byte mode,
// error correction level M (a fifteenth of the code may be scuffed and it
// still reads), versions 1–6, which hold up to 106 bytes. qr(text) gives
// the grid of modules, true for dark; qrSVG(text) an <svg> of it with the
// quiet zone round it, in viewBox units of one module.
//
// After the standard (ISO/IEC 18004), as Project Nayuki's QR generator
// lays it out.

// per version, under level M: [codewords in all, error codewords per block, blocks]
const VERSIONS = [null, [26, 10, 1], [44, 16, 1], [70, 26, 1], [100, 18, 2], [134, 24, 2], [172, 16, 4]];
const ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34]];
const REMAINDER = [null, 0, 7, 7, 7, 7, 7];

// arithmetic in GF(256), modulo x^8 + x^4 + x^3 + x^2 + 1
const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = x;
  LOG[x] = i;
  x <<= 1;
  if (x & 0x100) x ^= 0x11d;
}
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

// the Reed–Solomon error codewords of `data`, `n` of them
function reedSolomon(data, n) {
  // the generator: (x - α^0)(x - α^1)…(x - α^(n-1)), highest power first, leading 1 dropped
  let gen = [1];
  for (let i = 0; i < n; i++) {
    const next = new Array(gen.length + 1).fill(0);
    for (let j = 0; j < gen.length; j++) {
      next[j] ^= gen[j];
      next[j + 1] ^= mul(gen[j], EXP[i]);
    }
    gen = next;
  }
  gen = gen.slice(1);
  const rem = new Array(n).fill(0);
  for (const b of data) {
    const factor = b ^ rem.shift();
    rem.push(0);
    for (let j = 0; j < n; j++) rem[j] ^= mul(gen[j], factor);
  }
  return rem;
}

// the codewords: the text's bytes as data, cut into blocks, each with its
// error codewords, interleaved
function codewords(bytes, version) {
  const [total, ecLen, blocks] = VERSIONS[version];
  const dataLen = total - ecLen * blocks;
  const bits = [];
  const put = (v, n) => { for (let i = n - 1; i >= 0; i--) bits.push((v >>> i) & 1); };
  put(0b0100, 4); // byte mode
  put(bytes.length, 8);
  for (const b of bytes) put(b, 8);
  put(0, Math.min(4, dataLen * 8 - bits.length)); // the terminator
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  for (let pad = 0xec; data.length < dataLen; pad ^= 0xec ^ 0x11) data.push(pad);
  const per = dataLen / blocks; // (equal blocks in versions 1–6 at level M)
  const dataBlocks = [], ecBlocks = [];
  for (let k = 0; k < blocks; k++) {
    const d = data.slice(k * per, (k + 1) * per);
    dataBlocks.push(d);
    ecBlocks.push(reedSolomon(d, ecLen));
  }
  const out = [];
  for (let i = 0; i < per; i++) for (const d of dataBlocks) out.push(d[i]);
  for (let i = 0; i < ecLen; i++) for (const e of ecBlocks) out.push(e[i]);
  return out;
}

const MASKS = [
  (x, y) => (x + y) % 2 === 0,
  (x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

export function qr(text) {
  const bytes = [...new TextEncoder().encode(text)];
  const version = VERSIONS.findIndex((v) => v && bytes.length + 2 <= v[0] - v[1] * v[2]);
  if (version < 0) throw new Error(`Too long for a QR code here (${bytes.length} bytes, at most 106)`);
  const size = 17 + 4 * version;
  const grid = Array.from({ length: size }, () => new Array(size).fill(false));
  const fixed = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (x, y, dark) => { grid[y][x] = dark; fixed[y][x] = true; };

  // the timing lines, the three finders, the alignment patterns
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const x = cx + dx, y = cy + dy, d = Math.max(Math.abs(dx), Math.abs(dy));
      if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4);
    }
  }
  const al = ALIGN[version];
  for (const ay of al) for (const ax of al) {
    if ((ax === 6 && ay === 6) || (ax === 6 && ay === al.at(-1)) || (ax === al.at(-1) && ay === 6)) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  // the format's places, kept for now (written once the mask is known)
  const format = (mask) => {
    const data = (0b00 << 3) | mask; // level M
    let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const bits = ((data << 10) | rem) ^ 0x5412;
    const bit = (i) => ((bits >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6));
    set(8, 8, bit(7));
    set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
    set(8, size - 8, true); // the dark module
  };
  format(0);

  // the codewords, in two-column strips zigzagging up and down from the right
  const cw = codewords(bytes, version);
  const total = cw.length * 8 + REMAINDER[version];
  let i = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j, up = ((right + 1) & 2) === 0, y = up ? size - 1 - vert : vert;
        if (fixed[y][x] || i >= total) continue;
        grid[y][x] = i < cw.length * 8 && ((cw[i >>> 3] >>> (7 - (i & 7))) & 1) === 1;
        i++;
      }
    }
  }

  // the mask that leaves the fewest long runs, blocks and imbalance
  let best = null;
  for (let m = 0; m < 8; m++) {
    const g = grid.map((row, y) => row.map((v, x) => (fixed[y][x] ? v : v !== MASKS[m](x, y))));
    const score = penalty(g);
    if (!best || score < best.score) best = { m, g, score };
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) grid[y][x] = best.g[y][x];
  format(best.m);
  return grid;
}

// the standard's penalty, its rules for runs, 2×2 blocks and the share of
// dark (the finder-like patterns left out: any mask reads, this only picks
// a tidier one)
function penalty(g) {
  const n = g.length;
  let score = 0, dark = 0;
  for (let a = 0; a < n; a++) {
    for (const line of [g[a], g.map((row) => row[a])]) {
      let run = 1;
      for (let b = 1; b <= n; b++) {
        if (b < n && line[b] === line[b - 1]) run++;
        else { if (run >= 5) score += run - 2; run = 1; }
      }
    }
  }
  for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) {
    const c = g[y][x];
    if (c === g[y][x + 1] && c === g[y + 1][x] && c === g[y + 1][x + 1]) score += 3;
  }
  for (const row of g) for (const v of row) dark += v;
  score += Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n)) * 10;
  return score;
}

// the code as an <svg>: one path of its dark modules, `quiet` modules of
// paper round it (the standard asks four)
export function qrSVG(text, { quiet = 4, ink = '#000' } = {}) {
  const g = qr(text), n = g.length, d = [];
  g.forEach((row, y) => row.forEach((v, x) => { if (v) d.push(`M${x + quiet} ${y + quiet}h1v1h-1z`); }));
  const s = n + 2 * quiet;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${s} ${s}" shape-rendering="crispEdges"><path fill="${ink}" d="${d.join('')}"/></svg>`;
}
