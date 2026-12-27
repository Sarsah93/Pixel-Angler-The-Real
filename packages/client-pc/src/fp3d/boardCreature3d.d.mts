/** 409 D 해루질 놀이판 복셀 생물(boardCreature3d.mjs)의 타입 선언 */
import type { VoxCreature } from './voxCreatures.d.mts';
export interface BoardCreatureMotion {
  /** 판에서 보이는 긴 변(px) */ longPx: number;
  /** 판에서 움직인 px(가로 · 세로) — 세상에서도 그만큼 걷는다 */ dxPx?: number; dyPx?: number;
  /** 몸 방향(라디안 · 0 = 우리를 본다 · π/2 = 오른쪽) */ face?: number;
  walk?: number; startle?: number; held?: boolean;
  /** 조개 — 열린 정도(0 ~ 1) */ open?: number;
  /** 성게 — 위협 쪽(몸 기준 라디안) */ threat?: number;
}
export interface BoardCreatureApi {
  canvas: HTMLCanvasElement;
  readonly size: number;
  creature: VoxCreature;
  /** 그림을 새로 찍었으면 true(12fps) */
  step(dt: number, m: BoardCreatureMotion): boolean;
  extent(): { w: number; h: number };
  cStart(dir: number): void;
  dispose(): void;
}
export function createBoardCreature(env: {
  THREE: unknown;
  artOf: (key: string) => { w: number; h: number; d: Uint8ClampedArray } | null;
  spec: { id: string; isFish?: boolean; sizeCm?: number; sex?: 'M' | 'F'; berried?: boolean; artKey?: string };
  view: 'top' | 'side' | 'section';
  upright?: boolean;
}): BoardCreatureApi | null;
