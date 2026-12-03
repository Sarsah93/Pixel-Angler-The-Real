/**
 * @file plan.mjs
 * @description 339차 — 지도 재설계 계획기(시범). OSM에서 온 지역 데이터(지형 격자 · 도로 벡터 · 건물 윤곽 · 가게)를
 *   「설계된 타일 지도」로 다시 짠다. 실제 지도에서 읽히는 정보(해안선 · 항만 · 큰길의 이음새 · 가게의 자리와 종류)는 지키고,
 *   각도 · 폭 · 윤곽 같은 측량값은 게임 격자에 맞춰 고쳐 쓴다(사용자: 「너무 100% 똑같을 필요가 없어. 제한을 풀게」).
 *
 * 단계(계획서 `.agents/MAP_REDESIGN_SPEC.md` §3):
 *   A 읽기      지형 격자를 바탕 종류(물 · 방파제 · 안벽 · 모래 · 풀 · 그 밖의 땅)로 줄인다
 *   B 길 펴기   도로 벡터를 4칸 격자점에 붙이고 가로 · 세로 토막으로만 잇는다(비스듬한 길 = 긴 계단)
 *   C 필지      길을 낀 자리에 남향 건물을 세운다 — 가게(POI)마다 한 칸(문 · 간판), 이름 있는 큰 건물은 제자리
 *   D 땅 입히기 남은 땅을 풀 · 마당 · 광장 · 항만 바닥 · 갯바위로 나눈다(옛 지도의 「전부 베이지」를 없앤다)
 *   E 꾸미기    가로수 · 가로등 · 수조 · 화분 · 계선주 · 상자 · 배 · 울타리 · 나무 무더기
 *
 * 좌표는 옛 격자(1칸 = 5m) 그대로다 — 가게 문 · 인물 자리 · 수심 · 등대 · 세이브 위치를 옮기는 표가 필요 없다.
 *
 * 실행: node tools/town_plan/plan.mjs <데이터 지역> <c0> <r0> <가로 칸> <세로 칸> <출력 json> [씨앗]
 *   예: node tools/town_plan/plan.mjs sokcho_v2 516 96 80 64 /tmp/design.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { straighten, tidyLegs, staggeredGrid, planarize, degreeMap, rayHit, distToPolyline, dropFloating } from './grid_roads.mjs';
// 350 — 풀밭 나무 자리는 푸아송 디스크 + 브리드슨(게임 산 숲과 같은 함수 — core 빌드본. `npx pnpm --filter @tra/core run build` 뒤에 돌린다)
import { poissonDisk } from '../../packages/core/dist/rules/PoissonDisk.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const GAME = process.argv.includes('--game');      // 게임용 설계 격자(지역 전체) — 본보기 사람 · 차 · 손 소품을 빼고 소품을 촘촘히 적는다
const [, , REGION = 'sokcho_v2', C0s = '516', R0s = '96', Ws = '80', Hs = '64', OUT = '', SEEDs = '339'] = process.argv.filter((a) => !a.startsWith('--'));
const C0 = +C0s, R0 = +R0s, W = +Ws, H = +Hs, SEED = +SEEDs;
const M = 12;                                   // 가장자리 여유(칸) — 창 밖의 길 · 건물이 창 안에 주는 영향을 본다
const X0 = C0 - M, Y0 = R0 - M, CW = W + M * 2, CH = H + M * 2;
const LATTICE = 4;                              // 길이 붙는 격자점 간격(칸 = 20m)

const dir = path.join(ROOT, 'packages/client-pc/public/data', REGION);
const load = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
const seamless = load('seamless.json');
const roadsIn = load('roads.json');
const buildingsIn = fs.existsSync(path.join(dir, 'buildings.json')) ? load('buildings.json') : [];
const poisIn = load('pois.json');
// 손으로 고친 것(F7 편집기 — patch.json)은 지킨다: 지형 칸 · 고도 층 · 계단 · 놓은 소품 · 방파제 피복 지정
const patch = fs.existsSync(path.join(dir, 'patch.json')) ? load('patch.json') : {};
// 343 — 지역 설정(사용자 결정 §9: 뼈대 큰길 · 다시 놓는 구역 · 블록 크기). 없으면 옛 방식 그대로다
const CFG = (() => { const f = path.join(ROOT, 'tools/town_plan/regions', `${REGION}.json`); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {}; })();
const terrain = seamless.terrain.map((r) => r.split(''));
for (const [tx, ty, ch] of patch.tiles ?? []) if (terrain[ty] && tx >= 0 && tx < terrain[ty].length) terrain[ty][tx] = ch;

// ── 도우미 ─────────────────────────────────────────────────────────────────────────────────────────────
const I = (x, y) => y * CW + x;
const inb = (x, y) => x >= 0 && y >= 0 && x < CW && y < CH;
function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const rnd = mulberry(SEED);
const hash2 = (x, y, s = 0) => { let h = (Math.imul(x + X0, 73856093) ^ Math.imul(y + Y0, 19349663) ^ Math.imul(s + SEED, 83492791)) >>> 0; h = Math.imul(h ^ (h >>> 13), 0x5bd1e995) >>> 0; return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };
const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const N8 = [...N4, [1, 1], [-1, -1], [1, -1], [-1, 1]];

// ── A. 읽기 — 바탕 종류 ──────────────────────────────────────────────────────────────────────────────────
// '~' 물 · 'b' 방파제 · 'p' 안벽 · 's' 모래 · 'g' 풀 · 'L' 그 밖의 땅(옛 '.' · 'r' · 'w' · '#' — 길과 건물은 다시 짠다)
const base = new Array(CW * CH);
const orig = new Array(CW * CH);                // 원래 지형 글자(패치 반영)
const level = new Uint8Array(CW * CH);          // 손으로 칠한 고도 층(0 = 평지)
for (let y = 0; y < CH; y++) {
  const row = terrain[Y0 + y];
  for (let x = 0; x < CW; x++) {
    const ch = row && X0 + x >= 0 ? row[X0 + x] ?? '~' : '~';
    orig[I(x, y)] = ch;
    // 'k' · 'K' = 손으로 깐 바위 · 절벽(지킨다) · 'D' 부두 마루
    base[I(x, y)] = ch === '~' ? '~' : ch === 'b' ? 'b' : (ch === 'p' || ch === 'D') ? 'p' : ch === 's' ? 's' : (ch === ',' || ch === 'c' || ch === 'f') ? 'g' : (ch === 'k' || ch === 'K') ? 'K' : 'L';
  }
}
for (const [tx, ty, lv] of patch.levels ?? []) { const x = tx - X0, y = ty - Y0; if (x >= 0 && y >= 0 && x < CW && y < CH && lv > 0) level[y * CW + x] = lv; }
const isWater = (x, y) => !inb(x, y) || base[I(x, y)] === '~';
// 물까지의 거리(땅 쪽) · 땅까지의 거리(물 쪽) — 4방 BFS
function bfsDist(seedFn, passFn, max) {
  const d = new Int16Array(CW * CH).fill(-1); const q = [];
  for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) if (seedFn(x, y)) { d[I(x, y)] = 0; q.push(x, y); }
  for (let h = 0; h < q.length; h += 2) {
    const x = q[h], y = q[h + 1], dd = d[I(x, y)];
    if (dd >= max) continue;
    for (const [dx, dy] of N4) { const nx = x + dx, ny = y + dy; if (inb(nx, ny) && d[I(nx, ny)] < 0 && passFn(nx, ny)) { d[I(nx, ny)] = dd + 1; q.push(nx, ny); } }
  }
  return d;
}
// 고가 · 대교(patch.overpasses — 실제 모양 그대로 둔다). 상판 밑 띠에는 짓지 않고, 상판과 겹치는 길은 펴지 않는다(상판이 길이다)
const overpasses = (patch.overpasses ?? []).filter((o) => (o.pts ?? []).length >= 2);
function distToLine(px, py, pts) {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i]; const vx = bx - ax, vy = by - ay; const l2 = vx * vx + vy * vy || 1;
    const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / l2));
    best = Math.min(best, Math.hypot(px - (ax + vx * t), py - (ay + vy * t)));
  }
  return best;
}
const deckOf = (pts) => overpasses.find((o) => pts.every(([x, y]) => distToLine(x, y, o.pts) < 0.6)) ?? null;
const deckBand = new Uint8Array(CW * CH);       // 상판 밑 띠(반폭 + 2칸) — 건물 · 큰 소품을 두지 않는다. 곧게 편 상판(`designDecks`)으로 길 펴기 뒤에 채운다
const designDecks = [];                         // 곧게 편 상판 { id, halfW, pts: [[x, y], [x, y]] }(전역 칸 좌표 · 격자 줄 위)
const landDist = bfsDist((x, y) => !isWater(x, y), (x, y) => isWater(x, y), 6);          // 물 칸: 땅에서 몇 칸
const waterDist = bfsDist((x, y) => isWater(x, y), (x, y) => !isWater(x, y), 12);        // 땅 칸: 물에서 몇 칸
// ── B. 길 펴기 ──────────────────────────────────────────────────────────────────────────────────────────
// 길 등급 → 폭. 가운데 줄은 언제나 격자 줄(칸 경계) 위에 온다 — 폭이 짝수라야 차도가 가운데 줄에 대칭이고, 등급이 다른 길이 한 마디에서 만난다
//   1 = 큰길(4칸 · 왕복 4차로) · 2 = 동네 길(2칸 · 왕복 2차로) · 3 = 골목(1칸 · 사람만)
const TIER = {
  motorway: 1, trunk: 1, primary: 1, secondary: 1, primary_link: 1, secondary_link: 1,
  tertiary: 2, tertiary_link: 2, residential: 2, unclassified: 2, living_street: 2, construction: 2,
  service: 3, track: 3, pedestrian: 3, footway: 3, path: 3,
};
function simplify(pts, eps) {            // 더글러스 · 포이커
  if (pts.length < 3) return pts.slice();
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const st = [[0, pts.length - 1]];
  while (st.length) {
    const [a, b] = st.pop(); let far = -1, fd = eps;
    const [ax, ay] = pts[a], [bx, by] = pts[b]; const L = Math.hypot(bx - ax, by - ay) || 1;
    for (let i = a + 1; i < b; i++) { const d = Math.abs((pts[i][0] - ax) * (by - ay) - (pts[i][1] - ay) * (bx - ax)) / L; if (d > fd) { fd = d; far = i; } }
    if (far > 0) { keep[far] = 1; st.push([a, far], [far, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
const snap = (v) => Math.round(v / LATTICE) * LATTICE;                           // 전역 좌표 격자점(이웃 창과 맞물린다)
/**
 * 가로 · 세로 토막 목록(전역 칸 좌표). 순서:
 *  ① 길마다 굵게 줄인다(꺾이는 곳만 남김) ② 끝이 다른 길 중간에 닿으면 그 자리에 점을 넣어 같은 마디로 묶는다
 *  ③ 거의 가로인 토막의 두 끝은 「같은 줄」, 거의 세로인 토막은 「같은 칸」으로 묶어 격자점에 붙인다(길이 끝에서 끝까지 곧다)
 *  ④ 그래도 비스듬한 토막은 Z자 계단(12칸에 한 번 꺾임)으로 잇는다
 */
