/**
 * @file PetCare.ts
 * @description 365차 — 반려동물 돌봄 규칙: 먹이 판정 · 한 끼 g · 놀이 · 털 손질 · 훈련 · 화장실 · 도움 효과 · 길고양이 사흘
 *
 * 사용자 결정(`.agents/PET_SPEC.md` §1 · 365 묻기 네 묶음):
 *  - 부산물은 「날것도 조금」 — 신선한 중골 살 · 혈합육은 고양이만 날로(배탈 확률이 조금) ·
 *    머리 · 껍질은 익혀서(「반려동물 생선밥」 레시피) · 뼈 · 내장 · 먹물 · 두족류는 말린다.
 *  - 사료는 무게(g)로 준다 — 한 끼 g은 몸무게대로(고양이 약 60g · 골든 리트리버 약 350g).
 *  - 훈련은 간식을 들고 명령 — 숙련대로 따른다 · 따르면 간식 · 숙련은 하루 5번까지 · 너무 자주 시키면 기분이 준다 · 고양이는 「이리 와」만.
 *  - 화장실은 먹은 만큼 더러워지고 [F]로 치운다 · 오래 두면 기분이 줄고 더 두면 밖에 실수한다.
 *  - 도움은 작게 · 정에 비례 — 배웅(그날 첫 출조 입질 최대 +4%) · 소파 쉼 피로 회복 +25% · 쥐 잡기(선반 신선도 10% 느리게 · 가끔 선물).
 */
import type { PetBreed, PetCommand, PetFoodItemLike, PetFoodVerdict, PetSpecies, PetState, StrayCatState } from '../types/Pets.js';
import { PET_BREEDS } from '../db-schema/PetDatabase.js';
import { kstDayIndex } from './FarmSim.js';
import { PET_OWNER_MULTS, PET_SICK_SELF_HEAL_MS, petAgeMonths, petWeightKg } from './PetSim.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const clamp100 = (v: number): number => clamp(v, 0, 100);

// ── 먹이 ────────────────────────────────────────────────

/**
 * 이 아이템을 줄 수 있나 — 반려동물 먹이 아이템(사료 · 간식 · 생선밥)과 손질 부산물만 따진다.
 * 판정 순서: 먹이 아이템 → 두족류 → 뼈 · 내장 → 날로 줄 수 있는 살 → 익혀야 하는 것 → 그 밖.
 */
export function petFoodVerdict(item: PetFoodItemLike, species: PetSpecies): PetFoodVerdict {
  if (item.petFood) {
    if (item.condition === 'spoiled') return { ok: false, whyKo: '상한 것은 줄 수 없다.' };
    if (item.petSpecies && item.petSpecies !== species) {
      return { ok: false, whyKo: species === 'cat' ? '강아지 먹이다. 고양이에게는 맞지 않는다.' : '고양이 먹이다. 강아지에게는 맞지 않는다.' };
    }
    return { ok: true, kind: item.petFood, liked: item.petFood !== 'kibble' };
  }
  const id = item.id;
  if (id.startsWith('inv_ceph_')) return { ok: false, whyKo: '오징어나 문어는 소화가 안 된다. 주지 말자.' };
  const bk = item.byproductKind;
  if (bk === 'spine' || bk === 'rib' || bk === 'pin' || bk === 'boneHead' || id.startsWith('inv_byp_spine') || id.startsWith('inv_byp_rib') || id.startsWith('inv_byp_pin')) {
    return { ok: false, whyKo: '뼈는 목에 걸린다. 주지 말자.' };
  }
  if (bk === 'viscera' || id.startsWith('inv_byp_guts')) return { ok: false, whyKo: '내장은 탈이 난다. 주지 말자.' };
  const rawOk = id.startsWith('inv_nakaochi_') || id.startsWith('inv_byp_chiai_');
  if (rawOk) {
    if (species !== 'cat') return { ok: false, whyKo: '날생선은 강아지에게 주지 말자. 익혀서 주자.' };
    if (item.condition && item.condition !== 'fresh' && item.condition !== 'good') return { ok: false, whyKo: '날로 주려면 싱싱해야 한다.' };
    return { ok: true, kind: 'raw_fish', raw: true, liked: true };
  }
  if (bk === 'head' || bk === 'skin' || id.startsWith('inv_byp_head') || id.startsWith('inv_byp_skin')) {
    return { ok: false, whyKo: '날로는 안 된다. 뼈를 발라 익혀서 주자.' };
  }
  return { ok: false, whyKo: '이건 먹이가 아니다.' };
}

