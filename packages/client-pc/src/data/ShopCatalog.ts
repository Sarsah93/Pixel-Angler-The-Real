/**
 * @file ShopCatalog.ts
 * @description 건물(상점) 종류별 판매/매입 카탈로그
 *
 * 건물 카테고리: 편의점 / 식자재마트 / 직판장 / 음식점 / 카페 / 주점.
 * 각 건물은 판매 품목(sells)과 매입 카테고리(buysCategories)가 다르다.
 * 상점 아이템은 재화로 구매하지 않는 한 인벤토리로 옮길 수 없다 (RPG 표준 구조).
 * 가격/품목은 목업 — 추후 @tra/core UniversalItemDatabase + API 연동으로 교체.
 */

import { PET_SALES_CONVENIENCE, PET_SALES_DAILY, PET_SALES_MART, PET_SALES_VET } from './PetItems.js';
import type { InvCategory, InvItemTemplate } from '../store/InventoryStore.js';
import { reelArtKey, rodArtKey, lureArtKey } from './TackleTextures.js';
import { COOK_CORNER, COOK_SEASONINGS, COOK_STOVE_KIT, COOK_POT_CAMP } from './CookItems.js';
import { dailyFarmEntries, nurseryFarmEntries, localSeedEntries, PRODUCE_SUB } from './CropItems.js';
import { PROCESSED_SUB } from './ProcessedItems.js';   // 295차
import { millShopEntries } from './MillItems.js';
import { CURE_SUB } from './CureItems.js';
import { CLOTHING_BRANDS, clothingForShop, brandOfShopName, type ClothingSpec, type ClothingShop, type ClothingBrand, TUNING } from '@tra/core';   // 359(2) 겉옷 · 우산
import { LANDING_NETS, GAFFS, type LandingGrade, CHUM_SCOOPS } from '@tra/core';   // 373 C 뜰채 · 갸프 · 405 밑밥 주걱
import { trapSinkerOf, type TrapSinkerId, WEIGHT_SINKER_DB, TRAP_DATABASE, getLureSpec, ROD_SHOP, REEL_SHOP, BIG_GAME_ROD_SHOP, BIG_GAME_REEL_SHOP, isBigGameGear, itemBaseId, CRAFT_BLUEPRINTS, blueprintPaperId, produceUnitG, oilBottleDef } from '@tra/core';
import { applyItemVitals } from './ItemVitals.js';
import { DINE_ITEMS, MART_PORK_BELLY, dineMenu } from './DineMenus.js';   // 370차 식당 갈래
import { DINE_STYLES, type DineStyle } from '@tra/core';
import type { FurnKind } from './HomeFurniture.js';

/** 건물(상점) 종류 */
export type BuildingKind =
  | 'convenience' | 'mart' | 'market' | 'restaurant' | 'cafe' | 'pub' | 'pharmacy' | 'daily' | 'nursery' | 'mill' | 'tackle' | 'processor' | 'hardware' | 'clothes' | 'brand' | 'vet';   // 366차 — 동물병원(보호소 겸) · 295차 — 지역 가공장 · 359(2) 옷가게 · 브랜드 매장

export const BUILDING_LABEL: Record<BuildingKind, string> = {
  convenience: '편의점',
  mart: '식자재마트',
  market: '직판장',
  restaurant: '음식점',
  cafe: '카페',
  pub: '주점',
  pharmacy: '약국',
  daily: '생활용품점',
  nursery: '종묘사',   // 238차 — 모종 · 씨앗 · 농자재 · 농약
  mill: '방앗간',      // 284차 — 참기름 · 들기름 짜기 · 들깨 갈기 · 참깨 볶기
  processor: '가공장',   // 295차 — 지역 특산 가공(덕장 · 장아찌 · 순대)
  tackle: '낚시용품점', // 292차 — 미끼 · 루어 · 줄 · 입문 대(24시간 · 위판 창구 없음)
  hardware: '철물점',   // 311차 — 철사 · 목재 · 에폭시 · 도료 · 무명천(제작 재료)
  clothes: '옷가게',    // 359(2) — 여러 브랜드 · 평상복 · 수선
  brand: '브랜드 매장', // 359(2) — 한 브랜드만(해안선 · 갯바위 · 먼바다) · 그 브랜드 옷 수선은 싸게
  vet: '동물병원',     // 366차 — 진료 · 약 · 맡기기 · 보호소(지자체 위탁)
};

/**
 * 지도 정보 카드(200차)의 「무엇을 파는 곳」 한 줄 — 카탈로그(`SHOP_CATALOG`)의 실제 품목에서 요약했다.
 * 품목을 크게 바꾸면 이 줄도 함께 고친다.
 */
export const BUILDING_GOODS: Record<BuildingKind, string> = {
  market: '미끼 · 채비 · 줄 · 잡은 고기 매입',
  mart: '식재료 · 양념 · 조리도구 · 밑밥 · 쿨러',
  daily: '낚싯대 · 릴 · 원줄 · 손도구 · 가구 · 캠핑 요리 도구 · 양념',
  nursery: '모종 · 씨앗 · 종구 · 지주대 · 비료 · 농약',
  mill: '기름 짜기 · 들깨 갈기 · 참깨 볶기 · 곡물 봉투',
  processor: '이 고장 특산 가공 — 맡기기 · 찾기',
  tackle: '미끼 · 루어 · 에기 · 원줄 · 입문 대 · 릴 · 헤드랜턴',
  hardware: '철사 · 목재 · 에폭시 · 도료 · 무명천 · 목장갑 · 통발 추',
  clothes: '패딩 · 경량 조끼 · 우산 · 옷 수선',
  brand: '그 브랜드의 패딩 · 조끼 · 우비 · 우산 · 수선',
  vet: '진료 · 약 · 맡기기 · 보호소 입양 · 이동장',
  convenience: '간식 · 생수 · 각얼음 · 상비약 · 휴대용 스토브 · 부탄 · 양념',
  pharmacy: '붕대 · 구급품 · 약',
  restaurant: '식사 · 매운탕 · 회',
  cafe: '커피 · 음료',
  pub: '술 · 해물 안주',
};

/** 영업시간 (201차) — 'always' = 24시간 연중무휴 · 아니면 그날 open시 ~ close시(KST · 게임 시각 = 실제 한국 시각) */
export type ShopHours = 'always' | { open: number; close: number };

/**
 * 가게 종류별 영업시간 (201차 — 사용자 지시).
 *  - 24시간: 낚시용품점(야간 낚시꾼을 위해 실제로 밤새 연다 — 이 게임에서 미끼·채비는 **직판장**이 판다) · 편의점.
 *  - 나머지는 대부분 오전 10시 ~ 오후 10시.
 * 지도 정보 카드가 보여 주고, 202차부터 **문 닫은 시간엔 거래도 막는다**(`RegionFieldScene.promptTrade` — 문 앞 혼잣말).
 */
export const BUILDING_HOURS: Record<BuildingKind, ShopHours> = {
  market: 'always',
  tackle: 'always',   // 292차 — 낚시용품점은 밤낚시꾼을 위해 밤새 연다
  convenience: 'always',
  mart: { open: 10, close: 22 },
  daily: 'always',   // 300차 임시 — QA가 새벽에 다음 퀘스트(사이소 영수증)를 밟을 수 있게 24시간(사용자 지시 2026-11-04). 되돌릴 값 = { open: 10, close: 22 } — 백로그 참조
  nursery: { open: 8, close: 19 },   // 238차 — 종묘사는 아침 일찍 열고 저녁에 닫는다
  mill: { open: 8, close: 19 },      // 284차 — 방앗간도 아침 일찍 연다(새벽 떡 · 기름 짜기)
  processor: { open: 7, close: 20 },   // 295차 — 덕장은 해 뜰 때부터
  hardware: { open: 8, close: 20 },   // 311차 — 철물점은 공사 일 시작 전에 연다
  clothes: { open: 10, close: 21 },   // 359(2)
  brand: { open: 10, close: 21 },
  vet: { open: 9, close: 20 },   // 366차 — 동네 동물병원
  pharmacy: { open: 10, close: 22 },
  restaurant: { open: 10, close: 22 },
  cafe: { open: 10, close: 22 },
  pub: { open: 10, close: 22 },
};

/** 마감 몇 분 전부터 「곧 마감」인가 */
const CLOSING_SOON_MIN = 60;

/**
 * 지금(KST 시·분) 영업 상태 한 줄 — 지도 정보 카드용.
 * `tone`: open = 초록 · soon = 주황(마감 1시간 안) · closed = 빨강.
 */
export function shopHoursState(h: ShopHours, hour: number, minute: number): { text: string; tone: 'open' | 'soon' | 'closed' } {
  if (h === 'always') return { text: '24시간 영업', tone: 'open' };
  const pad = (n: number): string => `${String(n).padStart(2, '0')}:00`;
  const t = hour * 60 + minute;
  const o = h.open * 60;
  // 370차 — 자정을 넘기는 가게(포차 18 → 3시 · 고깃집 17 → 24시): 닫는 시각을 다음 날로 본다
  const c = (h.close <= h.open ? h.close + 24 : h.close) * 60;
  const tt = h.close <= h.open && t < h.close * 60 ? t + 24 * 60 : t;
  const closeLabel = pad(h.close % 24);
  if (tt < o) return { text: `영업 전 · ${pad(h.open)} 개점`, tone: 'closed' };
  if (tt >= c) return { text: `영업 종료 · ${h.close <= h.open ? '' : '내일 '}${pad(h.open)} 개점`, tone: 'closed' };
  if (c - tt <= CLOSING_SOON_MIN) return { text: `곧 마감 · ${closeLabel}까지`, tone: 'soon' };
  return { text: `영업 중 · ${closeLabel}까지`, tone: 'open' };
}

/** 370차 — 가게 한 곳의 영업시간(식당은 갈래마다) */
export function shopHoursFor(kind: BuildingKind, dine?: DineStyle): ShopHours {
  if (kind === 'restaurant' && dine) {
    const d = DINE_STYLES[dine];
    return d.open === d.close ? 'always' : { open: d.open, close: d.close };
  }
  return BUILDING_HOURS[kind];
}

/** 상점 판매 품목 (인벤토리 템플릿 + 가격/구매 한도) */
export interface ShopEntry extends InvItemTemplate {
  price: number;
  /**
   * 묶음 상품 (188차 — AG ②b). 있으면 **세트 자체가 아니라 구성품**이 가방에 들어간다.
   * 루어 세트를 하나의 '낚시용품' 아이템으로 넣으면 루어 탭·루어 채비 어디에도 나타나지 않았다
   * (루어 채비는 `LURES_CATALOG_DB` id로만 루어를 알아본다).
   */
  bundle?: { tpl: InvItemTemplate; qty: number }[];
  /**
   * 상점 해금 키 (141차) — 메인 퀘스트 `rewards.shopUnlocks`가 `unlock.shop.<key>` 플래그를 세우기 전엔
   * 구매 목록에 나타나지 않는다. 이야기가 여는 "구매 해금".
   */
  unlockKey?: string;
  /**
   * 집 가구 (190차) — 있으면 가방이 아니라 집 「넣어 둔 가구」로 배달된다(`HomeStore.addStored`).
   * 아이콘은 가구 그림을 구운 텍스처 `furn_<kind>`(`ensureFurnitureIcon` — BootScene에서 굽는다).
   */
  furnKind?: FurnKind;
  /** 412 — 한 집에 둘 수 있는 수(가방 + 놓은 것). 다 가졌으면 진열하지 않는다 */
  maxOwned?: number;
  /** 1회 구매 최대 수량 (1이면 단건 확인만) — 묶음 판매(`packQty`)면 묶음 수 */
  maxPerPurchase: number;
  /**
   * 272차 — 묶음 판매: 한 번 사면 이만큼 가방에 들어온다(바늘 10 · 봉돌 6 · 묶음추 4 · 좁쌀봉돌 20 · 반달구슬 16 · 도래 10 · 쿠션고무 5 · 트레블 훅 3).
   * 사용자 지시 「바늘 1개를 저 가격에 팔지 않아. 바늘 10개 정도를 3,500원 … 한 묶음으로 팔아야 해」.
   * `price`는 **묶음 값**, `basePrice`(가방 기준가 · 되파는 값 · 위키)는 **한 개 값**. 장바구니 · 재고 수량은 묶음 수.
   */
  packQty?: number;
  /** 300 D — 산 직후 다음 신선도 단계까지 남는 시간(분) — 해동된 급랭 백크릴(30분 뒤 부패). 가방에는 싣지 않고 `conditionSinceMs`로 바꿔 넣는다 */
  condLeftMin?: number;
  /** 224차 — 손님이 판 중고 장비(가게가 되판다). 사면 가게 중고 칸에서 빠진다 */
  usedUid?: string;
  /** 235차 — 이 달(KST)에만 진열한다(모종 · 종구 — 심는 철) */
  seasonMonths?: number[];
  /** 235차 — 이 스킬을 배운 뒤에 진열한다(산채 모종 · 비닐 터널 · 냉수 수조) */
  requiresSkill?: string;
  /** 235차 — 하루 재고 배율(희귀할수록 적다 — 1 = 보통) */
  stockMult?: number;
  /** 237차 — 이 레벨부터 진열한다(작물 난이도 단계 — 보통 15 · 까다로움 25 · 아주 까다로움 40) */
  minLevel?: number;
  /** 237차 — 이 자격을 가진 뒤에 진열한다(까다로운 작물 — 유기농업기능사) */
  requiresLicense?: string;
  /** 241차 — 개량종: 원종(`cropId`)을 `count`번 거둔 뒤에 진열한다(`FarmStore.harvestsOf`) */
  requiresHarvests?: { cropId: string; count: number };
  /** 247차 — 아주 까다로운 작물: 늘 진열하지 않고 열흘에 한 번꼴 들어오는 날에만(`rareArrivalInDays` = 0) */
  rareArrival?: boolean;
  desc: string;
}

export interface ShopDef {
  kind: BuildingKind;
  name: string;
  greeting: string;
  sells: ShopEntry[];
  /** 매입 대상 카테고리 (비어 있으면 매입 안 함) */
  buysCategories: InvCategory[];
  /** 235차 — 텃밭 농산물을 사들이는가(식자재마트 · 식당). 직판장은 수산물만 산다 */
  buysProduce?: boolean;
  /**
   * 위판 창구를 겸하는가 (147차).
   *
   * 건물 종류에 하드코딩하지 않고 **능력(capability)** 으로 둔다 — 속초는 실제 위판장을
   * 따로 찍을 POI가 없어 직판장이 창구를 겸하지만, 전용 위판장이 있는 지역이 생기면
   * 그 POI에 이 플래그만 주면 된다(코드 수정 없음).
   */
  auctionWindow?: boolean;
}

/**
 * 루어 카탈로그 id → 인벤 템플릿 (188차 — 루어 세트 구성품).
 * 시드(`createSeedItems`)와 **같은 id·이름 규칙**을 써서, 이미 가진 루어면 수량만 늘어난다.
 * 아이콘은 이모지가 아니라 텍스처 키로만 둔다(§4 — 새 아이템은 이모지 없이).
 */
/**
 * 생활용품점 가구 (190차 — 사용자 지시 「생활용품점 가구 판매 → 넣어 둔 가구 칸으로 들어오기」).
 * 옷장·수납 선반은 보관함이 한 벌씩이라 팔지 않는다(여럿 두면 어느 칸이 어느 것인지 갈린다 — 잔여 과제).
 */
