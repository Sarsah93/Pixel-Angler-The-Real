/**
 * @file InventoryStore.ts
 * @description 클라이언트 인벤토리 뷰 모델 스토어
 *
 * 인벤토리 패널(InventoryPanel), HUD 퀵슬롯(RegionHud), 상점(ShopPanel),
 * 활용 창(UtilizationPanel)이 공유하는 세션 단위 상태:
 *  - 카테고리(탭)별 5x5 소켓 그리드 — 아이템은 자기 카테고리 그리드의 slot(0~24)을 가짐
 *  - 퀵슬롯 8칸 배정
 *  - 채비(리그) 조립 상태 + 면사매듭 수심 한계(Z_limit)
 *
 * 아이템 아이콘은 임시로 "종류별 통일 아이콘" 정책을 따른다.
 * 데이터 원본(@tra/core UniversalItemDatabase)과의 정식 연동은 추후 작업.
 */

import { LedgerStore } from './LedgerStore.js';
import {
  evaluateFishSellPrice, fishPieceFloorKrw, WEIGHT_SINKER_DB, WeightSinkerKind, getWeightSinkerSpec,
  SINKER_BASE_DRAG_CD, SINKER_BUNDLE_DRAG_CD, SINKER_HOLE_FEEDBACK_MULT,
  LURES_CATALOG_DB, JIGHEAD_WEIGHTS_G, getLureSpec, jigHeadWeightById,
  computeLureRigWeight, getLureCastCd, isKnifeItem, FISH_DATABASE, lineStrengthKg,
  speciesStandardWeightG, ORACLE_FISH_DB, SASHIMI_PLATE_SPECS, type SashimiPlateMeta, type SashimiKnifeTier,
  type GearFaultId, GEAR_FAULTS, gearUsable,
  type MpTradeItem,
  newRigTree, setRigValue, dropMissingItems, RIG_SLOTS, missingParts as treeMissingParts, summarize as treeSummarize, treeFromLegacy, migrateRigTree,
  type RigTreeState, type RigValue, type RigSummary, type RigPartKind, type RigSlotKind, type RigItemView,
  FLASHER_TARGET_SPECIES,
  landingNetSpecOf, gaffSpecOf, gaffSellMult, LANDING_DRAW_SEC, type GaffMark, scuffSellMult,
} from '@tra/core';
import { planRigLoss, TUNING as TUNING_RL, type RigLossCause, type RigLossPlan } from '@tra/core';
// 282차 — 개체 아이템 id(장비 · 단단한 루어는 `<카탈로그 id>#<번호>`) · 403(2)차 — 산지 도장 칸(`<카탈로그 id>@<지역>`)
import { itemBaseId, isInstanceId, makeInstanceId, instanceNumberOf, unsealItemId, originSealOf, sealItemId, type RigStow } from '@tra/core';
import { specialtyTagOf } from '../data/SpecialtyTag.js';
import { clothingSpecOf, CLOTHING_WORN_OUT } from '@tra/core';   // 359(2) 겉옷 · 우산 닳기
import { rodSpecFor, reelSpecFor, forageBaitKeyOf, type RodItemSpec, type ReelItemSpec } from '@tra/core';
import { specialtySellMultAt, parseProduceId as parseProduceIdCore } from '@tra/core';
import { festivalNow } from '../data/FestivalClock.js';   // 298차 — 축제 시계
import { FILLET_SPECIES_SPRITES } from '../data/PixelFilletSpecies.js';   // 321 — 한 면 필렛 그림이 있는 어종인가(세이브 아이콘 고침)
import type { DishData, DishInstance } from '@tra/core';
import { getFireRecipe, dishStarsAt, dishValueKrw, dishInstanceValueKrw, producePrice, packOfLoose, FARM_PACK_CONTAINER, bagsOfLoose, FARM_BAG_CONTAINER, oilBottleDef } from '@tra/core';
import type { SashimiSizeTier } from '@tra/core';
import type { ForageTool, StatusCure, CatchMethod, LineForm } from '@tra/core';
// 273차 — 원줄 · 목줄 내구도(묶인 줄 한 가닥의 마모 — 스풀을 바꾸거나 잘리면 0)
import {
  lineMaterialOf, effectiveLineStrengthKg, lineWearStage, LINE_WEAR_STAGE_KO, addLineWear as addLineWearCore, retieCutM, clampLineWear,
  type LineRole, type LineWearSummary,
} from '@tra/core';
import { ExternalDataStore } from './ExternalDataStore.js';
import { DiscoveryStore } from './DiscoveryStore.js';
import { isGod } from '../dev/DevMode.js';
import { refreshTackleArtKey } from '../data/TackleTextures.js';
import { resolveFishTexture } from '../data/FishTextures.js';
import { applyItemVitals, refreshNutritionVitals } from '../data/ItemVitals.js';
import { applyCookItemFields, COOK_CORNER, cookCornerTemplate } from '../data/CookItems.js';
import { PRODUCE_SUB, cropItemTemplate, migrateLegacyPackItem } from '../data/CropItems.js';
import { millItemTemplate } from '../data/MillItems.js';
import { cureItemTemplate } from '../data/CureItems.js';
import { processedItemTemplate, PROCESSED_SUB } from '../data/ProcessedItems.js';   // 295차 — 지역 가공품
import { StoryStore } from './StoryStore.js';
import { CoolerStore } from './CoolerStore.js';
import { LiveWellStore } from './LiveWellStore.js';   // 410
import { migrateCatchItemId, migrateSpeciesId, migrateForageName } from '../data/SpeciesMigration.js';
import { SHOP_CATALOG, CARD_RIG_ENTRIES, lineWearMultOf, hookStrengthKgOf } from '../data/ShopCatalog.js';
import { rigViewOf, isPackItem } from './RigParts.js';
import { flowerItemTemplate, flowerFormTemplate } from '../data/FlowerItems.js';   // 356차 — 들꽃
import { itemKeepReason } from './ItemKeepGuard.js';
import { canonicalItemId, upgradeButcheryWeightName } from './ItemIdAlias.js';

/** 인벤토리 카테고리 탭 */
export type InvCategory = 'gear' | 'consumable' | 'food' | 'tackle' | 'lure' | 'quest' | 'etc';

/**
 * 신선도 상태.
 * 시간 경과 전이는 선형 체인이 아니라 **상태 그래프**(CONDITION_NEXT)를 따른다:
 *   ① 활어 → 신선 → 보통 → 나쁨 → 부패
 *   ② 냉동 → 해동 → 나쁨 → 부패
 *   ③ 냉장 → 보통 → 나쁨 → 부패
 * (냉장/냉동은 보관 방식 라벨 — 시간이 지난다고 신선→냉장, 냉장→냉동이 되지 않는다)
 */
export type InvCondition =
  | 'live'      // 활어 — 갓 잡힘/출하 직후 (10분)
  | 'fresh'     // 신선 — 조리 시 좋은 결과 (3시간)
  | 'normal'    // 보통 — 조리는 가능하나 사시미 불가 (5시간)
  | 'chilled'   // 냉장 — 1~5도 보관, 사시미 가능 (상온 1시간 → 보통)
  | 'frozen'    // 냉동 — 조리 불가 상태 (상온 3시간 → 해동)
  | 'thawed'    // 해동 — 습기를 머금음 (1.5시간 → 나쁨)
  | 'bad'       // 나쁨 — 회/직접 섭취 불가 (2시간 → 부패)
  | 'spoiled';  // 부패 — 사용 금지, 종착 상태

/** 카테고리별 기본 소켓 수 (5x5) — 가방 미착용 기준선 */
export const GRID_CAPACITY = 25;
/**
 * 가방 착용 시 상한 (148차 — 30 → **37**).
 *
 * 135차의 30은 "패널에 6행까지만 그릴 수 있다"는 **렌더 한계**였고, 그 탓에
 * `bagSlots` 8·10·12 가방(원정 가방·가이드 가방·항해 가방)이 전부 30으로 클램프되어
 * **서로 같은 효과**가 되어 있었다(미구현이 아니라 죽은 보상).
 * 148차에서 `InventoryPanel`을 윈도우드 스크롤로 바꿔 행 수 제약이 사라졌으므로
 * 상한을 **최대 `bagSlots`(12) 기준 25 + 12 = 37**로 올린다.
 * → 3/5/8/10/12 = 28/30/33/35/37칸으로 사다리 5단계가 전부 분화된다.
 */
export const GRID_CAPACITY_MAX = 37;

/**
 * 착용 중 아이템의 slot 값 — **그리드에서 빠진 상태** (사용자 지시 2026-08-05).
 * 장착한 장비는 인벤토리 소켓을 차지하지 않는다(소켓 확보 + 장비창 연계).
 * `itemAtSlot`은 0~24만 조회하므로 -1은 어떤 소켓에도 잡히지 않는다.
 */
export const SLOT_EQUIPPED = -1;

/**
 * 상점 매입 비율 — 상점은 시세(통째 어획물 = 경락가 · 그 밖 = 기준가)의 이만큼만 쳐 준다.
 * 시세대로 받는 길은 위판(경매 · 수수료 3~6%)이고, 값을 올리는 길은 손질 → 회 접시 · 요리다.
 */
export const SHOP_BUY_RATE = 0.6;

/** 착용/해제 결과 — 실패 사유를 UI가 그대로 안내한다 (예: 인벤토리 칸 부족) */
export interface EquipResult {
  ok: boolean;
  reason?: string;
}

export const CATEGORY_LABEL: Record<InvCategory, string> = {
  gear: '장비',
  consumable: '소모품',
  food: '음식',
  tackle: '낚시용품',
  lure: '루어',
  quest: '퀘스트',
  etc: '기타',
};

export const CONDITION_LABEL: Record<InvCondition, string> = {
  live: '활어',
  fresh: '신선',
  normal: '보통',
  chilled: '냉장',
  frozen: '냉동',
  thawed: '해동',
  bad: '나쁨',
  spoiled: '부패',
};

export const CONDITION_COLOR: Record<InvCondition, string> = {
  live: '#c07cff',
  fresh: '#4af2a1',
  normal: '#cfd06a',
  chilled: '#66b8ff',
  frozen: '#dfe9ff',
  thawed: '#9ab8d8',
  bad: '#ff9a5a',
  spoiled: '#ff6b6b',
};

/** 신선도 상태 설명 (상세보기 표시용) */
export const CONDITION_DESC: Record<InvCondition, string> = {
  live: '낚시 혹은 출하된 지 얼마 지나지 않은 살아있는 상태.',
  fresh: '신선한 재료의 상태. 조리(요리) 시 좋은 결과를 얻을 수 있음.',
  normal: '상온에서 시간이 지난 상태. 조리는 문제 없으나 사시미(회)로 취급할 수 없음.',
  chilled: '1~5도 냉장 보관 상태. 사시미(회)로 취급해도 큰 문제가 없음.',
  frozen: '영하에서 동결된 상태. 일부 재료(얼음 등) 외에는 냉동 그대로 조리 불가.',
  thawed: '냉동 재료가 상온에서 습기를 머금으며 해동된 상태.',
  bad: '상온에 오래 방치된 상태. 회/직접 섭취 불가, 조리에 사용해도 문제가 생길 수 있음.',
  spoiled: '조리/요리에 사용하면 안 되며 질병이 발생할 수 있는 상태. 빨리 처분 권장.',
};

/**
 * 356차 — 꺾은 꽃(condProfile 'flower')의 상태 이름 · 설명. 생선 말(신선 · 부패)이 아니라 꽃 말(싱싱함 · 시듦)로 읽힌다.
 * 상태 그래프는 기본과 같은 열쇠(fresh → normal → bad → spoiled)를 쓰고 시간만 다르다(합 `TUNING.flora.wiltHours`).
 */
const FLOWER_COND_LABEL: Partial<Record<InvCondition, string>> = { fresh: '싱싱함', normal: '조금 시듦', bad: '시듦', spoiled: '말라 버림' };
const FLOWER_COND_DESC: Partial<Record<InvCondition, string>> = {
  fresh: '갓 꺾은 꽃. 꽃잎이 팽팽하다.',
  normal: '꽃잎 끝이 조금 처졌다. 아직 건넬 만하다.',
  bad: '꽃잎이 축 늘어졌다. 곧 말라 버린다.',
  spoiled: '바싹 말라 버렸다. 선물로는 어렵다.',
};
/** 356차 — 아이템 상태 이름(꽃이면 꽃 말) */
export function condLabel(item: { condition?: InvCondition; condProfile?: InvItem['condProfile'] }): string {
  if (!item.condition) return '';
  return (item.condProfile === 'flower' ? FLOWER_COND_LABEL[item.condition] : undefined) ?? CONDITION_LABEL[item.condition];
}
/** 356차 — 아이템 상태 설명(꽃이면 꽃 말) */
export function condDesc(item: { condition?: InvCondition; condProfile?: InvItem['condProfile'] }): string {
  if (!item.condition) return '';
  return (item.condProfile === 'flower' ? FLOWER_COND_DESC[item.condition] : undefined) ?? CONDITION_DESC[item.condition];
}

/** 손 도구 종류 (좌/우 손 착용 대상) */
export type HandTool = 'rod' | 'net' | 'knife' | 'watering_can' | 'umbrella' | 'gaff';   // 373 C 갸프   // 359(5) 우산 — 손에 든 때만 비 오면 편다(오른손 · 왼손)

/** 착용 손 (L = 왼손, R = 오른손) */
export type EquipHand = 'L' | 'R';

/**
 * 미완성 사시미 접시 — 플레이팅 진행 상태 (135차, 사용자 지시).
 *
 * 조각이 남은 채 접시를 빼면 조각을 흩뜨리지 않고 **접시 통째로 아이템화**해 보관한다.
 * 다시 도마(사시미 영역)에 올리면 방위·조각 배치가 그대로 복원돼 이어 담을 수 있다.
 *
 * ⚠ 완성 전에는 **판매 불가**(가격표가 조각 수 만석을 전제로 세워져 있다 — 66·68차).
 *   섭취는 가능하고, 신선도는 **가장 먼저 상하는 조각**을 그대로 계승해 무한 보관을 막는다.
 */
export interface PlateWipPiece {
  /** 조각 아이템 스냅샷 (해체 시 그대로 인벤토리로 돌아간다) */
  tmpl: InvItem;
  speciesId: string;
  weightG: number;
  /** 고급 사시미 조각 여부 (전 조각 고급이어야 완성품이 '고급') */
  adv: boolean;
}

export interface PlateWipData {
  /** 접시 아이템 스냅샷 (식기 — 완성 시 소모, 해체 시 반환) */
  plate: InvItem;
  size: SashimiSizeTier;
  /** 활성 방위 (0~3) — 다시 올렸을 때 담던 자리에서 이어진다 */
  rotation: number;
  /** [우상, 좌상, 좌하, 우하] 방위별 조각 */
  quads: PlateWipPiece[][];
}

/** 인벤토리 아이템 인스턴스 (클라이언트 뷰 모델) */
export interface InvItem {
  id: string;
  name: string;
  /** 종류별 통일 아이콘 (임시 — 추후 도트 에셋 교체) */
  icon: string;
  /** 픽셀 이미지 아이콘 텍스처 키 (지정 시 이모지 대신 이미지 표시) */
  iconTexture?: string;
  category: InvCategory;
  /** 표시용 소분류 (미끼/라인/바늘/채비 부속, 장비 부위 등) */
  subCategory: string;
  /** 자기 카테고리 그리드 내 소켓 위치 (0~24) */
  slot: number;
  qty: number;
  /** 기준가 (원) — 상점 판매가 산정 기준 */
  basePrice: number;
  /** 신선도 (음식/미끼류만) */
  condition?: InvCondition;
  /** 현재 신선도 단계가 시작된 시각 (ms) — 변질 카운트다운 기준. 어창(쿨러) 안은 정지 */
  conditionSinceMs?: number;
  /** 착용 가능 여부 (장비류) */
  equippable: boolean;
  equipped?: boolean;
  /** 손 도구 종류 (낚싯대/뜰채 — 좌/우 손 선택 착용) */
  tool?: HandTool;
  /** 착용 중인 손 (손 도구만) */
  equippedHand?: EquipHand;
  /** 373 C 허리 칸에 찬 뜰채 · 갸프(좌 · 우) — 1인칭에서 꺼내는 데 시간이 들지 않는다 */
  equippedWaist?: EquipHand;

  // ── 낚싯줄 스풀 제원 ──
  lineMaterial?: 'nylon' | 'fluorocarbon' | 'pe_braid' | 'monofilament';
  lineForm?: LineForm;
  lineLengthM?: number;
  /** 206차 — 원줄·목줄 스풀에서 이미 잘려 나간 길이(m). `lineLengthM`을 다 쓰면 스풀 하나가 소모된다(구세이브 = 0) */
  lineUsedM?: number;
  lineNo?: number;
  lineDiameterMm?: number;
  lineStrengthLb?: number;
  /** 192차 — 채비 칸 종류(없으면 `RigParts.partKindOf`가 이름·제원으로 추정) */
  rigPart?: RigPartKind;
  /** 192차 — 묶음추·카드 채비의 바늘 수 */
  kitHooks?: number;
  /** 193차 — 카드 채비 바늘에 반짝이 깃(스킨)이 붙어 있다(미끼 없이도 전갱이가 문다) */
  cardFlasher?: boolean;
  /** 196차 — 카드 채비 대상 어종(열기 · 전갱이) — 그 어종 가중 +30% */
  cardTarget?: string;
  /** 196차 — 뜰채 자루 길이(m). 발판 높이 + 0.5m에 닿으면 바늘 빠짐 0 */
  netReachM?: number;
  /** 373 C 뜰채 테 지름(cm) — 담을 수 있는 고기 크기 */
  netHoopCm?: number;

  /**
   * 밑밥 재료 종류 (U 밑밥 품질 탭 드래그 앤 드랍 대상) —
   * powder = 빵가루/집어 파우더(들이붓기 연출) / krill = 냉동 크릴 블록(쪼개짐 연출) /
   * grain = 압맥/옥수수(낱알 낙하 연출)
   */
  chumKind?: 'powder' | 'krill' | 'grain';

  // ── 어획물 전용 (subCategory === '어획물') ──
  // 개체별 실측치를 보존해야 어판장 수매가(evaluateFishSellPrice)를 산정할 수 있다.
  // 이 값이 없으면 basePrice 폴백으로 계산된다.
  /** 어종 ID (오라클/FISH_DATABASE 표준 ID) */
  speciesId?: string;
  /** 개체 몸길이 (cm) */
  lengthCm?: number;
  /** 개체 무게 (g) */
  weightG?: number;
  /** 373 C 갸프로 찍은 자리(아가미 뒤 · 몸통 · 꼬리) — 값이 내리고 놓아줘도 살기 어렵다 */
  gaffMark?: GaffMark;
  /** 373 D 잡은 고기의 성향(엔진 성격 키 — 기록지 · 상세보기 · 일지 한 줄) */
  pers?: string;
  /** 373 D 바늘 걸린 자리(목구멍이면 놓아줘도 살기 어렵다) */
  hookPos?: string;
  /** 410 살림통 · 살림망에서 비늘이 벗겨진 정도(남은 0~49) — 값이 내린다 */
  scuff?: number;
  /**
   * 개체 성별 — 성별로 외형이 달라지는 어종의 이미지/도마 스프라이트 분기용
   * (돌돔 = 40cm↑ 수컷만 줄무늬 소실 · 용치놀래기 = 성전환 체색).
   * 없으면 'F'(무늬 유지) 취급 — 구세이브·성별 무관 어종의 기본값.
   */
  sex?: 'M' | 'F';
  /**
   * 어획 경로 (134차 — 법 규칙 §3 판매 판정). rod = 낚싯대(판매 불가 대상) / trap / gather / bought …
   * 없는 구세이브 어획물은 판정 시 rod로 본다(가장 보수적).
   */
  catchMethod?: CatchMethod;

  /**
   * 미완성 사시미 접시 진행 상태 (135차). 존재하면 **판매 불가 · 도마에 올려 이어 담기 가능**.
   * 신선도(condition/conditionSinceMs)는 가장 먼저 상하는 조각을 계승한다.
   */
  plateWip?: PlateWipData;
  /** 136차 — 장비 고장·파손 상태 (없으면 정상) */
  fault?: GearFaultId;
  /** 371(6) 릴 드랙 노브 칸(1 ~ 12 · 마우스 휠). 없으면 줄 세기의 30%에 가장 가까운 칸(`defaultDragNotch` — 옛 세이브 · 새 릴) */
  dragNotch?: number;
  /** 359(2) 겉옷 · 우산이 닳은 정도(0 ~ 100 · 없으면 새것) — 다 닳으면 따뜻함 · 방수가 절반. 옷가게 · 브랜드 매장에서 수선 */
  wearPct?: number;
  /** 222차 — 손으로 만든 장비의 품질(좋음 · 훌륭함). 고장이 날 때 그만큼 버틴다(`setFault`) */
  craftQuality?: 'good' | 'great';
  /** 223차 — 도면 종이: 읽으면 이 도면(core `CRAFT_BLUEPRINTS` id)을 만들 줄 알게 된다 */
  blueprintId?: string;
  /** 224차 — 포장 묶음: 가방에서 「포장 뜯기」를 하면 이 물건 qty개가 된다(빵가루 반죽 200g → 경단 10개) */
  unpack?: { id: string; qty: number };
  /**
   * 284차 — 무게로 세는 물건: 가방 수량(qty)이 이 g의 배수다(1 = 수량이 곧 g). 털어 낸 깨 · 콩 · 보리 낱알 · 밭 부산물 · 깻묵.
   * 칸 수량 글이 「×480」이 아니라 「480g」 · 「1.2kg」으로 나온다(`ui/QtyLabel`). 없으면 낱개.
   */
  unitG?: number;
  /** 224차 — 장화(신발 칸). 신으면 물가 한 칸 얕은 물에 들어갈 수 있다 */
  wading?: boolean;
  /**
   * 136차 — 누적 사용 횟수(던지고 감은 사이클). 로드·릴은 마모 계수의 입력,
   * 찌는 부력 변성 판정 시점(300회)의 입력이다.
   */
  useCount?: number;

  // ── 원투 메인 싱커(무게추 봉돌) 전용 ──
  /** 봉돌 종류 (고리/구멍/묶음추) — 존재하면 무게추 봉돌 */
  sinkerKind?: WeightSinkerKind;
  /** 봉돌 자중 (g) — 총 무게/침강 속도 산정 */
  sinkerWeightG?: number;
  /** 봉돌 호수 */
  sinkerHo?: number;

  // ── 찌(부력찌/수중찌) 전용 ──
  /**
   * 부력 상당 (g) — **양수 = 부력**(구멍찌/기울찌/제로찌 등 부력찌),
   * **음수 = 침력**(수중찌, 잠길찌의 마이너스 잔존부력).
   * 없으면 이름 기반 폴백(구멍찌 +8 / 수중찌 −8)으로 계산된다.
   */
  floatBuoyG?: number;

  /**
   * 설치형 아이템 — core PLACEMENT_DEFS 키 (텃밭/울타리/수족관 등).
   * 존재하면 인벤토리 '설치하기' → 홈타운 칸 단위 배치 모드 (HOMETOWN_HOME_SPEC).
   */
  placeKey?: string;
  // ── 생존 지표 회복 (125차 — SPEC §4-3) ──
  /** 섭취 시 허기 회복 % (음수 허용) */
  /** 사용 시 스킬 포인트를 전부 환급한다 (127차 P5 — 리스펙 아이템) */
  skillReset?: boolean;
  /**
   * 155차 — 회 조각의 컷 정확도(0~1)와 썰 때 쓴 칼 등급. 접시에 담을 때 별점(칼질·식감)의 재료가 된다.
   * 구 조각(필드 없음)은 0.7·'sashimi'로 본다.
   */
  cutQuality?: number;
  knifeTier?: SashimiKnifeTier;
  /** 155차 — 완성 사시미 접시의 별점 메타(담을 때 확정되는 사실). 상세보기가 「지금」 별점을 다시 센다 */
  sashimi?: SashimiPlateMeta;
  hungerRestore?: number;
  /** 섭취 시 수분 회복 % (음수 허용 — 술은 −8) */
  hydrationRestore?: number;
  /** 섭취 시 체력 회복 */
  hpRestore?: number;
  /**
   * 섭취 시 **피로 회복량** (129차 P7 — 사용자 결정 (b)).
   * ⚠ 부호 주의: **양수 = 피로도가 그만큼 내려간다**(상점 설명의 '피로도 −20' = `fatigueRestore: 20`).
   * 허기·수분과 같은 "회복량" 방향으로 통일했다 — 음수면 피로가 오른다.
   * 수면(침대)은 여전히 피로 0 전량 회복이므로, 음식은 **부분 회복**만 담당한다(경쟁 금지).
   */
  fatigueRestore?: number;
  /**
   * 카페인 리바운드 — 섭취 후 `fatigueReboundMin` **활동 분** 뒤에 피로가 이만큼 되돌아온다.
   * 오프라인·일시정지 중에는 시계가 멈추므로(§4-1 활동 시간 규칙) 로그아웃으로 빚을 피할 수 없다.
   */
  fatigueRebound?: number;
  /** 리바운드까지의 활동 시간(분) */
  fatigueReboundMin?: number;
  /**
   * 구급품 — 이 종류의 치료를 요구하는 상태이상을 전부 제거한다
   * (`StatusEffectDef.cure` 와 매칭: bandage=출혈 / splint=골절 / medicine=감기·독감·식중독 등).
   */
  cureKind?: StatusCure;
  /** 구급품 품질 배율 (1 = 기본. 높을수록 재발 억제·자연치유 단축 강화) */
  medicQuality?: number;
  /** 보양식 — 드레인(허기·수분·피로) 감소 배율 (0.75 = 소모 −25%) */
  drainBuffMult?: number;
  /** 보양식 버프 지속 활동 시간(분) */
  drainBuffMin?: number;
  /** 제작 재료 — 인벤 '기타 › 재료' 분류. 섭취·착용 불가, 도면에서만 소비된다 */
  craftMaterial?: boolean;
  /**
   * 귀속 (141차) — 메인 퀘스트가 준 장비. **판매·양도 불가**(상점 매입 목록 제외 · 상세보기 '귀속' 행).
   * 이야기가 주는 고급 장비를 현금화하는 우회를 막는다. 착용·수리·버리기는 가능.
   */
  bound?: boolean;
  /**
   * 거래로 받은 것 (146차). 233차 — **계보로 이어진다**: 거래로 받은 원물을 손질한 필렛 · 그 필렛으로 뜬 회 ·
   * 그 재료로 만든 요리도 이 표식을 단다. 「직접 마련한 것만」 받는 퀘스트 목표(`StoryObjective.ownOnly`)가
   * 이 표식이 붙은 것으로 한 손질 · 회 · 요리 · 판매는 세지 않는다(다른 퀘스트는 그대로 인정).
   */
  traded?: boolean;
  /**
   * 가방(등 슬롯) — 착용 시 늘어나는 인벤토리 칸 수 (135차 가방 사다리 1단계).
   * 기본 25칸 위에 얹히며, 패널 레이아웃 한계로 **총 30칸(6행)까지**만 반영된다.
   */
  bagSlots?: number;
  // ── 인-맵 채집·통발 (121차) ──
  /** 헤드랜턴 루멘 — 야간 채집 스팟 발견 반경 */
  lampLumens?: number;
  /** 채집 도구 종류 (집게/갈고리 — 뜰채는 tool 'net') */
  forageTool?: ForageTool;
  /** 통발 아이템 → TrapDatabase id (설치 시 1개 소모·수거 시 반환) */
  trapSpecId?: string;
  /** 채집물(해루질·통발 생물) — 강원 조례상 판매·유통 금지 (상점 매입 거부) */
  forageCatch?: boolean;
  /**
   * 294차 — 얻은 지역(WorldMap 지역 id — 홈타운 텃밭은 속초). 지역 특산(`RegionalSpecialty`) 판정 · 상세보기 「특산」 · 판매가 배율.
   * 없으면 옛 세이브 · 상점에서 산 것 — 특산으로 치지 않는다.
   */
  originRegion?: string;
  /**
   * 229차 — 패류독소 채취 금지 기간에 캔 조개류(홍합 · 바지락 · 굴). 먹으면 익혀도 일정 확률로 식중독.
   * 슬롯에 보라색 물방울 아이콘 · 상세보기에 경고. 요리에 넣으면 완성 요리로 옮겨 간다.
   */
  toxin?: boolean;

  /**
   * 손질 부산물 종류 (subCategory '부산물') — 어종명 접두 개별 아이템 (2026-07-29 세분화):
   *  head=생선 머리 / spine=척추뼈 / rib=갈빗대뼈 (3종 = 매운탕/지리 재료, 요리 탭 사용) /
   *  viscera=내장 (우클릭 '만들기' → 밑밥 전환, 신선도 급감 프로필) / skin=껍질(구이·육수) /
   *  boneHead=구 중골·머리 통합 (레거시 세이브 호환)
   */
  byproductKind?: 'boneHead' | 'skin' | 'head' | 'spine' | 'rib' | 'pin' | 'viscera';
  /**
   * 신선도 감쇄 프로필 — 기본 그래프 대신 특수 전이를 쓰는 아이템 (viscera:
   * 활어 10분 → 곧바로 나쁨 → 1시간 후 부패. 사용자 지정 2026-07-29)
   * 229차 — krill_block: 급랭 백크릴(냉동 → 상온 1시간이면 해동 → 해동 3시간 → 부패). 해동 전엔 밑밥도 못 개고 포장도 못 뜯는다.
   *          krill_bait: 미끼용 크릴(해동 3시간 → 부패). 부패한 크릴을 끼우면 입질 −20%.
   *          300 D — 언 시간 4시간 → 1시간(사용자 「실제로 한 시간 상온이면 다 녹는다」).
   */
  condProfile?: 'viscera' | 'krill_block' | 'krill_bait' | 'flower';

  // ── 불요리 (154차 — `data/CookItems.ts` 테이블이 정본 · 세이브 백필 공유) ──
  /** 조리 재료 id (core COOK_INGREDIENTS) — 식자재·양념 아이템 */
  cookIngredient?: string;
  /** 1 qty가 몇 단위인가 (생수 1병 = 2.5컵 · 쌀 1kg = 6컵) */
  cookUnitsPerQty?: number;
  /** 용기 (core COOKWARES id) — 화구에 올린다 */
  cookwareId?: string;
  /** 화구 (core HEAT_SOURCES id) — 인벤토리 [화구 설치] */
  stoveHeatId?: string;
  /** 연료 (core FUELS id) — 화구에 끼운다 */
  fuelId?: string;
  /** 완성 요리 — 맛 별 5개의 완성 시 기준값. 조회 시 시간 감쇠(`CookingStore.starsOfItem`) */
  dish?: DishData;
  /** 완성 요리 개체 (156차 — 주재료 어종·프로필·품질·효과·이름. `dish`와 나란히, 변형 레시피만) */
  dishInstance?: DishInstance;

  // ── 365차 — 반려동물 먹이 · 용품(`data/PetItems.ts`) ──
  /** 반려동물 먹이 종류(사료 · 파우치 · 간식 · 생선밥) */
  petFood?: 'kibble' | 'wet' | 'treat' | 'fishmeal';
  /** 누구 것인가(없으면 둘 다) */
  petSpecies?: 'cat' | 'dog';
  /** 한 개(봉지 · 묶음 · 병)에 든 양 — 사료 g · 모래 · 패드 치우는 횟수 · 샴푸 목욕 횟수 */
  packUses?: number;
  /** 뜯어 쓰고 있는 한 개에 남은 양(없으면 새것) */
  openUses?: number;
  /** 모래 · 패드 · 샴푸 */
  petSupply?: 'litter' | 'pad' | 'shampoo';
  /** 돌봄 도구 — 빗 · 발톱깎이 · 낚싯대 장난감 · 공 */
  petTool?: 'brush' | 'clipper' | 'wand' | 'ball';
  /** 366차 — 이동장(작은 이동장 · 대형 켄넬) */
  petCarrier?: 'small' | 'kennel';
}

