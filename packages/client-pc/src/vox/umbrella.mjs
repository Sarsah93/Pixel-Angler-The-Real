/**
 * @file umbrella.mjs
 * @description 359(5) 곧은 우산 — 대 · 손잡이 · 갓을 수식으로 그려 복셀 칸 그림에 깊이로 섞는다(순수 함수 · DOM 없음)
 *
 * 사용자 결정(359(5) — 빨간 선 그림 `docs/mockups/umbrella359/umbrella_q5_schematic.png`):
 *  - 우산은 곧은 한 몸이다 — 손잡이 · 대 · 갓이 한 직선 위에 있고 갓은 대와 직각이다. 쥔 손이 살짝 비스듬히 든다.
 *  - 정면에서는 대가 턱 아래로만 보이고 머리 뒤로 숨었다가 머리 위로 나온다 · 옆에서는 배 앞의 손에서 뒤통수 위로 비스듬히 ·
 *    뒤에서는 뒤통수 위에 겹쳐 보인다.
 *  - 갓은 캐릭터와 같은 20° 카메라로 방향마다 다시 그린다(8방향 각각 — 옛 359(3) 「한 장 그림」을 대신한다).
 *
 * 왜 복셀이 아닌가: SD 머리가 어깨까지 덮어, 배 앞에서 뒤통수 뒤로 가는 곧은 대는 머리 · 어깨를 꿰뚫는다.
 *  그래서 대 · 손잡이는 머리 · 몸통 「가운데 면」으로 가린다 — 대가 그 면보다 카메라 쪽이면 머리 위에 그리고, 뒤면 머리가 가린다
 *  (정면 = 머리 뒤로 숨음 · 뒤 = 뒤통수 위에 보임 · 옆 = 쥔 손 쪽에서는 얼굴 위에 보임). 팔 · 손 · 다리는 실제 깊이로 가린다.
 *  371(5) 세워 든 낚싯대는 이 면을 쓰지 않는다 — 배 앞에서 곧게 선 대는 SD 머리 안을 지나므로 머리가 늘 가리고 대는 머리 위로만 보인다
 *  (사용자 리포트 「낚싯대가 왜 캐릭터 머리 중간에서 솟아나오듯 보이는 거지?」).
 *  갓은 실제 깊이로 섞는다(머리 위에 떠 있어 꿰뚫지 않는다).
 *
 * 칸 그림에 넣는 갓은 색이 아니라 「명암 단계」다 — 알파 값이 단계를 말하고(`UMB_A_*`), 텍스처를 만들 때
 * `UmbrellaCanopy.ts` `paintUmbrella`가 우산 색(투명 비닐은 밑 그림과 섞어)으로 칠한다. 살 끝 자리(빗방울)도 알파로 남긴다.
 */
import { CELL, GX, GY, looksRamps } from './render.mjs';
import { MAT, ROD_CARRY, UMB_HOLD } from './model.mjs';

const PITCH = (20 * Math.PI) / 180, CP = Math.cos(PITCH), SP = Math.sin(PITCH);
/** 갓 — 반지름 22칸(지름 44 = 사람 폭의 2배 · 359(3) 결정) · 돔 높이 = 지름의 1/3 · 살 8 · 살 사이 오목 · 살 사이 가장자리 들림 */
export const CANOPY_R = 22, CANOPY_HD = (2 * 22) / 3;
const NOTCH = 0.1, LIFT = 0.07 * CANOPY_R, SEG = Math.PI / 4;
/** 대 · 손잡이 굵기(반지름) — 0.55보다 가늘면 한 줄이 점선으로 끊긴다(359(3)) */
const SHAFT_R = 0.58, HANDLE_R = 0.8, HOOK_R = 0.66, TIP_UP = 1.8;
/** 머리 · 몸통 가운데 면(몸 앞쪽으로 민 칸) — 대가 이 면보다 카메라 쪽이면 머리 · 몸 위에 그린다 */
export const UMB_HEAD_PLANE = 4, UMB_TORSO_PLANE = 1;
const HEAD_SET = new Set(['head', 'hair', 'ear', 'beard', 'hat', 'neck']);
const TORSO_SET = new Set(['torso', 'pack']);

