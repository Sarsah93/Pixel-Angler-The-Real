/**
 * @file VehicleArt.ts
 * @description 차(주행 · 주차)를 코드로 찍는다 — 캐릭터 · 길가 소품과 같은 도트 방식 (338차 · 브랜치 `claude/map-scale-337`)
 *
 * 사용자 지시(2026-12-01) — 「남은 그림(차·길·지형·고도) 먼저 해줘」 · 「캐릭터 제외한 모든 구성 요소들 픽셀/느낌 맞는 그래픽으로 정합」.
 *
 * 옛 그림은 타일셋 차(22 × 29px · 25 × 44px)를 4배 · 3배로 키운 것이라 입자가 6 ~ 8px였다(캐릭터 · 건물은 2px).
 * 여기서는 위에서 본 차를 아트 한 칸 = 화면 2px로 찍는다(`PropArt`와 같은 격자 · 세 단 색 · 왼쪽 위 빛 · 무리 테두리).
 *
 *  - 차종 넷: 승용차 · 소형차 · 승합차 · 1톤 트럭(짐칸 — 빈 칸 / 생선 상자 / 그물)
 *  - 크기: 폭 32 ~ 36px · 길이 56 ~ 80px — 가장 작은 차도 캐릭터(세로 56px)보다 길다(R8) · 한 차로(약 45px)에 든다
 *  - 방향 넷(위 · 아래 · 왼 · 오른)을 따로 굽는다 — 빛이 늘 왼쪽 위에서 온다. 비스듬한 길은 「위」 그림을 돌려 쓴다(`rot` — 그림자 없음)
 * 값(차종 · 칠 색 · 짐)을 바꾸면 그림이 바뀐다 — 그림 파일이 없다.
 */

import Phaser from 'phaser';
import { CELL, Grid, mix, ramp, rng } from './PropArt.js';
import { PRERENDER_VEHICLES, VEHICLE_ANGLES } from '../../data/PrerenderVehicleArt.js';

export type CarKind = 'sedan' | 'compact' | 'van' | 'truck';
export type CarDir = 'up' | 'down' | 'left' | 'right';
export type CarCargo = 'none' | 'boxes' | 'net';

export interface CarLook {
  kind: CarKind;
  /** 칠 색(바탕 — 밝은 단 · 그늘 단은 여기서 뽑는다) */
  paint: number;
  /** 지붕 등(택시) */
  taxi?: boolean;
  /** 트럭 짐칸에 실은 것 */
  cargo?: CarCargo;
}

/** 차종 치수(아트 칸) — 길이는 앞에서 뒤로: 범퍼 1 + 보닛 + 앞 유리 + 지붕 + 뒷유리 + 트렁크 + 범퍼 1 */
interface Spec { w: number; hood: number; glassF: number; roof: number; glassR: number; trunk: number; bed?: number }
const SPECS: Record<CarKind, Spec> = {
  sedan: { w: 18, hood: 9, glassF: 5, roof: 10, glassR: 4, trunk: 6 },      // 36칸 = 72px
  compact: { w: 16, hood: 6, glassF: 4, roof: 9, glassR: 3, trunk: 4 },     // 28칸 = 56px
  van: { w: 18, hood: 5, glassF: 5, roof: 21, glassR: 3, trunk: 2 },        // 38칸 = 76px
  truck: { w: 18, hood: 2, glassF: 4, roof: 7, glassR: 0, trunk: 0, bed: 24 },   // 40칸 = 80px
};

const GLASS = 0x27333f, GLASS_HI = 0x6f8da6, GLASS_LO = 0x1b242d;
const TRIM = 0x2a2d34, TIRE = 0x1c1e24;
const LAMP = 0xfff0b0, TAIL = 0xc8322e;

