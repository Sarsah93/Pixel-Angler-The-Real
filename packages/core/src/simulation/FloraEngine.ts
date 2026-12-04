/**
 * @file FloraEngine.ts
 * @description 356차 — 들꽃 계산(순수 함수): 평년 기온 · 실측 기온 차이 → 개화 앞뒤 · 포기 모습 · 군락 자리.
 *
 * - **군락 자리는 해마다 같다**(사용자 결정) — 지역 씨앗 하나로 푸아송 디스크(`rules/PoissonDisk`)를 한 번 돌린다.
 *   자리마다 그 지역 · 자리 종류에 맞는 종 하나가 정해지고, 철이 아니면 잎만 남는다(군락은 늘 거기 있다).
 * - **피는 날은 실측 기온으로 앞뒤**(사용자 결정) — 평년보다 따뜻하면 일찍(1℃에 `daysPerDegree`일 · 최대 ±`maxShiftDays`).
 *   실측(기상청)이 없으면(가상 날씨) 차이 0 = 평년대로. 차이는 시간마다 받은 실황으로 천천히 따라간다(세이브에 숫자 하나).
 * - **비바람 뒤 덜 핀다**(사용자 결정) — 큰비 · 센 바람이 지난 뒤 한동안 핀 포기 가운데 일부가 꽃잎이 떨어진 모습(잎만).
 * - 꺾은 포기 = 하루 동안 꺾인 모습 → 하루 뒤 봉오리 → 이틀 뒤 다시 핀다(사용자 결정 「이틀 뒤 · 하루 지나면 봉오리」).
 * 시각은 전부 KST(게임 시계).
 */
import type { FloraClimateZone, FlowerCluster, FlowerPlantLook, FlowerSpotKind, WildFlowerSpecies } from '../types/Flora.js';
import { WILD_FLOWER_DATABASE } from '../db-schema/WildFlowerDatabase.js';
import { poissonDisk } from '../rules/PoissonDisk.js';
import { TUNING } from '../config/tuning.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const KST = 9 * HOUR;

// ─────────────────────────────────────────────
// 평년 기온(월평균 · ℃ — 기상청 1991~2020 평년값을 고장별로 어림)
// ─────────────────────────────────────────────

/** 기후대별 월평균 기온(1월 → 12월) */
export const FLORA_NORMAL_C: Readonly<Record<FloraClimateZone, readonly number[]>> = {
  east:    [-1.4, 0.4, 4.8, 10.6, 15.6, 19.3, 22.9, 23.6, 19.5, 14.4, 8.3, 2.0],   // 속초
  south:   [3.2, 5.0, 8.9, 13.6, 17.6, 20.9, 24.4, 25.9, 22.4, 17.8, 11.8, 5.6],    // 부산
  west:    [-1.5, 0.5, 5.2, 11.0, 16.4, 20.7, 24.4, 25.0, 20.9, 14.8, 7.8, 1.3],   // 서산 · 인천
  jeju:    [6.1, 6.9, 9.6, 14.0, 17.9, 21.4, 25.7, 26.9, 23.2, 18.6, 13.0, 8.2],    // 제주
  ulleung: [1.6, 2.2, 5.3, 10.6, 14.9, 18.4, 22.0, 23.6, 19.9, 15.4, 9.6, 4.3],     // 울릉
};

const ZONE_OF: Record<string, FloraClimateZone> = {
  gangwon_sokcho: 'east', hometown: 'east',
  gyeongbuk_pohang: 'south', ulsan: 'south', busan: 'south', gyeongnam_geoje: 'south', jeonnam_yeosu: 'south',
  chungnam_taean: 'west', incheon: 'west',
  jeju: 'jeju', ulleungdo: 'ulleung', dokdo: 'ulleung',
};

/** 지역 → 기후대(모르는 지역은 동해안) */
export function floraZoneOf(regionId: string): FloraClimateZone {
  return ZONE_OF[regionId] ?? 'east';
}

/** KST 달(1~12) · 날 · 시 · 한 해 안의 날(0~364 — 윤일은 2월 28일로 접는다) */
export function kstParts(ms: number): { year: number; month: number; day: number; hour: number; doy: number } {
  const d = new Date(ms + KST);
  const month = d.getUTCMonth() + 1, day = d.getUTCDate();
  return { year: d.getUTCFullYear(), month, day, hour: d.getUTCHours() + d.getUTCMinutes() / 60, doy: doyOf(month * 100 + day) };
}

const CUM = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
/** 월 * 100 + 일 → 한 해 안의 날(0~364) */
export function doyOf(mmdd: number): number {
  const m = Math.max(1, Math.min(12, Math.floor(mmdd / 100))), d = Math.max(1, Math.min(m === 2 ? 28 : 31, mmdd % 100));
  return CUM[m - 1]! + d - 1;
}

/**
 * 그 시각의 평년 기온 — 달 사이는 날로 잇고(15일이 그 달 평균) 하루 안은 오후 3시가 가장 따뜻한 물결(±3.5℃).
 * 실측 한 점(그 시각 기온)과 견줄 값이다.
 */
