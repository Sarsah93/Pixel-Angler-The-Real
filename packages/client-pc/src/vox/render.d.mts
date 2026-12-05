/** 351 — 복셀 굽기(render.mjs)의 타입 선언 */
import type { VoxBuilt, VoxGrid, VoxLook } from './model.mjs';
export interface VoxRay { hit: Int32Array; [k: string]: unknown }
export const CELL: number;
export const GX: number;
export const GY: number;
/** [이름, 도] — 아래 0 · 오른쪽 아래 45 · 오른쪽 90 · 오른쪽 위 135 · 위 180 · 왼쪽 위 225 · 왼쪽 270 · 왼쪽 아래 315 */
export const DIRS: [string, number][];
export function raycast(vg: VoxGrid, yawDeg: number, headOver?: boolean, gy?: number): VoxRay;
export function renderA(vg: VoxGrid, built: VoxBuilt, look: VoxLook, yaw: number, opt?: Record<string, unknown>): Uint8ClampedArray;
export function stampPartsCheck(built: VoxBuilt, face: Record<string, unknown>): { ok: boolean; hits: { a: string; b: string }[] };
/** 색 하나 → [테두리, 그늘, 기본, 밝음] */
export function ramp(base: number, shift?: boolean): number[];
