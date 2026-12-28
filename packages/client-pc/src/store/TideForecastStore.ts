/**
 * @file TideForecastStore.ts
 * @description 380차 — 국립해양조사원 조석 예보(고 · 저조)를 받아 지역 물높이를 낸다.
 *
 * - 공공데이터포털 키(`VITE_DATA_GO_KR_API_KEY` — 기상청 · 바다낚시지수와 같은 키)로
 *   `apis.data.go.kr/1192136/tideFcstHghLw`를 부른다. 어제 · 오늘 · 내일 세 날을 받아 앞뒤 극치를 잇는다.
 * - 받은 날은 브라우저에 남겨 둔다(예보는 날마다 같다 — 다시 부르지 않는다 · 닷새 지나면 지운다).
 * - 키가 없거나 · 서비스가 활용 신청되지 않았거나(「등록되지 않은 서비스키」) · 망이 끊기면
 *   계산 물때(`tideFlowStateAt` · `calculateTideInfo`)와 지역 대조차로 같은 모양의 값을 낸다(`source: 'calc'`).
 * - 판정 · 계산은 core `rules/TideForecast`. 여기는 받기 · 남기기 · 고르기만.
 */

import {
  KHOA_TIDE_STATIONS, parseTideHighLowJson, tideLevelAt, kstDateKey, tideFlowFromLevels, fallbackTideLevel,
  calculateTideInfo, tideFlowStateAt, tideWaterLevel01,
  type TideExtreme, type TideLevelNow,
} from '@tra/core';

const ENDPOINT = 'https://apis.data.go.kr/1192136/tideFcstHghLw/GetTideFcstHghLwApiService';
const CACHE_PREFIX = 'tra_tide_v1_';
const DAY_MS = 86_400_000;

function envKey(name: string): string | undefined {
  const v = (import.meta.env as Record<string, unknown>)[name];
  return typeof v === 'string' && v.length > 0 ? v : undefined;
}

/** 물높이와 그 출처 */
export interface TideReading extends TideLevelNow {
  /** khoa = 국립해양조사원 예보 · calc = 계산 물때(예보를 못 받음) */
  source: 'khoa' | 'calc';
  /** 예보지점 이름(예보일 때) */
  stationKo?: string;
}

class TideForecastStoreImpl {
  private readonly key = envKey('VITE_DATA_GO_KR_API_KEY');
  /** 예보지점 → 날짜(yyyyMMdd) → 극치 */
  private readonly days = new Map<string, Map<string, TideExtreme[]>>();
  private readonly pending = new Set<string>();
  /** 그 지점은 이 시각까지 다시 부르지 않는다(실패 · 키 거절) */
  private readonly backoffUntil = new Map<string, number>();
  /** 마지막 오류(연동 상태 표시 · 하네스) */
  lastError: string | null = null;
  /** dev — 물높이(0 ~ 1)를 고정한다. null = 실제 */
  devLevel01: number | null = null;
  /** dev — 들물/날물을 고정한다 */
  devRising: boolean | null = null;

  /** 연동 상태 — 첫 확인(속초 오늘) 결과. null = 아직 */
  probed: boolean | null = null;

  /**
   * 메인 메뉴 「실시간 데이터 연동」 확인 — 속초 예보지점 오늘 하루를 받아 본다(받은 것은 그대로 남긴다).
   * 키가 없으면 곧바로 false.
   */
  async probe(): Promise<boolean> {
    if (!this.key) { this.probed = false; return false; }
    const now = Date.now();
    const obs = KHOA_TIDE_STATIONS['sokcho_v2']!.obsCode;
    const date = kstDateKey(now);
    let m = this.days.get(obs);
    if (!m) { m = new Map(); this.days.set(obs, m); }
    if (!m.has(date)) {
      const cached = this.readCache(obs, date);
      if (cached) m.set(date, cached);
      else await this.fetchDay(obs, date);
    }
    this.probed = m.has(date);
    return this.probed;
  }

  /** 연동 상태 한 줄(메인 메뉴) */
  statusRow(): { name: string; live: boolean; detail: string } {
    const name = '조석 예보 (해양조사원)';
    if (!this.key) return { name, live: false, detail: '계산 물때' };
    if (this.probed === null) return { name, live: false, detail: '수집 중' };
    return this.probed ? { name, live: true, detail: '16개 지역' } : { name, live: false, detail: '계산 물때' };
  }

  /** 키가 있어 예보를 부를 수 있는가 */
  get enabled(): boolean { return !!this.key; }

  /** 그 지점의 받은 날 수(연동 상태 표시) */
  daysLoaded(obsCode: string): number { return this.days.get(obsCode)?.size ?? 0; }

  /**
   * 지역 물높이 — 예보가 있으면 예보, 없으면 계산값. 부를 때마다 모자란 날을 뒤에서 받는다(기다리지 않는다).
   */
  levelFor(dataRegion: string, now = Date.now()): TideReading {
    if (this.devLevel01 !== null) {
      const fb = this.fallback(dataRegion, now);
      return { ...fb, level01: this.devLevel01, cm: fb.rangeCm * this.devLevel01, rising: this.devRising ?? fb.rising };
    }
    const st = KHOA_TIDE_STATIONS[dataRegion];
    if (st && this.key) {
      this.ensure(st.obsCode, now);
      const lv = tideLevelAt(this.extremes(st.obsCode, now), now);
      if (lv) return { ...lv, source: 'khoa', stationKo: st.nameKo };
    }
    return this.fallback(dataRegion, now);
  }

