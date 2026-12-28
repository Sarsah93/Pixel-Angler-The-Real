/**
 * @file ItemDetailPanel.ts
 * @description 아이템 상세 정보 팝업 (우클릭 → 상세보기 / 상점 아이콘 우클릭)
 *
 * 상세 스펙은 모노레포 물리 설계(캐스팅/수중 물리, 채비 파라미터)와
 * 구현계획서 내용을 토대로 추론한 목업 값 — 추후 @tra/core DB 정식 연동 시 교체.
 */

import { dishEffectsOf } from '../data/DishEffects.js';   // 404차
import Phaser from 'phaser';
import { ensurePixelIcon, addPixelIcon } from './PixelIcon.js';
import { forageCreatureOf, isCrabCreature, specialtyOf, processedItem, type RegionalSpecialtyDef, getRegionById, fishPersonaOf } from '@tra/core';
import { specialtyDisplayName } from '../data/SpecialtyTag.js';
import { getBlueprint, CRAFT_STATION_LABEL, CRAFT_GROUP_LABEL, getQuestItem } from '@tra/core';
import { clothingSpecOf, clothingDurabilityPct, clothingEffectMult, CLOTHING_BRANDS } from '@tra/core';   // 359(2) 겉옷 · 우산
import { LINE_MATERIAL_TRAITS, lineMaterialOf, lineStrengthView } from '@tra/core';   // 273차 — 줄 재질 성질(내구도) · 281 세기 = 호수 표
import {
  cropStartOfItem, cropOfProduce, parseProduceId, monthRangeKo, kstMonthOf, GRADE_KO, supplyOfFacility, getSkillById,
  produceMarketRatio, produceMarketInfo, cropGate, CROP_TIER_KO, CROP_CARE_KO, hasCarePlan, carePlanSummaryKo,
  rawEatStatus, rawEatLineKo, variantsOf, baseCropOf, variantUnlockKo, cropOfProduce as cropOfProduceId, type RawEatDef,
  cultivationOf, WATER_AMOUNT_KO, OVERWATER_KO, processLineKo, toolLineKo, timingLineKo, laborLineKo, propagateLineKo,
  packOfLoose, looseOfPack, FARM_TUNING as FARM_TUNING_243,
  bagsOfLoose, looseOfBag, byproductOf, farmResidueDef, oilBottleDef,
  type CropDef, type CropStart, type CropRarity, type CropDifficulty, type LicenseType,
} from '@tra/core';
import { GameState } from '../store/GameState.js';
import { PRODUCE_SUB, SEED_SUB, PIECE_SUB, RESIDUE_SUB, produceBaseName, looseShortName, looseCountKo, EARTHWORM_ID, EARTHWORM_DESC } from '../data/CropItems.js';
import { gramsText, qtyWord } from './QtyLabel.js';
import { FarmStore } from '../store/FarmStore.js';
import { hookStrengthKgOf } from '../data/ShopCatalog.js';   // 324차 — 바늘이 버티는 힘
import { reelCmPerTurn, rodSpecFor, reelSpecFor, rodLoadState, ROD_USE_LABEL, reelLineCapacityM, REEL_MIN_LINE_M, reelWeightG, lineHoOf, itemUnitWeightG, carryWeightText, getRodCatalogEntry, getReelCatalogEntry, getLureSpec, getNuisance, sashimiStarsAt, sashimiNutrition, foodNutritionOf, nutritionLineKo, restoreFromNutrition } from '@tra/core';
import { FISH_DATABASE, fishImageSizeScale, fishRarity, speciesStandardWeightG, forageImageSizeScale,
  GEAR_FAULTS, gearRepairFee, rodMaxCasts,
  getFireRecipe, getCookIngredient, dishStarsAt, dishVitalsMult, fmtUnits, SALT_LABEL_KO, SUGAR_LABEL_KO, STAR_NAME_KO,
  fatnessLabel, textureLabel, fishinessLabel, flavorLabel, brothLabel, dishVariantKind, FOOD_EFFECT_KIND_KO } from '@tra/core';
import { CookingStore } from '../store/CookingStore.js';
import { CraftingStore } from '../store/CraftingStore.js';
import { GAME_WIDTH, GAME_HEIGHT } from '../PhaserConfig.js';
import { DraggablePanel } from './DraggablePanel.js';
import { cvCss, shapeCuesOn } from './ColorAssist.js';
import { clampTextWidth } from './TextFit.js';
import { createItemIcon, cropPortraitTexture, itemArtKeyOf, itemImageKeyOf } from './ItemIcon.js';
import { resolveFishTexture } from '../data/FishTextures.js';
import { netReachFromName,
  InvItem, InventoryStore,  CONDITION_COLOR, 
  CONDITION_NEXT, refreshCondition, conditionRemainMs, formatDhms, plateWipProgress, condLabel, condDesc} from '../store/InventoryStore.js';

/** 서식 수층 표기 */
const LAYER_LABEL: Record<'surface' | 'mid' | 'bottom', string> = {
  surface: '상층', mid: '중층', bottom: '바닥층',
};

export interface ItemDetailRow {
  label: string;
  value: string;
  /** 값 글자색 오버라이드 (희귀도 등급 등) */
  color?: string;
  /** 229차 — 값 왼쪽에 붙는 16x16 픽셀 아이콘 키(`PixelIconArt` — 독 · 암수) */
  icon?: string;
  /** 385 — 값 왼쪽에 그리는 별 다섯 칸(0 ~ 5 · 반 개 허용) — 글자 ★☆ 대신 픽셀 별(`star_on` · `star_off`) */
  stars?: number;
}

/**
 * 294차 — 「특산」 두 줄: 이름(지역 짧은 이름 · 특산 이름 — 이름이 이미 지역으로 시작하면 한 번만) + 유래 한 줄.
 *  구: 「부산 부산 고등어 — 부산 시어 …」처럼 지역 이름이 겹치고 한 줄이 넘쳐 말줄임됐다(r294 하네스 실측).
 */
function specialtyRows(spec: RegionalSpecialtyDef, originRegion: string | undefined): ItemDetailRow[] {
  const short = getRegionById(originRegion ?? '')?.shortNameKo ?? '';
  const name = short && !spec.nameKo.startsWith(short) ? `${short} · ${spec.nameKo}` : spec.nameKo;
  return [
    { label: '특산', value: name, color: '#ffd93b' },
    { label: '유래', value: spec.noteKo, color: '#d9c98a' },
  ];
}

export interface ItemDetailData {
  title: string;
  subtitle: string;
  rows: ItemDetailRow[];
  desc: string;
}

/** 상세 정보에서 수치를 빠르게 읽을 수 있는 5칸 별 — 385부터 그림 별(행의 `stars`)이라 개수만 돌려준다 */
const qualityStars = (value: number): number => Math.max(0, Math.min(5, Math.round(value)));

/** 385 — 별 한 칸 폭(12px 그림 + 1px 틈) */
const STAR_STEP = 13;

const scoreStars = (value: number): number => Math.max(0, Math.min(5, Math.round(value / 20)));

/** 235차 — 요리 별점(반 개 포함) — 385부터 반 개는 별 그림 반쪽으로 */
const ratingStars = (rating: number): number => {
  const whole = Math.max(0, Math.min(5, Math.floor(rating)));
  return whole + (rating - whole >= 0.5 && whole < 5 ? 0.5 : 0);
};

/** 235차 — 채소 출처 한 줄(직접 기른 채소 / 가게 채소) — 없으면 null */
function produceRow(dish: { produce?: 'store' | 'homegrown' | 'none' }): ItemDetailRow | null {
  if (dish.produce === 'homegrown') return { label: '채소', value: '직접 기른 채소', color: '#8affb0' };
  if (dish.produce === 'store') return { label: '채소', value: '가게에서 산 채소', color: '#DCD8CE' };
  return null;
}

const LINE_MATERIAL_LABEL: Record<NonNullable<InvItem['lineMaterial']>, string> = {
  nylon: '나일론 모노', fluorocarbon: '카본(플루오로카본)', pe_braid: '합사(PE)', monofilament: '모노라인',
};
const LINE_FORM_LABEL: Record<NonNullable<InvItem['lineForm']>, string> = {
  float: 'Float (부유)', 'semi-float': 'Semi-Float (반부유)', suspend: 'Suspend (중층 유지)', sinking: 'Sinking (침강)',
};

/** 아이템 종류별 상세 스펙 추론 생성 (목업) — 어획물은 개체 실측치·어종 정보(FISH_DATABASE) 표시 */
/** 206차 — 스풀 길이(잘려 나간 만큼 남은 길이 / 처음 길이) */
function spoolLeftLabel(total: number, used?: number): string {
  const u = used ?? 0;
  if (u <= 0) return `${total}m`;
  return `${Math.max(0, Math.round((total - u) * 10) / 10)}m / ${total}m`;
}

/** 235차 — 작물 구하기 어려운 정도(가게 재고 · 출처) */
const CROP_RARITY: Record<CropRarity, { ko: string; color: string }> = {
  common: { ko: '흔하다', color: '#DCD8CE' },
  uncommon: { ko: '드물다', color: '#F6D58A' },
  rare: { ko: '귀하다', color: '#d7a6ff' },
  very_rare: { ko: '아주 귀하다', color: '#ffd257' },
};

/** 235차 — 기르려면 갖춰야 하는 것(스킬 · 설비 · 시루) — 없으면 null */
function cropNeedsKo(crop: CropDef): string | null {
  const parts: string[] = [];
  const r = crop.requires;
  if (r?.skill) parts.push(getSkillById(r.skill)?.nameKo ?? '배워야 기른다');
  if (r?.facility) { const s = supplyOfFacility(r.facility); if (s) parts.push(s.nameKo); }
  if (crop.category === 'sprout') parts.push(supplyOfFacility('sproutJar')?.nameKo ?? '콩나물 시루');
  return parts.length ? parts.join(' · ') : null;
}

/** 237차 — 난이도 단계 색(쉬움 초록 → 아주 까다로움 주황) */
const TIER_COLOR: Record<CropDifficulty, string> = { 1: '#8affb0', 2: '#F6D58A', 3: '#ffd257', 4: '#ff9a5a' };

/**
 * 237차 — 난이도 · 기를 자격 · 까다로운 점 줄.
 *  씨앗으로 키우면 육묘가 긴 작물은 한 단계 위다 — 모종이 있으면 「모종이면 ○○」을 붙인다.
 *  「씨앗이면 육묘」는 씨앗 봉투에만 보인다(모종을 산 사람에게는 이미 지난 일이다).
 */
function cropTierRows(crop: CropDef, st: CropStart): ItemDetailRow[] {
  const rows: ItemDetailRow[] = [];
  const g = cropGate(crop, st);
  const base = (crop.difficulty ?? 1) as CropDifficulty;
  const viaSeedling = g.tier > base && crop.starts.some((x) => x.kind === 'seedling');
  rows.push({ label: '난이도', value: viaSeedling ? `${CROP_TIER_KO[g.tier]} — 모종이면 ${CROP_TIER_KO[base]}` : CROP_TIER_KO[g.tier], color: TIER_COLOR[g.tier] });
  if (g.level > 1 || g.license) {
    const req = g.license ? `레벨 ${g.level} · 유기농업기능사` : `레벨 ${g.level}부터`;
    const ok = (GameState.player.level ?? 1) >= g.level && (!g.license || GameState.hasLicense(g.license as LicenseType));
    rows.push({ label: '기를 자격', value: ok ? `${req} — 갖췄다` : req, color: ok ? '#8affb0' : '#ff9a5a' });
  }
  const care = (crop.care ?? []).filter((c) => c !== 'nursery' || st.kind === 'seed').map((c) => CROP_CARE_KO[c]);
  if (care.length) rows.push({ label: '까다로운 점', value: care.join(' · ') });
  return rows;
}

/** 235차 — 칸당 거두는 양(본 수확 한 번 · 상 등급) — 반복 수확이면 횟수를 붙인다 */
function cropYieldKo(crop: CropDef, st: CropStart): string {
  const h = crop.harvest;
  const mult = st.qtyMult ?? 1;
  const [a, b] = [Math.max(1, Math.round(h.qtyPerCell[0] * mult)), Math.max(1, Math.round(h.qtyPerCell[1] * mult))];
  const qty = a === b ? `${a}개` : `${a}~${b}개`;
  const base = h.repeat ? `${qty} · ${h.repeat.everyDays}일마다 ${h.repeat.times}번 더` : qty;
  // 236차 — 덤(버섯): 거둘 때마다 0~N0% 더
  return h.bonusSteps ? `${base} · 거둘 때마다 덤 0~${h.bonusSteps * 10}%` : base;
}

