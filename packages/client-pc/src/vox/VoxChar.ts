/**
 * @file VoxChar.ts
 * @description 351차 — 게임 캐릭터 설정(`CharConfig`) → 복셀 인형 · 얼굴 → 8방향 × 22자세 시트 (순수 함수 — DOM 없음)
 *
 * 그리기 정본은 같은 폴더의 `model.mjs` · `render.mjs` · `anim.mjs`(346 시안판과 같은 코드 — `tools/vox346`가 다시 내보낸다).
 * 웹 워커(`voxWorker.ts`)와 인물 미리 굽기 도구가 이 함수를 그대로 부른다.
 *
 * 시트 규격(`.agents/CHARACTER_VOX_SPEC.md` §2) — 칸 64 × 64 · 행 = 8방향(`VOX_DIRS`) · 열 = 22자세(`VOX_COLS`):
 *   대기 4 · 걷기 12 · 달리기 12 · 앉기 1 · 낚시 5(쥐기 · 젖힘 · 놓기 · 감기 둘) — 351 부드럽게(옛 6장)
 * 머리 형태는 SD 초안 하나(사용자 확정 — 고르는 단추 없음).
 */
import type { CharConfig, HairStyle, VoxShape } from '@tra/core';
import { CHAR_FOOT_Y, HAIR_COLORS, SKIN_TONES, EYE_COLORS, VOX_BARS } from '@tra/core';
import { MAT, bodyLift, buildParts, makeLook, voxelize, type VoxLook } from './model.mjs';
import { CELL, DIRS, GY, ramp, raycast, renderA } from './render.mjs';
import { ANIMS } from './anim.mjs';
import { drawUmbrella, markRodHand, type VoxUmbrella } from './umbrella.mjs';
import STAMP from './stamp.json';
import { DEPTH_COT, DEPTH_EMPTY, DEPTH_Q } from './depth.js';

/** 8방향 이름(행 차례) — 아래 · 오른쪽 아래 · 오른쪽 · 오른쪽 위 · 위 · 왼쪽 위 · 왼쪽 · 왼쪽 아래 */
export type VoxDir = 'down' | 'downright' | 'right' | 'upright' | 'up' | 'upleft' | 'left' | 'downleft';
export const VOX_DIRS: VoxDir[] = DIRS.map(([n]) => n as VoxDir);
export const VOX_CELL = CELL;

type AnimName = 'idle' | 'walk12' | 'run12' | 'sit' | 'fish' | 'cast' | 'crank' | 'chum' | 'haul';
/** 열 차례 — [동작, 그 동작의 몇 번째] */
export const VOX_COLS: [AnimName, number][] = [
  ...[0, 1, 2, 3].map((i): [AnimName, number] => ['idle', i]),
  ...Array.from({ length: 12 }, (_, i): [AnimName, number] => ['walk12', i]),
  ...Array.from({ length: 12 }, (_, i): [AnimName, number] => ['run12', i]),
  ['sit', 0],
  ...[0, 1, 2, 3, 4].map((i): [AnimName, number] => ['fish', i]),
  ...Array.from({ length: 12 }, (_, i): [AnimName, number] => ['cast', i]),   // 371 던지기 · 371(2) 오버헤드 6 · 쓰리쿼터 6 — 주인공 온 시트만(마을 사람 가벼운 시트에는 없다)
  ...[0, 1, 2, 3].map((i): [AnimName, number] => ['crank', i]),   // 371(2) 감기 넉 장(반대 손이 핸들을 돈다)
  ...[0, 1, 2].map((i): [AnimName, number] => ['chum', i]),   // 405 밑밥 주걱 던지기 세 장(뜨기 · 휘두르기 · 놓기) — 끝에 붙여 옛 열 번호는 그대로
  ...[0, 1].map((i): [AnimName, number] => ['haul', i]),   // 408(2) 통발 줄 손 번갈아 걷기 두 장 — 끝에 붙인다
];
/** 동작마다 첫 열 · 수 */
export const VOX_SEQ = { idle: [0, 4], walk: [4, 12], run: [16, 12], sit: [28, 1], fish: [29, 5], cast: [34, 12], crank: [46, 4], chum: [50, 3], haul: [53, 2] } as const;   // 351 — 걷기 · 달리기 12장(사용자 결정)

