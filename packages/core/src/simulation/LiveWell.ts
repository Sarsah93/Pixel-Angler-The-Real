/**
 * @file LiveWell.ts
 * @description 410 살림 — 잡은 것을 산 채로 두는 그릇(살림 바칸 · 망태기 살림망 · 미끼 없이 던진 통발)의 물과 몸.
 *
 * 시간은 실제 분이다(게임 시계 = 실제 시각). 산소는 mg/L로 센다.
 *  - 숨: 조피볼락 351g · 20℃에서 250.7 mg O₂/kg/h(koreascience JAKO200710103499787). 10℃ 오르면 두 배 · 작은 몸일수록 무게당 많이 쉰다
 *  - 바칸: 물 20 L에 든 산소를 나눠 쓴다. 기포기 · 물갈이가 채운다. 물 온도는 기온과 볕을 따라간다
 *  - 망태기 · 통발: 바닷물이 드나들어 산소 · 수온은 바다 그대로. 대신 물결에 쓸려 비늘이 상한다
 *  - 기력(0 ~ 100): 숨 · 수온 · 비좁음 · 상처가 깎고, 편안하면 천천히 돌아온다. 0이면 죽는다
 *
 * 상태는 통째로 저장되는 순수 데이터다(`LiveWellState` · `LiveBody`). 어떤 어획인지(크기표 · 산지 · 성별)는 client가 uid로 붙여 둔다.
 */

import { getFishById } from '../db-schema/FishDatabase.js';
import { trapCatchKind, type TrapCatchKind } from '../rules/TrapHandling.js';

export type LiveWellKind = 'bakkan' | 'net' | 'float' | 'trap';
/** 410(5) 줄을 묶은 자리 — 안벽(계선주) · 갯바위(큰 돌) · 물에 뜬 발판(뗏목 · 부잔교) · 얕은 물가(말뚝) */
export type LiveTie = 'quay' | 'rock' | 'raft' | 'shore';
export type LiveDeathCause = 'air' | 'hot' | 'cold' | 'crowd' | 'ink' | 'skin' | 'eaten';

export interface LiveWellSpec {
  /** 물(L) */ volL: number;
  /** 바닷물이 드나드는가 */ open: boolean;
  /** 물결에 그물코로 쓸리는 몫 */ rub: number;
  /** 바닷물이 한 시간에 바뀌는 횟수(잔잔할 때의 두 배 값) */ flow: number;
  /** 비좁아지는 밀도(g/L) */ roomGL: number;
  /** 들어가는 마릿수 · 가장 긴 몸(cm) · 모두의 무게(kg) */ slots: number; maxCm: number; maxKg: number;
}
export const LIVE_WELLS: Readonly<Record<LiveWellKind, LiveWellSpec>> = Object.freeze({
  bakkan: { volL: 20, open: false, rub: 0, flow: 0, roomGL: 70, slots: 9, maxCm: 45, maxKg: 4 },
  net: { volL: 105, open: true, rub: 0.6, flow: 30, roomGL: 45, slots: 12, maxCm: 60, maxKg: 15 },
  /** 뜸 달린 살림망 — 물낯에 떠 물때와 상관없이 같은 깊이 · 대신 파도를 그대로 탄다(0.6 × 1.3) · 짧아 덜 들어간다 */
  float: { volL: 65, open: true, rub: 0.78, flow: 30, roomGL: 45, slots: 10, maxCm: 50, maxKg: 10 },
  trap: { volL: 75, open: true, rub: 1, flow: 14, roomGL: 45, slots: 9, maxCm: 60, maxKg: 8 },
});

/** 묶은 자리마다 쓸리는 몫 배수(가안) — 벽 · 바위에 부딪고, 뗏목 밑은 비어 있다. 떠 있는 망은 벽에서 떨어져 있어 치지 않는다 */
const TIE_RUB: Readonly<Record<LiveTie, number>> = { quay: 1.3, rock: 1.5, raft: 0.6, shore: 1 };