const FURN_DESC = '집으로 배달되어 「넣어 둔 가구」 칸에 들어간다.';
function furnEntry(kind: FurnKind, name: string, price: number, max: number, desc: string): ShopEntry {
  return {
    id: `furn_${kind}`, name, icon: '', iconTexture: `furn_${kind}`, category: 'etc', subCategory: '가구',
    basePrice: price, price, maxPerPurchase: max, equippable: false, furnKind: kind, desc: `${desc} ${FURN_DESC}`,
  };
}
export const FURNITURE_SALES: ShopEntry[] = [
  furnEntry('chair', '나무 의자', 15000, 4, '식탁 앞에 두고 앉으면 밥이 더 든든하다.'),
  furnEntry('island', '2인용 식탁', 60000, 1, '둘이 앉으면 딱 맞는 원목 식탁.'),
  furnEntry('sofa', '2인용 소파', 120000, 1, '앉아서 잠깐 쉬어 갈 수 있다.'),
  furnEntry('rug', '러그', 30000, 2, '볕 드는 자리에 깔면 고양이가 좋아한다.'),
  furnEntry('plant', '화분', 12000, 4, '물뿌리개로 물을 주며 키운다.'),
  furnEntry('vase', '꽃병', 9000, 3, '꺾은 꽃을 꽂아 두면 가방보다 두 배 오래 간다.'),   // 356 C
  furnEntry('stand', '협탁 스탠드', 25000, 2, '밤에 켜 두면 방이 환해진다.'),
  furnEntry('radio', '라디오', 35000, 1, '바다 날씨와 물때 방송이 나온다.'),
  furnEntry('aquarium', '관상 수조', 180000, 1, '살아 있는 고기를 넣어 두고 본다.'),
  // 365차 — 반려용품(사용자 「가구처럼 사서 배치」)
  furnEntry('pet_bowl', '밥그릇', 6000, 2, '사료를 한 끼씩 담아 둔다. 배고플 때 와서 먹는다.'),
  furnEntry('water_bowl', '물그릇', 6000, 2, '날마다 물을 갈아 주면 좋아한다.'),
  furnEntry('litter_box', '고양이 화장실', 25000, 1, '모래를 깔아 둔다. 먹은 만큼 더러워진다.'),
  furnEntry('pad_tray', '배변판', 15000, 1, '강아지 패드를 까는 판.'),
  furnEntry('cat_tower', '캣타워', 89000, 1, '높은 데 올라가 자고 창밖을 내다본다.'),
  furnEntry('scratcher', '스크래처', 12000, 2, '발톱을 여기에 간다.'),
  furnEntry('pet_cushion', '반려동물 방석', 22000, 2, '푹신한 잠자리. 잠을 더 잘 잔다.'),
  furnEntry('dog_house', '실내 개집', 69000, 1, '강아지가 들어가 쉬는 작은 집.'),
  furnEntry('toy_basket', '장난감 바구니', 15000, 1, '두면 혼자서도 꺼내 논다.'),
];

const LURE_KIND_TEXTURE: Record<string, string> = {
  worm_grub: 'item_soft_worm', soft_jerkbait: 'item_lure_shad', plug_minnow: 'item_minnow', metal_jig: 'item_metal_jig',
  spoon: 'art_lure_spoon', spinner: 'art_lure_spinner', egi: 'art_lure_egi', tairaba: 'art_lure_tairaba',
};
export function lureTemplate(lureId: string): InvItemTemplate {
  const spec = getLureSpec(lureId);
  if (!spec) throw new Error(`[ShopCatalog] 루어 카탈로그에 없는 id: ${lureId}`);
  return {
    // 324차 — 큰 고기용 루어는 이름에 무게가 이미 있다 · 제 그림(`art`) · 제 값(`priceWon`)
    id: spec.id, name: spec.bigGame ? spec.nameKo : `${spec.nameKo} (${spec.weightG}g)`, icon: '',
    iconTexture: lureArtKey(spec.art, LURE_KIND_TEXTURE[spec.kind] ?? 'px:it_lure'),
    category: 'lure', subCategory: '루어', basePrice: spec.priceWon ?? Math.round(400 + spec.weightG * 220), equippable: false,
  };
}

/** 324차 — 큰 고기용 루어 진열(직판장 채비 코너 · 낚시용품점) */
const BIG_LURE_DESC: Record<string, string> = {
  lure_jig_big_150: '방어 · 부시리 지깅의 표준 무게. 바닥까지 곧장 내려 쳐올린다. 지깅대 · 캐스팅대에 맞는다.',
  lure_jig_big_200: '깊은 곳 · 센 조류용 롱 지그. 잿방어가 잘 문다.',
  lure_jig_big_300: '가장 무거운 롱 지그. 깊은 골의 큰 잿방어 · 눈다랑어를 본다 — 대가 받는 무게를 먼저 볼 것.',
  lure_pencil_80: '수면 바로 아래로 파고드는 큰 나무 플러그. 부시리 · 방어와 참다랑어 어린 고기.',
  lure_pencil_120: '참다랑어 캐스팅의 주력. 멀리 던져 길게 끌면 수면이 터진다.',
  lure_popper_100: '오목한 머리로 물을 튀겨 멀리 있는 고기를 부른다. 부시리 · 잿방어.',
  lure_popper_150: '큰 물보라를 내는 대형 포퍼. 큰 참다랑어 · 청새치가 올라온다.',
  lure_troll_skirt_180: '수면을 끌고 가는 술 달린 루어. 청새치 · 황새치 · 다랑어 — 스탠드업대와 레버 드랙 릴에 단다.',
};
const bigLureEntry = (lureId: string): ShopEntry => {
  const tpl = lureTemplate(lureId);
  return { ...tpl, price: Math.round(tpl.basePrice * 1.2 / 100) * 100, maxPerPurchase: 5, desc: BIG_LURE_DESC[lureId] ?? '' };
};

/**
 * 324차 — 큰 고기용 줄(굵은 합사 · 돌돔 나일론 · 트롤링 모노 · 쇼크리더) · 바늘.
 * 줄 세기는 호수에서 나온다(core `LineStrength` — 합사 9kg/호 · 나일론 · 카본 1.8kg/호). 만든 곳마다 결이 달라 닳는 빠르기가 다르다(`LINE_WEAR_MULT`).
 */
const peBig = (id: string, brand: string, art: string, no: number, lenM: number, price: number, desc: string): ShopEntry => ({
  id, name: `${brand} ${no}호 · ${lenM}m`, icon: '', iconTexture: art, category: 'tackle', subCategory: '원줄 스풀',
  basePrice: Math.round(price * 0.85 / 500) * 500, price, maxPerPurchase: 2, equippable: false,
  lineMaterial: 'pe_braid', lineForm: 'sinking', lineLengthM: lenM, lineNo: no,
  lineDiameterMm: Math.round(0.165 * Math.sqrt(no) * 1000) / 1000, lineStrengthLb: Math.round(no * 9 * 2.20462), desc,
});
const monoBig = (id: string, name: string, art: string, sub: '원줄 스풀' | '목줄 스풀', material: 'nylon' | 'fluorocarbon',
  no: number, lenM: number, price: number, desc: string): ShopEntry => ({
  id, name: `${name} ${no}호 · ${lenM}m`, icon: '', iconTexture: art, category: 'tackle', subCategory: sub,
  basePrice: Math.round(price * 0.85 / 500) * 500, price, maxPerPurchase: 3, equippable: false,
  lineMaterial: material, lineForm: material === 'nylon' ? 'float' : 'suspend', lineLengthM: lenM, lineNo: no,
  lineDiameterMm: Math.round(0.165 * Math.sqrt(no) * 1000) / 1000, lineStrengthLb: Math.round(no * 1.8 * 2.20462), desc,
});
export const BIG_GAME_TACKLE: ShopEntry[] = [
  // ── 굵은 합사 원줄 ──
  peBig('line_pe_off_am_5_300', 'AMSTRONG 오프쇼어 합사', 'item_line_pe_offshore', 5, 300, 48000, '4합사 보급형. 방어 · 부시리 지깅 · 캐스팅의 시작 — 8000번 릴에 240m 감긴다.'),
  peBig('line_pe_off_am_6_300', 'AMSTRONG 오프쇼어 합사', 'item_line_pe_offshore', 6, 300, 56000, '4합사 보급형. 대부시리 · 잿방어 · 50kg급 참다랑어. 결이 거칠어 조금 빨리 닳는다.'),
  peBig('line_pe_off_am_8_300', 'AMSTRONG 오프쇼어 합사', 'item_line_pe_offshore', 8, 300, 72000, '4합사 보급형 8호. 100kg급을 걸 수 있는 가장 싼 줄 — 20000번 릴에 300m.'),
  peBig('line_pe_sol_6_300', '솔라인 오션 8합사', 'item_line_pe_solline', 6, 300, 98000, '매끈한 8합사. 가이드를 덜 긁어 오래 간다.'),
  peBig('line_pe_sol_8_300', '솔라인 오션 8합사', 'item_line_pe_solline', 8, 300, 118000, '매끈한 8합사 8호. 100kg급 참다랑어 캐스팅의 표준.'),
  peBig('line_pe_sol_10_400', '솔라인 오션 8합사', 'item_line_pe_solline', 10, 400, 178000, '10호 400m — 30000번 릴에 다 감긴다. 여름 동해의 큰 참다랑어.'),
  peBig('line_pe_sol_12_400', '솔라인 오션 8합사', 'item_line_pe_solline', 12, 400, 215000, '가장 굵은 합사. 150kg이 넘는 고기를 보고 감는 줄.'),
  peBig('line_pe_bari_8_400', '바리보스 캐스팅 합사', 'item_line_pe_baribos', 8, 400, 165000, '캐스팅 전용 단색 합사. 400m — 줄을 많이 끌려도 남는다.'),
  peBig('line_pe_bari_10_300', '바리보스 캐스팅 합사', 'item_line_pe_baribos', 10, 300, 158000, '캐스팅 전용 10호. 매끈하고 질기다.'),
  // ── 돌돔 나일론 원줄 · 트롤링 모노 ──
  monoBig('line_ny_ishidai_16_200', '솔라인 석조 나일론 원줄', 'item_line_ishidai', '원줄 스풀', 'nylon', 16, 200, 32000, '돌돔 원투용 굵은 나일론. 늘어나서 여에 박는 충격을 받아 준다.'),
  monoBig('line_ny_ishidai_20_200', '솔라인 석조 나일론 원줄', 'item_line_ishidai', '원줄 스풀', 'nylon', 20, 200, 38000, '큰 돌돔 · 강담돔용 20호. 돌돔 양축릴에 200m가 꼭 맞는다.'),
  monoBig('line_ny_troll_30_600', '펜슨 트롤링 모노', 'item_line_ishidai', '원줄 스풀', 'nylon', 30, 600, 68000, '레버 드랙 릴에 감는 굵은 모노 30호. 눈다랑어 · 청새치급.'),
  monoBig('line_ny_troll_50_600', '펜슨 트롤링 모노', 'item_line_ishidai', '원줄 스풀', 'nylon', 50, 600, 96000, '50호 600m. 50W · 80W 릴에 감아 100kg이 넘는 고기를 버틴다.'),
  // ── 쇼크리더 ──
  monoBig('leader_ny_shock_20_50', '솔라인 나일론 쇼크리더', 'item_line_shock_nylon', '목줄 스풀', 'nylon', 20, 50, 18000, '합사 4호와 세기가 같은 쇼크리더. 방어 · 부시리.'),
  monoBig('leader_ny_shock_30_50', '솔라인 나일론 쇼크리더', 'item_line_shock_nylon', '목줄 스풀', 'nylon', 30, 50, 22000, '합사 6호와 세기가 같다. 대부시리 · 잿방어.'),
  monoBig('leader_ny_shock_40_50', '솔라인 나일론 쇼크리더', 'item_line_shock_nylon', '목줄 스풀', 'nylon', 40, 50, 26000, '합사 8호와 세기가 같다. 참다랑어 캐스팅의 표준 리더.'),
  monoBig('leader_ny_shock_50_30', '솔라인 나일론 쇼크리더', 'item_line_shock_nylon', '목줄 스풀', 'nylon', 50, 30, 24000, '합사 10호와 세기가 같다.'),
  monoBig('leader_ny_shock_60_30', '솔라인 나일론 쇼크리더', 'item_line_shock_nylon', '목줄 스풀', 'nylon', 60, 30, 28000, '합사 12호와 세기가 같은 가장 굵은 리더.'),
  monoBig('leader_fc_big_12_50', '바리보스 카본 쇼크리더', 'item_line_shock_fluoro', '목줄 스풀', 'fluorocarbon', 12, 50, 28000, '여에 쓸려도 잘 버티는 굵은 카본. 대물 참돔 · 부시리 갯바위.'),
  monoBig('leader_fc_big_16_50', '바리보스 카본 쇼크리더', 'item_line_shock_fluoro', '목줄 스풀', 'fluorocarbon', 16, 50, 34000, '돌돔 목줄로 쓰는 굵은 카본 16호 — 이빨과 여에 강하다.'),
  monoBig('leader_fc_big_24_30', '바리보스 카본 쇼크리더', 'item_line_shock_fluoro', '목줄 스풀', 'fluorocarbon', 24, 30, 36000, '지깅 리더. 바닥의 큰 잿방어가 여로 박아도 버틴다.'),
  monoBig('leader_fc_big_40_30', '바리보스 카본 쇼크리더', 'item_line_shock_fluoro', '목줄 스풀', 'fluorocarbon', 40, 30, 52000, '합사 8호와 세기가 같은 굵은 카본. 황새치의 긴 부리에 쓸려도 버틴다.'),
  // ── 바늘 ──
  { id: 'hook_ishidai_16', name: '돌돔 바늘 16호', icon: '', iconTexture: 'item_hook_ishidai', category: 'tackle', subCategory: '바늘/훅', basePrice: 900, price: 5400, packQty: 5, maxPerPurchase: 5, equippable: false, desc: '굵고 짧은 돌돔 바늘. 성게 · 게를 꿰고, 이빨에 물려도 펴지지 않는다. 한 봉지에 5개.' },
  { id: 'hook_tuna_circle', name: '참치 서클 훅 12/0', icon: '', iconTexture: 'item_hook_tuna', category: 'tackle', subCategory: '바늘/훅', basePrice: 2500, price: 9000, packQty: 3, maxPerPurchase: 5, equippable: false, desc: '끝이 안으로 말린 굵은 바늘. 산 미끼 · 생선 살을 꿰어 다랑어 · 새치를 건다. 한 봉지에 3개.' },
  // ── 큰 루어 ──
  ...['lure_jig_big_150', 'lure_jig_big_200', 'lure_jig_big_300', 'lure_pencil_80', 'lure_pencil_120', 'lure_popper_100', 'lure_popper_150', 'lure_troll_skirt_180'].map(bigLureEntry),
];
const BIG_GAME_TACKLE_IDS = new Set(BIG_GAME_TACKLE.map((e) => e.id));

/**
 * 324차 — 줄이 닳는 빠르기(만든 곳 · 짜임). 1 = 보통. 아이템에 저장하지 않고 id로 본다(구세이브 백필 불필요).
 * 8합사는 겉이 매끈해 가이드를 덜 긁는다.
 */
const LINE_WEAR_MULT: Array<[RegExp, number]> = [
  [/^line_pe_sol_/, 0.8], [/^line_pe_bari_/, 0.85], [/^line_pe_off_am_/, 1.1],
  [/^leader_fc_big_/, 0.9],
];
export function lineWearMultOf(id: string): number {
  const base = itemBaseId(id);
  return LINE_WEAR_MULT.find(([re]) => re.test(base))?.[1] ?? 1;
}

/**
 * 324차 — 바늘이 버티는 힘(kg). 줄 · 드랙이 이보다 세면 큰 고기 앞에서 바늘이 먼저 펴진다.
 * 가는 줄 채비(목줄 8호 이하 · 드랙 12kg 이하)에는 걸리지 않는다 — 굵은 줄에 작은 바늘을 묶었을 때만의 일이다.
 */
export function hookStrengthKgOf(item: { id: string; name: string } | null | undefined): number {
  if (!item) return Infinity;
  const base = itemBaseId(item.id);
  if (base === 'hook_tuna_circle') return 200;
  if (base === 'hook_ishidai_16') return 60;
  if (/트레블/.test(item.name)) return 25;
  if (/서클|참치/.test(item.name)) return 200;
  if (/돌돔/.test(item.name)) return 60;
  return 15;   // 감성돔 바늘 등 작은 바늘
}

/** 272차 — 묶음 판매 항목의 한 묶음 개수(없으면 1) · 진열 이름 꼬리 「(10개입)」 */
export const packQtyOf = (e: Pick<ShopEntry, 'packQty'>): number => Math.max(1, Math.round(e.packQty ?? 1));
export const packLabelOf = (e: Pick<ShopEntry, 'packQty'>): string => (packQtyOf(e) > 1 ? ` (${packQtyOf(e)}개입)` : '');
/** 묶음 값 = 한 개 기준가 × 묶음 수 × 1.2(가게 마진) — 100원 단위 */
const packShopPrice = (unit: number, qty: number): number => Math.max(100, Math.round(unit * qty * 1.2 / 100) * 100);

