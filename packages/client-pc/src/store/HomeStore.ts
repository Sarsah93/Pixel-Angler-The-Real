/**
 * @file HomeStore.ts
 * @description 집 실내 상태 — 가구 배치(놓인 것 · 넣어 둔 것) · 옷장/수납 선반 보관함 · 화분 물 준 시각 (189차)
 *
 *  - 가구 배치: `placed`(방에 놓인 가구) + `stored`(넣어 둔 가구). 배치 모드가 둘 사이를 옮기고 돌린다.
 *    판정(`checkPlace`)은 칸 단위 — 방 바닥 안 · 현관 매트 밖 · 겹침 금지 · 내가 선 자리 금지 ·
 *    **문까지 가는 길과 쓸 수 있는 가구 앞자리가 막히지 않을 것**(BFS). 막히는 배치는 놓이지 않는다.
 *    275차 — 앞자리 = **쓰는 쪽**(바라보는 쪽 — `useSideOf`). 벽을 보게 돌린 냉장고는 놓이지 않는다.
 *    이미 쓰는 쪽이 막혀 있던 가구(구세이브)는 봐준다(`unusableIds`) — 그 하나 때문에 배치 모드가 잠기지 않게.
 *  - 옷장(장비만) · 수납 선반(낚시용품·소모품·기타) — 냉장고(FridgeStore)와 같은 칸 보관함.
 *    보관 중에는 아이템 상태를 그대로 둔다(신선도가 있는 음식은 받지 않는다).
 *  - 화분: 마지막으로 물을 준 시각. 사흘이 넘으면 잎이 처진다(그림만 — 죽지는 않는다).
 *  - 세이브: `GameState` SaveData.home. 구세이브(필드 없음)는 기본 배치 · 빈 보관함 · 「지금 막 물 줌」.
 *  - 190차: 화분·스탠드 상태를 **개체(id)별**로(상점에서 같은 가구를 여럿 살 수 있다) · 고양이(밥·정) ·
 *    관상 수조 속 물고기 · 상점에서 산 가구(`addStored`) · 벽 장식 앞자리도 길 판정에 넣는다.
 *    구세이브의 `plantWateredMs`(화분 하나)는 기본 화분 id `plant`로 옮겨 읽는다.
 */

import { InventoryStore, isInstanceItem, type InvItem, type InvCategory } from './InventoryStore.js';
import { itemKeepReason } from './ItemKeepGuard.js';
import {
  DEFAULT_LAYOUT, FURN_DEFS, DOOR_MAT, WALL_DECOR, footprint, inFloor, onDoorMat, wallDecorCols, ROOM_W, ROOM_H, FLOOR_TOP,
  useSideOf, useSideWord, useCells, USE_SIDE_WORD,
  type FurnInstance, type FurnKind, type FurnDir,
} from '../data/HomeFurniture.js';
import type { CatchMethod, MpHomeInteriorView, PetActivity, PetBreedId, PetHousehold, PetSpecies, PetState, StrayCatState, PetToiletState, RescueDogState } from '@tra/core';
import {
  FORAGE_SPECIES_ALIAS,
  PET_BREEDS, createPet, petAgeMonths, tickPet, petMealGramsOf, kibbleFullGain, PET_FOOD_FULL, toiletAfterMeal, toiletMoodPenalty,
  toiletAccidentChance, waterMoodBonus, newToilet, newStrayCat, kstDayIndex, petShelfDecayMult, mouseGiftChance,
  newRescueDog, rollSkinSick, toiletLevel, boardedSettle, petWeightKg, fitsCarrier, carriedPetWeightKg, PET_CARRIERS, particle,
  newLateBreedState, rollLateStoryArrival, setPetOwnerMults, careAffectionMult, trainGainMult, vetCostMult,
  type PetCarrierKind, type LateBreedState, type LateStoryDef,
  touchWalkDay, walkMoodAdj, canStartWalk, PET_LEASH_ID, PET_MUZZLE_ID, type ScentJobStage,
  HARNESS_SIZES, harnessItemId, harnessFits, type HarnessShape, type PetWalkGear,
} from '@tra/core';

/** 368차 — 산책 살림(냄새 일감 진행 · 경계 이웃을 지나친 날 · 주운 떨어진 물건) */
export interface PetWalkSave {
  /** 냄새 일감 — 맡은 날(자리 씨) · 단계 */
  jobs: Record<string, { stage: ScentJobStage; day: number }>;
  /** 경계하던 이웃 곁을 입마개 · 짧은 줄로 지나간 KST 날(이웃마다 하루 한 번) */
  wary: Record<string, number>;
  /** 주운 떨어진 물건(`고장:날:번호`) — 최근 40개 */
  lostTaken: string[];
}
export function newPetWalkSave(): PetWalkSave { return { jobs: {}, wary: {}, lostTaken: [] }; }

/** 365차 — 밥그릇에 담긴 것(종마다) */
export interface PetBowl {
  /** 담은 아이템 id(사료 · 파우치 · 생선밥) */
  itemId: string;
  /** 이름(사람 말) */
  name: string;
  kind: 'kibble' | 'wet' | 'fishmeal';
  /** 사료 남은 g(파우치 · 생선밥은 한 그릇 = 1) */
  amount: number;
}

/** 365차 — 바닥에 실수한 자리 */
export interface PetAccident { c: number; r: number; sp: PetSpecies; atMs: number; /** 고양이가 잡아다 놓은 쥐(현관) */ mouse?: boolean }

/** 363차 — 방 격자 판(`HomeSaveState.layoutV`) */
export const HOME_LAYOUT_V = 2;

export type HomeStorageKind = 'wardrobe' | 'shelf';

/** 보관함 칸 수 · 받는 물건 */
export const HOME_STORAGE: Record<HomeStorageKind, { slots: number; cols: number; accepts: InvCategory[] }> = {
  wardrobe: { slots: 20, cols: 5, accepts: ['gear'] },
  shelf: { slots: 15, cols: 5, accepts: ['tackle', 'lure', 'consumable', 'etc'] },
};

/** 화분이 목말라지는 시간 — 사흘 */
export const PLANT_DRY_MS = 3 * 24 * 3600 * 1000;

/** 관상 수조 칸 수 · 넣을 수 있는 최대 몸길이(cm) */
export const TANK_SLOTS = 4;
export const TANK_MAX_CM = 45;

/** 관상 수조 속 물고기 (190차) — 쿨러 개체와 같은 실측치를 들고 있다가 꺼낼 때 그대로 돌려준다 */
export interface TankFish {
  speciesId: string;
  nameKo: string;
  lengthCm: number;
  weightG: number;
  sex: 'M' | 'F';
  iconTexture?: string;
  catchMethod?: CatchMethod;
  /**
   * 234차 — 패류독소 채취 금지 기간에 캔 조개(229차 표지). 수조를 거쳐도 **그대로 남는다**
   * (구: 수조에 넣었다 빼면 표지가 사라져 먹어도 탈이 안 나는 「세탁」이 됐다).
   */
  toxin?: boolean;
  /** 234차 — 거래로 받은 개체(233차 계보 표지) — 수조를 거쳐도 「직접 마련한 것만」 퀘스트에서 빠진다 */
  traded?: boolean;
  /** 378 — 갯것으로 잡은 개체(조례상 팔 수 없음) — 수조를 거쳐도 남는다 */
  forage?: boolean;
  /** 넣은 시각 (ms) */
  addedMs: number;
}

