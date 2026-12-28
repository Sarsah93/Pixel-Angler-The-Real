/**
 * @file HungNet.ts
 * @description 410(5) 줄로 묶어 발치 물에 담근 것(살림망 · 산 것을 맡긴 통발)의 자리 찾기와 필드 그림(1px).
 *
 * 묶는 데는 넷 — 안벽은 계선주 · 갯바위는 큰 돌 · 부잔교는 갑판 고리 · 모래와 갯벌은 말뚝. 규칙은 core `hungDepthShare` · `LiveTie`.
 */

import Phaser from 'phaser';
import type { LiveTie, RegionTerrain } from '@tra/core';

/** 자리를 찾는 데 드는 것 */
export interface FeetWaterHost {
  tr: number;
  terrainAt: (c: number, r: number) => RegionTerrain | undefined;
  depthAtWaterTile: (c: number, r: number) => number;
  player: () => { x: number; y: number };
  /** 서 있는 자리에서 줄을 묶을 데 */
  tieAt: () => LiveTie;
  /** 매어 둔 배가 있는 물인가 */
  boatAt?: (x: number, y: number) => boolean;
}

/** 담근 것이 잠기려면 이만큼은 깊어야 한다(m) */
const MIN_DEPTH_M = 0.6;

/** 발치에서 가장 가까운 물 칸(깊이가 되고 배가 없는 곳)과 줄을 묶을 물가 끝(ax, ay) */
export function feetWater(h: FeetWaterHost, taken: (c: number, r: number) => boolean = () => false): { c: number; r: number; x: number; y: number; depthM: number; ax: number; ay: number } | null {
  const { tr } = h, tie = h.tieAt(), p = h.player(), pc = Math.floor(p.x / tr), pr = Math.floor(p.y / tr);
  let best: ReturnType<typeof feetWater> = null, bd = tr * 2.4;
  for (let r = pr - 2; r <= pr + 2; r++) for (let c = pc - 2; c <= pc + 2; c++) {
    if (h.terrainAt(c, r) !== 'water' || taken(c, r)) continue;
    const x = c * tr + tr / 2, y = r * tr + tr / 2, d = Math.hypot(x - p.x, y - p.y), depthM = h.depthAtWaterTile(c, r);
    if (d >= bd || depthM < MIN_DEPTH_M || h.boatAt?.(x, y)) continue;
    bd = d;
    // 발치에서 물 쪽으로 — 뭍이 끝나는 데(길 한가운데에 말뚝이 서지 않게). 갑판 그림은 칸보다 좁아 더 안쪽에 묶는다
    const fy = p.y + 6, len = Math.hypot(x - p.x, y - fy) || 1; let edge = 0;
    while (edge < len) { const k = h.terrainAt(Math.floor((p.x + (x - p.x) * edge / len) / tr), Math.floor((fy + (y - fy) * edge / len) / tr)); if (!k || k === 'water') break; edge++; }
    const in01 = Math.max(0, edge - (tie === 'raft' ? 22 : 5)) / len, ax = p.x + (x - p.x) * in01, ay = fy + (y - fy) * in01;
    best = { c, r, x, y, depthM, ax: Math.round(ax), ay: Math.round(ay) };
  }
  return best;
}

/** 물보라 고리 둘 */
export function splashRings(scene: Phaser.Scene, x: number, y: number): void {
  for (const [r0, d] of [[3, 0], [2, 120]] as const) {
    const rip = scene.add.circle(x, y, r0, 0x000000, 0).setStrokeStyle(1, 0xdff0ff, 0.9).setDepth(6.9);
    scene.tweens.add({ targets: rip, scale: 4, alpha: 0, delay: d, duration: 700, onComplete: () => rip.destroy() });
  }
}

type G = Phaser.GameObjects.Graphics;
const ROPE = 0xd8b448;

