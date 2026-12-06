/**
 * @file UmbrellaCanopy.ts
 * @description 359(3) 우산 갓 — 따로 그린 갓 그림을 사람 시트의 대 꼭대기에 얹는다.
 *
 * 사용자 결정(359(3)): 갓은 복셀이 아니라 따로 그린 그림(옆에서 본 반원 돔 · 지름 44칸 = 사람 폭의 2배 · 판 명암은 빛 방향대로).
 *  - 갓 모양은 `data/UmbrellaCanopyArt.ts`(명암 단계 지도 — `tools/bake_umbrella_canopy.mjs`)가 정본이다. 색은 우산 색의 단계(`ramp`)로 칠한다.
 *  - 살이 45°마다라 갓은 8방향 어디서 봐도 같은 그림이다 — 방향마다 달라지는 것은 대 · 손잡이 자리뿐이고, 그것은 복셀 인형이 그린다.
 *  - 시트마다 칸을 훑어 대를 따라 내려가 머리 꼭대기를 찾고, 그 조금 위에 갓을 얹는다(걷기 · 달리기로 머리가 오르내리면 갓도 따라간다 — 359(4)).
 * 투명 비닐 우산(색 `UMBRELLA_COLORS[0]`)은 판을 반투명으로 칠한다(살 · 테는 거의 불투명).
 */
import { UMBRELLA_COLORS, type CharConfig } from '@tra/core';
import { ramp } from './render.mjs';
import { CANOPY_H, CANOPY_OX, CANOPY_OY, CANOPY_ROWS, CANOPY_W } from '../data/UmbrellaCanopyArt.js';

/** 갓 가장자리를 머리 꼭대기에서 이만큼(줄) 위에 둔다 — 359(4) 사용자 「갓이 너무 높이 있어 … 머리쪽으로 내려」 */
export const CANOPY_HEAD_GAP = 2;
/** 대 꼭대기로 볼 줄의 아래 한계 — 머리 꼭대기는 이보다 아래(우산 칸 64 × 80의 위로 늘린 16줄 + 여유) */
const TIP_MAX_ROW = 26;
/** 사람 없이 구운 우산 그림(상세보기 카드)에서 대 끝 → 갓 가장자리 줄 수 */
const HEADLESS_TIP_TO_RIM = 4;

/** 우산을 든 차림인가 · 그 우산 색 · 투명 비닐인가 */
export function umbrellaOf(cfg: CharConfig): { color: number; clear: boolean } | null {
  const o = cfg.outfit;
  if (o.held !== 'umbrella') return null;
  const color = o.umbColor ?? o.packColor;
  return { color, clear: color === UMBRELLA_COLORS[0] };
}