/** 칸 그림 알파 표시 — 갓 단계(0 테 · 1 그늘 · 2 기본 · 3 밝음 · 4 안쪽 · 5 · 6 · 7 밝은 · 기본 · 그늘 판 위 살) · 밑에 그림이 있으면 OVER(RGB = 밑 그림) */
export const UMB_A_OVER = 240, UMB_A_EMPTY = 232, UMB_A_TIP_OVER = 230, UMB_A_TIP_EMPTY = 231;
/** 361 세워 든 낚싯대의 대 끝(찌를 매다는 칸) — 우산 범위(230 ~ 247) 밖 */
export const UMB_A_ROD_TIP = 229;
/** 362 낚시 자세의 낚싯대를 쥔 손(대 뿌리를 그릴 곳) — 손이 몸 앞(카메라 쪽)이면 228 · 몸 뒤면 227 */
export const UMB_A_ROD_HAND_FRONT = 228, UMB_A_ROD_HAND_BACK = 227;
export function isUmbrellaAlpha(a) { return a >= UMB_A_TIP_OVER && a <= UMB_A_OVER + 7; }

const LIGHT = (() => { const l = [-0.62, 0.5, 0.62]; const n = Math.hypot(...l); return l.map((x) => x / n); })();
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scl = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const nrm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** 카메라 틀 — 화면 오른쪽(Ex) · 화면 아래(Ey) · 광선 방향(D, 멀어지는 쪽)을 모형 좌표로 */
function camOf(yawDeg) {
  const a = (yawDeg * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
  return { ca, sa, Ex: [ca, sa, 0], Ey: [-SP * sa, SP * ca, -CP], D: [CP * sa, -CP * ca, -SP] };
}
/** 모형 점 → 화면(sx, sy) · 광선 깊이 t(raycast와 같은 자 — 작을수록 카메라 쪽) · 수평 깊이 Yv(클수록 카메라 쪽) */
function projOf(p, cam) {
  const X = p[0] * cam.ca + p[1] * cam.sa, Yv = -p[0] * cam.sa + p[1] * cam.ca;
  return { sx: X, sy: Yv * SP - p[2] * CP, t: 40 - (Yv * CP + p[2] * SP), Yv };
}

/**
 * 361 릴 — 장착한 릴의 생김새(사용자 결정 「채비의 릴 종류대로」). 쥔 손 바로 아래 · 대 앞쪽(e1 — 가이드 쪽)에 붙는다.
 *  - spin 스피닝: 다리 · 몸통(기어 상자) · 스풀(대와 나란히 · 끝 쪽) · 옆으로 핸들 · 노브
 *  - bait 베이트: 대 위에 납작하게 앉은 몸(스풀 축 = 옆 e2) · 옆 핸들에 노브 둘
 *  - drum 양축(돌돔 · 지깅): 둥근 통(축 = 옆) · 핸들 · drum_l 레버 드랙(트롤링): 더 큰 통 · 위에 레버
 *  - none 릴 없음
 * 실제 크기보다 키웠다 — 손이 두 칸이라 실물 비율이면 안 보인다(시안 361 ④).
 */
function reelCaps(kind, g, U, e1, e2) {
  const M = MAT.held2, D = MAT.held, at = (...v) => v.reduce((a, b) => add(a, b), [0, 0, 0]);
  if (kind === 'none') return [];
  if (kind === 'bait') {
    const c = at(g, scl(U, -2.0), scl(e1, 1.3));
    const arm = at(c, scl(e2, 1.9));
    return [
      { a: at(g, scl(U, -2.0)), b: at(g, scl(U, -2.0), scl(e1, 0.6)), r: 0.5, mat: M },
      { a: at(c, scl(e2, -1.4)), b: at(c, scl(e2, 1.4)), r: 1.25, mat: D },        // 몸(스풀 축 = 옆)
      { a: at(c, scl(e2, -0.4), scl(e1, 0.5)), b: at(c, scl(e2, 0.4), scl(e1, 0.5)), r: 1.0, mat: M },   // 엄지 바 · 스풀 테
      { a: at(arm, scl(U, -1.3)), b: at(arm, scl(U, 1.3)), r: 0.4, mat: M },         // 핸들 팔(대와 나란히)
      { a: at(arm, scl(U, -1.3)), b: at(arm, scl(U, -1.3), scl(e2, 0.7)), r: 0.55, mat: D },
      { a: at(arm, scl(U, 1.3)), b: at(arm, scl(U, 1.3), scl(e2, 0.7)), r: 0.55, mat: D },
    ];
  }
  if (kind === 'drum' || kind === 'drum_l') {
    const big = kind === 'drum_l', R = big ? 2.3 : 1.75, W = big ? 1.7 : 1.25;
    const c = at(g, scl(U, big ? -3.0 : -2.4), scl(e1, R + 0.6));
    const hub = at(c, scl(e2, W + 0.3)), arm = at(hub, scl(U, -1.6));
    const caps = [
      { a: at(c, scl(e1, -R - 0.3)), b: at(c, scl(e1, -R + 0.6)), r: 0.55, mat: M },   // 다리
      { a: at(c, scl(e2, -W)), b: at(c, scl(e2, W)), r: R, mat: D },                  // 통(축 = 옆)
      { a: at(c, scl(e2, -W - 0.25)), b: at(c, scl(e2, -W + 0.15)), r: R * 0.92, mat: M },   // 옆판
      { a: hub, b: arm, r: 0.42, mat: M },                                              // 핸들 팔
      { a: arm, b: at(arm, scl(e2, 0.9)), r: 0.6, mat: D },                             // 노브
    ];
    if (big) caps.push({ a: at(c, scl(e2, -W), scl(U, 1.2)), b: at(c, scl(e2, -W), scl(U, 2.6), scl(e1, 0.6)), r: 0.45, mat: M });   // 드랙 레버
    return caps;
  }
  // 스피닝(361 시안 ④ 아래 줄)
  const foot0 = at(g, scl(U, -2.4)), foot1 = at(foot0, scl(e1, 1.5)), body = at(foot1, scl(e1, 1.3));
  const hub = at(body, scl(U, -1.0)), arm = at(hub, scl(e2, 2.6));
  return [
    { a: foot0, b: foot1, r: 0.5, mat: M },
    { a: at(body, scl(U, -2.0)), b: body, r: 1.45, mat: D },                 // 몸통(기어 상자)
    { a: at(body, scl(U, 0.5)), b: at(body, scl(U, 2.4)), r: 1.75, mat: M },  // 스풀(줄 감긴 통)
    { a: hub, b: arm, r: 0.45, mat: M },                                     // 핸들 팔
    { a: arm, b: at(arm, scl(e1, 1.0)), r: 0.7, mat: D },                    // 노브
  ];
}

/** 우산 틀 — 갓 가장자리 가운데(C) · 대 방향(U) · 갓 앞 · 옆 축(e1 · e2) · 손잡이 J */
export function umbrellaFrame(u) {
  const U = nrm(u.dir), g = u.grip;
  const L = (u.headC[2] + UMB_HOLD.rimZ - g[2]) / U[2];
  const C = add(g, scl(U, L));
  const f = [0, 1, 0], e1 = nrm(sub(f, scl(U, dot(f, U)))), e2 = cross(U, e1);
  const bot = add(g, scl(U, -UMB_HOLD.handle));
  const h1 = add(add(bot, scl(U, -0.9)), scl(e1, 1.0)), h2 = add(add(h1, scl(e1, 1.1)), scl(U, 0.8));
  if (u.kind === 'rod') {
    // 360 세워 든 낚싯대 — 손잡이(쥔 손 아래 · 밝은 쇠) · 릴(쥔 손 바로 아래 앞쪽) · 블랭크(위로 조금씩 가늘게 · 짙은 탄소) · 갓 없음
    const butt = add(g, scl(U, -ROD_CARRY.butt)), caps = [{ a: butt, b: add(g, scl(U, 2.5)), r: 0.72, mat: MAT.held2 }];
    const N = 6;
    for (let k = 0; k < N; k++) {
      const a0 = 2.5 + ((ROD_CARRY.len - 2.5) * k) / N, a1 = 2.5 + ((ROD_CARRY.len - 2.5) * (k + 1)) / N;
      caps.push({ a: add(g, scl(U, a0)), b: add(g, scl(U, a1)), r: 0.66 - (0.08 * k) / N, mat: MAT.held });
    }
    caps.push(...reelCaps(u.reel ?? 'spin', g, U, e1, e2));
    return { U, e1, e2, C, caps, noCanopy: true, tip: add(g, scl(U, ROD_CARRY.len)) };
  }
  return {
    U, e1, e2, C,
    caps: [
      { a: add(g, scl(U, -1.1)), b: add(C, scl(U, CANOPY_HD + TIP_UP)), r: SHAFT_R, mat: MAT.rib },   // 대 · 꼭지
      { a: add(g, scl(U, -1.1)), b: bot, r: HANDLE_R, mat: MAT.held },                                // 손잡이
      { a: bot, b: h1, r: HOOK_R, mat: MAT.held }, { a: h1, b: h2, r: HOOK_R, mat: MAT.held },          // J 굽음
    ],
  };
}

// ── 갓 곡면(옆에서 본 반원 돔 — 359(3) 굽기 도구와 같은 모양) ──
const ribA = (th) => { const a = ((th % SEG) + SEG) % SEG; return Math.min(a, SEG - a); };
const rimR = (phi) => CANOPY_R * (1 - NOTCH * Math.sin(phi * 4));
function surf(x, y) {
  const r = Math.hypot(x, y), phi = ribA(Math.atan2(y, x)), rho = r / rimR(phi);
  return { rho, z: CANOPY_HD * (1 - rho * rho) + LIFT * Math.sin(phi * 4) * rho * rho * rho };
}
function surfN(x, y) {
  const e = 0.05;
  const zx = (surf(x + e, y).z - surf(x - e, y).z) / (2 * e), zy = (surf(x, y + e).z - surf(x, y - e).z) / (2 * e);
  return nrm([-zx, -zy, 1]);
}

const VIEW_W = 64, VIEW_H = 64, VIEW_OX = 32, VIEW_OY = 40, SS = 3;
const viewCache = new Map();
const NO_CANOPY = { tone: new Int8Array(64 * 64).fill(-1), ds: new Float32Array(64 * 64), tips: new Set() };
/**
 * 한 방향 갓 그림 — 단계(tone) · 깊이(ds — 가장자리 가운데에서 잰 광선 깊이 차) · 살 끝 칸.
 * 갓 모양은 방향(yaw)과 대 방향(U)만으로 정해진다 — 걷기 · 달리기 칸은 자리만 옮긴다(방향마다 한 번 · 모듈에 둔다).
 */
export function canopyView(yawDeg, fr) {
  const key = `${yawDeg}|${fr.U.map((v) => v.toFixed(4)).join(',')}`;
  const hit = viewCache.get(key);
  if (hit) return hit;
  const cam = camOf(yawDeg), { U, e1, e2 } = fr;
  const tone = new Int8Array(VIEW_W * VIEW_H).fill(-1), ds = new Float32Array(VIEW_W * VIEW_H).fill(1e9);
  const Ub = scl(U, CANOPY_HD / 2), Rb = Math.hypot(CANOPY_R, CANOPY_HD / 2) + 0.6;
  const loc = (P) => [dot(P, e1), dot(P, e2), dot(P, U)];
  for (let j = 0; j < VIEW_H; j++) for (let i = 0; i < VIEW_W; i++) {
    let cover = 0, top = 0, sumL = 0, smin = 1e9;
    for (let sj = 0; sj < SS; sj++) for (let si = 0; si < SS; si++) {
      const dx = i - VIEW_OX + (si + 0.5) / SS - 0.5, dy = j - VIEW_OY + (sj + 0.5) / SS - 0.5;
      const Q = add(scl(cam.Ex, dx), scl(cam.Ey, dy));
      const q0 = sub(Q, Ub), b = dot(q0, cam.D), c = dot(q0, q0) - Rb * Rb, disc = b * b - c;
      if (disc <= 0) continue;
      const s0 = -b - Math.sqrt(disc), s1 = -b + Math.sqrt(disc);
      let prev = null, ps = 0;
      for (let s = s0; s <= s1; s += 0.3) {
        const l = loc(add(Q, scl(cam.D, s))), sf = surf(l[0], l[1]);
        if (sf.rho > 1) { prev = null; continue; }
        const f = l[2] - sf.z;
        if (prev !== null && Math.sign(f) !== Math.sign(prev)) {
          // 두 걸음 사이를 반으로 나눠 깊이를 맞춘다
          let lo = ps, hi = s, flo = prev;
          for (let k = 0; k < 5; k++) {
            const m = (lo + hi) / 2, lm = loc(add(Q, scl(cam.D, m))), fm = lm[2] - surf(lm[0], lm[1]).z;
            if (Math.sign(fm) === Math.sign(flo)) { lo = m; flo = fm; } else hi = m;
          }
          const sh = (lo + hi) / 2;
          cover++; smin = Math.min(smin, sh);
          if (prev > 0) {   // 위에서 닿음 = 겉면 — 판마다(살 사이 가운데 각) 법선으로 평평하게
            const lh = loc(add(Q, scl(cam.D, sh))), r = Math.hypot(lh[0], lh[1]);
            const k = Math.floor(Math.atan2(lh[1], lh[0]) / SEG), thc = (k + 0.5) * SEG, n = surfN(r * Math.cos(thc), r * Math.sin(thc));
            const nm = add(add(scl(e1, n[0]), scl(e2, n[1])), scl(U, n[2]));
            const nv = [dot(nm, cam.Ex), -nm[0] * cam.sa + nm[1] * cam.ca, nm[2]];
            sumL += nv[0] * LIGHT[0] + nv[1] * LIGHT[1] + nv[2] * LIGHT[2]; top++;
          }
          break;
        }
        prev = f; ps = s;
      }
    }
    if (cover * 2 < SS * SS) continue;
    const ix = j * VIEW_W + i;
    ds[ix] = smin;
    if (top * 2 < cover) { tone[ix] = 4; continue; }
    const lv = sumL / top;
    tone[ix] = lv > 0.78 ? 3 : lv > 0.42 ? 2 : 1;
  }
  // 살 8 — 꼭지에서 살 끝까지 곡선을 촘촘히 찍는다(보이는 겉면만) · 살 끝 칸은 빗방울 자리
  const rib = new Uint8Array(VIEW_W * VIEW_H), tips = [];
  const pix = (P) => [Math.floor(dot(P, cam.Ex) + VIEW_OX + 0.5), Math.floor(dot(P, cam.Ey) + VIEW_OY + 0.5), dot(P, cam.D)];
  for (let k = 0; k < 8; k++) {
    const th = k * SEG, cs = Math.cos(th), sn = Math.sin(th);
    for (let r = 0.6; r <= CANOPY_R; r += 0.05) {
      const x = r * cs, y = r * sn, P = add(add(scl(e1, x), scl(e2, y)), scl(U, surf(x, y).z + 0.01));
      const [pi, pj, s] = pix(P);
      if (pi < 0 || pj < 0 || pi >= VIEW_W || pj >= VIEW_H) continue;
      const ix = pj * VIEW_W + pi;
      if (tone[ix] < 0 || tone[ix] === 4) continue;
      if (s <= ds[ix] + 0.6) rib[ix] = 1;
    }
    // 살 끝(가장자리) — 앞에서 보이면(갓 몸에 가리지 않으면) 빗방울이 떨어지는 자리.
    //   가장자리 점은 칸 경계에 걸쳐 그 칸이 비기 쉽다 — 둘레 1칸 안의 갓 칸 중 가장 가까운 칸을 쓴다
    const P = add(scl(e1, CANOPY_R * cs), scl(e2, CANOPY_R * sn)), [pi, pj, s] = pix(P);
    let best = -1, bd = 9;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const x = pi + di, y = pj + dj;
      if (x < 0 || y < 0 || x >= VIEW_W || y >= VIEW_H) continue;
      const ix = y * VIEW_W + x;
      if (tone[ix] < 0 || s > ds[ix] + 1.5) continue;
      const dd = di * di + dj * dj;
      if (dd < bd) { bd = dd; best = ix; }
    }
    if (best >= 0) tips.push(best);
  }
  const filled = (x, y) => x >= 0 && y >= 0 && x < VIEW_W && y < VIEW_H && tone[y * VIEW_W + x] >= 0;
  const outT = new Int8Array(tone);
  for (let y = 0; y < VIEW_H; y++) for (let x = 0; x < VIEW_W; x++) {
    const ix = y * VIEW_W + x, t = tone[ix];
    if (t < 0) continue;
    if (!filled(x - 1, y) || !filled(x + 1, y) || !filled(x, y - 1) || !filled(x, y + 1)) { outT[ix] = 0; continue; }
    if (t !== 4 && rib[ix]) outT[ix] = t === 3 ? 5 : t === 2 ? 6 : 7;
  }
  const v = { tone: outT, ds, tips: new Set(tips) };
  viewCache.set(key, v);
  return v;
}

