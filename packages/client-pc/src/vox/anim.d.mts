/** 351 — 복셀 자세 묶음(anim.mjs)의 타입 선언 */
import type { VoxPose } from './model.mjs';
export interface VoxAnim { n: number; ms: number; pose: (i: number) => VoxPose }
export const ANIMS: Record<'idle' | 'walk6' | 'walk8' | 'run6' | 'walk12' | 'stride12' | 'run12' | 'ride' | 'sit' | 'fish' | 'cast' | 'crank' | 'chum' | 'haul', VoxAnim>;
