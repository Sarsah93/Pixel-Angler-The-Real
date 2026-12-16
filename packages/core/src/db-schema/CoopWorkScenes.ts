/**
 * @file CoopWorkScenes.ts
 * @description 389차 — 어촌계 공동작업의 앞뒤 짧은 연출과 놀이 중 앞사람의 외침.
 *
 * 사용자 지시(388 답 10): 「메인부터 실제 행동(양망 보조, 미역 정리) 하게 하고, 연출로도 넣어야 해」.
 *  - 앞 장면: 계장이 그물 앞에서 한두 마디(처음 = M1-10 · 그다음은 날마다 다른 한마디).
 *  - 놀이 중: 앞사람(이름 없는 어촌계 선배)이 박자를 외치고, 혼자 당기거나 잡아채면 한 소리 한다.
 *  - 뒤 장면: 등급(잘함 · 보통 · 서툶)과 가장 서툴렀던 곳 한 가지로 계장의 말이 갈린다.
 * 말투는 STORY_SPEC §8-4 — 계장 「-다 · -라」(규칙으로 말한다 · 총회 전까지 「실습생」) · 주인공은 계장에게 합니다체.
 */
import type { TalkActId } from '../types/Story.js';
import type { CoopGrade } from '../simulation/CoopWorkGame.js';

export interface CoopLine {
  who: 'coop' | 'player';
  ko: string;
  en: string;
  act?: TalkActId;
}

/** 처음(M1-10) — 받는 자리에서 「장갑은 저기 있다」까지 들은 뒤, 그물 앞 */
export const COOP_PRE_FIRST: readonly CoopLine[] = [
  { who: 'coop', ko: '그물 올라온다. 장갑은 꼈냐.', en: "The net's coming up. Got your gloves on?" },
  { who: 'player', ko: '꼈습니다.', en: 'I have.', act: 'nod' },
  { who: 'coop', ko: '앞사람 몸이 뒤로 젖혀질 때 같이 당기는 거다. 먼저 당기지도 늦게 당기지도 마라.', en: "Pull when the man in front leans back. Not before him, not after him." },
  { who: 'coop', ko: '걸린 건 살살 빼고, 미역은 상자 셋에 나눠 담아라. 누렇게 뜬 건 버리는 거다.', en: "Ease out whatever's caught, and split the seaweed into the three crates. The yellowed stuff gets thrown out." },
];

/** 날마다 — 그날의 한마디(날짜로 고른다) */
export const COOP_PRE_DAILY: readonly (readonly CoopLine[])[] = [
  [{ who: 'coop', ko: '물 들어오기 전에 그물 올린다. 앞사람 박자 놓치지 마라.', en: "We haul before the tide comes in. Don't lose the rhythm of the man in front." }],
  [{ who: 'coop', ko: '오늘은 미역이 많다. 상자부터 챙겨 놔라.', en: "Lots of seaweed today. Get the crates ready first." }],
  [{ who: 'coop', ko: '바람이 세다. 그물 받을 때 발밑 조심해라.', en: "The wind's up. Watch your feet when you take the net." }],
  [{ who: 'coop', ko: '어제 기운 그물이다. 또 터지면 오늘 저녁도 바늘 잡는다.', en: "That net was mended yesterday. Tear it again and you'll be holding a needle tonight too." }],
];

/** 앞 장면 끝 — 그물 앞에 서는 말 */
export const COOP_GO: { first: { ko: string; en: string }; daily: { ko: string; en: string } } = {
  first: { ko: '그물 앞에 서겠습니다.', en: "I'll take my place at the net." },
  daily: { ko: '나가겠습니다.', en: "I'm heading out." },
};

/** 가장 서툴렀던 곳 */
export type CoopWeakness = 'haul_tear' | 'haul_miss' | 'pick_yank' | 'pick_left' | 'sort_wrong';

export const COOP_WEAK_LINE: Record<CoopWeakness, CoopLine> = {
  haul_tear: { who: 'coop', ko: '혼자 세게 당기지 말랬지. 그물코가 나갔다.', en: "I told you not to pull hard on your own. The mesh gave way." },
  haul_miss: { who: 'coop', ko: '박자를 자꾸 놓친다. 앞사람 손 말고 어깨를 봐라.', en: "You keep losing the beat. Watch his shoulders, not his hands." },
  pick_yank: { who: 'coop', ko: '고기는 잡아채지 마라. 상한 건 값을 못 받는다.', en: "Don't yank the fish. Damaged ones don't fetch a price." },
  pick_left: { who: 'coop', ko: '걸린 걸 남기고 넘기면 다음 사람이 다 떼야 한다.', en: "Leave things caught in the net and the next person has to pick them all out." },
  sort_wrong: { who: 'coop', ko: '누런 건 버리고, 구멍 난 건 하품이다. 상자를 다시 봐라.', en: "Yellowed ones go out, holed ones are second grade. Look at the crates again." },
};

