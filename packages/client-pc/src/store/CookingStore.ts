/**
 * @file CookingStore.ts
 * @description 불요리 스토어 (154차) — 설치된 화구(현장·집)와 그 위의 조리 세션을 소유한다.
 *
 * - 상태의 원본은 `GameState.deployedStoves`(세이브 영속). 이 스토어는 그 배열을 조작하는 단일 창구다.
 * - **시뮬은 wall-clock** — `syncAll(now)`가 `lastTickMs`부터 지금까지를 `TUNING.cook.timeScale`로 환산해
 *   `stepCook`을 잘게(≤5 시뮬 초) 돌린다. 패널이 닫혀 있어도, 다른 맵에 가 있어도 익는다(통발 규칙).
 *   오프라인(게임 종료)은 `GameState.applySaveData`가 갭을 밀어 정지시킨다.
 * - 판정·값은 전부 core(`CookingSim`) — 여기는 인벤토리 소비/지급과 XP·스토리 이벤트 배선만.
 *
 * ⚠ 캐니스터는 끼우는 순간 소모된다 — 화구를 회수해도 남은 연료는 돌아오지 않는다(설치 확인창에 명시).
 */

import { cvCss, shapeCuesOn } from '../ui/ColorAssist.js';
import { FISH_DATABASE,
  TUNING, TABLE_GRILL_COOKWARE, getHeatSource, getCookware, getFuel, getFireRecipe, getCookIngredient, ingredientOfItem, reqFor,
  createCookSession, canAddIngredient, addIngredient as coreAddIngredient, setHeat as coreSetHeat, flip as coreFlip,
  stepCook, finishCook, dishStarsAt, dishValueKrw, dishVitalsMult, dishItemName, checkComposition,
  isVariantRecipe, createDishInstance, cookSpeciesNames, recipeEffectOf, dishDiscoveryId, isFarmProduce, namulVariantOf,
  type DeployedStove, type HeatLevel, type DishData, type DishInstance, type CookContent, type CookEnv, type FireRecipeDef, type CookwareDef, type PrimaryIngredientInfo } from '@tra/core';
import { recipeKnown } from '../data/RecipeUnlock.js';   // 295차
import { GameState } from './GameState.js';
import { InventoryStore, type InvItem, type InvItemTemplate } from './InventoryStore.js';
import { addItemOrMail } from './MailDeliver.js';   // 296차
import { COOK_CORNER } from '../data/CookItems.js';   // 296차 — 용기 되살리기
import { DiscoveryStore } from './DiscoveryStore.js';
import { prologueProtects, PROLOGUE_PROTECT_MSG } from './Prologue.js';

export const HOME_STOVE_ID = 'home_stove';
/** 370차 — 식당 탁자 연탄 화덕(앉은 동안만 있다 · 일어나 나가면 치운다) */
export const TABLE_GRILL_ID = 'table_grill';
/** 요리 아이템 신선도 배율 — dishStarsAt(condMult) */
const COND_MULT: Record<string, number> = { live: 1, fresh: 1, chilled: 1, normal: 0.7, frozen: 0.9, thawed: 0.75, bad: 0.25, spoiled: 0 };

/**
 * 235차 — 채소 아이템의 출처. 텃밭 수확물(`crop_*` · 등급 꼬리 포함) = 직접 기른 것,
 * 마트 식자재(`cook_*` 채소 · 식자재 묶음) = 가게 것. 양념 · 물 · 쌀 · 생선은 따지지 않는다(undefined).
 */
export function produceOrigin(item: Pick<InvItem, 'id' | 'subCategory'>): 'store' | 'homegrown' | undefined {
  if (isFarmProduce(item.id)) return 'homegrown';
  if (item.subCategory === '식자재' && (item.id.startsWith('cook_') || item.id === 'inv_veges')) return 'store';
  return undefined;
}

export interface CookActionResult { ok: boolean; message: string }

class CookingStoreClass {
  /** 현장 풍속 공급자 — RegionFieldScene이 세운다(집은 0) */
  windProvider: (mapId: string) => number = () => 0;

  // ═══════════════════════════════════════════════
  // 화구 목록
  // ═══════════════════════════════════════════════

  all(): DeployedStove[] { return GameState.deployedStoves; }
  byId(id: string): DeployedStove | undefined { return GameState.deployedStoves.find((s) => s.instanceId === id); }
  onMap(mapId: string): DeployedStove[] { return GameState.deployedStoves.filter((s) => s.mapId === mapId); }

