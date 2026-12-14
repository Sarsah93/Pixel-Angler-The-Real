/**
 * @file CurrentField.ts
 * @description 383 — 물 흐름 장(場): 그 자리 · 그 시각 · 그 깊이의 유속 벡터.
 *
 * 사용자 결정(383): 세기와 방향은 「예보 + 해안선 + 구역」, 깊이는 「연속 층」.
 *  - 세기: 실제 조석 예보의 물높이가 오르내리는 빠르기(dh/dt)를 반일주조 최대 기울기(π × 조차 ÷ 12.42h)로 나눠 0 ~ 1 → × 지역 최대 유속.
 *  - 방향: 밀물이면 지역 밀물 방향, 썰물이면 그 반대. 해안 가까이(수십 m)에서는 해안선을 따라 꺾이고 느려진다.
 *    발 앞(구조물 5m 안)은 되돌이 흐름(바깥으로 밀어냄), 해안 흐름과 바깥 흐름이 만나는 띠가 조목(`seamAt`).
 *  - 깊이: 바닥으로 갈수록 약해진다(1/7 거듭제곱 — 한국 조류 관측 지수 4.4 ~ 12.4의 가운데) · 바닥 쪽은 방향이 조금 비틀린다.
 *    표층 1m 안은 바람 몫(풍속의 3%)이 더해진다.
 *  - 흔들림: 수십 초 주기 · 수십 m 크기의 느린 소용돌이(같은 자리 · 같은 시각이면 같은 값 — 무작위 없음).
 *
 * 좌표: x = 동쪽(+), z = 남쪽(+) · 방위각(bearing) 0 = 북(−z) · 90 = 동(+x). 깊이는 수면에서 아래로 +m.
 * 순수 TS — 렌더링 · 브라우저 API 없음.
 */

/** 3차원 벡터(x 동 · y 위 · z 남, m/s) */
export interface FlowVec {
  x: number;
  y: number;
  z: number;
}

/** 해안 정보 — 그 자리에서 가장 가까운 땅까지 거리와 해안선 방향(호출부가 지도 격자에서 구한다) */
export interface ShoreInfo {
  /** 가장 가까운 땅 · 구조물까지(m) */
  distM: number;
  /** 바다 → 땅 쪽 방위각(도) */
  toLandDeg: number;
}

/** 흐름 장 설정 — 한 번 만들고 시각마다 `flow01` · `flooding`만 갈아 끼운다 */
export interface CurrentFieldSpec {
  /** 조류 세기 0 ~ 1(예보 기울기 — `tideFlowFromLevels`) */
  flow01: number;
  /** 밀물 중인가(물이 오르는 중) */
  flooding: boolean;
  /** 지역 최대 유속(m/s — 사리 한가운데 바깥 물) */
  regionMaxMps: number;
  /** 지역 밀물 방향(도 — 바깥 물이 흐르는 쪽) */
  floodBearingDeg: number;
  /** 풍속(m/s) · 바람이 불어 가는 쪽(도) */
  windMps: number;
  windToDeg: number;
  /** 해안 정보 — 없으면 바깥 물 하나 */
  shoreAt?: (x: number, z: number) => ShoreInfo | null;
  /** 바닥 깊이(m, 수면 아래 +) — 없으면 10m */
  bottomDepthAt?: (x: number, z: number) => number;
}

const D2R = Math.PI / 180;
/** 해안 흐름이 바깥 흐름에 섞이는 거리 척도(m) — e배 거리 */
export const SHORE_BLEND_M = 35;
/** 발 앞 되돌이 흐름 띠(m) */
export const COUNTER_BAND_M = 5;
/** 연직 분포 지수(1/7 거듭제곱) */
export const FLOW_POWER = 1 / 7;
/** 바람 표층 몫(풍속 대비) · 표층 두께(m) */
export const WIND_DRIFT_FRAC = 0.03;
export const WIND_DRIFT_DEPTH_M = 0.8;

/**
 * 조석 예보 물높이 두 점에서 조류 세기 · 밀물 여부.
 * 반일주조 물높이 h = A·sin(2πt/T)의 최대 기울기는 π × 조차 ÷ T(T = 12.42h).
 * @param prevM 조금 전 물높이(m) · @param nextM 조금 뒤 물높이(m) · @param dtH 두 점 사이 시간(h) · @param rangeM 그날 조차(m)
 */
export function tideFlowFromLevels(prevM: number, nextM: number, dtH: number, rangeM: number): { flow01: number; flooding: boolean } {
  const slope = (nextM - prevM) / Math.max(1e-3, dtH);
  const maxSlope = Math.PI * Math.max(0.05, rangeM) / 12.42;
  return { flow01: Math.min(1, Math.abs(slope) / maxSlope), flooding: slope >= 0 };
}

/** 방위각(도) → 수평 단위 벡터 */
function dirOf(deg: number): [number, number] {
  return [Math.sin(deg * D2R), -Math.cos(deg * D2R)];
}

