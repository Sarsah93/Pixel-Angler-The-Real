/**
 * @file UmbrellaCanopy.ts
 * @description 359(5) 우산 갓 칠하기 — 칸 그림에 「명암 단계」로 남은 갓을 우산 색으로 칠한다(텍스처를 만들 때 한 번).
 *
 * 갓 모양은 `umbrella.mjs`가 방향마다 20° 카메라로 쏘아 칸 그림에 넣는다 — 색 대신 알파 값이 단계를 말한다(`UMB_A_*`).
 *  - OVER(밑에 사람 그림이 있음): RGB = 밑 그림(옷 색 바꾸기를 이미 거친 색) — 투명 비닐은 그 위에 비닐 색을 섞는다.
 *  - EMPTY(밑이 빔): 색 우산은 그대로 칠하고, 투명 비닐은 반투명 픽셀로 둔다(땅이 비친다).
 *  - TIP: 살 끝(빗방울이 떨어지는 자리) — 테 색으로 칠하고 자리를 돌려준다(`paintUmbrella` 반환값).
 * 갓 그림이 시트 칸마다 따로라 걷기 · 달리기로 몸이 오르내리면 갓도 같이 움직인다(우산은 손에 쥔 한 몸).
 * 359(3) · (4)의 「따로 그린 갓 한 장을 대 꼭대기에 얹기」는 이것으로 바뀌었다.
 */
import { UMBRELLA_COLORS, type CharConfig } from '@tra/core';
import { ramp } from './render.mjs';
import { UMB_A_EMPTY, UMB_A_OVER, UMB_A_ROD_HAND_BACK, UMB_A_ROD_HAND_FRONT, UMB_A_ROD_TIP, UMB_A_TIP_EMPTY, UMB_A_TIP_OVER } from './umbrella.mjs';

/** 우산을 든 차림인가 · 그 우산 색 · 투명 비닐인가 */
export function umbrellaOf(cfg: CharConfig): { color: number; clear: boolean } | null {
  const o = cfg.outfit;
  if (o.held !== 'umbrella') return null;
  const color = o.umbColor ?? o.packColor;
  return { color, clear: color === UMBRELLA_COLORS[0] };
}

/** 단계(0 테 · 1 그늘 · 2 기본 · 3 밝음 · 4 안쪽 · 5 · 6 · 7 살) → [색, 투명 비닐 불투명도] */
function tonesOf(color: number): [number, number][] {
  const [cO, cS, cB, cL] = ramp(color) as [number, number, number, number];
  return [[cO, 230], [cS, 110], [cB, 110], [cL, 110], [cO, 150], [cB, 230], [cS, 230], [cO, 230]];
}

/** 칸마다 살 끝 자리(칸 안 좌표) — 키 = 칸 번호(행 × 열 수 + 열) */
export type UmbrellaTips = Map<number, [number, number][]>;

/**
 * 시트(칸 cw × ch 격자)의 갓 단계 픽셀을 우산 색으로 칠한다 — 제자리(data를 고친다). 살 끝 자리를 돌려준다.
 * 투명 비닐은 밑 그림이 있으면 섞어 불투명으로, 밑이 비면 반투명으로 둔다.
 */
export function paintUmbrella(data: Uint8ClampedArray, w: number, h: number, cw: number, ch: number, color: number, clear: boolean): UmbrellaTips {
  const tones = tonesOf(color), tips: UmbrellaTips = new Map();
  const cols = Math.floor(w / cw);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4, a = data[o + 3]!;
    let t: number, over: boolean;
    if (a >= UMB_A_OVER && a <= UMB_A_OVER + 7) { t = a - UMB_A_OVER; over = true; }
    else if (a >= UMB_A_EMPTY && a <= UMB_A_EMPTY + 7) { t = a - UMB_A_EMPTY; over = false; }
    else if (a === UMB_A_TIP_OVER || a === UMB_A_TIP_EMPTY) {
      t = 0; over = a === UMB_A_TIP_OVER;
      const k = Math.floor(y / ch) * cols + Math.floor(x / cw);
      const list = tips.get(k) ?? [];
      list.push([x % cw, y % ch]); tips.set(k, list);
    } else continue;
    const [c, ca] = tones[t]!;
    const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
    if (!clear) { data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = 255; continue; }
    if (over) {
      const k = ca / 255;
      data[o] = r * k + data[o]! * (1 - k); data[o + 1] = g * k + data[o + 1]! * (1 - k); data[o + 2] = b * k + data[o + 2]! * (1 - k); data[o + 3] = 255;
    } else { data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = ca; }
  }
  return tips;
}

/**
 * 361 세워 든 낚싯대의 대 끝 자리(찌를 매다는 칸)를 읽고 그 칸을 불투명으로 되돌린다 — 제자리.
 * 굽기(`umbrella.mjs`)가 대 끝 칸 알파를 `UMB_A_ROD_TIP`로 남겨 둔다. 키 = 칸 번호(행 × 열 수 + 열) · 값 = 칸 안 좌표 · 종류.
 * 362 — 낚시 자세 칸은 대 끝 대신 쥔 손 자리를 남긴다(`UMB_A_ROD_HAND_FRONT` 몸 앞 · `UMB_A_ROD_HAND_BACK` 몸 뒤).
 * 종류: 0 세워 든 대의 끝 · 1 쥔 손(몸 앞) · 2 쥔 손(몸 뒤)
 */
export function takeRodTips(data: Uint8ClampedArray, w: number, h: number, cw: number, ch: number): Map<number, [number, number, number]> {
  const tips = new Map<number, [number, number, number]>(), cols = Math.floor(w / cw);
  for (let i = 3; i < data.length; i += 4) {
    const a = data[i];
    const k = a === UMB_A_ROD_TIP ? 0 : a === UMB_A_ROD_HAND_FRONT ? 1 : a === UMB_A_ROD_HAND_BACK ? 2 : -1;
    if (k < 0) continue;
    data[i] = 255;
    const p = (i - 3) / 4, x = p % w, y = (p - x) / w;
    tips.set(Math.floor(y / ch) * cols + Math.floor(x / cw), [x % cw, y % ch, k]);
  }
  void h;
  return tips;
}