/** 무게추 봉돌 id → 상점 판매 항목 (채비 코너) — 272차 묶음(고리 · 구멍 6개 · 묶음추 4개 — core `SINKER_PACK_QTY`) */
function sinkerShopEntry(id: string): ShopEntry {
  const s = WEIGHT_SINKER_DB.find((x) => x.id === id)!;
  return {
    id: s.id, name: `${s.nameKo} (${s.weightG}g)`, icon: '', iconTexture: s.kind === 'ring' ? 'sinker_ring' : s.kind === 'hole' ? 'sinker_pillar' : s.kind === 'bundle' ? 'sinker_bundle' : undefined,
    category: 'tackle', subCategory: '채비 부속', basePrice: s.price,
    price: packShopPrice(s.price, s.packQty), packQty: s.packQty, maxPerPurchase: 5, equippable: false,
    // 236차 — 3호(11g)는 찌낚시대 · 민물대로 던지는 가벼운 처박기 원투용(프롤로그 첫 장보기)
    desc: s.ho <= 5
      ? `${s.brand} ${s.ho}호 가벼운 원투 봉돌. 찌낚시대 · 민물대로도 던질 수 있는 무게.${s.kind === 'hole' ? ' 이물감↓(예신 피드백 +15%).' : ''}`
      : `${s.brand} ${s.ho}호 원투 메인 싱커.${s.kind === 'hole' ? ' 이물감↓(예신 피드백 +15%).' : s.kind === 'bundle' ? ' 바람을 많이 받아 덜 날아간다.' : ''}`,
    sinkerKind: s.kind, sinkerWeightG: s.weightG, sinkerHo: s.ho,
  };
}

/**
 * 조합 사무 코너 (127차) — **조업 재교육 이수증** = 스킬 리스펙.
 * 아이콘은 이모지가 아니라 **짧은 한글 라벨**(AGENTS §4 「UI 특수문자·이모지 금지」).
 */
const GUILD_CORNER: ShopEntry[] = [
  {
    id: 'inv_skill_reset', name: '조업 재교육 이수증', icon: '', iconTexture: 'art_certificate',
    category: 'etc', subCategory: '증서', basePrice: 160000,
    price: 200000, maxPerPurchase: 2, equippable: false, skillReset: true,
    desc: '조합 재교육 과정 수료증. 사용하면 지금까지 찍은 스킬 포인트를 전부 되돌려 받는다.',
  },
];

/** 194차 — 타이라바 헤드 무게 라인업 (g) */
/**
 * 196차 — 카드 채비 라인업(사용자 제공 포장 사진 2장 · 단수 3~7단).
 *
 * - **전갱이 카드 채비**(녹색 깃): 반짝이 깃(`cardFlasher`) — 미끼 없이도 전갱이가 작은 멸치로 보고 덤빈다.
 *   가지 간격 0.5m · 가벼운 봉돌. 대상 어종 전갱이 가중 +30%.
 * - **열기 카드 채비**(빨간 깃): 깃이 있지만 열기는 미끼(크릴·오징어살)를 끼워야 제대로 문다 → 미끼 채비.
 *   가지 간격 0.3m · 깊은 바닥용 무거운 봉돌. 대상 어종 열기 가중 +30%.
 *
 * id는 193차 세이브 호환을 위해 `inv_card_flasher_N`(전갱이) · `inv_card_plain_N`(열기) 규칙을 잇는다
 * (구 「반짝이 3·5단」 → 전갱이 3·5단, 구 「민바늘 7단」 → 열기 7단 — 로드 때 이름·그림을 바꿔 준다).
 */
export const CARD_RIG_HOOK_RANGE = [3, 4, 5, 6, 7] as const;
const CARD_JEONGAENGI_WEIGHT_G: Record<number, number> = { 3: 38, 4: 42, 5: 45, 6: 52, 7: 60 };
const CARD_YEOLGI_WEIGHT_G: Record<number, number> = { 3: 45, 4: 52, 5: 60, 6: 68, 7: 75 };

function cardRigEntry(kind: 'jeongaengi' | 'yeolgi', hooks: number): ShopEntry {
  const flasher = kind === 'jeongaengi';
  const basePrice = (flasher ? 3000 : 3500) + (hooks - 3) * 500;
  return {
    id: flasher ? `inv_card_flasher_${hooks}` : `inv_card_plain_${hooks}`,
    name: `${flasher ? '전갱이' : '열기'} 카드 채비 ${hooks}단`,
    icon: '', iconTexture: flasher ? 'card_rig_jeongaengi' : 'card_rig_yeolgi',
    category: 'tackle', subCategory: '채비 부속', basePrice, price: Math.round(basePrice * 1.2 / 100) * 100,
    maxPerPurchase: 10, equippable: false, rigPart: 'card_rig', kitHooks: hooks, cardFlasher: flasher,
    cardTarget: flasher ? 'horse_mackerel' : 'red_snapper_rockfish',
    sinkerWeightG: (flasher ? CARD_JEONGAENGI_WEIGHT_G : CARD_YEOLGI_WEIGHT_G)[hooks],
    desc: flasher
      ? `녹색 반짝이 깃 가지바늘 ${hooks}단 — 미끼 없이도 전갱이가 문다. 미끼를 끼우면 고등어·잡어도 붙는다.`
      : `빨간 깃 가지바늘 ${hooks}단 — 단마다 크릴·오징어살을 끼워 깊은 바닥의 열기 떼를 노린다.`,
  };
}

export const CARD_RIG_ENTRIES: ShopEntry[] = [
  ...CARD_RIG_HOOK_RANGE.map((n) => cardRigEntry('jeongaengi', n)),
  ...CARD_RIG_HOOK_RANGE.map((n) => cardRigEntry('yeolgi', n)),
];

const TAIRABA_HEAD_WEIGHTS = [40, 60, 80, 100, 120, 150, 180, 200] as const;

/** 타이라바 헤드 상점 항목 — 무게가 수심·조류 운용을 정한다 */
function tairabaHeadEntry(g: number): ShopEntry {
  const basePrice = Math.round((4500 + 60 * g) / 100) * 100;
  const use = g <= 60 ? '얕은 수심·약한 조류.' : g <= 100 ? '중간 수심의 표준.' : g <= 150 ? '깊은 수심·센 조류.' : '대심도·급류.';
  return {
    id: `inv_tairaba_head_${g}`, name: `타이라바 헤드 ${g}g`, icon: '', iconTexture: 'tairaba_head_red',
    category: 'tackle', subCategory: '채비 부속', basePrice, price: Math.round(basePrice * 1.2 / 100) * 100,
    maxPerPurchase: 5, equippable: false, rigPart: 'tairaba_head', sinkerWeightG: g,
    desc: `참돔 러버지그 헤드(유동식). ${use}`,
  };
}

/** 직판장 채비 코너 — 무게추 봉돌(대표 호수) + 찌 + 좁쌀봉돌 + **줄·바늘 소모품**(116차) */
const TACKLE_CORNER: ShopEntry[] = [
  // 줄·바늘은 줄터짐/밑걸림으로 잃는 소모품인데 어디서도 다시 살 수 없었다(외부 테스터 — 목줄을 잃고
  //   채비를 못 채움). 호수 → 인장강도는 core `rules/LineStrength.ts`(281 — 모노 1.8kg ≈ 4lb/호 · PE 9kg ≈ 20lb/호 · 표시 lb도 같은 표).
  { id: 'inv_pe1',      name: 'AMSTRONG 합사 원줄 1호 · 150m', icon: '', iconTexture: 'item_line_pe', category: 'tackle', subCategory: '원줄 스풀', basePrice: 18000, price: 21000, maxPerPurchase: 3, equippable: false, lineMaterial: 'pe_braid', lineForm: 'sinking', lineLengthM: 150, lineNo: 1, lineDiameterMm: 0.165, lineStrengthLb: 20, desc: 'SAISO AMSTRONG 합사 원줄. 직경 0.165mm · 인장 20lb.' },
  // 236차 — 값싼 나일론 원줄(처박기 원투 · 찌낚시 원줄). 프롤로그 첫 장보기가 합사 대신 이걸 살 수 있게
  { id: 'shop_nylon3_main', name: 'AMSTRONG 나일론 원줄 3호 · 150m', icon: '', iconTexture: 'line_spool_saiso', category: 'tackle', subCategory: '원줄 스풀', basePrice: 5000, price: 6000, maxPerPurchase: 3, equippable: false, lineMaterial: 'nylon', lineForm: 'float', lineLengthM: 150, lineNo: 3, lineDiameterMm: 0.285, lineStrengthLb: 12, desc: '값싼 나일론 원줄. 늘어나는 성질이 충격을 받아 줘 가벼운 원투 · 찌낚시 원줄로 무난하다. 직경 0.285mm · 인장 12lb.' },
  { id: 'inv_carbon15', name: 'AMSTRONG 카본 목줄 3호 · 150m', icon: '', iconTexture: 'item_line_leader', category: 'tackle', subCategory: '목줄 스풀', basePrice: 9000, price: 10500, maxPerPurchase: 5, equippable: false, lineMaterial: 'fluorocarbon', lineForm: 'suspend', lineLengthM: 150, lineNo: 3, lineDiameterMm: 0.285, lineStrengthLb: 12, desc: '카본 쇼크리더. 직경 0.285mm · 인장 12lb · 나일론보다 강하고 합사보다 쓸림에 유리한 목줄.' },
  { id: 'inv_nylon2',   name: 'AMSTRONG 나일론 목줄 2호 · 200m', icon: '', iconTexture: 'item_line_leader', category: 'tackle', subCategory: '목줄 스풀', basePrice: 6000, price: 7000, maxPerPurchase: 5, equippable: false, lineMaterial: 'nylon', lineForm: 'float', lineLengthM: 200, lineNo: 2, lineDiameterMm: 0.235, lineStrengthLb: 8, desc: '나일론 모노라인. 신축성과 쓸림 내성이 있어 찌낚시에 적합.' },
  // 256차 — 「카본 목줄 3호 · 150m」를 `shop_carbon3`(14,000원)로 한 번 더 팔던 줄을 뺐다 — 같은 물건이 위 `inv_carbon15`(10,500원)로 이미 있다
  // 272차 — 바늘 · 좁쌀봉돌 · 도래 · 반달구슬은 묶음으로 판다(packQty) — price = 묶음 값 · basePrice = 한 개 값
  { id: 'inv_chinu3',   name: '감성돔 바늘 3호',   icon: '', iconTexture: 'item_hook_chinu', category: 'tackle', subCategory: '바늘/훅',   basePrice: 300,   price: 3500,  packQty: 10, maxPerPurchase: 5, equippable: false, desc: '범용 바늘 (미끼 채비). 한 봉지에 10개.' },
  // 272(2) — 트레블 훅은 시작 아이템뿐이라 잃으면 살 곳이 없었다 → 직판장 3개입(사용자 「트레블 훅은 3개씩으로」)
  { id: 'inv_treble',   name: '루어용 트레블 훅',   icon: '', iconTexture: 'item_treble', category: 'tackle', subCategory: '바늘/훅',   basePrice: 900,   price: 3200,  packQty: 3,  maxPerPurchase: 5, equippable: false, desc: '루어의 바늘을 갈아 끼우는 세 갈래 바늘. 한 봉지에 3개.' },
  ...['inv_sinker_ring_3', 'inv_sinker_hole_3', 'inv_sinker_ring_20', 'inv_sinker_ring_25', 'inv_sinker_hole_15', 'inv_sinker_hole_20',
    'inv_sinker_hole_25', 'inv_sinker_bundle_25'].map(sinkerShopEntry),
  { id: 'inv_float08', name: '구멍찌 0.8호', icon: '', iconTexture: 'float_hole', category: 'tackle', subCategory: '채비 부속', basePrice: 8000, price: 9000, maxPerPurchase: 10, equippable: false, desc: '얕은 수심·약한 조류용 저부력 구멍찌.', floatBuoyG: 8 },
  // 256차 — 1.0호도 0.8호처럼 시작 아이템 id를 판다(`shop_float10`은 옛 id)
  { id: 'inv_float10', name: '구멍찌 1.0호', icon: '', iconTexture: 'float_hole', category: 'tackle', subCategory: '채비 부속', basePrice: 8500, price: 9500, maxPerPurchase: 10, equippable: false, desc: '중간 수심·조류용 구멍찌.', floatBuoyG: 10 },
  { id: 'shop_float15', name: '구멍찌 1.5호', icon: '', iconTexture: 'float_hole', category: 'tackle', subCategory: '채비 부속', basePrice: 9000, price: 10000, maxPerPurchase: 10, equippable: false, desc: '깊은 수심·센 조류용 고부력 구멍찌.', floatBuoyG: 15 },
  { id: 'inv_subfloat_2b', name: '수중찌 -2B', icon: '', iconTexture: 'subfloat_light', category: 'tackle', subCategory: '채비 부속', basePrice: 5200, price: 6200, maxPerPurchase: 10, equippable: false, desc: '작은 부력 보정용 고무 수중찌.', floatBuoyG: -2 },
  { id: 'inv_subfloat_20', name: '수중찌 -2.0', icon: '', iconTexture: 'subfloat_heavy', category: 'tackle', subCategory: '채비 부속', basePrice: 6800, price: 7800, maxPerPurchase: 10, equippable: false, desc: '2.0호 구멍찌에 맞춘 금속 수중찌.', floatBuoyG: -20 },
  { id: 'inv_subfloat', name: '수중찌 -0.8호', icon: '', iconTexture: 'subfloat_heavy', category: 'tackle', subCategory: '채비 부속', basePrice: 6000, price: 7000, maxPerPurchase: 10, equippable: false, desc: '부력찌 아래에 다는 침력체.', floatBuoyG: -8 },
  { id: 'inv_sinkerG2', name: '좁쌀봉돌 G2', icon: '', iconTexture: 'splitshot', category: 'tackle', subCategory: '채비 부속', basePrice: 100, price: 2500, packQty: 20, maxPerPurchase: 5, equippable: false, desc: '찌낚시 목줄 미세 조정용 좁쌀 봉돌. 한 통에 20개.' },
  { id: 'inv_swivel', name: '핀 도래 8호', icon: '', iconTexture: 'swivel', category: 'tackle', subCategory: '채비 부속', basePrice: 250, price: 3000, packQty: 10, maxPerPurchase: 5, equippable: false, rigPart: 'swivel_snap', desc: '핀(스냅)이 달린 도래 — 묶음추·타이라바 같은 간편 채비를 걸고 뺀다. 한 봉지에 10개.' },
  // 192차 — 채비 모딩: 바렐 도래 · 타이라바 조립 부품(헤드 60/80/100g · 스커트 · 넥타이)
  // 196차 — 열기(빨간 깃)·전갱이(녹색 깃) 카드 채비 3~7단 — 사용자 제공 포장 사진(tools/gen_card_rig_icons.py)
  ...CARD_RIG_ENTRIES,
  { id: 'inv_swivel_barrel', name: '바렐 도래 6호', icon: '', iconTexture: 'swivel_barrel', category: 'tackle', subCategory: '채비 부속', basePrice: 180, price: 2200, packQty: 10, maxPerPurchase: 5, equippable: false, rigPart: 'swivel_plain', desc: '통 모양 몸통의 일반 도래 — 원줄과 목줄의 꼬임을 줄인다. 한 봉지에 10개.' },
// 194차 — 헤드 무게별 라인업(40~200g · 사용자 참고 이미지). 그림은 하나 — 크기는 ItemIcon.iconWeightScale이 무게로 조절
  ...TAIRABA_HEAD_WEIGHTS.map(tairabaHeadEntry),
  { id: 'inv_tairaba_skirt_red', name: '타이라바 스커트 (빨강)', icon: '', iconTexture: 'tairaba_skirt_red', category: 'tackle', subCategory: '채비 부속', basePrice: 3500, price: 4200, maxPerPurchase: 10, equippable: false, rigPart: 'tairaba_skirt', desc: '헤드 뒤에 다는 고무 스커트 — 새우·게 다리처럼 흔들린다.' },
  { id: 'inv_tairaba_necktie_orange', name: '타이라바 넥타이 (주황)', icon: '', iconTexture: 'tairaba_necktie_orange', category: 'tackle', subCategory: '채비 부속', basePrice: 2500, price: 3000, maxPerPurchase: 10, equippable: false, rigPart: 'tairaba_necktie', desc: '길게 늘어뜨린 넥타이 — 등속 릴링에서 꼬리처럼 흐른다.' },
  // 272(2) — 쿠션고무도 묶음(5개입 — 사용자 「쿠션고무도 묶음으로」)
  { id: 'inv_cushion_bell', name: '종형 쿠션고무 2호', icon: '', iconTexture: 'cushion_bell', category: 'tackle', subCategory: '채비 부속', basePrice: 250, price: 1500, packQty: 5, maxPerPurchase: 5, equippable: false, desc: '찌·채비 충격을 흡수하는 종형 쿠션고무. 한 봉지에 5개.' },
  { id: 'inv_cushion_round', name: '원형 쿠션고무 2호', icon: '', iconTexture: 'cushion_round', category: 'tackle', subCategory: '채비 부속', basePrice: 250, price: 1500, packQty: 5, maxPerPurchase: 5, equippable: false, desc: '찌·채비 충격을 흡수하는 원형 쿠션고무. 한 봉지에 5개.' },
  { id: 'inv_bead_halfmoon', name: '반달구슬 3호', icon: '', iconTexture: 'bead_halfmoon', category: 'tackle', subCategory: '채비 부속', basePrice: 90, price: 1800, packQty: 16, maxPerPurchase: 5, equippable: false, desc: '채비 위치를 고정하는 반달구슬. 한 팩에 16개.' },
  // 324차 — 큰 고기용 줄 · 쇼크리더 · 바늘 · 루어
  ...BIG_GAME_TACKLE,
];

