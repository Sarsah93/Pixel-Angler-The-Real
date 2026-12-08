/**
 * @file RetrieveTension.ts
 * @description 371(3) 회수할 때 줄 장력과 초릿대 처짐 — 물고기가 물지 않아도 채비 저항이 대 끝을 당긴다
 *
 * 사용자 요청(371(3)): 「회수 릴링할 때 실제로, 순수 찌 무게나 채비 무게 등으로 인해 초릿대가 앞으로 살짝 구부러지면서 까딱까딱하면서 오거든 …
 * 채비 무게마다 다르게 구부러지게 해서 동적인 연출」 · 결정 「물리 기반」 · 까딱 원인 넷(핸들 주기 · 루어 떨림 · 바닥 봉돌 덜컥 · 파도 · 들어 올림).
 *
 * 장력(gf — 그램힘)
 *  - 물저항  D = ½ ρ C_d A v² (바닷물 ρ 1025 kg/m³) — 찌 · 루어 · 물속 채비
 *  - 바닥 끌기  μ × 수중 무게(납 · 쇠 = 공기 무게 × (1 − 1.025 / 11.3)) — 모래 0.45 · 자갈 0.6 · 바위 0.7 · 펄 0.35
 *  - 공중(물에서 들어 올림) = 공기 무게 그대로
 *  - 까딱: 핸들 한 바퀴마다 감는 힘이 오르내림(±12%) · 루어 떨림(종류마다 주파수) · 바닥 덜컥(자갈 · 바위 — 걸렸다 풀림) · 파도에 찌가 오르내림(실측 파고)
 *
 * 대 처짐(대 길이 대비) — 적합 채비 무게 상한(`loadG[1]`)이 대 끝의 무르기다. 쓰임마다 휨새(끝 몇 할이 휘나)가 다르다.
 * *  - frac = 0.12 × (1 − e^(−T / F)) · F = 적합 상한 × 쓰임 배수(무른 찌낚시대 2.2 ~ 뻣뻣한 구멍치기대 3.2)
 *  - 휨새 p — 대 위 점(손 0 → 끝 1)의 처짐 = frac × t^p (갯바위 찌낚시대 2.0 레귤러 · 원투 2.6 · 루어 3.0 패스트)
 * 순수 함수 — 시간(초)을 받아 같은 입력이면 같은 값(바닥 덜컥도 시각 해시로).
 */
import type { RodUse } from '../types/RodItem.js';

export type RetrieveRigKind = 'float' | 'sinker' | 'lure' | 'bare';
/** 채비가 지금 있는 곳 — 수면 · 물속 · 바닥 · 공중(들어 올림) · 땅 위 */
export type RetrieveMedium = 'surface' | 'midwater' | 'bottom' | 'air' | 'ground';
export type RetrieveBottom = 'sand' | 'gravel' | 'rock' | 'mud';
/** 루어 떨림 종류 */
export type LureWobble = 'minnow' | 'vib' | 'metal' | 'soft' | 'egi' | 'none';

export interface RetrieveTensionInput {
  kind: RetrieveRigKind;
  /** 채비 공기 무게(g) — 봉돌 · 바늘 · 미끼 · 루어(찌 몸은 뺌) */
  rigWeightG: number;
  /** 찌 부력(g) — 찌 크기 어림에 쓴다(없으면 0) */
  floatBuoyG: number;
  medium: RetrieveMedium;
  bottom: RetrieveBottom;
  wobble: LureWobble;
  /** 감는 속도(m/s) */
  speedMps: number;
  /** 시각(초) */
  tSec: number;
  /** 핸들 회전수(Hz) */
  crankHz: number;
  /** 파고(m) */
  waveM: number;
}

export interface RetrieveTension {
  /** 고른 몫(gf) */
  steadyG: number;
  /** 까딱까지 더한 지금 장력(gf) */
  totalG: number;
}

const RHO = 1025, GRAV = 9.81;
const SUBMERGED = 1 - 1.025 / 11.3;
const MU: Record<RetrieveBottom, number> = { sand: 0.45, gravel: 0.6, rock: 0.7, mud: 0.35 };
/** 루어 C_d·A(m²) · 떨림 주파수(Hz) · 떨림 크기(물저항 대비) */
const LURE: Record<LureWobble, { cda: number; hz: number; amp: number }> = {
  minnow: { cda: 2.2e-4, hz: 8, amp: 0.28 },
  vib: { cda: 3.4e-4, hz: 12, amp: 0.4 },
  metal: { cda: 0.7e-4, hz: 3, amp: 0.2 },
  soft: { cda: 1.2e-4, hz: 4, amp: 0.15 },
  egi: { cda: 2.6e-4, hz: 1.5, amp: 0.12 },
  none: { cda: 1.0e-4, hz: 0, amp: 0 },
};

/** 물저항(gf) */
export function waterDragG(cdaM2: number, speedMps: number): number {
  return ((0.5 * RHO * cdaM2 * speedMps * speedMps) / GRAV) * 1000;
}

/** 시각 칸 해시(0 ~ 1) — 바닥 덜컥을 같은 입력이면 같게 */
function hash01(n: number): number {
  let x = Math.imul(n | 0, 0x9e3779b1) ^ 0x85ebca6b;
  x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d);
  x ^= x >>> 13;
  return ((x >>> 0) % 100000) / 100000;
}

