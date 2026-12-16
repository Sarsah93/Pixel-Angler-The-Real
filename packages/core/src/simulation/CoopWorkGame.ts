/**
 * @file CoopWorkGame.ts
 * @description 389차 — 어촌계 공동작업 손놀림 놀이 판정(양망 보조 · 걸린 것 떼기 · 미역 고르기).
 *
 * 사용자 지시(388 답 10): 「메인부터 실제 행동(양망 보조, 미역 정리) 하게 하고, 연출로도 넣어야 해.
 *  단순 클릭만으로 스토리를 읽는 단순 전개하면 흥미가 매우 떨어져.」 · 389 「M1-10 세 가지 다 진행해줘」.
 *
 * 세 판을 차례로 한다. 판정은 여기(순수 함수 · 시드 난수), 그림 · 입력은 client `ui/CoopWorkPanel.ts`.
 *  - **양망 보조(haul)** — 앞사람이 당기는 박자에 맞춰 누른다. 앞사람은 당기기 전에 몸을 뒤로 젖힌다(예고).
 *    박자 밖에서 누르면 혼자 세게 당긴 것 — 그물이 팽팽해지고, 넘치면 그물코가 터진다(계장 말 「혼자 세게 당기면 그물 찢어진다」).
 *    놓친 박자는 그물이 처진다. 너울이 오면 한 박자가 길어진다(앞사람이 기다린다).
 *  - **걸린 것 떼기(pick)** — 올라온 그물에 걸린 고기 · 게 · 미역 덩이 · 쓰레기를 누르고 있어 빼낸다.
 *    누른 채 손을 홱 잡아채면 빨리 빠지지만 그물코가 터지고 고기가 상한다(「서두르지 마」). 게는 오래 걸린다.
 *  - **미역 고르기(sort)** — 판에 놓인 미역을 상품 · 하품 · 버림 상자로 나눈다.
 *    상품 = 길고 검푸르고 구멍 없음 · 버림 = 누렇게 삭았거나 미역이 아님 · 나머지 하품.
 *
 * 점수는 판마다 0~1, 세 판 평균으로 등급(잘함 · 보통 · 서툶) — 품삯 배율과 끝난 뒤 대사가 갈린다.
 * 참여 자체가 목표다(M1-10 「공동작업 1회 참여」) — 서툴러도 목표는 닫힌다.
 */

export type CoopStageKind = 'haul' | 'pick' | 'sort';
export type CoopGrade = 'good' | 'ok' | 'poor';

/** 세 판의 차례 */
export const COOP_STAGES: readonly CoopStageKind[] = ['haul', 'pick', 'sort'];

/** 매 프레임 입력 */
export interface CoopInput {
  /** 이번 프레임에 막 눌렀다 */
  press: boolean;
  /** 누르고 있다 */
  hold: boolean;
  /** 손 자리(판 0~1) */
  aimX: number;
  aimY: number;
  /** 미역 고르기 — 이번 프레임에 지금 미역을 넣은 상자(0 상품 · 1 하품 · 2 버림) */
  drop?: 0 | 1 | 2;
}

