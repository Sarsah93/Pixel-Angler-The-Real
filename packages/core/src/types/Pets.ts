/**
 * @file Pets.ts
 * @description 364차 — 반려동물(고양이 · 강아지) 타입 — 품종 · 몸틀 · 무늬 · 상태 · 행동
 *
 * 정본 계획서 `.agents/PET_SPEC.md`(사용자 결정 2026-12-06).
 *  - 고양이 한 마리 + 강아지 한 마리까지. 교체하면 앞 아이는 이웃에게 맡긴다(버리지 않는다).
 *  - 스탯 다섯(배부름 · 정 · 기분 · 기운 · 털 상태) — 켜 둔 동안만 흐른다.
 *  - 나이는 실제 하루(KST 날짜) = 1개월 · 10살부터 노령(떠나지 않는다).
 *  - 행동은 욕구 점수로 고른다(`simulation/PetSim.ts`).
 */

export type PetSpecies = 'cat' | 'dog';

export type PetBreedId =
  | 'cat_cheese' | 'cat_mackerel' | 'cat_tuxedo' | 'cat_calico'
  | 'cat_russianblue' | 'cat_ragdoll' | 'cat_scottishfold' | 'cat_abyssinian' | 'cat_bengal' | 'cat_siamese'
  | 'dog_jindo_white' | 'dog_jindo_yellow' | 'dog_corgi' | 'dog_poodle' | 'dog_maltese' | 'dog_pomeranian' | 'dog_schnauzer'
  | 'dog_bichon' | 'dog_chihuahua' | 'dog_golden' | 'dog_bordercollie' | 'dog_pitbull';

/** 성체 몸집 — 그림 크기 · 체중 · 밥 양 */
export type PetSizeClass = 'toy' | 'small' | 'medium' | 'large';

/**
 * 들이는 길 — story(첫 이야기) · shelter(보호소 입양) · rehome(주인이 못 키우게 됨 — 소유권 포기) ·
 * rescue(구조 — 주인 찾기 실패) · breeder(등록 브리더 분양) · retired(번식장 파양 · 은퇴 활동견)
 */
export type PetRoute = 'story' | 'shelter' | 'rehome' | 'rescue' | 'breeder' | 'retired';

/** 털 무늬 — 그림이 칸마다 색을 고른다 */
export type PetCoatPattern =
  | 'solid'        // 한 색
  | 'tabby'        // 줄무늬(치즈 · 고등어)
  | 'tuxedo'       // 검은 몸 + 흰 가슴 · 발 · 주둥이
  | 'calico'       // 흰 바탕 + 주황 · 검정 얼룩
  | 'colorpoint'   // 밝은 몸 + 짙은 얼굴 · 귀 · 발 · 꼬리(샴 · 렉돌)
  | 'ticked'       // 털 끝마다 짙은 띠(아비시니안)
  | 'spotted'      // 장미 무늬 점(벵갈)
  | 'bicolor'      // 색 + 흰 가슴 · 발(웰시코기 · 보더콜리 · 핏불 일부)
  | 'saltpepper';  // 흰 · 회 섞임 + 흰 수염 · 눈썹(슈나우저)

export type PetEarShape = 'upright' | 'fold' | 'drop' | 'big' | 'small' | 'tipped';
export type PetTailShape = 'long' | 'curl' | 'stub' | 'plume' | 'thin' | 'otter' | 'whip';

/** 성체 몸틀 — 복셀 칸(1px). 그림은 이 숫자로 굽는다(새끼는 비례로 줄인다) */
export interface PetBody {
  /** 몸통 길이(앞뒤) */
  length: number;
  /** 몸통 굵기(지름) */
  girth: number;
  /** 다리 길이(배 아래) */
  leg: number;
  /** 머리 지름 */
  head: number;
  /** 주둥이 길이(고양이 1 ~ 2 · 진돗개 5) */
  muzzle: number;
  ear: PetEarShape;
  tail: PetTailShape;
  /** 털 길이 0 ~ 1(부풀림) */
  fur: number;
  /** 곱슬(푸들 · 비숑) */
  curly?: boolean;
  /** 수염 · 눈썹 털(슈나우저) */
  beard?: boolean;
  /** 근육질 가슴(핏불) */
  stocky?: boolean;
}

