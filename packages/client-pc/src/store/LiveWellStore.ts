/**
 * @file LiveWellStore.ts
 * @description 410 살림 저장소 — 살림 바칸(들고 다니는 물통) · 망태기 살림망(한 자리에서 물에 담가 둔다) · 미끼 없이 던진 통발에 맡긴 것.
 *
 * 물과 몸의 규칙은 core `simulation/LiveWell`이 맡고, 여기서는 어느 고기인지(크기표 · 산지)를 uid로 붙여 들고 실제 시간만큼 흘린다.
 *  - 바칸 · 망태기는 놀이 중 1초마다, 던진 통발은 걷을 때 한 번에 흐른다(걷기 전에는 속을 볼 수 없다)
 *  - 410(5) 산 것을 맡겨 발치에 매단 통발은 곁에서 언제든 들여다본다 — 열거나 넣을 때 지금까지 흘린다
 *  - 게임을 꺼 둔 동안은 흐르지 않는다(어창 신선도와 같은 약속)
 */

import {
  addLiveBody, climatologySstC, createLiveWell, emptyLiveWell, fillLiveWell, liveAirMinutes, liveCount, liveLandCondition, liveLoadKg, liveWellBlock,
  hungDepthShare, withParticle, stepLiveWell, sunShare, type LiveBody, type LiveTie, type LiveWellEnv, type LiveWellEvent, type LiveWellKind, type LiveWellState,
} from '@tra/core';
import type { CoolerFishInput } from './CoolerStore.js';
import { ExternalDataStore } from './ExternalDataStore.js';
import { TideForecastStore } from './TideForecastStore.js';

const MIN_MS = 60_000, KST_MS = 9 * 3_600_000;

/** 줄로 묶어 물에 담근 자리 */
export interface HungSpot {
  regionId: string; dataRegion: string;
  /** 줄을 맞춘 때의 수심(m) · 물높이(cm) */
  depthM: number; levelCm: number;
}
export interface LiveWell {
  state: LiveWellState;
  /** uid → 어느 고기인가(어창과 같은 꼴) */
  cargo: Record<string, CoolerFishInput>;
  lastMs: number;
  /** 통발 — 제 발로 든 것을 이미 굴린 때(걷다 놓으면 그 뒤부터 다시 굴린다) */
  seenMs?: number;
  /** 발치에 매단 통발 */
  hung?: HungSpot;
}
/** 물에 담가 둔 살림망(망태기 · 뜸 달린 것) */
export interface PlacedNet extends LiveWell, HungSpot {
  mapId: string;
  /** 줄을 묶은 자리(필드 px) · 망이 잠긴 자리 */
  anchorX: number; anchorY: number; x: number; y: number;
}
export interface LiveWellSaveState { atMs: number; bakkan?: LiveWell; net?: PlacedNet; traps?: Record<string, LiveWell> }

/** 통발에 맡길 산 것 — 어느 통의 누구 */
export interface LiveKeepPick { well: LiveWell; uid: string }

export type LivePutResult = 'ok' | 'dry' | 'full' | 'long' | 'heavy' | 'weak';
/** 못 넣는 까닭 — 짧은 말 */
export const LIVE_PUT_WHY: Readonly<Record<Exclude<LivePutResult, 'ok'>, string>> = {
  dry: '물부터 채워야 한다', full: '더 들어갈 자리가 없다', long: '너무 길어 들어가지 않는다', heavy: '너무 무겁다', weak: '살아 있는 것만 넣는다',
};
const WHY_DEAD: Readonly<Record<string, string>> = {
  air: '숨이 막혀 죽었다', hot: '더운 물에 죽었다', cold: '찬물에 죽었다', crowd: '비좁아 죽었다', ink: '먹물에 죽었다', skin: '상처로 죽었다',
};

/** 지금 그 지역의 바깥 */
export function liveEnvOf(regionId: string, now = Date.now()): LiveWellEnv {
  const k = new Date(now + KST_MS), seaC = ExternalDataStore.getWaterTempC(regionId) ?? climatologySstC(regionId, k.getUTCMonth() + 1, k.getUTCDate());
  const kind = ExternalDataStore.getWeatherKind(regionId);
  return {
    seaC, airC: ExternalDataStore.getKmaWeather(regionId)?.tempC ?? seaC + 2, waveM: ExternalDataStore.getWaveHeightM(regionId) ?? 0.4,
    sun: sunShare(k.getUTCHours() + k.getUTCMinutes() / 60, kind === 'clear' ? 'clear' : kind === 'partly' || kind === 'cloudy' || kind === 'fog' ? 'cloudy' : 'wet'),
  };
}