/** 느린 소용돌이 — 같은 자리 · 같은 시각이면 같은 값(세기 배율 · 방향 비틀림 도) */
function eddy(x: number, z: number, tSec: number): { k: number; turnDeg: number } {
  const a = Math.sin(x / 41 + tSec / 37) + Math.sin(z / 67 - tSec / 89);
  const b = Math.cos((x + z) / 53 + tSec / 61);
  return { k: 1 + 0.18 * a * 0.5, turnDeg: 14 * b };
}

/** 그 자리 해안 가중(1 = 해안 바로 앞 · 0 = 바깥 물) */
function shoreWeight(s: ShoreInfo | null): number {
  return s ? Math.exp(-Math.max(0, s.distM) / SHORE_BLEND_M) : 0;
}

/**
 * 그 자리 · 그 깊이 · 그 시각의 유속(m/s). y는 0(연직 흐름은 셈하지 않는다).
 * @param depthM 수면 아래 깊이(m, 0 = 수면)
 */
export function currentAt(f: CurrentFieldSpec, x: number, z: number, depthM: number, tSec: number): FlowVec {
  const base = f.regionMaxMps * Math.max(0, Math.min(1, f.flow01));
  const outDeg = f.floodBearingDeg + (f.flooding ? 0 : 180);
  const shore = f.shoreAt ? f.shoreAt(x, z) : null;
  const w = shoreWeight(shore);
  let [ux, uz] = dirOf(outDeg);
  let speed = base;
  if (shore && w > 0.01) {
    // 해안선을 따라 꺾인다 — 바깥 흐름을 해안선 방향(땅 쪽 법선에 수직)으로 돌려 놓고, 땅 쪽 몫은 없앤다
    const [nx, nz] = dirOf(shore.toLandDeg);
    const along = ux * nx + uz * nz;
    let tx = ux - along * nx, tz = uz - along * nz;
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl; tz /= tl;
    ux = ux * (1 - w) + tx * w; uz = uz * (1 - w) + tz * w;
    const ul = Math.hypot(ux, uz) || 1;
    ux /= ul; uz /= ul;
    speed *= 1 - 0.4 * w;   // 해안 가까이는 마찰로 느리다
    if (shore.distM < COUNTER_BAND_M) {
      // 발 앞 되돌이 — 구조물에 부딪힌 물이 거꾸로 · 바깥으로 돈다
      const c = 1 - shore.distM / COUNTER_BAND_M;
      ux = ux * (1 - 1.6 * c) - nx * 0.5 * c; uz = uz * (1 - 1.6 * c) - nz * 0.5 * c;
    }
  }
  const e = eddy(x, z, tSec);
  const tr = e.turnDeg * D2R;
  const rx = ux * Math.cos(tr) - uz * Math.sin(tr), rz = ux * Math.sin(tr) + uz * Math.cos(tr);
  speed *= e.k;
  // 연직 — 바닥으로 갈수록 약하고 조금 비틀린다
  const h = Math.max(1, f.bottomDepthAt ? f.bottomDepthAt(x, z) : 10);
  const d = Math.max(0, Math.min(h, depthM));
  const above = Math.max(0.02, (h - d) / h);
  const vk = Math.pow(above, FLOW_POWER);
  const veer = 12 * (d / h) * D2R;
  let vx = (rx * Math.cos(veer) - rz * Math.sin(veer)) * speed * vk;
  let vz = (rx * Math.sin(veer) + rz * Math.cos(veer)) * speed * vk;
  // 바람 표층 몫
  if (f.windMps > 0 && d < WIND_DRIFT_DEPTH_M * 3) {
    const [wx, wz] = dirOf(f.windToDeg);
    const k = WIND_DRIFT_FRAC * f.windMps * Math.exp(-d / WIND_DRIFT_DEPTH_M);
    vx += wx * k; vz += wz * k;
  }
  return { x: vx, y: 0, z: vz };
}

/**
 * 조목(흐름이 만나는 띠) 0 ~ 1 — 해안 흐름과 바깥 흐름이 반씩 섞이는 거리(약 24m) 언저리 ± 5m.
 * 거품 줄 · 물빛 · 입질(383 C)에 쓴다.
 */
export function seamAt(f: CurrentFieldSpec, x: number, z: number): number {
  const s = f.shoreAt ? f.shoreAt(x, z) : null;
  if (!s) return 0;
  const mid = SHORE_BLEND_M * Math.LN2;
  const d = Math.abs(s.distM - mid);
  return d >= 5 ? 0 : (1 - d / 5) * Math.min(1, f.flow01 * 2.5);
}

