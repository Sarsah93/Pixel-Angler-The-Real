/**
 * @file RodCastView.ts
 * @description 362 던지기 연출 — 낚시 자세의 낚싯대(실제 길이) · 릴 · 줄 · 매단 채비 · 「놓는 때」 표적 호 · 날아가는 채비 · 착수.
 *
 * 사용자 결정(362 — 시안 `docs/mockups/cast362/`):
 *  - 대 길이는 대마다 실제 비율(키 1.7m ≈ 56칸 → 1m ≈ 33칸) · 키의 2.2배 상한(긴 갯바위대가 화면을 가로지르지 않게).
 *  - 기다릴 때는 몸 옆으로 비스듬히(쥔 손 쪽) · 던질 때는 조준 방향으로 젖히고 휘두른다(조준 각도는 자유 · 몸만 8방향).
 *  - 놓는 때 표적은 대 끝이 그리는 호 위(황동 칸) · 줄은 바람 쪽으로 휜다 · 날아가는 채비는 실제 채비 모양(찌 · 봉돌 따로 흔들림 · 루어 빙글).
 *
 * 대는 굽기가 칸마다 남긴 쥔 손 자리(`rodHandAt`)에서 3D 방향으로 뻗어 굽기 카메라(20° 내려다봄)와 같은 투영으로 그린다 — 몸 그림과 어긋나지 않는다.
 * 손 가까운 대 · 매단 채비는 사람 칸 격자로 찍고(도트가 흐려지지 않게), 날아가는 줄 · 채비는 세계 px 격자로 찍는다.
 */
import Phaser from 'phaser';
import { castTheta, type CastStyleSpec, type ReelLook } from '@tra/core';
import { rodHandAt } from '../../ui/CharacterSprite.js';
import { drawRigShape, type DangleKind } from './RodDangle.js';

const PITCH = (20 * Math.PI) / 180, SP = Math.sin(PITCH), CP = Math.cos(PITCH);
/** 1m = 33칸(키 56칸 ≈ 1.7m) · 대 길이 상한 = 키의 2.2배 · 손 뒤 손잡이 몫 */
export const ROD_CELLS_PER_M = 33, ROD_MAX_CELLS = 123, ROD_BUTT = 0.08;
const BLANK = 0x2c313a, GRIP = 0x17191d, GUIDE = 0xa9b2bc, LINE = 0xe9edf1, BRASS = 0xe0b04c, BRASS_DIM = 0x8a6a2c;
/** 대 끝에 매단 줄(칸) — 던지기 전 늘어뜨림 */
const HANG_CELLS = 9, GRAVITY = 1500, DRAG = 3.2, REL_MAX = 80;

export type RodCastPhase = 'charge' | 'swing' | 'flight' | 'settle' | 'tangle' | 'reel';

/** 한 프레임에 그릴 것 — 씬(던지기 상태)이 만든다 */
export interface RodCastFrame {
  phase: RodCastPhase;
  /** 조준(정규화 · 지도 좌표 — y 아래 = 카메라 쪽) */
  aim: { x: number; y: number };
  /** 대 기울기(도 · 앞 수평 0 · 위 90 · 뒤 180) */
  theta: number;
  /** 쥔 손 쪽으로 눕힘(도) */
  sideDeg: number;
  /** 휘두름에 뒤로 휨(0~1) · 무게로 처짐(0~1) */
  lagBend: number;
  droop: number;
  lengthM: number;
  reel: ReelLook;
  kind: DangleKind;
  /** charge — 표적 호 */
  gauge?: { spec: CastStyleSpec; windup: number; target: number | null; half: number };
  /** 371 swing — 방아쇠 창(놓기 좋은 대 기울기 · 반폭 도). 놓았으면 없음 */
  trigger?: { theta: number; half: number };
  /** flight · settle · tangle — 채비 화면 자리(y = 땅 y − 높이) · 속도 */
  rig?: { x: number; y: number; vx: number; vy: number };
  /** 바람(지도 px/s² — 줄이 휜다) */
  wind: { x: number; y: number };
  /** settle · tangle 경과(ms) */
  since?: number;
  /** 371 reel — 채비가 물속(봉돌 · 루어 · 수중찌)이면 그림 대신 줄이 수면을 뚫는 자리만 */
  under?: boolean;
  /** 371 reel — 수면 위를 끌려오는 찌(뒤로 물결 자국) */
  wake?: boolean;
}

