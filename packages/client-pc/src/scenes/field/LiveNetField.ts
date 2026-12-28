/**
 * @file LiveNetField.ts
 * @description 410 물에 담가 둔 살림망(망태기 · 뜸 달린 것) — 물가에 줄을 묶고 망을 담근다. [F]로 속을 본다(`ui/LiveWellPanel`).
 *
 * 한 사람이 하나만 담근다. 다른 지역으로 떠나려면 먼저 거둔다(사용자 결정 — 한 자리에서 낚시하는 동안의 통).
 * 안벽 · 바위에 묶은 망태기는 줄 길이가 그대로라 물이 빠지면 위가 드러난다 — 창의 「줄 내리기」로 다시 맞춘다.
 * 뜸 달린 살림망과 부잔교에 묶은 것은 물과 함께 오르내린다(410(5) core `hungDepthShare`).
 */

import Phaser from 'phaser';
import { InventoryStore, type InvItem } from '../../store/InventoryStore.js';
import { LiveWellStore } from '../../store/LiveWellStore.js';
import { addItemOrMail } from '../../store/MailDeliver.js';
import { LIVE_NET_KIND, liveNetTemplate } from '../../data/ShopCatalog.js';
import { drawNetTop, drawTie, feetWater, splashRings, type FeetWaterHost } from './HungNet.js';
import { playSfx } from '../../audio/SfxBank.js';

export interface LiveNetHost extends FeetWaterHost {
  scene: Phaser.Scene;
  regionId: string; dataRegion: string; mapKey: string;
  /** 물에 뜬 발판이 지금 내려간 만큼(px) */
  deckDy: (x: number, y: number) => number;
  waveM: () => number;
  /** 못 담그는 곳이면 까닭 */
  banned: () => string | null;
  floatingHint: (msg: string) => void;
  open: () => void;
}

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

  /** 가방의 살림망을 물에 담근다 */
  place(item: InvItem): boolean {
    const no = (m: string): boolean => { playSfx('deny'); this.host.floatingHint(m); return false; };
    const why = this.host.banned(); if (why) return no(why);
    if (LiveWellStore.net) return no('이미 담가 둔 살림망이 있다');
    const kind = LIVE_NET_KIND[item.id]; if (!kind) return false;
    const at = feetWater(this.host); if (!at) return no('물가에 바짝 서야 한다');
    if (!InventoryStore.removeQty(item.id, 1)) return false;
    LiveWellStore.hang(kind, this.host.tieAt(), { mapId: this.host.mapKey, regionId: this.host.regionId, dataRegion: this.host.dataRegion, anchorX: at.ax, anchorY: at.ay, x: at.x, y: at.y, depthM: at.depthM });
    playSfx('plop', { gain: 0.7, pitch: 0.8 });
    splashRings(this.host.scene, at.x, at.y);
    this.update(0);
    return true;
  }

  /** 빈 살림망을 가방으로 거둔다 */
  pickUp(): void {
    const kind = LiveWellStore.net?.state.kind === 'float' ? 'float' : 'net';
    if (!LiveWellStore.unhang()) return;
    addItemOrMail(liveNetTemplate(kind), 1, { from: '살림망', title: '거둔 살림망을 집으로 보냈다', body: '가방이 가득해 거둔 살림망을 집 우편함으로 보냈다. 집 앞 우편함에서 받아 간다.' });
    playSfx('forage_get', { gain: 0.6 });
    this.update(0);
  }

  update(ms: number): void {
    const n = this.mine, sig = n ? `${n.x},${n.y},${n.anchorX},${n.anchorY},${this.host.deckDy(n.anchorX, n.anchorY)}` : '';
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

  private redraw(): void {
    this.rope?.destroy(); this.ring?.destroy(); this.rope = this.ring = undefined;
    const n = this.mine; if (!n) return;
    const sc = this.host.scene, dy = this.host.deckDy(n.anchorX, n.anchorY), raft = n.state.tie === 'raft';
    this.rope = sc.add.graphics().setDepth(raft ? 19.46 : 6.75);   // 부잔교 갑판(19.45) 위
    drawTie(this.rope, n.state.tie ?? 'quay', n.anchorX, n.anchorY + dy, n.x, n.y);
    this.ring = sc.add.graphics({ x: Math.round(n.x), y: Math.round(n.y) }).setDepth(6.8);
    drawNetTop(this.ring, n.state.kind === 'float');
  }

  destroy(): void { this.rope?.destroy(); this.ring?.destroy(); LiveWellStore.netNear = false; }
}