/**
 * 373 C 뜰채 · 갸프 — 세 등급(보급 · 중급 · 고급) · 세 가게(낚시용품점 = 전부 · 직판장 = 보급 · 중급 · 사이소 = 보급).
 * 제원은 core `LANDING_NETS` · `GAFFS`. 허리 칸에 차면 1인칭에서 곧바로 꺼내고, 가방에만 있으면 꺼내는 데 시간이 든다.
 */
const LANDING_DESC: Record<LandingGrade, string> = {
  basic: '알루미늄 자루 · 나일론 그물. 가볍고 빠르지만 바늘이 엉키고 이빨 고기에 잘 찢긴다.',
  mid: '카본 자루 · 고무 그물. 바늘이 덜 엉키고 덜 찢긴다.',
  high: '고탄성 카본 자루 · 고무 그물. 가볍고 단단해 무거운 고기도 버틴다.',
};
function landingEntries(grades: readonly LandingGrade[]): ShopEntry[] {
  const nets: ShopEntry[] = LANDING_NETS.filter((n) => grades.includes(n.grade)).map((n) => ({
    id: n.id, name: n.nameKo, icon: '', iconTexture: 'art_landing_net', category: 'gear' as const, subCategory: '손도구',
    basePrice: Math.round(n.price * 0.83 / 1000) * 1000, price: n.price, maxPerPurchase: 1, equippable: true, tool: 'net' as const,
    netReachM: n.poleM, netHoopCm: n.hoopCm,
    desc: `자루 ${n.poleM}m는 발판에서 수면까지 닿는 높이, 테 ${n.hoopCm}cm는 담을 수 있는 고기 크기. ${LANDING_DESC[n.grade]}`,
  }));
  const gaffs: ShopEntry[] = GAFFS.filter((g) => grades.includes(g.grade)).map((g) => ({
    id: g.id, name: g.nameKo, icon: '', iconTexture: 'art_gaff', category: 'gear' as const, subCategory: '손도구',
    basePrice: Math.round(g.price * 0.83 / 1000) * 1000, price: g.price, maxPerPurchase: 1, equippable: true, tool: 'gaff' as const,
    desc: `뜰채에 안 드는 큰 고기를 찍어 올리는 갈고리. 자루 ${g.poleM}m. 찍힌 자리에 상처가 남아 값이 내린다.`,
  }));
  return [...nets, ...gaffs];
}
/** 405 밑밥 주걱 — 밑밥통에 꽂아 둔다(가방에 있으면 거리에 맞는 것을 저절로 고른다). 제원은 core `CHUM_SCOOPS` */
const CHUM_SCOOP_DESC: Record<string, string> = {
  inv_chum_scoop_long: '가는 카본 자루 끝에 작은 컵. 겨눈 자리에 모아 던지고, 자루가 긴 만큼 조금 더 멀리 간다.',
  inv_chum_scoop_cup: '깊은 원통 컵에 두 주걱을 떠 단단히 감싼다. 세게 멀리 던져도 덩이째 간다.',
};
function chumScoopEntries(ids: readonly string[]): ShopEntry[] {
  return CHUM_SCOOPS.filter((s) => ids.includes(s.id)).map((s) => ({
    id: s.id, name: s.nameKo, icon: '', iconTexture: `px:it_${s.id.replace(/^inv_/, '')}`, category: 'gear' as const, subCategory: '손도구',
    basePrice: Math.round(s.priceWon * 0.83 / 1000) * 1000, price: s.priceWon, maxPerPurchase: 1, equippable: false, weightG: s.weightG,
    desc: CHUM_SCOOP_DESC[s.id] ?? '',
  }));
}
const CHUM_SCOOP_ALL = chumScoopEntries(['inv_chum_scoop_long', 'inv_chum_scoop_cup']);
const CHUM_SCOOP_MARKET = chumScoopEntries(['inv_chum_scoop_long']);
const LANDING_ALL = landingEntries(['basic', 'mid', 'high']);
const LANDING_MARKET = landingEntries(['basic', 'mid']);
const LANDING_DAILY = landingEntries(['basic']);

/** 직판장 채집·통발 코너 (121차) — 시행령 허용 도구(집게·갈고리·통발) + 헤드랜턴. 통발은 아이템 소유·설치 소모·수거 반환 */
const FORAGE_CORNER: ShopEntry[] = [
  { id: 'inv_headlamp', name: '헤드랜턴 (800lm)', icon: '', iconTexture: 'art_headlamp', category: 'etc', subCategory: '해루질 도구', basePrice: 25000, price: 28000, maxPerPurchase: 1, equippable: false, lampLumens: 800, desc: '야간 채집 필수 — 루멘이 발견 반경. 100lm당 약 0.55타일.' },
  { id: 'inv_tongs',    name: '채집 집게',        icon: '', iconTexture: 'art_tongs', category: 'etc', subCategory: '해루질 도구', basePrice: 8000,  price: 9500,  maxPerPurchase: 1, equippable: false, forageTool: 'tongs', desc: '소라·홍합·성게·해삼. 맨손으로 성게를 집으면 가시에 찔린다.' },
  { id: 'inv_gaff',     name: '채집 갈고리',      icon: '', iconTexture: 'art_gaff', category: 'etc', subCategory: '해루질 도구', basePrice: 12000, price: 14000, maxPerPurchase: 1, equippable: false, forageTool: 'gaff', desc: '바위틈 문어·전복. 뜰채보다 문어를 덜 놓친다.' },
  // 224차 — 얕은 물 해루질(사용자 지시 「물에 사는 생물은 장화를 신고 들어가도록」) · 갯지렁이 파기 · 손 보호
  { id: 'inv_boots_wading', name: '해루질 장화', icon: '', iconTexture: 'art_boots_wading', category: 'gear', subCategory: '신발', basePrice: 22000, price: 26000, maxPerPurchase: 1, equippable: true, wading: true,
    desc: '무릎까지 오는 고무 장화. 신으면 모래·자갈·갯바위가 바다와 만나는 물가의 얕은 물(1m 미만) 한 칸까지 걸어 들어갈 수 있다.' },
  { id: 'inv_rake', name: '갯지렁이 갈퀴', icon: '', iconTexture: 'art_rake', category: 'etc', subCategory: '해루질 도구', basePrice: 6000, price: 7000, maxPerPurchase: 1, equippable: false, forageTool: 'rake',
    desc: '세 발 갈퀴. 삽처럼 몸을 끊지 않고 펄·모래를 긁어 뒤집는다 — 갯지렁이 · 조개 파기.' },
  { id: 'inv_gloves_rubber', name: '해루질 고무장갑', icon: '', iconTexture: 'art_gloves_rubber', category: 'gear', subCategory: '장갑', basePrice: 5000, price: 6000, maxPerPurchase: 2, equippable: true,
    desc: '두꺼운 고무장갑. 굴 껍데기 · 게 집게 · 성게 가시에 덜 다친다.' },
  // 207차 — 원투 거치대(삼발이). 봉돌이 바닥에 안착하면 1인칭 「거치하기」로 걸어 두고 자리를 떠날 수 있다
  { id: 'shop_rod_holder', name: '원투 거치대 (삼발이)', icon: '', iconTexture: 'art_rod_holder', category: 'etc', subCategory: '낚시도구', basePrice: 16000, price: 19000, maxPerPurchase: 3, equippable: false, desc: '원투 낚싯대를 걸어 두는 삼발이 받침. 봉돌을 바닥에 내려 두고 기다리는 동안 초릿대 끝으로 입질을 본다.' },
  // 209차 — 용도별 낚싯대 14자루 · 릴 6개(제원은 core `RodCatalog` — id로 조회). 그림은 릴 종류로 가른다:
  //  스피닝대 = item_spinning_rod · 베이트대 = item_bait_rod (사이소 민물대가 베이트대 그림을 쓰던 것도 정정)
  //  249차 — 대 종류(원투 · 쇼어지깅 · 라이트 · 에깅 · 구멍치기 · 싸구려 짧은 대)마다 제 그림(`rodArtKey`) · 릴도 종류별(`reelArtKey`)
  // 324차 — 큰 고기용 대 20 · 릴 20도 같은 길로 판다(직판장 · 낚시용품점)
  ...[...ROD_SHOP, ...BIG_GAME_ROD_SHOP].map((r): ShopEntry => ({
    id: r.id, name: r.nameKo, icon: '', iconTexture: rodArtKey(r.id, r.nameKo),
    category: 'gear', subCategory: '손도구', basePrice: Math.round(r.priceWon * 0.85 / 1000) * 1000, price: r.priceWon,
    maxPerPurchase: 3, equippable: true, tool: 'rod', desc: r.descKo,
  })),
  ...[...REEL_SHOP, ...BIG_GAME_REEL_SHOP].map((r): ShopEntry => ({
    id: r.id, name: r.nameKo, icon: '', iconTexture: reelArtKey(r.id, r.nameKo),
    category: 'gear', subCategory: '릴', basePrice: Math.round(r.priceWon * 0.85 / 1000) * 1000, price: r.priceWon,
    maxPerPurchase: 3, equippable: true, desc: r.descKo,
  })),
  ...TRAP_DATABASE.map((t): ShopEntry => ({
    id: `inv_trap_${t.id}`, name: t.nameKo, icon: '', iconTexture: `art_${t.id}`, category: 'etc', subCategory: '통발',
    basePrice: Math.round(t.priceWon * 0.8), price: t.priceWon, maxPerPurchase: 3, equippable: false, trapSpecId: t.id,
    desc: `${t.licenseTier === 'advanced' ? '심화 면허 필요. ' : ''}용량 ${(t.maxCapacityG / 1000).toFixed(1)}kg · 미끼 ${t.baitDurationHours}h · 최대 수심 ${t.maxDepthM}m.`,
  })),
];

/**
 * 254차 — 인물 가게만 들이는 귀한 물건(손으로 깎은 찌 등). 늘 있지 않고 들어오는 날에만 진열한다(열흘에 나흘꼴).
 * 이야기의 결말이 가게 조건을 바꾼다 — `rare: 'more'` = 늘 진열 · `rare: 'none'` = 더는 들이지 않는다(`StoryStore.shopTermsOf`).
 * 인물 가게 = 대화창 「물건을 볼 수 있을까요?」로 여는 `<지역>:npc:<인물 id>` 가게(그 사람의 `shopId` 카탈로그 + 이 목록).
 */
const JOINT_FLOAT: ShopEntry = {
  id: 'shop_float_joint', name: '문차 합작 찌 1.0호', icon: '', iconTexture: 'float_hole', category: 'tackle', subCategory: '채비 부속',
  basePrice: 20000, price: 24000, maxPerPurchase: 2, equippable: false, stockMult: 0.4, unlockKey: 'n24_joint_float', floatBuoyG: 10,
  desc: '찌톱은 문필구, 몸통은 차영배. 길 하나를 사이에 둔 두 가게가 같이 깎는다. 파도 속에서도 고개를 들고, 입질에 바로 잠긴다.',
};
export const NPC_SHOP_EXTRAS: Record<string, ShopEntry[]> = {
  mun_pilgu: [
    { id: 'shop_float_mun', name: '문찌 1.0호 (오동 손찌)', icon: '', iconTexture: 'float_hole', category: 'tackle', subCategory: '채비 부속',
      basePrice: 15000, price: 18000, maxPerPurchase: 3, equippable: false, stockMult: 0.4, floatBuoyG: 10,
      desc: '삼 년 말린 오동나무를 손으로 깎은 구멍찌. 찌톱이 굵어 파도 속에서도 고개를 든다.' },
    { id: 'shop_float_mun05', name: '문찌 0.5호 (저부력 손찌)', icon: '', iconTexture: 'float_hole', category: 'tackle', subCategory: '채비 부속',
      basePrice: 14000, price: 17000, maxPerPurchase: 3, equippable: false, stockMult: 0.4, floatBuoyG: 5,
      desc: '얕은 물 · 예민한 입질에 쓰는 저부력 손찌. 직판장에는 없는 호수다.' },
    JOINT_FLOAT,
  ],
  cha_yeongbae: [
    { id: 'shop_float_cha', name: '영배 손찌 1.0호 (물방울 몸통)', icon: '', iconTexture: 'float_hole', category: 'tackle', subCategory: '채비 부속',
      basePrice: 13000, price: 16000, maxPerPurchase: 3, equippable: false, stockMult: 0.4, floatBuoyG: 10,
      desc: '차영배가 직접 깎은 물방울 몸통 찌. 공장 몸통과 달리 파도에 눕지 않는다.' },
    { id: 'shop_float_cha20', name: '영배 원투 막대찌 2.0호', icon: '', iconTexture: 'float_hole', category: 'tackle', subCategory: '채비 부속',
      basePrice: 8000, price: 9500, maxPerPurchase: 5, equippable: false, stockMult: 0.6, floatBuoyG: 20,
      desc: '길쭉한 막대 몸통의 고부력 찌. 센 조류 · 먼 거리에서도 잘 보인다. 직판장에는 없는 호수다.' },
    JOINT_FLOAT,
  ],
};
/** 인물 가게 이름(도감 「파는 곳」) */
export const NPC_SHOP_LABEL: Record<string, string> = { mun_pilgu: '필구 찌방', cha_yeongbae: '영배 낚시' };

/**
 * 회칼 네 자루(301차 — 정의 하나를 여러 가게가 나눠 쓴다: 「한 물건 = 한 정의」).
 * 식자재마트 = 막칼 · 회칼 · 장인 야나기바(+ 해금 장인 단조) / 편의점 = 막칼 · 회칼 / 사이소 = 보급형 · 장인 야나기바.
 * 등급 · 수율은 core `KNIFE_SPECS`가 정본 — 여기 `desc`의 수율은 그 값을 옮겨 쓴 것.
 */
