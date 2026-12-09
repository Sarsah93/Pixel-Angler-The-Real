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
 *
 * 371(2) — 사용자 리포트 「뒷모습일 때 릴링 회수 시 찌와 라인이 캐릭터보다 앞에서 보임 … 목줄 때와 같은 실수」:
 *  - 줄 · 찌 · 물결은 땅 y 띠마다 깊이를 매긴다(`LeashBands` — 나무 · 건물 · 사람과 같은 규칙). 옛: 고정 깊이 23.
 *  - 대 · 매단 채비 · 줄의 점마다 3D 깊이를 세어 사람 그림 깊이 지도(`charDepthAt`)보다 뒤면 찍지 않는다(목줄 370(2)과 같은 자).
 *  - 쥔 손(장비창 손 칸): 왼손이면 대가 왼쪽으로 눕고 릴 핸들은 반대 손 쪽.
 *  - 채찍: 대 휨은 대 기울기의 각가속도로 구동하는 감쇠 스프링(젖힐 때 뒤로 · 놓은 뒤 튕겨 끝이 떨림) · 대 끝 잔상 · 놓은 직후 줄 고리.
 */
import Phaser from 'phaser';
import { castTheta, type CastStyleSpec, type ReelLook } from '@tra/core';
import { charDepthAt, rodHandAt } from '../../ui/CharacterSprite.js';
import { drawRigShape, type DangleKind } from './RodDangle.js';
import { LeashBands, handPoint, pointAboveGround } from './Leash3D.js';
import { DEPTH_CP, DEPTH_SP } from '../../vox/depth.js';
import { cv } from '../../ui/ColorAssist.js';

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
  /** 371 swing — 방아쇠 창. 371(2) 판정은 시간(± 창 ms) — 그 시간 동안 대 끝이 지나는 기울기 [lo, hi] · 가운데. 놓았으면 없음 */
  /** 371(5) mark = 누른 자리(기울기 · 황동 안인가 · 보이는 정도) — 누른 뒤 1초 남는다 */
  trigger?: { theta: number; lo: number; hi: number; mark?: { theta: number; inside: boolean; a: number } | null };
  /** flight · settle · tangle — 채비 화면 자리(y = 땅 y − 높이) · 속도 · 371(2) 땅 y(깊이 띠) */
  rig?: { x: number; y: number; vx: number; vy: number; gy?: number };
  /** 371(2) 사람 발 땅 y(대 · 줄 깊이의 기준) */
  footY: number;
  /** 371(2) 대를 쥔 손(장비창 손 칸) — 릴 핸들은 반대 손 */
  hand: 'L' | 'R';
  /** 371(2) 감는 중 릴 핸들 자리(0 ~ 3 — 12 · 3 · 6 · 9시) */
  crank?: number;
  /** 바람(지도 px/s² — 줄이 휜다) */
  wind: { x: number; y: number };
  /** settle · tangle 경과(ms) */
  since?: number;
  /** 371 reel — 채비가 물속(봉돌 · 루어 · 수중찌)이면 그림 대신 줄이 수면을 뚫는 자리만 */
  under?: boolean;
  /** 371 reel — 수면 위를 끌려오는 찌(뒤로 물결 자국) */
  wake?: boolean;
  /** 371(3) reel — 채비 저항이 당기는 초릿대 처짐 목표(대 길이 대비 · 휨새 p — 대 위 점 t의 처짐 = frac × t^p) */
  pull?: { frac: number; p: number };
  /** 371(3) 그리기 안 — 스프링을 거친 처짐을 줄 방향으로 편 값(대 끝 몫 px · 휨새) */
  pullVec?: { x: number; y: number; p: number };
  /** 371(4) 던지기 물리(core `CastFlightSim`) — 있으면 매단 채비 · 날아가는 채비 · 줄을 이 값으로 그린다 */
  sim?: CastSimDraw;
}

/**
 * 371(4) 던지기 물리 한 프레임 — 자리는 m(손 기준 지도 틀 · z 위).
 * 371(5) 화면 자리 = 발(물리 원점) + 점 × px/m — 지도 자(세 고리 · 예상 자리 · 물 · 땅 판정과 같은 자). 높이는 땅 자리 − 높이 × px/m.
 *   옛 식은 놓는 순간 그림의 대 끝(사람 크기 자)을 닻으로 잡아 대 기울기만큼 착수가 2 ~ 4m 어긋났다(사용자 리포트 「이렇게까지 뒤로 갈 일이야?」).
 * 그림의 대 끝은 사람 크기 자라 지도 자리와 다르다 — 그 차이(닻 − 닻의 지도 자리)를 `lift`(0 ~ 1)만큼 모든 점에 더한다(휘두르는 동안 1 → 놓은 뒤 0).
 * 줄 마디는 남은 차이를 그릴 때 대 끝 1 → 채비 0으로 줄 따라 고르게 나눠 더한다(점마다 거리로 붙이면 대 끝에서 줄이 꺾였다).
 */
