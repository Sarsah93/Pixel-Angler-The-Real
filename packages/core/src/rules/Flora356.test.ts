/**
 * @file Flora356.test.ts
 * @description 356차 — 들꽃: 표 8종 · 철(해 넘김 · 봉오리) · 실측 기온으로 앞뒤 · 포기 모습(꺾기 · 비바람) · 군락 자리(해마다 같음 · 지역 · 자리 종류)
 */
import { describe, it, expect } from 'vitest';
import { WILD_FLOWER_DATABASE, wildFlowerOf } from '../db-schema/WildFlowerDatabase.js';
import { WORLD_NODE_DATABASE } from '../types/WorldMap.js';
import {
  bloomPhase, bloomShiftDays, updateWarmthAnomaly, normalTempC, plantLook, placeFlowerClusters, flowersFor, doyOf, isFloraStorm,
  type FloraCandidate,
} from '../simulation/FloraEngine.js';

/** KST 그 날 정오(ms) */
const kst = (y: number, m: number, d: number, h = 12): number => Date.UTC(y, m - 1, d, h - 9);

describe('356 — 들꽃', () => {
  it('표 — 8종 · 지역 id · 철 · 동백만 줍기', () => {
    expect(WILD_FLOWER_DATABASE.length).toBe(8);
    const ids = new Set([...WORLD_NODE_DATABASE.map((n) => n.id), 'hometown']);
    for (const f of WILD_FLOWER_DATABASE) {
      expect(f.id.startsWith('flower_'), f.id).toBe(true);
      for (const r of f.regions) expect(ids.has(r), `${f.id} ${r}`).toBe(true);
      expect(f.plants[0]).toBeLessThanOrEqual(f.plants[1]);
      expect(f.pickMode).toBe(f.id === 'flower_dongbaek' ? 'fallen' : 'pick');
    }
    expect(wildFlowerOf('flower_suguk')?.regions).toEqual(['jeju']);
    expect(wildFlowerOf('flower_yuchae')?.regions).toEqual(['jeju']);
  });

  it('철 — 해국 10월 핌 · 7월 아님 · 철 앞 일주일 봉오리 · 동백은 해를 넘긴다', () => {
    const haeguk = wildFlowerOf('flower_haeguk')!;
    expect(bloomPhase(haeguk, kst(2026, 10, 15), 0).state).toBe('bloom');
    expect(bloomPhase(haeguk, kst(2026, 7, 15), 0).state).toBe('off');
    expect(bloomPhase(haeguk, kst(2026, 9, 10), 0).state).toBe('bud');
    const db = wildFlowerOf('flower_dongbaek')!;
    expect(bloomPhase(db, kst(2026, 12, 20), 0).state).toBe('bloom');
    expect(bloomPhase(db, kst(2027, 2, 10), 0).state).toBe('bloom');
    expect(bloomPhase(db, kst(2026, 6, 10), 0).state).toBe('off');
    expect(doyOf(101)).toBe(0);
    expect(doyOf(1231)).toBe(364);
  });

  it('실측 기온 — 따뜻하면 일찍 · 추우면 늦게 · ±10일에서 멈춤 · 천천히 따라감', () => {
    expect(bloomShiftDays(0)).toBe(0);
    expect(bloomShiftDays(2)).toBe(-6);
    expect(bloomShiftDays(-2)).toBe(6);
    expect(bloomShiftDays(9)).toBe(-10);
    const ms = kst(2026, 4, 15, 15);
    const normal = normalTempC('east', ms);
    let a = 0;
    a = updateWarmthAnomaly(a, normal + 3, 'east', ms);
    expect(a).toBeGreaterThan(0);
    expect(a).toBeLessThan(1);   // 한 점으로 확 뛰지 않는다
    for (let i = 0; i < 200; i++) a = updateWarmthAnomaly(a, normal + 3, 'east', ms);
    expect(a).toBeCloseTo(3, 1);
    // 일찍 피는 해 — 해국 9월 6일은 평년엔 봉오리 전(off)이지만 10일 당기면 핀다
    const haeguk = wildFlowerOf('flower_haeguk')!;
    expect(bloomPhase(haeguk, kst(2026, 9, 6), 0).state).toBe('off');
    expect(bloomPhase(haeguk, kst(2026, 9, 6), -10).state).toBe('bloom');
  });

  it('포기 모습 — 철 한가운데는 다 핌 · 꺾고 하루 꺾인 모습 · 이틀까지 봉오리 · 비바람 뒤 일부 잎만', () => {
    const haeguk = wildFlowerOf('flower_haeguk')!;
    const mid = kst(2026, 10, 18);
    const keys = Array.from({ length: 60 }, (_, i) => `t|0|${i}`);
    const looks = keys.map((k) => plantLook({ sp: haeguk, nowMs: mid, shiftDays: 0, plantKey: k }));
    expect(looks.filter((l) => l === 'bloom').length).toBeGreaterThan(54);
    expect(plantLook({ sp: haeguk, nowMs: mid, shiftDays: 0, plantKey: 'x', pickedAtMs: mid - 3_600_000 })).toBe('picked');
    expect(plantLook({ sp: haeguk, nowMs: mid, shiftDays: 0, plantKey: 'x', pickedAtMs: mid - 30 * 3_600_000 })).toBe('bud');
    const after = plantLook({ sp: haeguk, nowMs: mid, shiftDays: 0, plantKey: 'x', pickedAtMs: mid - 50 * 3_600_000 });
    expect(after === 'bloom' || after === 'leaf' || after === 'bud').toBe(true);
    const stormy = keys.map((k) => plantLook({ sp: haeguk, nowMs: mid, shiftDays: 0, plantKey: k, stormy: true }));
    const nb = stormy.filter((l) => l === 'bloom').length;
    expect(nb).toBeLessThan(50);
    expect(nb).toBeGreaterThan(15);
    expect(plantLook({ sp: haeguk, nowMs: kst(2026, 7, 1), shiftDays: 0, plantKey: 'x' })).toBe('leaf');
    expect(isFloraStorm(10, 3)).toBe(true);
    expect(isFloraStorm(1, 14)).toBe(true);
    expect(isFloraStorm(1, 5)).toBe(false);
  });

  it('군락 자리 — 같은 씨앗이면 같은 자리 · 지역에 맞는 종만 · 간격 · 포기 수', () => {
    const cands: FloraCandidate[] = [];
    for (let r = 0; r < 300; r++) for (let c = 0; c < 300; c++) {
      if (c < 6) cands.push({ c, r, kind: 'dune' });
      else if (c > 280) cands.push({ c, r, kind: 'rock' });
      else if ((r >> 4) % 2 === 0) cands.push({ c, r, kind: 'meadow' });
    }
    const a = placeFlowerClusters(cands, { cols: 300, rows: 300, regionId: 'gangwon_sokcho', seed: 42 });
    const b = placeFlowerClusters(cands, { cols: 300, rows: 300, regionId: 'gangwon_sokcho', seed: 42 });
    expect(a.length).toBeGreaterThan(5);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    for (const cl of a) {
      expect(flowersFor('gangwon_sokcho', cl.spot).some((f) => f.id === cl.speciesId)).toBe(true);
      const sp = wildFlowerOf(cl.speciesId)!;
      expect(cl.plants.length).toBeGreaterThanOrEqual(sp.plants[0]);
      expect(cl.plants.length).toBeLessThanOrEqual(sp.plants[1]);
    }
    for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) {
      expect(Math.hypot(a[i]!.cx - a[j]!.cx, a[i]!.cy - a[j]!.cy)).toBeGreaterThanOrEqual(55.9);
    }
    // 속초에는 수국 · 유채 · 동백이 없다
    expect(a.some((c) => ['flower_suguk', 'flower_yuchae', 'flower_dongbaek'].includes(c.speciesId))).toBe(false);
    const jeju = placeFlowerClusters(cands, { cols: 300, rows: 300, regionId: 'jeju', seed: 42 });
    expect(jeju.some((c) => c.speciesId === 'flower_yuchae' || c.speciesId === 'flower_gujeolcho' || c.speciesId === 'flower_gaetmekkot')).toBe(true);
    const other = placeFlowerClusters(cands, { cols: 300, rows: 300, regionId: 'gangwon_sokcho', seed: 7 });
    expect(JSON.stringify(other)).not.toBe(JSON.stringify(a));
  });
});

