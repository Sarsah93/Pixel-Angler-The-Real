/**
 * @file ClothingCatalog.ts
 * @description 359(2) — 주인공 겉옷 · 우산(패딩 점퍼 · 경량 패딩 조끼 · 우비 · 우산)과 브랜드 · 내구도 · 수선.
 *
 * 사용자 결정(359(2)):
 *  - 새 옷 넷 = 패딩 점퍼 · 경량 패딩 조끼 · 우비 · 우산. 상세보기 그림은 복셀 인형에서 옷만 구워 낸다(나중에 바꿀 수 있다).
 *  - 따뜻함 = 패딩 두 겹 · 조끼 한 겹(먼바다는 조금 더) · 우비 · 우산은 「비에 젖음」 몫을 막는다(추위는 못 막는다).
 *  - 파는 곳 = 사이소(싼 아웃도어 — 내구도 · 디자인이 구림) · 편의점(일회용 우비 · 비닐우산) · 낚시용품점(낚시용) ·
 *    옷가게(여러 브랜드 · 평상복) · 브랜드 매장(한 브랜드만 · 비싸고 튼튼).
 *  - 브랜드 셋(가상 이름 — 실제 상표 아님) = 중가 「해안선 TIDEWAY」 · 낚시 전문 「갯바위 ROCKLINE」 · 고급 「먼바다 FARSEA」.
 *  - 싼 옷 ↔ 브랜드 옷 차이 = 내구도 · 디자인(한 색 ↔ 배색 · 반사띠 · 색 고르기) · 따뜻함 · 무게 · 우비 방수력.
 *  - 다 닳으면 따뜻함 · 방수가 절반 · 옷가게 · 브랜드 매장에서 수선(브랜드 옷은 그 브랜드 매장에서 싸게).
 *  - 우산은 비 올 때 저절로 편다(낚시 · 채집 · 자전거면 접는다) · 바람 센 날(`UMBRELLA_WIND_MS`)은 펴지 않는다.
 * 순수 데이터 + 순수 함수(브라우저 · Phaser 없음).
 */

export type ClothingKind = 'padding' | 'lightVest' | 'raincoat' | 'umbrella';
export type ClothingBrand = 'saiso' | 'cvs' | 'tideway' | 'rockline' | 'farsea';
/** 파는 가게 종류(클라이언트 `BuildingKind`와 같은 글자 — 옷가게 `clothes` · 브랜드 매장 `brand`) */
export type ClothingShop = 'daily' | 'convenience' | 'tackle' | 'clothes' | 'brand';

export interface ClothingBrandDef {
  id: ClothingBrand;
  nameKo: string;
  /** 로고(영문 표기) — 간판 · 상세보기 */
  logo: string;
  descKo: string;
}

export const CLOTHING_BRANDS: Record<ClothingBrand, ClothingBrandDef> = {
  saiso: { id: 'saiso', nameKo: '사이소', logo: 'SAISO', descKo: '생활용품점 자체 상품. 값은 싸지만 금방 닳고 모양이 투박하다.' },
  cvs: { id: 'cvs', nameKo: '편의점', logo: 'GX24', descKo: '갑자기 비가 올 때 사는 일회용품.' },
  tideway: { id: 'tideway', nameKo: '해안선', logo: 'TIDEWAY', descKo: '중간 값의 아웃도어 브랜드. 바닷가 마을 옷가게 어디에나 있다.' },
  rockline: { id: 'rockline', nameKo: '갯바위', logo: 'ROCKLINE', descKo: '낚시 전문 의류. 방수 겉감과 반사띠 — 밤 갯바위에서 눈에 띈다.' },
  farsea: { id: 'farsea', nameKo: '먼바다', logo: 'FARSEA', descKo: '고급 기능성 브랜드. 가볍고 오래 간다.' },
};

export interface ClothingSpec {
  id: string;
  nameKo: string;
  nameEn: string;
  kind: ClothingKind;
  brand: ClothingBrand;
  price: number;
  /** 무게(kg) — 짐 무게 */
  weightKg: number;
  /** 추위를 막는 겹 수(오한 계산 — 다른 옷과 합쳐 최대 3) */
  warm: number;
  /** 비에 젖음을 막는 몫(0 ~ 1) — 우산은 펼쳤을 때 */
  rainBlock: number;
  /** 밖에서 입은(펼친) 시간으로 다 닳기까지(게임 시간 h) — 비 오는 동안은 두 배로 닳는다 */
  lifeHours: number;
  /** 겉감 색 */
  color: number;
  /** 배색(어깨 요크 · 우산은 없음) — 없으면 한 색 */
  trim?: number;
  /** 가슴 반사띠 */
  reflect?: boolean;
  shops: ClothingShop[];
  descKo: string;
}