export interface LiveTraits {
  /** 숨이 가빠지는 산소(mg/L) */ o2: number;
  /** 견디는 수온 */ cold: number; hot: number;
  /** 숨쉬는 양 배수 */ breath: number;
  /** 부레 — 죽으면 뜬다 */ bladder: boolean;
  /** 약한 몸 배수(전갱이 · 청어처럼 비늘이 잘 벗겨지는 것) */ frail: number;
  /** 다른 고기를 쪼는 힘 */ nip: number;
  /** 잡아먹는 것 */ hunts?: 'crab' | 'small';
  /** 껍데기 — 쓸리지 않고 비좁아도 견딘다 */ shell?: boolean;
  ink?: boolean;
  /** 바닥에 붙어 사는 넙적한 몸 */ flat?: boolean;
  /** 뚜껑 없는 통을 기어 나온다 */ climbs?: boolean;
}

const FISH_BASE: LiveTraits = { o2: 2.6, cold: 5, hot: 28, breath: 1, bladder: true, frail: 1, nip: 0 };
const KIND_BASE: Readonly<Record<TrapCatchKind, LiveTraits>> = {
  fish: FISH_BASE,
  eel: { ...FISH_BASE, o2: 1.6, breath: 0.6, hunts: 'small' },
  crab: { ...FISH_BASE, o2: 1.3, cold: 4, hot: 30, breath: 0.4, bladder: false, nip: 0.4, shell: true },
  shrimp: { ...FISH_BASE, o2: 2.6, cold: 1, hot: 24, breath: 0.8, bladder: false, shell: true },
  octopus: { ...FISH_BASE, o2: 3, cold: 7, hot: 27, breath: 1.1, bladder: false, hunts: 'crab', climbs: true },
  cuttle: { ...FISH_BASE, o2: 3.6, cold: 8, hot: 28, breath: 1.5, ink: true, frail: 1.3 },
  snail: { ...FISH_BASE, o2: 1, cold: 4, hot: 29, breath: 0.15, bladder: false, shell: true },
  other: { ...FISH_BASE, o2: 1, cold: 3, hot: 29, breath: 0.12, bladder: false, shell: true },
};
/** 부레가 없어 죽으면 가라앉는 고기(넙치 · 가자미 · 서대 · 쥐노래미 · 쏨뱅이 · 양태) */
const NO_BLADDER = new Set(['flatfish', 'flounder', 'frog_flounder', 'starry_flounder', 'tonguefish', 'fat_greenling', 'greenling', 'scorpionfish', 'bartail_flathead', 'yellowfin_goby', 'sandfish', 'spanish_mackerel', 'chub_mackerel']);
/** 바닥에 붙어 사는 넙적한 고기 — 숨이 적다 */
const FLAT = new Set(['flatfish', 'flounder', 'frog_flounder', 'starry_flounder', 'tonguefish']);
/** 쉬지 않고 헤엄치며 비늘이 쉽게 벗겨지는 고기 — 좁은 물에서 먼저 쓰러진다 */
const RUNNERS = new Set(['horse_mackerel', 'chub_mackerel', 'spanish_mackerel', 'pacific_saury', 'halfbeak', 'round_herring', 'pacific_herring', 'gizzard_shad', 'anchovy', 'yellowtail', 'amberjack', 'greater_amberjack', 'bluefin_tuna', 'bigeye_tuna', 'swordfish', 'striped_marlin', 'hairtail', 'korean_pomfret', 'silver_pomfret']);
const OVER: Readonly<Record<string, Partial<LiveTraits>>> = {
  black_rockfish: { o2: 2.4, hot: 26 },
  filefish: { nip: 0.5 }, black_scraper: { nip: 0.4 },
  grass_puffer: { nip: 1, breath: 0.9 }, tiger_puffer: { nip: 0.8, breath: 0.9 }, yellowfin_puffer: { nip: 0.8, breath: 0.9 },
  portunus_trituberculatus: { cold: 6, nip: 0.35 },
  charybdis_japonica: { nip: 0.5 },
  hagfish: { hunts: undefined, o2: 1 },
};
const SQUIDS = new Set(['squid', 'swordtip_squid', 'flying_squid', 'cuttlefish']);

/** 어종 id → 살림통이 보는 갈래 */
export function liveKindOf(speciesId: string): TrapCatchKind {
  if (SQUIDS.has(speciesId)) return 'cuttle';
  if (speciesId === 'octopus') return 'octopus';
  return trapCatchKind({ creatureId: speciesId, isFishSpecies: !!getFishById(speciesId) });
}