export function normalTempC(zone: FloraClimateZone, ms: number): number {
  const { month, day, hour } = kstParts(ms);
  const tbl = FLORA_NORMAL_C[zone];
  const i = month - 1;
  const f = (day - 15) / 30;
  const j = f >= 0 ? (i + 1) % 12 : (i + 11) % 12;
  const base = tbl[i]! + (tbl[j]! - tbl[i]!) * Math.abs(f);
  return base + 3.5 * Math.cos((2 * Math.PI * (hour - 15)) / 24);
}

/**
 * 실측 한 점으로 「평년과의 차이(℃)」를 고친다 — 지수 이동 평균(시간마다 한 점 · 무게 `TUNING.flora.anomalyWeight`).
 * 한 점의 튐(한낮 볕 · 비)이 개화를 흔들지 않게 천천히 따라가고, ±`anomalyClampC`에서 멈춘다.
 */
export function updateWarmthAnomaly(prevC: number, obsC: number, zone: FloraClimateZone, ms: number): number {
  const t = TUNING.flora;
  const diff = Math.max(-t.anomalyClampC * 2, Math.min(t.anomalyClampC * 2, obsC - normalTempC(zone, ms)));
  const next = prevC + (diff - prevC) * t.anomalyWeight;
  return Math.max(-t.anomalyClampC, Math.min(t.anomalyClampC, next));
}

/** 평년과의 차이(℃) → 개화를 미는 날 수(따뜻하면 음수 = 일찍) */
export function bloomShiftDays(anomalyC: number): number {
  const t = TUNING.flora;
  return Math.max(-t.maxShiftDays, Math.min(t.maxShiftDays, Math.round(-anomalyC * t.daysPerDegree))) || 0;
}

// ─────────────────────────────────────────────
// 철 · 포기 모습
// ─────────────────────────────────────────────

/** 철의 어디쯤인가 — 'off'(철 아님) · 'bud'(철 시작 일주일 앞) · 'bloom'(p = 0 시작 ~ 1 끝) */
export interface BloomPhase { state: 'off' | 'bud' | 'bloom'; p: number }

/** 그날 그 종의 철(지역 기온 차이로 민 날) */
export function bloomPhase(sp: WildFlowerSpecies, ms: number, shiftDays: number): BloomPhase {
  const doy = kstParts(ms).doy;
  const from = doyOf(sp.bloomFrom) + shiftDays, to = doyOf(sp.bloomTo) + shiftDays;
  const len = ((to - from + 365) % 365) + 1;
  const into = (((doy - from) % 365) + 365) % 365;
  if (into < len) return { state: 'bloom', p: len > 1 ? into / (len - 1) : 0.5 };
  const before = (((from - doy) % 365) + 365) % 365;
  if (before > 0 && before <= TUNING.flora.budDays) return { state: 'bud', p: 0 };
  return { state: 'off', p: 0 };
}