/** 위를 보는 차 한 대(테두리 한 칸 여유 포함) */
function carUp(look: CarLook): Grid {
  const sp = SPECS[look.kind];
  const w = sp.w;
  const len = 1 + sp.hood + sp.glassF + sp.roof + sp.glassR + sp.trunk + (sp.bed ? 1 + sp.bed : 0) + 1;
  const g = new Grid(w + 2, len + 2);
  const [hi, mid, lo] = ramp(look.paint);
  const put = (x: number, y: number, c: number): void => g.put(x + 1, y + 1, c);
  /** 차체 한 줄 — 왼쪽 두 칸 밝게 · 오른쪽 두 칸 그늘(빛 = 왼쪽 위) */
  const bodyRow = (y: number, x0 = 1, x1 = w - 2): void => {
    for (let x = x0; x <= x1; x++) put(x, y, x <= x0 + 1 ? hi : x >= x1 - 1 ? lo : mid);
  };
  let y = 0;
  // 앞 범퍼 + 전조등
  for (let x = 2; x <= w - 3; x++) put(x, y, TRIM);
  y++;
  const hoodEnd = y + sp.hood - 1;
  for (; y <= hoodEnd; y++) bodyRow(y);
  for (const x of [1, 2, 3, w - 4, w - 3, w - 2]) put(x, 1, LAMP);
  for (let x = 6; x <= w - 7; x++) put(x, 1, TRIM);                       // 그릴
  if (sp.hood >= 5) for (let yy = 3; yy <= hoodEnd - 1; yy++) { put(5, yy, mix(mid, hi, 0.5)); put(w - 6, yy, mix(mid, lo, 0.5)); }   // 보닛 주름
  // 앞 유리 — 첫 줄이 넓고 지붕 쪽이 좁다
  const gf0 = y;
  for (let k = 0; k < sp.glassF; k++, y++) {
    const inset = k === 0 ? 2 : 3;
    bodyRow(y);
    for (let x = inset; x <= w - 1 - inset; x++) put(x, y, k === 0 ? GLASS_LO : GLASS);
  }
  for (let k = 0; k < Math.min(3, sp.glassF - 1); k++) { put(4 + k, gf0 + 1 + k, GLASS_HI); put(5 + k, gf0 + 1 + k, GLASS_HI); }   // 비친 빛
  put(0, gf0, lo); put(w - 1, gf0, lo);                                   // 옆 거울
  // 지붕 — 옆 창이 가는 띠로 보인다
  const roof0 = y;
  for (let k = 0; k < sp.roof; k++, y++) {
    bodyRow(y);
    put(2, y, GLASS); put(w - 3, y, GLASS_LO);
    for (let x = 3; x <= w - 4; x++) put(x, y, x <= 4 ? mix(hi, 0xffffff, 0.18) : x >= w - 5 ? mid : hi);
  }
  if (look.kind === 'van') for (let yy = roof0 + 2; yy < roof0 + sp.roof - 2; yy++) { put(5, yy, mid); put(w - 6, yy, mid); }   // 지붕 레일
  if (look.taxi) {                                                        // 지붕 등
    const ty = roof0 + (sp.roof >> 1) - 1, tx = (w >> 1) - 2;
    for (let i = 0; i < 4; i++) { put(tx + i, ty, 0xf7d65a); put(tx + i, ty + 1, 0xd9a52e); }
  }
  // 뒷유리
  for (let k = 0; k < sp.glassR; k++, y++) {
    bodyRow(y);
    for (let x = 3; x <= w - 4; x++) put(x, y, k === sp.glassR - 1 ? GLASS_LO : GLASS);
  }
  // 트렁크
  for (let k = 0; k < sp.trunk; k++, y++) bodyRow(y);
  // 짐칸(트럭) — 적재함 벽 + 바닥 널 + 짐
  if (sp.bed) {
    for (let x = 3; x <= w - 4; x++) put(x, y, TRIM);                     // 운전석과 짐칸 사이
    y++;
    const b0 = y, b1 = y + sp.bed - 1;
    const floor = 0x8b9097, floorLo = 0x70757c;
    for (; y <= b1; y++) {
      for (let x = 1; x <= w - 2; x++) {
        const wall = x === 1 || x === w - 2 || y === b0 || y === b1;
        put(x, y, wall ? (x === 1 || y === b0 ? mid : lo) : (y - b0) % 4 === 0 ? floorLo : floor);
      }
    }
    const rnd = rng((look.paint ^ 0x5bd1) + (look.cargo === 'net' ? 7 : 3));
    if (look.cargo === 'boxes') {
      // 스티로폼 생선 상자 · 플라스틱 상자 — 두 줄로 쌓는다
      const tones: [number, number][] = [[0xeef2f4, 0xc5ccd2], [0xeef2f4, 0xc5ccd2], [0x3f7fc0, 0x2c5c91], [0xe0b23a, 0xb0872a]];
      for (let by = b0 + 2; by + 4 <= b1 - 1; by += 5) {
        for (const bx of [3, w - 9]) {
          if (rnd() < 0.2) continue;
          const [top, side] = tones[Math.floor(rnd() * tones.length)];
          for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) put(bx + i, by + j, j === 3 || i === 5 ? side : top);
          put(bx + 1, by + 1, mix(top, 0xffffff, 0.5));
        }
      }
    } else if (look.cargo === 'net') {
      // 그물 더미 + 부표 둘
      const [nh, nm, nl] = ramp(0x3f7a58);
      const cx = w / 2 - 0.5, cy = (b0 + b1) / 2 + 1, rx = w / 2 - 3.5, ry = sp.bed / 2 - 4;
      for (let yy = b0 + 1; yy < b1; yy++) for (let x = 2; x <= w - 3; x++) {
        const d = ((x - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2;
        if (d > 1) continue;
        const lit = -((x - cx) / rx + (yy - cy) / ry) * 0.5 + ((x + yy) % 2 ? 0.14 : -0.14);
        put(x, yy, lit > 0.28 ? nh : lit < -0.2 ? nl : nm);
      }
      for (const [fx, fy] of [[4, b0 + 3], [w - 6, b1 - 4]] as const) { put(fx, fy, 0xe86a3a); put(fx + 1, fy, 0xe86a3a); put(fx, fy + 1, 0xb84a26); put(fx + 1, fy + 1, 0xb84a26); }
    }
  }
  // 후미등 + 뒤 범퍼
  for (const x of [1, 2, 3, w - 4, w - 3, w - 2]) put(x, y - 1, TAIL);
  for (let x = 2; x <= w - 3; x++) put(x, y, TRIM);
  // 바퀴 — 옆으로 한 칸 나온 타이어
  const axleF = 1 + Math.max(1, Math.min(sp.hood - 2, 3)), axleR = len - (sp.bed ? 9 : 8);
  for (const ay of [axleF, axleR]) for (let k = 0; k < 4; k++) { put(0, ay + k, TIRE); put(w - 1, ay + k, TIRE); }
  g.outline();
  return g;
}

function flipV(g: Grid): Grid {
  const o = new Grid(g.w, g.h);
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) o.c[g.h - 1 - y][x] = g.c[y][x];
  return o;
}
function flipH(g: Grid): Grid {
  const o = new Grid(g.w, g.h);
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) o.c[y][g.w - 1 - x] = g.c[y][x];
  return o;
}
/** 시계 방향 90도 — 「위」를 보는 차가 「오른쪽」을 본다(차의 왼쪽 = 밝은 쪽이 화면 위로 온다) */
function rotCW(g: Grid): Grid {
  const o = new Grid(g.h, g.w);
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) o.c[x][g.h - 1 - y] = g.c[y][x];
  return o;
}

