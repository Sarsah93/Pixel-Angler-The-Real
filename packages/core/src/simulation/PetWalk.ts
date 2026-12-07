/**
 * @file PetWalk.ts
 * @description 368차 — 산책 동행: 목줄 · 풀어 주기 · 하루 산책 · 배변 · 냄새 찾기(바람) · 다른 개와 인사 · 텃밭 지키기
 *
 * 사용자 결정(368 묻기 — 2026-12-07):
 *  - 산책 방식 = 「목줄 + 해변 · 공원에서만 풀어 주기」. 평소엔 목줄(2m)로 곁을 따라오고,
 *    모래밭(`sand`) · 풀밭(`grass`)에서만 풀어 공 던지기를 한다. 멀어지면 부른다(부르면 오는지는 정 · 훈련).
 *  - 냄새 찾기 넷 다 — 숨은 해루질 · 산나물 자리 · **실제 바람 방향**(바람이 불어오는 쪽 냄새만) · 이야기 물건 찾기 · 바닥에 떨어진 물건.
 *  - 텃밭 위협 = 새(낮 · 익은 열매) · 고라니(사철 — 겨울엔 시금치 · 마늘 싹) · 멧돼지(봄 ~ 초겨울) · 밤 도둑(드묾). 개가 지킨다(`petGuardStrength` — 허가 받은 핏불이 가장 세다).
 *    개가 없으면 허수아비 · 울타리 그물이 조금 막는다.
 *  - 산책 요소 넷 다 — 배변봉투(안 치우면 본 이웃의 정이 준다) · 산책이 몸을 바꾼다(하루 걸은 거리 → 기운 · 기분 · 정,
 *    거른 날은 기분이 내리고 살이 찐다 · 큰 개 · 보더콜리는 더 걸어야 한다) · 다른 개와 인사(사교성대로) ·
 *    핏불은 입마개 · 짧은 줄 — 경계하던 이웃 곁을 지나면 그 이웃의 정이 천천히 오른다(367 남은 것).
 *
 * 거리는 지도 미터다(1칸 = 5m). 그림 · 따라가기 · 공 · 판정 반경의 px 환산은 클라이언트가 한다.
 * 이 파일은 데이터와 판정만.
 */
import type { HarnessShape, HarnessSize, PetSizeClass, PetState, PetWalkLog } from '../types/Pets.js';
import type { FarmCellState } from '../types/Farming.js';
import { PET_BREEDS } from '../db-schema/PetDatabase.js';
import { kstDayIndex, kstMonthOf } from './FarmSim.js';
import { PET_OWNER_MULTS, petAgeMonths, petWeightKg } from './PetSim.js';

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

function hash32(n: number, salt: number): number {
  let t = (Math.imul(n | 0, 0x9e3779b1) ^ Math.imul(salt | 0, 0x85ebca6b)) >>> 0;
  t = Math.imul(t ^ (t >>> 16), 0x7feb352d);
  t = Math.imul(t ^ (t >>> 15), 0x846ca68b);
  return (t ^ (t >>> 16)) >>> 0;
}
/** 문자열 해시(FNV-1a) — 고장 · 구획 · 일감 씨 */
export function walkHashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
const u01 = (h: number): number => h / 4294967296;

// ── 목줄 · 입마개 · 풀어 주기 ─────────────────────────────

/** 목줄 길이(m) — 보통 2m · 맹견은 짧은 줄(법 — 2m 이내 · 우리는 1.2m) */
export const LEASH_M = { normal: 2, short: 1.2 } as const;
/** 목줄 · 입마개 · 배변봉투 아이템 id(클라이언트 `data/PetItems.ts`가 같은 id로 판다) */
export const PET_LEASH_ID = 'pet_leash';
export const PET_MUZZLE_ID = 'pet_muzzle';
export const PET_POOP_BAGS_ID = 'pet_poop_bags';
/** 풀어 줄 수 있는 땅(해변 모래 · 공원 풀밭) */
export const OFF_LEASH_TERRAINS: readonly string[] = ['sand', 'grass'];
/** 풀어 둔 개가 이만큼(m) 멀어지면 주인이 부른다 */
export const OFF_LEASH_RANGE_M = 40;
/** 공을 던지는 거리(m) */
export const FETCH_THROW_M = 25;

