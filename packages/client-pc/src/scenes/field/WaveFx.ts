/**
 * @file WaveFx.ts
 * @description MOTION_FX 1단계(2026-12-04) — 퍼져 나가는 파도 띠 그리기(core `WaveField`의 고리를 1px 점으로).
 *
 * 사용자 답 — 「퍼져 나가는 파도 띠」 · 그림 방식 1안(모양 있는 것은 구운 칸 · 물방울 · 파문 같은 작은 입자는 1px 코드로 매 프레임).
 * 마루는 밝은 1px 줄(높으면 2px), 바로 안쪽 골은 어두운 1px 줄. 물 칸 위에만 찍는다(뭍 · 방파제 위로 번지지 않는다).
 * 배 고리는 V자 두 갈래 각도만 그린다 — 지난 자리 고리들의 바깥 둘레가 이어져 항적 두 줄이 양옆으로 끝까지 퍼진다.
 * 화면 밖 고리는 건너뛰고, 점 간격은 반지름에 맞춰 3px 안팎(긴 둘레도 점 수가 일정하다).
 */

import Phaser from 'phaser';
import { BOAT_ARC_HALF, ringAmp, ringRadius, type WaveField } from '@tra/core';

const CREST = 0xeaf6ff;
const TROUGH = 0x1b4470;

export class WaveFx {
  private readonly g: Phaser.GameObjects.Graphics;
  /** 흔들림 줄이기(접근성) — 켜면 띠를 옅게 · 가늘게 */
  reduced = false;

  constructor(scene: Phaser.Scene, private readonly isWater: (x: number, y: number) => boolean) {
    // 물(청크 바닥 0) 위 · 배 물보라(19.5) · 소품(14 + y …) 아래 — 정박한 배 · 부표가 띠를 덮는다
    this.g = scene.add.graphics().setDepth(19.4);
  }

  draw(field: WaveField, view: Phaser.Geom.Rectangle): void {
    const g = this.g;
    g.clear();
    const x0 = view.x - 4, x1 = view.right + 4, y0 = view.y - 4, y1 = view.bottom + 4;
    const k = this.reduced ? 0.45 : 1;
    let budget = 9000;                                                        // 프레임당 점 상한(고리가 몰려도 느려지지 않게)
    for (let i = field.rings.length - 1; i >= 0 && budget > 0; i--) {         // 새 고리부터(오래된 것이 잘린다)
      const r = field.rings[i]!;
      const a = ringAmp(r) * k;
      if (a < 0.035) continue;
      const R = ringRadius(r);
      if (R < 2 || r.x + R < x0 || r.x - R > x1 || r.y + R < y0 || r.y - R > y1) continue;
      const step = Math.min(0.5, 3 / R);
      const crestA = Math.min(0.85, a * 1.25), troughA = Math.min(0.55, a * 0.7);
      const thick = a > 0.45 && !this.reduced;
      const rIn = Math.max(1, R - r.width * 0.5);
      const arcs: [number, number][] = r.heading === undefined
        ? [[0, Math.PI * 2]]
        : [[r.heading + Math.PI / 2 + 0.25 - BOAT_ARC_HALF, r.heading + Math.PI / 2 + 0.25 + BOAT_ARC_HALF],
          [r.heading - Math.PI / 2 - 0.25 - BOAT_ARC_HALF, r.heading - Math.PI / 2 - 0.25 + BOAT_ARC_HALF]];
      for (const [t0, t1] of arcs) {
        for (let t = t0; t < t1; t += step) {
          // 화면 각(0 = 위 · 시계 방향)
          const sx = Math.sin(t), sy = -Math.cos(t);
          const cx = Math.round(r.x + sx * R), cy = Math.round(r.y + sy * R);
          if (cx < x0 || cx > x1 || cy < y0 || cy > y1 || !this.isWater(cx, cy)) continue;
          // 배 갈래 끝은 옅게(갈래가 칼로 자른 듯 끊기지 않게)
          const edge = r.heading === undefined ? 1 : Math.min(1, Math.min(t - t0, t1 - t) / 0.18);
          g.fillStyle(CREST, crestA * edge).fillRect(cx, cy, thick ? 2 : 1, 1);
          const ix = Math.round(r.x + sx * rIn), iy = Math.round(r.y + sy * rIn);
          if (this.isWater(ix, iy)) g.fillStyle(TROUGH, troughA * edge).fillRect(ix, iy, 1, 1);
          budget -= 2;
        }
      }
    }
  }

  destroy(): void {
    this.g.destroy();
  }
}