const segs = [];
// 343 — 뼈대 큰길의 옛 줄(모든 토막). 물가 길(`CFG.shore`)은 곧게 펴지 않고 물가 모양대로 둔다(결정 §9-1) — 옛 방식으로 펴되 1등급 · 구역 안에서도 지킨다
const boneWays = (CFG.backbone ?? []).filter((b) => !(CFG.shore ?? []).includes(b.name)).flatMap((b) => b.ways);
const shoreWays = (CFG.backbone ?? []).filter((b) => (CFG.shore ?? []).includes(b.name)).flatMap((b) => b.ways);
const deckLinks = [];     // 상판 끝(둥근 칸) ↔ 편 길 마디
const deckRoads = [];     // 차가 건너는 길(마디 → 상판 → 마디) — 게임 교통용
{
  // 343 — 뼈대 큰길(이름으로 고른 길)의 옛 줄은 여기서 펴지 않는다(B-2가 긴 토막으로 다시 놓는다)
  const onBone = (rd) => boneWays.length > 0 && rd.pts.filter(([x, y]) => boneWays.some((w) => distToPolyline(x, y, w) < 1.5)).length >= rd.pts.length * 0.85;
  const near = roadsIn.filter((rd) => rd.pts.some(([x, y]) => x >= X0 - 8 && y >= Y0 - 8 && x < X0 + CW + 8 && y < Y0 + CH + 8) && !onBone(rd));
  const onShore = (rd) => shoreWays.length > 0 && rd.pts.filter(([x, y]) => shoreWays.some((w) => distToPolyline(x, y, w) < 1.5)).length >= rd.pts.length * 0.85;
  const lines = near.map((rd) => ({ shore: onShore(rd), tier: onShore(rd) ? 1 : TIER[rd.cls] ?? 2, line: /^(tertiary|primary|secondary|trunk)/.test(rd.cls) ? 1 : 0, raw: rd.pts, deck: deckOf(rd.pts), pts: simplify(rd.pts, 3.4).map((p) => [p[0], p[1]]) }));
  // ② 끝점이 다른 길의 중간에 닿는 자리
  for (const A of lines) for (const end of [A.pts[0], A.pts[A.pts.length - 1]]) for (const B of lines) {
    if (A === B) continue;
    let best = null;
    for (let i = 1; i < B.pts.length; i++) {
      const [ax, ay] = B.pts[i - 1], [bx, by] = B.pts[i]; const vx = bx - ax, vy = by - ay; const l2 = vx * vx + vy * vy || 1;
      const t = Math.max(0, Math.min(1, ((end[0] - ax) * vx + (end[1] - ay) * vy) / l2));
      const qx = ax + vx * t, qy = ay + vy * t, d = Math.hypot(qx - end[0], qy - end[1]);
      if (d < 3 && (!best || d < best.d)) best = { d, i, t, qx, qy, L: Math.sqrt(l2) };
    }
    if (!best) continue;
    if (best.t * best.L > 2 && (1 - best.t) * best.L > 2) B.pts.splice(best.i, 0, [best.qx, best.qy]);
  }
  // 마디 — 1.6칸 안의 점은 한 마디
  const nodes = [];
  const nodeOf = (p) => { for (let i = 0; i < nodes.length; i++) if (Math.hypot(nodes[i].x - p[0], nodes[i].y - p[1]) < 1.6) return i; nodes.push({ x: p[0], y: p[1] }); return nodes.length - 1; };
  for (const L of lines) L.ids = L.pts.map(nodeOf).filter((id, i, arr) => i === 0 || id !== arr[i - 1]);
  // 비스듬한 긴 길 — 다른 길이 닿지 않는 꺾임 마디는 던다(마디마다 Z자를 넣으면 잔계단이 된다 · 긴 계단 몇 개로 잇는다)
  {
    const uses = new Map(); for (const L of lines) L.ids.forEach((id) => uses.set(id, (uses.get(id) ?? 0) + 1));
    const diag = (a, b) => { const g = (Math.atan2(Math.abs(nodes[a].y - nodes[b].y), Math.abs(nodes[a].x - nodes[b].x)) * 180) / Math.PI; return g >= 33 && g <= 57; };
    for (const L of lines) {
      if (L.deck) continue;
      for (let i = L.ids.length - 2; i >= 1; i--) {
        const p = L.ids[i - 1], n = L.ids[i], q = L.ids[i + 1];
        if (uses.get(n) !== 1 || !diag(p, n) || !diag(n, q) || !diag(p, q)) continue;
        const ax = nodes[p].x, ay = nodes[p].y, vx = nodes[q].x - ax, vy = nodes[q].y - ay; const l = Math.hypot(vx, vy) || 1;
        if (Math.abs((nodes[n].x - ax) * vy - (nodes[n].y - ay) * vx) / l < 7) L.ids.splice(i, 1);
      }
    }
  }
  // ③ 제약 — 합집합 찾기(가로 묶음 = 같은 y · 세로 묶음 = 같은 x)
  const mk = () => nodes.map((_, i) => i);
  const fy = mk(), fx = mk();
  const find = (f, i) => { while (f[i] !== i) { f[i] = f[f[i]]; i = f[i]; } return i; };
  const edges = [];
  for (const L of lines) for (let i = 1; i < L.ids.length; i++) {
    if (L.deck) continue;                        // 상판 길 — 묶지도 펴지도 않는다(두 끝 마디만 땅 길과 나눈다)
    const a = L.ids[i - 1], b = L.ids[i]; const dx = Math.abs(nodes[a].x - nodes[b].x), dy = Math.abs(nodes[a].y - nodes[b].y);
    const ang = (Math.atan2(dy, dx) * 180) / Math.PI;
    // 짧은 비스듬한 토막(11칸 미만)은 긴 축 쪽으로 붙인다 — Z자 세 토막 대신 곧은 한 토막(굽은 동네 길의 잔계단을 줄인다)
    const short = Math.hypot(dx, dy) < 11;
    if (ang < 33 || (short && ang < 45)) fy[find(fy, a)] = find(fy, b); else if (ang > 57 || short) fx[find(fx, a)] = find(fx, b);
    edges.push({ a, b, tier: L.tier, line: L.line, shore: L.shore });
  }
  const mean = (f, key) => { const acc = new Map(); nodes.forEach((n, i) => { const r = find(f, i); const m = acc.get(r) ?? [0, 0]; m[0] += n[key]; m[1]++; acc.set(r, m); }); return (i) => { const m = acc.get(find(f, i)); return snap(m[0] / m[1]); }; };
  const gx = mean(fx, 'x'), gy = mean(fy, 'y');
  const P = nodes.map((_, i) => [gx(i), gy(i)]);
  let shoreNow = false;
  const push = (ax, ay, bx, by, tier, line) => { if (ax !== bx || ay !== by) segs.push({ ax, ay, bx, by, tier, line, ...(shoreNow ? { shore: true } : {}) }); };
  for (const e of edges) {
    shoreNow = !!e.shore;
    const [ax, ay] = P[e.a], [bx, by] = P[e.b];
    if (ax === bx || ay === by) { push(ax, ay, bx, by, e.tier, e.line); continue; }
    // ④ Z자 계단 — 긴 쪽으로 가다가 가운데에서 한 번 건너간다. 짧은 쪽이 길면 여러 번
    const dx = bx - ax, dy = by - ay; const horiz = Math.abs(dx) >= Math.abs(dy);
    const n = Math.max(1, Math.round(Math.min(Math.abs(dx), Math.abs(dy)) / 16));
    let px = ax, py = ay;
    for (let k = 1; k <= n; k++) {
      const qx = k === n ? bx : snap(ax + (dx * k) / n), qy = k === n ? by : snap(ay + (dy * k) / n);
      if (horiz) { const mx = snap((px + qx) / 2); push(px, py, mx, py, e.tier, e.line); push(mx, py, mx, qy, e.tier, e.line); push(mx, qy, qx, qy, e.tier, e.line); }
      else { const my = snap((py + qy) / 2); push(px, py, px, my, e.tier, e.line); push(px, my, qx, my, e.tier, e.line); push(qx, my, qx, qy, e.tier, e.line); }
      px = qx; py = qy;
    }
  }
  // 상판(고가 · 대교) — 실제로는 비스듬하지만 재설계 지도에서는 **곧게** 놓는다(사용자 리포트 「이전 고속도로나 도로가 그대로 남아있는」).
  //   긴 축을 따라 격자 줄 위에 한 줄. 두 끝은 편 길 마디의 줄(가로 상판이면 칸)에 맞추고, 마디까지는 땅의 곧은 길로 잇는다.
  //   차는 「마디 → 이음 → 상판 → 이음 → 마디」로 건넌다.
  for (const o of overpasses) {
    const dls = lines.filter((L) => L.deck === o && L.ids.length >= 2);
    if (!dls.length) continue;
    const endIds = dls.flatMap((L) => [L.ids[0], L.ids[L.ids.length - 1]]);
    const nearest = (pt) => endIds.reduce((b, id) => (Math.hypot(nodes[id].x - pt[0], nodes[id].y - pt[1]) < Math.hypot(nodes[b].x - pt[0], nodes[b].y - pt[1]) ? id : b), endIds[0]);
    const a = o.pts[0], b = o.pts[o.pts.length - 1];
    const pa = P[nearest(a)], pb = P[nearest(b)];
    const vertical = Math.abs(b[1] - a[1]) >= Math.abs(b[0] - a[0]);
    const tier = Math.min(...dls.map((L) => L.tier));
    const landAt = (gx, gy) => { const x = gx - X0, y = gy - Y0; return inb(x, y) && (base[I(x, y)] !== '~' || landDist[I(x, y)] <= 2); };
    // 줄 자리 — 두 끝의 가운데를 격자점에 붙이고, 두 끝이 모두 땅(물가 2칸 안)에 닿는 줄을 가까운 순서로 고른다
    const mid = snap(vertical ? (a[0] + b[0]) / 2 : (a[1] + b[1]) / 2);
    let at = mid;
    for (const off of [0, 4, -4, 8, -8, 12, -12]) { const c = mid + off; if (vertical ? landAt(c, pa[1]) && landAt(c, pb[1]) : landAt(pa[0], c) && landAt(pb[0], c)) { at = c; break; } }
    const e0 = vertical ? [at, pa[1]] : [pa[0], at], e1 = vertical ? [at, pb[1]] : [pb[0], at];
    designDecks.push({ id: o.id, halfW: o.halfW, pts: [e0, e1] });
    deckLinks.push({ ex: e0[0], ey: e0[1], px: pa[0], py: pa[1], tier }, { ex: e1[0], ey: e1[1], px: pb[0], py: pb[1], tier });
    deckRoads.push({ tier, pts: [[pa[0], pa[1]], e0, e1, [pb[0], pb[1]]] });
  }
}
// ── B-2. 뼈대 큰길 · 안쪽 구역 격자(343 — 사용자 결정 §9-1) ─────────────────────────────────────────────────
//   「큰길만 살리고 골목은 새로」: 구역 안의 옛 길은 걷고, 뼈대 큰길을 긴 토막으로 펴 놓은 뒤 12 × 8칸 어긋난 격자를 깐다.
//   구역 밖 길은 옛 방식 그대로 — 구역 가장자리에서 끊긴 끝과 옛 큰길에 닿던 끝은 새 길까지 곧게 이어 준다.
const lmRect = (b) => {                          // 이름 있는 큰 건물의 자리(C-1과 같은 셈 — 지역 칸)
  const xs = b.pts.map((p) => p[0] - X0), ys = b.pts.map((p) => p[1] - Y0);
  const minx = Math.min(...xs), maxx = Math.max(...xs), miny = Math.min(...ys), maxy = Math.max(...ys);
  if (maxx < 0 || maxy < 0 || minx >= CW || miny >= CH) return null;
  let w = Math.max(2, Math.round(maxx - minx)), d = Math.max(2, Math.round(maxy - miny));
  const kind = landmarkKind(b, w, d);
  if (!kind) return null;
  if (kind === 'villa') { w = Math.max(4, Math.min(6, w)); d = 3; }
  if (kind === 'hall') { w = Math.min(w, 10); d = Math.min(d, 6); }
  return { x: Math.round(minx), y: Math.round(miny), w, d, kind };
};
const gridStats = { bone: 0, grid: 0, dropped: 0, joined: 0, dead: 0 };
/** 지키는 둥근 교차로(사용자 결정 「로터리」) — 가운데 격자점(전역 칸). 둘레 줄 = 가운데 ± ROT_R, 차도 4칸, 가운데 섬 4 × 4(모서리 깎음) */
const rotaries = [];
const ROT_R = 4;
const rotCell = (x, y) => {                      // 지역 칸 → 0 밖 · 1 둘레 차도 · 2 가운데 섬
  for (const r of rotaries) {
    const dx = Math.abs(x + X0 + 0.5 - r.x), dy = Math.abs(y + Y0 + 0.5 - r.y);
    if (dx > ROT_R + 2 || dy > ROT_R + 2 || dx + dy > ROT_R + 4.5) continue;
    return dx < 2 && dy < 2 && dx + dy <= 2.5 ? 2 : 1;
  }
  return 0;
};
if ((CFG.zones ?? []).length || (CFG.backbone ?? []).length) {
  const zones = CFG.zones ?? [], excl = CFG.exclude ?? [];
  const inRect = (r, gx, gy) => gx >= r[0] && gx <= r[2] && gy >= r[1] && gy <= r[3];
  // 시가지 가늠 — 둘레 33 × 33칸 안의 옛 차도 · 건물 칸 수(건물 윤곽은 지도 데이터에 드물어 차도를 함께 센다).
  //   길이 드문 변두리(밭 · 빈터 · 산자락)는 구역에서 뺀다(옛 길 그대로 · 격자를 깔지 않는다)
  const bInt = new Int32Array((CW + 1) * (CH + 1));
  for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) bInt[(y + 1) * (CW + 1) + x + 1] = (orig[I(x, y)] === '#' || orig[I(x, y)] === 'r' ? 1 : 0) + bInt[y * (CW + 1) + x + 1] + bInt[(y + 1) * (CW + 1) + x] - bInt[y * (CW + 1) + x];
  const bCount = (x, y, r) => { const xa = Math.max(0, x - r), ya = Math.max(0, y - r), xb = Math.min(CW, x + r + 1), yb = Math.min(CH, y + r + 1); return bInt[yb * (CW + 1) + xb] - bInt[ya * (CW + 1) + xb] - bInt[yb * (CW + 1) + xa] + bInt[ya * (CW + 1) + xa]; };
  const URBAN_MIN = CFG.urbanMin ?? 150;
  const urban = (gx, gy) => { const x = Math.round(gx) - X0, y = Math.round(gy) - Y0; return inb(x, y) && bCount(x, y, 16) >= URBAN_MIN; };
  const inZone = (gx, gy) => zones.some((r) => inRect(r, gx, gy)) && !excl.some((r) => inRect(r, gx, gy)) && urban(gx, gy);
  // 풀밭 덩어리 크기 — 작은 풀밭(공터 · 화단)은 길이 지나가도 되고, 큰 풀밭(공원 · 산)은 비킨다
  const greenSize = new Int32Array(CW * CH);
  { const seen = new Uint8Array(CW * CH);
    for (let i0 = 0; i0 < CW * CH; i0++) { if (seen[i0] || base[i0] !== 'g') continue; const comp = [i0]; seen[i0] = 1;
      for (let h = 0; h < comp.length; h++) { const x = comp[h] % CW, y = (comp[h] / CW) | 0; for (const [dx, dy] of N4) { const nx = x + dx, ny = y + dy; if (!inb(nx, ny)) continue; const k = I(nx, ny); if (!seen[k] && base[k] === 'g') { seen[k] = 1; comp.push(k); } } }
      for (const k of comp) greenSize[k] = comp.length; } }
  // 둥근 교차로 — 지도 데이터의 큰 둥근 교차로(차도 4칸) 가운데. 뼈대 큰길이 곁(12칸 안)을 지나면 그 가운데를 지나게 한다
  for (const rd of roadsIn) {
    if (!rd.roundabout || rd.w < 4 || rd.pts.length < 8) continue;
    const xs = rd.pts.map((q) => q[0]), ys = rd.pts.map((q) => q[1]);
    const r = { x: snap((Math.min(...xs) + Math.max(...xs)) / 2), y: snap((Math.min(...ys) + Math.max(...ys)) / 2) };
    if (inb(r.x - X0 - ROT_R - 2, r.y - Y0 - ROT_R - 2) && inb(r.x - X0 + ROT_R + 2, r.y - Y0 + ROT_R + 2) && inZone(r.x, r.y)) rotaries.push(r);
  }
  // 큰 건물 자리(둘레 한 칸 · 앞마당 두 줄)는 길이 비켜 간다(사용자 결정 「제자리, 길이 비켜 감」).
  //   둥근 교차로 둘레(30칸 안)의 빌라는 예외 — 교차로로 드는 큰길이 먼저다(빌라는 C-1이 남은 자리에 다시 놓는다)
  const lmMask = new Uint8Array(CW * CH);
  for (const b of buildingsIn) { const r = lmRect(b); if (!r || r.kind === 'stalls') continue;
    if (r.kind === 'villa' && rotaries.some((q) => Math.abs(r.x + r.w / 2 + X0 - q.x) < 30 && Math.abs(r.y + r.d / 2 + Y0 - q.y) < 30)) continue;
    for (let y = r.y - 1; y < r.y + r.d + 3; y++) for (let x = r.x - 1; x <= r.x + r.w; x++) if (inb(x, y)) lmMask[I(x, y)] = 1; }
  const keepMask = new Uint8Array(CW * CH);      // 통째로 지키는 블록(시장 …) — 격자 골목이 지나가지 않는다
  for (const k of CFG.keep ?? []) for (let y = k.rect[1]; y < k.rect[3]; y++) for (let x = k.rect[0]; x < k.rect[2]; x++) if (inb(x - X0, y - Y0)) keepMask[I(x - X0, y - Y0)] = 1;
  //   시장(네 변 = 둘레 길의 가운데 줄) — 안쪽은 시장 건물 · 통로가 채운다(C-0)
  for (const k of CFG.markets ?? []) for (let y = k.rect[1] + 1; y < k.rect[3]; y++) for (let x = k.rect[0] + 1; x < k.rect[2]; x++) if (inb(x - X0, y - Y0)) keepMask[I(x - X0, y - Y0)] = 1;
  const cellOk = (gx, gy, grid) => { const x = gx - X0, y = gy - Y0; if (!inb(x, y)) return false; const i = I(x, y);
    if (level[i] || base[i] === 'b' || base[i] === 'K' || base[i] === 's' || base[i] === 'p') return false;
    if (base[i] === '~') return !grid && landDist[i] <= 4;                         // 큰길은 좁은 물(다리)을 건넌다 · 격자 골목은 물을 건너지 않는다
    if (lmMask[i] || (grid && (keepMask[i] || deckBand[i]))) return false;
    return base[i] === 'L' || greenSize[i] < (grid ? 160 : 900); };
  // 다리 상판 밑 띠(상판 반폭 + 2칸) — 뼈대 큰길도 격자 골목도 상판과 나란히 겹쳐 놓지 않는다(가로지르는 것은 된다)
  const deckLine = new Uint8Array(CW * CH);
  for (const o of designDecks) { const [[ax, ay], [bx, by]] = o.pts; const R = o.halfW + 2;
    for (let y = Math.min(ay, by) - R; y <= Math.max(ay, by) + R; y++) for (let x = Math.min(ax, bx) - R; x <= Math.max(ax, bx) + R; x++) if (inb(x - X0, y - Y0)) deckLine[I(x - X0, y - Y0)] = ax === bx ? 1 : 2; }
  /** 그 곧은 토막(폭 포함)을 놓을 수 있는가 — `need` = 놓을 수 있는 칸의 비율. 물 위로 8칸 넘게 이어지거나 상판과 나란히 겹치면 못 놓는다 */
  const legOk = (ax, ay, bx, by, grid, need) => { let n = 0, good = 0, wet = 0, along = 0; const horiz = ay === by;
    for (let t = Math.min(horiz ? ax : ay, horiz ? bx : by); t <= Math.max(horiz ? ax : ay, horiz ? bx : by); t++) {
      let w = false;
      for (const k of grid ? [-1, 0] : [-2, 1]) { const gx = horiz ? t : ax + k, gy = horiz ? ay + k : t; const x = gx - X0, y = gy - Y0;
        if (!inb(x, y) || terrain[gy]?.[gx] === undefined) continue;   // 지도 밖은 세지 않는다(가장자리에서 들어오는 큰길 — 지도 밖은 물로 읽힌다)
        n++; if (cellOk(gx, gy, grid)) good++;
        { if (base[I(x, y)] === '~') w = true; if (deckLine[I(x, y)] === (horiz ? 2 : 1)) along++; } }
      wet = w ? wet + 1 : 0; if (wet > 8) return false;
    }
    return along <= 8 && good >= n * need; };
  if (process.env.PLAN_LEG) {                      // 진단 — 그 곧은 토막에서 못 놓는 칸의 까닭(PLAN_LEG="ax,ay,bx,by")
    const [ax, ay, bx, by] = process.env.PLAN_LEG.split(',').map(Number); const why = {}; const horiz = ay === by;
    for (let t = Math.min(horiz ? ax : ay, horiz ? bx : by); t <= Math.max(horiz ? ax : ay, horiz ? bx : by); t++) for (const k of [-2, 1]) {
      const gx = horiz ? t : ax + k, gy = horiz ? ay + k : t, x = gx - X0, y = gy - Y0; if (!inb(x, y) || cellOk(gx, gy, false)) continue; const i = I(x, y);
      const r = level[i] ? 'level' : base[i] !== 'L' && base[i] !== 'g' ? `base ${base[i]}` : lmMask[i] ? 'landmark' : `green ${greenSize[i]}`;
      (why[r] ??= []).push(horiz ? t : gy); }
    console.log('[leg]', process.env.PLAN_LEG, legOk(ax, ay, bx, by, false, 0.9), Object.entries(why).map(([r, l]) => `${r}: ${l.length}칸 (${Math.min(...l)}~${Math.max(...l)})`).join(' · '));
  }
  // ① 구역 안의 옛 길을 걷는다(큰 풀밭 · 산의 오솔길은 둔다). 구역 가장자리에서 끊긴 끝을 적어 둔다
  const cutEnds = [];                             // { x, y, dx, dy, tier } — 구역 안쪽을 향한 끝
  { const kept = [];
    for (const s of segs) {
      const horiz = s.ay === s.by, len = Math.abs(horiz ? s.bx - s.ax : s.by - s.ay), sg = horiz ? Math.sign(s.bx - s.ax) : Math.sign(s.by - s.ay);
      const at = (t) => (horiz ? [s.ax + sg * t, s.ay] : [s.ax, s.ay + sg * t]);
      const trail = (t) => { const [gx, gy] = at(t); const x = gx - X0, y = gy - Y0; return s.tier === 3 && inb(x, y) && (level[I(x, y)] > 0 || (base[I(x, y)] === 'g' && greenSize[I(x, y)] >= 160)); };
      //   물가 길은 물가(물에서 6칸 안)에서만 지킨다 — 물가를 떠나 시가지로 든 꼬리(옛 큰길과 만나던 끝)는 다른 옛 길처럼 걷는다
      const byWater = (t) => { const [gx, gy] = at(t); const x = gx - X0, y = gy - Y0; if (!inb(x, y)) return true; const wd = waterDist[I(x, y)]; return base[I(x, y)] === '~' || (wd >= 0 && wd <= 6); };
      //   344 — `keepCoast`(지역 설정): 이름으로 고르지 않은 지역은 물가(3칸 안)를 따라가는 옛 길을 물가 길로 둔다(항구 · 방파제 길)
      const coastAt = (t) => { if (!CFG.keepCoast || s.tier > 2) return false; const [gx, gy] = at(t); const x = gx - X0, y = gy - Y0; if (!inb(x, y)) return false; const wd = waterDist[I(x, y)]; return wd >= 0 && wd <= 3; };
      const out = (t) => { const [gx, gy] = at(t); return (s.shore && byWater(t)) || coastAt(t) || !inZone(gx, gy) || trail(t); };
      let run = null;
      for (let t = 0; t <= len; t++) {
        const o = out(t) && (t === len || out(Math.min(len, t + 1)) || run !== null);
        if (o && run === null) run = t;
        if ((!o || t === len) && run !== null) {
          const e = o ? t : t - 1;
          if (e > run) { const [ax, ay] = at(run), [bx, by] = at(e); kept.push({ ...s, ax, ay, bx, by, ...(coastAt((run + e) >> 1) ? { coast: true } : {}) });
            if (run > 0 && s.tier <= 2) cutEnds.push({ x: ax, y: ay, dx: horiz ? -sg : 0, dy: horiz ? 0 : -sg, tier: s.tier });
            if (e < len && s.tier <= 2) cutEnds.push({ x: bx, y: by, dx: horiz ? sg : 0, dy: horiz ? 0 : sg, tier: s.tier }); }
          run = null;
        }
      }
      if (len === 0) kept.push(s);
    }
    // 뼈대가 아닌 옛 간선은 동네 길이다(결정 §9-1) — 구역 네모 안에 남은 토막(빈터의 옛 길)도 2칸으로
    for (const s of kept) if (s.tier === 1 && !s.shore && zones.some((r) => inRect(r, (s.ax + s.bx) / 2, (s.ay + s.by) / 2))) s.tier = 2;
    gridStats.dropped = segs.length - kept.length; segs.length = 0; segs.push(...kept); }
  // ② 뼈대 큰길 — 긴 가로세로 토막으로(물가 길은 물가를 따라 잘게)
  const fresh = [];
  const isRot = (x, y) => rotaries.some((r) => r.x === x && r.y === y);
  /** 큰길 한 줄을 둥근 교차로에서 가른다 — 가운데 둘레(14칸 안)의 원래 점은 버리고 가운데 점을 끼운다 */
  const splitAtRotaries = (line) => {
    let parts = [line];
    for (const r of rotaries) for (let pi = 0; pi < parts.length; pi++) {
      const pts = parts[pi]; let bi = -1, bd = 12;
      for (let i = 1; i < pts.length; i++) { const d = distToPolyline(r.x, r.y, [pts[i - 1], pts[i]]); if (d < bd) { bd = d; bi = i; } }
      if (bi < 0) continue;
      const far = (q) => Math.hypot(q[0] - r.x, q[1] - r.y) > 14;
      const head = pts.slice(0, bi).filter(far), tail = pts.slice(bi).filter(far);
      parts.splice(pi, 1, ...(head.length ? [[...head, [r.x, r.y]]] : []), ...(tail.length ? [[[r.x, r.y], ...tail]] : []));
      break;
    }
    return parts;
  };
  // 블록 = 길 안쪽의 땅(사용자 결정 12 × 8칸). 길 가운데에서 가운데까지는 차도 2칸 + 양쪽 보도 2칸을 더한 값이다
  const [BX, BY] = (CFG.block ?? [12, 8]).map((v) => v + 4);
  const boneLines = [];                           // 놓은 큰길 { name, pts } — 끝을 서로 붙일 때 쓴다
  const passesRot = (b) => rotaries.some((r) => distToPolyline(r.x, r.y, b.main) < 12);
  for (const b of [...(CFG.backbone ?? [])].sort((p, q) => passesRot(p) - passesRot(q))) {   // 둥근 교차로를 지나는 큰길은 나중에(다른 큰길을 보고 비켜 놓는다)
    if ((CFG.shore ?? []).includes(b.name)) continue;                 // 물가 길은 위(옛 길 펴기)에서 놓았다
    // 지도 창 안의 가장 긴 구간만
    let best = [], cur = [];
    for (const p of b.main) { if (p[0] >= X0 - 4 && p[1] >= Y0 - 4 && p[0] < X0 + CW + 4 && p[1] < Y0 + CH + 4) cur.push(p); else { if (cur.length > best.length) best = cur; cur = []; } }
    if (cur.length > best.length) best = cur;
    if (best.length < 2) continue;
    // 이미 놓은 큰길과 나란히 바짝(16칸 안) 24칸 넘게 달리는 토막은 놓지 않는다(큰길 둘이 한 블록도 못 되는 틈을 두고 겹친다)
    const hugs = (ax, ay, bx, by) => fresh.some((f) => { if (!f.bone) return false; const fh = f.ay === f.by, h = ay === by; if (fh !== h) return false;
      const gap = h ? Math.abs(f.ay - ay) : Math.abs(f.ax - ax); if (gap === 0 || gap > 16) return false;
      const lo = h ? Math.min(ax, bx) : Math.min(ay, by), hi = h ? Math.max(ax, bx) : Math.max(ay, by), flo = h ? Math.min(f.ax, f.bx) : Math.min(f.ay, f.by), fhi = h ? Math.max(f.ax, f.bx) : Math.max(f.ay, f.by);
      return Math.min(hi, fhi) - Math.max(lo, flo) >= 24; });
    const boneOk = (ax, ay, bx, by) => legOk(ax, ay, bx, by, false, 0.9) && !hugs(ax, ay, bx, by);
    const pts = [];
    for (const part of splitAtRotaries(best)) {
      const q = straighten(part, {
        eps: b.eps ?? 18, minLeg: 40, stepLen: 72,
        snap: (x, y) => (isRot(x, y) ? [x, y] : [snap(x), inZone(x, y) ? Math.round(y / BY) * BY : snap(y)]),
        fixed: isRot, legOk: boneOk, debug: process.env.PLAN_DEBUG === b.name ? (m) => console.log('[link]', m) : undefined,
      });
      pts.push(...(pts.length ? q.slice(1) : q));
    }
    // 짧은 꺾임(24칸 미만)은 편다 — 둥근 교차로에 바짝 붙은 모퉁이는 24칸 밖으로 민다
    if (process.env.PLAN_DEBUG === b.name) console.log('[pre-tidy]', pts.map((q) => q.join(',')).join(' → '));
    tidyLegs(pts, { minJog: 24, fixed: isRot, ref: best, legOk: boneOk, debug: process.env.PLAN_DEBUG === b.name ? (m) => console.log('[tidy]', m) : undefined,
      snapK: (k, v, at) => (k === 1 && inZone(at[0], v) ? Math.round(v / BY) * BY : snap(v)) });
    boneLines.push({ name: b.name, pts });
    for (let i = 1; i < pts.length; i++) if (pts[i - 1][0] !== pts[i][0] || pts[i - 1][1] !== pts[i][1]) fresh.push({ ax: pts[i - 1][0], ay: pts[i - 1][1], bx: pts[i][0], by: pts[i][1], tier: 1, line: 1, bone: b.name });
    gridStats.bone += pts.length - 1;
  }
    // 끝 붙이기 — 다른 큰길 곁(16칸 안)에서 나란히 끝나면 마지막 토막을 그 줄로 옮겨 한 줄로 잇는다(끝이 허공에서 끊기지 않게)
  const weldEnds = (name, pts) => {
    for (const end of [0, pts.length - 1]) {
      if (pts.length < 3) break;
      const E = pts[end], P = pts[end ? end - 1 : 1], Q = pts[end ? end - 2 : 2];
      if (isRot(E[0], E[1]) || isRot(P[0], P[1]) || !inb(E[0] - X0, E[1] - Y0)) continue;
      const k = E[0] === P[0] ? 0 : 1, j = 1 - k;               // k = 토막이 놓인 줄의 좌표(세로 토막이면 x)
      const others = fresh.filter((f) => f.bone && f.bone !== name);
      if (others.some((f) => (f.ay === f.by ? f.ay === E[1] && Math.min(f.ax, f.bx) <= E[0] && Math.max(f.ax, f.bx) >= E[0] : f.ax === E[0] && Math.min(f.ay, f.by) <= E[1] && Math.max(f.ay, f.by) >= E[1]))) continue;
      let hit = null;
      for (const f of others) { const fk = f.ay === f.by ? 1 : 0; if (fk === k) continue;   // 나란한 토막만(fk = 그 토막이 바뀌는 좌표)
        const line = k ? f.ay : f.ax, gap = Math.abs(line - E[k]); if (gap === 0 || gap > 16) continue;
        const flo = k ? Math.min(f.ax, f.bx) : Math.min(f.ay, f.by), fhi = k ? Math.max(f.ax, f.bx) : Math.max(f.ay, f.by);
        if (E[j] < flo - 16 || E[j] > fhi + 16) continue;
        if (!hit || gap < hit.gap) hit = { gap, line, near: Math.max(flo, Math.min(fhi, E[j])) }; }
      if (!hit) {                                              // 나란한 큰길이 없다 — 가던 쪽으로 곧게 뻗어 닿는 큰길(60칸 안)까지 잇는다
        const dx = k === 0 ? 0 : Math.sign(E[0] - P[0]), dy = k === 0 ? Math.sign(E[1] - P[1]) : 0;
        const d = rayHit(E[0], E[1], dx, dy, others, 60);
        if (d > 0 && legOk(E[0], E[1], E[0] + dx * d, E[1] + dy * d, false, 0.8)) { E[0] += dx * d; E[1] += dy * d; }
        continue;
      }
      const E2 = E.slice(), P2 = P.slice(); E2[k] = hit.line; P2[k] = hit.line; E2[j] = hit.near;
      if (legOk(P2[0], P2[1], E2[0], E2[1], false, 0.8) && legOk(Q[0], Q[1], P2[0], P2[1], false, 0.8)) { E[0] = E2[0]; E[1] = E2[1]; P[0] = P2[0]; P[1] = P2[1]; }
    }
  };
  // 큰길을 다 놓은 뒤에 끝을 붙인다(먼저 놓은 큰길의 끝이 나중에 놓은 큰길에 닿게) — 토막은 다시 만든다
  for (const bl of boneLines) weldEnds(bl.name, bl.pts);
  for (let i = fresh.length - 1; i >= 0; i--) if (fresh[i].bone) fresh.splice(i, 1);
  for (const { name, pts } of boneLines) {
    for (let i = 1; i < pts.length; i++) if (pts[i - 1][0] !== pts[i][0] || pts[i - 1][1] !== pts[i][1]) fresh.push({ ax: pts[i - 1][0], ay: pts[i - 1][1], bx: pts[i][0], by: pts[i][1], tier: 1, line: 1, bone: name });
    if (process.env.PLAN_DEBUG) console.log(`[bone] ${name}: ${pts.map((q) => q.join(',')).join(' → ')}`);
  }
  // 둥근 교차로 둘레 네 변 — 그림(여덟모 차도 · 가운데 섬)은 길 칸을 깐 뒤에 찍는다
  const ringSegs = rotaries.flatMap((r) => { const a = r.x - ROT_R, b = r.x + ROT_R, c = r.y - ROT_R, d = r.y + ROT_R;
    return [[a, c, b, c], [a, d, b, d], [a, c, a, d], [b, c, b, d]].map(([ax, ay, bx, by]) => ({ ax, ay, bx, by, tier: 2, line: 0 })); });
  fresh.push(...ringSegs);
  // 시장 둘레 — 네 변에 동네 길(큰길과 겹치는 변은 평면화가 큰길로 합친다)
  for (const k of CFG.markets ?? []) { const [a, c, b, d] = k.rect;
    for (const [ax, ay, bx, by] of [[a, c, b, c], [a, d, b, d], [a, c, a, d], [b, c, b, d]]) if (legOk(ax, ay, bx, by, false, 0.8)) fresh.push({ ax, ay, bx, by, tier: 2, line: 0 }); }
  // ③ 구역마다 어긋난 격자 — 큰길과 나란히 바짝 붙는 줄(6칸 안)은 놓지 않는다(얇은 블록이 생긴다)
  const shoreSegs = segs.filter((q) => q.shore || q.coast);
  const nearBone = (ax, ay, bx, by) => [...fresh, ...shoreSegs].some((f) => { const fh = f.ay === f.by, h = ay === by; if (fh !== h) return false;
    const gap = h ? Math.abs(f.ay - ay) : Math.abs(f.ax - ax); if (gap === 0 || gap > 6) return false;
    const lo = h ? Math.min(ax, bx) : Math.min(ay, by), hi = h ? Math.max(ax, bx) : Math.max(ay, by), flo = h ? Math.min(f.ax, f.bx) : Math.min(f.ay, f.by), fhi = h ? Math.max(f.ax, f.bx) : Math.max(f.ay, f.by);
    return Math.min(hi, fhi) - Math.max(lo, flo) >= 0; });
  for (const z of zones) {
    const g = staggeredGrid(z, BX, BY, (ax, ay, bx, by) => inZone((ax + bx) / 2, (ay + by) / 2) && legOk(ax, ay, bx, by, true, 1) && !nearBone(ax, ay, bx, by));
    gridStats.grid += g.length; fresh.push(...g);
  }
  // ④ 끊긴 끝을 새 길까지 곧게 잇는다 — 구역 가장자리의 끝 + 옛 큰길에 닿아 있던 구역 밖 끝
  const deg0 = degreeMap(segs);
  for (const s of segs) {
    if (s.tier > 2) continue;
    const horiz = s.ay === s.by;
    for (const [x, y, ox, oy] of [[s.ax, s.ay, s.bx, s.by], [s.bx, s.by, s.ax, s.ay]]) {
      if (deg0.get(`${x},${y}`) !== 1 || cutEnds.some((c) => c.x === x && c.y === y)) continue;
      if (!boneWays.some((w) => distToPolyline(x, y, w) < 3)) continue;
      cutEnds.push({ x, y, dx: horiz ? Math.sign(x - ox) : 0, dy: horiz ? 0 : Math.sign(y - oy), tier: s.tier, far: true });
    }
  }
  for (const c of cutEnds) {
    // 가던 쪽으로 먼저, 안 닿으면 좌우로(옛 큰길과 나란하던 길)
    const dirs = [[c.dx, c.dy], ...(c.far ? [[c.dy, c.dx], [-c.dy, -c.dx]] : [])];
    let hit = null;
    for (const [dx, dy] of dirs) { const d = rayHit(c.x, c.y, dx, dy, [...fresh, ...shoreSegs], c.far ? 44 : 20); if (d > 0 && (!hit || d < hit.d)) hit = { d, dx, dy }; if (hit && dx === c.dx && dy === c.dy) break; }
    if (!hit) { gridStats.dead++; continue; }
    const ex = c.x + hit.dx * hit.d, ey = c.y + hit.dy * hit.d;
    if (!legOk(c.x, c.y, ex, ey, false, 0.8)) { gridStats.dead++; continue; }
    fresh.push({ ax: c.x, ay: c.y, bx: ex, by: ey, tier: 2, line: c.tier === 1 ? 1 : 0 }); gridStats.joined++;
  }
  // ⑤ 평면화 — 겹침을 합치고 만나는 자리마다 가른다
  //   + 떠 있는 조각(구역 안 빈터에 남은 옛 길 토막 …)은 던다. 산 · 큰 풀밭의 오솔길은 둔다
  //   둥근 교차로 가운데 네모 안으로 든 줄은 둘레에서 끊는다(둘레 변은 남긴다)
  const clipRot = (list) => list.flatMap((s) => {
    let parts = [s];
    for (const r of rotaries) parts = parts.flatMap((q) => {
      const horiz = q.ay === q.by, c = horiz ? q.ay : q.ax, cc = horiz ? r.y : r.x, m = horiz ? r.x : r.y;
      const lo = Math.min(horiz ? q.ax : q.ay, horiz ? q.bx : q.by), hi = Math.max(horiz ? q.ax : q.ay, horiz ? q.bx : q.by);
      if (Math.abs(c - cc) >= ROT_R || lo >= m + ROT_R || hi <= m - ROT_R) return [q];
      const mk = (a, b) => (horiz ? { ...q, ax: a, bx: b } : { ...q, ay: a, by: b });
      return [...(lo < m - ROT_R ? [mk(lo, m - ROT_R)] : []), ...(hi > m + ROT_R ? [mk(m + ROT_R, hi)] : [])];
    });
    return parts;
  });
  const all = dropFloating(planarize(clipRot([...segs, ...fresh])), 60, (s) => s.tier === 3);
  segs.length = 0; segs.push(...all);
}
// 길 칸 — 0 없음 · 1 큰길(4칸) · 2 동네 길(2칸) · 3 골목(1칸)
const road = new Uint8Array(CW * CH);
const bridged = new Uint8Array(CW * CH);       // 길이 좁은 물을 건넌 칸(다리 · 물길 덮개) — 땅으로 친다
function paintRoad(x, y, tier, force = false) { if (!inb(x, y)) return; const i = I(x, y);
  if (base[i] === '~') { if (!force && (tier === 3 || landDist[i] > 3)) return; bridged[i] = 1; }
  else if (base[i] === 'b' || base[i] === 'K' || level[i]) return; if (!road[i] || tier < road[i]) road[i] = tier; }
