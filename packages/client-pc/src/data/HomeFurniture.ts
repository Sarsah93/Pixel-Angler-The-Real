/**
 * @file HomeFurniture.ts
 * @description 집 실내 가구 — 종류 정의 · 기본 배치 · 방향별 픽셀 그림 (189차)
 *
 * 189차 사용자 지시:
 *  - 가구를 **회수(넣어 두기)·재배치**할 수 있어야 한다 → 가구는 종류(`FurnKind`) + 인스턴스(`FurnInstance`)로 나눈다.
 *    배치 상태는 `HomeStore`가 세이브에 들고, 씬은 이 모듈의 그림 함수로 인스턴스마다 하나씩 그린다.
 *  - 소파는 **한쪽을 바라보는 2인용** 형태로(구 그림은 무엇인지 알아보기 어려웠다), 소파·의자는 방향을 돌릴 수 있다.
 *  - 274차 — **모든 가구가 네 방위(아래 · 왼쪽 · 위 · 오른쪽)로 돈다**. 돌릴 때는 누른 칸이 축이다(`turnedAround`) —
 *    사용자 「소파(2X1)를 한 블럭 기준으로 우클릭 시 … 위 · 아래 · 왼쪽 · 오른쪽을 바라보고 앉는 형태를 고려해야 해」.
 *    키 큰 가구(냉장고 · 옷장 — `upright`)는 돌려도 칸 모양이 그대로고 그림만 앞 · 옆 · 뒤로 바뀐다.
 *  - 식탁 의자는 식탁 그림의 일부가 아니라 따로 앉을 수 있는 가구다.
 *  - 문은 「가로로 누운 문」처럼 보였다 → 문 대신 **현관 매트**(고정 — 가구가 아니다)를 방 아래쪽에 깐다.
 *
 * 190차: 협탁 스탠드 켜고 끄기(`lamp`) · 라디오(`radio`) · 관상 수조(`aquarium`) · 벽 장식 기능화(`WALL_DECOR`).
 *   러그 그림의 고양이는 떼어 내 방을 돌아다니는 개체가 됐다(`ui/HomeCat.ts`).
 * 275차: **가구는 바라보는 쪽에서만 쓴다**(`useSideOf` · `useReach` · `useCells`) — 사용자 「가구는 바라보는 쪽에서만 쓰게 해줘」.
 *   침대는 발치 · 식탁을 바라보는 의자는 등받이 쪽(뒤)에서 빼 앉는다 · 앞뒤가 없는 화분만 어느 쪽에서나.
 *
 * 좌표는 칸(tile) 단위. 방은 12×10칸이고, 위 2줄은 벽이라 바닥은 2~9행이다.
 * 그림 함수는 **footprint 좌상단 = (0,0)** 인 지역 좌표로 그린다(씬이 Graphics를 그 자리로 옮긴다).
 */

import Phaser from 'phaser';
import { PRERENDER_FURNITURE, FURNITURE_ROUND } from './PrerenderFurnitureArt.js';

/**
 * 실내 칸 크기(px) — 363차: 칸 하나 = 약 1m(캐릭터 키 56px ≈ 1.7m · 바깥과 같은 1px 그림).
 * 옛 48px 칸은 가구가 사람의 두 배를 넘었다(침대 약 2.9 × 4.4m) — 사용자 「건물 내부 픽셀 정합성」.
 */
export const IT = 32;
export const ROOM_W = 16;
export const ROOM_H = 13;
/** 바닥이 시작되는 행 (0~1행은 벽) */
export const FLOOR_TOP = 2;
/** 현관 매트 — 이 칸들을 밟고 아래로 걸어 나가면 밖이다. 가구를 올릴 수 없다 */
export const DOOR_MAT = { tx: 7, ty: 12, fw: 2, fh: 1 } as const;

export type FurnDir = 'down' | 'left' | 'up' | 'right';
/** 돌리는 순서 (시계 방향) */
export const DIR_CYCLE: FurnDir[] = ['down', 'left', 'up', 'right'];

/** 가구가 하는 일 — 이것이 있는 가구만 [F]가 뜬다(189차 — 「살펴보기」 폐지) */
export type FurnAction =
  | 'bed' | 'fridge' | 'cook' | 'sofa' | 'chair' | 'wardrobe' | 'shelf' | 'plant' | 'father_box'
  | 'lamp' | 'radio' | 'aquarium'
  /** 235차 — 집 안 선반 텃밭(시루 · 수경 재배기) */
  | 'grow'
  /** 356 C — 꽃병(꺾은 꽃을 꽂는다) */
  | 'vase'
  /** 365차 — 반려동물 밥그릇 · 물그릇 · 화장실(고양이 모래 · 강아지 배변판) */
  | 'pet_bowl' | 'water_bowl' | 'toilet';

export type FurnKind =
  | 'fridge' | 'sink' | 'stove' | 'bed' | 'stand' | 'island' | 'chair' | 'sofa'
  | 'rug' | 'wardrobe' | 'shelf' | 'plant' | 'father_box' | 'radio' | 'aquarium'
  /** 235차 — 콩나물 시루 · 수경 재배기(집 안 텃밭 설비) */
  | 'sprout_jar' | 'hydro_rack'
  /** 356 C — 꽃병 */
  | 'vase'
  /** 365차 — 반려용품(밥그릇 · 물그릇 · 고양이 화장실 · 배변판 · 캣타워 · 스크래처 · 방석 · 실내 개집 · 장난감 바구니) */
  | 'pet_bowl' | 'water_bowl' | 'litter_box' | 'pad_tray' | 'cat_tower' | 'scratcher' | 'pet_cushion' | 'dog_house' | 'toy_basket';

export interface FurnDef {
  /** 화면 이름 (한국어 원문 — i18n 키) */
  nameKo: string;
  /** 기본 방향('down')일 때 칸 수. 좌·우를 보면 가로·세로가 바뀐다(`upright`는 그대로) */
  w: number;
  h: number;
  /** 지나갈 수 없다 (러그만 false) */
  collides: boolean;
  /** 바닥 깔개 — 다른 가구 밑에 깔릴 수 있고, 늘 맨 아래에 그린다 */
  floor?: boolean;
  /**
   * 274차 — 키가 커서 칸 두 줄 중 윗줄이 높이(앞에서 본 몸통)인 가구(냉장고 · 옷장). 돌려도 칸 모양이 그대로다.
   * 나머지는 왼쪽 · 오른쪽을 보면 가로 · 세로가 바뀐다(소파 2×1 → 1×2 · 침대 2×3 → 3×2).
   */
  upright?: boolean;
  /** 넣어 둘 수 있다 (침대는 잠잘 곳이라 못 넣는다) */
  storable: boolean;
  action?: FurnAction;
}

export const FURN_DEFS: Record<FurnKind, FurnDef> = {
  fridge:     { nameKo: '냉장고',     w: 1, h: 1, collides: true, storable: true, upright: true, action: 'fridge' },
  sink:       { nameKo: '개수대',     w: 1, h: 1, collides: true, storable: true, action: 'cook' },
  stove:      { nameKo: '가스레인지', w: 2, h: 1, collides: true, storable: true, action: 'cook' },
  bed:        { nameKo: '침대',       w: 2, h: 2, collides: true, storable: false, action: 'bed' },
  stand:      { nameKo: '협탁',       w: 1, h: 1, collides: true, storable: true, action: 'lamp' },
  island:     { nameKo: '식탁',       w: 2, h: 1, collides: true, storable: true },
  chair:      { nameKo: '의자',       w: 1, h: 1, collides: true, storable: true, action: 'chair' },
  sofa:       { nameKo: '소파',       w: 2, h: 1, collides: true, storable: true, action: 'sofa' },
  rug:        { nameKo: '러그',       w: 3, h: 2, collides: false, floor: true, storable: true },
  wardrobe:   { nameKo: '옷장',       w: 1, h: 1, collides: true, storable: true, upright: true, action: 'wardrobe' },
  shelf:      { nameKo: '수납 선반',  w: 2, h: 1, collides: true, storable: true, action: 'shelf' },
  plant:      { nameKo: '화분',       w: 1, h: 1, collides: true, storable: true, action: 'plant' },
  father_box: { nameKo: '낚시 상자',  w: 1, h: 1, collides: true, storable: true, action: 'father_box' },
  radio:      { nameKo: '라디오',     w: 1, h: 1, collides: true, storable: true, action: 'radio' },
  aquarium:   { nameKo: '관상 수조',  w: 2, h: 1, collides: true, storable: true, action: 'aquarium' },
  sprout_jar: { nameKo: '콩나물 시루', w: 1, h: 1, collides: true, storable: true, action: 'grow' },
  hydro_rack: { nameKo: '수경 재배기', w: 1, h: 1, collides: true, storable: true, action: 'grow' },
  vase:       { nameKo: '꽃병',       w: 1, h: 1, collides: true, storable: true, action: 'vase' },
  // 365차 — 반려용품. 그릇 · 화장실 · 방석은 밟고 지나간다(바닥에 놓는 작은 것) · 캣타워 · 개집은 막는다
  pet_bowl:    { nameKo: '밥그릇',        w: 1, h: 1, collides: false, storable: true, action: 'pet_bowl' },
  water_bowl:  { nameKo: '물그릇',        w: 1, h: 1, collides: false, storable: true, action: 'water_bowl' },
  litter_box:  { nameKo: '고양이 화장실', w: 1, h: 1, collides: true, storable: true, action: 'toilet' },
  pad_tray:    { nameKo: '배변판',        w: 1, h: 1, collides: false, floor: true, storable: true, action: 'toilet' },
  cat_tower:   { nameKo: '캣타워',        w: 1, h: 1, collides: true, storable: true },
  scratcher:   { nameKo: '스크래처',      w: 1, h: 1, collides: false, storable: true },
  pet_cushion: { nameKo: '반려동물 방석', w: 1, h: 1, collides: false, floor: true, storable: true },
  dog_house:   { nameKo: '실내 개집',     w: 1, h: 1, collides: true, storable: true },
  toy_basket:  { nameKo: '장난감 바구니', w: 1, h: 1, collides: true, storable: true },
};

