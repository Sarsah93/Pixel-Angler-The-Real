/**
 * @file Fp3dPaused.ts
 * @description 373 — 3D 1인칭으로 옮기는 동안 잠시 빼 둔 낚시 기능(사용자 결정 「3D 먼저 작업한 후에 넣자」).
 * 옛 2D 1인칭에만 있던 것들이다. 3D로 하나씩 들일 때마다 false로 바꾼다.
 */
export const FP3D_PAUSED = {
  /** 구멍치기(테트라포드 · 사석 틈 발밑 낚시) — 필드에서 들어가지 않는다 */
  hole: true,
  /** 거치대에 걸어 두기 · 다시 잡기 — 375(2) 기다림 창과 함께 들였다 */
  park: false,
  /** 밑밥 던지기(C) */
  chum: true,
  /** 봉돌 · 채비 밑걸림 */
  snag: true,
} as const;