const BRIDGE_MAX = 8;                           // 길이 건너는 물 구간(칸) — 이보다 넓으면 다리를 놓지 않는다(큰 다리는 고가가 맡는다)
for (const s of segs) {
  const x0 = Math.min(s.ax, s.bx) - X0, x1 = Math.max(s.ax, s.bx) - X0, y0 = Math.min(s.ay, s.by) - Y0, y1 = Math.max(s.ay, s.by) - Y0;
  const lo = s.tier === 1 ? -2 : s.tier === 2 ? -1 : 0, hi = s.tier === 1 ? 1 : 0;   // 폭: 큰길 −2..+1 · 동네 길 −1..0 · 골목 0
  const horiz = y0 === y1;
  const a0 = (horiz ? x0 : y0) + lo, a1 = (horiz ? x1 : y1) + hi;
  // 길 따라 한 줄씩 — 그 줄(폭 전체)에 물이 있으면 물 줄. 이어진 물 줄이 BRIDGE_MAX 이하면 다리, 넘으면 그 구간은 비운다
  const wetAt = (t) => { for (let k = lo; k <= hi; k++) { const x = horiz ? t : x0 + k, y = horiz ? y0 + k : t; if (inb(x, y) && base[I(x, y)] === '~') return true; } return false; };
  for (let t = a0; t <= a1;) {
    if (!wetAt(t)) { for (let k = lo; k <= hi; k++) paintRoad(horiz ? t : x0 + k, horiz ? y0 + k : t, s.tier); t++; continue; }
    let e = t; while (e <= a1 && wetAt(e)) e++;
    const open = t === a0 || e > a1;            // 토막 끝이 물 위 — 건너편이 없다(잔교가 아니면 놓지 않는다)
    if (!open && e - t <= BRIDGE_MAX && s.tier <= 2) for (let u = t; u < e; u++) for (let k = lo; k <= hi; k++) paintRoad(horiz ? u : x0 + k, horiz ? y0 + k : u, s.tier, true);
    t = e;
  }
}
// 343 — 길 칸이 깔리지 않은 구간(넓은 물 위 · 산 위)은 토막에서 잘라 낸다 — 줄만 남으면 차가 물 위를 달린다
{ const out = [];
  for (const s of segs) {
    const horiz = s.ay === s.by, lo = Math.min(horiz ? s.ax : s.ay, horiz ? s.bx : s.by), hi = Math.max(horiz ? s.ax : s.ay, horiz ? s.bx : s.by);
    const on = (t) => { const x = (horiz ? t : s.ax) - X0, y = (horiz ? s.ay : t) - Y0; return !inb(x, y) || !!road[I(x, y)] || (inb(x - 1, y - 1) && !!road[I(x - 1, y - 1)]); };
    let a = null, bad = 0;
    for (let t = lo; t <= hi; t++) if (!on(t)) bad++;
    if (bad === 0) { out.push(s); continue; }
    for (let t = lo; t <= hi + 1; t++) {
      const good = t <= hi && on(t);
      if (good && a === null) a = t;
      if (!good && a !== null) { if (t - 1 - a >= 4) out.push(horiz ? { ...s, ax: a, bx: t - 1 } : { ...s, ay: a, by: t - 1 }); a = null; }
    }
  }
  segs.length = 0; segs.push(...out); }
