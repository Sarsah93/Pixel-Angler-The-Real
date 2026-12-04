/**
 * @file TetrapodHazard.ts
 * @description PIXEL_GRID 5(2026-12-04) — 테트라포드 틈 위험(사용자 결정: 블록 위는 걷고 틈은 위험 · 부상과 떨어뜨림 둘 다 · 갯바위 신발이 미끄러짐을 줄인다).
 *
 * 틈인지 아닌지는 클라이언트가 그림(구운 블록의 불투명 칸)으로 판정하고, 여기서는 그다음 — 미끄러지는가 · 얼마나 다치는가 · 떨어뜨리는가 — 만 정한다.
 * 수치는 `TUNING.tetrapod`(F8 슬라이더).
 */
import { TUNING } from '../config/tuning.js';

export interface TetrapodSlipInput {
  /** 비가 오거나 파고가 `wetWaveM` 이상 */
  wet: boolean;
  /** 갯바위 신발(고무 · 펠트 · 스파이크 밑창)을 신었다 */
  gripShoes: boolean;
  /** 0 ~ 1 난수 둘 — 미끄러짐 · 떨어뜨림 */
  roll: number;
  roll2: number;
}

export interface TetrapodSlipResult {
  slip: boolean;
  /** 잃는 체력(미끄러지지 않으면 0) */
  hpLoss: number;
  /** 손에 든 소모품 하나를 떨어뜨린다 */
  dropHeld: boolean;
  /** 이번 판의 미끄러짐 확률(표시 · 시험용) */
  chance: number;
}

/** 젖은 날인가 — 비(소나기 포함) 또는 파고 */
export function isTetrapodWet(raining: boolean, waveM: number | undefined): boolean {
  return raining || (waveM !== undefined && waveM >= TUNING.tetrapod.wetWaveM);
}

/** 틈을 디딘 한 번 — 미끄러지는가 */
export function rollTetrapodSlip(i: TetrapodSlipInput): TetrapodSlipResult {
  const t = TUNING.tetrapod;
  const chance = Math.max(0, Math.min(1, t.slipChance * (i.wet ? t.wetMult : 1) * (i.gripShoes ? t.gripMult : 1)));
  const slip = i.roll < chance;
  return { slip, hpLoss: slip ? t.hpLoss : 0, dropHeld: slip && i.roll2 < t.dropChance, chance };
}
