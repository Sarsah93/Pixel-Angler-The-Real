/**
 * @file TideShore.ts
 * @description 380차 — 물때 물가선의 필드 쪽 일(380(3)에 `RegionFieldScene`에서 떼어 냄 — 동작은 그대로).
 *
 * - 드러난 칸 수(`exposure`)가 바뀌면 바뀐 띠의 지형 칸 표(걷기 · 낚시 · 물결 판정)를 갈아 끼우고 채집 자리를 다시 굴린다.
 *   충돌 몸은 `SeamlessChunks.setTideExposure`가 켜고 끈다(다시 굽지 않는다). 그림은 `TideFlats`.
 * - 들물 안전: 잠긴 띠 칸(장화로도 못 서는 곳)에 서 있으면 뭍 쪽으로 천천히 밀려난다(빠지거나 다치지 않는다 — 사용자 결정).
 *   3초 동안 같은 칸이면 가장 가까운 뭍으로 옮긴다. 들물 중 드러난 바깥 띠에 서 있으면 20초마다 경고 + 뭍 쪽 화살표.
 */

import Phaser from 'phaser';
import type { RegionTerrain } from '@tra/core';
import type { SeamlessChunks } from '../SeamlessChunks.js';
import { TideFlats } from './TideFlats.js';

/** 씬이 빌려주는 것 — 플레이어 몸 · 칸 표 · 판정 · 알림 · 밀어내기 */
export interface TideShoreHost {
  scene: Phaser.Scene;
  chunks: SeamlessChunks;
  /** 타일 크기(px) */
  tr: number;
  cols: number;
  rows: number;
  chunkTiles: number;
  /** 서해(인천 · 태안)처럼 드러난 무른 바닥이 갯벌인가 */
  mud: boolean;
  /** 씬의 지형 · 막힘 칸 표(같은 배열 — 여기서 고쳐 쓴다) */
  terrain: RegionTerrain[][];
  blocked: boolean[][];
  terrainAt(c: number, r: number): RegionTerrain | undefined;
  isWalkable(c: number, r: number): boolean;
  /** 플레이어 몸(없으면 null) · 발 오프셋(px) · 스프라이트 깊이 */
  body(): Phaser.Types.Physics.Arcade.ImageWithDynamicBody | null;
  footOffset: number;
  playerDepth(): number;
  /** 띠 칸 충돌 몸 묶음을 잠깐 끄기(몸 속에서 걸어 나오도록) */
  setWadeColliderActive(on: boolean): void;
  /** 밀어내기 — 속도(px/s)와 끝 시각(ms) */
  knock(vx: number, vy: number, until: number): void;
  floatingHint(text: string): void;
  pushLog(text: string): void;
  onExposureChanged(): void;
}

export class TideShore {
  private readonly h: TideShoreHost;
  private readonly flats: TideFlats;
  /** 띠 번호(1 ~) → 그 띠 칸 목록 */
  private readonly bandTiles: { c: number; r: number }[][] = [];
  private e = 0;
  private rising = false;
  private warnAt = 0;
  private arrow?: Phaser.GameObjects.Graphics;
  private arrowUntil = 0;
  private pushLogAt = 0;
  private stuckKey = -1;
  private stuckMs = 0;

  constructor(host: TideShoreHost) {
    this.h = host;
    const ch = host.chunks;
    for (let d = 1; d <= ch.tideMaxBand; d++) this.bandTiles[d] = ch.tideBandTiles(d);
    this.flats = new TideFlats(host.scene, {
      cols: host.cols, rows: host.rows, tr: host.tr, chunkTiles: host.chunkTiles,
      bandAt: (c, r) => ch.tideBandAt(c, r), kindAt: (c, r) => ch.tideKindAt(c, r),
      isSea: (c, r) => host.terrainAt(c, r) === 'water',
      mud: host.mud,
    });
  }

  /** 지금 드러난 띠 수 */
  get exposure(): number { return this.e; }

  /** 물때 고리(2초) — 드러날 띠 수 · 들물인가 */
  setTide(exposure: number, rising: boolean): void {
    this.rising = rising;
    this.applyExposure(exposure);
  }