  /** 집 가스레인지 — 항상 존재(없으면 만든다). 연료 무한·수도 무한 */
  ensureHomeStove(): DeployedStove {
    let st = this.byId(HOME_STOVE_ID);
    if (!st) {
      st = {
        instanceId: HOME_STOVE_ID, heatSourceId: 'home_range', mapId: 'home', tileX: 2, tileY: 2,
        fuelRemainMin: -1, cookwareId: null, cookwareItemId: null, stoveItemId: null,
        placedAtMs: Date.now(), lastTickMs: Date.now(), session: null,
      };
      GameState.deployedStoves.push(st);
    }
    return st;
  }

  isHome(st: DeployedStove): boolean { return st.instanceId === HOME_STOVE_ID; }
  /** 370차 — 식당 탁자 연탄 화덕인가 */
  isTable(st: DeployedStove): boolean { return st.instanceId === TABLE_GRILL_ID; }
  /** 370차 — 가게 · 집에 붙은 화구(연료 무한 · 바람 없음 · 회수 · 용기 갈기 없음) */
  isFixed(st: DeployedStove): boolean { return this.isHome(st) || this.isTable(st); }

  /** 370차 — 식당 탁자 화덕 — 석쇠가 늘 올라 있고 연탄은 가게가 넣는다 */
  ensureTableGrill(): DeployedStove {
    let st = this.byId(TABLE_GRILL_ID);
    if (!st) {
      st = {
        instanceId: TABLE_GRILL_ID, heatSourceId: 'yeontan_table', mapId: 'dine', tileX: 0, tileY: 0,
        fuelRemainMin: -1, cookwareId: TABLE_GRILL_COOKWARE, cookwareItemId: null, stoveItemId: null,
        placedAtMs: Date.now(), lastTickMs: Date.now(), session: null,
      };
      GameState.deployedStoves.push(st);
    }
    return st;
  }

  /** 370차 — 탁자를 떠난다 — 화덕을 치운다(석쇠 위 것은 그대로 두고 나온다) · 남긴 것이 있었는가 */
  clearTableGrill(): boolean {
    const idx = GameState.deployedStoves.findIndex((s) => s.instanceId === TABLE_GRILL_ID);
    if (idx < 0) return false;
    const left = !!GameState.deployedStoves[idx]!.session?.contents.length;
    GameState.deployedStoves.splice(idx, 1);
    GameState.markDirty();
    return left;
  }

  // ═══════════════════════════════════════════════
  // 설치 · 회수 · 연료 · 용기
  // ═══════════════════════════════════════════════

