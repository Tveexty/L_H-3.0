'use strict';
// Pure-JS QR Code Encoder (V1-10, ECC L, Byte mode) & Decoder (V1-10, ECC L/M/Q/H)
// Zero external dependencies; works completely offline including where BarcodeDetector is absent.
(function (global) {
  // GF(256) with primitive polynomial 0x11d (x^8 + x^4 + x^3 + x^2 + 1)
  const EXP = new Uint8Array(512);
  const LOG = new Uint8Array(256);
  {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  }
  const gfMul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
  const gfInv = (a) => EXP[255 - LOG[a]];

  function polyMul(a, b) {
    const res = new Uint8Array(a.length + b.length - 1);
    for (let i = 0; i < a.length; i++)
      for (let j = 0; j < b.length; j++) res[i + j] ^= gfMul(a[i], b[j]);
    return res;
  }
  function polyEval(p, x) {
    let y = p[0];
    for (let i = 1; i < p.length; i++) y = gfMul(y, x) ^ p[i];
    return y;
  }
  function rsGen(deg) {
    let g = new Uint8Array([1]);
    for (let i = 0; i < deg; i++) g = polyMul(g, new Uint8Array([1, EXP[i]]));
    return g;
  }
  function rsEncode(data, ecLen) {
    const gen = rsGen(ecLen);
    const msg = new Uint8Array(data.length + ecLen);
    msg.set(data, 0);
    for (let i = 0; i < data.length; i++) {
      const coef = msg[i];
      if (coef) for (let j = 0; j < gen.length; j++) msg[i + j] ^= gfMul(gen[j], coef);
    }
    return msg.subarray(data.length);
  }
  function rsDecode(cw, ecLen) {
    const n = cw.length;
    const syn = new Uint8Array(ecLen);
    let anyErr = false;
    for (let i = 0; i < ecLen; i++) {
      const s = polyEval(cw, EXP[i]);
      syn[i] = s;
      if (s) anyErr = true;
    }
    if (!anyErr) return cw;
    // Berlekamp-Massey for error locator sigma(x) (ascending degree: sigma[0]=1)
    let C = [1];
    let B = [1];
    let L = 0,
      m = 1,
      b = 1;
    for (let r = 0; r < ecLen; r++) {
      let d = syn[r];
      for (let i = 1; i <= L; i++) d ^= gfMul(C[i] || 0, syn[r - i]);
      if (d === 0) {
        m++;
      } else {
        const T = C.slice();
        const coef = gfMul(d, gfInv(b));
        while (C.length < B.length + m) C.push(0);
        for (let i = 0; i < B.length; i++) C[i + m] ^= gfMul(coef, B[i]);
        if (2 * L <= r) {
          L = r + 1 - L;
          B = T;
          b = d;
          m = 1;
        } else {
          m++;
        }
      }
    }
    if (L === 0 || L * 2 > ecLen) return null;
    // Chien search
    const errPos = [];
    for (let i = 0; i < n; i++) {
      const xInv = EXP[255 - i];
      let val = 0;
      let pow = 1;
      for (let j = 0; j < C.length; j++) {
        val ^= gfMul(C[j], pow);
        pow = gfMul(pow, xInv);
      }
      if (val === 0) errPos.push(i);
    }
    if (errPos.length !== L) return null;
    // Error evaluator omega(x) = (syn(x) * C(x)) mod x^ecLen
    const omega = new Uint8Array(ecLen);
    for (let i = 0; i < ecLen; i++)
      for (let j = 0; j < C.length && i + j < ecLen; j++)
        omega[i + j] ^= gfMul(syn[i], C[j]);
    // Forney algorithm
    const out = new Uint8Array(cw);
    for (let k = 0; k < errPos.length; k++) {
      const pos = errPos[k];
      const X = EXP[pos];
      const Xinv = EXP[255 - pos];
      let num = 0;
      let pow = 1;
      for (let i = 0; i < ecLen; i++) {
        num ^= gfMul(omega[i], pow);
        pow = gfMul(pow, Xinv);
      }
      let den = 0;
      for (let i = 1; i < C.length; i += 2) {
        let p = 1;
        for (let t = 0; t < i - 1; t++) p = gfMul(p, Xinv);
        den ^= gfMul(C[i], p);
      }
      if (!den) return null;
      const mag = gfMul(X, gfMul(num, gfInv(den)));
      out[n - 1 - pos] ^= mag;
    }
    for (let i = 0; i < ecLen; i++) if (polyEval(out, EXP[i]) !== 0) return null;
    return out;
  }

  // Alignment pattern centers for Versions 1..10
  const ALIGN = [
    [],
    [],
    [6, 18],
    [6, 22],
    [6, 26],
    [6, 30],
    [6, 34],
    [6, 22, 38],
    [6, 24, 42],
    [6, 26, 46],
    [6, 28, 50],
  ];

  // EC block tables for Versions 1..10: [ecPerBlock, g1Blocks, g1Data, g2Blocks, g2Data]
  // Keys: 'L'(1), 'M'(0), 'Q'(3), 'H'(2) — indexed by format ECC bits!
  const EC_TABLE = {
    1: [
      null,
      [7, 1, 19, 0, 0],
      [10, 1, 16, 0, 0],
      [13, 1, 13, 0, 0],
      [17, 1, 9, 0, 0],
    ],
    2: [
      null,
      [10, 1, 34, 0, 0],
      [16, 1, 28, 0, 0],
      [22, 1, 22, 0, 0],
      [28, 1, 16, 0, 0],
    ],
    3: [
      null,
      [15, 1, 55, 0, 0],
      [26, 1, 44, 0, 0],
      [18, 2, 17, 0, 0],
      [22, 2, 13, 0, 0],
    ],
    4: [
      null,
      [20, 1, 80, 0, 0],
      [18, 2, 32, 0, 0],
      [26, 2, 24, 0, 0],
      [16, 4, 9, 0, 0],
    ],
    5: [
      null,
      [26, 1, 108, 0, 0],
      [24, 2, 43, 0, 0],
      [18, 2, 15, 2, 16],
      [22, 2, 11, 2, 12],
    ],
    6: [
      null,
      [18, 2, 68, 0, 0],
      [16, 4, 27, 0, 0],
      [24, 4, 19, 0, 0],
      [28, 4, 15, 0, 0],
    ],
    7: [
      null,
      [20, 2, 78, 0, 0],
      [18, 4, 31, 0, 0],
      [18, 2, 14, 4, 15],
      [26, 4, 13, 1, 14],
    ],
    8: [
      null,
      [24, 2, 97, 0, 0],
      [22, 2, 38, 2, 39],
      [22, 4, 18, 2, 19],
      [26, 4, 14, 2, 15],
    ],
    9: [
      null,
      [30, 2, 116, 0, 0],
      [22, 3, 36, 2, 37],
      [20, 4, 16, 4, 17],
      [24, 4, 12, 4, 13],
    ],
    10: [
      null,
      [18, 2, 68, 2, 69],
      [26, 4, 43, 1, 44],
      [24, 6, 19, 2, 20],
      [28, 6, 15, 2, 16],
    ],
  };
  // Map format ECC indicator (bits 14..13) to EC_TABLE index: 01(L)->1, 00(M)->2, 11(Q)->3, 10(H)->4
  const ECC_IDX = [2, 1, 4, 3];

  const MASK_FN = [
    (r, c) => (r + c) % 2 === 0,
    (r) => r % 2 === 0,
    (r, c) => c % 3 === 0,
    (r, c) => (r + c) % 3 === 0,
    (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
    (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
    (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
    (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
  ];

  // Valid BCH(15,5) format strings XOR 0x5412
  function formatBits(eccBits, mask) {
    const data = (eccBits << 3) | mask;
    let d = data << 10;
    for (let i = 4; i >= 0; i--) if ((d >> (i + 10)) & 1) d ^= 0x537 << i;
    return ((data << 10) | d) ^ 0x5412;
  }
  const ALL_FORMATS = [];
  for (let e = 0; e < 4; e++)
    for (let m = 0; m < 8; m++)
      ALL_FORMATS.push({ eccBits: e, mask: m, bits: formatBits(e, m) });

  function versionBits(v) {
    let d = v << 12;
    for (let i = 5; i >= 0; i--) if ((d >> (i + 12)) & 1) d ^= 0x1f25 << i;
    return (v << 12) | d;
  }

  function makeFunctionMask(ver) {
    const n = 17 + 4 * ver;
    const isFunc = Array.from({ length: n }, () => new Uint8Array(n));
    const fixed = Array.from({ length: n }, () => new Uint8Array(n));
    const set = (r, c, v) => {
      if (r >= 0 && c >= 0 && r < n && c < n) {
        isFunc[r][c] = 1;
        fixed[r][c] = v ? 1 : 0;
      }
    };
    const finder = (r0, c0) => {
      for (let dr = -1; dr <= 7; dr++)
        for (let dc = -1; dc <= 7; dc++) {
          const inB = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
          const dark =
            inB &&
            (dr === 0 ||
              dr === 6 ||
              dc === 0 ||
              dc === 6 ||
              (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
          set(r0 + dr, c0 + dc, dark);
        }
    };
    finder(0, 0);
    finder(0, n - 7);
    finder(n - 7, 0);
    for (let i = 8; i < n - 8; i++) {
      set(6, i, i % 2 === 0);
      set(i, 6, i % 2 === 0);
    }
    const pts = ALIGN[ver];
    for (const r of pts)
      for (const c of pts) {
        if ((r < 9 && c < 9) || (r < 9 && c > n - 10) || (r > n - 10 && c < 9))
          continue;
        for (let dr = -2; dr <= 2; dr++)
          for (let dc = -2; dc <= 2; dc++)
            set(
              r + dr,
              c + dc,
              Math.max(Math.abs(dr), Math.abs(dc)) !== 1,
            );
      }
    // Format info areas
    for (let i = 0; i < 9; i++) {
      if (!isFunc[8][i]) set(8, i, 0);
      if (!isFunc[i][8]) set(i, 8, 0);
    }
    for (let i = 0; i < 8; i++) {
      set(8, n - 1 - i, 0);
      set(n - 1 - i, 8, 0);
    }
    set(n - 8, 8, 1); // Dark module
    if (ver >= 7) {
      const vb = versionBits(ver);
      for (let i = 0; i < 18; i++) {
        const bit = (vb >> i) & 1;
        const a = n - 11 + (i % 3);
        const b = Math.floor(i / 3);
        set(b, a, bit);
        set(a, b, bit);
      }
    }
    return { n, isFunc, fixed };
  }

  function encodeQrMatrix(text) {
    const raw = new TextEncoder().encode(String(text || ''));
    // Pick smallest version 1..10 at ECC L (eccBits=1, table index=1)
    let ver = 0;
    for (let v = 1; v <= 10; v++) {
      const [, b1, d1, b2, d2] = EC_TABLE[v][1];
      const capBytes = b1 * d1 + b2 * d2;
      const countBits = v <= 9 ? 8 : 16;
      const needBits = 4 + countBits + raw.length * 8;
      if (needBits <= capBytes * 8) {
        ver = v;
        break;
      }
    }
    if (!ver) throw Error('Текст слишком длинный для QR (V10)');
    const [ecLen, b1, d1, b2, d2] = EC_TABLE[ver][1];
    const totalData = b1 * d1 + b2 * d2;
    const countBits = ver <= 9 ? 8 : 16;
    const bits = [];
    const push = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
    };
    push(0b0100, 4); // Byte mode
    push(raw.length, countBits);
    for (const byte of raw) push(byte, 8);
    const maxBits = totalData * 8;
    for (let i = 0; i < 4 && bits.length < maxBits; i++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);
    const data = new Uint8Array(totalData);
    let pos = 0;
    for (let i = 0; i < bits.length; i += 8) {
      let b = 0;
      for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
      data[pos++] = b;
    }
    const pads = [0xec, 0x11];
    for (let p = 0; pos < totalData; p++) data[pos++] = pads[p & 1];

    // Split into blocks & compute RS EC
    const blocks = [];
    const ecs = [];
    let off = 0;
    for (let i = 0; i < b1; i++) {
      const blk = data.subarray(off, off + d1);
      blocks.push(blk);
      ecs.push(rsEncode(blk, ecLen));
      off += d1;
    }
    for (let i = 0; i < b2; i++) {
      const blk = data.subarray(off, off + d2);
      blocks.push(blk);
      ecs.push(rsEncode(blk, ecLen));
      off += d2;
    }
    // Interleave
    const stream = [];
    const maxD = Math.max(d1, d2);
    for (let i = 0; i < maxD; i++)
      for (const blk of blocks) if (i < blk.length) stream.push(blk[i]);
    for (let i = 0; i < ecLen; i++) for (const ec of ecs) stream.push(ec[i]);
    const cwBits = [];
    for (const byte of stream)
      for (let i = 7; i >= 0; i--) cwBits.push((byte >> i) & 1);

    const { n, isFunc, fixed } = makeFunctionMask(ver);
    const base = fixed.map((r) => r.slice());
    let bitIdx = 0;
    for (let right = n - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      const up = ((right + 1) & 2) === 0;
      for (let step = 0; step < n; step++) {
        const r = up ? n - 1 - step : step;
        for (let k = 0; k < 2; k++) {
          const c = right - k;
          if (!isFunc[r][c]) {
            base[r][c] = bitIdx < cwBits.length ? cwBits[bitIdx++] : 0;
          }
        }
      }
    }

    function applyFormat(mat, mask) {
      const fb = formatBits(1, mask); // ECC L = 01
      for (let i = 0; i <= 5; i++) mat[8][i] = (fb >> (14 - i)) & 1;
      mat[8][7] = (fb >> 8) & 1;
      mat[8][8] = (fb >> 7) & 1;
      mat[7][8] = (fb >> 6) & 1;
      for (let i = 9; i < 15; i++) mat[14 - i][8] = (fb >> (14 - i)) & 1;
      for (let i = 0; i < 8; i++) mat[8][n - 1 - i] = (fb >> i) & 1;
      for (let i = 0; i < 7; i++) mat[n - 7 + i][8] = (fb >> (8 + i)) & 1;
      mat[n - 8][8] = 1;
    }
    function penalty(mat) {
      let score = 0;
      for (let i = 0; i < n; i++) {
        let runR = 1,
          runC = 1;
        for (let j = 1; j < n; j++) {
          if (mat[i][j] === mat[i][j - 1]) runR++;
          else {
            if (runR >= 5) score += runR - 2;
            runR = 1;
          }
          if (mat[j][i] === mat[j - 1][i]) runC++;
          else {
            if (runC >= 5) score += runC - 2;
            runC = 1;
          }
        }
        if (runR >= 5) score += runR - 2;
        if (runC >= 5) score += runC - 2;
      }
      for (let r = 0; r < n - 1; r++)
        for (let c = 0; c < n - 1; c++) {
          const v = mat[r][c];
          if (
            v === mat[r][c + 1] &&
            v === mat[r + 1][c] &&
            v === mat[r + 1][c + 1]
          )
            score += 3;
        }
      return score;
    }

    let bestMat = null,
      bestScore = Infinity;
    for (let mask = 0; mask < 8; mask++) {
      const m = base.map((r) => r.slice());
      const fn = MASK_FN[mask];
      for (let r = 0; r < n; r++)
        for (let c = 0; c < n; c++) if (!isFunc[r][c] && fn(r, c)) m[r][c] ^= 1;
      applyFormat(m, mask);
      const s = penalty(m);
      if (s < bestScore) {
        bestScore = s;
        bestMat = m;
      }
    }
    return bestMat;
  }

  function qrSvg(text, quiet = 4) {
    const mat = encodeQrMatrix(text);
    const n = mat.length;
    const size = n + quiet * 2;
    let d = '';
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++)
        if (mat[r][c]) d += `M${c + quiet},${r + quiet}h1v1h-1z`;
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" role="img" aria-label="QR">` +
      `<rect width="${size}" height="${size}" fill="#fff"/>` +
      `<path d="${d}" fill="#0a0e18"/></svg>`
    );
  }

  function qrDataUrl(text) {
    return 'data:image/svg+xml;base64,' + btoa(qrSvg(text));
  }

  // ---- QR DECODER ----
  function solveLinear(A, b) {
    const n = b.length;
    const M = A.map((row, i) => [...row, b[i]]);
    for (let i = 0; i < n; i++) {
      let piv = i;
      for (let r = i + 1; r < n; r++)
        if (Math.abs(M[r][i]) > Math.abs(M[piv][i])) piv = r;
      if (Math.abs(M[piv][i]) < 1e-12) return null;
      [M[i], M[piv]] = [M[piv], M[i]];
      const div = M[i][i];
      for (let c = i; c <= n; c++) M[i][c] /= div;
      for (let r = 0; r < n; r++) {
        if (r === i) continue;
        const f = M[r][i];
        for (let c = i; c <= n; c++) M[r][c] -= f * M[i][c];
      }
    }
    return M.map((row) => row[n]);
  }

  function computeHomography(src, dst) {
    // src/dst: 4 points [x, y] -> returns H mapping (u, v) -> (x, y)
    const A = [];
    const b = [];
    for (let i = 0; i < 4; i++) {
      const [u, v] = src[i];
      const [x, y] = dst[i];
      A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]);
      b.push(x);
      A.push([0, 0, 0, u, v, 1, -u * y, -v * y]);
      b.push(y);
    }
    const h = solveLinear(A, b);
    if (!h) return null;
    return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
  }

  function applyH(H, u, v) {
    const w = H[6] * u + H[7] * v + H[8];
    return [(H[0] * u + H[1] * v + H[2]) / w, (H[3] * u + H[4] * v + H[5]) / w];
  }

  function toGray(rgba, w, h) {
    const gray = new Uint8Array(w * h);
    for (let i = 0, j = 0; i < gray.length; i++, j += 4)
      gray[i] = (rgba[j] * 77 + rgba[j + 1] * 150 + rgba[j + 2] * 29) >> 8;
    return gray;
  }

  function binarizeAdaptive(gray, w, h, invert = false) {
    // Integral image adaptive threshold (block radius ~ w/16)
    const stride = w + 1;
    const integ = new Uint32Array(stride * (h + 1));
    for (let y = 0; y < h; y++) {
      let rowSum = 0;
      const off = (y + 1) * stride;
      const prev = y * stride;
      const goff = y * w;
      for (let x = 0; x < w; x++) {
        rowSum += gray[goff + x];
        integ[off + x + 1] = integ[prev + x + 1] + rowSum;
      }
    }
    const rad = Math.max(8, Math.min(48, Math.round(Math.min(w, h) / 14)));
    const bin = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - rad);
      const y1 = Math.min(h, y + rad + 1);
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - rad);
        const x1 = Math.min(w, x + rad + 1);
        const sum =
          integ[y1 * stride + x1] -
          integ[y0 * stride + x1] -
          integ[y1 * stride + x0] +
          integ[y0 * stride + x0];
        const avg = sum / ((x1 - x0) * (y1 - y0));
        const dark = gray[y * w + x] < avg * 0.88;
        bin[y * w + x] = invert ? (dark ? 0 : 1) : dark ? 1 : 0;
      }
    }
    return bin;
  }

  function binarizeGlobal(gray, w, h, invert = false) {
    const hist = new Uint32Array(256);
    for (let i = 0; i < gray.length; i++) hist[gray[i]]++;
    // Otsu threshold
    const total = gray.length;
    let sum = 0;
    for (let i = 0; i < 256; i++) sum += i * hist[i];
    let sumB = 0,
      wB = 0,
      maxVar = -1,
      thr = 128;
    for (let t = 0; t < 256; t++) {
      wB += hist[t];
      if (!wB) continue;
      const wF = total - wB;
      if (!wF) break;
      sumB += t * hist[t];
      const mB = sumB / wB;
      const mF = (sum - sumB) / wF;
      const v = wB * wF * (mB - mF) * (mB - mF);
      if (v > maxVar) {
        maxVar = v;
        thr = t;
      }
    }
    const bin = new Uint8Array(w * h);
    for (let i = 0; i < total; i++) {
      const dark = gray[i] < thr;
      bin[i] = invert ? (dark ? 0 : 1) : dark ? 1 : 0;
    }
    return bin;
  }

  function isRatio11311(s) {
    const total = s[0] + s[1] + s[2] + s[3] + s[4];
    if (total < 7) return false;
    const mod = total / 7;
    const tol = mod * 0.6;
    return (
      Math.abs(mod - s[0]) < tol &&
      Math.abs(mod - s[1]) < tol &&
      Math.abs(3 * mod - s[2]) < 3 * tol &&
      Math.abs(mod - s[3]) < tol &&
      Math.abs(mod - s[4]) < tol
    );
  }

  function checkLineCenter(bin, w, h, cx, cy, dx, dy, estMod) {
    const maxRun = estMod * 12;
    let x = Math.round(cx),
      y = Math.round(cy);
    if (x < 0 || y < 0 || x >= w || y >= h || !bin[y * w + x]) return null;
    const count = (sx, sy, target) => {
      let n = 0;
      while (x >= 0 && y >= 0 && x < w && y < h && bin[y * w + x] === target && n < maxRun) {
        x += sx;
        y += sy;
        n++;
      }
      return n;
    };
    const c = [0, 0, 0, 0, 0];
    // Walk backwards from center
    const x0 = x,
      y0 = y;
    const b2 = count(-dx, -dy, 1);
    const b1 = count(-dx, -dy, 0);
    const b0 = count(-dx, -dy, 1);
    if (!b0 || !b1) return null;
    x = x0 + dx;
    y = y0 + dy;
    const f2 = count(dx, dy, 1);
    const f3 = count(dx, dy, 0);
    const f4 = count(dx, dy, 1);
    if (!f3 || !f4) return null;
    c[0] = b0;
    c[1] = b1;
    c[2] = b2 + f2;
    c[3] = f3;
    c[4] = f4;
    if (!isRatio11311(c)) return null;
    const total = c[0] + c[1] + c[2] + c[3] + c[4];
    const startX = x0 - dx * (b2 + b1 + b0) + dx;
    const startY = y0 - dy * (b2 + b1 + b0) + dy;
    const center = dx ? startX + (total - 1) / 2 - 0 : startY + (total - 1) / 2 - 0;
    return { center, mod: total / 7 };
  }

  function findPatterns(bin, w, h) {
    const centers = [];
    const step = Math.max(1, Math.min(3, Math.floor(Math.min(w, h) / 240)));
    for (let y = 0; y < h; y += step) {
      const s = [0, 0, 0, 0, 0];
      let state = 0;
      const off = y * w;
      for (let x = 0; x < w; x++) {
        const dark = bin[off + x];
        if (dark) {
          if (state & 1) state++;
          s[state]++;
        } else {
          if ((state & 1) === 0) {
            if (state === 4) {
              if (isRatio11311(s)) {
                const total = s[0] + s[1] + s[2] + s[3] + s[4];
                const estMod = total / 7;
                const cx = x - s[4] - s[3] - s[2] / 2;
                const vCheck = checkLineCenter(bin, w, h, cx, y, 0, 1, estMod);
                if (vCheck) {
                  const hCheck = checkLineCenter(bin, w, h, cx, vCheck.center, 1, 0, vCheck.mod);
                  if (hCheck) {
                    const fx = hCheck.center;
                    const fy = vCheck.center;
                    const fm = (estMod + vCheck.mod + hCheck.mod) / 3;
                    let merged = false;
                    for (const p of centers) {
                      if (
                        Math.hypot(p.x - fx, p.y - fy) < fm * 3 &&
                        Math.abs(p.mod - fm) < fm * 0.6
                      ) {
                        const k = p.count;
                        p.x = (p.x * k + fx) / (k + 1);
                        p.y = (p.y * k + fy) / (k + 1);
                        p.mod = (p.mod * k + fm) / (k + 1);
                        p.count++;
                        merged = true;
                        break;
                      }
                    }
                    if (!merged) centers.push({ x: fx, y: fy, mod: fm, count: 1 });
                  }
                }
              }
              s[0] = s[2];
              s[1] = s[3];
              s[2] = s[4];
              s[3] = 1;
              s[4] = 0;
              state = 3;
            } else {
              s[++state]++;
            }
          } else {
            s[state]++;
          }
        }
      }
    }
    return centers.sort((a, b) => b.count - a.count).slice(0, 12);
  }

  function orderFinders(a, b, c) {
    const ab = Math.hypot(a.x - b.x, a.y - b.y);
    const bc = Math.hypot(b.x - c.x, b.y - c.y);
    const ac = Math.hypot(a.x - c.x, a.y - c.y);
    let tl, p1, p2;
    if (bc >= ab && bc >= ac) {
      tl = a;
      p1 = b;
      p2 = c;
    } else if (ac >= ab && ac >= bc) {
      tl = b;
      p1 = a;
      p2 = c;
    } else {
      tl = c;
      p1 = a;
      p2 = b;
    }
    // Cross product of (p1 - tl) x (p2 - tl): if < 0, swap so p1 = TR, p2 = BL
    const cross = (p1.x - tl.x) * (p2.y - tl.y) - (p1.y - tl.y) * (p2.x - tl.x);
    if (cross < 0) return { tl, tr: p2, bl: p1 };
    return { tl, tr: p1, bl: p2 };
  }

  function findAlignment(bin, w, h, estX, estY, mod) {
    const rad = Math.max(4, Math.round(mod * 6));
    let best = null,
      bestDist = Infinity;
    for (let dy = -rad; dy <= rad; dy++) {
      const y = Math.round(estY + dy);
      if (y < 2 || y >= h - 2) continue;
      for (let dx = -rad; dx <= rad; dx++) {
        const x = Math.round(estX + dx);
        if (x < 2 || x >= w - 2) continue;
        if (!bin[y * w + x]) continue;
        const m = Math.max(1, Math.round(mod));
        // Alignment pattern: dark center, white ring at 1*m, dark ring at 2*m
        const wOk =
          !bin[y * w + Math.max(0, x - m)] &&
          !bin[y * w + Math.min(w - 1, x + m)] &&
          !bin[Math.max(0, y - m) * w + x] &&
          !bin[Math.min(h - 1, y + m) * w + x];
        if (!wOk) continue;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestDist) {
          // Refine centroid of central dark square
          let sx = 0,
            sy = 0,
            cnt = 0;
          const cr = Math.max(1, Math.round(mod * 0.7));
          for (let ry = -cr; ry <= cr; ry++)
            for (let rx = -cr; rx <= cr; rx++) {
              const yy = y + ry,
                xx = x + rx;
              if (yy >= 0 && xx >= 0 && yy < h && xx < w && bin[yy * w + xx]) {
                sx += xx;
                sy += yy;
                cnt++;
              }
            }
          if (cnt > 0) {
            bestDist = d2;
            best = [sx / cnt, sy / cnt];
          }
        }
      }
    }
    return best;
  }

  function popcount(x) {
    let c = 0;
    while (x) {
      x &= x - 1;
      c++;
    }
    return c;
  }

  function readCodewords(mat, ver) {
    const { n, isFunc } = makeFunctionMask(ver);
    // Read format copy 1 (around TL)
    let f1 = 0;
    for (let i = 0; i <= 5; i++) f1 = (f1 << 1) | mat[8][i];
    f1 = (f1 << 1) | mat[8][7];
    f1 = (f1 << 1) | mat[8][8];
    f1 = (f1 << 1) | mat[7][8];
    for (let i = 9; i < 15; i++) f1 = (f1 << 1) | mat[14 - i][8];
    // Read format copy 2 (TR + BL)
    let f2 = 0;
    for (let i = 0; i < 7; i++) f2 = (f2 << 1) | mat[n - 1 - i][8];
    for (let i = 7; i < 15; i++) f2 = (f2 << 1) | mat[8][n - 15 + i];

    let bestFmt = null,
      bestDist = 4;
    for (const fmt of ALL_FORMATS) {
      const d = Math.min(popcount(f1 ^ fmt.bits), popcount(f2 ^ fmt.bits));
      if (d < bestDist) {
        bestDist = d;
        bestFmt = fmt;
      }
    }
    if (!bestFmt) return null;
    const fn = MASK_FN[bestFmt.mask];
    const unmasked = Array.from({ length: n }, (_, r) =>
      Uint8Array.from({ length: n }, (_, c) =>
        isFunc[r][c] ? mat[r][c] : mat[r][c] ^ (fn(r, c) ? 1 : 0),
      ),
    );
    const bits = [];
    for (let right = n - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      const up = ((right + 1) & 2) === 0;
      for (let step = 0; step < n; step++) {
        const r = up ? n - 1 - step : step;
        for (let k = 0; k < 2; k++) {
          const c = right - k;
          if (!isFunc[r][c]) bits.push(unmasked[r][c]);
        }
      }
    }
    const totalBytes = Math.floor(bits.length / 8);
    const cw = new Uint8Array(totalBytes);
    for (let i = 0; i < totalBytes; i++) {
      let b = 0;
      for (let j = 0; j < 8; j++) b = (b << 1) | bits[i * 8 + j];
      cw[i] = b;
    }
    const spec = EC_TABLE[ver][ECC_IDX[bestFmt.eccBits]];
    const [ecLen, b1, d1, b2, d2] = spec;
    const totalBlocks = b1 + b2;
    const blocks = [];
    for (let i = 0; i < b1; i++) blocks.push(new Uint8Array(d1 + ecLen));
    for (let i = 0; i < b2; i++) blocks.push(new Uint8Array(d2 + ecLen));
    let ptr = 0;
    const maxD = Math.max(d1, d2);
    for (let i = 0; i < maxD; i++)
      for (let b = 0; b < totalBlocks; b++) {
        const dLen = b < b1 ? d1 : d2;
        if (i < dLen) blocks[b][i] = cw[ptr++];
      }
    for (let i = 0; i < ecLen; i++)
      for (let b = 0; b < totalBlocks; b++) {
        const dLen = b < b1 ? d1 : d2;
        blocks[b][dLen + i] = cw[ptr++];
      }
    const dataOut = [];
    for (let b = 0; b < totalBlocks; b++) {
      const fixed = rsDecode(blocks[b], ecLen);
      if (!fixed) return null;
      const dLen = b < b1 ? d1 : d2;
      for (let i = 0; i < dLen; i++) dataOut.push(fixed[i]);
    }
    return decodeDataBits(new Uint8Array(dataOut), ver);
  }

  function decodeDataBits(bytes, ver) {
    let pos = 0;
    const read = (n) => {
      if (pos + n > bytes.length * 8) return -1;
      let v = 0;
      for (let i = 0; i < n; i++) {
        const byte = bytes[pos >> 3];
        v = (v << 1) | ((byte >> (7 - (pos & 7))) & 1);
        pos++;
      }
      return v;
    };
    const ALPH = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
    const outBytes = [];
    while (pos + 4 <= bytes.length * 8) {
      const mode = read(4);
      if (mode === 0 || mode === -1) break;
      if (mode === 0b0111) {
        // ECI assignment
        const a = read(8);
        if (a & 0x80) read((a & 0x40) ? 16 : 8);
        continue;
      }
      if (mode === 0b0100) {
        // Byte mode
        const len = read(ver <= 9 ? 8 : 16);
        if (len < 0) return null;
        for (let i = 0; i < len; i++) {
          const b = read(8);
          if (b < 0) return null;
          outBytes.push(b);
        }
      } else if (mode === 0b0010) {
        // Alphanumeric mode
        let len = read(ver <= 9 ? 9 : 11);
        if (len < 0) return null;
        while (len >= 2) {
          const v = read(11);
          if (v < 0) return null;
          outBytes.push(ALPH.charCodeAt(Math.floor(v / 45)));
          outBytes.push(ALPH.charCodeAt(v % 45));
          len -= 2;
        }
        if (len === 1) {
          const v = read(6);
          if (v < 0) return null;
          outBytes.push(ALPH.charCodeAt(v));
        }
      } else if (mode === 0b0001) {
        // Numeric mode
        let len = read(ver <= 9 ? 10 : 12);
        if (len < 0) return null;
        while (len >= 3) {
          const v = read(10);
          if (v < 0) return null;
          const s = String(v).padStart(3, '0');
          for (const ch of s) outBytes.push(ch.charCodeAt(0));
          len -= 3;
        }
        if (len === 2) {
          const v = read(7);
          if (v < 0) return null;
          const s = String(v).padStart(2, '0');
          for (const ch of s) outBytes.push(ch.charCodeAt(0));
        } else if (len === 1) {
          const v = read(4);
          if (v < 0) return null;
          outBytes.push(48 + v);
        }
      } else {
        return null;
      }
    }
    if (!outBytes.length) return null;
    try {
      return new TextDecoder('utf-8', { fatal: false }).decode(
        new Uint8Array(outBytes),
      );
    } catch {
      return null;
    }
  }

  function tryDecodeFromBin(bin, w, h) {
    const pats = findPatterns(bin, w, h);
    if (pats.length < 3) return null;
    // Try triples starting with highest-confidence patterns
    const lim = Math.min(pats.length, 6);
    for (let i = 0; i < lim; i++)
      for (let j = i + 1; j < lim; j++)
        for (let k = j + 1; k < lim; k++) {
          const { tl, tr, bl } = orderFinders(pats[i], pats[j], pats[k]);
          const avgMod = (tl.mod + tr.mod + bl.mod) / 3;
          const dTop = Math.hypot(tr.x - tl.x, tr.y - tl.y);
          const dLeft = Math.hypot(bl.x - tl.x, bl.y - tl.y);
          if (Math.min(dTop, dLeft) < avgMod * 8) continue;
          const ratio = Math.max(dTop, dLeft) / Math.min(dTop, dLeft);
          if (ratio > 1.45) continue;
          const avgDim = (dTop + dLeft) / 2;
          const estVer = Math.max(
            1,
            Math.min(10, Math.round((avgDim / avgMod - 7) / 4)),
          );
          const versions = [estVer];
          if (estVer > 1) versions.push(estVer - 1);
          if (estVer < 10) versions.push(estVer + 1);
          for (const ver of versions) {
            const n = 17 + 4 * ver;
            const brGuess = [tr.x + bl.x - tl.x, tr.y + bl.y - tl.y];
            let srcPts, dstPts;
            if (ver >= 2) {
              const frac = (n - 10) / (n - 7);
              const alignGuess = [
                tl.x + (tr.x - tl.x + (bl.x - tl.x)) * frac,
                tl.y + (tr.y - tl.y + (bl.y - tl.y)) * frac,
              ];
              const alignPt = findAlignment(
                bin,
                w,
                h,
                alignGuess[0],
                alignGuess[1],
                avgMod,
              );
              if (alignPt) {
                srcPts = [
                  [3.5, 3.5],
                  [n - 3.5, 3.5],
                  [3.5, n - 3.5],
                  [n - 6.5, n - 6.5],
                ];
                dstPts = [
                  [tl.x, tl.y],
                  [tr.x, tr.y],
                  [bl.x, bl.y],
                  alignPt,
                ];
              } else {
                srcPts = [
                  [3.5, 3.5],
                  [n - 3.5, 3.5],
                  [3.5, n - 3.5],
                  [n - 3.5, n - 3.5],
                ];
                dstPts = [
                  [tl.x, tl.y],
                  [tr.x, tr.y],
                  [bl.x, bl.y],
                  brGuess,
                ];
              }
            } else {
              srcPts = [
                [3.5, 3.5],
                [n - 3.5, 3.5],
                [3.5, n - 3.5],
                [n - 3.5, n - 3.5],
              ];
              dstPts = [
                [tl.x, tl.y],
                [tr.x, tr.y],
                [bl.x, bl.y],
                brGuess,
              ];
            }
            const H = computeHomography(srcPts, dstPts);
            if (!H) continue;
            const mat = Array.from({ length: n }, () => new Uint8Array(n));
            for (let r = 0; r < n; r++)
              for (let c = 0; c < n; c++) {
                const [px, py] = applyH(H, c + 0.5, r + 0.5);
                const ix = Math.round(px);
                const iy = Math.round(py);
                if (ix >= 0 && iy >= 0 && ix < w && iy < h)
                  mat[r][c] = bin[iy * w + ix];
              }
            const res = readCodewords(mat, ver);
            if (res) return res;
          }
        }
    return null;
  }

  function decodeQrImageData(rgba, width, height) {
    if (!rgba || width < 21 || height < 21) return null;
    const gray = toGray(rgba, width, height);
    return (
      tryDecodeFromBin(binarizeGlobal(gray, width, height, false), width, height) ||
      tryDecodeFromBin(binarizeAdaptive(gray, width, height, false), width, height) ||
      tryDecodeFromBin(binarizeGlobal(gray, width, height, true), width, height) ||
      tryDecodeFromBin(binarizeAdaptive(gray, width, height, true), width, height)
    );
  }

  async function scanQrFromSource(source, canvas) {
    // 1. Prefer native BarcodeDetector when available on Android/Chromium
    if (typeof global.BarcodeDetector === 'function') {
      try {
        const detector = new global.BarcodeDetector({ formats: ['qr_code'] });
        const found = await detector.detect(source);
        if (found && found.length && found[0].rawValue) return found[0].rawValue;
      } catch {}
    }
    // 2. Fallback to pure-JS decoder on offscreen canvas
    const c = canvas || document.createElement('canvas');
    const sw = source.videoWidth || source.naturalWidth || source.width || 0;
    const sh = source.videoHeight || source.naturalHeight || source.height || 0;
    if (!sw || !sh) return null;
    const maxDim = 640;
    const scale = Math.min(1, maxDim / Math.max(sw, sh));
    const dw = Math.max(21, Math.round(sw * scale));
    const dh = Math.max(21, Math.round(sh * scale));
    c.width = dw;
    c.height = dh;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(source, 0, 0, dw, dh);
    const img = ctx.getImageData(0, 0, dw, dh);
    return decodeQrImageData(img.data, dw, dh);
  }

  global.qrSvg = qrSvg;
  global.qrDataUrl = qrDataUrl;
  global.decodeQrImageData = decodeQrImageData;
  global.scanQrFromSource = scanQrFromSource;
})(window);