/**
 * 벽 장식 (190차) — 가구가 아니라 벽에 붙은 것이라 옮기지 않는다. `x0`~`x1` = 벽 위 가로 범위(칸 단위 실수).
 * 기능이 있는 장식은 바로 아래 바닥(2행)에 서면 [F]가 뜬다 → 배치 판정이 그 앞자리를 막지 않게 본다.
 */
export type WallDecorId = 'books' | 'calendar' | 'fishprint';
export const WALL_DECOR: { id: WallDecorId; nameKo: string; x0: number; x1: number }[] = [
  { id: 'books', nameKo: '책', x0: 5.2, x1: 7.2 },
  { id: 'calendar', nameKo: '달력', x0: 7.6, x1: 8.3 },
  { id: 'fishprint', nameKo: '어탁', x0: 8.7, x1: 10.3 },
];

/** 벽 장식 앞자리 — 이 칸들 중 하나에 닿으면 쓸 수 있다 */
export function wallDecorCols(d: { x0: number; x1: number }): number[] {
  const out: number[] = [];
  for (let c = Math.floor(d.x0 - 0.3); c <= Math.floor(d.x1 + 0.3); c++) if (c >= 0 && c < ROOM_W) out.push(c);
  return out;
}

/** 배치된 가구 하나 */
export interface FurnInstance {
  /** 개체 id — 세이브·안내·프롤로그가 이 id로 가구를 찾는다 */
  id: string;
  kind: FurnKind;
  tx: number;
  ty: number;
  dir: FurnDir;
}

/**
 * Tier 0 원룸 기본 배치 (hometown_interior_mockup.svg 레이아웃 계승).
 * 좌측 상단 = 주방 · 우상단 = 침대 · 가운데 = 식탁과 의자 둘 · 좌측 = 소파(러그 쪽을 본다) · 하단 가운데 = 현관 매트.
 */
export const DEFAULT_LAYOUT: FurnInstance[] = [
  // 363차 — 16 × 13칸(칸 = 1m) 원룸. 위 = 부엌(왼쪽) · 침실(오른쪽) · 가운데 = 식탁 · 아래 왼쪽 = 거실 · 아래 가운데 = 현관
  { id: 'fridge',     kind: 'fridge',     tx: 0,  ty: 2,  dir: 'down' },
  { id: 'sink',       kind: 'sink',       tx: 1,  ty: 2,  dir: 'down' },
  { id: 'stove',      kind: 'stove',      tx: 2,  ty: 2,  dir: 'down' },
  { id: 'bed',        kind: 'bed',        tx: 13, ty: 2,  dir: 'down' },
  { id: 'stand',      kind: 'stand',      tx: 15, ty: 2,  dir: 'down' },
  { id: 'island',     kind: 'island',     tx: 7,  ty: 5,  dir: 'down' },
  { id: 'chair_1',    kind: 'chair',      tx: 7,  ty: 6,  dir: 'up' },
  { id: 'chair_2',    kind: 'chair',      tx: 8,  ty: 6,  dir: 'up' },
  { id: 'sofa',       kind: 'sofa',       tx: 1,  ty: 8,  dir: 'right' },
  { id: 'rug',        kind: 'rug',        tx: 3,  ty: 8,  dir: 'down' },
  { id: 'wardrobe',   kind: 'wardrobe',   tx: 14, ty: 7,  dir: 'down' },
  { id: 'shelf',      kind: 'shelf',      tx: 0,  ty: 11, dir: 'down' },
  { id: 'plant',      kind: 'plant',      tx: 5,  ty: 11, dir: 'down' },
  // 188차 — 아버지의 낚시 상자 (침대 발치 옆). 프롤로그 첫 목표 — 대·릴·가족사진이 들어 있다
  { id: 'father_box', kind: 'father_box', tx: 12, ty: 4,  dir: 'down' },
  // 190차 — 아버지가 소파에서 듣던 라디오 (소파 머리맡)
  { id: 'radio',      kind: 'radio',      tx: 1,  ty: 7,  dir: 'down' },
];

/** 방향을 반영한 칸 수 */
export function footprint(kind: FurnKind, dir: FurnDir): { w: number; h: number } {
  const d = FURN_DEFS[kind];
  const side = !d.upright && (dir === 'left' || dir === 'right');
  return side ? { w: d.h, h: d.w } : { w: d.w, h: d.h };
}

/** 다음 방향(시계 방향 한 단계 — 아래 → 왼쪽 → 위 → 오른쪽) */
export function nextDir(dir: FurnDir): FurnDir {
  return DIR_CYCLE[(DIR_CYCLE.indexOf(dir) + 1) % DIR_CYCLE.length];
}

/**
 * 274차 — 가구 안의 한 칸(지역 좌표 `lx, ly`)이 시계 방향으로 한 단계 돈 뒤 놓이는 지역 좌표.
 * 화면은 y가 아래로 자라므로 시계 방향 = (x, y) → (−y, x). 새 칸 수는 가로 · 세로가 바뀐 `h × w`다.
 * 칸 모양이 그대로인 가구(`upright` · 1×1)는 제자리다.
 */
export function turnLocal(kind: FurnKind, dir: FurnDir, lx: number, ly: number): { x: number; y: number } {
  const old = footprint(kind, dir);
  if (FURN_DEFS[kind].upright || (old.w === 1 && old.h === 1)) return { x: lx, y: ly };
  return { x: old.h - 1 - ly, y: lx };
}

/**
 * 274차 — 한 칸(`pc, pr` — 방 칸 좌표)을 축으로 시계 방향 한 단계 돌린 자리. 축 칸은 돌린 뒤에도 가구 안에 남는다.
 * 소파(2×1 · 아래를 본다)의 왼쪽 칸을 축으로 돌리면 아래로 · 위를 보면 왼쪽으로 · … 네 번이면 제자리다.
 */
export function turnedAround(f: FurnInstance, pc: number, pr: number): FurnInstance {
  const { w, h } = footprint(f.kind, f.dir);
  const lx = Math.max(0, Math.min(w - 1, pc - f.tx));
  const ly = Math.max(0, Math.min(h - 1, pr - f.ty));
  const n = turnLocal(f.kind, f.dir, lx, ly);
  return { ...f, dir: nextDir(f.dir), tx: f.tx + lx - n.x, ty: f.ty + ly - n.y };
}

/**
 * 274차 — 한 칸(`pc, pr`)을 품는 자리 전부(그 방향의 칸 모양으로). `prefer`(축 회전 자리)에 가까운 순 —
 * 돌린 자리가 막히면 같은 방향으로 축 칸을 품은 채 한두 칸 비켜 본다.
 */
export function placementsHolding(
  kind: FurnKind, dir: FurnDir, pc: number, pr: number, prefer: { tx: number; ty: number },
): { tx: number; ty: number }[] {
  const { w, h } = footprint(kind, dir);
  const out: { tx: number; ty: number }[] = [];
  for (let ty = pr - h + 1; ty <= pr; ty++) for (let tx = pc - w + 1; tx <= pc; tx++) out.push({ tx, ty });
  const d = (p: { tx: number; ty: number }): number => Math.abs(p.tx - prefer.tx) + Math.abs(p.ty - prefer.ty);
  return out.sort((a, b) => d(a) - d(b));
}

/**
 * 앉는 자리 (footprint 지역 px) — 엉덩이가 닿는 점. `behind` = 등받이가 캐릭터 앞(아래)에 서서 캐릭터를 가린다.
 * 소파는 두 자리, 의자는 한 자리.
 */
export function seatsOf(kind: FurnKind, dir: FurnDir): { x: number; y: number; behind: boolean }[] {
  const { w, h } = footprint(kind, dir);
  const W = w * IT, H = h * IT;
  // 363차 — 3D로 구운 가구의 좌석 윗면을 화면에 옮긴 자리(바깥과 같은 빗각 — 높이 z는 화면에서 0.94z만큼 위)
  //   모형 좌표(가운데 원점 · 앞 = 남) (mx, my, z)를 방향대로 돌려 칸 중심 + (x, −y − 0.94z)에 놓는다.
  const at = (mx: number, my: number, z: number, behind: boolean): { x: number; y: number; behind: boolean } => {
    const [rx, ry] = dir === 'down' ? [mx, my] : dir === 'up' ? [-mx, -my] : dir === 'right' ? [-my, mx] : [my, -mx];
    return { x: Math.round(W / 2 + rx), y: Math.round(H / 2 - ry - 0.94 * z), behind };
  };
  if (kind === 'sofa') return [at(-11, -3, 15, dir === 'up'), at(11, -3, 15, dir === 'up')];
  if (kind === 'chair') return [at(0, -1, 15.6, dir === 'up')];
  return [];
}

// ─────────────────────────────────────────────
// 그림 — 2px 도트 · 재질 + 그늘 + 하이라이트 (173차 화풍 계승)
// ─────────────────────────────────────────────

export interface FurnArtState {
  /** 화분이 목마른가 (사흘 넘게 물을 못 받았다) */
  plantDry?: boolean;
  /** 협탁 스탠드가 켜져 있는가 (190차) */
  lampOn?: boolean;
  /** 356 C — 꽃병에 꽂힌 꽃 색(없으면 빈 꽃병) · 시들었는가 · 꽃다발인가(송이가 많다) */
  vaseColor?: number;
  vaseWilted?: boolean;
  vaseBouquet?: boolean;
  /** 365차 — 밥그릇에 밥이 있나 · 화장실이 더러운가 */
  bowlFull?: boolean;
  toiletDirty?: boolean;
}