/** 수치 — 「집중하면 잘함」 기준(388 일감 품삯 25,000원 × 배율) */
export const COOP_GAME = {
  haul: {
    beats: 14,
    /** 앞사람 박자 간격(ms) — 시작은 느리게, 손이 붙으면 조금씩 빠르게 */
    periodMs: [1400, 1050] as [number, number],
    /** 너울 박자 — 이만큼 길어진다(앞사람이 물을 기다린다) */
    swellExtraMs: 520,
    /** 너울이 오는 박자 간격 */
    swellEvery: [4, 6] as [number, number],
    /** 첫 박자 전 숨 고르기 */
    leadMs: 1800,
    /** 박자 안(±ms) · 딱 맞음(±ms) */
    windowMs: 190,
    perfectMs: 75,
    /** 앞사람이 몸을 젖히기 시작하는 때(박자 전 ms) */
    tellMs: 480,
    /** 박자 밖 누름 하나의 팽팽함 · 박자 하나마다 풀림 */
    strainPerExtra: 0.38,
    strainRelax: 0.22,
    /** 놓친 박자 하나의 처짐 */
    slackPerMiss: 0.34,
  },
  pick: {
    limitMs: 30000,
    /** 걸린 것 — 종류별 수 */
    counts: { fish: 3, crab: 1, weed: 2, trash: 1 } as Record<PickKind, number>,
    /** 누르고 있어 빼는 데 걸리는 시간(ms) */
    holdMs: { fish: 1100, crab: 1700, weed: 650, trash: 750 } as Record<PickKind, number>,
    /** 손이 닿는 반경(판 0~1 — 가로 기준) */
    reachR: 0.06,
    /** 이 빠르기(판/초)를 넘겨 누른 채 움직이면 잡아챈 것 */
    yankSpeed: 1.6,
    /** 손이 벗어나면 진행이 줄어드는 빠르기(초당) */
    decayPerSec: 0.9,
  },
  sort: {
    limitMs: 42000,
    /** 상품 · 하품 · 버림 수 */
    mix: [5, 4, 3] as [number, number, number],
  },
  /** 등급 경계 · 품삯 배율 */
  gradeGood: 0.72,
  gradeOk: 0.42,
  wageMult: { good: 1.2, ok: 1, poor: 0.7 } as Record<CoopGrade, number>,
} as const;

// ───────────── 양망 보조 ─────────────

export type HaulVerdict = 'perfect' | 'good' | 'miss' | 'extra' | 'tear';

export interface HaulState {
  /** 앞사람이 당기는 때(ms) */
  beats: number[];
  /** 너울 박자인가(그 박자 앞이 길다) */
  swell: boolean[];
  /** 박자마다 판정(null = 아직) */
  judged: (HaulVerdict | null)[];
  hits: number;
  perfects: number;
  misses: number;
  /** 박자 밖 누름 */
  extras: number;
  /** 그물코 터짐 */
  tears: number;
  /** 팽팽함 0~1(넘치면 터진다) */
  strain: number;
  /** 처짐 0~1 */
  slack: number;
  /** 끌어올린 양 0~1 */
  hauled: number;
  /** 마지막 판정(그림 · 소리) */
  last?: { verdict: HaulVerdict; at: number; beat: number };
}

/** 앞사람 박자표 — 시작은 느리게 · 너울 박자는 길게 */
function haulBeats(rng: () => number): { beats: number[]; swell: boolean[] } {
  const H = COOP_GAME.haul;
  const beats: number[] = [];
  const swell: boolean[] = [];
  let t = H.leadMs;
  let nextSwell = Math.round(H.swellEvery[0] + rng() * (H.swellEvery[1] - H.swellEvery[0]));
  for (let i = 0; i < H.beats; i++) {
    const k = i / Math.max(1, H.beats - 1);
    const period = H.periodMs[0] + (H.periodMs[1] - H.periodMs[0]) * k;
    const isSwell = i > 0 && i === nextSwell;
    if (i > 0) t += period + (rng() - 0.5) * 90 + (isSwell ? H.swellExtraMs : 0);
    if (isSwell) nextSwell += Math.round(H.swellEvery[0] + rng() * (H.swellEvery[1] - H.swellEvery[0]));
    beats.push(Math.round(t));
    swell.push(isSwell);
  }
  return { beats, swell };
}

/** 앞사람 몸 젖힘 0~1(박자 전 `tellMs` 동안 뒤로 · 박자 뒤 250ms 동안 돌아옴) — 그림용 */
export function haulLean(s: HaulState, t: number): number {
  const H = COOP_GAME.haul;
  for (const b of s.beats) {
    if (t >= b - H.tellMs && t < b) return (t - (b - H.tellMs)) / H.tellMs;
    if (t >= b && t < b + 250) return 1 - (t - b) / 250;
  }
  return 0;
}

