/**
 * @file CastPreview.ts
 * @description 371(4) 조준 미리보기 — 실제 던지기와 같은 물리(core `castLandingSteps`)로 힘마다 착수 거리 · 자취를 미리 센다.
 * 371(5) 힘마다 「가장 멀리 가는 놓는 때」와 그때 · 일찍 · 늦게 놓았을 때의 착수를 함께 센다(core `castTimingSteps` — 세 고리 · 황동 창 자리).
 * 물가에 서 있는 동안 미리 센다(누른 뒤 기다리지 않게).
 *
 * 한 번 세는 데 수십 ms가 들어 프레임마다 예산(ms)만큼만 돌린다. 장비 · 자세 · 젖힘 · (바람이 있으면) 조준이 같으면 다시 세지 않는다.
 * 표가 다 차기 전에는 가장 가까운 젖힘의 표를 빌려 쓴다(빈 미리보기를 보이지 않게).
 */
import { castTimingSteps, type CastTimingTrace, type CastSimSetup, type CastStyleSpec, type V3 } from '@tra/core';

/** 미리 세는 힘 — 낮은 힘은 촘촘히(짧은 던지기 차이가 크다) */
export const PREVIEW_POWERS = [0.05, 0.2, 0.4, 0.6, 0.8, 1];

export interface PreviewJob { setup: CastSimSetup; spec: CastStyleSpec; from: number; drive: number; windowMs: number }

/** 371(5) 한 힘의 미리보기 — 가장 좋은 놓는 때(ms · 놓기 좋은 순간 기준) · 착수(맞게 · 일찍 · 늦게) · 자취 */
export interface PreviewAt { land: V3; path: V3[]; dist: number; bestOff: number; early: V3 | null; late: V3 | null }

interface Table { traces: CastTimingTrace[]; windup: number }

export class CastPreview {
  private readonly cache = new Map<string, Table>();
  private building: { key: string; windup: number; idx: number; out: CastTimingTrace[]; run: Generator<void, CastTimingTrace, void> | null; mk: (p: number) => PreviewJob } | null = null;
  private baseKey = '';

  /** 이번 조준의 표를 청한다 — `base`(장비 · 자세 · 바람 조준) + 젖힘(0.25 단위) */
  request(base: string, windup: number, mk: (power: number) => PreviewJob): void {
    const w = Math.round(windup * 4) / 4, key = `${base}|${w}`;
    if (base !== this.baseKey) { this.baseKey = base; for (const k of [...this.cache.keys()]) if (!k.startsWith(`${base}|`)) this.cache.delete(k); }
    if (this.cache.has(key) || this.building?.key === key) return;
    this.building = { key, windup: w, idx: 0, out: [], run: null, mk };
  }

  /** 예산(ms)만큼 센다 */
  tick(budgetMs: number): void {
    const b = this.building;
    if (!b) return;
    const t0 = performance.now();
    while (performance.now() - t0 < budgetMs) {
      if (!b.run) {
        if (b.idx >= PREVIEW_POWERS.length) { this.cache.set(b.key, { traces: b.out, windup: b.windup }); this.building = null; return; }
        const j = b.mk(PREVIEW_POWERS[b.idx]!);
        b.run = castTimingSteps(j.setup, j.spec, j.from, j.drive, j.windowMs);
      }
      const r = b.run.next();
      if (r.done) { b.out.push(r.value); b.idx++; b.run = null; }
    }
  }

  /** 지금 젖힘에 가장 가까운 다 찬 표 */
  private table(windup: number): Table | null {
    let best: Table | null = null;
    for (const [k, t] of this.cache) if (k.startsWith(`${this.baseKey}|`) && (!best || Math.abs(t.windup - windup) < Math.abs(best.windup - windup))) best = t;
    return best;
  }

  /** 지금 표를 다 세었나(세는 중이면 false) */
  get busy(): boolean { return this.building !== null; }

  /** 힘 → 착수(m · 손 기준 틀) · 자취(두 힘 사이를 시간 몫으로 섞음) · 371(5) 가장 좋은 때 · 일찍 · 늦게. 표가 없으면 null */
  at(power: number, windup: number): PreviewAt | null {
    const t = this.table(windup);
    if (!t) return null;
    const P = PREVIEW_POWERS, p = Math.max(P[0]!, Math.min(1, power));
    let i = 0;
    while (i < P.length - 2 && p > P[i + 1]!) i++;
    const k = (p - P[i]!) / (P[i + 1]! - P[i]!), ta = t.traces[i]!, tb = t.traces[i + 1]!, a = ta.best, b = tb.best;
    if (!a.land || !b.land) return null;
    const mix = (u: V3, v: V3): V3 => [u[0] + (v[0] - u[0]) * k, u[1] + (v[1] - u[1]) * k, u[2] + (v[2] - u[2]) * k];
    const n = 24, path: V3[] = [];
    for (let s = 0; s <= n; s++) {
      const pa = a.path[Math.round((s / n) * (a.path.length - 1))]!, pb = b.path[Math.round((s / n) * (b.path.length - 1))]!;
      path.push(mix(pa, pb));
    }
    const land = mix(a.land, b.land);
    const mixN = (u: V3 | null, v: V3 | null): V3 | null => (u && v ? mix(u, v) : u ?? v);
    return {
      land, path, dist: Math.hypot(land[0], land[1]), bestOff: ta.bestOffMs + (tb.bestOffMs - ta.bestOffMs) * k,
      early: mixN(ta.early.land, tb.early.land), late: mixN(ta.late.land, tb.late.land),
    };
  }

  /** 거리(m)에 닿는 가장 작은 힘 · 끝까지 닿지 않으면 1 · 표가 없으면 null */
  powerFor(distM: number, windup: number): number | null {
    const t = this.table(windup);
    if (!t) return null;
    const d = t.traces.map((r) => (r.best.land ? Math.hypot(r.best.land[0], r.best.land[1]) : 0)), P = PREVIEW_POWERS;
    if (distM <= d[0]!) return P[0]!;
    for (let i = 0; i < P.length - 1; i++) {
      if (distM <= d[i + 1]! && d[i + 1]! > d[i]!) return P[i]! + ((P[i + 1]! - P[i]!) * (distM - d[i]!)) / (d[i + 1]! - d[i]!);
    }
    return 1;
  }
}