/** 고양이 (190차) — 마지막으로 밥을 먹은 시각 · 정(0~100) · 마지막으로 쓰다듬은 시각 */
export interface HomeSaveState {
  /** 305차 — 이 집 안(가구 · 보관함 · 수조 · 고양이)의 주인(집 id). `GameState`가 저장할 때 적는다 — 구세이브는 없다(본인 것) */
  ownerHomeId?: string;
  placed: FurnInstance[];
  stored: FurnInstance[];
  wardrobe: (InvItem | null)[];
  shelf: (InvItem | null)[];
  /** 구세이브 호환 — 기본 화분(`plant`)의 마지막 물 준 시각 */
  plantWateredMs: number;
  /** 190차 — 화분 id → 마지막 물 준 시각 */
  watered?: Record<string, number>;
  /** 190차 — 스탠드 id → 켜짐 */
  lampOn?: Record<string, boolean>;
  /** 190차 */
  /** 364차 — 반려동물(고양이 칸 · 강아지 칸 · 맡긴 아이) — 옛 `cat`(190차 단일 고양이)은 세이브 세대 5로 비웠다 */
  pets?: PetHousehold;
  /** 190차 — 수조 id → 물고기 */
  tanks?: Record<string, TankFish[]>;
  /** 191차 — 방에서 아주 치운 기본 가구 id (로드 때 기본 배치로 다시 채우지 않는다 — 아버지의 낚시 상자) */
  discarded?: string[];
  /** 363차 — 방 격자 판(1 = 옛 48px 칸 12 × 10 · 2 = 1m 칸 16 × 13). 낮으면 불러올 때 기본 배치로 되돌린다 */
  layoutV?: number;
  /** 280차 — 저장 시각(옷장 · 선반에 둔 미끼 · 먹거리의 신선도 시계를 게임을 끈 동안 멈추는 데 쓴다) */
  savedAtMs?: number;
  /** 356 C — 꽃병 id → 꽂힌 꽃(종 · 꽃다발인가 · 꽃이 신선도 시계를 시작한 때 ms) */
  vases?: Record<string, VaseFlower>;
  /** 365차 — 반려동물 살림(밥그릇 · 물 · 화장실 · 실수 자리 · 길고양이 · 배웅 · 쥐 선물) */
  petCare?: PetCareSave;
}

/** 365차 — 반려동물 살림 세이브 */
export interface PetCareSave {
  bowls: Record<PetSpecies, PetBowl | null>;
  waterDay?: number;
  toilets: Record<PetSpecies, PetToiletState>;
  accidents: PetAccident[];
  stray: StrayCatState;
  sendOffDay?: number;
  mouseRollDay?: number;
  /** 문 앞에 놓인 쥐(주울 때까지) */
  mouseAtDoor?: boolean;
  /** 배웅을 받고 나간 출조의 입질 보탬(집에 돌아오면 0) */
  sendOffActive?: number;
  /** 366차 — 첫 강아지 이야기(속초 방파제 구조 → 공고 → 입양) */
  rescue?: RescueDogState;
  /** 366차 — 보호소에서 들인 아이 id(그 주 목록에서 뺀다) */
  shelterTaken?: string[];
  /** 366차 — 이동장 종류(데리고 나온 아이가 들어 있는) */
  carrierKind?: PetCarrierKind;
  /** 367차 — 늦은 품종 이야기(들어온 사연 · 끝난 사연 · 브리더) */
  late?: LateBreedState;
  /** 368차 — 산책 살림 */
  walk?: PetWalkSave;
}

function newPetCare(): PetCareSave {
  return { bowls: { cat: null, dog: null }, toilets: { cat: newToilet(), dog: newToilet() }, accidents: [], stray: newStrayCat(), rescue: newRescueDog(), shelterTaken: [], late: newLateBreedState(), walk: newPetWalkSave() };
}

/** 356 C — 꽃병에 꽂힌 꽃 */
export interface VaseFlower { sp: string; bouquet: boolean; sinceMs: number }
/** 꽃병에서 시드는 시간 배율 — 꽃병 두 배 · 꽃다발은 세 배(사용자 결정 「꽃병은 두 배」 · 「꽃다발은 꽃병에 꽂으면 더 오래」) */
export function vaseLifeMult(v: VaseFlower): number { return v.bouquet ? 3 : 2; }
/** 꽃 한 송이가 가방에서 말라 버리기까지(시간) — `InventoryStore` 꽃 프로필 합(36 + 24 + 12) */
export const FLOWER_LIFE_HOURS = 72;

export interface PlaceCheck {
  ok: boolean;
  /** 놓을 수 없는 까닭 (한국어 원문 — i18n 키) */
  reason?: string;
  cells: { c: number; r: number; ok: boolean }[];
}

const DIRS: FurnDir[] = ['down', 'left', 'up', 'right'];

function cellsOf(f: FurnInstance): { c: number; r: number }[] {
  const { w, h } = footprint(f.kind, f.dir);
  const out: { c: number; r: number }[] = [];
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) out.push({ c: f.tx + c, r: f.ty + r });
  return out;
}

export class HomeStoreManager {
  placed: FurnInstance[] = DEFAULT_LAYOUT.map((f) => ({ ...f }));
  stored: FurnInstance[] = [];
  private boxes: Record<HomeStorageKind, (InvItem | null)[]> = {
    wardrobe: new Array(HOME_STORAGE.wardrobe.slots).fill(null),
    shelf: new Array(HOME_STORAGE.shelf.slots).fill(null),
  };
  /** 화분 id → 마지막 물 준 시각 (없으면 「막 물 줌」으로 본다 — 새로 들인 화분) */
  watered: Record<string, number> = {};
  /** 356 C — 꽃병 id → 꽂힌 꽃 */
  vases: Record<string, VaseFlower> = {};
  vaseOf(id: string): VaseFlower | undefined { return this.vases[id]; }
  setVase(id: string, v: VaseFlower | undefined): void { if (v) this.vases[id] = v; else delete this.vases[id]; }
  /** 0 = 싱싱 ~ 1 = 말라 버림(꽃병 배율 적용) */
  vaseAge(id: string, now = Date.now()): number {
    const v = this.vases[id];
    if (!v) return 1;
    return Math.max(0, now - v.sinceMs) / (FLOWER_LIFE_HOURS * 3_600_000 * vaseLifeMult(v));
  }
  /** 꽃이 싱싱하게 꽂힌 꽃병이 하나라도 있는가(운 — 하룻밤 한 번) */
  hasFreshVase(now = Date.now()): boolean {
    return this.placed.some((f) => f.kind === 'vase' && this.vases[f.id] && this.vaseAge(f.id, now) < 0.5);
  }
  lampOn: Record<string, boolean> = {};
  /** 364차 — 반려동물 */
  pets: PetHousehold = { cat: null, dog: null, boarded: [] };
  /** 364차 — 반려동물 스탯을 마지막으로 흘린 시각(게임을 켠 동안만 흐른다 — 불러올 때 지금으로) */
  private petsTickMs = Date.now();
  /** 364차 — 주인이 집을 나간 시각(마중의 크기 · 세이브 안 함) */
  leftHomeMs = Date.now();
  /** 365차 — 반려동물 살림 */
  care: PetCareSave = newPetCare();
  tanks: Record<string, TankFish[]> = {};
  /** 191차 — 치운 기본 가구 (세이브) */
  discarded: string[] = [];

  // ── 반려동물 (364차) ─────────────────────────────────

  /** 집에 있는 아이들(고양이 · 강아지 순) */
  homePets(): PetState[] { return [this.pets.cat, this.pets.dog].filter((p): p is PetState => !!p); }

  /** 367차 — 내 아이 전부(맡긴 아이 포함) */
  ownedPets(): PetState[] { return [...this.homePets(), ...this.pets.boarded.map((b) => b.pet)]; }

  /** 367차 — 늦은 품종 이야기 저장(없으면 새로) */
  get late(): LateBreedState { return (this.care.late ??= newLateBreedState()); }

  // ── 산책 (368차) ─────────────────────────────────

  /** 368차 — 산책 살림(없으면 새로) */
  get walkSave(): PetWalkSave { return (this.care.walk ??= newPetWalkSave()); }

  /** 368차 — 지금 산책 나와 있는 강아지 */
  walkingDog(): PetState | null { return this.pets.walking && this.pets.dog ? this.pets.dog : null; }

