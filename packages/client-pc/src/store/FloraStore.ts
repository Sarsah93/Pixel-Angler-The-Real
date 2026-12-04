/**
 * @file FloraStore.ts
 * @description 356차 — 들꽃 기록(세이브에 남는다 — `GameState` SaveData `flora`).
 *
 * - 꺾은 포기: 「지역|군락|포기」 → 꺾은 때(ms). 다시 필 때(`TUNING.flora.regrowHours`)가 지난 것은 저장할 때 버린다.
 * - 평년과의 기온 차이(℃ · 기후대마다): 시간마다 실측 한 점으로 천천히 따라간다(core `updateWarmthAnomaly`). 가상 날씨면 손대지 않는다.
 * - 비바람: 지역마다 「이때까지 덜 핀다」(ms).
 * - 처음 본 군락: 지역마다 군락 차례 목록(미니맵 · 전체 지도 꽃 표시).
 */
import { TUNING, floraZoneOf, updateWarmthAnomaly, bloomShiftDays, isFloraStorm, type FloraClimateZone } from '@tra/core';

export interface FloraSaveState {
  picked?: Record<string, number>;
  anomaly?: Partial<Record<FloraClimateZone, number>>;
  /** 기후대마다 마지막으로 실측을 받은 시간 칸(1시간) */
  sampled?: Partial<Record<FloraClimateZone, number>>;
  storm?: Record<string, number>;
  found?: Record<string, number[]>;
  /** 356 C — 꺾어 본 꽃 종(칭호 · 도감) */
  seen?: string[];
  /** 356 C — 책 사이에 끼운 꽃(다 마르는 때 ms) */
  pressing?: { sp: string; readyAt: number }[];
  /** 356 C — 압화를 만들어 본 꽃 종(도감 「들풀」 칸 그림이 압화로) */
  pressed?: string[];
}

/** 책 사이에 한 번에 끼울 수 있는 꽃 수 · 다 마르는 데 걸리는 시간(실제 하루 — 사용자 결정) */
export const PRESS_SLOTS = 4;
export const PRESS_HOURS = 24;

const HOUR = 3_600_000;

class FloraStoreImpl {
  private picked = new Map<string, number>();
  private anomaly = new Map<FloraClimateZone, number>();
  private sampled = new Map<FloraClimateZone, number>();
  private storm = new Map<string, number>();
  private found = new Map<string, Set<number>>();
  private seen = new Set<string>();
  private pressing: { sp: string; readyAt: number }[] = [];
  private pressed = new Set<string>();

  /** 356 C — 압화를 꺼낸 꽃 종(도감 칸이 압화 그림으로 채워진다) */
  markPressed(sp: string): void { this.pressed.add(sp); }
  hasPressed(sp: string): boolean { return this.pressed.has(sp); }

  /** 356 C — 꺾은 꽃 종을 적는다 — 처음이면 true(칭호 · 도감) */
  markSeen(sp: string): boolean { if (this.seen.has(sp)) return false; this.seen.add(sp); return true; }
  seenCount(): number { return this.seen.size; }
  hasSeen(sp: string): boolean { return this.seen.has(sp); }

  /** 356 C — 책 사이의 꽃 */
  pressList(): readonly { sp: string; readyAt: number }[] { return this.pressing; }
  /** 끼운다 — 자리가 없으면 false */
  press(sp: string, now = Date.now()): boolean {
    if (this.pressing.length >= PRESS_SLOTS) return false;
    this.pressing.push({ sp, readyAt: now + PRESS_HOURS * 3_600_000 });
    return true;
  }
  /** 다 마른 꽃을 꺼낸다(종 id 목록) */
  takeReady(now = Date.now()): string[] {
    const ready = this.pressing.filter((p) => p.readyAt <= now).map((p) => p.sp);
    this.pressing = this.pressing.filter((p) => p.readyAt > now);
    return ready;
  }
  /** 꺼내지 못한 꽃을 다시 넣는다(가방이 찼을 때) */
  unTake(sps: string[], now = Date.now()): void { for (const sp of sps) this.pressing.push({ sp, readyAt: now }); }

  /** 포기 열쇠 */
  plantKey(regionId: string, clusterIdx: number, plantIdx: number): string { return `${regionId}|${clusterIdx}|${plantIdx}`; }

  pickedAt(key: string): number | undefined { return this.picked.get(key); }
  markPicked(key: string, now = Date.now()): void { this.picked.set(key, now); }

  /** 그 지역의 개화 앞뒤(날) */
  shiftDays(regionId: string): number { return bloomShiftDays(this.anomaly.get(floraZoneOf(regionId)) ?? 0); }
  /** 평년과의 차이(℃ — dev · 검증) */
  anomalyC(regionId: string): number { return this.anomaly.get(floraZoneOf(regionId)) ?? 0; }
  /** dev — 차이를 바로 넣는다 */
  devSetAnomaly(regionId: string, c: number): void { this.anomaly.set(floraZoneOf(regionId), c); }