/** 문자열 → 0 ~ 1 (결정적) */
export function floraHash01(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

export interface PlantLookInput {
  sp: WildFlowerSpecies;
  nowMs: number;
  /** 개화를 미는 날 수(`bloomShiftDays`) */
  shiftDays: number;
  /** 포기 열쇠(지역 · 군락 · 포기 차례) — 같은 해 안에서 핀 포기 · 안 핀 포기를 가른다 */
  plantKey: string;
  /** 꺾은 때(없으면 꺾지 않음) */
  pickedAtMs?: number;
  /** 큰비 · 센 바람이 지난 뒤인가 */
  stormy?: boolean;
}

/**
 * 포기 하나의 지금 모습.
 * - 철 앞 일주일 = 봉오리 · 철 아님 = 잎만.
 * - 철 안: 핀 포기의 몫이 철 가운데에서 가장 많다(가장자리 45% → 한가운데 100%) — 안 핀 포기는 철 앞쪽이면 봉오리 · 뒤쪽이면 잎만(진 것).
 * - 비바람 뒤: 핀 포기 가운데 `stormDropFrac`만큼이 잎만(꽃잎이 떨어짐).
 * - 꺾은 포기: 하루 동안 꺾인 모습 → 이틀까지 봉오리(철이면) → 그 뒤 위 규칙.
 */
export function plantLook(o: PlantLookInput): FlowerPlantLook {
  const t = TUNING.flora;
  const ph = bloomPhase(o.sp, o.nowMs, o.shiftDays);
  if (o.pickedAtMs !== undefined) {
    const age = o.nowMs - o.pickedAtMs;
    if (age >= 0 && age < t.budAfterHours * HOUR) return 'picked';
    if (age >= 0 && age < t.regrowHours * HOUR) return ph.state === 'off' ? 'leaf' : 'bud';
  }
  if (ph.state === 'off') return 'leaf';
  if (ph.state === 'bud') return 'bud';
  const year = kstParts(o.nowMs).year;
  const frac = 0.45 + 0.55 * Math.sin(Math.PI * Math.max(0, Math.min(1, ph.p)));
  if (floraHash01(`${o.plantKey}|${year}|open`) >= frac) return ph.p < 0.5 ? 'bud' : 'leaf';
  if (o.stormy && floraHash01(`${o.plantKey}|${Math.floor((o.nowMs + KST) / DAY)}|storm`) < t.stormDropFrac) return 'leaf';
  return 'bloom';
}

/** 실측 한 점이 큰비 · 센 바람인가(이때부터 `stormHours` 동안 덜 핀다) */
export function isFloraStorm(rainMm: number | undefined, windMs: number | undefined): boolean {
  const t = TUNING.flora;
  return (rainMm ?? 0) >= t.stormRainMm || (windMs ?? 0) >= t.stormWindMs;
}

// ─────────────────────────────────────────────
// 군락 자리
// ─────────────────────────────────────────────

/** 지역 · 자리 종류에 맞는 종(데이터 차례) */
export function flowersFor(regionId: string, spot: FlowerSpotKind): WildFlowerSpecies[] {
  return WILD_FLOWER_DATABASE.filter((f) => f.regions.includes(regionId) && f.spots.includes(spot));
}

export interface FloraCandidate { c: number; r: number; kind: FlowerSpotKind }

export interface PlaceFlowerOpts {
  cols: number;
  rows: number;
  regionId: string;
  /** 지역 씨앗(같으면 같은 자리 — 해마다 같다) */
  seed: number;
  /** 군락 사이 간격(타일) — 없으면 `TUNING.flora.clusterSpacingTiles` */
  spacingTiles?: number;
}

/**
 * 군락 자리 — 후보 칸(자리 종류가 붙은 칸) 위에 푸아송 디스크로 가운데를 고르고, 둘레 반지름 `plantSpreadTiles` 안 같은 종류 칸에 포기를 흩뿌린다.
 * 그 자리 종류에 맞는 종이 없으면(지역에 없는 꽃) 자리를 버린다. 포기가 최소 수에 못 미치면 군락을 버린다.
 */
export function placeFlowerClusters(cands: readonly FloraCandidate[], o: PlaceFlowerOpts): FlowerCluster[] {
  const t = TUNING.flora;
  const spacing = o.spacingTiles ?? t.clusterSpacingTiles;
  const kindAt = new Map<number, FlowerSpotKind>();
  for (const c of cands) if (flowersFor(o.regionId, c.kind).length) kindAt.set(c.r * o.cols + c.c, c.kind);
  if (!kindAt.size) return [];
  const at = (x: number, y: number): FlowerSpotKind | undefined => {
    const c = Math.floor(x), r = Math.floor(y);
    return c < 0 || r < 0 || c >= o.cols || r >= o.rows ? undefined : kindAt.get(r * o.cols + c);
  };
  // 씨앗 = 후보 칸(섞어서) — 띄엄띄엄한 모래톱 · 갯바위에서도 자리가 선다
  const seeds: [number, number][] = [];
  for (const k of kindAt.keys()) seeds.push([(k % o.cols) + 0.5, Math.floor(k / o.cols) + 0.5]);
  for (let i = seeds.length - 1; i > 0; i--) {
    const j = Math.floor(floraHash01(`${o.seed}|shuf|${i}`) * (i + 1));
    [seeds[i], seeds[j]] = [seeds[j]!, seeds[i]!];
  }
  const pts = poissonDisk({
    x0: 0, y0: 0, x1: o.cols, y1: o.rows, rMin: spacing, rMax: spacing, radius: () => spacing,
    valid: (x, y) => at(x, y) !== undefined, seeds, seed: o.seed ^ 0x356f, k: 12,
  });
  const out: FlowerCluster[] = [];
  for (let i = 0; i < pts.length; i += 2) {
    const cx = pts[i]!, cy = pts[i + 1]!, kind = at(cx, cy)!;
    const idx = out.length;
    const pool = flowersFor(o.regionId, kind);
    const sp = pool[Math.floor(floraHash01(`${o.seed}|sp|${Math.floor(cx)},${Math.floor(cy)}`) * pool.length)]!;
    const want = sp.plants[0] + Math.floor(floraHash01(`${o.seed}|n|${idx}`) * (sp.plants[1] - sp.plants[0] + 1));
    const plants: { x: number; y: number }[] = [{ x: cx, y: cy }];
    for (let tries = 0; tries < want * 14 && plants.length < want; tries++) {
      const a = floraHash01(`${o.seed}|a|${idx}|${tries}`) * Math.PI * 2;
      const d = (0.5 + floraHash01(`${o.seed}|d|${idx}|${tries}`) * 0.5) * t.plantSpreadTiles;
      const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d * 0.8;
      if (at(x, y) !== kind) continue;
      if (plants.some((p) => Math.hypot(p.x - x, p.y - y) < t.plantMinGapTiles)) continue;
      plants.push({ x, y });
    }
    if (plants.length < sp.plants[0]) continue;
    out.push({ idx, speciesId: sp.id, spot: kind, cx, cy, plants });
  }
  return out;
}