export function leashLengthM(pet: PetState): number {
  return PET_BREEDS[pet.breedId].dangerous ? LEASH_M.short : LEASH_M.normal;
}
/** 밖에서 입마개를 써야 하는가(맹견 — 허가를 받아도 밖에서는 늘) */
export function needsMuzzle(pet: PetState): boolean { return !!PET_BREEDS[pet.breedId].dangerous; }

/** 산책을 나갈 수 있는가 — 강아지 · 목줄 · (맹견) 입마개 · 아프지 않음 */
export function canStartWalk(pet: PetState | null, has: { leash: boolean; muzzle: boolean }): { ok: boolean; whyKo?: string } {
  if (!pet) return { ok: false, whyKo: '함께 걸을 강아지가 없다.' };
  if (PET_BREEDS[pet.breedId].species !== 'dog') return { ok: false, whyKo: '고양이는 집이 제일 좋다.' };
  if (!has.leash) return { ok: false, whyKo: '목줄이 있어야 데리고 나갈 수 있다.' };
  if (needsMuzzle(pet) && !has.muzzle) return { ok: false, whyKo: '밖에서는 입마개를 씌워야 한다.' };
  if (pet.sick && !pet.sick.diagnosed) return { ok: false, whyKo: '아파 보인다. 오늘은 쉬게 하자.' };
  return { ok: true };
}

// ── 하네스 (368(2)) ─────────────────────────────────
// 사용자 결정(2026-12-07): 목줄 말고 하네스 세 가지 — Y자 · H자 · 조끼형 · 효과는 「몸집에 맞게만」.
// 줄(목줄 아이템)은 그대로 있어야 한다 — 하네스는 줄을 거는 자리(등)가 바뀔 뿐이다.

export const HARNESS_SHAPES: readonly HarnessShape[] = ['y', 'h', 'vest'];
export const HARNESS_SIZES: readonly HarnessSize[] = ['S', 'M', 'L'];
/** 몸무게(kg) 경계 — S는 7kg 미만 · M은 18kg 미만 · L은 그 위(시판 하네스 치수표 언저리) */
export const HARNESS_KG: Readonly<Record<HarnessSize, number>> = { S: 7, M: 18, L: Infinity };
export const HARNESS_SHAPE_KO: Readonly<Record<HarnessShape, string>> = { y: 'Y자 하네스', h: 'H자 하네스', vest: '조끼 하네스' };

export function harnessItemId(shape: HarnessShape, size: HarnessSize): string { return `pet_harness_${shape}_${size.toLowerCase()}`; }
export function parseHarnessItem(id: string): { shape: HarnessShape; size: HarnessSize } | null {
  const m = /^pet_harness_(y|h|vest)_(s|m|l)$/.exec(id);
  return m ? { shape: m[1] as HarnessShape, size: m[2]!.toUpperCase() as HarnessSize } : null;
}
/** 이 아이에게 맞는 하네스 몸집(지금 몸무게 — 자라면 바뀐다) */
export function harnessSizeFor(pet: PetState, nowMs: number): HarnessSize {
  const kg = petWeightKg(PET_BREEDS[pet.breedId], petAgeMonths(pet, nowMs), pet.uid);
  return kg < HARNESS_KG.S ? 'S' : kg < HARNESS_KG.M ? 'M' : 'L';
}
export function harnessFits(pet: PetState, size: HarnessSize, nowMs: number): boolean { return harnessSizeFor(pet, nowMs) === size; }

/** 여기서 풀어 줄 수 있는가 */
export function canUnleash(pet: PetState, terrain: string | null | undefined): { ok: boolean; whyKo?: string } {
  if (PET_BREEDS[pet.breedId].dangerous) return { ok: false, whyKo: '밖에서는 늘 목줄을 매야 한다.' };
  if (!terrain || !OFF_LEASH_TERRAINS.includes(terrain)) return { ok: false, whyKo: '모래밭이나 풀밭에서만 풀어 준다.' };
  if (pet.stats.affection < 30) return { ok: false, whyKo: '아직 불러도 안 올 것 같다.' };
  return { ok: true };
}

/** 불렀을 때 오는가(정 · 앉아 · 기다려 숙련) */
export function recallChance(pet: PetState): number {
  return clamp(0.45 + (pet.stats.affection / 100) * 0.35 + (pet.training.sit / 100) * 0.08 + (pet.training.wait / 100) * 0.15, 0.35, 0.97);
}

