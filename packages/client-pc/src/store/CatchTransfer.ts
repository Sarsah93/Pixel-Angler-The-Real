/**
 * @file CatchTransfer.ts
 * @description 410 — 잡은 것 한 마리가 가방 · 어창 · 살림통 · 살림망 사이를 옮겨 갈 때의 꼴 바꾸기(한 곳).
 */

import { FORAGE_SPECIES_ALIAS, getCreatureById, getFishById, liveKindOf, vigorOnCatch } from '@tra/core';
import { CoolerStore, type CoolerFishInput } from './CoolerStore.js';
import { InventoryStore, type InvCondition, type InvItem, type InvItemTemplate } from './InventoryStore.js';
import { LIVE_PUT_WHY, LiveWellStore, type LivePutResult, type LiveWell } from './LiveWellStore.js';

const CREATURE_OF: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(FORAGE_SPECIES_ALIAS).map(([creature, fish]) => [fish, creature]));
/** 어종 id로 든 갯것(돌문어)을 갯것 id로 되돌린다 — 3D 설계도 · 통발 창이 갯것 id로 찾는다 */
export const creatureIdOf = (speciesId: string): string => CREATURE_OF[speciesId] ?? speciesId;
/** 어종 표의 고기인가(갯것이 아니라) */
export const isFishId = (speciesId: string): boolean => !CREATURE_OF[speciesId] && !!getFishById(speciesId);

/** 어창 · 살림통의 한 마리 → 가방 아이템 */
export function catchToItem(f: CoolerFishInput, condition: InvCondition): InvItemTemplate {
  // 해루질·통발 생물(ShoreCreatureDatabase id)은 '채집물' — 조례상 판매 금지 플래그 (121차) · 378 — 어종 id로 든 갯것(돌문어)도 채집물
  const shore = getCreatureById(creatureIdOf(f.speciesId)), creature = f.forage || !!getCreatureById(f.speciesId);
  return {
    id: `inv_${creature ? 'forage' : 'catch'}_${f.speciesId}_${InventoryStore.nextCatchSeq()}`,
    name: `${f.nameKo} (${f.lengthCm}cm)`,
    icon: '', iconTexture: f.iconTexture,
    category: 'food', subCategory: creature ? '채집물' : '어획물', ...(creature ? { forageCatch: true } : {}),
    basePrice: creature && shore ? Math.max(500, Math.round((f.weightG / 1000) * shore.marketValuePerKg)) : Math.max(2000, Math.round(f.weightG * 12)),
    condition, equippable: false,
    originRegion: f.originRegion, speciesId: f.speciesId, lengthCm: f.lengthCm, weightG: f.weightG, sex: f.sex, catchMethod: f.catchMethod, gaffMark: f.gaffMark, pers: f.pers, hookPos: f.hookPos,
    ...(f.scuff != null ? { scuff: f.scuff } : {}), ...(f.toxin ? { toxin: true } : {}),   // 229차 — 패류독소 표식 승계
  };
}

/** 가방의 산 어획 → 살림통 꼴(살아 있는 것이 아니면 null) */
export function liveItemToCatch(it: InvItem): CoolerFishInput | null {
  if (!it.speciesId || it.condition !== 'live' || (it.subCategory !== '어획물' && it.subCategory !== '채집물')) return null;
  return {
    speciesId: it.speciesId, nameKo: it.name.replace(/\s*\(\d+(?:\.\d+)?cm\)$/, ''), lengthCm: it.lengthCm ?? 0, weightG: it.weightG ?? 0, sex: it.sex ?? 'F', iconTexture: it.iconTexture,
    catchMethod: it.catchMethod, originRegion: it.originRegion, gaffMark: it.gaffMark, pers: it.pers, hookPos: it.hookPos,
    ...(it.scuff != null ? { scuff: it.scuff } : {}), ...(it.toxin ? { toxin: true } : {}), ...(it.forageCatch ? { forage: true } : {}),
  };
}

/** 지금 산 채로 넣을 수 있는 통 — 물 채운 바칸 · 손 닿는 살림망 · 손 닿는 데 매단 통발. toward = 「…으로」 */
export function liveTargets(): { label: string; short: string; toward: string; well: LiveWell }[] {
  const trap = LiveWellStore.nearTrap ? LiveWellStore.traps.get(LiveWellStore.nearTrap) : undefined;
  return [
    ...(InventoryStore.hasBakkan() && LiveWellStore.bakkanFilled ? [{ label: '살림통에 넣기', short: '살림통', toward: '살림통으로', well: LiveWellStore.bakkan }] : []),
    ...(LiveWellStore.net && LiveWellStore.netNear ? [{ label: '살림망에 넣기', short: '살림망', toward: '살림망으로', well: LiveWellStore.net }] : []),
    ...(trap ? [{ label: '통발에 넣기', short: '통발', toward: '통발로', well: trap }] : []),
  ];
}

/** 산 것 한 마리를 통에 넣는다 — 물 밖에 있던 분만큼 지쳐 있다. 못 넣으면 까닭(짧은 말) */
export function putLive(well: LiveWell, f: CoolerFishInput, airMin = 0): { ok: boolean; why?: string } {
  const r: LivePutResult = LiveWellStore.put(well, f, vigorOnCatch({ swallowed: f.hookPos === 'throat', gaffed: !!f.gaffMark, airMin }));
  return r === 'ok' ? { ok: true } : { ok: false, why: LIVE_PUT_WHY[r] };
}
/** 가방의 한 마리를 통으로 */
export function bagToWell(it: InvItem, well: LiveWell): { ok: boolean; why?: string } {
  const f = liveItemToCatch(it);
  if (!f) return { ok: false, why: LIVE_PUT_WHY.weak };
  const r = putLive(well, f, Math.max(0, Date.now() - (it.conditionSinceMs ?? Date.now())) / 60_000);
  if (r.ok) InventoryStore.removeQty(it.id, 1);
  return r;
}
/** 어창의 한 마리를 통으로 */
export function coolerToWell(idx: number, well: LiveWell): { ok: boolean; why?: string } {
  const f = CoolerStore.get(idx);
  if (!f || f.condition !== 'live') return { ok: false, why: LIVE_PUT_WHY.weak };
  const { condition: _c, stateElapsedMs, ...fish } = f, r = putLive(well, fish, stateElapsedMs / 60_000);
  if (r.ok) CoolerStore.removeAt(idx);
  return r;
}

/** 잡은 자리에서 저절로 담기 — 산 것은 물 채운 살림통(고둥 · 조개는 쿨러부터) → 쿨러 → 가방. 어디에 들었나 */
export function stowCatch(f: CoolerFishInput, o: { condition?: InvCondition; airMin?: number } = {}): 'well' | 'cooler' | 'bag' | 'none' {
  const condition = o.condition ?? 'live', kind = liveKindOf(f.speciesId);
  if (condition === 'live' && kind !== 'snail' && kind !== 'other' && InventoryStore.hasBakkan() && LiveWellStore.bakkanFilled && putLive(LiveWellStore.bakkan, f, o.airMin).ok) return 'well';
  if (InventoryStore.hasCooler() && CoolerStore.add(f, condition) >= 0) return 'cooler';
  return InventoryStore.addItem(catchToItem(f, condition), 1) ? 'bag' : 'none';
}