type Pal = readonly [number, number, number];   // [중간, 밝음, 어두움]

const WOOD: Pal = [0x6a4a2c, 0x8a6440, 0x4a3420];
const WOOD_LIGHT: Pal = [0x8a6a44, 0xa8835a, 0x66492b];

/**
 * 가구 하나를 지역 좌표로 그린다. `mirror` = 좌우 반전(왼쪽을 보는 가구 — 오른쪽 그림을 뒤집는다).
 * 274차 — 모든 가구가 네 방향 그림을 갖는다: 'down' = 앞 · 'up' = 뒤(또는 머리맡이 아래) · 'right' = 옆(바라보는 쪽이 오른쪽).
 */
export function drawFurnitureArt(
  g: Phaser.GameObjects.Graphics, kind: FurnKind, dir: FurnDir, st: FurnArtState = {},
): void {
  const { w: fw, h: fh } = footprint(kind, dir);
  const w = fw * IT, h = fh * IT;
  const mirror = dir === 'left';
  const dot = (x: number, y: number, col: number, a = 1): void => {
    g.fillStyle(col, a);
    g.fillRect(mirror ? w - x - 2 : x, y, 2, 2);
  };
  /** 사각 면 — 위 하이라이트 + 아래 그늘 */
  const slab = (x: number, y: number, sw: number, sh: number, p: Pal): void => {
    for (let yy = 0; yy < sh; yy += 2) for (let xx = 0; xx < sw; xx += 2) {
      dot(x + xx, y + yy, yy < 3 ? p[1] : yy > sh - 5 ? p[2] : p[0]);
    }
  };
  /** 세로로 선 면 — 왼쪽 하이라이트 + 오른쪽 그늘 (옆에서 본 등받이) */
  const slabV = (x: number, y: number, sw: number, sh: number, p: Pal): void => {
    for (let yy = 0; yy < sh; yy += 2) for (let xx = 0; xx < sw; xx += 2) {
      dot(x + xx, y + yy, xx < 3 ? p[1] : xx > sw - 5 ? p[2] : p[0]);
    }
  };
  /** 접지 그림자 */
  const shade = (x: number, y: number, sw: number): void => {
    for (let xx = 0; xx < sw; xx += 2) dot(x + xx, y, 0x2a1a0e, 0.28);
  };
  const outlineH = (x: number, y: number, sw: number, col: number): void => {
    for (let xx = 0; xx < sw; xx += 2) dot(x + xx, y, col);
  };

  switch (kind) {
    case 'bed': {
      const PILLOW: Pal = [0xf2e2c8, 0xfff6e2, 0xd8c4a4];
      const FOOT: Pal = [0x3a6ea5, 0x4d86c0, 0x2a5280];
      shade(4, h - 4, w - 8);
      slab(4, 6, w - 8, h - 12, WOOD);                                            // 프레임
      slab(8, 10, w - 16, h - 22, [0x8a3a34, 0xa64a42, 0x6e2a26]);                // 매트리스·이불
      if (dir === 'down' || dir === 'up') {
        for (let yy = 0; yy < h - 26; yy += 8) for (let xx = 0; xx < w - 20; xx += 2) dot(10 + xx, 16 + yy, 0x9b4139, 0.7);
        if (dir === 'down') {
          slab(12, 14, w - 24, 22, PILLOW);                                       // 베개(머리맡 = 위)
          slab(8, h - 24, w - 16, 12, FOOT);                                      // 발치 이불단
        } else {
          // 274차 — 발이 위(베개가 아래)
          slab(8, 10, w - 16, 12, FOOT);
          slab(12, h - 38, w - 24, 22, PILLOW);
        }
      } else {
        // 274차 — 가로 침대(3×2). 'right' = 발이 오른쪽(베개가 왼쪽) · 'left'는 반전
        for (let xx = 0; xx < w - 26; xx += 8) for (let yy = 0; yy < h - 24; yy += 2) dot(16 + xx, 12 + yy, 0x9b4139, 0.7);
        slab(12, 14, 26, h - 30, PILLOW);
        slab(w - 22, 10, 12, h - 22, FOOT);
      }
      break;
    }
    case 'fridge':
      shade(8, h - 6, w - 16);
      if (dir === 'down') {
        slab(8, 6, w - 16, h - 12, [0xe4e6e2, 0xf5f7f3, 0xc2c6c0]);
        for (let xx = 0; xx < w - 16; xx += 2) dot(8 + xx, Math.round(h * 0.42), 0xaeb2ac);
        for (let yy = 0; yy < 14; yy += 2) dot(w - 18, 14 + yy, 0x8d979f);
        for (let yy = 0; yy < 14; yy += 2) dot(w - 18, Math.round(h * 0.5) + yy, 0x8d979f);
      } else if (dir === 'up') {
        // 274차 — 뒷면: 무늬 없는 판 · 아래쪽 방열 코일 · 위 통풍구
        slab(8, 6, w - 16, h - 12, [0xcfd2cc, 0xe2e4de, 0xaeb2ac]);
        for (let yy = Math.round(h * 0.5); yy < h - 12; yy += 6) for (let xx = 0; xx < w - 24; xx += 2) dot(12 + xx, yy, 0x7f8580);
        for (let xx = 0; xx < w - 28; xx += 4) dot(14 + xx, 12, 0x8d939a);
      } else {
        // 274차 — 옆면. 문 앞면은 오른쪽 가장자리(밝은 띠) · 손잡이가 오른쪽으로 튀어나온다('left'는 반전)
        slab(10, 6, w - 22, h - 12, [0xd2d5cf, 0xe6e8e4, 0xb0b4ae]);
        for (let yy = 0; yy < h - 12; yy += 2) { dot(w - 14, 6 + yy, 0xc2c6c0); dot(w - 12, 6 + yy, 0xf5f7f3); }
        dot(w - 12, Math.round(h * 0.42), 0x9aa09a);                                // 위 칸 · 아래 칸 문 틈
        for (let yy = 0; yy < 14; yy += 2) { dot(w - 10, 14 + yy, 0x8d979f); dot(w - 10, Math.round(h * 0.5) + yy, 0x8d979f); }
      }
      break;
    case 'sink': {
      const BASIN: Pal = [0x5f6a74, 0x76828d, 0x454e57];
      const TAP = 0x9aa6b0, KNOB = 0xb6c2cc;
      shade(6, h - 6, w - 12);
      slab(4, 8, w - 8, h - 14, [0xcfd4d8, 0xe6eaed, 0xa9aeb2]);
      if (dir === 'down') {
        slab(12, 16, w - 24, h - 30, BASIN);
        for (let yy = 0; yy < 12; yy += 2) dot(w / 2, 6 + yy, TAP);
        dot(w / 2 - 2, 6, KNOB); dot(w / 2 + 2, 6, KNOB);
      } else if (dir === 'up') {
        // 274차 — 수도꼭지가 아래(이쪽을 등진다)
        slab(12, 12, w - 24, h - 30, BASIN);
        for (let yy = 0; yy < 10; yy += 2) dot(w / 2, h - 18 + yy, TAP);
        dot(w / 2 - 2, h - 10, KNOB); dot(w / 2 + 2, h - 10, KNOB);
      } else {
        // 274차 — 옆을 본다: 수도꼭지가 왼쪽 벽 쪽('left'는 반전)
        slab(16, 14, w - 26, h - 28, BASIN);
        for (let xx = 0; xx < 10; xx += 2) dot(6 + xx, h / 2 - 2, TAP);
        dot(6, h / 2 - 6, KNOB); dot(6, h / 2 + 2, KNOB);
      }
      break;
    }
    case 'stove': {
      shade(6, h - 6, w - 12);
      slab(4, 8, w - 8, h - 14, [0x3a3f45, 0x4e545b, 0x24282d]);
      const burner = (bx: number, by: number): void => {
        for (let a = 0; a < 360; a += 20) {
          const rx = Math.round(Math.cos(a * Math.PI / 180) * 4) * 2, ry = Math.round(Math.sin(a * Math.PI / 180) * 4) * 2;
          dot(bx + rx, by + ry, 0x22262a);
        }
        dot(bx - 2, by, 0xff7a3a); dot(bx, by - 2, 0xffa35a);
        dot(bx, by + 2, 0xff7a3a); dot(bx + 2, by, 0xffa35a);
      };
      if (dir === 'down' || dir === 'up') {
        for (const bx of [w * 0.3, w * 0.7]) burner(bx, h * 0.52);
        // 손잡이 열 = 앞(바라보는 쪽) — 274차 'up'은 위 가장자리
        const ky = dir === 'down' ? h - 10 : 10;
        for (let xx = 0; xx < w - 20; xx += 10) dot(10 + xx, ky, 0xb0b6bc);
      } else {
        // 274차 — 세로(1×2): 화구가 위아래 · 손잡이 열은 오른쪽('left'는 반전)
        for (const by of [h * 0.3, h * 0.7]) burner(w * 0.45, by);
        for (let yy = 0; yy < h - 20; yy += 10) dot(w - 10, 12 + yy, 0xb0b6bc);
      }
      break;
    }
    case 'island':
      // 189차 — 의자는 따로 앉는 가구가 됐다. 식탁은 상판과 다리만
      if (dir === 'down' || dir === 'up') {
        shade(6, h - 2, w - 12);
        slab(4, 10, w - 8, h - 20, [0xd8b98a, 0xeed6ae, 0xb4966a]);
        for (let xx = 0; xx < w - 8; xx += 2) dot(4 + xx, 10, 0xf4e4c4);
        for (const lx of [8, w - 12]) for (let yy = 0; yy < 8; yy += 2) dot(lx, h - 10 + yy, 0x7a5734);
      } else {
        // 274차 — 세로로 놓은 식탁(1×3)
        shade(8, h - 2, w - 16);
        slab(8, 6, w - 16, h - 16, [0xd8b98a, 0xeed6ae, 0xb4966a]);
        for (let yy = 0; yy < h - 16; yy += 2) dot(8, 6 + yy, 0xf4e4c4);
        for (const lx of [10, w - 12]) for (let yy = 0; yy < 8; yy += 2) dot(lx, h - 10 + yy, 0x7a5734);
      }
      break;
    case 'chair':
      drawChair(dot, slab, slabV, shade, dir);
      break;
    case 'sofa':
      drawSofa(dot, slab, slabV, shade, outlineH, dir, w, h);
      break;
    case 'rug': {
      for (let yy = 0; yy < h - 4; yy += 2) for (let xx = 0; xx < w - 4; xx += 2) {
        const edge = xx < 8 || yy < 8 || xx > w - 14 || yy > h - 14;
        dot(2 + xx, 2 + yy, edge ? 0x2e5e3e : ((xx + yy) % 8 < 4 ? 0x3f7d54 : 0x38704b));
      }
      for (let xx = 0; xx < w - 4; xx += 4) { dot(2 + xx, 2, 0xe8e0c8); dot(2 + xx, h - 4, 0xe8e0c8); }  // 술
      break;
    }
    case 'wardrobe': {
      // 189차 — 옷장: 위 장식 몰딩 + 여닫이문 두 짝 + 놋쇠 손잡이 + 아래 걸레받이
      shade(6, h - 4, w - 12);
      if (dir === 'up') {
        // 274차 — 뒷판: 세로 널 이음 · 몰딩 · 걸레받이
        slab(4, 4, w - 8, h - 10, [0x5a3c22, 0x6a4a2c, 0x3f2718]);
        for (let xx = 0; xx < w - 4; xx += 2) { dot(2 + xx, 2, 0x7a5734); dot(2 + xx, 4, 0x4a3018); }
        for (const px of [16, 30]) for (let yy = 8; yy < h - 12; yy += 2) dot(px, yy, 0x3f2718, 0.8);
        slab(6, h - 18, w - 12, 10, [0x4a3018, 0x5a3c22, 0x33200f]);
        break;
      }
      if (dir === 'left' || dir === 'right') {
        // 274차 — 옆면. 문 앞면은 오른쪽 가장자리 · 놋쇠 손잡이가 오른쪽으로 보인다('left'는 반전)
        slab(4, 4, w - 12, h - 10, [0x5c4022, 0x7d5934, 0x45301a]);
        for (let xx = 0; xx < w - 4; xx += 2) { dot(2 + xx, 2, 0x9a7046); dot(2 + xx, 4, 0x5a3c22); }
        for (let yy = 6; yy < h - 8; yy += 2) { dot(w - 10, yy, 0x9a7046); dot(w - 8, yy, 0x7d5934); }
        for (let yy = 0; yy < 8; yy += 2) dot(w - 6, h * 0.42 + yy, 0xd8b45a);
        slab(6, h - 18, w - 14, 10, [0x5a3c22, 0x6a4a2c, 0x3f2718]);
        break;
      }
      slab(4, 4, w - 8, h - 10, WOOD);
      for (let xx = 0; xx < w - 4; xx += 2) { dot(2 + xx, 2, 0x9a7046); dot(2 + xx, 4, 0x5a3c22); }
      for (const [dx, dw] of [[8, (w - 18) / 2], [w / 2 + 1, (w - 18) / 2]] as const) {
        slab(dx, 10, dw, h - 30, [0x7d5934, 0x9a7046, 0x5c4022]);
        for (let yy = 0; yy < h - 44; yy += 2) { dot(dx + 2, 16 + yy, 0x5c4022, 0.6); dot(dx + dw - 4, 16 + yy, 0x5c4022, 0.6); }
      }
      for (let yy = 0; yy < h - 30; yy += 2) dot(w / 2 - 1, 10 + yy, 0x3a2414);
      for (let yy = 0; yy < 8; yy += 2) { dot(w / 2 - 5, h * 0.42 + yy, 0xd8b45a); dot(w / 2 + 3, h * 0.42 + yy, 0xd8b45a); }
      slab(6, h - 18, w - 12, 10, [0x5a3c22, 0x6a4a2c, 0x3f2718]);
      break;
    }
    case 'shelf':
      shade(6, h - 4, w - 12);
      if (dir === 'up') {
        // 274차 — 뒷판(물건은 앞쪽이라 안 보인다)
        slab(4, 6, w - 8, h - 12, [0x4a3018, 0x6a4628, 0x33200f]);
        for (let xx = 20; xx < w - 8; xx += 20) for (let yy = 8; yy < h - 8; yy += 2) dot(xx, yy, 0x33200f, 0.8);
        break;
      }
      if (dir === 'left' || dir === 'right') {
        // 274차 — 옆을 본다(1×2): 왼쪽 뒤판 · 칸막이 둘 · 칸마다 물건이 오른쪽(열린 쪽)으로 보인다('left'는 반전)
        slab(4, 6, w - 8, h - 12, [0x5a3a22, 0x7a5232, 0x3f2718]);
        slabV(4, 6, 8, h - 12, [0x4a3018, 0x6a4628, 0x33200f]);
        for (const fy of [0.34, 0.66]) for (let xx = 0; xx < w - 16; xx += 2) dot(12 + xx, Math.round(h * fy), 0x8a6138);
        [0x3a6ea5, 0xb04a3a, 0x3f9e63].forEach((col, i) => {
          const y0 = Math.round(h * (0.1 + i * 0.32));
          for (let yy = 0; yy < 14; yy += 2) for (let xx = 0; xx < 12; xx += 2) dot(16 + xx, y0 + yy, col);
        });
        for (let yy = 0; yy < 10; yy += 2) for (let xx = 0; xx < 12; xx += 2) dot(w - 22 + xx, Math.round(h * 0.74) + yy, yy < 3 ? 0x8a9aa8 : 0x5f6f7c);   // 채비 상자
        break;
      }
      slab(4, 6, w - 8, h - 12, [0x5a3a22, 0x7a5232, 0x3f2718]);
      for (const fy of [0.32, 0.64]) for (let xx = 0; xx < w - 16; xx += 2) dot(8 + xx, h * fy, 0x8a6138);
      [0x3a6ea5, 0xb04a3a, 0x3f9e63].forEach((col, i) => {
        for (let yy = 0; yy < 16; yy += 2) for (let xx = 0; xx < 8; xx += 2) dot(12 + i * 12 + xx, h * 0.32 - 16 + yy, col);
      });
      for (let yy = 0; yy < 10; yy += 2) for (let xx = 0; xx < 18; xx += 2) dot(w - 30 + xx, h * 0.64 - 10 + yy, yy < 3 ? 0x8a9aa8 : 0x5f6f7c);   // 채비 상자
      break;
    case 'plant': {
      const px = IT * 0.5;
      shade(IT * 0.28, IT * 0.86, IT * 0.44);
      slab(IT * 0.3, IT * 0.56, IT * 0.4, IT * 0.3, [0xb06a3b, 0xcb8450, 0x8d5029]);
      const dry = !!st.plantDry;
      // 274차 — 돌리면 잎 모양이 바뀐다(옆 = 한쪽으로 기운다 · 'left'는 반전 · 위 = 더 벌어진다)
      const lean = dir === 'left' || dir === 'right' ? 14 : 0;
      const spread = dir === 'up' ? 32 : 26;
      for (let a = 0; a < 5; a++) {
        // 목마른 화분은 잎이 처지고 누렇다
        const ang = (dry ? -90 + (a - 2) * 34 : -90 + (a - 2) * spread) + lean;
        const len = (dry ? 15 : 16) + (a % 2) * 5;
        for (let tt = 0; tt < len; tt += 2) {
          const droop = dry ? Math.round((tt * tt) / 110) * 2 : 0;
          dot(px + Math.round(Math.cos(ang * Math.PI / 180) * tt / 2) * 2,
              IT * 0.56 + Math.round(Math.sin(ang * Math.PI / 180) * tt / 2) * 2 + droop,
              dry ? (tt > len - 8 ? 0xb8a24a : 0x8f8a3a) : (tt > len - 8 ? 0x4fae56 : 0x3b8a42));
        }
      }
      break;
    }
    case 'vase': {
      // 356 C — 작은 받침대 위 유리 꽃병 · 꽂힌 꽃(색 · 송이 수 · 시들면 고개 숙임과 바랜 빛)
      shade(IT * 0.2, IT * 0.88, IT * 0.6);
      slab(IT * 0.22, IT * 0.6, IT * 0.56, IT * 0.26, WOOD_LIGHT);
      for (let yy = 0; yy < 14; yy += 2) for (let xx = 0; xx < 10; xx += 2) {
        dot(IT * 0.5 - 5 + xx, IT * 0.6 - 14 + yy, xx < 3 ? 0xd8eef4 : yy < 3 ? 0xc0e0ea : 0x8fb8c8, 0.85);
      }
      if (st.vaseColor !== undefined) {
        const n = st.vaseBouquet ? 6 : 3;
        const wilt = !!st.vaseWilted;
        const col = wilt ? 0x9a8a6a : st.vaseColor;
        for (let i = 0; i < n; i++) {
          const ang = -90 + (i - (n - 1) / 2) * (st.vaseBouquet ? 20 : 26);
          const len = 12 + (i % 2) * 4;
          for (let tt = 0; tt < len; tt += 2) {
            const droop = wilt ? Math.round((tt * tt) / 60) * 2 : 0;
            dot(IT * 0.5 + Math.round(Math.cos(ang * Math.PI / 180) * tt / 2) * 2,
                IT * 0.6 - 14 + Math.round(Math.sin(ang * Math.PI / 180) * tt / 2) * 2 + droop, wilt ? 0x7a7a4a : 0x3b8a42);
          }
          const tx = IT * 0.5 + Math.round(Math.cos(ang * Math.PI / 180) * len / 2) * 2;
          const ty = IT * 0.6 - 14 + Math.round(Math.sin(ang * Math.PI / 180) * len / 2) * 2 + (wilt ? 8 : 0);
          dot(tx - 2, ty, col); dot(tx + 2, ty, col); dot(tx, ty - 2, col); dot(tx, ty + 2, col); dot(tx, ty, wilt ? 0x8a7a4a : 0xf2d24a);
        }
      }
      break;
    }
    case 'stand': {
      // 협탁 + 스탠드 (189차 — 구 서랍장 위 램프를 머리맡으로 옮겼다) · 190차 켜짐/꺼짐
      shade(10, h - 6, w - 20);
      slab(8, 16, w - 16, h - 24, WOOD);
      for (let xx = 0; xx < w - 20; xx += 2) dot(10 + xx, 16, 0x9a7046);
      // 서랍 손잡이 = 앞(바라보는 쪽) — 274차 옆은 오른쪽 끝('left'는 반전) · 뒤는 이음선만
      if (dir === 'down') for (let xx = 0; xx < 8; xx += 2) dot(w / 2 - 4 + xx, h - 18, 0xc9a66a);
      else if (dir === 'up') for (let xx = 0; xx < w - 20; xx += 2) dot(10 + xx, h - 18, 0x4a3420, 0.6);
      else for (let yy = 0; yy < 6; yy += 2) dot(w - 12, h - 22 + yy, 0xc9a66a);
      for (let yy = 0; yy < 8; yy += 2) dot(w / 2, 6 + yy, 0x5a4a3a);                                       // 램프 대
      const on = !!st.lampOn;
      for (let yy = 0; yy < 10; yy += 2) for (let xx = 0; xx < 14 - yy; xx += 2) {
        dot(w / 2 - 6 + yy / 2 + xx, -4 + yy, on ? (yy > 5 ? 0xfff3c4 : 0xffe28a) : (yy > 5 ? 0xb8ad94 : 0xa39a86), on ? 1 : 0.95);   // 갓
      }
      if (on) for (let xx = 0; xx < 10; xx += 2) dot(w / 2 - 4 + xx, 6, 0xfffbe6);   // 갓 아래로 새는 빛
      break;
    }
    case 'father_box': {
      // 188차 — 아버지의 낚시 상자: 나무 몸통 + 금속 걸쇠 + 테이프 감은 손잡이
      shade(6, h - 6, w - 12);
      slab(6, 16, w - 12, h - 24, [0x7a5232, 0x9a7046, 0x5a3c22]);
      for (let xx = 0; xx < w - 12; xx += 2) { dot(6 + xx, 16, 0xb88a52); dot(6 + xx, 26, 0x4a3018); }
      // 걸쇠 = 앞(바라보는 쪽) — 274차 옆은 오른쪽 끝 하나('left'는 반전) · 뒤는 경첩 둘
      if (dir === 'down') {
        for (const lx of [12, w - 16]) for (let yy = 0; yy < 6; yy += 2) { dot(lx, 24 + yy, 0xc9ccd0); dot(lx + 2, 24 + yy, 0x8d979f); }
      } else if (dir === 'up') {
        for (const lx of [14, w - 18]) { dot(lx, 26, 0x2e2e34); dot(lx + 2, 26, 0x5a5a62); }
      } else {
        for (let yy = 0; yy < 6; yy += 2) { dot(w - 10, 24 + yy, 0xc9ccd0); dot(w - 8, 24 + yy, 0x8d979f); }
      }
      for (let xx = 0; xx < 16; xx += 2) dot(w / 2 - 8 + xx, 8, 0x2e2e34);
      for (let yy = 0; yy < 8; yy += 2) { dot(w / 2 - 10, 8 + yy, 0x2e2e34); dot(w / 2 + 8, 8 + yy, 0x2e2e34); }
      for (let xx = 0; xx < 8; xx += 2) dot(w / 2 - 4 + xx, 8, 0x3a6ea5);
      break;
    }
    case 'radio': {
      // 190차 — 작은 나무 받침대 위의 휴대용 라디오: 스피커 망 · 다이얼 창 · 손잡이 · 안테나
      shade(10, h - 4, w - 20);
      slab(10, 26, w - 20, h - 30, WOOD);                                        // 받침대 상판·몸통
      for (const lx of [12, w - 14]) for (let yy = h - 8; yy < h - 2; yy += 2) dot(lx, yy, 0x3f2718);
      if (dir === 'down') {
        slab(8, 8, w - 16, 20, [0x7a2e26, 0x9a4034, 0x5a2018]);                  // 라디오 몸통(붉은 칠)
        for (let yy = 12; yy < 24; yy += 2) for (let xx = 12; xx < 24; xx += 2) {  // 스피커 망
          if ((xx + yy) % 4 === 0) dot(xx, yy, 0x3a1410); else dot(xx, yy, 0x6a2820);
        }
        slab(26, 12, 12, 6, [0xe8d6a0, 0xfff0c0, 0xc8b480]);                      // 주파수 창
        dot(30, 14, 0xb03a2a);
        dot(28, 20, 0xd8c8a0); dot(34, 20, 0xd8c8a0);                             // 다이얼 손잡이
      } else if (dir === 'up') {
        // 274차 — 뒷판 · 건전지 뚜껑
        slab(8, 8, w - 16, 20, [0x6a2620, 0x8a3a30, 0x4a1a14]);
        slab(14, 12, w - 28, 12, [0x4a1a14, 0x5a2018, 0x3a1410]);
        for (let xx = 0; xx < w - 32; xx += 2) dot(16 + xx, 18, 0x2a0e0a);
      } else {
        // 274차 — 옆면(좁다) · 다이얼 손잡이가 오른쪽으로('left'는 반전)
        slab(14, 8, w - 26, 20, [0x7a2e26, 0x9a4034, 0x5a2018]);
        for (let yy = 12; yy < 24; yy += 4) dot(18, yy, 0x5a2018);
        dot(w - 12, 14, 0xd8c8a0); dot(w - 12, 20, 0xd8c8a0);
      }
      for (let xx = 14; xx < w - 14; xx += 2) dot(xx, 4, 0x2a1a0e);               // 손잡이
      dot(14, 6, 0x2a1a0e); dot(w - 16, 6, 0x2a1a0e);
      for (let t = 0; t < 14; t += 2) dot(w - 12 + Math.round(t / 4) * 2, 6 - t, 0xa8b0b8);   // 안테나
      break;
    }
    case 'sprout_jar': {
      // 235차 — 콩나물 시루: 받침 대야 위 옹기 시루 + 덮은 보자기 + 밑으로 떨어지는 물방울
      shade(8, h - 4, w - 16);
      slab(8, h - 12, w - 16, 8, [0x8a8a84, 0xa8a8a0, 0x6a6a64]);                       // 물받이 대야
      for (let yy = 0; yy < 20; yy += 2) for (let xx = 0; xx < w - 24 - Math.abs(yy - 10) / 2; xx += 2) {
        dot(12 + Math.abs(yy - 10) / 4 * 2 + xx, h - 34 + yy, yy < 4 ? 0xb07a44 : yy > 15 ? 0x6a4424 : 0x8a5a30);   // 옹기 몸통
      }
      for (let xx = 0; xx < w - 20; xx += 2) dot(10 + xx, h - 38, 0xf4f4ee);            // 보자기
      for (let xx = 0; xx < w - 24; xx += 2) dot(12 + xx, h - 36, 0xd8d8d0);
      // 274차 — 보자기 매듭이 바라보는 쪽에 선다(옆은 오른쪽 — 'left'는 반전 · 위는 가운데)
      if (dir === 'down') { dot(w / 2 - 2, h - 34, 0xf4f4ee); dot(w / 2, h - 32, 0xd8d8d0); }
      else if (dir === 'up') dot(w / 2 - 2, h - 40, 0xd8d8d0);
      else { dot(w - 14, h - 38, 0xf4f4ee); dot(w - 12, h - 36, 0xd8d8d0); }
      for (const dx of [14, 22, 30]) dot(dx, h - 12, 0x7ab4e0);                         // 물방울
      break;
    }
    case 'hydro_rack': {
      // 235차 — 수경 재배기: 두 층 선반 · 물받이(파랑) · 잎 · 위쪽 생장등
      shade(4, h - 3, w - 8);
      for (let yy = 0; yy < h - 6; yy += 2) { dot(6, 2 + yy, 0x6a7078); dot(w - 8, 2 + yy, 0x6a7078); }   // 기둥
      for (let xx = 6; xx < w - 6; xx += 2) dot(xx, 2, 0xe8e0a8);                       // 생장등
      // 274차 — 옆을 보면 물받이가 짧고(옆판 쪽) 잎이 열린 쪽으로 기운다('left'는 반전)
      const side = dir === 'left' || dir === 'right';
      for (const sy of [14, 30]) {
        for (let xx = side ? 14 : 8; xx < w - 8; xx += 2) { dot(xx, sy, 0x3a8ac8); dot(xx, sy + 2, 0x2a6aa0); }   // 물받이
        for (let xx = side ? 16 : 10; xx < w - 10; xx += 6) {
          dot(xx, sy - 2, 0x5cb84a); dot(xx + 2, sy - 4, 0x8fd16a); dot(xx + (side ? 4 : -2), sy - (side ? 2 : 4), 0x3f8a34);
        }
      }
      if (side) for (let yy = 0; yy < h - 8; yy += 2) dot(10, 4 + yy, 0x4a5058);           // 옆판(뒤쪽 기둥)
      break;
    }
    case 'aquarium': {
      // 190차 — 관상 수조: 나무 받침장 위 유리 수조 + 물 · 자갈 · 수초 · 조명 덮개 (물고기는 씬이 따로 띄운다)
      if (dir === 'left' || dir === 'right') {
        // 274차 — 세로로 놓은 수조(1×2): 위에서 보는 긴 물낯 · 이쪽을 보는 짧은 유리면 · 받침장 (`tankFaceTop`)
        const faceTop = tankFaceTop(h);
        shade(4, h - 3, w - 8);
        slab(4, h - 16, w - 8, 14, WOOD);
        for (let xx = 8; xx < w - 8; xx += 2) dot(xx, h - 10, 0x4a3420, 0.6);
        for (let yy = 0; yy < faceTop - 6; yy += 2) for (let xx = 0; xx < w - 12; xx += 2) {        // 물낯(위)
          dot(6 + xx, 4 + yy, (xx + yy * 3) % 34 === 0 ? 0xbfe6f2 : (yy % 6 === 0 ? 0x6ab8dc : 0x4a9ec4), 0.95);
        }
        for (let xx = 4; xx < w - 4; xx += 2) dot(xx, faceTop - 2, 0xcfe8f0, 0.8);                  // 물낯과 앞면 사이 유리 모서리
        for (let yy = 0; yy < h - 18 - faceTop; yy += 2) for (let xx = 0; xx < w - 12; xx += 2) {   // 앞 유리면
          dot(6 + xx, faceTop + yy, yy > 12 ? 0x2f7aa0 : (yy % 6 === 0 ? 0x4a9ec4 : 0x3f92ba), 0.95);
        }
        for (let xx = 0; xx < w - 12; xx += 2) dot(6 + xx, h - 20, (xx % 6 === 0) ? 0xd8c8a0 : 0xb8a888);   // 자갈
        for (const [px, py, len] of [[10, 22, 10], [w - 14, 44, 12], [12, h - 22, 8]] as const) {            // 수초
          for (let t = 0; t < len; t += 2) dot(px + ((t >> 2) % 2) * 2, py - t, t > len - 5 ? 0x6ac46a : 0x3f9e4f);
        }
        for (let yy = 2; yy < h - 18; yy += 2) { dot(4, yy, 0xcfe8f0, 0.8); dot(w - 6, yy, 0x8ab8c8, 0.8); }   // 유리 테
        for (let xx = 4; xx < w - 4; xx += 2) { dot(xx, 0, 0x3a3f45); dot(xx, 2, 0x4e545b); }                  // 조명 덮개(뒤 끝)
        break;
      }
      shade(4, h - 3, w - 8);
      slab(4, h - 16, w - 8, 14, WOOD);                                          // 받침장
      for (let xx = 8; xx < w - 8; xx += 2) dot(xx, h - 10, 0x4a3420, 0.6);
      for (let yy = 0; yy < h - 22; yy += 2) for (let xx = 0; xx < w - 12; xx += 2) {
        const top = yy < 4;
        dot(6 + xx, 4 + yy, top ? 0x9fd6e8 : (yy > h - 34 ? 0x2f7aa0 : (yy % 6 === 0 ? 0x4a9ec4 : 0x3f92ba)), top ? 0.9 : 0.95);
      }
      for (let xx = 0; xx < w - 12; xx += 2) dot(6 + xx, h - 24, (xx % 6 === 0) ? 0xd8c8a0 : 0xb8a888);   // 자갈
      for (let xx = 0; xx < w - 12; xx += 2) dot(6 + xx, h - 22, (xx % 4 === 0) ? 0xa89878 : 0xc8b898);
      for (const [px, len] of [[12, 14], [16, 10], [w - 16, 16], [w - 20, 9]] as const) {   // 수초
        for (let t = 0; t < len; t += 2) dot(px + ((t >> 2) % 2) * 2, h - 26 - t, t > len - 5 ? 0x6ac46a : 0x3f9e4f);
      }
      for (let yy = 2; yy < h - 20; yy += 2) { dot(4, yy, 0xcfe8f0, 0.8); dot(w - 6, yy, 0x8ab8c8, 0.8); }   // 유리 테
      for (let xx = 4; xx < w - 4; xx += 2) { dot(xx, 0, 0x3a3f45); dot(xx, 2, 0x4e545b); }               // 조명 덮개
      for (let yy = 6; yy < 16; yy += 2) dot(10, yy, 0xffffff, 0.35);                                        // 유리 반사
      break;
    }
  }
}

