/**
 * @file DineCrowd.ts
 * @description 370차 식당 손님 북적임 — 빈 의자에 마을 사람이 앉아 먹는다(사용자 결정 「추천대로」).
 *
 * - 자리 차는 몫(0 ~ 0.95)을 실제 시각 · 요일 · 날씨 · 축제로 정한다 — 저녁 고깃집 · 새벽 국밥집 · 밤 포차가 붐빈다.
 * - 손님은 「도착 확률」로 온다: 분당 도착 = 차는 몫 × 자리 수 ÷ 머무는 분(정상 상태에서 평균 손님 수 = 차는 몫 × 자리).
 *   들어설 때는 이항 분포로 미리 채운다(`dineInitialGuests`).
 * 순수 TS — 렌더 없음.
 */

import { DINE_STYLES, dineIsOpen } from '../db-schema/DineStyles.js';
import type { DineCrowdEnv, DineStyle } from '../types/Dine.js';

/** 시각별 기본 손님 몫(밥때 봉우리) — 갈래마다 봉우리가 다르다 */
const PEAKS: Record<DineStyle, [number, number, number][]> = {
  //            [가운데 시, 폭(시), 높이]
  sashimi: [[12.5, 1.5, 0.45], [19.5, 2.2, 0.75]],
  bbq: [[19.5, 2.0, 0.85], [22.5, 1.2, 0.45]],
  shellgrill: [[20.5, 2.2, 0.8], [0.5, 1.2, 0.4]],
  gukbap: [[7.5, 1.6, 0.6], [12.3, 1.2, 0.7], [1.5, 1.5, 0.5], [18.5, 1.5, 0.35]],
  baekban: [[7.8, 1.0, 0.35], [12.3, 1.1, 0.85], [18.5, 1.3, 0.55]],
  pocha: [[22.0, 2.0, 0.75], [1.0, 1.5, 0.5]],
  chinese: [[12.3, 1.1, 0.85], [18.5, 1.4, 0.55]],
  snack: [[12.5, 1.2, 0.55], [16.0, 1.5, 0.5], [19.0, 1.2, 0.35]],
};

/** 시각 차(자정 넘김) */
function hourGap(a: number, b: number): number {
  const d = Math.abs(a - b) % 24;
  return Math.min(d, 24 - d);
}

/** 자리가 차는 몫(0 ~ 0.95) — 문 닫은 시각이면 0 */
export function dineOccupancy(style: DineStyle, env: DineCrowdEnv): number {
  if (!dineIsOpen(style, env.hour, env.minute)) return 0;
  const t = env.hour + env.minute / 60;
  let base = 0.08;
  for (const [c, w, h] of PEAKS[style]) base = Math.max(base, h * Math.exp(-0.5 * (hourGap(t, c) / w) ** 2));
  // 금 · 토 저녁은 술 · 고기 자리가 붐빈다 · 주말 점심은 횟집 · 중식
  const weekend = env.weekday === 5 || env.weekday === 6;
  const evening = t >= 17 || t < 3;
  if (weekend && evening && (style === 'bbq' || style === 'pocha' || style === 'shellgrill' || style === 'sashimi')) base *= 1.3;
  if ((env.weekday === 0 || env.weekday === 6) && !evening && (style === 'sashimi' || style === 'chinese')) base *= 1.2;
  // 비 오면 국물 · 포차는 붐비고 나머지는 줄어든다
  if (env.rain) base *= style === 'gukbap' || style === 'pocha' ? 1.25 : 0.82;
  if (env.festival) base *= 1.3;
  return Math.max(0, Math.min(0.95, base));
}

/** 분당 손님 도착 수(평균) — 정상 상태 평균 손님 = 차는 몫 × 자리 */
export function dineArrivalPerMin(style: DineStyle, seats: number, env: DineCrowdEnv): number {
  return (dineOccupancy(style, env) * seats) / Math.max(5, DINE_STYLES[style].stayMin);
}

/** 들어설 때 이미 앉은 손님 수 — 자리마다 차는 몫으로 굴린다(이항) */
export function dineInitialGuests(style: DineStyle, seats: number, env: DineCrowdEnv, rnd: () => number = Math.random): number {
  const p = dineOccupancy(style, env);
  let n = 0;
  for (let i = 0; i < seats; i++) if (rnd() < p) n++;
  return n;
}

/** 손님 한 명이 머무는 분(평균 둘레 ±40% 고르게) */
export function dineStayMinutes(style: DineStyle, rnd: () => number = Math.random): number {
  return DINE_STYLES[style].stayMin * (0.6 + rnd() * 0.8);
}
