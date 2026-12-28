/**
 * @file LiveTankField.ts
 * @description 412 마당의 보관 수조 — 1px 수조 그림(불 켜짐 · 꺼짐) 앞 유리 안에서 넣은 고기가 헤엄치고 물방울이 오른다.
 * 전기가 끊기면 불과 물방울이 꺼진다. 손님에게도 같은 그림이다(집주인이 보낸 고기 — 보기만).
 */

import Phaser from 'phaser';
import type { MapObject, MpHomeTankFish } from '@tra/core';
import { fitFishTexture, resolveFishTexture } from '../../data/FishTextures.js';
import { PixBuf, bakeTexture, rng } from './FarmCellArt.js';

export interface LiveTankFieldHost {
  scene: Phaser.Scene;
  tr: number;
  /** 그 수조에 보이는 고기 · 전기가 들어오는가 */
  fishOf: (id: string) => readonly MpHomeTankFish[];
  lit: () => boolean;
  /** 칸막이를 뺐나 */
  openOf: (id: string) => boolean;
  depthAt: (y: number) => number;
}

/** 그림 치수(px) — 발자국 위로 TOP만큼 솟는다. 사람 키 56px = 1.7m이니 1m는 33px */
const TOP = 16, GLASS = { y0: 21, y1: 44 }, PAD = 1, PX_PER_CM = 0.33;
const BUBBLES = 4;

/** 업소용 수조 — 위에서 비스듬히 본 물낯 + 앞 유리 + 받침. dark = 전기가 끊겼다 · open = 칸막이를 뺐다 */
function drawTank(w: number, h: number, dark: boolean, open: boolean): PixBuf {
  const b = new PixBuf(w + PAD * 2, h + PAD * 2), R = rng(412), dim = (c: number): number => (dark ? ((c >> 1) & 0x7f7f7f) - ((c >> 3) & 0x1f1f1f) : c);
  const set = (x: number, y: number, c: number): void => b.set(x + PAD, y + PAD, dim(c));
  const rect = (x: number, y: number, ww: number, hh: number, c: number): void => b.rect(x + PAD, y + PAD, ww, hh, dim(c));
  const mid = Math.floor(w / 2), steel = 0xb4bec4, steelLt = 0xdfe6ea, steelDk = 0x7d888e, { y0, y1 } = GLASS;
  // 조명
  rect(8, 2, 1, 4, steelDk); rect(w - 9, 2, 1, 4, steelDk);
  rect(5, 0, w - 10, 1, 0x59646a); rect(6, 1, w - 12, 1, dark ? 0x77848a : 0xfaffff);
  // 물낯(위에서)
  rect(0, 5, w, 15, steel); rect(0, 5, w, 1, steelLt);
  for (let y = 7; y < 18; y++) for (let x = 2; x < w - 2; x++) set(x, y, R() < 0.05 ? 0xe2f6fa : (y + ((x * 3) >> 4)) % 5 === 0 ? 0x8fd0de : 0x6fbccf);
  // 앞 유리 안의 물
  for (let y = y0; y < y1; y++) for (let x = 2; x < w - 2; x++) { const k = (y - y0) / (y1 - y0), n = R(); set(x, y, y > y1 - 4 ? (n < 0.3 ? 0xa9c4c6 : 0xbdd6d6) : n < 0.02 ? 0x9fdcec : k < 0.3 ? 0x4fa6c4 : k < 0.68 ? 0x4096b6 : 0x3687a8); }
  // 틀
  rect(0, y0 - 3, w, 3, steel); rect(0, y0 - 3, w, 1, steelLt); rect(0, y1, w, 2, steel); rect(0, y1, w, 1, steelLt);
  for (const x of [0, w - 2]) { rect(x, y0, 1, y1 - y0, steelLt); rect(x + 1, y0, 1, y1 - y0, steelDk); }
  if (!open) for (let y = 7; y < y1; y++) if (y < y0 - 3 || y >= y0) { set(mid, y, steelDk); if (y % 3) set(mid - 1, y, 0xd6e4e8); }   // 칸막이
  // 공기돌
  for (const x of [mid >> 1, mid + (mid >> 1)]) rect(x - 1, y1 - 2, 4, 1, 0x6d7b80);
  // 받침 — 냉각기 통풍구 · 전원 불
  rect(1, y1 + 2, w - 2, h - y1 - 2, 0x5a656b); rect(1, h - 2, w - 2, 2, 0x3f484d);
  for (let k = 0; k < 3; k++) rect(w - 20, y1 + 4 + k * 2, 15, 1, 0x2e363a);
  rect(4, y1 + 5, 2, 2, dark ? 0xc0483a : 0x6ee08a);
  b.outline(0.6);
  return b;
}
/** 유리에 비친 빛 */
function drawShine(w: number, hh: number): PixBuf {
  const b = new PixBuf(w, hh);
  for (const x0 of [2, 6, Math.floor(w / 2) + 3]) for (let y = 0; y < hh - 5; y++) b.set(x0 + ((hh - y) >> 1), y, 0xffffff, x0 === 6 ? 40 : 64);
  return b;
}

interface Swimmer { img: Phaser.GameObjects.Image; x0: number; x1: number; y: number; v: number; ph: number; dead: boolean }
interface Tank {
  o: MapObject; base: Phaser.GameObjects.Image; shine: Phaser.GameObjects.Image; bubbles: Phaser.GameObjects.Rectangle[];
  fish: Swimmer[]; sig: string; lit: boolean; open: boolean; left: number; top: number; depth: number;
}

export class LiveTankField {
  private tanks: Tank[] = [];
  private slowMs = 0;
  private t = 0;