/** 235차 — 씨앗 · 모종 · 종구 상세: 심는 철 · 거두기까지 · 한 칸에 · 싹 트는 비율 · 거두는 것 · 자격 */
function cropStartDetail(item: Pick<InvItem, 'name' | 'qty' | 'basePrice'>, crop: CropDef, st: CropStart): ItemDetailData {
  const rows: ItemDetailRow[] = [];
  const how = st.kind === 'seed' ? '씨앗을 뿌린다' : st.kind === 'seedling' ? '모종을 옮겨 심는다 — 기르는 기간이 짧다' : '덩이 · 줄기 · 배지를 묻는다';
  rows.push({ label: '심는 방법', value: st.nursery ? '따뜻한 실내 육묘 트레이에 뿌려 모종을 키운다' : how });
  rows.push({ label: '심는 곳', value: st.nursery ? '집 안 선반 (육묘 트레이)' : crop.site === 'indoor' ? '집 안 선반' : '마당 텃밭' });
  rows.push({ label: '심는 철', value: crop.site === 'indoor' ? '언제나' : monthRangeKo(st.months) });
  rows.push({ label: st.nursery ? '모종까지' : '거두기까지', value: `${st.days}일 안팎` });
  const per = st.kind === 'seed' ? `${st.perCell}봉` : st.kind === 'seedling' ? `${st.perCell}포기` : `${st.perCell}몫`;
  rows.push({ label: '한 칸에', value: per });
  rows.push({ label: st.kind === 'seed' ? '싹 트는 비율' : '뿌리 내리는 비율', value: `${Math.round(st.establish * 100)}% 안팎` });
  if (st.nursery) rows.push({ label: '거두는 것', value: `${crop.nameKo} 모종 ${st.nursery.seedlings[0]}~${st.nursery.seedlings[1]}포기 — 가식을 거르면 준다` });
  else rows.push({ label: '거두는 것', value: `${crop.harvest.nameKo} · 칸당 ${cropYieldKo(crop, st)}` });
  // 238차 — 손이 가는 일(관리 작업 · 병해)
  if (hasCarePlan(crop) && !st.nursery) rows.push({ label: '손이 가는 일', value: carePlanSummaryKo(crop) });
  // 247차 — 재배 요소: 물의 양 · 알맞은 흙 · 넘치면 · 거둔 뒤 손질(긴 설명은 본문 [기르는 법])
  if (!st.nursery && crop.site === 'plot') {
    const w = cultivationOf(crop).water;
    rows.push({ label: '물', value: `${WATER_AMOUNT_KO[w.amount]}씩 · 알맞은 흙 ${Math.round(w.band[0] * 100)}~${Math.round(w.band[1] * 100)}%${w.over !== 'none' ? ` · 넘치면 ${OVERWATER_KO[w.over]}` : ''}`, color: '#F6D58A' });
    const proc = processLineKo(crop);
    if (proc) rows.push({ label: '거둔 뒤 손질', value: proc, color: '#ffd257' });
  }
  if (crop.interim && !(crop.interim.seedOnly && st.kind !== 'seed')) rows.push({ label: '자라는 동안', value: crop.interim.labelKo });
  rows.push(...cropTierRows(crop, st));   // 237차
  rows.push(...variantRows(crop));        // 241차
  const need = cropNeedsKo(crop);
  if (need) rows.push({ label: '갖출 것', value: need, color: '#ffd257' });
  rows.push({ label: '구하기', value: CROP_RARITY[crop.rarity].ko, color: CROP_RARITY[crop.rarity].color });
  if (!crop.inMart) rows.push({ label: '마트', value: '팔지 않는 작물 — 직접 길러야 손에 넣는다', color: '#8affb0' });
  rows.push({ label: '보유 수량', value: `${item.qty}개` });
  rows.push({ label: '기준가', value: `${item.basePrice.toLocaleString()} 원` });
  let desc = crop.noteKo;
  desc += variantDesc(crop);   // 241차
  if (crop.site === 'indoor') desc += '\n집 안 선반은 콩나물 시루나 수경 재배기를 들여놓으면 생긴다.';
  desc += cultivationDesc(crop, st);   // 247차
  return { title: item.name, subtitle: '씨앗 · 모종', rows, desc };
}

/** 247차 — 기르는 법(품 · 도구 · 알맞은 철 · 늘리기) — 상세 본문 꼬리 */
function cultivationDesc(crop: CropDef, st: CropStart): string {
  if (st.nursery || crop.site !== 'plot') return '';
  const lines = [laborLineKo(crop), toolLineKo(crop), timingLineKo(crop), propagateLineKo(crop)].filter((x) => !!x);
  return lines.length ? `\n${lines.map((x) => `[기르는 법] ${x}`).join('\n')}` : '';
}

/**
 * 241차 — 개량종 줄: 개량종이면 「원종」, 원종이면 「개량종 — 지금 n/3번」(열렸으면 「종묘사에 있다」).
 * 다른 점 · 해금 조건 같은 긴 글은 본문(`variantDesc`)에 둔다 — 행 값은 한 줄이라 넘친다.
 */
function variantRows(crop: CropDef): ItemDetailRow[] {
  const rows: ItemDetailRow[] = [];
  const base = baseCropOf(crop);
  if (base) rows.push({ label: '원종', value: base.nameKo, color: '#F6D58A' });
  const vs = variantsOf(crop.id);
  if (vs.length) {
    const n = FarmStore.harvestsOf(crop.id);
    rows.push({ label: '개량종', value: vs.map((v) => n >= (v.variant?.afterHarvests ?? 3) ? `${v.nameKo} — 종묘사에 있다` : `${v.nameKo} — 지금 ${n}/${v.variant?.afterHarvests ?? 3}번`).join(' · '), color: '#F6D58A' });
  }
  return rows;
}
function variantDesc(crop: CropDef): string {
  let s = '';
  if (crop.variant) {
    const base = baseCropOf(crop);
    s += `\n[개량종] ${crop.variant.diffKo}\n${variantUnlockKo(crop, base ? FarmStore.harvestsOf(base.id) : undefined)}`;
  }
  for (const v of variantsOf(crop.id)) s += `\n[개량종] ${v.nameKo} — ${v.variant?.diffKo ?? ''}`;
  return s;
}

/** 241차 — 날로 먹기 줄(짧게) + 본문 꼬리(맛 · 나누기 · 익혀야 하는 이유) */
function rawEatRow(itemId: string): { row: ItemDetailRow | null; desc: string } {
  const raw = rawEatStatus(itemId);
  if (!raw) return { row: null, desc: '' };
  if (raw.kind === 'eat') return { row: { label: '날로 먹기', value: rawEatLineKo(raw.def).split(' — ')[0], color: '#8affb0' }, desc: `\n[날로 먹기] ${raw.def.noteKo}` };
  if (raw.kind === 'split') {
    const p = raw.def.pieces!;
    return { row: { label: '날로 먹기', value: `나눠서 먹는다 (${p.count}조각)`, color: '#F6D58A' }, desc: `\n[날로 먹기] 「나누기」로 ${p.labelKo} ${p.count}개 — ${raw.def.noteKo}` };
  }
  // 243차 — 포장한 팩: 뜯어야 먹는다(뜯으면 같은 등급 낱개 · 용기는 버린다)
  if (raw.kind === 'pack') {
    const loose = produceBaseName(raw.looseBaseId);
    return raw.edible
      ? { row: { label: '날로 먹기', value: '포장을 뜯어 낱개로 먹는다', color: '#F6D58A' }, desc: '' }
      : { row: { label: '날로 먹기', value: '못 먹는다 — 익혀야', color: '#ff9a5a' }, desc: `\n[익혀야] 뜯어도 ${looseShortName(loose)} 날것은 먹지 않는다.` };
  }
  return { row: { label: '날로 먹기', value: '못 먹는다 — 익혀야', color: '#ff9a5a' }, desc: `\n[익혀야] ${raw.why.whyKo}` };
}

/** 241차 — 농산물 조각(나눈 것) 상세: 작물 · 영양 · 날로 먹기 */
function pieceDetail(item: Pick<InvItem, 'id' | 'name' | 'qty' | 'condition'> & Partial<InvItem>, crop: CropDef, def: RawEatDef): ItemDetailData {
  const rows: ItemDetailRow[] = [];
  rows.push({ label: '작물', value: crop.nameKo });
  rows.push({ label: '나눈 것', value: `${def.pieces?.count ?? 1}조각 중 하나` });
  const nut = foodNutritionOf(item.id);
  if (nut) {
    rows.push({ label: '영양', value: nutritionLineKo(nut) });
    rows.push({ label: '날로 먹기', value: rawEatLineKo(def).split(' — ')[0], color: '#8affb0' });
  }
  rows.push({ label: '보유 수량', value: `${item.qty}개` });
  let desc = `[날로 먹기] ${def.noteKo}\n조각은 등급이 없고 가게가 사지 않는다 — 먹거나 요리에 쓴다.`;
  if (item.condition) desc += `\n[${condLabel(item)}] ${condDesc(item)}`;
  return { title: item.name, subtitle: '농산물 조각', rows, desc };
}

/** 235차 — 텃밭 수확물 상세: 등급 · 오늘 파는 값 · 값 흐름 · 요리 */
function produceDetail(item: Pick<InvItem, 'id' | 'name' | 'qty' | 'basePrice' | 'condition'> & Partial<InvItem>, crop: CropDef): ItemDetailData {
  const rows: ItemDetailRow[] = [];
  const { grade } = parseProduceId(item.id);
  const gradeColor = grade === 'special' ? '#ffd257' : grade === 'good' ? '#F6D58A' : '#DCD8CE';
  rows.push({ label: '등급', value: GRADE_KO[grade], color: gradeColor });
  rows.push({ label: '작물', value: crop.nameKo });
  rows.push(...variantRows(crop));   // 241차
  const raw = rawEatRow(item.id);   // 241차
  if (raw.row) rows.push(raw.row);
  // 284차 — 털어 낸 낱알(g)은 가게가 사지 않는다 — 봉지 값을 보여 준다 · 먹는 부산물은 쓰임
  // 294차 — 지역 특산(거둔 지역이 그 작물의 주산지면)
  const spc = specialtyOf(parseProduceId(item.id).baseId, item.originRegion);
  if (spc) rows.push(...specialtyRows(spc, item.originRegion));
  const loose = item.unitG ? bagsOfLoose(item.id) : [];
  if (loose.length) {
    rows.push({ label: '파는 값 (오늘)', value: '낱알은 사지 않는다 — 봉지에 담아 판다', color: '#ff9a5a' });
    for (const b of loose) {
      rows.push({ label: `${gramsText(b.bag.grams)} 봉지`, value: `${InventoryStore.getSellPrice({ ...item, id: b.bagItemId, qty: 1, unitG: undefined } as InvItem).toLocaleString()}원` });
    }
  } else {
    rows.push({ label: '파는 값 (오늘)', value: `${InventoryStore.getSellPrice({ ...item, qty: 1 } as InvItem).toLocaleString()}원` });
  }
  const bp = byproductOf(parseProduceId(item.id).baseId);
  if (bp?.def.kind === 'food' && bp.def.cookIngredient) {
    rows.push({ label: '요리 재료', value: getCookIngredient(bp.def.cookIngredient)?.nameKo ?? bp.def.cookIngredient, color: '#8affb0' });
  }
  const idx = crop.price.season[kstMonthOf(Date.now()) - 1] ?? 1;
  const trend = idx >= 1.15 ? { v: '귀한 철 — 값이 오른다', c: '#8affb0' } : idx <= 0.88 ? { v: '흔한 철 — 값이 내린다', c: '#ff9a5a' } : { v: '보통', c: undefined };
  rows.push({ label: '이번 달 시세', value: trend.v, color: trend.c });
  // 236차 — 하루 한 번 받아 둔 실제 소매가(전국 평균)가 같은 날 평년보다 얼마나 비싼지 · 싼지
  const mr = produceMarketRatio(crop.id), mi = produceMarketInfo();
  if (mr !== null && mi) {
    const pct = Math.round(Math.abs(mr - 1) * 100);
    const [, mm, dd] = mi.regday.split('-').map(Number);
    const v = pct < 5 ? '평년과 비슷하다' : mr > 1 ? `평년보다 ${pct}% 비싸다` : `평년보다 ${pct}% 싸다`;
    rows.push({ label: '올해 시세', value: `${v} (${mm}/${dd} 소매가)`, color: pct < 5 ? undefined : mr > 1 ? '#8affb0' : '#ff9a5a' });
  }
  rows.push({ label: '사 주는 곳', value: loose.length ? '식자재 마트 · 식당 (봉지만)' : '식자재 마트 · 식당' });
  if (crop.cookIngredient) rows.push({ label: '요리', value: '직접 기른 채소 — 요리 별 다섯 개를 막지 않는다', color: '#8affb0' });
  if (cropStartOfItem(item.id)) rows.push({ label: '시루', value: '콩나물로 앉힐 수 있다' });
  rows.push({ label: '구하기', value: CROP_RARITY[crop.rarity].ko, color: CROP_RARITY[crop.rarity].color });
  if (!crop.inMart) rows.push({ label: '마트', value: '팔지 않는 작물', color: '#8affb0' });
  // 243차 — 포장: 낱개는 「포장하기」로 팩이 되고(용기 1개), 팩은 「포장 뜯기」로 낱개가 된다
  const pk = packRows(item.id);
  rows.push(...pk.rows);
  rows.push({ label: '보유 수량', value: item.unitG ? qtyWord(item, item.qty) : `${item.qty}개` });
  let desc = (bp ? bp.def.noteKo : crop.noteKo) + variantDesc(crop) + raw.desc + pk.desc;
  if (item.condition) desc += `\n[${condLabel(item)}] ${condDesc(item)}`;
  return { title: specialtyDisplayName(item), subtitle: '농산물', rows, desc };   // 295차 — 명산지 꼬리표
}