const traitCache = new Map<string, LiveTraits>();
/** 그 생물의 성질 — 갈래 기본값 + 도감의 알맞은 수온 + 종마다 다른 점 */
export function liveTraitsOf(speciesId: string): LiveTraits {
  const hit = traitCache.get(speciesId);
  if (hit) return hit;
  const T: LiveTraits = { ...KIND_BASE[liveKindOf(speciesId)] }, fish = getFishById(speciesId);
  if (fish) { T.cold = Math.min(T.cold, fish.preferredTempC[0] - 5); T.hot = Math.max(24, Math.min(31, fish.preferredTempC[1] + 3)); }
  if (NO_BLADDER.has(speciesId)) T.bladder = false;
  if (FLAT.has(speciesId)) { T.o2 = 1.8; T.breath = 0.6; T.flat = true; }
  if (RUNNERS.has(speciesId)) { T.o2 = 4.2; T.breath = 1.8; T.frail = 1.8; }
  Object.assign(T, OVER[speciesId]);
  traitCache.set(speciesId, T);
  return T;
}

/** 함께 살 수 있나를 가르는 몸 */
export interface LiveShape { id: string; kind: TrapCatchKind; cm: number }
/** a가 b를 잡아먹는가 */
function hunts(a: LiveShape, b: LiveShape): boolean {
  const prey = liveTraitsOf(a.id).hunts;
  return prey === 'crab' ? b.kind === 'crab' && b.cm < a.cm * 1.6 : prey === 'small' && b.kind === 'fish' && b.cm < a.cm * 0.22;
}
/** a가 b를 쪼는가 */
const nips = (a: LiveShape, b: LiveShape): boolean => liveTraitsOf(a.id).nip > 0 && b.id !== a.id && b.kind !== 'octopus' && !liveTraitsOf(b.id).shell;
/** 둘을 한 물에 두면 한쪽이 다친다 */
export const liveClash = (a: LiveShape, b: LiveShape): boolean => hunts(a, b) || hunts(b, a) || nips(a, b) || nips(b, a);

/** 물속 한 마리 */
export interface LiveBody {
  uid: string;
  /** 어종 · 갯것 id */ id: string;
  kind: TrapCatchKind;
  cm: number; g: number;
  /** 기력 0 ~ 100 */ vigor: number;
  /** 비늘 · 살갗 0 ~ 100 */ skin: number;
  dead: boolean;
  /** 죽은 뒤 지난 분 */ deadMin: number;
  why?: LiveDeathCause;
  /** 먹혔다 — 껍데기만 남았다가 사라진다 */ eaten?: boolean;
  /** 먹은 놈의 uid */ by?: string;
  /** 먹는 중(초 — 그림이 줄인다) */ fed?: number;
  inked?: boolean;
  /** 숨 가쁨 0 ~ 1 */ panic: number;
  /** 지금 기력을 깎는 것 */ cause?: LiveDeathCause;
}

/** 저장되는 물의 상태 */
export interface LiveWellState {
  kind: LiveWellKind;
  /** 물이 차 있는가(바칸은 두레박으로 채운다 · 망태기 · 통발은 늘 참) */
  filled: boolean;
  tempC: number; o2: number;
  /** 먹물 0 ~ 1 · 죽은 것이 상한 정도 0 ~ 3 */ ink: number; foul: number;
  bubbler: boolean; lid: boolean;
  /** 묶은 자리(망태기 · 매단 통발) — 던진 통발과 바칸은 없다 */ tie?: LiveTie;
  /** 물에 잠긴 몫 0 ~ 1(망태기 — 들어 올리거나 물이 빠지면 줄어든다) */ depth: number;
  bodies: LiveBody[];
  nextUid: number;
}

/** 그때의 바깥 */
export interface LiveWellEnv {
  seaC: number; airC: number;
  /** 볕 0 ~ 1 */ sun: number;
  waveM: number;
  /** 창을 열어 보고 있다 — 기어 나오지 않는다 */ watched?: boolean;
}

export interface LiveWellEvent { type: 'dead' | 'eaten' | 'nip' | 'ink' | 'escaped'; uid: string; id: string; why?: LiveDeathCause; by?: string }

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

