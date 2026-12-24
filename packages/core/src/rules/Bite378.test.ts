/**
 * @file Bite378.test.ts
 * @description 378차 — 입질 감사 셋 지킴 시험: F30 통발 거르기 · F24 돌문어 한 몸 · F08 바닥 셋(바위 · 모래 · 진흙).
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { getCreatureById, forageItemSpeciesId, forageCreatureOf, FORAGE_SPECIES_ALIAS } from '../db-schema/ShoreCreatureDatabase.js';
import { harvestTrap, rollTrapIndividuals, creatureSeaWeight, type TrapDeploymentContext } from '../simulation/TrapSystem.js';
import type { DeployedTrap } from '../types/Activities.js';
import type { TideInfo } from '../types/Environment.js';
import { ORACLE_FISH_DB, speciesBiteShare, softBottomFit, type SpawnContext } from '../simulation/FishSpawningOracle.js';
import { AREA_MUD_SHARE, mudShareOf, softBottomKindAt } from './BottomSubstrate.js';
import { getCephalopodProfile } from '../db-schema/CephalopodProfiles.js';
import { REGION_AREA_NODES } from '../types/WorldMap.js';

const tide = {
  tidePhase: 7, tidePhaseLabel: '7물', currentStrength: 0.5, highTideTimes: [], lowTideTimes: [],
  currentWaterLevelCm: 100, highTideHeightCm: 200, lowTideHeightCm: 20,
} as unknown as TideInfo;
const trapOf = (specId: string): DeployedTrap => ({
  instanceId: 't1', trapSpecId: specId, spotId: 's', tileX: 0, tileY: 0,
  deployedAt: new Date(Date.now() - 8 * 3600_000), nextCheckAt: new Date(), baitItemId: 'b', baitRemainingRatio: 1,
  catchInside: [], isLostOrDamaged: false,
} as unknown as DeployedTrap);
const tctx = (regionId: string, month: number, spotType: TrapDeploymentContext['spotType'] = 'breakwater'): TrapDeploymentContext =>
  ({ spotType, depthM: 10, tide, month, day: 15, regionId, currentStrength: 0.5 });
/** 통발을 n번 걷어 종별 무게(g) 합 */
const haul = (specId: string, c: TrapDeploymentContext, n = 400): Record<string, number> => {
  const out: Record<string, number> = {};
  for (let i = 0; i < n; i++) for (const it of harvestTrap(trapOf(specId), c).items) out[it.creatureId] = (out[it.creatureId] ?? 0) + it.countOrWeightG;
  return out;
};

afterEach(() => { vi.restoreAllMocks(); });

describe('378 F30 — 통발도 해루질 · 낚시와 같이 거른다', () => {
  it('동해 배율 — 꽃게 0.15 · 오분자기 0 · 남해 · 서해는 1', () => {
    const crab = getCreatureById('portunus_trituberculatus')!;
    expect(creatureSeaWeight(crab, 'gangwon_sokcho')).toBeCloseTo(0.15);
    expect(creatureSeaWeight(crab, 'chungnam_taean')).toBe(1);
    expect(creatureSeaWeight(getCreatureById('haliotis_diversicolor')!, 'ulsan')).toBe(0);
    expect(creatureSeaWeight(crab, undefined)).toBe(1);
  });
  it('속초 게 통발의 꽃게는 태안보다 훨씬 적다', () => {
    // 408 — 한 마리씩 굴린다(꽃게 한 마리가 무거워 무게 몫은 흐려진다) → 마리 수 몫으로 잰다
    const count = (c: TrapDeploymentContext): Record<string, number> => {
      const out: Record<string, number> = {};
      for (let i = 0; i < 400; i++) for (const it of rollTrapIndividuals(trapOf('trap_crab_basic'), c, 8)) out[it.creatureId] = (out[it.creatureId] ?? 0) + 1;
      return out;
    };
    const sok = count(tctx('gangwon_sokcho', 9));
    const tae = count(tctx('chungnam_taean', 9));
    const share = (h: Record<string, number>): number => (h['portunus_trituberculatus'] ?? 0) / Math.max(1, Object.values(h).reduce((a, b) => a + b, 0));
    expect(share(tae)).toBeGreaterThan(0.15);   // 409 — 붕장어 · 볼락 · 노래미 혼획이 섞여 꽃게 몫이 0.2 밑으로 내려왔다(비율 비교는 그대로)
    expect(share(sok)).toBeLessThan(share(tae) * 0.6);
  });
  it('생태상 없는 달(갯강구 1 · 2월)에는 통발에도 안 든다', () => {
    const jan = haul('trap_crab_basic', tctx('busan', 1, 'rocky_shore'), 300);
    expect(jan['ligia_exotica'] ?? 0).toBe(0);
  });
  it('통발 물고기도 존재 가중을 탄다 — 속초 붕장어가 부산보다 덜 든다(드물게는 든다)', () => {
    const sok = haul('trap_eel_basic', tctx('gangwon_sokcho', 1), 500);
    const bus = haul('trap_eel_basic', tctx('busan', 7), 500);
    expect((bus['conger_eel'] ?? 0)).toBeGreaterThan(0);
    expect((sok['conger_eel'] ?? 0)).toBeLessThan(bus['conger_eel']!);
  });
});