// ── 하루 산책(몸이 바뀐다) ─────────────────────────────

/** 하루에 걸어야 하는 거리(m — 지도 미터) — 몸집 · 품종 · 활발함 */
const WALK_NEED_BY_SIZE: Readonly<Record<PetSizeClass, number>> = { toy: 1500, small: 2500, medium: 4000, large: 6000 };
/** 일하던 품종(보더콜리 · 진돗개)은 더 걸어야 한다 */
const WORKING_BREEDS = new Set(['dog_bordercollie', 'dog_jindo_white', 'dog_jindo_yellow']);

export function walkNeedM(pet: PetState): number {
  const b = PET_BREEDS[pet.breedId];
  if (b.species !== 'dog') return 0;
  let m = WALK_NEED_BY_SIZE[b.size] * (WORKING_BREEDS.has(b.id) ? 1.4 : 1) * (1 + 0.25 * pet.personality.active);
  return Math.round(m / 100) * 100;
}

export function newWalkLog(day: number): PetWalkLog { return { day, m: 0, poops: 0, metStreak: 0, missedStreak: 0, fat: 0 }; }

/** 날이 바뀌었으면 지난 날을 매듭짓는다 — 게임을 켠 날만 센다(켜지 않은 날은 거른 날이 아니다) */
export interface WalkDaySettle { met: boolean; missed: boolean }

export const WALK_FAT_STEP = { gain: 0.015, loss: 0.03, max: 0.25 } as const;

export function touchWalkDay(pet: PetState, nowMs: number): WalkDaySettle | null {
  if (PET_BREEDS[pet.breedId].species !== 'dog') return null;
  const today = kstDayIndex(nowMs);
  const log = (pet.walk ??= newWalkLog(today));
  if (log.day === today) return null;
  const need = walkNeedM(pet);
  // 들인 날은 거른 날로 치지 않는다
  const firstDay = log.day <= pet.adoptedDay;
  const met = log.m >= need;
  if (met) {
    log.metStreak += 1; log.missedStreak = 0;
    log.fat = Math.max(0, log.fat - WALK_FAT_STEP.loss);
    pet.stats.energy = clamp(pet.stats.energy + 10, 0, 100);   // 잘 걷고 잘 자고 일어난다
  } else if (!firstDay) {
    log.missedStreak += 1; log.metStreak = 0;
    log.fat = Math.min(WALK_FAT_STEP.max, log.fat + WALK_FAT_STEP.gain);
    pet.stats.mood = clamp(pet.stats.mood - 6, 0, 100);
  }
  log.day = today; log.m = 0; log.poops = 0; log.metNoted = false;
  return { met, missed: !met && !firstDay };
}

/** 산책을 거른 날이 이어지면 집에서 기분이 처진다(`tickPet`의 moodAdj에 더한다) */
export function walkMoodAdj(pet: PetState): number {
  const s = pet.walk?.missedStreak ?? 0;
  return -Math.min(18, s * 6) + Math.min(6, (pet.walk?.metStreak ?? 0) * 2);
}

/** 살이 찐 만큼 몸무게 배율 */
export function petFatMult(pet: PetState): number { return 1 + (pet.walk?.fat ?? 0); }

/** 걸은 만큼 — 기분 · 정이 오르고 기운이 준다(그날 필요의 1.5배까지만 오른다) */
export interface WalkGain { justMet: boolean; tired: boolean }

export function addWalkDistance(pet: PetState, meters: number, nowMs: number): WalkGain {
  if (meters <= 0) return { justMet: false, tired: pet.stats.energy < 12 };
  touchWalkDay(pet, nowMs);
  const log = pet.walk!;
  const need = walkNeedM(pet);
  const before = log.m;
  log.m += meters;
  const capped = Math.max(0, Math.min(log.m, need * 1.5) - Math.min(before, need * 1.5));
  const per100 = capped / 100;
  pet.stats.mood = clamp(pet.stats.mood + per100 * 1.2, 0, 100);
  pet.stats.affection = clamp(pet.stats.affection + per100 * 0.3 * PET_OWNER_MULTS.affection, 0, 100);
  pet.stats.energy = clamp(pet.stats.energy - (meters / 100) * 0.5, 0, 100);
  let justMet = false;
  if (!log.metNoted && log.m >= need) { log.metNoted = true; justMet = true; }
  return { justMet, tired: pet.stats.energy < 12 };
}