const newWell = (kind: LiveWellKind, env: LiveWellEnv, now: number): LiveWell => ({ state: createLiveWell(kind, env), cargo: {}, lastMs: now });

class LiveWellStoreImpl {
  private _bakkan: LiveWell | null = null;
  net: PlacedNet | null = null;
  readonly traps = new Map<string, LiveWell>();
  /** 지금 지역(GameState가 주입 — 순환 import 회피) */
  currentRegion: () => string = () => 'gangwon_sokcho';
  /** 담가 둔 망태기가 손 닿는 데 있는가(필드가 매 틀 적는다) */
  netNear = false;
  /** 손 닿는 데 매단 통발(필드가 매 틀 적는다) */
  nearTrap: string | null = null;
  /** 창을 열어 보는 매단 통발 */
  openTrap: string | null = null;
  /** 창을 열어 보는 중 — 기어 나오지 않는다 */
  watching = false;
  /** 창이 읽는 일 · 필드가 띄우는 말 */
  private events: LiveWellEvent[] = [];
  private notes: string[] = [];
  private airWarned = false;

  /** 들고 다니는 살림 바칸(물이 없으면 마른 통) */
  get bakkan(): LiveWell { return (this._bakkan ??= newWell('bakkan', liveEnvOf(this.currentRegion()), Date.now())); }
  get bakkanFilled(): boolean { return !!this._bakkan?.state.filled; }
  bakkanHasContents(): boolean { return this.bakkanFilled; }
  /** 바칸이 짐에 더하는 무게(g) — 물은 절반만 센다(사용자 결정) */
  bakkanWeightG(): number { return this.bakkanFilled ? 10_000 + liveLoadKg(this.bakkan.state) * 1000 : 0; }

  // ── 시간 ──
  private advance(w: LiveWell, env: LiveWellEnv, now: number): LiveWellEvent[] {
    const min = Math.max(0, now - w.lastMs) / MIN_MS;
    w.lastMs = now;
    const names = w.cargo, ev = stepLiveWell(w.state, env, min);
    for (const e of ev) if (e.type !== 'nip' && e.type !== 'ink') this.note(w, e, names);
    // 사라진 몸의 꼬리표를 걷는다
    const left = new Set(w.state.bodies.map((b) => b.uid));
    for (const id of Object.keys(w.cargo)) if (!left.has(id)) delete w.cargo[id];
    return ev;
  }
  private note(w: LiveWell, e: LiveWellEvent, names: Record<string, CoolerFishInput>): void {
    if (w.state.kind === 'trap' && !w.hung) return;   // 던진 통발은 걷을 때 본다
    const who = names[e.uid]?.nameKo ?? '', at = w.state.kind === 'bakkan' ? '살림통' : w.state.kind === 'trap' ? '통발' : '살림망';
    if (e.type === 'dead' && e.why) this.notes.push(`${at}의 ${withParticle(who, '이', '가')} ${WHY_DEAD[e.why] ?? '죽었다'}`);
    else if (e.type === 'escaped') this.notes.push(`${withParticle(who, '이', '가')} 살림통을 넘어 달아났다`);
    else if (e.type === 'eaten' && e.by) this.notes.push(`${withParticle(names[e.by]?.nameKo ?? '', '이', '가')} ${withParticle(who, '을', '를')} 잡아먹었다`);
  }
  /** 바칸 · 담가 둔 망태기를 지금까지 흘린다 */
  sync(now = Date.now()): void {
    if (this._bakkan?.state.filled) {
      const S = this._bakkan.state;
      this.events.push(...this.advance(this._bakkan, { ...liveEnvOf(this.currentRegion(), now), watched: this.watching }, now));
      const low = S.bodies.some((b) => !b.dead && b.cause === 'air');
      if (low && !this.airWarned) this.notes.push('살림통 고기가 물낯에서 헐떡인다');
      this.airWarned = low;
    } else if (this._bakkan) this._bakkan.lastMs = now;
    if (this.net) {
      const was = this.net.state.depth;
      if (!this.netLifted) this.net.state.depth = this.depthOf(this.net, this.net, now);
      if (was >= 0.5 && this.net.state.depth < 0.5 && !this.netLifted) this.notes.push('물이 빠져 살림망이 드러났다');
      this.events.push(...this.advance(this.net, liveEnvOf(this.net.regionId, now), now));
    }
    const open = this.openTrap ? this.traps.get(this.openTrap) : undefined;
    if (open) this.events.push(...this.touchTrap(open, now));
    if (this.events.length > 60) this.events.splice(0, this.events.length - 60);
  }
  /** 지금 잠긴 몫 */
  private depthOf(w: LiveWell, at: HungSpot, now = Date.now()): number {
    const kind = w.state.kind === 'bakkan' ? 'net' : w.state.kind;
    return hungDepthShare(kind, w.state.tie ?? 'quay', at.depthM, (at.levelCm - TideForecastStore.levelFor(at.dataRegion, now).cm) / 100);
  }
  /** 매단 통발을 지금까지 흘린다 */
  private touchTrap(w: LiveWell, now = Date.now()): LiveWellEvent[] {
    if (!w.hung) return [];
    w.state.depth = this.depthOf(w, w.hung, now);
    return this.advance(w, liveEnvOf(w.hung.regionId, now), now);
  }
  /** 창이 가져가는 일(먹물 · 잡아먹힘 …) */
  takeEvents(): LiveWellEvent[] { return this.events.splice(0); }
  /** 화면에 띄울 말 */
  takeNotes(): string[] { return this.notes.splice(0); }
  airMinutes(): number { return liveAirMinutes(this.bakkan.state); }