import { flowerGiftOf, flowerGiftReaction, BOUQUET_AFFINITY_MULT } from './FlowerGifts.js';
import { NPC_FLOWER_PREFS } from '../db-schema/NpcFlowerPrefs.js';
import { NPC_GIFT_PREFS } from '../db-schema/NpcGiftPrefs.js';
import { GIFT_AFFINITY } from './Gifts.js';

describe('356 C — 꽃 선물', () => {
  it('취향 표 — 20명 · 모두 얼굴 인물 · 좋아함 15 · 싫어함 5(까닭 넷) · 꽃 id 유효', () => {
    const faces = new Set(NPC_GIFT_PREFS.map((p) => p.npcId));
    expect(NPC_FLOWER_PREFS.length).toBe(20);
    expect(NPC_FLOWER_PREFS.filter((p) => p.loves.length).length).toBe(15);
    const haters = NPC_FLOWER_PREFS.filter((p) => p.dislikes);
    expect(haters.length).toBe(5);
    expect(new Set(haters.map((p) => p.why))).toEqual(new Set(['omen', 'funeral', 'allergy', 'memory']));
    for (const p of NPC_FLOWER_PREFS) {
      expect(faces.has(p.npcId), p.npcId).toBe(true);
      for (const f of [...p.loves, ...(Array.isArray(p.dislikes) ? p.dislikes : [])]) expect(wildFlowerOf(f), f).toBeTruthy();
    }
  });
  it('아이템 id — 생화 · 꽃다발 · 압화 · 개체 번호 · 꽃 아님', () => {
    expect(flowerGiftOf('flower_haeguk')).toEqual({ speciesId: 'flower_haeguk', form: 'fresh' });
    expect(flowerGiftOf('bouquet_flower_suguk')?.form).toBe('bouquet');
    expect(flowerGiftOf('pressed_flower_dongbaek#3')?.form).toBe('pressed');
    expect(flowerGiftOf('crop_myeongi')).toBeNull();
    expect(flowerGiftOf('flower_rose')).toBeNull();
  });
  it('반응 — 좋아함 · 꽃다발 1.5배 · 압화는 생화와 같다 · 동백 미신 · 알레르기는 우호도 0 · 무관심', () => {
    const a = flowerGiftReaction('okseon', 'flower_haedanghwa', 'fresh');
    expect(a.reaction).toBe('love');
    expect(flowerGiftReaction('okseon', 'flower_haedanghwa', 'bouquet').affinity).toBeCloseTo(a.affinity * BOUQUET_AFFINITY_MULT);
    expect(flowerGiftReaction('okseon', 'flower_haedanghwa', 'pressed').reaction).toBe('love');
    const omen = flowerGiftReaction('go_manseok', 'flower_dongbaek', 'fresh');
    expect(omen.reaction).toBe('dislike');
    expect(omen.affinity).toBe(GIFT_AFFINITY.dislike);
    expect(omen.noteKo).toBeTruthy();
    const allergy = flowerGiftReaction('namgung_hyeon', 'flower_yuchae', 'bouquet');
    expect(allergy.reaction).toBe('dislike');
    expect(allergy.affinity).toBe(0);
    expect(allergy.why).toBe('allergy');
    expect(flowerGiftReaction('hyeonsu', 'flower_haeguk', 'fresh').reaction).toBe('neutral');
    expect(flowerGiftReaction('go_haena', 'flower_dongbaek', 'fresh').reaction).toBe('love');   // 딸은 좋아하고 아버지는 싫어한다
  });
});

