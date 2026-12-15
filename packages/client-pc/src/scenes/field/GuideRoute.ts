/**
 * @file GuideRoute.ts
 * @description 385 — 할 일 · 핀 안내를 「걸어갈 길」로 보인다.
 *
 * 사용자 리포트(385):
 *  - 「핀 찍은 곳 혹은 퀘스트 가이드 화살표가 '가이드 대상 텍스트'에 가려져 보이지 않음」
 *  - 「가리키는 방향에 장애물 혹은 바다가 있을 경우에도 그대로 방향을 지시 … 우회해서 돌아가야 한다는 사실을 인지하기 어려움」
 * 사용자 결정: 화면 밖 = 가장자리 화살표 · 화면 안 = 목표 머리 위 핀 · 주인공 둘레는 비운다 · 화살표는 다음 꺾는 곳 + 발밑 길 표시.
 *
 * 그리는 것(셋 다 글 없이 그림 — 이름은 화면 위 「지금 할 일」 칸이 맡는다):
 *  1) 발밑 길 — 걸을 길(core `GridPathfinder`)의 앞 10칸에 옅은 발자국이 길을 따라 흐른다(첫째 목표 하나만).
 *  2) 가장자리 화살표 — 목표가 화면 밖이면 **길이 화면을 빠져나가는 자리**에 선다(돌아가야 하면 화살표도 돌아가는 쪽).
 *     밑에 남은 길이(m). HUD 창 자리는 비켜 선다.
 *  3) 머리 위 핀 — 목표가 화면 안이면 그 위에서 통통 튄다.
 * 길은 0.7초마다(주인공 · 목표가 칸을 옮겼을 때만) 다시 찾는다. 못 찾으면(멀다 · 섬) 일직선으로 돌아간다.
 */
import Phaser from 'phaser';
import { GridPathfinder, simplifyGridPath } from '@tra/core';
import { GAME_WIDTH, GAME_HEIGHT } from '../../PhaserConfig.js';
import { worldLabelStyle } from '../../ui/WorldLabel.js';
import type { ReservedRect } from '../../ui/ScreenReserve.js';

export interface GuideTarget {
  key: string; x: number; y: number; color: number;
  /** 핀 끝이 목표점보다 몇 px 위에 서나 — 사람(할 일)은 머리 위 75 · 지도 핀(땅 한 점)은 0 */
  lift?: number;
}

export interface GuideRouteHost {
  cols: number; rows: number; tr: number;
  passable(c: number, r: number): boolean;
  player(): { x: number; y: number };
  metersPerPx(): number;
  reserved(): ReservedRect[];
}

interface Track { tc: number; tr: number; pc: number; pr: number; at: number; cells: [number, number][] | null; corners: [number, number][] | null; len: number }

const EDGE_INSET = 34;
const STEPS_SHOWN = 10;

export class GuideRoute {
  private pf: GridPathfinder | null = null;
  private tracks = new Map<string, Track>();
  private readonly feet: Phaser.GameObjects.Graphics;
  private readonly pins: Phaser.GameObjects.Graphics;
  private readonly edge: Phaser.GameObjects.Graphics;
  private readonly labels = new Map<string, Phaser.GameObjects.Text>();

  constructor(private readonly scene: Phaser.Scene, private readonly host: GuideRouteHost) {
    this.feet = scene.add.graphics().setDepth(15.5);
    this.pins = scene.add.graphics().setDepth(62);
    this.edge = scene.add.graphics().setDepth(63).setScrollFactor(0);
  }

  destroy(): void {
    this.feet.destroy(); this.pins.destroy(); this.edge.destroy();
    for (const t of this.labels.values()) t.destroy();
    this.labels.clear();
  }