/** 브랜드 옷은 색을 고른다 — 같은 옷의 색 갈래(이름 꼬리에 색 이름) */
interface Colorway { suffix: string; suffixEn: string; color: number; trim?: number }

const BASE: (Omit<ClothingSpec, 'id' | 'nameKo' | 'nameEn' | 'color' | 'trim'> & { key: string; nameKo: string; nameEn: string; colors: Colorway[] })[] = [
  // ── 패딩 점퍼 ──
  { key: 'pad_saiso', nameKo: '사이소 패딩 점퍼', nameEn: 'SAISO Padded Jacket', kind: 'padding', brand: 'saiso', price: 39000, weightKg: 1.3, warm: 2, rainBlock: 0.15, lifeHours: 120,
    colors: [{ suffix: '', suffixEn: '', color: 0x4a4f58 }], shops: ['daily'], descKo: '두툼하지만 무겁고 솔기가 금방 터진다. 바다 바람은 그럭저럭 막는다.' },
  { key: 'pad_tideway', nameKo: '해안선 패딩 점퍼', nameEn: 'TIDEWAY Padded Jacket', kind: 'padding', brand: 'tideway', price: 89000, weightKg: 1.0, warm: 2, rainBlock: 0.3, lifeHours: 320,
    colors: [{ suffix: '남색', suffixEn: 'Navy', color: 0x2f4a6c, trim: 0xd8c08a }, { suffix: '국방', suffixEn: 'Olive', color: 0x55623f, trim: 0xe8e2d4 }],
    shops: ['clothes', 'brand'], descKo: '어깨 배색이 들어간 중간 값 패딩. 가볍고 오래 입는다.' },
  { key: 'pad_rockline', nameKo: '갯바위 낚시 패딩', nameEn: 'ROCKLINE Fishing Down', kind: 'padding', brand: 'rockline', price: 139000, weightKg: 0.9, warm: 2.3, rainBlock: 0.55, lifeHours: 480, reflect: true,
    colors: [{ suffix: '먹색', suffixEn: 'Charcoal', color: 0x34383f, trim: 0xe0702a }, { suffix: '바다', suffixEn: 'Ocean', color: 0x1f4f7a, trim: 0xe8e2d4 }],
    shops: ['tackle', 'brand'], descKo: '방수 겉감에 가슴 반사띠. 물보라 맞는 갯바위에서 버틴다.' },
  { key: 'pad_farsea', nameKo: '먼바다 다운 패딩', nameEn: 'FARSEA Down Parka', kind: 'padding', brand: 'farsea', price: 239000, weightKg: 0.7, warm: 2.8, rainBlock: 0.4, lifeHours: 720,
    colors: [{ suffix: '진홍', suffixEn: 'Crimson', color: 0x8a2f2f, trim: 0x1f2a3a }, { suffix: '검정', suffixEn: 'Black', color: 0x24262b, trim: 0xb5332a }, { suffix: '아이보리', suffixEn: 'Ivory', color: 0xe6dfcc, trim: 0x2f4a6c }],
    shops: ['brand'], descKo: '거위털을 채운 고급 다운. 가장 가볍고 가장 따뜻하다.' },
  // ── 경량 패딩 조끼 ──
  { key: 'vest_saiso', nameKo: '사이소 경량 조끼', nameEn: 'SAISO Light Vest', kind: 'lightVest', brand: 'saiso', price: 19000, weightKg: 0.5, warm: 1, rainBlock: 0, lifeHours: 120,
    colors: [{ suffix: '', suffixEn: '', color: 0x3a3f4a }], shops: ['daily'], descKo: '얇은 누빔 조끼. 쌀쌀한 날 한 겹.' },
  { key: 'vest_tideway', nameKo: '해안선 경량 조끼', nameEn: 'TIDEWAY Light Vest', kind: 'lightVest', brand: 'tideway', price: 49000, weightKg: 0.35, warm: 1, rainBlock: 0.1, lifeHours: 320,
    colors: [{ suffix: '국방', suffixEn: 'Olive', color: 0x5b6637, trim: 0xe8e2d4 }, { suffix: '남색', suffixEn: 'Navy', color: 0x2f3f6c, trim: 0xd8c08a }],
    shops: ['clothes', 'brand'], descKo: '가볍게 걸치는 누빔 조끼. 팔이 자유로워 던지기가 편하다.' },
  { key: 'vest_farsea', nameKo: '먼바다 경량 조끼', nameEn: 'FARSEA Light Vest', kind: 'lightVest', brand: 'farsea', price: 99000, weightKg: 0.25, warm: 1.3, rainBlock: 0.1, lifeHours: 640,
    colors: [{ suffix: '검정', suffixEn: 'Black', color: 0x2a2b2e, trim: 0xb5332a }, { suffix: '모래', suffixEn: 'Sand', color: 0xc8b48a, trim: 0x3a3f46 }],
    shops: ['brand'], descKo: '다운을 얇게 채운 조끼. 무게를 거의 느끼지 못한다.' },
  // ── 우비 ──
  { key: 'rain_cvs', nameKo: '일회용 우비', nameEn: 'Disposable Poncho', kind: 'raincoat', brand: 'cvs', price: 3000, weightKg: 0.15, warm: 0, rainBlock: 0.5, lifeHours: 6,
    colors: [{ suffix: '', suffixEn: '', color: 0xd6e4ea }], shops: ['convenience', 'daily'], descKo: '얇은 비닐 우비. 갑자기 쏟아질 때 한나절 버틴다.' },
  { key: 'rain_saiso', nameKo: '사이소 우비', nameEn: 'SAISO Raincoat', kind: 'raincoat', brand: 'saiso', price: 15000, weightKg: 0.6, warm: 0.3, rainBlock: 0.6, lifeHours: 100,
    colors: [{ suffix: '', suffixEn: '', color: 0xe0c22e }], shops: ['daily'], descKo: '노란 비옷. 솔기로 물이 조금씩 샌다.' },
  { key: 'rain_rockline', nameKo: '갯바위 낚시 우비', nameEn: 'ROCKLINE Rain Shell', kind: 'raincoat', brand: 'rockline', price: 79000, weightKg: 0.8, warm: 0.5, rainBlock: 1, lifeHours: 480, reflect: true,
    colors: [{ suffix: '바다', suffixEn: 'Ocean', color: 0x2a4a7a, trim: 0xe0702a }, { suffix: '주황', suffixEn: 'Orange', color: 0xd8642a, trim: 0x34383f }],
    shops: ['tackle', 'brand'], descKo: '심실링 방수 겉옷. 비도 물보라도 들이치지 않는다.' },
  { key: 'rain_farsea', nameKo: '먼바다 레인 재킷', nameEn: 'FARSEA Rain Jacket', kind: 'raincoat', brand: 'farsea', price: 179000, weightKg: 0.5, warm: 0.6, rainBlock: 1, lifeHours: 760,
    colors: [{ suffix: '청록', suffixEn: 'Teal', color: 0x1f5a4a, trim: 0xe8e2d4 }, { suffix: '먹색', suffixEn: 'Charcoal', color: 0x2e3238, trim: 0xd8c08a }],
    shops: ['brand'], descKo: '숨 쉬는 방수 막. 오래 입어도 안이 눅눅하지 않다.' },
  // ── 우산 ──
  { key: 'umb_cvs', nameKo: '비닐우산', nameEn: 'Clear Umbrella', kind: 'umbrella', brand: 'cvs', price: 5000, weightKg: 0.3, warm: 0, rainBlock: 1, lifeHours: 20,
    colors: [{ suffix: '', suffixEn: '', color: 0xdbe6ea }], shops: ['convenience', 'daily'], descKo: '투명 비닐우산. 살이 약해 금방 휜다.' },
  { key: 'umb_saiso', nameKo: '사이소 장우산', nameEn: 'SAISO Umbrella', kind: 'umbrella', brand: 'saiso', price: 12000, weightKg: 0.5, warm: 0, rainBlock: 1, lifeHours: 80,
    colors: [{ suffix: '', suffixEn: '', color: 0x2a2b2e }], shops: ['daily'], descKo: '검은 장우산. 무겁지만 넉넉하다.' },
  { key: 'umb_tideway', nameKo: '해안선 장우산', nameEn: 'TIDEWAY Umbrella', kind: 'umbrella', brand: 'tideway', price: 35000, weightKg: 0.45, warm: 0, rainBlock: 1, lifeHours: 300,
    colors: [{ suffix: '남색', suffixEn: 'Navy', color: 0x2f3f6c }, { suffix: '체크 빨강', suffixEn: 'Red', color: 0xb5332a }], shops: ['clothes', 'brand'], descKo: '튼튼한 살 여덟 개. 바닷바람에도 잘 뒤집히지 않는다.' },
  { key: 'umb_farsea', nameKo: '먼바다 자동 우산', nameEn: 'FARSEA Auto Umbrella', kind: 'umbrella', brand: 'farsea', price: 69000, weightKg: 0.4, warm: 0, rainBlock: 1, lifeHours: 600,
    colors: [{ suffix: '검정', suffixEn: 'Black', color: 0x24262b }, { suffix: '청록', suffixEn: 'Teal', color: 0x1f5a4a }], shops: ['brand'], descKo: '단추 하나로 펴지는 가벼운 우산.' },
];