/** 한 끼(g) — 몸무게^0.75 비례(고양이 4.5kg ≈ 60g · 골든 30kg ≈ 350g) · 5g 단위 */
export function petMealGrams(breed: PetBreed, weightKg: number): number {
  const k = breed.species === 'cat' ? 19.5 : 27.5;
  return Math.max(10, Math.round((k * Math.pow(Math.max(0.3, weightKg), 0.75)) / 5) * 5);
}

/** 이 아이의 한 끼(g) */
export function petMealGramsOf(pet: PetState, nowMs: number): number {
  const breed = PET_BREEDS[pet.breedId];
  return petMealGrams(breed, petWeightKg(breed, petAgeMonths(pet, nowMs), pet.uid));
}

/** 먹이 종류별 배부름(한 끼 · 한 개 기준) */
export const PET_FOOD_FULL: Readonly<Record<string, number>> = {
  kibble: 45,      // 한 끼 g을 다 먹었을 때
  wet: 30,         // 파우치 · 캔 하나
  treat: 6,        // 간식 하나
  fishmeal: 35,    // 생선밥 한 그릇
  raw_fish: 22,    // 중골 살 · 혈합육 한 덩이
};

/** 날것 배탈 확률 */
export const PET_RAW_TUMMY_CHANCE = 0.08;

/** 사료 g을 먹었을 때 배부름 — 한 끼 비례 */
export function kibbleFullGain(grams: number, mealGrams: number): number {
  return PET_FOOD_FULL.kibble! * clamp(grams / Math.max(1, mealGrams), 0, 1.5);
}

/** 약 없이 저절로 나았는가(366 — 배탈 사흘 · 피부병 이레) */
export function healPetOverTime(pet: PetState, nowMs: number): boolean {
  if (pet.sick && nowMs - pet.sick.sinceMs > PET_SICK_SELF_HEAL_MS[pet.sick.kind]) { pet.sick = null; return true; }
  return false;
}

// ── 놀이 · 털 손질 ─────────────────────────────────────

/** 놀이 결과(0 ~ 1 점수 — 타이밍 놀이에서) — 기분 · 정이 오르고 기운이 준다 */
export function playWithPet(pet: PetState, score01: number, nowMs: number): void {
  const q = clamp(score01, 0, 1);
  const s = pet.stats;
  s.mood = clamp100(s.mood + 6 + 16 * q);
  s.affection = clamp100(s.affection + (1 + 3 * q) * PET_OWNER_MULTS.affection);
  s.energy = clamp100(s.energy - 12 - 8 * q);
  pet.lastPlayMs = nowMs;
}

/** 놀 기운이 있나 */
export function petCanPlay(pet: PetState): boolean { return pet.stats.energy >= 25 && !pet.sick; }

export type PetGroomKind = 'brush' | 'bath' | 'nails';

/** 털 손질 간격(이보다 자주 하면 덜 듣는다) */
export const PET_GROOM_GAP: Readonly<Record<PetGroomKind, number>> = { brush: 6 * HOUR, bath: 3 * DAY, nails: 5 * DAY };

/**
 * 털 손질 결과 — `q` = 문지르기 · 헹구기 고르기(0 ~ 1) · `hurts` = 발톱을 너무 깊이 깎은 횟수.
 * 고양이는 목욕을 싫어한다(기분이 먼저 떨어지고 잘 하면 덜 떨어진다).
 */