/** 그림자 여유(아트 칸) — 사방에 같게 두어 그림 중심이 차 중심이다 */
const PAD = 2;

function lookKey(look: CarLook): string {
  return `${look.kind}_${look.paint.toString(16)}${look.taxi ? 't' : ''}${look.cargo && look.cargo !== 'none' ? `_${look.cargo}` : ''}`;
}

/**
 * 차 그림 텍스처 키(없으면 굽는다).
 *  - `dir` 넷 = 그 방향으로 선 차(그림자 포함 — 오른쪽 아래로 한 칸)
 *  - `'rot'` = 위를 보는 차 · 그림자 없음(비스듬한 길에서 스프라이트를 돌려 쓴다)
 */
export function vehicleTexture(scene: Phaser.Scene, look: CarLook, dir: CarDir | 'rot'): string | null {
  if (dir !== 'rot') { const pk = prerenderedCar(scene, look, dir); if (pk) return pk; }   // PIXEL_GRID 3 — 3D로 구운 1px 그림이 먼저
  const key = `pa_car_${lookKey(look)}_${dir}`;
  if (scene.textures.exists(key)) return key;
  const up = carUp(look);
  const g = dir === 'down' ? flipV(up) : dir === 'right' ? rotCW(up) : dir === 'left' ? flipH(rotCW(up)) : up;
  const cv = scene.textures.createCanvas(key, (g.w + PAD * 2) * CELL, (g.h + PAD * 2) * CELL);
  if (!cv) return null;
  const ctx = cv.getContext();
  if (dir !== 'rot') {
    ctx.fillStyle = 'rgba(12, 14, 22, 0.26)';
    for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
      if (g.c[y][x] !== null) ctx.fillRect((x + PAD + 1) * CELL, (y + PAD + 1) * CELL, CELL, CELL);
    }
  }
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
    const c = g.c[y][x];
    if (c === null) continue;
    ctx.fillStyle = `#${c.toString(16).padStart(6, '0')}`;
    ctx.fillRect((x + PAD) * CELL, (y + PAD) * CELL, CELL, CELL);
  }
  cv.refresh();
  return key;
}