  /** 매 프레임 그림(보이는 청크만) */
  draw(view: Phaser.Geom.Rectangle): void { this.flats.update(view, this.e); }

  /** 매 프레임 — 장화로 얕은 물에 설 수 있나(`canWade`)에 따라 띠 몸을 켜고 끄고 들물 안전을 본다 */
  update(delta: number, canWade: boolean): void {
    this.h.chunks.setTideExposure(this.e, canWade);
    this.updateSafety(delta, canWade);
  }

  destroy(): void {
    this.flats.destroy();
    this.arrow?.destroy();
    this.arrow = undefined;
  }

  /** 발밑 칸(발 쪽으로 반 칸 내린 자리) */
  private footTile(b: { x: number; y: number }): { c: number; r: number } {
    return { c: Math.floor(b.x / this.h.tr), r: Math.floor((b.y + this.h.footOffset * 0.5) / this.h.tr) };
  }

  private applyExposure(e: number): void {
    const ch = this.h.chunks;
    const ee = Math.max(0, Math.min(ch.tideMaxBand - 1, e));
    const prev = this.e;
    if (ee === prev) return;
    const lo = Math.min(prev, ee) + 1, hi = Math.max(prev, ee);
    for (let d = lo; d <= hi; d++) {
      const exposed = d <= ee;
      for (const { c, r } of this.bandTiles[d] ?? []) {
        if (!this.h.terrain[r]) continue;
        this.h.terrain[r]![c] = exposed ? 'tidal' : 'water';
        this.h.blocked[r]![c] = !exposed;
      }
    }
    this.e = ee;
    ch.setTideExposure(ee, ch.tideExposureCanWade);
    this.h.onExposureChanged();
    // 들물로 한 칸이 잠겼다 — 그 둘레에 서 있으면 경고 + 뭍 쪽 화살표
    if (ee < prev) this.warnRising(true);
  }

