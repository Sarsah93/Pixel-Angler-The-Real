/**
 * @file PetItems.ts
 * @description 365차 — 반려동물 먹이 · 용품 아이템 표와 「뜯어 쓰는 양」 셈
 *
 * 사용자 결정(365 묻기 둘째 묶음):
 *  - 편의점 = 작은 포장(사료 1kg · 파우치 · 캔 · 간식 · 패드) · 식자재마트 = 큰 포장(사료 2 · 6kg · 모래) ·
 *    생활용품점 사이소 = 반려용품 전부 + 기본 사료 · 동물병원(366)은 다음 차수.
 *  - 사료는 무게(g)로 준다 — 봉지 하나에 든 g(`packUses`)에서 한 끼씩 덜고, 뜯은 봉지에 남은 g(`openUses`)을 보여 준다.
 *  - 모래 · 패드 · 샴푸도 같은 셈(한 개에 든 치우기 · 목욕 횟수).
 */
import type { InvItem } from '../store/InventoryStore.js';
import type { ShopEntry } from './ShopCatalog.js';
import { HARNESS_SHAPES, HARNESS_SIZES, HARNESS_SHAPE_KO, harnessItemId, type HarnessShape, type HarnessSize } from '@tra/core';

type PetEntry = Omit<ShopEntry, 'price' | 'maxPerPurchase'>;

const ETC = { icon: '', equippable: false } as const;

/** 사료 봉지 — 무게별 */
function kibble(sp: 'cat' | 'dog', kg: number, base: number): PetEntry {
  const ko = sp === 'cat' ? '고양이' : '강아지';
  return {
    ...ETC, id: `pet_kibble_${sp}_${kg}kg`, name: `${ko} 사료 (${kg}kg)`, iconTexture: `px:it_pet_kibble_${sp}`,
    category: 'consumable', subCategory: '반려동물', basePrice: base, weightG: kg * 1000,
    petFood: 'kibble', petSpecies: sp, packUses: kg * 1000,
    desc: `${ko} 건사료. 밥그릇에 한 끼씩 덜어 준다.`,
  } as PetEntry;
}

/**
 * 368(2) 하네스 셋 × 몸집 셋 — 사용자 결정 「Y자 · H자 · 조끼형」 · 효과는 몸집에 맞는 것만 채울 수 있다.
 * 값은 시판 언저리(조끼가 가장 비싸고 H자가 가장 싸다 · 큰 치수일수록 비싸다).
 */
