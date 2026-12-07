/**
 * @file WikiCatalog.ts
 * @description 아이템 위키 정적 카탈로그 — 시드 + 상점 전 품목 통합 목록
 *
 * 위키(도감)의 아이템 항목 단위는 "정적 카탈로그 id"다:
 * - 시드 아이템 (InventoryStore.seedCatalog) + 상점 판매 품목 (SHOP_CATALOG) dedup.
 * - 개체형 아이템(어획물·필렛 등 — id에 시퀀스가 붙는 것)은 카탈로그가 아니므로 제외.
 * - 발견 판정은 DiscoveryStore('item', id) — 취득 순간 기록된 raw id와 카탈로그 id가 일치.
 */

import type { InvCategory, InvItemTemplate } from '../store/InventoryStore.js';
import { LINE_DATABASE } from '@tra/core';
import { QUEST_REWARD_ITEMS } from './QuestRewardItems.js';
import { CROP_ITEM_TEMPLATES, PRODUCE_SUB, EARTHWORM_TEMPLATE, EARTHWORM_DESC } from './CropItems.js';
import { cropOfProduce, byproductOf, farmResidueDef, parseProduceId, oilBottleDef } from '@tra/core';
import { MILL_ITEM_TEMPLATES } from './MillItems.js';
import { CURE_ITEM_TEMPLATES, cureItemDesc } from './CureItems.js';
import { InventoryStore } from '../store/InventoryStore.js';
import { SHOP_CATALOG, BUILDING_LABEL, NPC_SHOP_EXTRAS, NPC_SHOP_LABEL } from './ShopCatalog.js';
import { dineMenu } from './DineMenus.js';   // 370차
import { DINE_STYLES, DINE_STYLE_IDS } from '@tra/core';

export interface WikiItemEntry {
  id: string;
  name: string;
  icon: string;
  iconTexture?: string;
  category: InvCategory;
  subCategory: string;
  basePrice: number;
  /** 설명 (상점 desc 우선) */
  desc?: string;
  /** 판매처 이름 목록 — 미발견 카드의 입수 힌트 */
  soldAt: string[];
  /** 272차 — 묶음 판매(한 묶음 개수 · 묶음 값). `basePrice`는 한 개 값 */
  pack?: { qty: number; price: number };
  /** 시드(초기 지급) 여부 */
  isSeed: boolean;
  /** 원본 아이템 템플릿 — dev 콘솔 지급(addItem) 등 실지급용 */
  tpl: InvItemTemplate;
}

/** 개체형(비카탈로그) 소분류 — 위키 항목에서 제외 */
const INSTANCE_SUBCATS = new Set(['어획물']);

let cache: WikiItemEntry[] | null = null;