  /** 368차 — 산책을 나선다(목줄 · 맹견 입마개 · 아프지 않음 · 이동장에 든 아이가 아님) · 368(2) 하네스(몸집이 맞아야) */
  startWalk(now = Date.now(), gear: PetWalkGear = 'collar'): { ok: boolean; why?: string } {
    const dog = this.pets.dog;
    if (this.pets.carried === 'dog') return { ok: false, why: '이동장에 들어 있다.' };
    const r = canStartWalk(dog, { leash: !!InventoryStore.find(PET_LEASH_ID), muzzle: !!InventoryStore.find(PET_MUZZLE_ID) });
    if (!r.ok) return { ok: false, why: r.whyKo };
    if (gear !== 'collar' && dog && !this.fittingHarness(gear, now)) return { ok: false, why: '몸집에 맞는 하네스가 없다.' };
    this.settlePets(now);
    this.pets.walking = true;
    this.pets.walkGear = gear;
    return { ok: true };
  }

  /** 368(2) 가방에 든 그 형태의 하네스 중 이 강아지 몸집에 맞는 것(아이템 id) */
  fittingHarness(shape: HarnessShape, now = Date.now()): string | null {
    const dog = this.pets.dog;
    if (!dog) return null;
    for (const size of HARNESS_SIZES) {
      const id = harnessItemId(shape, size);
      if (harnessFits(dog, size, now) && (InventoryStore.find(id)?.qty ?? 0) > 0) return id;
    }
    return null;
  }

  /** 368(2) 지금 산책에 채운 것(하네스를 그새 팔았으면 목걸이) */
  walkGear(now = Date.now()): PetWalkGear {
    const g = this.pets.walkGear ?? 'collar';
    return g === 'collar' || this.fittingHarness(g, now) ? g : 'collar';
  }

  /** 368차 — 산책을 마친다(집에 들어오면) — 돌아온 아이 */
  endWalk(now = Date.now()): PetState | null {
    const dog = this.walkingDog();
    if (!dog) { this.pets.walking = false; return null; }
    this.settlePets(now);
    this.pets.walking = false;
    return dog;
  }

  /** 367차 — 맹견 허가를 마친 집의 주인 몫 배율(정 · 훈련)을 core에 넣는다 · 진료비 배율 */
  syncOwnerMults(): void {
    const all = this.ownedPets();
    setPetOwnerMults({ affection: careAffectionMult(all), train: trainGainMult(all) });
  }
  vetCostMult(): number { return vetCostMult(this.ownedPets()); }

  /** 367차 — 오늘 새 사연이 들어오는가(필드 · 집에 들어올 때 한 번씩) */
  rollLateStory(canMeet: (s: LateStoryDef) => boolean, now = Date.now()): LateStoryDef | null {
    return rollLateStoryArrival(this.late, this.ownedPets(), now, canMeet);
  }

  /**
   * 켜 둔 동안 흐른 만큼 스탯을 흘린다 — 집 안이면 하는 일대로(activity), 밖에 있으면 쉼.
   * 한 번에 10분씩 잘라 흘린다(기분 따라가기가 계단이 되지 않게).
   */
  settlePets(now = Date.now(), activity?: (p: PetState) => PetActivity): void {
    let dt = Math.max(0, now - this.petsTickMs);
    this.petsTickMs = now;
    while (dt > 0) {
      const step = Math.min(dt, 10 * 60_000);
      for (const p of this.homePets()) {
        const sp = PET_BREEDS[p.breedId].species;
        const out = this.pets.carried === sp || (sp === 'dog' && !!this.pets.walking);   // 366 — 이동장 · 368 — 산책 나간 아이는 집 형편과 상관없다
        if (sp === 'dog') touchWalkDay(p, now);   // 368 — 날이 바뀌면 지난 날 산책을 매듭(켠 날만)
        tickPet(p, step, out ? 'rest' : activity?.(p) ?? 'rest', now, out ? 0 : this.petMoodAdj(sp, now));
        // 366차 — 털 · 목욕 · 화장실을 거르면 피부병
        rollSkinSick(p, toiletLevel(this.care.toilets[sp]), step, now);
        if (out) continue;
        // 365차 — 집에 없을 때(씬이 그리지 않을 때)는 배고프면 밥그릇에서 먹는다 · 집 안이면 HomePet이 걸어가 먹는다
        if (!activity && p.stats.full < 35) this.eatFromBowl(p, now);
        this.rollAccident(sp, step, now);
      }
      // 366차 — 맡긴 아이는 맡은 집이 돌본다(배부름 · 기분 · 털은 보통 이상)
      for (const b of this.pets.boarded) boardedSettle(b.pet);
      // 365차 — 고양이가 쥐를 잡는다: 선반(곡식 · 말린 것)의 신선도 시계가 정만큼 느리게 간다(정 100 = 10%)
      const cat = this.pets.cat;
      if (cat) {
        const slow = 1 - petShelfDecayMult(cat.stats.affection);
        for (const it of this.boxes.shelf) if (it && it.conditionSinceMs !== undefined) it.conditionSinceMs += step * slow;
      }
      dt -= step;
    }
  }

  // ── 반려동물 살림 (365차) ─────────────────────────────

  /** 집 형편이 기분 목표에 더하는 값 — 화장실 · 물그릇 */
  petMoodAdj(sp: PetSpecies, now = Date.now()): number {
    const hasWater = this.placed.some((f) => f.kind === 'water_bowl');
    const dogWalk = sp === 'dog' && this.pets.dog ? walkMoodAdj(this.pets.dog) : 0;   // 368 — 산책을 거르면 처진다
    return -toiletMoodPenalty(this.care.toilets[sp]) + (hasWater ? waterMoodBonus(this.care.waterDay, now) : -4) + dogWalk;
  }

  /** 이 종의 화장실 가구가 놓였나(고양이 = 모래 화장실 · 강아지 = 배변판) */
  toiletFurn(sp: PetSpecies): FurnInstance | undefined {
    return this.placed.find((f) => f.kind === (sp === 'cat' ? 'litter_box' : 'pad_tray'));
  }

  /** 밥그릇에서 한 끼 먹기 — 먹었으면 true */
  eatFromBowl(p: PetState, now = Date.now()): boolean {
    const sp = PET_BREEDS[p.breedId].species;
    const b = this.care.bowls[sp];
    if (!b || b.amount <= 0 || !this.placed.some((f) => f.kind === 'pet_bowl')) return false;
    let gain = 0, frac = 1;
    if (b.kind === 'kibble') {
      const meal = petMealGramsOf(p, now);
      const g = Math.min(b.amount, meal);
      b.amount -= g; gain = kibbleFullGain(g, meal); frac = g / meal;
    } else { b.amount -= 1; gain = PET_FOOD_FULL[b.kind] ?? 30; }
    p.stats.full = Math.min(100, p.stats.full + gain);
    p.stats.mood = Math.min(100, p.stats.mood + (b.kind === 'kibble' ? 2 : 6));
    p.fedMs = now;
    if (b.amount <= 0) this.care.bowls[sp] = null;
    toiletAfterMeal(this.care.toilets[sp], frac, now);
    return true;
  }

  /** 오래 둔 화장실 · 화장실 없음 → 바닥에 실수 */
  private rollAccident(sp: PetSpecies, dtMs: number, now: number): void {
    const t = this.care.toilets[sp];
    const chance = this.toiletFurn(sp) ? toiletAccidentChance(t, dtMs, now) : (t.dirt >= 2 ? 0.2 * dtMs / 3_600_000 : 0);
    if (chance <= 0 || Math.random() >= chance || this.care.accidents.length >= 3) return;
    const free: { c: number; r: number }[] = [];
    const blocked = new Set<string>();
    for (const f of this.placed) for (const k of cellsOf(f)) blocked.add(`${k.c},${k.r}`);
    for (let r = FLOOR_TOP; r < ROOM_H; r++) for (let c = 0; c < ROOM_W; c++) if (!blocked.has(`${c},${r}`) && !onDoorMat(c, r)) free.push({ c, r });
    const cell = free[Math.floor(Math.random() * free.length)];
    if (!cell) return;
    this.care.accidents.push({ ...cell, sp, atMs: now });
    t.dirt = Math.max(0, t.dirt - 1.5);
  }