const pick = (arr: readonly number[], i: number): number => arr[Math.max(0, Math.min(arr.length - 1, i | 0))]!;

/** 게임 머리 모양 → 복셀 머리 모양(같은 이름이 대부분 · 없는 것은 가까운 것) */
function voxHair(h: HairStyle | string): string {
  const known = new Set(['none', 'short', 'buzz', 'curly', 'bob', 'long', 'pony', 'ponyLow', 'twin', 'bun', 'braid', 'topknot']);
  return known.has(h) ? h : 'short';
}

/** 조절 막대 값(없으면 기본값) */
export function voxBars(shape: VoxShape | undefined): Record<string, number> {
  const o: Record<string, number> = {};
  for (const [k, , mn, mx, , d] of VOX_BARS) o[k] = Math.max(mn, Math.min(mx, shape?.bars?.[k] ?? d));
  return o;
}

/**
 * 351 ② 팔레트 교체(사용자 결정) — 옷 · 장비 색은 굽지 않고 「표시 색」으로 구운 뒤 그릴 때 바꾼다.
 * 옷 칸은 색 하나에서 `ramp()` 네 단(테두리 · 그늘 · 기본 · 밝음)만 나오므로 표시 색 네 단 → 실제 색 네 단으로 정확히 갈린다.
 * 살 · 머리 · 눈은 얼굴 도장이 섞어 쓰는 색이 있어 그대로 굽는다(모양 키에 들어간다).
 */
const SENT = { shirt: 0x17d46e, pants: 0xd4176e, shoe: 0x6e17d4, hat: 0xd4b017, outer: 0x17a9d4, glove: 0x8ad417, pack: 0xd45a17 } as const;
type Slot = keyof typeof SENT;

/** 옷 종류(모양) — 색은 뺀다 */
function wearOf(cfg: CharConfig): Record<string, string | boolean | number> {
  const o = cfg.outfit;
  const w: Record<string, string | boolean | number> = { shirtKind: o.shirt, pantsKind: o.pants, shoeKind: o.shoes, hat: o.hat, outer: o.outer, gloves: o.gloves, pack: o.pack, held: o.held };
  if (o.hatStripe != null && o.hat !== 'none') w.hatStripe = o.hatStripe;
  // 359(3) 갓은 따로 그린 그림을 텍스처 만들 때 얹는다(`UmbrellaCanopy.ts`) — 인형에는 대 · 손잡이만 있어 우산 색 · 투명은 모양 키에 들지 않는다.
  //   `umb` = 우산 모형의 판(3 = 복셀 갓을 뺌 · 4 = 대를 머리 뒤로 · 5 = 곧은 우산 수식 그리기) — 옛 시트와 키를 가른다 · `umbHand` = 쥔 손
  if (o.held === 'umbrella') { w.umb = 5; w.umbHand = o.umbHand === 'L' ? 'L' : 'R'; }
  else if (o.held === 'rod') { w.heldv = 4; w.reel = o.reelLook ?? 'spin'; }   // 361 릴 생김새 · 대 끝 자리 표시(찌를 매다는 곳) · 362 낚시 자세의 대는 게임이 그린다(쥔 손 자리 표시)
  else if (o.held !== 'none') w.heldv = 2;   // 360 든 것은 그 사람의 오른손 · 낚싯대는 세워 든다(옛 시트와 키를 가른다)   // 359(5) 곧은 우산(수식 그리기) · 쥔 손
  // 371(2) 왼손으로 쥠 — 거울 자세(오른손은 키에 넣지 않아 옛 시트 · 마을 사람 파일 키가 그대로)
  //   ⚠ 위 if / else 사슬 밖에 둔다 — 사슬 가운데 끼우면 우산 · 낚싯대에도 heldv 2가 붙어 마을 사람 파일 키 275개가 바뀐다(371(2) 실측)
  if (o.held !== 'none' && o.held !== 'umbrella' && o.heldHand === 'L') w.heldHand = 'L';
  // 373 C(2) 허리에 찬 뜰채 · 갸프(없으면 키에 넣지 않는다 — 옛 시트 · 마을 사람 파일 키 그대로)
  if (o.waistL) w.waistL = o.waistL;
  if (o.waistR) w.waistR = o.waistR;
  if (o.outer !== 'none' && o.outerTrim != null) w.outerTrim = o.outerTrim;   // 359(2) 브랜드 옷 배색 · 반사띠(주인공만 — 모양 키에 든다)
  if (o.outer !== 'none' && o.outerReflect) w.outerReflect = true;   // 359(2) 투명 비닐 우산은 따로 굽는다(반투명은 팔레트로 못 바꾼다)   // 359 띠 무늬는 색째 굽는다(드문 표식 — 모양 키에 든다)
  return w;
}
/**
 * 358 — 나이 체형. 머리는 그대로(SD) · 목 아래 몸만 줄인다 — [가로, 앞뒤, 세로] · 노인은 앞으로 숙인다(도).
 * 나이는 `CharConfig.age`(주인공 22 · 인물은 `characterOf`가 나이대 대표값을 넣는다). 없으면 어른.
 */