/** 243차 — 포장 줄(낱개 · 팩) + 본문 꼬리 */
function packRows(itemId: string): { rows: ItemDetailRow[]; desc: string } {
  const p = packOfLoose(itemId);
  if (p) {
    const cut = Math.round((1 - FARM_TUNING_243.looseSellMult) * 100);
    return {
      rows: [{ label: '포장', value: `${looseCountKo(itemId, p.pack.units)} + 용기 1개 → ${p.pack.nameKo}`, color: '#F6D58A' }],
      desc: `\n[포장] 낱개로 팔면 가게가 다시 담아야 해서 ${cut}%를 깎는다. 포장 용기(생활용품점)에 담아 팩으로 팔면 제값이다.`,
    };
  }
  const lp = looseOfPack(itemId);
  if (lp) {
    return {
      rows: [{ label: '들어 있는 것', value: `낱개 ${looseCountKo(lp.looseItemId, lp.units)}` }],
      desc: `\n[포장] 「포장 뜯기」로 같은 등급 낱개가 된다 — 용기는 버린다.`,
    };
  }
  // 284차 — 낱알 봉지 ↔ 낱알(g)
  const bags = bagsOfLoose(itemId);
  if (bags.length) {
    return {
      rows: [{ label: '봉지 담기', value: bags.map((b) => gramsText(b.bag.grams)).join(' · ') + ' (곡물 봉투 1장)', color: '#F6D58A' }],
      desc: '\n[봉지] 털어 낸 낱알은 가게가 사지 않는다. 가방에서 「봉지 담기」로 곡물 봉투(생활용품점 · 방앗간)에 담아 판다. 방앗간에 맡기면 기름 · 가루가 된다.',
    };
  }
  const lb = looseOfBag(itemId);
  if (lb) {
    return {
      rows: [{ label: '들어 있는 것', value: `낱알 ${gramsText(lb.grams)}` }],
      desc: '\n[봉지] 「봉지 뜯기」로 같은 등급 낱알이 된다 — 봉투는 버린다.',
    };
  }
  return { rows: [], desc: '' };
}

/** 284차 — 밭 부산물(깻대 · 콩대 · 보릿짚 · 옥수숫대 · 검불 · 폐배지 · 깻묵) 상세 */
function residueDetail(item: Pick<InvItem, 'id' | 'name' | 'qty'> & Partial<InvItem>): ItemDetailData | null {
  const def = farmResidueDef(item.id);
  if (!def) return null;
  const rows: ItemDetailRow[] = [
    { label: '무게', value: qtyWord(item, item.qty) },
    { label: '밭에 넣기', value: `${gramsText(def.soilPerCell)} = 퇴비 한 칸 분`, color: '#8affb0' },
  ];
  if (def.mulchPerCell) rows.push({ label: '짚 덮기', value: `${gramsText(def.mulchPerCell)} = 볏짚 한 칸 분`, color: '#8affb0' });
  rows.push({ label: '사 주는 곳', value: '없음 — 밭에 넣어 쓴다' });
  return {
    title: item.name, subtitle: '밭 부산물', rows,
    desc: `${def.noteKo}\n[밭에 넣기] 텃밭 칸에서 퇴비 대신 넣는다 — 모자라면 퇴비를 넣을 때처럼 「퇴비 넣기」가 이것부터 쓴다.`,
  };
}

/** 284차 — 기름병(방앗간에서 짠 참기름 · 들기름) 상세 */
function oilBottleDetail(item: Pick<InvItem, 'id' | 'name' | 'qty'>): ItemDetailData | null {
  const def = oilBottleDef(item.id);
  if (!def) return null;
  const sesame = def.itemId.startsWith('oil_sesame');
  return {
    title: item.name, subtitle: '양념', rows: [
      { label: '병', value: `${def.ml}ml` },
      { label: '병 따기', value: `${sesame ? '참기름' : '들기름'} 1큰술 ${def.spoons}개`, color: '#F6D58A' },
      { label: '파는 값 (오늘)', value: `${InventoryStore.getSellPrice({ ...item, qty: 1 } as InvItem).toLocaleString()}원` },
      { label: '사 주는 곳', value: '식자재 마트 · 식당 (따지 않은 병)' },
      { label: '보유 수량', value: `${item.qty}병` },
    ],
    desc: sesame
      ? '직접 기른 참깨를 방앗간에서 볶아 짠 참기름. 「병 따기」로 1큰술씩 요리에 쓴다 — 죽을 볶고 볶음 · 나물을 마무리한다.'
      : '직접 기른 들깨를 방앗간에서 짠 들기름. 「병 따기」로 1큰술씩 요리에 쓴다 — 나물을 볶으면 향이 짙다. 따면 오래 두지 않는 편이 좋다.',
  };
}

/**
 * 281차 — 줄 세기 표시. **호수가 기준**이고 lb · kg는 같은 표(core `rules/LineStrength.ts`)에서 나온다 —
 * 낚시 물리가 쓰는 값 그대로다. 옛 세이브에 남은 제원 lb(`lineStrengthLb`)는 읽지 않는다.
 */
function lineStrengthLabel(item: Pick<InvItem, 'name' | 'lineNo' | 'lineMaterial'>): string {
  const v = lineStrengthView(item);
  return v ? `${v.lb}lb (${v.kg}kg)` : '-';
}

