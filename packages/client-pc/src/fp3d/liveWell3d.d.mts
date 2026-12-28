/** 410 3D 살림 창(liveWell3d.mjs — 살림 바칸 · 망태기 · 통발 속)의 타입 선언 */
import type { LiveBody, LiveTraits, LiveWellEnv, LiveWellKind, LiveWellState } from '@tra/core';

/** 창이 매 틀 받는 물 — core 상태 + 그때의 바깥 */
export type LiveWellView = Omit<LiveWellState, 'kind' | 'bodies' | 'nextUid'> & LiveWellEnv & {
  open: boolean;
  /** 기포기를 달았나(그림) */ aerator?: boolean;
  /** 물이 없는 통 */ dry?: boolean;
  /** 보관 수조 — 불이 켜졌나(전기가 끊기면 false) */ lit?: boolean;
  /** 물살 0 ~ 1 — 뜸 달린 망 · 뗏목 밑 통발이 기운다 */ flow?: number;
};
/** 물속 한 마리 — side는 보관 수조의 칸막이 왼쪽(0) · 오른쪽(1) */
export type LiveWellBody = Pick<LiveBody, 'uid' | 'id' | 'kind' | 'cm' | 'vigor' | 'skin' | 'dead'> & Partial<LiveBody> & { side?: 0 | 1 };
export interface LiveWellSpecies { id: string; isFish: boolean; art?: string; sex?: 'M' | 'F'; /** 바닥에 붙어 사는 넙적한 고기 */ flat?: boolean; /** 넙치류 배가 얼룩진 몫(0 ~ 1) */ stain?: number }
export interface LiveWell3d {
  canvas: HTMLCanvasElement;
  SP: { waterY: number; full: number };
  add(body: LiveWellBody, spec: LiveWellSpecies): unknown;
  remove(uid: string): void;
  /** 그렸으면 true(12박자 — 바뀐 것이 없으면 그리지 않는다) */
  render(dt: number, view: LiveWellView): boolean;
  pick(sx: number, sy: number): string | null;
  scare(sx: number, sy: number, rad?: number): void;
  hold(uid: string): void;
  putBack(): void;
  readonly holding: string | null;
  rotate(dx: number, dy: number): void;
  zoom(k: number): void;
  swapWater(): void;
  ink(uid: string): void;
  screenOf(uid: string): { x: number; y: number } | null;
  audit(): number;
  dispose(): void;
}
export function createLiveWell3d(o: {
  THREE: unknown; w: number; h: number; kind: LiveWellKind | 'tank';
  /** 망태기 'float' 뜸 달린 살림망 · 통발 'hang' 안벽에 붙음 · 'rock' 바위에 기댐 · 'raft' 뗏목 밑에 매달림 · 'stand' 얕아서 바닥에 섬 */ form?: 'float' | 'hang' | 'rock' | 'raft' | 'stand' | null;
  artOf: (key: string) => { w: number; h: number; d: Uint8ClampedArray } | null;
  traitsOf: (speciesId: string) => LiveTraits;
  rng?: () => number; bare?: boolean;
}): LiveWell3d;