/** 오늘 걸은 비율(0 ~ 1+) */
export function walkProgress(pet: PetState, nowMs: number): { m: number; need: number } {
  const today = kstDayIndex(nowMs);
  const m = pet.walk && pet.walk.day === today ? pet.walk.m : 0;
  return { m, need: walkNeedM(pet) };
}

// ── 배변 ───────────────────────────────────────────

/** 못 본 척 두고 가면 본 이웃의 우호도가 준다(인물 우호도 눈금 −1 ~ 1) · 이만큼 안에서 본 사람(m) · 치울 말미(ms) */
export const POOP_LEFT_AFFINITY = -0.03;
export const POOP_WITNESS_M = 30;
export const POOP_PICKUP_GRACE_MS = 30_000;
/** 배변봉투 한 묶음에 든 장 수 */
export const POOP_BAGS_PER_PACK = 30;

/** 산책 중 똥 — 50m마다 한 번 묻는다. 작은 개는 하루 한 번 · 큰 개는 두 번까지 */
export function rollPoop(pet: PetState, walkedThisOutingM: number, rnd: () => number = Math.random): boolean {
  const log = pet.walk;
  if (!log) return false;
  const size = PET_BREEDS[pet.breedId].size;
  const max = size === 'medium' || size === 'large' ? 2 : 1;
  if (log.poops >= max) return false;
  const after = log.poops === 0 ? 250 : 1600;
  if (walkedThisOutingM < after) return false;
  if (rnd() < 0.14) { log.poops += 1; return true; }
  return false;
}

// ── 냄새(바람) ──────────────────────────────────────

/**
 * 냄새가 닿는 거리(m) — 품종 재능 × 바람.
 * 바람은 「불어오는 쪽」(`windFromDeg` — 기상 관례 0 = 북 · 90 = 동). 개는 바람이 불어오는 쪽에 있는 것만 맡는다.
 * `bearingDeg` = 개에서 물건 쪽 방위(0 = 북 · 90 = 동). 바람이 약하면(0.5m/s 아래) 사방 75%.
 */
export function scentReachM(scent: number, windFromDeg: number | null | undefined, windSpeedMs: number, bearingDeg: number): number {
  const base = 12 + 38 * clamp(scent, 0, 1);
  if (windFromDeg == null || !Number.isFinite(windFromDeg) || windSpeedMs < 0.5) return base * 0.75;
  const diff = ((bearingDeg - windFromDeg) * Math.PI) / 180;
  const align = Math.cos(diff);   // 1 = 물건이 바람 불어오는 쪽에 있다
  const strong = 1 + Math.min(0.5, windSpeedMs / 20);
  return base * (align > 0 ? (0.3 + 0.7 * align) * strong : 0.3);
}

/** 방위(0 = 북 · 90 = 동) — 화면 위가 북이다(지도 북쪽 위) */
export function bearingDeg(dx: number, dy: number): number {
  return ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360;
}

/** 냄새 재능(품종) — 고양이 0 */
export function petScent(pet: PetState): number { return PET_BREEDS[pet.breedId].species === 'dog' ? PET_BREEDS[pet.breedId].scent : 0; }

/** 바닥에 떨어진 물건 — 고장 · 날마다 몇 개(같은 날 같은 고장이면 같은 자리). 동전 지갑은 돈으로 · 나머지는 가게 아이템 그대로 */
export interface LostFindDef { itemId: string; nameKo: string; weight: number }
export const LOST_FINDS: readonly LostFindDef[] = [
  { itemId: 'lost_coin_pouch', nameKo: '동전 지갑', weight: 3 },
  { itemId: 'lure_spoon_14', nameKo: '누가 떨어뜨린 스푼 루어', weight: 3 },
  { itemId: 'inv_gloves_work', nameKo: '누가 두고 간 목장갑', weight: 2 },
];
/** 그날 그 고장의 떨어진 물건 수와 씨(자리는 클라이언트가 걷는 칸에서 고른다) */
export function lostFindsOfDay(regionKey: string, nowMs: number): { seed: number; picks: LostFindDef[] } {
  const day = kstDayIndex(nowMs);
  const seed = hash32(day, walkHashStr(`lost:${regionKey}`));
  const n = 2 + (seed % 2);
  const sum = LOST_FINDS.reduce((a, f) => a + f.weight, 0);
  const picks: LostFindDef[] = [];
  for (let i = 0; i < n; i++) {
    let x = u01(hash32(seed, 0x77 + i * 131)) * sum;
    let pick = LOST_FINDS[0]!;
    for (const f of LOST_FINDS) { x -= f.weight; if (x <= 0) { pick = f; break; } }
    picks.push(pick);
  }
  return { seed, picks };
}
/** 동전 지갑에 든 돈(원) */
export function coinPouchWon(seed: number): number { return 1000 + (seed % 9) * 500; }