  /**
   * 365차 — 쥐 선물: 하루 한 번 굴린다(정 40부터 · 정 100 = 30%). 나오면 현관 매트 앞에 쥐 한 마리.
   * @returns 오늘 새로 놓였는가
   */
  rollMouseGift(doorCell: { c: number; r: number }, now = Date.now(), rnd: () => number = Math.random): boolean {
    const cat = this.pets.cat;
    const d = kstDayIndex(now);
    if (!cat || this.care.mouseRollDay === d) return false;
    this.care.mouseRollDay = d;
    if (rnd() >= mouseGiftChance(cat.stats.affection)) return false;
    if (this.care.accidents.some((a) => a.mouse)) return false;
    this.care.accidents.push({ ...doorCell, sp: 'cat', atMs: now, mouse: true });
    return true;
  }

  /** 물그릇 물 갈기 — 오늘 처음이면 true */
  changeWater(now = Date.now()): boolean {
    const d = kstDayIndex(now);
    const first = this.care.waterDay !== d;
    this.care.waterDay = d;
    if (first) for (const p of this.homePets()) p.stats.mood = Math.min(100, p.stats.mood + 6);
    return first;
  }

  /**
   * 들이기 — 그 종의 칸이 차 있으면 앞 아이는 이웃에게 맡긴다(버리지 않는다 · 사용자 결정 364).
   * @returns 맡긴 앞 아이(없으면 null)
   */
  adoptPet(pet: PetState, keeperId = 'neighbor', now = Date.now()): PetState | null {
    this.settlePets(now);
    const sp = PET_BREEDS[pet.breedId].species;
    const prev = this.pets[sp];
    if (prev) this.pets.boarded.push({ pet: prev, keeperId, sinceMs: now });
    this.pets[sp] = pet;
    this.pets.boarded = this.pets.boarded.filter((b) => b.pet.uid !== pet.uid);
    return prev;
  }

  // ── 366차 — 이동장 · 맡기기 · 데려오기 ──────────────────

  /** 이동장에 들어 있는 아이 */
  carriedPet(): PetState | null {
    const sp = this.pets.carried;
    return sp ? this.pets[sp] : null;
  }

  /** 집에 있는 아이(이동장에 넣어 나간 아이는 빼고) */
  presentPets(): PetState[] {
    return this.homePets().filter((p) => {
      const sp = PET_BREEDS[p.breedId].species;
      return sp !== this.pets.carried && !(sp === 'dog' && this.pets.walking);   // 368 — 산책 나간 아이
    });
  }

  /** 이 아이에 맞는 이동장을 가방에 갖고 있나 — 작은 것부터 */
  carrierFor(p: PetState, now = Date.now()): PetCarrierKind | null {
    const kg = petWeightKg(PET_BREEDS[p.breedId], petAgeMonths(p, now), p.uid);
    for (const k of ['small', 'kennel'] as const) {
      if (InventoryStore.items.some((i) => i.petCarrier === k && i.qty > 0) && fitsCarrier(kg, k)) return k;
    }
    return null;
  }

  /** 이동장에 넣기(집 안에서) — 한 번에 한 마리 */
  putInCarrier(sp: PetSpecies, now = Date.now()): { ok: boolean; why?: string } {
    const p = this.pets[sp];
    if (!p) return { ok: false };
    if (this.pets.carried) return { ok: false, why: '이동장은 한 마리만 들 수 있다.' };
    if (sp === 'dog' && this.pets.walking) return { ok: false, why: '지금 산책 중이다.' };
    const k = this.carrierFor(p, now);
    if (!k) {
      const has = InventoryStore.items.some((i) => i.petCarrier && i.qty > 0);
      return { ok: false, why: has ? '이동장이 작다. 더 큰 켄넬이 있어야 한다.' : '이동장이 없다. 동물병원이나 생활용품점에서 판다.' };
    }
    this.settlePets(now);
    this.pets.carried = sp;
    this.care.carrierKind = k;
    return { ok: true };
  }

  /** 이동장에서 꺼내기(집에 돌아오면) */
  releaseCarried(now = Date.now()): PetState | null {
    const p = this.carriedPet();
    if (!p) { this.pets.carried = null; return null; }
    this.settlePets(now);
    this.pets.carried = null;
    return p;
  }

  /** 이동장 짐 무게(g — 이동장 + 아이) */
  carriedPetWeightG(now = Date.now()): number {
    const p = this.carriedPet();
    if (!p) return 0;
    const kg = petWeightKg(PET_BREEDS[p.breedId], petAgeMonths(p, now), p.uid);
    // 이동장 아이템 무게는 가방에서 이미 센다 — 여기서는 아이 몸무게만
    return Math.round((carriedPetWeightKg(kg, this.care.carrierKind ?? 'small') - PET_CARRIERS[this.care.carrierKind ?? 'small'].selfKg) * 1000);
  }

  /** 데리고 나온 아이를 맡긴다 */
  boardCarried(keeperId: string, now = Date.now()): PetState | null {
    const p = this.carriedPet();
    if (!p) return null;
    this.settlePets(now);
    const sp = this.pets.carried!;
    this.pets.boarded.push({ pet: p, keeperId, sinceMs: now });
    this.pets[sp] = null;
    this.pets.carried = null;
    return p;
  }

  /** 이 사람이 맡고 있는 아이들 */
  boardedAt(keeperId: string): PetState[] {
    return this.pets.boarded.filter((b) => b.keeperId === keeperId).map((b) => b.pet);
  }

  /**
   * 맡긴 아이 데려오기 — 이동장에 넣어 데려간다. 같은 종 아이를 이동장에 넣어 왔으면 그 아이를 맡기고 바꿔 데려간다(교체).
   * 같은 종 아이가 집에 있으면(이동장 밖) 데려올 수 없다.
   */
  retrieveBoarded(uid: string, keeperId: string, now = Date.now()): { ok: boolean; why?: string; swapped?: PetState } {
    const b = this.pets.boarded.find((x) => x.pet.uid === uid && x.keeperId === keeperId);
    if (!b) return { ok: false };
    const sp = PET_BREEDS[b.pet.breedId].species;
    const cur = this.pets[sp];
    let swapped: PetState | undefined;
    if (cur && this.pets.carried !== sp) {
      return { ok: false, why: `집에 ${cur.name}${particle(cur.name, '이', '가')} 있다. 함께 살 수 있는 건 한 마리뿐이다.` };
    }
    if (this.pets.carried && this.pets.carried !== sp) return { ok: false, why: '이동장에 이미 다른 아이가 있다.' };
    const k = this.carrierFor(b.pet, now);
    if (!k) return { ok: false, why: '데려갈 이동장이 없다(맞는 크기로).' };
    this.settlePets(now);
    if (cur) { this.pets.boarded.push({ pet: cur, keeperId, sinceMs: now }); swapped = cur; }
    this.pets.boarded = this.pets.boarded.filter((x) => x !== b);
    this.pets[sp] = b.pet;
    this.pets.carried = sp;
    this.care.carrierKind = k;
    return { ok: true, swapped };
  }

  /**
   * 새 아이 들이기(보호소 · 구조) — 이동장에 넣어 데려간다. 같은 종 칸에 아이가 있으면(집 안) 먼저 맡기고 와야 한다.
   * @returns 실패 이유(없으면 성공)
   */
  takeNewPet(pet: PetState, keeperId: string, now = Date.now()): { ok: boolean; why?: string; swapped?: PetState } {
    const sp = PET_BREEDS[pet.breedId].species;
    const cur = this.pets[sp];
    if (cur && this.pets.carried !== sp) return { ok: false, why: `집에 ${cur.name}${particle(cur.name, '이', '가')} 있다. 함께 살 수 있는 건 종마다 한 마리뿐이다.` };
    if (this.pets.carried && this.pets.carried !== sp) return { ok: false, why: '이동장에 이미 다른 아이가 있다.' };
    const k = this.carrierFor(pet, now);
    if (!k) return { ok: false, why: '데려갈 이동장이 없다(맞는 크기로).' };
    this.settlePets(now);
    let swapped: PetState | undefined;
    if (cur) { this.pets.boarded.push({ pet: cur, keeperId, sinceMs: now }); swapped = cur; }
    this.pets[sp] = pet;
    this.pets.carried = sp;
    this.care.carrierKind = k;
    return { ok: true, swapped };
  }