/**
 * 274차 — 세로로 놓은 수조(1×2)의 앞 유리면이 시작하는 높이(지역 px). 위쪽은 위에서 본 물낯이다.
 * 그림과 씬의 물고기 · 공기 방울이 같은 값을 쓴다.
 */
export function tankFaceTop(h: number): number {
  return h - 28;   // 363차 — 구운 수조(유리 높이 17px · 받침장 15px)
}

type DotFn = (x: number, y: number, col: number, a?: number) => void;
type SlabFn = (x: number, y: number, w: number, h: number, p: Pal) => void;
type ShadeFn = (x: number, y: number, w: number) => void;

/**
 * 2인용 소파 — 189차 재작성. 등받이·팔걸이·방석 두 개가 **한쪽을 바라보게** 읽혀야 한다.
 * 'down' = 정면(등받이가 위) · 'up' = 뒷모습(등받이가 아래에서 가린다) · 'right' = 오른쪽을 본다(등받이가 왼쪽).
 * 'left'는 'right'를 좌우 반전해 그린다(dot이 반전한다).
 */
function drawSofa(dot: DotFn, slab: SlabFn, slabV: SlabFn, shade: ShadeFn,
  outlineH: (x: number, y: number, w: number, col: number) => void, dir: FurnDir, w: number, h: number): void {
  const OUT = 0x2e1838;          // 외곽선
  const BACK: Pal = [0x5e3569, 0x7a4a88, 0x45264f];   // 등받이·좌판 앞면 (가장 어둡다)
  const ARM: Pal = [0x7c4c88, 0xa070b0, 0x5d3a68];    // 팔걸이 (윗면이 밝다)
  const SEAT: Pal = [0x9a6aaa, 0xc192d0, 0x7c5089];   // 방석 (가장 밝다)
  const vline = (x: number, y0: number, y1: number, col: number): void => { for (let y = y0; y < y1; y += 2) dot(x, y, col); };
  if (dir === 'down') {
    // 정면 — 위: 높은 등받이 / 가운데: 방석 둘 / 아래: 좌판 앞면 / 양옆: 둥근 팔걸이
    shade(6, h - 3, w - 12);
    slab(8, 0, w - 16, 20, BACK);                             // 등받이
    for (const bx of [w * 0.3, w * 0.5, w * 0.7]) dot(Math.round(bx / 2) * 2, 10, 0x3a2044);   // 단추 누빔
    slab(14, 18, w - 28, 16, SEAT);                           // 방석
    vline(w / 2, 18, 34, 0x6a4078);                           // 방석 사이 솔기
    slab(10, 34, w - 20, 8, BACK);                            // 좌판 앞면
    for (const ax of [2, w - 14]) {
      slab(ax, 6, 12, 8, [ARM[1], 0xc7a0d4, ARM[0]]);         // 팔걸이 윗면 (둥근 머리)
      slab(ax, 14, 12, 28, ARM);                              // 팔걸이 앞면
      vline(ax, 8, 42, OUT); vline(ax + 10, 8, 42, OUT);
    }
    outlineH(8, 0, w - 16, OUT);
    outlineH(2, 42, w - 4, OUT);
    for (const lx of [4, w - 6]) { dot(lx, 44, 0x2a1a0e); }   // 다리
    return;
  }
  if (dir === 'up') {
    // 뒷모습 — 등받이 뒷판이 아래에서 크게 가리고, 그 너머로 방석 윗면과 팔걸이 머리만 보인다
    shade(6, h - 3, w - 12);
    slab(14, 4, w - 28, 10, SEAT);                            // 등받이 너머 방석
    vline(w / 2, 4, 14, 0x6a4078);
    for (const ax of [2, w - 14]) {
      slab(ax, 2, 12, 8, [ARM[1], 0xc7a0d4, ARM[0]]);         // 팔걸이 머리
      slab(ax, 10, 12, 32, ARM);
      vline(ax, 4, 42, OUT); vline(ax + 10, 4, 42, OUT);
    }
    slab(12, 12, w - 24, 30, BACK);                           // 등받이 뒷판
    outlineH(12, 12, w - 24, OUT);
    for (let xx = 22; xx < w - 16; xx += 12) vline(xx, 18, 38, 0x45264f);   // 뒷판 솔기
    outlineH(2, 42, w - 4, OUT);
    for (const lx of [4, w - 6]) dot(lx, 44, 0x2a1a0e);
    return;
  }
  // 'right' (+ 'left' 반전) — 세로 1×2. 정면 그림을 90° 돌린 배치:
  // 왼쪽: 높은 등받이 / 가운데: 방석 둘(위·아래) / 오른쪽: 좌판 앞면 / 위·아래: 팔걸이
  shade(4, h - 3, w - 8);
  slabV(0, 8, 18, h - 16, BACK);                              // 등받이
  for (const by of [h * 0.3, h * 0.5, h * 0.7]) dot(8, Math.round(by / 2) * 2, 0x3a2044);
  vline(0, 8, h - 8, OUT);
  slab(18, 14, w - 28, h - 28, SEAT);                         // 방석
  outlineH(18, h / 2, w - 28, 0x6a4078);                      // 방석 사이 솔기
  slabV(w - 10, 12, 8, h - 24, BACK);                         // 좌판 앞면 (오른쪽)
  for (const ay of [2, h - 14]) {
    slab(2, ay, w - 6, 12, ARM);                              // 팔걸이
    for (let xx = 2; xx < w - 4; xx += 2) dot(xx, ay + 2, 0xc7a0d4);   // 팔걸이 윗면 빛
    outlineH(2, ay, w - 6, OUT); outlineH(2, ay + 10, w - 6, OUT);
  }
  vline(w - 4, 2, h - 2, OUT);
  for (const ly of [h - 4, 4]) dot(w - 2, ly, 0x2a1a0e);
}