const HARNESS_PRICE: Readonly<Record<HarnessShape, readonly [number, number, number]>> = {
  y: [19000, 25000, 32000], h: [15000, 19000, 24000], vest: [22000, 28000, 36000],
};
const HARNESS_DESC: Readonly<Record<HarnessShape, string>> = {
  y: '가슴을 Y자로 감싼다. 어깨가 자유로워 잘 뛰는 아이에게 좋다.',
  h: '목과 가슴을 두 띠로 두른다. 입히고 벗기기 쉽다.',
  vest: '몸통을 천으로 감싼다. 목에 걸리는 힘이 가장 적다.',
};
const HARNESS_SIZE_KO: Readonly<Record<HarnessSize, string>> = { S: '소형', M: '중형', L: '대형' };
function harnessEntries(): Record<string, PetEntry> {
  const out: Record<string, PetEntry> = {};
  for (const shape of HARNESS_SHAPES) HARNESS_SIZES.forEach((size, i) => {
    const id = harnessItemId(shape, size);
    out[id] = { ...ETC, id, name: `${HARNESS_SHAPE_KO[shape]} (${size})`, iconTexture: `px:it_pet_harness_${shape}`, category: 'etc', subCategory: '반려동물',
      basePrice: HARNESS_PRICE[shape][i]!, weightG: [90, 140, 220][i]!, desc: `${HARNESS_DESC[shape]} ${HARNESS_SIZE_KO[size]}견용.` } as PetEntry;
  });
  return out;
}
/** 반려동물 아이템 정의(가게가 같은 정의를 쓴다 — 값만 가게마다) */
export const PET_ITEMS: Readonly<Record<string, PetEntry>> = {
  pet_kibble_cat_1kg: kibble('cat', 1, 9000),
  pet_kibble_cat_2kg: kibble('cat', 2, 15000),
  pet_kibble_cat_6kg: kibble('cat', 6, 38000),
  pet_kibble_dog_1kg: kibble('dog', 1, 8000),
  pet_kibble_dog_2kg: kibble('dog', 2, 13000),
  pet_kibble_dog_6kg: kibble('dog', 6, 33000),
  pet_pouch_cat: { ...ETC, id: 'pet_pouch_cat', name: '고양이 파우치 (85g)', iconTexture: 'px:it_pet_pouch', category: 'consumable', subCategory: '반려동물',
    basePrice: 1300, weightG: 85, petFood: 'wet', petSpecies: 'cat', desc: '촉촉한 습식 한 끼. 고양이가 좋아한다.' } as PetEntry,
  pet_can_dog: { ...ETC, id: 'pet_can_dog', name: '강아지 캔 (100g)', iconTexture: 'px:it_pet_can', category: 'consumable', subCategory: '반려동물',
    basePrice: 1600, weightG: 100, petFood: 'wet', petSpecies: 'dog', desc: '고기 습식 한 끼. 강아지가 좋아한다.' } as PetEntry,
  pet_treat_cat: { ...ETC, id: 'pet_treat_cat', name: '짜 먹는 고양이 간식', iconTexture: 'px:it_pet_treat_cat', category: 'consumable', subCategory: '반려동물',
    basePrice: 700, weightG: 14, petFood: 'treat', petSpecies: 'cat', desc: '손에 들고 짜 주는 간식. 「이리 와」를 가르칠 때 쓴다.' } as PetEntry,
  pet_treat_dog: { ...ETC, id: 'pet_treat_dog', name: '강아지 육포 간식', iconTexture: 'px:it_pet_treat_dog', category: 'consumable', subCategory: '반려동물',
    basePrice: 400, weightG: 10, petFood: 'treat', petSpecies: 'dog', desc: '작은 육포. 손에 들고 명령을 가르칠 때 쓴다.' } as PetEntry,
  pet_litter: { ...ETC, id: 'pet_litter', name: '고양이 모래 (5kg)', iconTexture: 'px:it_pet_litter', category: 'consumable', subCategory: '반려동물',
    basePrice: 7000, weightG: 5000, petSupply: 'litter', packUses: 12, desc: '고양이 화장실 모래. 한 봉지로 열두 번쯤 갈아 준다.' } as PetEntry,
  pet_pads: { ...ETC, id: 'pet_pads', name: '배변패드 (30매)', iconTexture: 'px:it_pet_pads', category: 'consumable', subCategory: '반려동물',
    basePrice: 9000, weightG: 1200, petSupply: 'pad', packUses: 30, desc: '강아지 배변판에 까는 패드. 치울 때마다 한 장.' } as PetEntry,
  pet_shampoo: { ...ETC, id: 'pet_shampoo', name: '반려동물 샴푸', iconTexture: 'px:it_pet_shampoo', category: 'consumable', subCategory: '반려동물',
    basePrice: 8000, weightG: 300, petSupply: 'shampoo', packUses: 10, desc: '순한 샴푸 한 병. 열 번쯤 씻긴다.' } as PetEntry,
  pet_brush: { ...ETC, id: 'pet_brush', name: '반려동물 빗', iconTexture: 'px:it_pet_brush', category: 'etc', subCategory: '반려동물',
    basePrice: 6000, weightG: 80, petTool: 'brush', desc: '죽은 털을 빗어 낸다. 결대로 빗어야 좋아한다.' } as PetEntry,
  pet_clipper: { ...ETC, id: 'pet_clipper', name: '발톱깎이', iconTexture: 'px:it_pet_clipper', category: 'etc', subCategory: '반려동물',
    basePrice: 5000, weightG: 60, petTool: 'clipper', desc: '끝만 살짝. 깊이 깎으면 아파한다.' } as PetEntry,
  pet_wand: { ...ETC, id: 'pet_wand', name: '낚싯대 장난감', iconTexture: 'px:it_pet_wand', category: 'etc', subCategory: '반려동물',
    basePrice: 4000, weightG: 50, petTool: 'wand', desc: '깃털 달린 막대. 고양이가 숨었다가 뛰어든다.' } as PetEntry,
  pet_ball: { ...ETC, id: 'pet_ball', name: '강아지 공', iconTexture: 'px:it_pet_ball', category: 'etc', subCategory: '반려동물',
    basePrice: 3000, weightG: 60, petTool: 'ball', desc: '던지면 물어 온다.' } as PetEntry,
  // 366차 — 이동장(병원 · 맡기기에 데려갈 때) · 작은 이동장 9kg까지 · 켄넬 40kg까지
  pet_carrier: { ...ETC, id: 'pet_carrier', name: '반려동물 이동장', iconTexture: 'px:it_pet_carrier', category: 'etc', subCategory: '반려동물',
    basePrice: 35000, weightG: 1200, petCarrier: 'small', desc: '고양이 · 작은 개를 넣어 들고 다닌다. 9kg까지.' } as PetEntry,
  pet_kennel: { ...ETC, id: 'pet_kennel', name: '대형 켄넬', iconTexture: 'px:it_pet_kennel', category: 'etc', subCategory: '반려동물',
    basePrice: 89000, weightG: 4500, petCarrier: 'kennel', desc: '중형견까지 들어가는 큰 켄넬. 40kg까지. 무겁다.' } as PetEntry,
  // 368차 — 산책(목줄 · 맹견 입마개 · 배변봉투 30매 — 한 번에 한 장)
  pet_leash: { ...ETC, id: 'pet_leash', name: '강아지 목줄 (2m)', iconTexture: 'px:it_pet_leash', category: 'etc', subCategory: '반려동물',
    basePrice: 12000, weightG: 150, desc: '산책 줄. 이게 있어야 강아지와 밖에 나간다.' } as PetEntry,
  pet_muzzle: { ...ETC, id: 'pet_muzzle', name: '바구니 입마개', iconTexture: 'px:it_pet_muzzle', category: 'etc', subCategory: '반려동물',
    basePrice: 18000, weightG: 120, desc: '숨 쉬고 물도 마실 수 있는 바구니 모양. 맹견은 밖에서 꼭 씌운다.' } as PetEntry,
  pet_poop_bags: { ...ETC, id: 'pet_poop_bags', name: '배변봉투 (30매)', iconTexture: 'px:it_pet_poop_bags', category: 'consumable', subCategory: '반려동물',
    basePrice: 2500, weightG: 60, packUses: 30, desc: '산책길에 싼 것을 담아 온다. 한 번에 한 장.' } as PetEntry,
  ...harnessEntries(),
};