  // ── 가구 ─────────────────────────────────────────────

  find(id: string): FurnInstance | undefined {
    return this.placed.find((f) => f.id === id);
  }

  /** 칸 수(방향 반영) */
  size(f: FurnInstance): { w: number; h: number } {
    return footprint(f.kind, f.dir);
  }

  cells(f: FurnInstance): { c: number; r: number }[] {
    return cellsOf(f);
  }

  /** 그 화분이 목마른가 (id 없이 부르면 방에 놓인 화분 중 하나라도) */
  plantDry(id?: string, now = Date.now()): boolean {
    if (id === undefined) return this.placed.some((f) => f.kind === 'plant' && this.plantDry(f.id, now));
    const at = this.watered[id];
    return at !== undefined && now - at > PLANT_DRY_MS;
  }

  waterPlant(id = 'plant', now = Date.now()): void {
    this.watered[id] = now;
  }

  /** 구세이브 호환 접근자 — 기본 화분의 물 준 시각 */
  get plantWateredMs(): number { return this.watered.plant ?? Date.now(); }

  isLampOn(id: string): boolean { return !!this.lampOn[id]; }

  toggleLamp(id: string): boolean {
    this.lampOn[id] = !this.lampOn[id];
    return this.lampOn[id];
  }

  /** 366차 — 이 종류 가구가 방이나 넣어 둔 칸에 하나라도 있나(입양 기본 한 벌을 겹쳐 주지 않으려고) */
  placedOrStoredHas(kind: FurnKind): boolean {
    return this.placed.some((f) => f.kind === kind) || this.stored.some((f) => f.kind === kind);
  }

  /** 상점에서 산 가구 → 「넣어 둔 가구」 (190차). 새 개체 id를 돌려준다 */
  addStored(kind: FurnKind): string {
    const used = new Set(this.placed.concat(this.stored).map((f) => f.id));
    let n = 1;
    while (used.has(`${kind}_b${n}`)) n++;
    const id = `${kind}_b${n}`;
    this.stored.push({ id, kind, tx: 0, ty: 0, dir: 'down' });
    if (kind === 'plant') this.watered[id] = Date.now();
    return id;
  }

  /** 넣어 둔 가구를 종류별로 묶는다 (트레이 한 칸 = 한 종류 · 개수) */
  storedGroups(): { kind: FurnKind; items: FurnInstance[] }[] {
    const out: { kind: FurnKind; items: FurnInstance[] }[] = [];
    for (const f of this.stored) {
      const g = out.find((x) => x.kind === f.kind);
      if (g) g.items.push(f); else out.push({ kind: f.kind, items: [f] });
    }
    return out;
  }

  // ── 관상 수조 ───────────────────────────────────────

  tank(id: string): TankFish[] {
    return (this.tanks[id] ??= []);
  }

  /** 수조에 넣을 수 없는 까닭 (넣을 수 있으면 null) */
  tankReason(id: string, lengthCm: number): string | null {
    if (this.tank(id).length >= TANK_SLOTS) return '수조가 가득 찼다';
    if (lengthCm > TANK_MAX_CM) return '수조에 넣기에는 너무 크다';
    return null;
  }

  addToTank(id: string, fish: Omit<TankFish, 'addedMs'>, now = Date.now()): boolean {
    if (this.tankReason(id, fish.lengthCm)) return false;
    this.tank(id).push({ ...fish, addedMs: now });
    return true;
  }

  takeFromTank(id: string, idx: number): TankFish | null {
    const t = this.tank(id);
    const f = t[idx] ?? null;
    if (f) t.splice(idx, 1);
    return f;
  }

  /**
   * 이 자리에 놓을 수 있는가.
   * `others` = 판정 상대(들고 있는 가구는 빠진 배치). `player` = 발밑(칸 단위 실수 좌표).
   */
  checkPlace(cand: FurnInstance, others: FurnInstance[], player?: { x: number; y: number }): PlaceCheck {
    const def = FURN_DEFS[cand.kind];
    const mine = cellsOf(cand);
    const taken = new Set<string>();
    for (const o of others) {
      if (!!FURN_DEFS[o.kind].floor !== !!def.floor) continue;   // 러그는 가구 밑에 깔린다
      for (const k of cellsOf(o)) taken.add(`${k.c},${k.r}`);
    }
    let reason: string | undefined;
    const cells = mine.map(({ c, r }) => {
      let ok = true;
      if (!inFloor(c, r)) { ok = false; reason ??= '방 밖에는 둘 수 없다'; }
      else if (onDoorMat(c, r)) { ok = false; reason ??= '현관 매트 위에는 둘 수 없다'; }
      else if (taken.has(`${c},${r}`)) { ok = false; reason ??= '다른 가구와 겹친다'; }
      return { c, r, ok };
    });
    if (reason) return { ok: false, reason, cells };
    if (!def.collides) return { ok: true, cells };
    // 내가 선 자리 (씬의 충돌 상자와 같은 여유 — 좌우 8px · 위 8px · 아래 12px)
    if (player) {
      const { w, h } = footprint(cand.kind, cand.dir);
      const pad = 8 / 48, padB = 12 / 48;
      if (player.x > cand.tx - pad && player.x < cand.tx + w + pad && player.y > cand.ty + pad && player.y < cand.ty + h + padB) {
        return { ok: false, reason: '내가 서 있는 자리다', cells: cells.map((k) => ({ ...k, ok: false })) };
      }
    }
    // 275차 — 지금 배치에서 이미 쓰는 쪽이 막혀 있던 가구(275차 전 규칙으로 놓은 구세이브)는 이번 판정에서 봐준다.
    //   봐주지 않으면 그 가구 하나 때문에 다른 가구를 하나도 못 옮긴다. 들고 있는 가구 자신은 새 자리에서 늘 따진다.
    const before = this.unusableIds(this.placed);
    before.delete(cand.id);
    const path = this.pathReason(others.concat(cand), player, before);
    if (path) return { ok: false, reason: path, cells: cells.map((k) => ({ ...k, ok: false })) };
    return { ok: true, cells };
  }