/**
 * 나무 의자 — 등받이가 있는 쪽이 등이다.
 * 'up' = 식탁을 향해 앉는 의자(등받이가 아래 — 앉은 사람의 허리를 가린다) · 'down' = 정면 · 'right'/'left' = 옆모습.
 */
/**
 * 의자 등받이 — 위 가로대 + 양쪽 기둥 + 세로 살 셋(256차 — 아이템 그림 `item_furn_chair`와 같은 짜임).
 * 전에는 통판에 어두운 홈 세 줄이라 밝은 널이 넷으로 읽혀 아이템 그림(기둥 둘 사이 살 셋)과 개수가 달라 보였다.
 * 살 사이 틈은 비치는 그늘로 칠한다(투명으로 두면 뒤의 밝은 좌판이 비쳐 틈이 살처럼 보인다).
 */
function drawChairBack(dot: DotFn, slab: SlabFn, top: number, bottom: number): void {
  const GAP = 0x3a2616;
  const [mid, hi, lo] = WOOD_LIGHT;
  slab(12, top, 24, 4, WOOD_LIGHT);                                       // 위 가로대
  for (let yy = top + 4; yy < bottom; yy += 2) {
    for (let xx = 16; xx < 32; xx += 2) dot(xx, yy, GAP);                 // 살 사이 그늘
    for (const px of [12, 32]) { dot(px, yy, hi); dot(px + 2, yy, lo); }  // 양쪽 기둥(밝은 면 · 그늘 면)
    for (const sx of [18, 23, 28]) dot(sx, yy, yy < top + 7 ? hi : mid);  // 살 셋
  }
}