function stepHaul(st: CoopStageState, s: HaulState, input: CoopInput): void {
  const H = COOP_GAME.haul;
  const t = st.t;
  // 지나간 박자 — 놓침
  for (let i = 0; i < s.beats.length; i++) {
    if (s.judged[i] === null && t > s.beats[i]! + H.windowMs) {
      s.judged[i] = 'miss';
      s.misses++;
      s.slack = Math.min(1, s.slack + H.slackPerMiss);
      s.strain = Math.max(0, s.strain - H.strainRelax);
      s.last = { verdict: 'miss', at: t, beat: i };
    }
  }
  if (input.press) {
    let best = -1, bestD = Infinity;
    for (let i = 0; i < s.beats.length; i++) {
      if (s.judged[i] !== null) continue;
      const d = Math.abs(t - s.beats[i]!);
      if (d < bestD) { bestD = d; best = i; }
    }
    if (best >= 0 && bestD <= H.windowMs) {
      const perfect = bestD <= H.perfectMs;
      s.judged[best] = perfect ? 'perfect' : 'good';
      s.hits++;
      if (perfect) s.perfects++;
      s.hauled = Math.min(1, s.hits / s.beats.length);
      s.slack = Math.max(0, s.slack - 0.5);
      s.strain = Math.max(0, s.strain - H.strainRelax);
      s.last = { verdict: perfect ? 'perfect' : 'good', at: t, beat: best };
    } else {
      // 혼자 세게 당겼다 — 팽팽해지고, 넘치면 그물코가 터진다
      s.extras++;
      s.strain += H.strainPerExtra;
      if (s.strain >= 1) {
        s.tears++;
        s.strain = 0.35;
        s.last = { verdict: 'tear', at: t, beat: -1 };
      } else s.last = { verdict: 'extra', at: t, beat: -1 };
    }
  }
  if (s.judged.every((j) => j !== null) && t > s.beats[s.beats.length - 1]! + 600) st.status = 'done';
}

function haulScore(s: HaulState): number {
  const n = s.beats.length;
  // 맞춘 박자가 바탕 · 딱 맞음은 조금 더(다 딱 맞혀야 1점) · 그물코가 터지면 크게 · 박자 밖 누름은 조금씩 깎는다
  return clamp01((s.hits + 0.15 * s.perfects) / (n * 1.15) - 0.1 * s.tears - 0.02 * Math.max(0, s.extras - s.tears * 3));
}

// ───────────── 걸린 것 떼기 ─────────────

export type PickKind = 'fish' | 'crab' | 'weed' | 'trash';

export interface PickItem {
  kind: PickKind;
  /** 판 위 자리(0~1) */
  x: number;
  y: number;
  /** 0~1 */
  progress: number;
  /** 빠졌다 */
  out: boolean;
  /** 잡아채서 뺐다(그물코 터짐 · 고기 상함) */
  yanked: boolean;
  /** 그림 변형(같은 종류 안에서) */
  variant: number;
}

export interface PickState {
  items: PickItem[];
  /** 지금 손 아래 있는 것(없으면 -1) */
  under: number;
  /** 그물코 터짐 */
  tears: number;
  /** 지난 프레임 손 자리 */
  px: number;
  py: number;
  last?: { idx: number; at: number; yanked: boolean };
}

function makePick(rng: () => number): PickState {
  const P = COOP_GAME.pick;
  const items: PickItem[] = [];
  const kinds: PickKind[] = [];
  for (const k of ['fish', 'crab', 'weed', 'trash'] as PickKind[]) for (let i = 0; i < P.counts[k]; i++) kinds.push(k);
  // 그물 위에 겹치지 않게 흩는다(가로 0.1~0.9 · 세로 0.2~0.85)
  for (const kind of kinds) {
    let x = 0.5, y = 0.5;
    for (let tries = 0; tries < 40; tries++) {
      x = 0.1 + rng() * 0.8;
      y = 0.22 + rng() * 0.6;
      if (items.every((o) => Math.hypot(o.x - x, (o.y - y) * 0.45) > 0.14)) break;
    }
    items.push({ kind, x, y, progress: 0, out: false, yanked: false, variant: Math.floor(rng() * 3) });
  }
  return { items, under: -1, tears: 0, px: 0.5, py: 0.5 };
}

