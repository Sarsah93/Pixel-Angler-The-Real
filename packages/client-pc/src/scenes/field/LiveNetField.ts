/**
 * @file LiveNetField.ts
 * @description 410 물에 담가 둔 망태기 살림망 — 물가에 줄을 묶고 망을 담근다. [F]로 속을 본다(`ui/LiveWellPanel`).
 *
 * 한 사람이 하나만 담근다. 다른 지역으로 떠나려면 먼저 거둔다(사용자 결정 — 한 자리에서 낚시하는 동안의 통).
 * 물이 빠지면 줄 길이가 그대로라 망이 얕게 뜬다 — 창의 「줄 내리기」로 다시 맞춘다.
 */

import Phaser from 'phaser';
import type { RegionTerrain } from '@tra/core';
import { InventoryStore, type InvItem } from '../../store/InventoryStore.js';
import { LiveWellStore } from '../../store/LiveWellStore.js';
import { addItemOrMail } from '../../store/MailDeliver.js';
import { liveNetTemplate } from '../../data/ShopCatalog.js';
import { playSfx } from '../../audio/SfxBank.js';

export interface LiveNetHost {
  scene: Phaser.Scene;
  tr: number;
  regionId: string; dataRegion: string; mapKey: string;
  terrainAt: (c: number, r: number) => RegionTerrain | undefined;
  depthAtWaterTile: (c: number, r: number) => number;
  player: () => { x: number; y: number };
  waveM: () => number;
  /** 못 담그는 곳이면 까닭 */
  banned: () => string | null;
  floatingHint: (msg: string) => void;
  open: () => void;
}

/** 망이 잠기려면 이만큼은 깊어야 한다(m) */
const MIN_DEPTH_M = 0.6;

export class LiveNetField {
  private rope?: Phaser.GameObjects.Graphics;
  private ring?: Phaser.GameObjects.Graphics;
  private drawn = '';
  private t = 0;
  private near = false;

  constructor(private readonly host: LiveNetHost) {}

  private get mine() { const n = LiveWellStore.net; return n && n.mapId === this.host.mapKey ? n : null; }
  get hasNear(): boolean { return this.near; }
  /** 지금 그 자리 수심(m) */
  depthNow(): number { const n = this.mine; return n ? this.host.depthAtWaterTile(Math.floor(n.x / this.host.tr), Math.floor(n.y / this.host.tr)) : 0; }

  /** 발치에서 가장 가까운 물 칸(깊이가 되는 곳) */
  private spot(): { x: number; y: number; depthM: number } | null {
    const { tr } = this.host, p = this.host.player(), pc = Math.floor(p.x / tr), pr = Math.floor(p.y / tr);
    let best: { x: number; y: number; depthM: number } | null = null, bd = tr * 2.4;
    for (let r = pr - 2; r <= pr + 2; r++) for (let c = pc - 2; c <= pc + 2; c++) {
      if (this.host.terrainAt(c, r) !== 'water') continue;
      const x = c * tr + tr / 2, y = r * tr + tr / 2, d = Math.hypot(x - p.x, y - p.y), depthM = this.host.depthAtWaterTile(c, r);
      if (d < bd && depthM >= MIN_DEPTH_M) { bd = d; best = { x, y, depthM }; }
    }
    return best;
  }

  /** 가방의 망태기를 물에 담근다 */
  place(item: InvItem): boolean {
    const no = (m: string): boolean => { playSfx('deny'); this.host.floatingHint(m); return false; };
    const why = this.host.banned(); if (why) return no(why);
    if (LiveWellStore.net) return no('이미 담가 둔 살림망이 있다');
    const at = this.spot(); if (!at) return no('물가에 바짝 서야 한다');
    if (!InventoryStore.removeQty(item.id, 1)) return false;
    const p = this.host.player();
    LiveWellStore.hang({ mapId: this.host.mapKey, regionId: this.host.regionId, dataRegion: this.host.dataRegion, anchorX: p.x, anchorY: p.y + 6, x: at.x, y: at.y, depthM: at.depthM });
    playSfx('plop', { gain: 0.7, pitch: 0.8 });
    for (const [r0, d] of [[3, 0], [2, 120]] as const) {
      const rip = this.host.scene.add.circle(at.x, at.y, r0, 0x000000, 0).setStrokeStyle(1, 0xdff0ff, 0.9).setDepth(6.9);
      this.host.scene.tweens.add({ targets: rip, scale: 4, alpha: 0, delay: d, duration: 700, onComplete: () => rip.destroy() });
    }
    this.update(0);
    return true;
  }