function drawChair(dot: DotFn, slab: SlabFn, slabV: SlabFn, shade: ShadeFn, dir: FurnDir): void {
  const OUT = 0x4a3018;
  if (dir === 'down') {
    shade(12, 44, 24);
    drawChairBack(dot, slab, 4, 20);                          // 등받이 (위)
    slab(10, 20, 28, 14, [0xa8835a, 0xc29d6c, 0x7a5734]);     // 좌판
    for (const lx of [12, 34]) for (let yy = 34; yy < 44; yy += 2) dot(lx, yy, OUT);   // 앞다리
    return;
  }
  if (dir === 'up') {
    shade(12, 44, 24);
    slab(10, 10, 28, 14, [0xa8835a, 0xc29d6c, 0x7a5734]);     // 좌판 (등받이 너머)
    drawChairBack(dot, slab, 18, 36);                         // 등받이 뒷면 (아래)
    for (const lx of [12, 34]) for (let yy = 36; yy < 44; yy += 2) dot(lx, yy, OUT);
    return;
  }
  // 'right' (+ 'left' 반전) — 등받이가 왼쪽에 서 있는 옆모습. 옆에서는 기둥만 보인다(살은 기둥 뒤로 숨는다 — 256차에 가로 홈을 뺐다)
  shade(10, 44, 28);
  slab(12, 22, 26, 12, [0xa8835a, 0xc29d6c, 0x7a5734]);       // 좌판
  slabV(10, 4, 6, 32, WOOD_LIGHT);                            // 등받이 기둥
  for (let xx = 10; xx < 16; xx += 2) dot(xx, 4, WOOD_LIGHT[1]);   // 기둥 머리
  for (const lx of [12, 34]) for (let yy = 34; yy < 44; yy += 2) dot(lx, yy, OUT);
}