function buildItemDetailBase(item: Pick<InvItem, 'id' | 'name' | 'subCategory' | 'category' | 'qty' | 'basePrice' | 'condition' | 'conditionSinceMs' | 'speciesId' | 'lengthCm' | 'weightG' | 'floatBuoyG' | 'plateWip' | 'fault' | 'useCount' | 'wearPct' | 'tool' | 'bound' | 'dish' | 'dishInstance' | 'sashimi' | 'cutQuality' | 'hungerRestore' | 'hydrationRestore' | 'hpRestore' | 'fatigueRestore' | 'lineMaterial' | 'lineForm' | 'lineLengthM' | 'lineUsedM' | 'lineNo' | 'lineDiameterMm' | 'lineStrengthLb' | 'sinkerKind' | 'sinkerWeightG' | 'sinkerHo' | 'netReachM' | 'blueprintId' | 'wading' | 'sex' | 'toxin' | 'condProfile' | 'chumKind' | 'unpack' | 'unitG' | 'originRegion' | 'gaffMark' | 'pers' | 'hookPos' | 'scuff'>): ItemDetailData {
  const rows: ItemDetailRow[] = [];
  let desc = '';
  // 229차 — 패류독소: 채취 금지 기간에 캔 조개(또는 그것이 들어간 요리). 모든 갈래의 맨 위에 보라 물방울로
  if (item.toxin) rows.push({ label: '패류독소', value: '금지 기간에 캔 조개 — 익혀도 독이 남는다', color: '#e2a6ff', icon: 'toxin' });
  // 155차 — 완성 사시미 접시: 맛 별 5개(지금 / 담은 직후) — 불요리와 같은 문법
  if (item.sashimi) {
    const m = item.sashimi;
    const now = sashimiStarsAt(m, item.condition, Date.now());
    const base = sashimiStarsAt(m, 'fresh', m.madeAtMs);
    const ageMin = Math.max(0, Math.round((Date.now() - m.madeAtMs) / 60_000));
    const col = (n: number): string => cvCss(n >= 5 ? '#ffd257' : n >= 3 ? '#8affb0' : '#ff9a5a');
    rows.push({ label: '완성도 (지금)', stars: qualityStars(now.stars), value: `${now.total}점`, color: col(now.stars) });
    rows.push({ label: '완성도 (담은 직후)', stars: qualityStars(base.stars), value: `${base.total}점` });
    // 251차 — 「모양으로도 표시」: 못 얻은 별 줄은 글로도(초록 ↔ 주황 글자색으로만 가르던 것)
    for (const pp of now.parts) rows.push({ label: pp.labelKo, stars: qualityStars(scoreStars(pp.score * 100)), value: `${!pp.earned && shapeCuesOn() ? ' · 못 얻음' : ''}`, color: cvCss(pp.earned ? '#8affb0' : '#ff9a5a') });
    rows.push({ label: '구성', value: `${m.mode === 'advanced' ? '고급' : '일반'} · ${m.species.length >= 2 ? '모듬' : '단품'} · ${m.pieces}점 · ${m.totalG}g` });
    rows.push({ label: '칼', value: m.knifeTier === 'yanagiba' ? '야나기바' : m.knifeTier === 'sashimi' ? '회칼' : '막칼' });
    rows.push({ label: '담은 뒤 경과', value: ageMin < 60 ? `${ageMin}분` : `${Math.floor(ageMin / 60)}시간 ${ageMin % 60}분` });
    const nut = sashimiNutrition(m.totalG);
    rows.push({ label: '영양', value: nutritionLineKo(nut) });
    const rs = restoreFromNutrition(nut);
    rows.push({ label: '섭취 효과', value: `허기 +${rs.hungerRestore} · 수분 +${rs.hydrationRestore}` });
    rows.push({ label: '판매가', value: `${InventoryStore.getSellPrice({ ...item, qty: 1 } as InvItem).toLocaleString()}원` });
    rows.push({ label: '보유 수량', value: `${item.qty}개` });
    desc = '신선도·식감은 담은 뒤 시간이 갈수록 떨어집니다. 다섯 항목 중 하나라도 모자라면 다섯째 별(완성도)은 켜지지 않습니다. 회는 바로 먹거나 파는 게 가장 좋습니다.';
    if (item.condition) desc += `\n[${condLabel(item)}] ${condDesc(item)}`;
    return { title: item.name, subtitle: '요리(회) 접시', rows, desc };
  }
  // 155차 — 음식의 실질량·열량·수분 → 허기·수분 회복은 하루 필요량 대비 비율(2,400 kcal · 2,000 ml)
  const nutrition = foodNutritionOf(item.id);
  if (nutrition && item.category === 'food') {
    rows.push({ label: '영양', value: nutritionLineKo(nutrition) });
    const eff: string[] = [];
    if (item.hungerRestore) eff.push(`허기 ${item.hungerRestore > 0 ? '+' : ''}${item.hungerRestore}`);
    if (item.hydrationRestore) eff.push(`수분 ${item.hydrationRestore > 0 ? '+' : ''}${item.hydrationRestore}`);
    if (item.hpRestore) eff.push(`체력 +${item.hpRestore}`);
    if (item.fatigueRestore) eff.push(`피로 -${item.fatigueRestore}`);
    if (eff.length) rows.push({ label: '섭취 효과', value: eff.join(' · ') });
    rows.push({ label: '열량당 가격', value: `${Math.round(item.basePrice / Math.max(1, nutrition.kcal) * 100).toLocaleString()}원 / 100 kcal` });
  }
  // 233차 — 개인 전용 퀘스트 아이템: 내가 찾아낸 것이라 남에게 넘길 수 없다
  const qi = getQuestItem(item.id);
  if (qi) {
    rows.push({ label: '귀속', value: '부탁받은 일에 쓸 물건 — 판매·양도 불가' });
    return { title: item.name, subtitle: '이야기 물건', rows, desc: qi.descKo };
  }
  // 141차 — 귀속 장비: 이야기가 준 물건. 판매·양도 불가를 맨 위에
  if (item.bound) rows.push({ label: '귀속', value: '이야기가 준 물건 — 판매·양도 불가' });
  // 188차 — 프롤로그 가족사진: 뒷면의 「영금정」이 다음 목적지다(M1-01 「가족사진 뒷면을 살펴본다」)
  if (item.id === 'quest_family_photo') {
    rows.push({ label: '뒷면', value: '연필로 눌러 쓴 두 글자 — 영금정' });
    return {
      title: item.name, subtitle: '이야기 물건', rows,
      desc: '바닷가 바위 앞에서 찍은 사진. 어린 나와 부모님이 바람에 눈을 찡그리며 웃고 있다. 아버지 글씨로 적힌 그 자리부터 가 보려 한다.',
    };
  }

  // 223차 — 도면 종이: 무엇을 어디서 만들게 되는지 · 이미 아는지
  if (item.blueprintId) {
    const bp = getBlueprint(item.blueprintId);
    if (bp) {
      rows.push({ label: '만드는 곳', value: CRAFT_STATION_LABEL[bp.station].ko });
      rows.push({ label: '갈래', value: CRAFT_GROUP_LABEL[bp.group].ko });
      if (bp.minLevel) rows.push({ label: '조건', value: `레벨 ${bp.minLevel} 이상` });
      rows.push({ label: '익힘', value: CraftingStore.knows(bp.id) ? '이미 아는 도면' : '아직 모르는 도면' });
      return { title: item.name, subtitle: '도면', rows, desc: bp.descKo };
    }
  }

  // 241차 — 농산물 조각(나눈 것)
  if (item.subCategory === PIECE_SUB) {
    const st = rawEatStatus(item.id);
    const crop = st ? cropOfProduceId(st.baseId) : undefined;
    if (st?.kind === 'eat' && crop) return pieceDetail(item, crop, st.def);
  }
  // 284차 — 밭 부산물 · 기름병
  if (item.subCategory === RESIDUE_SUB) {
    const d = residueDetail(item);
    if (d) return d;
  }
  if (oilBottleDef(item.id)) {
    const d = oilBottleDetail(item);
    if (d) return d;
  }
  // 235차 — 텃밭: 수확물(등급 꼬리 포함)이 먼저 — 직접 기른 콩은 수확물이면서 콩나물 시루의 씨앗이다
  if (item.subCategory === PRODUCE_SUB) {
    const crop = cropOfProduce(item.id);
    if (crop) return produceDetail(item, crop);
  }
  if (item.subCategory === SEED_SUB) {
    const sown = cropStartOfItem(item.id);
    if (sown) return cropStartDetail(item, sown.crop, sown.start);
  }

  // ── 136차 장비 상태 — 고장·파손과 내구도를 **최상단**에 (슬롯 우하단 경고 배지와 같은 사실) ──
  if (item.fault) {
    const def = GEAR_FAULTS[item.fault];
    rows.push({ label: '상태', value: `${def.labelKo}${def.usable ? '' : ' — 사용불가'}` });
    const fee = gearRepairFee(item.fault, item.basePrice ?? 0);
    rows.push({
      label: '수리',
      value: def.repair === 'none' ? '불가 (폐기)'
        : def.repair === 'self_or_shop' ? `자가 가능 · 수리점 ${fee.toLocaleString()}원`
          : `수리점 ${fee.toLocaleString()}원`,
    });
    if (def.biteMult) rows.push({ label: '입질 확률', value: `×${def.biteMult.toFixed(2)} (성능 저하)` });
  }
  // 359(2) 겉옷 · 우산 — 만든 곳 · 따뜻함 · 비 막기 · 내구도(다 닳으면 절반)
  const cloth = clothingSpecOf(item.id);
  if (cloth) {
    const half = clothingEffectMult(item.wearPct) < 1;
    const dur = clothingDurabilityPct(item.wearPct);
    rows.push({ label: '내구도', value: `${dur}%`, color: half ? '#E86A5A' : dur < 30 ? '#E8B04A' : undefined });
    if (half) rows.push({ label: '상태', value: '다 닳음 — 효과 절반', color: '#E86A5A' });
    rows.push({ label: '만든 곳', value: `${CLOTHING_BRANDS[cloth.brand].nameKo} ${CLOTHING_BRANDS[cloth.brand].logo}` });
    if (cloth.warm > 0) rows.push({ label: '따뜻함', value: `${cloth.warm * (half ? 0.5 : 1)}겹` });
    if (cloth.rainBlock > 0) rows.push({ label: '비 막기', value: `${Math.round(cloth.rainBlock * (half ? 0.5 : 1) * 100)}%` });
    rows.push({ label: '무게', value: `${Math.round(cloth.weightKg * 1000)} g` });
  }
  // 209차 — 낚싯대 · 릴 제원(용도 · 길이 · 호수 · 적합 원줄 · 적합 채비 무게 · 하중 · 릴 종류)
  if (item.tool === 'rod') {
    const sp = rodSpecFor(item.id, item.name, item.basePrice);
    const lineUnit = sp.lineBasis === 'pe' ? 'PE ' : '';
    rows.push({ label: '용도', value: ROD_USE_LABEL[sp.use].ko, color: '#F6D58A' });
    rows.push({ label: '길이', value: `${sp.lengthM.toFixed(2)}m · ${sp.pieces}절${sp.telescopic ? ' 뽑기식' : ' 꽂기식'}` });
    rows.push({ label: '호수 · 파워', value: sp.grade });
    rows.push({ label: '적합 원줄', value: `${lineUnit}${sp.lineNo[0]}~${sp.lineNo[1]}호` });
    rows.push({ label: '적합 채비 무게', value: `${sp.loadG[0]}~${sp.loadG[1]}g` });
    rows.push({ label: '견디는 하중', value: `${sp.powerKg.toFixed(1)}kg` });
    rows.push({ label: '릴', value: sp.reel === 'bait' ? '양축릴 · 베이트릴' : '스피닝릴' });
    rows.push({ label: '자중', value: `${sp.weightG}g` });
    if (sp.brand) rows.push({ label: '만든 곳', value: sp.brand });   // 324차
    // 지금 짜 둔 채비가 이 대에 맞는가 — 무거우면 덜 나가고, 아주 무거우면 세게 던질 때 초릿대가 부러진다
    const rigG = InventoryStore.getRigTotalWeightG();
    if (rigG > 0) {
      const st = rodLoadState(sp, rigG);
      const txt = st === 'ok' ? '알맞다' : st === 'under' ? '가볍다 — 대가 덜 휘어 덜 나간다'
        : st === 'over' ? '무겁다 — 덜 나간다' : '너무 무겁다 — 세게 던지면 초릿대가 부러진다';
      rows.push({ label: '지금 채비', value: `${Math.round(rigG)}g · ${txt}`,
        color: st === 'ok' ? '#8affb0' : st === 'danger' ? '#ff5a4a' : '#ffd257' });
    }
  }
  if (item.subCategory === '릴') {
    const rs = reelSpecFor(item.id, item.name);
    // 324차 — 큰 양축 · 레버 드랙 릴은 번수를 이름에 적는다(안쪽 값은 감기 계산용이라 보이지 않는다)
    rows.push({ label: '종류', value: rs.leverDrag ? '레버 드랙 릴(양축)' : rs.kind === 'bait' ? (rs.size >= 350 ? '양축릴' : `베이트릴 ${rs.size}`) : `스피닝릴 ${rs.size}번` });
    rows.push({ label: '최대 드랙', value: `${rs.maxDragKg}kg` });
    // 374(2) 라인 카운터 — 풀린 줄 숫자 창
    if (rs.lineCounter) rows.push({ label: '숫자 창', value: rs.lineCounter === 'digital' ? '풀린 줄 0.1m 단위(액정)' : '풀린 줄 1m 단위(숫자 바퀴)' });
    rows.push({ label: '기어비', value: `${rs.gearRatio.toFixed(1)} : 1` });
    // 210차 — 한 바퀴에 감기는 길이(기어비 × 스풀 둘레) — 파이팅 감기 속도가 이것으로 정해진다
    rows.push({ label: '한 바퀴 감기', value: `${Math.round(reelCmPerTurn(rs))}cm` });
    // 324차 — 큰 릴은 굵은 줄 기준으로 적는다(3호로 적으면 감이 안 온다) · 지금 원줄이 감기는 길이
    if (rs.lineCapM >= 400) {
      const no = rs.lineCapM >= 3000 ? 50 : rs.lineCapM >= 1500 ? 12 : rs.lineCapM >= 1000 ? 20 : rs.lineCapM >= 700 ? 8 : rs.lineCapM >= 500 ? 5 : 4;
      rows.push({ label: '권사량', value: `${no}호 ${reelLineCapacityM(rs, no)}m` });
    } else rows.push({ label: '권사량', value: `3호 ${rs.lineCapM}m` });
    const mainLine = InventoryStore.rigMainLineItem;
    const mainNo = mainLine ? lineHoOf(mainLine) : null;
    if (mainNo) {
      const m = reelLineCapacityM(rs, mainNo);
      rows.push({ label: '지금 원줄', value: `${mainNo}호 ${m}m 감긴다${m < REEL_MIN_LINE_M ? ' — 너무 굵다' : ''}`, color: m < REEL_MIN_LINE_M ? '#ff5a4a' : '#8affb0' });
    }
    rows.push({ label: '자중', value: `${reelWeightG(rs)}g` });
    if (rs.brand) rows.push({ label: '만든 곳', value: rs.brand });
  }
  if (item.tool === 'rod' || item.subCategory === '릴') {
    // 324차 — 만든 곳마다 내구도가 다르다(제원의 내구도 배수)
    const durMult = item.tool === 'rod' ? rodSpecFor(item.id, item.name, item.basePrice).durabilityMult : reelSpecFor(item.id, item.name).durabilityMult;
    const mx = rodMaxCasts(item.basePrice ?? 12000, durMult);
    const used = item.useCount ?? 0;
    rows.push({ label: '내구도', value: `${Math.max(0, mx - used)} / ${mx} 회` });
    if (used >= mx) rows.push({ label: '마모', value: '한계 초과 — 고장이 잦아집니다' });
  }

  // 156차 — 요리 개체(변형 레시피): 주재료·프로필 라벨·영양·효과·조리 품질 (§29 템플릿 — 원 수치 노출 금지)
  if (item.dish && item.dishInstance) {
    const inst = item.dishInstance;
    const recipe = getFireRecipe(inst.recipeId);
    const stars = CookingStore.starsOfItem(item);
    if (recipe && stars) {
      const ip = inst.ingredientProfile;
      const q = inst.quality;
      const starsOf = (v: number): number => Math.max(1, Math.min(5, Math.round(v / 20)));
      const baseStars = dishStarsAt(item.dish, recipe, item.dish.cookedAtMs);
      const qColor = (v: number): string => v >= 80 ? '#8affb0' : v >= 50 ? '#ffd257' : '#ff9a5a';
      if (inst.modifier === 'burnt') rows.push({ label: '상태', value: '탔다 — 가치 없음', color: '#ff5a4a' });
      rows.push({ label: '주재료', value: ip.primaryNameKo ? `${ip.primaryNameKo} · ${ip.weightG}g` : `${ip.weightG}g` });
      rows.push({ label: '재료 신선도', stars: qualityStars(starsOf(q.freshness)), value: '', color: qColor(q.freshness) });
      // 255차 — 조개탕은 지방감이 아니라 국물 진하기로 읽는다(효과도 국물 · 신선도를 본다 — `TUNING.cook.variantEffect.soup_clam`)
      if (dishVariantKind(inst.recipeId) === 'shellfish') rows.push({ label: '국물', value: brothLabel(ip.brothContribution) });
      else rows.push({ label: '지방감', value: fatnessLabel(ip.fatness) });
      rows.push({ label: '식감', value: textureLabel(ip.texture) });
      rows.push({ label: '비린 향', value: fishinessLabel(ip.fishiness) });
      rows.push({ label: '풍미', value: flavorLabel(ip.flavorStrength) });
      rows.push({ label: '영양', value: `허기 +${inst.result.hungerRestore} · 수분 +${inst.result.hydrationRestore}` });
      if (inst.result.effects.length) {
        for (const e of inst.result.effects) rows.push({ label: `효과 · ${e.nameKo}`, value: e.descKo, color: '#F6D58A' });
      } else {
        rows.push({ label: '효과', value: inst.modifier === 'burnt' ? '없음 — 탄 요리' : '없음 — 품질이 낮습니다' });
      }
      rows.push({ label: '간', stars: qualityStars(scoreStars(q.seasoning)), value: `${q.seasoning}점` });
      rows.push({ label: '온도', stars: qualityStars(scoreStars(q.temperature)), value: `${q.temperature}점` });
      rows.push({ label: '식감', stars: qualityStars(scoreStars(q.texture)), value: `${q.texture}점` });
      rows.push({ label: '완성도', stars: qualityStars(scoreStars(q.completion)), value: `${q.completion}점`, color: qColor(q.completion) });
      rows.push({ label: '종합 완성도', stars: ratingStars(stars.rating), value: `${Math.round(stars.total)}점`, color: qColor(q.overall) });
      rows.push({ label: '완성도 (완성 직후)', stars: ratingStars(baseStars.rating), value: `${Math.round(baseStars.total)}점` });
      const pr = produceRow(item.dish);
      if (pr) rows.push(pr);
      rows.push({ label: '판매가', value: inst.modifier === 'burnt' ? '0원' : `${InventoryStore.getSellPrice({ ...item, qty: 1 } as InvItem).toLocaleString()}원` });
      rows.push({ label: '보유 수량', value: `${item.qty}개` });
      const effKinds = inst.result.effects.map((e) => FOOD_EFFECT_KIND_KO[e.kind]).join(' · ');
      desc = inst.result.descriptionKo + (effKinds ? `\n먹으면 ${effKinds} 효과가 얼마간 이어집니다.` : '')
        + '\n온도·식감·신선도는 완성 직후부터 시간이 지날수록 떨어지고, 완성도와 판매가도 함께 내려갑니다.';
      if (item.condition) desc += `\n[${condLabel(item)}] ${condDesc(item)}`;
      return { title: item.name, subtitle: '요리', rows, desc };
    }
  }

  // 154차 — 완성 요리: 맛 별 5개(간·온도·식감·신선도·완성도)와 시간 감쇠를 그대로 보여준다
  if (item.dish) {
    const dish = item.dish;
    const recipe = getFireRecipe(dish.recipeId);
    const stars = CookingStore.starsOfItem(item);
    if (recipe && stars) {
      const tempKo = stars.tempLabel === 'hot' ? '뜨겁다' : stars.tempLabel === 'warm' ? '미지근하다' : '식었다';
      const ageMin = Math.max(0, Math.round((Date.now() - dish.cookedAtMs) / 60_000));
      const baseStars = dishStarsAt(dish, recipe, dish.cookedAtMs);
      const ok = (i: number): string => cvCss(stars.earned[i] ? '#8affb0' : '#ff9a5a');
      const miss = (i: number): string => (!stars.earned[i] && shapeCuesOn() ? ' · 못 얻음' : '');
      rows.push({ label: '요리', value: `${recipe.nameKo} · ${dish.servings}인분` });
      if (dish.burnt) rows.push({ label: '상태', value: '탔다 — 가치 없음', color: cvCss('#ff5a4a') });
      rows.push({ label: '완성도 (지금)', stars: ratingStars(stars.rating), value: `${Math.round(stars.total)}점`, color: cvCss(stars.stars >= 5 ? '#ffd257' : stars.stars >= 3 ? '#8affb0' : '#ff9a5a') });
      rows.push({ label: '완성도 (완성 직후)', stars: ratingStars(baseStars.rating), value: `${Math.round(baseStars.total)}점` });
      const pr = produceRow(dish);
      if (pr) rows.push(pr);
      const salt = SALT_LABEL_KO[dish.saltLabel];
      const sugar = SUGAR_LABEL_KO[dish.sugarLabel];
      rows.push({ label: STAR_NAME_KO[0], stars: qualityStars(scoreStars(stars.scores.season * 100)), value: `${salt}${sugar ? ` · ${sugar}` : ''}${miss(0)}`, color: ok(0) });
      rows.push({ label: STAR_NAME_KO[1], stars: qualityStars(scoreStars(stars.scores.temp * 100)), value: `${tempKo} (${Math.round(stars.tempC)}°C)${miss(1)}`, color: ok(1) });
      rows.push({ label: STAR_NAME_KO[2], stars: qualityStars(scoreStars(stars.scores.texture * 100)), value: `${miss(2)}`, color: ok(2) });
      rows.push({ label: STAR_NAME_KO[3], stars: qualityStars(scoreStars(stars.scores.fresh * 100)), value: `${miss(3)}`, color: ok(3) });
      rows.push({ label: STAR_NAME_KO[4], stars: qualityStars(scoreStars(stars.scores.finish * 100)), value: `${miss(4)}`, color: ok(4) });
      const ingNames = dish.contents.map((c) => {
        const d = getCookIngredient(c.ing);
        return d ? `${d.nameKo} ${fmtUnits(d.unit, c.units)}` : c.ing;
      });
      // 재료가 많으면 한 행에 못 담는다 — 3개씩 끊어 이어지는 행으로(라벨은 첫 행만)
      if (ingNames.length === 0) rows.push({ label: '재료 구성', value: '없음' });
      for (let i = 0; i < ingNames.length; i += 3) rows.push({ label: i === 0 ? '재료 구성' : '', value: ingNames.slice(i, i + 3).join(', ') });
      rows.push({ label: '조리한 곳', value: dish.stoveKind === 'home' ? '집 주방' : '현장 화구' });
      rows.push({ label: '조리 후 경과', value: ageMin < 60 ? `${ageMin}분` : `${Math.floor(ageMin / 60)}시간 ${ageMin % 60}분` });
      rows.push({ label: '섭취 효과', value: `허기·수분 회복 ×${dishVitalsMult(dish, stars).toFixed(2)}` });
      // 404차 — 고정 레시피(전복죽 · 지역 요리 · 석쇠 고기 · 조개구이)도 잘 만들면 효과가 하나 붙는다
      for (const e of dishEffectsOf(item)) rows.push({ label: `효과 · ${e.nameKo}`, value: e.descKo, color: '#F6D58A' });
      rows.push({ label: '판매가', value: dish.burnt ? '0원' : `${InventoryStore.getSellPrice({ ...item, qty: 1 } as InvItem).toLocaleString()}원` });
      rows.push({ label: '보유 수량', value: `${item.qty}개` });
      desc = recipe.descKo + '\n온도·식감·신선도는 완성 직후부터 시간이 지날수록 떨어지고, 완성도와 판매가도 함께 내려갑니다. 뜨거울 때 먹거나 파는 게 가장 좋습니다.';
      if (item.condition) desc += `\n[${condLabel(item)}] ${condDesc(item)}`;
      return { title: item.name, subtitle: '요리', rows, desc };
    }
  }

  // 미완성 사시미 접시 — 진행률을 최상단에 (135차). 이어 담기/판매 불가 안내는 desc로.
  if (item.plateWip) {
    const pr = plateWipProgress(item.plateWip);
    const species = new Set(item.plateWip.quads.flat().map((q) => q.speciesId).filter(Boolean));
    rows.push(
      { label: '접시 크기', value: `${item.plateWip.size} (방위당 ${pr.total / 4}점)` },
      { label: '플레이팅 진행', value: `${pr.placed} / ${pr.total}점 (${pr.pct}%)`, color: pr.pct >= 100 ? '#7FD6A8' : '#ffd257' },
      { label: '담긴 어종', value: species.size ? `${species.size}종` : '없음' },
      { label: '판매', value: '불가 — 완성해야 값이 매겨집니다', color: '#ff9a5a' },
    );
    if (item.weightG) rows.push({ label: '담긴 중량', value: `${item.weightG} g` });
    rows.push({ label: '보관 환경', value: '상온 · 쿨러 얼음은 늦추고 살림통은 산 채로' });
    rows.push({ label: '보유 수량', value: `${item.qty}개` });
    desc = '담다 만 사시미 접시입니다. 요리(U) 창 도마의 [사시미 만들기] 영역에 다시 올리면\n담던 자리에서 이어서 채울 수 있습니다. 조각만 되찾으려면 우클릭 [해체하기].\n신선도는 담긴 조각 중 가장 먼저 상하는 것을 그대로 따라갑니다.';
    if (item.condition) desc += `\n[${condLabel(item)}] ${condDesc(item)}`;
    return { title: item.name, subtitle: '미완성 접시', rows, desc };
  }

  switch (item.subCategory) {
    case '루어': {
      // 165차 — 가짜 웜(소프트 루어)은 고무 재질이라 신선도가 없고, 지그헤드에 끼워 던진다.
      const spec = getLureSpec(item.id);
      if (spec?.family === 'soft') {
        rows.push(
          { label: '분류', value: '가짜 웜 (소프트 루어)' },
          { label: '재질', value: '고무·실리콘 — 신선도 영향 없음' },
          { label: '장착', value: '지그헤드에 끼워 바늘 소켓에' },
        );
        desc = '생미끼가 아닌 인조 웜입니다. 상하지 않고, 지그헤드 무게로 침강을 조절합니다.';
      } else if (spec) {
        rows.push(
          { label: '분류', value: '하드 루어 (바늘 일체형)' },
          { label: '재질', value: '금속·플라스틱 — 신선도 영향 없음' },
        );
        desc = '바늘이 달린 가짜미끼입니다. 미끼 소켓 없이 바늘 소켓에 바로 장착합니다.';
      }
      break;
    }
    case '손도구':
      if (item.tool === 'net' || item.name.includes('뜰채')) {
        // 196차 — 자루 길이가 곧 성능이다. 발판에서 수면까지(+ 담글 여유 0.5m)에 닿아야 쓸 수 있다
        const reach = item.netReachM ?? netReachFromName(item.name);
        rows.push(
          { label: '자루 길이', value: `${reach.toFixed(1)} m` },
          { label: '닿는 높이', value: `발판에서 수면까지 ${(reach - 0.5).toFixed(1)} m` },
          { label: '착용 방식', value: '낚싯대 반대 손' },
        );
        desc = '고기를 물 밖으로 들어 올릴 때 바늘이 빠지지 않게 떠 올립니다. 자루가 수면에 닿지 않는 높은 자리나 테트라포드 구멍에서는 쓸 수 없습니다.';
      } else {
        // 209차 — 대마다 다른 제원은 아래 「낚싯대 제원」 줄이 싣는다(옛 고정값 5.3m · 25g은 모든 대에 같은 값이었다)
        desc = (getRodCatalogEntry(item.id)?.descKo ?? '낚싯대. 손에 들어야 던질 수 있다.')
          + '\n왼손 · 오른손 중 골라 든다.';
      }
      break;
    case '안경':
      rows.push(
        { label: '시각 벡터 필터', value: '수면 반사광 제거' },
        { label: '투영 정보', value: 'Zone 1~3 수심 경계선 / 여밭 영역' },
      );
      desc = '기상 일조량 기준 반사광을 걷어내고 바다 구역별 수심 경계와 물속 여밭 충돌 영역을 표시합니다.';
      break;
    case '신발':
      if (item.wading) {
        // 224차 — 장화: 물가 얕은 물 한 칸까지 걸어 들어간다
        rows.push(
          { label: '들어갈 수 있는 물', value: '완만한 물가의 한 칸 · 1m 미만' },
          { label: '물속 걸음', value: '느려진다' },
        );
        desc = '모래 · 자갈 · 흙 · 갯바위가 바다와 만나는 물가에서 얕은 물로 들어가 물속 생물을 잡을 수 있다. 방파제 · 안벽 같은 직벽 아래로는 내려가지 못하고, 만조 무렵 물이 1m를 넘으면 들어갈 수 없다.';
      } else {
        rows.push(
          { label: '접지 마찰 계수 (μ)', value: '0.85' },
          { label: '효과', value: '갯바위 미끄러짐 방지' },
        );
        desc = '파도가 들이치는 연안 갯바위에서 강풍/파도 디버프를 무효화합니다.';
      }
      break;
    case '모자': case '상의': case '장갑': case '하의':
      rows.push(
        { label: '보온/보호', value: '+5' },
        { label: '피로도 누적 감소', value: '-3%' },
      );
      desc = '장시간 출조 시 체온 저하와 피로도 누적을 완화합니다.';
      break;
    case '시계':
      rows.push(
        { label: '기능', value: '물때 사이클 실시간 표시' },
        { label: '조석 해석 보조', value: '+2' },
      );
      desc = '현재 물때와 다음 조류 변화 시각을 손목에서 바로 확인합니다.';
      break;
    case '릴':
      // 209차 — 기어비 · 드랙 · 권사량은 릴마다 다르다(아래 「릴 제원」 줄 · 옛 고정값 5.2 · 5kg 삭제)
      desc = (getReelCatalogEntry(item.id)?.descKo ? `${getReelCatalogEntry(item.id)?.descKo}\n` : '')
        + '드랙을 원줄 한계 장력보다 낮게 설정해야 줄 터짐 전에 릴이 풀려나갑니다.';
      break;
    case '집어제/밑밥':
      if (item.chumKind === 'krill' && item.unpack && item.id === 'inv_chum_krill_block_thawed') {
        // 300 D — 가게에서 녹여 둔 블록: 바로 쓰고, 산 지 30분이면 상한다
        rows.push(
          { label: '용도', value: '밑밥 재료 (바로 밑밥통에)' },
          { label: '포장 뜯기', value: `미끼용 백크릴 ${item.unpack.qty}마리` },
          { label: '상온 유지', value: '산 지 30분 — 그 뒤 부패', color: '#ffb0a4' },
        );
        desc = '가게에서 미리 녹여 둔 급랭 백크릴 600g 한 블록. 기다릴 것 없이 밑밥통에 넣거나 뜯어서 바늘에 끼운다. 산 지 30분이면 상하니 바로 쓸 때만 산다.';
        break;
      }
      if (item.chumKind === 'krill' && item.unpack) {
        // 229차 — 급랭 백크릴 600g · 300 D — 상온 1시간이면 녹는다
        rows.push(
          { label: '용도', value: '밑밥 재료 (녹인 뒤 밑밥통에)' },
          { label: '포장 뜯기', value: `미끼용 백크릴 ${item.unpack.qty}마리 (녹인 뒤)` },
          { label: '해동', value: '상온 1시간이면 녹는다' },
          { label: '상온 유지', value: '해동 뒤 3시간 — 그 뒤 부패', color: '#ffb0a4' },
        );
        desc = '급랭한 백크릴 600g 한 블록. 꽁꽁 얼어 있을 때는 밑밥도 못 개고 포장도 못 뜯는다 — 가방에서 한 시간쯤 녹기를 기다린다. 녹으면 밑밥통에 넣거나, 뜯어서 바늘에 끼울 미끼로 쓴다.';
        break;
      }
      rows.push(
        { label: '집어 반경', value: '+2.5 m' },
        { label: '지속 시간', value: '90초' },
      );
      desc = '포인트 주변 어군 활성도를 일시적으로 끌어올립니다.';
      break;
    case '스프레이/오일':
      rows.push(
        { label: '효과', value: '라인/릴 마찰 감소' },
        { label: '지속 시간', value: '10분' },
      );
      desc = '캐스팅 비거리와 릴링 감도를 소폭 개선합니다.';
      break;
    case '장비 수리':
      rows.push({ label: '내구도 회복', value: '+30' });
      desc = '손상된 로드/릴의 내구도를 현장에서 회복합니다.';
      break;
    case '의약품':
      if (item.id === 'inv_potion') rows.push({ label: 'HP 회복', value: '+40' });
      else if (item.id === 'inv_seasick') rows.push({ label: '멀미 내성', value: '10분 (선상 낚시)' }, { label: '파도 저항력', value: '+20%' });
      else rows.push({ label: '출혈/상처 회복', value: '+상태이상 해제' });
      desc = '출조 중 신체 상태를 관리합니다.';
      break;
    case '야간 대비':
      rows.push({ label: '효과', value: '야간 모기 디버프 방지' }, { label: '지속 시간', value: '30분' });
      desc = '야간 낚시 시 집중력 저하 디버프를 차단합니다.';
      break;
    case '가공품':
      if (!nutrition) rows.push({ label: '섭취 효과', value: '허기·수분 회복' });
      rows.push({ label: '보존성', value: '부패 없음' });
      desc = nutrition ? '한 끼는 하루 필요 열량의 3분의 1(≈800 kcal)입니다. 간식은 그보다 훨씬 적습니다.' : '오래 보관할 수 있는 비상 식량입니다.';
      // 295차 지역 가공품(과메기 · 장아찌 …)은 데이터의 자기 설명을 보인다(통조림용 공통 문구 대신)
      { const pd = processedItem(item.id); if (pd) desc = pd.descKo; }
      break;
    case '해파리':
    case '불가사리': {
      // 138차 — 과증식 해양생물. 어종 DB가 아니라 `MARINE_NUISANCES`를 읽는다.
      const nu = item.speciesId ? getNuisance(item.speciesId) : undefined;
      if (item.lengthCm) {
        rows.push({ label: nu?.kind === 'jellyfish' ? '우산 지름' : '크기', value: `${item.lengthCm} cm` });
      }
      if (item.weightG) {
        rows.push({ label: '무게', value: item.weightG >= 1000 ? `${(item.weightG / 1000).toFixed(2)} kg` : `${item.weightG} g` });
      }
      if (nu) {
        rows.push({ label: '학명', value: nu.scientificName });
        rows.push({ label: '영문명', value: nu.nameEn });
        rows.push({ label: '과증식', value: `${nu.bloomMonths.join('·')}월 (정점 ${nu.peakMonths.join('·')}월)` });
        rows.push({
          label: '독성',
          value: ['없음', '경미 — 따끔함', '통증·부종', '위험 — 통증과 부종이 오래 간다'][nu.venom],
          color: nu.venom >= 2 ? '#ff8a5a' : undefined,
        });
        rows.push({ label: '구별', value: nu.markKo });
        rows.push({ label: '서식', value: nu.habitatKo });
        rows.push({ label: '피해', value: nu.damageKo });
        rows.push({
          label: '구제 수매',
          value: nu.cullPricePerKg > 0 ? `${nu.cullPricePerKg.toLocaleString()}원/kg` : '수매 대상 아님 — 방생 권장',
          color: nu.cullPricePerKg > 0 ? '#ffd93b' : '#99A0AE',
        });
        rows.push({ label: '식용', value: nu.edible ? '가능 (염장)' : '불가' });
        desc = nu.descKo;
      }
      break;
    }
    case '채집물': {
      // 229차 — 해루질 채집물: 크기 · 무게 · (게는) 암수. 조례상 팔 수 없다
      const cr = item.speciesId ? forageCreatureOf(item.speciesId) : undefined;   // 378 — 어종 id로 든 돌문어도
      if (item.lengthCm) rows.push({ label: '크기', value: `${item.lengthCm} cm` });
      if (item.weightG) rows.push({ label: '무게', value: item.weightG >= 1000 ? `${(item.weightG / 1000).toFixed(2)} kg` : `${item.weightG} g` });
      if (cr && isCrabCreature(cr) && item.sex) {
        rows.push(item.sex === 'F'
          ? { label: '암수', value: '암컷 — 배딱지가 둥글고 넓다', color: '#ff9ad0', icon: 'sex_f' }
          : { label: '암수', value: '수컷 — 배딱지가 좁고 뾰족하다', color: '#F6D58A', icon: 'sex_m' });
      }
      if (cr) {
        rows.push({ label: '영문명', value: cr.nameEn });
        rows.push({ label: '판매', value: '불가 — 직접 먹거나 요리한다 (조례)', color: '#99A0AE' });
      }
      desc = cr?.description ?? '직접 캔 갯것. 팔 수는 없고 먹거나 요리에 쓴다.';
      break;
    }
    case '어획물': {
      // ── 개체 실측치 — 무게 미저장 시 **어종별 LWR**(W = a·L^b)로 추정 (133차) ──
      const lengthCm = item.lengthCm;
      const weightG = item.weightG
        ?? (lengthCm ? Math.round(speciesStandardWeightG(item.speciesId ?? '', lengthCm)) : undefined);
      // 희귀도(116차 ⑤) — 평균 개체 대비 길이 비율 6단계, 등급 색으로 표기
      if (lengthCm && item.speciesId) {
        const rr = fishRarity(item.speciesId, lengthCm);
        rows.push({ label: '희귀도', value: `${rr.ratio.toFixed(2)}×, ${rr.label}`, color: rr.color });
      }
      // 294차 — 지역 특산(얻은 지역이 그 종의 주산지면) — 값 · 선물 · 위키가 같은 표를 본다
      const spec = specialtyOf(item.speciesId, item.originRegion);
      if (spec) rows.push(...specialtyRows(spec, item.originRegion));
      if (lengthCm) rows.push({ label: '길이', value: `${lengthCm} cm` });
      if (weightG) {
        rows.push({ label: '무게', value: weightG >= 1000 ? `${(weightG / 1000).toFixed(2)} kg` : `${weightG} g` });
      }
      // 비만도(133차) — 같은 길이의 표준 무게 대비. 계절(겨울 영양)·산란 상태·개체차로 갈린다
      if (item.weightG && lengthCm && item.speciesId) {
        const std = speciesStandardWeightG(item.speciesId, lengthCm);
        const pct = std > 0 ? item.weightG / std : 1;
        if (Math.abs(pct - 1) >= 0.04) {
          const fat = pct >= 1.12 ? '아주 통통함' : pct >= 1.04 ? '통통함'
            : pct <= 0.88 ? '많이 여윔' : '여윔';
          rows.push({
            label: '비만도',
            value: `${Math.round(pct * 100)}% · ${fat}`,
            color: pct >= 1.04 ? '#ffd93b' : '#99A0AE',
          });
        }
      }
      // 373 D — 잡은 고기의 성향 · 삼킨 바늘 · 갸프 자국(기록지와 같은 글)
      const pe = fishPersonaOf(item.pers);
      if (pe) rows.push({ label: '성향', value: pe.line });
      if (item.scuff != null && item.scuff < 50) rows.push({ label: '비늘', value: item.scuff < 25 ? '그물에 많이 벗겨졌다' : '그물에 쓸렸다', color: '#e0a080' });
      if (item.hookPos === 'throat') rows.push({ label: '바늘', value: '목구멍 깊이 삼켰다', color: '#e0a080' });
      if (item.gaffMark) rows.push({ label: '상처', value: { head: '아가미 뒤에 갸프 자국', body: '몸통에 갸프 자국', tail: '꼬리 쪽에 갸프 자국' }[item.gaffMark], color: '#e0a080' });
      // ── 어종 정보 (FISH_DATABASE 조회 — 학명/영문명/제철/서식) ──
      const sp = item.speciesId ? FISH_DATABASE.find((f) => f.id === item.speciesId) : undefined;
      if (sp) {
        if (lengthCm && sp.maxRecordCm > 0) {
          rows.push({ label: '최대어 대비', value: `${Math.min(100, Math.round((lengthCm / sp.maxRecordCm) * 100))}%` });
        }
        rows.push({ label: '학명', value: sp.scientificName });
        rows.push({ label: '영문명', value: sp.nameEn });
        if (sp.peakSeasonMonths.length > 0) {
          rows.push({ label: '제철', value: `${sp.peakSeasonMonths.join('·')}월` });
        }
        rows.push({ label: '서식', value: `${sp.preferredDepthM[0]}~${sp.preferredDepthM[1]}m · ${LAYER_LABEL[sp.swimmingLayer]}` });
      }
      rows.push(
        { label: '신선도 감쇄', value: '시간당 -4 (상온 기준)' },
        { label: '요리 버프', value: '고신선도 요리 시 근력 1.5배 (10분)' },
      );
      // 어종 습성 설명이 있으면 그것을 우선 표시
      desc = sp?.description
        ?? '보관 환경(쿨러/기온)에 따라 신선도가 실시간으로 깎입니다. 직판장에 판매하거나 요리에 사용하세요.';
      break;
    }
    case '식자재':
      rows.push({ label: '용도', value: '요리 재료' });
      desc = '요리하기(U)에서 어획물과 조합해 사용합니다.';
      break;
    case '생미끼':
      if (item.id === EARTHWORM_ID) {
        // 248차 — 텃밭 땅지렁이(바다에서는 금방 늘어진다 — core `earthwormSeaFade` · 어종 선호 `baitPrefOf`)
        rows.push(
          { label: '집어력', value: 'C (망둥어 · 숭어 · 가자미류)' },
          { label: '바닷물', value: '1분 뒤부터 늘어져 4분이면 입질이 3분의 1' },
          { label: '얻는 곳', value: '텃밭 — 일구기 · 캐기 · 김매기 · 비 오는 날' },
        );
        desc = EARTHWORM_DESC;
        break;
      }
      rows.push(
        { label: '집어력', value: 'A (감성돔/노래미)' },
        { label: '신선도 감쇄', value: '분당 -1 (활성 유지 시 입질 +25%)' },
      );
      desc = '살아있는 미끼는 입질 보정이 가장 높지만 신선도 관리가 필요합니다.';
      break;
    case '냉동미끼':
      // 229차 — 미끼용 크릴(곽) · 미끼용 백크릴(블록을 뜯은 것 +2%) · 곽크릴 포장. 그림은 같고 설명이 다르다
      if (item.unpack) {
        rows.push({ label: '내용물', value: `뜯으면 미끼용 크릴 ${item.unpack.qty}마리` }, { label: '보관', value: '언 채로 두면 오래 간다' });
        desc = '미끼용 곽크릴. 쓸 만큼만 뜯는다 — 녹은 크릴은 세 시간이면 상한다.';
      } else if (item.id === 'inv_krill_bag') {
        rows.push(
          { label: '집어력', value: 'B+ (범용 · 밑밥과 같은 냄새)' },
          { label: '입질 보정', value: '+2% · 부패 -20%', color: '#8affb0' },
          { label: '상온 유지', value: '해동 뒤 3시간' },
        );
        desc = '급랭 백크릴 블록에서 떼어 낸 미끼. 밑밥과 같은 크릴이라 동조가 잘 되고 살이 통통해 바늘에 잘 남는다. 녹은 뒤 세 시간이면 상한다.';
      } else {
        rows.push(
          { label: '집어력', value: 'B (범용)' },
          { label: '입질 보정', value: '기준 · 부패 -20%' },
          { label: '상온 유지', value: '해동 뒤 3시간' },
        );
        desc = '곽크릴에서 꺼낸 범용 미끼. 벵에돔 · 감성돔 · 잡어 가리지 않는다. 녹은 뒤 세 시간이면 상하니 쓸 만큼만 뜯는다.';
      }
      break;
    case '선어미끼':
      rows.push({ label: '집어력', value: 'B (갈치/우럭)' }, { label: '입질 보정', value: '냉장 기준 표준' });
      desc = '절단 생선 미끼 — 야간 갈치 낚시에 유효합니다.';
      break;
    case '원줄 스풀':
      rows.push(
        { label: '재질', value: item.lineMaterial ? LINE_MATERIAL_LABEL[item.lineMaterial] : 'PE 합사' },
        { label: '라인 형태', value: item.lineForm ? LINE_FORM_LABEL[item.lineForm] : 'Sinking (침강)' },
        { label: '성질', value: LINE_MATERIAL_TRAITS[lineMaterialOf(item)].shortKo },   // 273차
        { label: '호수', value: item.lineNo !== undefined ? `${item.lineNo}호` : '1호' },
        { label: '스풀 길이', value: item.lineLengthM !== undefined ? spoolLeftLabel(item.lineLengthM, item.lineUsedM) : '-' },
        { label: '직경', value: item.lineDiameterMm !== undefined ? `${item.lineDiameterMm.toFixed(3)}mm` : '-' },
        { label: '인장 강도', value: lineStrengthLabel(item) },
      );
      desc = item.lineMaterial === 'pe_braid'
        ? '늘어남이 적어 입질 전달과 바닥 감도가 좋지만, 쓸림과 매듭에 약하므로 카본 또는 나일론 쇼크리더와 함께 사용하세요.'
        : '라인의 신축성과 쓸림 내성을 고려해 낚시 장르에 맞는 형태를 선택하세요.';
      break;
    case '목줄 스풀':
      rows.push(
        { label: '재질', value: item.lineMaterial ? LINE_MATERIAL_LABEL[item.lineMaterial] : item.id.includes('carbon') ? '카본 (내마모)' : '나일론 (신축)' },
        { label: '라인 형태', value: item.lineForm ? LINE_FORM_LABEL[item.lineForm] : 'Suspend (중층 유지)' },
        { label: '성질', value: LINE_MATERIAL_TRAITS[lineMaterialOf(item)].shortKo },   // 273차
        { label: '호수', value: item.lineNo !== undefined ? `${item.lineNo}호` : item.id.includes('carbon') ? '1.5호' : '2호' },
        { label: '스풀 길이', value: item.lineLengthM !== undefined ? spoolLeftLabel(item.lineLengthM, item.lineUsedM) : '-' },
        { label: '직경', value: item.lineDiameterMm !== undefined ? `${item.lineDiameterMm.toFixed(3)}mm` : '-' },
        { label: '인장 강도', value: lineStrengthLabel(item) },
      );
      desc = '원줄의 감도와 대상어의 이빨·여밭 쓸림 사이를 조정하는 쇼크리더입니다.';
      break;
    case '바늘/훅':
      rows.push(
        { label: '규격', value: item.name.includes('3호') ? '감성돔 3호' : item.name },
        // 324차 — 바늘이 버티는 힘(줄 · 드랙이 이보다 세면 큰 고기 앞에서 바늘이 먼저 펴진다). 옛 「대상어 한계 중량 5kg」은 쓰이지 않던 글이었다
        { label: '버티는 힘', value: `${hookStrengthKgOf(item)}kg` },
      );
      desc = '대상 어종과 미끼 크기에 맞는 바늘을 선택하세요. 굵은 줄 · 센 드랙에는 그만큼 굵은 바늘을 묶습니다.';
      break;
    case '채비 부속':
      if (item.name.includes('수중찌')) {
        rows.push(
          { label: '침력', value: item.floatBuoyG !== undefined ? `${item.floatBuoyG} g 상당` : '-0.8호' },
          { label: '역할', value: '조류 태우기 / 채비 하강 유도 (선택 부품)' },
        );
        desc = '부력찌의 부력에 마이너스로 작용해 찌는 수면에 세우고 채비만 내립니다.';
      } else if (item.name.includes('찌')) {
        rows.push(
          { label: '부력 (b)', value: item.floatBuoyG !== undefined ? `${item.floatBuoyG >= 0 ? '+' : ''}${item.floatBuoyG} g 상당` : '+0.8호' },
          { label: '역할', value: '어신 감지 / 채비 수심 유지' },
        );
        desc = item.name.includes('잠길찌')
          ? '잔존 부력이 마이너스인 찌 — 캐스팅 후 천천히 잠기며 흘립니다.'
          : item.name.includes('제로찌')
            ? '잔존 부력 0 — 수중찌 없이 상층을 천천히 공략하는 찌입니다.'
            : '면사매듭 위치까지 채비를 지탱하는 부력체입니다.';
      } else if (item.sinkerKind) {
        rows.push(
          { label: '형태', value: item.sinkerKind === 'ring' ? '원형 고리봉돌' : item.sinkerKind === 'hole' ? '기둥형 구멍봉돌' : '묶음추 봉돌' },
          { label: '호수', value: item.sinkerHo !== undefined ? `${item.sinkerHo}호` : '-' },
          { label: '무게', value: item.sinkerWeightG !== undefined ? `${item.sinkerWeightG}g` : '-' },
          { label: '침강 기여', value: '더 빨리 가라앉음' },
        );
        desc = item.sinkerKind === 'ring'
          ? '원투 채비의 표준 고리형 메인 싱커입니다. 무게별로 비거리와 바닥 안착감이 달라집니다.'
          : item.sinkerKind === 'hole'
            ? '원줄이 내부를 통과하는 기둥형 구멍 봉돌입니다. 물고기가 느끼는 이물감을 줄입니다.'
            : '여러 편납을 묶은 형태의 메인 싱커입니다.';
      } else if (item.name.includes('봉돌')) {
        rows.push({ label: '무게 (g)', value: 'G2 (약 0.31 g)' }, { label: '침강 기여', value: '더 빨리 가라앉음' });
        desc = '채비의 침강 속도와 목줄 정렬을 조정합니다.';
      } else if (item.name.includes('도래')) {
        rows.push({ label: '역할', value: '원줄-목줄 연결 / 줄꼬임 방지' });
        desc = '회전 구조로 채비 꼬임을 방지합니다.';
      } else {
        rows.push({ label: '역할', value: '매듭 보호 / 찌 고정' });
        desc = '채비 완충과 매듭 보호용 소품입니다.';
      }
      break;
    default:
      rows.push({ label: '분류', value: item.subCategory });
      desc = '용도 미상 — 상점에 판매할 수 있습니다.';
      break;
  }

  // ── 신선도 부가 정보 (상태/남은 시간은 실시간 갱신 블록에서 별도 렌더 — 단일 상태 표기) ──
  if (item.condition) {
    rows.push({ label: '보관 환경', value: '상온 · 쿨러 얼음은 늦추고 살림통은 산 채로' });
    // 230차 — 크릴 계열은 갈래 설명에 자기 보정(+2% · 부패 −20%)을 이미 적었다. 일반 미끼 행을 겹쳐 쓰면 숫자가 서로 어긋난다
    if ((item.subCategory.includes('미끼') || item.subCategory === '생미끼') && item.condProfile !== 'krill_bait' && item.condProfile !== 'krill_block') {
      rows.push({ label: '입질 보정', value: '활어 +25% · 냉동 -50% · 부패 -85%' });
    } else if (item.subCategory === '어획물') {
      rows.push({ label: '활용 보정', value: '경락 등급·요리 품질에 반영 (활어>신선>냉장>보통)' });
    }
  }
  rows.push({ label: '보유 수량', value: `${item.qty}개` });
  rows.push({ label: '기준가', value: `${item.basePrice.toLocaleString()} 원` });

  // 신선도 상태 설명은 줄바꿈되는 본문(desc)에 덧붙인다 (행 값은 한 줄 고정이라 넘침)
  if (item.condition) {
    desc = `${desc}\n[${condLabel(item)}] ${condDesc(item)}`;
  }

  if (item.fault) {
    const def = GEAR_FAULTS[item.fault];
    desc = `${def.descKo}\n${def.fixKo}${desc ? `\n\n${desc}` : ''}`;
  }
  return { title: item.name, subtitle: item.subCategory, rows, desc };
}

