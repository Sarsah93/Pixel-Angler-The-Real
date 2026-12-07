/**
 * @file Leash3D.ts
 * @description 370(2) — 목줄을 입체로 그린다: 손 · 고리 두 점을 3D로 잇고, 줄 토막마다 개 · 사람 그림의 깊이와 견줘 가려지면 그리지 않는다.
 *
 * 사용자 리포트(370(2) 캡처 셋) — 「줄이 캐릭터 뒤로 가야」 · 「개의 머리 뒤(오른쪽 귀 뒤)로 넘어가야」 · 「하네스~머리 사이는 가려져야」.
 * 사용자 결정: 머리 위치로 앞뒤를 정하지 말고 **공간 · 기하로**(입체로) 판정한다.
 *  - 좌표 = (화면 x, 화면 y, 깊이 w) — 20° 내려다봄 카메라는 회전이라 이 셋을 선형으로 이으면 3D 직선이다.
 *  - 깊이 약속 = `vox/depth.ts`(월드 깊이 · 클수록 앞). 땅 y g 위 높이 z인 점: 화면 y = g − z·cos20 · w = 화면 y·cot20 + z / sin20.
 *  - 처짐은 중력 = 높이 z를 낮춘다(화면 y += s·cos20 · w −= s·sin20). 땅 밑으로는 내려가지 않는다.
 *  - 가림 = 그 토막의 화면 점에 그림이 있고 그 그림의 깊이가 토막보다 앞(> w + EPS).
 */
import Phaser from 'phaser';
import { DEPTH_COT, DEPTH_CP, DEPTH_SP } from '../../vox/depth.js';

/** 줄 위의 한 점 — 화면 x · 화면 y · 월드 깊이 */
export interface LeashPt { x: number; s: number; w: number }
/** 이 화면 픽셀 · 깊이의 줄 토막이 그림에 가려지는가 */
export type LeashOccluder = (px: number, py: number, w: number) => boolean;

/** 같은 깊이로 볼 너비(겉에서 한 칸 · 테 칸 깊이 빌림의 오차) */
const EPS = 1.5;

/** 땅 y `ground` 위의 화면 점(x, s) — 그 높이의 월드 깊이(깊이 지도가 없을 때 몸 가운데 깊이로 어림) */
export function pointAboveGround(x: number, s: number, ground: number): LeashPt {
  const z = Math.max(0, (ground - s) / DEPTH_CP);
  return { x, s, w: s * DEPTH_COT + z / DEPTH_SP };
}

/** 그 점의 땅 위 높이 */
function heightOf(p: LeashPt): number { return (p.w - p.s * DEPTH_COT) * DEPTH_SP; }

/**
 * 그림 하나를 가림 판정으로 — `sample(시트 x, 시트 y)` = 칸 윗줄을 땅 y 0에 둔 깊이(없으면 null).
 * 그림 원점 · 프레임 자르기 자리를 따라 월드 픽셀을 시트 픽셀로 옮긴다(배율 1).
 */
export function imageOccluder(img: Phaser.GameObjects.Image | null | undefined, sample: (sx: number, sy: number) => number | null): LeashOccluder | null {
  if (!img || !img.visible || !img.active) return null;
  const f = img.frame, left = img.x - img.displayOriginX, top = img.y - img.displayOriginY;
  const topW = top * DEPTH_COT;
  return (px, py, w) => {
    const u = Math.floor(px + 0.5 - left), v = Math.floor(py + 0.5 - top);
    if (u < 0 || v < 0 || u >= f.cutWidth || v >= f.cutHeight) return false;
    const d = sample(f.cutX + u, f.cutY + v);
    return d !== null && d + topW > w + EPS;
  };
}

/** 사람 손 점의 깊이 — 손 픽셀(없으면 둘레 2칸에서 가장 가까운 칠한 칸)의 깊이 · 그것도 없으면 몸 가운데 어림 */
export function handPoint(x: number, s: number, ground: number, depthAt: ((wx: number, wy: number) => number | null) | null): LeashPt {
  if (depthAt) {
    let best: number | null = null, bd = 1e9;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const d = depthAt(x + dx + 0.5, s + dy + 0.5);
      if (d === null) continue;
      const r = dx * dx + dy * dy;
      if (r < bd) { bd = r; best = d; }
    }
    if (best !== null) return { x, s, w: best + 0.5 };
  }
  return pointAboveGround(x, s, ground);
}

