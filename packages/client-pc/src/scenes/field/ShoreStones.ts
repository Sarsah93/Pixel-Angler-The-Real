/**
 * @file ShoreStones.ts
 * @description 409(13) 바닷가 돌 — 모래 · 갯바위 · 맨땅이 바다와 만나는 물가에 드문드문 놓인 주먹 두 개만 한 돌. [F]로 주워 통발 추로 묶는다.
 *
 * 자리는 지도마다 늘 같고(칸 해시), 주운 자리는 다음 날 다시 놓인다(파도가 밀어 올린다). 저장하지 않는다 — 다시 켜도 그날 것은 그대로 있다.
 */

import Phaser from 'phaser';
import type { RegionTerrain } from '@tra/core';
import { InventoryStore } from '../../store/InventoryStore.js';
import { trapSinkerTemplate } from '../../data/ShopCatalog.js';
import { playSfx } from '../../audio/SfxBank.js';
import { Pix } from '../../ui/ForageBoardArt.js';

export interface ShoreStonesHost {
  scene: Phaser.Scene;
  tr: number;
  cols: number;
  rows: number;
  mapKey: string;
  terrainAt: (c: number, r: number) => RegionTerrain | undefined;
  player: () => { x: number; y: number };
  floatingHint: (msg: string) => void;
}

/** 돌이 놓이는 바닥 */
const GROUND: ReadonlySet<string> = new Set<RegionTerrain>(['sand', 'rock', 'dirt', 'tidal', 'grass']);
/** 물가 칸 가운데 돌이 놓이는 몫 · 한 지도의 가장 많은 수 */
const SHARE = 0.05, MAX = 260;
const DAY_MS = 86_400_000, KST_MS = 9 * 3_600_000;
/** 주운 자리 → 주운 날(KST) */
const picked = new Map<string, number>();
const today = (): number => Math.floor((Date.now() + KST_MS) / DAY_MS);

function hash01(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return (h >>> 0) / 0x100000000;
}

/** 돌 그림(9 × 7 + 그림자 · 1px · 두 모양) */
function stoneTexture(scene: Phaser.Scene, v: 0 | 1): string {
  const key = `shore_stone_${v}`;
  if (scene.textures.exists(key)) return key;
  const W = 11, H = 9, p = new Pix(W, H), base = v ? 0xa19c90 : 0x969b9d, lit = v ? 0xd6d0c0 : 0xd0d5d5, dark = v ? 0x6a665c : 0x5e6466;
  for (let x = 2; x < W; x++) for (let y = 5; y < H; y++) if (((x - 6) / 5) ** 2 + ((y - 6) / 2.6) ** 2 <= 1) p.put(x, y, 0x0c0e10, 0.45);   // 그림자
  for (let y = 0; y < 7; y++) for (let x = 0; x < 9; x++) {
    const dx = (x - 4) / 4.4, dy = (y - 3.2 - (v ? x * 0.08 : 0)) / 3, r = dx * dx + dy * dy;
    if (r > 1) continue;
    p.put(x, y, r > 0.72 ? 0x2c2a28 : y <= 2 && x <= 4 ? lit : y >= 4 || x >= 6 ? dark : base);
  }
  const tex = scene.textures.createCanvas(key, W, H);
  if (!tex) return key;
  const ctx = tex.getContext(), img = ctx.createImageData(W, H);
  img.data.set(p.d); ctx.putImageData(img, 0, 0); tex.refresh();
  tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
  return key;
}

interface Stone { key: string; x: number; y: number; img: Phaser.GameObjects.Image }

export class ShoreStones {
  private readonly stones: Stone[] = [];
  private near: Stone | null = null;

  constructor(private readonly host: ShoreStonesHost) {
    const { cols, rows, tr, mapKey, terrainAt, scene } = host, spots: { c: number; r: number; h: number }[] = [];
    for (let r = 1; r < rows - 1; r++) for (let c = 1; c < cols - 1; c++) {
      if (!GROUND.has(terrainAt(c, r) ?? '')) continue;
      if (terrainAt(c, r - 1) !== 'water' && terrainAt(c, r + 1) !== 'water' && terrainAt(c - 1, r) !== 'water' && terrainAt(c + 1, r) !== 'water') continue;
      const h = hash01(`${mapKey}#stone#${c},${r}`);
      if (h < SHARE) spots.push({ c, r, h });
    }
    spots.sort((a, b) => a.h - b.h);
    for (const { c, r, h } of spots.slice(0, MAX)) {
      const u = h / SHARE, x = Math.round(c * tr + tr * (0.3 + 0.4 * u)), y = Math.round(r * tr + tr * (0.35 + 0.3 * ((u * 7) % 1)));
      this.stones.push({ key: `${mapKey}|${c},${r}`, x, y, img: scene.add.image(x, y, stoneTexture(scene, u < 0.5 ? 0 : 1)).setDepth(5.6) });
    }
    this.refresh();
  }

  private refresh(): void { const d = today(); for (const s of this.stones) s.img.setVisible(picked.get(s.key) !== d); }

  update(): void {
    const p = this.host.player();
    let best: Stone | null = null, bd = this.host.tr * 0.8;
    for (const s of this.stones) { const d = Math.hypot(s.x - p.x, s.y - p.y - 6); if (d < bd && s.img.visible) { bd = d; best = s; } }
    this.near = best;
  }

  /** 손 닿는 돌이 있나 — 씬의 [F] 선택지 */
  get hasNear(): boolean { return this.near !== null; }

  pick(): void {
    const s = this.near;
    if (!s) return;
    if (!InventoryStore.addItem(trapSinkerTemplate('stone'), 1)) { playSfx('deny'); this.host.floatingHint('가방이 가득 찼습니다'); return; }
    picked.set(s.key, today());
    playSfx('forage_get', { gain: 0.6, pitch: 0.8 });
    this.near = null;
    this.refresh();
  }

  /** 하네스 — 놓인 자리 */
  spots(): { x: number; y: number }[] { return this.stones.filter((s) => s.img.visible).map(({ x, y }) => ({ x, y })); }

  destroy(): void { for (const s of this.stones) s.img.destroy(); this.stones.length = 0; }
}