/** 상점 카탈로그/구매용 아이템 템플릿 (slot/qty 없이 정의) */
export type InvItemTemplate = Omit<InvItem, 'slot' | 'qty'>;

/**
 * 채비(리그) 조립 단계 키.
 * 2026-07-16: `hookBait` 통합 소켓을 `hook`(바늘) / `bait`(미끼)로 분리.
 * 바늘 소켓에 루어(가짜미끼 — 미노우 등, 바늘 일체형)를 달면 미끼 소켓은 비활성화된다.
 * 2026-07-22: `float` 통합 소켓을 **`float`(부력찌) / `subFloat`(수중찌)**로 분리 —
 * 부력찌(구멍찌 호수별/기울찌/잠길찌/제로찌)는 필수, 수중찌는 부력에 대한 마이너스
 * 침력으로 채비 하강을 유도하는 **선택 부품**(제로찌 상층 공략 등 미장착 운용 가능).
 * 좁쌀봉돌도 선택 — 목줄 정렬/하강 유도 등 운용법에 따라 다는 부품.
 */
export type RigStepKey =
  | 'mainLine' | 'floatStop' | 'float' | 'subFloat' | 'swivel' | 'leader' | 'sinker' | 'hook' | 'bait';

/** 미끼로 취급하는 소분류 (생미끼/냉동미끼/반죽미끼/선어미끼 등 '미끼' 포함 전부) */
export function isBaitItem(i: InvItem): boolean {
  // 267차 — 곽 · 갑(묶음 — `unpack` · 상점 `bundle`)은 미끼가 아니다. 묶음을 바늘에 꿰면 한 번 먹히고 곽째 사라졌다
  //   (사용자 「미끼(20개입, 8개입)들이 한 번 사용하고 바로 사라짐」). 「열기」로 낱개를 꺼내야 꿸 수 있다.
  if (i.unpack || isBundlePack(i.id)) return false;
  if (i.forageCatch && forageBaitKeyOf(i.speciesId)) return true;   // 289차 — 캔 성게 · 조개 · 소라 · 거북손
  return i.subCategory.includes('미끼') || i.subCategory === '생미끼';
}

/** 267차 — 상점 묶음(`bundle` — 청갯지렁이 1갑 등)인가. 구성품은 `bundlePartsOf` */
export function isBundlePack(itemId: string): boolean {
  return !!bundlePartsOf(itemId);
}

/** 상점 카탈로그에서 묶음 구성품을 찾는다(없으면 null) */
export function bundlePartsOf(itemId: string): readonly { tpl: InvItemTemplate; qty: number }[] | null {
  for (const def of Object.values(SHOP_CATALOG)) {
    for (const e of def.sells) if (e.id === itemId && e.bundle) return e.bundle;
  }
  return null;
}

/**
 * 280차 — 미끼 갑인가(상점 묶음 중 구성품이 전부 미끼 — 청갯지렁이 1갑 · 혼무시 1갑).
 * 사용자 「미끼 갑은 열기 전까지 그대로 두도록」 — 사도 갑째 가방에 들어가고, 불러와도 저절로 풀지 않는다.
 * 가방 「열기」나 채비 창 미끼 칸 「열어서 꿰기」로만 낱개가 된다. 루어 · 에기 세트는 전처럼 산 자리에서 푼다.
 */
export function isSealedBaitBundle(itemId: string): boolean {
  const parts = bundlePartsOf(itemId);
  return !!parts && parts.length > 0 && parts.every((p) => (p.tpl.subCategory ?? '').includes('미끼'));
}

/** 바늘 소켓에 들어가는 아이템 — 단품 바늘 또는 루어(바늘 일체형) */
export function isHookItem(i: InvItem): boolean {
  return i.subCategory === '바늘/훅' || i.subCategory === '루어';
}

/** 루어(가짜미끼) 여부 — 바늘 일체형이라 미끼가 필요 없다 */
export function isLureItem(i: InvItem): boolean {
  return i.subCategory === '루어';
}

/** 282차 — 개체 판정에 필요한 아이템 모양(템플릿 · 거래 스냅샷 · 칸 계산이 함께 쓴다) */
export interface InstanceKindSource {
  id: string;
  subCategory?: string;
  equippable?: boolean;
  tool?: string;
}

/**
 * 282차 — 한 개씩 따로 다루는 아이템인가(백로그 CX · 사용자 결정 「장비랑 루어만 개체로」).
 * - 장비: 착용 · 손 도구(낚싯대 · 릴 · 뜰채 · 칼 · 물뿌리개 · 모자 · 옷 · 신발 · 장갑 · 안경 · 시계 · 가방)
 * - 단단한 루어: 루어 카탈로그 중 소프트(웜)가 아닌 것(미노우 · 스푼 · 스피너 · 에기 · 메탈지그 · 타이라바)
 * 웜 · 미끼 · 봉돌 · 바늘 · 찌 · 줄 같은 소모품은 지금처럼 같은 id 한 칸에 수량으로 쌓는다.
 * 개체는 수량 1 · id `<카탈로그 id>#<번호>` — 고장 · 쓴 횟수 · 착용이 저마다 따로다.
 */
export function isInstanceItem(t: InstanceKindSource): boolean {
  if (t.equippable || t.tool) return true;
  if (t.subCategory === '루어') {
    const spec = getLureSpec(t.id);
    return !!spec && spec.family !== 'soft';
  }
  return false;
}

/** 원투 메인 싱커(무게추 봉돌) 여부 — sinkerKind 보유 */
export function isWeightSinker(i: InvItem): boolean {
  return i.sinkerKind !== undefined;
}

/** 좁쌀 봉돌(찌 채비 목줄용) 여부 */
export function isSplitShot(i: InvItem): boolean {
  return i.name.includes('좁쌀') && i.name.includes('봉돌');
}

/** 수중찌 여부 — 마이너스 부력(침력)으로 채비 하강을 유도하는 별도 소켓 부품 */
export function isSubFloatItem(i: InvItem): boolean {
  return i.subCategory === '채비 부속' && i.name.includes('수중찌');
}

/** 부력찌(구멍찌/기울찌/잠길찌/제로찌 등) 여부 — 수중찌는 별도 소켓(subFloat) */
export function isBuoyFloatItem(i: InvItem): boolean {
  return i.subCategory === '채비 부속' && i.name.includes('찌') && !isSubFloatItem(i);
}

/** 루어 카탈로그 아이템 여부 (LureSpec 보유) */
export function isLureCatalogItem(i: InvItem): boolean {
  return getLureSpec(i.id) !== undefined;
}

/** 지그헤드 아이템 여부 */
export function isJigHeadItem(i: InvItem): boolean {
  return i.subCategory === '지그헤드';
}

// ── 원투 편대/서브 채비 (2026-07-17) ──────────────────
/** 편대 채비 종류 */
export type SpreaderKind = 'NONE' | 'T_BAR' | 'CARD_RIG' | 'HAKGONGCHI' | 'GALCHI';

/** 카드 채비 하위 타입 (단수/바늘 간격) */
export type CardRigType = 'yeolgi' | 'godeungeo' | 'jeongaengi';

export const SPREADER_LABEL: Record<SpreaderKind, string> = {
  NONE: '단일 봉돌+바늘',
  T_BAR: 'T자 천평 편대',
  CARD_RIG: '카드 채비',
  HAKGONGCHI: '학꽁치 던질찌',
  GALCHI: '갈치 와이어',
};

/** 207차 — 원투 거치대 아이템 id (상점 · 1인칭 거치하기 · 탑다운 거치대) */
export const ROD_HOLDER_ITEM_ID = 'shop_rod_holder';

/**
 * 208차 — 거치대에 걸린 낚싯대 한 벌. 거치할 때 가방에서 **꺼내 거치대로 옮긴다**
 * (낚싯대 · 릴 · 끝채비 부품 · 미끼). 원줄 스풀은 가방에 둔 채 쓰고, 목줄은 묶는 길이만 잘린다.
 * 다시 잡으면 그대로 가방에 돌아오고, 채비 트리도 그 낚싯대의 것으로 돌아온다.
 */
export interface ParkedGear {
  /** 거치 순간의 채비 트리(그 낚싯대에 묶여 있던 모양) */
  tree: RigTreeState;
  /** 가방에서 옮긴 것(아이템 사본 · 수량) */
  items: { item: InvItem; qty: number }[];
}

/** 196차 — 뜰채 이름의 「N m」 → 자루 길이(m). 못 읽으면 5m(구 시드 「뜰채 5m」) */
export function netReachFromName(name: string): number {
  const m = /(\d+(?:\.\d+)?)\s*m/.exec(name);
  return m ? parseFloat(m[1]) : 5;
}

/** 196차 — 구세이브 뜰채는 이모지(🥅)만 들고 있다 → 픽셀 아이콘으로 */
function refreshNetIcon(i: InvItem): InvItem {
  if (i.tool !== 'net' || i.iconTexture) return i;
  return { ...i, iconTexture: 'px:it_net', icon: '' };
}

/**
 * 196차 — 카드 채비는 제품 정체(이름·그림·대상 어종)가 바뀌었다(구 「반짝이 3·5단」 → 전갱이,
 * 구 「민바늘 7단」 → 열기). 정적 제품 정보라 카탈로그 값으로 덮는다 — 수량·칸은 그대로.
 */
function refreshCardRigIdentity(i: InvItem): InvItem {
  if (i.rigPart !== 'card_rig') return i;
  const e = CARD_RIG_ENTRIES.find((c) => c.id === i.id);
  if (!e) return i;
  return {
    ...i, name: e.name, iconTexture: e.iconTexture, icon: '', kitHooks: e.kitHooks,
    cardFlasher: e.cardFlasher, cardTarget: e.cardTarget, sinkerWeightG: e.sinkerWeightG,
  };
}

/**
 * 249차 — 대 · 릴 · 낚싯줄 스풀 · 섀드 웜 · 잠길찌가 다른 종류 그림(스피닝대 · 사이소 스풀 · 그럽 웜 · 수중찌)을 빌려 쓰던 것을
 * 종류별 그림으로 바꾼다(`TackleTextures.refreshTackleArtKey` — 빌려 쓰던 키일 때만). 정적 제품 정보라 덮는다 — 수량 · 칸 · 장착은 그대로.
 */
function refreshTackleArt(i: InvItem): InvItem {
  const t = refreshTackleArtKey(i);
  return t === i.iconTexture ? i : { ...i, iconTexture: t, icon: '' };
}

/**
 * 255차 — 사진이 없던 레시피로 만든 요리(구세이브)는 계열 16px 키(`px:it_dish_<계열>`)를 들고 있다.
 * 레시피마다 사진이 생겼으므로 그 레시피 사진으로 바꾼다 — 계열 별칭(`ITEM_TEXTURE_ALIAS`)만으로는 조개탕이 지리 그림,
 * 장어구이가 생선구이 그림이 된다. 정적 표시 정보라 덮는다 — 수량 · 칸 · 신선도 · 별점은 그대로.
 */
function refreshDishPhoto(i: InvItem): InvItem {
  if (!i.dish || !i.iconTexture?.startsWith('px:it_dish_')) return i;
  const photo = getFireRecipe(i.dish.recipeId)?.photoKey;
  return photo ? { ...i, iconTexture: photo, icon: '' } : i;
}

/**
 * 321 — 갈빗대만 뗀 한 면 필렛(지아이뼈 분리 전 — `inv_filletpin_` · 이름이 바뀐 `inv_filletribs_`)의 아이콘.
 * 319 ~ 320 세이브는 지아이뼈로 가른 뒤의 한 덩어리 그림(`trimsp_skin_<어종>`)을 달고 있다 — 그 어종의 한 면 필렛 그림이 있으면 그것으로 바꾼다.
 * 정적 표시 정보라 덮는다(수량 · 칸 · 신선도 · 무게는 그대로). 작은 생선은 한 면 필렛 그림이 따로 없어 그대로 둔다.
 */
function refreshWholeSideFilletIcon(i: InvItem): InvItem {
  const m = /^trimsp_skin_(.+)$/.exec(i.iconTexture ?? '');
  if (!m) return i;
  const prePin = i.id.startsWith('inv_filletpin_') || (i.id.startsWith('inv_filletribs_') && i.name.startsWith('껍질이 붙어있는'));
  if (!prePin || !FILLET_SPECIES_SPRITES[`${m[1]}_side`]) return i;
  return { ...i, iconTexture: `trimsp_side_${m[1]}` };
}

/** 시드 정의(정적 제품 정보) — 256차 정본 id 이전이 이름 · 분류 · 값 · 그림을 여기서 가져온다(처음 쓸 때 한 번 만든다) */
let SEED_DEFS: Map<string, InvItem> | null = null;
function seedDefOf(id: string): InvItem | undefined {
  SEED_DEFS ??= new Map(createSeedItems().map((d) => [d.id, d]));
  return SEED_DEFS.get(id);
}

/**
 * 256차 — 같은 물건인데 id가 둘이던 아이템을 정본 id로(`ItemIdAlias` — 뜰채 5m · 구멍찌 1.0호 · 카본 목줄 3호 · 지그헤드 3g).
 * 정적 제품 정보(이름 · 분류 · 값 · 그림)는 정본 시드에서 가져오고, 수량 · 칸 · 착용 · 고장 · 쓴 줄 길이 같은 유저 상태는 그대로 둔다.
 * 별칭이 아니면 받은 것을 그대로 돌려준다. 세이브 로드와 `addItem`(상점 · 제작 · 거래 · 집 보관 · 바닥 줍기 전부)이 거친다.
 */
export function canonicalizeItem<T extends { id: string }>(t: T): T {
  t = upgradeButcheryWeightName(t);   // 332차 — 손질 산출물 이름의 옛 무게 표기(1,000g 넘는 것) → 「18.3kg(18,269g)」
  t = sealByOrigin(t);   // 403(2)차 — 특산 꼬리표가 서는 농산물 · 가공품은 산지 도장 칸으로
  const id = canonicalItemId(t.id);
  if (id === t.id) return t;
  const sd = seedDefOf(itemBaseId(id));   // 282차 — 개체 id는 번호를 떼고 시드를 찾는다
  if (!sd) return { ...t, id };
  return { ...t, id, name: sd.name, category: sd.category, subCategory: sd.subCategory, basePrice: sd.basePrice, iconTexture: sd.iconTexture, icon: sd.icon };
}

/**
 * 403(2)차 — 산지 도장 칸(사용자 「산지별 칸 나누기」). 쌓이는 농산물 · 가공품이 얻은 지역의 특산이면
 * id를 `<카탈로그 id>@<지역>`으로 바꿔 따로 쌓는다 — 산지가 다른 같은 물건과 섞여 원산지(꼬리표)가 지워지지 않게(295 섞임 규칙).
 * 특산이 아니면 도장을 뗀다(데이터가 바뀌어 특산이 아니게 된 옛 칸). 도장만 있고 얻은 지역이 비었으면 도장에서 되살린다.
 * 어획물 · 갯것(한 마리마다 다른 id) · 개체 아이템(장비 · 루어)은 건드리지 않는다.
 */
function sealByOrigin<T extends { id: string }>(t: T): T {
  const r = t as unknown as { id: string; subCategory?: string; speciesId?: string; originRegion?: string };
  if (r.speciesId || isInstanceId(r.id)) return t;
  if (r.subCategory !== PRODUCE_SUB && r.subCategory !== PROCESSED_SUB) return t;
  const base = unsealItemId(r.id);
  const origin = r.originRegion ?? originSealOf(r.id);
  const want = origin && specialtyTagOf({ id: base, subCategory: r.subCategory, originRegion: origin }) ? sealItemId(base, origin) : base;
  if (want === r.id && origin === r.originRegion) return t;
  return { ...t, id: want, originRegion: origin };
}

/** 403(2)차 — `id`가 카탈로그 id `base`의 산지 도장 칸인가(`crop_spinach@gyeongbuk_pohang` ← `crop_spinach`) */
function isSealedVariantOf(id: string, base: string): boolean {
  return id !== base && !!originSealOf(id) && unsealItemId(id) === base;
}

/** 403(2)차 — 이 물건이 가방에서 쌓일 칸의 id(산지 도장 · 정본 별칭을 거친 뒤) */
export function stackIdOf(t: { id: string }): string {
  return canonicalizeItem(t).id;
}

/**
 * 256차 — 정본 id로 바꾼 뒤 같은 id가 둘이 된 칸을 하나로 합친다(수량 합 · 거래품 표시는 보수적으로).
 * 남는 쪽은 착용 중인 것 → 없으면 먼저 있던 것. 합쳐져 빈 칸은 그대로 비워진다.
 */
function mergeSameIdItems(items: InvItem[]): InvItem[] {
  const at = new Map<string, number>();
  const out: InvItem[] = [];
  for (const it of items) {
    const k = at.get(it.id);
    if (k === undefined) { at.set(it.id, out.length); out.push(it); continue; }
    const prev = out[k];
    const keep = prev.equipped || !it.equipped ? prev : it;
    const drop = keep === prev ? it : prev;
    out[k] = { ...keep, qty: keep.qty + drop.qty, traded: keep.traded || drop.traded || undefined };
  }
  return out;
}

/**
 * 256차 — 같은 분류 그리드에서 칸 번호가 겹치는 아이템을 빈 칸으로 옮긴다.
 * 정본 이전으로 분류가 바뀐 아이템(지그헤드: 낚시용품 → 루어)이 옛 칸 번호를 들고 와 겹칠 수 있다 —
 * 원래 그 그리드에 있던 아이템이 자리를 지키고 옮겨 온 쪽(`movedIn`)이 비켜난다.
 * 빈 칸이 용량 밖이면 '잠긴 칸'(148차 — 꺼낼 수 있다)에 둔다 — 조용히 사라지지 않는다.
 */
function fixSlotCollisions(items: InvItem[], movedIn: ReadonlySet<string> = new Set()): number {
  const used = new Map<InvCategory, Set<number>>();
  const moved: InvItem[] = [];
  const ordered = [...items.filter((i) => !movedIn.has(i.id)), ...items.filter((i) => movedIn.has(i.id))];
  for (const it of ordered) {
    // 280차 — 착용하지 않았는데 칸이 없는(slot < 0) 아이템은 빈 칸으로 돌려보낸다(고장으로 손에서 내린 대 · 릴)
    if (it.slot < 0) { if (!it.equipped) moved.push(it); continue; }
    let set = used.get(it.category);
    if (!set) used.set(it.category, (set = new Set()));
    if (set.has(it.slot)) moved.push(it); else set.add(it.slot);
  }
  for (const it of moved) {
    let set = used.get(it.category);
    if (!set) used.set(it.category, (set = new Set()));
    let free = 0;
    while (set.has(free)) free++;
    it.slot = free;
    set.add(free);
  }
  return moved.length;
}

export const CARD_RIG_INFO: Record<CardRigType, { label: string; hooks: number; gapM: number }> = {
  yeolgi:     { label: '열기 (7단)',   hooks: 7, gapM: 0.3 },
  godeungeo:  { label: '고등어 (5단)', hooks: 5, gapM: 0.5 },
  jeongaengi: { label: '전갱이 (3단)', hooks: 3, gapM: 0.5 },
};

/** 편대/서브 채비 상태 — 카드 채비는 단수별 미끼를 개별 장착 */
export interface SpreaderState {
  kind: SpreaderKind;
  cardType?: CardRigType;
  /** 카드 채비 단수별 미끼 아이템 id (MultiHookContainer) */
  hookBaits: (string | null)[];
}

/** 낚싯대 허용 채비 중량 (g) — 찌낚시 경량 채비 기준. 초과 시 과부하 가이드 */
export const ROD_CAPACITY_G = 28;
/** 원투(던질대) 허용 채비 중량 (g) — 무게추 봉돌(60~113g)을 감당 */
export const SURF_ROD_CAPACITY_G = 150;

/** 인벤토리 세이브 스냅샷 (GameState SaveData 포함 — 전부 JSON 안전 타입) */
export interface InventorySaveState {
  items: InvItem[];
  catchSeq: number;
  quickslots: (string | null)[];
  /** 155차 — 채비 고정(잠금) 여부 */
  rigLocked?: boolean;
  rig: Record<RigStepKey, string | null>;
  /** 192차 — 채비 모딩 트리(정본). 없으면(구세이브) `rig` 평면 소켓에서 옮긴다 */
  rigTree?: RigTreeState;
  rigDepthLimitM: number;
  hasFloatStop: boolean;
  spreader: SpreaderState;
  rigMode: 'bait' | 'lure';
  /** 루어 채비 전용 원줄/목줄 (116차 — 구세이브는 없음 → 첫 전환 시 시드) */
  lureLine?: string | null;
  lureLeader?: string | null;
  lure: string | null;
  jigHead: string | null;
  /** 273차 — 묶인 원줄 · 목줄의 마모(어느 스풀의 줄인지 + 0~1). 구세이브는 없음 → 새 줄(0) */
  lineWear?: Partial<Record<LineRole, LineWearRef>>;
  /** 저장 시각 (ms) — 로드 시 오프라인 경과만큼 신선도 시각을 밀어 "정지"시킨다 */
  savedAtMs?: number;
  /** 280차 — 121차 채집 · 통발 기본 도구 1회 주입을 마쳤는가(없으면 구세이브 — 한 번만 주입한다) */
  starterToolsGiven?: boolean;
  /** 282차 — 개체 번호 순번(장비 · 단단한 루어 id `<카탈로그 id>#<번호>`). 없으면 구세이브 — 불러올 때 나눈다 */
  instSeq?: number;
  /** 369 — 들고 다니는 채비를 어떻게 두었나(매달기 · 훅 키퍼 · 감아올리기). 없으면 매달기 */
  rigStow?: RigStow;
  /** 369 — 줄이 대 끝에 감겨 있나. 없으면 아니다 */
  rodTipWrapped?: boolean;
}

/** 273차 — 묶인 줄 한 가닥의 마모. `itemId`가 지금 칸의 스풀과 다르면 새로 묶은 줄(0)로 본다 */
export interface LineWearRef {
  itemId: string | null;
  wear: number;
}

/** 시작 시 지급되는 목업 아이템 세트 (slot은 카테고리별 순차 배정) */
/**
 * dev 전용 손질 검증용 테스트 어획 6종 — 돔류 3 + 방어류 3, 크기/무게 랜덤·활어
 * (사용자 지시 2026-07-30 — localhost 수동 손질 테스트용. 새 게임 시드 + 기존 세이브
 * 로드 시에도 없으면 주입).
 */
function createDevFishDefs(): Omit<InvItem, 'slot'>[] {
  const devFish: { sp: string; nameKo: string; lo: number; hi: number }[] = [
    { sp: 'black_seabream', nameKo: '감성돔', lo: 30, hi: 50 },
    { sp: 'stone_beakperch', nameKo: '돌돔', lo: 30, hi: 55 },
    { sp: 'largescale_blackfish', nameKo: '벵에돔', lo: 28, hi: 48 },
    { sp: 'greater_amberjack', nameKo: '잿방어', lo: 60, hi: 120 },
    { sp: 'yellowtail', nameKo: '방어', lo: 50, hi: 100 },
    { sp: 'amberjack', nameKo: '부시리', lo: 50, hi: 110 },
    { sp: 'chub_mackerel', nameKo: '고등어', lo: 26, hi: 45 },   // 300 D — 방어류 흐름 검증용
    { sp: 'horse_mackerel', nameKo: '전갱이', lo: 20, hi: 40 },   // 301 — 방어류 흐름(작은 필렛)
    { sp: 'spanish_mackerel', nameKo: '삼치', lo: 50, hi: 90 },   // 301 — 방어류 흐름(두툼한 로인)
    // 넙치류 — 다섯장뜨기 검증용 (75차. minFilletLengthCm 여유 밴드)
    { sp: 'flatfish', nameKo: '광어', lo: 40, hi: 80 },
    // 두족류 — 손질 트리 검증용 (87차 사용자 요청). **lengthCm = 외투장**(두족류 관례, 79차)
    //  예외 2종: 무늬오징어·문어는 **전장** 기준 밴드 (무늬오징어 = 실측 캡처 정합 2026-08-10 —
    //  전장 30cm 400~500g / 45cm 1.2~1.3kg, 오라클 lwrA 0.015와 동일). 손질은 가이드/렌더 확인용.
    { sp: 'squid', nameKo: '무늬오징어', lo: 22, hi: 42 },
    { sp: 'swordtip_squid', nameKo: '한치', lo: 15, hi: 35 },
    { sp: 'flying_squid', nameKo: '살오징어', lo: 16, hi: 30 },   // 289차 — 한치 트리로 손질
    { sp: 'cuttlefish', nameKo: '갑오징어', lo: 12, hi: 25 },
    { sp: 'octopus', nameKo: '돌문어', lo: 30, hi: 60 },
  ];
  return devFish.map((f) => {
    const lengthCm = Math.round(f.lo + Math.random() * (f.hi - f.lo));
    // 133차 — 무게는 오라클 LWR(W = a·L^b) 단일 소스. 구 `wf × L³`은 체형을 못 담았다.
    const weightG = Math.max(1, Math.round(speciesStandardWeightG(f.sp, lengthCm)));
    const sex: 'M' | 'F' = Math.random() < 0.5 ? 'M' : 'F';
    return {
      id: `inv_devfish_${f.sp}`, name: `${f.nameKo} (${lengthCm}cm)`, icon: '',
      iconTexture: resolveFishTexture(f.sp, lengthCm, sex),
      category: 'food' as InvCategory, subCategory: '어획물', qty: 1,
      basePrice: 12000, condition: 'live' as InvCondition, equippable: false,
      speciesId: f.sp, lengthCm, weightG, sex,
      conditionSinceMs: Date.now(),
    };
  });
}

/** 272차 — 묶음으로 파는 시드 소모품(한 개 기준가로 바뀐 것) — 구세이브 기준가 정정 대상 */
const PACK_UNIT_IDS = new Set(['inv_chinu3', 'inv_sinkerG2', 'inv_swivel', 'inv_swivel_barrel', 'inv_bead_halfmoon', 'inv_cushion_bell', 'inv_cushion_round', 'inv_treble']);