/** 진열 줄 — 값은 기본값 그대로(병원은 조금 더) */
function harnessShop(markup = 1): ShopEntry[] {
  const out: ShopEntry[] = [];
  for (const shape of HARNESS_SHAPES) HARNESS_SIZES.forEach((size, i) => out.push(petShopEntry(harnessItemId(shape, size), Math.round((HARNESS_PRICE[shape][i]! * markup) / 500) * 500, 1)));
  return out;
}

/** 가게 진열 한 줄 */
export function petShopEntry(id: string, price: number, max = 5, packQty?: number): ShopEntry {
  const d = PET_ITEMS[id];
  if (!d) throw new Error(`[PetItems] 없는 id: ${id}`);
  return { ...d, price, maxPerPurchase: max, ...(packQty ? { packQty } : {}) } as ShopEntry;
}

/** 편의점(작은 포장 · 24시간) */
export const PET_SALES_CONVENIENCE: ShopEntry[] = [
  petShopEntry('pet_kibble_cat_1kg', 11000, 3), petShopEntry('pet_kibble_dog_1kg', 10000, 3),
  petShopEntry('pet_pouch_cat', 1800, 10), petShopEntry('pet_can_dog', 2000, 10),
  petShopEntry('pet_treat_cat', 3500, 5, 4), petShopEntry('pet_treat_dog', 4500, 5, 10),
  petShopEntry('pet_pads', 11000, 3), petShopEntry('pet_poop_bags', 3000, 5),
];

/** 식자재마트(큰 포장) */
export const PET_SALES_MART: ShopEntry[] = [
  petShopEntry('pet_kibble_cat_2kg', 16000, 3), petShopEntry('pet_kibble_cat_6kg', 39000, 2),
  petShopEntry('pet_kibble_dog_2kg', 14000, 3), petShopEntry('pet_kibble_dog_6kg', 34000, 2),
  petShopEntry('pet_litter', 7500, 4),
];

