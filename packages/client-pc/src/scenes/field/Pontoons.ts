/**
 * @file Pontoons.ts
 * @description MOTION_FX 2 · PIXEL_GRID 8(2026-12-04) — 부잔교(물에 뜬 데크 + 안벽에서 내려가는 연결 다리 + 매어 둔 작은 배).
 *
 * 사용자 지시 — 「항구 안벽 · 부두 끝에 · 올라가서 낚시 · 물때로 높이가 바뀌고 · 파고에 출렁 · 작은 배를 매어 두고 · 지나가는 배 항적에 흔들린다」.
 *
 * 자리(`pontoonSpots`) — 설계 격자(`design.json`)의 항만 바닥(`q`) 한 칸이 바다 쪽(남 또는 북)으로 물 7칸 × 4줄을 마주하면 후보다.
 *   부두 끝(양옆도 물인 칸)을 먼저 고르고, 서로 40칸 넘게 띄우며 지역당 8개까지. 계단 · 사다리 자리(16칸마다 8번째)는 피한다.
 * 칸(`pontoonWalkCells`) — 연결 다리 1칸 + 데크 3칸을 걷는 땅('.')으로 찍는다 → 걷기 · 충돌 · 캐스팅(물가 규칙)이 그대로 돈다.
 * 그림 — 3D로 구운 데크(`pr_pontoon_0`) · 연결 다리 5칸(`pr_gangway_k` / 북쪽 안벽 `pr_gangway_n_k` — 393부터 남쪽 그림을 위아래로 뒤집음 · k = 물이 빠진 만큼 데크 쪽 끝이 3px씩 내려감) ·
 *   작은 배(운항하는 배 띠의 한 칸). 매 프레임 데크 높이 = 물때 낮아진 만큼(지역 조차 — 서해 4칸 · 남해 2칸 · 동해 1칸) + 그 자리 파도(±2px).
 * 판정(걷기 칸)은 움직이지 않는다 — 그림 · 그 위에 선 사람만 출렁인다(연출).
 */

import type Phaser from 'phaser';
import type { TownDesign } from './TownArt.js';
import { Y_SORT } from './YSort.js';
import { boatPropTexture, vehicleOrigin } from './VehicleArt.js';
import { PRERENDER_PROPS } from '../../data/PrerenderPropArt.js';

/** 부잔교 하나 — 안벽 칸(c, r) · 바다 쪽(north = 바다가 위) */
export interface PontoonSpot {
  c: number;
  r: number;
  north: boolean;
}

/** 지역 조차 칸 수(물이 다 빠졌을 때 데크가 내려가는 칸 — 한 칸 3px). 서해는 조차가 크고 동해는 작다 */
const TIDE_STEPS: Readonly<Record<string, number>> = {
  incheon_yeonan: 4, taean_anheung: 4, taean_manripo: 4,
  yeosu_city: 2, geoje_east: 2, geoje_south: 2, busan_gamcheon: 2, busan_baegunpo: 2,
  jeju_city: 2, jeju_moseulpo: 2, jeju_seogwipo: 2,
  sokcho_v2: 1, pohang_guryongpo: 1, ulsan: 1, ulleung: 1, dokdo: 1,
};
export const pontoonTideSteps = (dataRegion: string): number => TIDE_STEPS[dataRegion] ?? 2;

const SPACING = 40;
/** 393 — 연결 다리 걷는 폭의 절반(px). 구운 그림 실측 — 다리 몸통 열 16 ~ 37(원점 27) → 왼쪽 11 · 오른쪽 10 */
const GANG_HALF_W = 12;
const MAX_PER_REGION = 8;

function h2(x: number, y: number): number {
  let h = (Math.imul(x | 0, 73856093) ^ Math.imul(y | 0, 19349663) ^ 0x5bd1e995) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0x5bd1e995) >>> 0;
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** 설계 격자에서 부잔교 자리를 고른다(결정적 — 같은 지도면 같은 자리) */
export function pontoonSpots(d: TownDesign): PontoonSpot[] {
  const g = d.ground, t = d.terrain;
  if (!t) return [];
  const water = (c: number, r: number): boolean => {
    const k = g[r]?.[c];
    return (k === '~' || k === '-') && t[r]?.[c] === '~';
  };
  // 물 위 바위(설계 소품 `searock`)가 있는 물은 피한다 — 부잔교가 바위를 덮지 않게
  const rock = new Set<number>();
  const ids = d.propIds ?? [], L = d.propList ?? [];
  for (let i = 0; i + 2 < L.length; i += 3) {
    if (ids[L[i]!] !== 'searock') continue;
    const x = L[i + 1]! / 100, y = L[i + 2]! / 100;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) rock.add((Math.floor(y - 0.001) + dy) * d.cols + Math.floor(x) + dx);
  }
  const cand: { s: PontoonSpot; tip: boolean; h: number }[] = [];
  for (let r = 0; r < d.rows; r++) {
    for (let c = 0; c < d.cols; c++) {
      if (g[r]![c] !== 'q' || t[r]![c] === '#' || ((c % 16) + 16) % 16 === 8) continue;
      for (const north of [false, true]) {
        const sy = north ? -1 : 1;
        if (water(c, r - sy)) continue;                        // 뒤쪽도 물이면(가느다란 둑) 다리가 걸칠 뭍이 없다
        let ok = true;
        for (let k = 1; k <= 4 && ok; k++) for (let dc = -3; dc <= 3; dc++) if (!water(c + dc, r + sy * k) || rock.has((r + sy * k) * d.cols + c + dc)) { ok = false; break; }
        if (!ok) continue;
        cand.push({ s: { c, r, north }, tip: water(c - 1, r) && water(c + 1, r), h: h2(c, r) });
      }
    }
  }
  cand.sort((a, b) => (a.tip === b.tip ? a.h - b.h : a.tip ? -1 : 1));
  const out: PontoonSpot[] = [];
  for (const k of cand) {
    if (out.length >= MAX_PER_REGION) break;
    if (out.some((o) => Math.abs(o.c - k.s.c) + Math.abs(o.r - k.s.r) < SPACING)) continue;
    out.push(k.s);
  }
  return out;
}