  /** 현관 매트에서 4방향으로 퍼져 나가 닿는 바닥 칸(`seen`)과 부딪히는 가구가 덮은 칸(`blocked`) */
  private floodFromDoor(layout: readonly FurnInstance[]): { seen: Set<string>; blocked: Set<string> } {
    const blocked = new Set<string>();
    for (const f of layout) if (FURN_DEFS[f.kind].collides) for (const k of cellsOf(f)) blocked.add(`${k.c},${k.r}`);
    const seen = new Set<string>();
    const q: [number, number][] = [];
    for (let c = DOOR_MAT.tx; c < DOOR_MAT.tx + DOOR_MAT.fw; c++) { q.push([c, DOOR_MAT.ty]); seen.add(`${c},${DOOR_MAT.ty}`); }
    while (q.length) {
      const [c, r] = q.shift()!;
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nc = c + dc, nr = r + dr, k = `${nc},${nr}`;
        if (seen.has(k) || !inFloor(nc, nr) || blocked.has(k)) continue;
        seen.add(k);
        q.push([nc, nr]);
      }
    }
    return { seen, blocked };
  }

  /**
   * 275차 — 이 가구를 쓰는 쪽(바라보는 쪽 · 식탁 의자는 뒤 · 화분은 어디서나 — `useSideOf`)에 닿지 못하면 까닭.
   * 쓰는 쪽 칸이 벽 · 가구로 다 막혔으면 「냉장고 앞이 막혀 쓸 수 없다」, 비었는데 길이 없으면 「냉장고 앞으로 갈 길이 막힌다」.
   */
  private useReason(f: FurnInstance, layout: readonly FurnInstance[], seen: Set<string>, blocked: Set<string>): string | null {
    const side = useSideOf(f, layout);
    if (!side) return null;
    const own = new Set(cellsOf(f).map((k) => `${k.c},${k.r}`));
    const cells = useCells(f, side).filter((k) => !own.has(`${k.c},${k.r}`));
    if (cells.some((k) => seen.has(`${k.c},${k.r}`))) return null;
    const name = FURN_DEFS[f.kind].nameKo;
    const word = USE_SIDE_WORD[useSideWord(f, side)];
    const open = cells.some((k) => inFloor(k.c, k.r) && !blocked.has(`${k.c},${k.r}`));
    return open ? `${name} ${word.to} 갈 길이 막힌다` : `${name} ${word.subj} 막혀 쓸 수 없다`;
  }

  /** 275차 — 이 배치에서 쓰는 쪽에 닿지 못하는 가구 id들 */
  unusableIds(layout: readonly FurnInstance[]): Set<string> {
    const { seen, blocked } = this.floodFromDoor(layout);
    const out = new Set<string>();
    for (const f of layout) if (this.useReason(f, layout, seen, blocked)) out.add(f.id);
    return out;
  }

  /**
   * 길 판정 — 현관 매트에서 4방향으로 퍼져 나가며
   *  ① 내가 선 칸 ② 벽 장식 앞 ③ 쓸 수 있는 가구(기능 있는 가구)의 **쓰는 쪽** 칸 하나 이상(275차 — 전에는 네 변 아무 칸)에
   *  닿는지 본다. 막히면 까닭을 돌려준다. `tolerate` = 이미 막혀 있던 가구(봐준다).
   */
  private pathReason(layout: FurnInstance[], player?: { x: number; y: number }, tolerate?: ReadonlySet<string>): string | null {
    const { seen, blocked } = this.floodFromDoor(layout);
    if (player) {
      const pc = Math.floor(player.x), pr = Math.floor(player.y);
      if (inFloor(pc, pr) && !seen.has(`${pc},${pr}`) && !blocked.has(`${pc},${pr}`)) return '나갈 길이 막힌다';
    }
    // 190차 — 벽 장식(책·달력·어탁) 앞 바닥 한 칸 이상은 닿아야 한다
    for (const d of WALL_DECOR) {
      if (!wallDecorCols(d).some((c) => seen.has(`${c},${FLOOR_TOP}`))) return '벽 장식 앞으로 갈 길이 막힌다';
    }
    for (const f of layout) {
      if (tolerate?.has(f.id)) continue;
      const why = this.useReason(f, layout, seen, blocked);
      if (why) return why;
    }
    return null;
  }

  /** 놓기(들고 있던 가구를 새 자리로) — 판정은 호출측이 먼저 한다 */
  place(f: FurnInstance): void {
    this.placed = this.placed.filter((p) => p.id !== f.id).concat({ ...f });
    this.stored = this.stored.filter((s) => s.id !== f.id);
  }

  /**
   * 191차 — 방에서 아주 치운다(넣어 둔 가구로도 가지 않는다). 아버지의 낚시 상자 = 열면 내 가방이 된다.
   * 치운 id는 `discarded`로 저장해 로드가 기본 배치로 되살리지 않는다(구세이브는 집 씬이 입장 때 플래그로 정리).
   */
  discard(id: string): void {
    this.placed = this.placed.filter((p) => p.id !== id);
    this.stored = this.stored.filter((p) => p.id !== id);
    if (!this.discarded.includes(id)) this.discarded.push(id);
  }

  /** 넣어 두기 */
  store(id: string): boolean {
    const f = this.placed.find((p) => p.id === id) ?? this.stored.find((s) => s.id === id);
    if (!f || !FURN_DEFS[f.kind].storable) return false;
    this.placed = this.placed.filter((p) => p.id !== id);
    if (!this.stored.some((s) => s.id === id)) this.stored.push({ ...f });
    return true;
  }

  // ── 옷장 · 수납 선반 ────────────────────────────────

  slots(kind: HomeStorageKind): (InvItem | null)[] {
    return this.boxes[kind];
  }

  accepts(kind: HomeStorageKind, item: InvItem): boolean {
    // 234차 — 귀속(이야기가 준 장비)도 집에는 둘 수 있다(구: 가방 말고 둘 곳이 없어 가방이 차고, 보상을 못 받는 일이 잦았다 — 감사 중간-1).
    //  집 보관함은 내 것이라 판매 · 양도 금지와 부딪치지 않는다.
    if (item.equipped) return false;
    if (itemKeepReason(item.id)) return false;   // 234차 — 맡은 물건 · 프롤로그 물건은 집에 넣어 두지 않는다(그 일이 막힌다)
    if (InventoryStore.coolerRemovalBlocked(item.id)) return false;   // 280차 — 담긴 것이 있는 마지막 쿨러 · 바칸
    return HOME_STORAGE[kind].accepts.includes(item.category);
  }

  firstEmpty(kind: HomeStorageKind): number {
    return this.boxes[kind].findIndex((s) => s === null);
  }

  /** 보관 — 같은 아이템(쌓이는 것)이 이미 있으면 그 칸에 합친다 */
  put(kind: HomeStorageKind, item: InvItem, qty: number): boolean {
    const arr = this.boxes[kind];
    const same = arr.findIndex((s) => s && s.id === item.id && !isInstanceItem(item));   // 282차 — 장비 · 단단한 루어는 개체마다 한 칸
    if (same >= 0) { arr[same]!.qty += qty; return true; }
    const idx = this.firstEmpty(kind);
    if (idx < 0) return false;
    arr[idx] = { ...item, qty };
    return true;
  }

  take(kind: HomeStorageKind, slot: number): InvItem | null {
    const arr = this.boxes[kind];
    const it = arr[slot] ?? null;
    if (it) arr[slot] = null;
    return it;
  }

  /** 한 칸에서 들어낸 것을 되돌린다 (가방이 꽉 차 꺼내지 못했을 때) */
  restore(kind: HomeStorageKind, slot: number, item: InvItem): void {
    this.boxes[kind][slot] = item;
  }

  // ── 307차 집 안 구경 ─────────────────────────────────

  /**
   * 손님에게 보낼 집 안 모습 — 방에 놓인 가구 · 목마른 화분 · 켠 스탠드 · 수조 속 고기(종 · 몸길이 · 성별)만.
   * 옷장 · 선반 · 넣어 둔 가구 · 고양이 정은 싣지 않는다(주인 몫).
   */
  interiorView(now = Date.now()): Omit<MpHomeInteriorView, 'fishPrint'> {
    const tanks: MpHomeInteriorView['tanks'] = {};
    for (const f of this.placed) {
      if (f.kind !== 'aquarium') continue;
      tanks[f.id] = this.tank(f.id).map((x) => ({ speciesId: x.speciesId, lengthCm: x.lengthCm, sex: x.sex }));
    }
    return {
      placed: this.placed.map((f) => ({ id: f.id, kind: f.kind, tx: f.tx, ty: f.ty, dir: f.dir })),
      dryPlants: this.placed.filter((f) => f.kind === 'plant' && this.plantDry(f.id, now)).map((f) => f.id),
      lampsOn: this.placed.filter((f) => f.kind === 'stand' && this.isLampOn(f.id)).map((f) => f.id),
      tanks,
      pets: petsView(this.pets, now),
    };
  }

  // ── 세이브 ──────────────────────────────────────────

  serialize(): HomeSaveState {
    const copy = (a: (InvItem | null)[]): (InvItem | null)[] => a.map((s) => (s ? { ...s } : null));
    return {
      placed: this.placed.map((f) => ({ ...f })),
      stored: this.stored.map((f) => ({ ...f })),
      wardrobe: copy(this.boxes.wardrobe),
      shelf: copy(this.boxes.shelf),
      plantWateredMs: this.plantWateredMs,
      watered: { ...this.watered },
      lampOn: { ...this.lampOn },
      pets: clonePets((this.settlePets(), this.pets)),
      tanks: Object.fromEntries(Object.entries(this.tanks).map(([k, v]) => [k, v.map((f) => ({ ...f }))])),
      discarded: [...this.discarded],
      savedAtMs: Date.now(),
      layoutV: HOME_LAYOUT_V,
      vases: Object.fromEntries(Object.entries(this.vases).map(([k, v]) => [k, { ...v }])),
      petCare: clonePetCare(this.care),
    };
  }

  /**
   * 로드 — 구세이브(필드 없음)는 기본 배치. 알 수 없는 종류는 버리고, 기본 배치에 새로 생긴 가구
   * (세이브에 없는 id)는 기본 자리가 비어 있으면 놓고 아니면 넣어 둔 목록에 넣는다(유실 금지).
   */
  deserialize(s?: Partial<HomeSaveState>): void {
    this.resetAll();
    if (!s) return;
    if (Array.isArray(s.discarded)) this.discarded = s.discarded.filter((x): x is string => typeof x === 'string');
    const valid = (f: FurnInstance | null | undefined): f is FurnInstance =>
      !!f && typeof f.id === 'string' && !!FURN_DEFS[f.kind as FurnKind] && DIRS.includes(f.dir);
    if (Array.isArray(s.placed) && (s.layoutV ?? 1) < HOME_LAYOUT_V) {
      // 363차 — 방이 1m 칸으로 넓어져 옛 자리가 맞지 않는다: 기본 가구는 새 기본 자리로, 산 가구는 넣어 둔 목록으로(잃지 않는다)
      const old = s.placed.concat(s.stored ?? []).filter(valid);
      const defIds = new Set(DEFAULT_LAYOUT.map((d) => d.id));
      this.placed = DEFAULT_LAYOUT.filter((d) => !this.discarded.includes(d.id)).map((d) => ({ ...d }));
      this.stored = old.filter((o) => !defIds.has(o.id)).map((o) => ({ ...o, tx: 0, ty: 0 }));
    } else if (Array.isArray(s.placed)) {
      this.placed = s.placed.filter(valid).map((f) => ({ ...f }));
      this.stored = (s.stored ?? []).filter(valid).filter((f) => !this.placed.some((p) => p.id === f.id)).map((f) => ({ ...f }));
      for (const d of DEFAULT_LAYOUT) {
        if (this.placed.some((p) => p.id === d.id) || this.stored.some((p) => p.id === d.id)) continue;
        if (this.discarded.includes(d.id)) continue;
        const others = this.placed;
        if (this.checkPlace(d, others).ok) this.placed.push({ ...d });
        else this.stored.push({ ...d });
      }
      // 넣을 수 없는 가구(침대)가 넣어 둔 목록에 있으면 기본 자리로 되돌린다
      for (const f of this.stored.filter((x) => !FURN_DEFS[x.kind].storable)) {
        this.stored = this.stored.filter((x) => x !== f);
        this.placed.push({ ...(DEFAULT_LAYOUT.find((d) => d.id === f.id) ?? f) });
      }
    }
    // 280차 — 게임을 끈 동안은 신선도가 멈춘다(가방 · 쿨러 · 거치대와 같은 규칙) — 선반에 둔 생미끼만 꺼진 동안 상했다
    const gap = typeof s.savedAtMs === 'number' ? Math.max(0, Date.now() - s.savedAtMs) : 0;
    for (const k of ['wardrobe', 'shelf'] as HomeStorageKind[]) {
      const src = s[k];
      if (!Array.isArray(src)) continue;
      src.forEach((it, i) => {
        if (i >= HOME_STORAGE[k].slots) return;
        this.boxes[k][i] = it ? { ...it, ...(it.conditionSinceMs !== undefined ? { conditionSinceMs: it.conditionSinceMs + gap } : {}) } : null;
      });
    }
    // 화분 — 190차 개체별 맵이 우선, 없으면 구세이브 단일 값을 기본 화분에
    if (s.watered && typeof s.watered === 'object') {
      for (const [k, v] of Object.entries(s.watered)) if (typeof v === 'number' && Number.isFinite(v)) this.watered[k] = v;
    } else if (typeof s.plantWateredMs === 'number' && Number.isFinite(s.plantWateredMs)) {
      this.watered.plant = s.plantWateredMs;
    }
    if (s.lampOn && typeof s.lampOn === 'object') for (const [k, v] of Object.entries(s.lampOn)) this.lampOn[k] = !!v;
    // 356 C — 꽃병(게임을 끈 동안은 시드는 시계도 멈춘다)
    if (s.vases && typeof s.vases === 'object') {
      for (const [k, v] of Object.entries(s.vases)) {
        if (v && typeof v.sp === 'string' && typeof v.sinceMs === 'number') this.vases[k] = { sp: v.sp, bouquet: !!v.bouquet, sinceMs: v.sinceMs + gap };
      }
    }
    // 364차 — 반려동물(게임을 끈 동안은 스탯이 흐르지 않는다 — 흐른 시각을 지금으로)
    if (s.pets && typeof s.pets === 'object') {
      const ok = (p: PetState | null | undefined): p is PetState => !!p && typeof p.uid === 'string' && !!PET_BREEDS[p.breedId as PetBreedId] && !!p.stats;
      this.pets = {
        cat: ok(s.pets.cat) && PET_BREEDS[s.pets.cat.breedId].species === 'cat' ? clonePet(s.pets.cat) : null,
        dog: ok(s.pets.dog) && PET_BREEDS[s.pets.dog.breedId].species === 'dog' ? clonePet(s.pets.dog) : null,
        boarded: (s.pets.boarded ?? []).filter((b) => b && ok(b.pet)).map((b) => ({ pet: clonePet(b.pet), keeperId: String(b.keeperId ?? 'neighbor'), sinceMs: Number(b.sinceMs) || Date.now() })),
        carried: s.pets.carried === 'cat' || s.pets.carried === 'dog' ? s.pets.carried : null,
        walking: !!s.pets.walking,
      };
      if (this.pets.carried && !this.pets[this.pets.carried]) this.pets.carried = null;
      if (this.pets.walking && (!this.pets.dog || this.pets.carried === 'dog')) this.pets.walking = false;
    }
    this.petsTickMs = Date.now();
    // 365차 — 반려동물 살림(없으면 새것 · 칸마다 빈 값은 기본값)
    if (s.petCare && typeof s.petCare === 'object') {
      const c = s.petCare, base = newPetCare();
      const tl = (t?: PetToiletState): PetToiletState => ({ ...newToilet(), ...(t ?? {}) });
      this.care = {
        bowls: { cat: c.bowls?.cat ? { ...c.bowls.cat } : null, dog: c.bowls?.dog ? { ...c.bowls.dog } : null },
        waterDay: typeof c.waterDay === 'number' ? c.waterDay : undefined,
        toilets: { cat: tl(c.toilets?.cat), dog: tl(c.toilets?.dog) },
        accidents: Array.isArray(c.accidents) ? c.accidents.filter((a) => a && typeof a.c === 'number').map((a) => ({ ...a })) : [],
        stray: { ...base.stray, ...(c.stray ?? {}), fedDays: Array.isArray(c.stray?.fedDays) ? [...c.stray.fedDays] : [] },
        sendOffDay: c.sendOffDay, mouseRollDay: c.mouseRollDay, mouseAtDoor: !!c.mouseAtDoor, sendOffActive: Number(c.sendOffActive) || 0,
        rescue: { ...newRescueDog(), ...(c.rescue ?? {}) },
        shelterTaken: Array.isArray(c.shelterTaken) ? c.shelterTaken.filter((x) => typeof x === 'string').slice(-60) : [],
        carrierKind: c.carrierKind === 'kennel' ? 'kennel' : c.carrierKind === 'small' ? 'small' : undefined,
        // 367차 — 늦은 품종 이야기(없으면 새로 · 칸마다 빈 값은 기본값)
        late: {
          ...newLateBreedState(), ...(c.late ?? {}),
          arrived: Array.isArray(c.late?.arrived) ? c.late.arrived.filter((a) => a && typeof a.id === 'string').map((a) => ({ id: a.id, day: Number(a.day) || 0 })) : [],
          done: Array.isArray(c.late?.done) ? c.late.done.filter((x) => typeof x === 'string') : [],
          breederTaken: Array.isArray(c.late?.breederTaken) ? c.late.breederTaken.filter((x) => typeof x === 'string').slice(-60) : [],
          waryEased: Array.isArray(c.late?.waryEased) ? c.late.waryEased.filter((x) => typeof x === 'string') : [],
        },
        // 368차 — 산책 살림(없으면 새로)
        walk: {
          jobs: Object.fromEntries(Object.entries(c.walk?.jobs ?? {}).filter(([, j]) => j && (j.stage === 'active' || j.stage === 'found' || j.stage === 'done'))
            .map(([k, j]) => [k, { stage: j.stage, day: Number(j.day) || 0 }])),
          wary: Object.fromEntries(Object.entries(c.walk?.wary ?? {}).filter(([, d]) => typeof d === 'number')),
          lostTaken: Array.isArray(c.walk?.lostTaken) ? c.walk.lostTaken.filter((x) => typeof x === 'string').slice(-40) : [],
        },
      };
    }
    this.syncOwnerMults();   // 367차 — 허가 받은 집의 정 · 훈련 배율
    if (s.tanks && typeof s.tanks === 'object') {
      for (const [k, v] of Object.entries(s.tanks)) {
        // 378 — 갯것 별명(해루질 돌문어 → 돌문어)은 어종 id로 옮기고 채집물 표식을 붙인다
        if (Array.isArray(v)) this.tanks[k] = v.filter((f) => f && typeof f.speciesId === 'string').slice(0, TANK_SLOTS)
          .map((f) => (FORAGE_SPECIES_ALIAS[f.speciesId] ? { ...f, speciesId: FORAGE_SPECIES_ALIAS[f.speciesId]!, forage: true } : { ...f }));
      }
    }
  }

  resetAll(): void {
    this.placed = DEFAULT_LAYOUT.map((f) => ({ ...f }));
    this.stored = [];
    this.boxes = {
      wardrobe: new Array(HOME_STORAGE.wardrobe.slots).fill(null),
      shelf: new Array(HOME_STORAGE.shelf.slots).fill(null),
    };
    this.watered = { plant: Date.now() };
    this.vases = {};
    this.lampOn = {};
    this.pets = { cat: null, dog: null, boarded: [], carried: null, walking: false };
    this.petsTickMs = Date.now();
    this.care = newPetCare();
    this.syncOwnerMults();
    this.tanks = {};
    this.discarded = [];
  }
}