const SAT: readonly (readonly [number, number])[] = [[0, 11.7], [5, 10.3], [10, 9.1], [15, 8.2], [20, 7.5], [25, 6.85], [30, 6.3], [35, 5.8]];
/** 바닷물(염분 33)이 품을 수 있는 산소 mg/L — 찬물일수록 많다 */
export function oxygenSaturation(tempC: number): number {
  if (tempC <= 0) return SAT[0]![1];
  for (let i = 1; i < SAT.length; i++) if (tempC <= SAT[i]![0]) return lerp(SAT[i - 1]![1], SAT[i]![1], (tempC - SAT[i - 1]![0]) / 5);
  return SAT[SAT.length - 1]![1];
}

/** 물낯에서 저절로 녹아드는 산소(시간당 몫) — 뚜껑을 덮으면 반 · 기포기는 훨씬 많다 */
const mixPerHour = (S: LiveWellState): number => 0.35 * (S.lid ? 0.5 : 1) + (S.bubbler ? 6 : 0);

export function createLiveWell(kind: LiveWellKind, env: LiveWellEnv, filled = kind !== 'bakkan'): LiveWellState {
  return { kind, filled, tempC: env.seaC, o2: oxygenSaturation(env.seaC) * 0.95, ink: 0, foul: 0, bubbler: false, lid: false, depth: 1, bodies: [], nextUid: 1 };
}

/** 모두의 무게(kg) */
export const liveLoadKg = (S: LiveWellState): number => S.bodies.reduce((s, b) => s + (b.eaten ? 0 : b.g / 1000), 0);
/** 자리를 차지한 마릿수 */
export const liveCount = (S: LiveWellState): number => S.bodies.filter((b) => !b.eaten).length;

/** 문어는 낚은 것(다리까지 잰 길이)과 갯것(몸통 길이)의 자가 다르다 — 통 속에서는 몸통으로 본다 */
const bodyCm = (kind: TrapCatchKind, cm: number): number => (kind === 'octopus' && cm > 20 ? cm * 0.33 : cm);
/** 도감 길이 → 물속에서 보는 몸 */
export function liveShapeOf(id: string, cm: number): LiveShape {
  const kind = liveKindOf(id);
  return { id, kind, cm: bodyCm(kind, cm) };
}
/** 몸이 접히는 것은 길어도 들어간다 */
export const bendCm = (kind: TrapCatchKind, cm: number): number => (kind === 'eel' ? cm * 0.5 : bodyCm(kind, cm));
/** 못 넣는 까닭(넣을 수 있으면 null) */
export function liveWellBlock(S: LiveWellState, b: { id: string; cm: number; g: number }): 'dry' | 'full' | 'long' | 'heavy' | null {
  const V = LIVE_WELLS[S.kind];
  if (!S.filled) return 'dry';
  if (liveCount(S) >= V.slots) return 'full';
  if (bendCm(liveKindOf(b.id), b.cm) > V.maxCm) return 'long';
  if (liveLoadKg(S) + b.g / 1000 > V.maxKg) return 'heavy';
  return null;
}

/** 물에 넣는다. 넣을 수 있는지는 `liveWellBlock`으로 먼저 본다 */
export function addLiveBody(S: LiveWellState, b: { id: string; cm: number; g: number; vigor: number; skin?: number }): LiveBody {
  const body: LiveBody = { uid: `b${S.nextUid++}`, ...liveShapeOf(b.id, b.cm), g: b.g, vigor: clamp(b.vigor, 1, 100), skin: b.skin ?? 100, dead: false, deadMin: 0, panic: 0 };
  S.bodies.push(body);
  return body;
}

/** 두레박으로 바닷물을 채운다(물갈이도 같다). 물 온도가 크게 다르면 놀란다 */
export function fillLiveWell(S: LiveWellState, seaC: number): void {
  if (LIVE_WELLS[S.kind].open) return;
  const jump = S.filled ? Math.abs(seaC - S.tempC) : 0;
  if (jump > 4) for (const f of S.bodies) if (!f.dead) f.vigor = Math.max(1, f.vigor - (jump - 4) * 3);
  S.filled = true; S.tempC = seaC; S.o2 = oxygenSaturation(seaC) * 0.95; S.ink = 0; S.foul = 0;
}