export interface CastSimDraw {
  released: boolean;
  anchor: { x: number; y: number; gy: number } | null;
  anchorSim: [number, number, number];
  tipSim: [number, number, number];
  ppm: number;
  /** 371(5) 물리 원점(발)의 화면 자리 — 휘두르기 시작할 때 굳힌다 */
  origin: { x: number; gy: number };
  /** 371(5) 그림의 대 끝 높이를 따라가는 몫(휘두름 1 · 놓은 뒤 시간과 채비 높이로 0까지 · 내려앉으면 0) */
  lift: number;
  /** 줄 마디(대 끝 → 채비) — 놓기 전에는 대 끝 · 채비 둘 */
  nodes: [number, number, number][];
  rig: [number, number, number];
  /** 찌 채비의 봉돌(찌 아래 · 따로 난다) */
  lead?: [number, number, number];
}

/** 371(4) sim 점 → 화면(지도 px) — `CastSimDraw` 설명대로 */
export function simToScreen(s: CastSimDraw, p: [number, number, number], tip: { x: number; y: number; gy: number }): { x: number; y: number; gy: number } {
  const rel = s.released && s.anchor, a = rel ? s.anchor! : tip, o = rel ? s.anchorSim : s.tipSim;
  const map = (q: [number, number, number]): { x: number; y: number; gy: number } => {
    const gy = s.origin.gy + q[1] * s.ppm;
    return { x: s.origin.x + q[0] * s.ppm, y: gy - q[2] * s.ppm, gy };
  };
  const m = map(p), mo = map(o), k = s.lift;
  return { x: m.x + (a.x - mo.x) * k, y: m.y + (a.y - mo.y) * k, gy: m.gy + (a.gy - mo.gy) * k };
}

/** 371(5) 줄 마디 화면 자리 — 끝 점(채비)은 그대로 · 그림의 대 끝과의 차이를 대 끝 1 → 채비 0으로 고르게 더한다 */
export function simLinePoints(s: CastSimDraw, tip: { x: number; y: number; gy: number }): { x: number; y: number; gy: number }[] {
  const pts = s.nodes.map((p) => simToScreen(s, p, tip));
  const R = simToScreen(s, s.rig, tip);
  if (pts.length < 2) pts.push(R); else pts[pts.length - 1] = R;
  const st = simToScreen(s, s.tipSim, tip), ex = tip.x - st.x, ey = tip.y - st.y, eg = tip.gy - st.gy, N = pts.length - 1;
  for (let i = 0; i < N; i++) { const w = 1 - i / N; pts[i] = { x: pts[i]!.x + ex * w, y: pts[i]!.y + ey * w, gy: pts[i]!.gy + eg * w }; }
  return pts;
}

interface Hang { x: number; y: number; vx: number; vy: number; tx: number; ty: number }

