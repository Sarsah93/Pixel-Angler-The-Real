/**
 * @file PetClinic.ts
 * @description 366차 — 동물병원(보호소 겸) 규칙: 병이 생기는 확률 · 진료 · 약 · 값 · 보호소 주간 목록 · 첫 강아지 구조 공고 · 맡기는 이웃
 *
 * 사용자 결정(366 묻기 두 묶음 — `.agents/PET_SPEC.md` §5):
 *  - 병원이 보호소를 겸한다(지자체 위탁 동물보호센터) — 지역마다 건물 하나.
 *  - 병은 돌봄에 따라 생긴다 — 배탈(날것 · 상한 것 · 과식) · 피부병(털 상태 · 목욕 거름 · 화장실 방치).
 *    진료를 받으면 약을 주고, 하루 한 번 며칠 먹이면 낫는다. 안 먹이면 오래 간다(저절로 낫는 데 배탈 사흘 · 피부병 이레).
 *  - 값은 실제 시세에 가깝게 — 진료 1만 5천 · 약 하루치 3천 · 입양비 10만(예방접종 · 중성화 · 동물 등록 포함).
 *  - 보호소 목록은 고장마다 일주일(KST 월요일)마다 바뀐다 — 공고 기간이 지난 아이만 오른다 · 봄 · 가을엔 새끼 고양이가 많다 ·
 *    바닷가 시골 고장은 진돗개가 많고 큰 도시는 작은 개가 섞인다 · 늦은 품종은 오르지 않는다(367 이야기).
 *  - 첫 강아지 = 속초 방파제에 묶여 버려진 황구 새끼 → 병원에 맡김 → 주인 찾기 공고 10일 → 입양(무료).
 *  - 맡기는 이웃 = 병원 수의사(새 인물) · 탁새벽네 공방 · 서귀포 해녀 모녀(기존 인물).
 */
import type { PetBreedId, PetSickness, PetSpecies, PetState, RescueDogState, ShelterAnimal } from '../types/Pets.js';
import { PET_BREEDS } from '../db-schema/PetDatabase.js';
import { kstDayIndex } from './FarmSim.js';
import { PET_SICK_SELF_HEAL_MS } from './PetSim.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

// ── 값 ─────────────────────────────────────────────────

/** 병원 값(원) — 실제 동네 동물병원 시세 언저리 */
export const VET_PRICES = {
  /** 진료(진찰 · 처방) */
  exam: 15_000,
  /** 약 하루치 */
  medPerDay: 3_000,
  /** 보호소 입양비(예방접종 · 중성화 · 동물 등록 포함) */
  adoption: 100_000,
  /** 예방접종(집에 있던 아이가 아직 안 맞았으면) */
  vaccine: 30_000,
} as const;

/** 병마다 약을 먹일 날 수 */
export const PET_MED_DAYS: Readonly<Record<PetSickness, number>> = { tummy: 2, skin: 5 };

/** 병 이름(사람 말) */
export const PET_SICK_NAME_KO: Readonly<Record<PetSickness, string>> = { tummy: '배탈', skin: '피부병' };

// ── 병이 생기는 확률 ──────────────────────────────────────

/** 상한 먹이 · 과식으로 배탈이 날 확률(한 번 먹을 때) */
export function tummyChanceOfMeal(o: { raw?: boolean; stale?: boolean; overfull?: boolean }): number {
  let p = 0;
  if (o.raw) p += 0.08;
  if (o.stale) p += 0.25;
  if (o.overfull) p += 0.1;
  return Math.min(0.6, p);
}

/**
 * 피부병이 생길 확률(시간당) — 털 상태가 나쁠수록 · 목욕을 오래 거를수록 · 화장실을 오래 둘수록 오른다.
 * 잘 돌보면(털 50 이상 · 목욕 열흘 안 · 화장실 깨끗) 0이다.
 */
export function skinSickChancePerHour(pet: PetState, toiletLevel: number, nowMs: number): number {
  if (pet.sick) return 0;
  let p = 0;
  const coat = pet.stats.coat;
  if (coat < 30) p += 0.003;
  if (coat < 15) p += 0.006;
  const lastBath = pet.lastBathMs ?? pet.lastGroomMs ?? 0;
  if (nowMs - lastBath > 14 * DAY) p += 0.0015;
  if (toiletLevel >= 3) p += 0.002;
  return p;
}