/**
 * 307차 — 손님이 보는 **주인 집 안(읽기 전용 사본)**. 제 집(`HomeStore` · 세이브)과 따로 든 상자라
 * 집 안 장면이 무엇을 해도 손님 세이브에는 닿지 않는다. 모르는 가구 종류 · 방위는 버린다.
 */
export function createHomeViewStore(iv: MpHomeInteriorView | undefined, now = Date.now()): HomeStoreManager {
  const s = new HomeStoreManager();
  // 364차 — 주인 집 반려동물(모습만 — 손님 쪽에서 스탯은 흐르지 않는다)
  for (const v of iv?.pets ?? []) {
    const b = PET_BREEDS[v.breedId as PetBreedId];
    if (!b || s.pets[b.species]) continue;
    const p = createPet({ breedId: b.id, name: v.name, ageMonths: v.months, route: 'story', nowMs: now, sex: v.sex, affection: 50 });
    p.stats.full = 80;
    s.pets[b.species] = p;
  }
  s.placed = (iv?.placed ?? [])
    .filter((f) => !!FURN_DEFS[f.kind as FurnKind] && DIRS.includes(f.dir))
    .map((f) => ({ id: f.id, kind: f.kind as FurnKind, tx: f.tx, ty: f.ty, dir: f.dir }));
  s.stored = [];
  s.watered = {};
  for (const id of iv?.dryPlants ?? []) s.watered[id] = now - PLANT_DRY_MS - 60_000;
  s.lampOn = {};
  for (const id of iv?.lampsOn ?? []) s.lampOn[id] = true;
  s.tanks = {};
  for (const [id, list] of Object.entries(iv?.tanks ?? {})) {
    s.tanks[id] = list.slice(0, TANK_SLOTS).map((x) => ({ speciesId: x.speciesId, nameKo: '', lengthCm: x.lengthCm, weightG: 0, sex: x.sex, addedMs: 0 }));
  }
  s.discarded = [];
  return s;
}