/** 아이템 위키 카탈로그 (1회 빌드 캐시 — 정적 데이터) */
export function buildItemWikiCatalog(): WikiItemEntry[] {
  if (cache) return cache;

  const map = new Map<string, WikiItemEntry>();

  // 1) 시드 품목
  for (const it of InventoryStore.seedCatalog()) {
    if (INSTANCE_SUBCATS.has(it.subCategory)) continue;
    // 시드 상태(착용·소켓)는 카탈로그에 싣지 않는다 — 지급 시 미착용 신품으로
    const { slot: _slot, qty: _qty, ...tpl } = it;
    map.set(it.id, {
      id: it.id, name: it.name, icon: it.icon, iconTexture: it.iconTexture,
      category: it.category, subCategory: it.subCategory, basePrice: it.basePrice,
      soldAt: [], isSeed: true,
      tpl: { ...tpl, equipped: false, equippedHand: undefined },
    });
  }

  // 2) 상점 품목 — 기존 항목엔 desc·판매처 병합, 신규는 추가
  for (const shop of Object.values(SHOP_CATALOG)) {
    const shopName = BUILDING_LABEL[shop.kind] ?? shop.name;
    for (const e of shop.sells) {
      const prev = map.get(e.id);
      const pack = e.packQty && e.packQty > 1 ? { qty: e.packQty, price: e.price } : undefined;
      if (prev) {
        if (!prev.desc && e.desc) prev.desc = e.desc;
        if (!prev.soldAt.includes(shopName)) prev.soldAt.push(shopName);
        if (pack && !prev.pack) prev.pack = pack;
      } else {
        map.set(e.id, {
          id: e.id, name: e.name, icon: e.icon, iconTexture: e.iconTexture,
          category: e.category, subCategory: e.subCategory, basePrice: e.basePrice,
          desc: e.desc, soldAt: [shopName], isSeed: false, pack,
          tpl: e,
        });
      }
    }
  }

  // 2a) 370차 — 식당 갈래 메뉴(갈래 이름이 「파는 곳」)
  for (const style of DINE_STYLE_IDS) {
    const where = DINE_STYLES[style].nameKo;
    const legacy = (id: string) => SHOP_CATALOG.restaurant.sells.find((e) => e.id === id) ?? SHOP_CATALOG.pub.sells.find((e) => e.id === id);
    for (const e of dineMenu(style, legacy)) {
      const prev = map.get(e.id);
      if (prev) { if (!prev.soldAt.includes(where)) prev.soldAt.push(where); continue; }
      map.set(e.id, {
        id: e.id, name: e.name, icon: e.icon, iconTexture: e.iconTexture,
        category: e.category, subCategory: e.subCategory, basePrice: e.basePrice,
        desc: (e as { desc?: string }).desc, soldAt: [where], isSeed: false, tpl: e,
      });
    }
  }

  // 2b) 254차 — 인물 가게만 들이는 귀한 물건(손찌 등) — 이야기 보상으로도 나간다(`giveItem`이 이 표에서 찾는다)
  for (const [npc, list] of Object.entries(NPC_SHOP_EXTRAS)) {
    const where = NPC_SHOP_LABEL[npc] ?? '';
    for (const e of list) {
      const prev = map.get(e.id);
      if (prev) { if (where && !prev.soldAt.includes(where)) prev.soldAt.push(where); continue; }
      map.set(e.id, {
        id: e.id, name: e.name, icon: e.icon, iconTexture: e.iconTexture,
        category: e.category, subCategory: e.subCategory, basePrice: e.basePrice,
        desc: e.desc, soldAt: where ? [where] : [], isSeed: false, tpl: e,
      });
    }
  }

  // 4) 스토리 보상 아이템 (141차) — 상점에 없고 이야기만 준다. 도감에는 '이야기가 준 물건'으로 표기
  for (const t of QUEST_REWARD_ITEMS) {
    if (map.has(t.id)) continue;
    map.set(t.id, {
      id: t.id, name: t.name, icon: t.icon, iconTexture: t.iconTexture,
      category: t.category, subCategory: t.subCategory, basePrice: t.basePrice,
      desc: t.bound ? '귀속 — 스토리 보상. 판매·양도 불가.' : '스토리 보상.', soldAt: [], isSeed: false,
      tpl: { ...t, equipped: false, equippedHand: undefined },
    });
  }

  // 4b) 235차 — 텃밭 아이템(수확물 3등급 · 가게에 안 나온 씨앗 · 모종). 수확물 설명은 작물 메모
  for (const t of CROP_ITEM_TEMPLATES) {
    if (map.has(t.id)) continue;
    const crop = t.subCategory === PRODUCE_SUB ? cropOfProduce(t.id) : undefined;
    // 284차 — 먹는 부산물(무청 · 토란대 …)은 그 부산물 메모 · 밭 부산물(깻대 · 깻묵 …)은 밭 부산물 메모
    const bp = byproductOf(parseProduceId(t.id).baseId);
    const desc = bp?.def.noteKo ?? farmResidueDef(t.id)?.noteKo ?? crop?.noteKo ?? '';
    map.set(t.id, {
      id: t.id, name: t.name, icon: t.icon, iconTexture: t.iconTexture,
      category: t.category, subCategory: t.subCategory, basePrice: t.basePrice,
      desc, soldAt: [], isSeed: false,
      tpl: { ...t },
    });
  }

  // 4b-2) 284차 — 방앗간에서 짜 오는 기름병(가게가 팔지 않는다 — 깨를 맡겨야 생긴다)
  for (const t of MILL_ITEM_TEMPLATES) {
    if (map.has(t.id)) continue;
    const def = oilBottleDef(t.id);
    map.set(t.id, {
      id: t.id, name: t.name, icon: t.icon, iconTexture: t.iconTexture,
      category: t.category, subCategory: t.subCategory, basePrice: t.basePrice,
      desc: def ? `${def.raw ? '볶지 않은 깨를 맡겨 짠 생기름 — 향이 순하고 빛이 맑다. ' : '방앗간에 깨를 맡겨 짜 온다 — '}「병 따기」로 1큰술 ${def.spoons}개가 된다. 따지 않은 병은 식자재마트 · 식당이 산다.` : '',
      soldAt: [], isSeed: false, tpl: { ...t },
    });
  }

  // 4b-3) 285차 — 갈무리(건조 걸대 · 장독에서 말리고 삭힌 것 — 가게가 팔지 않는다)
  for (const t of CURE_ITEM_TEMPLATES) {
    if (map.has(t.id)) continue;
    map.set(t.id, {
      id: t.id, name: t.name, icon: t.icon, iconTexture: t.iconTexture,
      category: t.category, subCategory: t.subCategory, basePrice: t.basePrice,
      desc: cureItemDesc(t.id) ?? '', soldAt: [], isSeed: false, tpl: { ...t },
    });
  }

  // 4c) 248차 — 텃밭에서 줍는 땅지렁이(상점에 없다)
  if (!map.has(EARTHWORM_TEMPLATE.id)) {
    const t = EARTHWORM_TEMPLATE;
    map.set(t.id, {
      id: t.id, name: t.name, icon: t.icon, iconTexture: t.iconTexture,
      category: t.category, subCategory: t.subCategory, basePrice: t.basePrice,
      desc: EARTHWORM_DESC, soldAt: [], isSeed: false, tpl: { ...t },
    });
  }

  // 5) SAISO AMSTRONG 라인 사양 — 실제 상점 품목과 별개로, dev F10에서
  // 108개 사양(호수·형태·스풀 길이)을 하나씩 지급해 실검증할 수 있도록 한다.
  // LINE_DATABASE는 장비실 전용 스펙 DB이므로 인벤토리 템플릿으로 변환해
  // WikiCatalog에 합류시킨다. id는 고유한 line_saiso_*라 기존 시드/상점과 충돌하지 않는다.
  for (const line of LINE_DATABASE) {
    if (map.has(line.id)) continue;
    const subCategory = line.material === 'fluorocarbon' ? '목줄 스풀' : '원줄 스풀';
    const tpl: InvItemTemplate = {
      id: line.id,
      name: line.modelName,
      icon: '줄',
      iconTexture: line.iconTexture,
      category: 'tackle',
      subCategory,
      basePrice: line.priceKRW,
      equippable: false,
      lineMaterial: line.material,
      lineForm: line.lineForm,
      lineLengthM: line.spoolLengthM,
      lineNo: line.lineNo,
      lineDiameterMm: line.diameterMm,
      lineStrengthLb: line.strengthLb,
    };
    map.set(line.id, {
      id: line.id,
      name: line.modelName,
      icon: '줄',
      iconTexture: line.iconTexture,
      category: 'tackle',
      subCategory,
      basePrice: line.priceKRW,
      desc: `${line.brand} ${line.modelName} · 직경 ${line.diameterMm.toFixed(3)}mm · 인장 ${line.strengthLb}lb`,
      soldAt: ['채비 검증 카탈로그'],
      isSeed: false,
      tpl,
    });
  }

  cache = [...map.values()];
  return cache;
}

/** 카테고리별 카탈로그 (subCategory → 이름 순 정렬) */
export function itemWikiByCategory(cat: InvCategory): WikiItemEntry[] {
  return buildItemWikiCatalog()
    .filter((e) => e.category === cat)
    .sort((a, b) => a.subCategory.localeCompare(b.subCategory) || a.name.localeCompare(b.name));
}