function stepPick(st: CoopStageState, s: PickState, input: CoopInput, dtMs: number): void {
  const P = COOP_GAME.pick;
  const dt = Math.max(1, dtMs) / 1000;
  const speed = Math.hypot(input.aimX - s.px, (input.aimY - s.py) * 0.45) / dt;
  s.px = input.aimX; s.py = input.aimY;
  let under = -1, bestD: number = P.reachR;
  s.items.forEach((it, i) => {
    if (it.out) return;
    const d = Math.hypot(it.x - input.aimX, (it.y - input.aimY) * 0.45);
    if (d <= bestD) { bestD = d; under = i; }
  });
  s.under = under;
  for (let i = 0; i < s.items.length; i++) {
    const it = s.items[i]!;
    if (it.out) continue;
    if (i === under && input.hold) {
      if (it.progress > 0.05 && speed > P.yankSpeed) {
        // 홱 잡아챘다 — 빨리 빠지지만 그물코가 터진다
        it.out = true; it.yanked = true; it.progress = 1;
        s.tears++;
        s.last = { idx: i, at: st.t, yanked: true };
        continue;
      }
      it.progress = Math.min(1, it.progress + dtMs / P.holdMs[it.kind]);
      if (it.progress >= 1) { it.out = true; s.last = { idx: i, at: st.t, yanked: false }; }
    } else if (it.progress > 0) {
      it.progress = Math.max(0, it.progress - P.decayPerSec * dt);
    }
  }
  if (s.items.every((it) => it.out)) st.status = 'done';
  else if (st.t >= P.limitMs) st.status = 'done';
}

function pickScore(s: PickState): number {
  const n = s.items.length;
  let v = 0;
  for (const it of s.items) if (it.out) v += it.yanked ? 0.35 : 1;
  return clamp01(v / n);
}

// ───────────── 미역 고르기 ─────────────

export type SeaweedTone = 'dark' | 'olive' | 'pale';
export type SeaweedJunk = 'stone' | 'rope' | null;

export interface SeaweedPiece {
  /** 길이(cm) */
  lenCm: number;
  tone: SeaweedTone;
  /** 구멍 · 찢김 */
  holes: number;
  /** 미역이 아닌 것 */
  junk: SeaweedJunk;
  /** 맞는 상자 */
  crate: 0 | 1 | 2;
  /** 넣은 상자(아직이면 null) */
  put: 0 | 1 | 2 | null;
  variant: number;
}

export interface SortState {
  pieces: SeaweedPiece[];
  /** 지금 판에 놓인 것 */
  idx: number;
  right: number;
  wrong: number;
  last?: { idx: number; at: number; ok: boolean };
}

/** 맞는 상자 — 상품 = 길고(55cm 이상) 검푸르고 구멍 없음 · 버림 = 누렇게 삭았거나 미역이 아님 · 나머지 하품 */
export function seaweedCrate(p: Pick<SeaweedPiece, 'lenCm' | 'tone' | 'holes' | 'junk'>): 0 | 1 | 2 {
  if (p.junk || p.tone === 'pale') return 2;
  if (p.lenCm >= 55 && p.holes === 0 && p.tone === 'dark') return 0;
  return 1;
}