/** 털 색 — 0xRRGGBB */
export interface PetCoat {
  pattern: PetCoatPattern;
  /** 바탕 */
  base: number;
  /** 무늬 · 얼룩 · 짙은 끝 */
  second: number;
  /** 셋째 색(삼색의 검정 · 흰 가슴 등) */
  third?: number;
  eye: number;
  nose: number;
}

export interface PetBreed {
  id: PetBreedId;
  species: PetSpecies;
  nameKo: string;
  nameEn: string;
  size: PetSizeClass;
  /** 성체 체중(kg) 범위 */
  adultKg: [number, number];
  /** 다 자라는 개월 수(성체 크기) */
  adultMonths: number;
  /** 노령이 시작되는 개월 수(대형견은 이르다) */
  seniorMonths: number;
  body: PetBody;
  coat: PetCoat;
  /** 성격 평균(-1 ~ 1) — 활발함(조용 ↔ 장난꾸러기) · 사교성(수줍음 ↔ 애교) */
  temper: { active: number; social: number };
  /** 냄새로 찾기 재능(0 ~ 1 · 강아지) */
  scent: number;
  /** 털 손질이 얼마나 자주 필요한가(배율 — 장모 · 곱슬은 크다) */
  groom: number;
  /** 늦게 만나는 품종(깊은 이야기에서만) */
  late: boolean;
  /** 들이는 길 */
  routes: PetRoute[];
  /** 암컷만(삼색 고양이 — 실제로 거의 모두 암컷) */
  femaleOnly?: boolean;
  /** 맹견 사육허가제 대상(2024 ~ — 허가 · 보험 · 중성화 · 기질평가 · 밖에서 입마개) */
  dangerous?: boolean;
  /** 한 줄 소개(도감 · 수첩 — 사람 말) */
  descKo: string;
}

export type PetStatKey = 'full' | 'affection' | 'mood' | 'energy' | 'coat';

/** 스탯 다섯(0 ~ 100) */
export interface PetStats {
  /** 배부름 — 약 20시간에 바닥 */
  full: number;
  /** 정 — 쓰다듬기 · 밥 · 놀이로 오르고 굶기면 내린다 */
  affection: number;
  /** 기분 — 배부름 · 정 · 털 · 놀이에서 */
  mood: number;
  /** 기운 — 놀면 줄고 자면 찬다 */
  energy: number;
  /** 털 상태 — 빗질 · 목욕으로 오른다 */
  coat: number;
}

/** 성격 두 축(-1 ~ 1) */
export interface PetPersonality { active: number; social: number }

/** 성장 단계 — 그림이 단계마다 다르다 */
export type PetGrowth = 'baby' | 'young' | 'adult' | 'senior';

export type PetSickness = 'tummy' | 'skin';

/** 한 마리의 상태(세이브) */
export interface PetState {
  /** 개체 id */
  uid: string;
  breedId: PetBreedId;
  name: string;
  sex: 'm' | 'f';
  /** 들일 때 개월 수 */
  ageMonthsAtAdopt: number;
  /** 들인 KST 날 번호(`kstDayIndex`) */
  adoptedDay: number;
  route: PetRoute;
  stats: PetStats;
  personality: PetPersonality;
  neutered: boolean;
  vaccinated: boolean;
  /** 병 — 366: 진료를 받았는가(`diagnosed`) · 남은 약 횟수(`medsLeft` — 하루 한 번) · 마지막으로 약을 먹은 KST 날(`medDay`) */
  sick: { kind: PetSickness; sinceMs: number; diagnosed?: boolean; medsLeft?: number; medDay?: number } | null;
  /** 훈련(0 ~ 100) — 강아지 앉아 · 손 · 기다려(고양이는 「이리 와」만 sit 자리에 쓴다) */
  training: { sit: number; paw: number; wait: number };
  /** 마지막 밥 · 쓰다듬기 · 쉼(피로 회복) · 놀이 · 털 손질 시각(ms) */
  fedMs: number;
  lastPetMs: number;
  lastCalmMs: number;
  lastPlayMs: number;
  lastGroomMs: number;
  /** 맹견 서류(허가 · 보험 · 기질평가 — 이야기에서 갖춘다) */
  permit?: boolean;
  // ── 365차 — 돌봄 ──
  /** 훈련한 KST 날 · 그날 숙련이 오른 횟수(하루 5번까지) · 그날 시킨 횟수 */
  trainDay?: number;
  trainGains?: number;
  trainTries?: number;
  /** 마지막 빗질 · 목욕 · 발톱 깎기 시각(ms) */
  lastBrushMs?: number;
  lastBathMs?: number;
  lastNailsMs?: number;
  // ── 366차 — 병원 ──
  /** 동물 등록(입양 · 진료 때 병원이 해 준다) */
  registered?: boolean;
  // ── 367차 — 맹견 사육허가 ──
  /** 마친 허가 단계(다섯을 다 마치면 `permit`) */
  permitSteps?: PermitStepId[];
  // ── 368차 — 산책 ──
  /** 하루 산책 기록(걸은 거리 · 거른 날 · 살) — `simulation/PetWalk.ts` */
  walk?: PetWalkLog;
}