export function groomPet(pet: PetState, kind: PetGroomKind, q01: number, nowMs: number, hurts = 0): { coatGain: number } {
  const breed = PET_BREEDS[pet.breedId];
  const q = clamp(q01, 0, 1);
  const s = pet.stats;
  const last = kind === 'brush' ? pet.lastBrushMs : kind === 'bath' ? pet.lastBathMs : pet.lastNailsMs;
  const fresh = !last || nowMs - last >= PET_GROOM_GAP[kind];
  let coatGain = 0;
  if (kind === 'brush') {
    coatGain = (fresh ? 30 : 10) * q;
    s.mood = clamp100(s.mood + (breed.species === 'cat' ? 6 : 4) * q);
    s.affection = clamp100(s.affection + 1.5 * q * PET_OWNER_MULTS.affection);
    pet.lastBrushMs = nowMs;
  } else if (kind === 'bath') {
    coatGain = (fresh ? 55 : 15) * q;
    s.mood = clamp100(s.mood + (breed.species === 'cat' ? -14 + 8 * q : -2 + 8 * q));
    if (!fresh) s.coat = clamp100(s.coat - 5);     // 너무 자주 씻기면 털이 푸석해진다
    pet.lastBathMs = nowMs;
  } else {
    s.mood = clamp100(s.mood + 3 - 8 * hurts);
    s.affection = clamp100(s.affection - 3 * hurts);
    pet.lastNailsMs = nowMs;
  }
  s.coat = clamp100(s.coat + coatGain);
  pet.lastGroomMs = nowMs;
  return { coatGain };
}

/** 발톱이 자랐나(5일) */
export function petNailsLong(pet: PetState, nowMs: number): boolean {
  return nowMs - (pet.lastNailsMs ?? pet.lastGroomMs ?? nowMs) > 5 * DAY;
}

// ── 훈련 ───────────────────────────────────────────────

/** 하루 숙련이 오르는 횟수 */
export const PET_TRAIN_DAILY_GAINS = 5;

/** 이 종이 배우는 명령 */
export function petCommandsOf(species: PetSpecies): PetCommand[] {
  return species === 'cat' ? ['come'] : ['sit', 'paw', 'wait'];
}

/** 명령의 숙련 자리(고양이 「이리 와」는 sit 자리) */
export function petCommandSkill(pet: PetState, cmd: PetCommand): number {
  return cmd === 'come' ? pet.training.sit : pet.training[cmd];
}

/** 따를 확률 — 숙련 · 기분 · 정 · 성격(활발하면 산만) */
export function petObeyChance(pet: PetState, cmd: PetCommand): number {
  const sk = petCommandSkill(pet, cmd) / 100;
  const s = pet.stats;
  const base = 0.12 + sk * 0.8 + (s.mood - 50) / 400 + (s.affection - 50) / 500 - Math.max(0, pet.personality.active) * 0.06;
  return clamp(base, 0.05, 0.97);
}

export interface PetTrainResult {
  obeyed: boolean;
  /** 숙련이 오른 만큼(0이면 오늘 다 올랐다) */
  gain: number;
  /** 너무 자주 시켜 기분이 줄었나 */
  tooMuch: boolean;
  /** 간식을 줬나(따랐을 때만) */
  treatUsed: boolean;
}

/**
 * 간식을 들고 명령 — 따르면 간식을 주고 숙련이 오른다(하루 5번까지) · 못 따르면 간식은 그대로.
 * 하루에 열 번을 넘게 시키면 시킬 때마다 기분이 준다.
 */