export type VoxAgeBand = 'child' | 'teen' | 'adult' | 'elder';
export function voxAgeBand(cfg: Pick<CharConfig, 'age'>): VoxAgeBand {
  const a = cfg.age;
  if (typeof a !== 'number' || !Number.isFinite(a)) return 'adult';
  return a < 13 ? 'child' : a < 18 ? 'teen' : a >= 60 ? 'elder' : 'adult';
}
const AGE_BODY: Record<VoxAgeBand, { body: [number, number, number]; stoop: number }> = {
  child: { body: [0.84, 0.86, 0.7], stoop: 0 },
  teen: { body: [0.94, 0.95, 0.9], stoop: 0 },
  adult: { body: [1, 1, 1], stoop: 0 },
  elder: { body: [1, 1, 0.97], stoop: 9 },
};
/** 시트 모양 키 — 생김새 전부 + 옷 종류(옷 색 제외) + 나이 체형 */
export function voxShapeKey(cfg: CharConfig): string {
  const band = voxAgeBand(cfg);
  return JSON.stringify(band === 'adult' ? [cfg.look, wearOf(cfg)] : [cfg.look, wearOf(cfg), band]);
}
/** 옷 색 키 — 텍스처 이름에 붙인다 */
export function voxColorKey(cfg: CharConfig): string {
  const o = cfg.outfit;
  return [o.shirtColor, o.pantsColor, o.shoesColor, o.hatColor, o.outerColor, o.glovesColor, o.packColor, o.held === 'umbrella' ? o.umbColor ?? 0 : 0].map((c) => (c >>> 0).toString(36)).join('.');   // 359(3) 우산 색(갓은 텍스처 만들 때 칠한다)
}