/** `buildItemDetail`이 받는 아이템 모습 */
type DetailItem = Parameters<typeof buildItemDetailBase>[0];

/**
 * 324차 — 짐 무게 줄(가방 무게 · 과적). 이미 「무게」 · 「자중」 줄이 있는 물건(고기 · 낚싯대 · 무게로 세는 것)은 되풀이하지 않고,
 * 묶음일 때만 합을 「짐 무게」로 적는다. 무게가 0인 것(자전거 — 타고 다닌다)은 짐으로 치지 않는다고 적는다.
 */
function withCarryWeightRow(rows: ItemDetailRow[], item: DetailItem): ItemDetailRow[] {
  const unitG = itemUnitWeightG(item);
  const qty = Math.max(1, item.qty ?? 1);
  const has = rows.some((r) => r.label === '무게' || r.label === '자중');
  if (!has) {
    return [...rows, {
      label: '무게',
      value: unitG <= 0 ? '짐으로 치지 않는다'
        : qty > 1 ? `${carryWeightText(unitG)} × ${qty} = ${carryWeightText(unitG * qty)}` : carryWeightText(unitG),
    }];
  }
  if (unitG > 0 && qty > 1 && !item.unitG) return [...rows, { label: '짐 무게', value: `${carryWeightText(unitG * qty)} (${qty}개)` }];
  return rows;
}

