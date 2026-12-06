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
/** 359(5) 우산을 든 모습 — 쥔 팔 자세 · 대 방향(몸 기준) · 갓 높이(머리 가운데에서) · 손잡이 길이 */
/** 360 세워 든 낚싯대 — 손잡이 끝(쥔 손 아래) · 블랭크 길이(쥔 손 위) */
export const ROD_CARRY: { butt: number; len: number };
export const UMB_HOLD: { pose: Record<string, number>; dir: number[]; rimZ: number; handle: number };
