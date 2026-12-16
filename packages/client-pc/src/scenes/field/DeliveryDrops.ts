/**
 * @file DeliveryDrops.ts
 * @description 388차 — 운반 일감 · 이야기 운반을 필드의 실제 행동으로(사용자 「메인 퀘스트의 일부인 '특정 지역으로 이동해서
 *   퀘스트 아이템인 얼음 상자를 DROP'하는 걸로 서브 퀘스트를 구축」).
 *
 *  - 자리 표시: 내려놓을 자리마다 얼음 하역 표시(M1-02와 같은 테 두 겹 + 자리 이름) — 그 지역에 있을 때만.
 *  - 가까이(48px) 서면 [F] 「얼음 상자 내려놓기」 → 가방에서 하나 빼고 `StoryStore.dropAt`.
 *  - 들고 다닌 시간: 필드에서 창이 닫혀 있을 때만 흐른다(녹는 자리만 의미가 있다). 발밑 작은 막대가 남은 얼음을 보인다.
 *  - 자리 찾기: 이야기 장소(`placeKey`)면 그 좌표, 가게 이름(`poiName`)이면 그 가게 문 앞 칸.
 *  - 길이: 지금 서 있는 칸(맡긴 사람 앞)에서 그 자리까지 걸을 길(core `GridPathfinder`) — 품삯 배율 · 녹는 시간의 근거.
 */

import Phaser from 'phaser';
import { GridPathfinder, deliveryMelt, type DeliverySpotDef } from '@tra/core';
import { StoryStore, type DropTarget } from '../../store/StoryStore.js';
import { InventoryStore } from '../../store/InventoryStore.js';
import { GameState } from '../../store/GameState.js';
import { worldLabelStyle } from '../../ui/WorldLabel.js';
import { playSfx } from '../../audio/SfxBank.js';
import { STORY_PLACES } from '../../data/StoryNpcs.js';

/** 내려놓을 수 있는 거리(px — 발 기준) */
const NEAR_PX = 48;
/** 표시 테 색(M1-02 하역 표시와 같다) */
const RING = 0x79d7e8;

export interface DeliveryDropsHost {
  region(): string;
  tr: number;
  cols: number;
  rows: number;
  passable(c: number, r: number): boolean;
  nearestWalkable(c: number, r: number): { col: number; row: number };
  /** 그 이름의 가게 문 앞 칸(타일 — 없으면 null) */
  poiDoorByName(name: string): { x: number; y: number } | null;
  /** 주인공 발 위치(px) */
  feet(): { x: number; y: number };
  /** 발바닥 y(px) — 남은 얼음 막대를 그 아래에 */
  footY(): number;
  floatingHint(msg: string): void;
  log(msg: string): void;
}

export class DeliveryDrops {
  private markers = new Map<string, Phaser.GameObjects.Container>();
  private gauge: Phaser.GameObjects.Graphics;
  private pf: GridPathfinder | null = null;
  /** 지금 내려놓을 수 있는 자리(가까이 섰을 때) */
  near: DropTarget | null = null;
  private meltWarned = false;

  constructor(private readonly scene: Phaser.Scene, private readonly host: DeliveryDropsHost) {
    this.gauge = scene.add.graphics().setDepth(64);
  }

  destroy(): void {
    for (const m of this.markers.values()) m.destroy();
    this.markers.clear();
    this.gauge.destroy();
  }

  private tileCache = new Map<string, { c: number; r: number } | null>();

  /** 자리 → 칸(이 지역 지도에서 — 한 번 찾으면 기억한다). 못 찾으면 null */
  spotTile(spot: DeliverySpotDef): { c: number; r: number } | null {
    const k = `${this.host.region()}|${spot.placeKey ?? ''}|${spot.poiName ?? ''}`;
    if (!this.tileCache.has(k)) this.tileCache.set(k, this.findTile(spot));
    return this.tileCache.get(k) ?? null;
  }

  private findTile(spot: DeliverySpotDef): { c: number; r: number } | null {
    if (spot.placeKey) {
      const pl = STORY_PLACES.find((p) => p.key === spot.placeKey && p.regionId === this.host.region());
      if (!pl) return null;
      const w = this.host.nearestWalkable(pl.tx, pl.ty);
      return { c: w.col, r: w.row };
    }
    if (spot.poiName) {
      const d = this.host.poiDoorByName(spot.poiName);
      if (!d) return null;
      const w = this.host.nearestWalkable(d.x, d.y);
      return { c: w.col, r: w.row };
    }
    return null;
  }

  /** 지금 서 있는 칸에서 그 자리까지 걸을 길(칸). 닿지 않으면 일직선 × 1.3 */
  pathTilesTo(spot: DeliverySpotDef): number | null {
    const t = this.spotTile(spot);
    if (!t) return null;
    const tr = this.host.tr, f = this.host.feet();
    const pc = Math.floor(f.x / tr), pr = Math.floor(f.y / tr);
    this.pf ??= new GridPathfinder(this.host.cols, this.host.rows, (c, r) => this.host.passable(c, r));
    const res = this.pf.find(pc, pr, t.c, t.r, { maxExpand: 120000 });
    return res ? res.length : Math.hypot(t.c - pc, t.r - pr) * 1.3;
  }

  /** 자리의 화면 좌표(px — 칸 가운데) */
  spotPos(spot: DeliverySpotDef): { x: number; y: number } | null {
    const t = this.spotTile(spot);
    if (!t) return null;
    const tr = this.host.tr;
    return { x: t.c * tr + tr / 2, y: t.r * tr + tr / 2 };
  }

