/**
 * @file PetSim.ts
 * @description 364차 — 반려동물 계산: 나이 · 성장 단계 · 스탯 흐름(켜 둔 동안) · 성격 굴리기 · 욕구 점수로 행동 고르기
 *
 * 사용자 결정(`.agents/PET_SPEC.md` §1):
 *  - 나이: 실제 하루(KST 날짜) = 1개월. 10살(120개월 — 대형견은 품종값)부터 노령. 떠나지 않는다.
 *  - 스탯 다섯은 켜 둔 동안만 흐른다(게임 밖 시간은 세지 않는다 — 부르는 쪽이 끈 동안의 간격을 넘기지 않는다).
 *  - 행동은 욕구 점수(효용 AI) — 행동마다 스탯 · 시각 · 날씨 · 성격으로 점수를 매기고 높은 쪽에서 고른다.
 *  - 고양이는 새벽 · 해질녘에 활발(박명성) · 비 오면 창가 · 천둥이면 숨기 · 맑은 낮 햇빛 칸 · 주인 귀가 마중.
 */
import type {
  PetActionId, PetActionScore, PetBreed, PetBreedId, PetContext, PetGrowth, PetPersonality, PetRoute, PetState, PetStats,
} from '../types/Pets.js';
import { PET_BREEDS } from '../db-schema/PetDatabase.js';
import { kstDayIndex } from './FarmSim.js';

const HOUR = 3_600_000;
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const clamp100 = (v: number): number => clamp(v, 0, 100);

// ── 나이 · 성장 ─────────────────────────────────────────

/** 지금 개월 수 — 들일 때 개월 + 지난 KST 날 수(하루 = 1개월) */
export function petAgeMonths(pet: Pick<PetState, 'ageMonthsAtAdopt' | 'adoptedDay'>, nowMs: number): number {
  return Math.max(0, pet.ageMonthsAtAdopt + Math.max(0, kstDayIndex(nowMs) - pet.adoptedDay));
}

/** 새끼(4개월 미만) · 청소년(성체 전) · 성체 · 노령 */
export function petGrowth(breed: PetBreed, months: number): PetGrowth {
  if (months < 4) return 'baby';
  if (months < breed.adultMonths) return 'young';
  if (months < breed.seniorMonths) return 'adult';
  return 'senior';
}

/** 성장 단계의 몸 크기 비 — 그림은 단계마다 굽는다(노령은 성체 크기) */
export const PET_GROWTH_SCALE: Readonly<Record<PetGrowth, number>> = { baby: 0.55, young: 0.8, adult: 1, senior: 1 };

/** 몸무게(kg) — 성체 범위 안에서 개체마다(uid 씨앗) · 자라는 동안은 비례 */
export function petWeightKg(breed: PetBreed, months: number, uid: string): number {
  const t = (hashStr(uid) % 1000) / 999;
  const adult = breed.adultKg[0] + (breed.adultKg[1] - breed.adultKg[0]) * t;
  const g = clamp(months / breed.adultMonths, 0.08, 1);
  return Math.round(adult * Math.pow(g, 1.4) * 10) / 10;
}

/** 나이 말(사람 말 — 「3개월」 · 「1살 4개월」) */
export function petAgeLabelKo(months: number): string {
  const m = Math.floor(months);
  if (m < 12) return `${m}개월`;
  const y = Math.floor(m / 12), r = m % 12;
  return r ? `${y}살 ${r}개월` : `${y}살`;
}

// ── 만들기 ──────────────────────────────────────────────

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** 성격 굴리기 — 품종 평균 ± 0.45 흔들림 */
export function rollPersonality(breed: PetBreed, rnd: () => number): PetPersonality {
  const j = (): number => (rnd() + rnd() - 1) * 0.45;
  return { active: clamp(breed.temper.active + j(), -1, 1), social: clamp(breed.temper.social + j(), -1, 1) };
}

export interface CreatePetOpts {
  breedId: PetBreedId;
  name: string;
  ageMonths: number;
  route: PetRoute;
  nowMs: number;
  sex?: 'm' | 'f';
  rnd?: () => number;
  /** 처음 정(이야기로 사귄 만큼) */
  affection?: number;
  neutered?: boolean;
  vaccinated?: boolean;
}