  constructor(private readonly host: LiveTankFieldHost) {}

  /** 수조 하나를 세운다 — 지우는 일은 설치물 그림과 함께(`renderHomeObjects`) */
  build(o: MapObject): Phaser.GameObjects.GameObject[] {
    const { scene, tr } = this.host, w = (o.fw ?? 3) * tr, h = (o.fh ?? 2) * tr + TOP, left = o.tx * tr, bottom = (o.ty + (o.fh ?? 2)) * tr, top = bottom - h, depth = this.host.depthAt(bottom), lit = this.host.lit(), open = this.host.openOf(o.instanceId);
    const base = scene.add.image(left - PAD, top - PAD, this.texture(w, h, lit, open)).setOrigin(0, 0).setDepth(depth);
    const shine = scene.add.image(left + 2, top + GLASS.y0, bakeTexture(scene, `live_tank_shine_${w}`, () => drawShine(w - 4, GLASS.y1 - GLASS.y0))).setOrigin(0, 0).setDepth(depth + 0.0003);
    const bubbles = Array.from({ length: BUBBLES * 2 }, () => scene.add.rectangle(0, 0, 1, 1, 0xe8fbff, 0.85).setOrigin(0, 0).setDepth(depth + 0.0002));
    const T: Tank = { o, base, shine, bubbles, fish: [], sig: '', lit, open, left, top, depth };
    this.tanks.push(T);
    this.sync(T); this.step(T, 0);
    return [base, shine, ...bubbles];
  }
  clear(): void { for (const T of this.tanks) for (const f of T.fish) f.img.destroy(); this.tanks = []; }

  private texture(w: number, h: number, lit: boolean, open: boolean): string { return bakeTexture(this.host.scene, `live_tank_${w}x${h}${lit ? '' : '_dark'}${open ? '_open' : ''}`, () => drawTank(w, h, !lit, open)); }

  /** 든 고기 · 전기 · 칸막이가 바뀌었으면 맞춘다 */
  private sync(T: Tank): void {
    const lit = this.host.lit(), open = this.host.openOf(T.o.instanceId), list = this.host.fishOf(T.o.instanceId), w = (T.o.fw ?? 3) * this.host.tr;
    if (lit !== T.lit || open !== T.open) { T.lit = lit; T.open = open; T.base.setTexture(this.texture(w, T.base.height - PAD * 2, lit, open)); }
    const sig = `${lit}|${open}|${list.map((f) => `${f.speciesId}${f.lengthCm}${f.side}${f.dead ?? ''}`).join('|')}`;
    if (sig === T.sig) return;
    T.sig = sig;
    for (const f of T.fish) f.img.destroy();
    T.fish = [];
    const { scene } = this.host;
    list.forEach((f, i) => {
      const key = resolveFishTexture(f.speciesId, f.lengthCm, f.sex) ?? `forage_${f.speciesId}`;
      if (!scene.textures.exists(key)) return;
      const fit = fitFishTexture(scene.textures, key, Phaser.Math.Clamp(Math.round(f.lengthCm * PX_PER_CM), 5, open ? 30 : 20), 11), mid = w / 2, x0 = f.side && !open ? mid + 1 : 2, x1 = f.side || open ? w - 2 : mid - 1;
      const img = scene.add.image(0, 0, fit.key).setDisplaySize(fit.w, fit.h).setDepth(T.depth + 0.0001).setTint(lit ? 0xffffff : 0x6f7a80);
      const room = Math.max(1, GLASS.y1 - GLASS.y0 - 4 - fit.h), lane = GLASS.y0 + 1 + ((i * 5) % room), span = Math.max(0, x1 - x0 - fit.w);
      T.fish.push({ img, x0: x0 + fit.w / 2, x1: x1 - fit.w / 2, y: f.dead ? GLASS.y0 + 1 + fit.h / 2 : lane + fit.h / 2, v: f.dead || span < 2 ? 0 : (i % 2 ? -1 : 1) * (2 + (i % 3) * 1.2), ph: i * 1.7, dead: !!f.dead });
      const s = T.fish.at(-1)!; img.setX(T.left + s.x0 + ((i * 17) % Math.max(1, span))).setFlipY(!!f.dead);
    });
  }
  private step(T: Tank, dt: number): void {
    for (const f of T.fish) {
      let x = f.img.x - T.left + f.v * dt;
      if (x < f.x0) { x = f.x0; f.v = Math.abs(f.v); } else if (x > f.x1) { x = f.x1; f.v = -Math.abs(f.v); }
      f.img.setPosition(T.left + x, T.top + Math.round(f.y + Math.sin(this.t * 0.9 + f.ph) * (f.dead ? 0.4 : 1)));
      if (f.v) f.img.setFlipX(f.v > 0);   // 그림은 머리가 왼쪽
    }
    const w = (T.o.fw ?? 3) * this.host.tr;
    T.bubbles.forEach((b, i) => {
      b.setVisible(T.lit);
      const k = (this.t * 0.45 + i * 0.37) % 1, x = i % 2 ? w * 0.75 : w * 0.25;
      b.setPosition(Math.round(T.left + x + Math.sin(this.t * 3 + i * 2) * 1.2), Math.round(T.top + GLASS.y1 - 3 - k * (GLASS.y1 - GLASS.y0 - 4)));
    });
  }

  update(ms: number): void {
    if (!this.tanks.length) return;
    this.t += ms / 1000;
    const slow = (this.slowMs -= ms) <= 0; if (slow) this.slowMs = 500;
    for (const T of this.tanks) { if (slow) this.sync(T); this.step(T, Math.min(0.1, ms / 1000)); }
  }
}