/** 뒤 장면 — 등급마다 계장의 첫마디와 주인공의 대답(가운데에 서툴렀던 곳 한마디가 낀다) */
export const COOP_AFTER: Record<CoopGrade, { head: readonly CoopLine[]; tail: readonly CoopLine[] }> = {
  good: {
    head: [{ who: 'coop', ko: '…손이 빨리 붙는구나.', en: '...Your hands are catching on fast.', act: 'nod' }],
    tail: [
      { who: 'coop', ko: '내일도 이 박자로 해라, 실습생.', en: 'Keep this rhythm tomorrow, trainee.' },
      { who: 'player', ko: '네, 내일도 나오겠습니다.', en: "Yes. I'll be here tomorrow." },
    ],
  },
  ok: {
    head: [{ who: 'coop', ko: '됐다. 처음치곤 손이 크게 헛돌진 않았어.', en: "That'll do. For a first go your hands didn't flail much." }],
    tail: [{ who: 'player', ko: '다음엔 더 맞춰 보겠습니다.', en: "I'll keep better time next time." }],
  },
  poor: {
    head: [
      { who: 'coop', ko: '…', en: '...', act: 'sigh' },
      { who: 'coop', ko: '처음엔 다 그렇다. 터진 그물코는 저녁에 같이 기운다.', en: "Everyone's like that at first. We'll mend the torn mesh together this evening." },
    ],
    tail: [{ who: 'player', ko: '다음엔 천천히 하겠습니다.', en: "I'll take it slower next time." }],
  },
};

/** 놀이 중 앞사람의 외침(창 안 말풍선) */
export const COOP_SHOUT = {
  beat: [{ ko: '영차!', en: 'Heave!' }, { ko: '어여차!', en: 'Ho!' }],
  swell: { ko: '물 온다, 기다려.', en: 'Swell coming, wait.' },
  tear: { ko: '혼자 당기지 마!', en: "Don't pull alone!" },
  miss: { ko: '박자!', en: 'Rhythm!' },
  yank: { ko: '살살 해!', en: 'Easy!' },
  pickStart: { ko: '걸린 거 빼.', en: "Pick out what's caught." },
  sortStart: { ko: '상자 셋이다.', en: 'Three crates.' },
  wrong: { ko: '그건 아니다.', en: "Not that one." },
} as const;

/** 판별 결과 — 놀이 셋의 수치에서 가장 서툴렀던 곳(잘했으면 null) */
export interface CoopStats {
  haulTears: number;
  haulMisses: number;
  haulBeats: number;
  pickYanked: number;
  pickLeft: number;
  sortWrong: number;
}

export function coopWeakness(s: CoopStats): CoopWeakness | null {
  const cands: [CoopWeakness, number][] = [
    ['haul_tear', s.haulTears * 0.5],
    ['haul_miss', s.haulMisses / Math.max(1, s.haulBeats) * 2],
    ['pick_yank', s.pickYanked * 0.4],
    ['pick_left', s.pickLeft * 0.35],
    ['sort_wrong', s.sortWrong * 0.25],
  ];
  cands.sort((a, b) => b[1] - a[1]);
  return cands[0]![1] >= 0.5 ? cands[0]![0] : null;
}

/** 뒤 장면 대사 — 첫마디 · (서툴렀던 곳) · 맺음 */
export function coopAfterLines(grade: CoopGrade, weak: CoopWeakness | null): CoopLine[] {
  const a = COOP_AFTER[grade];
  return [...a.head, ...(weak ? [COOP_WEAK_LINE[weak]] : []), ...a.tail];
}

/** 앞 장면 대사 — 처음이면 M1-10 판, 아니면 날짜로 하나 */
export function coopPreLines(first: boolean, day: number): readonly CoopLine[] {
  if (first) return COOP_PRE_FIRST;
  const n = COOP_PRE_DAILY.length;
  return COOP_PRE_DAILY[((Math.floor(day) % n) + n) % n]!;
}