// 둥근 교차로 — 여덟모 차도(4칸)와 가운데 섬. 섬은 차도 · 보도가 아니다(풀 · 꽃 · 나무)
const island = new Uint8Array(CW * CH);
if (rotaries.length) for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) {
  const k = rotCell(x, y); if (!k) continue; const i = I(x, y);
  if (base[i] !== 'L' && base[i] !== 'g') continue;
  if (k === 2) { road[i] = 0; island[i] = 1; } else if (!road[i] || road[i] > 1) road[i] = 1;
}
for (const o of designDecks) {
  const R = o.halfW + 2;
  const xs = o.pts.map((p) => p[0]), ys = o.pts.map((p) => p[1]);
  const x0 = Math.max(0, Math.floor(Math.min(...xs) - R) - X0), x1 = Math.min(CW - 1, Math.ceil(Math.max(...xs) + R) - X0);
  const y0 = Math.max(0, Math.floor(Math.min(...ys) - R) - Y0), y1 = Math.min(CH - 1, Math.ceil(Math.max(...ys) + R) - Y0);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (distToLine(x + X0 + 0.5, y + Y0 + 0.5, o.pts) <= R) deckBand[y * CW + x] = 1;
}
// 상판 끝 이음 — 두 칸 폭 ㄱ자(가로 먼저 · 세로 먼저 가운데 물을 덜 지나는 쪽). 끝 둘레(상판 반폭)는 차도로 깐다
for (const k of deckLinks) {
  const ex = k.ex - X0, ey = k.ey - Y0, px = k.px - X0, py = k.py - Y0;
  const run = (x0, y0, x1, y1, fn) => { const dx = Math.sign(x1 - x0), dy = Math.sign(y1 - y0); let x = x0, y = y0; for (;;) { fn(x, y); if (x === x1 && y === y1) break; x += dx; y += dy; } };
  const wet = (hFirst) => { let n = 0; const f = (x, y) => { if (inb(x, y) && base[I(x, y)] === '~') n++; }; if (hFirst) { run(ex, ey, px, ey, f); run(px, ey, px, py, f); } else { run(ex, ey, ex, py, f); run(ex, py, px, py, f); } return n; };
  const hFirst = wet(true) <= wet(false);
  const paint = (x, y, vert) => { for (let t = -1; t <= 0; t++) paintRoad(x + (vert ? t : 0), y + (vert ? 0 : t), 2, true); };
  if (hFirst) { run(ex, ey, px, ey, (x, y) => paint(x, y, false)); run(px, ey, px, py, (x, y) => paint(x, y, true)); k.mid = [k.px, k.ey]; }
  else { run(ex, ey, ex, py, (x, y) => paint(x, y, true)); run(ex, py, px, py, (x, y) => paint(x, y, false)); k.mid = [k.ex, k.py]; }
  for (let y = ey - 3; y <= ey + 2; y++) for (let x = ex - 3; x <= ex + 2; x++) if (inb(x, y) && base[I(x, y)] !== '~' && Math.hypot(x + 0.5 - ex, y + 0.5 - ey) <= 2.6) paintRoad(x, y, 2);
}
for (let i = 0; i < bridged.length; i++) if (bridged[i] && road[i]) base[i] = 'L';
const carriage = (x, y) => inb(x, y) && (road[I(x, y)] === 1 || road[I(x, y)] === 2);
// 보도 — 차도 둘레 한 칸(땅)
const walk = new Uint8Array(CW * CH);
for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) {
  const i = I(x, y);
  if (road[i] || island[i] || base[i] === '~' || base[i] === 'b' || base[i] === 'K' || level[i]) continue;
  if (N8.some(([dx, dy]) => carriage(x + dx, y + dy))) walk[i] = 1;
}
const street = (x, y) => inb(x, y) && (walk[I(x, y)] === 1 || road[I(x, y)] === 3);   // 사람이 다니는 길(건물이 낄 수 있는 쪽)
// 건널목 — 마디(격자점 = 칸 모서리)에서 세 갈래 넘게 만나면 갈래마다 한 줄, 갈림목 네모 바로 바깥 칸에
const decals = [];
{
  const nodes = new Set(); for (const s of segs) { if (s.tier > 2) continue; nodes.add(`${s.ax},${s.ay}`); nodes.add(`${s.bx},${s.by}`); }
  // 그 마디에서 한쪽으로 뻗은 갈래의 반폭(칸) — 0이면 갈래 없음. 마디에서 5칸 떨어진 줄을 본다(갈림목 네모 밖)
  const armHalf = (x, y, dx, dy) => {
    const cx = x + (dx > 0 ? 4 : dx < 0 ? -5 : 0), cy = y + (dy > 0 ? 4 : dy < 0 ? -5 : 0);
    let n = 0; for (let t = -2; t <= 1; t++) if (carriage(cx + (dy ? t : 0), cy + (dx ? t : 0))) n++;
    return n >= 4 ? 2 : n >= 2 ? 1 : 0;
  };
  for (const k of nodes) {
    const [gx, gy] = k.split(',').map(Number); const x = gx - X0, y = gy - Y0;
    if (!inb(x, y)) continue;
    const arms = N4.map(([dx, dy]) => ({ dx, dy, h: armHalf(x, y, dx, dy) })).filter((a) => a.h > 0);
    if (arms.length < 3) continue;
    const boxX = Math.max(1, ...arms.filter((a) => a.dy).map((a) => a.h)), boxY = Math.max(1, ...arms.filter((a) => a.dx).map((a) => a.h));
    for (const a of arms) {
      // 갈래를 가로지르는 한 줄 — 갈림목 네모(가로 ±boxX · 세로 ±boxY) 바로 바깥
      const cx = a.dx > 0 ? x + boxX : a.dx < 0 ? x - boxX - 1 : x, cy = a.dy > 0 ? y + boxY : a.dy < 0 ? y - boxY - 1 : y;
      for (let t = -a.h; t < a.h; t++) { const px = cx + (a.dy ? t : 0), py = cy + (a.dx ? t : 0); if (carriage(px, py)) decals.push({ kind: 'cross', x: px, y: py, dir: a.dx ? 'v' : 'h' }); }
    }
  }
}

// ── C. 필지 — 건물 ──────────────────────────────────────────────────────────────────────────────────────
// 차지 격자: 0 지을 수 있는 땅 · 1 못 짓는 칸(길 · 물 · 구조물) · 2 건물 · 3 건물 둘레(옆 한 칸 · 문 앞 · 통로) · 4 지붕이 덮는 줄(사람이 가려진다 — 길을 내지 않는다)
const occ = new Uint8Array(CW * CH);
for (let i = 0; i < occ.length; i++) occ[i] = base[i] === 'L' && !road[i] && !walk[i] && !level[i] && !deckBand[i] && !island[i] ? 0 : 1;
// 손으로 칠한 타일 그림(patch.tileTex — 섬 사진 타일)이 깔린 칸은 손댄 자리다 — 짓지도 꾸미지도 않는다(재설계 지도는 그 칸을 설계 땅 그림으로 비워 둔다)
const painted = new Uint8Array(CW * CH);
for (const t of patch.tileTex ?? []) { const x = Math.floor(t.tx) - X0, y = Math.floor(t.ty) - Y0; if (inb(x, y)) { painted[I(x, y)] = 1; occ[I(x, y)] = 1; } }
const plaza = new Uint8Array(CW * CH);       // 문 앞 · 가게 앞 띠
const alley = new Uint8Array(CW * CH);       // 안쪽 필지로 들어가는 통로
const buildings = [];
const free = (x, y) => inb(x, y) && occ[I(x, y)] === 0;
const rectFree = (x, y, w, d) => { for (let yy = y; yy < y + d; yy++) for (let xx = x; xx < x + w; xx++) if (!free(xx, yy)) return false; return true; };
/** 벽 높이가 가리는 윗줄 수 — 1층 34칸(아트) · 위층 22칸씩, 타일 한 칸 = 32칸. 3/4 시점이라 지붕이 그만큼 북쪽을 덮는다 */
const roofRows = (floors, kind) => Math.ceil((kind === 'stalls' ? 18 : 34 + (floors - 1) * 22) / 32);
function markRoof(b) {
  const n = roofRows(b.floors, b.kind);
  for (let yy = b.y - n; yy < b.y; yy++) for (let xx = b.x; xx < b.x + b.w; xx++) if (inb(xx, yy) && (occ[I(xx, yy)] === 0 || occ[I(xx, yy)] === 3)) occ[I(xx, yy)] = 4;
  for (let xx = b.x - 1; xx <= b.x + b.w; xx += b.w + 1) for (let yy = b.y - 1; yy < b.y + b.d; yy++) if (free(xx, yy)) occ[I(xx, yy)] = 3;
}
function stamp(b) {
  for (let yy = b.y; yy < b.y + b.d; yy++) for (let xx = b.x; xx < b.x + b.w; xx++) occ[I(xx, yy)] = 2;
  markRoof(b);
  buildings.push(b);
}
/** 지붕이 덮을 윗줄에 사람이 다니는 칸(길 · 보도 · 골목 · 가게 앞 띠)이나 다른 건물이 있는가 — 있으면 그 자리에 세우지 않는다 */
function roofHidesStreet(bx, by, w, floors, kind) {
  const n = roofRows(floors, kind);
  for (let yy = by - n; yy < by; yy++) for (let xx = bx; xx < bx + w; xx++) {
    if (!inb(xx, yy)) continue; const i = I(xx, yy);
    if (road[i] || walk[i] || plaza[i] || alley[i] || occ[i] === 2) return true;     // 다른 건물의 앞면도 가리지 않는다
  }
  return false;
}
function markPlaza(x, y) { if (!inb(x, y)) return; const i = I(x, y); if (occ[i] === 2 || occ[i] === 4 || base[i] !== 'L' || road[i] || walk[i]) return; plaza[i] = 1; if (occ[i] === 0) occ[i] = 3; }

// C-0. 시장(343 — 사용자 결정 §9-3 「큰 시장 건물 + 안쪽 통로」)
//   둘레 길 안쪽의 빈 네모를 띠로 나눈다 — 남쪽부터 [통로 2줄 · 가게 줄 건물 2줄 · 그 지붕이 덮는 2줄]을 되풀이하고,
//   가운데에 남북 통로(3칸)를 낸다. 가게 줄은 파란 골함석 지붕의 트인 가게 칸(3칸씩)이고, 통로 위에는 아케이드 지붕(소품 `arcade` —
//   그 밑에 선 사람은 비쳐 보인다)이 덮인다. 남 · 북 입구에는 시장 문(`mkgate`).
const marketRects = (CFG.markets ?? []).map((m) => ({ name: m.name ?? null, x0: m.rect[0] - X0, y0: m.rect[1] - Y0, x1: m.rect[2] - X0, y1: m.rect[3] - Y0 }));
const marketOf = (x, y) => marketRects.findIndex((m) => x > m.x0 && x < m.x1 && y > m.y0 && y < m.y1);
const marketProps = [];                          // { id, x, y } — 지역 칸(가운데 x · 바닥선 y)
const marketStats = { rows: 0, stalls: 0, taken: 0 };
marketRects.forEach((m, mi) => {
  // 안쪽의 빈 땅 네모 — 가장자리 줄에 못 짓는 칸이 있으면 한 줄씩 줄인다
  let ax = m.x0 + 1, ay = m.y0 + 1, bx = m.x1 - 1, by = m.y1 - 1;
  const rowBad = (y) => { for (let x = ax; x <= bx; x++) if (!free(x, y)) return true; return false; };
  const colBad = (x) => { for (let y = ay; y <= by; y++) if (!free(x, y)) return true; return false; };
  for (let k = 0; k < 24; k++) { let ch = false;
    if (ay < by && rowBad(ay)) { ay++; ch = true; } if (ay < by && rowBad(by)) { by--; ch = true; }
    if (ax < bx && colBad(ax)) { ax++; ch = true; } if (ax < bx && colBad(bx)) { bx--; ch = true; }
    if (!ch) break; }
  const W = bx - ax + 1, D = by - ay + 1;
  if (W < 14 || D < 8 || !rectFree(ax, ay, W, D)) { console.log(`[plan] 시장 ${m.name ?? mi} — 안쪽 빈 땅이 모자라다(${W} × ${D})`); return; }
  const PASS = 3, SIDE = 1, STALL = CFG.marketStall ?? 2;
  const half = Math.floor((W - PASS - SIDE * 2) / 2);
  const lx = ax + SIDE, px = lx + half, rx = px + PASS;
  // 띠 — 남쪽부터. 맨 아래 통로는 보도와 맞닿아 있어 남는 줄 수에 따라 1 ~ 2줄(한 줄이 모자라 띠 하나를 잃지 않게)
  const bands = Math.floor((D + 1) / 6), firstAisle = D - bands * 6 >= 0 ? 2 : 1;
  let top = by + 1;
  for (let n = 0, yb = by; n < bands; n++, yb -= 6) {
    const aisle = n === 0 ? firstAisle : 2;
    if (n === 1 && firstAisle === 1) yb += 1;
    const bldY = yb - aisle - 1; top = bldY - 2;
    for (const x of [lx, rx]) {
      const units = [];
      for (let k = 0; k < half; k += STALL) { const w = half - k < STALL * 2 ? half - k : STALL; units.push({ dx: k, w, kind: 'market', door: (w - 1) >> 1 }); if (w !== STALL) break; }
      stamp({ x, y: bldY, w: half, d: 2, floors: 1, kind: 'market', mode: 'S', market: mi, units, seed: (hash2(x, bldY, 5) * 1e6) | 0 });
      for (let yy = bldY; yy < bldY + 2; yy++) for (let xx = x; xx < x + half; xx++) plaza[I(xx, yy)] = 1;      // 가게 줄 밑도 시장 바닥(트인 앞 아래로 풀이 비치지 않게)
      marketStats.rows++; marketStats.stalls += units.length;
      // 지붕은 겹치지 않게 깐다(겹친 칸은 두 겹이라 더 짙게 보인다) — 세 칸짜리로 채우고 남는 폭은 두 칸짜리로 맞춘다
      if (aisle === 2) {                         // 한 줄 통로(길가 줄)는 지붕 없이 길로 트인다
        const rem = half % 3, twos = rem === 2 ? 1 : rem === 1 ? 2 : 0, threes = (half - twos * 2) / 3;
        let k = 0;
        for (let n = 0; n < threes; n++, k += 3) marketProps.push({ id: 'arcade', x: x + k + 1.5, y: yb + 1 });
        for (let n = 0; n < twos; n++, k += 2) marketProps.push({ id: 'arcade2', x: x + k + 1, y: yb + 1 });
      }
    }
    if (aisle === 2) marketProps.push({ id: 'arcade', x: px + PASS / 2, y: yb + 1 });
  }
  // 둘레 길 안쪽은 모두 시장 바닥(붉은 블록) — 통로 · 틈 · 지붕이 덮는 줄까지(건물 칸은 `markPlaza`가 건너뛴다)
  for (let y = m.y0 + 1; y < m.y1; y++) for (let x = m.x0 + 1; x < m.x1; x++) { if (!inb(x, y)) continue; const i = I(x, y);
    if (occ[i] === 4 && base[i] === 'L' && !road[i] && !walk[i]) plaza[i] = 1; else markPlaza(x, y); }
  marketProps.push({ id: 'mkgate', x: px + PASS / 2, y: by + 1 }, { id: 'mkgate', x: px + PASS / 2, y: Math.max(ay + 1, top) });
});