const KNIFE_UTILITY: ShopEntry = { id: 'knife_utility',  name: '범용 막칼',        icon: '', iconTexture: 'art_knife_utility', category: 'etc', subCategory: '조리도구', basePrice: 12000, price: 15000, maxPerPurchase: 1, equippable: true, tool: 'knife', desc: '손질은 되나 낭비가 많은 막칼 (수율 0.85).' };
const KNIFE_SASHIMI: ShopEntry = { id: 'knife_sashimi',  name: '회칼 (사시미)',    icon: '', iconTexture: 'art_knife_sashimi', category: 'etc', subCategory: '조리도구', basePrice: 38000, price: 45000, maxPerPurchase: 1, equippable: true, tool: 'knife', desc: '표준 사시미 칼 — 회뜨기·회썰기 가능 (수율 1.0).' };
const KNIFE_YANAGIBA: ShopEntry = { id: 'knife_yanagiba', name: '장인 야나기바',    icon: '', iconTexture: 'art_knife_yanagiba', category: 'etc', subCategory: '조리도구', basePrice: 120000, price: 150000, maxPerPurchase: 1, equippable: true, tool: 'knife', desc: '얇게 많이 뜨는 장인 야나기바 (수율 1.10 + 등급 보너스).' };
const KNIFE_YANAGIBA_BASIC: ShopEntry = { id: 'knife_yanagiba_basic', name: '야나기바 (보급형)', icon: '', iconTexture: 'art_knife_yanagiba', category: 'etc', subCategory: '조리도구', basePrice: 52000, price: 65000, maxPerPurchase: 1, equippable: true, tool: 'knife', desc: '생활용품점 진열대의 보급형 야나기바. 장인 칼만큼 얇게는 못 떠도 회칼보다 길고 날이 섰다 (수율 1.05 + 등급 보너스).' };
/** 301차 — 사이소 초보 기본 채비 한 벌: 직판장 채비 코너의 같은 객체(목줄 · 바늘 묶음 · 고리 · 구멍봉돌 3호 · 좁쌀봉돌 · 도래 · 구멍찌 0.8호) */
/**
 * 사시미 접시 — 회 조각 플레이팅용 (방위당 소4/중5/대6/특대7점 — 요리 탭 사시미 만들기).
 * 309차 — 식자재마트(10~22시)에만 있어 밤에는 회를 담을 수 없었다(QA 「사이소 · 편의점 등 … 접시를 파는 곳이 확인되지 않음 · 새벽 1시」).
 *   생활용품점 사이소는 네 가지 다 · 편의점(24시간)은 소 · 중만 판다(같은 물건 — 값 · 묶음이 같다).
 */
export const SASHIMI_PLATES: ShopEntry[] = [
  { id: 'inv_plate_s',  name: '사시미 접시 (소)',   icon: '', iconTexture: 'art_plate_s', category: 'etc', subCategory: '식기', basePrice: 2500, price: 3000, maxPerPurchase: 3, equippable: false, desc: '방위당 4점 × 4방위 = 16점. 모듬 350g~ / 고급 320g~.' },
  { id: 'inv_plate_m',  name: '사시미 접시 (중)',   icon: '', iconTexture: 'art_plate_m', category: 'etc', subCategory: '식기', basePrice: 4500, price: 5500, maxPerPurchase: 3, equippable: false, desc: '방위당 5점 × 4방위 = 20점. 모듬 550g~ / 고급 500g~.' },
  { id: 'inv_plate_l',  name: '사시미 접시 (대)',   icon: '', iconTexture: 'art_plate_l', category: 'etc', subCategory: '식기', basePrice: 7000, price: 8500, maxPerPurchase: 3, equippable: false, desc: '방위당 6점 × 4방위 = 24점. 모듬 750g~ / 고급 700g~.' },
  { id: 'inv_plate_xl', name: '사시미 접시 (특대)', icon: '', iconTexture: 'art_plate_xl', category: 'etc', subCategory: '식기', basePrice: 12000, price: 14000, maxPerPurchase: 3, equippable: false, desc: '방위당 7점 × 4방위 = 28점. 모듬 1.2kg~ / 고급 1.0kg~.' },
];

/**
 * 생활 제작 재료(129차 P7 — 도면 `CRAFT_BLUEPRINTS`가 소비한다) — 한 물건 = 한 정의, 여러 가게가 나눠 진열한다.
 * 310차 — 철사 · 목재 · 에폭시 · 도료가 식자재마트(10~22시)에만, 무명천이 약국(10~22시)에만 있어
 *   밤에는 간이 백팩 · 통발 · 부목 같은 도면이 막혔다(QA 「철사와 목재는 어디서 구할 수 있는 지? 그물망 파는 곳에는 안팔고 편의점 사이소 이런 곳에도 안파는거 같음」).
 *   생활용품점 사이소 = 넷 + 무명천 / 수산물 직판장 = 철사 · 목재(통발 틀 — 그물망 옆) + 굵은소금(문어 손질).
 * 311차 — 넷 · 무명천은 식자재마트가 아니라 **철물점**(새 가게 종류 `hardware`)이 판다(사용자 「식자재마트보다는 철물점 같은 데서 팔아야 하는 거 아니야?」).
 *   식자재마트는 굵은소금(식재료)만 남는다. 사이소 · 직판장은 그대로 — 철물점이 닫는 밤(20~08시)의 길이다.
 */
const MAT_WOOD: ShopEntry = { id: 'inv_mat_wood',  name: '목재',       icon: '', iconTexture: 'art_wood', category: 'etc', subCategory: '재료', basePrice: 800,   price: 1000,  maxPerPurchase: 30, equippable: false, craftMaterial: true, desc: '부목·통발 틀 재료.' };
const MAT_WIRE: ShopEntry = { id: 'inv_mat_wire',  name: '철사',       icon: '', iconTexture: 'art_wire', category: 'etc', subCategory: '재료', basePrice: 1000,  price: 1300,  maxPerPurchase: 30, equippable: false, craftMaterial: true, desc: '통발 프레임·바늘 고정 재료.' };
const MAT_RESIN: ShopEntry = { id: 'inv_mat_resin', name: '에폭시 수지', icon: '', iconTexture: 'art_resin', category: 'etc', subCategory: '재료', basePrice: 4000,  price: 5000,  maxPerPurchase: 20, equippable: false, craftMaterial: true, desc: '로드 도장·루어 코팅 재료.' };
const MAT_PAINT: ShopEntry = { id: 'inv_mat_paint', name: '도료 세트',  icon: '', iconTexture: 'art_paint', category: 'etc', subCategory: '재료', basePrice: 5000,  price: 6000,  maxPerPurchase: 20, equippable: false, craftMaterial: true, desc: '루어 컬러링 재료.' };
const MAT_CLOTH: ShopEntry = { id: 'inv_mat_cloth', name: '무명천',      icon: '', iconTexture: 'art_cloth', category: 'etc', subCategory: '재료', basePrice: 1200, price: 1500, maxPerPurchase: 20, equippable: false, craftMaterial: true, desc: '붕대·손잡이 그립 재료.' };
const MAT_HERB: ShopEntry = { id: 'inv_mat_herb',  name: '약초',        icon: '', iconTexture: 'art_herb', category: 'etc', subCategory: '재료', basePrice: 2500, price: 3000, maxPerPurchase: 20, equippable: false, craftMaterial: true, desc: '상비약 · 쑥 모기향 재료. 볕 드는 산자락에서 쑥을 뜯어도 된다(산나물 캐기).' };
/** 목장갑 — 사이소 · 철물점이 같은 정의를 진열한다(311) */
const GLOVES_WORK: ShopEntry = { id: 'inv_gloves_work', name: '목장갑', icon: '', iconTexture: 'art_gloves_work', category: 'gear', subCategory: '장갑',
  basePrice: 2000, price: 2000, maxPerPurchase: 3, equippable: true,
  desc: '테트라포드·그물 작업 기본. 손을 베지 않는 것이 먼저다.' };
const COARSE_SALT: ShopEntry = { id: 'inv_coarse_salt', name: '굵은소금',        icon: '', iconTexture: 'art_coarse_salt', category: 'consumable', subCategory: '조미/손질', basePrice: 2000, price: 2500, maxPerPurchase: 10, equippable: false, desc: '문어 손질(소금 치대기) 재료 — 점액과 이물을 걷어낸다. 1회 1개 소모.' };
/** 409(13) 통발 추 — 벽돌 · 납추는 철물점, 돌은 바닷가에서 줍는다(`scenes/field/ShoreStones.ts`) */
const SINKER_STONE: InvItemTemplate = { id: 'inv_trap_sinker_stone', name: trapSinkerOf('stone').nameKo, icon: '', iconTexture: 'art_trap_sinker_stone', category: 'etc', subCategory: '통발 추', basePrice: 0, equippable: false };
const SINKER_BRICK: ShopEntry = { id: 'inv_trap_sinker_brick', name: trapSinkerOf('brick').nameKo, icon: '', iconTexture: 'art_trap_sinker_brick', category: 'etc', subCategory: '통발 추', basePrice: 500, price: 800, maxPerPurchase: 10, equippable: false, desc: '그물 통발 아래에 묶는다. 값은 싼데 무거워서 멀리 못 던진다.' };
const SINKER_LEAD: ShopEntry = { id: 'inv_trap_sinker_lead', name: trapSinkerOf('lead').nameKo, icon: '', iconTexture: 'art_trap_sinker_lead', category: 'etc', subCategory: '통발 추', basePrice: 5000, price: 6500, maxPerPurchase: 5, equippable: false, desc: '작아도 물속에서 그대로 무겁다. 물살 센 날 그물 통발을 잡아 둔다.' };
/** 410 살림 — 망태기 살림망 · 410(5) 뜸 달린 살림망 · 휴대용 기포기(살림 바칸 짝) */
const LIVE_NET: ShopEntry = { id: 'inv_live_net', name: '망태기 살림망', icon: '', iconTexture: 'art_live_net', category: 'etc', subCategory: '낚시도구', basePrice: 15000, price: 18000, maxPerPurchase: 1, equippable: false, desc: '물에 담가 잡은 것을 산 채로 둔다. 한 자리에서 낚시하는 동안 쓴다. 파도가 높으면 그물에 쓸린다.' };
const LIVE_NET_FLOAT: ShopEntry = { id: 'inv_live_net_float', name: '뜸 달린 살림망', icon: '', iconTexture: 'art_live_net_float', category: 'etc', subCategory: '낚시도구', basePrice: 22000, price: 26000, maxPerPurchase: 1, equippable: false, desc: '윗테의 뜸이 물낯에 떠서 물이 들고 빠져도 늘 같은 깊이로 잠긴다. 대신 파도를 그대로 타고, 망태기보다 조금 덜 들어간다.' };
const AERATOR: ShopEntry = { id: 'inv_aerator', name: '휴대용 기포기', icon: '', iconTexture: 'art_aerator', category: 'etc', subCategory: '낚시도구', basePrice: 10000, price: 12000, maxPerPurchase: 1, equippable: false, desc: '살림통 물에 공기를 넣는다. 켜 두면 고기가 오래 버틴다.' };
/** 살림에 쓰는 것 — 낚시용품점이 직판장과 같은 정의로 판다 */
const LIVE_GEAR_IDS: ReadonlySet<string> = new Set(['inv_bakkan', LIVE_NET.id, LIVE_NET_FLOAT.id, AERATOR.id]);
/** 물에 담그는 살림망 — 가방 아이템 id → 그릇 갈래 */
export const LIVE_NET_KIND: Readonly<Record<string, 'net' | 'float'>> = { [LIVE_NET.id]: 'net', [LIVE_NET_FLOAT.id]: 'float' };
/** 살림망의 가방 아이템 틀(가게 값을 뗀 것) */
export function liveNetTemplate(kind: 'net' | 'float'): InvItemTemplate { const { price: _price, maxPerPurchase: _max, ...tpl } = kind === 'float' ? LIVE_NET_FLOAT : LIVE_NET; return tpl; }
/** 추의 가방 아이템 틀(가게 값을 뗀 것) */
export function trapSinkerTemplate(id: TrapSinkerId): InvItemTemplate {
  if (id === 'stone') return SINKER_STONE;
  const { price: _price, maxPerPurchase: _max, ...tpl } = id === 'brick' ? SINKER_BRICK : SINKER_LEAD;
  return tpl;
}
/** 철물점 · 사이소가 함께 파는 생활 제작 재료 넷 */
const CRAFT_LIFE_MATS: ShopEntry[] = [MAT_WOOD, MAT_WIRE, MAT_RESIN, MAT_PAINT];

/**
 * 311차 — 가게에서 파는 제작 재료의 가방 아이템 틀(가게 값 · 진열 필드를 뗀 것).
 * 산나물 캐기(약초)처럼 가게 밖에서 같은 재료를 얻을 때 쓴다 — 한 물건 = 한 정의.
 */
export function craftMaterialTemplate(id: string): InvItemTemplate | null {
  const e = [...CRAFT_LIFE_MATS, MAT_CLOTH, MAT_HERB].find((m) => m.id === id);
  if (!e) return null;
  const { price: _price, maxPerPurchase: _max, ...tpl } = e;
  return tpl;
}

// 309차 — 반유동 찌채비의 반달구슬 · 쿠션고무도(QA 「반유동 채비에서 반달구슬이 반드시 필요 … 상점에도 없음」 — 직판장 채비 코너 끝에만 있었다)
const SAISO_BASIC_RIG_IDS = ['inv_nylon2', 'inv_chinu3', 'inv_sinker_ring_3', 'inv_sinker_hole_3', 'inv_sinkerG2', 'inv_swivel', 'inv_float08', 'inv_bead_halfmoon', 'inv_cushion_bell'];
const SAISO_BASIC_RIG: ShopEntry[] = SAISO_BASIC_RIG_IDS.map((id) => {
  const e = TACKLE_CORNER.find((t) => t.id === id);
  if (!e) throw new Error(`[ShopCatalog] 사이소 기본 채비 id가 직판장 채비 코너에 없다: ${id}`);
  return e;
});

/**
 * 359(2) — 겉옷 · 우산 진열 항목(core `CLOTHING_SPECS` 한 줄 = 한 물건). 359(5) 우산은 손 도구다 — 오른손 · 왼손에 든 때만 비 오면 저절로 편다.
 * 그림 = 복셀 인형에서 옷만 구운 카드(`tools/bake_clothing_art.mjs` → `items/clothing/cl_*`) — 나중에 바꿀 수 있다(사용자 결정).
 */
export function clothingShopEntry(c: ClothingSpec): ShopEntry {
  return {
    id: c.id, name: c.nameKo, icon: '', iconTexture: `art_${c.id}`, category: 'gear',
    subCategory: c.kind === 'umbrella' ? '우산' : '상의',
    basePrice: c.price, price: c.price, maxPerPurchase: c.kind === 'umbrella' || c.brand === 'cvs' ? 3 : 1, equippable: true,
    ...(c.kind === 'umbrella' ? { tool: 'umbrella' as const } : {}),
    desc: c.descKo,   // 만든 곳은 상세보기 「만든 곳」 줄
  };
}
const clothingEntries = (shop: ClothingShop, brand?: ClothingBrand): ShopEntry[] => clothingForShop(shop, brand).map(clothingShopEntry);