/** 생활용품점 사이소(반려용품 전부 + 기본 사료) */
export const PET_SALES_DAILY: ShopEntry[] = [
  petShopEntry('pet_kibble_cat_2kg', 17000, 3), petShopEntry('pet_kibble_dog_2kg', 15000, 3),
  petShopEntry('pet_pouch_cat', 1500, 10), petShopEntry('pet_can_dog', 1800, 10),
  petShopEntry('pet_treat_cat', 3000, 5, 4), petShopEntry('pet_treat_dog', 4000, 5, 10),
  petShopEntry('pet_litter', 8000, 4), petShopEntry('pet_pads', 10000, 3), petShopEntry('pet_shampoo', 9000, 2),
  petShopEntry('pet_brush', 7000, 1), petShopEntry('pet_clipper', 6000, 1), petShopEntry('pet_wand', 4500, 2), petShopEntry('pet_ball', 3500, 2),
  petShopEntry('pet_leash', 12000, 1), petShopEntry('pet_muzzle', 18000, 1), petShopEntry('pet_poop_bags', 2500, 5),
];

/** 366차 — 동물병원(이동장 · 손질 용품 · 기본 사료 · 간식) */
export const PET_SALES_VET: ShopEntry[] = [
  petShopEntry('pet_carrier', 38000, 1), petShopEntry('pet_kennel', 92000, 1),
  petShopEntry('pet_kibble_cat_2kg', 18000, 3), petShopEntry('pet_kibble_dog_2kg', 16000, 3),
  petShopEntry('pet_treat_cat', 3500, 5, 4), petShopEntry('pet_treat_dog', 4500, 5, 10),
  petShopEntry('pet_shampoo', 9500, 2), petShopEntry('pet_brush', 7500, 1), petShopEntry('pet_clipper', 6500, 1),
  petShopEntry('pet_leash', 14000, 1), petShopEntry('pet_muzzle', 19000, 1), petShopEntry('pet_poop_bags', 2800, 5),
];

/** 사이소도 작은 이동장을 판다 */
PET_SALES_DAILY.push(petShopEntry('pet_carrier', 36000, 1));
// 368(2) 하네스 — 사이소 · 동물병원
PET_SALES_DAILY.push(...harnessShop());
PET_SALES_VET.push(...harnessShop(1.08));

// ── 뜯어 쓰는 양 ────────────────────────────────────────

/** 가방에 든 이 아이템의 남은 양 전체(뜯은 것 + 새것) */
export function packRemaining(it: Pick<InvItem, 'qty' | 'packUses' | 'openUses'>): number {
  const per = it.packUses ?? 1;
  if (it.qty <= 0) return 0;
  return (it.openUses ?? per) + (it.qty - 1) * per;
}

/**
 * 양을 덜어 낸다(아이템을 고친다) — 뜯은 것에서 먼저, 모자라면 새것을 뜯는다. 덜어 낸 양을 돌려준다.
 * 개수가 0이 되면 부르는 쪽이 가방에서 지운다(`qty <= 0`).
 */
export function takeFromPack(it: Pick<InvItem, 'qty' | 'packUses' | 'openUses'>, amount: number): number {
  const per = it.packUses ?? 1;
  let need = Math.max(0, amount), got = 0;
  while (need > 0 && it.qty > 0) {
    const open = it.openUses ?? per;
    const take = Math.min(open, need);
    got += take; need -= take;
    const left = open - take;
    if (left <= 0) { it.qty -= 1; it.openUses = undefined; } else it.openUses = left;
  }
  return got;
}

/** 남은 양 말(사람 말) — 사료 「1,240g」 · 모래 「3번」 */
export function packLeftLabel(it: Pick<InvItem, 'qty' | 'packUses' | 'openUses' | 'petFood' | 'petSupply'>): string {
  const n = packRemaining(it);
  if (it.petFood === 'kibble') return n >= 1000 ? `${(n / 1000).toFixed(n % 1000 ? 2 : 0)}kg` : `${n}g`;
  return `${n}번`;
}