/** 회수 중 줄 장력(gf) */
export function retrieveTension(inp: RetrieveTensionInput): RetrieveTension {
  const v = Math.max(0, inp.speedMps), t = inp.tSec;
  const W = Math.max(0, inp.rigWeightG), Ws = W * SUBMERGED;
  let steady = 0, osc = 0;
  switch (inp.medium) {
    case 'air': steady = W + Math.max(0, inp.floatBuoyG) * 0.35; break;   // 찌 몸 무게 ≈ 부력의 1/3
    case 'ground': steady = 0.6 * (W + Math.max(0, inp.floatBuoyG) * 0.35); break;
    case 'bottom': {
      const mu = MU[inp.bottom];
      steady = mu * Ws + waterDragG(1.0e-4, v);
      // 바닥 덜컥 — 자갈 · 바위는 걸렸다 풀린다(0.3초 칸마다 확률 · 걸리면 장력이 커졌다가 0.12초에 풀림)
      if (inp.bottom === 'gravel' || inp.bottom === 'rock') {
        const slot = Math.floor(t / 0.3), into = t - slot * 0.3, p = inp.bottom === 'rock' ? 0.45 : 0.25;
        if (hash01(slot) < p) osc += mu * Ws * (0.8 + 0.7 * hash01(slot + 7919)) * Math.exp(-into / 0.12);
      }
      break;
    }
    case 'midwater': {
      const L = LURE[inp.kind === 'lure' ? inp.wobble : 'none'];
      const drag = waterDragG(L.cda, v);
      steady = drag + Ws * (inp.kind === 'lure' ? 0.2 : 0.5);
      if (L.hz > 0) osc += drag * L.amp * Math.sin(2 * Math.PI * L.hz * t);
      break;
    }
    case 'surface': {
      // 찌(지름 ≈ 부력 g에 맞춘 공 — 3g ≈ 2cm · 10g ≈ 3cm) + 그 아래 매달린 채비(물속에서 비스듬히 끌림)
      const d = 0.014 * Math.cbrt(Math.max(1, inp.floatBuoyG)), cdaF = 0.5 * Math.PI * d * d / 4;
      steady = waterDragG(cdaF, v) + waterDragG(0.6e-4, v) + Ws * 0.25;
      // 파도 — 찌가 오르내리며 줄이 당겨졌다 풀린다(주기 = 3초 + 파고)
      if (inp.waveM > 0) osc += Math.min(steady * 0.8, 18 * inp.waveM) * Math.sin((2 * Math.PI * t) / (3 + inp.waveM));
      break;
    }
  }
  // 핸들 한 바퀴마다 감는 힘이 오르내린다(±12%)
  if (inp.medium !== 'air' && inp.crankHz > 0) osc += steady * 0.12 * Math.sin(2 * Math.PI * inp.crankHz * t);
  return { steadyG: steady, totalG: Math.max(0, steady + osc) };
}

/** 쓰임마다 대 끝 무르기 배수 · 휨새 */
const ROD_BEND: Partial<Record<RodUse, { k: number; p: number }>> = {
  float_iso: { k: 2.2, p: 2.0 },
  surf: { k: 2.0, p: 2.6 },
  ishidai: { k: 2.6, p: 2.6 },
  shore_light: { k: 2.5, p: 3.0 },
  eging: { k: 2.5, p: 3.0 },
  shore_jigging: { k: 2.0, p: 2.6 },
  offshore_jig: { k: 2.4, p: 2.4 },
  offshore_cast: { k: 2.2, p: 2.6 },
  boat_bait: { k: 2.2, p: 2.2 },
  hole: { k: 3.2, p: 3.2 },
  big_game: { k: 3.0, p: 2.0 },
  budget: { k: 2.4, p: 2.4 },
};
export const RETRIEVE_BEND_MAX = 0.12;   // 371(3) 「살짝」 — 꽉 차도 대 길이의 12%(5.3m 대 끝 약 15px)

/** 초릿대 처짐 — frac(대 길이 대비 끝 처짐) · p(휨새 — 대 위 점 t의 처짐 = frac × t^p) */
export function rodTipDeflection(tensionG: number, rod: { use: RodUse; loadG: [number, number] }): { frac: number; p: number } {
  const b = ROD_BEND[rod.use] ?? { k: 2.4, p: 2.4 };
  const F = Math.max(4, rod.loadG[1] * b.k);
  return { frac: RETRIEVE_BEND_MAX * (1 - Math.exp(-Math.max(0, tensionG) / F)), p: b.p };
}

/** 루어 이름 → 떨림 종류 */
export function lureWobbleOf(name: string): LureWobble {
  if (/바이브|vib/i.test(name)) return 'vib';
  if (/에기|egi/i.test(name)) return 'egi';
  if (/메탈|지그(?!헤드)|스푼|jig/i.test(name)) return 'metal';
  if (/웜|지그헤드|소프트|worm/i.test(name)) return 'soft';
  if (/미노우|플러그|펜슬|포퍼|minnow/i.test(name)) return 'minnow';
  return 'none';
}