export const SHOP_CATALOG: Record<BuildingKind, ShopDef> = {
  convenience: {
    kind: 'convenience',
    name: '항구 편의점',
    greeting: '24시간 영업합니다. 필요한 것 있으세요?',
    buysCategories: [],
    sells: [
      { id: 'inv_can',      name: '참치 통조림',   icon: '', iconTexture: 'art_can_tuna', category: 'food',       subCategory: '가공품',   basePrice: 2000, price: 2500, maxPerPurchase: 10, equippable: false, desc: '보존성 좋은 비상 식량.' },
      { id: 'inv_potion',   name: 'HP 회복 드링크', icon: '', iconTexture: 'art_tonic_drink', category: 'consumable', subCategory: '의약품',   basePrice: 5000, price: 6000, maxPerPurchase: 5,  equippable: false, desc: 'HP를 40 회복한다.' },
      { id: 'inv_mosquito', name: '모기향',         icon: '', iconTexture: 'art_mosquito_coil', category: 'consumable', subCategory: '야간 대비', basePrice: 2500, price: 3000, maxPerPurchase: 10, equippable: false, desc: '야간 낚시 모기 디버프 방지.' },
      { id: 'inv_seasick',  name: '멀미약',         icon: '', iconTexture: 'art_pill_seasick', category: 'consumable', subCategory: '의약품',   basePrice: 4000, price: 5000, maxPerPurchase: 5,  equippable: false, desc: '선상 낚시 멀미 내성 10분.' },
      { id: 'shop_snackbar', name: '초코바',        icon: '', iconTexture: 'art_snackbar', category: 'food',       subCategory: '가공품',   basePrice: 1200, price: 1500, maxPerPurchase: 10, equippable: false, desc: '간단한 요기.' },
      { id: 'shop_water',    name: '생수 500ml',    icon: '', iconTexture: 'art_water', category: 'food',       subCategory: '가공품',   basePrice: 900,  price: 1200, maxPerPurchase: 10, equippable: false, desc: '갈증 해소의 기본.' },
      { id: 'shop_riceball', name: '주먹밥',        icon: '', iconTexture: 'art_riceball', category: 'food',       subCategory: '가공품',   basePrice: 1800, price: 2200, maxPerPurchase: 10, equippable: false, desc: '출조 전 간편식.' },
      { id: 'inv_ice_bulk',  name: '대용량 각얼음', icon: '', iconTexture: 'art_ice_bag', category: 'consumable', subCategory: '보냉',     basePrice: 4000, price: 5000, maxPerPurchase: 5,  equippable: false, desc: '쿨러 얼음 넣기 재료 — 1개로 2시간 보냉.' },
      // 301차 — 막칼 · 회칼(사시미칼). 회칼이 식자재마트(10~22시)에만 있어 밤에 손질 이야기(「부엌의 순서」)가 막혔다
      //  (사용자 「편의점에 야나기바 정도의 고퀄리티 칼은 없지만 회칼(사시미칼)은 실제로 파는 곳들이 많이 있었음」). 야나기바는 두지 않는다.
      KNIFE_UTILITY, KNIFE_SASHIMI,
      // 309차 — 사시미 접시 소 · 중은 편의점도 판다(24시간 — 밤에도 회를 담을 수 있게)
      ...SASHIMI_PLATES.filter((e) => e.id === 'inv_plate_s' || e.id === 'inv_plate_m'),
      // 313차 — 휴대용 스토브 · 부탄 캐니스터 · 양념(24시간 — 밤에도 밖에서 요리할 수 있게)
      ...COOK_STOVE_KIT, ...COOK_SEASONINGS,
      // 365차 — 반려동물 작은 포장(사료 1kg · 파우치 · 캔 · 간식 · 패드)
      ...PET_SALES_CONVENIENCE,
    ],
  },
  mart: {
    kind: 'mart',
    name: '식자재마트',
    greeting: '식자재는 저희가 제일 쌉니다.',
    buysCategories: ['food'],
    buysProduce: true,   // 235차 — 텃밭 농산물(로컬푸드 코너)
    sells: [
      // 141차 — 메인 해금 품목 (M1-07 부엌의 순서)
      { id: 'knife_yanagiba_pro', name: '야나기바 (장인 단조)', icon: '', iconTexture: 'art_knife_yanagiba_pro', category: 'etc', subCategory: '조리도구',
        basePrice: 260000, price: 260000, maxPerPurchase: 1, equippable: true, tool: 'knife', unlockKey: 'mart_pro_knife',
        desc: '정옥선이 말해 둔 물건. 특급 회는 칼에서 시작한다.' },
      { id: 'inv_veges',    name: '식자재 묶음 (대파/양파)', icon: '', iconTexture: 'art_veges', category: 'food',       subCategory: '식자재',     basePrice: 5000, price: 6000, maxPerPurchase: 10, condition: 'fresh', equippable: false, desc: '요리 기본 재료 묶음.' },
      { id: 'shop_rice',    name: '쌀 1kg',                  icon: '', iconTexture: 'art_rice_bag', category: 'food',       subCategory: '식자재',     basePrice: 4000, price: 4800, maxPerPurchase: 10, equippable: false, desc: '요리 주재료.' },
      { id: 'shop_sauce',   name: '양념 세트',               icon: '', iconTexture: 'art_sauce_set', category: 'food',       subCategory: '식자재',     basePrice: 7000, price: 8500, maxPerPurchase: 5,  equippable: false, desc: '요리 풍미를 올려주는 양념.' },
      // 제작 재료(철사 · 목재 · 에폭시 · 도료)는 311차부터 철물점 · 사이소가 판다 — 식자재마트는 식재료 가게다(사용자 지시).
      { id: 'inv_chum',     name: '집어제 (크릴 배합)',      icon: '', iconTexture: 'art_chum_mix', category: 'consumable', subCategory: '집어제/밑밥', basePrice: 6000, price: 7000, maxPerPurchase: 10, equippable: false, chumKind: 'powder', desc: '어군 활성도 상승.' },
      // 224차 — 미끼용 빵가루 반죽은 200g 한 봉지로 판다. 가방에서 「포장 뜯기」를 하면 바늘에 다는 경단 10개가 된다.
      { id: 'inv_breadbait_pack', name: '빵가루 반죽 (200g)', icon: '', iconTexture: 'art_breadpack', category: 'tackle', subCategory: '반죽미끼', basePrice: 3000, price: 4000, maxPerPurchase: 10, equippable: false,
        unpack: { id: 'inv_breadbait', qty: 10 }, desc: '벵에돔·숭어용 반죽 미끼 한 봉지. 뜯으면 경단 10개 — 잡어 성화를 피한다.' },
      // 280차 — 한 개를 파는데 「(묶음)」이라 적혀 있었다(편의점 것과 같은 물건 · 같은 칸 — 마트가 조금 싸다)
      { id: 'inv_can',      name: '참치 통조림',             icon: '', iconTexture: 'art_can_tuna', category: 'food',       subCategory: '가공품',     basePrice: 2000, price: 2200, maxPerPurchase: 20, equippable: false, desc: '마트 특가. 편의점보다 조금 싸다.' },
      { id: 'inv_ice_bulk',   name: '대용량 각얼음',    icon: '', iconTexture: 'art_ice_bag', category: 'consumable', subCategory: '보냉', basePrice: 4000, price: 4500, maxPerPurchase: 10, equippable: false, desc: '쿨러 얼음 넣기 재료 — 1개로 2시간 보냉 (마트 특가).' },
      COARSE_SALT,
      { id: 'inv_bucket',     name: '낚시용 두레박',    icon: '', iconTexture: 'art_bucket', category: 'etc', subCategory: '낚시도구', basePrice: 9000, price: 11000, maxPerPurchase: 1, equippable: false, desc: '물가에서 바닷물을 떠 살림통을 채우고 간다.' },
      { id: 'inv_cooler',     name: '쿨러 (아이스박스)', icon: '', iconTexture: 'art_cooler', category: 'etc', subCategory: '낚시도구', basePrice: 45000, price: 55000, maxPerPurchase: 1, equippable: false, desc: '잡은 것을 아홉 마리까지 얼음에 재워 둔다. 밑밥도 여기서 갠다.' },
      // 229차 — 급랭 백크릴 600g: 해동 전엔 밑밥도 못 개고 포장도 못 뜯는다. 해동 뒤 밑밥통 투입 또는 뜯어서 미끼용 백크릴 50마리
      { id: 'inv_chum_krill_block', name: '급랭 백크릴 600g (밑밥 블록)', icon: '', iconTexture: 'item_krill_block', category: 'consumable', subCategory: '집어제/밑밥', basePrice: 7000, price: 8000, maxPerPurchase: 10, equippable: false,
        condition: 'frozen', chumKind: 'krill', condProfile: 'krill_block', unpack: { id: 'inv_krill_bag', qty: 50 },
        desc: '급랭한 백크릴 한 블록. 녹기 전엔 밑밥에도 못 개고 포장도 못 뜯는다 — 상온에서 한 시간이면 녹는다. 녹으면 밑밥통에 넣거나 뜯어서 미끼로(50마리). 녹은 뒤 세 시간이면 상한다.' },
      // 300 D — 해동된 급랭 백크릴(사용자 지시): 같은 그림 · 급랭보다 5% 싸게 · 사자마자 밑밥을 갤 수 있다 · 산 직후 부패까지 30분(`condLeftMin`)
      { id: 'inv_chum_krill_block_thawed', name: '해동된 급랭 백크릴 600g (밑밥 블록)', icon: '', iconTexture: 'item_krill_block', category: 'consumable', subCategory: '집어제/밑밥', basePrice: 6650, price: 7600, maxPerPurchase: 10, equippable: false,
        condition: 'thawed', chumKind: 'krill', condProfile: 'krill_block', unpack: { id: 'inv_krill_bag', qty: 50 }, condLeftMin: 30,
        desc: '가게에서 미리 녹여 둔 급랭 백크릴 한 블록. 사자마자 밑밥통에 넣거나 뜯어서 미끼로(50마리) 쓴다 — 대신 산 지 30분이면 상하니 바로 쓸 때만.' },
      // 회칼 (조리도구) — 회뜨기 게이팅용. 등급이 높을수록 수율·슬라이스·등급 상향. 301차 — 정의는 `KNIFE_*` 하나 · 편의점 · 사이소도 같은 객체를 진열한다
      KNIFE_UTILITY, KNIFE_SASHIMI, KNIFE_YANAGIBA,
      ...SASHIMI_PLATES,
      // 요리 코너 (154차 불요리) — 채소·양념·용기·화구·연료. 조리 필드는 CookItems 테이블이 정본
      ...COOK_CORNER,
      // 235차 — 모종 · 종구 · 버섯 배지(심는 철에만 · 희귀할수록 적게)
      // 238차 — 모종 · 종구 · 배지는 종묘사로 옮겼다(실제로 마트는 모종을 팔지 않는다)
    ],
  },
  market: {
    kind: 'market',
    name: '수산물 직판장',
    greeting: '오늘 새벽에 들어온 물건입니다. 잡으신 고기도 매입해요.',
    buysCategories: ['food', 'gear'],   // 224차 — 장비(대 · 릴 · 옷 · 뜰채)는 사서 되판다
    // 147차 — 속초는 위판장 POI가 따로 없어 직판장이 위판 창구를 겸한다(사용자 결정)
    auctionWindow: true,
    sells: [
      // 141차 — 메인 해금 품목 (M2-01 첫 위판 · M2-05 품질관리 교육 · M4-09 갑오징어)
      { id: 'crate_std_pro', name: '위판 규격 상자 (10입)', icon: '', iconTexture: 'art_fish_crate', category: 'etc', subCategory: '낚시도구',
        basePrice: 30000, price: 30000, maxPerPurchase: 3, equippable: false, unlockKey: 'market_crate_pro',
        desc: '위판 등록 계원에게만 판다. 규격이 곧 등급이다.' },
      { id: 'lure_starter_set', name: '입문 루어 세트 (미노우·스푼·웜)', icon: '', iconTexture: 'art_lure_set', category: 'tackle', subCategory: '루어',
        basePrice: 48000, price: 48000, maxPerPurchase: 2, equippable: false, unlockKey: 'market_lure_starter',
        bundle: [
          { tpl: lureTemplate('lure_minnow_float'), qty: 1 }, { tpl: lureTemplate('lure_minnow_sink'), qty: 1 },
          { tpl: lureTemplate('lure_spoon_14'), qty: 2 },
          { tpl: lureTemplate('lure_grub_2in'), qty: 8 }, { tpl: lureTemplate('lure_jerk_4in'), qty: 6 },
        ],
        desc: '품질관리 교육 수료자용 입문 세트. 미끼 냄새 안 나는 낚시.' },
      // 188차 — 에기 카탈로그는 2.5·3.5호뿐이다(3.0호 없음) → 이름을 실제 구성에 맞춘다
      { id: 'egi_pro_set', name: '고급 에기 세트 (2.5·3.5호)', icon: '', iconTexture: 'art_egi_set', category: 'tackle', subCategory: '루어',
        basePrice: 64000, price: 64000, maxPerPurchase: 2, equippable: false, unlockKey: 'market_egi_pro',
        bundle: [{ tpl: lureTemplate('lure_egi_25'), qty: 2 }, { tpl: lureTemplate('lure_egi_35'), qty: 2 }],
        desc: '에깅 계열이 열린 사람에게만. 폴링이 다르다.' },
      { id: 'shop_flatfish', name: '광어 (활어)',   icon: '', iconTexture: 'fish_halibut', category: 'food',   subCategory: '어획물',   basePrice: 25000, price: 30000, maxPerPurchase: 3,  condition: 'live',   equippable: false, catchMethod: 'bought', desc: '수조 직송 활어.' },
      { id: 'shop_squid',    name: '오징어 (선어)', icon: '', iconTexture: 'fish_squid', category: 'food',   subCategory: '어획물',   basePrice: 8000,  price: 10000, maxPerPurchase: 5,  condition: 'chilled', equippable: false, catchMethod: 'bought', desc: '당일 조업 선어.' },
      // 229차 — 미끼용 곽크릴: 낱개가 아니라 곽으로 판다. 뜯으면 미끼용 크릴 20마리(곽이 얼어 있으면 언 채로 나온다)
      { id: 'pack_krill_box', name: '미끼용 곽크릴 (20마리)', icon: '', iconTexture: 'item_krill_box', category: 'tackle', subCategory: '냉동미끼', basePrice: 4000, price: 4500, maxPerPurchase: 10, condition: 'frozen', equippable: false,
        condProfile: 'krill_block', unpack: { id: 'inv_krill', qty: 20 },
        desc: '범용 냉동 미끼 한 곽. 뜯으면 미끼용 크릴 20마리 — 녹은 뒤 세 시간이면 상하니 쓸 만큼만 뜯는다.' },
      // 229차 — 다낚스 살림용 바칸(브랜드). 쿨러와 같은 구실(어창 · 밑밥 배합)
      LIVE_NET, LIVE_NET_FLOAT, AERATOR,
      { id: 'inv_bakkan', name: '다낚스 살림용 바칸', icon: '', iconTexture: 'item_bakkan_danax', category: 'etc', subCategory: '낚시도구', basePrice: 38000, price: 46000, maxPerPurchase: 1, equippable: false,
        desc: '바닷물을 채우면 잡은 것이 산다. 20리터라 1킬로쯤이 알맞다. 밑밥을 개는 통으로도 쓴다.' },
      { id: 'inv_fishcut',   name: '생선 조각 미끼', icon: '', iconTexture: 'art_fishcut', category: 'tackle', subCategory: '선어미끼', basePrice: 3000,  price: 3500,  maxPerPurchase: 10, condition: 'chilled', equippable: false, desc: '갈치/우럭용 절단 미끼.' },
      // 224차 — 생미끼는 마리가 아니라 「갑」으로 판다(사용자 지시 — 혼무시 1갑 ≈ 15,000원 · 8마리 · 60g).
      //   280차 — 산 갑은 갑째 가방에 든다(「열기」 · 채비 창 「열어서 꿰기」로 낱개 — 사용자 「미끼 갑은 열기 전까지 그대로」).
      //   갑에도 신선도 시계가 돈다(산 때부터 · 열면 지렁이가 그 상태를 잇는다) — 열지 않고 두면 갑째 상한다
      { id: 'pack_ragworm', name: '청갯지렁이 1갑 (8마리)', icon: '', iconTexture: 'item_ragworm_pack', category: 'tackle', subCategory: '생미끼', basePrice: 5000, price: 6000, maxPerPurchase: 5, condition: 'live', equippable: false,
        bundle: [{ tpl: { id: 'inv_ragworm', name: '청갯지렁이', icon: '', iconTexture: 'item_ragworm', category: 'tackle', subCategory: '생미끼', basePrice: 600, condition: 'live', equippable: false }, qty: 8 }],
        desc: '원투·도다리용 생미끼 한 갑. 여덟 마리가 들어 있다.' },
      { id: 'pack_honmushi', name: '참갯지렁이(혼무시) 1갑 (8마리 · 60g)', icon: '', iconTexture: 'item_honmushi_pack', category: 'tackle', subCategory: '생미끼', basePrice: 12000, price: 15000, maxPerPurchase: 5, condition: 'live', equippable: false,
        bundle: [{ tpl: { id: 'inv_honmushi', name: '혼무시', icon: '', iconTexture: 'item_honmushi', category: 'tackle', subCategory: '생미끼', basePrice: 1500, condition: 'live', equippable: false }, qty: 8 }],
        desc: '굵고 냄새가 진한 참갯지렁이 한 갑(8마리 · 60g 남짓). 감성돔 · 참돔 · 대물 원투용.' },
      // 289차 — 사용자 결정 D3: 옥수수 · 성게 · 조개살 미끼. 미끼 종류는 있었지만 살 곳이 없어 감성돔 옥수수 · 돌돔 성게가 막혀 있었다(입질 감사 F10).
      //   갑 · 캔째 가방에 들고 「열기」로 낱개를 꺼낸다(280차 생미끼 갑과 같다). 캔 갯것(성게 · 홍합 · 굴 · 바지락 · 소라 · 거북손)도 그대로 꿸 수 있다.
      { id: 'pack_bait_corn', name: '미끼용 옥수수 1캔 (40알)', icon: '', iconTexture: 'art_chum_corn', category: 'tackle', subCategory: '미끼', basePrice: 2500, price: 3000, maxPerPurchase: 5, equippable: false,
        bundle: [{ tpl: { id: 'inv_bait_corn', name: '미끼 옥수수', icon: '', iconTexture: 'art_chum_corn', category: 'tackle', subCategory: '미끼', basePrice: 60, equippable: false }, qty: 40 }],
        desc: '감성돔 찌낚시에 두세 알씩 꿰는 단옥수수 한 캔. 잡어가 덜 붙는다.' },
      { id: 'pack_bait_urchin', name: '돌돔 미끼 성게 (10개)', icon: '', iconTexture: 'forage_heliocidaris_crassispina', category: 'tackle', subCategory: '생미끼', basePrice: 12000, price: 15000, maxPerPurchase: 5, condition: 'live', equippable: false,
        bundle: [{ tpl: { id: 'inv_bait_urchin', name: '미끼 성게', icon: '', iconTexture: 'forage_heliocidaris_crassispina', category: 'tackle', subCategory: '생미끼', basePrice: 1200, condition: 'live', equippable: false }, qty: 10 }],
        desc: '가시를 다듬은 성게 열 개. 돌돔 · 강담돔이 깨 먹는 미끼라 잡어에 잘 털리지 않는다.' },
      { id: 'pack_bait_clam', name: '조개살 미끼 1팩 (20개)', icon: '', iconTexture: 'forage_clam_varicosa', category: 'tackle', subCategory: '선어미끼', basePrice: 4000, price: 5000, maxPerPurchase: 5, condition: 'chilled', equippable: false,
        bundle: [{ tpl: { id: 'inv_bait_clam', name: '조개살 미끼', icon: '', iconTexture: 'forage_clam_varicosa', category: 'tackle', subCategory: '선어미끼', basePrice: 250, condition: 'chilled', equippable: false }, qty: 20 }],
        desc: '바지락 · 홍합 살을 발라 담은 미끼 한 팩. 쥐치 · 참복 · 감성돔이 좋아한다.' },
      // 제작 재료 (129차 P7) — 낚시 계열 재료는 직판장이 취급한다.
      { id: 'inv_mat_tin',   name: '주석 잉곳',    icon: '', iconTexture: 'art_tin_ingot', category: 'etc', subCategory: '재료', basePrice: 3000,  price: 3600,  maxPerPurchase: 30, equippable: false, craftMaterial: true, desc: '봉돌·에기 싱커 주조 재료.' },
      { id: 'inv_mat_mesh',  name: '통발 그물망',  icon: '', iconTexture: 'art_mesh_roll', category: 'etc', subCategory: '재료', basePrice: 6000,  price: 7200,  maxPerPurchase: 20, equippable: false, craftMaterial: true, desc: '통발 제작 재료.' },
      // 310차 — 통발 틀 · 프레임 재료(철사 · 목재)도 그물망 옆에서 · 문어 손질 굵은소금(직판장은 24시간)
      MAT_WIRE, MAT_WOOD, COARSE_SALT,
      { id: 'inv_mat_blank', name: '로드 블랭크',  icon: '', iconTexture: 'art_rod_blank', category: 'etc', subCategory: '재료', basePrice: 55000, price: 66000, maxPerPurchase: 5,  equippable: false, craftMaterial: true, desc: '커스텀 로드의 뼈대 — 작업대에서 로드 빌딩 공구 세트로 쓴다.' },
      { id: 'inv_mat_gear',  name: '정밀 기어 세트', icon: '', iconTexture: 'art_gear_set', category: 'etc', subCategory: '재료', basePrice: 48000, price: 58000, maxPerPurchase: 5,  equippable: false, craftMaterial: true, desc: '릴 튜닝용 기어 — 작업대에서 로드 빌딩 공구 세트로 쓴다.' },
      // 고급 제작대 (129차 P7) — 설치 후 근접 [F]로 고급 도면(루어·에기·통발·로드·릴)을 연다.
      { id: 'inv_place_workbench', name: '작업대', icon: '', iconTexture: 'art_workbench', category: 'etc', subCategory: '설치형', basePrice: 150000, price: 180000, maxPerPurchase: 1, equippable: false, placeKey: 'workbench', desc: '설치하면 봉돌 주조 · 찌 깎기 · 통발 · 도구 같은 작업대 도면이 열린다. 맨손으로 만드는 것은 설치 없이 U 창 제작 탭에서.' },
      // 412 보관 수조 — 마당에 놓고 [F]. 한 집에 두 대까지
      { id: 'inv_place_aq_live', name: '활어 수조 (업소용)', icon: '', iconTexture: 'art_aquarium_live', category: 'etc', subCategory: '설치형', basePrice: 200000, price: 240000, maxPerPurchase: 1, maxOwned: TUNING.liveTank.maxPerHouse, equippable: false, placeKey: 'aquarium_live', desc: '집 마당에 놓는 횟집 수조. 여과기와 냉각기가 물을 14℃로 맞춰 산 고기를 오래 살려 둔다. 칸막이 양쪽에 여섯 마리씩 들어가고 전기료가 든다.' },
      // 채비 코너 — 무게추 봉돌(원투)/찌/좁쌀봉돌 (추천 마크 연동)
      ...TACKLE_CORNER,
      // 채집·통발 코너 (121차)
      ...FORAGE_CORNER,
      ...LANDING_MARKET,   // 373 C 뜰채 · 갸프(보급 · 중급)
      ...CHUM_SCOOP_MARKET,   // 405 긴 밑밥 주걱
      // 조합 사무 코너 (127차) — 스킬 리스펙
      ...GUILD_CORNER,
    ],
  },
  restaurant: {
    kind: 'restaurant',
    name: '항구 식당',
    greeting: '갓 지은 밥이 있어요. 드시고 가세요.',
    buysCategories: ['food'],
    buysProduce: true,   // 235차 — 텃밭 채소를 들여 쓴다
    sells: [
      { id: 'shop_meal_grilled', name: '생선구이 정식', icon: '', iconTexture: 'art_meal_grilled', category: 'food', subCategory: '가공품', basePrice: 9000,  price: 11000, maxPerPurchase: 3, equippable: false, desc: '한 끼 정식 — HP +30 · 피로 -20.' },
      { id: 'shop_meal_soup',    name: '매운탕',        icon: '', iconTexture: 'art_meal_soup', category: 'food', subCategory: '가공품', basePrice: 10000, price: 12000, maxPerPurchase: 3, equippable: false, desc: '국물 한 그릇 — HP +15 · 피로 -15.' },
      // 보양식 (129차 P7) — 피로 회복 + **드레인 감소 버프**. 수치는 data/ItemVitals.ts 가 단일 소스.
      { id: 'shop_meal_abalone', name: '전복죽',        icon: '', iconTexture: 'art_meal_abalone', category: 'food', subCategory: '보양식', basePrice: 16000, price: 19000, maxPerPurchase: 2, equippable: false, desc: '보양식 — HP +35 · 피로 -30 · 40분간 체력 소모 -25%.' },
      { id: 'shop_meal_eel',     name: '장어구이',      icon: '', iconTexture: 'art_meal_eel', category: 'food', subCategory: '보양식', basePrice: 24000, price: 29000, maxPerPurchase: 2, equippable: false, desc: '최고급 보양식 — HP +45 · 피로 -40 · 60분간 체력 소모 -32%.' },
      // 회(사시미) 카테고리 — 아이콘은 모듬회 픽셀 이미지로 통일 (추후 어종별 이미지 분리 예정)
      // 네이밍 규칙: {어종}_sashimi_{중량} / 한글: {어종} 회 ({소/중/대})
      { id: 'shop_assorted_sashimi_small', name: '모듬회 (소)', icon: '', iconTexture: 'food_assorted_sashimi', category: 'food', subCategory: '요리(회)', basePrice: 20000, price: 25000, maxPerPurchase: 2, equippable: false, desc: 'assorted sashimi (small) — 고신선도 회, 근력 1.2배 10분.' },
      { id: 'shop_black_sea_bream_sashimi_small', name: '감성돔 회 (소)', icon: '', iconTexture: 'food_assorted_sashimi', category: 'food', subCategory: '요리(회)', basePrice: 28000, price: 34000, maxPerPurchase: 2, equippable: false, desc: 'black sea bream sashimi (small) — 쫄깃한 단일 어종 회, 근력 1.3배 10분.' },
    ],
  },
  cafe: {
    kind: 'cafe',
    name: '방파제 카페',
    greeting: '따뜻한 커피 어떠세요?',
    buysCategories: [],
    sells: [
      { id: 'shop_coffee',  name: '아메리카노',  icon: '', iconTexture: 'art_coffee', category: 'food', subCategory: '가공품', basePrice: 3500, price: 4000, maxPerPurchase: 5, equippable: false, desc: '피로 -20 · 2시간 뒤 +10 되돌아옴(카페인 리바운드).' },
      { id: 'shop_latte',   name: '카페라떼',    icon: '', iconTexture: 'art_latte', category: 'food', subCategory: '가공품', basePrice: 4200, price: 4800, maxPerPurchase: 5, equippable: false, desc: '피로 -12 · HP +5 · 2시간 뒤 +6 되돌아옴.' },
      { id: 'shop_dessert', name: '수제 디저트', icon: '', iconTexture: 'art_dessert', category: 'food', subCategory: '가공품', basePrice: 5500, price: 6500, maxPerPurchase: 5, equippable: false, desc: '집중력 버프 (입질 표시 강화) 5분.' },
    ],
  },
  pharmacy: {
    kind: 'pharmacy',
    name: '항구 약국',
    greeting: '어디 편찮으세요? 바다에서 다치면 바로 오세요.',
    buysCategories: [],
    sells: [
      // 구급품 — 제작(도면)보다 비싸지만 품질이 높다(재발 억제·자연치유 단축 강화).
      { id: 'shop_bandage',  name: '멸균 붕대',   icon: '', iconTexture: 'art_bandage', category: 'consumable', subCategory: '구급품', basePrice: 5000,  price: 6000,  maxPerPurchase: 10, equippable: false, desc: '출혈을 멎게 한다. 재발 억제가 수제 붕대보다 낫다.' },
      { id: 'shop_splint',   name: '의료용 부목', icon: '', iconTexture: 'art_splint', category: 'consumable', subCategory: '구급품', basePrice: 12000, price: 14000, maxPerPurchase: 5,  equippable: false, desc: '골절 고정. 손질·채집 부상 복귀가 빨라진다.' },
      { id: 'shop_medicine', name: '종합 상비약', icon: '', iconTexture: 'art_medicine', category: 'consumable', subCategory: '구급품', basePrice: 9000,  price: 11000, maxPerPurchase: 10, equippable: false, desc: '감기·독감·식중독·생물중독을 치료하고 HP를 조금 회복한다.' },
      // 제작 재료 (약초·천) — 나머지 재료는 마트·직판장에서 판다.
      MAT_CLOTH,
      MAT_HERB,   // 311차 — 산나물 캐기(산자락 쑥)로도 얻는다
    ],
  },
  /**
   * 생활용품점(사이소) — 135차. Ch1 M1-04 「사이소 영수증」의 **저가 장비 한 벌**이 여기 있다.
   * "그 대는 아까우니까 여기다 쓰지 마" — 테트라포드 구멍치기용 싸구려 세트(합 2만원).
   * 비싼 아버지 릴대를 밑걸림 지옥에 넣지 않게 하는 것이 이 상점의 존재 이유다.
   */
  daily: {
    kind: 'daily',
    name: '생활용품점 사이소',
    greeting: '없는 거 빼고 다 있습니다. 싼 걸로 찾으시면 이쪽.',
    sells: [
      // 141차 — 메인 해금 품목 (M3-09 배를 보러 가자 — 로드 빌딩)
      { id: 'workshop_pro_tools', name: '로드 빌딩 공구 세트', icon: '', iconTexture: 'art_toolset_rod', category: 'etc', subCategory: '재료',
        basePrice: 150000, price: 150000, maxPerPurchase: 1, equippable: false, craftMaterial: true, unlockKey: 'daily_workshop_pro',
        desc: '탁만수가 말해 둔 물건. 대를 깎는 사람에게만.' },
      { id: 'inv_rod_budget', name: '사이소 민물대 2.4m', icon: '', iconTexture: rodArtKey('inv_rod_budget'), category: 'gear', subCategory: '손도구',
        basePrice: 12000, price: 12000, maxPerPurchase: 1, equippable: true, tool: 'rod',
        desc: '싸구려 짧은 대. 테트라포드 구멍치기 전용 — 밑걸림으로 부러져도 아깝지 않다.' },
      { id: 'inv_reel_budget', name: '사이소 소형 스피닝릴', icon: '', iconTexture: reelArtKey('inv_reel_budget'), category: 'gear', subCategory: '릴',
        basePrice: 8000, price: 8000, maxPerPurchase: 1, equippable: true,
        desc: '드랙이 거칠다. 구멍치기처럼 짧게 감아 올리는 조법에는 충분하다.' },
      { id: 'inv_line_nylon3', name: '나일론 원줄 3호 100m', icon: '', iconTexture: 'line_spool_saiso', category: 'tackle', subCategory: '원줄 스풀',
        basePrice: 4000, price: 4000, maxPerPurchase: 5, equippable: false,
        desc: '거친 구멍 바닥에 쓸려도 덜 아픈 값싼 원줄.' },
      GLOVES_WORK,
      // 301차 — 사용자 「사이소에도 저급~중급 야나기바가 있는 걸 실제로 확인 … 생초보를 위한 기본 채비 물품들도 있었음」.
      //  칼은 보급형(새 id · 수율 1.05) + 장인 야나기바(마트와 같은 객체) · 채비는 직판장 채비 코너의 기본 한 벌(같은 객체 — 값 · 묶음 수가 같다).
      KNIFE_YANAGIBA_BASIC, KNIFE_YANAGIBA,
      ...SAISO_BASIC_RIG,
      ...LANDING_DAILY,   // 373 C 뜰채 · 갸프(보급)
      ...SASHIMI_PLATES,   // 309차 — 접시(밤에도 살 수 있게)
      ...CRAFT_LIFE_MATS, MAT_CLOTH,   // 310차 — 생활 제작 재료(철사 · 목재 · 에폭시 · 도료 · 무명천 — 밤에도)
      // 313차 — 캠핑 요리 한 벌(휴대용 스토브 · 부탄 캐니스터 · 코펠 냄비 · 양념)
      ...COOK_STOVE_KIT, ...COOK_POT_CAMP, ...COOK_SEASONINGS,
      // 189차 — 집 화분(나중에는 텃밭)에 물을 준다. 손에 들고 화분 앞에서 [F]
      { id: 'inv_watering_can', name: '물뿌리개', icon: '', iconTexture: 'art_watering_can', category: 'gear', subCategory: '손도구',
        basePrice: 6000, price: 6000, maxPerPurchase: 1, equippable: true, tool: 'watering_can',
        desc: '양철 물뿌리개. 손에 들고 화분 앞에 서면 물을 줄 수 있다.' },
      // 190차 — 집 가구. 사면 집으로 배달되어 「넣어 둔 가구」 칸에 들어간다(가방을 차지하지 않는다)
      ...FURNITURE_SALES,
      // 235차 — 텃밭: 개간 키트 · 씨앗 봉투 · 호미 · 퇴비 · 설비
      { id: 'inv_place_farm', name: '텃밭 개간 키트', icon: '', iconTexture: 'art_farm_kit', category: 'etc', subCategory: '설치형',
        basePrice: 8000, price: 8000, maxPerPurchase: 2, equippable: false, placeKey: 'farm_plot',
        desc: '마당 풀밭에 4×3칸 텃밭 한 구획을 낸다(한 칸 = 2×2 타일). 칸마다 호미로 일궈야 심을 수 있다.' },
      ...dailyFarmEntries(),
      { id: 'inv_headlamp', name: '헤드랜턴 (800lm)', icon: '', iconTexture: 'art_headlamp', category: 'etc', subCategory: '해루질 도구',
        basePrice: 25000, price: 26000, maxPerPurchase: 1, equippable: false, lampLumens: 800,
        desc: '야간 채집 필수 — 루멘이 발견 반경. 100lm당 약 0.55타일.' },
    ],
    buysCategories: ['gear'],   // 224차 — 파는 장비(대 · 릴 · 장갑)는 사서 되판다
  },
  /**
   * 종묘사(238차) — 모종 · 씨앗 · 종구 · 배지와 관리 작업 자재(육묘 트레이 · 지주대 · 유인끈 · 멀칭 비닐 · 복합비료 · 살균제 ·
   * 아인산 · 칼슘액비 · 살충제). 실제 종묘사 · 화원 · 농협 자재센터가 모종과 농약을 함께 판다. 모종은 심는 철에만.
   */
  nursery: {
    kind: 'nursery',
    name: '설악종묘사',
    greeting: '모종은 철 봐 가며 들여요. 고추는 늦서리 지나고 심으세요.',
    sells: [
      ...nurseryFarmEntries(),
    ],
    buysCategories: [],
  },
  /**
   * 방앗간(284차 — 사용자 「방앗간 가게로 하고 병은 180ml · 350ml 두 가지로」) — 곡물 봉투 · 덜어 파는 들기름 · 들깨가루 · 깨소금.
   * 기름 짜기 · 들깨 갈기 · 참깨 볶기는 가게 안 압착기([F])에서 맡긴다(`ui/MillPanel` · `store/MillQueue`). 병은 팔지 않는다.
   */
  // 295차 — 지역 가공장(덕장 · 장아찌 공방 · 순대집): 팔지 않고 맡기기 · 찾기만(창 `ProcessPanel`)
  processor: {
    kind: 'processor',
    name: '특산 가공장',
    greeting: '맡기러 오셨어요? 재료 보여 주세요.',
    sells: [],
    buysCategories: [],
  },
  /**
   * 철물점 — 311차(사용자 「철사/목재/에폭시/도료/천 같은 것들은 식자재마트보다는 철물점 같은 데서 팔아야 하는 거 아니야?」).
   * 생활 제작 재료 넷 + 무명천 + 목장갑. 8~20시 — 밤에는 사이소 · 직판장이 같은 재료를 판다(310).
   */
  hardware: {
    kind: 'hardware',
    name: '철물점',
    greeting: '뭐 만드시게요? 철사 · 목재는 안쪽, 도료는 계산대 옆이에요.',
    sells: [
      ...CRAFT_LIFE_MATS, MAT_CLOTH, GLOVES_WORK, SINKER_BRICK, SINKER_LEAD,
    ],
    buysCategories: [],
  },
  /**
   * 동물병원 — 366차(사용자 「병원이 보호소를 겸함」). 진료 · 약 · 맡기기 · 입양은 접수대 창(`VetPanel`)이 맡고,
   * 이 진열은 이동장 · 손질 용품 · 기본 사료 · 간식.
   */
  vet: {
    kind: 'vet',
    name: '동물병원',
    greeting: '어서 오세요. 아이 데려오셨어요?',
    sells: [...PET_SALES_VET],
    buysCategories: [],
  },
  mill: {
    kind: 'mill',
    name: '설악기름방앗간',
    greeting: '깨 털어 오셨어요? 볶아서 바로 짜 드려요.',
    sells: [
      ...millShopEntries(),
    ],
    buysCategories: [],
  },
  pub: {
    kind: 'pub',
    name: '포구 주점',
    greeting: '조황 얘기나 하면서 한잔 하시죠.',
    buysCategories: [],
    sells: [
      { id: 'shop_makgeolli', name: '막걸리',      icon: '', iconTexture: 'art_makgeolli', category: 'food', subCategory: '가공품', basePrice: 4000, price: 5000, maxPerPurchase: 5, equippable: false, desc: '피로 -20. 술은 갈증을 부른다.' },
      { id: 'shop_anju',      name: '해물 안주',   icon: '', iconTexture: 'art_anju', category: 'food', subCategory: '가공품', basePrice: 12000, price: 15000, maxPerPurchase: 3, equippable: false, desc: 'HP +20, 체온 유지.' },
      { id: 'shop_soju',      name: '소주',        icon: '', iconTexture: 'art_soju', category: 'food', subCategory: '가공품', basePrice: 3000, price: 4000, maxPerPurchase: 5, equippable: false, desc: '피로 -10. 추위는 잊게 해주지만 탈수가 빠르다.' },
    ],
  },
  // 292차 — 낚시용품점(포항 · 거제 · 태안 · 여수 · 울산의 낚시점 POI · 위판 창구 없음 · 매입 없음).
  //  품목은 직판장 · 생활용품점 · 마트의 낚시 물건을 그대로 판다(한 물건 = 한 정의 — 값 · 묶음 · 해금 열쇠가 같다).
  tackle: {
    kind: 'tackle',
    name: '낚시용품점',
    greeting: '밤낚시 가세요? 미끼는 새벽에 들어온 겁니다.',
    buysCategories: [],
    get sells(): ShopEntry[] {
      const pick = (kind: BuildingKind, ids: string[]): ShopEntry[] => SHOP_CATALOG[kind].sells.filter((e) => ids.includes(e.id));
      return [
        // 324차 — 큰 고기용 대 · 릴 · 루어도 낚시용품점에서 산다(직판장과 같은 정의)
        ...SHOP_CATALOG.market.sells.filter((e) => e.category === 'tackle' || LIVE_GEAR_IDS.has(e.id) || isBigGameGear(e.id) || BIG_GAME_TACKLE_IDS.has(e.id)),
        ...pick('daily', ['inv_rod_budget', 'inv_reel_budget', 'inv_line_nylon3', 'inv_headlamp']),
        ...pick('mart', ['inv_breadbait_pack', 'inv_chum_krill_block', 'inv_chum_krill_block_thawed']),
        ...clothingEntries('tackle'),   // 359(2) 갯바위 낚시 패딩 · 우비
        ...LANDING_ALL,   // 373 C 뜰채 · 갸프(세 등급)
        ...CHUM_SCOOP_ALL,   // 405 밑밥 주걱 둘
      ];
    },
  },
  // 359(2) — 옷가게(여러 브랜드 · 해안선 중심) · 브랜드 매장(가게 이름으로 브랜드를 가른다 — `shopDefFor`). 둘 다 옷 수선을 한다
  clothes: {
    kind: 'clothes',
    name: '옷가게',
    greeting: '바닷바람 막을 거 찾으세요? 패딩은 저쪽이에요.',
    buysCategories: [],
    sells: clothingEntries('clothes'),
  },
  brand: {
    kind: 'brand',
    name: '브랜드 매장',
    greeting: '어서 오세요. 이번 철 새로 들어온 겉옷이 있어요.',
    buysCategories: [],
    sells: clothingEntries('brand'),   // 세 브랜드 전부(위키 「파는 곳」 · 되사기 판정) — 실제 매장은 `shopDefFor`가 간판의 브랜드만 남긴다
  },
};