// C-1. 이름 있는 큰 건물 · 얇은 좌판 줄 — 제자리(윤곽은 네모로)
function landmarkKind(b, w, d) {
  const n = b.name ?? '';
  if (/터미널/.test(n)) return 'terminal';
  if (/경찰|해경|소방|주민센터|우체국/.test(n)) return 'public';
  if (/센터|수협|어시장|시장|활어/.test(n)) return 'market';
  if (Math.min(w, d) <= 2 && Math.max(w, d) >= 6) return 'stalls';
  if (b.kind === 'apartments') return 'villa';
  if (w * d >= 36) return 'hall';
  return null;
}
const FLOORS = { villa: 4, terminal: 2, public: 3 };
for (const b of buildingsIn) {
  const xs = b.pts.map((p) => p[0] - X0), ys = b.pts.map((p) => p[1] - Y0);
  const minx = Math.min(...xs), maxx = Math.max(...xs), miny = Math.min(...ys), maxy = Math.max(...ys);
  if (maxx < 0 || maxy < 0 || minx >= CW || miny >= CH) continue;
  let w = Math.max(2, Math.round(maxx - minx)), d = Math.max(2, Math.round(maxy - miny));
  const kind = landmarkKind(b, w, d);
  if (!kind) continue;
  if (marketOf(Math.round((minx + maxx) / 2), Math.round((miny + maxy) / 2)) >= 0) continue;      // 시장 네모 안 — 시장 건물이 대신한다
  if (kind === 'villa') { w = Math.max(4, Math.min(6, w)); d = 3; }
  if (kind === 'hall') { w = Math.min(w, 10); d = Math.min(d, 6); }
  const bx = Math.round(minx), by = Math.round(miny);
  let placed = null;
  search: for (let r = 0; r <= 3; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
    if (rectFree(bx + dx, by + dy, w, d) && !roofHidesStreet(bx + dx, by + dy, w, FLOORS[kind] ?? 1, kind)) { placed = [bx + dx, by + dy]; break search; }
  }
  if (!placed) continue;
  const floors = FLOORS[kind] ?? 1;
  const nb = { x: placed[0], y: placed[1], w, d, floors, kind, name: b.name ?? null, landmark: true, units: [], seed: (hash2(placed[0], placed[1], 5) * 1e6) | 0 };
  if (kind !== 'stalls') nb.units.push({ dx: Math.floor(w / 2) - 1, w: 2, kind, door: Math.floor(w / 2) });
  stamp(nb);
  if (kind !== 'stalls') for (let xx = nb.x; xx < nb.x + w; xx++) markPlaza(xx, nb.y + d);      // 앞마당 한 줄
}

// C-2. 가게(POI) — 길을 낀 자리에 한 칸씩. 남쪽에 길(가게 앞 띠 한 줄을 사이에 두고) > 옆에 길 > 통로를 내어 붙임
const SPEC = {
  restaurant: { w: [3, 4], d: 2, floors: [1, 2], kind: 'restaurant' },
  cafe: { w: [3, 3], d: 2, floors: [1, 2], kind: 'cafe' },
  shop: { w: [3, 4], d: 2, floors: [1, 1], kind: 'shop' },
  pharmacy: { w: [3, 3], d: 2, floors: [1, 2], kind: 'pharmacy' },
  bank: { w: [4, 4], d: 2, floors: [2, 2], kind: 'bank' },
  lodging: { w: [5, 5], d: 3, floors: [3, 4], kind: 'lodging' },
  fuel: { w: [5, 5], d: 2, floors: [1, 1], kind: 'fuel' },
};
const pois = poisIn.map((p, i) => ({ ...p, i, x: p.tx - X0, y: p.ty - Y0 })).filter((p) => inb(p.x, p.y));
// 343 — 먼저 놓는 순서(사용자 결정 §9-3): ① 이야기에 나오는 가게 ② 길 모퉁이 · 큰길가 가게 ③ 폭이 넓은 가게
//   ① = 이야기 인물이 서는 자리 · 집 · 이야기 장소 · 현장 지점에서 10칸 안의 가게(`data/StoryNpcs.ts`의 이 지역 좌표)
//   ② = 큰길 차도에서 4칸 안, 또는 세 갈래 넘는 갈림목에서 3.5칸 안
const storyPts = (() => {
  if (!CFG.storyRegion) return [];
  const f = path.join(ROOT, 'packages/client-pc/src/data/StoryNpcs.ts');
  if (!fs.existsSync(f)) return [];
  const out = [];
  for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
    if (!line.includes(`regionId: '${CFG.storyRegion}'`)) continue;
    const dr = /dataRegion: '([^']+)'/.exec(line);
    if (dr && dr[1] !== REGION) continue;
    for (const m of line.matchAll(/tx: (\d+), ty: (\d+)/g)) out.push([Number(m[1]) - X0, Number(m[2]) - Y0]);
  }
  return out;
})();
const arterialNear = bfsDist((x, y) => road[I(x, y)] === 1, () => true, 4);
const junctions = [...degreeMap(segs.filter((q) => q.tier <= 2))].filter(([, n]) => n >= 3).map(([k]) => k.split(',').map(Number)).map(([gx, gy]) => [gx - X0, gy - Y0]);
const junctionAt = new Set(junctions.map(([x, y]) => `${x >> 2},${y >> 2}`));
const nearJunction = (p) => { for (let by = (p.y >> 2) - 1; by <= (p.y >> 2) + 1; by++) for (let bx = (p.x >> 2) - 1; bx <= (p.x >> 2) + 1; bx++) if (junctionAt.has(`${bx},${by}`) && junctions.some(([x, y]) => Math.hypot(x - p.x, y - p.y) <= 3.5)) return true; return false; };
const poiRank = (p) => (storyPts.some(([x, y]) => Math.hypot(x - p.x, y - p.y) <= 10) ? 0 : arterialNear[I(p.x, p.y)] >= 0 || nearJunction(p) ? 1 : 2);
const shopPois = pois.filter((p) => SPEC[p.type]).map((p) => ({ ...p, rank: poiRank(p) }))
  .sort((a, b) => (a.rank - b.rank) || (SPEC[b.type].w[0] - SPEC[a.type].w[0]) || (a.y - b.y) || (a.x - b.x));
const stats = { pois: shopPois.length, placed: 0, moved: [], dropped: [], attached: 0, inner: 0, neighbor: 0, split: 0, rank: [0, 0, 0], detail: [] };   // detail = 가게마다 어떻게 놓였나(342 — 환경 변수 PLAN_REPORT=<경로>면 파일로)
for (const p of shopPois) stats.rank[p.rank]++;
/** 가게를 제자리에서 옮기는 한도(칸 — 사용자 결정 6칸 = 30m). 그 안에 자리가 없으면 이웃 건물에 문을 하나 더 낸다 */
const MOVE_MAX = CFG.shopMoveMax ?? 6;
/** 문 앞 칸에서 가장 가까운 길(보도 · 골목 · 가게 앞 띠)까지 — 건물 자리와 물 · 차도는 지나지 않는다. 12칸 안 */
function pathToStreet(sx, sy, lot) {
  const inLot = (x, y) => x >= lot.x - 1 && x <= lot.x + lot.w && y >= lot.y - 4 && y < lot.y + lot.d;
  const prev = new Map(); const q = [[sx, sy]]; prev.set(I(sx, sy), -1);
  for (let h = 0; h < q.length; h++) {
    const [x, y] = q[h];
    if ((x !== sx || y !== sy) && (street(x, y) || plaza[I(x, y)] || alley[I(x, y)])) {
      const out = []; let k = I(x, y);
      while (prev.get(k) !== -1) { k = prev.get(k); out.push([k % CW, (k / CW) | 0]); }
      return out;
    }
    if (prev.size > 400) break;
    for (const [dx, dy] of N4) {
      const nx = x + dx, ny = y + dy; if (!inb(nx, ny)) continue; const k = I(nx, ny);
      if (prev.has(k) || inLot(nx, ny) || occ[k] === 2 || occ[k] === 4 || base[k] !== 'L' || carriage(nx, ny)) continue;
      if (Math.abs(nx - sx) + Math.abs(ny - sy) > 12) continue;
      prev.set(k, I(x, y)); q.push([nx, ny]);
    }
  }
  return null;
}
/** (x, y) = 문 앞 칸. 건물은 그 북쪽 d줄 */
function tryLot(x, y, w, d, mode, floors = 1) {
  const bx = mode === 'E' ? x - (w - 1) : mode === 'W' ? x : x - (w >> 1);
  const by = y - d;
  if (!rectFree(bx, by, w, d)) {
    return null;
  }
  if (roofHidesStreet(bx, by, w, floors, 'lot')) return null;
  // 문 앞 줄 — 가게 앞 띠(다른 건물의 지붕이 덮는 줄이면 문이 가려진다)
  for (let xx = bx; xx < bx + w; xx++) { const i = inb(xx, y) ? I(xx, y) : -1; if (i < 0 || occ[i] === 2 || occ[i] === 4 || base[i] !== 'L' || road[i]) return null; }
  if (mode === 'S') { if (!street(x, y + 1) && !(inb(x, y + 1) && plaza[I(x, y + 1)])) return null; let n = 0; for (let xx = bx; xx < bx + w; xx++) if (street(xx, y + 1)) n++; if (n < w - 1) return null; }
  if (mode === 'E' && !street(bx + w, y)) return null;
  if (mode === 'W' && !street(bx - 1, y)) return null;
  // 문 앞 줄이 이미 다른 건물의 지붕 줄(3)이어도 띠로는 쓸 수 있다 — 다만 바로 아랫줄에 건물이 있으면 지붕에 가린다
  for (let xx = bx; xx < bx + w; xx++) if (inb(xx, y + 1) && occ[I(xx, y + 1)] === 2) return null;
  return { x: bx, y: by, w, d, door: x - bx, mode };
}
/** 맞붙일 수 있는 이웃(같은 아랫줄 · 같은 깊이의 남향 건물)이 바로 옆에 있는가 */
function flushNeighbor(lot) {
  for (const b of buildings) {
    if (b.landmark || b.mode !== 'S' || b.y !== lot.y || b.d !== lot.d || b.w + lot.w > 13) continue;
    if (b.x + b.w === lot.x || lot.x + lot.w === b.x) return b;
  }
  return null;
}
/** @param R 찾는 반경(칸) · @returns 놓았는가(못 놓으면 아무것도 적지 않는다 — 부른 쪽이 이웃 건물에 붙이거나 못 세움으로 적는다) */
function placePoi(p, R = MOVE_MAX) {
  const sp = SPEC[p.type];
  // 시장 네모 안의 가게는 시장의 가게 칸을 차지한다(가까운 빈 칸 — 시장 안에서는 옮김 한도를 두지 않는다)
  const mi = marketOf(p.x, p.y);
  if (mi >= 0) {
    let pick = null;
    for (const b of buildings) { if (b.market !== mi) continue; for (const u of b.units) { if (u.poi !== undefined) continue;
      const dist = Math.hypot(b.x + u.dx + u.door - p.x, b.y + b.d - 1 - p.y); if (!pick || dist < pick.dist) pick = { b, u, dist }; } }
    if (pick) {
      Object.assign(pick.u, { kind: sp.kind, poi: p.i, name: p.name || null, type: p.type });
      stats.placed++; stats.attached++; marketStats.taken++;
      stats.detail.push({ i: p.i, name: p.name || '', type: p.type, x: p.x + X0, y: p.y + Y0, nx: pick.b.x + pick.u.dx + pick.u.door + X0, ny: pick.b.y + pick.b.d + Y0, how: 'market', dist: +pick.dist.toFixed(1) });
      return true;
    }
  }
  // 큰 건물(시장 · 터미널 …) 안이나 바로 옆의 가게는 그 건물의 한 칸이다
  //   344 — 문 앞 줄이 지도 맨 아랫줄(또는 밖)인 건물에는 붙이지 않는다(닿을 수 없다 — 여수 다모어횟집 · 돌산회명거)
  const host = buildings.find((b) => b.landmark && b.kind !== 'stalls' && b.y + b.d + Y0 < R0 + H - 1 && p.x >= b.x - 2 && p.x < b.x + b.w + 2 && p.y >= b.y - 2 && p.y < b.y + b.d + 2);
  const hostU = host && host.units.find((q) => q.poi === undefined);
  if (host && (hostU || host.w >= (host.units.length + 1) * 3)) {
    if (hostU) { hostU.poi = p.i; hostU.name = p.name || null; hostU.type = p.type; }
    else host.units.push({ dx: 0, w: 2, kind: sp.kind, door: Math.max(1, Math.min(host.w - 2, p.x - host.x)), poi: p.i, name: p.name || null, type: p.type });
    stats.placed++; stats.attached++;
    stats.detail.push({ i: p.i, name: p.name || '', type: p.type, x: p.x + X0, y: p.y + Y0, how: 'host', dist: 0 });
    return true;
  }
  // 344 — 가게가 빽빽한 거리(둘레 10칸 안 가게 14곳 넘게 — 여수 구도심 · 서귀포 시장 길)는 2칸 폭 가게(줄 건물로 붙는다)
  const dense = sp.kind !== 'lodging' && sp.kind !== 'fuel' && sp.kind !== 'bank' && shopPois.filter((q) => Math.abs(q.x - p.x) <= 10 && Math.abs(q.y - p.y) <= 10).length > 14;
  const w = dense ? 2 : sp.w[0] + Math.floor(hash2(p.x, p.y, 1) * (sp.w[1] - sp.w[0] + 1));
  const floors = sp.floors[0] + Math.floor(hash2(p.x, p.y, 2) * (sp.floors[1] - sp.floors[0] + 1));
  let best = null;
  for (let y = Math.max(1, p.y - R); y <= Math.min(CH - 2, p.y + R); y++) for (let x = Math.max(1, p.x - R); x <= Math.min(CW - 2, p.x + R); x++) {
    const dist = Math.hypot(x - p.x, y - 1 - p.y);
    if (dist > R || (best && dist - 1.5 >= best.cost)) continue;
    for (const mode of ['S', 'E', 'W']) {
      // 맞붙는 자리(둘레 칸 3)는 rectFree가 막는다 — 남향 줄 건물끼리는 옆 둘레 칸을 잠깐 풀어 본다
      let lot = tryLot(x, y, w, sp.d, mode, floors);
      let flush = null;
      if (!lot && mode === 'S') {
        const bx = x - (w >> 1), by = y - sp.d;
        const side = buildings.find((b) => !b.landmark && b.mode === 'S' && b.y === by && b.d === sp.d && (b.x + b.w === bx || bx + w === b.x) && b.w + w <= 13);
        if (side) {
          const held = [];
          for (let yy = by; yy < by + sp.d; yy++) for (let xx = bx; xx < bx + w; xx++) if (inb(xx, yy) && occ[I(xx, yy)] === 3) { held.push(I(xx, yy)); occ[I(xx, yy)] = 0; }
          lot = tryLot(x, y, w, sp.d, mode, Math.max(floors, side.floors));
          for (const i of held) occ[i] = 3;
          if (lot) flush = side;
        }
      }
      if (!lot) continue;
      const cost = dist + (mode === 'S' ? 0 : 2.5) - (flush ? 1.5 : 0);
      if (!best || cost < best.cost) best = { cost, lot, flush, dist };
    }
  }
  // 길가에 자리가 없으면 안쪽 필지 — 문 앞에서 가까운 길까지 통로(골목 바닥)를 낸다
  const RI = Math.min(R, 9);
  if (!best || best.cost > 9) {
    for (let y = Math.max(2, p.y - RI); y <= Math.min(CH - 3, p.y + RI); y++) for (let x = Math.max(2, p.x - RI); x <= Math.min(CW - 3, p.x + RI); x++) {
      const dist = Math.hypot(x - p.x, y - 1 - p.y);
      if (dist > RI || (best && dist + 3 >= best.cost)) continue;
      const lot = tryLot(x, y, w, sp.d, 'I', floors);
      if (!lot) continue;
      const path = pathToStreet(x, y, lot);
      if (!path) continue;
      const cost = dist + 3 + path.length * 0.4;
      if (!best || cost < best.cost) best = { cost, lot, flush: null, dist, path };
    }
  }
  if (!best) return false;
  const { lot, flush } = best;
  if (best.path) { for (const [qx, qy] of best.path) { const i = I(qx, qy); alley[i] = 1; if (occ[i] === 0) occ[i] = 3; } stats.inner++; }
  const unit = { dx: 0, w: lot.w, kind: sp.kind, door: lot.door, poi: p.i, name: p.name || null, type: p.type };
  if (flush) {
    // 줄 건물에 한 칸 붙인다
    for (let yy = lot.y; yy < lot.y + lot.d; yy++) for (let xx = lot.x; xx < lot.x + lot.w; xx++) occ[I(xx, yy)] = 2;
    if (lot.x < flush.x) { for (const u of flush.units) u.dx += lot.w; flush.x = lot.x; unit.dx = 0; flush.units.unshift(unit); } else { unit.dx = flush.w; flush.units.push(unit); }
    flush.w += lot.w; flush.floors = Math.max(flush.floors, floors);
    markRoof(flush);
    stats.attached++;
  } else {
    stamp({ x: lot.x, y: lot.y, w: lot.w, d: lot.d, floors, kind: sp.kind, mode: lot.mode, units: [unit], seed: (hash2(lot.x, lot.y, 5) * 1e6) | 0 });
  }
  const fy = lot.y + lot.d;
  if (lot.mode === 'S' || lot.mode === 'I') for (let xx = lot.x; xx < lot.x + lot.w; xx++) markPlaza(xx, fy);
  else { markPlaza(lot.x + lot.door, fy); for (let xx = lot.x; xx < lot.x + lot.w; xx++) if (free(xx, fy)) occ[I(xx, fy)] = 3; }
  stats.placed++;
  if (best.dist > 6) stats.moved.push(`${p.name || p.type} ${best.dist.toFixed(1)}칸`);
  stats.detail.push({ i: p.i, name: p.name || '', type: p.type, x: p.x + X0, y: p.y + Y0, nx: lot.x + lot.door + X0, ny: fy + Y0, how: best.path ? 'inner' : flush ? 'row' : 'own', mode: lot.mode, dist: +best.dist.toFixed(1) });
  return true;
}
const deferred = shopPois.filter((p) => !placePoi(p));     // 한도 안에 자리가 없는 가게 — 집을 다 지은 뒤 이웃 건물에 붙인다(아래 C-5)