// ── 거리에 서는 차들 — 흰색 · 은색 · 쥐색이 많고, 항구 마을이라 파란 1톤 트럭이 흔하다 ──
const WHITE = 0xe9e9e4, SILVER = 0xb4bac2, GRAPHITE = 0x4b505b, BLACK = 0x2f323a;
const NAVY = 0x2f4f80, RED = 0xb5403a, GREEN = 0x3d7a5a, TRUCK_BLUE = 0x2f66b0, TAXI = 0xe08a2e;

/** 달리는 차 — 앞쪽일수록 흔하다(난수 한 번으로 고른다) */
export const TRAFFIC_LOOKS: CarLook[] = [
  { kind: 'sedan', paint: WHITE }, { kind: 'sedan', paint: SILVER }, { kind: 'sedan', paint: GRAPHITE },
  { kind: 'sedan', paint: BLACK }, { kind: 'sedan', paint: NAVY }, { kind: 'sedan', paint: RED },
  { kind: 'compact', paint: WHITE }, { kind: 'compact', paint: RED }, { kind: 'compact', paint: GREEN },
  { kind: 'van', paint: WHITE }, { kind: 'van', paint: GRAPHITE },
  { kind: 'truck', paint: TRUCK_BLUE, cargo: 'boxes' }, { kind: 'truck', paint: TRUCK_BLUE, cargo: 'none' },
  { kind: 'truck', paint: WHITE, cargo: 'net' },
  { kind: 'sedan', paint: SILVER, taxi: true }, { kind: 'sedan', paint: TAXI, taxi: true },
];

/** 세워 둔 차 — 옛 표(승용차 3색 · 픽업 3색) 순서에 맞춘 여섯 + 넷 */
export const PARKED_LOOKS: CarLook[] = [
  { kind: 'sedan', paint: NAVY }, { kind: 'sedan', paint: WHITE }, { kind: 'sedan', paint: RED },
  { kind: 'truck', paint: TRUCK_BLUE, cargo: 'boxes' }, { kind: 'truck', paint: WHITE, cargo: 'net' }, { kind: 'truck', paint: TRUCK_BLUE, cargo: 'none' },
  { kind: 'sedan', paint: SILVER }, { kind: 'sedan', paint: GRAPHITE }, { kind: 'compact', paint: WHITE }, { kind: 'van', paint: SILVER },
];