/**
 * 아이템 상세 정보 — 갈래별 줄(`buildItemDetailBase`) 뒤에 짐 무게 줄을 붙인다.
 * 324차 — 갈래마다 일찍 반환하는 곳(씨앗 · 농산물 · 도면 · 기름병 · 이야기 물건 …)이 많아, 맨 끝에 한 번만 붙였더니
 * 1,021종 가운데 507종에 무게 줄이 없었다(사용자 「무게 관련 정보도 모든 아이템 상세보기 … 에서 볼 수 있도록 되어있지?」). 여기서 한 번에 붙인다.
 */
export function buildItemDetail(item: DetailItem): ItemDetailData {
  const d = buildItemDetailBase(item);
  return { ...d, rows: withCarryWeightRow(d.rows, item) };
}

/** 아이템 상세 정보 팝업 — 신선도 상태/남은 시간은 1초 주기 실시간 갱신 */
export class ItemDetailPanel extends DraggablePanel {
  private itemRef: InvItem;
  /** 쿨러 개체 등 외부 규칙의 남은 시간 공급자 (null = '무제한' 표기) */
  private remainProvider?: () => number | null;
  private badgeText?: Phaser.GameObjects.Text;
  private condValueText?: Phaser.GameObjects.Text;
  private remainValueText?: Phaser.GameObjects.Text;
  private freshTimer?: Phaser.Time.TimerEvent;
  // ── 본문 스크롤 (내용이 화면보다 길 때) ──
  private maskShape?: Phaser.GameObjects.Graphics;
  private maskSync?: () => void;
  private wheelHandler?: (p: Phaser.Input.Pointer, go: unknown, dx: number, dy: number) => void;