const id = (key: string, i: number): string => `cl_${key}${i > 0 ? `_${i}` : ''}`;

/** 옷 · 우산 전부(색 갈래를 펼친 목록) */
export const CLOTHING_SPECS: readonly ClothingSpec[] = BASE.flatMap((b) => b.colors.map((c, i) => {
  const { key, colors: _c, nameKo, nameEn, ...rest } = b;
  return {
    ...rest, id: id(key, i),
    nameKo: c.suffix ? `${nameKo} (${c.suffix})` : nameKo,
    nameEn: c.suffixEn ? `${nameEn} (${c.suffixEn})` : nameEn,
    color: c.color, ...(c.trim !== undefined ? { trim: c.trim } : {}),
  };
}));

const BY_ID = new Map(CLOTHING_SPECS.map((s) => [s.id, s]));
/** 아이템 id(개체 번호 `#n` 붙은 것 포함) → 옷 정의 */
export function clothingSpecOf(itemId: string | undefined | null): ClothingSpec | undefined {
  if (!itemId) return undefined;
  return BY_ID.get(itemId.split('#')[0]!);
}
/** 그 가게가 파는 옷(브랜드 매장은 그 브랜드만) */
export function clothingForShop(shop: ClothingShop, brand?: ClothingBrand): ClothingSpec[] {
  return CLOTHING_SPECS.filter((s) => s.shops.includes(shop) && (shop !== 'brand' || !brand || s.brand === brand));
}