export function createPet(o: CreatePetOpts): PetState {
  const rnd = o.rnd ?? Math.random;
  const breed = PET_BREEDS[o.breedId];
  const sex = breed.femaleOnly ? 'f' : (o.sex ?? (rnd() < 0.5 ? 'm' : 'f'));
  return {
    uid: `pet_${o.nowMs.toString(36)}_${Math.floor(rnd() * 1e6).toString(36)}`,
    breedId: o.breedId, name: o.name, sex,
    ageMonthsAtAdopt: Math.max(0, Math.floor(o.ageMonths)), adoptedDay: kstDayIndex(o.nowMs), route: o.route,
    stats: { full: 70, affection: clamp100(o.affection ?? 15), mood: 60, energy: 80, coat: 70 },
    personality: rollPersonality(breed, rnd),
    neutered: o.neutered ?? false, vaccinated: o.vaccinated ?? false, sick: null,
    training: { sit: 0, paw: 0, wait: 0 },
    fedMs: o.nowMs, lastPetMs: 0, lastCalmMs: 0, lastPlayMs: 0, lastGroomMs: o.nowMs,
  };
}

// ── 스탯 흐름 ──────────────────────────────────────────

/** 지금 몸 쓰는 정도 — 잠 · 쉼 · 움직임 · 놀이 */
export type PetActivity = 'sleep' | 'rest' | 'active' | 'play';

export function activityOf(a: PetActionId): PetActivity {
  switch (a) {
    case 'sleep': case 'nap_sun': return 'sleep';
    case 'rest_mat': case 'sit': case 'window': case 'hide': case 'groom_self': case 'eat': return 'rest';
    case 'play': case 'zoomies': return 'play';
    default: return 'active';
  }
}

/** 시간당 변화(켜 둔 동안) — 배부름 20시간에 바닥 · 기운은 놀면 줄고 자면 찬다 · 털은 약 3일에 바닥(장모는 빠르다) */
export const PET_RATES = {
  fullPerH: -5,
  energy: { sleep: 22, rest: 4, active: -6, play: -24 } as Readonly<Record<PetActivity, number>>,
  coatPerH: -1.4,
  /** 기분이 목표값으로 다가가는 속도(시간당 비) */
  moodFollow: 0.35,
  /** 굶으면(배부름 15 미만) 정이 시간당 이만큼 준다 */
  hungryAffectionPerH: -0.6,
} as const;

/** 기분 목표 — 배부름 · 정 · 털 · 기운 · 병 · 최근 놀이 */
export function petMoodTarget(pet: PetState, nowMs: number, moodAdj = 0): number {
  const s = pet.stats;
  let t = 35 + s.affection * 0.25 + (s.full - 50) * 0.35 + (s.coat - 50) * 0.15 + (s.energy < 20 ? -10 : 0);
  if (nowMs - pet.lastPlayMs < 6 * HOUR) t += 10;
  if (pet.sick) t -= 25;
  return clamp100(t + moodAdj);
}

/**
 * 켜 둔 동안 dt만큼 흐른다(값을 고친다). 부르는 쪽은 dt를 한 번에 수 분으로 자른다 —
 * 게임을 끈 동안의 간격은 넘기지 않는다(신선도와 같은 방침 — 불러올 때 흐른 시각을 지금으로 맞춘다).
 */
/** `moodAdj` — 365차 집 형편(화장실 · 물그릇)이 기분 목표에 더하는 값 */
export function tickPet(pet: PetState, dtMs: number, activity: PetActivity, nowMs: number, moodAdj = 0): void {
  const h = Math.max(0, dtMs) / HOUR;
  if (h <= 0) return;
  const breed = PET_BREEDS[pet.breedId];
  const s: PetStats = pet.stats;
  s.full = clamp100(s.full + PET_RATES.fullPerH * h * (pet.sick?.kind === 'tummy' ? 0.6 : 1));
  s.energy = clamp100(s.energy + PET_RATES.energy[activity] * h * (petGrowth(breed, petAgeMonths(pet, nowMs)) === 'senior' && activity !== 'sleep' ? 1.4 : 1));
  s.coat = clamp100(s.coat + PET_RATES.coatPerH * breed.groom * h);
  if (s.full < 15) s.affection = clamp100(s.affection + PET_RATES.hungryAffectionPerH * h);
  if (pet.sick?.kind === 'skin') s.coat = clamp100(s.coat - 1.5 * h);   // 366 — 피부병이면 털이 빨리 상한다
  if (pet.sick && nowMs - pet.sick.sinceMs > PET_SICK_SELF_HEAL_MS[pet.sick.kind]) pet.sick = null;   // 366 — 약 없이도 결국 낫는다(오래 걸린다)
  const tgt = petMoodTarget(pet, nowMs, moodAdj);
  s.mood = clamp100(s.mood + (tgt - s.mood) * Math.min(1, PET_RATES.moodFollow * h));
}