  constructor(
    scene: Phaser.Scene, item: InvItem, x: number, y: number, onClose: () => void,
    remainProvider?: () => number | null,
  ) {
    // 열람 시점에 신선도를 지연 갱신 (경과 시간만큼 단계 진행 — 외부 공급자 있으면 외부 규칙 우선)
    if (!remainProvider) refreshCondition(item);
    const detail = buildItemDetail(item);
    // **픽셀아트가 제공된 모든 아이템은 확대 이미지를 크게 표시** (사용자 지시 2026-07-31 —
    //  어획물 실사 생선뿐 아니라 손질 부산물(trim_*)·필렛·가공식품 등 iconTexture 보유 전체).
    //  어획물은 iconTexture가 비어도(구세이브) speciesId로 텍스처를 폴백 해소.
    const fishTexKey: string | undefined = (() => {
      // 241차 — 작물 초상(사진 → 도트)이 있으면 어종처럼 크게(cropimg_*)
      const portrait = cropPortraitTexture(scene, item.iconTexture, 999) ?? cropPortraitTexture(scene, itemArtKeyOf(item), 999);
      if (portrait) return portrait;
      // 255차 — 장비 밖 아이템 그림(Gemini — 아이템 id · 16px 키) · 같은 음식 별칭(상점 전복죽 = 불요리 전복죽)
      const image = itemImageKeyOf(scene, item);
      if (image) return image;
      // 코드로 그린 아이템 그림이 있으면 그것을 크게 보인다(아이템 id 로 찾는다 — `px:` 키 · 이모지뿐인 옛 아이템 포함)
      const art = itemArtKeyOf(item);
      if (art && scene.textures.exists(art)) return art;
      // 129차 — `px:` 픽셀 아이콘은 상세 확대용으로 크게 구워 쓴다(스케일 5 = 80px).
      if (item.iconTexture?.startsWith('px:')) {
        return ensurePixelIcon(scene, item.iconTexture.slice(3), 5) ?? undefined;
      }
      if (item.iconTexture && scene.textures.exists(item.iconTexture)) return item.iconTexture;
      if (item.subCategory === '어획물' && item.speciesId) {
        const r = resolveFishTexture(item.speciesId, item.lengthCm ?? 0, 'F');
        if (r && scene.textures.exists(r)) return r;
      }
      return undefined;
    })();
    const hasFishImage = !!fishTexKey;
    const imgH = hasFishImage ? 126 : 0;
    // 긴 어종 설명(습성)은 줄바꿈 줄 수만큼 패널을 늘린다 (판매가 표기와 겹침 방지)
    const descExtra = detail.desc.length > 60 ? Math.ceil((detail.desc.length - 60) / 28) * 14 : 0;
    // 신선도 실시간 블록 (상태 1행 + 남은 시간 라벨/값 2행)
    const condExtra = item.condition ? 66 : 0;
    const W = 320;
    // 긴 이름(중간 필렛 등)은 줄바꿈되므로 그 줄 수만큼 패널을 늘린다 (§4 오버플로 정책 —
    //  구 고정 레이아웃은 제목 2줄이 배지/소분류/구분선과 겹쳤다. 사용자 리포트 2026-08-03)
    const titleExtra = Math.max(0, Math.ceil(detail.title.length / 12) - 1) * 18;
    // 내용 전체 높이 추정 → 화면을 넘기지 않게 캡(초과분은 본문 스크롤), 위치도 화면 안으로 클램프
    const fullH = 176 + titleExtra + detail.rows.length * 24 + imgH + descExtra + condExtra;
    const maxH = Math.min(fullH, GAME_HEIGHT - 20);
    const px = Phaser.Math.Clamp(x, 8, GAME_WIDTH - W - 8);
    const py = Phaser.Math.Clamp(y, 8, GAME_HEIGHT - maxH - 8);
    super(scene, { x: px, y: py, width: W, height: maxH, title: '아이템 정보', onClose, depth: 880 });
    this.itemRef = item;
    this.remainProvider = remainProvider;

    // 헤더 아래 본문은 스크롤 컨테이너에 담는다 (내용이 화면보다 길면 휠/스크롤바로 이동)
    const body = scene.add.container(0, 0);
    this.add(body);

    // 아이콘 + 이름 + 소분류 — 이름은 **배지 열을 피해**(wrap 172) 줄바꿈하고,
    //  줄 수만큼 아래 요소 전체를 내린다(hShift — 흐름 배치. 겹침 수정 2026-08-03)
    const icon = createItemIcon(scene, 42, this.contentTop + 22, item, 36);
    const name = scene.add.text(70, this.contentTop + 12, detail.title, {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '14px', color: '#F0ECE1', fontStyle: 'bold',
      wordWrap: { width: 172 },
    });
    const sub = scene.add.text(70, this.contentTop + 12 + name.height + 4, detail.subtitle, {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: '#9CA3B2',
    });
    body.add([icon, name, sub]);
    /** 제목 줄바꿈으로 늘어난 만큼 이후 요소 전체가 내려간다 */
    const hShift = Math.max(0, (sub.y + sub.height + 8) - (this.contentTop + 52));

    // 신선도 배지 (실시간 갱신 대상)
    if (item.condition) {
      this.badgeText = scene.add.text(W - 20, this.contentTop + 12, condLabel(item), {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', fontStyle: 'bold',
        color: cvCss(CONDITION_COLOR[item.condition]),
        backgroundColor: '#050f1e', padding: { x: 5, y: 2 },
      }).setOrigin(1, 0);
      body.add(this.badgeText);
    }

    // 구분선
    const div = scene.add.graphics();
    div.lineStyle(1, 0x343a45, 0.8);
    div.lineBetween(16, this.contentTop + 52 + hShift, W - 16, this.contentTop + 52 + hShift);
    body.add(div);

    // 실사 픽셀 생선 이미지 (어획물) — 개체 크기에 따라 확대/축소 (소형↓·보통·대형·특대↑ 단조)
    if (fishTexKey) {
      const src = scene.textures.get(fishTexKey).getSourceImage() as HTMLImageElement;
      // 288차 — 채집물(갯것)은 그 종의 보통 크기 기준(사용자 「체장 등에 따른 이미지 크기 반영」 — 옛: 어종 표에 없어 늘 1.0)
      const shore = item.forageCatch && item.speciesId ? forageCreatureOf(item.speciesId) : undefined;
      const sizeMul = shore && item.lengthCm ? forageImageSizeScale(shore, item.lengthCm)
        : item.speciesId && item.lengthCm ? fishImageSizeScale(item.speciesId, item.lengthCm) : 1;
      // refBox = 보통 크기 기준(228×90), capBox = 특대에도 패널 폭·이미지 영역(imgH) 안에 들어오게
      const fitRef = Math.min(228 / src.width, 90 / src.height);
      const ds = Math.min(fitRef * sizeMul, 300 / src.width, 120 / src.height);
      const fishImg = scene.add.image(W / 2, this.contentTop + 58 + hShift + imgH / 2 - 6, fishTexKey)
        .setDisplaySize(src.width * ds, src.height * ds);
      body.add(fishImg);
    }

    // 스펙 행
    detail.rows.forEach((row, i) => {
      const ry = this.contentTop + 64 + hShift + imgH + i * 24;
      const lbl = scene.add.text(22, ry, row.label, {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: '#c8a060', fontStyle: 'bold',
      });
      // 385 — 별 그림 뒤의 값은 앞의 이음표(「 · 」 · 「 — 」)를 뗀다(글자 별과 잇던 자리)
      const valText = row.stars !== undefined ? row.value.replace(/^\s*[·—]\s*/, '') : row.value;
      const val = scene.add.text(W - 22, ry, valText, {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: row.color ?? '#F0ECE1',
        fontStyle: row.color ? 'bold' : 'normal',
      }).setOrigin(1, 0);
      // 값이 라벨을 넘어 왼쪽 밖으로 나가지 않게 (154차 실측 — 요리 재료 구성 행이 패널 왼쪽으로 삐져나갔다)
      const starsW = row.stars !== undefined ? STAR_STEP * 5 + (valText ? 6 : 0) : 0;
      clampTextWidth(val, W - 22 - (22 + lbl.width + 8) - (row.icon ? 20 : 0) - starsW);
      body.add([lbl, val]);
      // 385 — 별 다섯 칸(그림) — 값 글 왼쪽에
      if (row.stars !== undefined) {
        const x0 = W - 22 - val.width - starsW + STAR_STEP / 2;
        for (let k = 0; k < 5; k++) {
          const sx = x0 + k * STAR_STEP, fill = Phaser.Math.Clamp(row.stars - k, 0, 1);
          const off = addPixelIcon(scene, 'star_off', sx, ry + 7, 12);
          if (off) body.add(off);
          if (fill <= 0) continue;
          const on = addPixelIcon(scene, 'star_on', sx, ry + 7, 12);
          if (!on) continue;
          if (fill < 1) on.setCrop(0, 0, on.width * fill, on.height);
          // 행 색(얻음 초록 · 못 얻음 주황)을 별에도 — 글자 별이 띠던 뜻을 그대로
          if (row.color) on.setTint(Phaser.Display.Color.HexStringToColor(row.color).color);
          body.add(on);
        }
      }
      // 229차 — 값 왼쪽의 픽셀 아이콘(독 물방울 · 암수 배딱지)
      if (row.icon) {
        const ic = addPixelIcon(scene, row.icon, W - 22 - val.width - 11, ry + 7, 16);
        if (ic) body.add(ic);
      }
    });

    // ── 신선도 실시간 블록 — 단일 상태 표기 + 초단위 카운트다운 ──
    if (item.condition) {
      const fy = this.contentTop + 64 + hShift + imgH + detail.rows.length * 24;
      const condLbl = scene.add.text(22, fy, '신선도 상태', {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: '#c8a060', fontStyle: 'bold',
      });
      this.condValueText = scene.add.text(W - 22, fy, condLabel(item), {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px', fontStyle: 'bold',
        color: cvCss(CONDITION_COLOR[item.condition]),
      }).setOrigin(1, 0);
      const remainLbl = scene.add.text(22, fy + 24, '다음 상태로 변경되기까지 남은 시간', {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: '#c8a060', fontStyle: 'bold',
      });
      this.remainValueText = scene.add.text(W - 22, fy + 40, '', {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px', color: '#F0ECE1', fontStyle: 'bold',
      }).setOrigin(1, 0);
      body.add([condLbl, this.condValueText, remainLbl, this.remainValueText]);

      // 1초 주기 실시간 갱신 (호버/열람 중 숫자가 초단위로 줄어드는 것이 보인다)
      this.updateFreshness();
      this.freshTimer = scene.time.addEvent({ delay: 1000, loop: true, callback: () => this.updateFreshness() });
    }

    // 설명
    const descY = this.contentTop + 68 + hShift + imgH + detail.rows.length * 24 + condExtra;
    const descText = scene.add.text(22, descY, detail.desc, {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: '#B1B7C2',
      wordWrap: { width: W - 44 }, lineSpacing: 4,
    });
    body.add(descText);

    // 판매가 참고 — 설명 아래로 흘려 배치(스크롤 시 함께 이동)
    const sellY = descY + descText.height + 10;
    // 188차 — 귀속(이야기) 물건은 팔 수 없으므로 매입가를 보이지 않는다(구: 가족사진에 「상점 매입가 100원」)
    const sellText = scene.add.text(22, sellY, item.bound ? '' : `상점 매입가: ${InventoryStore.getSellPrice(item as InvItem).toLocaleString()} 원`, {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: '#ffe28a',
    });
    body.add(sellText);

    // ── 본문이 패널 높이를 넘기면 마스크 + 휠 스크롤 + 우측 스크롤바 ──
    const vpTop = this.contentTop - 4;
    const vpBottom = maxH - 6;
    const vpH = vpBottom - vpTop;
    const contentBottom = sellY + 16;
    const scrollRange = Math.max(0, contentBottom - vpBottom);
    if (scrollRange > 0) {
      const maskShape = scene.make.graphics({ x: this.x, y: this.y }, false);
      // 패널은 screen-fixed(scrollFactor 0)인데 마스크가 기본값(1)이면 카메라가 스크롤된
      // 씬(RegionFieldScene 상점 등)에서 마스크 지오메트리가 스크롤량만큼 어긋나
      // 콘텐츠가 엉뚱한 위치에서 잘린다 — 마스크도 반드시 화면 고정.
      maskShape.setScrollFactor(0);
      maskShape.fillStyle(0xffffff, 1);
      maskShape.fillRect(4, vpTop, W - 8, vpH);
      body.setMask(new Phaser.Display.Masks.GeometryMask(scene, maskShape));
      this.maskShape = maskShape;
      // 마스크가 패널 드래그 이동을 따라오도록 매 프레임 동기화 (UI 열림 중 카메라는 정지 상태)
      this.maskSync = (): void => { maskShape.setPosition(this.x, this.y); };
      scene.events.on('update', this.maskSync);

      // 우측 스크롤바 (트랙 + 위치 비례 썸) — 마스크 밖(this)에 두어 스크롤/클립되지 않게
      const barX = W - 7;
      const bar = scene.add.graphics();
      this.add(bar);
      const drawBar = (): void => {
        bar.clear();
        bar.fillStyle(0x282d36, 0.9);
        bar.fillRect(barX, vpTop, 4, vpH);
        const thumbH = Math.max(24, (vpH * vpH) / (contentBottom - vpTop));
        const prog = scrollRange === 0 ? 0 : -body.y / scrollRange;
        bar.fillStyle(0xe5a93b, 0.95);
        bar.fillRect(barX, vpTop + (vpH - thumbH) * prog, 4, thumbH);
      };
      drawBar();

      this.wheelHandler = (_p, _go, _dx, dy): void => {
        body.y = Phaser.Math.Clamp(body.y - Math.sign(dy) * 42, -scrollRange, 0);
        drawBar();
      };
      scene.input.on('wheel', this.wheelHandler);
    }

    this.applyFix();
  }

