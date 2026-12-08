/** 359(5) — 곧은 우산 그리기(umbrella.mjs)의 타입 선언. 정본은 JS */
import type { VoxLook } from './model.mjs';
export interface VoxUmbrella { kind?: 'umbrella' | 'rod'; reel?: string; side: number; grip: number[]; dir: number[]; headC: number[] }
export const CANOPY_R: number;
export const CANOPY_HD: number;
export const UMB_HEAD_PLANE: number;
export const UMB_TORSO_PLANE: number;
export const UMB_A_OVER: number;
export const UMB_A_EMPTY: number;
export const UMB_A_TIP_OVER: number;
export const UMB_A_TIP_EMPTY: number;
export const UMB_A_ROD_TIP: number;
export const UMB_A_ROD_HAND_FRONT: number;
export const UMB_A_ROD_HAND_BACK: number;
export function markRodHand(cell: Uint8ClampedArray, CH: number, E: number, dyOff: number, grip: { hand: number[]; headC: number[] }, yawDeg: number, depthOut?: Int16Array, depthQ?: number, depthCot?: number): void;
export function isUmbrellaAlpha(a: number): boolean;
export function drawUmbrella(cell: Uint8ClampedArray, CH: number, E: number, dyOff: number, u: VoxUmbrella, yawDeg: number, look: VoxLook,
  vox: { part: (string | null)[]; depth: Float32Array }): void;