/** 368차 — 산책 기록(강아지마다) */
export interface PetWalkLog {
  /** 이 기록의 KST 날 */
  day: number;
  /** 그날 걸은 거리(m — 지도 미터) */
  m: number;
  /** 그날 똥을 몇 번 쌌나 */
  poops: number;
  /** 하루 걸음을 채운 날이 이어진 수 · 거른 날이 이어진 수 */
  metStreak: number;
  missedStreak: number;
  /** 살(0 ~ 0.25 — 몸무게 배율에 더한다) */
  fat: number;
  /** 그날 걸음을 채웠다고 알렸나 */
  metNoted?: boolean;
}

/** 367차 — 맹견 사육허가 다섯 단계(동물등록 · 중성화 · 책임보험 · 기질평가 · 소유자 교육) */
export type PermitStepId = 'register' | 'neuter' | 'insurance' | 'temperament' | 'education';

/** 365차 — 훈련 명령(고양이는 「이리 와」만 — 숙련은 `training.sit` 자리에 둔다) */
export type PetCommand = 'sit' | 'paw' | 'wait' | 'come';

/** 365차 — 반려동물 먹이 종류 */
export type PetFoodKind = 'kibble' | 'wet' | 'treat' | 'fishmeal' | 'raw_fish';

/** 365차 — 먹이 판정에 넣는 아이템 모습(클라이언트 아이템에서 필요한 것만) */
export interface PetFoodItemLike {
  id: string;
  byproductKind?: string;
  /** 반려동물 먹이 아이템이면 그 종류 */
  petFood?: PetFoodKind;
  /** 사료 · 간식이 누구 것인가(없으면 둘 다) */
  petSpecies?: PetSpecies;
  /** 신선도(fresh · good · stale · spoiled 등 — 날것 판정) */
  condition?: string;
}

/** 365차 — 먹이 판정 결과 */
export interface PetFoodVerdict {
  ok: boolean;
  /** 못 줄 때 이유(사람 말 — 혼잣말로 쓴다) */
  whyKo?: string;
  kind?: PetFoodKind;
  /** 날것(배탈 날 수 있다) */
  raw?: boolean;
  /** 좋아하는 것 */
  liked?: boolean;
}

/** 365차 — 집 밖 길고양이(첫 고양이 이야기) */
export interface StrayCatState {
  /** 우편함 옆에 나타났는가(첫 출조 뒤) */
  appeared: boolean;
  /** 밥을 준 KST 날들(서로 다른 날) */
  fedDays: number[];
  /** 들어왔는가(이름 짓기까지 끝) */
  adopted: boolean;
}

/** 366차 — 보호소 목록의 한 마리(병원이 맡아 둔 아이 — 공고가 끝난 아이만 목록에 오른다) */
export interface ShelterAnimal {
  /** 그 주 · 그 고장에서 고유한 id */
  id: string;
  breedId: PetBreedId;
  sex: 'm' | 'f';
  ageMonths: number;
  /** 보호 번호(실제 보호소처럼 이름 대신 번호 — 이름은 들일 때 짓는다) */
  tagNo: string;
  /** 한 줄 사연(사람 말) */
  noteKo: string;
}