/** 편집기(F7)로 손수 놓은 차 소품 id → 코드 그림(큰 지도) */
const PROP_CARS: Record<string, [CarLook, CarDir]> = {
  car_a: [{ kind: 'sedan', paint: GREEN }, 'right'], car_c: [{ kind: 'sedan', paint: SILVER }, 'right'], car_e: [{ kind: 'sedan', paint: TAXI }, 'right'],
  car_g: [{ kind: 'sedan', paint: GREEN }, 'up'], car_i: [{ kind: 'sedan', paint: SILVER }, 'up'], car_k: [{ kind: 'sedan', paint: TAXI }, 'up'],
  pickup_blue: [{ kind: 'truck', paint: TRUCK_BLUE, cargo: 'boxes' }, 'up'], pickup_green: [{ kind: 'truck', paint: GREEN, cargo: 'net' }, 'up'],
  pickup_red: [{ kind: 'truck', paint: RED, cargo: 'none' }, 'up'],
  pickup_blue_side: [{ kind: 'truck', paint: TRUCK_BLUE, cargo: 'none' }, 'right'], pickup_red_side: [{ kind: 'truck', paint: RED, cargo: 'boxes' }, 'left'],
  tdcar_blue: [{ kind: 'sedan', paint: NAVY }, 'up'], tdcar_red_side: [{ kind: 'sedan', paint: RED }, 'right'],
};

/** 소품 id가 차면 그 코드 그림 키 · 아니면 null */
export function vehiclePropTexture(scene: Phaser.Scene, id: string): string | null {
  const hit = PROP_CARS[id];
  return hit ? vehicleTexture(scene, hit[0], hit[1]) : null;
}

// ── PIXEL_GRID 3(2026-12-04) — 3D로 구운 차 · 배(1px · 16방향 띠 — `tools/prerender/bake_game_vehicles.py`) ──

const PAINT_NAME: Record<number, string> = {
  [WHITE]: 'white', [SILVER]: 'silver', [GRAPHITE]: 'graphite', [BLACK]: 'black', [NAVY]: 'navy',
  [RED]: 'red', [GREEN]: 'green', [TRUCK_BLUE]: 'blue', [TAXI]: 'taxi',
};

/** 차 모습 → 구운 그림 id(`car_<종류>_<칠>[_taxi][_<짐>]`) */
export function vehicleLookId(look: CarLook): string {
  return `car_${look.kind}_${PAINT_NAME[look.paint] ?? 'white'}${look.taxi ? '_taxi' : ''}${look.cargo && look.cargo !== 'none' ? `_${look.cargo}` : ''}`;
}
/** 구운 띠의 텍스처 키 */
export function vehicleSheetKey(id: string): string { return `veh_${id}`; }
/** 부트가 싣는 띠 목록(키 · 파일 · 칸 크기) */
export function vehicleSheetFiles(): { key: string; file: string; fw: number; fh: number }[] {
  return Object.entries(PRERENDER_VEHICLES).map(([id, a]) => ({ key: vehicleSheetKey(id), file: a.file, fw: a.fw, fh: a.fh }));
}
/** 각도 칸(0 = 앞이 위 · 시계 방향) */
export function vehicleFrame(angle: number): number {
  const t = (((angle / (Math.PI * 2)) % 1) + 1) % 1;
  return Math.round(t * VEHICLE_ANGLES) % VEHICLE_ANGLES;
}