  // ── 바칸 물 ──
  /** 두레박으로 바닷물을 채운다 · 간다 */
  fill(): void {
    const now = Date.now(); this.sync(now);
    const w = this.bakkan; w.lastMs = now;
    fillLiveWell(w.state, liveEnvOf(this.currentRegion(), now).seaC);
    this.airWarned = false;
  }
  drain(): boolean { return emptyLiveWell(this.bakkan.state); }

  // ── 넣고 꺼내기 ──
  canPut(w: LiveWell, f: { speciesId: string; lengthCm: number; weightG: number }): LivePutResult {
    return liveWellBlock(w.state, { id: f.speciesId, cm: f.lengthCm, g: f.weightG }) ?? 'ok';
  }
  put(w: LiveWell, f: CoolerFishInput, vigor: number): LivePutResult {
    const why = this.canPut(w, f);
    if (why !== 'ok') return why;
    if (w.hung) this.touchTrap(w); else if (w.state.kind !== 'trap') this.sync();
    const { scuff, ...fish } = f, b = addLiveBody(w.state, { id: f.speciesId, cm: f.lengthCm, g: f.weightG, vigor, skin: scuff });
    w.cargo[b.uid] = fish;
    return 'ok';
  }
  body(w: LiveWell, uid: string): LiveBody | undefined { return w.state.bodies.find((b) => b.uid === uid && !b.eaten); }
  /** 꺼낸다 — 지금 신선도와 벗겨진 비늘을 함께 */
  take(w: LiveWell, uid: string): { fish: CoolerFishInput; condition: ReturnType<typeof liveLandCondition>; body: LiveBody } | null {
    const body = this.body(w, uid), fish = w.cargo[uid];
    if (!body || !fish) return null;
    w.state.bodies = w.state.bodies.filter((b) => b !== body);
    delete w.cargo[uid];
    return { fish: { ...fish, ...(body.skin < 99.5 ? { scuff: Math.round(body.skin) } : {}) }, condition: liveLandCondition(body), body };
  }
  /** 산 것 모두(수조로 옮기기 · 통발에 맡기기가 고른다) */
  livingIn(w: LiveWell | null): { uid: string; body: LiveBody; fish: CoolerFishInput }[] {
    return (w?.state.bodies ?? []).filter((b) => !b.dead && w!.cargo[b.uid]).map((body) => ({ uid: body.uid, body, fish: w!.cargo[body.uid]! }));
  }

  // ── 살림망(망태기 · 뜸 달린 것) ──
  netLifted = false;
  hang(kind: 'net' | 'float', tie: LiveTie, at: Omit<PlacedNet, keyof LiveWell | 'levelCm'>): PlacedNet {
    const now = Date.now();
    this.netLifted = false;
    this.net = { ...newWell(kind, liveEnvOf(at.regionId, now), now), ...at, levelCm: TideForecastStore.levelFor(at.dataRegion, now).cm };
    this.net.state.tie = tie;
    this.net.state.depth = this.depthOf(this.net, this.net, now);
    return this.net;
  }
  /** 들어 올리기 · 줄 내리기(내리면 지금 물높이에 다시 맞춘다) */
  liftNet(up: boolean, depthNowM?: number): void {
    const n = this.net; if (!n) return;
    this.sync(); this.netLifted = up;
    if (up) { n.state.depth = 0.32; return; }
    n.levelCm = TideForecastStore.levelFor(n.dataRegion).cm;
    if (depthNowM != null) n.depthM = depthNowM;
    n.state.depth = this.depthOf(n, n);
  }
  /** 망태기를 걷는다 — 안이 비어야 한다 */
  unhang(): boolean { if (!this.net || liveCount(this.net.state)) return false; this.net = null; this.netLifted = false; return true; }

