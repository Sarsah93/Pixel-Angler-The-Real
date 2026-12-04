/**
 * @file WindowLights.ts
 * @description PIXEL_GRID 6(3)(2026-12-04) — 밤 창 불. 사용자 답 「창마다 켜짐 · 꺼짐」.
 *
 * 저녁이 되면 창이 하나씩 켜지고, 밤이 깊을수록 하나씩 꺼진다. 새벽에는 일찍 일어난 집 몇이 다시 켠다.
 * 창마다 문턱값(건물 씨앗 · 창 번호 해시)이 있어서 「켜진 몫」보다 문턱이 낮은 창만 켜진다 —
 * 그래서 시간이 흘러도 깜빡이지 않고 한 창씩 차례로 바뀐다.
 */

/** 시각(KST 시 · 소수 — 18.5 = 18시 30분)마다 켜진 창의 몫(0 ~ 1) */
export function windowLitFraction(hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  const pts: [number, number][] = [
    [0, 0.3], [1, 0.22], [3, 0.08], [4.5, 0.06], [5.5, 0.16], [6.5, 0.1], [7.5, 0],
    [16.5, 0], [17.5, 0.35], [18.5, 0.72], [21, 0.66], [22.5, 0.5], [24, 0.3],
  ];
  for (let i = 1; i < pts.length; i++) {
    const [h0, v0] = pts[i - 1]!, [h1, v1] = pts[i]!;
    if (h <= h1) return v0 + (v1 - v0) * ((h - h0) / (h1 - h0));
  }
  return 0;
}

/** 이 창의 문턱(0 ~ 1) — 같은 건물 · 같은 창은 언제나 같은 값 */
export function windowThreshold(seed: number, index: number): number {
  let h = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(index + 1, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** 그 시각에 이 창이 켜져 있는가 */
export function windowIsLit(seed: number, index: number, hour: number): boolean {
  return windowThreshold(seed, index) < windowLitFraction(hour);
}
