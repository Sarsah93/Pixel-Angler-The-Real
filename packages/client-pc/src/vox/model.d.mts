/** 351 — 복셀 인형 모형(model.mjs)의 타입 선언. 정본은 JS(시안판 도구와 함께 쓴다) */
export type VoxSex = 'm' | 'f';
export interface VoxLook { sex: VoxSex; hairStyle: string; [k: string]: unknown }
export interface VoxBuilt { parts: unknown[]; [k: string]: unknown }
export interface VoxGrid { mat: Uint8Array; [k: string]: unknown }
export type VoxPose = Record<string, unknown>;
export const MAT: Record<string, number>;
export const STAND: VoxPose;
export const SD_DEFAULTS: Record<string, number | string | boolean>;
export function makeLook(sex?: VoxSex, over?: Record<string, unknown>): VoxLook;
export function buildParts(look: VoxLook, pose: VoxPose): VoxBuilt;
export function voxelize(built: VoxBuilt, opt?: { eyeVoxels?: boolean }): VoxGrid;
/** 358 — 나이 체형: 몸을 줄인 만큼 발이 뜨는 높이(복셀 칸) · 몸 축척 축 높이 */
export const BODY_PIVOT_Z: number;
export function bodyLift(look: VoxLook): number;