/** 366차 — 약 없이 저절로 낫는 데 걸리는 시간(사용자 결정 「돌봄에 따라 생기고 약으로 낫기 — 안 먹이면 오래 감」) */
export const PET_SICK_SELF_HEAL_MS: Readonly<Record<'tummy' | 'skin', number>> = { tummy: 3 * 24 * HOUR, skin: 7 * 24 * HOUR };

/** 배고파 조르는가 */
export function petHungry(pet: PetState): boolean { return pet.stats.full < 25; }
/**
 * 367차 — 주인 몫 배율(맹견 소유자 교육을 마친 집 — `PetLateBreeds.trainGainMult` · `careAffectionMult`).
 * 집 살림이 바뀔 때 클라이언트가 한 번 넣는다(`setPetOwnerMults`). 기본은 1.
 */
export const PET_OWNER_MULTS = { affection: 1, train: 1 };
export function setPetOwnerMults(m: { affection: number; train: number }): void {
  PET_OWNER_MULTS.affection = m.affection;
  PET_OWNER_MULTS.train = m.train;
}

/** 배불러 안 먹는가 */
export function petFull(pet: PetState): boolean { return pet.stats.full > 85; }

/** 밥 — 배부름 · 정 · 기분이 오른다(값을 고친다). 좋아하는 것이면 기분이 더 */
export function feedPet(pet: PetState, fullGain: number, nowMs: number, liked = false): void {
  const s = pet.stats;
  s.full = clamp100(s.full + fullGain);
  s.affection = clamp100(s.affection + (liked ? 4 : 2.5) * PET_OWNER_MULTS.affection);
  s.mood = clamp100(s.mood + (liked ? 12 : 5));
  pet.fedMs = nowMs;
}

/** 쓰다듬기 — 10분에 한 번 정 +2 · 기분 +4(사교성이 낮으면 덜) */
export function petPetting(pet: PetState, nowMs: number): boolean {
  const gap = nowMs - pet.lastPetMs > 10 * 60_000;
  if (gap) {
    pet.stats.affection = clamp100(pet.stats.affection + 2 * (1 + pet.personality.social * 0.3) * PET_OWNER_MULTS.affection);
    pet.stats.mood = clamp100(pet.stats.mood + 4);
  }
  pet.lastPetMs = nowMs;
  return gap;
}

// ── 욕구 점수(효용 AI) ──────────────────────────────────

/** 하루 활동 곡선(0 ~ 1) — 고양이 박명성(새벽 5 ~ 7시 · 저녁 18 ~ 21시) · 강아지 주행성 */
export function petActivityCurve(species: 'cat' | 'dog', hour: number): number {
  const bump = (c: number, w: number): number => { const d = Math.min(Math.abs(hour - c), 24 - Math.abs(hour - c)); return Math.exp(-(d * d) / (2 * w * w)); };
  if (species === 'cat') return clamp(0.18 + 0.8 * Math.max(bump(6, 1.3), bump(19.5, 1.6)) + 0.12 * bump(23.5, 1.5), 0, 1);
  return clamp(0.12 + 0.75 * bump(8, 2) + 0.55 * bump(13, 2.6) + 0.7 * bump(18, 2.2), 0, 1);
}

/**
 * 행동마다 점수 — 높을수록 지금 하고 싶다. 같은 일을 하고 있으면 조금 더(급히 바꾸지 않게).
 * 점수는 0 이상 · 못 하는 일(그릇 없음 등)은 0.
 */