// C-3. 살림집 · 상가주택 — 길을 낀 자리는 거의 채운다(사용자 결정: 「길가는 채우고 안쪽은 마당」).
//   남쪽에 길이 있는 자리가 먼저, 옆에 길이 있는 자리는 절반쯤. 건물 사이는 한 칸씩 띈다(사이로 안마당이 보인다)
const FILL = Number(process.env.TOWN_FILL ?? 0.85);
for (let y = 3; y < CH - 2; y++) for (let x = 2; x < CW - 2; x++) {
  const h = hash2(x, y, 9);
  for (const mode of ['S', 'E', 'W']) {
    if (h > (mode === 'S' ? FILL : FILL * 0.5)) continue;
    const w = 3 + (hash2(x, y, 10) < 0.45 ? 1 : 0);
    const floors = hash2(x, y, 11) < 0.3 ? 2 : 1;
    const lot = tryLot(x, y, w, 2, mode, floors);
    if (!lot) continue;
    stamp({ x: lot.x, y: lot.y, w: lot.w, d: lot.d, floors, kind: 'house', mode, units: [{ dx: 0, w: lot.w, kind: 'house', door: lot.door }], seed: (hash2(lot.x, lot.y, 5) * 1e6) | 0 });
    markPlaza(lot.x + lot.door, lot.y + lot.d);
    for (let xx = lot.x; xx < lot.x + lot.w; xx++) if (free(xx, lot.y + lot.d)) occ[I(xx, lot.y + lot.d)] = 3;
    break;
  }
}

// C-4. 길 남쪽 자리 — 지붕이 보도를 가리지 않게 두 줄 물러 앉고(앞마당), 문은 남쪽 · 옆으로 돌아 들어가는 통로를 낸다.
//   길에서 보면 지붕 뒷면이 보이는 집들이다(탑다운 마을의 길 남쪽 줄)
const streetNear = bfsDist((x, y) => street(x, y), (x, y) => base[I(x, y)] === 'L' && !road[I(x, y)], 7);
for (let y = 4; y < CH - 3; y++) for (let x = 3; x < CW - 3; x++) {
  const sd = streetNear[I(x, y)];
  if (sd < 2 || sd > 6 || hash2(x, y, 12) > FILL * 0.16) continue;
  const w = 3 + (hash2(x, y, 10) < 0.45 ? 1 : 0);
  const lot = tryLot(x, y, w, 2, 'I', 1);
  if (!lot) continue;
  const path = pathToStreet(x, y, lot);
  if (!path || path.length > 8) continue;
  for (const [qx, qy] of path) { const i = I(qx, qy); alley[i] = 1; if (occ[i] === 0) occ[i] = 3; }
  stamp({ x: lot.x, y: lot.y, w: lot.w, d: lot.d, floors: 1, kind: 'house', mode: 'I', units: [{ dx: 0, w: lot.w, kind: 'house', door: lot.door }], seed: (hash2(lot.x, lot.y, 5) * 1e6) | 0 });
  markPlaza(lot.x + lot.door, lot.y + lot.d);
  for (let xx = lot.x; xx < lot.x + lot.w; xx++) if (free(xx, lot.y + lot.d)) occ[I(xx, lot.y + lot.d)] = 3;
}

// C-5. 한도 안에 제 자리를 못 잡은 가게 — 이웃 건물에 문을 하나 더 낸다(사용자 결정 §9-3 「이웃 건물에 문 하나 더」 · 건물 없는 가게는 두지 않는다)
//   ① 살림집이면 그 집 1층이 가게가 된다(상가주택) ② 가게 건물이면 넓은 칸(4칸 이상)을 둘로 갈라 한 칸을 낸다 ③ 큰 건물은 문을 하나 더
//   가까운 건물부터. 14칸 안에 붙일 건물도 없으면 그때 못 세움으로 적는다.
function attachPoi(p, R = 14) {
  const sp = SPEC[p.type];
  const frontOk = (x, y) => inb(x, y) && occ[I(x, y)] !== 2 && occ[I(x, y)] !== 4 && base[I(x, y)] === 'L' && !carriage(x, y);
  let best = null;
  const offer = (c) => { if (c.dist <= R && (!best || c.dist + c.bias < best.dist + best.bias)) best = c; };
  for (const b of buildings) {
    if (b.kind === 'stalls' || b.y + b.d + Y0 >= R0 + H - 1 || Math.abs(b.x + b.w / 2 - p.x) > R + 6 || Math.abs(b.y + b.d - p.y) > R + 2) continue;
    const fy = b.y + b.d;
    const dOf = (doorX) => Math.hypot(doorX - p.x, fy - 1 - p.y);
    if (b.landmark) {
      if (b.w < (b.units.length + 1) * 3) continue;
      const used = b.units.map((u) => u.dx + u.door);
      for (let k = 1; k <= b.w - 2; k++) if (used.every((q) => Math.abs(q - k) >= 2) && frontOk(b.x + k, fy)) offer({ b, how: 'door', door: k, dist: dOf(b.x + k), bias: 0.5 });
      continue;
    }
    b.units.forEach((u, ui) => {
      if (b.market !== undefined) { if (u.poi === undefined) offer({ b, how: 'stall', ui, dist: dOf(b.x + u.dx + u.door), bias: 0 }); return; }
      if (u.poi === undefined && u.kind === 'house') { if (frontOk(b.x + u.dx + u.door, fy)) offer({ b, how: 'house', ui, dist: dOf(b.x + u.dx + u.door), bias: 0 }); return; }
      if (u.w < 4) return;
      const w1 = u.w >> 1, left = u.door >= w1;                          // 새 칸이 왼쪽 반인가(옛 문이 오른쪽 반에 있으면)
      const nd = left ? Math.min(1, w1 - 1) : Math.min(1, u.w - w1 - 1), ndx = u.dx + (left ? 0 : w1);
      if (frontOk(b.x + ndx + nd, fy)) offer({ b, how: 'split', ui, w1, left, ndx, nd, dist: dOf(b.x + ndx + nd), bias: 1 });
    });
  }
  if (!best) return false;
  const { b } = best; const fy = b.y + b.d;
  const unit = { dx: 0, w: 2, kind: sp.kind, door: 0, poi: p.i, name: p.name || null, type: p.type };
  if (best.how === 'stall') { const u = b.units[best.ui]; Object.assign(unit, { dx: u.dx, w: u.w, door: u.door }); b.units[best.ui] = unit; marketStats.taken++; }
  else if (best.how === 'house') {
    const u = b.units[best.ui]; Object.assign(unit, { dx: u.dx, w: u.w, door: u.door }); b.units[best.ui] = unit;
    if (b.units.length === 1) b.kind = sp.kind;
    for (let xx = b.x + unit.dx; xx < b.x + unit.dx + unit.w; xx++) markPlaza(xx, fy);
  } else if (best.how === 'split') {
    const u = b.units[best.ui];
    if (best.left) { Object.assign(unit, { dx: u.dx, w: best.w1, door: best.nd }); u.door -= best.w1; u.dx += best.w1; u.w -= best.w1; b.units.splice(best.ui, 0, unit); }
    else { Object.assign(unit, { dx: best.ndx, w: u.w - best.w1, door: best.nd }); u.w = best.w1; b.units.splice(best.ui + 1, 0, unit); }
    markPlaza(b.x + unit.dx + unit.door, fy); stats.split++;
  } else { Object.assign(unit, { dx: 0, w: 2, door: best.door }); b.units.push(unit); markPlaza(b.x + best.door, fy); }
  stats.placed++; stats.neighbor++;
  if (best.dist > MOVE_MAX) stats.moved.push(`${p.name || p.type} ${best.dist.toFixed(1)}칸`);
  stats.detail.push({ i: p.i, name: p.name || '', type: p.type, x: p.x + X0, y: p.y + Y0, nx: b.x + unit.dx + unit.door + X0, ny: fy + Y0, how: `neighbor-${best.how}`, dist: +best.dist.toFixed(1) });
  return true;
}
for (const p of deferred) {
  //   가게가 빽빽한 거리(여수 구도심 · 서귀포)는 둘레 건물이 다 차므로 더 멀리까지 이웃 건물을 찾는다(마지막 40칸)
  if (attachPoi(p) || placePoi(p, 14) || placePoi(p, 24) || attachPoi(p, 40) || placePoi(p, 40) || attachPoi(p, 80) || attachPoi(p, 160)) continue;      // 마지막은 더 멀리(건물 없는 가게를 남기지 않는다)
  stats.dropped.push(p.name || p.type); stats.detail.push({ i: p.i, name: p.name || '', type: p.type, x: p.x + X0, y: p.y + Y0, how: 'dropped', dist: -1 });
}

// 방파제 덩어리 — 피복이 테트라포드인가 사석인가. 손 지정(patch.armor)이 먼저, 없으면 크기로(60칸 넘으면 테트라포드)
const bwTetra = new Uint8Array(CW * CH);
{
  const seen = new Uint8Array(CW * CH);
  for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) {
    if (base[I(x, y)] !== 'b' || seen[I(x, y)]) continue;
    const cells = [[x, y]]; seen[I(x, y)] = 1;
    for (let h = 0; h < cells.length; h++) for (const [dx, dy] of N8) { const nx = cells[h][0] + dx, ny = cells[h][1] + dy; if (inb(nx, ny) && base[I(nx, ny)] === 'b' && !seen[I(nx, ny)]) { seen[I(nx, ny)] = 1; cells.push([nx, ny]); } }
    const spec = (patch.armor ?? []).find((a) => cells.some(([cx, cy]) => Math.abs(cx + X0 - a.tx) <= 2 && Math.abs(cy + Y0 - a.ty) <= 2));
    const tetra = spec ? spec.kind === 'tetrapod' : cells.length >= 60;
    if (tetra) for (const [cx, cy] of cells) bwTetra[I(cx, cy)] = 1;
  }
}

// ── D. 땅 입히기 ────────────────────────────────────────────────────────────────────────────────────────
// '~' 깊은 물 · '-' 얕은 물 · 's' 모래 · 'k' 갯바위 · 'q' 항만 바닥 · 'b' 방파제 상판 · 't' 테트라포드
// 'a' 차도 · 'v' 보도 · 'y' 골목 · 'z' 가게 앞 띠(붉은 블록) · 'g' 풀 · 'd' 흙 마당 · 'P' 주차장
const ground = new Array(CW * CH);
const quayShore = new Uint8Array(CW * CH);
// 물가가 사람이 쌓은 안벽인가 — 같은 쪽으로 물에 닿은 칸이 곧게 6칸 넘게 이어지면 안벽, 들쭉날쭉하면 갯바위
for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) {
  const i = I(x, y);
  if (base[i] !== 'L' || waterDist[i] !== 1) continue;
  for (const [dx, dy] of N4) {
    if (!isWater(x + dx, y + dy)) continue;
    let run = 1;
    for (const s2 of [1, -1]) for (let t = 1; t < 12; t++) { const xx = x + (dy ? t * s2 : 0), yy = y + (dx ? t * s2 : 0); if (inb(xx, yy) && base[I(xx, yy)] !== '~' && isWater(xx + dx, yy + dy)) run++; else break; }
    if (run >= 6) { quayShore[i] = 1; break; }
  }
}
// 항만 구역 — 안벽에서 길 · 보도를 건너지 않고 닿는 땅. 6칸까지는 항만 바닥, 14칸까지는 바닥과 잔디 섬이 섞인다
const apron = bfsDist((x, y) => base[I(x, y)] === 'p' || quayShore[I(x, y)] === 1, (x, y) => base[I(x, y)] === 'L' && !road[I(x, y)] && !walk[I(x, y)], 14);
const yardAt = (x, y) => { const d = apron[I(x, y)]; if (d < 0) return false; if (d <= 6) return true; return hash2(Math.floor((x + X0) / 5), Math.floor((y + Y0) / 4), 46) < 0.55; };
for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) {
  const i = I(x, y); const b = base[i];
  let g;
  if (b === '~') g = landDist[i] > 0 && landDist[i] <= 2 ? '-' : '~';
  else if (b === 'b') g = N8.some(([dx, dy]) => isWater(x + dx, y + dy)) ? (bwTetra[i] ? 't' : 'k') : 'b';
  else if (b === 'K') g = 'k';
  else if (road[i] === 1 || road[i] === 2) g = 'a';
  else if (road[i] === 3) g = b === 'p' ? 'q' : 'y';
  else if (b === 'p') g = 'q';
  else if (walk[i]) g = 'v';
  else if (b === 's') g = 's';
  else if (b === 'g' || level[i] || island[i]) g = 'g';
  else if (plaza[i]) g = 'z';
  else if (alley[i]) g = 'y';
  else if (yardAt(x, y)) g = 'q';
  else if (waterDist[i] === 1 || waterDist[i] === 2) g = 'k';
  else if (waterDist[i] === 3 && hash2(x, y, 3) < 0.45) g = 'k';
  else g = 'g';
  ground[i] = g;
}
// 방파제가 통째로 테트라포드가 되지 않게 — 폭 3칸 이상이면 가운데는 상판
// (이미 위에서 물에 닿는 칸만 't') · 살림집 뒤 한 줄은 흙 마당
for (const b of buildings) {
  if (b.kind !== 'house') continue;
  for (let xx = b.x; xx < b.x + b.w; xx++) { const i = inb(xx, b.y - 1) ? I(xx, b.y - 1) : -1; if (i >= 0 && ground[i] === 'g') ground[i] = 'd'; }
}
// 풀밭 한가운데의 맨땅 얼룩(사람이 다녀 닳은 자리) — 굵은 무늬로 드문드문
for (let y = 1; y < CH - 1; y++) for (let x = 1; x < CW - 1; x++) {
  const i = I(x, y);
  if (ground[i] !== 'g' || occ[i] === 2 || base[i] === 'g') continue;
  const big = hash2(Math.floor((x + X0) / 7), Math.floor((y + Y0) / 5), 47);
  if (big > 0.86 && hash2(x, y, 48) < 0.8 && N4.every(([dx, dy]) => { const g = ground[I(x + dx, y + dy)]; return g === 'g' || g === 'd'; })) ground[i] = 'd';
}
// 텃밭 — 블록 안쪽(길 · 건물에서 두 칸 넘게 떨어진 풀밭)에 3 × 2칸 밭을 드문드문
const gardens = [];
for (let y = 3; y < CH - 4; y++) for (let x = 3; x < CW - 5; x++) {
  if (hash2(Math.floor((x + X0) / 6), Math.floor((y + Y0) / 5), 55) > 0.6 || (x + X0) % 6 !== 1 || (y + Y0) % 5 !== 2) continue;
  let ok = true;
  for (let yy = y - 1; yy <= y + 2 && ok; yy++) for (let xx = x - 1; xx <= x + 3 && ok; xx++) { const i = I(xx, yy); ok = ground[i] === 'g' && occ[i] !== 2 && occ[i] !== 4 && base[i] !== 'g' && !level[i] && !deckBand[i] && !painted[i]; }   // 상판 밑 · 손으로 칠한 섬에는 밭을 두지 않는다
  if (!ok) continue;
  for (let yy = y; yy < y + 2; yy++) for (let xx = x; xx < x + 3; xx++) { ground[I(xx, yy)] = 'd'; occ[I(xx, yy)] = 3; }
  gardens.push([x, y]);
}
// 외톨이 풀 칸 정리 — 풀 이웃이 하나 이하인 칸은 둘레의 단단한 바닥을 따른다
for (let pass = 0; pass < 2; pass++) for (let y = 1; y < CH - 1; y++) for (let x = 1; x < CW - 1; x++) {
  const i = I(x, y); if (ground[i] !== 'g' || occ[i] === 2) continue;
  const nb = N4.map(([dx, dy]) => ground[I(x + dx, y + dy)]);
  if (nb.filter((c) => c === 'g' || c === 'd' || c === 'k').length > 1) continue;
  const hard = nb.find((c) => c === 'z') ?? nb.find((c) => c === 'q') ?? nb.find((c) => c === 'v');
  if (hard) ground[i] = hard;
}
// 주차장 — 큰 건물(터미널 · 시장 · 공공 · 빌라 · 숙소 · 창고 · 은행) 옆 · 앞의 빈 땅 네모 하나씩. 항만 바닥도 되지만 물가 4칸은 비운다(낚시 자리 · 계선주)
{
  const always = new Set(['terminal', 'market', 'public']);
  const maybe = new Set(['villa', 'lodging', 'hall', 'bank']);
  const gardenAt = new Set(); for (const [gx, gy] of gardens) for (let yy = gy; yy < gy + 2; yy++) for (let xx = gx; xx < gx + 3; xx++) gardenAt.add(I(xx, yy));
  const lotOk = (x, y) => {
    if (!inb(x, y)) return false; const i = I(x, y); const g = ground[i];
    if (gardenAt.has(i)) return false;
    if (g !== 'g' && g !== 'd' && g !== 'q') return false;
    if (occ[i] === 2 || occ[i] === 4 || level[i] || road[i] || walk[i] || plaza[i] || alley[i] || deckBand[i] || painted[i]) return false;
    return !(waterDist[i] >= 0 && waterDist[i] < 4);
  };
  for (const b of buildings) {
    if (!always.has(b.kind) && !(maybe.has(b.kind) && b.w >= 5 && hash2(b.x, b.y, 58) < 0.6)) continue;
    const cand = [];
    for (const pw of [7, 5]) cand.push([b.x + b.w + 1, b.y + b.d - 4, pw], [b.x - pw - 1, b.y + b.d - 4, pw], [b.x + b.w + 2, b.y + b.d - 5, pw], [b.x, b.y + b.d + 2, pw], [b.x + b.w - pw, b.y + b.d + 2, pw]);
    for (const [px, py, pw] of cand) {
      const ph = 4; let ok = true;
      for (let yy = py; yy < py + ph && ok; yy++) for (let xx = px; xx < px + pw && ok; xx++) ok = lotOk(xx, yy);
      if (!ok) continue;
      for (let yy = py; yy < py + ph; yy++) for (let xx = px; xx < px + pw; xx++) { ground[I(xx, yy)] = 'P'; occ[I(xx, yy)] = 3; }
      decals.push({ kind: 'parking', x: px, y: py, w: pw, h: ph });
      break;
    }
  }
}