/** 걷는 칸(연결 다리 1 + 데크 3) */
export function pontoonWalkCells(s: PontoonSpot): [number, number][] {
  const sy = s.north ? -1 : 1;
  return [[s.c, s.r + sy], [s.c - 1, s.r + 2 * sy], [s.c, s.r + 2 * sy], [s.c + 1, s.r + 2 * sy]];
}

/** 부잔교가 차지하는 물(데크 둘레 · 매어 둔 배 자리 — 설계 소품 · 다른 배를 두지 않는다) — 칸 번호 r × cols + c */
export function pontoonFootprint(spots: readonly PontoonSpot[], cols: number): Set<number> {
  const out = new Set<number>();
  for (const s of spots) {
    const sy = s.north ? -1 : 1;
    for (let k = 1; k <= 4; k++) for (let dc = -3; dc <= 3; dc++) out.add((s.r + sy * k) * cols + s.c + dc);
  }
  return out;
}

interface Live {
  s: PontoonSpot;
  deck: Phaser.GameObjects.Image;
  gang: Phaser.GameObjects.Image;
  boat: Phaser.GameObjects.Image | null;
  /** 데크 · 다리 · 배의 기준 y(물이 가장 찼을 때) */
  deckY: number;
  gangY: number;
  boatY: number;
  /** 지금 데크가 내려간 px(물때 + 파도) */
  dy: number;
  gangK: number;
  /** 데크 사각(세상 px) — 그 위에 선 사람이 같이 출렁인다 */
  x0: number; x1: number; y0: number; y1: number;
  /** 다리 칸(세상 px) */
  gx0: number; gx1: number; gy0: number; gy1: number;
}

/** 부잔교 그림 · 매 프레임 높이 */
export class Pontoons {
  private readonly live: Live[] = [];

  constructor(scene: Phaser.Scene, spots: readonly PontoonSpot[], tr: number, seed: number) {
    if (!scene.textures.exists('pr_pontoon_0')) return;
    const boatTex = boatPropTexture(scene);
    for (const s of spots) {
      const north = s.north;
      const gx = s.c * tr + tr / 2;
      const gy = north ? s.r * tr : (s.r + 1) * tr;                 // 안벽 물가 변(다리 윗 끝이 걸치는 곳)
      // 데크 중심 = 데크 칸(안벽에서 둘째 칸) 가운데 언저리 — 다리 아래 끝이 데크 가장자리에 걸친다
      //   (구운 그림 실측 — 남: 다리 아래 끝 = 기준 + 80 · 데크 위 변 = 중심 − 38 / 북(393 — 남쪽 그림을 뒤집음): 다리 위 끝 = 기준 − 92 · 데크 아래 변 = 중심 + 20)
      const deckY = north ? gy - 92 : gy + 104;
      const deck = scene.add.image(gx, deckY, 'pr_pontoon_0').setOrigin(101 / 210, 51 / 82).setDepth(19.45);
      const gk = north ? 'pr_gangway_n_0' : 'pr_gangway_0';
      const ga = PRERENDER_PROPS[north ? 'gangway_n' : 'gangway']?.[0];
      const gang = scene.add.image(gx, gy, gk).setOrigin(ga ? ga.ax / ga.w : 27 / 48, ga ? ga.ay / ga.h : 27 / 127).setDepth(19.46);
      // 매어 둔 작은 배 — 데크 바다 쪽 긴 변에 붙여(남: 데크 아래 · 북: 데크 위). 좌우는 자리 해시
      let boat: Phaser.GameObjects.Image | null = null;
      let boatY = 0;
      if (boatTex) {
        const o = vehicleOrigin(boatTex);
        // 393 — 배 뱃전이 데크 가장자리에서 떨어져 보이게(남: 뱃전 위 끝이 데크 아래 변 밑 · 북: 배 밑이 데크 위 변 위).
        //   북쪽 배는 데크 뒤에 있으므로 데크보다 아래 층(데크가 배를 가린다) — 전에는 배가 데크를 덮었다.
        boatY = north ? deckY - 62 : deckY + 76;
        const side = h2(s.c ^ seed, s.r) < 0.5 ? -1 : 1;
        boat = scene.add.image(gx + side * 18, boatY, boatTex).setOrigin(o?.x ?? 0.5, o?.y ?? 1).setFlipX(side < 0)
          .setDepth(north ? 19.44 : 20 + boatY * Y_SORT.k);
      }
      const cells = pontoonWalkCells(s);
      const dc = cells[2]!;
      this.live.push({
        s, deck, gang, boat, deckY, gangY: gy, boatY, dy: 0, gangK: 0,
        x0: (dc[0] - 1) * tr, x1: (dc[0] + 2) * tr, y0: dc[1] * tr, y1: (dc[1] + 1) * tr,
        gx0: s.c * tr, gx1: (s.c + 1) * tr, gy0: cells[0]![1] * tr, gy1: (cells[0]![1] + 1) * tr,
      });
    }
  }