/** 다 닳았나(내구도 0) */
export const CLOTHING_WORN_OUT = 100;
/** 닳은 정도(0 ~ 100) → 효과 배율 — 다 닳으면 절반(사용자 결정) */
export function clothingEffectMult(wearPct: number | undefined): number {
  return (wearPct ?? 0) >= CLOTHING_WORN_OUT ? 0.5 : 1;
}
/** 남은 내구도(%) — 상세보기 표시 */
export function clothingDurabilityPct(wearPct: number | undefined): number {
  return Math.max(0, Math.round(100 - (wearPct ?? 0)));
}
/** 밖에서 `hours`시간 입었을(펼쳤을) 때 닳는 양(%) — 비 · 눈이면 두 배 */
export function clothingWearDelta(spec: ClothingSpec, hours: number, raining: boolean): number {
  if (!(hours > 0)) return 0;
  return (hours / Math.max(0.5, spec.lifeHours)) * 100 * (raining ? 2 : 1);
}
/** 입은 옷이 주는 따뜻함(겹 수) */
export function clothingWarm(spec: ClothingSpec | undefined, wearPct?: number): number {
  return spec ? spec.warm * clothingEffectMult(wearPct) : 0;
}
/** 비에 젖는 몫(1 = 그대로 젖음 · 0 = 안 젖음) — 겉옷과 펼친 우산 중 더 잘 막는 쪽 */
export function rainExposure(coat?: { spec: ClothingSpec; wearPct?: number }, umbrella?: { spec: ClothingSpec; wearPct?: number }): number {
  const b = (x?: { spec: ClothingSpec; wearPct?: number }): number => (x ? x.spec.rainBlock * clothingEffectMult(x.wearPct) : 0);
  return Math.max(0, 1 - Math.max(b(coat), b(umbrella)));
}
/**
 * 수선비 — 정가의 30%(500원 단위) · 브랜드 옷을 그 브랜드 매장에서 고치면 절반. 일회용(편의점)은 고치지 않는다(새로 사는 값보다 비싸다).
 * 닳지 않은 옷은 0.
 */
export function clothingRepairFee(spec: ClothingSpec, wearPct: number | undefined, atBrand?: ClothingBrand): number | null {
  if (spec.brand === 'cvs') return null;
  if (!((wearPct ?? 0) > 0)) return 0;
  const k = atBrand && atBrand === spec.brand ? 0.15 : 0.3;
  const frac = Math.min(1, (wearPct ?? 0) / CLOTHING_WORN_OUT);
  return Math.max(500, Math.round((spec.price * k * Math.max(0.4, frac)) / 500) * 500);
}
/** 고칠 수 있는 가게(옷가게 · 브랜드 매장) */
export const CLOTHING_REPAIR_SHOPS: readonly ClothingShop[] = ['clothes', 'brand'];

/** 가게 이름 → 브랜드 매장의 브랜드(간판 글자로 가른다 · 없으면 null) */
export function brandOfShopName(name: string | undefined): ClothingBrand | null {
  const n = name ?? '';
  if (/갯바위|ROCKLINE/i.test(n)) return 'rockline';
  if (/먼바다|FARSEA/i.test(n)) return 'farsea';
  if (/해안선|TIDEWAY/i.test(n)) return 'tideway';
  return null;
}