// D-2. 다리 밑(343 — 사용자 결정 §9-2 「고가 그대로 · 밑은 쉼터」 · 「주차장 · 좌판 줄 · 그늘 쉼터」 · 「두 끝 + 마을 쪽 계단」)
//   상판이 땅 위를 길게(18칸 넘게) 지나는 구간의 밑을 셋으로 나눈다 — 주차장 · 그늘 쉼터 · 좌판(포장마차) 줄.
//   한쪽 두 칸은 물건 자리, 다른 쪽 두 칸은 걷는 길로 비운다. 쉼터 옆(마을 쪽)에 상판으로 오르는 옆 계단을 놓고, 그 앞 차도에 건널목을 긋는다.
const deckProps = [];                            // { id, x, y, … } — 지역 칸
const deckStats = { runs: 0, parking: 0, rest: 0, stalls: 0, stairs: 0 };
for (const o of designDecks) {
  const [[ax, ay], [bx, by]] = o.pts; const vert = ax === bx;
  const c = (vert ? ax - X0 : ay - Y0), lo = Math.min(vert ? ay : ax, vert ? by : bx) - (vert ? Y0 : X0), hi = Math.max(vert ? ay : ax, vert ? by : bx) - (vert ? Y0 : X0);
  const hw = Math.round(o.halfW);
  const cell = (t, k) => (vert ? [c + k, t] : [t, c + k]);            // k = 가운데 줄에서 옆으로(−hw … hw−1)
  const landAt = (t) => { for (let k = -hw; k < hw; k++) { const [x, y] = cell(t, k); if (!inb(x, y)) return false; const i = I(x, y);
    if (base[i] !== 'L' || road[i] || walk[i] || occ[i] === 2 || level[i] || (waterDist[i] >= 0 && waterDist[i] < 2)) return false; } return true; };
  const END = 7;                                 // 경사로(밑으로 못 지나는 높이) — 두 끝 7칸은 뺀다
  for (let t = lo + END; t <= hi - END; t++) {
    if (!landAt(t)) continue;
    let e = t; while (e + 1 <= hi - END && landAt(e + 1)) e++;
    const n = e - t + 1;
    if (n >= 18) {
      deckStats.runs++;
      const zones = n >= 34 ? ['parking', 'rest', 'stalls'] : n >= 24 ? ['rest', 'stalls'] : ['rest'];
      const zl = Math.floor(n / zones.length);
      zones.forEach((kind, zi) => {
        const z0 = t + zi * zl, z1 = zi === zones.length - 1 ? e : z0 + zl - 1;
        const g = kind === 'parking' ? 'P' : kind === 'rest' ? 'y' : 'z';
        for (let u = z0; u <= z1; u++) for (let k = -hw; k < hw; k++) { const [x, y] = cell(u, k); ground[I(x, y)] = g; }
        deckStats[kind]++;
        if (kind === 'parking') {
          // 차 한 줄(두 칸 깊이) + 드나드는 두 칸을 되풀이 — 세로 상판일 때만 주차 칸을 긋는다(차는 위를 본다)
          if (vert) for (let u = z0; u + 3 <= z1; u += 4) decals.push({ kind: 'parking', x: c - hw, y: u, w: hw * 2, h: 4 });
        } else if (kind === 'rest') {
          // 그늘 쉼터 — 한쪽에 긴 의자 · 화분 · 자판기 · 쓰레기통
          const [x0, y0] = cell(z0, -hw);
          deckProps.push({ id: 'vending', x: x0 + 0.5, y: y0 + 0.9 });
          for (let u = z0 + 2, m = 0; u <= z1 - 1; u += 2, m++) { const [x, y] = cell(u, -hw); deckProps.push(m % 3 === 2 ? { id: 'pot', x: x + 0.5, y: y + 0.6 } : { id: 'bench', x: x + 0.5, y: y + 0.8 }); }
          const [tx, ty] = cell(z1, -hw); deckProps.push({ id: 'trash', x: tx + 0.5, y: ty + 0.9 });
          // 마을 쪽 옆 계단 — 쉼터 가운데. 땅이 더 넓은 쪽이 마을 쪽이다
          const sm = (z0 + z1 + 1) / 2;
          const landSide = (sg) => { let m = 0; for (let k = 1; k <= 14; k++) { const [x, y] = cell(Math.floor(sm), sg > 0 ? hw - 1 + k : -hw - k); if (inb(x, y) && base[I(x, y)] === 'L') m++; } return m; };
          // 진행 방향(첫 점 → 끝 점)의 왼쪽이 +: 세로 상판을 아래로 가면 왼쪽 = 동쪽(+x), 가로 상판을 오른쪽으로 가면 왼쪽 = 북쪽(−y)
          const fwd = (vert ? by - ay : bx - ax) > 0 ? 1 : -1;
          const plus = landSide(1) >= landSide(-1);                   // 칸 좌표가 커지는 쪽(동 · 남)에 놓는가
          const side = (vert ? (plus ? 1 : -1) : (plus ? -1 : 1)) * fwd;
          // 두 끝에서 먼(20칸 넘게) 구간에만 — 끝단 곁에는 놓지 않는다(끝에서 오르면 된다). 상판 하나에 하나
          if (Math.min(sm - lo, hi - sm) >= 20 && !o.stairs?.length) {
            (o.stairs ??= []).push({ s: +(fwd > 0 ? sm - lo : hi - sm).toFixed(2), side });
            deckStats.stairs++;
            // 계단 발치 앞 차도에 건널목 두 줄 · 그 둘레는 소품을 비운다
            for (const u of [Math.floor(sm) - 1, Math.floor(sm)]) for (let k = 1; k <= 4; k++) {
              const [x, y] = cell(u, plus ? hw - 1 + k : -hw - k); if (!inb(x, y)) continue;
              if (carriage(x, y)) decals.push({ kind: 'cross', x, y, dir: vert ? 'h' : 'v' });
            }
            o.stairCells = []; for (let u = Math.floor(sm) - 2; u <= Math.floor(sm) + 1; u++) for (let k = 1; k <= 5; k++) o.stairCells.push(cell(u, plus ? hw - 1 + k : -hw - k));
          }
        } else {
          // 좌판 줄 — 포장마차를 세 칸마다, 사이에 어상자
          for (let u = z0 + 1, m = 0; u + 1 <= z1; u += 3, m++) { const [x, y] = cell(u + 1, -hw); deckProps.push({ id: 'pojang', x: x + 1, y: y + 0.95 });
            if (m % 2 === 0 && u + 2 <= z1) { const [qx, qy] = cell(u + 2, -hw); deckProps.push({ id: 'crate', x: qx + 0.5, y: qy + 0.6 }); } }
        }
      });
    }
    t = e;
  }
}

// ── E. 꾸미기 ───────────────────────────────────────────────────────────────────────────────────────────
// 소품 자리 = 칸 좌표(소수) — 그림의 밑 가운데가 선다. 건물 · 길 위에는 두지 않는다
const props = [];
const taken = new Uint8Array(CW * CH);
for (let i = 0; i < taken.length; i++) if (deckBand[i] || painted[i]) taken[i] = 1;      // 상판 밑에는 소품을 두지 않는다(나무가 상판을 뚫는다)
// 비워 둘 자리(341 — 사용자 리포트 「정자 쪽으로 오르막길 길목에 나무」) — 문 앞 두 칸 · 손으로 올린 층과 둘레 한 칸 · 계단 둘레 두 칸 · 계단에서 길까지의 길목
for (const b of buildings) for (const u of b.units) { const dx = b.x + u.dx + u.door; for (let k = 0; k < 2; k++) if (inb(dx, b.y + b.d + k)) taken[I(dx, b.y + b.d + k)] = 1; }
for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) if (level[I(x, y)]) for (const [dx, dy] of [[0, 0], ...N8]) if (inb(x + dx, y + dy)) taken[I(x + dx, y + dy)] = 1;
let approachCells = 0;
for (const st of patch.stairs ?? []) {
  const sx = st.tx - X0, sy = st.ty - Y0; if (!inb(sx, sy)) continue;
  // 땅(0층)에 닿는 계단은 둘레 다섯 칸을 비운다 — 오르막 들머리가 훤히 보이게(나무 한 그루도 길목을 가린다)
  const R = (st.from ?? 0) === 0 || (st.to ?? 1) === 0 ? 5 : 2;
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) if (inb(sx + dx, sy + dy)) taken[I(sx + dx, sy + dy)] = 1;
  if ((st.from ?? 0) !== 0 && (st.to ?? 1) !== 0) continue;            // 땅(0층)에 닿는 계단만 길목을 낸다
  // 낮은 쪽 칸 — 'n'이면 북쪽이 오르막(낮은 쪽 = 남쪽). 0층이 `to`면 반대
  const d = String(st.dir ?? 'n'), sgn = (st.from ?? 0) === 0 ? 1 : -1;
  const lx = sx + (d === 'e' ? -sgn : d === 'w' ? sgn : 0), ly = sy + (d.includes('n') ? sgn : d.includes('s') ? -sgn : 0);
  if (!inb(lx, ly)) continue;
  const isStreet = (x, y) => { const g = ground[I(x, y)]; return g === 'v' || g === 'y' || g === 'z' || g === 'a' || g === 'q' || g === 'P'; };
  const prev = new Map([[I(lx, ly), -1]]); const q = [[lx, ly, 0]]; let hit = -1;
  for (let h = 0; h < q.length && hit < 0; h++) {
    const [x, y, dd] = q[h];
    if (isStreet(x, y)) { hit = I(x, y); break; }
    if (dd >= 18) continue;
    for (const [dx, dy] of N4) { const nx = x + dx, ny = y + dy; if (!inb(nx, ny)) continue; const ni = I(nx, ny); if (prev.has(ni) || isWater(nx, ny) || occ[ni] === 2 || level[ni]) continue; prev.set(ni, I(x, y)); q.push([nx, ny, dd + 1]); }
  }
  for (let k = hit; k >= 0; k = prev.get(k)) {
    const x = k % CW, y = Math.floor(k / CW);
    if (ground[k] === 'g' || ground[k] === 'd') ground[k] = 'y';       // 풀 · 흙을 지나는 길목은 돌길로(바위 · 포장은 그대로)
    for (const [dx, dy] of [[0, 0], ...N8]) if (inb(x + dx, y + dy)) taken[I(x + dx, y + dy)] = 1;
    approachCells++;
  }
}
const put = (id, x, y, opt = {}) => { props.push({ id, x: +(x + 0.5).toFixed(2), y: +(y + (opt.fy ?? 0.9)).toFixed(2), ...(opt.extra ?? {}) }); if (inb(Math.floor(x), Math.floor(y))) taken[I(Math.floor(x), Math.floor(y))] = 1; };
const gAt = (x, y) => (inb(x, y) ? ground[I(x, y)] : '~');
const clear = (x, y) => inb(x, y) && occ[I(x, y)] !== 2 && !taken[I(x, y)];
// 가게 앞 — 종류마다 놓는 것이 다르다
for (const b of buildings) {
  const fy = b.y + b.d;
  if (b.market !== undefined) continue;          // 시장 가게 칸은 앞이 트여 있다(수조 · 진열대가 그림에 있다) — 통로를 비운다
  for (const u of b.units) {
    const dx = b.x + u.dx + u.door;
    const sides = [dx - 1, dx + 1].filter((xx) => xx >= b.x + u.dx && xx < b.x + u.dx + u.w && gAt(xx, fy) === 'z' && clear(xx, fy));
    if (!sides.length) continue;
    const h = hash2(dx, fy, 20);
    const pick = (list) => list[Math.floor(h * list.length) % list.length];
    if (u.kind === 'restaurant') { put('fishtank', sides[0], fy, { fy: 0.55 }); if (sides[1] !== undefined && h < 0.6) put(pick(['pot', 'aboard', 'crate']), sides[1], fy, { fy: 0.6 }); }
    else if (u.kind === 'cafe') { put('parasol', sides[0], fy, { fy: 0.8 }); if (sides[1] !== undefined) put('pot', sides[1], fy, { fy: 0.6 }); }
    else if (u.kind === 'shop') { put('vending', sides[0], fy, { fy: 0.5 }); if (sides[1] !== undefined && h < 0.5) put('crate', sides[1], fy, { fy: 0.6 }); }
    else if (u.kind === 'lodging' || u.kind === 'bank' || u.kind === 'pharmacy') { for (const sx of sides) put('pot', sx, fy, { fy: 0.6 }); }
    else if (u.kind === 'house' && h < 0.5) put('pot', sides[0], fy, { fy: 0.6 });
  }
  // 살림집 뒤 울타리(마당 윗줄)
  if (b.kind === 'house') for (let xx = b.x; xx < b.x + b.w; xx++) if (gAt(xx, b.y - 1) === 'd' && clear(xx, b.y - 1)) put('fence', xx, b.y - 1, { fy: 0.25 });
}
// 텃밭의 채소 줄 — 칸마다 두 줄
for (const [gx, gy] of gardens) for (let yy = gy; yy < gy + 2; yy++) for (let xx = gx; xx < gx + 3; xx++) { props.push({ id: 'vegrow', x: xx + 0.5, y: yy + 0.45 }, { id: 'vegrow', x: xx + 0.5, y: yy + 0.9 }); taken[I(xx, yy)] = 1; }
// 큰길 보도 — 가로등 · 가로수(차도에 맞닿은 보도 칸 · 문 앞은 비운다)
for (let y = 1; y < CH - 1; y++) for (let x = 1; x < CW - 1; x++) {
  if (gAt(x, y) !== 'v' || !clear(x, y)) continue;
  const byRoad = N4.some(([dx, dy]) => inb(x + dx, y + dy) && road[I(x + dx, y + dy)] === 1) || (N4.some(([dx, dy]) => carriage(x + dx, y + dy)) && hash2(Math.floor((x + X0) / 40), Math.floor((y + Y0) / 40), 33) < 0.5);
  if (!byRoad) continue;
  if (gAt(x, y - 1) === 'z' || gAt(x, y + 1) === 'z' && false) { /* 가게 앞 보도에도 세운다 */ }
  const k = ((x + X0) + (y + Y0) * 3) % 7;
  const horizontal = carriage(x, y - 1) || carriage(x, y + 1);
  const along = horizontal ? x + X0 : y + Y0;
  if (along % 8 === 2) put('lamp', x, y, { fy: 0.7 });
  else if (along % 8 === 6 && k !== 99) put('streettree', x, y, { fy: 0.8 });
}
// 항만 — 안벽 가장자리 계선주 · 바닥의 상자 · 그물 · 부표 · 안벽에 댄 배
for (let y = 1; y < CH - 1; y++) for (let x = 1; x < CW - 1; x++) {
  if (gAt(x, y) !== 'q' || !clear(x, y)) continue;
  const edge = N4.find(([dx, dy]) => isWater(x + dx, y + dy));
  if (edge) {
    if (((x + X0) + (y + Y0)) % 3 === 0) put('bollard', x, y, { fy: 0.7 });
    // 배 — 가로로 댄다(안벽이 물의 위 · 아래에 있을 때). 물 쪽 칸이 3칸 이상 이어져야 한다
    if (edge[1] !== 0 && (x + X0) % 7 === 3 && [-1, 0, 1].every((t) => isWater(x + t, y + edge[1]) && isWater(x + t, y + edge[1] * 2))) {
      props.push({ id: 'boat', x: x + 0.5, y: y + (edge[1] > 0 ? 2.55 : -0.25), water: true });
    }
  } else if (hash2(x, y, 30) < 0.07) put(['crate', 'netpile', 'buoys', 'crate'][Math.floor(hash2(x, y, 31) * 4)], x, y, { fy: 0.65 });
}
// 342 — 깃발 · 뜬 부표(사용자 지시 「파라솔 깃발 부표도 적용」 — 바람 · 물결로 움직이는 것들)
//  깃발: 공공 건물 · 터미널 앞 모서리(건물마다 하나) · 안벽 끝줄에 드문드문 · 모래밭 물가(안전 깃발)
for (const b of buildings) {
  if (b.kind !== 'public' && b.kind !== 'terminal') continue;
  const fy = b.y + b.d;
  const spot = [b.x, b.x + b.w - 1, b.x + 1, b.x + b.w - 2].find((xx) => clear(xx, fy) && !isWater(xx, fy) && 'zvyqgd'.includes(gAt(xx, fy)) && !b.units.some((u) => Math.abs(b.x + u.dx + u.door - xx) < 2));
  if (spot !== undefined) put(hash2(b.x, b.y, 80) < 0.5 ? 'flag' : 'flag_b', spot, fy, { fy: 0.7 });
}
for (let y = 1; y < CH - 1; y++) for (let x = 1; x < CW - 1; x++) {
  const g = gAt(x, y);
  if (g === 'q' && clear(x, y) && N4.some(([dx, dy]) => isWater(x + dx, y + dy)) && ((x + X0) * 7 + (y + Y0) * 13) % 47 === 0) put(hash2(x, y, 82) < 0.4 ? 'flag' : 'flag_b', x, y, { fy: 0.7 });
  else if (g === 's' && clear(x, y) && waterDist[I(x, y)] === 3 && ((x + X0) * 5 + (y + Y0) * 11) % 29 === 0) put('flag_y', x, y, { fy: 0.8 });
}
//  뜬 부표: 항만 앞바다(안벽에서 4칸) 드문드문 · 모래밭 앞바다(5칸) 줄지어(물놀이 구역 줄)
const nearGround = (x, y, ch, r) => { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (gAt(x + dx, y + dy) === ch) return true; return false; };
for (let y = 1; y < CH - 1; y++) for (let x = 1; x < CW - 1; x++) {
  if (!isWater(x, y) || bridged[I(x, y)]) continue;
  const ld = landDist[I(x, y)];
  if (ld === 4 && hash2(x, y, 81) < 0.035 && nearGround(x, y, 'q', 5)) props.push({ id: 'buoy', x: x + 0.5, y: y + 0.7, water: true });
  else if (ld === 5 && ((x + X0) + (y + Y0) * 2) % 4 === 0 && nearGround(x, y, 's', 6)) props.push({ id: 'buoy_y', x: x + 0.5, y: y + 0.7, water: true });
}
// 안벽 산책 자리 — 물에서 두 칸 들어온 줄에 긴 의자(바다를 본다)
for (let y = 2; y < CH - 2; y++) for (let x = 2; x < CW - 2; x++) {
  if (gAt(x, y) !== 'q' || !clear(x, y) || (x + X0) % 9 !== 4) continue;
  if (isWater(x, y + 2) && !isWater(x, y + 1) && gAt(x, y + 1) === 'q' && clear(x + 1, y)) put('bench', x, y, { fy: 0.8 });
}
// 좌판 줄 옆 — 수조 · 상자
for (const b of buildings.filter((q) => q.kind === 'stalls')) {
  const horiz = b.w >= b.d;
  for (let t = 0; t < (horiz ? b.w : b.d); t += 2) {
    const x = horiz ? b.x + t : b.x + b.w, y = horiz ? b.y + b.d : b.y + t;
    if (clear(x, y) && gAt(x, y) !== 'a' && !isWater(x, y)) put(t % 4 === 0 ? 'fishtank' : 'crate', x, y, { fy: 0.6 });
  }
}
// 다리 밑 — 쉼터 · 좌판 줄의 물건(상판보다 낮은 것만). 옆 계단 둘레는 가로등 · 나무를 두지 않는다
for (const q of deckProps) props.push(q);
for (const o of designDecks) for (const [x, y] of o.stairCells ?? []) if (inb(x, y)) taken[I(x, y)] = 1;
// 시장 — 통로 위 아케이드 지붕 · 입구 문(바닥선 = 통로 남쪽 변)
for (const q of marketProps) props.push({ id: q.id, x: q.x, y: q.y });
// 둥근 교차로 가운데 섬 — 한가운데 큰 나무 하나, 둘레에 꽃
for (const r of rotaries) {
  const cx = r.x - X0, cy = r.y - Y0;
  for (let y = cy - 2; y < cy + 2; y++) for (let x = cx - 2; x < cx + 2; x++) {
    if (!inb(x, y) || !island[I(x, y)]) continue;
    const inner = x >= cx - 1 && x < cx + 1 && y >= cy - 1 && y < cy + 1;
    if (inner) taken[I(x, y)] = 1; else put('flowers', x, y, { fy: 0.75 });
  }
  if (inb(cx, cy) && island[I(cx, cy)]) props.push({ id: 'tree2', x: cx, y: cy + 0.6 });
}
// 풀밭 — 나무 무더기 · 덤불 · 꽃(건물 · 길에서 한 칸 떨어져)
//   350 — 나무 자리는 푸아송 디스크 + 브리드슨(사용자 지시): 어떤 두 나무도 간격 r보다 가깝지 않고 고르게 — 칸마다 한 그루 격자가 비치지 않는다.
//   굵은 무늬(6칸 블록)로 숲 · 빈터를 가르는 것은 그대로 — 무늬가 간격을 정한다(숲 1.15칸 · 성긴 곳 2.3칸 · 빈터 4.8칸 — 옛 칸마다 확률 50 · 14 · 3%와 비슷한 밀도)
const grassOk = (x, y) => gAt(x, y) === 'g' && clear(x, y) && occ[I(x, y)] !== 3 && occ[I(x, y)] !== 4 && !level[I(x, y)];
const nearEdge = (x, y) => N8.some(([dx, dy]) => { const g = gAt(x + dx, y + dy); return g === 'a' || g === 'v' || g === 'z' || g === 'y' || (inb(x + dx, y + dy) && occ[I(x + dx, y + dy)] === 2); });
const clumpAt = (x, y) => hash2(Math.floor((x + X0) / 6), Math.floor((y + Y0) / 6), 40);
const treePts = poissonDisk({
  x0: 1, y0: 1, x1: CW - 1, y1: CH - 1, rMin: 1.15, rMax: 4.8, seed: (SEED * 7919 + 350) >>> 0,
  radius: (x, y) => { const c = clumpAt(Math.floor(x), Math.floor(y)); return c < 0.45 ? 1.15 : c < 0.75 ? 2.3 : 4.8; },
  valid: (x, y) => { const tx = Math.floor(x), ty = Math.floor(y - 0.01); return grassOk(tx, ty) && !nearEdge(tx, ty); },
});
const treeAt = new Uint8Array(CW * CH);
for (let i = 0; i < treePts.length; i += 2) {
  const x = treePts[i], y = treePts[i + 1], tx = Math.floor(x), ty = Math.floor(y - 0.01);
  props.push({ id: ['tree', 'bush', 'pine', 'tree_m1', 'tree2'][Math.floor(hash2(tx, ty, 44) * 5)], x: +x.toFixed(2), y: +y.toFixed(2) });
  treeAt[I(tx, ty)] = 1;
}
for (let y = 1; y < CH - 1; y++) for (let x = 1; x < CW - 1; x++) {
  if (!grassOk(x, y)) continue;
  if (nearEdge(x, y)) { if (hash2(x, y, 41) < 0.1) put(hash2(x, y, 42) < 0.5 ? 'flowers' : 'shrub', x, y, { fy: 0.75 }); continue; }
  if (treeAt[I(x, y)]) { taken[I(x, y)] = 1; continue; }
  if (hash2(x, y, 43) < 0.06) put(hash2(x, y, 45) < 0.5 ? 'flowers' : 'shrub', x, y, { fy: 0.75 });
}
// 손으로 놓은 소품(정자 등)은 제자리
for (const pr of patch.props ?? []) { const x = pr.tx - X0, y = pr.ty - Y0; if (inb(x, y)) props.push({ id: pr.id, x: x + 0.5, y: y + 0.95, authored: true }); }
// 갯바위 앞 얕은 물 — 물속 바위
for (let y = 1; y < CH - 1; y++) for (let x = 1; x < CW - 1; x++) {
  if (gAt(x, y) === '-' && N4.some(([dx, dy]) => gAt(x + dx, y + dy) === 'k') && hash2(x, y, 50) < 0.22) props.push({ id: 'searock', x: x + 0.5, y: y + 0.7, water: true });
  if (gAt(x, y) === 'k' && clear(x, y) && hash2(x, y, 51) < 0.1) put('boulder', x, y, { fy: 0.8 });   // 341 — 드문드문(옛 0.35는 갯바위가 장애물 밭이었다)
}
// 주차한 차
for (const d of decals.filter((q) => q.kind === 'parking')) {
  for (let k = 0; k < d.w; k++) if (hash2(d.x + k, d.y, 60) < 0.55) props.push({ id: 'car', x: d.x + k + 0.5, y: d.y + 1.75, look: Math.floor(hash2(d.x + k, d.y, 61) * 9), dir: 'up' });
}
// 달리는 차 몇 대 · 사람 몇 — 그림에 생기를 주는 본보기(게임에서는 교통 · 행인 시스템이 맡는다)
const actors = [];
for (const s of segs) {
  if (s.tier > 2) continue;
  const horiz = s.ay === s.by; const len = Math.abs(horiz ? s.bx - s.ax : s.by - s.ay);
  for (let t = 5; t < len - 3; t += 13) {
    const gx = Math.min(s.ax, s.bx) + (horiz ? t : 0) - X0, gy = Math.min(s.ay, s.by) + (horiz ? 0 : t) - Y0;
    if (!carriage(gx, gy) || hash2(gx, gy, 70) > 0.6) continue;
    const fwd = hash2(gx, gy, 71) < 0.5;
    const off = s.tier === 1 ? (hash2(gx, gy, 73) < 0.5 ? 0.5 : 1.5) : 0.5;
    actors.push({ kind: 'car', x: gx + (horiz ? 0.5 : (fwd ? -off : off)), y: gy + (horiz ? (fwd ? off : -off) + 0.42 : 0.9), dir: horiz ? (fwd ? 'right' : 'left') : (fwd ? 'down' : 'up'), look: Math.floor(hash2(gx, gy, 72) * 9) });
  }
}
for (let y = 2; y < CH - 2; y++) for (let x = 2; x < CW - 2; x++) {
  const g = gAt(x, y);
  if ((g === 'v' || g === 'z' || g === 'q') && clear(x, y) && hash2(x, y, 80) < (g === 'z' ? 0.05 : 0.018)) actors.push({ kind: 'person', x: x + 0.5, y: y + 0.8, who: Math.floor(hash2(x, y, 81) * 1e6), dir: ['down', 'left', 'right', 'up'][Math.floor(hash2(x, y, 82) * 4)] });
}