// ── 다른 개와 인사 ───────────────────────────────────

export type DogGreet = 'play' | 'sniff' | 'bark' | 'hide';

/** 지나는 개와 만났을 때 — 우리 아이 사교성 · 상대 사교성 · 입마개(냄새만) */
export function greetDog(pet: PetState, otherSocial: number, rnd: () => number = Math.random): { kind: DogGreet; mood: number } {
  const s = pet.personality.social + 0.4 * otherSocial + (rnd() - 0.5) * 0.6;
  let kind: DogGreet = s > 0.7 ? 'play' : s > -0.1 ? 'sniff' : s > -0.6 ? 'bark' : 'hide';
  if (needsMuzzle(pet) && kind === 'play') kind = 'sniff';
  const mood = kind === 'play' ? 4 : kind === 'sniff' ? 2 : kind === 'bark' ? -1 : -2;
  pet.stats.mood = clamp(pet.stats.mood + mood, 0, 100);
  return { kind, mood };
}

// ── 경계하던 이웃 곁을 입마개 · 짧은 줄로 지나기(367 남은 것) ─────

/** 하루 한 번 · 이웃마다 우호도 +0.01 — 허가를 받았든 아니든 입마개 · 짧은 줄로 곁을 지나면 */
export const WARY_WALK_AFFINITY = 0.01;

// ── 텃밭 지키기 ──────────────────────────────────────

export type GardenRaider = 'deer' | 'boar' | 'thief';

export interface GardenRaiderDef {
  nameKo: string;
  /** 오는 달 */
  months: readonly number[];
  /** 하룻밤 오는 확률(들의 밭 · 막는 것 없음) */
  nightly: number;
  /** 해치는 칸 수 */
  cells: readonly [number, number];
  /** 칸마다 줄어드는 섬(입모) */
  standLoss: readonly [number, number];
  /** 익은 칸만(도둑) */
  ripeOnly?: boolean;
  /** 울타리 그물 · 허수아비가 막는 배율 */
  fence: number;
  scare: number;
  /** 개가 쫓는 몫(× 지키기 세기) */
  guard: number;
}

export const GARDEN_RAIDERS: Readonly<Record<GardenRaider, GardenRaiderDef>> = {
  deer: { nameKo: '고라니', months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], nightly: 0.05, cells: [1, 3], standLoss: [0.3, 0.55], fence: 0.15, scare: 0.7, guard: 0.85 },
  boar: { nameKo: '멧돼지', months: [4, 5, 6, 7, 8, 9, 10, 11, 12], nightly: 0.02, cells: [2, 4], standLoss: [0.5, 0.85], fence: 0.45, scare: 0.85, guard: 0.85 },
  thief: { nameKo: '밤 도둑', months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], nightly: 0.008, cells: [1, 2], standLoss: [0.5, 0.7], ripeOnly: true, fence: 0.7, scare: 1, guard: 0.9 },
};

/** 밭의 형편 */
export interface GardenGuardCtx {
  /** 들 기운(0 = 집 안 · 0.5 = 마을 마당 · 1 = 빌린 들밭) */
  rural: number;
  /** 지키는 개(0 ~ 1 — `petGuardStrength`) · 0이면 없음 */
  guard: number;
  fence: boolean;
  scarecrow: boolean;
}