import { karmaAdd, karmaAfterNights, karmaKindsForDay, karmaMults, karmaHint, KARMA_MAX } from './Karma.js';

describe('356 C — 보이지 않는 운', () => {
  it('쌓기 · −1 ~ +1 · 하룻밤 1/4씩 0으로', () => {
    expect(karmaAdd(0, 'offering')).toBeCloseTo(0.15);
    expect(karmaAdd(0.95, 'offering')).toBe(1);
    expect(karmaAdd(0, 'poach', 10)).toBe(-1);
    expect(karmaAfterNights(0.8, 1)).toBeCloseTo(0.6);
    expect(karmaAfterNights(0.8, 2)).toBeCloseTo(0.45);
    expect(karmaAfterNights(0.01, 3)).toBe(0);
  });
  it('날마다 둘 ~ 셋 갈래만 · 같은 날은 같다 · 듣지 않는 갈래는 정확히 1 · 입질 최대 3%', () => {
    const k = karmaKindsForDay(12, 'abc');
    expect(k.length).toBeGreaterThanOrEqual(2);
    expect(k.length).toBeLessThanOrEqual(3);
    expect(karmaKindsForDay(12, 'abc')).toEqual(k);
    const days = new Set(Array.from({ length: 20 }, (_, d) => karmaKindsForDay(d, 'abc').join(',')));
    expect(days.size).toBeGreaterThan(3);
    const m = karmaMults(1, 12, 'abc');
    for (const kind of ['bite', 'rare', 'big', 'gearFault', 'snag'] as const) {
      if (!k.includes(kind)) expect(m[kind]).toBe(1);
      expect(Math.abs(m[kind] - 1)).toBeLessThanOrEqual(KARMA_MAX[kind] + 1e-9);
    }
    const bad = karmaMults(-1, 12, 'abc');
    if (k.includes('snag')) expect(bad.snag).toBeGreaterThan(1);
    expect(karmaMults(0, 12, 'abc').bite).toBe(1);
  });
  it('실마리 — 아주 높거나 낮을 때만', () => {
    expect(karmaHint(0.2, 0.3)).toBeNull();
    expect(karmaHint(0.6, 0.3)).toBeTruthy();
    expect(karmaHint(-0.6, 0.9)).toBeTruthy();
  });
});