const cache = new Map<string, Uint8ClampedArray>();
/** 갓 그림(RGBA · CANOPY_W × CANOPY_H) — 색마다 한 번 */
export function canopyRGBA(color: number, clear: boolean): Uint8ClampedArray {
  const key = `${color}_${clear ? 1 : 0}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const [cO, cS, cB, cL] = ramp(color) as [number, number, number, number];
  const tones: Record<string, [number, number]> = {   // 글자 → [색, 불투명도]
    o: [cO, 255], u: [cO, clear ? 150 : 255],
    '1': [cS, clear ? 110 : 255], '2': [cB, clear ? 110 : 255], '3': [cL, clear ? 110 : 255],
    a: [cB, clear ? 230 : 255], b: [cS, clear ? 230 : 255], c: [cO, clear ? 230 : 255],
  };
  const out = new Uint8ClampedArray(CANOPY_W * CANOPY_H * 4);
  CANOPY_ROWS.forEach((row, y) => {
    for (let x = 0; x < CANOPY_W; x++) {
      const t = tones[row[x]!];
      if (!t) continue;
      const i = (y * CANOPY_W + x) * 4;
      out[i] = (t[0] >> 16) & 255; out[i + 1] = (t[0] >> 8) & 255; out[i + 2] = t[0] & 255; out[i + 3] = t[1];
    }
  });
  cache.set(key, out);
  return out;
}

/** 한 줄의 불투명 덩어리들 [시작, 끝] */
function runsOf(data: Uint8ClampedArray, w: number, x0: number, y: number, cw: number): [number, number][] {
  const out: [number, number][] = [];
  let s = -1;
  for (let x = 0; x <= cw; x++) {
    const on = x < cw && data[(y * w + x0 + x) * 4 + 3]! > 0;
    if (on && s < 0) s = x;
    else if (!on && s >= 0) { out.push([s, x - 1]); s = -1; }
  }
  return out;
}

/**
 * 한 칸 안에서 갓을 얹을 자리를 찾는다 — 없으면(우산을 들지 않은 자세) null.
 * 맨 위 가는 덩어리(대 꼭대기)에서 대를 따라 내려가다 대보다 넓은 것(머리카락 · 모자)이 처음 나오는 줄이 머리 꼭대기다.
 * 갓 가장자리 = 머리 꼭대기에서 `CANOPY_HEAD_GAP`줄 위 · 가로 = 그 줄의 대 자리.
 */
function anchorOf(data: Uint8ClampedArray, w: number, x0: number, y0: number, cw: number, ch: number, headless = false): [number, number] | null {
  let y = 0, runs: [number, number][] = [];
  for (; y < (headless ? ch : TIP_MAX_ROW); y++) { runs = runsOf(data, w, x0, y0 + y, cw); if (runs.length) break; }
  if (!runs.length || runs.length > 1 || runs[0]![1] - runs[0]![0] > 3) return null;   // 맨 위가 넓으면 대가 아니다
  const tipY = y;
  if (headless) return [(runs[0]![0] + runs[0]![1]) / 2, tipY + HEADLESS_TIP_TO_RIM];   // 옷 그림(사람 없음) — 대 끝에서 고정 거리
  let sx = (runs[0]![0] + runs[0]![1]) / 2;
  const xs: number[] = [sx];
  for (y = tipY + 1; y < ch; y++) {
    runs = runsOf(data, w, x0, y0 + y, cw);
    if (!runs.length) break;
    const mid = (r: [number, number]): number => (r[0] + r[1]) / 2;
    const near = runs.reduce((a, b) => (Math.abs(mid(a) - sx) <= Math.abs(mid(b) - sx) ? a : b));
    // 대 말고 다른 것이 나오면 머리 꼭대기 — 대보다 넓은 덩어리(비스듬한 대는 한 줄에 4칸까지 눕는다) 또는 대에서 떨어진 덩어리
    const other = runs.some((r) => r !== near && (r[0] > near[1] + 2 || r[1] < near[0] - 2));
    if (other || near[1] - near[0] > 4) break;
    sx = mid(near); xs.push(sx);
  }
  const rimY = y - CANOPY_HEAD_GAP;
  const ax = xs[Math.max(0, Math.min(xs.length - 1, rimY - tipY))] ?? sx;
  return [ax, rimY];
}

/** 덮어 칠하기(알파 섞기) — 칸 밖은 자른다 */
function blendInto(data: Uint8ClampedArray, w: number, cx0: number, cy0: number, cw: number, ch: number, art: Uint8ClampedArray, ax: number, ay: number): void {
  for (let y = 0; y < CANOPY_H; y++) {
    const ty = ay + y;
    if (ty < 0 || ty >= ch) continue;
    for (let x = 0; x < CANOPY_W; x++) {
      const tx = ax + x;
      if (tx < 0 || tx >= cw) continue;
      const s = (y * CANOPY_W + x) * 4, a = art[s + 3]! / 255;
      if (!a) continue;
      const d = ((cy0 + ty) * w + cx0 + tx) * 4, da = data[d + 3]! / 255, oa = a + da * (1 - a);
      for (let k = 0; k < 3; k++) data[d + k] = (art[s + k]! * a + data[d + k]! * da * (1 - a)) / oa;
      data[d + 3] = Math.round(oa * 255);
    }
  }
}

/**
 * 시트(칸 cw × ch 격자)의 칸마다 대 꼭대기에 갓을 얹는다 — 제자리(data를 고친다).
 * 갓 가장자리 가운데 = 머리 꼭대기에서 `CANOPY_HEAD_GAP`줄 위(대 자리). `headless`(옷 그림 — 사람 없음)는 대 끝에서 고정 거리.
 */
export function addUmbrellaCanopies(data: Uint8ClampedArray, w: number, h: number, cw: number, ch: number, color: number, clear: boolean, headless = false): void {
  const art = canopyRGBA(color, clear);
  for (let cy0 = 0; cy0 + ch <= h; cy0 += ch) for (let cx0 = 0; cx0 + cw <= w; cx0 += cw) {
    const at = anchorOf(data, w, cx0, cy0, cw, ch, headless);
    if (!at) continue;
    // 갓 가장자리보다 위의 대는 지운다(갓이 덮는 자리 — 기울어진 대 끝이 갓 위로 삐져나왔다). 꼭지는 갓 그림이 그린다
    for (let y = 0; y < Math.min(ch, at[1]); y++) data.fill(0, ((cy0 + y) * w + cx0) * 4, ((cy0 + y) * w + cx0 + cw) * 4);
    blendInto(data, w, cx0, cy0, cw, ch, art, Math.round(at[0] + 0.5 - CANOPY_OX), at[1] - CANOPY_OY);
  }
}
