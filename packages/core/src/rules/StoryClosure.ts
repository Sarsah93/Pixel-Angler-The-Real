/**
 * @file StoryClosure.ts
 * @description 376차 — 이야기가 「닫혔다」를 세는 규칙(이야기 안전 점검 · 백로그 CA① · 사용자 결정 「이야기 줄이 함께 닫힘」).
 *
 * 한 번뿐인 의뢰(`offerPolicy: 'once'`)를 거절하면 그 편은 다시 오지 않는다. 375까지는 그 편이 「거절됨」으로 남아
 * 끝내지도 실패하지도 않은 채라, 뒤 편이 영영 열리지 않고 아크 완주(조행록 장의 두 번째 조건)도 영영 서지 않았다.
 * 이제 거절한 편과 그 편 뒤에 오는 편들(앞 편 사슬)은 함께 **닫힌 것**으로 센다 — 뒤 편도 오지 않지만 이야기는 거기서 끝난 것이다.
 * 순수 함수 — 렌더 없음.
 */
import type { StoryQuestDef } from '../types/Story.js';
import { STORY_QUESTS } from '../db-schema/StoryQuestDatabase.js';

let BY_ID: Map<string, StoryQuestDef> | undefined;

/** 이 편이 거절로 닫힌 줄에 있나 — 스스로 거절됐거나 앞 편(사슬) 하나가 거절됐다 */
export function closedByDecline(questId: string, declined: ReadonlySet<string>, quests: readonly StoryQuestDef[] = STORY_QUESTS): boolean {
  if (declined.size === 0) return false;
  const byId = quests === STORY_QUESTS ? (BY_ID ??= new Map(STORY_QUESTS.map((q) => [q.id, q]))) : new Map(quests.map((q) => [q.id, q]));
  const seen = new Set<string>();
  const walk = (id: string): boolean => {
    if (declined.has(id)) return true;
    if (seen.has(id)) return false;
    seen.add(id);
    return (byId.get(id)?.prereq ?? []).some(walk);
  };
  return walk(questId);
}