/** 그 밤 그 짐승이 올 확률(쫓기 전) */
export function raidChance(kind: GardenRaider, ctx: GardenGuardCtx, month: number): number {
  const d = GARDEN_RAIDERS[kind];
  if (!d.months.includes(month) || ctx.rural <= 0) return 0;
  // 도둑은 들보다 마을 밭이 덜 위험하지 않다(사람이 오간다) — 들 기운을 덜 탄다
  const rural = kind === 'thief' ? 0.5 + 0.5 * ctx.rural : ctx.rural;
  return d.nightly * rural * (ctx.fence ? d.fence : 1) * (ctx.scarecrow ? d.scare : 1);
}

export interface GardenRaidRoll { kind: GardenRaider; chased: boolean }

/** 그 밤(KST 날) 그 구획 — 온 것 하나(없으면 null) · 개가 쫓았는가 */
export function rollGardenRaid(day: number, salt: number, ctx: GardenGuardCtx, month: number): GardenRaidRoll | null {
  const order: GardenRaider[] = ['boar', 'deer', 'thief'];
  for (let i = 0; i < order.length; i++) {
    const kind = order[i]!;
    const p = raidChance(kind, ctx, month);
    if (p <= 0) continue;
    if (u01(hash32(day, salt ^ (0x3a1 + i * 7919))) < p) {
      const stop = clamp(ctx.guard, 0, 1) * GARDEN_RAIDERS[kind].guard;
      return { kind, chased: u01(hash32(day, salt ^ (0x5c7 + i * 104729))) < stop };
    }
  }
  return null;
}

/** 익었다고 보는 칸(새 · 도둑) */
export function cellRipe(c: FarmCellState): boolean { return !!c.cropId && (c.growth >= 0.75 || c.picks > 0); }

/** 짐승 · 도둑이 해친 칸 — 섬을 줄인다(칸 번호 목록) */
export function applyGardenRaid(kind: GardenRaider, cells: FarmCellState[], day: number, salt: number): number[] {
  const d = GARDEN_RAIDERS[kind];
  const pool = cells.map((c, i) => ({ c, i })).filter(({ c }) => !!c.cropId && !c.process && (d.ripeOnly ? cellRipe(c) : c.growth > 0.05));
  if (!pool.length) return [];
  const h = hash32(day, salt ^ 0x9d1);
  const n = Math.min(pool.length, d.cells[0] + (h % (d.cells[1] - d.cells[0] + 1)));
  // 칸 고르기 — 해시 순서로 섞어 앞에서 n개
  const order = pool.map((p, k) => ({ p, key: hash32(p.i, h ^ (k * 2654435761)) })).sort((a, b) => a.key - b.key).slice(0, n);
  const hit: number[] = [];
  for (const { p } of order) {
    const loss = d.standLoss[0] + u01(hash32(p.i, h)) * (d.standLoss[1] - d.standLoss[0]);
    p.c.stand = Math.max(0.05, p.c.stand * (1 - loss));
    hit.push(p.i);
  }
  return hit.sort((a, b) => a - b);
}

/** 낮의 새 — 개가 쫓고(지키기 세기) 허수아비가 겁준다. `FarmEnv.birdMult`로 넣는다 */
export function birdScareMult(guard: number, scarecrow: boolean): number {
  return (1 - 0.6 * clamp(guard, 0, 1)) * (scarecrow ? 0.7 : 1);
}

/** 매듭지은 마지막 밤(그 밤이 시작된 KST 날) — 밤은 저녁 7시 ~ 새벽 5시 · 새벽 5시가 지났으면 어젯밤까지 */
export function raidLastNight(nowMs: number): number {
  const hourKst = new Date(nowMs + 9 * 3_600_000).getUTCHours();
  return kstDayIndex(nowMs) - (hourKst >= 5 ? 1 : 2);
}

/** 밤마다 굴릴 날들(마지막으로 굴린 날 다음부터 어젯밤까지 · 최대 7밤) */
export function raidNightsToRoll(lastDay: number | undefined, nowMs: number): number[] {
  const last = raidLastNight(nowMs);
  if (lastDay === undefined) return [];
  const from = Math.max(lastDay + 1, last - 6);
  const out: number[] = [];
  for (let d = from; d <= last; d++) out.push(d);
  return out;
}
/** 그 KST 날의 달 */
export function monthOfDay(day: number): number { return kstMonthOf(day * 86_400_000 + 3_600_000); }

// ── 이야기 물건 찾기(냄새 일감) ─────────────────────────