/** 방 바닥 칸인가 */
export function inFloor(c: number, r: number): boolean {
  return c >= 0 && c < ROOM_W && r >= FLOOR_TOP && r < ROOM_H;
}

/** 현관 매트 칸인가 */
export function onDoorMat(c: number, r: number): boolean {
  return c >= DOOR_MAT.tx && c < DOOR_MAT.tx + DOOR_MAT.fw && r >= DOOR_MAT.ty && r < DOOR_MAT.ty + DOOR_MAT.fh;
}

/** 가구가 바라보는 앞 칸 (190차 — 식탁 앞 의자 판정) */
export function frontCell(f: FurnInstance): { c: number; r: number } {
  const { w, h } = footprint(f.kind, f.dir);
  switch (f.dir) {
    case 'up': return { c: f.tx, r: f.ty - 1 };
    case 'down': return { c: f.tx, r: f.ty + h };
    case 'left': return { c: f.tx - 1, r: f.ty };
    case 'right': return { c: f.tx + w, r: f.ty };
  }
}

// ─────────────────────────────────────────────
// 275차 — 가구를 쓰는 쪽 (사용자 결정 「가구는 바라보는 쪽에서만 쓰게 해줘」 — 274차 백로그 CQ)
// 걷는 동안의 [F](씬 `updateProximity`)와 배치 판정(`HomeStore.checkPlace`)이 같은 기준을 쓴다.
// ─────────────────────────────────────────────

/** 가구를 쓰는 쪽 — 한 변(그 변 바깥에 선다) 또는 네 변 어디서나('any') */
export type FurnUseSide = FurnDir | 'any';

const OPPOSITE_DIR: Record<FurnDir, FurnDir> = { up: 'down', down: 'up', left: 'right', right: 'left' };

/** 쓰는 쪽 변 끝에서 옆으로 벗어나도 닿는 거리(px) — 앞 모서리 칸에서 가구 모서리에 바짝 붙어 서면 닿는다 */
export const USE_SIDE_SLIP_PX = 14;

/** 안내 글의 쪽 이름 — 「냉장고 앞으로 돌아가자」 · 「의자 뒤로」 · 「침대 발치로」 */
export const USE_SIDE_WORD = {
  front: { to: '앞으로', subj: '앞이' },
  back: { to: '뒤로', subj: '뒤가' },
  foot: { to: '발치로', subj: '발치가' },
} as const;
export type UseSideWord = keyof typeof USE_SIDE_WORD;

/** 가구가 덮은 칸 */
export function furnCells(f: FurnInstance): { c: number; r: number }[] {
  const { w, h } = footprint(f.kind, f.dir);
  const out: { c: number; r: number }[] = [];
  for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) out.push({ c: f.tx + dx, r: f.ty + dy });
  return out;
}

/** 이 의자가 식탁을 바라보고 붙어 있는가 (앞 칸이 식탁 칸 — 190차 씬 `chairAtTable`을 옮겼다) */
export function chairFacesTable(f: FurnInstance, layout: readonly FurnInstance[]): boolean {
  if (f.kind !== 'chair') return false;
  const fc = frontCell(f);
  return layout.some((o) => {
    if (o.kind !== 'island') return false;
    const { w, h } = footprint(o.kind, o.dir);
    return fc.c >= o.tx && fc.c < o.tx + w && fc.r >= o.ty && fc.r < o.ty + h;
  });
}

/**
 * 가구를 쓰는 쪽. 기능 없는 가구(식탁 · 러그)는 null.
 *  - 기본 = 바라보는 쪽(`dir`) — 냉장고 · 옷장 문, 서랍 손잡이, 다이얼, 유리면, 걸쇠가 그쪽에 그려져 있다. 침대는 발치다.
 *  - 식탁을 바라보고 붙은 의자 = 등받이 쪽(뒤) — 앞이 식탁이라 뒤에서 빼 앉는다.
 *  - 화분 = 네 변 어디서나 — 둥근 화분이라 앞뒤가 없다(방향은 잎이 기우는 모양뿐이다).
 */
export function useSideOf(f: FurnInstance, layout: readonly FurnInstance[]): FurnUseSide | null {
  if (!FURN_DEFS[f.kind].action) return null;
  if (f.kind === 'plant' || f.kind === 'vase') return 'any';   // 356 C — 꽃병도 둥글다
  if (chairFacesTable(f, layout)) return OPPOSITE_DIR[f.dir];
  return f.dir;
}

/** 쓰는 쪽이 그 가구의 앞 · 뒤 · 발치 중 무엇인가 (안내 글) */
export function useSideWord(f: FurnInstance, side: FurnUseSide): UseSideWord {
  if (side !== 'any' && side !== f.dir) return 'back';
  return f.kind === 'bed' ? 'foot' : 'front';
}

/**
 * 쓰는 쪽에 선 칸들 — 그 변에 맞닿은 칸(+ `corners`면 양 끝 모서리 칸 — `useReach`가 모서리에 붙어 선 발도 받는다).
 * 'any'는 네 변에 맞닿은 칸(모서리 없음 — 275차 전 판정과 같다). 방 밖 칸도 그대로 돌려준다(쓰는 쪽이 거른다).
 */