/** 시간이 흐르는 동안 피부병에 걸렸는가(굴림) */
export function rollSkinSick(pet: PetState, toiletLevel: number, dtMs: number, nowMs: number, rnd: () => number = Math.random): boolean {
  const pH = skinSickChancePerHour(pet, toiletLevel, nowMs);
  if (pH <= 0 || dtMs <= 0) return false;
  const p = 1 - Math.pow(1 - pH, dtMs / HOUR);
  if (rnd() >= p) return false;
  pet.sick = { kind: 'skin', sinceMs: nowMs };
  return true;
}

// ── 진료 · 약 ────────────────────────────────────────────

/** 진료 결과 */
export interface VetExamResult {
  /** 병이 있었는가 */
  sick: PetSickness | null;
  /** 약 일수(병이 있으면) */
  medDays: number;
  /** 낼 값(진료 + 약 + 접종) */
  cost: number;
  /** 예방접종도 했는가 */
  vaccinated: boolean;
  /** 수의사의 말(사람 말 · 한 줄씩) */
  linesKo: string[];
}

/**
 * 진료 — 병이면 약을 처방하고 첫날 약은 병원에서 먹인다. 접종이 안 됐으면 함께 맞힌다 · 등록도 해 준다.
 * `costMult` — 367차 맹견 책임보험(진료 · 약값 반 · 접종은 제값).
 */
export function examPet(pet: PetState, nowMs: number, costMult = 1): VetExamResult {
  const lines: string[] = [];
  let cost = Math.round(VET_PRICES.exam * costMult);
  let medDays = 0;
  const sick = pet.sick?.kind ?? null;
  if (pet.sick) {
    medDays = PET_MED_DAYS[pet.sick.kind];
    pet.sick.diagnosed = true;
    pet.sick.medsLeft = medDays - 1;
    pet.sick.medDay = kstDayIndex(nowMs);
    cost += Math.round(VET_PRICES.medPerDay * medDays * costMult);
    lines.push(pet.sick.kind === 'tummy' ? '속이 좀 탈이 났네요. 먹은 게 안 맞았나 봐요.' : '피부가 붉게 올라왔어요. 털 관리를 조금 더 해 주세요.');
    lines.push(medDays > 1 ? `약은 오늘 먹였어요. 내일부터 하루 한 번씩 ${medDays - 1}일 더 주세요.` : '약은 오늘 먹였어요.');
    if (pet.sick.medsLeft <= 0) pet.sick = null;
  } else {
    lines.push('어디 아픈 데는 없네요. 건강해요.');
  }
  let vaccinated = false;
  if (!pet.vaccinated) {
    pet.vaccinated = true; vaccinated = true;
    cost += VET_PRICES.vaccine;
    lines.push('예방접종도 오늘 같이 했어요.');
  }
  if (!pet.registered) { pet.registered = true; lines.push('동물 등록도 해 두었어요.'); }
  return { sick, medDays, cost, vaccinated, linesKo: lines };
}

/** 오늘 약을 먹일 수 있나(처방받았고 · 남았고 · 오늘 아직) */
export function canGiveMed(pet: PetState, nowMs: number): boolean {
  const s = pet.sick;
  return !!s && !!s.diagnosed && (s.medsLeft ?? 0) > 0 && s.medDay !== kstDayIndex(nowMs);
}

/** 약 먹이기 — 다 먹으면 낫는다 · @returns 나았는가 */
export function givePetMed(pet: PetState, nowMs: number): boolean {
  if (!canGiveMed(pet, nowMs)) return false;
  const s = pet.sick!;
  s.medsLeft = (s.medsLeft ?? 1) - 1;
  s.medDay = kstDayIndex(nowMs);
  if (s.medsLeft <= 0) { pet.sick = null; return true; }
  return false;
}

/** 약 없이 저절로 나을 때까지 남은 시간(ms) */
export function sickSelfHealLeftMs(pet: PetState, nowMs: number): number {
  if (!pet.sick) return 0;
  return Math.max(0, pet.sick.sinceMs + PET_SICK_SELF_HEAL_MS[pet.sick.kind] - nowMs);
}

// ── 보호소 주간 목록 ─────────────────────────────────────

/** KST 월요일로 시작하는 주 번호(1970-01-01은 목요일) */
export function kstWeekIndex(nowMs: number): number {
  return Math.floor((kstDayIndex(nowMs) + 3) / 7);
}