  /**
   * 393 — 연결 다리 칸(64px)에서 다리 그림(폭 약 22px) 밖은 물이다. 다리 양옆을 막는 사각형(세상 px — 그 칸 안).
   * 걷는 칸은 칸 단위라, 막지 않으면 다리 옆 물 위를 걸었다(사용자 리포트 — 안벽 아래 다리 옆에 서 있음).
   */
  gangwaySideRects(tr: number): { x: number; y: number; w: number; h: number }[] {
    const half = GANG_HALF_W;
    const out: { x: number; y: number; w: number; h: number }[] = [];
    for (const l of this.live) {
      const cx = l.gang.x;
      out.push({ x: l.gx0, y: l.gy0, w: Math.max(0, cx - half - l.gx0), h: tr });
      out.push({ x: cx + half, y: l.gy0, w: Math.max(0, l.gx1 - (cx + half)), h: tr });
    }
    return out.filter((r) => r.w > 0);
  }

  /** 그 점이 부잔교에 매어 둔 배 그림 밑인가 */
  boatAt(x: number, y: number): boolean { return this.live.some((l) => !!l.boat && l.boat.getBounds().contains(x, y)); }

  /** 자리 수(검증 · 기록용) */
  get count(): number { return this.live.length; }

  /** 데크 · 다리 · 배의 세상 자리(검증용 — 데크 가운데) */
  centers(): { x: number; y: number; north: boolean }[] {
    return this.live.map((l) => ({ x: l.deck.x, y: l.deckY, north: l.s.north }));
  }

  /**
   * 매 프레임 — `tideDrop` = 물이 빠진 정도(0 만조 ~ 1 간조) × 지역 조차 칸 수(소수), `waveAt` = 그 자리 파도 높이.
   * 화면 밖은 건너뛴다.
   */
  update(tideSteps: number, waveAt: ((x: number, y: number) => number) | undefined, view: Phaser.Geom.Rectangle): void {
    const x0 = view.x - 240, x1 = view.right + 240, y0 = view.y - 200, y1 = view.bottom + 200;
    for (const l of this.live) {
      if (l.deck.x < x0 || l.deck.x > x1 || l.deckY < y0 || l.deckY > y1) continue;
      const w = waveAt ? waveAt(l.deck.x, l.deckY) : 0;
      const bob = Math.round(Math.max(-2, Math.min(2, w * 1.2)));
      const dy = Math.round(tideSteps * 3) + bob;
      if (dy !== l.dy) { l.dy = dy; l.deck.y = l.deckY + dy; }
      // 다리 아래 끝은 데크를 따라 3px 칸으로(위 끝은 안벽에 걸친 그대로)
      const k = Math.max(0, Math.min(4, Math.round(dy / 3)));
      if (k !== l.gangK) { l.gangK = k; l.gang.setTexture(`${l.s.north ? 'pr_gangway_n_' : 'pr_gangway_'}${k}`); }
      if (l.boat) {
        // 배는 데크보다 가볍게 — 그 자리 파도로 ±3px(물때는 같이 내려간다)
        const bw = waveAt ? waveAt(l.boat.x, l.boatY) : 0;
        l.boat.y = l.boatY + Math.round(tideSteps * 3) + Math.round(Math.max(-3, Math.min(3, bw * 1.8)));
      }
    }
  }

  /**
   * 그 발밑(세상 px)이 데크 · 다리 위면 지금 내려간 px(다리는 위 끝 0 → 아래 끝 데크만큼). 아니면 null.
   * 선 사람의 그림을 같이 출렁이게 한다.
   */
  offsetAt(x: number, y: number): number | null {
    for (const l of this.live) {
      if (x >= l.x0 && x < l.x1 && y >= l.y0 && y < l.y1) return l.dy;
      if (x >= l.gx0 && x < l.gx1 && y >= l.gy0 && y < l.gy1) {
        const t = l.s.north ? (l.gy1 - y) / (l.gy1 - l.gy0) : (y - l.gy0) / (l.gy1 - l.gy0);
        return Math.round(l.dy * Math.max(0, Math.min(1, t)));
      }
    }
    return null;
  }

  destroy(): void {
    for (const l of this.live) { l.deck.destroy(); l.gang.destroy(); l.boat?.destroy(); }
    this.live.length = 0;
  }
}