/** 물을 쏟아 버린다 — 빈 통이라야 한다 */
export function emptyLiveWell(S: LiveWellState): boolean {
  if (LIVE_WELLS[S.kind].open || S.bodies.length) return false;
  S.filled = false; S.ink = 0; S.foul = 0; S.bubbler = false; S.lid = false;
  return true;
}

/** 그 몸이 한 시간에 쓰는 산소(mg) — 물에 남은 것이 적으면 그만큼만 쉰다 */
function breathMgH(S: LiveWellState, f: LiveBody, T: LiveTraits): number {
  const kg = f.g / 1000;
  return kg * 250.7 * T.breath * 2 ** ((S.tempC - 20) / 10) * (0.351 / Math.max(0.005, kg)) ** 0.2 * (1 + 0.5 * f.panic) * clamp(S.o2 / 1.5, 0.05, 1);
}
/** 한 시간에 모두가 쓰는 산소(mg) — 죽은 것이 상하며 먹는 몫까지 */
function useMgH(S: LiveWellState): number {
  let use = S.foul * 200;
  for (const f of S.bodies) if (!f.dead) use += breathMgH(S, f, liveTraitsOf(f.id));
  return use;
}

function die(f: LiveBody, why: LiveDeathCause, out: LiveWellEvent[], by?: string): void {
  f.dead = true; f.vigor = 0; f.why = why; f.deadMin = 0;
  if (why !== 'eaten') out.push({ type: 'dead', uid: f.uid, id: f.id, why });
  else { f.eaten = true; f.by = by; out.push({ type: 'eaten', uid: f.uid, id: f.id, by }); }
}

/** 물 — 산소 · 수온 · 먹물 */
function stepWater(S: LiveWellState, V: LiveWellSpec, env: LiveWellEnv, h: number, litres: number): void {
  const sat = oxygenSaturation(S.tempC), use = useMgH(S);
  if (V.open) {
    S.tempC = env.seaC;
    const swap = 1 - Math.exp(-V.flow * (0.5 + env.waveM) * h);
    S.o2 += (sat * 0.95 - S.o2) * swap - use / litres * h;
    S.ink *= 1 - swap; S.foul *= 1 - swap;
  } else {
    S.tempC += (env.airC - S.tempC) * (1 - Math.exp(-0.25 * h)) + env.sun * (S.lid ? 1 : 3.8) * h;   // 볕 = 물 20 L가 한 시간에 3.8℃
    S.o2 += (sat - S.o2) * (1 - Math.exp(-mixPerHour(S) * h)) - use / litres * h;
  }
  S.o2 = clamp(S.o2, 0, sat);
}

/** 한 몸 — 기력 · 비늘 */
function stepBody(S: LiveWellState, V: LiveWellSpec, f: LiveBody, env: LiveWellEnv, m: number, dens: number, out: LiveWellEvent[]): void {
  const T = liveTraitsOf(f.id), h = m / 60;
  let d = 0, worst = 0, why: LiveDeathCause | undefined;
  const hit = (v: number, w: LiveDeathCause): void => { d -= v; if (v > worst) { worst = v; why = w; } };
  f.panic = clamp(1 - S.o2 / (T.o2 * 1.5), 0, 1);
  if (S.o2 < T.o2) hit(9 * (T.o2 - S.o2) / T.o2 * T.frail, 'air');
  if (S.tempC > T.hot) hit(0.35 * (S.tempC - T.hot) * T.frail, 'hot');
  if (S.tempC < T.cold) hit(0.25 * (T.cold - S.tempC), 'cold');
  if (dens > V.roomGL && !T.shell) hit(0.36 * (dens / V.roomGL - 1) * T.frail, 'crowd');
  if (S.ink > 0.2) hit(1.4 * S.ink * (T.ink ? 0.6 : 1), 'ink');
  if (V.rub && !T.shell) f.skin = Math.max(0, f.skin - V.rub * (S.tie && S.kind !== 'float' ? TIE_RUB[S.tie] : 1) * (0.4 + env.waveM * env.waveM * 14) * h * (1 + dens / 40) * T.frail * (S.depth < 0.5 ? 3 : 1));
  if (f.skin < 55) hit((55 - f.skin) / 55 * 0.35, 'skin');
  if (!worst) d += 0.22 * (f.skin / 100);   // 편안하면 돌아온다(지친 고기가 한두 시간에)
  f.cause = why;
  f.vigor = clamp(f.vigor + d * m, 0, 100);
  if (T.ink && !f.inked && f.vigor < 45) { f.inked = true; S.ink = 1; out.push({ type: 'ink', uid: f.uid, id: f.id }); }
  if (f.vigor <= 0 && why) die(f, why, out);
}