function createSeedItems(): InvItem[] {
  const defs: Omit<InvItem, 'slot'>[] = [
    // ── 장비 (손/의류) ──
    { id: 'inv_rod',      name: '용상 파조기 1.5호 5.3m',   icon: '', iconTexture: 'item_spinning_rod', category: 'gear', subCategory: '손도구', qty: 1, basePrice: 185000, equippable: true, equipped: true, tool: 'rod', equippedHand: 'R' },
    { id: 'inv_reel',     name: '다이오 2500L 스피닝릴',    icon: '', iconTexture: 'item_reel_lever', category: 'gear', subCategory: '릴',     qty: 1, basePrice: 95000,  equippable: true, equipped: true },
    { id: 'inv_net',      name: '뜰채 5m · 테 50cm (보급)', icon: '', iconTexture: 'art_landing_net', category: 'gear', subCategory: '손도구', qty: 1, basePrice: 30000, equippable: true, tool: 'net', netReachM: 5, netHoopCm: 50 },
    { id: 'inv_cap',      name: '낚시 모자',                icon: '', iconTexture: 'art_cap', category: 'gear', subCategory: '모자',   qty: 1, basePrice: 12000, equippable: true },
    { id: 'inv_glasses',  name: '편광 안경',                icon: '', iconTexture: 'art_glasses', category: 'gear', subCategory: '안경',   qty: 1, basePrice: 45000, equippable: true },
    { id: 'inv_top',      name: '낚시 조끼',                icon: '', iconTexture: 'art_vest', category: 'gear', subCategory: '상의',   qty: 1, basePrice: 25000, equippable: true },
    { id: 'inv_gloves',   name: '기모 장갑',                icon: '', iconTexture: 'art_gloves_fleece', category: 'gear', subCategory: '장갑',   qty: 1, basePrice: 8000,  equippable: true },
    { id: 'inv_watch',    name: '조과 기록 시계',           icon: '', iconTexture: 'art_watch', category: 'gear', subCategory: '시계',   qty: 1, basePrice: 60000, equippable: true },
    { id: 'inv_pants',    name: '방수 바지',                icon: '', iconTexture: 'art_pants', category: 'gear', subCategory: '하의',   qty: 1, basePrice: 22000, equippable: true },
    { id: 'inv_shoes',    name: '갯바위 단화',              icon: '', iconTexture: 'art_shoes', category: 'gear', subCategory: '신발',   qty: 1, basePrice: 30000, equippable: true },

    // ── 소모품 ──
    { id: 'inv_chum',     name: '집어제 (크릴 배합)',       icon: '', iconTexture: 'art_chum_mix', category: 'consumable', subCategory: '집어제/밑밥',   qty: 5, basePrice: 6000,  equippable: false, chumKind: 'powder' },
    // 밑밥 배합 재료 (U 밑밥 품질 탭 — 드래그 앤 드랍 투입)
    { id: 'inv_chum_powder',       name: '감성돔 집어 파우더',   icon: '', iconTexture: 'art_chum_powder', category: 'consumable', subCategory: '집어제/밑밥', qty: 3, basePrice: 8000,  equippable: false, chumKind: 'powder' },
    { id: 'inv_chum_powder_heavy', name: '고비중 파우더',        icon: '', iconTexture: 'art_chum_powder_heavy', category: 'consumable', subCategory: '집어제/밑밥', qty: 2, basePrice: 11000, equippable: false, chumKind: 'powder' },
    { id: 'inv_chum_bread',        name: '빵가루 (밑밥용)',      icon: '', iconTexture: 'art_chum_bread', category: 'consumable', subCategory: '집어제/밑밥', qty: 3, basePrice: 4000,  equippable: false, chumKind: 'powder' },
    // 229차 — 급랭 백크릴 600g: 해동 전엔 밑밥도 못 개고 포장도 못 뜯는다. 해동 후 ① 밑밥통 투입 ② 포장 뜯기 → 미끼용 백크릴 50마리
    { id: 'inv_chum_krill_block',  name: '급랭 백크릴 600g (밑밥 블록)', icon: '', iconTexture: 'item_krill_block', category: 'consumable', subCategory: '집어제/밑밥', qty: 4, basePrice: 7000,  equippable: false, condition: 'frozen', chumKind: 'krill', condProfile: 'krill_block', unpack: { id: 'inv_krill_bag', qty: 50 } },
    { id: 'inv_chum_apmac',        name: '압맥 (눌린 보리)',     icon: '', iconTexture: 'art_chum_apmac', category: 'consumable', subCategory: '집어제/밑밥', qty: 3, basePrice: 5000,  equippable: false, chumKind: 'grain' },
    { id: 'inv_chum_corn',         name: '옥수수 캔 (밑밥용)',   icon: '', iconTexture: 'art_chum_corn', category: 'consumable', subCategory: '집어제/밑밥', qty: 2, basePrice: 4500,  equippable: false, chumKind: 'grain' },
    // 대용량 각얼음 — 쿨러 '얼음 넣기' 재료 (1회 1개 소모, 2시간 유지)
    { id: 'inv_ice_bulk', name: '대용량 각얼음',            icon: '', iconTexture: 'art_ice_bag', category: 'consumable', subCategory: '보냉',          qty: 2, basePrice: 4000,  equippable: false },
    // 굵은소금 — 문어 손질 '소금 치대기' 재료 (1회 1개 소모 — 097차)
    { id: 'inv_coarse_salt', name: '굵은소금',              icon: '', iconTexture: 'art_coarse_salt', category: 'consumable', subCategory: '조미/손질',     qty: 3, basePrice: 2000,  equippable: false },
    { id: 'inv_spray',    name: '기능성 스프레이',          icon: '', iconTexture: 'art_spray', category: 'consumable', subCategory: '스프레이/오일', qty: 2, basePrice: 9000,  equippable: false },
    { id: 'inv_oil',      name: '릴 오일',                  icon: '', iconTexture: 'art_reel_oil', category: 'consumable', subCategory: '스프레이/오일', qty: 1, basePrice: 7000,  equippable: false },
    { id: 'inv_carekit',  name: '도구 케어 세트',           icon: '', iconTexture: 'art_carekit', category: 'consumable', subCategory: '장비 수리',     qty: 1, basePrice: 15000, equippable: false },
    { id: 'inv_bandage',  name: '상처 연고',                icon: '', iconTexture: 'art_ointment', category: 'consumable', subCategory: '의약품',        qty: 3, basePrice: 3000,  equippable: false },
    { id: 'inv_potion',   name: 'HP 회복 드링크',           icon: '', iconTexture: 'art_tonic_drink', category: 'consumable', subCategory: '의약품',        qty: 2, basePrice: 5000,  equippable: false },
    { id: 'inv_seasick',  name: '멀미약',                   icon: '', iconTexture: 'art_pill_seasick', category: 'consumable', subCategory: '의약품',        qty: 2, basePrice: 4000,  equippable: false },
    { id: 'inv_mosquito', name: '모기향',                   icon: '', iconTexture: 'art_mosquito_coil', category: 'consumable', subCategory: '야간 대비',     qty: 4, basePrice: 2500,  equippable: false },

    // ── 음식 ──
    { id: 'inv_can',      name: '참치 통조림',              icon: '', iconTexture: 'art_can_tuna', category: 'food', subCategory: '가공품', qty: 3, basePrice: 2000,  equippable: false },
    { id: 'inv_fish_1',   name: '감성돔 (38cm)',            icon: '', iconTexture: 'fish_black_sea_bream', category: 'food', subCategory: '어획물', qty: 1, basePrice: 15000, condition: 'fresh', equippable: false, speciesId: 'black_seabream', lengthCm: 38, weightG: 900 },
    { id: 'inv_veges',    name: '식자재 묶음 (대파/양파)',  icon: '', iconTexture: 'art_veges', category: 'food', subCategory: '식자재', qty: 2, basePrice: 5000,  condition: 'fresh', equippable: false },

    // ── 낚시용품 ──
    { id: 'inv_worm',     name: '지렁이',                   icon: '', iconTexture: 'item_worm', category: 'tackle', subCategory: '생미끼',    qty: 20, basePrice: 5000,  condition: 'live',    equippable: false },
    { id: 'inv_ragworm',  name: '청갯지렁이',               icon: '', iconTexture: 'item_ragworm', category: 'tackle', subCategory: '생미끼',    qty: 15, basePrice: 600,   condition: 'live',    equippable: false },
    { id: 'inv_honmushi', name: '혼무시',                   icon: '', iconTexture: 'item_honmushi', category: 'tackle', subCategory: '생미끼',    qty: 8,  basePrice: 1500,  condition: 'live',    equippable: false },
    // 229차 — 미끼용 크릴(곽크릴을 뜯은 것) · 미끼용 백크릴(블록을 뜯은 것 — 입질 +2%). 그림은 같고 설명 · 보너스가 다르다
    { id: 'inv_krill',    name: '미끼용 크릴',              icon: '', iconTexture: 'item_krill_bait', category: 'tackle', subCategory: '냉동미끼',  qty: 30, basePrice: 200,  condition: 'thawed',  equippable: false, condProfile: 'krill_bait' },
    { id: 'inv_breadbait', name: '빵가루 경단',             icon: '', iconTexture: 'art_breadball', category: 'tackle', subCategory: '반죽미끼',  qty: 15, basePrice: 300,   equippable: false },
    { id: 'inv_fishcut',  name: '생선 조각 미끼',           icon: '', iconTexture: 'art_fishcut', category: 'tackle', subCategory: '선어미끼',  qty: 6,  basePrice: 3000,  condition: 'chilled', equippable: false },
    { id: 'inv_pe1',      name: 'AMSTRONG 합사 원줄 1호 · 150m', icon: '', iconTexture: 'item_line_pe', category: 'tackle', subCategory: '원줄 스풀', qty: 1,  basePrice: 18000, equippable: false, lineMaterial: 'pe_braid', lineForm: 'sinking', lineLengthM: 150, lineNo: 1, lineDiameterMm: 0.165, lineStrengthLb: 20 },
    { id: 'inv_carbon15', name: 'AMSTRONG 카본 목줄 3호 · 150m', icon: '', iconTexture: 'item_line_leader', category: 'tackle', subCategory: '목줄 스풀', qty: 1,  basePrice: 9000,  equippable: false, lineMaterial: 'fluorocarbon', lineForm: 'suspend', lineLengthM: 150, lineNo: 3, lineDiameterMm: 0.285, lineStrengthLb: 12 },
    { id: 'inv_nylon2',   name: 'AMSTRONG 나일론 목줄 2호 · 200m', icon: '', iconTexture: 'item_line_leader', category: 'tackle', subCategory: '목줄 스풀', qty: 1,  basePrice: 6000,  equippable: false, lineMaterial: 'nylon', lineForm: 'float', lineLengthM: 200, lineNo: 2, lineDiameterMm: 0.235, lineStrengthLb: 8 },
    // 272차 — 묶음으로 파는 소모품(바늘 · 좁쌀봉돌 · 도래 · 반달구슬 · 봉돌)의 basePrice는 **한 개** 값(상점 묶음 값은 ShopCatalog `price`)
    { id: 'inv_chinu3',   name: '감성돔 바늘 3호',          icon: '', iconTexture: 'item_hook_chinu', category: 'tackle', subCategory: '바늘/훅',   qty: 12, basePrice: 300,   equippable: false },
    { id: 'inv_treble',   name: '루어용 트레블 훅',         icon: '', iconTexture: 'item_treble', category: 'tackle', subCategory: '바늘/훅',   qty: 6,  basePrice: 900,   equippable: false },
    // 256차 — 「지그헤드 3g」(`inv_jighead` · 낚시용품 탭)는 루어 카탈로그의 `lure_jighead_3`과 같은 물건이라 시드에서 뺐다(`ItemIdAlias`)
    // 루어 — 바늘 일체형 가짜미끼. 바늘 소켓에 장착하며 미끼 소켓이 비활성화된다.
    { id: 'inv_minnow',   name: '미노우 90F (플로팅)',      icon: '', iconTexture: 'item_minnow', category: 'tackle', subCategory: '루어',      qty: 2,  basePrice: 14000, equippable: false },
    { id: 'inv_metaljig', name: '메탈지그 20g',             icon: '', iconTexture: 'item_metal_jig', category: 'tackle', subCategory: '루어',      qty: 3,  basePrice: 8000,  equippable: false },
    // 부력찌 (float 소켓 — 필수) : floatBuoyG 양수 = 부력. 호수·형태별 운용이 다르다.
    { id: 'inv_float_zero', name: '제로찌 (00)',            icon: '', iconTexture: 'float_zero', category: 'tackle', subCategory: '채비 부속', qty: 2,  basePrice: 9000,  equippable: false, floatBuoyG: 0.4 },
    { id: 'inv_float05',  name: '구멍찌 0.5호',             icon: '', iconTexture: 'float_hole', category: 'tackle', subCategory: '채비 부속', qty: 2,  basePrice: 7500,  equippable: false, floatBuoyG: 5 },
    { id: 'inv_float08',  name: '구멍찌 0.8호',             icon: '', iconTexture: 'float_hole', category: 'tackle', subCategory: '채비 부속', qty: 3,  basePrice: 8000,  equippable: false, floatBuoyG: 8 },
    { id: 'inv_float10',  name: '구멍찌 1.0호',             icon: '', iconTexture: 'float_hole', category: 'tackle', subCategory: '채비 부속', qty: 2,  basePrice: 8500,  equippable: false, floatBuoyG: 10 },
    { id: 'inv_float_tilt', name: '기울찌 G2',              icon: '', iconTexture: 'float_tilt', category: 'tackle', subCategory: '채비 부속', qty: 2,  basePrice: 9500,  equippable: false, floatBuoyG: 5 },
    { id: 'inv_float_sink', name: '잠길찌 (-0.5호)',        icon: '', iconTexture: 'item_float_sink', category: 'tackle', subCategory: '채비 부속', qty: 2,  basePrice: 9000,  equippable: false, floatBuoyG: -1.5 },
    // 수중찌 (subFloat 소켓 — 선택) : floatBuoyG 음수 = 침력. 찌는 수면에 세우고 채비만 내린다.
    { id: 'inv_subfloat05', name: '수중찌 -0.5호',          icon: '', iconTexture: 'subfloat_light', category: 'tackle', subCategory: '채비 부속', qty: 2,  basePrice: 5500,  equippable: false, floatBuoyG: -5 },
    { id: 'inv_subfloat', name: '수중찌 -0.8호',            icon: '', iconTexture: 'subfloat_heavy', category: 'tackle', subCategory: '채비 부속', qty: 3,  basePrice: 6000,  equippable: false, floatBuoyG: -8 },
    { id: 'inv_subfloat10', name: '수중찌 -1.0호',          icon: '', iconTexture: 'subfloat_heavy', category: 'tackle', subCategory: '채비 부속', qty: 2,  basePrice: 6500,  equippable: false, floatBuoyG: -10 },
    { id: 'inv_subfloat_2b', name: '수중찌 -2B',             icon: '', iconTexture: 'subfloat_light', category: 'tackle', subCategory: '채비 부속', qty: 2,  basePrice: 5200,  equippable: false, floatBuoyG: -2 },
    { id: 'inv_subfloat_20', name: '수중찌 -2.0',            icon: '', iconTexture: 'subfloat_heavy', category: 'tackle', subCategory: '채비 부속', qty: 2,  basePrice: 6800,  equippable: false, floatBuoyG: -20 },
    { id: 'inv_sinkerG2', name: '좁쌀봉돌 G2',              icon: '', iconTexture: 'splitshot', category: 'tackle', subCategory: '채비 부속', qty: 20, basePrice: 100,   equippable: false },
    { id: 'inv_swivel',   name: '핀 도래 8호',              icon: '', iconTexture: 'swivel', category: 'tackle', subCategory: '채비 부속', qty: 10, basePrice: 250,   equippable: false, rigPart: 'swivel_snap' },
    { id: 'inv_cushion',  name: '쿠션고무 / 반달구슬',      icon: '', iconTexture: 'cushion_round', category: 'tackle', subCategory: '채비 부속', qty: 12, basePrice: 2000,  equippable: false },
    { id: 'inv_cushion_bell', name: '종형 쿠션고무 2호',    icon: '', iconTexture: 'cushion_bell', category: 'tackle', subCategory: '채비 부속', qty: 6, basePrice: 250, equippable: false },
    { id: 'inv_cushion_round', name: '원형 쿠션고무 2호',   icon: '', iconTexture: 'cushion_round', category: 'tackle', subCategory: '채비 부속', qty: 6, basePrice: 250, equippable: false },
    { id: 'inv_bead_halfmoon', name: '반달구슬 3호',         icon: '', iconTexture: 'bead_halfmoon', category: 'tackle', subCategory: '채비 부속', qty: 6, basePrice: 90, equippable: false },
    // 192차 — 채비 모딩: 바렐 도래 · 타이라바 조립 부품(헤드·스커트·넥타이)
    // 193차 — 카드 채비 완제품(반짝이 깃 바늘 3·5단 · 민바늘 7단)
    { id: 'inv_card_flasher_3', name: '전갱이 카드 채비 3단', icon: '', iconTexture: 'card_rig_jeongaengi', category: 'tackle', subCategory: '채비 부속', qty: 2, basePrice: 3000, equippable: false, rigPart: 'card_rig', kitHooks: 3, cardFlasher: true, cardTarget: 'horse_mackerel', sinkerWeightG: 38 },
    { id: 'inv_swivel_barrel', name: '바렐 도래 6호',       icon: '', iconTexture: 'swivel_barrel', category: 'tackle', subCategory: '채비 부속', qty: 10, basePrice: 180, equippable: false, rigPart: 'swivel_plain' },
    { id: 'inv_tairaba_head_80', name: '타이라바 헤드 80g', icon: '', iconTexture: 'tairaba_head_red', category: 'tackle', subCategory: '채비 부속', qty: 2, basePrice: 9000, equippable: false, rigPart: 'tairaba_head', sinkerWeightG: 80 },
    { id: 'inv_tairaba_skirt_red', name: '타이라바 스커트 (빨강)', icon: '', iconTexture: 'tairaba_skirt_red', category: 'tackle', subCategory: '채비 부속', qty: 3, basePrice: 3500, equippable: false, rigPart: 'tairaba_skirt' },
    { id: 'inv_tairaba_necktie_orange', name: '타이라바 넥타이 (주황)', icon: '', iconTexture: 'tairaba_necktie_orange', category: 'tackle', subCategory: '채비 부속', qty: 3, basePrice: 2500, equippable: false, rigPart: 'tairaba_necktie' },

    // ── 기타 ──
    { id: 'inv_junk',     name: '낡은 릴 부품',             icon: '', iconTexture: 'art_junk_parts', category: 'etc', subCategory: '잡동사니', qty: 1, basePrice: 500, equippable: false },
    // 자전거 — 보유 시 필드에서 R 키로 승·하차 (이동 속도 2배)
    { id: 'inv_bike',     name: '자전거',                   icon: '', iconTexture: 'art_bike', category: 'etc', subCategory: '탈것', qty: 1, basePrice: 120000, equippable: false },
    // 회칼 (조리도구) — 보유 시 회뜨기(장 뜨기/박피) 활성. 미보유 시 손질까지만 (마트에서 등급 구매).
    // 회칼 = 손 도구 (2026-07-30 자유 손질 개편 — 왼손/오른손 장착해야 손질 가능)
    { id: 'knife_sashimi', name: '회칼 (사시미)',           icon: '', iconTexture: 'art_knife_sashimi', category: 'etc', subCategory: '조리도구', qty: 1, basePrice: 38000, equippable: true, tool: 'knife' },
    // 낚시용 두레박 — 보유 + 바다 근처일 때 살림통 물을 채운다 (소모되지 않는 도구)
    { id: 'inv_bucket',    name: '낚시용 두레박',           icon: '', iconTexture: 'art_bucket', category: 'etc', subCategory: '낚시도구', qty: 1, basePrice: 9000, equippable: false },
    // 쿨러 (아이스박스) — 보유해야 어창 보관/밑밥 배합 기능 사용 가능 (들고 다니는 개념)
    { id: 'inv_cooler',    name: '쿨러 (아이스박스)',        icon: '', iconTexture: 'art_cooler', category: 'etc', subCategory: '낚시도구', qty: 1, basePrice: 45000, equippable: false },
    // ── 인-맵 채집·통발 (121차) — 헤드랜턴(야간 발견 반경)·집게·기본 게 통발. 갈고리·나머지 통발은 직판장 ──
    { id: 'inv_headlamp',  name: '헤드랜턴 (800lm)',         icon: '', iconTexture: 'art_headlamp', category: 'etc', subCategory: '해루질 도구', qty: 1, basePrice: 25000, equippable: false, lampLumens: 800 },
    { id: 'inv_tongs',     name: '채집 집게',                icon: '', iconTexture: 'art_tongs', category: 'etc', subCategory: '해루질 도구', qty: 1, basePrice: 8000,  equippable: false, forageTool: 'tongs' },
    { id: 'inv_trap_trap_crab_basic', name: '기본 게 통발',   icon: '', iconTexture: 'art_trap_crab_basic', category: 'etc', subCategory: '통발', qty: 1, basePrice: 14000, equippable: false, trapSpecId: 'trap_crab_basic' },
    // 사시미 접시 (소) — 회 조각 플레이팅 (요리 탭 사시미 만들기. 중/대/특대는 식자재마트 판매)
    { id: 'inv_plate_s',   name: '사시미 접시 (소)',        icon: '', iconTexture: 'art_plate_s', category: 'etc', subCategory: '식기', qty: 1, basePrice: 2500, equippable: false },
    // ── 설치형 (HOMETOWN_HOME_SPEC — 홈타운 칸 단위 자유 배치. placeKey = core PLACEMENT_DEFS) ──
    { id: 'inv_place_farm',    name: '텃밭 개간 키트',       icon: '', iconTexture: 'art_farm_kit', category: 'etc', subCategory: '설치형', qty: 1, basePrice: 8000,  equippable: false, placeKey: 'farm_plot' },
    { id: 'inv_place_fence',   name: '울타리',              icon: '', iconTexture: 'art_fence', category: 'etc', subCategory: '설치형', qty: 6, basePrice: 1500,  equippable: false, placeKey: 'fence' },
    { id: 'inv_place_aq_live', name: '활어 수조 (업소용)',   icon: '', iconTexture: 'art_aquarium_live', category: 'etc', subCategory: '설치형', qty: 1, basePrice: 200000, equippable: false, placeKey: 'aquarium_live' },
    { id: 'inv_place_aq_disp', name: '관상용 수족관',        icon: '', iconTexture: 'art_aquarium_display', category: 'etc', subCategory: '설치형', qty: 1, basePrice: 60000, equippable: false, placeKey: 'aquarium_display' },
    // ── 불요리 (154차) — 코펠 1 + 스토브 1 + 캐니스터 2 + 양념·채소 한 벌 (조리 필드는 CookItems 테이블이 채운다) ──
    { id: 'cook_pot_camp', name: '코펠 냄비 (1.8L)', icon: '', iconTexture: 'art_pot_camp', category: 'etc', subCategory: '조리도구', qty: 1, basePrice: 18000, equippable: false },
    { id: 'cook_stove_portable', name: '휴대용 가스스토브', icon: '', iconTexture: 'art_stove_portable', category: 'etc', subCategory: '화구', qty: 1, basePrice: 32000, equippable: false },
    { id: 'cook_butane_can', name: '부탄 캐니스터', icon: '', iconTexture: 'art_gascan', category: 'consumable', subCategory: '연료', qty: 2, basePrice: 1500, equippable: false },
    { id: 'cook_salt', name: '소금', icon: '', iconTexture: 'art_salt', category: 'consumable', subCategory: '양념', qty: 6, basePrice: 100, equippable: false },
    { id: 'cook_gochugaru', name: '고춧가루', icon: '', iconTexture: 'art_gochugaru', category: 'consumable', subCategory: '양념', qty: 4, basePrice: 400, equippable: false },
    { id: 'cook_garlic', name: '다진마늘', icon: '', iconTexture: 'art_garlic_minced', category: 'consumable', subCategory: '양념', qty: 3, basePrice: 300, equippable: false },
    { id: 'cook_radish', name: '무', icon: '', iconTexture: 'art_radish', category: 'food', subCategory: '식자재', qty: 2, basePrice: 1200, condition: 'fresh', equippable: false },
    { id: 'cook_leek', name: '대파', icon: '', iconTexture: 'art_leek', category: 'food', subCategory: '식자재', qty: 3, basePrice: 500, condition: 'fresh', equippable: false },
  ];

  // ── 원투 메인 싱커(무게추 봉돌) — SinkerDatabase(core)에서 생성 ──
  // 대표 호수 3종만 초기 지급 (나머지는 낚시점 구매). 종류별 물리 특성은 sinkerKind로 분기.
  const seedSinkerIds = new Set(['inv_sinker_ring_20', 'inv_sinker_hole_20', 'inv_sinker_bundle_25']);
  // (272차 — `s.price`는 한 개 값. 상점은 6개 · 4개 묶음으로 판다)
  for (const s of WEIGHT_SINKER_DB) {
    if (!seedSinkerIds.has(s.id)) continue;
    defs.push({
      id: s.id, name: `${s.nameKo} (${s.weightG}g)`, icon: '', iconTexture: s.kind === 'ring' ? 'sinker_ring' : s.kind === 'hole' ? 'sinker_pillar' : s.kind === 'bundle' ? 'sinker_bundle' : undefined,
      category: 'tackle', subCategory: '채비 부속', qty: 3, basePrice: s.price, equippable: false,
      sinkerKind: s.kind, sinkerWeightG: s.weightG, sinkerHo: s.ho,
    });
  }

  // ── 루어 카탈로그 전종 + 지그헤드 (루어 카테고리 — 종류별 제원 수동 검증용) ──
  // 루어 8종 전부 그림이 있다(사용자 도트 4 + 코드로 그린 그림 4 — `ItemArtManifest`). 이모지 폴백은 없앴다
  const lureTexture: Record<string, string> = {
    worm_grub: 'item_soft_worm', soft_jerkbait: 'item_lure_shad', plug_minnow: 'item_minnow', metal_jig: 'item_metal_jig',
    spoon: 'art_lure_spoon', spinner: 'art_lure_spinner', egi: 'art_lure_egi', tairaba: 'art_lure_tairaba',
  };
  for (const lure of LURES_CATALOG_DB) {
    if (lure.bigGame) continue;   // 324차 — 큰 고기용 루어는 가게에서 산다(시작 가방에 넣지 않는다)
    defs.push({
      id: lure.id, name: `${lure.nameKo} (${lure.weightG}g)`, icon: '', iconTexture: lureTexture[lure.kind],
      category: 'lure', subCategory: '루어', qty: lure.family === 'soft' ? 8 : 3,
      basePrice: Math.round(400 + lure.weightG * 220), equippable: false,
    });
  }
  for (const w of JIGHEAD_WEIGHTS_G) {
    defs.push({
      id: `lure_jighead_${w}`, name: `지그헤드 ${w}g`, icon: '', iconTexture: 'item_jighead',
      category: 'lure', subCategory: '지그헤드', qty: 10,
      basePrice: 1500 + w * 200, equippable: false,
    });
  }

  // dev 전용: 손질 검증용 테스트 어획 6종 (프로덕션 빌드에는 시드되지 않는다)
  if (import.meta.env.DEV) defs.push(...createDevFishDefs());

  // 카테고리별 소켓 순차 배정 + 신선도 시계 시작 (조건 보유 아이템).
  // **착용 상태로 시드되는 장비는 그리드에서 빠진다**(slot = SLOT_EQUIPPED) — 2026-08-05 개편.
  const counters: Record<InvCategory, number> = { gear: 0, consumable: 0, food: 0, tackle: 0, lure: 0, quest: 0, etc: 0 };
  const seeded = defs.map((d) => ({
    ...d,
    slot: d.equipped ? SLOT_EQUIPPED : counters[d.category]++,
    conditionSinceMs: d.condition ? Date.now() : undefined,
  }));
  // ⚠ 시드가 기본 용량(25칸)을 넘으면 그 아이템은 용량 밖 칸에 앉는다(135차 실측: tackle 29개).
  //   148차부터 패널이 그 칸을 **'잠긴 칸'으로 그려 꺼낼 수 있게** 하므로 더는 사라지지 않지만,
  //   시드를 줄일지 가방을 전제할지는 여전히 데이터 결정이라 여기선 경고만 한다.
  if (import.meta.env.DEV) {
    const over = seeded.filter((i) => i.slot >= GRID_CAPACITY);
    if (over.length > 0) {
      console.warn(`[InventoryStore] 시드가 기본 용량(${GRID_CAPACITY})을 초과 — 그리드 미표시 ${over.length}건:`,
        over.map((i) => `${i.category}:${i.slot} ${i.id}`).join(', '));
    }
  }
  return seeded;
}

// ═══════════════════════════════════════════════════
// 신선도 감쇄 모델 (클라 v2 — 상태 그래프)
//  ① 활어(10분) → 신선(3h) → 보통(5h) → 나쁨(2h) → 부패
//  ② 냉동(상온 3h) → 해동(1.5h) → 나쁨(2h) → 부패
//  ③ 냉장(상온 1h) → 보통(5h) → 나쁨(2h) → 부패
//  경과 시간은 상온(인벤토리) 기준. 쿨러(어창)는 CoolerStore가 매질(해수/얼음)에
//  따라 별도 규칙(일시정지/특수 지속시간)으로 진행시킨다.
// ═══════════════════════════════════════════════════
/** 상태별 다음 전이 상태 (null = 종착) */
export const CONDITION_NEXT: Record<InvCondition, InvCondition | null> = {
  live: 'fresh',
  fresh: 'normal',
  normal: 'bad',
  chilled: 'normal',
  frozen: 'thawed',
  thawed: 'bad',
  bad: 'spoiled',
  spoiled: null,
};

/** 단계별 상온 유지 시간 (분) — spoiled는 종착 상태 */
export const CONDITION_DURATION_MIN: Record<InvCondition, number> = {
  live: 10,
  fresh: 180,
  normal: 300,
  chilled: 60,
  frozen: 180,
  thawed: 90,
  bad: 120,
  spoiled: Number.POSITIVE_INFINITY,
};

// ── 특수 신선도 프로필 (condProfile) — 내장: 활어 10분 → 곧바로 나쁨 → 1시간 후 부패 ──
//  (프로필에 없는 상태는 기본 그래프 폴백 — 냉장고 냉동 보관 등 경로도 안전)
const VISCERA_NEXT: Partial<Record<InvCondition, InvCondition | null>> = {
  live: 'bad', bad: 'spoiled',
};
const VISCERA_DURATION_MIN: Partial<Record<InvCondition, number>> = {
  live: 10, bad: 60,
};

// ── 229차 크릴 프로필 — 냉동(무한) → 해동(상온 3시간 · 사용자 지정) → 부패. 해동 크릴은 「나쁨」 단계 없이 바로 상한다.
//  블록은 냉동 상태로 팔고(해동 전 사용 불가), 미끼용은 뜯는 순간부터 해동 시계가 돈다.
const KRILL_NEXT: Partial<Record<InvCondition, InvCondition | null>> = {
  frozen: 'thawed', thawed: 'spoiled',
};
const KRILL_DURATION_MIN: Partial<Record<InvCondition, number>> = {
  frozen: 60, thawed: 180,   // 300 D — 언 블록은 상온 1시간이면 녹는다(구 240 — 「너무 오래 걸린다」) · 녹은 뒤 3시간이면 상한다
};
// ── 356차 꽃 프로필 — 싱싱함 → 조금 시듦 → 시듦 → 말라 버림(합 72시간 = 실제 사흘 · 사용자 결정). 냉장 · 냉동 길은 기본 그래프 폴백 ──
const FLOWER_DURATION_MIN: Partial<Record<InvCondition, number>> = {
  fresh: 36 * 60, normal: 24 * 60, bad: 12 * 60,
};
/** 229차 — 크릴 계열 프로필인가(블록 · 미끼용 공통 전이) */
function isKrillProfile(profile?: InvItem['condProfile']): boolean {
  return profile === 'krill_block' || profile === 'krill_bait';
}

/** 프로필 반영 다음 전이 상태 */
function condNextOf(cond: InvCondition, profile?: InvItem['condProfile']): InvCondition | null {
  if (profile === 'viscera' && cond in VISCERA_NEXT) return VISCERA_NEXT[cond] ?? null;
  if (isKrillProfile(profile) && cond in KRILL_NEXT) return KRILL_NEXT[cond] ?? null;
  return CONDITION_NEXT[cond];
}
/** 222차 — 「보관 요령」 배수(GameState가 주입 — 순환 import 회피). 종착(Infinity)은 그대로 */
let freshnessMult: () => number = () => 1;
export function setFreshnessMult(fn: () => number): void { freshnessMult = fn; }

/** 프로필 반영 단계 유지 시간 (분) */
function condDurationOf(cond: InvCondition, profile?: InvItem['condProfile']): number {
  if (profile === 'viscera' && cond in VISCERA_DURATION_MIN) return VISCERA_DURATION_MIN[cond]! * freshnessMult();
  if (isKrillProfile(profile) && cond in KRILL_DURATION_MIN) return KRILL_DURATION_MIN[cond]! * freshnessMult();
  if (profile === 'flower' && cond in FLOWER_DURATION_MIN) return FLOWER_DURATION_MIN[cond]!;   // 꽃은 「보관 요령」과 무관(생선 · 채소 기술)
  return CONDITION_DURATION_MIN[cond] * freshnessMult();
}

/**
 * 300 D — 「다음 단계까지 이만큼 남게」 넣을 때의 신선도 시계 시작 시각(ms).
 *  해동된 급랭 백크릴은 산 직후 부패까지 30분이 남아야 한다 — 단계 유지 시간(보관 요령 배수 포함)에서 남길 시간을 뺀 만큼 앞당긴다.
 */
export function conditionSinceForRemaining(cond: InvCondition, profile: InvItem['condProfile'], leftMin: number, nowMs = Date.now()): number {
  const dur = condDurationOf(cond, profile);
  if (!Number.isFinite(dur)) return nowMs;   // 종착 단계는 시계가 뜻이 없다
  return nowMs - Math.max(0, dur - leftMin) * 60_000;
}

/** 현재 상태부터 종착까지의 전이 경로 (상세보기 '신선도 단계' 표기용) */
export function conditionPath(cond: InvCondition, profile?: InvItem['condProfile']): InvCondition[] {
  const path: InvCondition[] = [cond];
  let cur: InvCondition | null = condNextOf(cond, profile);
  while (cur) {
    path.push(cur);
    cur = condNextOf(cur, profile);
  }
  return path;
}

/**
 * 신선도 지연 갱신 — 마지막 단계 시작 시각(conditionSinceMs)부터의 경과로
 * 상태 그래프를 진행시킨다 (상세보기/인벤 열람 시 호출되는 lazy 방식).
 * condProfile 보유 아이템(내장)은 특수 전이(활어→나쁨→부패)를 따른다.
 */
export function refreshCondition(item: Pick<InvItem, 'condition' | 'conditionSinceMs' | 'condProfile'>): void {
  if (!item.condition || item.conditionSinceMs === undefined) return;
  // dev 무적(갓모드): 신선도 동결 — 경과 기준점을 현재로 계속 밀어 진행을 멈춘다
  if (isGod()) { item.conditionSinceMs = Date.now(); return; }
  let cond = item.condition;
  let since = item.conditionSinceMs;
  for (;;) {
    const durMin = condDurationOf(cond, item.condProfile);
    if (!Number.isFinite(durMin)) break;
    const durMs = durMin * 60_000;
    if (Date.now() - since < durMs) break;
    const next = condNextOf(cond, item.condProfile);
    if (!next) break;
    since += durMs;
    cond = next;
  }
  item.condition = cond;
  item.conditionSinceMs = since;
}

/**
 * 상태별 어획물 가치 배율 (실시간 시세 최종가에 곱함, 사용자 지정 2026-07-25):
 *  - 활어/신선 = 각각 활어/선어 시세 그대로(1.0) · 냉장/냉동/해동 = 선어와 동일(1.0)
 *  - 보통 = 50% · 나쁨 = 10% · 부패 = 0 (판매 불가)
 * (활어 vs 선어 "시세 데이터" 구분은 getWholesaleCache의 tier가 담당 — 여기선 상태 감가만)
 */
export function conditionSellMultiplier(cond: InvCondition | undefined): number {
  switch (cond) {
    case 'normal': return 0.5;
    case 'bad': return 0.1;
    case 'spoiled': return 0;
    // live/fresh/chilled/frozen/thawed = 감가 없음 (시세 그대로)
    default: return 1.0;
  }
}

/** 상태 → 시세 tier (활어 = 활어 시세 / 그 외 식용 상태 = 선어 시세) */
export function conditionPriceTier(cond: InvCondition | undefined): 'live' | 'fresh' {
  return cond === 'live' ? 'live' : 'fresh';
}

/** 다음 단계로 변질까지 남은 시간 (ms) — 종착(상함)이면 Infinity */
export function conditionRemainMs(item: Pick<InvItem, 'condition' | 'conditionSinceMs' | 'condProfile'>): number {
  if (!item.condition || item.conditionSinceMs === undefined) return Number.POSITIVE_INFINITY;
  const durMin = condDurationOf(item.condition, item.condProfile);
  if (!Number.isFinite(durMin)) return Number.POSITIVE_INFINITY;
  // 종착 직전 상태에서 다음 전이가 없으면(프로필 종착) Infinity
  if (!condNextOf(item.condition, item.condProfile)) return Number.POSITIVE_INFINITY;
  return Math.max(0, durMin * 60_000 - (Date.now() - item.conditionSinceMs));
}

/**
 * 부패(종착)까지 남은 총 시간 (ms) — 현재 단계 잔여 + 이후 전이 단계들의 지속 시간 합.
 * "어느 쪽이 먼저 상하나"를 상태 라벨이 아니라 **실제 남은 시간**으로 비교하기 위한 척도.
 * (냉동 180 + 해동 90 + 나쁨 120 ↔ 신선 180 + 보통 300 + 나쁨 120 처럼 경로 길이가 다르다)
 */