/** 세워 둔 차 그림의 기준점 · 충돌 치수(옛 코드 그림 치수 그대로 — 자리 · 충돌이 바뀌지 않게) */
const VEH_ORIGIN = new Map<string, { x: number; y: number }>();
const VEH_BODY = new Map<string, { width: number; height: number }>();
export function vehicleOrigin(key: string): { x: number; y: number } | undefined { return VEH_ORIGIN.get(key); }
export function vehicleBody(key: string): { width: number; height: number } | undefined { return VEH_BODY.get(key); }

/**
 * 방향 넷 중 하나로 선 차 — 구운 띠에서 그 칸(위 0 · 오른쪽 4 · 아래 8 · 왼쪽 12)을 떼어 한 장으로.
 * 옛 그림은 「그림 아래 가운데 = 놓는 점」이었다 — 새 그림도 차의 남쪽 끝이 옛 그림과 같은 자리에 오게 기준점을 잡는다.
 */
function prerenderedCar(scene: Phaser.Scene, look: CarLook, dir: CarDir): string | null {
  const id = vehicleLookId(look), art = PRERENDER_VEHICLES[id], sk = vehicleSheetKey(id);
  if (!art || !scene.textures.exists(sk)) return null;
  const key = `veh1_${id}_${dir}`;
  if (!scene.textures.exists(key)) {
    const k = ({ up: 0, right: 4, down: 8, left: 12 } as const)[dir] * (VEHICLE_ANGLES / 16);
    const cv = scene.textures.createCanvas(key, art.fw, art.fh);
    if (!cv) return null;
    const src = scene.textures.get(sk).getSourceImage() as CanvasImageSource;
    cv.getContext().drawImage(src, k * art.fw, 0, art.fw, art.fh, 0, 0, art.fw, art.fh);
    cv.refresh();
    // 옛 그림 치수 — 차 + 둘레 한 칸 + 여백 두 칸(아트 칸 2px). 옛 그림 아래 끝 = 차 남쪽 끝 + 3칸
    const g = carUp(look);
    const ow = (g.w + PAD * 2) * CELL, oh = (g.h + PAD * 2) * CELL;
    const vertical = dir === 'up' || dir === 'down';
    const ext = ((vertical ? g.h : g.w) - 2) * CELL / 2;              // 차 반 길이(가로로 서면 반 폭)
    VEH_ORIGIN.set(key, { x: art.ax / art.fw, y: (art.ay + ext + (PAD + 1) * CELL) / art.fh });
    VEH_BODY.set(key, vertical ? { width: ow, height: oh } : { width: oh, height: ow });
  }
  return key;
}

/**
 * PIXEL_GRID 4 — 매어 둔 어선 소품(`boat` — 옛 코드 그림: 옆에서 본 배 · 이물 오른쪽). 운항하는 배와 같은 띠의 칸 4(이물 동쪽)를 한 장으로.
 * 옛 그림 176 × 108의 선체 바닥(그림 아래에서 14px 위)에 새 배의 남쪽 뱃전이 오게 기준점을 잡는다 · 충돌은 옛 그림 치수.
 */
export function boatPropTexture(scene: Phaser.Scene): string | null {
  const id = 'boat_156_48_2f66b0_9a3a30_40', art = PRERENDER_VEHICLES[id], sk = vehicleSheetKey(id);
  if (!art || !scene.textures.exists(sk)) return null;
  const key = 'veh1_boatprop';
  if (!scene.textures.exists(key)) {
    const k = 4 * (VEHICLE_ANGLES / 16);
    const cv = scene.textures.createCanvas(key, art.fw, art.fh);
    if (!cv) return null;
    cv.getContext().drawImage(scene.textures.get(sk).getSourceImage() as CanvasImageSource, k * art.fw, 0, art.fw, art.fh, 0, 0, art.fw, art.fh);
    cv.refresh();
    VEH_ORIGIN.set(key, { x: art.ax / art.fw, y: (art.ay + 24 - 14) / art.fh });
    VEH_BODY.set(key, { width: 176, height: 108 });
  }
  return key;
}