/** 서로 — 잡아먹기 · 쪼기 · 기어 나오기 */
function stepBetween(S: LiveWellState, env: LiveWellEnv, m: number, dens: number, rng: () => number, out: LiveWellEvent[]): void {
  for (const a of S.bodies) {
    if (a.dead) continue;
    const T = liveTraitsOf(a.id);
    if (T.hunts) for (const b of S.bodies) {
      if (b === a || b.eaten) continue;
      if (hunts(a, b) && rng() < m / 9) { die(b, 'eaten', out, a.uid); a.fed = 6; break; }
    }
    if (T.nip && a.vigor > 30) for (const b of S.bodies) {
      if (b.dead || !nips(a, b)) continue;
      if (rng() < m * T.nip * (dens / 90) * (b.vigor < 40 ? 2 : 1) / 10) { b.skin = Math.max(0, b.skin - 7); b.vigor = Math.max(1, b.vigor - 3); out.push({ type: 'nip', uid: b.uid, id: b.id, by: a.uid }); }
    }
  }
  if (S.kind === 'bakkan' && !S.lid && !env.watched) S.bodies = S.bodies.filter((b) => {
    if (b.dead || b.vigor < 30 || !liveTraitsOf(b.id).climbs || rng() >= m / OCTOPUS_CLIMB_MIN) return true;
    out.push({ type: 'escaped', uid: b.uid, id: b.id });
    return false;
  });
}
/** 뚜껑 없는 통에서 문어가 기어 나오기까지 평균(분) */
const OCTOPUS_CLIMB_MIN = 25;
/** 먹힌 껍데기가 남아 있는 시간(분) */
const SHELL_LEFT_MIN = 2;

/** 분을 흘린다(0.25분씩 끊는다). 일어난 일을 돌려준다 */
export function stepLiveWell(S: LiveWellState, env: LiveWellEnv, minutes: number, rng: () => number = Math.random): LiveWellEvent[] {
  const V = LIVE_WELLS[S.kind], out: LiveWellEvent[] = [];
  if (!S.filled) return out;
  if (!S.bodies.length) { idleWater(S, V, env, minutes); return out; }
  for (let left = minutes; left > 1e-6;) {
    const m = Math.min(0.25, left); left -= m;
    const litres = Math.max(1, V.volL * (V.open ? S.depth : 1)), dens = liveLoadKg(S) * 1000 / litres;
    stepWater(S, V, env, m / 60, litres);
    for (const f of S.bodies) if (!f.dead) stepBody(S, V, f, env, m, dens, out);
    stepBetween(S, env, m, dens, rng, out);
    for (const f of S.bodies) if (f.dead) {
      f.deadMin += m;
      if (f.deadMin > 30 && !f.eaten) S.foul = Math.min(3, S.foul + m / 60 * 0.6 * f.g / 500);
    }
    S.bodies = S.bodies.filter((f) => !f.eaten || f.deadMin < SHELL_LEFT_MIN);
  }
  return out;
}

/** 빈 물 — 숨쉬는 것이 없으니 한 번에 흘린다 */
function idleWater(S: LiveWellState, V: LiveWellSpec, env: LiveWellEnv, minutes: number): void {
  const h = minutes / 60;
  if (V.open) { S.tempC = env.seaC; S.o2 = oxygenSaturation(env.seaC) * 0.95; S.ink = 0; S.foul = 0; return; }
  const k = 1 - Math.exp(-0.25 * h), heat = env.sun * (S.lid ? 1 : 3.8);
  S.tempC += (env.airC + heat / 0.25 - S.tempC) * k;
  S.tempC = Math.min(S.tempC, 38);
  S.o2 += (oxygenSaturation(S.tempC) - S.o2) * (1 - Math.exp(-mixPerHour(S) * h));
}

