/**
 * @file TideForecast.ts
 * @description 380차 — 국립해양조사원 조석 예보(고 · 저조)로 물높이를 잇고, 물가가 얼마나 드러나는지 정한다.
 *
 * - 예보 출처: 공공데이터포털 「해양수산부 국립해양조사원_조석예보(고, 저조)」
 *   (`apis.data.go.kr/1192136/tideFcstHghLw/GetTideFcstHghLwApiService` — `obsCode` · `reqDate` yyyyMMdd · `type=json`).
 *   응답 한 줄 = 예보지점 · 예측일시(`predcDt` "2025-11-11 01:30" 한국 시각) · 예측조위값(`predcTdlvVl` cm) · 극치구분(`extrSe` 1 오전 고조 · 2 오전 저조 · 3 오후 고조 · 4 오후 저조).
 * - 데이터 지역 → 예보지점은 참고문서의 지점 표(DT_xxxx)에서 가장 가까운 곳(`KHOA_TIDE_STATIONS`).
 * - 극치 사이는 코사인으로 잇는다(조석은 반나절 주기의 사인에 가깝다).
 * - 드러나는 칸 수 = 그날 조차 비례(100cm당 한 칸) · 바다마다 상한(서해 8 · 남해 · 제주 3 · 동해 1 — 사용자 결정 「실제 조차 비례 · 상한」).
 * - 예보를 못 받으면 계산 물때(`calculateTideInfo`) + 지역 평균 대조차(`FALLBACK_TIDE_RANGE_CM`)로 같은 값을 만든다.
 */

/** 예보지점 — 데이터 지역마다 하나(가장 가까운 조위 예보지점) */
export interface TideStation {
  obsCode: string;
  nameKo: string;
}

/** 380 — 데이터 지역 → 조석 예보지점(국립해양조사원 참고문서 지점 표) */
export const KHOA_TIDE_STATIONS: Readonly<Record<string, TideStation>> = {
  sokcho_v2: { obsCode: 'DT_0012', nameKo: '속초' },
  pohang_guryongpo: { obsCode: 'DT_0091', nameKo: '포항' },
  ulsan: { obsCode: 'DT_0020', nameKo: '울산' },
  busan_gamcheon: { obsCode: 'DT_0005', nameKo: '부산' },
  busan_baegunpo: { obsCode: 'DT_0005', nameKo: '부산' },
  geoje_east: { obsCode: 'DT_0029', nameKo: '거제도' },
  geoje_south: { obsCode: 'DT_0029', nameKo: '거제도' },
  yeosu_city: { obsCode: 'DT_0016', nameKo: '여수' },
  jeju_city: { obsCode: 'DT_0004', nameKo: '제주' },
  jeju_seogwipo: { obsCode: 'DT_0010', nameKo: '서귀포' },
  jeju_moseulpo: { obsCode: 'DT_0023', nameKo: '모슬포' },
  taean_anheung: { obsCode: 'DT_0067', nameKo: '안흥' },
  taean_manripo: { obsCode: 'DT_0067', nameKo: '안흥' },
  incheon_yeonan: { obsCode: 'DT_0001', nameKo: '인천' },
  ulleung: { obsCode: 'DT_0013', nameKo: '울릉도' },
  dokdo: { obsCode: 'DT_0903', nameKo: '독도' },
};

/** 예보가 없을 때 쓰는 지역 대조차(cm — 사리 무렵 고조 − 저조의 어림값) */
export const FALLBACK_TIDE_RANGE_CM: Readonly<Record<string, number>> = {
  incheon_yeonan: 800, taean_anheung: 560, taean_manripo: 560,
  yeosu_city: 300, geoje_east: 170, geoje_south: 170, busan_gamcheon: 120, busan_baegunpo: 120,
  jeju_city: 230, jeju_seogwipo: 220, jeju_moseulpo: 220,
  ulsan: 60, pohang_guryongpo: 25, sokcho_v2: 30, ulleung: 30, dokdo: 30,
};

/** 바다마다 드러나는 칸 수 상한(서해 8 · 남해 · 제주 3 · 동해 1) */
export const INTERTIDAL_STEP_CAP: Readonly<Record<string, number>> = {
  incheon_yeonan: 8, taean_anheung: 8, taean_manripo: 8,
  yeosu_city: 3, geoje_east: 3, geoje_south: 3, busan_gamcheon: 3, busan_baegunpo: 3,
  jeju_city: 3, jeju_seogwipo: 3, jeju_moseulpo: 3,
  ulsan: 1, pohang_guryongpo: 1, sokcho_v2: 1, ulleung: 1, dokdo: 1,
};

/** 한 칸이 드러나는 데 드는 조차(cm) */
export const TIDE_CM_PER_STEP = 100;

/** 고조 · 저조 하나 */
export interface TideExtreme {
  /** 시각(ms — UTC 기준 epoch) */
  t: number;
  /** 예측 조위(cm) */
  cm: number;
  /** 고조인가(아니면 저조) */
  high: boolean;
}