// 359(2) 사이소(싼 겉옷 · 장우산 · 비닐우산) · 편의점(일회용 우비 · 비닐우산)
SHOP_CATALOG.daily.sells.push(...clothingEntries('daily'));
// 365차 — 반려용품(사료 · 간식 · 모래 · 패드 · 샴푸 · 빗 · 발톱깎이 · 장난감) · 큰 사료는 식자재마트
SHOP_CATALOG.daily.sells.push(...PET_SALES_DAILY);
SHOP_CATALOG.mart.sells.push(...PET_SALES_MART);
SHOP_CATALOG.convenience.sells.push(...clothingEntries('convenience'));
// 370차 — 식자재마트 삼겹살(캠핑 불요리) · 식당 갈래 메뉴의 효과 주입(아래 applyItemVitals가 SHOP_CATALOG만 돈다)
SHOP_CATALOG.mart.sells.push(MART_PORK_BELLY as ShopEntry);
for (const e of Object.values(DINE_ITEMS)) applyItemVitals(e);

/** 359(2) 가게 한 곳의 진열 — 브랜드 매장은 간판(가게 이름)의 브랜드만 판다 · 370 식당은 갈래의 메뉴 */
export function shopDefFor(kind: BuildingKind, shopName?: string, dine?: DineStyle, region?: string): ShopDef {
  if (kind === 'restaurant' && dine) {
    const d = DINE_STYLES[dine];
    const legacy = (id: string): ShopEntry | undefined => SHOP_CATALOG.restaurant.sells.find((e) => e.id === id) ?? SHOP_CATALOG.pub.sells.find((e) => e.id === id);
    return { ...SHOP_CATALOG.restaurant, name: d.nameKo, greeting: d.greetKo, buysProduce: d.buysProduce, sells: dineMenu(dine, legacy, region) as ShopEntry[] };
  }
  // 403차 — 종묘사는 그 고장 씨앗을 더 판다(그 고장에서만 — 홈타운 종묘사는 속초 것)
  if (kind === 'nursery' && region) {
    const local = localSeedEntries(region === 'hometown' ? 'gangwon_sokcho' : region) as ShopEntry[];
    if (local.length) return { ...SHOP_CATALOG.nursery, sells: [...local, ...SHOP_CATALOG.nursery.sells] };
  }
  if (kind !== 'brand') return SHOP_CATALOG[kind];
  const b = brandOfShopName(shopName) ?? 'tideway';
  const bd = CLOTHING_BRANDS[b];
  return { ...SHOP_CATALOG.brand, name: `${bd.nameKo} ${bd.logo}`, sells: clothingEntries('brand', b) };
}

