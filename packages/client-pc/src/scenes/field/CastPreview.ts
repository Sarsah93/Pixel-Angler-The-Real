/**
 * @file CastPreview.ts
 * @description 371(4) 조준 미리보기 — 실제 던지기와 같은 물리(core `castLandingSteps`)로 힘마다 착수 거리 · 자취를 미리 센다.
 *
 * 한 번 세는 데 수십 ms가 들어 프레임마다 예산(ms)만큼만 돌린다. 장비 · 자세 · 젖힘 · (바람이 있으면) 조준이 같으면 다시 세지 않는다.
 * 표가 다 차기 전에는 가장 가까운 젖힘의 표를 빌려 쓴다(빈 미리보기를 보이지 않게).
 */
import { castLandingSteps, type CastLandingTrace, type CastSimSetup, type CastStyleSpec, type V3 } from '@tra/core';

/** 미리 세는 힘 — 낮은 힘은 촘촘히(짧은 던지기 차이가 크다) */
export const PREVIEW_POWERS = [0.05, 0.15, 0.3, 0.45, 0.6, 0.8, 1];

export interface PreviewJob { setup: CastSimSetup; spec: CastStyleSpec; from: number; drive: number }

interface Table { traces: CastLandingTrace[]; windup: number }

export class CastPreview {
  private readonly cache = new Map<string, Table>();
  private building: { key: string; windup: number; idx: number; out: CastLandingTrace[]; run: Generator<void, CastLandingTrace, void> | null; mk: (p: number) => PreviewJob } | null = null;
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
        b.run = castLandingSteps(j.setup, j.spec, j.from, j.drive);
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

  /** 힘 → 착수(m · 손 기준 틀) · 자취(두 힘 사이를 시간 몫으로 섞음). 표가 없으면 null */
  at(power: number, windup: number): { land: V3; path: V3[]; dist: number } | null {
    const t = this.table(windup);
    if (!t) return null;
    const P = PREVIEW_POWERS, p = Math.max(P[0]!, Math.min(1, power));
    let i = 0;
    while (i < P.length - 2 && p > P[i + 1]!) i++;
    const k = (p - P[i]!) / (P[i + 1]! - P[i]!), a = t.traces[i]!, b = t.traces[i + 1]!;
    if (!a.land || !b.land) return null;
    const mix = (u: V3, v: V3): V3 => [u[0] + (v[0] - u[0]) * k, u[1] + (v[1] - u[1]) * k, u[2] + (v[2] - u[2]) * k];
    const n = 24, path: V3[] = [];
    for (let s = 0; s <= n; s++) {
      const pa = a.path[Math.round((s / n) * (a.path.length - 1))]!, pb = b.path[Math.round((s / n) * (b.path.length - 1))]!;
      path.push(mix(pa, pb));
    }
    const land = mix(a.land, b.land);
    return { land, path, dist: Math.hypot(land[0], land[1]) };
  }

  /** 거리(m)에 닿는 가장 작은 힘 · 끝까지 닿지 않으면 1 · 표가 없으면 null */
  powerFor(distM: number, windup: number): number | null {
    const t = this.table(windup);
    if (!t) return null;
    const d = t.traces.map((r) => (r.land ? Math.hypot(r.land[0], r.land[1]) : 0)), P = PREVIEW_POWERS;
    if (distM <= d[0]!) return P[0]!;
    for (let i = 0; i < P.length - 1; i++) {
      if (distM <= d[i + 1]! && d[i + 1]! > d[i]!) return P[i]! + ((P[i + 1]! - P[i]!) * (distM - d[i]!)) / (d[i + 1]! - d[i]!);
    }
    return 1;
  }
}