export function useCells(f: FurnInstance, side: FurnUseSide, corners = true): { c: number; r: number }[] {
  const { w, h } = footprint(f.kind, f.dir);
  const out: { c: number; r: number }[] = [];
  const edge = (s: FurnDir, k: number): void => {
    if (s === 'down' || s === 'up') {
      const r = s === 'down' ? f.ty + h : f.ty - 1;
      for (let c = f.tx - k; c < f.tx + w + k; c++) out.push({ c, r });
    } else {
      const c = s === 'right' ? f.tx + w : f.tx - 1;
      for (let r = f.ty - k; r < f.ty + h + k; r++) out.push({ c, r });
    }
  };
  if (side === 'any') for (const s of DIR_CYCLE) edge(s, 0);
  else edge(side, corners ? 1 : 0);
  return out;
}

/** 쓰는 쪽 칸 가운데 서 있을 수 있는 칸(방 바닥 · 부딪히는 가구 없음)이 하나라도 있는가 — 「앞이 막혀 있다」 판정 */
export function useSideOpen(f: FurnInstance, side: FurnUseSide, layout: readonly FurnInstance[]): boolean {
  const taken = new Set<string>();
  for (const o of layout) {
    if (o.id === f.id || !FURN_DEFS[o.kind].collides) continue;
    for (const k of furnCells(o)) taken.add(`${k.c},${k.r}`);
  }
  return useCells(f, side).some(({ c, r }) => inFloor(c, r) && !taken.has(`${c},${r}`));
}

/**
 * 발밑(방 원점 기준 px — `lx, ly`)에서 쓰는 쪽 변까지의 거리. 쓰는 쪽에 서 있지 않으면 Infinity.
 *  - 발이 그 변의 선 바깥이어야 한다. 위를 보는 가구는 씬 충돌 상자가 윗변 8px 안까지 발을 들이므로 8px 봐준다.
 *  - 변 끝에서 옆으로 `USE_SIDE_SLIP_PX`를 넘게 벗어나면 옆에 선 것이다.
 *  - 'any' = 가구 둘레(네 변)까지의 거리(275차 전 판정).
 */
export function useReach(f: FurnInstance, side: FurnUseSide, lx: number, ly: number): number {
  const { w, h } = footprint(f.kind, f.dir);
  const x0 = f.tx * IT, y0 = f.ty * IT, x1 = x0 + w * IT, y1 = y0 + h * IT;
  const alongX = Math.max(x0 - lx, 0, lx - x1);
  const alongY = Math.max(y0 - ly, 0, ly - y1);
  if (side === 'any') return Math.hypot(alongX, alongY);
  let out = 0, along = 0, slack = 0;
  switch (side) {
    case 'down': out = ly - y1; along = alongX; break;
    case 'up': out = y0 - ly; along = alongX; slack = 6; break;
    case 'left': out = x0 - lx; along = alongY; break;
    case 'right': out = lx - x1; along = alongY; break;
  }
  if (out < -slack || along > USE_SIDE_SLIP_PX) return Infinity;
  return Math.hypot(Math.max(0, out), along);
}

/**
 * 363차 — 받침 위에 올려 둔 가구(사용자 지시 「라디오는 원탁 나무 가구 위에 · 나중에 긴 선반 같은 거 위에 올릴 수 있도록」).
 * 받침(`stand`)과 올린 것(`item`)을 따로 굽고, 게임이 받침 윗면 높이(`SURFACE_TOP_Z`)에 올린 것을 얹는다.
 * 긴 선반 위에 올리려면 선반을 굽고 `SURFACE_TOP_Z`에 그 윗면 높이를 더한 뒤 `stand`만 바꾸면 된다.
 */
export const FURN_ON_SURFACE: Partial<Record<FurnKind, { stand: string; item: string }>> = {
  radio: { stand: 'side_table', item: 'radio_set' },
};
/** 받침 윗면 높이(3D 단위 = px · 화면에서는 0.94배 위) — `tools/prerender/furniture.py`의 모형과 같은 값 */
export const SURFACE_TOP_Z: Readonly<Record<string, number>> = { side_table: 18 };

/** 363차 — 구운 그림 키(`pf_` 텍스처 · `prerender/furniture/<키>.png`). 둥근 것은 방향과 상관없이 한 장 · 받침 위 가구는 올린 것의 키 */
export function furnitureArtKey(kind: FurnKind, dir: FurnDir, st: FurnArtState = {}): string {
  const on = FURN_ON_SURFACE[kind];
  if (on) return `${on.item}_${dir}`;
  const d = FURNITURE_ROUND.has(kind) ? 'down' : dir;
  const v = kind === 'plant' && st.plantDry ? '_dry' : kind === 'stand' && st.lampOn ? '_on'
    : kind === 'pet_bowl' && st.bowlFull ? '_full' : (kind === 'litter_box' || kind === 'pad_tray') && st.toiletDirty ? '_dirty' : '';
  return `${kind}_${d}${v}`;
}

/**
 * 가구 그림 하나 — 363차: 3D로 구운 1px 그림(바깥 나무 · 건물과 같은 굽기 · 같은 각도).
 * 돌려주는 Container의 원점 = 가구가 차지한 칸의 왼쪽 위(옛 Graphics와 같은 자리 약속).
 * 그림의 기준점(칸 바닥 한가운데)을 칸 한가운데에 맞춘다 — 키 큰 가구는 칸 위로, 그림자는 오른쪽으로 넘친다.
 * 꽃병의 꽃은 굽지 않고 1px로 얹는다(꽂은 꽃 색 · 송이 · 시듦이 개체마다 다르다).
 * 텍스처가 없으면(굽기 전 · 로드 실패) 옛 2px 그림으로 그린다.
 */
export function addFurnitureArt(
  scene: Phaser.Scene, kind: FurnKind, dir: FurnDir, st: FurnArtState = {},
): Phaser.GameObjects.Container {
  const c = scene.add.container(0, 0);
  const { w: fw, h: fh } = footprint(kind, dir);
  const W = fw * IT, H = fh * IT;
  const key = furnitureArtKey(kind, dir, st);
  const art = PRERENDER_FURNITURE[key];
  if (!art || !scene.textures.exists('pf_' + key)) {
    const g = scene.add.graphics();
    drawFurnitureArt(g, kind, dir, st);
    c.add(g);
    return c;
  }
  const on = FURN_ON_SURFACE[kind];
  const standArt = on ? PRERENDER_FURNITURE[`${on.stand}_down`] : undefined;
  if (on && standArt && scene.textures.exists(`pf_${on.stand}_down`)) {
    c.add(scene.add.image(W / 2, H / 2, `pf_${on.stand}_down`).setOrigin(standArt.ax / standArt.w, standArt.ay / standArt.h));
    const lift = Math.round((SURFACE_TOP_Z[on.stand] ?? 0) * 0.94);
    c.add(scene.add.image(W / 2, H / 2 - lift, 'pf_' + key).setOrigin(art.ax / art.w, art.ay / art.h));
    return c;
  }
  const img = scene.add.image(W / 2, H / 2, 'pf_' + key).setOrigin(art.ax / art.w, art.ay / art.h);
  c.add(img);
  if (kind === 'vase' && st.vaseColor !== undefined) {
    // 꽃병 입 = 기준점 위 약 15px(굽기 모형의 병 높이 16 × 0.94)
    const g = scene.add.graphics();
    const mx = W / 2, my = H / 2 - 15;
    const n = st.vaseBouquet ? 6 : 3;
    const wilt = !!st.vaseWilted;
    const col = wilt ? 0x9a8a6a : st.vaseColor;
    for (let i = 0; i < n; i++) {
      const ang = (-90 + (i - (n - 1) / 2) * (st.vaseBouquet ? 18 : 24)) * Math.PI / 180;
      const len = 7 + (i % 2) * 3;
      g.fillStyle(wilt ? 0x7a7a4a : 0x3b8a42, 1);
      for (let t = 0; t <= len; t++) {
        const droop = wilt ? Math.round((t * t) / 18) : 0;
        g.fillRect(Math.round(mx + Math.cos(ang) * t), Math.round(my + Math.sin(ang) * t) + droop, 1, 1);
      }
      const tx = Math.round(mx + Math.cos(ang) * len), ty = Math.round(my + Math.sin(ang) * len) + (wilt ? Math.round(len * len / 18) : 0);
      g.fillStyle(col, 1);
      g.fillRect(tx - 1, ty, 1, 1); g.fillRect(tx + 1, ty, 1, 1); g.fillRect(tx, ty - 1, 1, 1); g.fillRect(tx, ty + 1, 1, 1);
      g.fillStyle(wilt ? 0x8a7a4a : 0xf2d24a, 1).fillRect(tx, ty, 1, 1);
    }
    c.add(g);
  }
  return c;
}

/**
 * 가구 아이콘 텍스처 `furn_<kind>` (190차 — 상점 목록·아이템 아이콘). 한 번 굽고 재사용한다.
 * 363차 — 구운 앞모습(`pf_<kind>_down`)이 있으면 그 그림이 아이콘이다(스탠드는 켠 모습).
 */
export function ensureFurnitureIcon(scene: Phaser.Scene, kind: FurnKind): string {
  const key = `furn_${kind}`;
  if (scene.textures.exists(key)) return key;
  const baked = 'pf_' + furnitureArtKey(kind, 'down', { lampOn: true });
  if (scene.textures.exists(baked)) {
    const src = scene.textures.get(baked).getSourceImage() as HTMLImageElement;
    scene.textures.addImage(key, src);
    return key;
  }
  const { w, h } = footprint(kind, 'down');
  const pad = 8;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  g.translateCanvas(0, pad);
  drawFurnitureArt(g, kind, 'down', { lampOn: true });
  g.generateTexture(key, w * IT, h * IT + pad);
  g.destroy();
  return key;
}