function makeSort(rng: () => number): SortState {
  const [nGood, nLow, nBad] = COOP_GAME.sort.mix;
  const pieces: SeaweedPiece[] = [];
  const v = () => Math.floor(rng() * 3);
  for (let i = 0; i < nGood; i++) pieces.push({ lenCm: 58 + Math.round(rng() * 30), tone: 'dark', holes: 0, junk: null, crate: 0, put: null, variant: v() });
  for (let i = 0; i < nLow; i++) {
    // 하품은 셋 중 하나 — 짧다 · 구멍 · 물이 빠진 빛
    const why = i % 3;
    pieces.push({
      lenCm: why === 0 ? 28 + Math.round(rng() * 20) : 58 + Math.round(rng() * 25),
      tone: why === 2 ? 'olive' : 'dark',
      holes: why === 1 ? 1 + Math.floor(rng() * 3) : 0,
      junk: null, crate: 1, put: null, variant: v(),
    });
  }
  for (let i = 0; i < nBad; i++) {
    const junk: SeaweedJunk = i === 0 ? (rng() < 0.5 ? 'stone' : 'rope') : null;
    pieces.push({ lenCm: 30 + Math.round(rng() * 40), tone: junk ? 'dark' : 'pale', holes: junk ? 0 : Math.floor(rng() * 2), junk, crate: 2, put: null, variant: v() });
  }
  for (const p of pieces) p.crate = seaweedCrate(p);
  // 섞기(피셔-예이츠) — 첫 셋은 상품 · 하품 · 버림 하나씩(가이드가 하나씩 짚는다)
  for (let i = pieces.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pieces[i], pieces[j]] = [pieces[j]!, pieces[i]!];
  }
  for (const want of [0, 1, 2] as const) {
    const k = pieces.findIndex((p, i) => i >= want && p.crate === want);
    if (k > want) [pieces[want], pieces[k]] = [pieces[k]!, pieces[want]!];
  }
  return { pieces, idx: 0, right: 0, wrong: 0 };
}

function stepSort(st: CoopStageState, s: SortState, input: CoopInput): void {
  if (input.drop !== undefined && s.idx < s.pieces.length) {
    const p = s.pieces[s.idx]!;
    p.put = input.drop;
    const ok = p.put === p.crate;
    if (ok) s.right++; else s.wrong++;
    s.last = { idx: s.idx, at: st.t, ok };
    s.idx++;
  }
  if (s.idx >= s.pieces.length || st.t >= COOP_GAME.sort.limitMs) st.status = 'done';
}

function sortScore(s: SortState): number {
  return clamp01(s.right / s.pieces.length);
}

// ───────────── 공통 ─────────────

export interface CoopStageState {
  kind: CoopStageKind;
  /** 지난 시간(ms) */
  t: number;
  /** 제한 시간(ms — 양망은 박자표 끝) */
  limitMs: number;
  status: 'play' | 'done';
  haul?: HaulState;
  pick?: PickState;
  sort?: SortState;
}

export function createCoopStage(kind: CoopStageKind, rng: () => number): CoopStageState {
  if (kind === 'haul') {
    const { beats, swell } = haulBeats(rng);
    return {
      kind, t: 0, limitMs: beats[beats.length - 1]! + 600, status: 'play',
      haul: { beats, swell, judged: beats.map(() => null), hits: 0, perfects: 0, misses: 0, extras: 0, tears: 0, strain: 0, slack: 0, hauled: 0 },
    };
  }
  if (kind === 'pick') return { kind, t: 0, limitMs: COOP_GAME.pick.limitMs, status: 'play', pick: makePick(rng) };
  return { kind, t: 0, limitMs: COOP_GAME.sort.limitMs, status: 'play', sort: makeSort(rng) };
}

/** 한 프레임 — 상태를 고쳐 그대로 돌려준다 */
export function stepCoopStage(st: CoopStageState, input: CoopInput, dtMs: number): CoopStageState {
  if (st.status !== 'play') return st;
  st.t += dtMs;
  if (st.haul) stepHaul(st, st.haul, input);
  else if (st.pick) stepPick(st, st.pick, input, dtMs);
  else if (st.sort) stepSort(st, st.sort, input);
  return st;
}

/** 판 점수 0~1 */
export function coopStageScore(st: CoopStageState): number {
  if (st.haul) return haulScore(st.haul);
  if (st.pick) return pickScore(st.pick);
  if (st.sort) return sortScore(st.sort);
  return 0;
}

/** 세 판 평균 → 등급 */
export function coopGrade(scores: readonly number[]): CoopGrade {
  const avg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
  if (avg >= COOP_GAME.gradeGood) return 'good';
  if (avg >= COOP_GAME.gradeOk) return 'ok';
  return 'poor';
}

export function coopWageMult(g: CoopGrade): number { return COOP_GAME.wageMult[g]; }

function clamp01(v: number): number { return Math.max(0, Math.min(1, v)); }