  /** 이 지역의 자리들 */
  targetsHere(): DropTarget[] {
    const region = this.host.region();
    return StoryStore.dropTargets().filter((t) => t.regionId === region);
  }

  /** 매 프레임 — 표시 · 가까움 · 든 시간 · 막대 */
  update(dtSec: number, blocked: boolean): void {
    const all = StoryStore.dropTargets();
    const region = this.host.region();
    const here = all.filter((t) => t.regionId === region);
    const live = new Set(here.map((t) => t.key));
    for (const [k, m] of this.markers) if (!live.has(k)) { m.destroy(); this.markers.delete(k); }
    this.near = null;
    const f = this.host.feet();
    let bestD = Infinity;
    for (const t of here) {
      const p = this.spotPos(t.spot);
      if (!p) continue;
      if (!this.markers.has(t.key)) this.markers.set(t.key, this.makeMarker(p.x, p.y, t.spot.labelKo));
      const d = Math.hypot(p.x - f.x, p.y - f.y);
      if (d <= NEAR_PX && d < bestD && (InventoryStore.find(t.itemId)?.qty ?? 0) > 0) { bestD = d; this.near = t; }
    }
    // 들고 다닌 시간 — 창이 닫혀 있을 때만
    if (!blocked) StoryStore.addCarrySec(dtSec);
    this.drawGauge(all.find((t) => t.key.startsWith('job:')));
  }

  private makeMarker(x: number, y: number, label: string): Phaser.GameObjects.Container {
    // 칸 크기를 따른다(2배 지도에서도 칸 하나 남짓 — M1-02 표시 44 × 32는 20 · 32px 칸 기준)
    const hw = Math.round(this.host.tr * 0.7), hh = Math.round(this.host.tr * 0.5);
    const ring = this.scene.add.graphics();
    ring.lineStyle(2, RING, 0.9).strokeRect(x - hw, y - hh, hw * 2, hh * 2);
    ring.lineStyle(1, RING, 0.35).strokeRect(x - hw - 6, y - hh - 6, hw * 2 + 12, hh * 2 + 12);
    const text = this.scene.add.text(x, y - hh - 12, label, worldLabelStyle(10)).setOrigin(0.5, 1);
    return this.scene.add.container(0, 0, [ring, text]).setDepth(19 + y * 0.001);
  }

  /** 발밑 남은 얼음 막대 — 녹는 자리만(가까운 자리는 녹지 않는다) */
  private drawGauge(job: DropTarget | undefined): void {
    this.gauge.clear();
    if (!job || job.meltSec === null) { this.meltWarned = false; return; }
    const ms = job.meltSec;
    // 버티는 동안 = 가득 → 줄어듦, 지나면 녹은 만큼 물빛으로
    const left = Math.max(0, 1 - job.carriedSec / ms);
    const melt = deliveryMelt({ wageMult: 1, meltSec: ms }, job.carriedSec);
    if (melt > 0 && !this.meltWarned) { this.meltWarned = true; this.host.floatingHint('얼음이 녹기 시작했다'); }
    // 발밑에 — 머리 위는 [F] 안내 · 이름표 자리라 가려진다
    const f = this.host.feet(), y = Math.round(this.host.footY() + 6), w = 28, x = Math.round(f.x - w / 2);
    this.gauge.fillStyle(0x0d1418, 0.75).fillRect(x - 1, y - 1, w + 2, 5);
    if (left > 0) this.gauge.fillStyle(0xcfeef7, 1).fillRect(x, y, Math.max(1, Math.round(w * left)), 3);
    else this.gauge.fillStyle(0x4a86b0, 1).fillRect(x, y, Math.max(1, Math.round(w * (1 - melt))), 3);
  }

  /** [F] — 가까운 자리에 내려놓는다 */
  drop(): boolean {
    const t = this.near;
    if (!t) return false;
    if (!InventoryStore.removeQty(t.itemId, 1)) { this.host.floatingHint('맡은 상자가 없다'); return true; }
    StoryStore.dropAt(t.key);
    playSfx('item_drop');
    GameState.markDirty();
    GameState.refreshCarryWeight();
    this.scene.events.emit('inventory-changed');
    this.markers.get(t.key)?.destroy();
    this.markers.delete(t.key);
    this.near = null;
    if (t.key.startsWith('job:')) {
      this.host.floatingHint('얼음 상자를 내려놓았다');
      this.host.log(`[일감] ${t.spot.labelKo}에 얼음 상자를 내려놓았다 — 맡긴 사람에게 돌아가 품삯을 받자`);
    } else {
      const left = this.targetsHere().length;
      this.host.floatingHint(left > 0 ? '얼음 상자를 내려놓았다' : '세 집 다 갖다 놓았다');
      this.host.log(`[할 일] ${t.spot.labelKo}에 얼음 상자를 내려놓았다`);
    }
    return true;
  }

  /** 할 일 안내 — 가장 가까운 자리(없으면 null) */
  nearestTarget(): { target: DropTarget; x: number; y: number } | null {
    const f = this.host.feet();
    let best: { target: DropTarget; x: number; y: number } | null = null, bd = Infinity;
    for (const t of this.targetsHere()) {
      const p = this.spotPos(t.spot);
      if (!p) continue;
      const d = Math.hypot(p.x - f.x, p.y - f.y);
      if (d < bd) { bd = d; best = { target: t, x: p.x, y: p.y }; }
    }
    return best;
  }
}