  // ── 통발에 맡긴 것 ──
  /** 고른 것들과 함께 이 한 마리도 통발에 들어가는가 */
  canKeep(picks: Iterable<LiveKeepPick>, next: LiveKeepPick): LivePutResult {
    const w = newWell('trap', liveEnvOf(this.currentRegion()), Date.now());
    for (const { well, uid } of picks) if (well.cargo[uid]) this.put(w, well.cargo[uid]!, 50);
    return next.well.cargo[next.uid] ? this.canPut(w, next.well.cargo[next.uid]!) : 'weak';
  }
  /** 옮겨 담는다. 들어가지 않는 것은 있던 통에 그대로 둔다. at = 발치에 매단 자리(던진 통발은 없다) */
  loadTrap(trapId: string, regionId: string, picks: readonly LiveKeepPick[], at?: Omit<HungSpot, 'levelCm'> & { tie: LiveTie }): number {
    const now = Date.now(), w = newWell('trap', liveEnvOf(regionId, now), now);
    for (const { well, uid } of picks) {
      const fish = well.cargo[uid];
      if (!fish || this.canPut(w, fish) !== 'ok') continue;
      const got = this.take(well, uid);
      if (got) this.put(w, { ...got.fish, scuff: got.body.skin }, got.body.vigor - 6);   // 물 밖을 건너는 동안 조금 지친다
    }
    if (at) { const { tie, ...spot } = at; w.state.tie = tie; w.hung = { ...spot, levelCm: TideForecastStore.levelFor(at.dataRegion, now).cm }; w.state.depth = this.depthOf(w, w.hung, now); }
    this.traps.set(trapId, w);
    return w.state.bodies.length;
  }
  /** 걷을 때 — 맡긴 때부터 지금까지 흘린다. 도중에 든 것은 든 때에 넣는다 */
  settleTrap(w: LiveWell, regionId: string, visitors: { fish: CoolerFishInput; at01: number }[]): void {
    const now = Date.now(), t0 = w.lastMs, env = liveEnvOf(regionId, now);
    for (const v of [...visitors].sort((a, b) => a.at01 - b.at01)) { this.advance(w, env, t0 + (now - t0) * v.at01); this.put(w, v.fish, 85); }
    this.advance(w, env, now);
    w.seenMs = now;
  }

  // ── 세이브 ──
  serialize(): LiveWellSaveState {
    this.sync();
    const copy = <T>(o: T): T => JSON.parse(JSON.stringify(o)) as T;
    return {
      atMs: Date.now(), ...(this._bakkan ? { bakkan: copy(this._bakkan) } : {}), ...(this.net ? { net: copy(this.net) } : {}),
      ...(this.traps.size ? { traps: copy(Object.fromEntries(this.traps)) } : {}),
    };
  }
  deserialize(s: LiveWellSaveState | undefined | null): void {
    this.resetAll();
    if (!s) return;
    const gap = Math.max(0, Date.now() - s.atMs);   // 꺼 둔 동안은 멈춘다
    const wake = <T extends LiveWell>(w: T): T => ({ ...w, lastMs: w.lastMs + gap });
    if (s.bakkan) this._bakkan = wake(s.bakkan);
    if (s.net) this.net = wake(s.net);
    for (const [id, w] of Object.entries(s.traps ?? {})) this.traps.set(id, wake(w));
  }
  resetAll(): void { this._bakkan = null; this.net = null; this.netLifted = false; this.traps.clear(); this.nearTrap = this.openTrap = null; this.events = []; this.notes = []; this.airWarned = false; this.watching = false; }

  /** 하네스 — 그만큼 지난 셈 친다(분) */
  devSkip(min: number): void { for (const w of [this._bakkan, this.net, ...this.traps.values()]) if (w) w.lastMs -= min * MIN_MS; this.sync(); }
}

export const LiveWellStore = new LiveWellStoreImpl();
