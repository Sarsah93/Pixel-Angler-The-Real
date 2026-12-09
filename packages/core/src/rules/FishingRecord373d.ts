/**
 * @file FishingRecord373d.ts
 * @description 373차 D — 3D 1인칭 엔진 안에만 있던 규칙 가운데 게임이 기록 · 판정에 쓰는 것을 core로 옮긴 표.
 *
 * - 성향(개체 성격 7) — 잡은 고기 기록지 · 상세보기 · 일지 한 줄(엔진 `PERS`와 같은 키 · 같은 글).
 * - 바늘 걸린 자리 — 목구멍에 삼킨 고기는 놓아줘도 살기 어렵다(갸프 자국과 같은 방식 — 사용자 결정 「추천대로」).
 * - 신발 미끄럼 — 운동화 1 · 갯바위 단화(논슬립 고무) 0.45 · 스파이크 0.32 · 장화 0.8(사용자 결정).
 * - 단속 — 방파제 테트라포드 위(F 발판)는 출입통제 구역(어촌·어항법 과태료 100만 원 이하 — 사용자 결정) ·
 *   금지체장 고기를 갸프로 찍었을 때는 그 자리에 단속원이 지날 때만 금지체장 벌금(80만 원).
 * - 너울에 젖음 — 필드로 돌아와도 한동안 젖어 있고, 추운 날이면 오한 확률(비를 맞은 것과 같은 길).
 * - 매듭은 줄 재질로 자동(엔진 `weakParts` — 채비 창을 손볼 때 고르기를 넣는다 · 사용자 결정).
 */

/** 개체 성향 키 — 엔진 `PERS`와 같다 */
export type FishPersona = 'easy' | 'stubborn' | 'late' | 'early' | 'digger' | 'jumper' | 'runner';

/** 성향 이름 · 기록 한 줄(엔진 `PERS.ko` · `PERS.line`과 같은 글) */
export const FISH_PERSONA: Record<FishPersona, { ko: string; line: string }> = {
  easy: { ko: '순순히 끌려옴', line: '순하게 따라온 녀석이었다' },
  stubborn: { ko: '끝까지 버팀', line: '처음부터 끝까지 버틴 녀석이었다' },
  late: { ko: '다 와서 몸부림', line: '다 와서 힘을 쓴 녀석이었다' },
  early: { ko: '초반에 폭주', line: '걸리자마자 내달린 녀석이었다' },
  digger: { ko: '바닥에 처박기', line: '바닥으로만 파고든 녀석이었다' },
  jumper: { ko: '바늘털이 잦음', line: '자꾸 물 위로 솟구친 녀석이었다' },
  runner: { ko: '멀리 달림', line: '멀리멀리 달아난 녀석이었다' },
};

export function fishPersonaOf(key: string | null | undefined): { ko: string; line: string } | null {
  return key && key in FISH_PERSONA ? FISH_PERSONA[key as FishPersona] : null;
}

/** 바늘 걸린 자리 — 엔진 `HPOS`와 같은 키 */
export type HookPos = 'lip' | 'corner' | 'throat' | 'tentacle' | 'arms' | 'arm1';

export const HOOK_POS: Record<HookPos, { ko: string; say: string }> = {
  lip: { ko: '입술', say: '입술 끝에 살짝 걸려 있었다' },
  corner: { ko: '입가', say: '입가에 단단히 박혀 있었다' },
  throat: { ko: '목구멍', say: '목구멍 깊이 삼켜 있었다' },
  tentacle: { ko: '촉완', say: '긴 촉완 끝에만 걸려 있었다' },
  arms: { ko: '다리 여럿', say: '다리 여럿이 바늘에 단단히 감겨 있었다' },
  arm1: { ko: '다리 하나', say: '다리 하나에만 걸려 있었다' },
};

export function hookPosOf(key: string | null | undefined): { ko: string; say: string } | null {
  return key && key in HOOK_POS ? HOOK_POS[key as HookPos] : null;
}

/** 놓아줬을 때 살 확률 — 목구멍에 삼킨 고기는 바늘을 빼다 아가미 · 식도가 상한다(갸프 몸통 자국과 비슷하게 낮다) */
export function hookReleaseSurvival(pos: string | null | undefined): number {
  return pos === 'throat' ? 0.35 : 0.95;
}

/** 엔진 신발 키 — 미끄럼 배수는 엔진 `SHOE` 표(운동화 1 · 펠트 0.45 · 스파이크 0.32 · 논슬립 고무 0.45 · 장화 0.8) */
export type Fp3dShoe = 'sneaker' | 'felt' | 'spike' | 'rubber' | 'boots';

export const SHOE_SLIP: Record<Fp3dShoe, number> = { sneaker: 1, felt: 0.45, spike: 0.32, rubber: 0.45, boots: 0.8 };

/**
 * 신고 있는 신발 → 엔진 신발 키. 이름이 먼저(스파이크 · 펠트) — 그다음 생김새(고무 단화 · 장화) · 없으면 운동화.
 * @param kind 캐릭터 신발 생김새(`CharOutfit.shoes` — rubber · boots · sneakers · none)
 */
export function fp3dShoeOf(kind: string | undefined, name?: string | null): Fp3dShoe {
  const n = name ?? '';
  if (/스파이크/.test(n)) return 'spike';
  if (/펠트/.test(n)) return 'felt';
  if (kind === 'rubber' || /갯바위|논슬립/.test(n)) return 'rubber';
  if (kind === 'boots' || /장화|부츠|웨이더/.test(n)) return 'boots';
  return 'sneaker';
}

/**
 * 테트라포드 위 단속 — 엔진은 발판에 선 동안 12초마다 이 확률(밤엔 반)로 해경이 지나간다.
 * 시험장 값(0.2)은 시범이라 잦다 — 게임은 한 번 걸리면 큰돈이라 드물게(1분에 약 10%).
 */
export const TETRAPOD_PATROL_P = 0.02;

/** 금지체장 고기를 갸프로 찍은 그 자리에 단속원이 지나갈 확률(밤엔 반) */
export function gaffUndersizePatrolChance(night: boolean): number {
  return night ? 0.075 : 0.15;
}

/** 너울 · 물보라에 젖은 정도(0~1) → 필드에서 젖어 있는 시간(ms · 활동 시간) — 흠뻑 젖으면 30분 */
export function soakDurationMs(wet: number): number {
  const w = Math.max(0, Math.min(1, Number.isFinite(wet) ? wet : 0));
  return w < 0.2 ? 0 : Math.round(w * 30 * 60_000);
}