// 소모품 효과(회복치·구급품)를 단일 테이블에서 주입 — 카탈로그 리터럴에 수치를 중복해 적지 않는다.
// ⚠ 188차 — `applyItemVitals`는 **빈 필드만** 채운다. 여기 리터럴(초코바·생수·주먹밥의 허기·수분)이 남아 있어
//   영양표(FoodNutrition) 파생값을 덮고 있었다 — 상세창 '영양' 줄과 실제 회복치가 서로 달랐다(AG ②e).
// (같은 테이블을 시드 생성·세이브 로드 백필도 쓴다 → 값을 고치면 구세이브까지 자동 정합)
for (const def of Object.values(SHOP_CATALOG)) {
  for (const e of def.sells) applyItemVitals(e);
}

/** 224차 — 가게가 파는 물건 id(산 물건 되사기 판정 — `shopBuysItem`). 번들 구성품 id도 넣는다 */
/** 프롤로그 냉동 오징어 id — `store/Prologue.ts`와 같은 값(스토어 import는 순환이라 값만 둔다) */
const PROLOGUE_SQUID_ITEM_ID = 'inv_frozen_squid';
const SHOP_ITEM_IDS = new Set<string>();
for (const def of Object.values(SHOP_CATALOG)) for (const e of def.sells) {
  SHOP_ITEM_IDS.add(e.id);
  for (const b of e.bundle ?? []) SHOP_ITEM_IDS.add(b.tpl.id);
  if (e.unpack) SHOP_ITEM_IDS.add(e.unpack.id);
}
for (const id of Object.keys(DINE_ITEMS)) SHOP_ITEM_IDS.add(id);   // 370차 — 식당 갈래 메뉴

/**
 * 223차 — 도면 종이. 도면 DB의 `learn: { via: 'shop' }` 가 가게(건물 종류)와 값을 정한다 —
 * 도면을 하나 더 팔려면 core 도면에 얻는 길만 적으면 된다(여기는 고치지 않는다).
 * 사서 가방에서 「도면 읽기」 → 그 도면을 만들 줄 알게 된다. 이미 아는 도면은 가게 목록에서 빠진다(ShopPanel).
 */
for (const bp of CRAFT_BLUEPRINTS) {
  if (bp.learn?.via !== 'shop') continue;
  const def = SHOP_CATALOG[bp.learn.shop as BuildingKind];
  if (!def) continue;
  const where = bp.station === 'hand' ? '맨손으로' : '작업대에서';
  def.sells.push({
    id: blueprintPaperId(bp.id), name: `${bp.nameKo} 도면`, icon: '', iconTexture: 'art_blueprint',
    category: 'etc', subCategory: '도면', basePrice: Math.round(bp.learn.priceWon * 0.4 / 100) * 100,
    price: bp.learn.priceWon, maxPerPurchase: 1, equippable: false, blueprintId: bp.id,
    desc: `읽으면 ${where} 「${bp.nameKo}」를 만들 줄 알게 된다.`,
  });
}

/**
 * 224차 — 가게가 손님에게서 사들이는가(사용자 지시 「장비는 사서 되팔 수 있으나, 미끼 · 소모품은 사지 않는다」).
 *  - 장비(`gear` — 대 · 릴 · 옷 · 뜰채 · 장갑)는 그 가게가 매입 갈래에 `gear`를 두었을 때.
 *  - 먹을거리(`food`)는 **손님이 잡거나 만든 것**만 — 어획물 · 손질물 · 부산물 · 요리 · 회 접시.
 *    가게에서 산 주먹밥 · 통조림 · 활어 같은 가공품은 되사지 않는다(사서 되파는 돈벌이 차단).
 *  - 그 밖의 갈래(미끼 · 채비 · 소모품 · 재료 · 기타)는 사들이지 않는다.
 */
export function shopBuysItem(
  def: Pick<ShopDef, 'buysCategories' | 'buysProduce'>,
  i: Pick<InvItemTemplate, 'id' | 'category' | 'speciesId' | 'dish' | 'dishInstance' | 'sashimi' | 'byproductKind' | 'subCategory' | 'catchMethod'>,
): boolean {
  // 235차 — 텃밭 농산물은 식자재마트 · 식당만 산다(직판장은 수산물 가게다)
  //  284차 — 털어 낸 낱알(g)은 사지 않는다(봉지에 담아 판다 — 사용자 「상품성을 지니는 수준을 중량으로」)
  if (i.subCategory === PRODUCE_SUB) return !!def.buysProduce && !produceUnitG(i.id);
  // 295차 — 가공품(과메기 · 장아찌 · 순대 · 대구포 · 반건조 옥돔)은 직판장 · 식자재마트 · 식당이 산다. 산 것(`bought`)은 되팔지 못한다
  if (i.subCategory === PROCESSED_SUB) return i.catchMethod !== 'bought' && (def.buysCategories.includes('food') || !!def.buysProduce);
  // 284차 — 방앗간에서 짠 기름병(따지 않은 것)도 농산물처럼 산다. 병은 가게가 팔지 않으니 되파는 길이 없다
  if (oilBottleDef(i.id)) return !!def.buysProduce;
  // 285차 — 갈무리해 나온 것(말린 시래기 · 수염차 · 장아찌)도 농산물 가게(식자재마트 · 식당)가 산다 — 가게는 팔지 않는다
  if (i.subCategory === CURE_SUB) return !!def.buysProduce;
  if (!def.buysCategories.includes(i.category)) return false;
  if (i.category === 'gear') return true;
  if (i.category === 'food') {
    // 234차 — 프롤로그 「얼린 오징어를 직판장에 판다」의 그 오징어(아버지 냉동고 몫 — 가게에서 산 것이 아니다).
    //  224차 매입 규칙이 이 오징어를 빼먹어 새 게임이 프롤로그 판매 단계에서 멈췄다(`store/Prologue.ts` PROLOGUE_SQUID_ID).
    if (i.id === PROLOGUE_SQUID_ITEM_ID) return true;
    if (SHOP_ITEM_IDS.has(i.id) || i.catchMethod === 'bought') return false;
    return !!(i.speciesId || i.dish || i.dishInstance || i.sashimi || i.byproductKind)
      || ['어획물', '손질 필렛', '손질 통마리', '부산물', '요리'].includes(i.subCategory);
  }
  return false;
}

/** 건물 배치용 종류 순환 배열 (POI 인덱스 → 건물 종류) */
export const BUILDING_KIND_CYCLE: BuildingKind[] = [
  'restaurant', 'convenience', 'cafe', 'mart', 'market', 'pub', 'pharmacy', 'daily',
];