  /** 비바람 뒤인가 */
  stormy(regionId: string, now = Date.now()): boolean { return (this.storm.get(regionId) ?? 0) > now; }
  /** dev — 비바람을 건다 · 걷는다 */
  devSetStorm(regionId: string, on: boolean, now = Date.now()): void {
    if (on) this.storm.set(regionId, now + TUNING.flora.stormHours * HOUR); else this.storm.delete(regionId);
  }

  /**
   * 실측 한 점(기상청 실황 — 가상 날씨는 넘기지 않는다). 기온은 기후대마다 한 시간에 한 번만 셈한다.
   * 큰비 · 센 바람이면 그 지역에 `stormHours` 동안 덜 핀다.
   */
  sample(regionId: string, airC: number | undefined, rainMm: number | undefined, windMs: number | undefined, now = Date.now()): void {
    const zone = floraZoneOf(regionId);
    const slot = Math.floor(now / HOUR);
    if (airC !== undefined && Number.isFinite(airC) && this.sampled.get(zone) !== slot) {
      this.sampled.set(zone, slot);
      this.anomaly.set(zone, updateWarmthAnomaly(this.anomaly.get(zone) ?? 0, airC, zone, now));
    }
    if (isFloraStorm(rainMm, windMs)) {
      const until = now + TUNING.flora.stormHours * HOUR;
      if (until > (this.storm.get(regionId) ?? 0)) this.storm.set(regionId, until);
    }
  }

  isFound(regionId: string, idx: number): boolean { return this.found.get(regionId)?.has(idx) ?? false; }
  /** 처음 본 군락이면 true */
  markFound(regionId: string, idx: number): boolean {
    let s = this.found.get(regionId);
    if (!s) this.found.set(regionId, (s = new Set()));
    if (s.has(idx)) return false;
    s.add(idx);
    return true;
  }
  foundIn(regionId: string): number[] { return [...(this.found.get(regionId) ?? [])]; }

  serialize(now = Date.now()): FloraSaveState {
    const keep = TUNING.flora.regrowHours * HOUR;
    const picked: Record<string, number> = {};
    for (const [k, t] of this.picked) if (now - t < keep) picked[k] = t;
    const storm: Record<string, number> = {};
    for (const [k, t] of this.storm) if (t > now) storm[k] = t;
    const found: Record<string, number[]> = {};
    for (const [k, s] of this.found) if (s.size) found[k] = [...s];
    return { picked, anomaly: Object.fromEntries(this.anomaly), sampled: Object.fromEntries(this.sampled), storm, found, seen: [...this.seen], pressing: this.pressing.slice(), pressed: [...this.pressed] };
  }

  deserialize(st: FloraSaveState | undefined): void {
    this.reset();
    if (!st) return;
    for (const [k, t] of Object.entries(st.picked ?? {})) if (typeof t === 'number') this.picked.set(k, t);
    for (const [k, v] of Object.entries(st.anomaly ?? {})) if (typeof v === 'number' && Number.isFinite(v)) this.anomaly.set(k as FloraClimateZone, v);
    for (const [k, v] of Object.entries(st.sampled ?? {})) if (typeof v === 'number') this.sampled.set(k as FloraClimateZone, v);
    for (const [k, t] of Object.entries(st.storm ?? {})) if (typeof t === 'number') this.storm.set(k, t);
    for (const [k, a] of Object.entries(st.found ?? {})) if (Array.isArray(a)) this.found.set(k, new Set(a.filter((n) => typeof n === 'number')));
    for (const sp of st.seen ?? []) if (typeof sp === 'string') this.seen.add(sp);
    for (const sp of st.pressed ?? []) if (typeof sp === 'string') this.pressed.add(sp);
    for (const p of st.pressing ?? []) if (p && typeof p.sp === 'string' && typeof p.readyAt === 'number') this.pressing.push({ sp: p.sp, readyAt: p.readyAt });
  }

  reset(): void {
    this.picked.clear(); this.anomaly.clear(); this.sampled.clear(); this.storm.clear(); this.found.clear(); this.seen.clear(); this.pressing = []; this.pressed.clear();
  }
}

export const FloraStore = new FloraStoreImpl();

// dev 하네스용 (verify-render 스킬 — 하네스의 import는 게임과 다른 모듈 인스턴스를 잡을 수 있다)
if (import.meta.env?.DEV) {
  (globalThis as unknown as { __FLORA?: unknown }).__FLORA = FloraStore;
}