function clonePet(p: PetState): PetState {
  return {
    ...p, stats: { ...p.stats }, personality: { ...p.personality }, training: { ...(p.training ?? { sit: 0, paw: 0, wait: 0 }) },
    sick: p.sick ? { ...p.sick } : null, permitSteps: p.permitSteps ? [...p.permitSteps] : undefined, walk: p.walk ? { ...p.walk } : undefined,
    lastPlayMs: p.lastPlayMs ?? 0, lastGroomMs: p.lastGroomMs ?? 0, lastCalmMs: p.lastCalmMs ?? 0, lastPetMs: p.lastPetMs ?? 0,
  };
}
function clonePetCare(c: PetCareSave): PetCareSave {
  return {
    ...c, bowls: { cat: c.bowls.cat ? { ...c.bowls.cat } : null, dog: c.bowls.dog ? { ...c.bowls.dog } : null },
    toilets: { cat: { ...c.toilets.cat }, dog: { ...c.toilets.dog } }, accidents: c.accidents.map((a) => ({ ...a })),
    stray: { ...c.stray, fedDays: [...c.stray.fedDays] },
    rescue: { ...(c.rescue ?? newRescueDog()) }, shelterTaken: [...(c.shelterTaken ?? [])],
    late: c.late ? { ...c.late, arrived: c.late.arrived.map((a) => ({ ...a })), done: [...c.late.done], breederTaken: [...c.late.breederTaken], waryEased: [...(c.late.waryEased ?? [])] } : newLateBreedState(),
    walk: c.walk ? { jobs: Object.fromEntries(Object.entries(c.walk.jobs).map(([k, j]) => [k, { ...j }])), wary: { ...c.walk.wary }, lostTaken: [...c.walk.lostTaken] } : newPetWalkSave(),
  };
}
function clonePets(h: PetHousehold): PetHousehold {
  return { cat: h.cat ? clonePet(h.cat) : null, dog: h.dog ? clonePet(h.dog) : null, boarded: h.boarded.map((b) => ({ ...b, pet: clonePet(b.pet) })), carried: h.carried ?? null, walking: !!h.walking };
}
/** 364차 — 손님에게 보낼 반려동물 모습 */
export function petsView(h: PetHousehold, now = Date.now()): NonNullable<MpHomeInteriorView['pets']> {
  return [h.cat, h.dog].filter((p): p is PetState => !!p).map((p) => ({ breedId: p.breedId, name: p.name, months: Math.floor(petAgeMonths(p, now)), sex: p.sex }));
}

/** 방 크기 — 씬 판정용 재노출 */
export const HOME_ROOM = { w: ROOM_W, h: ROOM_H, floorTop: FLOOR_TOP };

export const HomeStore = new HomeStoreManager();

// dev 하네스용 (verify-render 스킬 — 하네스의 import는 게임과 다른 모듈 인스턴스를 잡을 수 있다)
if (import.meta.env?.DEV) {
  (globalThis as unknown as { __HOME?: unknown }).__HOME = HomeStore;
}