export function msToSpoiled(item: Pick<InvItem, 'condition' | 'conditionSinceMs' | 'condProfile'>): number {
  if (!item.condition || item.conditionSinceMs === undefined) return Number.POSITIVE_INFINITY;
  if (item.condition === 'spoiled') return 0;   // 280차 — 이미 상한 것은 남은 시간 0(종착 = Infinity로 읽혀 「가장 먼저 상하는 조각」에서 빠졌다)
  let total = conditionRemainMs(item);
  if (!Number.isFinite(total)) return total;
  let cond = condNextOf(item.condition, item.condProfile);
  // 그래프는 순환하지 않지만(부패 종착) 방어적으로 상한을 둔다
  for (let i = 0; i < 8 && cond; i++) {
    const durMin = condDurationOf(cond, item.condProfile);
    if (!Number.isFinite(durMin)) break;
    total += durMin * 60_000;
    cond = condNextOf(cond, item.condProfile);
  }
  return total;
}

/**
 * 280차 — 같은 id 칸에 상태가 다른 수량이 합쳐질 때의 신선도.
 * 칸은 id당 하나라 상태를 둘로 나눌 수 없다 — 한쪽 상태로 통째로 바뀌면
 * 상한 지렁이 1마리 + 새 갑 8마리 = 9마리 전부 상함, 거꾸로 묵은 수확물 + 갓 거둔 것 = 전부 싱싱(되살리기)이 된다.
 * 그래서 **수량 가중 평균으로 부패까지 남은 시간**을 잡고, 더 싱싱한 쪽의 전이 경로 위에서 그 시간에 맞는 단계로 되돌린다.
 */
export function blendCondition(
  a: Pick<InvItem, 'condition' | 'conditionSinceMs' | 'condProfile'>, qa: number,
  b: Pick<InvItem, 'condition' | 'conditionSinceMs' | 'condProfile'>, qb: number,
): { condition: InvCondition; conditionSinceMs: number } | undefined {
  if (!a.condition || a.conditionSinceMs === undefined || !b.condition || b.conditionSinceMs === undefined) return undefined;
  a = { condition: a.condition, conditionSinceMs: a.conditionSinceMs, condProfile: a.condProfile };
  b = { condition: b.condition, conditionSinceMs: b.conditionSinceMs, condProfile: b.condProfile };
  refreshCondition(a);
  refreshCondition(b);
  const msA = msToSpoiled(a);
  const msB = msToSpoiled(b);
  if (!Number.isFinite(msA) || !Number.isFinite(msB) || qa + qb <= 0) return undefined;
  const target = (msA * qa + msB * qb) / (qa + qb);
  const fresher = msA >= msB ? a : b;
  const profile = fresher.condProfile;
  // 더 싱싱한 쪽의 지금 단계부터 종착까지 — 각 단계 뒤에 남는 시간(tail)을 세어 target이 들어가는 단계를 찾는다
  const path = conditionPath(fresher.condition!, profile);
  const dur = path.map((c) => condDurationOf(c, profile) * 60_000);
  const now = Date.now();
  for (let k = 0; k < path.length; k++) {
    if (!Number.isFinite(dur[k])) return { condition: path[k], conditionSinceMs: now };   // 종착(상함)
    let tail = 0;
    for (let j = k + 1; j < path.length; j++) if (Number.isFinite(dur[j])) tail += dur[j];
    if (target > tail) {
      const inStage = Math.min(dur[k], target - tail);   // 이 단계에서 남은 시간(평균이라 더 싱싱한 쪽보다 길 수 없다)
      return { condition: path[k], conditionSinceMs: now - (dur[k] - inStage) };
    }
  }
  return { condition: path[path.length - 1], conditionSinceMs: now };
}

/**
 * 여러 재료 중 **가장 먼저 상하는 것**의 신선도를 반환 (미완성/완성 접시가 계승할 값).
 * 라벨 서열이 아니라 `msToSpoiled` 실측으로 고르므로 냉동/냉장 조각이 섞여도 정확하다.
 * 재료가 없으면 undefined.
 */
export function worstCondition(
  items: Pick<InvItem, 'condition' | 'conditionSinceMs' | 'condProfile'>[],
): { condition: InvCondition; conditionSinceMs: number } | undefined {
  let best: { condition: InvCondition; conditionSinceMs: number } | undefined;
  let bestMs = Number.POSITIVE_INFINITY;
  for (const it of items) {
    refreshCondition(it);
    if (!it.condition || it.conditionSinceMs === undefined) continue;
    const ms = msToSpoiled(it);
    if (best === undefined || ms < bestMs) {
      best = { condition: it.condition, conditionSinceMs: it.conditionSinceMs };
      bestMs = ms;
    }
  }
  return best;
}

/** 미완성 접시 진행률 — { placed, total, pct } (조각 0개면 0%) */
export function plateWipProgress(wip: PlateWipData): { placed: number; total: number; pct: number } {
  const placed = wip.quads.reduce((n, q) => n + q.length, 0);
  const total = Math.max(1, SASHIMI_PLATE_SPECS[wip.size].perQuad * 4);
  return { placed, total, pct: Math.round((placed / total) * 100) };
}