  /** 매 프레임 — `targets` 앞쪽이 먼저(발밑 길은 첫째 목표만) */
  update(targets: GuideTarget[], visible: boolean): void {
    this.feet.clear(); this.pins.clear(); this.edge.clear();
    const used = new Set<string>();
    if (!visible || targets.length === 0) { this.hideLabels(used); return; }
    const p = this.host.player(), tr = this.host.tr, now = this.scene.time.now;
    const cam = this.scene.cameras.main, view = cam.worldView;
    let first = true;
    for (const t of targets) {
      const d = Math.hypot(t.x - p.x, t.y - p.y);
      if (d < 56) { first = false; continue; }
      const tk = this.route(t, p, now);
      const onScreen = t.x > view.x + EDGE_INSET && t.x < view.right - EDGE_INSET && t.y - 60 > view.y + EDGE_INSET && t.y < view.bottom - EDGE_INSET;
      if (first && tk.cells) this.drawFeet(tk.cells, p, t.color, now);
      first = false;
      if (onScreen) { this.drawPin(t, now); continue; }
      // 화면을 빠져나가는 자리 — 길이 있으면 길을 따라, 없으면 일직선
      const pts: { x: number; y: number }[] = tk.corners
        ? tk.corners.map(([c, r]) => ({ x: c * tr + tr / 2, y: r * tr + tr / 2 }))
        : [{ x: p.x, y: p.y }, { x: t.x, y: t.y }];
      pts[0] = { x: p.x, y: p.y };
      const exit = this.exitPoint(pts, view);
      if (!exit) continue;
      const meters = Math.round((tk.cells ? tk.len * tr : d) * this.host.metersPerPx());
      used.add(t.key);
      this.drawEdgeArrow(t, exit, meters, cam, now);
    }
    this.hideLabels(used);
  }

  /** 길(0.7초마다 · 칸이 바뀌었을 때만 다시) */
  private route(t: GuideTarget, p: { x: number; y: number }, now: number): Track {
    const tr = this.host.tr;
    const pc = Math.floor(p.x / tr), pr = Math.floor(p.y / tr), tc = Math.floor(t.x / tr), trr = Math.floor(t.y / tr);
    let k = this.tracks.get(t.key);
    const moved = !k || k.tc !== tc || k.tr !== trr || Math.abs(k.pc - pc) + Math.abs(k.pr - pr) >= 2;
    if (k && (!moved || now - k.at < 700)) return k;
    this.pf ??= new GridPathfinder(this.host.cols, this.host.rows, (c, r) => this.host.passable(c, r));
    const res = this.pf.find(pc, pr, tc, trr, { maxExpand: 50000 });
    const cells = res?.cells ?? null;
    k = { tc, tr: trr, pc, pr, at: now, cells, corners: cells ? simplifyGridPath(cells, (c, r) => this.host.passable(c, r)) : null, len: res?.length ?? 0 };
    this.tracks.set(t.key, k);
    return k;
  }

  /** 발밑 길 — 앞 10칸, 칸마다 두 발(왼 · 오른 엇갈림), 멀수록 옅게 · 앞으로 천천히 흐른다 */
  private drawFeet(cells: [number, number][], p: { x: number; y: number }, color: number, now: number): void {
    const tr = this.host.tr;
    // 주인공에 가장 가까운 칸부터
    let start = 0, bd = Infinity;
    for (let i = 0; i < Math.min(cells.length, 8); i++) {
      const d = Math.hypot(cells[i][0] * tr + tr / 2 - p.x, cells[i][1] * tr + tr / 2 - p.y);
      if (d < bd) { bd = d; start = i; }
    }
    const flow = (now / 1100) % 1;
    const total = STEPS_SHOWN * 2;
    for (let k = 1; k <= STEPS_SHOWN && start + k < cells.length; k++) {
      const a = cells[start + k - 1], b = cells[start + k];
      const ax = a[0] * tr + tr / 2, ay = a[1] * tr + tr / 2, bx = b[0] * tr + tr / 2, by = b[1] * tr + tr / 2;
      const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
      for (let h = 0; h < 2; h++) {
        const u = (h + flow) / 2;                       // 칸 안 0~1
        const n = (k - 1) * 2 + h;                      // 몇 번째 발
        const f = (n + flow) / total;
        const alpha = 0.9 * (1 - f) * Math.min(1, (n + flow) / 1.5);
        if (alpha <= 0.02) continue;
        const side = n % 2 ? 1 : -1;
        const cx = ax + dx * u + nx * side * 6, cy = ay + dy * u + ny * side * 6;
        this.foot(cx, cy, ux, uy, color, alpha);
      }
    }
  }