  /** 신선도 상태/남은 시간 실시간 갱신 — 상태 전이 시 라벨·색·배지 동기화 */
  private updateFreshness(): void {
    const item = this.itemRef;
    if (!item.condition || !this.condValueText || !this.remainValueText) return;
    // 인벤토리 아이템은 지연 갱신으로 상태 전이 반영 — 쿨러 개체는 외부 규칙(제공자)이 관리
    if (!this.remainProvider) refreshCondition(item);
    const cond = item.condition;
    this.condValueText.setText(condLabel(item)).setColor(cvCss(CONDITION_COLOR[cond]));
    this.badgeText?.setText(condLabel(item)).setColor(cvCss(CONDITION_COLOR[cond]));

    const remain = this.remainProvider ? this.remainProvider() : conditionRemainMs(item);
    let txt: string;
    if (remain === null) txt = '무제한';
    else if (!Number.isFinite(remain)) txt = CONDITION_NEXT[cond] ? '—' : '종착 상태 (변화 없음)';
    else txt = formatDhms(remain);
    this.remainValueText.setText(txt);
  }

  override destroy(fromScene?: boolean): void {
    this.freshTimer?.remove();
    if (this.wheelHandler) this.scene?.input?.off('wheel', this.wheelHandler);
    if (this.maskSync) this.scene?.events?.off('update', this.maskSync);
    this.maskShape?.destroy();
    super.destroy(fromScene);
  }
}