export function scorePetActions(pet: PetState, ctx: PetContext, nowMs: number): PetActionScore[] {
  const breed = PET_BREEDS[pet.breedId];
  const cat = breed.species === 'cat';
  const s = pet.stats, p = pet.personality;
  const growth = petGrowth(breed, petAgeMonths(pet, nowMs));
  const act = petActivityCurve(breed.species, ctx.hourKst);
  const tired = (100 - s.energy) / 100;          // 0 ~ 1
  const hungry = clamp((60 - s.full) / 60, 0, 1);
  const lively = clamp(act * (0.7 + 0.3 * (p.active + 1)) * (growth === 'senior' ? 0.55 : growth === 'baby' ? 1.25 : 1), 0, 1.4);
  const fond = s.affection / 100;
  const daylight = ctx.hourKst >= 9 && ctx.hourKst < 16.5;
  const thunder = ctx.weather === 'thunder';
  const rain = ctx.weather === 'rain' || thunder || ctx.weather === 'snow';
  const out: PetActionScore[] = [];
  const add = (id: PetActionId, v: number): void => { out.push({ id, score: Math.max(0, v) * (ctx.current === id ? 1.25 : 1) }); };

  add('sleep', 0.25 + tired * 1.3 + (1 - act) * 0.6 + (growth === 'senior' ? 0.35 : 0) + (growth === 'baby' ? 0.3 : 0));
  add('nap_sun', ctx.hasSunSpot && daylight && ctx.weather === 'clear' ? 0.5 + tired * 0.8 + (cat ? 0.5 : 0.2) : 0);
  add('rest_mat', ctx.hasMat ? 0.35 + tired * 0.5 + (1 - lively) * 0.3 : 0);
  add('sit', 0.4 + (1 - lively) * 0.25);
  add('wander', 0.15 + lively * 0.75);
  add('eat', ctx.hasBowlFood && s.full < 70 ? 0.4 + hungry * 1.8 : 0);
  add('beg', ctx.ownerHere && !ctx.hasBowlFood ? hungry * 2.1 : 0);
  add('follow', ctx.ownerHere ? 0.1 + fond * 0.7 * (1 + p.social * 0.6) * (cat ? 0.6 : 1.1) + (ctx.ownerSitting ? fond * 0.6 : 0) + (thunder && !cat ? 2.4 : 0) : 0);
  add('greet', ctx.ownerJustEntered ? (cat ? 0.35 : 1.6) * (0.6 + fond) * (1 + p.social * 0.5) * (1 + Math.min(1, ctx.ownerAwayMin / 240)) : 0);
  add('play', ctx.hasToy ? lively * 0.9 * (s.energy > 30 ? 1 : 0.2) : lively * 0.25 * (s.energy > 30 ? 1 : 0.2));
  add('zoomies', cat && s.energy > 45 ? Math.max(0, act - 0.6) * 1.6 * (1 + p.active * 0.5) : 0);
  add('window', ctx.hasWindow ? (rain && !thunder ? 0.9 + (cat ? 0.4 : 0) : 0.15 + lively * 0.2) : 0);
  add('hide', thunder && ctx.hasHide ? (cat ? 2.2 : 0.4) * (1 - p.social * 0.3) : 0);
  add('groom_self', cat ? 0.25 + (s.coat < 50 ? 0.3 : 0) : 0.04);
  add('stretch', ctx.current === 'sleep' || ctx.current === 'nap_sun' ? 0.5 : 0.05);
  return out.sort((a, b) => b.score - a.score);
}

/**
 * 점수에서 하나 고르기 — 가장 높은 것만 고르면 기계 같으니 위 셋 중 점수 비례로(점수 차가 크면 거의 1등).
 */
export function choosePetAction(scores: PetActionScore[], rnd: () => number = Math.random): PetActionId {
  const top = scores.filter((s) => s.score > 0).slice(0, 3);
  if (!top.length) return 'sit';
  const best = top[0]!.score;
  const w = top.map((s) => Math.pow(s.score / best, 3));
  let r = rnd() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < top.length; i++) { r -= w[i]!; if (r <= 0) return top[i]!.id; }
  return top[0]!.id;
}

/** 이 행동을 얼마나 이어 하나(ms) — 잠은 길고 우다다는 짧다 */
export function petActionDurationMs(a: PetActionId, rnd: () => number = Math.random): number {
  const r = (lo: number, hi: number): number => (lo + (hi - lo) * rnd()) * 1000;
  switch (a) {
    case 'sleep': return r(40, 110);
    case 'nap_sun': return r(35, 90);
    case 'rest_mat': return r(20, 50);
    case 'sit': return r(6, 16);
    case 'wander': return r(3, 8);
    case 'eat': return r(5, 8);
    case 'beg': return r(5, 9);
    case 'follow': return r(10, 25);
    case 'greet': return r(4, 7);
    case 'play': return r(6, 14);
    case 'zoomies': return r(4, 8);
    case 'window': return r(20, 60);
    case 'hide': return r(25, 70);
    case 'groom_self': return r(5, 10);
    case 'stretch': return r(1.6, 2.4);
  }
}

/** 이 아이를 들일 수 있는 길인가 */
export function breedHasRoute(breedId: PetBreedId, route: PetRoute): boolean {
  return PET_BREEDS[breedId].routes.includes(route);
}