/** 큰 도시 고장(작은 개가 섞인다) */
const CITY_REGIONS = new Set(['busan_gamcheon', 'busan_baegunpo', 'ulsan', 'yeosu_city', 'jeju_city', 'jeju_seogwipo', 'incheon_yeonan', 'pohang_guryongpo']);

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** 씨앗 난수(mulberry32) */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickWeighted<T>(rows: readonly (readonly [T, number])[], rnd: () => number): T {
  const sum = rows.reduce((a, r) => a + r[1], 0);
  let x = rnd() * sum;
  for (const [v, w] of rows) { x -= w; if (x <= 0) return v; }
  return rows[rows.length - 1]![0];
}

const SHELTER_NOTES_KO: readonly string[] = [
  '항구 창고 옆에서 구조됐어요.',
  '시장 골목에서 혼자 울고 있었대요.',
  '주인이 이사 가면서 두고 갔어요.',
  '방파제 입구에서 발견됐어요.',
  '어선 그물 창고에 숨어 있었어요.',
  '공사장 근처에서 데려왔어요.',
  '할머니가 돌아가시고 남겨졌어요.',
  '비 오는 날 버스 정류장에 있었어요.',
];

/**
 * 그 주 · 그 고장의 보호소 목록(2 ~ 4마리) — 같은 주 · 같은 고장이면 언제 봐도 같다.
 * 늦은 품종은 오르지 않는다. 이미 들인 아이(`taken`)는 뺀다.
 */
export function shelterRoster(regionKey: string, nowMs: number, taken: readonly string[] = []): ShelterAnimal[] {
  const week = kstWeekIndex(nowMs);
  const rnd = seededRandom(hashStr(`${regionKey}#${week}`));
  const month = new Date(nowMs + 9 * HOUR).getUTCMonth() + 1;
  const kittenSeason = (month >= 3 && month <= 5) || (month >= 9 && month <= 10);
  const city = CITY_REGIONS.has(regionKey);
  const catRows: (readonly [PetBreedId, number])[] = [['cat_cheese', 3], ['cat_mackerel', 4], ['cat_tuxedo', 2], ['cat_calico', 2]];
  const dogRows: (readonly [PetBreedId, number])[] = city
    ? [['dog_jindo_white', 2], ['dog_jindo_yellow', 2], ['dog_maltese', 2], ['dog_poodle', 2], ['dog_pomeranian', 1.5], ['dog_schnauzer', 1.5], ['dog_corgi', 0.6]]
    : [['dog_jindo_white', 4], ['dog_jindo_yellow', 5], ['dog_maltese', 0.8], ['dog_poodle', 0.6], ['dog_schnauzer', 0.6], ['dog_corgi', 0.3]];
  const n = 2 + Math.floor(rnd() * 3);
  const out: ShelterAnimal[] = [];
  for (let i = 0; i < n; i++) {
    const cat = rnd() < (kittenSeason ? 0.6 : 0.45);
    const breedId = pickWeighted(cat ? catRows : dogRows, rnd);
    const breed = PET_BREEDS[breedId];
    const baby = rnd() < (cat && kittenSeason ? 0.7 : 0.35);
    const ageMonths = baby ? 2 + Math.floor(rnd() * 3) : 8 + Math.floor(rnd() * (breed.species === 'cat' ? 70 : 90));
    const sex: 'm' | 'f' = breed.femaleOnly ? 'f' : rnd() < 0.5 ? 'm' : 'f';
    const id = `sh_${regionKey}_${week}_${i}`;
    const tagNo = `${(week % 100).toString().padStart(2, '0')}-${(100 + Math.floor(rnd() * 900))}`;
    const noteKo = SHELTER_NOTES_KO[Math.floor(rnd() * SHELTER_NOTES_KO.length)]!;
    if (taken.includes(id)) continue;
    out.push({ id, breedId, sex, ageMonths, tagNo, noteKo });
  }
  return out;
}

// ── 첫 강아지 — 구조 · 공고 ──────────────────────────────

/** 주인 찾기 공고 기간(실제 동물보호법 — 공고 10일) */
export const RESCUE_NOTICE_DAYS = 10;
/** 첫 강아지 품종 · 나이 */
export const RESCUE_DOG_BREED: PetBreedId = 'dog_jindo_yellow';
export const RESCUE_DOG_AGE_MONTHS = 3;

export function newRescueDog(): RescueDogState { return { stage: 'none', noticeDay: 0 }; }

