/**
 * @file CatchTransfer.ts
 * @description 410 — 잡은 것 한 마리가 가방 · 어창 · 살림통 · 살림망 사이를 옮겨 갈 때의 꼴 바꾸기(한 곳).
 */

import { catchFishOf, catchTagsOf, FORAGE_SPECIES_ALIAS, getCreatureById, getFishById, liveKindOf, vigorOnCatch, type CatchFish } from '@tra/core';
import { CoolerStore, type CoolerFishInput } from './CoolerStore.js';
import { InventoryStore, type InvCondition, type InvItem, type InvItemTemplate } from './InventoryStore.js';
import { LIVE_PUT_WHY, LiveWellStore, type LivePutResult, type LiveWell } from './LiveWellStore.js';

const CREATURE_OF: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(FORAGE_SPECIES_ALIAS).map(([creature, fish]) => [fish, creature]));
/** 어종 id로 든 갯것(돌문어)을 갯것 id로 되돌린다 — 3D 설계도 · 통발 창이 갯것 id로 찾는다 */
export const creatureIdOf = (speciesId: string): string => CREATURE_OF[speciesId] ?? speciesId;
/** 어종 표의 고기인가(갯것이 아니라) */
export const isFishId = (speciesId: string): boolean => !CREATURE_OF[speciesId] && !!getFishById(speciesId);

/** 어창 · 살림통 · 수조의 한 마리 → 가방 아이템. viewId = 가방에 넣지 않고 보여 주기만 할 때의 id */
export function catchToItem(f: CoolerFishInput, condition: InvCondition, viewId?: string): InvItemTemplate {
  // 해루질·통발 생물(ShoreCreatureDatabase id)은 '채집물' — 조례상 판매 금지 플래그 (121차) · 378 — 어종 id로 든 갯것(돌문어)도 채집물
  const shore = getCreatureById(creatureIdOf(f.speciesId)), creature = f.forage || !!getCreatureById(f.speciesId);
  return {
    id: viewId ?? `inv_${creature ? 'forage' : 'catch'}_${f.speciesId}_${InventoryStore.nextCatchSeq()}`,
    name: `${f.nameKo} (${f.lengthCm}cm)`,
    icon: '', iconTexture: f.iconTexture,
    category: 'food', subCategory: creature ? '채집물' : '어획물', ...(creature ? { forageCatch: true } : {}),
    basePrice: creature && shore ? Math.max(500, Math.round((f.weightG / 1000) * shore.marketValuePerKg)) : Math.max(2000, Math.round(f.weightG * 12)),
    condition, equippable: false,
    speciesId: f.speciesId, lengthCm: f.lengthCm, weightG: f.weightG, sex: f.sex, ...catchTagsOf(f),
  };
}

/** 가방의 산 어획 → 살림통 꼴(살아 있는 것이 아니면 null) */
export function liveItemToCatch(it: InvItem): CoolerFishInput | null {
  if (!it.speciesId || it.condition !== 'live' || (it.subCategory !== '어획물' && it.subCategory !== '채집물')) return null;
  return {
    speciesId: it.speciesId, nameKo: it.name.replace(/\s*\(\d+(?:\.\d+)?cm\)$/, ''), lengthCm: it.lengthCm ?? 0, weightG: it.weightG ?? 0, sex: it.sex ?? 'F', iconTexture: it.iconTexture,
    ...(it.forageCatch ? { forage: true } : {}), ...catchTagsOf(it),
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
/** 가방에 든 산 것의 기력 — 물 밖에 있던 만큼 지쳐 있다 */
const vigorOutOfWater = (f: CatchFish, outMs: number): number => vigorOnCatch({ swallowed: f.hookPos === 'throat', gaffed: !!f.gaffMark, airMin: Math.max(0, outMs) / 60_000 });

/** 수조로 옮길 수 있는 산 것 한 마리 — 어디에 들었고 얼마나 기운이 남았나 */
export interface LiveCatch {
  from: 'bag' | 'cooler' | 'well';
  /** 가방 아이템 id · 쿨러 칸 번호 · 살림통 uid */
  ref: string | number;
  fish: CatchFish;
  vigor: number;
}
/** 가진 산 것 모두 — 가방 + 쿨러 + 물 채운 살림통 */
export function liveCatches(now = Date.now()): LiveCatch[] {
  const out: LiveCatch[] = [];
  for (const it of InventoryStore.items) {
    const fish = it.equipped ? null : liveItemToCatch(it);
    if (fish) out.push({ from: 'bag', ref: it.id, fish, vigor: vigorOutOfWater(fish, now - (it.conditionSinceMs ?? now)) });
  }
  CoolerStore.sync();
  CoolerStore.slots.forEach((f, idx) => {   // 칸 번호 그대로 — `all()`은 빈 칸을 걷어 번호가 밀려 다른 고기를 빼 갔다(410)
    if (f?.condition === 'live') { const fish = catchFishOf(f); out.push({ from: 'cooler', ref: idx, fish, vigor: vigorOutOfWater(fish, f.stateElapsedMs) }); }
  });
  if (InventoryStore.hasBakkan() && LiveWellStore.bakkanFilled) for (const { uid, body, fish } of LiveWellStore.livingIn(LiveWellStore.bakkan)) out.push({ from: 'well', ref: uid, fish, vigor: body.vigor });
  return out;
}
/** 들었던 데서 꺼낸다 — 살림통에서 벗겨진 비늘까지 담아 돌려준다 */
export function takeLiveCatch(c: LiveCatch): CatchFish | null {
  if (c.from === 'bag') return InventoryStore.removeQty(String(c.ref), 1) ? c.fish : null;
  if (c.from === 'cooler') return CoolerStore.removeAt(Number(c.ref)) ? c.fish : null;
  return LiveWellStore.take(LiveWellStore.bakkan, String(c.ref))?.fish ?? null;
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
  const r = putLive(well, catchFishOf(f), f.stateElapsedMs / 60_000);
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