/** 광선 ↔ 캡슐(둥근 막대) — 닿은 깊이 · 없으면 -1 */
function capHit(ro, rd, a, b, r) {
  const ba = sub(b, a), oa = sub(ro, a);
  const baba = dot(ba, ba), bard = dot(ba, rd), baoa = dot(ba, oa), rdoa = dot(rd, oa), oaoa = dot(oa, oa);
  const A = baba - bard * bard, B = baba * rdoa - baoa * bard, C = baba * oaoa - baoa * baoa - r * r * baba;
  const h = B * B - A * C;
  if (h >= 0) {
    const t = (-B - Math.sqrt(h)) / A, y = baoa + t * bard;
    if (y > 0 && y < baba) return t;
    const oc = y <= 0 ? oa : sub(ro, b), bb = dot(rd, oc), cc = dot(oc, oc) - r * r, hh = bb * bb - cc;
    if (hh > 0) return -bb - Math.sqrt(hh);
  }
  return -1;
}

/**
 * 칸 그림(RGBA · CELL × CH)에 우산을 그린다 — 제자리.
 *  vox = 칸마다 복셀 인형의 부위 이름(없으면 null) · 깊이(raycast 자) — 테두리 칸은 이웃에서 빌린 값
 *  E = 위로 늘린 줄 · dyOff = 발 줄 맞춤(칸 r ↔ 화면 sy = r − E − dyOff + 0.5 − GY)
 *  look = 복셀 인형 설정(대 · 손잡이 색) · u = buildParts().umbrella
 */