  /** 발자국 하나 — 발바닥(긴 타원) + 뒤꿈치, 진행 방향으로 눕힌다 · 어두운 테 */
  private foot(x: number, y: number, ux: number, uy: number, color: number, alpha: number): void {
    const g = this.feet;
    const ball = { x: x + ux * 4, y: y + uy * 4 }, heel = { x: x - ux * 5, y: y - uy * 5 };
    const horiz = Math.abs(ux) > Math.abs(uy);
    const bw = horiz ? 10 : 7, bh = horiz ? 7 : 10, hw = horiz ? 6 : 5, hh = horiz ? 5 : 6;
    g.fillStyle(0x0a1628, alpha * 0.7);
    g.fillEllipse(ball.x, ball.y + 1, bw + 3, bh + 3);
    g.fillEllipse(heel.x, heel.y + 1, hw + 3, hh + 3);
    g.fillStyle(color, alpha);
    g.fillEllipse(ball.x, ball.y, bw, bh);
    g.fillEllipse(heel.x, heel.y, hw, hh);
  }

  /** 머리 위 핀 — 둥근 머리 + 뾰족한 끝 · 통통 튄다 */
  private drawPin(t: GuideTarget, now: number): void {
    const bob = Math.abs(Math.sin(now / 320)) * 6;
    const lift = t.lift ?? 75;
    const x = t.x, y = t.y - lift - 17 - bob;   // y = 핀 머리 · 끝은 y + 17
    if (lift === 0) {
      // 땅 한 점 — 끝이 찍는 자리에 작은 고리
      groundRing(this.pins, x, t.y, t.color);
    }
    const g = this.pins;
    g.fillStyle(0x0a1628, 0.95);
    g.fillCircle(x, y, 9); g.fillTriangle(x - 7, y + 4, x + 7, y + 4, x, y + 17);
    g.fillStyle(t.color, 1);
    g.fillCircle(x, y, 7); g.fillTriangle(x - 5, y + 4, x + 5, y + 4, x, y + 14);
    g.fillStyle(0xffffff, 0.9);
    g.fillCircle(x, y, 2.5);
  }