  /** 현장 설치 — 스토브 1 + 캐니스터 1 소모, 용기는 선택(있으면 장착) */
  place(stoveItem: InvItem, fuelItem: InvItem, cookwareItem: InvItem | null, mapId: string, tileX: number, tileY: number): DeployedStove | null {
    const src = getHeatSource(stoveItem.stoveHeatId ?? '');
    const fuel = getFuel(fuelItem.fuelId ?? '');
    if (!src || !fuel || fuel.heatSourceId !== src.id) return null;
    if (!InventoryStore.removeQty(stoveItem.id, 1)) return null;
    if (!InventoryStore.removeQty(fuelItem.id, 1)) { InventoryStore.recoverPlaceable(stoveItem.id); return null; }
    const now = Date.now();
    const st: DeployedStove = {
      instanceId: `stove_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      heatSourceId: src.id, mapId, tileX, tileY, fuelRemainMin: fuel.minutesPerUnit,
      cookwareId: null, cookwareItemId: null, stoveItemId: stoveItem.id, placedAtMs: now, lastTickMs: now, session: null,
    };
    GameState.deployedStoves.push(st);
    if (cookwareItem) this.attachCookware(st, cookwareItem);
    GameState.markDirty();
    return st;
  }

  /**
   * 234차 — 방금 놓은 화구를 **없던 일로** 되돌린다(멀티에서 서버가 그 자리를 거절했을 때).
   * 회수와 달리 끼운 캐니스터도 그대로 돌려준다(아직 불을 붙이지 않았다). 조리를 시작했으면 되돌리지 않는다.
   */
  undoPlace(st: DeployedStove, fuelItem: InvItem): boolean {
    const idx = GameState.deployedStoves.indexOf(st);
    if (idx < 0 || this.isFixed(st) || (st.session && st.session.contents.length > 0)) return false;
    if (st.stoveItemId) InventoryStore.recoverPlaceable(st.stoveItemId);
    if (st.cookwareItemId) InventoryStore.recoverPlaceable(st.cookwareItemId);
    InventoryStore.giveBack(fuelItem, 1);
    GameState.deployedStoves.splice(idx, 1);
    GameState.markDirty();
    return true;
  }

  /** 회수 가능 사유 — 조리 중·완성 얹힘이면 거부 */
  recoverBlockReason(st: DeployedStove): string | null {
    if (this.isHome(st)) return '집 가스레인지는 회수할 수 없습니다';
    if (this.isTable(st)) return '가게 화덕입니다';
    if (st.session && st.session.contents.length > 0) return '먼저 요리를 내리세요';
    return null;
  }

  /** 회수 — 스토브·용기 반환(연료는 소실) */
  recover(st: DeployedStove): CookActionResult {
    const why = this.recoverBlockReason(st);
    if (why) return { ok: false, message: why };
    const idx = GameState.deployedStoves.indexOf(st);
    if (idx < 0) return { ok: false, message: '없는 화구입니다' };
    // 296차 — 가방 자리를 먼저 본다(하모니 F-0009 — 넣다 실패하면 화구가 사라졌다). 스토브는 거부, 용기는 우편함으로
    if (st.stoveItemId && !InventoryStore.canRecoverPlaceable(st.stoveItemId)) return { ok: false, message: '가방에 자리가 없다 — 한 칸 비우고 회수한다' };
    const back: string[] = [];
    if (st.stoveItemId && InventoryStore.recoverPlaceable(st.stoveItemId)) back.push('스토브');
    if (st.cookwareItemId) {
      if (InventoryStore.recoverPlaceable(st.cookwareItemId)) back.push('용기');
      else {
        const tpl = InventoryStore.seedTemplate(st.cookwareItemId) ?? COOK_CORNER.find((c) => c.id === st.cookwareItemId);
        if (tpl && addItemOrMail(tpl as InvItemTemplate, 1, { from: '화구', title: '회수한 용기를 집으로 보냈다', body: '가방이 가득해 화구에서 내린 용기를 집 우편함으로 보냈다.' }) === 'mail') back.push('용기(우편함)');
      }
    }
    GameState.deployedStoves.splice(idx, 1);
    GameState.markDirty();
    return { ok: true, message: back.length ? `${back.join('·')} 회수` : '회수했습니다' };
  }

  attachCookware(st: DeployedStove, item: InvItem): CookActionResult {
    const cw = getCookware(item.cookwareId ?? '');
    if (!cw) return { ok: false, message: '용기가 아닙니다' };
    if (st.session && st.session.contents.length > 0) return { ok: false, message: '조리 중에는 용기를 바꿀 수 없습니다' };
    if (st.cookwareItemId) this.detachCookware(st);
    if (!InventoryStore.removeQty(item.id, 1)) return { ok: false, message: '용기가 없습니다' };
    st.cookwareId = cw.id; st.cookwareItemId = item.id; st.session = null;
    GameState.markDirty();
    return { ok: true, message: `${cw.nameKo} 장착` };
  }

  detachCookware(st: DeployedStove): CookActionResult {
    if (this.isTable(st)) return { ok: false, message: '가게 석쇠입니다' };   // 370차
    if (!st.cookwareItemId) return { ok: false, message: '장착된 용기가 없습니다' };
    if (st.session && st.session.contents.length > 0) return { ok: false, message: '먼저 요리를 내리세요' };
    if (!InventoryStore.recoverPlaceable(st.cookwareItemId)) return { ok: false, message: '인벤토리 칸이 부족합니다' };
    st.cookwareId = null; st.cookwareItemId = null; st.session = null;
    GameState.markDirty();
    return { ok: true, message: '용기를 내렸습니다' };
  }

  addFuel(st: DeployedStove, canItem: InvItem): CookActionResult {
    const fuel = getFuel(canItem.fuelId ?? '');
    if (!fuel || fuel.heatSourceId !== st.heatSourceId) return { ok: false, message: '이 화구에 맞는 연료가 아닙니다' };
    if (this.isFixed(st)) return { ok: false, message: this.isTable(st) ? '연탄은 가게에서 넣어 줍니다' : '집 가스레인지는 연료가 필요 없습니다' };
    if (st.fuelRemainMin > fuel.minutesPerUnit * 0.5) return { ok: false, message: '아직 연료가 남아 있습니다' };
    if (!InventoryStore.removeQty(canItem.id, 1)) return { ok: false, message: '캐니스터가 없습니다' };
    st.fuelRemainMin = Math.max(0, st.fuelRemainMin) + fuel.minutesPerUnit;
    GameState.markDirty();
    return { ok: true, message: `연료 ${Math.round(st.fuelRemainMin)}분` };
  }

  fuelOk(st: DeployedStove): boolean { return st.fuelRemainMin < 0 || st.fuelRemainMin > 0; }

  // ═══════════════════════════════════════════════
  // 세션 (레시피 선택 · 재료 · 불 · 뒤집기 · 내리기)
  // ═══════════════════════════════════════════════

  startRecipe(st: DeployedStove, recipeId: string): CookActionResult {
    const r = getFireRecipe(recipeId);
    const cw = st.cookwareId ? getCookware(st.cookwareId) : undefined;
    if (!r) return { ok: false, message: '없는 요리입니다' };
    if (!cw) return { ok: false, message: '용기를 먼저 올리세요' };
    if (!r.cookware.includes(cw.kind)) return { ok: false, message: `${r.nameKo}은(는) ${cw.nameKo}(으)로 만들 수 없습니다` };
    if (!recipeKnown(r)) return { ok: false, message: `${r.nameKo} — 아직 모르는 요리입니다` };   // 295차 — 지역 레시피
    if (st.session && st.session.contents.length > 0) return { ok: false, message: '먼저 지금 요리를 내리거나 버리세요' };
    st.session = createCookSession(r.id, cw.id);
    st.lastTickMs = Date.now();
    GameState.markDirty();
    return { ok: true, message: `${r.nameKo} — 재료를 넣고 불을 켜세요` };
  }

  /** 집 수도 — 물은 아이템 없이 붓는다 */
  addWaterFromTap(st: DeployedStove, cups: number): CookActionResult {
    if (!this.isHome(st)) return { ok: false, message: '현장에서는 생수가 필요합니다' };
    return this.addIngredientRaw(st, 'water', cups, 1, undefined);
  }

  /** 인벤 아이템을 재료로 넣는다 — units = 넣을 단위 수(g 재료는 아이템 전체) */
  addIngredientItem(st: DeployedStove, item: InvItem, units: number): CookActionResult {
    const m = ingredientOfItem(item);
    if (!m) return { ok: false, message: '조리 재료가 아닙니다' };
    if (prologueProtects(item.id)) return { ok: false, message: PROLOGUE_PROTECT_MSG };   // 219차 — 프롤로그 판매용 오징어
    const def = getCookIngredient(m.ing);
    if (!def) return { ok: false, message: '조리 재료가 아닙니다' };
    if (item.condition === 'bad' || item.condition === 'spoiled') return { ok: false, message: `${item.name} — 상해서 넣을 수 없습니다` };
    if (item.condition === 'frozen') return { ok: false, message: `${item.name} — 해동한 뒤 쓰세요` };
    // 235차 — 채소 출처: 텃밭에서 거둔 것(`crop_*`) = 직접 기른 것 · 마트 식자재 = 가게 것.
    //  가게 채소가 하나라도 들어간 냄비는 별 다섯(완성도)이 막힌다(core `dishStarsAt`). 갓 딴 채소는 신선도도 한 칸 위.
    const produce = produceOrigin(item);
    const freshTable: Record<string, number> = { live: 1, fresh: produce === 'homegrown' ? 1 : 0.92, chilled: 0.9, normal: 0.65, thawed: 0.55 };
    const fresh01 = item.condition ? freshTable[item.condition] ?? 0.9 : 0.95;
    if (def.unit === 'g') {
      // 156차 — 주재료 어종은 아이템이 사라진 뒤에도 요리 개체가 알아야 한다(255차 — 전복죽을 뺀 여덟 요리 · 채집 조개도 생물 id)
      const r = this.addIngredientRaw(st, m.ing, m.units, fresh01, item.id, m.weightG, item.speciesId);
      // 370차 — 묶음으로 쌓인 g 재료(고기 1인분)는 하나만 뺀다(어획물은 언제나 한 마리 한 칸)
      if (r.ok) { if (item.qty > 1) InventoryStore.removeQty(item.id, 1); else InventoryStore.removeItem(item.id, false); if (item.toxin) st.toxin = true; if (item.traded) st.traded = true; }   // 229차 — 독은 냄비로 옮겨 간다 · 233차 거래품 계보도
      return r;
    }
    const perQty = item.cookUnitsPerQty ?? 1;
    const needQty = Math.max(1, Math.ceil(units / perQty - 1e-6));
    if (item.qty < needQty) return { ok: false, message: `${item.name}이(가) 부족합니다 (${needQty}개 필요)` };
    const r = this.addIngredientRaw(st, m.ing, units, fresh01, item.id, undefined, undefined, produce);
    if (r.ok) { InventoryStore.removeQty(item.id, needQty); if (item.toxin) st.toxin = true; if (item.traded) st.traded = true; }
    return r;
  }

  private addIngredientRaw(
    st: DeployedStove, ing: string, units: number, fresh01: number, srcItemId?: string, weightG?: number, speciesId?: string,
    produce?: 'store' | 'homegrown',
  ): CookActionResult {
    const s = st.session; const r = s ? getFireRecipe(s.recipeId) : undefined; const cw = st.cookwareId ? getCookware(st.cookwareId) : undefined;
    if (!s || !r || !cw) return { ok: false, message: '먼저 요리를 고르세요' };
    this.syncOne(st, Date.now());
    const chk = canAddIngredient(s, r, cw, ing, units);
    if (!chk.ok) return { ok: false, message: chk.reasonKo ?? '넣을 수 없습니다' };
    // 295차 — 지역 레시피는 주재료 어종이 정해져 있다(「거제 대구탕」 = 대구만)
    if (r.mainSpecies && r.required.some((q) => q.role === 'main' && (Array.isArray(q.ing) ? q.ing.includes(ing) : q.ing === ing))
      && (!speciesId || !r.mainSpecies.includes(speciesId))) {
      const names = r.mainSpecies.map((id) => FISH_DATABASE.find((f) => f.id === id)?.nameKo ?? id).join(' · ');
      return { ok: false, message: `${r.nameKo}에는 ${names}만 씁니다` };
    }
    coreAddIngredient(s, ing, units, fresh01, srcItemId, weightG, speciesId, produce);
    GameState.markDirty();
    const def = getCookIngredient(ing);
    return { ok: true, message: `${def?.nameKo ?? ing} 투입` };
  }

  setHeat(st: DeployedStove, level: HeatLevel): CookActionResult {
    if (!st.session) return { ok: false, message: '먼저 요리를 고르세요' };
    if (level > 0 && !this.fuelOk(st)) return { ok: false, message: '연료가 없습니다 — 캐니스터를 끼우세요' };
    this.syncOne(st, Date.now());
    coreSetHeat(st.session, level);
    GameState.markDirty();
    return { ok: true, message: '' };
  }

  flip(st: DeployedStove): CookActionResult {
    if (!st.session) return { ok: false, message: '' };
    this.syncOne(st, Date.now());
    coreFlip(st.session);
    return { ok: true, message: '' };
  }

  /** 내리기 — 필수 재료가 다 들어 있어야 요리명을 쓸 수 있다 (탄 것은 언제나 내릴 수 있다) */
  takeOffBlockReason(st: DeployedStove): string | null {
    const s = st.session; const r = s ? getFireRecipe(s.recipeId) : undefined; const cw = st.cookwareId ? getCookware(st.cookwareId) : undefined;
    if (!s || !r || !cw) return '요리가 없습니다';
    if (s.contents.length === 0) return '아직 아무것도 넣지 않았습니다';
    if (s.status === 'burnt') return null;
    const cc = checkComposition(s, r, cw);
    if (cc.missing.length > 0) return `${r.nameKo}에는 ${cc.missing.join(' · ')}이(가) 꼭 들어갑니다`;
    if (s.status === 'cooking' || s.status === 'idle') {
      const mains = s.contents.filter((c) => { const h = r.required.find((q) => (Array.isArray(q.ing) ? q.ing.includes(c.ing) : q.ing === c.ing) && (q.role === 'main' || q.role === 'grain')); return !!h; });
      if (mains.some((c) => c.doneness < 0.75)) return '주재료가 아직 덜 익었습니다';
    }
    return null;
  }

  /** 완성 — 요리 아이템 지급 + XP + 스토리 이벤트. 인벤 칸이 없으면 냄비에 그대로 둔다 */
  takeOff(st: DeployedStove): CookActionResult & { item?: InvItem } {
    const why = this.takeOffBlockReason(st);
    if (why) return { ok: false, message: why };
    const s = st.session!; const r = getFireRecipe(s.recipeId)!; const cw = getCookware(st.cookwareId!)!;
    this.syncOne(st, Date.now());
    const rank = GameState.skillRanks['life_cook'] ?? 0;
    // 235차 — 요리 스킬 2단계부터 가게 채소로도 반 개(4.5)까지 오른다(별 다섯은 직접 기른 채소만)
    const dish = finishCook(s, r, cw, {
      nowMs: Date.now(), skillRank: rank, stoveKind: this.isFixed(st) ? 'home' : 'field', halfStar: rank >= 2,
    });
    // 365차 — 반려동물 생선밥: 사람 요리가 아니다 — 뼈를 바른 한 그릇씩(주재료 약 80g에 한 그릇 · 1 ~ 8)
    if (r.id === 'pet_fishmeal' && !dish.burnt) {
      const mainG = s.contents.filter((c) => c.ing === 'fish_dressed' || c.ing === 'seodeori').reduce((a, c) => a + (c.weightG ?? 0), 0);
      const bowls = Math.max(1, Math.min(8, Math.round(mainG * (s.contents.some((c) => c.ing === 'seodeori') ? 0.5 : 1) / 80)));
      const id = `inv_petmeal_${InventoryStore.nextCatchSeq()}`;
      if (!InventoryStore.addItem({
        id, name: '반려동물 생선밥', icon: '', iconTexture: 'px:it_pet_fishmeal', category: 'food', subCategory: '반려동물',
        basePrice: 0, condition: 'fresh', conditionSinceMs: Date.now(), equippable: false, petFood: 'fishmeal', weightG: 80,
      }, bowls)) return { ok: false, message: '인벤토리 칸이 없습니다 — 한 칸 비우고 내리세요' };
      st.session = null; st.toxin = undefined; st.traded = undefined;
      GameState.applyVitalsAction('cook');
      GameState.markDirty();
      return { ok: true, message: `반려동물 생선밥 ${bowls}그릇`, item: InventoryStore.find(id) };
    }
    // 156차 — 변형 레시피는 주재료로 요리 개체(이름 · 효과 · 도감 항목)를 만든다. 255차 — 전복죽만 154차 경로(「전복죽 (별 N개)」)
    const seq = InventoryStore.nextCatchSeq();
    const inst = isVariantRecipe(r.id) ? createDishInstance(r, dish, this.primaryIngredientOf(s.contents, r), seq) : null;
    const tpl = this.dishTemplate(dish, r, seq, inst);
    // 229차 — 패류독소가 든 냄비의 요리는 독 표식을 그대로 단다(익혀도 안 사라진다)
    if (!InventoryStore.addItem({ ...tpl, ...(st.toxin ? { toxin: true } : {}), ...(st.traded ? { traded: true } : {}) }, 1)) return { ok: false, message: '인벤토리 칸이 없습니다 — 한 칸 비우고 내리세요' };
    const item = InventoryStore.find(tpl.id)!;
    const tradedDish = !!st.traded;
    st.session = null;
    st.toxin = undefined;
    st.traded = undefined;
    // XP — 총점 비례(탄 것은 0.3배). 반드시 addActivityXp 경유(progression.md §6 규칙 0 — 숙련도·스토리 이벤트 동반)
    const stars = dishStarsAt(dish, r, Date.now());
    const mult = dish.burnt ? 0.3 : Math.max(0.3, stars.total / TUNING.cook.xpTotalRef);
    GameState.addActivityXp('cook', mult, { traded: tradedDish });
    GameState.applyVitalsAction('cook');
    // 요리 도감 — 변형 레시피는 (레시피 × 주재료) 1건, 나머지는 레시피 1건(generic). 전부 kind 'dish'로 통일
    // (⚠ 아이템 kind로 기록하면 카탈로그 밖 id라 HUD 토스트가 내부 id를 그대로 노출한다 — §8-9)
    DiscoveryStore.record('dish', inst ? inst.discoveryId : dishDiscoveryId(r.id, null), 'cook');
    GameState.markDirty();
    return { ok: true, message: `${item.name} 완성`, item };
  }

  /** 버리기 — 내용물을 버리고 용기를 비운다 (탄 것 정리) */
  discard(st: DeployedStove): CookActionResult {
    if (!st.session) return { ok: false, message: '' };
    st.session = null;
    st.toxin = undefined;
    st.traded = undefined;
    GameState.markDirty();
    return { ok: true, message: '내용물을 버렸습니다' };
  }

  /**
   * 주재료 — 가장 무거운 main 역할 재료(어종이 남아 있는 것). 없으면 generic(어종 null).
   * 신선도는 그 재료의 투입 당시 값이다(§10 — 완성 시점 신선도의 근거).
   * 255차 — 어종(어획물 · 필렛 · 서더리 · 두족류 손질 산출)과 채집 생물(조개탕의 바지락 · 굴 · 홍합)을 모두 이름으로 찾는다.
   *  정본 id(밤 참돔 = 참돔) · 요리 이름(조피볼락 → 우럭)은 core `createDishInstance`가 고른다.
   */
  private primaryIngredientOf(contents: CookContent[], r: FireRecipeDef): PrimaryIngredientInfo {
    // 285차 — 나물 볶음은 넣은 나물 · 들깨가루로 이름이 정해진다(「토란대 들깨볶음」 · 「곰취나물 볶음」)
    if (r.id === 'stirfry_namul') {
      const v = namulVariantOf(contents);
      const veg = contents.filter((c) => c.ing !== 'perilla_powder' && c.ing !== 'perilla_oil' && c.ing !== 'sesame_oil' && c.ing !== 'sesame_salt');
      const fresh = veg.length ? veg.reduce((a, c) => a + c.freshness01, 0) / veg.length : 0.9;
      return { speciesId: v, nameKo: null, nameEn: null, weightG: contents.reduce((a, c) => a + (c.weightG ?? 0), 0), freshness01: fresh };
    }
    const mainIngs = new Set<string>();
    for (const q of r.required) if (q.role === 'main') { if (Array.isArray(q.ing)) q.ing.forEach((i) => mainIngs.add(i)); else mainIngs.add(q.ing); }
    const mains = contents.filter((c) => mainIngs.has(c.ing));
    let best = mains[0];
    for (const c of mains) if ((c.weightG ?? 0) > (best?.weightG ?? 0) || (!best?.speciesId && c.speciesId)) best = c;
    const sp = cookSpeciesNames(best?.speciesId);
    const weightG = mains.reduce((a, c) => a + (c.weightG ?? 0), 0) || (best?.weightG ?? 0);
    return {
      speciesId: sp?.id ?? null, nameKo: sp?.nameKo ?? null, nameEn: sp?.nameEn ?? null,
      weightG, freshness01: best?.freshness01 ?? 0.9,
    };
  }

  /**
   * 요리 아이템 템플릿 — 이름·아이콘·회복치(별점 반영)·판매 기준가. `inst`가 있으면(변형 레시피) 이름·회복치·효과를 개체에서 읽는다.
   * 효과 중 실제로 몸에 듣는 것은 포만감 계열(`satiety` — 매운탕 「포만감」 · 「든든한 국물」 · 생선조림 「든든함」 = 드레인 버프)뿐이다.
   * 나머지 종류(맑은 속 · 고소한 한 끼 · 활력 · 개운함 · 원기회복)는 상세보기에 수치로만 실린다(확장 스펙 §0.5 — Stage 9에 버프 축).
   */
  private dishTemplate(dish: DishData, r: FireRecipeDef, seq: number, inst: DishInstance | null): InvItemTemplate {
    const now = Date.now();
    const stars = dishStarsAt(dish, r, now);
    const mult = dishVitalsMult(dish, stars);
    const v = r.vitals;
    const base: InvItemTemplate = {
      id: `inv_dish_${r.id}_${seq}`,
      name: dishItemName(r, dish, stars),
      icon: '', iconTexture: r.photoKey ?? `px:it_dish_${r.family}`,
      category: 'food', subCategory: '요리', basePrice: dishValueKrw(dish, r, stars),
      condition: 'fresh', conditionSinceMs: now, equippable: false,
      dish,
      hungerRestore: Math.round(v.hungerRestore * mult), hydrationRestore: Math.round(v.hydrationRestore * mult),
      hpRestore: Math.round(v.hpRestore * mult), fatigueRestore: Math.round(v.fatigueRestore * mult),
      ...(v.drainBuffMult && v.drainBuffMin && !dish.burnt && stars.stars >= 3 ? { drainBuffMult: v.drainBuffMult, drainBuffMin: v.drainBuffMin } : {}),
    };
    if (!inst) return base;
    // 156차 — 개체 결과가 이름·회복치·판매가를 대체한다
    const fromInst = {
      name: inst.result.nameKo,
      basePrice: inst.result.sellPrice,
      dishInstance: inst,
      hungerRestore: inst.result.hungerRestore, hydrationRestore: inst.result.hydrationRestore,
    };
    if (recipeEffectOf(r.id)?.kind === 'satiety') {
      // 포만감 계열 — 개체 효과(주재료로 보정된 크기 · 지속)가 드레인 버프를 대신한다(156차 매운탕 · 255차 조림)
      const sat = inst.result.effects.find((e) => e.kind === 'satiety');
      const { drainBuffMult: _m, drainBuffMin: _n, ...rest } = base;
      return { ...rest, ...fromInst, ...(sat ? { drainBuffMult: Math.max(0.5, 1 - sat.magnitude), drainBuffMin: sat.durationMin } : {}) };
    }
    // 255차 — 그 밖의 효과는 아직 표시만이므로, 154차 보양 드레인 버프(지리 · 조개탕 · 장어구이 — 별 3개 이상)는 그대로 둔다.
    //  (변형이 되면서 이 버프가 사라지면 같은 요리가 전보다 덜 듣게 된다)
    return { ...base, ...fromInst };
  }

  // ═══════════════════════════════════════════════
  // 시뮬 동기 (wall-clock)
  // ═══════════════════════════════════════════════

  /** 모든 화구를 지금까지 진행 — 씬 update가 1초마다 부른다. 세션이 없는 화구는 시각만 민다 */
  syncAll(nowMs = Date.now()): void {
    for (const st of GameState.deployedStoves) this.syncOne(st, nowMs);
  }

  syncOne(st: DeployedStove, nowMs: number): void {
    const gapMs = nowMs - st.lastTickMs;
    if (gapMs <= 0) return;
    st.lastTickMs = nowMs;
    const s = st.session;
    if (!s || s.contents.length === 0 && s.heat === 0) return;
    const r = getFireRecipe(s.recipeId); const cw = st.cookwareId ? getCookware(st.cookwareId) : undefined; const src = getHeatSource(st.heatSourceId);
    if (!r || !cw || !src) return;
    let simSec = (gapMs / 1000) * TUNING.cook.timeScale;
    // 오래 비운 뒤(1시간 초과 실경과)는 시뮬 상한 — 어차피 탔거나 식었다
    simSec = Math.min(simSec, 6 * 3600);
    const env: CookEnv = { windMps: this.isFixed(st) ? 0 : this.windProvider(st.mapId), ambientC: 20, fuelOk: this.fuelOk(st) };
    let changed = false;
    while (simSec > 0) {
      const dt = Math.min(5, simSec);
      simSec -= dt;
      const res = stepCook(s, r, cw, src, dt, env);
      if (res.fuelUsedMin > 0 && st.fuelRemainMin >= 0) {
        st.fuelRemainMin = Math.max(0, st.fuelRemainMin - res.fuelUsedMin);
        if (st.fuelRemainMin <= 0) { env.fuelOk = false; if (s.heat > 0) { s.events.push('연료가 떨어졌다'); if (s.events.length > 12) s.events.shift(); } }
      }
      changed = true;
    }
    if (changed) GameState.markDirty();
  }

  // ═══════════════════════════════════════════════
  // 조회 헬퍼 (UI)
  // ═══════════════════════════════════════════════

  recipeOf(st: DeployedStove): FireRecipeDef | undefined { return st.session ? getFireRecipe(st.session.recipeId) : undefined; }
  cookwareOf(st: DeployedStove): CookwareDef | undefined { return st.cookwareId ? getCookware(st.cookwareId) : undefined; }

  /** 요리 아이템의 현재 별점 (신선도 반영) */
  starsOfItem(item: Pick<InvItem, 'dish' | 'condition'>, nowMs = Date.now()) {
    if (!item.dish) return null;
    const r = getFireRecipe(item.dish.recipeId);
    if (!r) return null;
    return dishStarsAt(item.dish, r, nowMs, COND_MULT[item.condition ?? 'fresh'] ?? 1);
  }

  /** 탑다운 배지 문구 — 상태 한 줄 */
  statusLabel(st: DeployedStove): { text: string; color: string } {
    const s = st.session;
    if (!st.cookwareId) return { text: '용기 없음', color: '#8a97a8' };
    if (!s) return { text: this.cookwareOf(st)?.nameKo ?? '', color: '#c8d8e8' };
    const r = getFireRecipe(s.recipeId);
    const name = r?.nameKo ?? '';
    if (s.status === 'burnt') return { text: `${name} — 탔다!`, color: cvCss('#ff5a4a') };
    if (s.status === 'done') {
      const idleMin = s.doneAtSec !== null ? (s.elapsedSec - s.doneAtSec) / 60 / TUNING.cook.timeScale : 0;
      const stale = idleMin > TUNING.cook.idleWarnMin;
      // 251차 — 색 구분 보정 · 「모양으로도 표시」면 오래 둔 것을 글로도 말한다(같은 글자에 색만 다르던 것)
      const tail = `${stale && shapeCuesOn() ? ' · 오래 둠' : ''}${s.heat > 0 ? ' · 불 켜짐' : ''}`;
      return { text: `${name} 완성${tail}`, color: cvCss(stale ? '#ff9a4a' : '#8affb0') };
    }
    if (s.contents.length === 0) return { text: `${name} — 재료 대기`, color: '#c8d8e8' };
    if (s.heat === 0) return { text: `${name} — 불 꺼짐`, color: '#ffe0a8' };
    // 284차 — 주재료는 레시피가 정한다(나물 볶음의 나물은 재료 종류로는 채소다)
    const mains = s.contents.filter((c) => { const role = (r ? reqFor(r, c.ing)?.req.role : undefined) ?? getCookIngredient(c.ing)?.kind; return role === 'main' || role === 'grain'; });
    const prog = mains.length ? Math.min(1, mains.reduce((a, c) => a + Math.min(1, c.doneness), 0) / mains.length) : 0;
    return { text: `${name} ${s.boiling ? '끓는 중' : '데우는 중'} ${Math.round(prog * 100)}%`, color: '#ffe0a8' };
  }
}

export const CookingStore = new CookingStoreClass();

if (import.meta.env.DEV) {
  // 실렌더 검증 하네스용 — `import('/src/…')`는 게임 인스턴스와 별개 모듈이라(59차 `__INV` 규칙) 실싱글턴을 노출한다
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (globalThis as any).__COOK = CookingStore;
}