/** 설정 → 복셀 인형 설정(시안판 `lookOf`와 같은 몸 옵션 — SD 머리 · 귀 보이게 · 머리끝 가늘게) · 옷 색은 표시 색 */
export function voxLookOf(cfg: CharConfig): VoxLook {
  const l = cfg.look, bars = voxBars(l.vox);
  const { eyeGap, ...headBars } = bars;
  const w = wearOf(cfg);
  return makeLook(l.sex, {
    headShape: 'oval2', chinMode: 'inside', maleWide: false, headForm: 'sd', headFwd: 1, torsoForm: 'base', outfit: 'clothes',
    longThick: 'width', longShape: l.vox?.tail ?? 'straight', hairFit: 'taper', earShow: true, ...headBars, eyeGap,
    ...AGE_BODY[voxAgeBand(cfg)],
    skin: pick(SKIN_TONES, l.skin), hair: pick(HAIR_COLORS, l.hair), hairStyle: voxHair(l.hairStyle), eye: pick(EYE_COLORS, l.eye),
    ...w, hat: w.hat === 'none' ? null : w.hat,
    // 359 수염 — 수염 색(HAIR_COLORS) · 모양(덥수룩 · 짧게)
    beardColor: l.beard >= 0 ? pick(HAIR_COLORS, l.beard) : null, beardStyle: l.beardStyle ?? 'full',
    fringeLift: l.fringe === 'high' ? 2.6 : 0,   // 359 앞머리 길이(사용자 결정 — 기본은 눈 바로 위 · 캐릭터 만들기에서 고른다)
    shirt: SENT.shirt, pants: SENT.pants, shoe: SENT.shoe, hatColor: SENT.hat, outerColor: SENT.outer, gloveColor: SENT.glove, packColor: SENT.pack,
  });
}

/** 표시 색 네 단 → 이 사람 옷 색 네 단 */
export function voxRecolorMap(cfg: CharConfig): Map<number, number> {
  const o = cfg.outfit;
  const want: Record<Slot, number> = { shirt: o.shirtColor, pants: o.pantsColor, shoe: o.shoesColor, hat: o.hatColor, outer: o.outerColor, glove: o.glovesColor, pack: o.packColor };
  const m = new Map<number, number>();
  for (const k of Object.keys(SENT) as Slot[]) {
    const a = ramp(SENT[k]), b = ramp(want[k] >>> 0);
    for (let i = 0; i < 4; i++) m.set(a[i]!, b[i]!);
  }
  return m;
}
/** 시트 픽셀을 이 사람 옷 색으로(새 배열) */
export function voxRecolor(data: Uint8ClampedArray, cfg: CharConfig): Uint8ClampedArray {
  const m = voxRecolorMap(cfg), out = new Uint8ClampedArray(data);
  for (let i = 0; i < out.length; i += 4) {
    if (!out[i + 3]) continue;
    const c = m.get((out[i]! << 16) | (out[i + 1]! << 8) | out[i + 2]!);
    if (c !== undefined) { out[i] = (c >> 16) & 255; out[i + 1] = (c >> 8) & 255; out[i + 2] = c & 255; }
  }
  return out;
}

/** 설정 → 얼굴(사용자가 찍은 도장 — 시안판 기본값과 같다) */
export function voxFaceOf(cfg: CharConfig): Record<string, unknown> {
  const l = cfg.look;
  const mouth = { smile: 'smile', neutral: 'lip', small: 'dot', open: 'o' }[l.mouth] ?? 'lip';
  // 359 눈썹 — 머리 색의 짙은 단(흰 · 밝은 머리는 한 단 밝게 — 하얀 눈썹이 까맣게 보이지 않게) · 굵기 0.7 넘으면 바깥 끝 한 칸 더
  const hc = pick(HAIR_COLORS, l.hair), hr = ramp(hc);
  const lum = 0.299 * ((hc >> 16) & 255) + 0.587 * ((hc >> 8) & 255) + 0.114 * (hc & 255);
  return {
    eye: 'basic', ew: 3, eh: 4, hl: 'screen', mouth, expr: 'neutral', browPos: 'attach', brow: 'none', browLen: 3, browThick: (l.brow ?? 0.5) > 0.7 ? 2 : 1,
    browAuto: (l.brow ?? 0.5) > 0.05, browColor: lum > 150 ? hr[1] : hr[0],
    sideAccent: false, sideInset: 2, blush: l.blush ? undefined : false,
    stamp: STAMP.stamp, hairMask: STAMP.hairMask, partMask: STAMP.partMask, sideAuto: false,
  };
}