/** 가장 숨이 가쁜 놈의 산소 선(아무도 없으면 0) */
export const liveOxygenNeed = (S: LiveWellState): number => S.bodies.reduce((v, f) => (f.dead ? v : Math.max(v, liveTraitsOf(f.id).o2)), 0);

/** 지금 이대로면 산소가 몇 분 뒤 숨 가쁜 선에 닿나(바칸 · 닿지 않으면 Infinity) */
export function liveAirMinutes(S: LiveWellState): number {
  const V = LIVE_WELLS[S.kind], need = liveOxygenNeed(S);
  if (V.open || !S.filled || !need) return Infinity;
  const sat = oxygenSaturation(S.tempC), use = useMgH(S), mix = mixPerHour(S);
  let o = S.o2;
  for (let t = 0; t < 600; t++) { if (o < need) return t; o += ((sat - o) * mix - use / V.volL) / 60; }
  return Infinity;
}

// ─────────────────────────────────────────────
// 들어갈 때 · 나올 때
// ─────────────────────────────────────────────

/** 갓 낚은 고기의 기력 — 바늘을 삼켰거나 갸프로 찍혔으면 크게 떨어진다 */
export function vigorOnCatch(o: { swallowed?: boolean; gaffed?: boolean; airMin?: number }): number {
  return clamp(88 - (o.swallowed ? 25 : 0) - (o.gaffed ? 50 : 0) - (o.airMin ?? 0) * 6, 5, 100);
}

/** 꺼낼 때의 신선도 — 팔팔하면 활어, 축 늘어졌으면 신선. 죽었으면 지난 시간대로 */
export function liveLandCondition(b: Pick<LiveBody, 'dead' | 'deadMin' | 'vigor'>): 'live' | 'fresh' | 'normal' | 'bad' {
  if (!b.dead) return b.vigor >= 40 ? 'live' : 'fresh';
  return b.deadMin < 60 ? 'fresh' : b.deadMin < 300 ? 'normal' : 'bad';
}

/** 비늘이 벗겨진 고기 값 배수 */
export const scuffSellMult = (skin: number | undefined): number => (skin == null || skin >= 50 ? 1 : skin >= 25 ? 0.9 : 0.8);

/** 매단 그릇의 키(m) — 이만큼 깊어야 다 잠긴다 */
const HUNG_H: Readonly<Record<'net' | 'float' | 'trap', number>> = { net: 0.84, float: 0.52, trap: 0.6 };
/** 줄을 맞출 때 물낯 아래로 내려 두는 여유(m) */
const NET_SLACK_M = 0.3;
/**
 * 410(5) 묶어 담근 것이 잠긴 몫. depthM 담근 자리 수심 · dropM 그 뒤 내려간 물(오르면 음수).
 *  - 바닥에 닿을 만큼 얕아지면 무엇이든 드러난다
 *  - 안벽 · 바위에 묶은 망태기는 줄 길이가 그대로라 물이 빠진 만큼 위가 드러난다(줄을 다시 내린다)
 *  - 뜸 달린 망과 뗏목 · 부잔교에 매단 것은 물과 함께 오르내린다 · 통발은 물이 빠질 것까지 보아 깊이 내린다
 */
export function hungDepthShare(kind: 'net' | 'float' | 'trap', tie: LiveTie, depthM: number, dropM: number): number {
  const drop = Math.max(0, dropM), h = HUNG_H[kind], floor = (depthM - drop) / h;
  const rope = kind === 'net' && tie !== 'raft' ? 1 - Math.max(0, drop - NET_SLACK_M) / h : 1;
  return clamp(Math.min(floor, rope), 0.12, 1);
}

/** 그 시각 · 날씨의 볕 0 ~ 1(KST 시 · 0 ~ 24) */
export function sunShare(hourKst: number, sky: 'clear' | 'cloudy' | 'wet'): number {
  const up = Math.sin(clamp((hourKst - 6.5) / 12, 0, 1) * Math.PI);
  return up * (sky === 'clear' ? 1 : sky === 'cloudy' ? 0.3 : 0.05);
}
