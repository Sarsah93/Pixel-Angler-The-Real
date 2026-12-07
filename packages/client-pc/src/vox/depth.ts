/**
 * @file depth.ts
 * @description 370(2) — 복셀 시트 깊이 지도의 약속(반려동물 · 사람 공통)
 *
 * 칸마다 그 점이 카메라 쪽으로 얼마나 앞에 있나(px · 클수록 앞 · 20° 내려다봄).
 * 값 = 모형 깊이(모형 원점 기준 `vy·cos20 + z·sin20`) + 원점 줄(칸 안 y) × cot20 —
 * 칸 윗줄을 땅 y 0에 둔 셈이라 **월드 깊이 = 값 + 칸 윗줄 월드 y × `DEPTH_COT`**.
 * 땅 위 높이 z인 점(화면 y = S)의 월드 깊이 = S × cot20 + z / sin20 — 목줄 같은 선도 같은 자로 잰다.
 * 저장은 Int16 × `DEPTH_Q` · 빈 칸 = `DEPTH_EMPTY`.
 */
export const DEPTH_Q = 8;
export const DEPTH_EMPTY = -32768;
const PITCH = (20 * Math.PI) / 180;
export const DEPTH_CP = Math.cos(PITCH);
export const DEPTH_SP = Math.sin(PITCH);
export const DEPTH_COT = DEPTH_CP / DEPTH_SP;