export function trainPet(pet: PetState, cmd: PetCommand, nowMs: number, rnd: () => number = Math.random): PetTrainResult {
  const day = kstDayIndex(nowMs);
  if (pet.trainDay !== day) { pet.trainDay = day; pet.trainGains = 0; pet.trainTries = 0; }
  pet.trainTries = (pet.trainTries ?? 0) + 1;
  const tooMuch = pet.trainTries > PET_TRAIN_DAILY_GAINS * 2;
  if (tooMuch) pet.stats.mood = clamp100(pet.stats.mood - 4);
  const obeyed = rnd() < petObeyChance(pet, cmd);
  let gain = 0;
  if (obeyed) {
    if ((pet.trainGains ?? 0) < PET_TRAIN_DAILY_GAINS) {
      const cur = petCommandSkill(pet, cmd);
      gain = Math.round(Math.max(1, 9 * (1 - cur / 115)) * PET_OWNER_MULTS.train * 10) / 10;
      const key = cmd === 'come' ? 'sit' : cmd;
      pet.training[key] = clamp100(pet.training[key] + gain);
      pet.trainGains = (pet.trainGains ?? 0) + 1;
    }
    pet.stats.affection = clamp100(pet.stats.affection + PET_OWNER_MULTS.affection);
    pet.stats.full = clamp100(pet.stats.full + PET_FOOD_FULL.treat!);
  }
  return { obeyed, gain, tooMuch, treatUsed: obeyed };
}

/** 오늘 남은 숙련 횟수 */
export function petTrainGainsLeft(pet: PetState, nowMs: number): number {
  return pet.trainDay === kstDayIndex(nowMs) ? Math.max(0, PET_TRAIN_DAILY_GAINS - (pet.trainGains ?? 0)) : PET_TRAIN_DAILY_GAINS;
}

// ── 화장실 ─────────────────────────────────────────────

/** 화장실 상태(집에 둔다) */
export interface PetToiletState {
  /** 쌓인 볼일(0 ~ 6) — 2부터 눈에 보이고 4부터 싫어한다 */
  dirt: number;
  /** 더러움이 4를 넘은 시각(실수 셈) */
  dirtySinceMs: number;
  /** 남은 모래 · 패드(치울 수 있는 횟수) — 0이면 새 봉지 · 묶음을 뜯는다 */
  supplyLeft: number;
}

export const PET_TOILET_MAX = 6;
/** 모래 한 봉지 · 패드 한 묶음으로 치울 수 있는 횟수 */
export const PET_TOILET_SUPPLY_PER_PACK: Readonly<Record<PetSpecies, number>> = { cat: 12, dog: 30 };

export function newToilet(): PetToiletState { return { dirt: 0, dirtySinceMs: 0, supplyLeft: 0 }; }

/** 먹은 만큼 볼일 — 한 끼 비 만큼 더러워진다 */
export function toiletAfterMeal(t: PetToiletState, mealFrac: number, nowMs: number): void {
  const before = t.dirt;
  t.dirt = clamp(t.dirt + clamp(mealFrac, 0, 1.5), 0, PET_TOILET_MAX);
  if (before < 4 && t.dirt >= 4) t.dirtySinceMs = nowMs;
}

/** 더러움 단계(그림) 0 깨끗 · 1 조금 · 2 많이 · 3 넘침 */
export function toiletLevel(t: PetToiletState): 0 | 1 | 2 | 3 {
  return t.dirt < 1 ? 0 : t.dirt < 2.5 ? 1 : t.dirt < 4 ? 2 : 3;
}

/** 기분 목표에서 빼는 값 */
export function toiletMoodPenalty(t: PetToiletState | null | undefined): number {
  if (!t) return 0;
  return t.dirt >= 4 ? 12 : t.dirt >= 2.5 ? 5 : 0;
}

/** 오래 둬서 밖에 실수할까(넘친 지 8시간 넘으면 켜 둔 동안 시간당 약 25%) */
export function toiletAccidentChance(t: PetToiletState, dtMs: number, nowMs: number): number {
  if (t.dirt < 4 || nowMs - t.dirtySinceMs < 8 * HOUR) return 0;
  return clamp(0.25 * (dtMs / HOUR), 0, 1);
}