/**
 * 손(a) → 고리(b) 줄을 1px 점으로 — 가려진 토막은 건너뛴다. `sag` = 가운데 처짐(px · 화면 기준).
 * 돌려주는 것: 그린 점 · 가린 점 수(검수용).
 */
export function drawLeash3D(out: Phaser.GameObjects.Graphics | LeashBands, color: number, a: LeashPt, b: LeashPt, sag: number, occluders: readonly (LeashOccluder | null)[]): { shown: number; hidden: number } {
  const occ = occluders.filter((o): o is LeashOccluder => !!o);
  const za = heightOf(a), zb = heightOf(b);
  const sagZ = Math.max(0, sag) / DEPTH_CP;
  const len = Math.hypot(b.x - a.x, b.s - a.s) + sag * 2;
  const n = Math.max(2, Math.ceil(len * 2));
  let lastX = NaN, lastY = NaN, shown = 0, hidden = 0;
  const bands = out instanceof LeashBands ? out : null;
  const single = bands ? null : out as Phaser.GameObjects.Graphics;
  bands?.begin(color);
  single?.fillStyle(color, 1);
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    let x = a.x + (b.x - a.x) * t, s = a.s + (b.s - a.s) * t, w = a.w + (b.w - a.w) * t;
    // 처짐 — 가운데가 가장 많이(포물선) · 땅 밑으로 안 내려간다
    const zLin = za + (zb - za) * t;
    const sg = Math.min(4 * t * (1 - t) * sagZ, Math.max(0, zLin - 0.5));
    s += sg * DEPTH_CP; w -= sg * DEPTH_SP;
    const px = Math.floor(x), py = Math.floor(s);
    if (px === lastX && py === lastY) continue;
    lastX = px; lastY = py;
    if (occ.some((o) => o(px, py, w))) { hidden++; continue; }
    if (bands) bands.at(bands.groundA + (bands.groundB - bands.groundA) * t).fillRect(px, py, 1, 1);
    else single!.fillRect(px, py, 1, 1);
    shown++;
  }
  bands?.end();
  return { shown, hidden };
}

/**
 * 371 — 목줄을 땅 y 띠(4px)마다 다른 그래픽에 나눠 그린다. 띠의 깊이 = 그 땅 y의 깊이(`depthOf`) — 나무 · 건물 · 사람과 같은 규칙으로 앞뒤가 정해진다.
 * 사용자 리포트: 「목줄 선이 오브젝트 뒤로 들어갔을 때, 같이 dimming 되는 게 아니라, 가장 앞으로 나오는 지?」
 * (옛: 줄 전체가 「개 · 사람 중 앞」 깊이 하나 — 한쪽만 건물 · 나무 뒤여도 통째로 그 앞에 그려졌다.)
 * `groundA` · `groundB` = 손 쪽 · 고리 쪽 끝의 땅 y(사람 발 · 개 발). 줄 위 점의 땅 y는 그 사이를 선형으로 잇는다.
 */
export class LeashBands {
  static readonly BAND = 4;
  groundA = 0;
  groundB = 0;
  private pool: Phaser.GameObjects.Graphics[] = [];
  private used = new Map<number, Phaser.GameObjects.Graphics>();
  private color = 0;

  constructor(private scene: Phaser.Scene, private depthOf: (y: number) => number, private eps = 0.0004) {}

  /** 이번 프레임 줄의 두 끝 땅 y */
  setGrounds(a: number, b: number): this { this.groundA = a; this.groundB = b; return this; }

  begin(color: number): void {
    this.color = color;
    for (const g of this.used.values()) g.clear();
    this.used.clear();
  }

  /** 그 땅 y 띠의 그래픽 */
  at(groundY: number): Phaser.GameObjects.Graphics {
    const k = Math.floor(groundY / LeashBands.BAND);
    let g = this.used.get(k);
    if (!g) {
      g = this.pool.find((x) => ![...this.used.values()].includes(x)) ?? this.scene.add.graphics();
      if (!this.pool.includes(g)) this.pool.push(g);
      g.clear().fillStyle(this.color, 1).setVisible(true).setDepth(this.depthOf((k + 0.5) * LeashBands.BAND) + this.eps);
      this.used.set(k, g);
    }
    return g;
  }

  /** 이번 프레임에 안 쓴 띠는 숨긴다 */
  end(): void {
    const live = new Set(this.used.values());
    for (const g of this.pool) if (!live.has(g)) g.clear();
  }

  clear(): void { for (const g of this.pool) g.clear(); this.used.clear(); }
  destroy(): void { for (const g of this.pool) g.destroy(); this.pool = []; this.used.clear(); }
}