export function drawUmbrella(cell, CH, E, dyOff, u, yawDeg, look, vox) {
  const fr = umbrellaFrame(u), cam = camOf(yawDeg), ramps = looksRamps(look);
  const N = CELL * CH, lt = new Int8Array(N), ld = new Float32Array(N).fill(1e9), lv = new Int32Array(N), lY = new Float32Array(N);
  const rowOf = (sy) => sy + GY + E + dyOff - 0.5, colOf = (sx) => sx + GX - 0.5;
  // 대 · 손잡이 — 화면에서 둘러싼 상자 안의 칸마다 광선을 쏜다
  let u0 = CELL, u1 = 0, r0 = CH, r1 = 0;
  for (const c of fr.caps) for (const p of [c.a, c.b]) {
    const q = projOf(p, cam);
    u0 = Math.min(u0, colOf(q.sx)); u1 = Math.max(u1, colOf(q.sx)); r0 = Math.min(r0, rowOf(q.sy)); r1 = Math.max(r1, rowOf(q.sy));
  }
  u0 = Math.max(0, Math.floor(u0 - 2)); u1 = Math.min(CELL - 1, Math.ceil(u1 + 2)); r0 = Math.max(0, Math.floor(r0 - 2)); r1 = Math.min(CH - 1, Math.ceil(r1 + 2));
  for (let r = r0; r <= r1; r++) for (let x = u0; x <= u1; x++) {
    const sx = x + 0.5 - GX, sy = r - E - dyOff + 0.5 - GY;
    const Y0 = sy * SP + 40 * CP, Z0 = -sy * CP + 40 * SP;
    const ro = [sx * cam.ca - Y0 * cam.sa, sx * cam.sa + Y0 * cam.ca, Z0];
    let best = 1e9, bc = null;
    for (const c of fr.caps) { const t = capHit(ro, cam.D, c.a, c.b, c.r); if (t > 0 && t < best) { best = t; bc = c; } }
    if (!bc) continue;
    const h = add(ro, scl(cam.D, best)), ba = sub(bc.b, bc.a), k = Math.max(0, Math.min(1, dot(sub(h, bc.a), ba) / dot(ba, ba)));
    const n = nrm(sub(h, add(bc.a, scl(ba, k)))), nv = [dot(n, cam.Ex), -n[0] * cam.sa + n[1] * cam.ca, n[2]];
    const l = nv[0] * LIGHT[0] + nv[1] * LIGHT[1] + nv[2] * LIGHT[2];
    const i = r * CELL + x;
    lt[i] = bc.mat === MAT.rib ? 2 : bc.mat === MAT.held2 ? 5 : 3; ld[i] = best; lv[i] = ramps[bc.mat][l > 0.52 ? 3 : l > -0.02 ? 2 : 1]; lY[i] = -h[0] * cam.sa + h[1] * cam.ca;
  }
  // 갓 — 방향 그림을 가장자리 가운데 자리에 놓는다(깊이 = 그 자리 깊이 + 그림의 깊이 차)
  const v = fr.noCanopy ? NO_CANOPY : canopyView(yawDeg, fr), qc = projOf(fr.C, cam), ai = Math.round(colOf(qc.sx)), aj = Math.round(rowOf(qc.sy));
  for (let j = 0; j < VIEW_H; j++) for (let i = 0; i < VIEW_W; i++) {
    const vi = j * VIEW_W + i, t = v.tone[vi];
    if (t < 0) continue;
    const x = ai + i - VIEW_OX, r = aj + j - VIEW_OY;
    if (x < 0 || r < 0 || x >= CELL || r >= CH) continue;
    const ci = r * CELL + x, d = qc.t + v.ds[vi];
    if (lt[ci] && ld[ci] <= d) continue;
    lt[ci] = v.tips.has(vi) ? 4 : 1; ld[ci] = d; lv[ci] = t;
  }
  // 섞기 — 갓은 실제 깊이 · 대 · 손잡이는 머리 · 몸통 가운데 면(그 밖은 실제 깊이)
  const yHead = -(u.headC[0] + 0) * cam.sa + (u.headC[1] + UMB_HEAD_PLANE) * cam.ca;
  const yTorso = -u.headC[0] * cam.sa + (u.headC[1] + UMB_TORSO_PLANE) * cam.ca;
  const drew = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const t = lt[i];
    if (!t) continue;
    const p = vox.part[i], under = cell[i * 4 + 3] > 0;
    let show;
    if (!under || !p) show = true;
    else if (t === 1 || t === 4) show = ld[i] < vox.depth[i];
    else if (HEAD_SET.has(p)) show = u.kind === 'rod' ? false : lY[i] > yHead;   // 371(5) 세워 든 낚싯대는 큰 머리가 대 아래쪽을 늘 가린다(360 의도 · 사용자 결정) — 우산은 359(5) 그대로
    else if (TORSO_SET.has(p)) show = lY[i] > yTorso;
    else show = ld[i] < vox.depth[i];
    if (!show) continue;
    const o = i * 4;
    if (t === 1 || t === 4) {
      if (!under) { cell[o] = cell[o + 1] = cell[o + 2] = 0; }
      cell[o + 3] = t === 4 ? (under ? UMB_A_TIP_OVER : UMB_A_TIP_EMPTY) : (under ? UMB_A_OVER : UMB_A_EMPTY) + lv[i];
    } else {
      cell[o] = (lv[i] >> 16) & 255; cell[o + 1] = (lv[i] >> 8) & 255; cell[o + 2] = lv[i] & 255; cell[o + 3] = 255;
      drew[i] = t;
    }
  }
  // 361 대 끝 자리 — 찌를 매다는 곳. 그 칸 알파를 `UMB_A_ROD_TIP`로 남긴다(텍스처를 만들 때 자리를 읽고 불투명으로 되돌린다)
  if (fr.tip) {
    const tq = projOf(fr.tip, cam), tx = Math.round(colOf(tq.sx)), tr = Math.round(rowOf(tq.sy));
    if (tx >= 0 && tr >= 0 && tx < CELL && tr < CH) {
      const o = (tr * CELL + tx) * 4;
      if (!cell[o + 3]) { const c = ramps[MAT.held][1]; cell[o] = (c >> 16) & 255; cell[o + 1] = (c >> 8) & 255; cell[o + 2] = c & 255; }
      cell[o + 3] = UMB_A_ROD_TIP; drew[tr * CELL + tx] = 3;
    }
  }
  // 대 · 손잡이 테두리 — 빈 이웃 칸에 그 재질의 가장 짙은 색(복셀 인형의 바깥 테두리와 같은 규칙)
  const add2 = [];
  for (let r = 0; r < CH; r++) for (let x = 0; x < CELL; x++) {
    const i = r * CELL + x;
    if (cell[i * 4 + 3] !== 0) continue;
    for (const [du, dv] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const xx = x + du, rr = r + dv;
      if (xx < 0 || rr < 0 || xx >= CELL || rr >= CH) continue;
      const j = rr * CELL + xx;
      if (drew[j]) { add2.push([i, ramps[drew[j] === 2 ? MAT.rib : drew[j] === 5 ? MAT.held2 : MAT.held][0]]); break; }
    }
  }
  for (const [i, c] of add2) { const o = i * 4; cell[o] = (c >> 16) & 255; cell[o + 1] = (c >> 8) & 255; cell[o + 2] = c & 255; cell[o + 3] = 255; }
}