  /**
   * 발밑에서 뭍 쪽으로 가는 단위 방향: 네 방향 이웃 중 띠 번호가 가장 작은 칸(뭍 = 0)으로.
   * 대각선은 쓰지 않는다(안벽 모서리에 걸려 꼼짝 못 했다 — 여수 실측). 띠 밖이면 null.
   */
  private shoreDir(): { x: number; y: number } | null {
    const b = this.h.body();
    if (!b) return null;
    const { tr, footOffset, chunks } = this.h;
    const { c, r } = this.footTile(b);
    const d = chunks.tideBandAt(c, r);
    if (d <= 0) return null;
    let best: { x: number; y: number; s: number } | null = null;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nd = chunks.tideBandAt(c + dx, r + dy);
      const t = this.h.terrainAt(c + dx, r + dy);
      const land = nd === 0 && t !== undefined && t !== 'water' && !this.h.blocked[r + dy]?.[c + dx];
      const score = land ? 0 : nd > 0 ? nd : 99;
      if (score >= d) continue;
      if (!best || score < best.s) best = { x: dx, y: dy, s: score };
    }
    if (!best) return null;
    // 칸 가운데 줄로 당겨 옆 칸 모서리에 걸리지 않게
    const cx = c * tr + tr / 2, cy = r * tr + tr / 2 - footOffset * 0.5;
    const ox = best.x === 0 ? Math.max(-1, Math.min(1, (cx - b.x) / 12)) * 0.6 : best.x;
    const oy = best.y === 0 ? Math.max(-1, Math.min(1, (cy - b.y) / 12)) * 0.6 : best.y;
    const len = Math.hypot(ox, oy) || 1;
    return { x: ox / len, y: oy / len };
  }

  /** 밀려나다 막혔을 때: 가장 가까운 뭍 칸(드러난 띠 밖 · 걷는 칸)으로 옮긴다 */
  private rescue(): void {
    const b = this.h.body();
    if (!b) return;
    const { tr, footOffset, chunks } = this.h;
    const { c: c0, r: r0 } = this.footTile(b);
    for (let rad = 1; rad <= 14; rad++) {
      for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== rad) continue;
        const c = c0 + dx, r = r0 + dy;
        if (chunks.tideBandAt(c, r) > this.e || !this.h.isWalkable(c, r) || this.h.terrainAt(c, r) === 'water') continue;
        const x = c * tr + tr / 2, y = r * tr + tr / 2 - footOffset * 0.5;
        b.setPosition(x, y);
        b.body.reset(x, y);
        return;
      }
    }
  }

  /** 들물 경고: 혼잣말 한마디 + 발밑에서 뭍 쪽을 가리키는 화살표(4초). 드러난 띠 · 얕은 물에 있을 때만 */
  private warnRising(force = false): void {
    const b = this.h.body();
    if (!b || !this.rising) return;
    const { c, r } = this.footTile(b);
    const d = this.h.chunks.tideBandAt(c, r);
    if (d <= 0 || d < this.e) return;   // 아직 마른 쪽
    const now = this.h.scene.time.now;
    if (!force && now - this.warnAt < 20_000) return;
    this.warnAt = now;
    this.h.floatingHint('물이 들어온다');
    this.arrowUntil = now + 4000;
  }

  private updateSafety(delta: number, canWade: boolean): void {
    const b = this.h.body();
    if (!b) return;
    const { c, r } = this.footTile(b);
    const d = this.h.chunks.tideBandAt(c, r);
    const now = this.h.scene.time.now;
    if (d > 0) {
      const drowned = d > this.e + 1 || (d === this.e + 1 && !canWade);
      if (drowned) {
        const dir = this.shoreDir();
        // 3초 동안 한 칸도 못 나오면(막힌 자리) 가장 가까운 뭍으로
        const key = c * 100003 + r;
        if (key !== this.stuckKey) { this.stuckKey = key; this.stuckMs = 0; }
        else if ((this.stuckMs += delta) > 3000) { this.stuckMs = 0; this.rescue(); }
        if (dir) {
          // 띠 칸 충돌 몸 속에 서 있다 — 몸을 잠깐 무시하고 물을 헤치며 뭍 쪽으로 걸어 나온다
          this.h.setWadeColliderActive(false);
          this.h.knock(dir.x * 110, dir.y * 110, now + Math.max(120, delta * 2.5));   // 느린 프레임에서도 다음 이동 처리까지 이어지게
          if (now - this.pushLogAt > 8000) { this.pushLogAt = now; this.h.pushLog('[물때] 물이 차올라 뭍 쪽으로 밀려났다.'); }
          this.arrowUntil = Math.max(this.arrowUntil, now + 1500);
        }
      } else if (this.rising && d >= this.e) {
        this.warnRising();
      }
    }
    this.drawArrow(b, now);
  }

  /** 화살표 — 발밑에서 뭍 쪽(황동 계단 세모 셋) */
  private drawArrow(b: { x: number; y: number }, now: number): void {
    const dir = now < this.arrowUntil ? this.shoreDir() : null;
    if (!dir) { this.arrow?.clear(); return; }
    if (!this.arrow) this.arrow = this.h.scene.add.graphics();
    const g = this.arrow;
    g.clear();
    g.setDepth(this.h.playerDepth() + 0.02);
    const fx = b.x, fy = b.y + this.h.footOffset;
    const bob = Math.sin(now / 160) * 3;
    for (let k = 0; k < 3; k++) {
      const dist = 26 + k * 14 + bob;
      const ax = fx + dir.x * dist, ay = fy + dir.y * dist;
      const px = -dir.y, py = dir.x;
      const tip = { x: ax + dir.x * 6, y: ay + dir.y * 6 };
      const l = { x: ax - dir.x * 3 + px * 6, y: ay - dir.y * 3 + py * 6 };
      const rr = { x: ax - dir.x * 3 - px * 6, y: ay - dir.y * 3 - py * 6 };
      g.fillStyle(0x2a1d0c, 0.9).fillTriangle(tip.x + 1, tip.y + 1, l.x + 1, l.y + 1, rr.x + 1, rr.y + 1);
      g.fillStyle(0xe8c26a, 0.95 - k * 0.2).fillTriangle(tip.x, tip.y, l.x, l.y, rr.x, rr.y);
    }
  }
}