/** 치우기 — 모래 · 패드를 하나 쓴다. 남은 것이 없으면 false(새 것을 뜯어야) */
export function cleanToilet(t: PetToiletState): boolean {
  if (t.supplyLeft <= 0) return false;
  t.supplyLeft -= 1;
  t.dirt = 0;
  t.dirtySinceMs = 0;
  return true;
}

// ── 물그릇 ──────────────────────────────────────────────

/** 물을 갈아 준 날이 오늘이면 기분 + · 이틀 넘게 묵으면 기분 − */
export function waterMoodBonus(waterDay: number | undefined, nowMs: number): number {
  if (waterDay == null) return -4;
  const d = kstDayIndex(nowMs) - waterDay;
  return d <= 0 ? 4 : d >= 2 ? -6 : 0;
}

// ── 도움 효과(작게 · 정에 비례) ─────────────────────────

/** 배웅을 나오는 정 */
export const PET_SENDOFF_MIN_AFFECTION = 50;

/** 배웅 입질 보탬 — 그날 첫 출조에서만 · 정 100일 때 +4% */
export function sendOffBiteBonus(affection: number): number {
  return affection >= PET_SENDOFF_MIN_AFFECTION ? 0.04 * clamp100(affection) / 100 : 0;
}

/** 소파 · 침대에서 쉴 때 곁에 있으면 피로 회복 배율(정 100일 때 +25%) */
export function petRestRecoveryMult(affection: number): number {
  return 1 + 0.25 * clamp100(affection) / 100;
}

/** 고양이가 쥐를 잡아 선반(곡식 · 말린 것) 신선도가 느려지는 배율(정 100일 때 10% 느리게) */
export function petShelfDecayMult(catAffection: number | null): number {
  return catAffection == null ? 1 : 1 - 0.1 * clamp100(catAffection) / 100;
}

/** 쥐 선물 — 하루 한 번 굴림 · 정 40부터 · 정 100일 때 30% */
export function mouseGiftChance(catAffection: number): number {
  return catAffection < 40 ? 0 : 0.3 * clamp100(catAffection) / 100;
}

// ── 길고양이(첫 고양이 이야기) ───────────────────────────

/** 들이기까지 밥을 줘야 하는 날 수(서로 다른 날) */
export const STRAY_FEED_DAYS = 3;

export function newStrayCat(): StrayCatState { return { appeared: false, fedDays: [], adopted: false }; }

export interface StrayFeedResult {
  ok: boolean;
  /** 오늘 이미 줬다 */
  already: boolean;
  /** 서로 다른 날 몇 번째 밥인가 */
  dayCount: number;
  /** 들어올 날(사흘째) */
  adopt: boolean;
}

/** 길고양이에게 밥 — 하루 한 번만 센다 */
export function feedStrayCat(st: StrayCatState, nowMs: number): StrayFeedResult {
  const day = kstDayIndex(nowMs);
  if (st.adopted || !st.appeared) return { ok: false, already: false, dayCount: st.fedDays.length, adopt: false };
  if (st.fedDays.includes(day)) return { ok: false, already: true, dayCount: st.fedDays.length, adopt: false };
  st.fedDays.push(day);
  const n = st.fedDays.length;
  return { ok: true, already: false, dayCount: n, adopt: n >= STRAY_FEED_DAYS };
}

/** 길고양이가 얼마나 가까이 오나(0 = 멀리 물러섬 · 1 = 다리에 비빔) — 밥 준 날 수대로 */
export function strayTrust(st: StrayCatState): number {
  return clamp(st.fedDays.length / STRAY_FEED_DAYS, 0, 1);
}

/** 오늘 이미 밥을 줬나 */
export function strayFedToday(st: StrayCatState, nowMs: number): boolean {
  return st.fedDays.includes(kstDayIndex(nowMs));
}
