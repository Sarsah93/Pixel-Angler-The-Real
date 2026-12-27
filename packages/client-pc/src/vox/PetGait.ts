/**
 * @file PetGait.ts
 * @description 409(9) 반려동물 걸음 박자 — 그림이 실제로 옮겨 간 거리로 발을 돌리고, 빠르기에 맞는 걸음새(걷기 · 빠른걸음 · 달리기)를 고른다
 *
 * 옛 코드는 부르는 쪽마다 걷기 95ms · 달리기 70ms로 못박아, 산책 빠르기(90px/s)에서 발이 58 ~ 83% 미끄러졌다(409(8) 점검).
 * 다리가 짧은 품종은 같은 빠르기에서도 먼저 뛰기 시작한다 — 진돗개가 빠른걸음일 때 말티즈는 달린다.
 */
import type { PetBreedId, PetGrowth } from '@tra/core';
import { PET_SEQ, petGaitOf, type PetAnim, type PetGaitName } from './VoxPet.js';

const ORDER: readonly PetGaitName[] = ['walk', 'trot', 'run'];
/** 그 걸음새로 낼 수 있는 빠르기의 이만큼까지는 바꾸지 않는다(오르내림 떨림 방지) */
const UP = 1.12, DOWN = 0.88;
/** 달리기 박자는 다리가 헛바퀴 돌지 않게 이 배까지만 */
const RUN_OVER = 1.3;
/** 움직이지 않는 자세의 한 장 길이(ms) */
const HOLD_MS: Partial<Record<PetAnim, number>> = { idle: 700, eat: 260, sniff: 220 };

export class PetGait {
  private x = NaN;
  private y = NaN;
  private speed = 0;
  private phase = 0;
  private t = 0;
  private gait: PetGaitName = 'walk';

  /** 이번 틱에 그릴 자세와 장 — `anim`이 걷기 · 달리기면 걸음새는 실제 빠르기로 고른다. (x, y)는 그림 px 자리 */
  step(anim: PetAnim, breedId: PetBreedId, growth: PetGrowth, x: number, y: number, dtMs: number): { anim: PetAnim; idx: number } {
    const v = dtMs > 0 ? (Math.hypot(x - this.x, y - this.y) / dtMs) * 1000 : 0;
    this.x = x; this.y = y; this.t += dtMs;
    if (anim !== 'walk' && anim !== 'run' && anim !== 'trot') {
      this.speed = 0;
      const n = PET_SEQ[anim][1];
      return { anim, idx: n > 1 ? Math.floor(this.t / (HOLD_MS[anim] ?? 1000)) % n : 0 };
    }
    if (v < 1500) this.speed += (v - this.speed) * (this.speed === 0 ? 1 : Math.min(1, dtMs / 140));
    const top = (g: PetGaitName): number => { const k = petGaitOf(breedId, growth, g); return k.px * k.hz; };
    let i = ORDER.indexOf(this.gait);
    while (i < 2 && this.speed > top(ORDER[i]!) * UP) i++;
    while (i > 0 && this.speed < top(ORDER[i - 1]!) * DOWN) i--;
    this.gait = ORDER[i]!;
    const k = petGaitOf(breedId, growth, this.gait), n = PET_SEQ[this.gait][1];
    this.phase = (this.phase + Math.min(this.speed / k.px, k.hz * RUN_OVER) * dtMs / 1000) % 1;
    return { anim: this.gait, idx: Math.floor(this.phase * n) % n };
  }
}