export class RodCastView {
  private readonly near: Phaser.GameObjects.Graphics;
  /** 371(2) 줄 · 찌 · 물결 — 땅 y 띠마다 깊이 */
  private readonly bands: LeashBands;
  /** 371(2) 대 휨 스프링(+ = 대 기울기가 커지는 쪽 = 휘두름의 뒤) · 직전 기울기 · 각속도 */
  private bend = 0;
  /** 371(3) 회수 처짐(스프링) · 휨새 */
  private pullX = 0;
  private pullV = 0;
  private pullP = 2.4;
  private bendV = 0;
  private prevTheta: number | null = null;
  private prevOmega = 0;
  /** 371(2) 대 끝 잔상(세계 px · 남은 시간 ms) · 비행 시작 시각(줄 고리) */
  private tipTrail: { x: number; y: number; t: number }[] = [];
  private flightAt = 0;
  private lastPhase: RodCastPhase | null = null;
  private hang: Hang | null = null;
  private trail: { x: number; y: number } | null = null;
  private lastTip = { x: 0, y: 0 };
  private lastTipGy = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly getImage: () => Phaser.GameObjects.Image | undefined,
    private readonly getFrame: () => RodCastFrame | null,
    depthOf: (groundY: number) => number = (y) => 20 + y * 0.001,
  ) {
    this.near = scene.add.graphics().setVisible(false);
    this.bands = new LeashBands(scene, depthOf, 0.0007);
    scene.events.on(Phaser.Scenes.Events.POST_UPDATE, this.onPostUpdate, this);
  }

  /** 362 표적 호의 황동 칸 둘레(세계 px) — 처음 던질 때 가리킴 가이드가 짚는다. 힘을 모으는 중이 아니면 null */
  targetRect: Phaser.Geom.Rectangle | null = null;
  /** 371 휘두르는 동안 방아쇠 창(황동)의 세계 사각형 — 안내 말풍선이 가리킨다 */
  triggerRect: Phaser.Geom.Rectangle | null = null;

  /** 지금 대 끝(세계 px) — 휘두름에서 채비를 놓는 자리 */
  get tip(): { x: number; y: number } { return { ...this.lastTip }; }
  /** 371(4) 대 끝 화면 자리 + 그 땅 y(던지기 물리의 닻) */
  get tipGround(): { x: number; y: number; gy: number } { return { ...this.lastTip, gy: this.lastTipGy }; }

  private onPostUpdate(_t: number, delta: number): void {
    const f = this.getFrame(), img = this.getImage();
    if (!f || !img || !img.active || !img.visible) { this.hide(); return; }
    this.draw(f, img, Math.min(delta, 100) / 1000);
  }

  private hide(): void {
    this.near.clear().setVisible(false);
    this.bands.clear();
    this.hang = null;
    this.trail = null;
    this.prevTheta = null; this.bend = 0; this.bendV = 0; this.tipTrail = []; this.lastPhase = null; this.pullX = 0; this.pullV = 0;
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
      // 371(3) 회수 — 채비 쪽(줄 방향)으로 당겨진 초릿대
      if (f.pullVec) { const q = Math.pow(t, f.pullVec.p); x += f.pullVec.x * q; y += f.pullVec.y * q; }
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

  /**
   * 371(2) 대 휨 스프링 — 대 기울기의 각가속도가 끝을 반대로 민다(젖히고 끌어올 때 뒤로 휘고, 45°에서 탁 멈추면 앞으로 튕겨 2 ~ 3번 떨림).
   * 「휘두름의 뒤」(+) = 대 기울기가 커지는 쪽. 감쇠 0.18 · 3.2Hz.
   */
  private stepBend(theta: number, dt: number, phase: RodCastPhase): number {
    if (dt <= 0) return this.bend;
    const jump = this.prevTheta === null || this.lastPhase === null || (phase === 'charge' && this.lastPhase !== 'charge');
    if (jump) { this.prevTheta = theta; this.prevOmega = 0; this.bend = 0; this.bendV = 0; return 0; }
    const omega = (theta - this.prevTheta!) / dt, alpha = (omega - this.prevOmega) / dt;
    this.prevTheta = theta; this.prevOmega = omega;
    const K = 404, C = 7.2, G = 0.14;
    const steps = 6, h = dt / steps;
    for (let i = 0; i < steps; i++) {
      this.bendV += (-K * this.bend - C * this.bendV - G * Math.max(-6000, Math.min(6000, alpha))) * h;
      this.bend += this.bendV * h;
    }
    this.bend = Math.max(-1.3, Math.min(1.5, this.bend));
    return this.bend;
  }

  private draw(f0: RodCastFrame, img: Phaser.GameObjects.Image, dt: number): void {
    const H = RodCastView.handOf(img), u = H.u, Lc = RodCastView.lengthCells(f0.lengthM);
    // 371(2) 대 휨 — 엉킴만 씬 값(흔들림) · 나머지는 스프링
    const spring = this.stepBend(f0.theta, dt, f0.phase);
    const f: RodCastFrame = f0.phase === 'tangle' ? f0 : { ...f0, lagBend: spring + (f0.phase === 'swing' ? 0 : 0) };
    // 371(3) 회수 처짐 — 장력 목표를 스프링(3.2Hz · 감쇠 0.18)으로 따라가 까딱 · 들어 올릴 때 튕김이 생긴다
    {
      const want = f0.phase === 'reel' && f0.pull ? f0.pull.frac : 0;
      if (f0.pull) this.pullP = f0.pull.p;
      const n = 6, h = dt / n;
      for (let i = 0; i < n && dt > 0; i++) { this.pullV += (404 * (want - this.pullX) - 7.2 * this.pullV) * h; this.pullX += this.pullV * h; }
      this.pullX = Math.max(-0.05, Math.min(0.2, this.pullX));
      if (Math.abs(this.pullX) > 2e-4 && f.rig) {
        const Hh = RodCastView.handOf(img), L0 = RodCastView.lengthCells(f0.lengthM), d0 = RodCastView.rodDir(f.aim, f.theta, f.sideDeg);
        // 3D(rodDir 틀 — 땅 거리 = 화면 y ÷ sin20 · 높이 = 화면 y × cos20)에서 대 끝 → 채비 방향의 「대 축에 수직인 몫」으로 휜다
        //   (화면 평면에서 줄 쪽으로 당기면 정면 · 뒷모습처럼 줄이 대와 거의 나란할 때 대가 휘지 않고 짧아지기만 했다)
        const L = L0 * Hh.u, gR = f.rig.gy ?? f.rig.y;
        const zH = Math.max(0, (f.footY - Hh.y) / CP), zR = Math.max(0, (gR - f.rig.y) / CP);
        const rig3: [number, number, number] = [f.rig.x - Hh.x, (gR - f.footY) / SP, zR - zH];
        const ux0 = rig3[0] - d0[0] * L, uy0 = rig3[1] - d0[1] * L, uz0 = rig3[2] - d0[2] * L;
        const ud = ux0 * d0[0] + uy0 * d0[1] + uz0 * d0[2];
        let wx = ux0 - ud * d0[0], wy = uy0 - ud * d0[1], wz = uz0 - ud * d0[2];
        const wl = Math.hypot(wx, wy, wz) || 1; wx /= wl; wy /= wl; wz /= wl;
        const [px, py] = RodCastView.proj([wx, wy, wz]), a = this.pullX * L;
        f.pullVec = { x: px * a, y: py * a, p: this.pullP };
      }
    }
    if (f.phase === 'flight' && this.lastPhase !== 'flight') this.flightAt = this.scene.time.now;
    this.lastPhase = f.phase;
    const d = RodCastView.rodDir(f.aim, f.theta, f.sideDeg);
    const near = this.near;
    near.clear().setVisible(true).setDepth(img.depth + 0.0006);
    this.bands.begin(LINE);
    const cx = (wx: number) => Math.round((wx - H.left) / u), cy = (wy: number) => Math.round((wy - H.top) / u);
    // ── 371(2) 입체 가림 — 사람 그림 깊이 지도보다 뒤인 점은 찍지 않는다 ──
    const depthAt = (wx: number, wy: number): number | null => charDepthAt(img, wx, wy);
    const occ = (wx: number, wy: number, w: number): boolean => { const dd = depthAt(wx + 0.5 * u, wy + 0.5 * u); return dd !== null && dd > w + 1.5; };
    // ── 371(5) 대 · 릴 · 매단 채비는 쥔 손이 몸의 어느 쪽인가로 먼저 가른다(기하 — 깊이 숫자만으로는 SD 큰 머리를 뚫고 나왔다) ──
    //   대는 쥔 손을 지나는 세로 면 안에서만 움직인다. 손이 카메라 반대쪽이면 그 면이 몸 가운데보다 뒤 → 몸 · 머리에 늘 가려진다
    //   (사용자 리포트 「손이 몸 뒤쪽이면 어떠한 일이 있더라도 몸 앞으로 나오면 안 됨」 — 오른손이면 왼쪽 위 · 왼쪽 · 왼쪽 아래 / 왼손이면 오른쪽 위 · 오른쪽 · 오른쪽 아래).
    //   위 · 아래를 보는 방향은 젖힌 대가 큰 머리 뒤를 지난다 → 손보다 위 칸(머리)에 가려진다(사용자 결정 — 손이 카메라 쪽인 뒷모습 대각선 포함).
    //   옆모습(오른쪽 · 왼쪽 정면)에 손이 카메라 쪽이면 대가 뺨 앞을 지나므로 실제 깊이 그대로.
    const side = f.hand === 'L' ? { x: f.aim.y, y: -f.aim.x } : { x: -f.aim.y, y: f.aim.x };
    const handFar = side.y < -0.3, headHides = Math.abs(f.aim.y) > 0.3;
    const occRod = (wx: number, wy: number, w: number): boolean => {
      const dd = depthAt(wx + 0.5 * u, wy + 0.5 * u);
      if (dd === null) return false;
      if (handFar || (headHides && wy < H.y - u)) return true;
      return dd > w + 1.5;
    };
    const hp = handPoint(H.x, H.y, f.footY, depthAt);
    const dw = (d[1] * DEPTH_CP + d[2] * DEPTH_SP) * Lc * u;   // 대를 따라 손 → 끝 깊이 차
    const gTip = f.footY + d[1] * Lc * u;                       // 대 끝의 땅 y
    /** 대 위 점 t의 땅 y 띠 — 몸 가까이(±12px)는 사람 바로 앞 그래픽 */
    const rodG = (t: number): Phaser.GameObjects.Graphics => { const gy = f.footY + d[1] * Lc * u * t; return Math.abs(gy - f.footY) < 12 ? near : this.bands.at(gy); };
    const dot = (g: Phaser.GameObjects.Graphics, ix: number, iy: number, c: number, a = 1) => g.fillStyle(c, a).fillRect(H.left + ix * u, H.top + iy * u, u, u);
    const odot = (g: Phaser.GameObjects.Graphics, ix: number, iy: number, w: number, c: number, a = 1): void => {
      const wx = H.left + ix * u, wy = H.top + iy * u;
      if (!occRod(wx, wy, w)) g.fillStyle(c, a).fillRect(wx, wy, u, u);
    };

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

    // ── 371 방아쇠 창(휘두르는 동안) — 대 끝이 지나갈 길 위. 371(2) 황동 = 판정 시간(±창) 동안 대 끝이 지나는 기울기 ──
    this.triggerRect = null;
    if (f.trigger) {
      const tg = f.trigger, half = Math.max(2, (tg.hi - tg.lo) / 2), mk = tg.mark;
      let prev: [number, number] | null = null;
      let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
      const lo = Math.min(tg.lo - half * 2, mk ? mk.theta - 2 : Infinity), hi = Math.max(tg.hi + half * 2, mk ? mk.theta + 2 : -Infinity);
      for (let i = 0; i <= 40; i++) {
        const th = lo + ((hi - lo) * i) / 40, dd = RodCastView.rodDir(f.aim, th, f.sideDeg);
        const [px, py] = RodCastView.proj(dd), ix = cx(H.x + px * Lc * u), iy = cy(H.y + py * Lc * u);
        if (prev && prev[0] === ix && prev[1] === iy) continue;
        prev = [ix, iy];
        const inT = th >= tg.lo && th <= tg.hi;
        if (inT) {
          const wx = H.left + ix * u, wy = H.top + iy * u;
          bx0 = Math.min(bx0, wx); by0 = Math.min(by0, wy); bx1 = Math.max(bx1, wx + 2 * u); by1 = Math.max(by1, wy + 2 * u);
          dot(near, ix + 1, iy + 2, 0x1a1d24, 0.7); dot(near, ix + 2, iy + 1, 0x1a1d24, 0.7); dot(near, ix, iy, BRASS); dot(near, ix + 1, iy, BRASS); dot(near, ix, iy + 1, BRASS_DIM); dot(near, ix + 1, iy + 1, BRASS_DIM);
        } else if (i % 2 === 0) { dot(near, ix + 1, iy + 1, 0x1a1d24, 0.55); dot(near, ix, iy, 0xf4f1e8, 0.9); }
      }
      if (bx1 > bx0) this.triggerRect = new Phaser.Geom.Rectangle(bx0, by0, bx1 - bx0, by1 - by0);
      // 371(5) 누른 자리 — 황동 안 초록 · 밖 빨강(호의 뒤쪽 = 일찍 · 앞쪽 = 늦게 — 사용자 결정 「막대를 호에 합치기」)
      if (mk && mk.a > 0) {
        const [px, py] = RodCastView.proj(RodCastView.rodDir(f.aim, mk.theta, f.sideDeg)), ix = cx(H.x + px * Lc * u), iy = cy(H.y + py * Lc * u);
        const col = cv(mk.inside ? 0x4af2a1 : 0xff6a5a);
        for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
          const m = Math.abs(dx) + Math.abs(dy);
          if (m <= 3) dot(near, ix + dx, iy + dy, m === 3 ? 0x1a1d24 : m === 0 ? 0xffffff : col, mk.a);
        }
      }
    }

    // ── 371(2) 대 끝 잔상 — 휘두르는 동안 · 놓은 직후(채찍 끝이 그은 자리) ──
    const now = this.scene.time.now;
    this.tipTrail = this.tipTrail.filter((p) => now - p.t < 110);
    for (let i = 1; i < this.tipTrail.length; i++) {
      const a = this.tipTrail[i - 1]!, b = this.tipTrail[i]!, k = 1 - (now - b.t) / 110;
      const m = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / u));
      for (let j = 0; j <= m; j += 2) dot(near, cx(a.x + ((b.x - a.x) * j) / m), cy(a.y + ((b.y - a.y) * j) / m), 0xf4f1e8, 0.45 * k);
    }

    // ── 대 — 손잡이(손 뒤 · 굵게) · 블랭크(가늘게) · 가이드 — 371(2) 점마다 입체 가림 · 땅 y 띠 ──
    let lastX = NaN, lastY = NaN;
    const n = Math.ceil(Lc * (1 + ROD_BUTT)) * 2;
    for (let i = 0; i <= n; i++) {
      const t = -ROD_BUTT + ((1 + ROD_BUTT) * i) / n;
      const [wx, wy] = RodCastView.rodPoint(H, u, Lc, d, f, t), ix = cx(wx), iy = cy(wy);
      if (ix === lastX && iy === lastY) continue;
      lastX = ix; lastY = iy;
      const w = hp.w + dw * t, g = rodG(t);
      if (t < 0.06) { odot(g, ix, iy, w, GRIP); odot(g, ix, iy + 1, w, GRIP); }
      else odot(g, ix, iy, w, BLANK);
    }
    for (const t of [0.34, 0.54, 0.71, 0.85]) {
      const [wx, wy] = RodCastView.rodPoint(H, u, Lc, d, f, t);
      odot(rodG(t), cx(wx), cy(wy) + 1, hp.w + dw * t, GUIDE);
    }
    // ── 릴 — 손 조금 앞 · 대 아래(베이트는 위) · 371(2) 핸들은 반대 손 쪽(감는 동안 돈다) ──
    {
      const [wx, wy] = RodCastView.rodPoint(H, u, Lc, d, f, 0.05), ix = cx(wx), iy = cy(wy), w = hp.w + dw * 0.05;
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
          odot(near, ix + ox + k, iy + oy + j, w, ch === 'k' ? 0x1c1e22 : ch === 'm' ? 0x9aa3ad : 0x5f6874);
        }));
        // 핸들 — 대를 쥔 손의 반대쪽(그 사람 기준) · 감는 중이면 넉 자리로 돈다
        // 그 사람의 오른쪽 = (−aim.y, aim.x)(rodDir의 옆 방향 — 아래를 볼 때 화면 왼쪽) · 오른손잡이는 그 반대(왼쪽)
        const sgn = f.hand === 'L' ? 1 : -1;
        const side: [number, number, number] = [sgn * -f.aim.y, sgn * f.aim.x, 0];
        const [sx, sy] = RodCastView.proj(side), sl = Math.hypot(sx, sy) || 1;
        const hx = sx / sl, hy = sy / sl;
        // 374 손잡이는 핸들 축(옆)에 수직인 면에서 돈다 — 0 위(대 쪽) · 1 앞(대 끝 쪽) · 2 아래 · 3 뒤(몸 쪽) = 몸 그림 넉 장(`vox/model.mjs` crankPhase)과 같은 원.
        //   전에는 축 방향(옆)과 화면 세로로 돌아 손과 어긋나 거꾸로 감는 것처럼 보였다(사용자 「위에서 아래로 · 몸쪽에서 앞으로」).
        const ph = ((f.crank ?? 1) % 4) * (Math.PI / 2), cr = Math.cos(ph), sr = Math.sin(ph);
        const al = Math.hypot(f.aim.x, f.aim.y) || 1, ax = f.aim.x / al, ay = f.aim.y / al, c52 = Math.cos((52 * Math.PI) / 180), s52 = Math.sin((52 * Math.PI) / 180);
        const KR = 2.2;   // 손잡이 원 반지름(칸)
        const [kdx, kdy] = RodCastView.proj([KR * (-ax * s52 * cr + ax * c52 * sr), KR * (-ay * s52 * cr + ay * c52 * sr), KR * (c52 * cr + s52 * sr)]);
        const kx = Math.round(ix + hx * 2.5 + kdx), ky = Math.round(iy + oy + 1 + hy * 2.5 + kdy);
        const sideW = w + (side[1] * DEPTH_CP) * 3 * u;
        odot(near, Math.round(ix + hx * 1.5), Math.round(iy + oy + 1 + hy * 1.5), sideW, 0x1c1e22);
        odot(near, kx, ky, sideW, 0xd8dde3);
      }
    }
    const [tipX, tipY] = RodCastView.rodPoint(H, u, Lc, d, f, 1);
    this.lastTip = { x: tipX, y: tipY };
    this.lastTipGy = gTip;
    const wTip = hp.w + dw;
    if (f.phase === 'swing' || (f.phase === 'flight' && now - this.flightAt < 130)) this.tipTrail.push({ x: tipX, y: tipY, t: now });

    // ── 대 끝에 매단 채비(던지기 전) — 진자 · 371(2) 입체 가림 ──
    if (f.sim && !f.sim.released && f.phase === 'swing') {
      // 371(4) 휘두르는 동안 — 물리의 채비 자리(대 끝에 끌려오는 진자 · 놓는 순간에도 대 끝 뒤에 있다)
      this.drawSimLine(f, f.sim, { x: tipX, y: tipY, gy: gTip }, wTip, occRod, now);   // 371(5) 휘두르는 동안 매단 채비도 대와 같은 가림
      this.hang = null;
      this.bands.end();
      return;
    }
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
      const gH = Math.abs(gTip - f.footY) < 12 ? near : this.bands.at(gTip);
      // 매단 줄의 깊이 — 대 끝에서 아래로 내려온 만큼 앞으로(높이가 낮아진다)
      for (let k = 1; k <= m; k++) {
        const py = Math.round(y0 + ((y1 - y0) * k) / m);
        odot(gH, Math.round(x0 + ((x1 - x0) * k) / m), py, wTip - (py - y0) * u * (DEPTH_SP / DEPTH_CP), LINE, 0.7);
      }
      if (!occRod(H.left + x1 * u, H.top + y1 * u, wTip - (y1 - y0) * u * (DEPTH_SP / DEPTH_CP))) drawRigShape(gH, f.kind, H.left + x1 * u, H.top + y1 * u, u);
      this.bands.end();
      return;
    }
    this.hang = null;
    if (f.sim && f.phase !== 'reel') {
      // 371(4) 날아가는 · 내려앉는 채비와 줄 — 물리의 줄 마디 그대로(공기에 밀려 배가 지고 · 채비보다 늦게 내려앉는다)
      this.drawSimLine(f, f.sim, { x: tipX, y: tipY, gy: gTip }, wTip, occ, now);
      if (f.phase === 'tangle') this.drawTangle(f, H, u, Lc, d, hp.w + dw * 0.05, f.since ?? 0);
      this.bands.end();
      return;
    }
    if (!f.rig) { this.bands.end(); return; }

    // ── 날아가는 · 내려앉은 채비 — 대 끝에서 줄(바람 쪽으로 휨 · 내려앉으면 늘어짐) · 371(2) 땅 y 띠 · 입체 가림 ──
    const R = { x: f.rig.x, y: f.rig.y };
    const gR = f.rig.gy ?? f.rig.y;
    const since = f.since ?? 0;
    if (f.phase === 'settle') R.y += Math.sin(since * 0.024) * 2.2 * u * Math.exp(-since / 320) + u;   // 찌가 잠겼다 떠오른다
    const wl = Math.hypot(f.wind.x, f.wind.y), wk = wl > 0 ? Math.min(46, wl * 0.11) / wl : 0;
    // 371(2) 놓은 직후 줄이 고리로 펴져 나간다(처짐이 크게 시작해 0.12초에 잦아든다)
    const loop = f.phase === 'flight' ? 0.28 * Math.exp(-(now - this.flightAt) / 120) : 0;
    const slack = (f.phase === 'flight' ? 0.06 : f.phase === 'settle' ? 0.16 : f.phase === 'reel' ? 0.03 : 0.22) + loop;   // 371 감는 동안은 줄이 거의 팽팽
    const span = Math.hypot(R.x - tipX, R.y - tipY);
    const C = { x: (tipX + R.x) / 2 + f.wind.x * wk, y: (tipY + R.y) / 2 + f.wind.y * wk + span * slack };
    const wR = pointAboveGround(R.x, R.y, gR).w;
    // 371(5) 감는 동안 물리 줄이 있으면 그 마디대로(늘어진 줄이 먼저 펴진다 — 착수 때 줄이 순간이동하지 않는다)
    const simReel = f.phase === 'reel' && !!f.sim;
    if (simReel) this.drawSimLine(f, f.sim!, { x: tipX, y: tipY, gy: gTip }, wTip, occ, now, true);
    const segs = simReel ? -1 : Math.max(8, Math.min(400, Math.round(span)));
    let lx = NaN, ly = NaN;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs, a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, c = t * t;
      const x = Math.round(a * tipX + b * C.x + c * R.x), y = Math.round(a * tipY + b * C.y + c * R.y);
      if (x === lx && y === ly) continue;
      lx = x; ly = y;
      const gy = gTip + (gR - gTip) * t, w = wTip + (wR - wTip) * t;
      if (occ(x - 0.5 * u, y - 0.5 * u, w)) continue;
      this.bands.at(gy).fillStyle(LINE, 0.8).fillRect(x, y, 1, 1);
    }
    const rigG = this.bands.at(gR);
    const gx = Math.round(R.x / u) * u, gyR = Math.round(R.y / u) * u;
    const spin = (f.kind === 'lure' || f.kind === 'sinker') && f.phase === 'flight' && Math.floor(now / 70) % 2 === 1;
    // 찌 채비 — 찌 아래 봉돌 · 바늘이 뒤따라 흔들린다(따로 흔들림)
    if (f.phase === 'flight' && (f.kind === 'ball' || f.kind === 'stick' || f.kind === 'sub')) {
      const sp = Math.hypot(f.rig.vx, f.rig.vy) || 1;
      const want = { x: R.x - (f.rig.vx / sp) * 9 * u, y: R.y - (f.rig.vy / sp) * 9 * u + 5 * u };
      const tr = this.trail ?? (this.trail = { ...want });
      const k = 1 - Math.exp(-dt * 9);
      tr.x += (want.x - tr.x) * k; tr.y += (want.y - tr.y) * k;
      rigG.lineStyle(1, LINE, 0.55).lineBetween(gx + 0.5, gyR + 0.5, Math.round(tr.x) + 0.5, Math.round(tr.y) + 0.5);
      drawRigShape(rigG, 'sinker', Math.round(tr.x / u) * u, Math.round(tr.y / u) * u - u, u);
    } else this.trail = null;
    // 371 감기 — 물속 채비는 그리지 않고 줄이 수면을 뚫는 자리에 작은 물결 · 수면 찌는 뒤로 물결 자국(V)
    if (f.phase === 'reel') {
      const wdot = (x: number, y: number, c: number, a: number): void => { if (!occ(x, y, wR)) rigG.fillStyle(c, a).fillRect(Math.round(x / u) * u, Math.round(y / u) * u, u, u); };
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
        const wob = Math.floor(now / 120) % 2;
        for (let k = 1; k <= 2; k++) {   // 줄이 수면을 뚫는 자리 — 좌우로 벌어지는 물결
          wdot(R.x - (k + wob) * u, R.y + (k - 1) * u, 0xdff0ff, 0.85 - k * 0.2);
          wdot(R.x + (k + wob) * u, R.y + (k - 1) * u, 0xdff0ff, 0.85 - k * 0.2);
        }
        this.bands.end();
        return;
      }
    }
    if (!occ(gx, gyR - u, wR)) drawRigShape(rigG, f.kind, gx, gyR - u, u, spin);
    // 엉킴 — 릴 둘레에 줄 뭉치
    if (f.phase === 'tangle') this.drawTangle(f, H, u, Lc, d, hp.w + dw * 0.05, since);
    this.bands.end();
  }

  /** 엉킴 · 백래시 — 릴 둘레에 줄 뭉치 */
  private drawTangle(f: RodCastFrame, H: { x: number; y: number; left: number; top: number }, u: number, Lc: number, d: [number, number, number], w: number, since: number): void {
    const [wx, wy] = RodCastView.rodPoint(H, u, Lc, d, f, 0.05), ix = Math.round((wx - H.left) / u), iy = Math.round((wy - H.top) / u);
    const wob = Math.floor(since / 90);
    for (let k = 0; k < 9; k++) {
      const a = k * 0.9 + wob * 0.6, px = H.left + (ix + Math.round(Math.cos(a) * (2 + (k % 3)))) * u, py = H.top + (iy + 1 + Math.round(Math.sin(a) * 2)) * u;
      const dd = charDepthAt(this.getImage()!, px + 0.5 * u, py + 0.5 * u);
      if (dd === null || dd <= w + 1.5) this.near.fillStyle(LINE, 0.85).fillRect(px, py, u, u);
    }
  }

  /**
   * 371(4) 물리 줄 · 채비 그리기 — 줄 마디를 잇는 1px 선(땅 y 띠 · 입체 가림) · 채비 모양 · 찌 채비 봉돌(찌 아래 목줄).
   * 대 끝 가까운 점은 그림의 대 끝에 붙는다(`simToScreen`).
   */
  private drawSimLine(f: RodCastFrame, s: CastSimDraw, tip: { x: number; y: number; gy: number }, wTip: number,
    occ: (wx: number, wy: number, w: number) => boolean, now: number, lineOnly = false): void {
    const H = RodCastView.handOf(this.getImage()!), u = H.u;
    const pts = simLinePoints(s, tip), R = pts[pts.length - 1]!;
    const wR = pointAboveGround(R.x, R.y, R.gy).w;
    // 줄 — 마디마다 곧게 잇고 픽셀마다 땅 y · 깊이를 섞는다
    let lx = NaN, ly = NaN;
    const total = pts.length - 1;
    for (let i = 0; i < total; i++) {
      const a = pts[i]!, b = pts[i + 1]!, m = Math.max(1, Math.min(600, Math.round(Math.hypot(b.x - a.x, b.y - a.y))));
      for (let j = 0; j <= m; j++) {
        const t = j / m, x = Math.round(a.x + (b.x - a.x) * t), y = Math.round(a.y + (b.y - a.y) * t);
        if (x === lx && y === ly) continue;
        lx = x; ly = y;
        const along = (i + t) / total, gy = a.gy + (b.gy - a.gy) * t, w = wTip + (wR - wTip) * along;
        if (occ(x - 0.5 * u, y - 0.5 * u, w)) continue;
        this.bands.at(gy).fillStyle(LINE, 0.8).fillRect(x, y, 1, 1);
      }
    }
    if (lineOnly) return;   // 371(5) 감는 동안 — 줄만(채비 · 물결은 감기 그림이)
    const rigG = this.bands.at(R.gy);
    const gx = Math.round(R.x / u) * u, gyR = Math.round(R.y / u) * u;
    if (s.lead) {
      const L = simToScreen(s, s.lead, tip), lg = this.bands.at(L.gy);
      lg.lineStyle(1, LINE, 0.55).lineBetween(gx + 0.5, gyR + 0.5, Math.round(L.x) + 0.5, Math.round(L.y) + 0.5);
      if (!occ(L.x, L.y - u, pointAboveGround(L.x, L.y, L.gy).w)) drawRigShape(lg, 'sinker', Math.round(L.x / u) * u, Math.round(L.y / u) * u - u, u);
    }
    const spin = (f.kind === 'lure' || f.kind === 'sinker') && f.phase === 'flight' && Math.floor(now / 70) % 2 === 1;
    let ry = gyR - u;
    if (f.phase === 'settle') ry += Math.round(Math.sin((f.since ?? 0) * 0.024) * 2.2 * Math.exp(-(f.since ?? 0) / 320)) * u + u;   // 찌가 잠겼다 떠오른다
    if (!occ(gx, ry, wR)) drawRigShape(rigG, f.kind, gx, ry, u, spin);
  }

  /** 착수 물보라 — 작은 물방울이 튀어 오르다 떨어진다(크기 0~1) */
  splash(x: number, y: number, size01: number, depth = 22): void {
    const n = 6 + Math.round(size01 * 6);
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2, v = 14 + Math.random() * 18 * (0.6 + size01);
      const p = this.scene.add.rectangle(Math.round(x), Math.round(y), 2, 2, i % 3 === 0 ? 0xffffff : 0xcfe8f6).setDepth(depth).setOrigin(0, 0);
      const dx = Math.cos(a) * v, dy = Math.sin(a) * v;
      this.scene.tweens.add({ targets: p, x: x + dx, duration: 420, ease: 'Linear' });
      this.scene.tweens.add({ targets: p, y: y + dy, duration: 210, ease: 'Quad.easeOut', yoyo: true, onComplete: () => p.destroy() });
    }
  }

  destroy(): void {
    this.scene.events.off(Phaser.Scenes.Events.POST_UPDATE, this.onPostUpdate, this);
    this.near.destroy();
    this.bands.destroy();
  }
}