/** 줄과 묶은 데 — (ax, ay)가 매듭 */
export function drawTie(g: G, tie: LiveTie, ax: number, ay: number, bx: number, by: number): void {
  const len = Math.hypot(bx - ax, by - ay), k = Math.max(2, Math.ceil(len)), x = Math.round(ax), y = Math.round(ay);
  const px = (c: number, dx: number, dy: number, w = 1, h = 1): void => { g.fillStyle(c, 1).fillRect(x + dx, y + dy, w, h); };
  if (tie === 'quay') {          // 계선주 — 무쇠 말뚝 · 넓은 머리
    px(0x15181b, -4, -8, 8, 3); px(0x15181b, -3, -5, 6, 7); px(0x15181b, -4, 1, 8, 2);
    px(0x5a646c, -3, -7, 6, 1); px(0x3c454c, -2, -5, 4, 6); px(0x6e7a82, -2, -5, 1, 6);
  } else if (tie === 'rock') {   // 큰 돌
    px(0x20221f, -5, -4, 10, 6); px(0x20221f, -4, -6, 7, 9); px(0x6c716a, -4, -3, 8, 4); px(0x858b82, -3, -5, 5, 3); px(0x545a53, 0, -1, 4, 2);
  } else if (tie === 'raft') {   // 갑판 고리
    px(0x15181b, -4, -3, 8, 4); px(0x8b979c, -3, -2, 6, 1); px(0x5a646c, -1, -3, 2, 3);
  } else {                       // 말뚝
    px(0x2a1a10, -2, -8, 4, 10); px(0x7a5a38, -1, -7, 2, 9);
  }
  px(ROPE, -3, -2, 6, 1); px(0xa8842c, -3, -1, 6, 1);
  g.fillStyle(ROPE, 0.95);
  for (let i = 0; i <= k; i++) { const u = i / k; g.fillRect(Math.round(ax + (bx - ax) * u), Math.round(ay - 1 + (by - ay + 1) * u + Math.sin(u * Math.PI) * Math.min(5, len * 0.08)), 1, 1); }
}

/** 물낯에 뜬 살림망 윗테 — 테 안으로 그물과 물속 그늘이 비친다. (0, 0)이 테 가운데 */
export function drawNetTop(r: G, float: boolean): void {
  const RX = 7, RY = 4, [ring, mesh, dark] = float ? [0x2a4fae, 0x2fae97, 0x174a52] : [0x23282c, 0x4b6f70, 0x1d3a42];
  for (let y = -RY; y <= RY + (float ? 5 : 7); y++) for (let x = -RX; x <= RX; x++) {
    const e = (x / RX) ** 2 + (y / RY) ** 2;
    if (e <= 1 && e > 0.62) r.fillStyle(ring, 1).fillRect(x, y, 1, 1);
    else if (e <= 0.62) r.fillStyle((x + y) & 1 ? mesh : dark, 0.9).fillRect(x, y, 1, 1);
    else if (y > 0 && Math.abs(x) <= RX - Math.max(0, y - RY) * 0.4 && (x / RX) ** 2 + ((y - 7) / RY) ** 2 <= 1.1) r.fillStyle(dark, 0.42 - y * 0.02).fillRect(x, y, 1, 1);   // 물속으로 비치는 망
  }
  if (!float) { r.fillStyle(0x8b979c, 1).fillRect(-3, -RY, 5, 1); return; }
  for (let q = 0; q < 10; q++) {   // 노란 뜸
    const a = q / 10 * Math.PI * 2, x = Math.round(Math.cos(a) * RX), y = Math.round(Math.sin(a) * RY);
    r.fillStyle(0x7a5a10, 1).fillRect(x - 1, y, 3, 2).fillStyle(0xf2c21a, 1).fillRect(x - 1, y - 1, 3, 2).fillStyle(0xffe680, 1).fillRect(x - 1, y - 1, 1, 1);
  }
}

/** 발치 물속에 세워 매단 통발 — 물낯 아래로 비치는 그물 통. (0, 0)이 윗테 가운데 */
export function drawHungTrap(g: G): void {
  const RX = 6, RY = 3, H = 11;
  for (let y = -RY; y <= H + RY; y++) for (let x = -RX; x <= RX; x++) {
    const top = (x / RX) ** 2 + (y / RY) ** 2, low = (x / RX) ** 2 + ((y - H) / RY) ** 2, side = y >= 0 && y <= H;
    if (top > 1 && low > 1 && !side) continue;
    const rim = (top <= 1 && top > 0.6) || Math.abs(x) === RX || (low <= 1 && low > 0.6 && y > H);
    g.fillStyle(rim ? 0xa8c0b0 : (x + y) & 1 ? 0x5c9480 : 0x1d3a42, (rim ? 0.75 : 0.5) * (1 - Math.max(0, y) / (H * 1.8))).fillRect(x, y, 1, 1);
  }
}