/** 지역별 조류 어림(바깥 물 사리 최대 유속 · 밀물 방향) — 실측으로 바꿀 자리. 키는 지역 접두(속초 · 부산 · 제주 …) */
export const REGION_TIDE_FLOW: Record<string, { maxMps: number; floodBearingDeg: number }> = {
  east: { maxMps: 0.15, floodBearingDeg: 0 },      // 동해 — 조차가 작아 약하다 · 밀물은 북쪽으로(어림)
  ulleung: { maxMps: 0.2, floodBearingDeg: 20 },
  south: { maxMps: 0.6, floodBearingDeg: 60 },     // 남해 · 대한해협 — 밀물은 북동(어림)
  jeju: { maxMps: 0.7, floodBearingDeg: 90 },      // 제주 — 밀물은 동쪽(어림)
  west: { maxMps: 1.0, floodBearingDeg: 20 },      // 서해 — 조차가 커 세다 · 밀물은 북북동(어림)
};

/** 지역 키 → 조류 어림 묶음 */
export function regionTideFlowOf(region: string): { maxMps: number; floodBearingDeg: number } {
  const r = region.toLowerCase();
  if (r.includes('ulleung') || r.includes('dokdo')) return REGION_TIDE_FLOW.ulleung!;
  if (r.includes('jeju')) return REGION_TIDE_FLOW.jeju!;
  if (r.includes('taean') || r.includes('incheon') || r.includes('gunsan') || r.includes('boryeong')) return REGION_TIDE_FLOW.west!;
  if (r.includes('busan') || r.includes('geoje') || r.includes('yeosu') || r.includes('tongyeong') || r.includes('namhae')) return REGION_TIDE_FLOW.south!;
  return REGION_TIDE_FLOW.east!;
}

/** 흘림 입질 배율에 넣는 그 자리 · 그 순간 */
export interface DriftBiteInput {
  /** 조목 0 ~ 1(`seamAt`) */
  seam: number;
  /** 땅까지(m — 모르면 큰 값) */
  shoreM: number;
  /** 미끼 자리 물 빠르기(m/s) */
  speedMps: number;
  /** 미끼가 물보다 빨리 움직이는 정도(m/s — `RigDriftState.baitSlipMps`) */
  slipMps: number;
  /** 찌 채비(흘림)인가 — 봉돌 채비는 바닥에 멈춰 기다리는 낚시라 「물과 같이 흐름」을 보지 않는다 */
  floatRig: boolean;
}

/**
 * 383 흘림 입질 배율 — 옛 「던진 거리 비율 띠」(조경지대 ×1.6 · 본류 ×0.35)를 실제 해안선 · 물 흐름으로.
 *  - 조목(해안 흐름과 바깥 물이 만나는 띠 — 먹이가 모인다) ×(1 + 0.6 × 조목).
 *  - 해안에서 60m 넘게 먼 센 물(0.45m/s 넘음 — 본류)은 ×0.35까지(빠를수록).
 *  - 찌 채비: 미끼가 물과 함께 흐르면(0.06m/s 안) ×1.2, 물보다 빨리 끌리면(0.3m/s 넘음 — 감기 · 줄 배 끌림) ×0.8.
 */
export function driftBiteMult(o: DriftBiteInput): number {
  let k = 1 + 0.6 * Math.max(0, Math.min(1, o.seam));
  if (o.shoreM > 60 && o.speedMps > 0.45) k *= 1 - 0.65 * Math.min(1, (o.speedMps - 0.45) / 0.35);
  if (o.floatRig) {
    const s = Math.max(0, o.slipMps);
    k *= s <= 0.06 ? 1.2 : s >= 0.3 ? 0.8 : 1.2 - 0.4 * ((s - 0.06) / 0.24);
  }
  return k;
}

/**
 * 383 돌풍 — 바람은 고르게 불지 않는다. 몇 초마다 세졌다 약해지고(돌풍률 1.3 ~ 1.5 — 해안 관측 어림) 방향도 조금씩 흔들린다.
 * 같은 시각이면 같은 값(무작위 없음 — 시안판 · 게임이 같다).
 * @returns k = 평균 풍속에 곱할 배율(0.45 ~ 1.5) · turnDeg = 방향 흔들림(± 18°)
 */
export function windGust(tSec: number): { k: number; turnDeg: number } {
  const tau = Math.PI * 2;
  const k = 1 + 0.24 * Math.sin(tau * tSec / 7.3) + 0.16 * Math.sin(tau * tSec / 3.1 + 1.7) + 0.1 * Math.sin(tau * tSec / 1.3 + 0.4);
  const turnDeg = 12 * Math.sin(tau * tSec / 11 + 0.9) + 6 * Math.sin(tau * tSec / 4.7);
  return { k: Math.max(0.45, k), turnDeg };
}

/**
 * 383 바람이 대에 거는 힘(kg — 대 끝에 걸린 셈) — 대 몸통(길이 × 평균 굵기 1cm)에 부는 공기 저항의 끝 몫(⅓).
 * 6m/s ≈ 0.03kg · 10m/s ≈ 0.09kg — 입질(찌 잠김 · 초릿대 까딱 수백 g)보다 작게 떨린다.
 */
export function windRodKg(windMps: number, rodLenM = 4.5): number {
  return (0.5 * 1.2 * 1.0 * rodLenM * 0.01 * windMps * windMps) / 9.81 / 3;
}
