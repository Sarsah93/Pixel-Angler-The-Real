/**
 * @file Karma.ts
 * @description 356 C — 보이지 않는 운(카르마 · 사용자 결정 2026-12-04 — `.agents/FLORA_SPEC.md` §1-3).
 *
 * - 하는 일에 따라 아주 조금씩 쌓이고 깎인다(놓아주기 · 쓰레기 줍기 · 꽃병 · 고양이 밥 · 기한 안 의뢰 · 좋아하는 선물 / 금지 체장 가져가기 · 금어기 · 끊고 간 채비 · 마을어장 몰래 채취).
 * - 숫자는 −1 ~ +1에서 멈추고, **하룻밤에 1/4씩 0으로** 돌아간다(오래 쌓아 두는 것이 아니라 요즘의 행실).
 * - 바뀌는 것은 **날마다 무작위로 몇 갈래만**(사용자 「랜덤으로 적용하게 하면 밸런싱에 좋을듯」) — 입질 · 드문 고기 · 큰 개체 · 장비 고장 · 밑걸림.
 *   모두 체감보다 작다(입질 최대 약 3%). 날씨 · 물때는 건드리지 않는다(실측).
 * - 화면 · 상태 창 · 일지 · 라디오에는 나오지 않는다. 운이 아주 높거나 낮을 때 노인(선장 · 해녀)이 지나가며 한마디(`karmaHint`).
 */

/** 운이 움직이는 일 */
export type KarmaSource =
  | 'release_small'       // 작은 고기 · 알밴 고기를 놓아줌
  | 'take_undersize'      // 금지 체장 아래를 가져감
  | 'closed_season'       // 금어기 어획
  | 'beach_trash'         // 바닷가 쓰레기 줍기
  | 'lost_rig'            // 끊고 간 채비(바다에 남김)
  | 'vase_night'          // 싱싱한 꽃이 꽂힌 꽃병(하룻밤 · 하루 한 번)
  | 'home_care'           // 화분에 물 · 집 가꾸기
  | 'cat_fed'             // 고양이 밥
  | 'quest_on_time'       // 의뢰를 기한 안에
  | 'loved_gift'          // 좋아하는 선물
  | 'offering'            // 고사 올리기
  | 'poach'               // 마을어장 몰래 채취(적발과 무관)
  | 'gaff_undersize';     // 373 C 금지 체장 아래를 갸프로 찍음(가져갈 수도 없고 놓아줘도 살기 어렵다)

/** 일마다 움직이는 양(−1 ~ +1 눈금) */
export const KARMA_DELTA: Readonly<Record<KarmaSource, number>> = {
  release_small: 0.04, take_undersize: -0.12, closed_season: -0.15,
  beach_trash: 0.05, lost_rig: -0.03,
  vase_night: 0.06, home_care: 0.02, cat_fed: 0.03,
  quest_on_time: 0.08, loved_gift: 0.05, offering: 0.15,
  poach: -0.2, gaff_undersize: -0.12,
};

/** 하룻밤마다 0으로 돌아가는 비율(1/4) */
export const KARMA_NIGHT_DECAY = 0.25;

/** 바뀌는 갈래 */
export type KarmaEffectKind = 'bite' | 'rare' | 'big' | 'gearFault' | 'snag';

/** 갈래마다 운 ±1에서의 최대 폭(배율 − 1) — 체감보다 작게 */
export const KARMA_MAX: Readonly<Record<KarmaEffectKind, number>> = {
  bite: 0.03, rare: 0.05, big: 0.04, gearFault: 0.08, snag: 0.06,
};

const KINDS: readonly KarmaEffectKind[] = ['bite', 'rare', 'big', 'gearFault', 'snag'];

/** 한 번 움직인다(−1 ~ +1에서 멈춤) */
export function karmaAdd(v: number, src: KarmaSource, times = 1): number {
  return Math.max(-1, Math.min(1, v + KARMA_DELTA[src] * times));
}

/** 밤을 n번 지난 뒤 */
export function karmaAfterNights(v: number, nights: number): number {
  if (nights <= 0) return v;
  const out = v * Math.pow(1 - KARMA_NIGHT_DECAY, nights);
  return Math.abs(out) < 0.005 ? 0 : out;
}

function hash01(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/** 오늘 듣는 갈래(이야기 날짜 · 캐릭터 씨앗으로 둘 ~ 셋) */
export function karmaKindsForDay(day: number, seed = ''): KarmaEffectKind[] {
  const order = KINDS.map((k) => ({ k, h: hash01(`${seed}|${day}|${k}`) })).sort((a, b) => a.h - b.h);
  const n = 2 + (hash01(`${seed}|${day}|n`) < 0.5 ? 0 : 1);
  return order.slice(0, n).map((o) => o.k);
}

/**
 * 오늘의 배율 — 듣는 갈래만 1이 아니다. 좋은 운이면 입질 · 드문 · 큰 개체는 오르고 고장 · 밑걸림은 준다(나쁜 운이면 거꾸로).
 * 듣지 않는 갈래는 1(정확히).
 */
export function karmaMults(v: number, day: number, seed = ''): Readonly<Record<KarmaEffectKind, number>> {
  const out: Record<KarmaEffectKind, number> = { bite: 1, rare: 1, big: 1, gearFault: 1, snag: 1 };
  if (v === 0) return out;
  for (const k of karmaKindsForDay(day, seed)) {
    const sign = k === 'gearFault' || k === 'snag' ? -1 : 1;
    out[k] = 1 + sign * v * KARMA_MAX[k];
  }
  return out;
}

/** 노인의 한마디가 나오는 문턱 */
export const KARMA_HINT_AT = 0.45;

/** 운이 아주 높거나 낮을 때 노인이 지나가며 하는 말(없으면 null) — 숫자는 말하지 않는다 */
export function karmaHint(v: number, pick: number): readonly [string, string] | null {
  const good: readonly (readonly [string, string])[] = [
    ['요새 바다가 자네를 좀 봐주는 모양이야.', 'Seems the sea has been going easy on you lately.'],
    ['물이 자네 편이네. 하던 대로 하게.', 'The water\'s on your side. Keep doing what you\'re doing.'],
    ['얼굴이 맑아. 바다도 그런 건 알아.', 'You look clear-faced. The sea notices that sort of thing.'],
  ];
  const bad: readonly (readonly [string, string])[] = [
    ['요새 바다가 좀 토라졌구먼. 뭐 걸리는 거 없나.', 'The sea\'s been sulking at you. Anything weighing on you?'],
    ['바다는 다 기억해. 빚진 건 갚고 다니게.', 'The sea remembers everything. Pay back what you owe it.'],
    ['물빛이 자네를 피하네. 며칠 착하게 굴어 봐.', 'The water\'s avoiding you. Try being good for a few days.'],
  ];
  if (v >= KARMA_HINT_AT) return good[Math.floor(pick * good.length) % good.length]!;
  if (v <= -KARMA_HINT_AT) return bad[Math.floor(pick * bad.length) % bad.length]!;
  return null;
}
