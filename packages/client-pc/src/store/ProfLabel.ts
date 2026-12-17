/**
 * @file ProfLabel.ts
 * @description 399 — 숙련도 알림 · 보상 카드의 이름 문구(GameState · StoryStore · HUD가 함께 쓴다).
 */
import { getSkillById, type SkillCategoryId, type ProfActionKey } from '@tra/core';

/** 분야 이름(짧게 — 「채집 · 통발」처럼 가운뎃점을 잇지 않는다) */
const PROF_CATEGORY_LABEL: Partial<Record<SkillCategoryId, string>> = {
  fishing: '낚시', gathering: '채집', economy: '흥정', driving: '운전', life: '생활', crafting: '제작', farming: '농사',
};
export function profSkillLabel(skillId: string): string { return getSkillById(skillId)?.nameKo ?? '숙련'; }
export function profCategoryLabel(cat: SkillCategoryId | undefined): string { return (cat && PROF_CATEGORY_LABEL[cat]) || '숙련'; }
/** 보상 · 알림 문구 — 「롱캐스트 숙련 +30」 · 「에깅 숙련 +30」(이름이 이미 「숙련」으로 끝나면 겹치지 않는다) */
export function profGainText(label: string, xp: number): string {
  return `${label}${label.endsWith('숙련') ? '' : ' 숙련'} +${xp}`;
}

/** 숙련도 행위 이름 (140차) */
export const PROF_ACTION_KO: Record<ProfActionKey, string> = {
  cast: '캐스팅', landing: '랜딩', fight: '파이팅', lureAction: '루어 액션', jig: '지깅', egi: '에깅', surf: '원투', chum: '밑밥 투척',
  forage: '채집', trap: '통발 수거', butcher: '손질', sashimi: '회뜨기', cook: '요리', craft: '제작', ride: '자전거 주행',
  firstaid: '응급처치', haggle: '흥정',
};