  /** 길이 화면(안쪽 여백)을 처음 빠져나가는 점과 그 방향 */
  private exitPoint(pts: { x: number; y: number }[], view: Phaser.Geom.Rectangle): { x: number; y: number; ux: number; uy: number } | null {
    const L = view.x + EDGE_INSET, R = view.right - EDGE_INSET, T = view.y + EDGE_INSET, B = view.bottom - EDGE_INSET;
    const inside = (q: { x: number; y: number }): boolean => q.x >= L && q.x <= R && q.y >= T && q.y <= B;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      if (inside(b)) continue;
      if (!inside(a)) return null;
      // a(안) → b(밖) 선분이 안쪽 사각형을 나가는 점
      const dx = b.x - a.x, dy = b.y - a.y;
      let tMin = 1;
      if (dx > 0) tMin = Math.min(tMin, (R - a.x) / dx); else if (dx < 0) tMin = Math.min(tMin, (L - a.x) / dx);
      if (dy > 0) tMin = Math.min(tMin, (B - a.y) / dy); else if (dy < 0) tMin = Math.min(tMin, (T - a.y) / dy);
      const len = Math.hypot(dx, dy) || 1;
      return { x: a.x + dx * tMin, y: a.y + dy * tMin, ux: dx / len, uy: dy / len };
    }
    return null;
  }

  /** 가장자리 화살표(화면 좌표) + 남은 길이. HUD 창 자리에 걸리면 가장자리를 따라 비켜 선다 */
  private drawEdgeArrow(t: GuideTarget, e: { x: number; y: number; ux: number; uy: number }, meters: number, cam: Phaser.Cameras.Scene2D.Camera, now: number): void {
    let sx = (e.x - cam.worldView.x) * cam.zoom, sy = (e.y - cam.worldView.y) * cam.zoom;
    const res = this.host.reserved();
    const hit = (x: number, y: number): boolean => res.some((r) => x > r.rect.x - 20 && x < r.rect.right + 20 && y > r.rect.y - 20 && y < r.rect.bottom + 34);
    if (hit(sx, sy)) {
      // 가장자리를 따라(가로 변이면 가로로, 세로 변이면 세로로) 가까운 빈자리로
      const horizontalEdge = sy < EDGE_INSET * 1.6 || sy > GAME_HEIGHT - EDGE_INSET * 1.6;
      for (let k = 1; k < 60; k++) {
        const off = Math.ceil(k / 2) * 12 * (k % 2 ? 1 : -1);
        const nx = horizontalEdge ? Phaser.Math.Clamp(sx + off, EDGE_INSET, GAME_WIDTH - EDGE_INSET) : sx;
        const ny = horizontalEdge ? sy : Phaser.Math.Clamp(sy + off, EDGE_INSET, GAME_HEIGHT - EDGE_INSET);
        if (!hit(nx, ny)) { sx = nx; sy = ny; break; }
      }
    }
    const pulse = 1 + Math.sin(now / 260) * 0.08;
    const ux = e.ux, uy = e.uy, nx = -uy, ny = ux, s = 17 * pulse;
    const tipX = sx + ux * s, tipY = sy + uy * s, bx = sx - ux * s * 0.6, by = sy - uy * s * 0.6;
    const g = this.edge;
    g.fillStyle(0x0a1628, 0.95);
    g.fillTriangle(tipX + ux * 2, tipY + uy * 2, bx + nx * (s * 0.95), by + ny * (s * 0.95), bx - nx * (s * 0.95), by - ny * (s * 0.95));
    g.fillStyle(t.color, 1);
    g.fillTriangle(tipX, tipY, bx + nx * (s * 0.7), by + ny * (s * 0.7), bx - nx * (s * 0.7), by - ny * (s * 0.7));
    let lbl = this.labels.get(t.key);
    if (!lbl) { lbl = this.scene.add.text(0, 0, '', worldLabelStyle(12)).setOrigin(0.5, 0.5).setDepth(63).setScrollFactor(0); this.labels.set(t.key, lbl); }
    // 글은 화살표 둘레(안쪽 → 양옆 → 바깥) 중 화면 안이고 HUD 창에 안 걸리는 첫 자리 — 가장자리 밖으로 잘리지 않게
    lbl.setText(`${meters}m`);
    const hw = lbl.width / 2, hh = lbl.height / 2;
    const fits = (x: number, y: number): boolean => x - hw >= 4 && x + hw <= GAME_WIDTH - 4 && y - hh >= 4 && y + hh <= GAME_HEIGHT - 4
      && !res.some((r) => x + hw > r.rect.x - 2 && x - hw < r.rect.right + 2 && y + hh > r.rect.y - 2 && y - hh < r.rect.bottom + 2);
    const cands: [number, number][] = [[-ux * 30, -uy * 30], [nx * 30, ny * 30], [-nx * 30, -ny * 30], [-ux * 30 + nx * 26, -uy * 30 + ny * 26], [-ux * 30 - nx * 26, -uy * 30 - ny * 26]];
    const at = cands.find(([dx, dy]) => fits(sx + dx, sy + dy)) ?? cands[0];
    const lx = Phaser.Math.Clamp(sx + at[0], hw + 4, GAME_WIDTH - hw - 4);
    const ly = Phaser.Math.Clamp(sy + at[1], hh + 4, GAME_HEIGHT - hh - 4);
    lbl.setOrigin(0.5, 0.5).setPosition(Math.round(lx), Math.round(ly)).setVisible(true);
  }

  private hideLabels(keep: Set<string>): void {
    for (const [k, t] of this.labels) if (!keep.has(k)) t.setVisible(false);
  }
}

/** 땅 한 점 표식 — 납작한 고리(바닥에 누운 원) */
function groundRing(g: Phaser.GameObjects.Graphics, x: number, y: number, color: number): void {
  g.lineStyle(3, 0x0a1628, 0.8); g.strokeEllipse(x, y, 22, 10);
  g.lineStyle(2, color, 1); g.strokeEllipse(x, y, 20, 8);
}
