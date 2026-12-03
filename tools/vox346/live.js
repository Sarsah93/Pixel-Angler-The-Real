// 347(2) 시안 — 살아 있는 것을 2D 손그림으로(나무 · 침엽수 · 덤불 · 풀포기 · 꽃 · 연못 · 깃발 · 빨래) + 바람 · 비켜남 · 날림
// 시안판(docs/artifacts/vox346/index.html)에 그대로 끼워 넣는다(inject_live.py). 좌표는 화면 1px · 발 높이(y)로 줄 세움.
// 원칙: 움직임은 언제나 정수 칸(1px 단위) — 반 칸 보간 없음. 빛은 왼쪽 위 · 4단 명암 · 그 색의 짙은 테두리(복셀 소품과 같은 말).
window.LIVE = (() => {
  const D = /*LIVE1*/null;
  const W = 640, HH = 360;
  const hs = (x, y, z = 0) => { let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const cv = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
  const abgr = (c) => (0xff000000 | ((c & 255) << 16) | (c & 0xff00) | ((c >> 16) & 255)) >>> 0;
  const css = (c) => '#' + c.toString(16).padStart(6, '0');

  // ── 잎 덩어리(나무 · 덤불) — 들쭉날쭉한 둘레 · 3 × 3 잎 송이 무늬 · 왼쪽 위 빛 ──
  function clump(r, seed, P) {
    const S = Math.ceil(r * 2 + 6), c = S / 2, out = cv(S, S), g = out.getContext('2d'), im = g.createImageData(S, S), u = new Uint32Array(im.data.buffer), m = new Uint8Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = x + 0.5 - c, dy = y + 0.5 - c, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
      const edge = r * (1 + 0.1 * Math.sin(a * 5 + seed) + 0.06 * Math.sin(a * 9 + seed * 1.7)) - (hs(x, y, seed) < 0.3 ? 1 : 0);
      if (d > edge) continue;
      m[y * S + x] = 1;
      const s = (dx * 0.6 + dy * 0.8) / r, leaf = hs(Math.floor((x + seed * 3) / 3), Math.floor((y + seed) / 3), 7) - 0.5;
      const v = -s + leaf * 0.6 + (hs(x, y, 9) - 0.5) * 0.15;
      let col = v > 0.78 ? P.tip : v > 0.25 ? P.lt : v > -0.35 ? P.base : v > -0.82 ? P.dk : P.dd;
      if (col === P.base && (y + seed) % 3 === 2 && hs(x >> 1, y, 13) < 0.3) col = P.dk;      // 송이 아래 그늘
      if (col === P.lt && (y + seed) % 3 === 0 && hs(x, y >> 1, 14) < 0.25) col = P.tip;      // 송이 위 빛
      u[y * S + x] = abgr(col);
    }
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      if (m[y * S + x]) continue;
      if ((x > 0 && m[y * S + x - 1]) || (x < S - 1 && m[y * S + x + 1]) || (y > 0 && m[(y - 1) * S + x]) || (y < S - 1 && m[(y + 1) * S + x])) u[y * S + x] = abgr(P.out);
    }
    g.putImageData(im, 0, 0);
    return { cv: out, c };
  }
  // 줄기 — 아래로 넓어지는 뿌리 · 왼쪽 빛 · 세로 나무결
  function trunk(w, h, P) {
    const S = w + 8, out = cv(S, h + 2), g = out.getContext('2d'), im = g.createImageData(S, h + 2), u = new Uint32Array(im.data.buffer), m = new Uint8Array(S * (h + 2)), cx = S / 2;
    for (let y = 0; y < h; y++) {
      const fl = y > h - 4 ? (y - (h - 4)) * 1.2 : 0, hw = w / 2 + fl - (y < h * 0.3 ? 0.6 : 0);
      for (let x = 0; x < S; x++) {
        const dx = x + 0.5 - cx; if (Math.abs(dx) > hw) continue;
        m[y * S + x] = 1;
        const s = dx / hw; let col = s < -0.45 ? P.lt : s > 0.4 ? P.dk : P.base;
        if (col === P.base && hs(x, y >> 2, 3) < 0.22) col = P.dk;
        u[y * S + x] = abgr(col);
      }
    }
    for (let y = 0; y < h + 2; y++) for (let x = 0; x < S; x++) {
      if (m[y * S + x]) continue;
      if ((x > 0 && m[y * S + x - 1]) || (x < S - 1 && m[y * S + x + 1]) || (y > 0 && m[(y - 1) * S + x]) || (y < h + 1 && m[(y + 1) * S + x])) u[y * S + x] = abgr(P.out);
    }
    g.putImageData(im, 0, 0);
    return { cv: out, ox: Math.floor(cx), oy: h };
  }
  // 침엽수 한 층 — 아래로 처진 가지 끝 · 왼쪽 빛 · 바늘잎 빛점
  function tier(hw0, th, seed, P) {
    const S = Math.ceil(hw0 * 2 + 6), out = cv(S, th + 3), g = out.getContext('2d'), im = g.createImageData(S, th + 3), u = new Uint32Array(im.data.buffer), m = new Uint8Array(S * (th + 3)), cx = S / 2;
    for (let y = 0; y < th + 1; y++) {
      const p = y / th, hw = 1 + (hw0 - 1) * Math.pow(p, 0.85);
      for (let x = 0; x < S; x++) {
        const dx = x + 0.5 - cx, ax = Math.abs(dx); if (ax > hw) continue;
        // 아랫단 — 가지 끝이 처져 톱니처럼(가운데가 짧고 끝이 길게)
        const tooth = Math.floor((x + seed) / 3) % 2 === 0 ? 0 : 1, drop = Math.round((ax / hw0) * 2);
        if (y > th - 2 + drop - tooth) continue;
        if (y === th && ax < hw0 * 0.5) continue;
        m[y * S + x] = 1;
        const s = dx / hw; let col = s < -0.4 ? P.lt : s > 0.45 ? P.dk : P.base;
        if (y >= th - 2 + drop - tooth - 1 && col !== P.lt) col = P.dk;                      // 층 아래 그늘
        if (col === P.base && hs(x, y, seed) < 0.12) col = P.lt;
        if (col === P.lt && hs(x, y, seed + 1) < 0.15) col = P.tip;
        u[y * S + x] = abgr(col);
      }
    }
    for (let y = 0; y < th + 3; y++) for (let x = 0; x < S; x++) {
      if (m[y * S + x]) continue;
      if ((x > 0 && m[y * S + x - 1]) || (x < S - 1 && m[y * S + x + 1]) || (y > 0 && m[(y - 1) * S + x]) || (y < th + 2 && m[(y + 1) * S + x])) u[y * S + x] = abgr(P.out);
    }
    g.putImageData(im, 0, 0);
    return { cv: out, c: Math.floor(cx) };
  }

  const LEAF = { out: 0x26462a, dd: 0x2f5a2c, dk: 0x3a6b33, base: 0x4f9a3c, lt: 0x6cb24a, tip: 0x9ad06a };
  const LEAF2 = { out: 0x2a4527, dd: 0x33582c, dk: 0x416f33, base: 0x5b9a3a, lt: 0x7bb44c, tip: 0xa6d270 };
  const BUSH = { out: 0x243f25, dd: 0x2c5130, dk: 0x356238, base: 0x467f43, lt: 0x5f9a50, tip: 0x86bb68 };
  const BARK = { out: 0x3a2616, dk: 0x58391f, base: 0x6b4a30, lt: 0x8a6442 };
  const PINE = { out: 0x1f3d2c, dk: 0x2f6e42, base: 0x3f8a52, lt: 0x56a463, tip: 0x7cc07a };

  // 둥근 나무 — 송이 자리(줄기 밑동 기준) · 뒤에서 앞 차례 · w = 흔들림 몫(위일수록 크다)
  const ROUND = [[0, -64, 20], [-9, -78, 14], [10, -76, 13], [-18, -54, 16], [18, -56, 16], [0, -48, 19], [-25, -42, 10], [24, -44, 10], [-6, -38, 11]];
  function makeTree(x, y, r, pal) {
    const k = r / 20, cl = ROUND.map(([dx, dy, rr], i) => ({ dx: Math.round(dx * k), dy: Math.round(dy * k), w: Math.min(1, (-dy * k) / (90 * k)), ph: i * 1.3, s: clump(rr * k, i * 7 + x, pal) }));
    const tk = trunk(Math.round(5 * k), Math.round(48 * k), BARK);
    let x0 = 1e9, y0 = 1e9, x1 = -1e9; for (const c of cl) { x0 = Math.min(x0, x + c.dx - c.s.c); x1 = Math.max(x1, x + c.dx + c.s.c); y0 = Math.min(y0, y + c.dy - c.s.c); }
    return { kind: 'tree', x, y, cl, tk, occ: [x0, y0, x1, y - Math.round(30 * k)], canopy: { x0: x0 + 6, x1: x1 - 6, y0: y0 + 6, y1: y - Math.round(36 * k) } };
  }
  function makePine(x, y) {
    const n = 6, tiers = [];
    for (let i = 0; i < n; i++) { const t = i / n, hw = Math.round(15 * (1 - t) + 3), th = Math.round(19 - i * 1.2); tiers.push({ s: tier(hw, th, i * 5, PINE), top: -12 - Math.round(i * 14) - th, w: (i + 1) / n, ph: i * 0.9 }); }
    const tk = trunk(4, 16, BARK);
    return { kind: 'pine', x, y, tiers, tk, occ: [x - 18, y - 12 - 14 * 5 - 14, x + 18, y - 10], canopy: { x0: x - 10, x1: x + 10, y0: y - 80, y1: y - 30 } };
  }
  function makeBush(x, y) {
    const cl = [[-1, -11, 7], [-9, -8, 7], [8, -9, 7], [-7, -3, 7], [6, -3, 7], [0, -2, 6]].map(([dx, dy, rr], i) => ({ dx, dy, w: 0.4, ph: i, s: clump(rr, 40 + i * 3 + x, BUSH) }));
    return { kind: 'bush', x, y, cl, occ: [x - 16, y - 20, x + 16, y - 2] };
  }

  // ── 자리(지금 화면과 같은 곳) ──
  const TREES = [makeTree(193, 196, 26, LEAF), makeTree(320, 66, 18, LEAF2), makePine(258, 262)];
  const BUSHES = [makeBush(306, 178), makeBush(106, 240)];
  const POND = D.pond;
  const FLOWERS = D.flowers.concat([[140, 297, 0xf6b2c8], [206, 301, 0xffffff], [232, 331, 0xf6b2c8], [96, 281, 0xffffff], [272, 303, 0xe8574a], [226, 296, 0xf2c34a]]);
  const POLE = { x: 298, y: 300, h: 62 };
  const LINE = { x0: 398, x1: 478, y: 100, h: 30 };
  const CLOTHES = [
    { x: 410, w: 13, col: 0xe6edf2, map: ['..XXX...XXX..', '.XXXXXXXXXXX.', 'XXXXXXXXXXXXX', 'XXX.XXXXX.XXX', 'XX..XXXXX..XX', '....XXXXX....', '....XXXXX....', '....XXXXX....', '....XXXXX....', '....XXXXX....'] },
    { x: 428, w: 9, col: 0xe39a52, stripe: 0xf4efe2, map: ['XXXXXXXXX', 'XXXXXXXXX', 'XXXXXXXXX', 'XXXXXXXXX', 'XXXXXXXXX', 'XXXXXXXXX', 'XXXXXXXXX', 'XXXXXXXXX', 'XXXXXXXXX', 'SSSSSSSSS', 'XXXXXXXXX', 'XXXXXXXXX'] },
    { x: 443, w: 11, col: 0x4e6c9c, map: ['XXXXXXXXXXX', 'XXXXXXXXXXX', 'XXXXXXXXXXX', 'XXXX...XXXX', 'XXXX...XXXX', 'XXXX...XXXX', 'XXXX...XXXX', 'XXXX...XXXX', 'XXXX...XXXX', 'XXXX...XXXX', 'XXXX...XXXX', 'XXX.....XXX'] },
    { x: 461, w: 4, col: 0xd65c5c, map: ['XXXX', 'XXXX', 'XXXX', 'XXXX', 'XXXXX', 'XXXXX'] },
  ];
  const lily = [[164, 318, 0], [196, 326, 1], [150, 326, 0]];

  // ── 347(3) 식물 시안 다섯 — 자리 · 흔들림은 같고 그리는 방식만 다르다 ──
  // A 지금(송이마다 테두리 · 잎 송이 무늬) · B 뭉게 덩어리 · C 잎사귀 결 · D 디더 그라데이션 · E 평면 두 색
  // B ~ E는 송이를 합친 한 실루엣에 바깥 테두리만 긋고, 송이 사이는 앞 송이 위의 그늘(골)로 가른다.
  const LT = (() => { const l = [-0.55, -0.62, 0.56], n = Math.hypot(...l); return l.map((v) => v / n); })();
  const BAYER = [[0, 2], [3, 1]];
  const P5 = (out, dd, dk, base, lt, tip, extra = {}) => ({ out, dd, dk, base, lt, tip, ...extra });
  const STY = {
    b: { edge: 'scallop', shade: 'bands', rim: true, outline: 'dark', grass: 'clump',
      leaf: P5(0x24432b, 0x2e5e34, 0x3f7d3a, 0x5a9e3e, 0x84c04f, 0xb6dc78), bush: P5(0x203b26, 0x2a5030, 0x376a3a, 0x4c8a45, 0x6eaa58, 0x9cc874), pine: P5(0x1e3b2b, 0x285a3a, 0x336f47, 0x45895a, 0x63a56f, 0x8cc58a),
      lobes: [[0, -64, 21], [-9, -81, 14], [11, -79, 13], [-19, -52, 16], [19, -54, 15], [0, -45, 18]], bushLobes: [[-1, -11, 8], [-9, -6, 7], [8, -7, 7], [0, -3, 8]], tiers: 5 },
    c: { edge: 'leafy', shade: 'leaves', rim: false, outline: 'dark', grass: 'curl',
      leaf: P5(0x203d26, 0x2b5530, 0x3a7136, 0x4f9140, 0x72b150, 0xa3d06d), bush: P5(0x1f3a26, 0x284f2e, 0x34653a, 0x478146, 0x66a156, 0x92c46f, { flower: 0xf3d6e4 }), pine: P5(0x1c3828, 0x255336, 0x306a44, 0x418456, 0x5ca06a, 0x86c286),
      lobes: [[0, -64, 20], [-9, -78, 14], [10, -76, 13], [-18, -54, 16], [18, -56, 16], [0, -48, 19], [-25, -42, 10], [24, -44, 10]], bushLobes: [[-1, -11, 7], [-9, -8, 7], [8, -9, 7], [-7, -3, 7], [6, -3, 7]], tiers: 6 },
    d: { edge: 'ragged', shade: 'dither', rim: false, outline: 'soft', grass: 'stroke',
      leaf: P5(0x2b4a33, 0x355c3a, 0x467a43, 0x5f9a4c, 0x82b85e, 0xaad27c), bush: P5(0x283f2e, 0x314f35, 0x3f673f, 0x548451, 0x73a263, 0x98c07c), pine: P5(0x243f31, 0x2f5a3e, 0x3c704b, 0x4f8a5c, 0x6ca573, 0x93c28f),
      lobes: [[0, -63, 24], [-15, -47, 15], [15, -49, 15], [-2, -78, 15], [1, -44, 15]], bushLobes: [[0, -9, 10], [-8, -4, 7], [8, -4, 7]], tiers: 6 },
    e: { edge: 'smooth', shade: 'flat', rim: false, outline: 'self', grass: 'v',
      leaf: P5(0x355f35, 0x3a6a38, 0x40783c, 0x5fa24a, 0x8cc764, 0xb4dc84), bush: P5(0x30562f, 0x356036, 0x3b6c3a, 0x548f45, 0x7bb55c, 0xa3d07c), pine: P5(0x2c5236, 0x30603e, 0x356b44, 0x4b8b58, 0x6faa72, 0x98c896),
      lobes: [[0, -66, 22], [-15, -58, 17], [15, -60, 16], [0, -48, 19]], bushLobes: [[0, -9, 9], [-8, -5, 7], [8, -5, 7]], tiers: 4 },
  };
  function partIn(pt, X, Y, st) {
    const dx = X + 0.5 - pt.x, dy = Y + 0.5 - pt.y;
    if (pt.kind === 'lobe') {
      const d = Math.hypot(dx, dy); if (d > pt.r + 2) return false;
      const a = Math.atan2(dy, dx); let R = pt.r;
      if (st.edge === 'scallop') { const nb = Math.max(5, Math.round(pt.r * 0.8)); R = pt.r - 0.9 + 1.9 * Math.abs(Math.sin((a * nb) / 2 + pt.seed)); }
      else if (st.edge === 'leafy') { const nb = Math.round(pt.r * 2.2), bk = Math.floor(((a + Math.PI) / (2 * Math.PI)) * nb); R = pt.r - 0.6 + (hs(bk, pt.seed, 3) < 0.5 ? 1.6 : 0); }
      else if (st.edge === 'ragged') R = pt.r * (1 + 0.08 * Math.sin(a * 5 + pt.seed) + 0.05 * Math.sin(a * 9 + pt.seed * 1.7)) - (hs(X, Y, pt.seed) < 0.3 ? 1 : 0);
      return d <= R;
    }
    const p = dy / pt.th; if (p < 0 || p > 1.25) return false;
    const hw = 1 + (pt.hw - 1) * Math.pow(Math.min(1, p), 0.85), ax = Math.abs(dx); if (ax > hw) return false;
    if (st.edge === 'scallop') return dy <= pt.th - 1 + Math.round(1.6 * Math.cos((dx / pt.hw) * Math.PI * 2.5)) - (ax / pt.hw > 0.85 ? 1 : 0);
    if (st.edge === 'leafy') return dy <= pt.th - 2 + Math.round((ax / pt.hw) * 2) - (Math.floor((X + pt.seed) / 2) % 2) && !(hs(Y, X >> 1, pt.seed) < 0.25 && ax > hw - 1);
    if (st.edge === 'ragged') return dy <= pt.th - 2 + Math.round((ax / pt.hw) * 2) - (Math.floor((X + pt.seed) / 3) % 2) - (hs(X, Y, pt.seed) < 0.2 && ax > hw - 1.5 ? 1 : 0);
    return p <= 1;
  }
  function partVal(pt, X, Y) {
    const dx = X + 0.5 - pt.x, dy = Y + 0.5 - pt.y;
    if (pt.kind === 'lobe') { const nx = dx / pt.r, ny = dy / pt.r, nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny)); return nx * LT[0] + ny * LT[1] + nz * LT[2] - 0.2; }
    const p = dy / pt.th; return -0.85 * (dx / pt.hw) + 0.45 * (0.55 - p) - (p > 0.82 ? 0.45 : 0);
  }
  // 합친 실루엣 그리기 — parts는 뒤에서 앞 차례, 좌표는 그림 판 안 좌표
  function renderParts(parts, st, pal, w, h) {
    const own = new Int16Array(w * h).fill(-1), out = cv(w, h), g = out.getContext('2d'), im = g.createImageData(w, h), u = new Uint32Array(im.data.buffer);
    for (let Y = 0; Y < h; Y++) for (let X = 0; X < w; X++) for (let i = parts.length - 1; i >= 0; i--) if (partIn(parts[i], X, Y, st)) { own[Y * w + X] = i; break; }
    const T = [pal.dd, pal.dk, pal.base, pal.lt, pal.tip], at = (X, Y) => X >= 0 && Y >= 0 && X < w && Y < h && own[Y * w + X] >= 0;
    for (let Y = 0; Y < h; Y++) for (let X = 0; X < w; X++) {
      const i = own[Y * w + X]; if (i < 0) continue;
      const pt = parts[i]; let v = partVal(pt, X, Y);
      for (let j = i + 1; j < parts.length; j++) if (partIn(parts[j], X, Y + 2, st) || partIn(parts[j], X + 1, Y + 1, st)) { v -= 0.6; break; }   // 앞 송이 위의 골 그늘
      let k;
      if (st.shade === 'bands') k = v > 0.45 ? 3 : v > 0.0 ? 2 : v > -0.45 ? 1 : 0;
      else if (st.shade === 'dither') { const f = Math.max(0, Math.min(3.99, ((v + 1) / 2) * 3.6 + 0.2)), b = Math.floor(f); k = b + ((f - b) > (BAYER[Y & 1][X & 1] + 0.5) / 4 ? 1 : 0); k = Math.min(4, k); }
      else if (st.shade === 'flat') { k = v > -0.1 ? 3 : 1; if (k === 3 && v > 0.5 && hs(X, Y, 5) < 0.07) k = 4; }
      else {                                                                                        // 잎사귀 결 — 4 × 3 칸마다 잎 한 장
        k = v > 0.45 ? 3 : v > 0.0 ? 2 : v > -0.45 ? 1 : 0;
        const row = Math.floor(Y / 3), lx = (X + (row % 2) * 2 + pt.seed) % 4, ly = Y % 3, cell = hs(Math.floor((X + (row % 2) * 2 + pt.seed) / 4), row, 17);
        const inLeaf = ((lx - 1.5) / 1.9) ** 2 + ((ly - 0.9) / 1.25) ** 2 <= 1;
        if (!inLeaf) k = Math.max(0, k - 1); else { if (cell < 0.18) k = Math.max(0, k - 1); else if (cell > 0.86) k = Math.min(4, k + 1); if (lx <= 1 && ly === 0 && k >= 2) k = Math.min(4, k + 1); }
        if (pal.flower && hs(X, Y, 23) < 0.02 && k >= 2) { u[Y * w + X] = abgr(pal.flower); continue; }
      }
      if (st.rim && v > -0.25 && (!at(X - 1, Y) || !at(X, Y - 1))) k = Math.min(4, k + 1);
      if (st.outline === 'self' && (!at(X + 1, Y) || !at(X, Y + 1))) k = 0;
      u[Y * w + X] = abgr(T[k]);
    }
    if (st.outline !== 'self') { const oc = st.outline === 'soft' ? pal.dd : pal.out; for (let Y = 0; Y < h; Y++) for (let X = 0; X < w; X++) if (own[Y * w + X] < 0 && (at(X - 1, Y) || at(X + 1, Y) || at(X, Y - 1) || at(X, Y + 1))) u[Y * w + X] = abgr(oc); }
    g.putImageData(im, 0, 0);
    return out;
  }
  // 흔들림 상태(송이별 칸 수)마다 한 번 굽고 기억해 둔다
  function floraObj(sk, kind, x, y, r = 20) {
    const st = STY[sk], k = r / 20, pal = kind === 'bush' ? st.bush : kind === 'pine' ? st.pine : st.leaf;
    let parts;
    if (kind === 'pine') { const n = st.tiers; parts = []; for (let i = 0; i < n; i++) { const t = i / n, hw = Math.round(16 * (1 - t) + 3), th = Math.round((n === 4 ? 26 : n === 5 ? 21 : 19) - i * 1.2), top = -12 - Math.round(i * (82 / n)) - th; parts.push({ kind: 'tier', bx: 0, by: top, hw, th, seed: i * 5, w: (i + 1) / n * 0.8, ph: i * 0.9 }); } }
    else parts = (kind === 'bush' ? st.bushLobes : st.lobes).map(([dx, dy, rr], i) => ({ kind: 'lobe', bx: Math.round(dx * k), by: Math.round(dy * k), r: rr * k, seed: i * 7 + x, w: kind === 'bush' ? 0.4 : Math.min(1, -dy / 90), ph: i * 1.3 }));
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const p of parts) { const ex = p.kind === 'lobe' ? p.r + 2 : p.hw + 1, eyt = p.kind === 'lobe' ? p.r + 2 : 0, eyb = p.kind === 'lobe' ? p.r + 2 : p.th + 3; x0 = Math.min(x0, p.bx - ex); x1 = Math.max(x1, p.bx + ex); y0 = Math.min(y0, p.by - eyt); y1 = Math.max(y1, p.by + eyb); }
    const M = 8; x0 = Math.floor(x0) - M; x1 = Math.ceil(x1) + M; y0 = Math.floor(y0) - 2; y1 = Math.ceil(y1) + 2;
    const tk = kind === 'bush' ? null : kind === 'pine' ? trunk(4, 16, BARK) : trunk(Math.round(5 * k), Math.round(48 * k), BARK);
    return { sk, kind, x, y, parts, st, pal, x0, y0, w: x1 - x0, h: y1 - y0, tk, cache: new Map() };
  }
  function floraCanvas(o, offs, sel) {
    const key = offs.join(',') + (sel ? '|' + sel : '');
    let c = o.cache.get(key);
    if (!c) {
      const ps = []; o.parts.forEach((p, i) => { if (sel && ((p.by <= -8) !== (sel === 'back'))) return; ps.push({ ...p, x: p.bx + offs[i] - o.x0, y: p.by - o.y0 }); });
      c = renderParts(ps, o.st, o.pal, o.w, o.h);
      if (o.cache.size > 160) o.cache.clear(); o.cache.set(key, c);
    }
    return c;
  }
  function drawFlora(g, o, t, wind, actors, sel) {
    if (o.tk && !sel) g.drawImage(o.tk.cv, o.x - o.tk.ox, o.y - o.tk.oy + 1);
    const offs = o.parts.map((p) => {
      let dx = sway(o.x + p.bx, t, wind, p.w, p.ph);
      if (o.kind === 'bush') for (const a of actors) { const ax = o.x - a.x, ay = o.y - a.y; if (Math.abs(ay) < 10 && Math.abs(ax) < 24) { const side = Math.sign(o.x + p.bx - a.x) || (a.x < o.x ? 1 : -1); dx += side * Math.max(0, Math.round(5 - Math.abs(ax) / 5)); } }
      return dx;
    });
    g.drawImage(floraCanvas(o, offs, sel), o.x + o.x0, o.y + o.y0);
  }
  // 풀포기 — 방식마다 다른 모양(l = 눕는 칸 · 9 = 밟힘)
  function tuftStyle(sk, tx, ty, l, P) {
    const st = sk === 'a' ? null : STY[sk];
    if (!st) { P(tx - 1, ty, 0x487d34); P(tx, ty, 0x487d34); P(tx + 1, ty, 0x487d34); if (l === 9) { P(tx - 2, ty, 0x5a9640); P(tx + 2, ty, 0x88c45e); return; } const h = Math.round(l / 2); P(tx - 1 + h, ty - 1, 0x88c45e); P(tx + 1 + h, ty - 1, 0x88c45e); P(tx + l, ty - 2, 0xa2d474); return; }
    if (st.grass === 'clump') {                                    // 무더기 — 반만 · 다섯 잎 · 가운데 높게
      if (hs(tx, ty, 21) > 0.5) return;
      for (let o = -2; o <= 2; o++) P(tx + o, ty, Math.abs(o) === 2 ? 0x5a9640 : 0x487d34);
      if (l === 9) return;
      [2, 3, 4, 3, 2].forEach((hh, i) => { const o = i - 2; for (let kk = 1; kk <= hh; kk++) P(tx + o + Math.round((l * kk) / 4), ty - kk, kk === hh ? (o === 0 ? 0xb6dc78 : 0x9ccf66) : kk === 1 ? 0x5a9640 : 0x74b04c); });
    } else if (st.grass === 'curl') {                              // 휜 잎 — 세 잎이 바깥으로 휜다
      P(tx, ty, 0x3e7f31); P(tx - 1, ty, 0x487d34); P(tx + 1, ty, 0x487d34);
      if (l === 9) return;
      const s = (kk) => Math.round((l * kk) / 3);
      P(tx - 1 + s(1), ty - 1, 0x5f9a44); P(tx - 2 + s(2), ty - 2, 0x8cc45c);
      P(tx + s(1), ty - 1, 0x5f9a44); P(tx + s(2), ty - 2, 0x7cb854); P(tx + s(3), ty - 3, 0xa8d470);
      P(tx + 1 + s(1), ty - 1, 0x5f9a44); P(tx + 2 + s(2), ty - 2, 0x8cc45c);
    } else if (st.grass === 'stroke') {                            // 결 — 짧은 빗금 두 칸(셋 중 하나는 세 칸)
      if (l === 9) { P(tx, ty, 0x5a9640); return; }
      P(tx, ty, 0x5a9640); P(tx + (l > 0 ? 1 : l < 0 ? -1 : 0) + (hs(tx, ty, 2) < 0.5 ? 1 : 0), ty - 1, 0x88c45e);
      if (hs(tx, ty, 4) < 0.33) P(tx + l + 1, ty - 2, 0xa2d474);
    } else {                                                       // 평면 — 셋 중 하나 · 한 색 V
      if (hs(tx, ty, 8) > 0.4) return;
      P(tx, ty, 0x4a8a3c);
      if (l === 9) return;
      const h = Math.max(-1, Math.min(1, l));
      P(tx - 1 + h, ty - 1, 0x4a8a3c); P(tx + 1 + h, ty - 1, 0x4a8a3c);
    }
  }
  const FL = {};
  const floraSet = (sk) => FL[sk] || (FL[sk] = { trees: [floraObj(sk, 'tree', 193, 196, 26), floraObj(sk, 'tree', 320, 66, 18), floraObj(sk, 'pine', 258, 262)], bushes: [floraObj(sk, 'bush', 306, 178), floraObj(sk, 'bush', 106, 240)] });

  // ── 바람 — 세기 0 · 0.5 · 1 · 1.7 · 큰 숨(돌풍 띠)이 오른쪽으로 흘러간다 ──
  const gust = (x, t, wind) => wind * (0.65 + 0.35 * Math.sin(t * 0.55 - x * 0.012));
  const sway = (x, t, wind, w, ph) => (wind ? Math.round(wind * w * 1.0 + gust(x, t, wind) * w * 1.6 * Math.sin(t * 1.9 + ph - x * 0.01)) : 0);

  // ── 땅 그림(맨땅 + 연못 + 풀포기 + 꽃) — 화면 버퍼에 직접 ──
  let G0 = null, buf = null, img = null, ctxImg = null;
  function initGround(bg) {
    if (G0 || !bg.complete || !bg.naturalWidth) return !!G0;
    const c = cv(W, HH), g = c.getContext('2d'); g.drawImage(bg, 0, 0);
    G0 = new Uint32Array(g.getImageData(0, 0, W, HH).data.buffer.slice(0));
    ctxImg = g; img = g.createImageData(W, HH); buf = new Uint32Array(img.data.buffer);
    return true;
  }
  const put = (x, y, c) => { if (x >= 0 && y >= 0 && x < W && y < HH) buf[y * W + x] = abgr(c); };
  const rings = [];
  function drawPond(t, wind) {
    const { cx, cy, rx, ry } = POND;
    for (let y = Math.floor(cy - ry - 3); y <= cy + ry + 3; y++) for (let x = Math.floor(cx - rx - 4); x <= cx + rx + 4; x++) {
      const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry, e = dx * dx + dy * dy;
      if (e > 1.16) continue;
      let c;
      if (e > 1) c = dy < 0.35 ? [0x7d7c72, 0x9a9a8e, 0xb3b2a4][Math.floor(hs(x >> 1, y, 61) * 3)] : (e > 1.08 ? 0x487d34 : 0x5a9640);
      else {
        c = e < 0.3 ? 0x2f6f93 : e < 0.62 ? 0x3a80a2 : 0x4b93b0;
        if (dy < 0 && e > 0.62) c = 0x2c5f7c;                                                   // 먼 둑 그늘
        if (dy > 0.45 && e > 0.72) c = 0x6fb2c4;                                                // 가까운 얕은 물
        const w = Math.sin(x * 0.42 + t * 1.6 + Math.sin(y * 1.3 + t * 0.7) * 2.2);
        if (y % 3 === 0 && w > 0.975 - wind * 0.012) c = 0xd3eef4; else if (y % 3 === 0 && w > 0.9 - wind * 0.03) c = 0x8cc6d6;
      }
      put(x, y, c);
    }
    // 연잎 · 연꽃
    for (const [lx, ly, fl] of lily) {
      for (let y = -1; y <= 1; y++) for (let x = -3; x <= 3; x++) { if (Math.abs(x) + Math.abs(y) * 2 > 3 || (x === 1 && y === -1)) continue; put(lx + x, ly + y, y > 0 || x > 1 ? 0x3e7f31 : 0x5fa046); }
      if (fl) { put(lx - 1, ly - 1, 0xf6b2c8); put(lx, ly - 1, 0xffd6e2); put(lx - 1, ly - 2, 0xf6b2c8); }
    }
    // 물결 고리 — 가끔 물고기가 수면을 친다
    if (Math.random() < 0.012 + wind * 0.006) { const a = Math.random() * 6.28, r = Math.random() * 0.6; rings.push({ x: cx + Math.cos(a) * rx * r, y: cy + Math.sin(a) * ry * r, t0: t }); }
    for (let i = rings.length - 1; i >= 0; i--) {
      const R = rings[i], age = t - R.t0; if (age > 1.6) { rings.splice(i, 1); continue; }
      const rr = 1 + age * 6, n = Math.ceil(rr * 6);
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2, x = Math.round(R.x + Math.cos(a) * rr), y = Math.round(R.y + Math.sin(a) * rr * 0.45);
        const ex = (x + 0.5 - cx) / rx, ey = (y + 0.5 - cy) / ry; if (ex * ex + ey * ey > 0.85) continue;
        if (age > 0.9 && hs(x, y, Math.floor(age * 10)) < (age - 0.9) / 0.7) continue;
        put(x, y, 0xb9e1ea);
      }
    }
  }
  function tuftLean(tx, ty, t, wind, actors) {
    for (const a of actors) {                                   // 지나가는 발이 풀을 헤친다
      const dx = tx - a.x, dy = ty - a.y;
      if (Math.abs(dx) < 3 && Math.abs(dy) < 2) return 9;     // 밟힘 — 납작
      if (Math.abs(dx) < 9 && Math.abs(dy) < 5) return (dx >= 0 ? 1 : -1) * (Math.abs(dx) < 5 ? 2 : 1);
    }
    if (!wind) return 0;
    const s = wind * (0.55 + 0.8 * Math.sin(t * 2.4 - tx * 0.045 + ty * 0.02 + hs(tx, ty, 5) * 6)) * (0.65 + 0.35 * Math.sin(t * 0.55 - tx * 0.012));
    return Math.max(-1, Math.min(2, Math.round(s)));
  }
  function ground(g, bg, t, wind, actors, sk = 'a') {
    if (!initGround(bg)) return false;
    buf.set(G0);
    drawPond(t, wind);
    for (const [tx, ty] of D.tufts) tuftStyle(sk, tx, ty, tuftLean(tx, ty, t, wind, actors), put);
    for (const [fx, fy, col] of FLOWERS) {
      let l = tuftLean(fx, fy, t, wind, actors); if (l === 9) l = 2;
      const h = Math.round(l / 2), dk = ((((col >> 16) & 255) * 0.78) << 16) | ((((col >> 8) & 255) * 0.78) << 8) | ((col & 255) * 0.78);
      // 줄기 둘 · 잎 하나 · 꽃(십자 꽃잎 + 가운데 노랑 · 오른쪽 아래 꽃잎은 그늘)
      put(fx, fy, 0x3e7f31); put(fx + h, fy - 1, 0x3e7f31); put(fx + h - 1, fy - 1, 0x6cb24a); put(fx + h, fy - 2, 0x3e7f31);
      const bx = fx + l, by = fy - 4;
      put(bx, by - 1, col); put(bx - 1, by, col); put(bx + 1, by, dk); put(bx, by + 1, dk); put(bx, by, col === 0xf2c34a ? 0xc8702a : 0xf2d24a);
    }
    ctxImg.putImageData(img, 0, 0);
    g.drawImage(ctxImg.canvas, 0, 0);
    return true;
  }

  // ── 발 높이로 줄 세울 것들 ──
  function bushPart(b, c, t, wind, actors) {                   // 덤불 송이 — 사람이 들어오면 좌우로 비켜난다
    let dx = sway(b.x + c.dx, t, wind, c.w, c.ph);
    for (const a of actors) {
      const ax = b.x - a.x, ay = b.y - a.y;
      if (Math.abs(ay) < 10 && Math.abs(ax) < 24) { const side = Math.sign(b.x + c.dx - a.x) || (a.x < b.x ? 1 : -1); dx += side * Math.max(0, Math.round(5 - Math.abs(ax) / 5)); }
    }
    return dx;
  }
  function items(g, t, wind, actors, sk = 'a') {
    const L = [];
    if (sk !== 'a') {
      const F = floraSet(sk);
      for (const o of F.trees) L.push({ y: o.y, draw: () => drawFlora(g, o, t, wind, actors) });
      for (const o of F.bushes) { L.push({ y: o.y - 7, draw: () => drawFlora(g, o, t, wind, actors, 'back') }); L.push({ y: o.y, draw: () => drawFlora(g, o, t, wind, actors, 'front') }); }
    } else {
    for (const tr of TREES) L.push({ y: tr.y, draw: () => {
      g.drawImage(tr.tk.cv, tr.x - tr.tk.ox, tr.y - tr.tk.oy + 1);
      if (tr.kind === 'pine') for (const T of tr.tiers) g.drawImage(T.s.cv, tr.x - T.s.c + sway(tr.x, t, wind, T.w * 0.8, T.ph), tr.y + T.top);
      else for (const c of tr.cl) g.drawImage(c.s.cv, Math.round(tr.x + c.dx - c.s.c) + sway(tr.x + c.dx, t, wind, c.w, c.ph), Math.round(tr.y + c.dy - c.s.c));
    } });
    // 덤불 — 뒤 송이(위)는 사람 뒤, 앞 송이(아래)는 사람 앞(덤불 한가운데에 선 사람은 다리만 가려진다)
    for (const b of BUSHES) for (const back of [true, false]) L.push({ y: b.y - (back ? 7 : 0), draw: () => { for (const c of b.cl) if ((c.dy <= -8) === back) g.drawImage(c.s.cv, Math.round(b.x + c.dx - c.s.c) + bushPart(b, c, t, wind, actors), Math.round(b.y + c.dy - c.s.c)); } });
    }
    L.push({ y: POLE.y, draw: () => drawFlag(g, t, wind) });
    L.push({ y: LINE.y, draw: () => drawLaundry(g, t, wind) });
    return L;
  }
  const px = (g, x, y, c) => { g.fillStyle = css(c); g.fillRect(x, y, 1, 1); };
  function drawFlag(g, t, wind) {
    const { x, y, h } = POLE, top = y - h;
    for (let yy = top; yy <= y; yy++) { px(g, x - 1, yy, 0x4f555c); px(g, x, yy, 0xd2d6da); px(g, x + 1, yy, 0x8e9398); px(g, x + 2, yy, 0x4f555c); }
    px(g, x, top - 1, 0x8a6a1e); px(g, x + 1, top - 1, 0x8a6a1e); px(g, x, top - 2, 0xe7c25a); px(g, x + 1, top - 2, 0xc99a2e);
    for (let i = -1; i <= 4; i++) px(g, x + i, y + 1, 0x5a5f66);
    const FW = 22, FH = 13, e = 0.3 + 0.7 * Math.min(1, wind), amp = 0.5 + wind * 1.3, sp = 4 + wind * 3;
    const wav = (i) => Math.round(amp * Math.sin(t * sp - i * 0.5) * (i / (FW - 1)));
    let lastX = -1;
    for (let i = 0; i < FW; i++) {
      const cx = x + 3 + Math.round(i * e); if (cx === lastX) continue; lastX = cx;
      const dy0 = top + 2 + Math.round(i * (1 - e) * 0.9) + wav(i), slope = wav(i + 1) - wav(i);
      for (let r = 0; r < FH; r++) {
        let c = r < 4 ? 0xe9c24a : r < 9 ? 0xf4f0e6 : 0x3a9a8a;
        if (slope > 0) c = c === 0xe9c24a ? 0xc9a03a : c === 0xf4f0e6 ? 0xd6d1c4 : 0x2f7d70; else if (slope < 0) c = c === 0xe9c24a ? 0xf6d873 : c === 0xf4f0e6 ? 0xffffff : 0x4fb3a2;
        if (r === 0 || r === FH - 1 || i === FW - 1) c = r < 4 ? 0x9a7a26 : r < 9 ? 0xa9a496 : 0x22625a;
        px(g, cx, dy0 + r, c);
      }
    }
  }
  function drawLaundry(g, t, wind) {
    const { x0, x1, y, h } = LINE, top = y - h, sag = 3 + Math.round(wind * 0.6);
    const ropeY = (x) => top + 2 + Math.round(sag * (1 - ((x - (x0 + x1) / 2) / ((x1 - x0) / 2)) ** 2));
    for (const px0 of [x0, x1]) { for (let yy = top; yy <= y; yy++) { px(g, px0 - 1, yy, 0x3a2616); px(g, px0, yy, 0x8a6442); px(g, px0 + 1, yy, 0x58391f); px(g, px0 + 2, yy, 0x3a2616); } for (let i = -3; i <= 4; i++) { px(g, px0 + i, top, 0x6b4a30); px(g, px0 + i, top - 1, 0x3a2616); } px(g, px0, y + 1, 0x5a5f66); px(g, px0 + 1, y + 1, 0x5a5f66); }
    for (let xx = x0 + 2; xx < x1; xx++) px(g, xx, ropeY(xx), 0x6b6255);
    CLOTHES.forEach((C, ci) => {
      const ry = ropeY(C.x + (C.w >> 1)) + 1, sw = wind ? wind * (1.1 + 1.2 * Math.sin(t * 2.6 + ci * 1.7)) * (0.65 + 0.35 * Math.sin(t * 0.55 - C.x * 0.012)) : 0;
      const hh = C.map.length, dk = ((((C.col >> 16) & 255) * 0.74) << 16) | ((((C.col >> 8) & 255) * 0.74) << 8) | ((C.col & 255) * 0.74);
      const lt = Math.min(0xff, ((C.col >> 16) & 255) + 22) << 16 | Math.min(0xff, ((C.col >> 8) & 255) + 22) << 8 | Math.min(0xff, (C.col & 255) + 22), out = ((((C.col >> 16) & 255) * 0.5) << 16) | ((((C.col >> 8) & 255) * 0.5) << 8) | ((C.col & 255) * 0.5);
      const at = (r, c) => r >= 0 && r < hh && c >= 0 && c < C.map[r].length && C.map[r][c] !== '.';
      for (let r = -1; r <= hh; r++) {
        const off = Math.round(sw * Math.pow((r + 1) / hh, 1.2));
        for (let c = -1; c <= C.w + 1; c++) {
          let col;
          if (at(r, c)) { col = C.map[r][c] === 'S' ? C.stripe : C.col; if (!at(r, c - 1)) col = col === C.col ? lt : col; else if (!at(r, c + 1) || !at(r + 1, c)) col = col === C.col ? dk : col; }
          else if (at(r - 1, c) || at(r + 1, c) || at(r, c - 1) || at(r, c + 1)) col = out; else continue;
          px(g, C.x + c + off, ry + r, col);
        }
      }
      px(g, C.x + 1, ry - 1, 0xc8a46a); px(g, C.x + C.w - 2, ry - 1, 0xc8a46a);   // 집게
    });
  }

  // ── 날리는 것(나뭇잎 · 꽃잎) ──
  const parts = [];
  function particles(g, t, dt, wind) {
    if (wind) {
      for (const tr of TREES) if (Math.random() < dt * 0.45 * wind * wind) { const C = tr.canopy; parts.push({ x: C.x0 + Math.random() * (C.x1 - C.x0), y: C.y0 + Math.random() * (C.y1 - C.y0), gy: tr.y + 4 + Math.random() * 40, s: Math.random() * 9, col: Math.random() < 0.3 ? 0xd8b04a : Math.random() < 0.5 ? 0x9ad06a : 0x6cb24a, life: 3 }); }
      for (const [fx, fy, col] of FLOWERS) if (Math.random() < dt * 0.06 * wind) parts.push({ x: fx, y: fy - 3, gy: fy + 6 + Math.random() * 20, s: Math.random() * 9, col, life: 2.2 });
    }
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      if (p.y < p.gy) { p.x += (wind * 22 + 7 * Math.sin(t * 3 + p.s)) * dt; p.y += (9 + 7 * Math.sin(t * 5 + p.s * 2)) * dt; }
      else p.life -= dt;
      if (p.life <= 0 || p.x > W + 4) { parts.splice(i, 1); continue; }
      const x = Math.round(p.x), y = Math.round(p.y), fl = p.y < p.gy ? Math.floor(t * 6 + p.s) % 2 : 0, dk = ((((p.col >> 16) & 255) * 0.72) << 16) | ((((p.col >> 8) & 255) * 0.72) << 8) | ((p.col & 255) * 0.72);
      g.globalAlpha = Math.min(1, p.life); px(g, x, y, p.col); px(g, fl ? x : x + 1, fl ? y + 1 : y, dk); g.globalAlpha = 1;
    }
    if (parts.length > 90) parts.splice(0, parts.length - 90);
  }

  // ── 부딪힘 — 연못 · 장대 · 빨랫대 기둥(덤불 · 풀은 지나간다) ──
  function blocked(x, y) {
    const { cx, cy, rx, ry } = POND;
    if (((x - cx) / (rx + 4)) ** 2 + ((y - cy) / (ry + 3)) ** 2 <= 1) return true;
    for (const [bx, by] of [[POLE.x, POLE.y], [LINE.x0, LINE.y], [LINE.x1, LINE.y]]) if (x + 5 > bx - 2 && x - 5 < bx + 3 && y + 1 > by - 3 && y - 3 < by + 1) return true;
    return false;
  }
  const occluders = () => TREES.concat(BUSHES).map((o) => ({ y: o.y, r: o.occ })).concat([{ y: POLE.y, r: [POLE.x - 2, POLE.y - POLE.h - 2, POLE.x + 26, POLE.y - POLE.h + 18] }, { y: LINE.y, r: [LINE.x0, LINE.y - LINE.h, LINE.x1, LINE.y - LINE.h + 18] }]);

  // ── 347(3) 비교 칸 — 320 × 130 작은 마당에 같은 식물을 방식마다 ──
  const MW = 320, MH = 130, MG = { base: 0x6eae4c, dark: 0x5a9640, deep: 0x487d34, light: 0x88c45e };
  let MB = null, MI = null, MC = null, MU = null; const MT = [], MF = [], MO = {};
  function miniInit() {
    if (MB) return;
    MB = new Uint32Array(MW * MH);
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) { const n = hs(x >> 1, y >> 1, 7), m = hs(x, y, 3); MB[y * MW + x] = abgr(m < 0.03 ? MG.deep : n < 0.18 ? MG.dark : n > 0.86 ? MG.light : MG.base); }
    for (let cy = 1; cy < MH / 6; cy++) for (let cx = 0; cx < MW / 7; cx++) if (hs(cx, cy, 11) < 0.55) MT.push([cx * 7 + Math.floor(hs(cx, cy, 12) * 5) + 1, cy * 6 + Math.floor(hs(cx, cy, 13) * 3) + 2]);
    [[22, 120, 0xe8574a], [30, 124, 0xf2c34a], [108, 98, 0xffffff], [176, 126, 0xf6b2c8], [236, 122, 0xe8574a], [300, 100, 0xffffff], [292, 124, 0xf2c34a]].forEach((f) => MF.push(f));
    MC = cv(MW, MH); const g = MC.getContext('2d'); MI = g.createImageData(MW, MH); MU = new Uint32Array(MI.data.buffer);
  }
  const MPOS = { tree: [62, 118, 21], pine: [142, 120], bush: [205, 112], tree2: [272, 116, 14] };
  function miniSet(sk) {
    if (MO[sk]) return MO[sk];
    if (sk === 'a') {
      const t1 = makeTree(MPOS.tree[0], MPOS.tree[1], MPOS.tree[2], LEAF), t2 = makeTree(MPOS.tree2[0], MPOS.tree2[1], MPOS.tree2[2], LEAF2), pn = makePine(MPOS.pine[0], MPOS.pine[1]), bs = makeBush(MPOS.bush[0], MPOS.bush[1]);
      return (MO[sk] = { old: true, trees: [t1, t2, pn], bushes: [bs] });
    }
    return (MO[sk] = { trees: [floraObj(sk, 'tree', MPOS.tree[0], MPOS.tree[1], MPOS.tree[2]), floraObj(sk, 'tree', MPOS.tree2[0], MPOS.tree2[1], MPOS.tree2[2]), floraObj(sk, 'pine', MPOS.pine[0], MPOS.pine[1])], bushes: [floraObj(sk, 'bush', MPOS.bush[0], MPOS.bush[1])] });
  }
  function mini(g, sk, t, wind, actor) {
    miniInit();
    const actors = actor ? [actor] : [];
    MU.set(MB);
    const P = (x, y, c) => { if (x >= 0 && y >= 0 && x < MW && y < MH) MU[y * MW + x] = abgr(c); };
    for (const [tx, ty] of MT) tuftStyle(sk, tx, ty, tuftLean(tx, ty, t, wind, actors), P);
    for (const [fx, fy, col] of MF) { let l = tuftLean(fx, fy, t, wind, actors); if (l === 9) l = 2; const h = Math.round(l / 2), dk = ((((col >> 16) & 255) * 0.78) << 16) | ((((col >> 8) & 255) * 0.78) << 8) | ((col & 255) * 0.78); P(fx, fy, 0x3e7f31); P(fx + h, fy - 1, 0x3e7f31); P(fx + h - 1, fy - 1, 0x6cb24a); P(fx + h, fy - 2, 0x3e7f31); const bx = fx + l, by = fy - 4; P(bx, by - 1, col); P(bx - 1, by, col); P(bx + 1, by, dk); P(bx, by + 1, dk); P(bx, by, col === 0xf2c34a ? 0xc8702a : 0xf2d24a); }
    MC.getContext('2d').putImageData(MI, 0, 0); g.drawImage(MC, 0, 0);
    const S = miniSet(sk), L = [];
    // 그림자(왼쪽 위 빛 → 오른쪽 아래)
    g.fillStyle = 'rgba(20,40,10,0.22)';
    for (const o of S.trees) { const r = o.kind === 'pine' ? 12 : (o.cl ? 20 : 20) * (o.x === MPOS.tree2[0] ? 0.7 : 1); g.beginPath(); g.ellipse(o.x + 5, o.y, r, 4, 0, 0, 6.29); g.fill(); }
    if (S.old) {
      for (const tr of S.trees) L.push({ y: tr.y, draw: () => { g.drawImage(tr.tk.cv, tr.x - tr.tk.ox, tr.y - tr.tk.oy + 1); if (tr.kind === 'pine') for (const T of tr.tiers) g.drawImage(T.s.cv, tr.x - T.s.c + sway(tr.x, t, wind, T.w * 0.8, T.ph), tr.y + T.top); else for (const c of tr.cl) g.drawImage(c.s.cv, Math.round(tr.x + c.dx - c.s.c) + sway(tr.x + c.dx, t, wind, c.w, c.ph), Math.round(tr.y + c.dy - c.s.c)); } });
      for (const b of S.bushes) for (const back of [true, false]) L.push({ y: b.y - (back ? 7 : 0), draw: () => { for (const c of b.cl) if ((c.dy <= -8) === back) g.drawImage(c.s.cv, Math.round(b.x + c.dx - c.s.c) + bushPart(b, c, t, wind, actors), Math.round(b.y + c.dy - c.s.c)); } });
    } else {
      for (const o of S.trees) L.push({ y: o.y, draw: () => drawFlora(g, o, t, wind, actors) });
      for (const o of S.bushes) { L.push({ y: o.y - 7, draw: () => drawFlora(g, o, t, wind, actors, 'back') }); L.push({ y: o.y, draw: () => drawFlora(g, o, t, wind, actors, 'front') }); }
    }
    if (actor) L.push({ y: actor.y, draw: () => actor.draw(g) });
    L.sort((a, b) => a.y - b.y).forEach((it) => it.draw());
  }
  return { ground, items, particles, blocked, occluders, mini, MW, MH };
})();