  /** 빈 망태기를 가방으로 거둔다 */
  pickUp(): void {
    if (!LiveWellStore.unhang()) return;
    addItemOrMail(liveNetTemplate(), 1, { from: '살림망', title: '거둔 살림망을 집으로 보냈다', body: '가방이 가득해 거둔 살림망을 집 우편함으로 보냈다. 집 앞 우편함에서 받아 간다.' });
    playSfx('forage_get', { gain: 0.6 });
    this.update(0);
  }

  update(ms: number): void {
    const n = this.mine, sig = n ? `${n.x},${n.y},${n.anchorX},${n.anchorY}` : '';
    if (sig !== this.drawn) { this.drawn = sig; this.redraw(); }
    this.near = false;
    if (!n) { LiveWellStore.netNear = false; return; }
    this.t += ms / 1000;
    const amp = Math.max(1, Math.min(3, Math.round(this.host.waveM() * 1.5)));
    this.ring?.setY(n.y + Math.round(Math.sin(this.t * 2) * amp));
    const p = this.host.player();
    this.near = Math.min(Math.hypot(n.x - p.x, n.y - p.y), Math.hypot(n.anchorX - p.x, n.anchorY - p.y)) < this.host.tr * 1.8;
    LiveWellStore.netNear = Math.hypot(n.anchorX - p.x, n.anchorY - p.y) < this.host.tr * 6;   // 낚시하는 자리에서 몇 걸음
  }
  interact(): void { this.host.open(); }

  /** 줄 · 물낯에 뜬 윗테(1px — 테 안으로 그물과 물속 그늘이 비친다) */
  private redraw(): void {
    this.rope?.destroy(); this.ring?.destroy(); this.rope = this.ring = undefined;
    const n = this.mine; if (!n) return;
    const sc = this.host.scene, g = this.rope = sc.add.graphics().setDepth(6.75), len = Math.hypot(n.x - n.anchorX, n.y - n.anchorY), k = Math.max(2, Math.ceil(len));
    g.fillStyle(0xd8b448, 0.95);
    for (let i = 0; i <= k; i++) { const u = i / k; g.fillRect(Math.round(n.anchorX + (n.x - n.anchorX) * u), Math.round(n.anchorY + (n.y - n.anchorY) * u + Math.sin(u * Math.PI) * Math.min(5, len * 0.08)), 1, 1); }
    const kx = Math.round(n.anchorX), ky = Math.round(n.anchorY);
    g.fillStyle(0x2a1a10, 1).fillRect(kx - 2, ky - 4, 4, 6).fillStyle(0x7a5a38, 1).fillRect(kx - 1, ky - 3, 2, 5).fillStyle(0xd8b448, 1).fillRect(kx - 2, ky - 1, 4, 1);
    const r = this.ring = sc.add.graphics({ x: Math.round(n.x), y: Math.round(n.y) }).setDepth(6.8);
    const RX = 7, RY = 4;
    for (let y = -RY; y <= RY + 7; y++) for (let x = -RX; x <= RX; x++) {
      const e = (x / RX) ** 2 + (y / RY) ** 2;
      if (e <= 1 && e > 0.62) r.fillStyle(0x23282c, 1).fillRect(x, y, 1, 1);
      else if (e <= 0.62) r.fillStyle((x + y) & 1 ? 0x4b6f70 : 0x1d3a42, 0.9).fillRect(x, y, 1, 1);
      else if (y > 0 && Math.abs(x) <= RX - Math.max(0, y - RY) * 0.4 && (x / RX) ** 2 + ((y - 7) / RY) ** 2 <= 1.1) r.fillStyle(0x1d3a42, 0.42 - y * 0.02).fillRect(x, y, 1, 1);   // 물속으로 비치는 망
    }
    r.fillStyle(0x8b979c, 1).fillRect(-3, -RY, 5, 1);
  }

  destroy(): void { this.rope?.destroy(); this.ring?.destroy(); LiveWellStore.netNear = false; }
}