/**
 * 362 낚시 자세 — 쥔 손 자리를 칸에 표시한다(대 · 릴 · 줄은 게임이 조준 방향 · 힘대로 그린다 · `RodCastView`).
 * 371(3) 깊이 지도(`depthOut`)의 그 픽셀에 **손의 실제 깊이**를 적는다 — 손이 몸에 가려지면 그 픽셀의 깊이는 손을 가린 몸 겉이라
 *   (사용자 리포트 「낚싯대가 캐릭터 앞으로」 — 뒤를 볼 때 7.8 ~ 11.7px 앞 · 던지기 최대 18.8px), 대가 몸 깊이에서 출발해 몸 위에 그려졌다.
 *   앞 · 뒤 표시도 몸통 면 하나가 아니라 그 픽셀의 겉 깊이와 견준다(가린 것이 팔 · 머리여도 맞게).
 */
export function markRodHand(cell, CH, E, dyOff, grip, yawDeg, depthOut, depthQ = 8, depthCot = CP / SP) {
  const cam = camOf(yawDeg), q = projOf(grip.hand, cam);
  const x = Math.round(q.sx + GX - 0.5), r = Math.round(q.sy + GY + E + dyOff - 0.5);
  if (x < 0 || r < 0 || x >= CELL || r >= CH) return;
  const i = r * CELL + x, o = i * 4;
  let front;
  if (depthOut) {
    const hand = Math.round((40 - q.t + (GY + E + dyOff) * depthCot) * depthQ), surf = depthOut[i];
    front = !cell[o + 3] || surf === -32768 || surf - hand <= 2.5 * depthQ;   // 손 두께(1 ~ 2px)만큼은 앞
    depthOut[i] = hand;
  } else {
    const yHand = q.Yv, yTorso = -grip.headC[0] * cam.sa + (grip.headC[1] + UMB_TORSO_PLANE) * cam.ca;
    front = yHand > yTorso;
  }
  if (!cell[o + 3]) { cell[o] = 0x2a; cell[o + 1] = 0x2e; cell[o + 2] = 0x36; }
  cell[o + 3] = front ? UMB_A_ROD_HAND_FRONT : UMB_A_ROD_HAND_BACK;
}