/** 366차 — 첫 강아지 이야기(속초 방파제에 묶여 버려진 황구 새끼) */
export interface RescueDogState {
  /** none → found(방파제에서 봄) → noticed(병원에 맡겨 공고 중) → adopted */
  stage: 'none' | 'found' | 'noticed' | 'adopted';
  /** 병원에 맡긴 KST 날(공고 시작) */
  noticeDay: number;
}

/** 맡긴 아이 — 이웃 인물 id */
export interface PetBoarded { pet: PetState; keeperId: string; sinceMs: number }

/** 집의 반려동물 — 고양이 칸 · 강아지 칸 · 맡긴 아이들 */
export interface PetHousehold {
  cat: PetState | null;
  dog: PetState | null;
  boarded: PetBoarded[];
  /** 366차 — 이동장에 넣어 데리고 나온 아이(그 칸의 종 · 집에는 없다) */
  carried?: PetSpecies | null;
  /** 368차 — 산책 나간 강아지(목줄 — 집에는 없다 · 집에 들어오면 끝) */
  walking?: boolean;
  /** 368(2) 산책에 채운 것 — 목걸이(목줄만) 또는 하네스 형태. 없으면 목걸이 */
  walkGear?: PetWalkGear;
}

/** 368(2) 하네스 형태 — Y자(가슴 Y · 어깨 자유) · H자(목 · 가슴 두 띠) · 조끼형(몸통을 천으로) */
export type HarnessShape = 'y' | 'h' | 'vest';
/** 368(2) 하네스 몸집 */
export type HarnessSize = 'S' | 'M' | 'L';
/** 368(2) 산책에 채우는 것 — 목걸이(목줄만) · 하네스 셋 */
export type PetWalkGear = 'collar' | HarnessShape;

/** 집 안에서 하는 일(욕구 점수로 고른다) */
export type PetActionId =
  | 'sleep'      // 잠자리에서 잔다
  | 'nap_sun'    // 햇빛 칸에 눕는다
  | 'rest_mat'   // 매트 · 러그에 엎드린다
  | 'sit'        // 앉아 쉰다
  | 'wander'     // 돌아다닌다
  | 'eat'        // 밥그릇
  | 'beg'        // 주인 곁에서 조른다(배고픔)
  | 'follow'     // 주인 곁에 붙어 있다
  | 'greet'      // 귀가 마중
  | 'play'       // 혼자 장난(장난감)
  | 'zoomies'    // 우다다(고양이 새벽 · 해질녘)
  | 'window'     // 창가에서 밖을 본다(비)
  | 'hide'       // 숨는다(천둥)
  | 'groom_self' // 제 털을 고른다
  | 'stretch';   // 기지개

export type PetWeather = 'clear' | 'cloudy' | 'rain' | 'thunder' | 'snow';

/** 행동 고르기에 넣는 지금 형편 */
export interface PetContext {
  /** KST 시(0 ~ 23.99) */
  hourKst: number;
  weather: PetWeather;
  /** 주인이 집 안에 있는가 */
  ownerHere: boolean;
  /** 주인이 방금 들어왔는가(몇 초 안) */
  ownerJustEntered: boolean;
  /** 주인이 비운 시간(분) — 마중의 크기 */
  ownerAwayMin: number;
  /** 주인이 앉아 있는가(소파 · 의자) */
  ownerSitting: boolean;
  /** 햇빛 드는 바닥 칸이 있는가 */
  hasSunSpot: boolean;
  hasWindow: boolean;
  /** 밥그릇에 밥이 있는가 */
  hasBowlFood: boolean;
  hasToy: boolean;
  /** 숨을 곳(침대 밑 · 옷장 뒤) */
  hasHide: boolean;
  /** 매트 · 러그 · 캣타워 */
  hasMat: boolean;
  /** 지금 하는 일(같은 일을 너무 오래 하지 않게) */
  current?: PetActionId;
}

export interface PetActionScore { id: PetActionId; score: number }