/** 지금 물높이 */
export interface TideLevelNow {
  /** 조위(cm) */
  cm: number;
  /** 앞뒤 극치 사이에서 0 = 저조 · 1 = 고조 */
  level01: number;
  /** 앞뒤 고조 − 저조(cm) — 그날의 조차 */
  rangeCm: number;
  /** 물이 들어오는 중(다음 극치가 고조) */
  rising: boolean;
  /** 다음 극치 시각(ms) */
  nextT: number;
}

/** "2025-11-11 01:30" (한국 시각) → epoch ms. 못 읽으면 NaN */
export function parseKstStamp(s: string): number {
  const m = /^(\d{4})-?(\d{2})-?(\d{2})[ T]?(\d{2}):?(\d{2})/.exec(String(s).trim());
  if (!m) return NaN;
  return Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]! - 9, +m[5]!);
}

/** 한국 시각 날짜 yyyyMMdd(요청일자) */
export function kstDateKey(t: number): string {
  const d = new Date(t + 9 * 3600_000);
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}`;
}

/**
 * 조석 예보(고 · 저조) 응답 → 극치 목록. JSON 응답의 `response.body.items.item`(배열 또는 하나)을 읽는다.
 * 결과 코드가 정상이 아니거나 모양이 다르면 빈 배열.
 */
export function parseTideHighLowJson(json: unknown): TideExtreme[] {
  const root = (json as { response?: unknown })?.response ?? json;
  const header = (root as { header?: { resultCode?: string } })?.header;
  if (header?.resultCode && header.resultCode !== '00') return [];
  const items = (root as { body?: { items?: { item?: unknown } | '' } })?.body?.items;
  const raw = items && typeof items === 'object' ? items.item : undefined;
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const out: TideExtreme[] = [];
  for (const it of list) {
    const r = it as { predcDt?: string; predcTdlvVl?: number | string; extrSe?: number | string };
    const t = parseKstStamp(r.predcDt ?? '');
    const cm = Number(r.predcTdlvVl);
    const se = Number(r.extrSe);
    if (!Number.isFinite(t) || !Number.isFinite(cm) || !(se >= 1 && se <= 4)) continue;
    out.push({ t, cm, high: se === 1 || se === 3 });
  }
  return out.sort((a, b) => a.t - b.t);
}

/**
 * 극치 목록에서 시각 `t`의 물높이 — 앞뒤 극치를 코사인으로 잇는다.
 * 앞이나 뒤 극치가 없으면(목록 밖) null.
 */
export function tideLevelAt(extremes: readonly TideExtreme[], t: number): TideLevelNow | null {
  let i = -1;
  for (let k = 0; k < extremes.length - 1; k++) {
    if (extremes[k]!.t <= t && extremes[k + 1]!.t > t) { i = k; break; }
  }
  if (i < 0) return null;
  const a = extremes[i]!, b = extremes[i + 1]!;
  const span = Math.max(1, b.t - a.t);
  const f = (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, (t - a.t) / span)))) / 2;
  const cm = a.cm + (b.cm - a.cm) * f;
  const hi = Math.max(a.cm, b.cm), lo = Math.min(a.cm, b.cm);
  const rangeCm = Math.max(0, hi - lo);
  const level01 = rangeCm > 0 ? (cm - lo) / rangeCm : 0.5;
  return { cm, level01: Math.max(0, Math.min(1, level01)), rangeCm, rising: b.cm > a.cm, nextT: b.t };
}

/** 그날 조차(cm) → 드러날 수 있는 칸 수(100cm당 한 칸 · 1 ~ 지역 상한) */
export function intertidalSteps(rangeCm: number, dataRegion: string): number {
  const cap = INTERTIDAL_STEP_CAP[dataRegion] ?? 2;
  return Math.max(1, Math.min(cap, Math.round(Math.max(0, rangeCm) / TIDE_CM_PER_STEP)));
}

/** 지역이 가질 수 있는 가장 넓은 띠(칸) — 띠를 미리 깔 때 쓴다 */
export function intertidalStepCap(dataRegion: string): number {
  return INTERTIDAL_STEP_CAP[dataRegion] ?? 2;
}

/** 지금 드러난 칸 수 — 0(만조 · 지도 그대로) ~ 그날 칸 수(간조) */
export function tideExposureSteps(level01: number, steps: number): number {
  return Math.max(0, Math.min(steps, Math.round((1 - Math.max(0, Math.min(1, level01))) * steps)));
}

/**
 * 예보가 없을 때의 물높이 — 계산 물때의 수위(0 ~ 1)와 몇 물 세기(조금 0 ~ 사리 1)로 지역 대조차를 줄인다.
 * `rising`은 계산 물때의 다음 극치가 고조인지.
 */
export function fallbackTideLevel(dataRegion: string, level01: number, strength01: number, rising: boolean, nextT: number): TideLevelNow {
  const range = (FALLBACK_TIDE_RANGE_CM[dataRegion] ?? 150) * (0.5 + 0.5 * Math.max(0, Math.min(1, strength01)));
  const lv = Math.max(0, Math.min(1, level01));
  return { cm: range * lv, level01: lv, rangeCm: range, rising, nextT };
}