describe('378 F24 — 해루질 돌문어는 낚은 돌문어와 한 몸', () => {
  it('가방 · 쿨러에는 어종 id로 든다', () => {
    expect(FORAGE_SPECIES_ALIAS['octopus_vulgaris']).toBe('octopus');
    expect(forageItemSpeciesId('octopus_vulgaris')).toBe('octopus');
    expect(forageItemSpeciesId('portunus_trituberculatus')).toBe('portunus_trituberculatus');
  });
  it('어종 id로도 갯것 규정(생물)을 찾는다 · 손질 프로필은 어종 id에 있다', () => {
    expect(forageCreatureOf('octopus')?.id).toBe('octopus_vulgaris');
    expect(getCreatureById('octopus')).toBeUndefined();   // 낚은 돌문어를 갯것으로 오인하지 않는다
    expect(getCephalopodProfile('octopus')).toBeTruthy();
    expect(ORACLE_FISH_DB.some((s) => s.speciesId === 'octopus')).toBe(true);
  });
});

describe('378 F08 — 바닥 셋(바위 · 모래 · 진흙)', () => {
  it('구역 표는 출조 구역 전부를 덮는다', () => {
    const ids = Object.values(REGION_AREA_NODES).flat().map((n) => n.id);
    for (const id of ids) expect(AREA_MUD_SHARE[id], id).toBeTypeOf('number');
  });
  it('서해 펄 · 제주 화산암 · 바다 기본값', () => {
    expect(mudShareOf('incheon_area_yeonan', 'incheon')).toBeGreaterThan(0.8);
    expect(mudShareOf('jeju_area_dodu', 'jeju')).toBeLessThan(0.1);
    expect(mudShareOf(null, 'chungnam_taean')).toBeGreaterThan(0.6);
    expect(mudShareOf(null, 'gangwon_sokcho')).toBeLessThan(0.2);
  });
  it('같은 자리면 늘 같은 바닥 · 비율은 표를 따른다', () => {
    expect(softBottomKindAt('taean_area_anheung', 'chungnam_taean', 21)).toBe(softBottomKindAt('taean_area_anheung', 'chungnam_taean', 22));
    const frac = (area: string, region: string): number => {
      let m = 0; for (let d = 0; d < 4000; d += 4) if (softBottomKindAt(area, region, d) === 'mud') m++;
      return m / 1000;
    };
    expect(frac('incheon_area_yeonan', 'incheon')).toBeGreaterThan(0.75);
    expect(frac('sokcho_area_sokchohang', 'gangwon_sokcho')).toBeLessThan(0.25);
  });
  it('지형 적합 — 맨 앞 바닥 1 · 둘째 0.85 · 다른 무른 바닥만 0.5 · 바위 종 0.25', () => {
    expect(softBottomFit(['mud', 'sand'], 'mud')).toBe(1);
    expect(softBottomFit(['mud', 'sand'], 'sand')).toBeCloseTo(0.85);
    expect(softBottomFit(['mud'], 'sand')).toBeCloseTo(0.5);
    expect(softBottomFit(['reef'], 'mud')).toBe(0.25);
    expect(softBottomFit(['open', 'reef'], 'mud')).toBe(1);
  });
  it('펄 바닥에서 문절망둑 몫이 모래 바닥보다 크다 · 바닥을 안 넘기면 옛 판정 그대로', () => {
    const base: SpawnContext = { depthZ: 3, zMax: 3, region: 'incheon', tidePhase: 8, month: 10, day: 15, baitKey: 'worm_blue', inReef: false, isNight: false };
    const mud = speciesBiteShare({ ...base, softBottom: 'mud' }, 'yellowfin_goby');
    const sand = speciesBiteShare({ ...base, softBottom: 'sand' }, 'yellowfin_goby');
    expect(mud).toBeGreaterThan(sand);
    const legacy = speciesBiteShare(base, 'yellowfin_goby');
    expect(legacy).toBeGreaterThan(0);
  });
});