  /** 지금 물살 세기(0 ~ 1) · 들물인가 — 앞뒤 10분 물높이의 기울기에서 */
  flowFor(dataRegion: string, now = Date.now()): { flow01: number; flooding: boolean } {
    const a = this.levelFor(dataRegion, now - 600_000), b = this.levelFor(dataRegion, now + 600_000);
    return tideFlowFromLevels(a.cm / 100, b.cm / 100, 1 / 3, Math.max(a.rangeCm, b.rangeCm) / 100);
  }

  private fallback(dataRegion: string, now: number): TideReading {
    try {
      const flow = tideFlowStateAt(new Date(now));
      const info = calculateTideInfo(new Date(now));
      const lv = fallbackTideLevel(dataRegion, tideWaterLevel01(flow), info.currentStrength, flow.nextExtreme === 'high', now + flow.minutesToNextExtreme * 60_000);
      return { ...lv, source: 'calc' };
    } catch {
      return { cm: 0, level01: 0.5, rangeCm: 100, rising: true, nextT: now + 3 * 3600_000, source: 'calc' };
    }
  }

  /** 어제 · 오늘 · 내일 극치를 이어 붙인 목록 */
  private extremes(obsCode: string, now: number): TideExtreme[] {
    const m = this.days.get(obsCode);
    if (!m) return [];
    const out: TideExtreme[] = [];
    for (const d of [-1, 0, 1]) out.push(...(m.get(kstDateKey(now + d * DAY_MS)) ?? []));
    return out.sort((a, b) => a.t - b.t);
  }

  private ensure(obsCode: string, now: number): void {
    let m = this.days.get(obsCode);
    if (!m) { m = new Map(); this.days.set(obsCode, m); }
    if ((this.backoffUntil.get(obsCode) ?? 0) > now) return;
    for (const d of [-1, 0, 1]) {
      const date = kstDateKey(now + d * DAY_MS);
      if (m.has(date)) continue;
      const cached = this.readCache(obsCode, date);
      if (cached) { m.set(date, cached); continue; }
      const k = `${obsCode}|${date}`;
      if (this.pending.has(k)) continue;
      this.pending.add(k);
      void this.fetchDay(obsCode, date).finally(() => this.pending.delete(k));
    }
  }

  private async fetchDay(obsCode: string, date: string): Promise<void> {
    try {
      const url = new URL(ENDPOINT);
      url.searchParams.set('serviceKey', this.key ?? '');   // URLSearchParams가 인코딩한다 — 디코딩된 원본 키
      url.searchParams.set('obsCode', obsCode);
      url.searchParams.set('reqDate', date);
      url.searchParams.set('type', 'json');
      url.searchParams.set('numOfRows', '10');
      url.searchParams.set('pageNo', '1');
      const res = await fetch(url.toString());
      const body = await res.json().catch(() => null) as unknown;
      const rejected = (body as { OpenAPI_ServiceResponse?: { cmmMsgHeader?: { returnAuthMsg?: string; errMsg?: string } } } | null)?.OpenAPI_ServiceResponse?.cmmMsgHeader;
      if (!res.ok || rejected) {
        this.lastError = rejected?.returnAuthMsg ?? rejected?.errMsg ?? `HTTP ${res.status}`;
        this.backoffUntil.set(obsCode, Date.now() + 10 * 60_000);   // 키 거절 · 서버 오류 — 10분 쉰다
        return;
      }
      const ex = parseTideHighLowJson(body);
      if (ex.length === 0) { this.lastError = '빈 응답'; this.backoffUntil.set(obsCode, Date.now() + 10 * 60_000); return; }
      this.lastError = null;
      this.days.get(obsCode)?.set(date, ex);
      this.writeCache(obsCode, date, ex);
    } catch (e) {
      this.lastError = String(e).slice(0, 80);
      this.backoffUntil.set(obsCode, Date.now() + 5 * 60_000);
    }
  }

  private readCache(obsCode: string, date: string): TideExtreme[] | null {
    try {
      const raw = localStorage.getItem(`${CACHE_PREFIX}${obsCode}_${date}`);
      if (!raw) return null;
      const v = JSON.parse(raw) as TideExtreme[];
      return Array.isArray(v) && v.length ? v : null;
    } catch { return null; }
  }

  private writeCache(obsCode: string, date: string, ex: TideExtreme[]): void {
    try {
      localStorage.setItem(`${CACHE_PREFIX}${obsCode}_${date}`, JSON.stringify(ex));
      // 닷새 넘은 날은 지운다
      const old = kstDateKey(Date.now() - 5 * DAY_MS);
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (!k || !k.startsWith(CACHE_PREFIX)) continue;
        const d = k.slice(-8);
        if (/^\d{8}$/.test(d) && d < old) localStorage.removeItem(k);
      }
    } catch { /* 저장 못 함 — 다음에 다시 받는다 */ }
  }
}

/** 380차 — 조석 예보 저장소(싱글톤) */
export const TideForecastStore = new TideForecastStoreImpl();