export interface ScentJobDef {
  id: string;
  /** 잃어버린 사람 */
  npcId: string;
  /** 그 사람의 고장(데이터 지역) */
  regionKey: string;
  /** 잃은 물건(가방에 드는 일감 물건) */
  itemId: string;
  itemKo: string;
  /** 그 사람이 꺼내는 말(대화 창 — 문장마다 줄은 대화 창이 가른다) */
  askKo: string;
  /** 찾아 줬을 때 그 사람 말 */
  thanksKo: string;
  /** 사례 — 돈 · 인물 우호도(−1 ~ 1 눈금) */
  rewardWon: number;
  rewardAffinity: number;
  /** 그 사람 자리에서 물건까지(칸) — 이만큼 떨어진 걷는 칸에 둔다 */
  distTiles: readonly [number, number];
}

export const SCENT_JOBS: readonly ScentJobDef[] = [
  {
    id: 'scent_keys', npcId: 'mun_pilgu', regionKey: 'sokcho_v2', itemId: 'quest_scent_keys', itemKo: '찌방 열쇠 꾸러미',
    askKo: '어제 저녁에 방파제 쪽에서 바람 쐬다가 열쇠를 흘렸나 봐요. 찌방 열쇠가 그 꾸러미에 다 달려 있어서요. 개가 코가 좋다던데, 혹시 지나가다 보이면요.',
    thanksKo: '이거다, 이거! 꾸러미 끝에 매단 작은 찌까지 그대로네요. 덕분에 오늘 가게 문을 엽니다.',
    rewardWon: 20000, rewardAffinity: 0.06, distTiles: [14, 26],
  },
  {
    id: 'scent_ring', npcId: 'okseon', regionKey: 'sokcho_v2', itemId: 'quest_scent_ring', itemKo: '은가락지',
    askKo: '장갑 벗다가 가락지가 빠졌는지, 손이 허전하네요. 우리 양반이 처음 사 준 거라. 어디서 빠졌는지 짐작도 안 가요.',
    thanksKo: '아이고, 이걸 어떻게 찾았어요. 손가락에 다시 끼니까 이제야 내 손 같네요. 저 녀석한테 생선 대가리라도 하나 주고 싶네.',
    rewardWon: 15000, rewardAffinity: 0.08, distTiles: [10, 22],
  },
  {
    id: 'scent_knife', npcId: 'tak_mansu', regionKey: 'sokcho_v2', itemId: 'quest_scent_knife', itemKo: '대나무 깎는 칼',
    askKo: '공방 칼을 하나 잃었다. 대나무 마디 다듬는 작은 칼이다. 손에 익은 거라 새로 사면 손이 안 맞아.',
    thanksKo: '…그래, 이 칼이다. 손잡이 닳은 자리가 내 손바닥이야. 고맙다. 그 녀석 코가 내 눈보다 낫구나.',
    rewardWon: 25000, rewardAffinity: 0.06, distTiles: [16, 30],
  },
];

export function scentJob(id: string): ScentJobDef | undefined { return SCENT_JOBS.find((j) => j.id === id); }

/** 일감 진행 — 아직 · 맡음(물건이 바닥에) · 주움 · 끝 */
export type ScentJobStage = 'active' | 'found' | 'done';

/** 그 사람이 지금 꺼낼 일감(강아지가 집에 온 지 2일 뒤부터 · 하나씩 · 끝낸 뒤 4일 쉼) */
export function offerableScentJob(npcId: string, jobs: Readonly<Record<string, { stage: ScentJobStage; day: number }>>, dogAdoptedDay: number | null, nowMs: number): ScentJobDef | null {
  if (dogAdoptedDay == null) return null;
  const today = kstDayIndex(nowMs);
  if (today - dogAdoptedDay < 2) return null;
  const st = Object.values(jobs);
  if (st.some((j) => j.stage !== 'done')) return null;
  const lastDone = st.reduce((a, j) => Math.max(a, j.day), -1);
  if (lastDone >= 0 && today - lastDone < 4) return null;
  const next = SCENT_JOBS.find((j) => !jobs[j.id]);
  return next && next.npcId === npcId ? next : null;
}

/** 일감 물건 자리 고르기 씨(같은 일감 · 같은 날이면 같은 자리) */
export function scentJobSeed(jobId: string, acceptedDay: number): number { return hash32(acceptedDay, walkHashStr(jobId)); }