/** 병원에 맡겨 공고를 시작한다 */
export function startRescueNotice(st: RescueDogState, nowMs: number): void {
  if (st.stage !== 'found') return;
  st.stage = 'noticed';
  st.noticeDay = kstDayIndex(nowMs);
}

/** 공고 남은 날(0이면 입양할 수 있다) */
export function rescueNoticeDaysLeft(st: RescueDogState, nowMs: number): number {
  if (st.stage !== 'noticed') return RESCUE_NOTICE_DAYS;
  return Math.max(0, RESCUE_NOTICE_DAYS - (kstDayIndex(nowMs) - st.noticeDay));
}

// ── 맡기는 이웃 ────────────────────────────────────────

/** 맡아 주는 사람 — 병원(그 고장 · 보호 칸)과 이웃 두 집 */
export interface PetKeeperDef {
  id: string;
  /** 이름(사람 말) */
  nameKo: string;
  /** 어느 고장(데이터 지역 키) — 병원은 `vet:<고장>`이 따로 */
  regionKey: string;
  /** 맡을 수 있는 종 */
  species: readonly PetSpecies[];
  /** 이 집 식구(대화 선택지 「맡겨도 될까요?」가 뜨는 사람) */
  npcIds: readonly string[];
  /** 맡길 때 · 데려갈 때 하는 말(사람 말) */
  takeKo: string;
  giveKo: string;
}

/** 이웃 두 집(사용자 결정 — 탁새벽네 공방 · 서귀포 해녀 모녀) */
export const PET_KEEPERS: readonly PetKeeperDef[] = [
  { id: 'tak_saebyeok', nameKo: '탁새벽네 공방', regionKey: 'sokcho_v2', species: ['cat', 'dog'], npcIds: ['tak_saebyeok', 'tak_mansu'],
    takeKo: '와, 진짜 맡겨 주는 거예요? 공방 구석에 자리 만들어 줄게요!', giveKo: '벌써 데려가요? 나랑 엄청 친해졌는데.' },
  { id: 'haenyeo_family', nameKo: '해녀 모녀 집', regionKey: 'jeju_seogwipo', species: ['cat', 'dog'], npcIds: ['bu_sundeok', 'kang_haesol'],
    takeKo: '두고 가라. 마당 넓으니 심심허진 않을 거여.', giveKo: '데려가라. 밥은 잘 먹었다.' },
];

/** 이 사람이 맡아 주는 이웃 집 */
export function keeperOfNpc(npcId: string): PetKeeperDef | null {
  return PET_KEEPERS.find((k) => k.npcIds.includes(npcId)) ?? null;
}

/** 병원 맡김 키(그 고장 병원) */
export function vetKeeperId(regionKey: string): string { return `vet:${regionKey}`; }

/** 맡긴 곳 이름(사람 말) */
export function keeperNameKo(keeperId: string, regionNameKo?: (key: string) => string): string {
  if (keeperId.startsWith('vet:')) {
    const r = keeperId.slice(4);
    return `${regionNameKo ? regionNameKo(r) : r} 동물병원`;
  }
  return PET_KEEPERS.find((k) => k.id === keeperId)?.nameKo ?? '이웃집';
}

/** 맡기는 동안은 스탯이 천천히 좋아진다(돌봐 주니까) — 배부름 · 기분은 보통으로 · 정은 그대로 */
export function boardedSettle(pet: PetState): void {
  pet.stats.full = Math.max(pet.stats.full, 60);
  pet.stats.mood = Math.max(pet.stats.mood, 55);
  pet.stats.coat = Math.max(pet.stats.coat, 55);
}

/** 이동장 두 가지 — 작은 이동장(고양이 · 작은 개) · 큰 켄넬(중 · 대형견) */
export const PET_CARRIERS = {
  small: { maxKg: 9, selfKg: 1.2 },
  kennel: { maxKg: 40, selfKg: 4.5 },   // 367 — 골든 리트리버(최대 34kg)까지
} as const;
export type PetCarrierKind = keyof typeof PET_CARRIERS;

/** 그 이동장에 들어가는 몸집인가 */
export function fitsCarrier(petKg: number, kind: PetCarrierKind): boolean { return petKg <= PET_CARRIERS[kind].maxKg; }

/** 이동장에 넣은 아이의 짐 무게(kg — 이동장 무게 포함) */
export function carriedPetWeightKg(petKg: number, kind: PetCarrierKind): number {
  return Math.round((petKg + PET_CARRIERS[kind].selfKg) * 10) / 10;
}
