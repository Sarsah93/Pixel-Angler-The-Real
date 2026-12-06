/**
 * @file UmbrellaCanopy.ts
 * @description 359(3) 우산 갓 — 따로 그린 갓 그림을 사람 시트의 대 꼭대기에 얹는다.
 *
 * 사용자 결정(359(3)): 갓은 복셀이 아니라 따로 그린 그림(옆에서 본 반원 돔 · 지름 44칸 = 사람 폭의 2배 · 판 명암은 빛 방향대로).
 *  - 갓 모양은 `data/UmbrellaCanopyArt.ts`(명암 단계 지도 — `tools/bake_umbrella_canopy.mjs`)가 정본이다. 색은 우산 색의 단계(`ramp`)로 칠한다.
 *  - 살이 45°마다라 갓은 8방향 어디서 봐도 같은 그림이다 — 방향마다 달라지는 것은 대 · 손잡이 자리뿐이고, 그것은 복셀 인형이 그린다.
 *  - 시트마다 칸을 훑어 대 꼭대기(칸의 맨 위 불투명 줄 — 우산 칸의 위 16줄 안)를 찾아 그 자리에 갓을 얹는다(걷기 · 달리기로 손이 오르내리면 갓도 따라간다).
 * 투명 비닐 우산(색 `UMBRELLA_COLORS[0]`)은 판을 반투명으로 칠한다(살 · 테는 거의 불투명).
 */
import { UMBRELLA_COLORS, type CharConfig } from '@tra/core';
import { ramp } from './render.mjs';
import { CANOPY_H, CANOPY_OX, CANOPY_OY, CANOPY_ROWS, CANOPY_W } from '../data/UmbrellaCanopyArt.js';

/** 대 꼭대기(복셀 인형의 대 끝 — model.mjs 꼭지 z 70.5 + 반지름)에서 갓 가장자리 가운데(z 61)까지 화면 줄 수(20° 내려다봄) */
const TIP_TO_RIM = Math.round((70.9 - 61) * Math.cos((20 * Math.PI) / 180));
/** 대 꼭대기로 볼 줄의 아래 한계 — 머리 꼭대기는 이보다 아래(우산 칸 64 × 80의 위로 늘린 16줄 + 여유) */
const TIP_MAX_ROW = 22;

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

/** 한 칸 안에서 대 꼭대기(x, y)를 찾는다 — 없으면(우산을 들지 않은 자세) null */
function tipOf(data: Uint8ClampedArray, w: number, x0: number, y0: number, cw: number): [number, number] | null {
  for (let y = 0; y < TIP_MAX_ROW; y++) {
    let sx = 0, n = 0;
    for (let x = 0; x < cw; x++) if (data[((y0 + y) * w + x0 + x) * 4 + 3]! > 0) { sx += x; n++; }
    if (n) return n <= 4 ? [sx / n, y] : null;   // 맨 위 줄이 넓으면 대가 아니다(머리 · 모자)
  }
  return null;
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
 * 갓 가장자리 가운데 = 대 꼭대기에서 `TIP_TO_RIM`줄 아래.
 */
export function addUmbrellaCanopies(data: Uint8ClampedArray, w: number, h: number, cw: number, ch: number, color: number, clear: boolean): void {
  const art = canopyRGBA(color, clear);
  for (let cy0 = 0; cy0 + ch <= h; cy0 += ch) for (let cx0 = 0; cx0 + cw <= w; cx0 += cw) {
    const tip = tipOf(data, w, cx0, cy0, cw);
    if (!tip) continue;
    blendInto(data, w, cx0, cy0, cw, ch, art, Math.round(tip[0] + 0.5 - CANOPY_OX), tip[1] + TIP_TO_RIM - CANOPY_OY);
  }
}