// ── 내보내기 — 창만 잘라서 ───────────────────────────────────────────────────────────────────────────────
const inWin = (x, y, pad = 0) => x >= M - pad && y >= M - pad && x < M + W + pad && y < M + H + pad;
const rowsOut = [];
for (let y = M; y < M + H; y++) { let s = ''; for (let x = M; x < M + W; x++) s += ground[I(x, y)]; rowsOut.push(s); }
// 게임 지형 글자(걷기 · 충돌 · 낚시 판정이 읽는 옛 형식) — 건물 '#' · 차도 'r' · 보도 · 골목 'w' · 포장 'p' · 흙 'd' · 갯바위 'k'
//   풀은 원래 산 · 잔디였던 칸만 원래 글자를 돌려주고(자동 고도 층 · 숲이 그대로 선다), 새로 깐 풀밭은 맨땅 '.'이다(단이 생기지 않게)
const TCH = { '~': '~', '-': '~', s: 's', k: 'k', q: 'p', b: 'b', t: 'b', a: 'r', P: 'p', y: 'w', v: 'w', z: 'p', d: 'd' };
const terrOut = [];
for (let y = M; y < M + H; y++) {
  let row = '';
  for (let x = M; x < M + W; x++) {
    const i = I(x, y), g = ground[i], o = orig[i];
    row += occ[i] === 2 ? '#' : (o === 'K' || o === 'D') ? o : g === 'g' ? (base[i] === 'g' ? o : '.') : (TCH[g] ?? '.');
  }
  terrOut.push(row);
}
// 가게(POI 번호) → 문 앞 칸
const poiDoor = {};
for (const b of buildings) for (const u of b.units) if (u.poi !== undefined) poiDoor[u.poi] = [b.x + u.dx + u.door - M, b.y + b.d - M];
const design = {
  version: 1, region: REGION, c0: C0, r0: R0, cols: W, rows: H, seed: SEED, tileMeters: 5,
  ground: rowsOut,
  terrain: terrOut,
  poiDoor,
  levels: Array.from({ length: H }, (_, r) => Array.from({ length: W }, (_, c) => level[I(M + c, M + r)]).join('')),
  stairs: (patch.stairs ?? []).filter((q) => q.tx >= C0 && q.ty >= R0 && q.tx < C0 + W && q.ty < R0 + H).map((q) => ({ x: q.tx - C0, y: q.ty - R0, dir: q.dir })),
  lanes: segs.map((s) => ({ ax: s.ax - C0, ay: s.ay - R0, bx: s.bx - C0, by: s.by - R0, tier: s.tier, ...(s.line ? { line: 1 } : {}) })),
  // 곧게 편 상판(고가 · 대교) — 게임이 이 줄로 상판을 그리고 오르내린다(반폭 · 높이 · 경사 길이는 patch 것 그대로)
  overpasses: designDecks.map((o) => ({ id: o.id, pts: o.pts.map(([x, y]) => [x - C0, y - R0]), ...(o.stairs?.length ? { stairs: o.stairs } : {}) })),
  // 상판을 건너는 찻길(편 길 마디 → 이음 꺾임 → 상판 끝 → 상판 → …) — 교통 그래프용. 그림은 상판(OverpassSystem)과 이음 칸이 맡는다
  deckRoads: deckRoads.map((r, ri) => { const [l0, l1] = [deckLinks[ri * 2], deckLinks[ri * 2 + 1]]; const pts = r.pts.map(([x, y]) => [+(x - C0).toFixed(2), +(y - R0).toFixed(2)]);
    pts.splice(1, 0, [l0.mid[0] - C0, l0.mid[1] - R0]); pts.splice(pts.length - 1, 0, [l1.mid[0] - C0, l1.mid[1] - R0]); return { tier: r.tier, pts }; }),
  decals: decals.filter((d) => inWin(d.x, d.y, 8)).map((d) => ({ ...d, x: d.x - M, y: d.y - M })),
  buildings: buildings.filter((b) => b.x + b.w > M - 2 && b.y + b.d > M - 2 && b.x < M + W + 2 && b.y - b.floors < M + H + 2).map((b) => ({ ...b, x: b.x - M, y: b.y - M })),
  props: props.filter((p) => inWin(Math.floor(p.x), Math.floor(p.y), 3)).map((p) => ({ ...p, x: +(p.x - M).toFixed(2), y: +(p.y - M).toFixed(2) })),
  actors: actors.filter((p) => inWin(Math.floor(p.x), Math.floor(p.y), 2)).map((p) => ({ ...p, x: +(p.x - M).toFixed(2), y: +(p.y - M).toFixed(2) })),
  pois: pois.filter((p) => inWin(p.x, p.y)).map((p) => ({ i: p.i, type: p.type, name: p.name, x: p.x - M, y: p.y - M })),
};
const count = (ch) => rowsOut.join('').split(ch).length - 1;
const kinds = {}; for (const b of design.buildings) kinds[b.kind] = (kinds[b.kind] ?? 0) + 1;
console.log(`[plan] ${REGION} (${C0},${R0}) ${W}×${H} — 길 토막 ${segs.length} · 건물 ${design.buildings.length} ${JSON.stringify(kinds)} · 소품 ${design.props.length}`);
console.log(`[plan] 가게 ${stats.pois}곳(이야기 ${stats.rank[0]} · 모퉁이 · 큰길가 ${stats.rank[1]} · 그 밖 ${stats.rank[2]}) — 자리 잡음 ${stats.placed}(줄 건물 · 큰 건물에 붙임 ${stats.attached} · 안쪽 필지 ${stats.inner} · 이웃 건물에 문 ${stats.neighbor} — 그중 칸 가름 ${stats.split}) · 6칸 넘게 옮김 ${stats.moved.length} · 못 세움 ${stats.dropped.length}${stats.dropped.length ? ' → ' + stats.dropped.join(', ') : ''}`);
if (marketRects.length) console.log(`[plan] 시장 ${marketRects.length}곳 — 가게 줄 ${marketStats.rows} · 가게 칸 ${marketStats.stalls}(가게가 든 칸 ${marketStats.taken}) · 지붕 ${marketProps.filter((q) => q.id.startsWith('arcade')).length}장`);
if (gridStats.bone || gridStats.grid) console.log(`[plan] 새 길 — 뼈대 큰길 토막 ${gridStats.bone} · 격자 토막 ${gridStats.grid} · 걷은 옛 토막 ${gridStats.dropped} · 이은 끝 ${gridStats.joined} · 못 이은 끝 ${gridStats.dead}`);
if (deckStats.runs) console.log(`[plan] 다리 밑 ${deckStats.runs}구간 — 주차장 ${deckStats.parking} · 그늘 쉼터 ${deckStats.rest} · 좌판 줄 ${deckStats.stalls}(포장마차 ${deckProps.filter((q) => q.id === 'pojang').length}) · 옆 계단 ${deckStats.stairs} ${JSON.stringify(designDecks.flatMap((o) => o.stairs ?? []))}`);
console.log(`[plan] 상판 ${designDecks.map((o) => `${o.id} ${JSON.stringify(o.pts)}`).join(' · ') || '없음'} · 계단 길목 ${approachCells}칸`);
console.log(`[plan] 땅 — 풀 ${count('g')} · 보도 ${count('v')} · 가게 앞 ${count('z')} · 차도 ${count('a')} · 항만 ${count('q')} · 갯바위 ${count('k')} · 물 ${count('~') + count('-')}`);
if (GAME) {
  // 게임용 — 소품은 [id 번호, x × 100, y × 100]을 한 줄로 잇는다(4만 개가 넘는다) · 본보기 사람 · 차 · 손 소품(패치가 따로 놓는다)은 뺀다
  const ids = [...new Set(design.props.map((q) => q.id))];
  const flat = [];
  for (const q of design.props) { if (q.authored || q.x < 0 || q.y < 0 || q.x >= W || q.y >= H + 1) continue; flat.push(ids.indexOf(q.id), Math.round(q.x * 100), Math.round(q.y * 100)); }
  design.propIds = ids; design.propList = flat;
  delete design.props; delete design.actors; delete design.pois;
  for (const b of design.buildings) { delete b.mode; for (const u of b.units) { delete u.name; delete u.type; } }
}
if (process.env.PLAN_REPORT) fs.writeFileSync(process.env.PLAN_REPORT, JSON.stringify(stats.detail));
if (OUT) { fs.writeFileSync(OUT, JSON.stringify(design)); console.log(`[plan] → ${OUT} (${(fs.statSync(OUT).size / 1024).toFixed(0)} KB)`); }