interface Hang { x: number; y: number; vx: number; vy: number; tx: number; ty: number }

export class RodCastView {
  private readonly near: Phaser.GameObjects.Graphics;
  private readonly far: Phaser.GameObjects.Graphics;
  private hang: Hang | null = null;
  private trail: { x: number; y: number } | null = null;
  private lastTip = { x: 0, y: 0 };

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly getImage: () => Phaser.GameObjects.Image | undefined,
    private readonly getFrame: () => RodCastFrame | null,
  ) {
    this.near = scene.add.graphics().setVisible(false);
    this.far = scene.add.graphics().setDepth(23).setVisible(false);
    scene.events.on(Phaser.Scenes.Events.POST_UPDATE, this.onPostUpdate, this);
  }

  /** 362 표적 호의 황동 칸 둘레(세계 px) — 처음 던질 때 가리킴 가이드가 짚는다. 힘을 모으는 중이 아니면 null */
  targetRect: Phaser.Geom.Rectangle | null = null;
  /** 371 휘두르는 동안 방아쇠 창(황동)의 세계 사각형 — 안내 말풍선이 가리킨다 */
  triggerRect: Phaser.Geom.Rectangle | null = null;

  /** 지금 대 끝(세계 px) — 휘두름에서 채비를 놓는 자리 */
  get tip(): { x: number; y: number } { return { ...this.lastTip }; }

  private onPostUpdate(_t: number, delta: number): void {
    const f = this.getFrame(), img = this.getImage();
    if (!f || !img || !img.active || !img.visible) { this.hide(); return; }
    this.draw(f, img, Math.min(delta, 100) / 1000);
  }

  private hide(): void {
    this.near.clear().setVisible(false);
    this.far.clear().setVisible(false);
    this.hang = null;
    this.trail = null;
  }

  /** 대 3D 방향(지도 틀 — X 오른쪽 · Y 카메라 쪽 · Z 위) */
  static rodDir(aim: { x: number; y: number }, thetaDeg: number, sideDeg: number): [number, number, number] {
    const th = (thetaDeg * Math.PI) / 180, sd = (sideDeg * Math.PI) / 180;
    // 그 사람의 오른쪽 = 조준을 시계 방향으로 90°(지도 y 아래) — 아래를 보면 화면 왼쪽
    const rx = -aim.y, ry = aim.x;
    const c = Math.cos(th), s = Math.sin(th);
    let X = c * aim.x, Y = c * aim.y, Z = s;
    X = X * Math.cos(sd) + rx * Math.sin(sd); Y = Y * Math.cos(sd) + ry * Math.sin(sd); Z *= Math.cos(sd);
    const l = Math.hypot(X, Y, Z) || 1;
    return [X / l, Y / l, Z / l];
  }

  /** 3D(칸) → 화면 차이(칸) — 굽기 카메라와 같은 투영 */
  private static proj(v: [number, number, number]): [number, number] { return [v[0], v[1] * SP - v[2] * CP]; }

  /** 대 길이(칸) */
  static lengthCells(lengthM: number): number { return Math.min(ROD_MAX_CELLS, Math.max(40, lengthM * ROD_CELLS_PER_M)); }

  /**
   * 쥔 손(세계 px) · 한 칸 크기 — 칸 표시가 없으면(옛 그림 · 시트를 굽는 중) 몸 오른쪽 가슴께로 어림한다.
   * front = 손이 몸 앞인가(대를 사람 앞에 그린다).
   */
  static handOf(img: Phaser.GameObjects.Image): { x: number; y: number; u: number; left: number; top: number; front: boolean } {
    const sx = img.displayWidth / img.frame.width, sy = img.displayHeight / img.frame.height;
    const left = img.x - img.displayWidth * img.originX, top = img.y - img.displayHeight * img.originY;
    const u = img.displayWidth / 64;
    const h = rodHandAt(img);
    if (h) return { x: left + h.x * sx, y: top + h.y * sy, u, left, top, front: h.front };
    return { x: img.x + 5 * u, y: img.y - 24 * u, u, left, top, front: true };
  }

  /** 대 위의 점(세계 px) — t: 0 손 · 1 끝 · 음수 손잡이 */
  private static rodPoint(H: { x: number; y: number }, u: number, Lc: number, d: [number, number, number], f: RodCastFrame, t: number): [number, number] {
    const [px, py] = RodCastView.proj(d);
    let x = H.x + px * Lc * t * u, y = H.y + py * Lc * t * u;
    if (t > 0) {
      // 휨 — 끝으로 갈수록(t²) · 휘두름에 뒤로(대 기울기가 커지는 쪽) · 무게로 아래
      const th = (f.theta * Math.PI) / 180;
      const e: [number, number, number] = [-Math.sin(th) * f.aim.x, -Math.sin(th) * f.aim.y, Math.cos(th)];
      const [ex, ey] = RodCastView.proj(e);
      const k = Lc * t * t * u;
      x += ex * k * 0.24 * f.lagBend;
      y += ey * k * 0.24 * f.lagBend + CP * k * 0.13 * f.droop;
    }
    return [x, y];
  }

  /** 휘두름에서 놓는 순간의 대 끝(세계 px) — 비행 시작 자리. 손은 지금 그림의 손 */
  static tipAt(img: Phaser.GameObjects.Image, aim: { x: number; y: number }, thetaDeg: number, sideDeg: number, lengthM: number): { x: number; y: number; groundDy: number } {
    const H = RodCastView.handOf(img), d = RodCastView.rodDir(aim, thetaDeg, sideDeg), Lc = RodCastView.lengthCells(lengthM);
    const [px, py] = RodCastView.proj(d);
    // 땅 위 자리 — 손에서 대 방향의 가로 성분만큼(지도는 위에서 본 그대로)
    return { x: H.x + px * Lc * H.u, y: H.y + py * Lc * H.u, groundDy: d[1] * Lc * H.u };
  }

  private draw(f: RodCastFrame, img: Phaser.GameObjects.Image, dt: number): void {
    const H = RodCastView.handOf(img), u = H.u, Lc = RodCastView.lengthCells(f.lengthM);
    const d = RodCastView.rodDir(f.aim, f.theta, f.sideDeg);
    const near = this.near, far = this.far;
    near.clear().setVisible(true).setDepth(img.depth + (H.front ? 0.0006 : -0.0006));
    far.clear().setVisible(f.phase !== 'charge' && f.phase !== 'swing');
    const cx = (wx: number) => Math.round((wx - H.left) / u), cy = (wy: number) => Math.round((wy - H.top) / u);
    const dot = (g: Phaser.GameObjects.Graphics, ix: number, iy: number, c: number, a = 1) => g.fillStyle(c, a).fillRect(H.left + ix * u, H.top + iy * u, u, u);

    // ── 표적 호(힘을 모으는 동안) — 대 끝이 힘 0 ~ 1에 그리는 길 · 표적은 황동 ──
    this.targetRect = null;
    if (f.phase === 'charge' && f.gauge) {
      const gz = f.gauge, t0 = gz.target ?? 1;
      let prev: [number, number] | null = null;
      let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
      for (let i = 0; i <= 40; i++) {
        const p = i / 40, dd = RodCastView.rodDir(f.aim, castTheta(gz.spec, p, gz.windup), f.sideDeg);
        const [px, py] = RodCastView.proj(dd), ix = cx(H.x + px * Lc * u), iy = cy(H.y + py * Lc * u);
        if (prev && prev[0] === ix && prev[1] === iy) continue;
        prev = [ix, iy];
        // 어느 바닥에서도 보이게 — 밝은 점 + 오른쪽 아래 짙은 점(필드 글자의 흰 테와 같은 생각)
        const inT = Math.abs(p - t0) <= gz.half;
        if (inT) { const wx = H.left + ix * u, wy = H.top + iy * u; bx0 = Math.min(bx0, wx); by0 = Math.min(by0, wy); bx1 = Math.max(bx1, wx + 2 * u); by1 = Math.max(by1, wy + 2 * u); }
        if (inT) { dot(near, ix + 1, iy + 2, 0x1a1d24, 0.7); dot(near, ix + 2, iy + 1, 0x1a1d24, 0.7); dot(near, ix, iy, BRASS); dot(near, ix + 1, iy, BRASS); dot(near, ix, iy + 1, BRASS_DIM); dot(near, ix + 1, iy + 1, BRASS_DIM); }
        else if (i % 2 === 0) { dot(near, ix + 1, iy + 1, 0x1a1d24, 0.55); dot(near, ix, iy, 0xf4f1e8, 0.9); }
      }
      if (bx1 > bx0) this.targetRect = new Phaser.Geom.Rectangle(bx0, by0, bx1 - bx0, by1 - by0);
    }

    // ── 371 방아쇠 창(휘두르는 동안) — 대 끝이 지나갈 길 위, 놓기 좋은 기울기 둘레가 황동 ──
    this.triggerRect = null;
    if (f.phase === 'swing' && f.trigger) {
      const tg = f.trigger;
      let prev: [number, number] | null = null;
      let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
      const lo = tg.theta - tg.half * 3, hi = tg.theta + tg.half * 3;
      for (let i = 0; i <= 36; i++) {
        const th = lo + ((hi - lo) * i) / 36, dd = RodCastView.rodDir(f.aim, th, f.sideDeg);
        const [px, py] = RodCastView.proj(dd), ix = cx(H.x + px * Lc * u), iy = cy(H.y + py * Lc * u);
        if (prev && prev[0] === ix && prev[1] === iy) continue;
        prev = [ix, iy];
        const inT = Math.abs(th - tg.theta) <= tg.half;
        if (inT) {
          const wx = H.left + ix * u, wy = H.top + iy * u;
          bx0 = Math.min(bx0, wx); by0 = Math.min(by0, wy); bx1 = Math.max(bx1, wx + 2 * u); by1 = Math.max(by1, wy + 2 * u);
          dot(near, ix + 1, iy + 2, 0x1a1d24, 0.7); dot(near, ix + 2, iy + 1, 0x1a1d24, 0.7); dot(near, ix, iy, BRASS); dot(near, ix + 1, iy, BRASS); dot(near, ix, iy + 1, BRASS_DIM); dot(near, ix + 1, iy + 1, BRASS_DIM);
        } else if (i % 2 === 0) { dot(near, ix + 1, iy + 1, 0x1a1d24, 0.55); dot(near, ix, iy, 0xf4f1e8, 0.9); }
      }
      if (bx1 > bx0) this.triggerRect = new Phaser.Geom.Rectangle(bx0, by0, bx1 - bx0, by1 - by0);
    }

    // ── 대 — 손잡이(손 뒤 · 굵게) · 블랭크(가늘게) · 가이드 ──
    let lastX = NaN, lastY = NaN;
    const n = Math.ceil(Lc * (1 + ROD_BUTT)) * 2;
    for (let i = 0; i <= n; i++) {
      const t = -ROD_BUTT + ((1 + ROD_BUTT) * i) / n;
      const [wx, wy] = RodCastView.rodPoint(H, u, Lc, d, f, t), ix = cx(wx), iy = cy(wy);
      if (ix === lastX && iy === lastY) continue;
      lastX = ix; lastY = iy;
      if (t < 0.06) { dot(near, ix, iy, GRIP); dot(near, ix, iy + 1, GRIP); }
      else dot(near, ix, iy, BLANK);
    }
    for (const t of [0.34, 0.54, 0.71, 0.85]) {
      const [wx, wy] = RodCastView.rodPoint(H, u, Lc, d, f, t);
      dot(near, cx(wx), cy(wy) + 1, GUIDE);
    }
    // ── 릴 — 손 조금 앞 · 대 아래(베이트는 위) ──
    {
      const [wx, wy] = RodCastView.rodPoint(H, u, Lc, d, f, 0.05), ix = cx(wx), iy = cy(wy);
      const REEL: Record<Exclude<ReelLook, 'none'>, string[]> = {
        spin: ['.k.', 'kmk', 'kMk', '.k.'],
        bait: ['kkk', 'mMm'],
        drum: ['.kk.', 'kmMk', 'kMmk', '.kk.'],
        drum_l: ['.kkk.', 'kmMmk', 'kMmMk', 'kmMmk', '.kkk.'],
      };
      if (f.reel !== 'none') {
        const rows = REEL[f.reel], oy = f.reel === 'bait' ? -2 : 1, ox = -Math.floor(rows[0]!.length / 2);
        rows.forEach((row, j) => [...row].forEach((ch, k) => {
          if (ch === '.') return;
          dot(near, ix + ox + k, iy + oy + j, ch === 'k' ? 0x1c1e22 : ch === 'm' ? 0x9aa3ad : 0x5f6874);
        }));
      }
    }
    const [tipX, tipY] = RodCastView.rodPoint(H, u, Lc, d, f, 1);
    this.lastTip = { x: tipX, y: tipY };

    // ── 대 끝에 매단 채비(던지기 전) — 진자 ──
    if (f.phase === 'charge' || f.phase === 'swing') {
      const L = (f.kind === 'lure' ? 6 : HANG_CELLS) * u;
      let h = this.hang;
      if (!h || Math.hypot(tipX - h.tx, tipY - h.ty) > 60 * u) h = this.hang = { x: tipX, y: tipY + L, vx: 0, vy: 0, tx: tipX, ty: tipY };
      const steps = 8, hs = dt / steps, ptx = h.tx, pty = h.ty;
      const tvx = dt > 0 ? (tipX - ptx) / dt : 0, tvy = dt > 0 ? (tipY - pty) / dt : 0;
      for (let k = 1; k <= steps && hs > 0; k++) {
        const kx = ptx + ((tipX - ptx) * k) / steps, ky = pty + ((tipY - pty) * k) / steps;
        h.vy += GRAVITY * u * hs;
        const damp = Math.exp(-DRAG * hs);
        h.vx *= damp; h.vy *= damp;
        const rx = h.vx - tvx, ry = h.vy - tvy, rs = Math.hypot(rx, ry), cap = REL_MAX * u;
        if (rs > cap) { h.vx = tvx + (rx / rs) * cap; h.vy = tvy + (ry / rs) * cap; }
        let nx = h.x + h.vx * hs, ny = h.y + h.vy * hs;
        const ddx = nx - kx, ddy = ny - ky, l = Math.hypot(ddx, ddy) || 1;
        nx = kx + (ddx / l) * L; ny = ky + (ddy / l) * L;
        h.vx = (nx - h.x) / hs; h.vy = (ny - h.y) / hs; h.x = nx; h.y = ny;
      }
      h.tx = tipX; h.ty = tipY;
      const x0 = cx(tipX), y0 = cy(tipY), x1 = cx(h.x), y1 = cy(h.y);
      const m = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
      for (let k = 1; k <= m; k++) dot(near, Math.round(x0 + ((x1 - x0) * k) / m), Math.round(y0 + ((y1 - y0) * k) / m), LINE, 0.7);
      drawRigShape(near, f.kind, H.left + x1 * u, H.top + y1 * u, u);
      return;
    }
    this.hang = null;
    if (!f.rig) return;

    // ── 날아가는 · 내려앉은 채비 — 대 끝에서 줄(바람 쪽으로 휨 · 내려앉으면 늘어짐) ──
    const R = { x: f.rig.x, y: f.rig.y };
    const since = f.since ?? 0;
    if (f.phase === 'settle') R.y += Math.sin(since * 0.024) * 2.2 * u * Math.exp(-since / 320) + u;   // 찌가 잠겼다 떠오른다
    const wl = Math.hypot(f.wind.x, f.wind.y), wk = wl > 0 ? Math.min(46, wl * 0.11) / wl : 0;
    const slack = f.phase === 'flight' ? 0.06 : f.phase === 'settle' ? 0.16 : f.phase === 'reel' ? 0.03 : 0.22;   // 371 감는 동안은 줄이 거의 팽팽
    const span = Math.hypot(R.x - tipX, R.y - tipY);
    const C = { x: (tipX + R.x) / 2 + f.wind.x * wk, y: (tipY + R.y) / 2 + f.wind.y * wk + span * slack };
    far.lineStyle(1, LINE, 0.8).beginPath();
    const segs = Math.max(8, Math.min(40, Math.round(span / 10)));
    for (let i = 0; i <= segs; i++) {
      const t = i / segs, a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, c = t * t;
      const x = Math.round(a * tipX + b * C.x + c * R.x) + 0.5, y = Math.round(a * tipY + b * C.y + c * R.y) + 0.5;
      if (i === 0) far.moveTo(x, y); else far.lineTo(x, y);
    }
    far.strokePath();
    // 대 끝 가까이는 사람 칸 격자로 한 칸 더(줄이 대 끝에서 떨어져 보이지 않게)
    dot(near, cx(tipX), cy(tipY), LINE, 0.7);
    const gx = Math.round(R.x / u) * u, gy = Math.round(R.y / u) * u;
    const spin = (f.kind === 'lure' || f.kind === 'sinker') && f.phase === 'flight' && Math.floor(this.scene.time.now / 70) % 2 === 1;
    // 찌 채비 — 찌 아래 봉돌 · 바늘이 뒤따라 흔들린다(따로 흔들림)
    if (f.phase === 'flight' && (f.kind === 'ball' || f.kind === 'stick' || f.kind === 'sub')) {
      const sp = Math.hypot(f.rig.vx, f.rig.vy) || 1;
      const want = { x: R.x - (f.rig.vx / sp) * 9 * u, y: R.y - (f.rig.vy / sp) * 9 * u + 5 * u };
      const tr = this.trail ?? (this.trail = { ...want });
      const k = 1 - Math.exp(-dt * 9);
      tr.x += (want.x - tr.x) * k; tr.y += (want.y - tr.y) * k;
      far.lineStyle(1, LINE, 0.55).lineBetween(gx + 0.5, gy + 0.5, Math.round(tr.x) + 0.5, Math.round(tr.y) + 0.5);
      drawRigShape(far, 'sinker', Math.round(tr.x / u) * u, Math.round(tr.y / u) * u - u, u);
    } else this.trail = null;
    // 371 감기 — 물속 채비는 그리지 않고 줄이 수면을 뚫는 자리에 작은 물결 · 수면 찌는 뒤로 물결 자국(V)
    if (f.phase === 'reel') {
      const wdot = (x: number, y: number, c: number, a: number): void => { far.fillStyle(c, a).fillRect(Math.round(x / u) * u, Math.round(y / u) * u, u, u); };
      const sp = Math.hypot(f.rig.vx, f.rig.vy);
      if (f.wake && sp > 1) {
        const bx = -f.rig.vx / sp, by = -f.rig.vy / sp, px = -by, py = bx;
        for (let k = 2; k <= 9; k++) {
          const a = 0.75 - k * 0.06, w = k * 0.55;
          wdot(R.x + (bx * k * 1.6 + px * w) * u, R.y + (by * k * 1.6 + py * w + 1) * u, 0xdff0ff, a);
          wdot(R.x + (bx * k * 1.6 - px * w) * u, R.y + (by * k * 1.6 - py * w + 1) * u, 0xdff0ff, a);
        }
      }
      if (f.under) {
        const wob = Math.floor(this.scene.time.now / 120) % 2;
        for (let k = 1; k <= 2; k++) {   // 줄이 수면을 뚫는 자리 — 좌우로 벌어지는 물결
          wdot(R.x - (k + wob) * u, R.y + (k - 1) * u, 0xdff0ff, 0.85 - k * 0.2);
          wdot(R.x + (k + wob) * u, R.y + (k - 1) * u, 0xdff0ff, 0.85 - k * 0.2);
        }
        return;
      }
    }
    drawRigShape(far, f.kind, gx, gy - u, u, spin);
    // 엉킴 — 릴 둘레에 줄 뭉치
    if (f.phase === 'tangle') {
      const [wx, wy] = RodCastView.rodPoint(H, u, Lc, d, f, 0.05), ix = cx(wx), iy = cy(wy);
      const wob = Math.floor(since / 90);
      for (let k = 0; k < 9; k++) {
        const a = k * 0.9 + wob * 0.6;
        dot(near, ix + Math.round(Math.cos(a) * (2 + (k % 3))), iy + 1 + Math.round(Math.sin(a) * 2), LINE, 0.85);
      }
    }
  }

  /** 착수 물보라 — 작은 물방울이 튀어 오르다 떨어진다(크기 0~1) */
  splash(x: number, y: number, size01: number): void {
    const n = 6 + Math.round(size01 * 6);
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2, v = 14 + Math.random() * 18 * (0.6 + size01);
      const p = this.scene.add.rectangle(Math.round(x), Math.round(y), 2, 2, i % 3 === 0 ? 0xffffff : 0xcfe8f6).setDepth(22).setOrigin(0, 0);
      const dx = Math.cos(a) * v, dy = Math.sin(a) * v;
      this.scene.tweens.add({ targets: p, x: x + dx, duration: 420, ease: 'Linear' });
      this.scene.tweens.add({ targets: p, y: y + dy, duration: 210, ease: 'Quad.easeOut', yoyo: true, onComplete: () => p.destroy() });
    }
  }

  destroy(): void {
    this.scene.events.off(Phaser.Scenes.Events.POST_UPDATE, this.onPostUpdate, this);
    this.near.destroy();
    this.far.destroy();
  }
}