/** 카운트다운 표기 — 00일 00시 00분 00초 (제로 패딩 고정 폭) */
export function formatDhms(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const p = (n: number): string => (n < 10 ? `0${n}` : `${n}`);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${p(d)}일 ${p(h)}시 ${p(m)}분 ${p(s % 60)}초`;
}

/** 남은 시간 표기 — 일/시간/분/초 */
export function formatRemain(ms: number): string {
  if (!Number.isFinite(ms)) return '—';
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60), sec = s % 60;
  const parts: string[] = [];
  if (d > 0) parts.push(`${d}일`);
  if (h > 0) parts.push(`${h}시간`);
  if (m > 0) parts.push(`${m}분`);
  parts.push(`${sec}초`);
  return parts.join(' ');
}

/**
 * 188차 — 새 게임 지급품 = **없음**(사용자 결정 「대·릴만」). 대와 릴은 집 안 「아버지의 낚시 상자」에서
 * 꺼낸다(프롤로그 M1-01). 착용하지 않은 채로 들어온다 — 가방(I)·장비창(E) 체험 가이드가 직접 착용시킨다.
 * 나머지 채비는 속초 직판장에서 하나씩 산다(상점 체험).
 * ⚠ `createSeedItems()`는 지우지 않는다 — 구세이브 정적 필드 백필과 dev 하네스(`resetAllDevSeed`)가 쓴다.
 */
export const FATHER_BOX_ITEMS: InvItemTemplate[] = [
  { id: 'inv_rod',  name: '용상 파조기 1.5호 5.3m', icon: '', iconTexture: 'item_spinning_rod', category: 'gear', subCategory: '손도구', basePrice: 185000, equippable: true, tool: 'rod' },
  { id: 'inv_reel', name: '다이오 2500L 스피닝릴',  icon: '', iconTexture: 'item_reel_lever', category: 'gear', subCategory: '릴', basePrice: 95000, equippable: true },
];

/** 새 게임 퀵슬롯 — 비어 있다(188차) */
function starterQuickslots(): (string | null)[] {
  return [null, null, null, null, null, null, null, null];
}

/** 새 게임 채비 — 비어 있다(188차 · 부품은 직판장에서 산다) */
function emptyRig(): Record<RigStepKey, string | null> {
  return { mainLine: null, floatStop: null, float: null, subFloat: null, swivel: null, leader: null, sinker: null, hook: null, bait: null };
}

/** 기본 퀵슬롯 배정 (dev 시드) */
function defaultQuickslots(): (string | null)[] {
  return ['inv_rod', 'inv_krill', 'inv_chum', null, null, null, null, null];
}

/**
 * dev 기본 채비 프리셋 — 감성돔 반유동
 * (원줄 PE + 구멍찌 + 도래 + 카본 목줄 + 좁쌀봉돌 + 크릴 — 수중찌는 선택이라 미장착)
 */
function defaultRig(): Record<RigStepKey, string | null> {
  return {
    mainLine: 'inv_pe1',
    floatStop: null,
    float: 'inv_float08',
    subFloat: null,
    swivel: 'inv_swivel',
    leader: 'inv_carbon15',
    sinker: 'inv_sinkerG2',
    hook: 'inv_chinu3',
    bait: 'inv_krill',
  };
}

class InventoryStoreManager {
  private _items: InvItem[] = createSeedItems();
  /**
   * 155차 — **채비 고정(잠금)**. 사용자 지시: 채비창 우하단 [채비 고정] = 셋팅을 픽스하고 그 셋팅에서
   * 소모값으로 처리되는 미끼 등만 소모 / [고정 해제] = 잠금 해제.
   * 잠긴 동안 소켓 편집(`setRigPart`·`setLure`·`setJigHead`·편대)은 거부되고, 캐스팅은 잠긴 채비만 허용한다.
   */
  rigLocked = false;
  /**
   * 155차 — 획득 훅. 씬이 등록해 HUD 토스트(아이콘 + 수량)를 띄운다. 테스터 리포트("얼음 운반 퀘스트 …
   * 뭘 받았는지 모르겠다")의 핵심은 지급이 **로그 한 줄**로만 오갔다는 것이다 — 받은 물건은 눈에 보여야 한다.
   */
  onGained: ((item: InvItem, qty: number) => void) | null = null;
  /** 155차 — 아직 살펴보지 않은(새로 받은) 아이템 id. 세션 메모리(세이브 무관). 인벤 칸·탭에 표식을 단다 */
  readonly newIds = new Set<string>();

  /** 어획물 인스턴스 고유 번호 시퀀스 (nextCatchSeq) */
  private _catchSeq = 0;

  /** 퀵슬롯 8칸 — 아이템 id 또는 null */
  private _quickslots: (string | null)[] = defaultQuickslots();

  /**
   * 채비(리그) 조립 상태 — 단계 키 → 아이템 id.
   * 192차부터 **트리(`_tree`)의 투영값**이다 — 물리·캐스팅·입질이 읽는 평면 뷰. 직접 쓰지 말고 `projectTree()`가 채운다.
   */
  private _rig: Record<RigStepKey, string | null> = defaultRig();
  /** 192차 — 채비 모딩 트리(정본). 원줄 → 매듭 → … 좌→우 확장, 앞 노드 변경 시 자손 해제 */
  private _tree: RigTreeState = newRigTree();
  private _summary: RigSummary | null = null;

  /** 282차 — 개체 번호 순번(세이브). 새 개체 id(`<카탈로그 id>#<번호>`)마다 하나씩 올린다 */
  private _instSeq = 0;

  constructor() {
    // 282차 — 시드의 장비 · 루어도 개체 id로(퀵슬롯 · 채비 참조도 옮긴다)
    const remap = this.splitInstanceStacks();
    this._quickslots = this._quickslots.map((id) => (id ? remap.get(id) ?? id : id));
    (Object.keys(this._rig) as RigStepKey[]).forEach((k) => { const v = this._rig[k]; if (v) this._rig[k] = remap.get(v) ?? v; });
    // dev 기본 채비(반유동)를 트리로 옮겨 시작한다 — 새 게임은 resetAll이 빈 트리로 바꾼다
    this._tree = treeFromLegacy({ ...this._rig, hasFloatStop: true }, this.rigView);
    this.projectTree();
  }

  /** 면사매듭 수심 한계 Z_limit (m) — 채비가 도달할 최대 수심 */
  rigDepthLimitM = 5;

  /**
   * 면사매듭 존재 여부 — 제거하면 전유동 채비 (Z_limit 무한, 무한 침강).
   * U 채비하기의 면사매듭 소켓에서 토글한다.
   */
  hasFloatStop = true;

  /**
   * 원투 편대/서브 채비 (찌 소켓 비움 + 도래 장착 시 활성).
   * 기존 rig 모델과 병렬 — 역호환을 위해 rig 소켓 구조는 건드리지 않는다.
   */
  spreader: SpreaderState = { kind: 'NONE', hookBaits: [] };

  /**
   * 채비 모드 — 'bait'(미끼/원투 등) / 'lure'(루어 낚시).
   * lure 모드에서는 찌·면사매듭·수중찌·봉돌 검증을 건너뛰고 루어 소켓만 필수 검사.
   * "소켓 해제"가 아니라 모드 분기로 검증 규칙 자체를 전환한다(상태 오염 방지).
   */
  rigMode: 'bait' | 'lure' = 'bait';
  /** 369 — 들고 다니는 채비를 어떻게 두었나 — 매달기(대 끝) · 훅 키퍼(손 위) · 감아올리기(끝 가이드 아래). 던지면 매달기로 돌아간다 */
  rigStow: RigStow = 'hang';
  /** 369 — 뛰다 줄이 대 끝에 감겼다 — [H]로 서서 풀 때까지. 풀지 않고 던지면 초릿대가 부러질 수 있다 */
  rodTipWrapped = false;
  /** 루어 소켓 (메인 1개) — lure 모드 전용 */
  private _lure: string | null = null;
  /** 루어 채비 전용 원줄/목줄 소켓 (116차 — 피드백 7: 미끼 채비 소켓과 분리. 첫 전환 시 미끼 채비 값으로 시드) */
  private _lureLine: string | null = null;
  private _lureLeader: string | null = null;
  /** 지그헤드 소켓 — 소프트 베이트(requiresJigHead) 전용 */
  private _jigHead: string | null = null;
  /**
   * 273차 — 묶인 원줄 · 목줄의 마모(0~1). 스풀(아이템)이 아니라 **지금 칸에 묶여 있는 한 가닥**의 상태다.
   * 칸의 스풀이 바뀌거나(새로 묶음) 손실로 잘리면 0 — `syncLineWear`가 투영 때마다 맞춘다.
   */
  private _lineWear: Record<LineRole, LineWearRef> = { main: { itemId: null, wear: 0 }, leader: { itemId: null, wear: 0 } };

  get lureId(): string | null { return this._lure; }
  get lureLineId(): string | null { return this._lureLine; }
  get lureLeaderId(): string | null { return this._lureLeader; }
  setLureLine(id: string | null): void { this._lureLine = id; }
  setLureLeader(id: string | null): void { this._lureLeader = id; }
  get jigHeadId(): string | null { return this._jigHead; }

  get items(): InvItem[] {
    return this._items;
  }

  get quickslots(): (string | null)[] {
    return this._quickslots;
  }

  get rig(): Record<RigStepKey, string | null> {
    return this._rig;
  }

  getByCategory(cat: InvCategory): InvItem[] {
    return this._items.filter((i) => i.category === cat);
  }

  /**
   * 아이템 찾기 — 정확히 그 id가 먼저다.
   * 282차 — 번호 없는 카탈로그 id로 개체 아이템(장비 · 단단한 루어)도 찾는다: 쓰고 있는 것(착용) → 첫 개체.
   * 「가졌나」 판정(`find(x)`)은 그대로 맞고, 몇 개인지는 `countOf`로 센다(`find(x).qty`는 개체 하나의 수량 1이다).
   */
  find(id: string): InvItem | undefined {
    const exact = this._items.find((i) => i.id === id);
    if (exact || isInstanceId(id) || originSealOf(id)) return exact;
    let first: InvItem | undefined;
    let sealed: InvItem | undefined;
    for (const i of this._items) {
      if (isSealedVariantOf(i.id, id)) { sealed ??= i; continue; }   // 403(2)차 — 산지 도장 칸도 같은 물건이다
      if (!isInstanceId(i.id) || itemBaseId(i.id) !== id) continue;
      if (i.equipped) return i;
      first ??= i;
    }
    return first ?? sealed;
  }

  /** 282차 — 그 카탈로그 id(또는 개체 id)를 몇 개 가졌나 — 같은 물건의 개체 수까지 더한다(착용 포함) · 403(2)차 — 산지 도장 칸까지 */
  countOf(id: string): number {
    if (isInstanceId(id) || originSealOf(id)) return this._items.find((i) => i.id === id)?.qty ?? 0;
    let n = 0;
    for (const i of this._items) if (i.id === id || (isInstanceId(i.id) && itemBaseId(i.id) === id) || isSealedVariantOf(i.id, id)) n += i.qty;
    return n;
  }

  /** 403(2)차 — 그 카탈로그 id의 산지 도장 칸들(가진 순서대로) */
  sealedVariantsOf(id: string): InvItem[] {
    return this._items.filter((i) => isSealedVariantOf(i.id, id));
  }

  /** 282차 — 그 카탈로그 물건의 개체들(착용하지 않은 것 먼저 — 빼고 넘길 때 쓰던 것을 남긴다) */
  instancesOf(id: string): InvItem[] {
    const base = itemBaseId(id);
    const all = this._items.filter((i) => isInstanceId(i.id) && itemBaseId(i.id) === base);
    return [...all.filter((i) => !i.equipped), ...all.filter((i) => i.equipped)];
  }

  /** 282차 — 새 개체 id(가방에 같은 id가 없을 때까지 번호를 올린다) */
  private nextInstanceId(id: string): string {
    let nid = makeInstanceId(id, ++this._instSeq);
    while (this._items.some((i) => i.id === nid)) nid = makeInstanceId(id, ++this._instSeq);
    return nid;
  }

  /**
   * 282차 — 개체 아이템인데 번호가 없거나 수량이 2 이상인 칸을 개체 n개로 나눈다(옛 세이브 · 시드).
   * 첫 개체가 그 칸의 상태를 모두 잇는다(칸 · 착용 · 고장 · 쓴 횟수) — 고장은 한 번에 한 개에 생기던 것이라
   * 나머지는 새것(고장 · 쓴 횟수 없음)으로 본다. 출처 표식(귀속 · 거래품 · 수제 품질)은 모두 잇는다.
   * 나머지는 빈 칸 → 없으면 '잠긴 칸'(용량 밖 — 꺼낼 수 있다)에 둔다. 조용히 사라지지 않는다.
   * @returns 옛 id → 첫 개체 id(퀵슬롯 · 채비 참조를 옮길 때 쓴다)
   */
  private splitInstanceStacks(): Map<string, string> {
    const remap = new Map<string, string>();
    const keep: InvItem[] = [];
    const extra: InvItem[] = [];
    for (const it of this._items) {
      if (!isInstanceItem(it) || (isInstanceId(it.id) && it.qty <= 1)) { keep.push(it); continue; }
      const n = Math.max(1, Math.floor(it.qty));
      const firstId = isInstanceId(it.id) ? it.id : this.nextInstanceId(it.id);
      if (firstId !== it.id) remap.set(it.id, firstId);
      keep.push({ ...it, id: firstId, qty: 1 });
      for (let k = 1; k < n; k++) {
        extra.push({ ...it, id: this.nextInstanceId(it.id), qty: 1, equipped: false, equippedHand: undefined, equippedWaist: undefined, fault: undefined, useCount: undefined });
      }
    }
    this._items = keep;
    for (const e of extra) {
      const free = this.findFreeSlot(e.category);
      e.slot = free >= 0 ? free : this.lockedSlotFor(e.category);
      this._items.push(e);
    }
    return remap;
  }

  /** 207차 — 원투 거치대(삼발이)를 가졌나 — 1인칭 「거치하기」 게이트 */
  hasRodHolder(): boolean {
    return this.rodHolderCount() > 0;
  }
  /** 379 · 381 B — 가진 랜턴 중 가장 밝은 것(루멘 · 없으면 0) — 밤 해루질 판 · 구멍치기 헤드랜턴 빛 */
  bestLampLumens(): number {
    let best = 0;
    for (const i of this.items) if (i.lampLumens && i.qty > 0) best = Math.max(best, i.lampLumens);
    return best;
  }
  /** 208차 — 가진 거치대 수(세워 둔 것 포함 — 거치대는 가방에 남고 쓰는 수만 센다) */
  rodHolderCount(): number {
    return this.find(ROD_HOLDER_ITEM_ID)?.qty ?? 0;
  }

  /**
   * 208차 — 지금 손의 낚싯대 한 벌을 거치대로 옮긴다: 낚싯대 · 릴 · 끝채비 부품 · 미끼를 가방에서 빼고,
   * 목줄은 묶는 길이(`snag.leaderCutM`)만 자른다. 원줄 스풀은 가방에 남긴다(빼면 채비 트리가 통째로 풀린다).
   * 남은 재고가 있으면 채비 칸은 그대로 다시 채워진다(206차 재장착) — 다음 낚싯대를 바로 던질 수 있다.
   */
  takeRigForParking(): ParkedGear {
    const tree: RigTreeState = { nodes: this._tree.nodes.map((n) => ({ ...n })) };
    const want = new Map<string, number>();
    const add = (id: string, q: number): void => { want.set(id, (want.get(id) ?? 0) + q); };
    const rod = this.getEquippedRod();
    if (rod) add(rod.id, 1);
    const reel = this.equippedReel;
    if (reel) add(reel.id, 1);
    let leaderId: string | null = null;
    for (const n of tree.nodes) {
      if (!n.itemId) continue;
      if (n.slot === 'main_line') continue;
      if (n.slot === 'leader') { leaderId = n.itemId; continue; }
      add(n.itemId, n.slot === 'bait' ? this.baitUse(n) : 1);
    }
    const items: ParkedGear['items'] = [];
    for (const [id, q] of want) {
      const it = this.find(id);
      if (!it) continue;
      const qty = Math.min(q, it.qty);
      if (qty <= 0) continue;
      items.push({ item: { ...it, qty, equipped: false, equippedHand: undefined, equippedWaist: undefined }, qty });   // 280차 — 옮겨 둔 사본은 장착 표식 없이
      if (it.qty > qty) it.qty -= qty;
      else this.deleteInstance(id);
    }
    if (leaderId) { this.cutLine(leaderId, TUNING_RL.snag.leaderCutM); this._lineWear.leader = { itemId: leaderId, wear: 0 }; }   // 273차 — 새로 묶는다
    this.syncTreeWithItems();
    return { tree, items };
  }

  /**
   * 208차 — 거치대의 낚싯대를 다시 잡는다: 옮겼던 것을 가방에 돌려놓고, 그 낚싯대의 채비 트리로 바꾼 뒤
   * 낚싯대 · 릴을 손에 든다(들고 있던 다른 낚싯대는 가방으로).
   */
  returnParkedGear(g: ParkedGear): ParkedGear['items'] {
    let rodId: string | null = null;
    let reelId: string | null = null;
    // 234차 — 가방이 차서 못 들어간 것은 돌려준다(호출측이 발밑에 내려놓는다 — 조용히 사라지던 대 · 릴 · 귀속 대)
    const left: ParkedGear['items'] = [];
    const idMap = new Map<string, string>();   // 282차 — 거치대에 건 id → 가방에 다시 들어간 id(개체 번호가 새로 붙을 수 있다)
    for (const { item, qty } of g.items) {
      const { slot: _slot, qty: _q, ...tpl } = item;
      const ids = this.addItemIds({ ...tpl, equipped: false, equippedHand: undefined, equippedWaist: undefined }, qty, { silent: true });
      if (!ids) { left.push({ item, qty }); continue; }
      const got = ids[0] ?? item.id;
      if (got !== item.id) idMap.set(item.id, got);
      if (item.tool === 'rod') rodId = got;
      if (item.subCategory === '릴') reelId = got;
    }
    // 258차 — 옛 세이브의 거치대 낚싯대는 옛 문법 트리일 수 있다
    //  280차 — 256 이전에 걸어 둔 대는 옛 id(구멍찌 · 카본 목줄 · 지그헤드)를 들고 있다 — addItem은 정본 id로 넣으므로 트리도 정본 id로
    this._tree = migrateRigTree({ nodes: g.tree.nodes.map((n) => {
      if (!n.itemId) return { ...n };
      return { ...n, itemId: idMap.get(n.itemId) ?? canonicalItemId(n.itemId) };
    }) }, this.rigView);
    this.syncTreeWithItems();
    if (rodId) this.equipHand(rodId, 'R');
    if (reelId) this.equipItem(reelId);
    return left;
  }

  /** 234차 — 거치대의 낚싯대 한 벌이 지금 가방에 다 들어가는가(손으로 거둘 때 미리 본다) */
  parkedGearFits(g: ParkedGear): boolean {
    return Object.keys(this.slotShortfall(g.items.map(({ item, qty }) => ({ tpl: item, qty })))).length === 0;
  }

  itemAtSlot(cat: InvCategory, slot: number): InvItem | undefined {
    return this._items.find((i) => i.category === cat && i.slot === slot);
  }

  /**
   * 280차 — 쿨러 · 바칸을 이만큼 빼면 담긴 것(어창 · 살림통 물 · 밑밥)이 갈 데를 잃는가.
   * 버리기 · 팔기 · 거래 · 집 보관이 모두 이것을 본다(옛 검사는 쿨러 id만 봐서 바칸은 담긴 채로 버려졌다).
   */
  coolerRemovalBlocked(itemId: string, qty = 1): boolean {
    if (itemId !== 'inv_cooler' && itemId !== 'inv_bakkan') return false;
    const cooler = this.find('inv_cooler')?.qty ?? 0, bakkan = this.find('inv_bakkan')?.qty ?? 0;
    const inUse = itemId === 'inv_cooler' ? CoolerStore.hasContents() : LiveWellStore.bakkanFilled;
    if (inUse && (itemId === 'inv_cooler' ? cooler : bakkan) - qty <= 0) return true;
    return CoolerStore.chumRemaining > 0 && cooler + bakkan - qty <= 0;
  }

  /** 쿨러(아이스박스) 보유 여부 — 어창 보관. 410부터 살림 바칸은 어창이 아니라 살림통(`LiveWellStore`)이다 */
  hasCooler(): boolean { return !!this.find('inv_cooler'); }
  /** 살림 바칸이 있는가 — 산 채로 두는 통 */
  hasBakkan(): boolean { return !!this.find('inv_bakkan'); }
  /** 밑밥을 갤 통이 있는가 — 쿨러 · 바칸 어느 쪽이든 */
  hasChumTub(): boolean { return this.hasCooler() || this.hasBakkan(); }

  /**
   * 내장 부산물 → 소모성 밑밥 재료 전환 ('만들기' — 1개 소모. 추후 통발 미끼 겸용).
   * 부패(spoiled) 내장은 전환 불가. 반환 = 만든 아이템 이름 (실패 null).
   */
  makeChumFromViscera(itemId: string): string | null {
    const item = this.find(itemId);
    if (!item || item.byproductKind !== 'viscera') return null;
    refreshCondition(item);
    if (item.condition === 'spoiled') return null;
    // "감성돔 내장 120g" → "감성돔 내장 밑밥"
    const speciesName = item.name.replace(/\s*내장.*$/, '');
    const chumName = `${speciesName} 내장 밑밥`;
    if (!this.removeQty(item.id, 1)) return null;
    // 동일 어종 내장 밑밥은 스택 (id = 어종 기준 공유)
    this.addItem({
      id: `inv_chum_viscera_${item.speciesId ?? 'fish'}`,
      name: chumName,
      icon: '', iconTexture: 'art_chum_viscera', category: 'consumable', subCategory: '집어제/밑밥',
      basePrice: 1500, equippable: false, chumKind: 'krill',
      speciesId: item.speciesId,
    }, 1);
    return chumName;
  }

  /**
   * 문어 통마리 순살 → **삶은 문어** (098차 — 불을 이용한 요리의 간이 경로.
   * 화구·용기 불요리 시스템이 서면 CookScene 실조리로 이관한다).
   * 규칙(사용자 지시 2026-08-13): 삶은 뒤는 '활어'가 아니라 **'신선'** 상태로 시작하고,
   * 도마(다리 분리·숙회)는 **삶은 문어만** 올릴 수 있다 — 생 통마리는 도마 불가.
   * @returns 성공 시 지급 아이템 이름, 실패(부패/공간 부족) 시 null
   */
  /**
   * 미완성 접시 해체 (135차) — 접시(식기) + 담긴 조각을 전부 인벤토리로 되돌린다.
   * 조각을 다른 접시에 쓰거나 낱개로 처분하고 싶을 때의 경로.
   * 빈 칸이 모자라면 **아무것도 바꾸지 않고** 실패를 돌려준다(부분 반환으로 유실 금지).
   */
  dismantlePlateWip(itemId: string): { ok: boolean; reason?: string } {
    const item = this.find(itemId);
    if (!item?.plateWip) return { ok: false, reason: '미완성 접시가 아닙니다.' };
    const pieces = item.plateWip.quads.flat();
    // 필요 칸 수 — 같은 id끼리는 스택으로 합쳐지므로 서로 다른 id 개수만 센다(접시 포함)
    const newIds = new Set<string>();
    for (const pc of [item.plateWip.plate, ...pieces.map((q) => q.tmpl)]) {
      if (!this._items.some((i) => i.id === pc.id)) newIds.add(pc.id);
    }
    // 해체하면 미완성 접시 1칸이 비므로 그만큼 여유가 생긴다
    const free = this.freeSlotCount(item.category) + (item.qty <= 1 ? 1 : 0);
    if (newIds.size > free) {
      return { ok: false, reason: `인벤토리 칸이 부족합니다 (필요 ${newIds.size}칸 · 여유 ${free}칸)` };
    }
    this.removeQty(item.id, 1);
    this.addItem({ ...item.plateWip.plate }, 1);
    for (const pc of pieces) this.addItem({ ...pc.tmpl }, 1);
    return { ok: true };
  }

  boilOctopus(itemId: string): string | null {
    const item = this.find(itemId);
    if (!item || !item.id.startsWith('inv_ceph_octo_whole_')) return null;
    refreshCondition(item);
    if (item.condition === 'spoiled') return null;
    const seq = this.nextCatchSeq();
    const g = Math.max(1, Math.round((item.weightG ?? 800) * 0.8));   // 삶으면 수분이 빠져 ~20% 감량
    const ok = this.addItem({
      id: `inv_octo_boiled_${item.speciesId ?? 'octopus'}_${seq}`,
      name: `삶은 문어 ${g}g`, icon: '', iconTexture: 'trim_octo_boiled',
      category: 'food', subCategory: '요리(숙회)',
      basePrice: Math.max(1000, Math.round((item.basePrice || 2000) * 1.15)),
      condition: 'fresh', conditionSinceMs: Date.now(),
      equippable: false, speciesId: item.speciesId, weightG: g,
    }, 1);
    if (!ok) return null;
    this.removeItem(item.id, false);
    return '삶은 문어';
  }

  // ── 세이브/로드 (GameState SaveData에 포함) ──────────
  /** 현재 상태 스냅샷 — 아이템/퀵슬롯/채비/편대/루어 모드 전부 */
  serialize(): InventorySaveState {
    return {
      items: this._items.map((i) => ({ ...i })),
      catchSeq: this._catchSeq,
      quickslots: [...this._quickslots],
      rig: { ...this._rig },
      rigTree: { nodes: this._tree.nodes.map((n) => ({ ...n })) },
      rigDepthLimitM: this.rigDepthLimitM,
      hasFloatStop: this.hasFloatStop,
      spreader: { ...this.spreader, hookBaits: [...this.spreader.hookBaits] },
      rigMode: this.rigMode,
      lure: this._lure,
      jigHead: this._jigHead,
      lureLine: this._lureLine,
      lureLeader: this._lureLeader,
      lineWear: { main: { ...this._lineWear.main }, leader: { ...this._lineWear.leader } },
      rigLocked: this.rigLocked,
      savedAtMs: Date.now(),
      starterToolsGiven: true,
      instSeq: this._instSeq,
      rigStow: this.rigStow,
      rodTipWrapped: this.rodTipWrapped,
    };
  }

  /**
   * 세이브 복원 — 세이브가 없으면(구버전 포함) 시드로 리셋.
   * 신선도는 conditionSinceMs(절대 시각) 기반 lazy refresh라
   * 저장~로드 사이 실경과 시간이 열람 시점에 자동 반영된다.
   * 존재하지 않는 아이템을 가리키는 퀵슬롯/채비 참조는 정리(null)한다.
   */
  deserialize(s: InventorySaveState | undefined | null): void {
    if (!s || !Array.isArray(s.items)) { this.resetAll(); this.applyStaticBackfill(); return; }
    // 오프라인(게임 종료) 중에는 신선도가 진행하지 않는다 — 저장~로드 실경과만큼
    // 각 아이템의 conditionSinceMs를 앞으로 밀어 "정지"시킨다 (쿨러와 동일 원칙).
    const offlineGap = Math.max(0, Date.now() - (s.savedAtMs ?? Date.now()));
    // 구세이브 마이그레이션 — 시드 아이템의 정적 속성(손 도구 tool·착용가능 equippable)을 복원.
    // 52차 회칼 손 장착 개편 이전 세이브는 knife_sashimi에 tool/equippable이 없어 왼손/오른손
    // 장착이 안 됐다 (기타 아이템으로만 취급). id가 시드와 같으면 누락된 정적 속성만 채워준다.
    const seedById = new Map(createSeedItems().map((sd) => [sd.id, sd]));
    // 171차 — 통폐합된 어종 id는 현행 id로 옮긴다(어획물은 아이템 id에도 어종이 박혀 있다).
    //  퀵슬롯 참조가 옛 id를 가리킬 수 있으므로 옛 id → 새 id 표를 만들어 아래에서 재지정한다.
    const idRemap = new Map<string, string>();
    const catChanged = new Set<string>();   // 256차 — 정본 이전으로 분류(그리드)가 바뀐 아이템 id
    this._items = s.items.map((i0) => {
      const newId = migrateCatchItemId(i0.id);
      if (newId !== i0.id) idRemap.set(i0.id, newId);
      const i1 = (newId !== i0.id || i0.speciesId !== migrateSpeciesId(i0.speciesId))
        ? { ...i0, id: newId, speciesId: migrateSpeciesId(i0.speciesId) }
        : i0;
      // 243차 — 242차까지 「한 팩」 단위로 거둔 수확물은 팩 id로(수량 · 신선도 · 칸은 그대로 · 낱개 id는 이제 한 알이다)
      // 256차 — 같은 물건 두 id(뜰채 5m · 구멍찌 1.0호 · 카본 목줄 3호 · 지그헤드 3g)는 정본 id · 정본 정적 정보로(합치기는 아래)
      const i = canonicalizeItem(migrateLegacyPackItem(i1));
      if (i.id !== i1.id) idRemap.set(i0.id, i.id);
      if (i.category !== i1.category) catChanged.add(i.id);
      const sd = seedById.get(itemBaseId(i.id));   // 282차 — 개체 id는 번호를 떼고 시드를 찾는다
      // 정적 기능 게이트 필드 — 구세이브에 누락됐으면 복원.
      //  tool/equippable = 손 도구(회칼/낚싯대/뜰채) 착용 게이트 · placeKey = 설치형 배치 게이트.
      //  **회칼 3종(KnifeDatabase)은 시드 미등재분(상점 구매 knife_utility/yanagiba)까지
      //   isKnifeItem으로 손 도구 강제 복원** — 52차 손 장착 개편 전 세이브 대응.
      //  유저 상태(qty/condition/equipped/equippedHand/slot 등)는 절대 덮어쓰지 않는다(?? = null/undefined만).
      const knife = isKnifeItem(i.id);
      // 359(5) 우산은 손 도구가 됐다 — 그 전에 산 우산(가방에 있기만 하면 펴던 때)도 손에 들 수 있게
      const umb = clothingSpecOf(i.id)?.kind === 'umbrella';
      // 280차 — 수제 원투 카드 채비 3단은 칸 종류 · 단수 없이 저장됐다(바늘 하나 · 0g으로 읽혔다)
      const craftCard = i.id === 'craft_rig_surf';
      const rigPart = i.rigPart ?? sd?.rigPart ?? (craftCard ? ('card_rig' as const) : undefined);
      return {
        ...i,
        // 280차 — 수제 묶음 채비(감성돔 · 벵에돔)는 「바늘」로 저장돼 어느 채비 칸에도 안 들어갔다 → 바늘 칸 분류로
        subCategory: (i.subCategory === '바늘' && i.id.startsWith('craft_rig_')) ? '바늘/훅' : i.subCategory,
        tool: i.tool ?? sd?.tool ?? (knife ? ('knife' as const) : umb ? ('umbrella' as const) : undefined),
        equippable: (umb ? true : undefined) ?? i.equippable ?? sd?.equippable ?? (knife ? true : undefined),
        placeKey: i.placeKey ?? sd?.placeKey,
        // 272차 — 묶음으로 팔게 된 소모품의 기준가는 「한 개」 값이 됐다(구세이브는 묶음 값 3,000원짜리 바늘 한 개를 들고 있다) — 정적 값만 바로잡는다
        basePrice: PACK_UNIT_IDS.has(i.id) ? (sd?.basePrice ?? i.basePrice) : (getWeightSinkerSpec(i.id)?.price ?? i.basePrice),
        // 167차 — 도트 아이콘이 나중에 생긴 시드(혼무시·감성돔 바늘)는 구세이브가 이모지만 들고 있다.
        //  iconTexture가 비었고 시드에 있으면 채우고, 그때는 이모지도 지운다(아이콘 이중 표시 방지).
        // 170차 — 과증식 해양생물은 필드 도트(`nui_*`)를 슬롯에 그대로 쓰고 있었다.
        //  실사 사진이 들어왔으므로 구세이브분도 강제로 갈아끼운다(내용은 같은 개체).
        // 209차 — 사이소 민물대는 스피닝대인데 베이트대 그림을 달고 팔렸다. 구세이브분도 바로잡는다
        iconTexture: i.id.startsWith('inv_nuisance_')
          ? `nuisance_${i.id.slice('inv_nuisance_'.length)}`
          : (i.id.startsWith('inv_rod_budget') && i.iconTexture === 'item_bait_rod') ? 'item_spinning_rod'
            // 225차 — 청갯지렁이는 지렁이(육지) 그림을 쓰고 있었다 · 갯강구 생미끼는 필드 도트를 쓰고 있었다 → 사진 도트로
            : (i.id === 'inv_ragworm' && i.iconTexture === 'item_worm') ? 'item_ragworm'
            : (i.id === 'inv_bait_slater' && i.iconTexture === 'forage_dot_ligia_exotica') ? 'forage_ligia_exotica'
            // 230차 — 미끼용 크릴 · 미끼용 백크릴: 229차 자리표시(px:krill) · 구 이모지 크릴을 사용자 그림으로
            : ((i.id === 'inv_krill' || i.id === 'inv_krill_bag') && (!i.iconTexture || i.iconTexture === 'px:krill')) ? 'item_krill_bait'
            : (i.iconTexture ?? sd?.iconTexture),
        icon: ((!i.iconTexture && sd?.iconTexture) || i.id === 'inv_krill' || i.id === 'inv_krill_bag') ? '' : i.icon,
        // 121차 채집·통발 정적 필드 — 시드 백필 + id 규칙 폴백(상점 구매분: inv_trap_<specId>)
        lampLumens: i.lampLumens ?? sd?.lampLumens,
        // 188차 — 상점 집어제는 한동안 `chumKind` 없이 팔렸다(밑밥 배합 칸에 안 뜬다). 시드 백필.
        chumKind: i.chumKind ?? sd?.chumKind,
        // 192차 — 채비 칸 종류·묶음추 바늘 수. 구 「면도래 8호」는 그림이 스냅 도래라 이름을 바로잡는다.
        rigPart,
        kitHooks: i.kitHooks ?? sd?.kitHooks ?? (craftCard ? 3 : undefined),
        cardFlasher: i.cardFlasher ?? sd?.cardFlasher,
        // 196차 — 뜰채 자루 길이: 이름의 「N m」에서 읽는다(시드·상점 공통). 이모지 아이콘은 픽셀 아이콘으로 바꾼다
        netReachM: landingNetSpecOf(i.id)?.poleM ?? i.netReachM ?? sd?.netReachM ?? (i.tool === 'net' ? netReachFromName(i.name) : undefined),
        // 373 C — 뜰채 · 갸프 제원은 core 표가 정본(옛 「뜰채 5m」 → 「뜰채 5m · 테 50cm (보급)」)
        netHoopCm: landingNetSpecOf(i.id)?.hoopCm ?? i.netHoopCm ?? (i.tool === 'net' ? 50 : undefined),
        // 193차 — 카드 채비는 아래 봉돌까지 한 벌(자중). 시드에 없는 상점 구매분은 단수로 추정
        sinkerWeightG: i.sinkerWeightG ?? sd?.sinkerWeightG ?? (rigPart === 'card_rig' ? ((i.kitHooks ?? 3) >= 7 ? 60 : (i.kitHooks ?? 3) >= 5 ? 45 : 38) : undefined),
        name: landingNetSpecOf(i.id) ? landingNetSpecOf(i.id)!.nameKo : gaffSpecOf(i.id) ? gaffSpecOf(i.id)!.nameKo
          : (i.id === 'inv_swivel' && i.name === '면도래 8호') ? '핀 도래 8호'
          : (i.id === 'inv_ragworm' && i.name === '갯지렁이') ? '청갯지렁이'   // 225차 — 상점 갑 이름과 맞춘다
          // 229차 — 크릴 개명(급랭 백크릴 600g · 미끼용 크릴). 구 상점 「냉동 크릴 (각크릴)」도 블록으로 본다
          : (i.id === 'inv_chum_krill_block' && /^냉동 크릴/.test(i.name)) ? '급랭 백크릴 600g (밑밥 블록)'
          : (i.id === 'inv_krill' && i.name === '크릴 (냉동)') ? '미끼용 크릴'
          : i.name,
        // 229차 — 크릴 신선도 프로필 · 포장 뜯기(블록 → 미끼용 백크릴 50)
        condProfile: i.condProfile ?? sd?.condProfile,
        unpack: i.unpack ?? sd?.unpack ?? cropItemTemplate(i.id)?.unpack,   // 241차 — 구세이브 큰 수확물에 「나누기」를 붙인다
        // 284차 — g으로 세는 낱알 · 밭 부산물(템플릿이 정본) · 중간 수확물이 새로 요리 재료가 됐다(고구마줄기 · 고춧잎 · 마늘종 · 산나물)
        unitG: i.unitG ?? cropItemTemplate(i.id)?.unitG,
        cookIngredient: i.cookIngredient ?? cropItemTemplate(i.id)?.cookIngredient ?? cureItemTemplate(i.id)?.cookIngredient,
        forageTool: i.forageTool ?? sd?.forageTool,
        // 224차 — 장화(신발 칸) · 포장 묶음 — 상점 구매분은 저장된 필드 그대로, 이름 규칙 폴백만
        wading: i.wading ?? sd?.wading ?? (i.subCategory === '신발' && /장화/.test(i.name) ? true : undefined),
        trapSpecId: i.trapSpecId ?? sd?.trapSpecId ?? (i.id.startsWith('inv_trap_') ? i.id.slice('inv_trap_'.length) : undefined),
        // 129차 P7 — 소모품 효과(음식 회복치·구급품)는 아래 applyItemVitals 가 id로 채운다.
        //  상점 구매분은 시드에 없어 seedById 로는 복원되지 않는다 → 테이블이 유일한 경로.
        // 착용 장비는 그리드에서 빠진다 (2026-08-05 개편) — 구세이브는 소켓을 차지한 채
        // 저장돼 있으므로 로드 시 비워준다. 소켓만 반납하므로 손실 위험 없음.
        slot: i.equipped ? SLOT_EQUIPPED : i.slot,
        conditionSinceMs: i.conditionSinceMs !== undefined ? i.conditionSinceMs + offlineGap : undefined,
        // 280차 — 요리의 식는 시계(조리 시각)도 게임을 끈 동안은 멈춘다(신선도와 같은 규칙 — 불 위 냄비는 이미 민다)
        dish: i.dish ? { ...i.dish, cookedAtMs: i.dish.cookedAtMs + offlineGap } : i.dish,
      };
    }).map((i) => refreshWholeSideFilletIcon(refreshDishPhoto(refreshTackleArt(refreshCardRigIdentity(refreshNetIcon(i))))))
      .map((i) => applyCookItemFields(applyItemVitals(refreshNutritionVitals(i))));   // 154차 — 조리 필드도 테이블 백필 · 188차 영양표 재정합
    // 256차 — 정본 id로 바뀌어 같은 id가 둘이 된 칸은 하나로 합치고, 분류가 바뀌어 겹친 칸 번호는 빈 칸으로 옮긴다
    this._items = mergeSameIdItems(this._items);
    fixSlotCollisions(this._items, catChanged);
    // 288차 — 이름을 바로잡은 갯것(둥근성게 · 보라성게)은 옛 칸 이름도 새 이름으로(크기 꼬리는 그대로)
    for (const it of this._items) if (it.forageCatch) it.name = migrateForageName(it.speciesId, it.name);
    this._catchSeq = s.catchSeq ?? 0;
    // 282차 — 장비 · 단단한 루어를 개체로 나눈다(옛 세이브의 「같은 id 한 칸 · 수량 n」 → 번호 붙은 n개).
    //  순번은 세이브 값과 가방에 이미 있는 번호 중 큰 쪽에서 잇는다(번호가 겹치지 않게)
    this._instSeq = Math.max(s.instSeq ?? 0, ...this._items.map((i) => instanceNumberOf(i.id) ?? 0));
    const instRemap = this.splitInstanceStacks();
    const valid = new Set(this._items.map((i) => i.id));
    const ref = (id: string | null | undefined): string | null => {
      const m0 = id ? (idRemap.get(id) ?? canonicalItemId(id)) : id;
      const m = m0 ? (instRemap.get(m0) ?? m0) : m0;
      return m && valid.has(m) ? m : null;
    };
    this._quickslots = Array.from({ length: 8 }, (_, k) => ref(s.quickslots?.[k]));
    const base = defaultRig();
    (Object.keys(base) as RigStepKey[]).forEach((k) => { base[k] = ref(s.rig?.[k]); });
    // 구세이브 마이그레이션 (2026-07-22) — 부력찌/수중찌 통합 소켓 시절
    // float 소켓에 수중찌가 장착돼 있던 데이터는 subFloat 소켓으로 이동한다.
    if (base.float) {
      const fl = this._items.find((i) => i.id === base.float);
      if (fl && isSubFloatItem(fl)) {
        if (!base.subFloat) base.subFloat = base.float;
        base.float = null;
      }
    }
    this._rig = base;
    this.rigDepthLimitM = s.rigDepthLimitM ?? 5;
    this.hasFloatStop = s.hasFloatStop ?? true;
    this.spreader = s.spreader
      ? { kind: s.spreader.kind ?? 'NONE', cardType: s.spreader.cardType, hookBaits: (s.spreader.hookBaits ?? []).map(ref) }
      : { kind: 'NONE', hookBaits: [] };
    this.rigMode = s.rigMode ?? 'bait';
    this.rigStow = s.rigStow === 'keeper' || s.rigStow === 'reeled' ? s.rigStow : 'hang';   // 369 백필
    this.rodTipWrapped = s.rodTipWrapped === true;
    this.rigLocked = !!s.rigLocked;
    this._lure = ref(s.lure);
    this._jigHead = ref(s.jigHead);
    this._lureLine = ref(s.lureLine);
    this._lureLeader = ref(s.lureLeader);
    // 273차 — 묶인 줄의 마모. 구세이브(없음)는 새 줄. 스풀 id는 정본으로 옮겨 아래 투영의 칸 id와 맞춘다
    for (const role of ['main', 'leader'] as LineRole[]) {
      const w = s.lineWear?.[role];
      this._lineWear[role] = w ? { itemId: ref(w.itemId), wear: clampLineWear(w.wear) } : { itemId: null, wear: 0 };
    }
    // 192차 — 채비 트리. 없으면(구세이브) 평면 소켓·루어 소켓에서 옮긴다. 사라진 아이템을 가리키는 칸은 비운다.
    // 256차 — 채비 칸이 가리키는 옛 id도 정본으로(안 그러면 아래 sync가 「없는 아이템」으로 보고 칸을 비운다)
    if (s.rigTree?.nodes?.length) {
      this._tree = { nodes: s.rigTree.nodes.map((n) => {
        if (!n.itemId) return { ...n };
        const c = idRemap.get(n.itemId) ?? canonicalItemId(n.itemId);
        return { ...n, itemId: instRemap.get(c) ?? c };   // 282차 — 개체로 나뉜 루어는 첫 개체로
      }) };
      // 258차 — 옛 문법(목줄 → 목줄 끝 → 좁쌀봉돌 · 바늘)이면 지금 문법(목줄 → 목줄 중간 · 목줄 끝 → 바늘)으로 다시 세운다
      this._tree = migrateRigTree(this._tree, this.rigView);
    } else {
      this._tree = treeFromLegacy({
        ...this._rig, hasFloatStop: this.hasFloatStop, lure: this._lure, jigHead: this._jigHead,
        lureLine: this._lureLine, lureLeader: this._lureLeader, lureMode: this.rigMode === 'lure',
      }, this.rigView);
    }
    this.syncTreeWithItems();

    // 121차 — 구세이브에 채집·통발 기본 도구가 없으면 1회 주입.
    //  280차 — 「1회」를 세이브 표식으로 지킨다. 지금은 셋 다 상점에서 사고 · 만들고 · 통발은 놓으면 가방에서 빠지므로,
    //  표식 없이 「가방에 없으면」만 보면 불러올 때마다 새로 생겼다(놓은 통발을 거두면 둘 · 제작 재료 되살아남 · 새 게임 공짜 도구).
    for (const id of s.starterToolsGiven ? [] : ['inv_headlamp', 'inv_tongs', 'inv_trap_trap_crab_basic']) {
      if (this.find(id)) continue;
      const sd = seedById.get(id);
      if (!sd) continue;
      const { qty, slot: _slot, ...tpl } = sd;
      this.addItem(tpl, qty);
    }
    // 188차 — 세트 상품(루어 세트 등)을 한 칸짜리 '낚시용품'으로 들고 있는 구세이브는 구성품으로 풀어 준다.
    //   (그 시절 세트는 루어 탭·루어 채비 어디에도 나타나지 않아 산 값이 사라진 상태였다)
    for (const def of Object.values(SHOP_CATALOG)) {
      for (const e of def.sells) {
        if (!e.bundle || isSealedBaitBundle(e.id)) continue;   // 280차 — 미끼 갑은 열기 전까지 그대로
        const held = this.find(e.id);
        if (!held || held.slot < 0) continue;
        const n = held.qty;
        const keep = { ...held };
        const { slot: _s, qty: _q, ...tpl } = held;
        this.deleteInstance(held.id);
        // 칸이 없으면 그대로 둔다 — 280차: 잠긴 칸(용량 밖)에 있던 세트는 addItem도 실패해 사라졌다 → 원래 자리로 되돌린다
        if (!this.addBundle(e.bundle, n) && !this.addItem(tpl, n, { silent: true })) this._items.push(keep);
      }
    }
    // dev 전용 — 기존 세이브에도 손질 검증용 테스트 어획이 없으면 주입 (2026-07-30)
    if (import.meta.env.DEV) {
      for (const d of createDevFishDefs()) {
        if (this.find(d.id)) continue;
        const { qty, ...tpl } = d;
        this.addItem(tpl, qty);
      }
      // 굵은소금 — 문어 '소금 치대기' 게이트 검증용 (097차. 시드는 신규 게임에만 들어가므로
      //  구세이브에도 없으면 3개 주입 — dev 전용, 프로덕션은 식자재마트 구매)
      if (!this.find('inv_coarse_salt')) {
        this.addItem({
          id: 'inv_coarse_salt', name: '굵은소금', icon: '', iconTexture: 'art_coarse_salt',
          category: 'consumable', subCategory: '조미/손질', basePrice: 2000, equippable: false,
        }, 3);
      }
    }
  }

  /** 전체 초기화 (새 게임/세이브 없음 — 시드 아이템·기본 채비 재지급) */
  resetAll(): void {
    this.resetCommon();
    // 188차 — 새 게임은 빈손으로 시작한다(대·릴은 아버지의 낚시 상자에서)
    this._items = [];
    this._quickslots = starterQuickslots();
    this._rig = emptyRig();
    this._tree = newRigTree();
    this.projectTree();
  }

  /** dev·하네스 전용 — 188차 이전의 새 게임(시드 아이템 일체 + 기본 채비) */
  resetAllDevSeed(): void {
    this.resetCommon();
    this._items = createSeedItems().map((i) => applyCookItemFields(i));   // 154차 — 조리 필드 테이블
    const remap = this.splitInstanceStacks();   // 282차 — 시드 장비 · 루어도 개체 id로
    this._quickslots = defaultQuickslots().map((id) => (id ? remap.get(id) ?? id : id));
    this._rig = defaultRig();
    (Object.keys(this._rig) as RigStepKey[]).forEach((k) => { const v = this._rig[k]; if (v) this._rig[k] = remap.get(v) ?? v; });
    this._tree = treeFromLegacy({ ...this._rig, hasFloatStop: true }, this.rigView);
    this.projectTree();
  }

  private resetCommon(): void {
    this.rigLocked = false;
    this.rigStow = 'hang';
    this.rodTipWrapped = false;
    this._catchSeq = 0;
    this._instSeq = 0;
    this.rigDepthLimitM = 5;
    this.spreader = { kind: 'NONE', hookBaits: [] };
    this.rigMode = 'bait';
    this._lure = null;
    this._jigHead = null;
    this._lureLine = null;
    this._lureLeader = null;
    this._lineWear = { main: { itemId: null, wear: 0 }, leader: { itemId: null, wear: 0 } };
  }

  /**
   * 상점 매입가 — 상점은 **시세의 60%**(`SHOP_BUY_RATE`)에 사들인다(일반 품목도 기준가의 60%).
   * 통째 어획물의 시세(할인 전 값)가 필요하면 `getMarketValue`를 쓴다 — 위판 기준가 · 손질 가치 승계.
   * 회 접시 · 완성 요리는 책정가 그대로다(노력 가치 보전 — 두 함수가 같은 값을 낸다).
   */
  getSellPrice(item: InvItem, sellRegionId?: string | null): number { return this.priceOf(item, true, sellRegionId); }   // 295차 — 파는 가게의 지역(택배 차익)

  /**
   * 시세 평가액 — 통째 어획물은 경락 시세 × 신선도 배율 **그대로**(상점 매입 할인 없음).
   * 위판장은 이 값을 기준으로 경매에 부치고, 손질은 이 값을 필렛 · 몸통살에 나눠 준다.
   * 통째 어획물이 아닌 것은 `getSellPrice`와 같은 값이다.
   */
  getMarketValue(item: InvItem): number { return this.priceOf(item, false); }

  /**
   * 값 산정 본체.
   *
   * 어획물은 `evaluateFishSellPrice`(core) 정식 엔진으로 산정한다:
   *   시세 = kg당 단가(어종별) × 중량 × 등급 배율 × 크기(길이) 배율
   * 실시간 경락가 캐시가 있으면 kg당 단가가 당일 시세로 대체되므로,
   * 여기서 별도의 시세 배율을 다시 곱하면 이중 적용이 된다 — 곱하지 말 것.
   *
   * 개체 실측치(speciesId/weightG)가 없는 레거시 어획물은 basePrice 폴백.
   * @param shop true = 상점 매입가(통째 어획물에 `SHOP_BUY_RATE`) / false = 시세 그대로
   */
  private priceOf(item: InvItem, shop: boolean, sellRegionId?: string | null): number {
    // 채집물(해루질·통발 생물)은 판매·유통 금지 — 강원 조례 (121차). 요리·자가 소비 sink 전용
    if (item.forageCatch) return 0;
    // 미완성 접시는 판매 불가 (135차 사용자 결정) — 가격표(모듬 고정가·단품 회중량)가
    // 만석을 전제로 세워져 있어 부분 판매를 허용하면 표가 붕괴한다. 섭취·이어담기만 가능.
    if (item.plateWip) return 0;
    // 235차 — 텃밭 농산물: 그날 시세(달 지수 · 주간 출렁임 · 등급) × 신선도 × 도매가 몫(0.7 — 가게가 되팔 몫을 남긴다)
    if (item.subCategory === PRODUCE_SUB) {
      const stateMul = conditionSellMultiplier(item.condition);
      if (stateMul <= 0) return 0;
      const unit = producePrice(item.id, Date.now()) ?? item.basePrice;
      // 294차 — 지역 특산(거둔 지역이 주산지면 배율 · 제철 밖은 절반)
      // 295차 — 산지 밖 가게면 택배 차익(`SPECIALTY_AWAY_MULT`)
      const spMul = specialtySellMultAt(parseProduceIdCore(item.id).baseId, item.originRegion, sellRegionId, festivalNow());   // 298차 — 축제 달 · 절정 배율까지
      return Math.max(10, Math.round((unit * stateMul * 0.7 * spMul) / 10) * 10);
    }
    // 295차 — 지역 가공품: 기준가 × 특산 배율(산지 밖이면 택배 차익) · 상점은 8할. 산 것은 되팔지 못한다
    if (item.subCategory === PROCESSED_SUB) {
      if (item.catchMethod === 'bought') return 0;
      const spMul = specialtySellMultAt(itemBaseId(item.id), item.originRegion, sellRegionId, festivalNow());   // 403(2)차 — 산지 도장 칸
      return Math.max(0, Math.round((item.basePrice * spMul * (shop ? 0.8 : 1)) / 10) * 10);
    }
    if (item.subCategory === '어획물') {
      // 상태별 가치 배율 (부패 = 0, 나쁨 10%, 보통 50%, 그 외 시세 그대로)
      const stateMul = conditionSellMultiplier(item.condition);
      if (stateMul <= 0) return 0;   // 부패 = 판매 불가
      const speciesId = item.speciesId ?? (item.id === 'inv_fish_1' ? 'black_seabream' : undefined);
      if (speciesId && item.weightG) {
        // 활어 → 활어 시세 / 그 외 식용 상태 → 선어 시세 (실시간 경락가 API 캐시 tier)
        const tier = conditionPriceTier(item.condition);
        const cache = ExternalDataStore.getWholesaleCache(speciesId, tier);
        const base = evaluateFishSellPrice(speciesId, item.lengthCm ?? 0, item.weightG, cache).finalPrice;
        // 294차 — 지역 특산(잡은 지역이 그 종의 주산지면 배율 · 제철 밖은 절반) — 위판 · 상점 둘 다
        const spMul = specialtySellMultAt(speciesId, item.originRegion, sellRegionId, festivalNow());   // 295차 — 산지 밖 가게면 택배 차익 · 298차 축제
        // 상점은 시세(경락가)보다 싸게 사들인다 — 시세 그대로 받으려면 위판(수수료 3~6%)
        // 301차 — 한 마리 바닥(core `fishPieceFloorKrw` 1,000원 × 상태 배율): 상점 6할을 거친 뒤에도 성한 생선은 마리당 1,000원 밑으로 안 내려간다
        //   (사용자 「꽁치 · 학꽁치 거의 100원 … 실제는 마리당 1~2천원은 되어야」). 보통 500 · 나쁨 100 · 부패 0.
        const floor = Math.round(fishPieceFloorKrw(speciesId) * stateMul);
        // 373 C — 갸프 자국(아가미 뒤 −10% · 몸통 −20% · 꼬리 −15%) — 바닥값에도 같이
        const gm = gaffSellMult(item.gaffMark) * scuffSellMult(item.scuff);   // 410 — 벗겨진 비늘
        return Math.max(Math.round(floor * gm), Math.round(base * stateMul * spMul * gm * (shop ? SHOP_BUY_RATE : 1)));
      }
      // 레거시 폴백 — 실측치가 없으면 기존 방식(기준가 × 시세 배율) × 상태 배율
      const factor = speciesId ? ExternalDataStore.getMarketPriceFactor(speciesId) : 1;
      return Math.max(0, Math.floor(item.basePrice * SHOP_BUY_RATE * factor * stateMul));
    }
    // 154차 — 완성 요리: 별점 총점 비례 책정가(`dishValueKrw`)가 basePrice. 시간 감쇠·신선도는 조회 시 다시 계산한다.
    //  탄 것은 0. 0.6 매입 할인 미적용(사시미 접시와 같은 원칙 — 노력 가치 보전).
    // 156차 — 요리 개체(변형 레시피): 레시피 기본값 × 재료(중량·풍미) × 현재 품질 × 신선도(`dishInstanceValueKrw`)
    if (item.dish && item.dishInstance) {
      const r = getFireRecipe(item.dish.recipeId);
      if (!r || item.dish.burnt) return 0;
      const stMul = conditionSellMultiplier(item.condition);
      if (stMul <= 0) return 0;
      const st = dishStarsAt(item.dish, r, Date.now(), stMul >= 1 ? 1 : stMul);
      return Math.max(0, dishInstanceValueKrw(item.dishInstance, r, st.total));
    }
    if (item.dish) {
      const r = getFireRecipe(item.dish.recipeId);
      if (!r || item.dish.burnt) return 0;
      const stMul = conditionSellMultiplier(item.condition);
      if (stMul <= 0) return 0;
      const st = dishStarsAt(item.dish, r, Date.now(), stMul >= 1 ? 1 : stMul);
      return Math.max(0, dishValueKrw(item.dish, r, st));
    }
    // 완성 사시미 접시 — **책정가(가격표) 그대로 판매** (사용자 가격 개편 2026-08-03:
    //  모듬 = 고정표 / 단품 = 원물 kg 시세 계수. 0.6 매입 할인 미적용 — 노력 가치 보전)
    if (item.id.startsWith('inv_sashimi_plate_')) {
      const stateMul = conditionSellMultiplier(item.condition);
      return Math.max(0, Math.round(item.basePrice * stateMul));
    }
    // 284차 — 방앗간 기름병: 농산물과 같은 도매가 몫(0.7 — 가게가 되팔 몫). 병은 상하지 않는다
    if (oilBottleDef(item.id)) return Math.max(10, Math.round((item.basePrice * 0.7) / 10) * 10);
    return Math.max(100, Math.floor(item.basePrice * SHOP_BUY_RATE));
  }

  /**
   * 어획물 인스턴스 고유 번호 발급.
   * 같은 어종이라도 개체별 크기/무게가 다르므로 id를 분리해야 한다
   * (addItem은 동일 id를 수량 병합하며, 병합되면 실측치가 유실된다).
   */
  nextCatchSeq(): number {
    return ++this._catchSeq;
  }

  // ═══════════════════════════════════════════════════
  // 유저 간 거래 (146차) — 스냅샷 내보내기 / 받기
  // ═══════════════════════════════════════════════════

  /**
   * 거래에 실을 수 있는가. **귀속·착용 중·미완성 접시**는 안 된다.
   * 귀속은 141차 JSDoc대로 "판매·양도 불가"를 이제야 양도까지 강제한다.
   */
  tradeBlockReason(item: InvItem): string | null {
    if (item.bound) return '귀속 아이템은 양도할 수 없습니다';
    // 280차 — 상점이 사지 않는 것은 거래(돈이 오간다)로도 넘기지 못한다: 채집물(조례 — 판매 · 유통 금지) · 법에 걸린 어획물
    if (item.forageCatch) return '채집물은 팔거나 넘길 수 없습니다 (조례)';
    const law = StoryStore.sellVerdict(item);
    if (law) return law.reasonKo;
    if (this.coolerRemovalBlocked(item.id, item.qty)) return '통에 담긴 것이 있습니다 — 먼저 비우세요';
    // 234차 — 맡은 물건(어촌계 자전거 등) · 프롤로그에 아직 필요한 물건은 넘기지 못한다(넘기면 그 일이 막힌다)
    const keep = itemKeepReason(item.id);
    if (keep) return keep;
    if (item.equipped || item.equippedHand) return '착용 중인 장비는 먼저 벗어야 합니다';
    if (item.plateWip) return '미완성 접시는 양도할 수 없습니다';
    if (item.qty <= 0) return '수량이 없습니다';
    return null;
  }

  /** 내 아이템 → 거래 스냅샷 (서버는 payload를 열어보지 않는다) */
  exportTradeItem(item: InvItem, qty: number): MpTradeItem {
    const payload: Record<string, unknown> = { ...item };
    delete payload['slot']; delete payload['qty']; delete payload['equipped']; delete payload['equippedHand'];
    return {
      srcId: item.id, name: item.name, qty: Math.max(1, Math.min(qty, item.qty)),
      iconTexture: item.iconTexture,
      noteKo: item.condition ? (CONDITION_LABEL[item.condition] ?? item.condition) : undefined,
      payload,
    };
  }

  /**
   * 거래 스냅샷 → 내 인벤토리. **개체형(어획·채집·필렛 등 `speciesId` 보유)은 새 id를 만든다** —
   * 보내는 쪽의 순번 id가 내 것과 겹치면 `addItem`이 다른 물고기를 한 스택으로 합쳐 버린다.
   * 카탈로그형(같은 id = 같은 물건)은 그대로 합쳐지는 것이 맞다.
   */
  importTradeItem(t: MpTradeItem): boolean {
    // 받는 쪽 방어 — 수량은 1 이상의 정수, 원본은 아는 분류의 아이템이어야 한다(상대가 보낸 값을 그대로 믿지 않는다)
    if (!Number.isInteger(t.qty) || t.qty < 1) return false;
    const src = t.payload as Partial<InvItemTemplate> | null;
    if (!src || typeof src !== 'object' || typeof src.id !== 'string' || !src.id || typeof src.name !== 'string') return false;
    if (typeof src.category !== 'string' || !(src.category in CATEGORY_LABEL)) return false;
    const tpl = { ...(src as InvItemTemplate) };
    // 양도된 물건에 붙어 오면 안 되는 상태 — 귀속 · 착용(보내는 쪽은 애초에 올릴 수 없다)
    delete tpl.bound; delete tpl.equipped; delete tpl.equippedHand;
    tpl.traded = true;
    // 282차 — 상대의 개체 번호는 내 가방 번호와 겹칠 수 있다 → 카탈로그 id로 받아 내 번호를 새로 붙인다
    if (isInstanceItem(tpl)) tpl.id = itemBaseId(tpl.id);
    else if (tpl.speciesId || tpl.forageCatch) {
      // ⚠ 내 순번(`nextCatchSeq`)만 붙이면 **내 dev 시드 `inv_fish_1`과 충돌해 한 스택으로 합쳐졌다**(실측).
      //   시각 + 순번을 함께 붙이고, 그래도 겹치면 순번을 올린다.
      const base = t.srcId.replace(/_\d+$/, '');
      let id = `${base}_t${Date.now().toString(36)}${this.nextCatchSeq()}`;
      while (this.find(id)) id = `${base}_t${Date.now().toString(36)}${this.nextCatchSeq()}`;
      tpl.id = id;
    }
    return this.addItem(tpl, t.qty);
  }

  /** 거래 창에 보일 한 줄 부연(신선도) — 보낸 쪽이 적어 준 글이 아니라 **실제 내용**에서 읽는다 */
  tradeNoteOf(t: MpTradeItem): string | undefined {
    const c = (t.payload as { condition?: unknown } | null)?.condition;
    return typeof c === 'string' ? (CONDITION_LABEL as Record<string, string>)[c] : undefined;
  }

  /** 받을 아이템에 필요한 빈 칸 수 (같은 id가 이미 있어 합쳐지는 것은 0) */
  slotsNeededFor(items: MpTradeItem[]): Partial<Record<InvCategory, number>> {
    const need: Partial<Record<InvCategory, number>> = {};
    for (const t of items) {
      const tpl = t.payload as InvItemTemplate;
      // 282차 — 개체 아이템(장비 · 단단한 루어)은 한 개에 한 칸
      if (isInstanceItem(tpl)) { need[tpl.category] = (need[tpl.category] ?? 0) + Math.max(1, t.qty); continue; }
      const individual = !!(tpl.speciesId || tpl.forageCatch);
      if (!individual && this._items.some((i) => i.id === t.srcId)) continue;
      need[tpl.category] = (need[tpl.category] ?? 0) + 1;
    }
    return need;
  }

  // ── 소켓 이동 (드래그 앤 드랍) ───────────────────────
  /** 같은 카테고리 그리드 내 소켓 이동 — 대상 소켓에 아이템이 있으면 서로 교환 */
  moveItem(cat: InvCategory, fromSlot: number, toSlot: number): void {
    if (fromSlot === toSlot || toSlot < 0 || toSlot >= this.gridCapacity()) return;
    const src = this.itemAtSlot(cat, fromSlot);
    if (!src) return;
    const dst = this.itemAtSlot(cat, toSlot);
    src.slot = toSlot;
    if (dst) dst.slot = fromSlot;
  }

  /**
   * 277차 — 한 탭 자동 정리. 가방 칸에 있는 아이템(착용 · 장착 중 = 칸 밖은 제외)을 `compare` 순으로
   * 0번 칸부터 빈틈 없이 다시 놓는다. 칸 자리(`slot`)만 바꾸고 수량 · 신선도 · 퀵슬롯 · 채비는 그대로다
   * (퀵슬롯 · 채비 트리는 아이템 id를 가리킨다). 용량 밖 '잠긴 칸'에 있던 것도 빈자리가 있으면 안으로 들어온다.
   * 자리가 바뀐 아이템 수를 돌려준다(0이면 이미 정리돼 있었다).
   */
  sortCategory(cat: InvCategory, compare: (a: InvItem, b: InvItem) => number): number {
    const inGrid = this._items.filter((i) => i.category === cat && typeof i.slot === 'number' && i.slot >= 0);
    const ordered = [...inGrid].sort(compare);
    let moved = 0;
    ordered.forEach((it, idx) => {
      if (it.slot !== idx) { it.slot = idx; moved++; }
    });
    return moved;
  }

  /**
   * 현재 인벤토리 칸 수 (135차 가방 사다리) — 기본 `GRID_CAPACITY`(25) + 착용 가방의 `bagSlots`.
   * 상한은 `GRID_CAPACITY_MAX`(148차 37 = 25 + 최대 가방 12).
   * 가방을 **두 개 이상** 착용할 수는 없지만(등 슬롯 1개), 방어적으로 가장 큰 것을 쓴다.
   * 기존 세이브는 가방이 없어 25칸 그대로라 회귀가 없다.
   */
  gridCapacity(): number {
    let best = 0;
    for (const i of this._items) {
      if (i.bagSlots && i.equipped && i.bagSlots > best) best = i.bagSlots;
    }
    return Math.min(GRID_CAPACITY_MAX, GRID_CAPACITY + best);
  }

  /**
   * 용량을 벗어난(= `slot >= gridCapacity()`) 칸에 남아 있는 아이템 수 — 148차.
   * 가방을 벗었거나 구세이브·시드가 용량보다 많이 들고 있는 경우에 생긴다.
   * 패널은 이 칸들을 **'잠긴 칸'으로 그려 꺼낼 수 있게** 한다(조용한 소실 금지).
   */
  strandedCount(cat?: InvCategory): number {
    const cap = this.gridCapacity();
    return this._items.filter((i) => i.slot >= cap && (!cat || i.category === cat)).length;
  }

  /**
   * **칸이 줄어드는 가방 조작**을 막는다 — 벗기(135차) + **더 작은 가방으로 갈아타기**(148차).
   * 148차에 사다리가 5단계로 분화되면서 12칸 가방 → 3칸 가방 교체가 가능해졌고,
   * 그러면 확장 칸 아이템이 '잠긴 칸'에 갇힌다(사라지지는 않지만 쓰려면 다시 비워야 한다).
   * @param targetBagSlots 조작 후 착용하게 될 가방의 `bagSlots` (0 = 벗기)
   */
  bagShrinkBlocked(bag: InvItem, targetBagSlots = 0): string | null {
    if (!bag.bagSlots) return null;
    const after = Math.min(GRID_CAPACITY_MAX, GRID_CAPACITY + targetBagSlots);
    if (after >= this.gridCapacity()) return null;   // 같거나 늘어나면 막을 이유가 없다
    const stuck = this._items.filter((i) => i.slot >= after);
    if (stuck.length === 0) return null;
    return targetBagSlots > 0
      ? `이 가방은 ${stuck.length}칸이 모자랍니다 — 확장 칸(${after + 1}번 이후)을 먼저 비우세요.`
      : `가방을 벗으면 ${stuck.length}칸이 사라집니다 — 확장 칸(${after + 1}번 이후)을 먼저 비우세요.`;
  }

  private findFreeSlot(cat: InvCategory): number {
    const cap = this.gridCapacity();
    for (let s = 0; s < cap; s++) {
      if (!this.itemAtSlot(cat, s)) return s;
    }
    return -1;
  }

  /**
   * 카테고리 그리드의 빈 소켓 수 — 쿨러 어획 이송 가능량 판정용.
   * 착용 중 아이템(slot < 0)은 그리드를 차지하지 않으므로 제외한다.
   */
  freeSlotCount(cat: InvCategory): number {
    return this.gridCapacity() - this._items.filter((i) => i.category === cat && i.slot >= 0).length;
  }

  /**
   * 위키/도감용 정적 카탈로그 — 시드 전 품목 스냅샷 (현재 보유와 무관).
   * 개체형(어획물 등)은 호출측에서 subCategory로 걸러 쓴다.
   */
  seedCatalog(): InvItem[] {
    return createSeedItems();
  }

  /**
   * dev 콘솔 전용 — 임의 어종 어획물 1마리 지급 (활어·평균 밴드 랜덤 사이즈).
   * 길이는 FISH_DATABASE의 avgSizeRangeCm 안에서 뽑고, 체중은 그 어종의 체장-체중 식(323 — 오라클에 없는 어종만 범위 보간).
   */
  devGrantFish(speciesId: string): boolean {
    if (!import.meta.env.DEV) return false;
    const f = FISH_DATABASE.find((x) => x.id === speciesId);
    if (!f) return false;
    const [lo, hi] = f.avgSizeRangeCm;
    const lengthCm = Math.round(lo + Math.random() * (hi - lo));
    // 323 — 체중은 그 어종의 체장-체중 식으로(도감 범위를 길이에 곧게 이으면 폭이 넓은 어종 — 참다랑어 60~200cm — 에서 가운데가 두 배로 무겁다)
    const t = hi > lo ? (lengthCm - lo) / (hi - lo) : 0.5;
    const [wLo, wHi] = f.avgWeightRangeG;
    const lwrG = speciesStandardWeightG(speciesId, lengthCm);
    const weightG = Math.round(ORACLE_FISH_DB.some((o) => o.speciesId === speciesId) ? lwrG : wLo + t * (wHi - wLo));
    const sex: 'M' | 'F' = Math.random() < 0.5 ? 'M' : 'F';
    const seq = this.nextCatchSeq();
    const ok = this.addItem({
      id: `inv_catch_${speciesId}_${seq}`,
      name: `${f.nameKo} (${lengthCm}cm)`, icon: '',
      iconTexture: resolveFishTexture(speciesId, lengthCm, sex),
      category: 'food', subCategory: '어획물',
      basePrice: 12000, condition: 'live', conditionSinceMs: Date.now(),
      equippable: false, speciesId, lengthCm, weightG, sex,
    }, 1);
    if (ok) DiscoveryStore.record('fish', speciesId, 'dev');
    return ok;
  }

  // ── 획득/구매 ───────────────────────────────────────
  /** 아이템 추가 — 동일 id 존재 시 수량 병합, 없으면 빈 소켓에 배치. 실패 시 false */
  /**
   * 233차 — 거래품 계보 모드. 켜져 있는 동안 들어오는 아이템은 `traded`를 단다
   * (손질 · 회뜨기 창이 거래로 받은 원물로 열렸을 때 그 창이 켜고 닫으며 끈다).
   */
  private tradedLineage = false;
  setTradedLineage(on: boolean): void { this.tradedLineage = on; }

  addItem(template: InvItemTemplate, qty: number, opts: { silent?: boolean } = {}): boolean {
    return this.addItemIds(template, qty, opts) !== null;
  }

  /**
   * `addItem`과 같고, 들어간 아이템의 id를 돌려준다(못 넣으면 null).
   * 282차 — 개체 아이템(장비 · 단단한 루어)은 수량만큼 **따로** 들어가 번호 붙은 id가 생긴다 — 거치대 · 집 보관에서
   * 되돌아온 대를 다시 손에 들 때처럼 「방금 들어간 그 개체」가 필요한 곳이 이 목록을 쓴다.
   */
  addItemIds(template: InvItemTemplate, qty: number, opts: { silent?: boolean } = {}): string[] | null {
    template = canonicalizeItem(template);   // 256차 — 옛 id(상점 · 루어 카탈로그 중복)로 들어와도 정본 칸에 쌓인다
    // 295차 — 얻은 지역의 특산이면 도감 「특산」에 적는다(가게에서 산 것은 꼬리표가 없어 안 적힌다)
    if (template.originRegion && !opts.silent) DiscoveryStore.noteSpecialty(template, template.catchMethod === 'rod' ? 'catch' : template.catchMethod === 'trap' ? 'trap' : template.forageCatch ? 'night_hunting' : 'inventory');
    if (this.tradedLineage && !template.traded) template = { ...template, traded: true };
    if (isInstanceItem(template)) return this.addInstances(template, qty, opts);
    // 282차 — 소모품은 정확히 같은 id 칸에만 쌓는다(카탈로그 id로 개체를 찾는 `find` 폴백을 타지 않는다)
    const existing = this._items.find((i) => i.id === template.id);
    if (existing) {
      // 280차 — 상태가 다른 수량이 합쳐지면 수량 가중으로 섞는다(한쪽 상태로 통째로 바뀌지 않게)
      if (existing.condition && template.condition) {
        const mixed = blendCondition(existing, existing.qty,
          { condition: template.condition, conditionSinceMs: template.conditionSinceMs ?? Date.now(), condProfile: template.condProfile ?? existing.condProfile }, qty);
        if (mixed) { existing.condition = mixed.condition; existing.conditionSinceMs = mixed.conditionSinceMs; }
      }
      existing.qty += qty;
      if (template.traded) existing.traded = true;   // 233차 — 섞이면 보수적으로 거래품 쪽으로
      if (existing.originRegion !== template.originRegion) existing.originRegion = undefined;   // 295차 — 산지가 다른 것이 섞이면 원산지를 보증하지 못한다(명산지 꼬리표가 빠진다)
      if (!opts.silent) { this.newIds.add(existing.id); this.onGained?.(existing, qty); LedgerStore.gained(existing.name, qty); }
      return [existing.id];
    }
    const slot = this.findFreeSlot(template.category);
    if (slot < 0) return null;
    const item: InvItem = {
      ...template, slot, qty,
      // 신선도 시계 시작 — 획득(어창 이송 포함) 시점부터 상온 감쇄
      conditionSinceMs: template.condition ? template.conditionSinceMs ?? Date.now() : undefined,
    };
    this._items.push(item);
    // 위키 발견 기록 (최초 취득 1회 — 개체형 id는 위키 카탈로그에 없어 자연 무시됨)
    DiscoveryStore.record('item', template.id, 'inventory');
    if (!opts.silent) { this.newIds.add(item.id); this.onGained?.(item, qty); LedgerStore.gained(item.name, qty); }   // 211차 — 하루 기록(토스트로 본 것 = 얻은 것)
    return [item.id];
  }

  /**
   * 282차 — 개체 아이템 n개를 따로 넣는다(칸 n개 — 모자라면 하나도 넣지 않는다).
   * 템플릿이 이미 번호 붙은 id(거치대 · 집 보관 · 바닥 · 되돌려 주기)이고 가방에 그 id가 없으면 첫 개체가 그 id를 잇는다.
   * 둘째부터는 새것(고장 · 쓴 횟수 없음). 들어올 때는 착용하지 않은 채로 가방 칸에 놓인다.
   */
  private addInstances(template: InvItemTemplate, qty: number, opts: { silent?: boolean }): string[] | null {
    const n = Math.max(0, Math.floor(qty));
    if (n === 0) return [];
    if (this.freeSlotCount(template.category) < n) return null;
    const ids: string[] = [];
    let first: InvItem | null = null;
    for (let k = 0; k < n; k++) {
      const keepId = k === 0 && isInstanceId(template.id) && !this._items.some((i) => i.id === template.id);
      const id = keepId ? template.id : this.nextInstanceId(template.id);
      const slot = this.findFreeSlot(template.category);
      if (slot < 0) break;   // 위에서 칸 수를 셌으므로 오지 않는다
      const item: InvItem = {
        ...template, id, slot, qty: 1, equipped: false, equippedHand: undefined, equippedWaist: undefined,
        ...(k > 0 ? { fault: undefined, useCount: undefined } : {}),
        conditionSinceMs: template.condition ? template.conditionSinceMs ?? Date.now() : undefined,
      };
      this._items.push(item);
      ids.push(id);
      first ??= item;
      if (!opts.silent) this.newIds.add(id);
    }
    DiscoveryStore.record('item', itemBaseId(template.id), 'inventory');
    if (first && !opts.silent) { this.onGained?.(first, ids.length); LedgerStore.gained(first.name, ids.length); }
    return ids;
  }

  /**
   * 묶음(세트) 추가 — 구성품을 **전부 넣을 수 있을 때만** 넣는다 (188차 — AG ②b 루어 세트).
   * 하나씩 addItem하면 가방이 중간에 차서 세트 절반만 들어오고 돈은 다 나가는 경로가 생긴다.
   * 이미 가진 id는 수량만 늘어 칸이 필요 없고, 새 id만 분류별 빈 칸을 센다.
   */
  addBundle(parts: readonly { tpl: InvItemTemplate; qty: number }[], times = 1): boolean {
    if (Object.keys(this.slotShortfall(parts)).length) return false;
    for (const p of parts) this.addItem(p.tpl, p.qty * Math.max(1, times));
    return true;
  }

  /**
   * 234차 — 이 물건들을 다 넣으려면 분류별로 몇 칸이 **모자라는가**(다 들어가면 빈 객체).
   * 이미 가진 id는 수량만 늘어 칸이 필요 없고, 새 id만 분류별 빈 칸을 센다(`addBundle`과 같은 셈).
   * 퀘스트 보상 · 거치대 낚싯대처럼 「못 받으면 사라지는」 지급 앞에서 묻는다.
   */
  slotShortfall(parts: readonly { tpl: Pick<InvItemTemplate, 'id' | 'category'> & Partial<InstanceKindSource>; qty: number }[]): Partial<Record<InvCategory, number>> {
    const need: Partial<Record<InvCategory, number>> = {};
    const seen = new Set<string>();
    for (const p of parts) {
      if (p.qty <= 0) continue;
      // 282차 — 개체 아이템(장비 · 단단한 루어)은 한 개에 한 칸이다(같은 물건을 가졌어도 쌓이지 않는다)
      if (isInstanceItem(p.tpl)) { need[p.tpl.category] = (need[p.tpl.category] ?? 0) + Math.floor(p.qty); continue; }
      const sid = stackIdOf(p.tpl);   // 403(2)차 — 산지 도장 칸이면 그 칸이 있어야 쌓인다
      if (this._items.some((i) => i.id === sid) || seen.has(sid)) continue;
      seen.add(sid);
      need[p.tpl.category] = (need[p.tpl.category] ?? 0) + 1;
    }
    const lack: Partial<Record<InvCategory, number>> = {};
    for (const [cat, n] of Object.entries(need) as [InvCategory, number][]) {
      const short = n - this.freeSlotCount(cat);
      if (short > 0) lack[cat] = short;
    }
    return lack;
  }

  /** 224차 — 장화를 신고 있는가(신발 칸) */
  get wearingWaders(): boolean { return this._items.some((i) => i.equipped && i.wading); }
  /** 224차 — 장갑을 끼고 있는가(장갑 칸) — 손으로 채집할 때 덜 다친다 */
  get wearingGloves(): boolean { return this._items.some((i) => i.equipped && i.subCategory === '장갑'); }

  /** 224차 — 시드 카탈로그의 물건 모양(칸 · 수량 제외). 없으면 null */
  seedTemplate(id: string): InvItemTemplate | null {
    const base = itemBaseId(id);   // 282차
    const seed = createSeedItems().find((x) => x.id === base);
    // 241차 — 농산물 조각 · 284차 낱알 봉지 → 낱알 · 기름병 → 1큰술(식자재마트 것과 같은 물건)
    if (!seed) return InventoryStoreManager.UNPACK_TPL[id] ?? cropItemTemplate(id) ?? millItemTemplate(id) ?? cookCornerTemplate(id) ?? cureItemTemplate(id) ?? processedItemTemplate(id) ?? flowerItemTemplate(id) ?? flowerFormTemplate(id) ?? null;
    const { slot: _slot, qty: _qty, ...tpl } = seed;
    return tpl;
  }

  /** 229차 — 포장을 뜯으면 나오는 물건 중 시드(시작 가방)에 없는 것. 미끼용 백크릴은 블록을 뜯어야만 생긴다 */
  private static readonly UNPACK_TPL: Record<string, InvItemTemplate> = {
    inv_krill_bag: { id: 'inv_krill_bag', name: '미끼용 백크릴', icon: '', iconTexture: 'item_krill_bait', category: 'tackle', subCategory: '냉동미끼',
      basePrice: 250, condition: 'thawed', equippable: false, condProfile: 'krill_bait' },
  };

  /**
   * 224차 — 포장 뜯기. 묶음 한 개(`unpack` — 빵가루 반죽 200g 등)를 열어 안의 물건으로 바꾼다.
   * 안의 물건 모양은 시드 카탈로그에서 가져온다. 봉지가 마지막 하나면 그 칸이 비므로 같은 갈래면 자리로 친다.
   */
  unpack(itemId: string): { ok: boolean; name?: string; qty?: number; reason?: string } {
    const it = this.find(itemId);
    if (!it?.unpack) return { ok: false, reason: '뜯을 포장이 아니다.' };
    const tpl = this.seedTemplate(it.unpack.id);
    if (!tpl) return { ok: false, reason: '뜯을 포장이 아니다.' };
    // 229차 — 급랭 블록은 꽁꽁 얼어 있으면 뜯어도 쓸 수 없다(해동 뒤에). 부패한 것은 뜯어 봐야 상한 미끼다
    refreshCondition(it);
    if (it.chumKind === 'krill' && it.condition === 'frozen') return { ok: false, reason: '꽁꽁 얼어 있다 — 해동한 뒤 뜯는다.' };
    if (it.condition === 'spoiled') return { ok: false, reason: '이미 상했다 — 뜯어도 쓸 수 없다.' };
    const freesSlot = it.qty === 1 && it.category === tpl.category;
    if (!this.hasStackFor(tpl) && !freesSlot && this.freeSlotCount(tpl.category) < 1) return { ok: false, reason: '가방에 자리가 없다.' };
    const n = it.unpack.qty;
    if (!this.removeQty(it.id, 1)) return { ok: false, reason: '뜯을 포장이 아니다.' };
    // 229차 — 안의 물건은 포장의 상태를 잇는다(곽크릴이 얼어 있으면 얼어 있는 크릴 · 해동한 블록이면 해동 크릴). 해동 시계는 뜯은 때부터
    //  243차 — 수확물 팩 · 큰 수확물 조각은 신선도 시계를 그대로 잇는다(뜯었다고 새것이 되지 않는다)
    const carry = tpl.condProfile === 'krill_bait' && it.condition
      ? { condition: it.condition, conditionSinceMs: Date.now() }
      : it.subCategory === PRODUCE_SUB && it.condition ? { condition: it.condition, conditionSinceMs: it.conditionSinceMs } : {};
    this.addItem({ ...tpl, ...carry }, n);
    return { ok: true, name: tpl.name, qty: n };
  }

  /**
   * 267차 — 묶음 열기. 상점 묶음(`bundle` — 청갯지렁이 1갑 8마리 등)을 가방에 든 채면 하나를 열어 구성품으로 바꾼다.
   * 280차부터 미끼 갑은 사도 갑째 들어오므로(`isSealedBaitBundle`) 이것이 낱개를 얻는 길이다. 루어 · 에기 세트는 산 자리에서 풀린다.
   */
  openBundle(itemId: string): { ok: boolean; name?: string; qty?: number; reason?: string } {
    const it = this.find(itemId);
    const parts = it ? bundlePartsOf(it.id) : null;
    if (!it || !parts) return { ok: false, reason: '열 묶음이 아니다.' };
    // 280차 — 미끼 갑은 갑째 시계가 돈다(산 때부터). 상한 갑은 열어도 쓸 수 없고, 연 지렁이는 갑의 상태 · 시계를 잇는다
    //  (갑에 시계가 없으면 열지 않고 묵혀 두었다가 열 때마다 갓 산 지렁이가 나왔다)
    refreshCondition(it);
    if (it.condition === 'spoiled') return { ok: false, reason: '이미 상했다 — 열어도 쓸 수 없다.' };
    const inner = it.condition
      ? parts.map((p) => (p.tpl.condition ? { tpl: { ...p.tpl, condition: it.condition, conditionSinceMs: it.conditionSinceMs }, qty: p.qty } : p))
      : parts;
    const need = parts.filter((p) => !this.hasStackFor(p.tpl)).length - (it.qty === 1 ? 1 : 0);
    if (need > 0 && this.freeSlotCount(parts[0].tpl.category) < need) return { ok: false, reason: '가방에 자리가 없다.' };
    if (!this.removeQty(it.id, 1)) return { ok: false, reason: '열 묶음이 아니다.' };
    if (!this.addBundle(inner, 1)) { this.addItem(it, 1, { silent: true }); return { ok: false, reason: '가방에 자리가 없다.' }; }
    const total = parts.reduce((a, p) => a + p.qty, 0);
    return { ok: true, name: parts.map((p) => p.tpl.name).join(' · '), qty: total };
  }

  /**
   * 280차 — 곽 · 갑 안에 든 것 한 가지(구성품이 하나일 때만). 포장(`unpack`)이면 뜯어 나오는 물건, 상점 묶음이면 그 구성품.
   * 채비 창 미끼 칸이 「열어서 꿰기」 후보를 고를 때 쓴다(안의 것이 그 칸에 맞는지 본다).
   */
  packContent(it: Pick<InvItem, 'id' | 'unpack'>): InvItemTemplate | null {
    if (it.unpack) return this.seedTemplate(it.unpack.id);
    const parts = bundlePartsOf(it.id);
    return parts && parts.length === 1 ? parts[0].tpl : null;
  }

  /** 280차 — 곽 · 갑 하나를 연다(포장 = 「포장 뜯기」 · 상점 묶음 = 「열기」와 같은 길) */
  openPack(itemId: string): { ok: boolean; name?: string; qty?: number; reason?: string } {
    const it = this.find(itemId);
    if (!it) return { ok: false, reason: '열 것이 없다.' };
    return it.unpack ? this.unpack(itemId) : this.openBundle(itemId);
  }

  /**
   * 243차 — 포장하기(사용자 결정 「한 팩 단위는 패키징을 별도로 — 수확할 때는 1개씩 따니까」).
   * 같은 등급 낱개 `units`개 + 포장 용기 1개 → 팩 1개를 `packs`번(낱개 · 용기가 모자라면 되는 만큼). 팩은 낱개의 신선도 시계를 잇는다.
   * 상한 낱개는 담지 않는다. 하루 기록(쓴 것 · 얻은 것)에는 남기지 않는다 — 모양만 바뀐 같은 물건이다.
   */
  packProduce(itemId: string, packs: number): { ok: boolean; name?: string; qty?: number; used?: number; reason?: string } {
    const it = this.find(itemId);
    const p = it ? packOfLoose(it.id) : null;
    if (!it || !p) return { ok: false, reason: '포장할 수 있는 수확물이 아니다.' };
    refreshCondition(it);
    if (it.condition === 'spoiled') return { ok: false, reason: '상한 것은 담지 않는다.' };
    const tray = this.find(FARM_PACK_CONTAINER);
    if (!tray || tray.qty < 1) return { ok: false, reason: '포장 용기가 없다 — 생활용품점에서 판다.' };
    const n = Math.floor(Math.min(packs, it.qty / p.pack.units, tray.qty));
    if (n < 1) return { ok: false, reason: `${p.pack.units}개가 있어야 한 팩이다.` };
    const tpl = cropItemTemplate(p.packItemId);
    if (!tpl) return { ok: false, reason: '포장할 수 있는 수확물이 아니다.' };
    const used = n * p.pack.units;
    const freesSlot = it.qty === used && it.category === tpl.category;
    if (!this.hasStackFor(tpl) && !freesSlot && this.freeSlotCount(tpl.category) < 1) return { ok: false, reason: '가방에 자리가 없다.' };
    const carry = it.condition ? { condition: it.condition, conditionSinceMs: it.conditionSinceMs } : {};
    const take = (x: InvItem, q: number): void => { x.qty -= q; if (x.qty <= 0) this.deleteInstance(x.id); };
    take(it, used);
    take(tray, n);
    this.addItem({ ...tpl, ...carry }, n, { silent: true });
    return { ok: true, name: tpl.name, qty: n, used };
  }

  /**
   * 284차 — 봉지 담기(사용자 「상품성을 지니는 수준을 중량으로 — 몇 백 그람 단위로」).
   * 같은 등급 낱알(g) `grams` + 곡물 봉투 1장 → 봉지 1개를 `bags`번(낱알 · 봉투가 모자라면 되는 만큼). 봉지는 낱알의 신선도 시계를 잇는다.
   * 하루 기록에는 남기지 않는다(모양만 바뀐 같은 물건 — 243차 포장과 같다).
   */
  bagProduce(itemId: string, bagBaseId: string, bags: number): { ok: boolean; name?: string; qty?: number; usedG?: number; reason?: string } {
    const it = this.find(itemId);
    const opt = it ? bagsOfLoose(it.id).find((b) => b.bag.itemId === bagBaseId) : undefined;
    if (!it || !opt) return { ok: false, reason: '봉지에 담을 수 있는 낱알이 아니다.' };
    refreshCondition(it);
    if (it.condition === 'spoiled') return { ok: false, reason: '상한 것은 담지 않는다.' };
    const bagItem = this.find(FARM_BAG_CONTAINER);
    if (!bagItem || bagItem.qty < 1) return { ok: false, reason: '곡물 봉투가 없다 — 생활용품점 · 방앗간에서 판다.' };
    const per = Math.max(1, Math.round(opt.bag.grams / (it.unitG ?? 1)));
    const n = Math.floor(Math.min(bags, it.qty / per, bagItem.qty));
    if (n < 1) return { ok: false, reason: `${opt.bag.grams}g이 있어야 한 봉지다.` };
    const tpl = cropItemTemplate(opt.bagItemId);
    if (!tpl) return { ok: false, reason: '봉지에 담을 수 있는 낱알이 아니다.' };
    const used = n * per;
    const freesSlot = it.qty === used && it.category === tpl.category;
    if (!this.hasStackFor(tpl) && !freesSlot && this.freeSlotCount(tpl.category) < 1) return { ok: false, reason: '가방에 자리가 없다.' };
    const carry = it.condition ? { condition: it.condition, conditionSinceMs: it.conditionSinceMs } : {};
    const take = (x: InvItem, q: number): void => { x.qty -= q; if (x.qty <= 0) this.deleteInstance(x.id); };
    take(it, used);
    take(bagItem, n);
    this.addItem({ ...tpl, ...carry }, n, { silent: true });
    return { ok: true, name: tpl.name, qty: n, usedG: used * (it.unitG ?? 1) };
  }

  /**
   * 정적 효과 필드 백필 (188차). 시드(`createSeedItems`)는 효과 테이블(`ITEM_VITALS`·조리 필드)을
   * 거치지 않아, **새 게임**의 시드 소모품(HP 회복 드링크·통조림 등)은 세이브→로드 전까지 효과가 없었다.
   * 세이브 로드 경로(deserialize)와 같은 테이블을 새 게임 직후에도 한 번 통과시킨다(빈 필드만 채움).
   */
  applyStaticBackfill(): void {
    this._items = this._items.map((i) => applyCookItemFields(applyItemVitals(i)));
  }

  /** 155차 — 새 아이템 표식 해제(칸을 살펴보면 사라진다) */
  markSeen(itemId: string): void { this.newIds.delete(itemId); }

  /** 403(2)차 — 이 물건이 들어가 쌓일 칸이 이미 있는가(`find`의 카탈로그 폴백 — 개체 · 산지 도장 칸 — 은 보지 않는다) */
  private hasStackFor(t: { id: string }): boolean {
    const sid = stackIdOf(t);
    return this._items.some((i) => i.id === sid);
  }
  hasNewIn(cat: InvCategory): boolean {
    for (const it of this._items) if (it.category === cat && this.newIds.has(it.id)) return true;
    return false;
  }

  /**
   * 수량 차감 (판매/사용) — 0 이하가 되면 인스턴스 제거. 성공 여부 반환.
   * 280차 — 남은 수가 채비에 꿰인 수보다 적어지면 그만큼 칸을 비운다(`trimOverCommitted` — 미끼 1마리로 바늘 셋이 차 있던 일).
   * @param trimFirst 먼저 비울 칸(먹힌 바늘) — 없으면 뒤쪽 칸부터
   */
  removeQty(itemId: string, qty: number, trimFirst = -1): boolean {
    const exact = this._items.find((i) => i.id === itemId);
    // 403(2)차 — 도장 없는 id로 빼는데 도장 없는 칸이 모자라면 산지 도장 칸까지 이어 뺀다(도장 없는 것 먼저 — 특산은 남긴다)
    if (!isInstanceId(itemId) && !originSealOf(itemId) && (exact?.qty ?? 0) < qty) {
      const sealed = this.sealedVariantsOf(itemId);
      if (sealed.length) {
        const pool = exact ? [exact, ...sealed] : sealed;
        if (pool.reduce((a, i) => a + i.qty, 0) < qty) return false;
        let left = qty;
        for (const it of pool) {
          const q = Math.min(left, it.qty);
          if (q > 0 && this.removeQty(it.id, q)) left -= q;
          if (left <= 0) break;
        }
        return left <= 0;
      }
    }
    if (!exact && !isInstanceId(itemId)) {
      // 282차 — 카탈로그 id로 개체 아이템(장비 · 루어)을 n개 뺀다 — 착용하지 않은 것부터(퀘스트 넘기기 · 재료 소모)
      const pool = this.instancesOf(itemId);
      if (pool.length === 0 || pool.length < qty) return false;
      for (const it of pool.slice(0, qty)) { LedgerStore.used(it.name, 1); this.deleteInstance(it.id); }
      return true;
    }
    const item = exact;
    if (!item || item.qty < qty) return false;
    item.qty -= qty;
    LedgerStore.used(item.name, qty);   // 211차 — 하루 기록(팔고 · 먹고 · 쓰고 · 잃은 것)
    if (item.qty <= 0) this.deleteInstance(itemId);
    else this.trimOverCommitted(itemId, trimFirst);
    return true;
  }

  /**
   * 설치물 회수 — 설치 시 소모했던 설치형 아이템 1개를 되돌린다 (HOMETOWN_HOME_SPEC).
   * 인스턴스가 남아 있으면 수량 +1, 소멸했으면 템플릿으로 재생성.
   */
  private static readonly PLACEABLE_TPL: Record<string, InvItemTemplate> = {
    inv_place_farm:    { id: 'inv_place_farm',    name: '텃밭 개간 키트',     icon: '', iconTexture: 'art_farm_kit', category: 'etc', subCategory: '설치형', basePrice: 8000,   equippable: false, placeKey: 'farm_plot' },
    inv_place_fence:   { id: 'inv_place_fence',   name: '울타리',            icon: '', iconTexture: 'art_fence', category: 'etc', subCategory: '설치형', basePrice: 1500,   equippable: false, placeKey: 'fence' },
    inv_place_aq_live: { id: 'inv_place_aq_live', name: '활어 수조 (업소용)', icon: '', iconTexture: 'art_aquarium_live', category: 'etc', subCategory: '설치형', basePrice: 200000, equippable: false, placeKey: 'aquarium_live' },
    inv_place_aq_disp: { id: 'inv_place_aq_disp', name: '관상용 수족관',      icon: '', iconTexture: 'art_aquarium_display', category: 'etc', subCategory: '설치형', basePrice: 60000,  equippable: false, placeKey: 'aquarium_display' },
    inv_place_workbench: { id: 'inv_place_workbench', name: '작업대', icon: '', iconTexture: 'art_workbench', category: 'etc', subCategory: '설치형', basePrice: 180000, equippable: false, placeKey: 'workbench' },
  };

  /**
   * 234차 — 방금 꺼내 쓴 물건을 **그 모양 그대로** 돌려준다(멀티에서 설치가 거절됐을 때).
   * 같은 id 칸이 남아 있으면 수량만 늘고, 없으면 신선도 시계 · 표지를 그대로 단 채 빈 칸에 들어간다.
   */
  giveBack(item: InvItem, qty = 1): boolean {
    const { slot: _slot, qty: _qty, equipped: _eq, equippedHand: _hand, equippedWaist: _waist, ...tpl } = item;
    return this.addItem(tpl as InvItemTemplate, qty, { silent: true });
  }

  /** 296차 — 설치물을 되살릴 자리가 있는가(`recoverPlaceable`과 같은 판단 · 가방은 건드리지 않는다) */
  canRecoverPlaceable(itemId: string): boolean {
    if (this.find(itemId)) return true;
    const tpl = InventoryStoreManager.PLACEABLE_TPL[itemId] ?? COOK_CORNER.find((c) => c.id === itemId);
    if (!tpl) return false;
    return Object.keys(this.slotShortfall([{ tpl: tpl as InvItemTemplate, qty: 1 }])).length === 0;
  }

  recoverPlaceable(itemId: string): boolean {
    const existing = this.find(itemId);
    if (existing) { existing.qty += 1; return true; }
    // 154차 — 화구·용기(COOK_CORNER)는 설치 시 통째로 빠지므로 카탈로그에서 되살린다(안 그러면 회수 시 증발 — 실측)
    const tpl = InventoryStoreManager.PLACEABLE_TPL[itemId] ?? COOK_CORNER.find((c) => c.id === itemId);
    if (!tpl) return false;
    return this.addItem(tpl as InvItemTemplate, 1);
  }

  // ── 착용 ────────────────────────────────────────────
  /**
   * 착용 아이템은 **인벤토리 그리드에서 빠진다** (slot = SLOT_EQUIPPED).
   * 해제할 때 원래 카테고리 그리드에 빈 소켓이 없으면 실패 —
   * UI가 "아이템 창 공간이 부족합니다."를 안내한다 (사용자 지시 2026-08-05).
   */
  private static readonly NO_ROOM = '아이템 창 공간이 부족합니다.';

  /** 착용 중이던 아이템을 그리드로 되돌린다 (빈 소켓 없으면 false — 상태 불변) */
  private returnToGrid(item: InvItem): boolean {
    if (item.slot >= 0) return true;              // 이미 그리드에 있음
    const free = this.findFreeSlot(item.category);
    if (free < 0) return false;
    item.slot = free;
    return true;
  }

  /** 280차 — 그 분류에서 아무도 쓰지 않는 첫 칸 번호(용량 밖이면 '잠긴 칸' — 패널이 그려 꺼낼 수 있게 한다) */
  private lockedSlotFor(cat: InvCategory): number {
    const used = new Set(this._items.filter((i) => i.category === cat && i.slot >= 0).map((i) => i.slot));
    let s = 0;
    while (used.has(s)) s++;
    return s;
  }

  /** 착용 (일반 장비) — 같은 부위 기존 착용은 그리드로 반환 후 교체 */
  equipItem(itemId: string): EquipResult {
    const item = this.find(itemId);
    if (!item || !item.equippable) return { ok: false, reason: '착용할 수 없는 아이템입니다.' };
    if (item.tool) return { ok: false, reason: '손 도구는 왼손/오른손을 지정해 착용합니다.' };
    if (item.equipped) return { ok: true };
    const prev = this._items.find((i) => i.equipped && !i.tool && i.subCategory === item.subCategory);
    // 148차 — 더 작은 가방으로 갈아타면 확장 칸이 잠긴다. 벗기와 같은 가드를 건다.
    if (prev?.bagSlots) {
      const shrink = this.bagShrinkBlocked(prev, item.bagSlots ?? 0);
      if (shrink) return { ok: false, reason: shrink };
    }
    // 새로 착용할 아이템이 소켓을 비우므로, 교체 대상은 그 자리로 들어갈 수 있다
    item.slot = SLOT_EQUIPPED;
    item.equipped = true;
    if (prev && prev !== item) {
      prev.equipped = false;
      if (!this.returnToGrid(prev)) {   // 이론상 발생하지 않음(방금 1칸 비움) — 안전 롤백
        prev.equipped = true;
        item.equipped = false;
        this.returnToGrid(item);
        return { ok: false, reason: InventoryStoreManager.NO_ROOM };
      }
    }
    // 135차 — 가방 착용은 Ch1 M1-08 목표(`equip:bag`). UI 경로가 둘(인벤 우클릭·장비창 드랍)이라
    // 스토어 한 곳에서 흘린다.
    if (item.bagSlots) StoryStore.event({ kind: 'custom', key: 'equip:bag' });
    return { ok: true };
  }

  /** 해제 — 그리드에 빈 소켓이 필요하다 */
  unequipItem(itemId: string): EquipResult {
    const item = this.find(itemId);
    if (!item || !item.equipped) return { ok: false, reason: '착용 중인 아이템이 아닙니다.' };
    const bagBlock = this.bagShrinkBlocked(item);   // 135차 — 확장 칸 아이템 유실 금지
    if (bagBlock) return { ok: false, reason: bagBlock };
    if (!this.returnToGrid(item)) return { ok: false, reason: InventoryStoreManager.NO_ROOM };
    item.equipped = false;
    item.equippedHand = undefined;
    item.equippedWaist = undefined;
    return { ok: true };
  }

  /** 착용/해제 토글 (레거시 호환 — 결과 객체 반환) */
  toggleEquip(itemId: string): EquipResult {
    const item = this.find(itemId);
    if (!item) return { ok: false, reason: '아이템을 찾을 수 없습니다.' };
    return item.equipped ? this.unequipItem(itemId) : this.equipItem(itemId);
  }

  /**
   * 손 도구를 지정한 손에 착용.
   * 해당 손에 기존 도구가 있으면 그리드로 반환 후 교체 (칸 부족 시 실패).
   */
  equipHand(itemId: string, hand: EquipHand): EquipResult {
    const item = this.find(itemId);
    if (!item || !item.tool) return { ok: false, reason: '손에 들 수 있는 도구가 아닙니다.' };
    if (item.equipped && item.equippedHand === hand) return { ok: true };
    const prev = this._items.find((i) => i.equipped && i.equippedHand === hand);
    const wasEquipped = !!item.equipped;
    const prevSlot = item.slot;
    // 착용할 도구가 그리드에서 빠지며 1칸이 비므로 교체 대상이 그 자리로 들어간다.
    // 단 이미 반대 손에 착용 중이던 도구를 옮기는 경우엔 비는 칸이 없다 → 칸 부족 가능.
    item.slot = SLOT_EQUIPPED;
    if (prev && prev !== item) {
      prev.equipped = false;
      prev.equippedHand = undefined;
      if (!this.returnToGrid(prev)) {
        prev.equipped = true;
        prev.equippedHand = hand;
        item.slot = prevSlot;
        return { ok: false, reason: InventoryStoreManager.NO_ROOM };
      }
    }
    item.equipped = true;
    item.equippedHand = hand;
    if (wasEquipped && prev === item) item.slot = SLOT_EQUIPPED;
    return { ok: true };
  }

  /** 부위(subCategory)별 현재 착용 아이템 (손 도구 제외 일반 장비) */
  getEquipped(subCategory: string): InvItem | undefined {
    return this._items.find((i) => i.equipped && i.subCategory === subCategory);
  }

  /**
   * 373 C — 뜰채 · 갸프를 허리 칸(좌 · 우)에 찬다. 손 도구처럼 그리드에서 빠지고, 같은 칸에 있던 것은 그리드로 돌아간다.
   * 허리에 찬 것은 1인칭에서 곧바로 꺼낸다(가방에만 있으면 꺼내는 데 `LANDING_DRAW_SEC`).
   */
  equipWaist(itemId: string, side: EquipHand): EquipResult {
    const item = this.find(itemId);
    if (!item || (item.tool !== 'net' && item.tool !== 'gaff')) return { ok: false, reason: '허리에는 뜰채나 갸프만 찰 수 있습니다.' };
    if (item.equipped && item.equippedWaist === side) return { ok: true };
    const prev = this._items.find((i) => i.equipped && i.equippedWaist === side);
    const prevSlot = item.slot;
    item.slot = SLOT_EQUIPPED;
    if (prev && prev !== item) {
      prev.equipped = false;
      prev.equippedWaist = undefined;
      if (!this.returnToGrid(prev)) {
        prev.equipped = true;
        prev.equippedWaist = side;
        item.slot = prevSlot;
        return { ok: false, reason: InventoryStoreManager.NO_ROOM };
      }
    }
    item.equipped = true;
    item.equippedHand = undefined;
    item.equippedWaist = side;
    return { ok: true };
  }

  /** 373 C 허리 칸에 찬 것 */
  getWaistEquipped(side: EquipHand): InvItem | undefined {
    return this._items.find((i) => i.equipped && i.equippedWaist === side);
  }

  /**
   * 373 C 1인칭 랜딩 도구 — 쓸 수 있는 뜰채(또는 갸프) 하나와 꺼내는 데 드는 시간(초).
   * 허리 · 손에 있으면 0, 가방에만 있으면 `LANDING_DRAW_SEC`. 쓸 수 없는 고장(자루 마디)은 건너뛴다. 없으면 null.
   * 여럿이면 허리 · 손 것이 먼저, 그다음 긴 자루.
   */
  landingTool(kind: 'net' | 'gaff'): { item: InvItem; drawSec: number } | null {
    const all = this._items.filter((i) => i.tool === kind && i.qty > 0 && gearUsable(i.fault));
    if (!all.length) return null;
    const reach = (i: InvItem): number => kind === 'net' ? (landingNetSpecOf(i.id)?.poleM ?? i.netReachM ?? 5) : (gaffSpecOf(i.id)?.poleM ?? 1.5);
    all.sort((a, b) => (Number(!!b.equipped) - Number(!!a.equipped)) || reach(b) - reach(a));
    const it = all[0];
    return { item: it, drawSec: it.equipped ? 0 : LANDING_DRAW_SEC };
  }

  /** 지정한 손에 착용된 도구 */
  getHandEquipped(hand: EquipHand): InvItem | undefined {
    return this._items.find((i) => i.equipped && i.equippedHand === hand);
  }

  /** 현재 손에 착용된 낚싯대 (없으면 undefined) — 캐스팅 가능 조건 */
  getEquippedRod(): InvItem | undefined {
    return this._items.find((i) => i.equipped && i.tool === 'rod');
  }

  // ── 제거 ────────────────────────────────────────────
  /**
   * 아이템 제거.
   * all=false → 1개 버리기 (수량 감소, 0이 되면 삭제)
   * all=true  → 완전제거 (인스턴스 삭제)
   */
  removeItem(itemId: string, all: boolean): void {
    const item = this.find(itemId);
    if (!item) return;
    LedgerStore.used(item.name, !all && item.qty > 1 ? 1 : item.qty);   // 211차
    if (!all && item.qty > 1) {
      item.qty -= 1;
      this.trimOverCommitted(itemId);   // 280차 — 1개 버리기도 채비 몫을 다시 센다
      return;
    }
    this.deleteInstance(itemId);
  }

  private deleteInstance(rawId: string): void {
    // 282차 — 카탈로그 id로 불려도 그 개체 하나(`find` 폴백)를 지운다 — 참조 정리는 실제 id로
    const itemId = this._items.some((i) => i.id === rawId) ? rawId : (this.find(rawId)?.id ?? rawId);
    this.newIds.delete(itemId);
    const idx = this._items.findIndex((i) => i.id === itemId);
    if (idx < 0) return;
    this._items.splice(idx, 1);
    // 퀵슬롯/리그 참조 정리
    for (let i = 0; i < this._quickslots.length; i++) {
      if (this._quickslots[i] === itemId) this._quickslots[i] = null;
    }
    (Object.keys(this._rig) as RigStepKey[]).forEach((k) => {
      if (this._rig[k] === itemId) this._rig[k] = null;
    });
    if (this._lure === itemId) this._lure = null;
    if (this._jigHead === itemId) this._jigHead = null;
    if (this._lureLine === itemId) this._lureLine = null;
    if (this._lureLeader === itemId) this._lureLeader = null;
    this.syncTreeWithItems();   // 192차 — 트리의 그 칸을 비우고 평면 뷰를 다시 만든다
  }

  // ── 퀵슬롯 ──────────────────────────────────────────
  /** 퀵슬롯 배정 (같은 아이템이 다른 슬롯에 있으면 해제 후 이동) */
  assignQuickslot(slotIndex: number, rawId: string): void {
    if (slotIndex < 0 || slotIndex >= 8) return;
    const itemId = this.find(rawId)?.id ?? rawId;   // 282차 — 카탈로그 id로 와도 개체 하나를 가리킨다
    for (let i = 0; i < this._quickslots.length; i++) {
      if (this._quickslots[i] === itemId) this._quickslots[i] = null;
    }
    this._quickslots[slotIndex] = itemId;
  }

  clearQuickslot(slotIndex: number): void {
    if (slotIndex < 0 || slotIndex >= 8) return;
    this._quickslots[slotIndex] = null;
  }

  // ── 채비 모딩 트리 (192차) ──────────────────────────
  get rigTree(): RigTreeState { return this._tree; }

  /** 트리가 보는 아이템 뷰 (없는 아이템이면 null) */
  readonly rigView = (id: string): RigItemView | null => {
    const it = this.find(id);
    return it ? rigViewOf(it) : null;
  };

  /** 트리 요약(투영값) — 한 번 계산해 두고 트리·아이템이 바뀌면 다시 계산한다 */
  rigSummary(): RigSummary {
    if (!this._summary) {
      // 193차 — 「한 바늘에 두 미끼」는 스킬이 있을 때만 효과가 있다(스킬을 되돌리면 켜 둔 단추는 무시)
      const tree = this.doubleBaitAllowed() ? this._tree
        : { nodes: this._tree.nodes.map((n) => (n.double ? { ...n, double: false } : n)) };
      this._summary = treeSummarize(tree, this.rigView);
    }
    return this._summary;
  }

  /** 193차 — 「한 바늘에 두 미끼」 스킬 보유 여부. GameState가 주입한다(순환 import 회피) */
  doubleBaitAllowed: () => boolean = () => false;

  /** 193차 — 채비가 주는 입질 배율 (미끼 수 +2%씩 · 이웃한 같은 미끼 +1% · 두 미끼 바늘마다 +2%) × 229차 미끼 상태 배율 */
  rigBiteMult(): number { return (1 + this.rigSummary().biteBonus) * this.baitStateMult(); }

  /**
   * 229차 — 끼운 미끼의 상태가 주는 배율. 부패한 미끼가 하나라도 있으면 ×0.8(사용자 지정 −20%) ·
   * 미끼용 백크릴(블록을 뜯은 것)은 ×1.02. 미끼가 없으면(루어) 1.
   */
  baitStateMult(): number {
    let m = 1;
    const baits = this.rigBaitItems();
    for (const it of baits) refreshCondition(it);
    if (baits.some((it) => it.condition === 'spoiled')) m *= 0.8;
    if (baits.some((it) => it.id === 'inv_krill_bag')) m *= 1.02;
    return m;
  }

  /** 이 미끼 칸이 미끼를 몇 개 쓰는가 (두 미끼면 2) */
  private baitUse(n: { slot: string; itemId?: string; double?: boolean }): number {
    return n.slot === 'bait' && n.itemId ? (n.double && this.doubleBaitAllowed() ? 2 : 1) : 0;
  }

  /**
   * 193차 — 이 미끼를 몇 개 더 끼울 수 있나. 미끼 칸은 가방의 같은 미끼 묶음을 **나눠 쓴다**
   * (청갯지렁이 20마리 = 바늘 3개에 한 마리씩 끼워도 17마리 남는 게 아니라, 끼운 셋도 그 20마리 중 하나다).
   * @param exceptIdx 지금 바꾸려는 칸(자기 몫은 빼고 센다)
   */
  baitStockLeft(itemId: string, exceptIdx = -1): number {
    return this.partStockLeft(itemId, exceptIdx);
  }

  /** 280차 — 이 칸이 그 아이템을 몇 개 쓰는가(줄 칸은 스풀 길이를 쓰므로 0 · 미끼는 두 미끼면 2 · 그 밖의 부품은 1) */
  private nodeUse(n: { slot: string; itemId?: string; double?: boolean }): number {
    if (!n.itemId || n.slot === 'main_line' || n.slot === 'leader') return 0;
    return n.slot === 'bait' ? this.baitUse(n) : 1;
  }

  /**
   * 280차 — 이 부품을 몇 개 더 칸에 넣을 수 있나. 미끼만이 아니라 봉돌 · 도래 · 바늘도 칸끼리 나눠 쓴다
   * (고리봉돌 1개가 미끄럼 봉돌 칸과 목줄 봉돌 칸에 동시에 들어가 무게가 두 번 셈해졌다).
   */
  partStockLeft(itemId: string, exceptIdx = -1): number {
    const it = this.find(itemId);
    if (!it) return 0;
    let used = 0;
    this._tree.nodes.forEach((n, i) => { if (i !== exceptIdx && n.itemId === itemId) used += this.nodeUse(n); });
    return it.qty - used;
  }

  /**
   * 280차 — 가방 수보다 많이 꿰인 칸을 비운다(먼저 `firstIdx`, 그다음 뒤쪽 칸부터). 칸을 비우면 그 뒤에 달린 것도 풀리므로
   * 인덱스를 매번 다시 찾는다. 버리기 · 거래 · 통발 미끼 · 밑밥 통 · 거치대로 수가 줄어든 뒤에 부른다.
   */
  private trimOverCommitted(itemId: string, firstIdx = -1): void {
    if (!this.find(itemId) || this.partStockLeft(itemId) >= 0) return;
    for (let guard = 0; guard < 64 && this.partStockLeft(itemId) < 0; guard++) {
      let i = firstIdx >= 0 && this._tree.nodes[firstIdx]?.itemId === itemId && this.nodeUse(this._tree.nodes[firstIdx]) > 0 ? firstIdx : -1;
      firstIdx = -1;
      for (let k = this._tree.nodes.length - 1; i < 0 && k >= 0; k--) {
        const n = this._tree.nodes[k];
        if (n.itemId === itemId && this.nodeUse(n) > 0) i = k;
      }
      if (i < 0) break;
      this._tree = setRigValue(this._tree, i, { itemId: null }, null);
    }
    this.projectTree();
  }

  /** 193차 — 미끼 칸의 「한 바늘에 두 미끼」 켜고 끄기 (고정 중에도 된다 — 미끼는 소모품이다) */
  setBaitDouble(idx: number, on: boolean): boolean {
    const n = this._tree.nodes[idx];
    if (!n || n.slot !== 'bait' || !n.itemId) return false;
    if (on && (!this.doubleBaitAllowed() || this.baitStockLeft(n.itemId, idx) < 2)) return false;
    this._tree = { nodes: this._tree.nodes.map((x, i) => (i === idx ? { ...x, double: on } : x)) };
    this.projectTree();
    return true;
  }

  /** 193차 — 지금 미끼를 문 바늘(미끼 칸 인덱스). 입질이 시작될 때 고르고, 소모가 끝나면 비운다 */
  private bittenBaitIdx: number | null = null;

  /**
   * 306차 — 이번 캐스팅에서 미끼를 따먹힌 바늘(미끼 칸 인덱스). 물속 바늘은 **빈 바늘**이다 — 가방에 같은 미끼가 남아 있어도
   * 감아 들여 다시 꿰기 전에는 미끼가 없다(옛 규칙은 하나를 빼고 칸을 그대로 둬 물속에서 저절로 다시 꿰였다).
   * 캐스팅마다(`beginCast`) 비운다 — 감아 들여 다시 던지면 같은 미끼를 새로 꿴 셈이다.
   */
  private strippedHooks = new Set<number>();

  /** 306차 — 새 캐스팅: 물속 바늘에 미끼가 다시 꿰여 있다(따먹힌 바늘 기록을 비운다) */
  beginCast(): void {
    this.strippedHooks.clear();
    this.bittenBaitIdx = null;
  }

  /**
   * 306차 — 챔질 없이 어신이 끝났다: 문 바늘의 미끼를 따먹혔다. 가방에서 하나를 빼고, 그 바늘은 이번 캐스팅 동안 빈 바늘이다.
   * @returns 잃은 미끼 이름(없으면 null)
   */
  stripBittenBait(): string | null {
    if (isGod()) { this.bittenBaitIdx = null; return null; }   // dev 무적: 미끼 무한
    const idx = this.bittenBaitIdx ?? this._tree.nodes.findIndex((n, i) => n.slot === 'bait' && !!n.itemId && !this.strippedHooks.has(i));
    this.bittenBaitIdx = null;
    if (idx < 0) return null;
    this.strippedHooks.add(idx);
    return this.consumeBaitAt(idx);
  }

  /** 306차 — 물속에서 미끼가 남은 바늘 수(미끼를 꿴 칸 − 이번 캐스팅에 따먹힌 칸) */
  liveBaitHooks(): number {
    let n = 0;
    this._tree.nodes.forEach((x, i) => { if (x.slot === 'bait' && x.itemId && !this.strippedHooks.has(i)) n++; });
    return n;
  }

  /**
   * 306차 — 물속 바늘이 반짝이 바늘뿐인가(처음부터 반짝이 단독이거나, 미끼를 다 따먹히고 반짝이 바늘만 남았다) — 전갱이만 문다.
   */
  flasherOnlyInWater(): boolean {
    const s = this.rigSummary();
    return s.flasherOnly || (s.flasher && s.usesBait && this.liveBaitHooks() === 0);
  }

  /** 306차 — 미끼 채비인데 물속에 미끼 · 반짝이 바늘이 하나도 없다(빈 바늘) — 고기가 물지 않는다 */
  bareHookInWater(): boolean {
    const s = this.rigSummary();
    return s.usesBait && !s.flasher && this.liveBaitHooks() === 0;
  }

  /** 193차 — 입질 시작: 미끼를 단 바늘 하나를 고른다. 돌려주는 것은 그 미끼 아이템(없으면 null — 반짝이 바늘) */
  pickBittenBait(): InvItem | null {
    // 306차 — 이번 캐스팅에 따먹힌 바늘은 빈 바늘이라 고르지 않는다
    const idxs = this._tree.nodes.map((n, i) => (n.slot === 'bait' && n.itemId && !this.strippedHooks.has(i) ? i : -1)).filter((i) => i >= 0);
    if (idxs.length === 0) { this.bittenBaitIdx = null; return null; }
    this.bittenBaitIdx = idxs[Math.floor(Math.random() * idxs.length)];
    return this.find(this._tree.nodes[this.bittenBaitIdx].itemId!) ?? null;
  }

  /** 지금 문 바늘의 미끼(입질 중이 아니면 null) */
  get bittenBait(): InvItem | null {
    const n = this.bittenBaitIdx !== null ? this._tree.nodes[this.bittenBaitIdx] : undefined;
    return n?.itemId ? this.find(n.itemId) ?? null : null;
  }

  /** 끼운 미끼 아이템 목록(칸 순서 · 같은 미끼 반복 포함) */
  rigBaitItems(): InvItem[] {
    return this._tree.nodes.filter((n) => n.slot === 'bait' && n.itemId)
      .map((n) => this.find(n.itemId!)).filter((x): x is InvItem => !!x);
  }

  /**
   * 193차 — 미끼 칸 하나의 미끼를 먹힌다(두 미끼면 2개). 가방에 남은 수가 끼운 수보다 적어지면
   * 그 칸부터 비운다 — 남은 미끼가 있으면 같은 미끼가 그대로 다시 꿰어져 있는 셈이다.
   * @returns 잃은 미끼 이름(없으면 null)
   */
  private consumeBaitAt(idx: number): string | null {
    const n = this._tree.nodes[idx];
    if (!n || n.slot !== 'bait' || !n.itemId) return null;
    const it = this.find(n.itemId);
    if (!it) return null;
    const name = it.name;
    const use = Math.min(it.qty, Math.max(1, this.baitUse(n)));
    // 다 떨어지면 deleteInstance → 트리 동기화(칸 비움). 남은 수로 다 못 끼우면 먹힌 바늘부터, 그다음 뒤쪽 바늘부터 비운다(280차 — removeQty가 맡는다)
    this.removeQty(n.itemId, use, idx);
    return name;
  }

  /**
   * 195차 무리 걸림 — 문 바늘(미끼 칸 순번)과, 같은 입질에 함께 물릴 수 있는 **다른** 바늘 목록.
   * 미끼를 단 바늘 + (전갱이면) 미끼 없는 반짝이 바늘. 루어처럼 미끼 칸이 없는 채비는 빈 목록이다.
   * 입질 직후(`pickBittenBait` 뒤 · 챔질 소모 전)에 부른다.
   */
  schoolHookPlan(speciesId: string): { bitten: number | null; extras: number[] } {
    let nth = -1;
    let bitten: number | null = null;
    const extras: number[] = [];
    this._tree.nodes.forEach((n, i) => {
      if (n.slot !== 'bait') return;
      nth++;
      if (i === this.bittenBaitIdx) { bitten = nth; return; }
      const prev = this._tree.nodes[i - 1];
      const flasher = prev?.slot === 'fixed' && !!prev.flasher;
      if (n.itemId || (flasher && speciesId === FLASHER_TARGET_SPECIES)) extras.push(nth);
    });
    // 문 바늘이 미끼 없는 반짝이 바늘이었다면(문 칸 없음) 그 한 자리를 뺀다
    if (bitten === null && extras.length > 0) bitten = extras.shift()!;
    return { bitten, extras };
  }

  /** 195차 — n번째 미끼 칸에 미끼가 꿰어져 있는가(반짝이 빈 바늘은 false) */
  baitNodeFilled(nth: number): boolean {
    let seen = 0;
    return this._tree.nodes.some((n) => n.slot === 'bait' && seen++ === nth && !!n.itemId);
  }

  /** 193차 — 카드 채비 n번째 미끼 칸 소모(1인칭 다관점 히트) */
  consumeBaitNode(nth: number): void {
    if (isGod()) return;
    let seen = 0;
    const i = this._tree.nodes.findIndex((n) => n.slot === 'bait' && seen++ === nth);
    if (i >= 0) this.consumeBaitAt(i);
  }

  /** 대상어종 가중(세트 + 비권장 미끼 페널티) — 1인칭 스폰 컨텍스트가 합친다 */
  rigSpeciesBias(): Record<string, number> { return this.rigSummary().speciesBias; }

  /**
   * 칸에 값을 넣는다 — 앞 칸을 바꾸면 그 뒤에 달렸던 것이 전부 풀린다(core `setRigValue`).
   * @returns 바뀌었는가 (고정 중·fixed 칸·같은 값이면 false)
   */
  setRigNode(idx: number, value: RigValue): boolean {
    // 282차 — 카탈로그 id로 와도 개체 하나(단단한 루어 · 착용 중 아닌 것)를 가리킨다
    if ('itemId' in value && value.itemId) {
      const real = this.find(value.itemId);
      if (real && real.id !== value.itemId) value = { ...value, itemId: real.id };
    }
    const target = this._tree.nodes[idx];
    // 155차 — 고정된 채비는 [고정 해제]로 풀어야 편집된다.
    //   193차 — **미끼 칸만은 예외**: 낚시 뒤 미끼만 다시 끼우면 되도록(사용자 지시)
    if (this.rigLocked && target?.slot !== 'bait') return false;
    if (target && 'itemId' in value && value.itemId && target.slot !== 'main_line' && target.slot !== 'leader') {
      // 가방에 남은 수만큼만 끼운다 — 두 미끼를 켠 칸이면 2개가 필요하다
      //  280차 — 미끼만이 아니라 봉돌 · 도래 · 바늘도(1개로 두 칸을 채우지 않는다)
      const need = target.slot === 'bait' && target.double && this.doubleBaitAllowed() ? 2 : 1;
      if (this.partStockLeft(value.itemId, idx) < need) return false;
    }
    const item = 'itemId' in value && value.itemId ? this.rigView(value.itemId) : null;
    // 279차 — 칸이 받지 않는 물건은 넣지 않는다(채비 창 후보 `nodeAccepts`와 같은 판정).
    //   곽 · 갑(곽크릴 · 청갯지렁이 1갑)은 채비 부품이 아니라 미끼 칸에 꿰이지 않는다 — 「열기」 · 「포장 뜯기」로 낱개를 꺼낸다
    if ('itemId' in value && value.itemId) {
      const accepts = target ? RIG_SLOTS[target.slot]?.accepts : undefined;
      if (!item?.partKind || !accepts?.includes(item.partKind)) return false;
    }
    const next = setRigValue(this._tree, idx, value, item);
    if (next === this._tree) return false;
    this._tree = next;
    this.strippedHooks.clear();   // 306차 — 채비를 손봤다 = 바늘을 다시 꿴 셈(칸 인덱스도 바뀔 수 있다)
    if (target?.slot === 'bait' && 'itemId' in value && !value.itemId && this._tree.nodes[idx]?.double) {
      this._tree = { nodes: this._tree.nodes.map((x, i) => (i === idx ? { ...x, double: false } : x)) };
    }
    this.projectTree();
    return true;
  }

  /** 사라진 아이템(소모·판매·손실)을 가리키는 칸을 비우고 투영을 다시 만든다 */
  private syncTreeWithItems(): void {
    // 279차 — 곽 · 갑이 칸에 남은 세이브(채비 창이 묶음째 꿰게 두던 때)도 그 칸을 비운다 — 묶음은 가방에 그대로 있다
    const next = dropMissingItems(this._tree, (id) => { const it = this.find(id); return !!it && !isPackItem(it); });
    if (next !== this._tree) this._tree = next;
    // 280차 — 남은 수보다 많이 꿰인 칸(옛 세이브 · 거치대에서 돌아온 한 벌)도 비운다
    for (const id of new Set(this._tree.nodes.map((n) => n.itemId).filter((x): x is string => !!x))) this.trimOverCommitted(id);
    this.projectTree();
  }

  /** 특정 칸 종류의 아이템을 모두 비운다(손실) — 자손도 함께 풀린다 */
  private clearTreeSlots(slots: RigSlotKind[]): void {
    const set = new Set(slots);
    for (;;) {
      const i = this._tree.nodes.findIndex((n) => set.has(n.slot) && !!n.itemId);
      if (i < 0) break;
      this._tree = setRigValue(this._tree, i, { itemId: null }, null);
    }
    this.projectTree();
  }

  /**
   * 트리 → 평면 소켓·모드·편대·루어 필드 투영.
   * 1인칭 물리(`rig`)·캐스팅 게이트·입질 미끼 키·손실 규칙은 전부 이 평면 뷰를 읽으므로 트리가 바뀔 때마다 다시 채운다.
   */
  private projectTree(): void {
    this._summary = null;
    const s = this.rigSummary();
    this._rig = {
      mainLine: s.mainLineId, floatStop: null, float: s.floatId, subFloat: s.subFloatId, swivel: s.swivelId,
      leader: s.leaderId, sinker: s.sinkerId, hook: s.hookIds[0] ?? null, bait: s.baitIds.find((b) => !!b) ?? null,
    };
    this.hasFloatStop = s.floatStop;
    const lureKit = s.kit === 'lure_hard' || s.kit === 'lure_soft';
    this.rigMode = lureKit ? 'lure' : 'bait';
    this._lure = lureKit ? s.lureId : null;
    this._jigHead = lureKit ? s.jigHeadId : null;
    this._lureLine = s.mainLineId;
    this._lureLeader = s.leaderId;
    this.spreader = s.kit === 'card_rig'
      ? { kind: 'CARD_RIG', cardType: (s.cardType ?? 'jeongaengi') as CardRigType, hookBaits: [...s.baitIds] }
      : s.kit === 't_bar' ? { kind: 'T_BAR', hookBaits: [] }
      : { kind: 'NONE', hookBaits: s.kit === 'bundle_sinker' ? [...s.baitIds] : [] };
    this.syncLineWear();
  }

  // ── 273차 — 원줄 · 목줄 내구도(묶인 줄 한 가닥의 마모) ──────────────────────────
  /** 칸의 스풀이 바뀌었으면(새로 묶음 · 비움) 그 줄의 마모를 0으로 — 투영 때마다 */
  private syncLineWear(): void {
    for (const role of ['main', 'leader'] as LineRole[]) {
      const id = this.lineItemIdOf(role);
      if (this._lineWear[role].itemId !== id) this._lineWear[role] = { itemId: id, wear: 0 };
    }
  }

  /** 지금 칸에 묶인 스풀 id(미끼 · 루어 모드 공통 — 트리 투영값) */
  lineItemIdOf(role: LineRole): string | null {
    return role === 'main' ? this._rig.mainLine : this._rig.leader;
  }

  /** 묶인 줄의 마모 0~1(줄이 없으면 0) */
  lineWearOf(role: LineRole): number {
    const id = this.lineItemIdOf(role);
    if (!id || this._lineWear[role].itemId !== id) return 0;
    return this._lineWear[role].wear;
  }

  /**
   * 마모를 쌓는다(1인칭 — 파이팅 피로 · 랜딩 충격 · 밑걸림 당김 · 캐스팅 · 바닥 끌림).
   * @returns 쌓인 뒤 마모(줄이 없으면 null). dev 무적은 쌓지 않는다
   */
  addLineWear(role: LineRole, delta: number): number | null {
    const id = this.lineItemIdOf(role);
    if (!id) return null;
    if (this._lineWear[role].itemId !== id) this._lineWear[role] = { itemId: id, wear: 0 };
    if (isGod() || !(delta > 0)) return this._lineWear[role].wear;
    // 324차 — 만든 곳 · 짜임마다 닳는 빠르기가 다르다(8합사 0.8 · 보급형 4합사 1.1)
    this._lineWear[role].wear = addLineWearCore(this._lineWear[role].wear, delta * lineWearMultOf(id));
    return this._lineWear[role].wear;
  }

  /** 묶인 줄 한 가닥의 요약(채비 창 · 알림) — 줄이 없으면 null */
  lineWearSummaryOf(role: LineRole): LineWearSummary | null {
    const id = this.lineItemIdOf(role);
    const item = id ? this.find(id) : undefined;
    if (!id || !item) return null;
    const nominal = lineStrengthKg(item);
    if (nominal === null || nominal <= 0) return null;
    const material = lineMaterialOf(item);
    const wear = this.lineWearOf(role);
    const stage = lineWearStage(wear);
    return { role, itemId: id, material, wear, stage, stageKo: LINE_WEAR_STAGE_KO[stage], nominalKg: nominal, effectiveKg: effectiveLineStrengthKg(nominal, wear, material) };
  }

  /** 묶인 줄 전부(원줄 · 목줄 순) */
  lineWearView(): LineWearSummary[] {
    return (['main', 'leader'] as LineRole[]).map((r) => this.lineWearSummaryOf(r)).filter((x): x is LineWearSummary => !!x);
  }

  /**
   * 줄 끝을 잘라 다시 맨다 — 스풀에서 `retieCutM`만큼 잘려 나가고(206차 `cutLine`) 마모 0.
   * 스풀에 그만큼 남아 있지 않으면 매지 못한다(다 쓴 스풀은 칸에서 빠진다 — 그러면 새 스풀을 달면 된다).
   */
  retieLine(role: LineRole): { ok: boolean; label?: string; reason?: string } {
    const id = this.lineItemIdOf(role);
    const item = id ? this.find(id) : undefined;
    if (!id || !item) return { ok: false, reason: '묶인 줄이 없습니다' };
    const meters = retieCutM(role);
    const left = this.lineLeftM(item);
    if (left !== null && left < meters) return { ok: false, reason: '스풀에 남은 줄이 모자랍니다' };
    const label = this.cutLine(id, meters) ?? '';
    // 다 써서 칸에서 빠졌으면 투영이 비운다(마모도 함께 0). 남았으면 같은 스풀에서 새로 묶은 줄이다
    this.syncTreeWithItems();
    if (this.lineItemIdOf(role) === id) this._lineWear[role] = { itemId: id, wear: 0 };
    return { ok: true, label };
  }

  /**
   * 현재 바늘 소켓 기준으로 미끼가 필요한지.
   * 루어 모드이거나 바늘 소켓에 루어(바늘 일체형 가짜미끼) 장착 시 false —
   * 소모성 미끼가 없으므로 입질/실패 시 미끼 소모·손실 로직이 건너뛰어진다.
   * 바늘이 비어 있으면 true(일반 바늘 전제).
   */
  /** 155차 — [채비 고정]. 필수 부품이 빠져 있으면 고정할 수 없다 */
  lockRig(): { ok: boolean; reason?: string } {
    const missing = this.getMissingRigParts();
    if (missing.length > 0) return { ok: false, reason: `${missing.join(', ')} 장착이 필요합니다` };
    this.rigLocked = true;
    return { ok: true };
  }
  /** 155차 — [고정 해제] */
  unlockRig(): void { this.rigLocked = false; }
  hookNeedsBait(): boolean {
    // 192차 — 세트가 정한다(루어 세트는 미끼를 끼우지 않는다)
    return this.rigSummary().usesBait;
  }

  /**
   * 현재 채비의 라인 인장강도(kg) — 원줄·목줄 중 **약한 쪽**(파이팅 텐션 게이지 분모).
   * 루어 모드는 루어 소켓, 미끼 모드는 채비 소켓 기준. 목줄이 없으면 원줄만, 둘 다 없으면 null.
   */
  lineCapacityKg(): number | null {
    // 273차 — 마모 · 젖음을 반영한 **지금 세기**. 공칭값은 `lineNominalCapacityKg`
    const vals = this.lineWearView().map((v) => v.effectiveKg).filter((v) => v > 0);
    return vals.length ? Math.min(...vals) : null;
  }

  /** 호수 환산 공칭 세기(kg) — 원줄 · 목줄 중 약한 쪽(마모 전) */
  lineNominalCapacityKg(): number | null {
    const lineId = this.rigMode === 'lure' ? this._lureLine : this._rig.mainLine;
    const leaderId = this.rigMode === 'lure' ? this._lureLeader : this._rig.leader;
    const a = lineStrengthKg(lineId ? this.find(lineId) : null);
    const b = lineStrengthKg(leaderId ? this.find(leaderId) : null);
    const vals = [a, b].filter((v): v is number => v !== null && v > 0);
    return vals.length ? Math.min(...vals) : null;
  }

  /** 324차 — 지금 채비의 원줄(루어 모드는 루어 원줄 칸) */
  get rigMainLineItem(): InvItem | undefined {
    const id = this.rigMode === 'lure' ? this._lureLine : this._rig.mainLine;
    return id ? this.find(id) : undefined;
  }

  /**
   * 324차 — 바늘이 버티는 힘(kg). 미끼 채비의 바늘 가운데 가장 약한 것. 루어 채비는 루어 제 바늘이라 제한이 없다.
   * 굵은 줄 · 센 드랙에 작은 바늘을 묶으면 큰 고기 앞에서 바늘이 먼저 펴진다.
   */
  hookStrengthKg(): number {
    if (this.rigMode === 'lure') return Infinity;
    const id = this._rig.hook;
    return hookStrengthKgOf(id ? this.find(id) : null);
  }

  /** 현재 장착 루어의 카탈로그 스펙 (없으면 undefined) */
  getEquippedLureSpec() {
    return this._lure ? getLureSpec(this._lure) : undefined;
  }

  /** 루어 채비 총중량 (g) — 소프트는 웜+지그헤드, 하드는 자중 (core 연산) */
  getLureRigWeightG(): number {
    const spec = this.getEquippedLureSpec();
    if (!spec) return 0;
    return computeLureRigWeight(spec, jigHeadWeightById(this._jigHead));
  }

  /** 원투 메인 무게추 봉돌 무게 (g) — 봉돌 채비 침강 물리 무게 소스 */
  getSinkerWeightG(): number {
    const item = this._rig.sinker ? this.find(this._rig.sinker) : undefined;
    return item?.sinkerWeightG ?? 0;
  }

  /** 비어 있는 필수 채비 부품 라벨 목록 (비어 있으면 캐스팅 불가) */
  getMissingRigParts(): string[] {
    // 192차 — 트리가 정본. 비어 있는 필수 칸(원줄·매듭·목줄·바늘·미끼 1·세트 부품…)의 라벨.
    //   부력찌는 더 이상 필수가 아니다 — 구멍치기·원투·간편 채비는 찌 없이 완성된다.
    return treeMissingParts(this._tree);
  }

  // ── 원투 편대/서브 채비 ───────────────────────────────
  /**
   * 원투(편대) 채비 조건 — 찌 소켓(부력찌·수중찌 모두) 비움 + 도래 장착.
   * 수중찌는 찌낚시 계열 부품이므로 달려 있으면 원투로 취급하지 않는다.
   * 이때 U창에 편대 선택 슬롯이 병렬로 활성화된다.
   */
  isSurfRigReady(): boolean {
    // 192차 — 찌가 없는 바닥 채비(원투·구멍치기·간편 채비·타이라바)면 참. 도래 유무와 무관.
    return this.rigSummary().bottomRig;
  }

  /** 현재 모드의 낚싯대 허용 채비 중량 (g) — 원투는 무거운 싱커 감당 */
  getRodCapacityG(): number {
    // 209차 — 낚싯대마다 받는 채비 무게가 다르다(적합 상한). 대가 없으면 구 모드 상수
    const spec = this.handRodSpec;
    if (spec) return spec.loadG[1];
    return this.isSurfRigReady() ? SURF_ROD_CAPACITY_G : ROD_CAPACITY_G;
  }

  /** 현재 봉돌 소켓의 무게추 봉돌 (없으면 undefined) */
  getEquippedWeightSinker(): InvItem | undefined {
    const id = this._rig.sinker;
    const item = id ? this.find(id) : undefined;
    return item && isWeightSinker(item) ? item : undefined;
  }

  /**
   * 채비 공기 저항 계수 C_d — 캐스팅 비거리 입력(airDragCd).
   * 루어 모드는 장착 루어의 dragCoefficient(메탈지그는 낮아 초장타),
   * 아니면 묶음추 봉돌 0.58 / 그 외 0.42.
   */
  getRigDragCd(): number {
    if (this.rigMode === 'lure') {
      const spec = this.getEquippedLureSpec();
      if (spec) return getLureCastCd(spec);
    }
    return this.getEquippedWeightSinker()?.sinkerKind === 'bundle'
      ? SINKER_BUNDLE_DRAG_CD : SINKER_BASE_DRAG_CD;
  }

  /** 예신 타이밍 피드백 배율 — 구멍 봉돌 장착 시 1.15 (이물감 감소 버프) */
  getBiteFeedbackMult(): number {
    return this.getEquippedWeightSinker()?.sinkerKind === 'hole'
      ? SINKER_HOLE_FEEDBACK_MULT : 1;
  }

  /** 카드 채비 단수별 미끼 장착·소모 (1인칭 다단 입질) — 트리의 n번째 미끼 칸을 같이 바꾼다 */
  setSpreaderBait(hookIdx: number, itemId: string | null): void {
    let seen = 0;
    const i = this._tree.nodes.findIndex((n) => n.slot === 'bait' && seen++ === hookIdx);
    if (i < 0) return;
    const item = itemId ? this.rigView(itemId) : null;
    this._tree = setRigValue(this._tree, i, { itemId }, item);
    this.projectTree();
  }

  /**
   * 258차 — 주 봉돌(`rig.sinker`) 말고 더 단 봉돌 — 원줄 유동 봉돌과 목줄 중간 봉돌을 함께 달았을 때.
   * 평면 소켓(`rig`)에는 봉돌 자리가 하나라 무게 합산(채비 제원 · 1인칭 침강 · 과부하)이 이것을 따로 더한다.
   */
  rigExtraSinkerIds(): string[] {
    const s = this.rigSummary();
    const out = [...s.sinkerIds];
    const i = s.sinkerId ? out.indexOf(s.sinkerId) : -1;
    if (i >= 0) out.splice(i, 1);
    return out;
  }

  /**
   * 채비 총중량 (g) — 편대 자체 + 봉돌 + 다단 바늘/미끼 합산.
   * ROD_CAPACITY_G 초과 시 과부하 (U창 가이드 표시용).
   */
  getRigTotalWeightG(): number {
    let w = 0;
    (Object.keys(this._rig) as RigStepKey[]).forEach((k) => {
      const item = this._rig[k] ? this.find(this._rig[k]!) : undefined;
      if (!item) return;
      if (isWeightSinker(item) || item.sinkerWeightG !== undefined) w += item.sinkerWeightG ?? 0;   // 무게추 · 타이라바 헤드
      // 찌 제원: 침력(음수 floatBuoyG)만 무게로 합산 — 부력찌는 물에 뜨므로 하중 제외
      else if (item.floatBuoyG !== undefined) { if (item.floatBuoyG < 0) w += -item.floatBuoyG; }
      else if (item.name.includes('봉돌')) w += 3.2;
      else if (item.name.includes('수중찌')) w += 8;
      else if (isLureItem(item)) { const m = item.name.match(/(\d+)\s*g/); w += m ? Number(m[1]) : 9; }
      else if (item.subCategory === '바늘/훅') w += 0.5;
      else if (isBaitItem(item)) w += 1.2;
    });
    // 258차 — 봉돌이 둘이면(원줄 유동 봉돌 + 목줄 중간 봉돌) 주 봉돌 말고 나머지도 더한다
    for (const id of this.rigExtraSinkerIds()) {
      const item = this.find(id);
      if (item) w += item.sinkerWeightG ?? (item.name.includes('봉돌') ? 3.2 : 0);
    }
    const sp = this.spreader;
    if (sp.kind !== 'NONE') {
      w += sp.kind === 'T_BAR' ? 5 : sp.kind === 'CARD_RIG' ? 4 + sp.hookBaits.length * 0.5 : 6;
      w += sp.hookBaits.filter(Boolean).length * 1.2;
    }
    return w;
  }

  /**
   * 채비 소켓 아이템 1개 소모 (입질 시 미끼 소모 등).
   * 수량이 남으면 소켓 유지(자동 재장착), 소진되면 소켓 비움.
   */
  consumeRigItem(step: RigStepKey): void {
    if (isGod()) return;   // dev 무적: 미끼/소모 부품 무한
    if (step === 'bait') {
      // 193차 — 미끼는 **문 바늘의 것만** 먹힌다(두 미끼면 2개). 문 바늘이 없으면(반짝이 바늘 단독) 아무것도 줄지 않는다
      const idx = this.bittenBaitIdx ?? this._tree.nodes.findIndex((n) => n.slot === 'bait' && !!n.itemId);
      this.bittenBaitIdx = null;
      if (idx >= 0) this.consumeBaitAt(idx);
      return;
    }
    const id = this._rig[step];
    if (!id) return;
    this.removeQty(id, 1);
    if (!this.find(id)) this._rig[step] = null;
  }

  /**
   * 채비 손실 처리 (미끼 털림/목줄 터짐/찌 터짐).
   * 각 소켓: 인벤토리 1개 소모 + 소켓 비움 (재장착은 U 채비하기에서 수동).
   * 잃은 부품 이름 목록 반환.
   */
  // ═══════════════════════════════════════════════════
  // 136차 — 장비 고장·파손 (내구도)
  // ═══════════════════════════════════════════════════

  /** 현재 손에 든 낚싯대 (고장 판정·마모 대상) */
  get handRod(): InvItem | undefined {
    return this._items.find((i) => i.equipped && i.tool === 'rod');
  }

  /** 장착 릴 */
  get equippedReel(): InvItem | undefined {
    return this._items.find((i) => i.equipped && i.subCategory === '릴');
  }

  /** 209차 — 손에 든 낚싯대 제원(용도 · 길이 · 호수 · 적합 채비 무게 · 하중 · 릴 종류). id 표 → 이름 추정 */
  /** 369 — 바늘을 훅 키퍼에 걸 수 있나(미끼 채비의 바늘 · 루어 · 지그헤드가 있을 때) */
  canHookKeeper(): boolean {
    if (this.rigMode === 'lure') return !!(this._lure || this._jigHead);
    return !!this._rig.hook;
  }

  /** 369 — 지금 채비가 실제로 어떻게 놓였나(바늘을 뺀 채비는 키퍼에 걸려 있을 수 없다 — 매달림) */
  get effectiveRigStow(): RigStow {
    return this.rigStow === 'keeper' && !this.canHookKeeper() ? 'hang' : this.rigStow;
  }

  get handRodSpec(): RodItemSpec | undefined {
    const r = this.handRod;
    return r ? rodSpecFor(r.id, r.name, r.basePrice) : undefined;
  }

  /** 209차 — 장착 릴 제원 */
  get reelSpec(): ReelItemSpec | undefined {
    const r = this.equippedReel;
    return r ? reelSpecFor(r.id, r.name) : undefined;
  }

  /** 채비에 물린 찌 (부력 변성 대상) */
  get rigFloat(): InvItem | undefined {
    const id = this._rig.float;
    return id ? this.find(id) : undefined;
  }

  /** 장착 루어 */
  get rigLure(): InvItem | undefined {
    return this._lure ? this.find(this._lure) : undefined;
  }

  /** 고장 부여 — 이미 고장난 장비는 덮어쓰지 않는다(먼저 고쳐야 한다) */
  setFault(item: InvItem | undefined, fault: GearFaultId): boolean {
    if (!item || item.fault) return false;
    // 222차 — 손으로 잘 만든 장비는 버틴다(좋음 15% · 훌륭함 30% 확률로 고장을 넘긴다 — 작은 이득)
    if (item.craftQuality && Math.random() < (item.craftQuality === 'great' ? 0.3 : 0.15)) return false;
    item.fault = fault;
    LedgerStore.gear(`${item.name} — ${GEAR_FAULTS[fault].labelKo}`);   // 211차
    // 사용불가 고장은 즉시 손에서 내린다 — 부러진 대를 든 채로 던질 수는 없다
    if (!gearUsable(fault) && item.equipped) {
      item.equipped = false;
      item.equippedHand = undefined;
      // 280차 — 내린 장비는 가방 칸으로 돌아간다(칸 없이 남으면 가방 · 장비 창 어디에도 안 보여 수리도 못 했다).
      //  빈 칸이 없으면 '잠긴 칸'(용량 밖 — 꺼낼 수 있다)에 둔다 — 조용히 사라지지 않는다.
      if (!this.returnToGrid(item)) item.slot = this.lockedSlotFor(item.category);
    }
    return true;
  }

  /** 고장 해제 (수리 완료) */
  clearFault(item: InvItem | undefined): void {
    if (!item) return;
    item.fault = undefined;
  }

  /** 사용 횟수 1 증가 (던지고 감은 한 사이클) */
  bumpUse(item: InvItem | undefined, n = 1): number {
    if (!item) return 0;
    item.useCount = (item.useCount ?? 0) + n;
    return item.useCount;
  }

  /**
   * 자가 수리 — 초릿대 본드칠(맨손·확률) / 스풀 원줄 되감기(원줄 스풀 1개 소모).
   * 성공하면 고장이 풀린다. 실패해도 재시도할 수 있다(재료는 소모된다).
   */
  selfRepair(item: InvItem | undefined, rnd = Math.random()): { ok: boolean; reason?: string } {
    if (!item?.fault) return { ok: false, reason: '고장난 장비가 아닙니다.' };
    const def = GEAR_FAULTS[item.fault];
    if (def.repair !== 'self_or_shop') {
      return { ok: false, reason: def.repair === 'none' ? '수리할 수 없는 파손입니다.' : '수리점에 맡겨야 합니다.' };
    }
    if (def.selfConsumes) {
      const mat = this._items.find((i) => i.subCategory === def.selfConsumes && i.qty > 0);
      if (!mat) return { ok: false, reason: `${def.selfConsumes} 하나가 필요합니다.` };
      this.removeQty(mat.id, 1);
    }
    if (rnd < (def.selfSuccess ?? 1)) {
      item.fault = undefined;
      return { ok: true };
    }
    return { ok: false, reason: '수리에 실패했습니다 — 다시 시도할 수 있습니다.' };
  }

  /** 고장난 장비 목록 (수리점 탭) */
  faultyItems(): InvItem[] {
    return this._items.filter((i) => !!i.fault);
  }

  /** 359(2) 닳은 겉옷 · 우산(옷가게 · 브랜드 매장 수선 탭) */
  wornClothes(): InvItem[] {
    return this._items.filter((i) => !!clothingSpecOf(i.id) && (i.wearPct ?? 0) > 0);
  }

  /** 359(2) 겉옷 · 우산을 닳린다(%) — 다 닳으면 100에서 멈춘다. 처음 다 닳았으면 true */
  addClothingWear(item: InvItem | undefined, deltaPct: number): boolean {
    if (!item || !(deltaPct > 0)) return false;
    const before = item.wearPct ?? 0;
    item.wearPct = Math.min(CLOTHING_WORN_OUT, before + deltaPct);
    return before < CLOTHING_WORN_OUT && item.wearPct >= CLOTHING_WORN_OUT;
  }

  /** 359(2) 수선 — 새것처럼 */
  repairClothing(item: InvItem | undefined): void {
    if (item) item.wearPct = undefined;
  }

  loseRigParts(steps: RigStepKey[]): string[] {
    if (isGod()) return [];   // dev 무적: 채비 손실 없음
    // 193차 — 미끼만 털리면 문 바늘의 미끼만 잃는다(다른 바늘의 미끼는 그대로)
    if (steps.length === 1 && steps[0] === 'bait') {
      const idx = this.bittenBaitIdx ?? this._tree.nodes.findIndex((n) => n.slot === 'bait' && !!n.itemId);
      this.bittenBaitIdx = null;
      const name = idx >= 0 ? this.consumeBaitAt(idx) : null;
      return name ? [name] : [];
    }
    const lost: string[] = [];
    for (const step of steps) {
      const id = this._rig[step];
      if (!id) continue;
      const item = this.find(id);
      if (item) {
        lost.push(item.name);
        this.removeQty(id, 1);
      }
      this._rig[step] = null;
    }
    // 192차 — 트리에서도 그 칸을 비운다(목줄을 잃으면 그 아래 바늘·미끼도 함께 풀린다)
    const slots: RigSlotKind[] = [];
    for (const step of steps) {
      if (step === 'hook') slots.push('hook');
      else if (step === 'bait') slots.push('bait');
      else if (step === 'leader') slots.push('leader');
      else if (step === 'sinker') slots.push('split_shot', 'leader_sinker', 'sliding_sinker', 'bundle_kit', 'tbar_sinker', 'tairaba_head');
      else if (step === 'float') slots.push('float');
      else if (step === 'subFloat') slots.push('sub_float');
      else if (step === 'swivel') slots.push('swivel', 'connector', 'end_swivel');
      else if (step === 'mainLine') slots.push('main_line');
    }
    if (slots.length) this.clearTreeSlots(slots);
    return lost;
  }

  /**
   * 206차 — 채비 손실을 트리 기준으로 계획한다(core `planRigLoss`). 적용은 `applyRigLoss`.
   * @param cause 밑걸림 대처 결과 · 파이팅 중 파단 · 이빨 절단
   */
  planRigLoss(cause: RigLossCause): RigLossPlan {
    const plan = planRigLoss(this._tree, cause, {
      snaggedBaitIdx: this.bittenBaitIdx,
      baitUse: (n) => this.baitUse(n),
      leaderCutM: TUNING_RL.snag.leaderCutM,
      mainLineCutM: TUNING_RL.snag.mainLineCutM,
    });
    return plan;
  }

  /**
   * 206차 — 손실 계획 적용. 가방에서 빼고, **남은 재고가 있는 칸은 그대로 다시 단다**(같은 부품으로 다시 묶는 셈) —
   * 재고가 바닥난 칸만 비워진다(자손도 함께). 줄은 스풀에서 길이만 잘린다.
   * @returns 잃은 것 표시 줄(「감성돔 바늘 3호」 · 「카본 목줄 3호 1.5m」)
   */
  applyRigLoss(plan: RigLossPlan): string[] {
    this.bittenBaitIdx = null;
    if (isGod()) return [];   // dev 무적: 채비 손실 없음
    const lost: string[] = [];
    // 1) 미끼 — 칸마다(두 미끼면 2개). consumeBaitAt은 미끼 칸만 비우므로 인덱스가 밀리지 않는다
    for (const it of plan.items.filter((x) => x.bait)) {
      const name = this.consumeBaitAt(it.nodeIdx);
      if (name) lost.push(name);
    }
    // 2) 부품 — 같은 아이템은 모아서 뺀다(타이라바 바늘 두 개 = 2개)
    const byId = new Map<string, number>();
    for (const it of plan.items) if (!it.bait) byId.set(it.itemId, (byId.get(it.itemId) ?? 0) + it.qty);
    for (const [id, qty] of byId) {
      const item = this.find(id);
      if (!item) continue;
      const n = Math.min(qty, item.qty);
      const name = item.name;
      this.removeQty(id, n);
      lost.push(n > 1 ? `${name} x${n}` : name);
    }
    // 3) 줄 — 스풀째가 아니라 잘린 길이만. 273차 — 잘린 줄은 새로 묶으므로 마모 0
    for (const ln of plan.lines) {
      const role: LineRole = this._tree.nodes[ln.nodeIdx]?.slot === 'leader' ? 'leader' : 'main';
      const r = this.cutLine(ln.itemId, ln.meters);
      if (r) lost.push(r);
      this._lineWear[role] = { itemId: ln.itemId, wear: 0 };
    }
    // 4) 재고가 바닥난 칸만 비운다(자손 포함) — 나머지는 그대로 다시 단다
    this.syncTreeWithItems();
    if (lost.length) LedgerStore.gear(`잃은 채비 — ${lost.join(', ')}`);   // 211차
    return lost;
  }

  /**
   * 206차 — 스풀에서 줄을 잘라 낸다. 다 쓰면 스풀 하나를 소모하고 다음 스풀로 넘어간다.
   * @returns 표시 줄(없으면 null)
   */
  cutLine(itemId: string, meters: number): string | null {
    const item = this.find(itemId);
    if (!item || meters <= 0) return null;
    const total = item.lineLengthM ?? 100;
    const used = (item.lineUsedM ?? 0) + meters;
    const label = `${item.name.replace(/\s*·\s*\d+m$/, '')} ${Number.isInteger(meters) ? meters : meters.toFixed(1)}m`;
    if (used >= total) {
      item.lineUsedM = used - total;
      this.removeQty(itemId, 1);
      return `${label} (스풀을 다 썼다)`;
    }
    item.lineUsedM = used;
    return label;
  }

  /** 206차 — 스풀에 남은 줄(m). 줄이 아니면 null */
  lineLeftM(item: Pick<InvItem, 'lineLengthM' | 'lineUsedM'>): number | null {
    if (item.lineLengthM === undefined) return null;
    return Math.max(0, item.lineLengthM - (item.lineUsedM ?? 0));
  }

  /**
   * 루어 채비 손실 — 목줄째 터지는(줄터짐/복어 절단) 경우에만 호출.
   * 루어(+소프트면 지그헤드) 1개씩 소모 + 소켓 비움. 잃은 이름 반환.
   * (입질 실패/챔질 실패/미끼 털림 등에는 호출하지 않는다 — 루어는 회수된다.)
   */
  loseLureRig(): string[] {
    if (isGod()) return [];   // dev 무적: 루어 손실 없음
    const lost: string[] = [];
    for (const id of [this._lure, this._jigHead]) {
      if (!id) continue;
      const item = this.find(id);
      if (item) { lost.push(item.name); this.removeQty(id, 1); }
    }
    this.clearTreeSlots(['lure_hard', 'lure_soft', 'jig_head']);   // 192차 — 트리에서도 비운다
    return lost;
  }
}

export const InventoryStore = new InventoryStoreManager();

// dev 검증용 전역 노출 — Vite dev에서 하네스가 `import('/src/…')`로 얻는 모듈은
// 게임이 쓰는 인스턴스와 **다를 수 있어**(URL이 다르면 별개 모듈) 인벤 반영 검증이 불가능했다.
// 게임 번들이 실제로 쓰는 싱글턴을 그대로 노출해 그 함정을 없앤다. (프로덕션 미노출)
if (import.meta.env.DEV) {
  (globalThis as unknown as { __INV?: unknown }).__INV = InventoryStore;
}
