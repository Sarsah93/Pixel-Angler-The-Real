/**
 * @file HomeYardDecor.ts
 * @description 387차 — 홈타운 마당의 차선 도로 · 들풀(사용자 「버스 정류장 우측 편에 연결되서 밖으로 나간다는 느낌을 줄 수 있도록 차선 도로 …
 *   흙 길을 제외한 들판 부분들에(집과 병원 주변) 나무와 야생 풀 같은 것들을 좀 더 배치」).
 *
 * - 도로: 정류장 남쪽 길가에서 시작해 동쪽 지도 끝(과 그 너머 여백)까지 가는 두 차로 아스팔트 — 바닥 그림에 칠한다(걷기는 그대로).
 *   둥근 서쪽 끝(버스가 돌아 나가는 자리) · 흰 가장자리 선 · 노란 가운데 점선.
 * - 들풀: 풀밭 칸에 푸아송 디스크로 꽃 무더기 · 덤불을 흩는다(길 · 건물 · 물 · 오브젝트 · 도로 둘레 비킴). 걸을 수 있다(충돌 없음).
 *   씨앗이 고정이라 늘 같은 자리다.
 */
import Phaser from 'phaser';
import { poissonDisk } from '@tra/core';
import { prerenderPick, propSwayTextures } from './PropArt.js';
import { townGroundColor } from './TownArt.js';
import { Y_SORT } from './YSort.js';

/** 도로 띠(월드 px) — 위 · 아래 끝 · 서쪽 둥근 끝의 중심 x(동쪽은 끝없이 — 여백까지) */
export const HOME_ROAD = { y0: 566, y1: 626, x0: 856 } as const;

/** 그 점이 도로면 그 점의 색(아스팔트 · 차선), 아니면 null */
export function homeRoadColor(x: number, y: number): number | null {
  const { y0, y1, x0 } = HOME_ROAD;
  if (y < y0 || y >= y1) return null;
  const r = (y1 - y0) / 2, cy = y0 + r;
  if (x < x0) {
    if ((x - x0) ** 2 + (y + 0.5 - cy) ** 2 > r * r) return null;
    return townGroundColor('a', x, y);                       // 둥근 끝(버스 돌아 나가는 자리) — 선 없음
  }
  const lineX = x >= x0 + 14;
  if (lineX && (y === y0 + 3 || y === y1 - 4)) return 0xe8ebee;                         // 흰 가장자리 선
  if (lineX && (y === cy - 1 || y === cy) && ((x - x0) % 24) < 14) return 0xf0c03a;    // 노란 가운데 점선
  if (y === y0 || y === y1 - 1) return 0x40434c;                                         // 연석 그늘
  return townGroundColor('a', x, y);
}

/** 도로 둘레 여유를 둔 막힌 칸인가(들풀 · 나무가 도로에 서지 않게) */
export function nearHomeRoad(x: number, y: number, pad: number): boolean {
  const { y0, y1, x0 } = HOME_ROAD;
  return y >= y0 - pad && y < y1 + pad && x >= x0 - (y1 - y0) / 2 - pad;
}

export interface HomeDecorHost {
  scene: Phaser.Scene;
  tr: number;
  cols: number;
  rows: number;
  /** 그 칸이 들풀을 놓을 풀밭인가(길 · 건물 · 물 · 오브젝트 둘레는 아님) */
  grassFree: (c: number, r: number) => boolean;
}

/** 들풀 그림 종류(가중치 — 꽃 무더기가 많고 덤불은 드물게) */
const DECOR: [string, number][] = [['flowers', 5], ['shrub', 2]];

/** 마당 풀밭에 들풀을 흩는다 — 만든 그림과 흔들림 칸을 돌려준다 */
export function placeHomeYardDecor(h: HomeDecorHost): { imgs: Phaser.GameObjects.Image[]; sway: { img: Phaser.GameObjects.Image; frames: string[]; phase: number; cur: number }[] } {
  const imgs: Phaser.GameObjects.Image[] = [];
  const sway: { img: Phaser.GameObjects.Image; frames: string[]; phase: number; cur: number }[] = [];
  const total = DECOR.reduce((s, d) => s + d[1], 0);
  const pts = poissonDisk({
    x0: 0, y0: 0, x1: h.cols, y1: h.rows, rMin: 1.7, rMax: 1.7, radius: () => 1.7,
    valid: (x, y) => h.grassFree(Math.floor(x), Math.floor(y)) && !nearHomeRoad(x * h.tr, y * h.tr, 10),
    seed: 0x3870, k: 20,
  });
  for (let i = 0; i < pts.length; i += 2) {
    const x = Math.round(pts[i]! * h.tr), y = Math.round(pts[i + 1]! * h.tr);
    const hv = (((x * 73856093) ^ (y * 19349663)) >>> 0) % 1000 / 1000;
    if (hv < 0.3) continue;                                   // 셋에 하나는 비운다 — 들판이 숨 쉬게
    let w = hv * total, id = DECOR[0]![0];
    for (const [k, n] of DECOR) { if (w < n) { id = k; break; } w -= n; }
    const pick = prerenderPick(h.scene, id, (hv * 7.31) % 1);
    if (!pick) continue;
    const img = h.scene.add.image(x, y, pick.tex).setOrigin(pick.art.ax / pick.art.w, pick.art.ay / pick.art.h)
      .setDepth(20 + y * Y_SORT.k);
    imgs.push(img);
    const frames = propSwayTextures(h.scene, id, pick.tex);
    if (frames) sway.push({ img, frames, phase: hv, cur: 2 });
  }
  return { imgs, sway };
}