/**
 * 시트 한 장(8방향 × 22자세 · RGBA). `onCell(n, total)` = 진행(워커가 진행 막대에 쓴다).
 * 한 명 약 5 ~ 8초(복셀 만들기가 대부분 — 자세마다 한 번 · 방향은 광선만 다시).
 */
/** 359(2) 칸 높이 — 우산 든 사람만 위로 16줄 늘린 64 × 80(갓이 머리 위로 올라간다 · 사용자 결정 「칸을 위로 늘리기」). 발 줄은 칸 아래에서 같은 자리 */
export const VOX_TALL_EXTRA = 16;
export function voxCellH(cfg: CharConfig): number { return cfg.outfit.held === 'umbrella' || cfg.outfit.held === 'rod' ? CELL + VOX_TALL_EXTRA : CELL; }   // 360 세워 든 낚싯대 끝도 머리 위로 나간다

/** 한 칸 굽기 — 발 줄 맞춤(dy) · 늘린 칸이면 위 줄은 발 줄을 내려 다시 쏜 결과에서(얼굴 도장 없이 · 겹친 줄로 테두리를 잇는다) */
/** `depthOut` — 370(2) 깊이 지도(CELL × CH · `depth.ts` 약속)를 채운다. 광선이 닿은 칸 = 40 − t(광선 깊이) · 테 · 도장 칸 = 가장 앞 이웃 */
function cellOf(vg: ReturnType<typeof voxelize>, built: ReturnType<typeof buildParts>, look: VoxLook, yaw: number, face: ReturnType<typeof voxFaceOf> | null, dy: number, CH: number, headOver = true, depthOut?: Int16Array): Uint8ClampedArray {
  const E = CH - CELL;
  const rcMain = raycast(vg, yaw, headOver), rcUp = E > 0 ? raycast(vg, yaw, headOver, GY + E) : null;
  const main = renderA(vg, built, look, yaw, face ? { face, rc: rcMain } : { rc: rcMain, eyes: false });
  const up = rcUp ? renderA(vg, built, look, yaw, { rc: rcUp, eyes: false }) : null;
  const out = new Uint8ClampedArray(CELL * CH * 4);
  // 359(5) 우산 — 칸마다 복셀 부위 · 깊이(테두리 칸은 이웃에서 빌린다)를 같이 모아 둔다
  const umb = (built as { umbrella?: VoxUmbrella | null }).umbrella ?? null;
  const hitOf = umb ? new Int32Array(CELL * CH).fill(-1) : null, depOf = umb ? new Float32Array(CELL * CH).fill(1e9) : null;
  for (let r = 0; r < CH; r++) {
    const y = r - E - dy;   // 본 칸의 줄
    let src: Uint8ClampedArray | null = null, sy = 0, rc = rcMain;
    if (y >= 0 && y < CELL) { src = main; sy = y; }
    else if (up && rcUp && y < 0 && y + E >= 0) { src = up; sy = y + E; rc = rcUp; }   // 위 칸은 발 줄을 E만큼 내려 쏘았다 — 본 칸 줄 y = 위 칸 줄 y + E
    if (!src) continue;
    out.set(src.subarray(sy * CELL * 4, (sy + 1) * CELL * 4), r * CELL * 4);
    if (depthOut) {
      // 모형 원점(발)은 본 칸 GY줄 · 늘린 칸이면 E · 발 맞춤 dy만큼 아래 — 깊이 = (40 − t) + 원점 줄 × cot20
      const base = (GY + E + dy) * DEPTH_COT;
      for (let x = 0; x < CELL; x++) {
        if (rc.hit[sy * CELL + x]! < 0) continue;
        depthOut[r * CELL + x] = Math.round((40 - (rc.depth as Float32Array)[sy * CELL + x]! + base) * DEPTH_Q);
      }
    }
    if (hitOf && depOf) for (let x = 0; x < CELL; x++) { hitOf[r * CELL + x] = rc.hit[sy * CELL + x]!; depOf[r * CELL + x] = (rc.depth as Float32Array)[sy * CELL + x]!; }
  }
  if (umb && hitOf && depOf) {
    const part: (string | null)[] = new Array(CELL * CH).fill(null), depth = new Float32Array(CELL * CH).fill(1e9);
    const vp = (vg as unknown as { part: string[] }).part;
    for (let i = 0; i < CELL * CH; i++) {
      if (hitOf[i]! >= 0) { part[i] = vp[hitOf[i]!] ?? null; depth[i] = depOf[i]!; continue; }
      if (!out[i * 4 + 3]) continue;
      // 테두리 · 도장 칸 — 4이웃 중 가장 앞(깊이 작은) 칸의 부위
      const x = i % CELL, r = (i - x) / CELL;
      for (const [dx, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const xx = x + dx, rr = r + dr;
        if (xx < 0 || rr < 0 || xx >= CELL || rr >= CH) continue;
        const j = rr * CELL + xx;
        if (hitOf[j]! >= 0 && depOf[j]! < depth[i]!) { part[i] = vp[hitOf[j]!] ?? null; depth[i] = depOf[j]!; }
      }
    }
    drawUmbrella(out, CH, E, dy, umb, yaw, look, { part, depth });
  }
  // 362 낚시 자세 — 낚싯대를 쥔 손 자리(대 · 릴 · 줄은 게임이 그린다)
  const grip = (built as { rodGrip?: { hand: number[]; headC: number[] } | null }).rodGrip;
  if (grip) markRodHand(out, CH, E, dy, grip, yaw, depthOut, DEPTH_Q, DEPTH_COT);   // 371(3) 손의 실제 깊이를 깊이 지도에
  if (depthOut) {
    // 테 · 도장 · 대 칸 — 4이웃 중 가장 앞 칸의 깊이(한 겹)
    const fill: [number, number][] = [];
    for (let i = 0; i < CELL * CH; i++) {
      if (!out[i * 4 + 3] || depthOut[i] !== DEPTH_EMPTY) continue;
      const x = i % CELL, r = (i - x) / CELL;
      let best: number = DEPTH_EMPTY;
      for (const [dx, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const xx = x + dx, rr = r + dr;
        if (xx < 0 || rr < 0 || xx >= CELL || rr >= CH) continue;
        const q = depthOut[rr * CELL + xx]!;
        if (q > best) best = q;
      }
      if (best !== DEPTH_EMPTY) fill.push([i, best]);
    }
    for (const [i, q] of fill) depthOut[i] = q;
  }
  return out;
}

/** `stride` — 409(9) 걷기 열을 성큼걸음(34°)으로(주인공 온 시트). 미리 굽는 마을 사람은 26° 그대로 */
export function renderVoxSheet(cfg: CharConfig, onCell?: (n: number, total: number) => void, stride = false): { w: number; h: number; data: Uint8ClampedArray; depth: Int16Array } {
  const look = voxLookOf(cfg), face = voxFaceOf(cfg), CH = voxCellH(cfg);
  const w = CELL * VOX_COLS.length, h = CH * DIRS.length;
  const data = new Uint8ClampedArray(w * h * 4);
  const depth = new Int16Array(w * h).fill(DEPTH_EMPTY);   // 370(2) 목줄 입체 가림
  const cd = new Int16Array(CELL * CH);
  // 발 기준 줄을 게임 셀(`CHAR_FOOT_Y`)에 맞춘다 — 굽는 칸은 GY에 발을 둔다. 358 — 몸을 줄인 사람은 뜬 발만큼 더 내린다(화면 세로 = cos 20°)
  const dy = CHAR_FOOT_Y - GY + Math.round(bodyLift(look) * Math.cos((20 * Math.PI) / 180));
  VOX_COLS.forEach(([anim, i], col) => {
    const built = buildParts(look, ANIMS[stride && anim === 'walk12' ? 'stride12' : anim].pose(i));
    const vg = voxelize(built);
    DIRS.forEach(([, yaw], row) => {
      cd.fill(DEPTH_EMPTY);
      const cell = cellOf(vg, built, look, yaw, face, dy, CH, true, cd);
      for (let y = 0; y < CH; y++) {
        data.set(cell.subarray(y * CELL * 4, (y + 1) * CELL * 4), ((row * CH + y) * w + col * CELL) * 4);
        depth.set(cd.subarray(y * CELL, (y + 1) * CELL), (row * CH + y) * w + col * CELL);
      }
    });
    onCell?.(col + 1, VOX_COLS.length);
  });
  return { w, h, data, depth };
}

/** 409(9) 자전거 시트 — 8방향 × 페달 여덟 장. 칸 64 × 80(위 8줄 = 안장 높이 · 아래 8줄 = 아래 · 위를 볼 때 앞뒤 바퀴가 발 줄보다 내려온다) */
export const VOX_RIDE = { frames: 8, h: CELL + 16, down: 8 } as const;
export function renderVoxRide(cfg: CharConfig): { w: number; h: number; data: Uint8ClampedArray } {
  const look = voxLookOf(cfg), face = voxFaceOf(cfg), { frames: n, h: CH, down: D } = VOX_RIDE, E = CH - CELL - D;
  const w = CELL * n, data = new Uint8ClampedArray(w * CH * DIRS.length * 4), dy = CHAR_FOOT_Y - GY + Math.round(bodyLift(look) * Math.cos((20 * Math.PI) / 180));
  for (let i = 0; i < n; i++) {
    const built = buildParts(look, ANIMS.ride.pose(i)), vg = voxelize(built);
    DIRS.forEach(([, yaw], row) => {
      const main = renderA(vg, built, look, yaw, { face, rc: raycast(vg, yaw) });
      // 본 칸 밖의 줄 — 발 줄을 내리거나(위) 올려(아래) 한 번 더 쏜다(얼굴 도장 없이)
      const up = renderA(vg, built, look, yaw, { rc: raycast(vg, yaw, true, GY + 16), eyes: false }), low = renderA(vg, built, look, yaw, { rc: raycast(vg, yaw, true, GY - 16), eyes: false });
      for (let r = 0; r < CH; r++) {
        const y = r - E - dy, src = y < 0 ? up : y >= CELL ? low : main, sy = y < 0 ? y + 16 : y >= CELL ? y - 16 : y;
        if (sy >= 0 && sy < CELL) data.set(src.subarray(sy * CELL * 4, (sy + 1) * CELL * 4), ((row * CH + r) * w + i * CELL) * 4);
      }
    });
  }
  return { w, h: CH * DIRS.length, data };
}

/** 359(2) 검수 · 미리보기용 — 대기 첫 자세 방향 몇 개(늘린 칸이면 64 × 80) */
export function renderVoxCells(cfg: CharConfig, rows: number[]): { h: number; cells: Uint8ClampedArray[] } {
  const look = voxLookOf(cfg), face = voxFaceOf(cfg), CH = voxCellH(cfg);
  const built = buildParts(look, ANIMS.idle.pose(0));
  const vg = voxelize(built);
  const dy = CHAR_FOOT_Y - GY + Math.round(bodyLift(look) * Math.cos((20 * Math.PI) / 180));
  return { h: CH, cells: rows.map((row) => voxRecolor(cellOf(vg, built, look, DIRS[row]![1], face, dy, CH), cfg)) };
}

/**
 * 359(2) 옷만 구워 내기(상세보기 · 가방 칸 그림) — 대기 자세 한 방향.
 * 사람 칸은 비우고 굽는다(옷 안쪽이 보인다 · 테두리는 그리기가 두른다). 사용자 결정 「복셀 인형에서 옷만 구워 내기」(그림이 어색하면 나중에 바꾼다).
 */
export function renderVoxGarment(cfg: CharConfig, row: number, kind: 'outer' | 'umbrella'): { w: number; h: number; data: Uint8ClampedArray } {
  const look = voxLookOf(cfg), CH = voxCellH(cfg), E = CH - CELL;
  // 겉옷은 팔을 조금 벌린 자세(소매가 몸통과 갈라져 보이게 — 옷걸이에 건 모양)
  const pose = { ...ANIMS.idle.pose(0) } as Record<string, unknown>;
  if (kind === 'outer') { pose.armL = { swing: 0, abduct: 30, elbow: 6 }; pose.armR = { swing: 0, abduct: 30, elbow: 6 }; }
  const built = buildParts(look, pose);
  const yaw0 = DIRS[row]![1];
  // 359(5) 우산은 사람 없이 우산만 — 대 · 손잡이 · 갓을 수식으로 그린다(갓은 단계 픽셀 — 그림을 쓰는 쪽이 `paintUmbrella`로 칠한다)
  if (kind === 'umbrella') {
    const out = new Uint8ClampedArray(CELL * CH * 4);
    const u = (built as { umbrella?: VoxUmbrella | null }).umbrella;
    if (u) drawUmbrella(out, CH, E, 0, u, yaw0, look, { part: new Array<string | null>(CELL * CH).fill(null), depth: new Float32Array(CELL * CH).fill(1e9) });
    return { w: CELL, h: CH, data: voxRecolor(out, cfg) };
  }
  const vg = voxelize(built);
  const yaw = DIRS[row]![1];
  const keep = new Set<number>([MAT.outer!, MAT.trim!, MAT.reflect!]);
  // 사람(살 · 머리 · 속옷 · 바지 …) 칸을 비운다 — 광선이 몸을 지나 옷 안쪽까지 닿는다(보이지 않는 마네킹에 입힌 옷)
  const mat = vg.mat;
  for (let i = 0; i < mat.length; i++) if (mat[i] && !keep.has(mat[i]!)) mat[i] = 0;
  const main = renderA(vg, built, look, yaw, { rc: raycast(vg, yaw, false), eyes: false });
  const up = E > 0 ? renderA(vg, built, look, yaw, { rc: raycast(vg, yaw, false, GY + E), eyes: false }) : null;
  const out = new Uint8ClampedArray(CELL * CH * 4);
  for (let r = 0; r < CH; r++) {
    const y = r - E;
    const src = y >= 0 ? main : up;
    const sy = y >= 0 ? y : y + E;
    if (src && sy >= 0 && sy < CELL) out.set(src.subarray(sy * CELL * 4, (sy + 1) * CELL * 4), r * CELL * 4);
  }
  return { w: CELL, h: CH, data: voxRecolor(out, cfg) };
}

/**
 * 359 — 캐릭터 만들기 미리보기: 대기 첫 자세를 방향 몇 개만(복셀 한 번 · 광선만 방향마다). 옷 색까지 입힌 64 × 64 칸들.
 * 온 시트(5 ~ 8초)를 기다리지 않고 막대를 끄는 동안 바로 보여 준다(한 번 약 0.1 ~ 0.3초).
 */
export function renderVoxIdle(cfg: CharConfig, rows: number[]): Uint8ClampedArray[] {
  const look = voxLookOf(cfg), face = voxFaceOf(cfg);
  const built = buildParts(look, ANIMS.idle.pose(0));
  const vg = voxelize(built);
  const dy = CHAR_FOOT_Y - GY + Math.round(bodyLift(look) * Math.cos((20 * Math.PI) / 180));
  return rows.map((row) => {
    const [, yaw] = DIRS[row]!;
    const cell = renderA(vg, built, look, yaw, { face, rc: raycast(vg, yaw) });
    const out = new Uint8ClampedArray(CELL * CELL * 4);
    for (let y = 0; y < CELL; y++) { const ty = y + dy; if (ty >= 0 && ty < CELL) out.set(cell.subarray(y * CELL * 4, (y + 1) * CELL * 4), ty * CELL * 4); }
    return voxRecolor(out, cfg);
  });
}
