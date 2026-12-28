/**
 * @file TrapHaulField.ts
 * @description 408(2) — 통발 줄을 탑다운 필드에서 걷는다(사용자 결정 「탑다운 먼저 · 대 · 밑밥처럼」).
 *
 * 주인공은 물가에서 부표 쪽을 보고 숙여 앉아 손을 번갈아 줄을 끌어 올린다(복셀 자세 `haul` 두 장).
 * 줄이 짧아지는 만큼 통발이 다가온다 — 바닥을 끌리는 동안은 흐린 물속 그림자, 물기둥을 오를 때 점점 또렷해지고,
 * 수면을 깨고 나오면 물을 줄줄 흘리며 들린 뒤 발치에 놓인다.
 *  - 무게: 줄 색(바랜 삼 → 주황 → 빨강) · 팽팽함(처짐이 사라짐) · 움찔(산 것)
 *  - 걸림: 줄이 멈추고 빨갛게 떤다 — 마우스를 좌우로 흔들어 뺀다
 *  - 다음 손: 머리 옆 1px 마우스 그림의 그 쪽 단추가 깜빡인다(글 대신 가리킴 — R15)
 * 판정은 core `TrapHaul`(408)이 한다. 렌더만 한다.
 */

import Phaser from 'phaser';
import { type TrapHaul, type TrapSinkerId, type TrapSpec, trapWeightHint } from '@tra/core';
import { Pix } from '../../ui/ForageBoardArt.js';
import { playSfx } from '../../audio/SfxBank.js';
import { shakeScreen } from '../../ui/ScreenShake.js';
import { Y_SORT } from './YSort.js';

export interface TrapHaulFieldHost {
  scene: Phaser.Scene;
  /** 주인공 몸(물리 몸 가운데 — 발은 +9) */
  player: () => { x: number; y: number };
  /** 걷는 자세(바라볼 쪽 · 두 장 중 하나) — null이면 풀기 */
  setPose: (p: { dx: number; dy: number; frame: 0 | 1 } | null) => void;
  floatingHint: (msg: string) => void;
  tr: number;
}

export interface TrapHaulFieldOpts {
  haul: TrapHaul;
  spec: TrapSpec;
  /** 통발이 가라앉아 있는 자리(필드 px) */
  start: { x: number; y: number };
  catchKg: number;
  massKg: number;
  /** 409(13) 묶은 추 */
  sinker: TrapSinkerId | null;
  /** 'done'이면 발치에 놓인 통발 자리 */
  onEnd: (outcome: 'quit' | 'snapped' | 'done', at: { x: number; y: number }) => void;
}

const FOOT = 9;

/** 409(13) 추의 1px 색 */
export const TRAP_SINKER_COLOR: Readonly<Record<TrapSinkerId, number>> = { stone: 0x9a9f9e, brick: 0xb8553a, lead: 0x6a727c };

/** 통발 생김새 — 위에서 본 1px 그림(종류마다) */
export function trapFieldTexture(scene: Phaser.Scene, spec: TrapSpec, sinker: TrapSinkerId | null): string {
  const kind = spec.id === 'trap_octopus_earthen' ? 'pot' : spec.id === 'trap_octopus_pvc' ? 'pvc' : spec.id === 'trap_spring' ? 'spring' : spec.id === 'trap_crab_basic' ? 'drum' : spec.type;
  const key = `trap_field_${kind}${sinker ? `_${sinker}` : ''}`;
  if (scene.textures.exists(key)) return key;
  let p: Pix;
  const OUT = 0x1a1612;
  if (kind === 'pot' || kind === 'pvc') {
    // 문어 단지 — 둥근 토기(또는 회색 관) · 한쪽에 검은 입
    const W = 11, H = 11; p = new Pix(W, H);
    const body = kind === 'pot' ? 0xa65a34 : 0x8c9296, lit = kind === 'pot' ? 0xc8784a : 0xb4babd, dark = kind === 'pot' ? 0x6e3a22 : 0x5c6266;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const r = Math.hypot(x - 5, y - 5);
      if (r > 5.2) continue;
      p.put(x, y, r > 4.4 ? OUT : x + y < 8 ? lit : x + y > 12 ? dark : body);
    }
    for (let y = 3; y <= 7; y++) for (let x = 7; x <= 9; x++) if (Math.hypot(x - 8, y - 5) < 2.3) p.put(x, y, 0x120c08);
  } else if (kind === 'spring' || kind === 'drum' || kind === 'cuttle_trap') {
    // 409 — 위에서 본 둥근 통발: 원통 접이식(파란 테 · 가운데 깔때기) · 북 모양 기본 게 통발(검정 테 · 옆 입구 셋 · 녹색 그물) · 갑오징어(노란 테 · 깔때기)
    const W = kind === 'drum' ? 13 : kind === 'cuttle_trap' ? 13 : 11, H = W; p = new Pix(W, H);
    const c = (W - 1) / 2;
    const rim = kind === 'spring' ? 0x4a5aa8 : kind === 'cuttle_trap' ? 0xe0b830 : 0x1e2022;
    const net = kind === 'drum' ? 0x2e5a3a : 0x26282a, hole = kind === 'drum' ? 0x183424 : 0x121416;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const r = Math.hypot(x - c, y - c);
      if (r > c + 0.4) continue;
      p.put(x, y, r > c - 0.6 ? OUT : r > c - 1.6 ? rim : (x + y) % 2 ? net : hole);
    }
    if (kind !== 'drum') { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (Math.hypot(x - c, y - c) < 1.6) p.put(x, y, 0x060708); }
    else { p.rect(Math.round(c) - 1, Math.round(c) - 1, 3, 3, 0xd8a040); 
      // 옆면 둘레를 셋으로 나눈 입구 — 테는 넓고 안으로 좁아지는 밝은 그물(3D 창과 같은 자리)
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let k = 0; k < 3; k++) {
        const a = (k * Math.PI * 2) / 3, dx = x - c, dy = y - c, s = dx * Math.cos(a) + dy * Math.sin(a), u = Math.abs(dy * Math.cos(a) - dx * Math.sin(a));
        if (Math.hypot(dx, dy) < c - 1.5 && s > 2.4 && u < 0.6 + (s - 2.4) * 0.7) p.put(x, y, s < 3.3 ? 0x0c120c : 0x5f9c6c);
      }
    }
    if (kind === 'spring') p.put(W - 2, Math.round(c), 0xd02a22);
  } else if (kind === 'eel_trap') {
    // 장어 통 — 길쭉한 검은 관 · 양 끝 깔때기
    const W = 17, H = 6; p = new Pix(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const edge = y === 0 || y === H - 1 || x === 0 || x === W - 1;
      p.put(x, y, edge ? OUT : y === 1 ? 0x4a4e52 : (x % 3 === 0 ? 0x26292c : 0x33373a));
    }
    p.rect(1, 2, 2, 2, 0x0c0d0e); p.rect(W - 3, 2, 2, 2, 0x0c0d0e);
  } else if (kind === 'shrimp_trap' || kind === 'fish_trap') {
    // 원통 그물 — 둥근 테 · 그물눈
    const W = kind === 'fish_trap' ? 15 : 11, H = kind === 'fish_trap' ? 9 : 7; p = new Pix(W, H);
    const net = kind === 'fish_trap' ? 0x3c6a58 : 0x3a5a8a, ring = kind === 'fish_trap' ? 0x9ab8a8 : 0xa8c0e0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const dx = (x - (W - 1) / 2) / (W / 2), dy = (y - (H - 1) / 2) / (H / 2);
      if (dx * dx + dy * dy > 1.05) continue;
      const edge = dx * dx + dy * dy > 0.7;
      p.put(x, y, edge ? OUT : (x === 2 || x === W - 3) ? ring : (x + y) % 2 ? net : 0x1e2c30);
    }
  } else {
    // 게 통발 — 네모 철망 틀 · 녹색 그물 · 가운데 미끼통
    const W = 15, H = 11; p = new Pix(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const edge = y === 0 || y === H - 1 || x === 0 || x === W - 1;
      p.put(x, y, edge ? OUT : (x === 1 || y === 1 || x === W - 2 || y === H - 2) ? 0x6c8c64 : (x + y) % 2 ? 0x2e5a3a : 0x183424);
    }
    p.rect(6, 4, 3, 3, 0xd8a040); p.put(7, 5, 0x8a5a20);
    // 양 끝에서 가운데로 좁아지는 입구 둘
    for (let i = 0; i < 3; i++) for (let y = 2 + i; y <= H - 3 - i; y++) { p.put(2 + i, y, i === 2 ? 0x0c120c : 0x5f9c6c); p.put(W - 3 - i, y, i === 2 ? 0x0c120c : 0x5f9c6c); }
  }
  if (sinker) {
    // 아래 테에 묶은 추 — 통발 그림 밑으로 두 칸 내려와 보인다(돌은 둥글고 벽돌은 길쭉하다)
    const q = new Pix(p.w, p.h + 2), w = sinker === 'brick' ? 7 : 5, x0 = Math.floor((p.w - w) / 2), y0 = p.h - 2;
    q.d.set(p.d);
    for (let y = 0; y < 4; y++) for (let x = 0; x < w; x++) {
      const edge = y === 0 || y === 3 || x === 0 || x === w - 1;
      if (sinker === 'stone' && edge && (y === 0 || y === 3) && (x === 0 || x === w - 1)) continue;
      q.put(x0 + x, y0 + y, edge ? OUT : TRAP_SINKER_COLOR[sinker]);
    }
    q.rect(x0 + (w >> 1), y0 - 1, 1, 4, 0xe2d6b6);
    p = q;
  }
  const tex = scene.textures.createCanvas(key, p.w, p.h);
  if (!tex) return key;
  const ctx = tex.getContext(), img = ctx.createImageData(p.w, p.h);
  img.data.set(p.d); ctx.putImageData(img, 0, 0); tex.refresh();
  tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
  return key;
}

interface Drop { x: number; y: number; vy: number; z: number; life: number }

export class TrapHaulField {
  private readonly host: TrapHaulFieldHost;
  private readonly o: TrapHaulFieldOpts;
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly gTop: Phaser.GameObjects.Graphics;
  private readonly trapImg: Phaser.GameObjects.Image;
  private readonly dir: { x: number; y: number };
  private readonly d0: number;
  private frame: 0 | 1 = 0;
  private lastSide: 'L' | 'R' | null = null;
  private t = 0;
  private strokes = 0;
  private hintSaid = false;
  private shakeMs = 0;
  private ringT = -1;
  private ringAt = { x: 0, y: 0 };
  private drops: Drop[] = [];
  private endMs = -1;
  private ended = false;
  /** 'landed' = 발치에 놓임(고르기 창이 끝날 때까지 남는다) */
  state: 'pull' | 'snapback' | 'landed' = 'pull';
  private landAt = { x: 0, y: 0 };

  constructor(host: TrapHaulFieldHost, o: TrapHaulFieldOpts) {
    this.host = host; this.o = o;
    const P = host.player();
    const dx = o.start.x - P.x, dy = o.start.y - (P.y + FOOT);
    this.d0 = Math.max(4, Math.hypot(dx, dy));
    this.dir = { x: dx / this.d0, y: dy / this.d0 };
    const sc = host.scene;
    this.g = sc.add.graphics().setDepth(6.6);
    this.gTop = sc.add.graphics();
    this.trapImg = sc.add.image(o.start.x, o.start.y, trapFieldTexture(sc, o.spec, o.sinker)).setOrigin(0.5, 0.5).setDepth(6.6);
    this.trapImg.setRotation(Math.atan2(this.dir.y, this.dir.x));
    host.setPose({ dx: this.dir.x, dy: this.dir.y, frame: this.frame });
    this.draw();
  }

  /** 걷는 중(입력을 받는다) */
  get active(): boolean { return this.state === 'pull'; }
  get snagged(): boolean { return this.o.haul.snagged; }
  /** 당겨 올린 횟수(가이드 체험 단계) */
  get strokeCount(): number { return this.strokes; }
  /** 다음에 당길 손(가리킴) */
  get nextSide(): 'L' | 'R' { return this.lastSide === 'L' ? 'R' : 'L'; }
  /** 화면 가리킴 자리(필드 px) — 머리 옆 마우스 그림 */
  get hintPoint(): { x: number; y: number } {
    const P = this.host.player();
    return { x: P.x + (this.dir.x >= 0 ? -20 : 20), y: P.y - 40 };
  }

  /** 손 하나로 한 번 당긴다 */
  input(side: 'L' | 'R'): void {
    if (this.state !== 'pull') return;
    const h = this.o.haul;
    const before = h.phase;
    const r = h.stroke(side);
    if (r.slipped) { playSfx('work_miss', { gain: 0.55 }); this.shakeMs = 120; return; }
    this.lastSide = side;
    this.frame = side === 'R' ? 1 : 0;
    this.host.setPose({ dx: this.dir.x, dy: this.dir.y, frame: this.frame });
    if (r.snagged) { playSfx('deny', { gain: 0.5 }); this.shakeMs = 160; }
    else if (r.tooHeavy) { playSfx('work_miss', { gain: 0.5, pitch: 0.8 }); this.shakeMs = 110; }
    else {
      playSfx('trap_haul', { gain: 0.32, pitch: 0.9 + Math.random() * 0.2 });
      this.strokes++;
      // 두 번째 손에 무게가 온다 — 든 것을 손으로 짐작한다(혼잣말)
      if (this.strokes === 2 && !this.hintSaid) {
        this.hintSaid = true;
        const w = trapWeightHint(this.o.catchKg, this.o.massKg);
        this.host.floatingHint(w === 'heavy' ? '묵직하다' : w === 'some' ? '뭐가 들었다' : '가볍네… 비었나');
      }
    }
    const now = h.phase;
    if (before !== 'air' && now === 'air') {
      playSfx('plop', { gain: 0.9, pitch: 0.8 });
      this.ringT = 0; this.ringAt = this.trapPos();
      for (let i = 0; i < 10; i++) this.drops.push({ x: this.ringAt.x + (Math.random() - 0.5) * 10, y: this.ringAt.y, vy: -30 - Math.random() * 40, z: 0, life: 0.6 });
    }
    if (now === 'done') this.land();
    if (now === 'snapped') this.snap();
    this.draw();
  }

  /** 걸렸을 때 좌우로 흔든다(마우스가 옆으로 움직인 양) */
  shake(dxPx: number): void {
    if (this.state !== 'pull' || !this.o.haul.snagged) return;
    if (this.o.haul.shake(dxPx)) {
      playSfx('work_step', { gain: 0.6, pitch: 1.3 });
      this.host.floatingHint('빠졌다');
    }
    if (this.o.haul.phase === 'snapped') this.snap();
  }

  /** 당기다 놓는다 — 통발은 물에 그대로 */
  quit(): void {
    if (this.state !== 'pull') return;
    this.finish('quit', this.o.start);
  }

  private land(): void {
    const P = this.host.player();
    this.state = 'landed';
    this.landAt = { x: P.x + this.dir.x * 16, y: P.y + FOOT + this.dir.y * 10 + 2 };
    this.trapImg.setPosition(this.landAt.x, this.landAt.y).setAlpha(1).clearTint().setDepth(20 + this.landAt.y * Y_SORT.k);
    playSfx('forage_get', { gain: 0.55 });
    this.host.setPose(null);
    this.g.clear();
    this.endMs = 350;   // 내려놓는 소리가 끝나면 고르기 창
  }

  private snap(): void {
    this.state = 'snapback';
    playSfx('deny', { gain: 0.9, pitch: 0.6 });
    shakeScreen(this.host.scene, 200, 0.006);
    this.host.floatingHint('줄이 끊어졌다');
    this.trapImg.setVisible(false);
    this.endMs = 900;
    this.host.setPose(null);
  }

  private finish(outcome: 'quit' | 'snapped' | 'done', at: { x: number; y: number }): void {
    if (this.ended) return;
    this.ended = true;
    this.host.setPose(null);
    if (outcome !== 'done') this.destroy();
    this.o.onEnd(outcome, at);
  }

  /** 통발이 지금 있는 자리(필드 px) · 들린 높이 */
  private trapPos(): { x: number; y: number; lift: number; sub: number } {
    const h = this.o.haul, P = this.host.player();
    const fx = P.x, fy = P.y + FOOT;
    const e = Math.min(this.d0 * 0.9, this.host.tr * 0.55);
    let dist = this.d0, lift = 0, sub = 1;
    if (h.phase === 'bottom') {
      const u = h.bottomM > 0 ? h.inM / h.bottomM : 1;
      dist = e + (this.d0 - e) * (1 - u);
    } else if (h.phase === 'water') {
      dist = e;
      sub = 1 - (h.inM - h.bottomM) / h.waterM;
    } else {
      const a = Math.min(1, (h.inM - h.bottomM - h.waterM) / h.airM);
      dist = e * (1 - a * 0.6);
      lift = 4 + a * 12; sub = 0;
    }
    return { x: fx + this.dir.x * dist, y: fy + this.dir.y * dist, lift, sub };
  }

  update(deltaMs: number): void {
    const dt = Math.min(0.05, deltaMs / 1000);
    this.t += dt;
    if (this.endMs >= 0) {
      this.endMs -= deltaMs;
      if (this.endMs < 0) {
        if (this.state === 'snapback') this.finish('snapped', this.o.start);
        else if (this.state === 'landed') this.finish('done', this.landAt);
        return;
      }
    }
    if (this.state === 'pull') this.o.haul.tick(dt);
    if (this.shakeMs > 0) this.shakeMs -= deltaMs;
    if (this.ringT >= 0) { this.ringT += dt; if (this.ringT > 0.6) this.ringT = -1; }
    for (const d of this.drops) { d.vy += 160 * dt; d.z -= d.vy * dt; d.life -= dt; }
    this.drops = this.drops.filter((d) => d.life > 0 && d.z > -2);
    // 들린 통발에서 물이 줄줄 흐른다
    if (this.state === 'pull' && this.o.haul.phase === 'air' && Math.random() < 0.6) {
      const p = this.trapPos();
      this.drops.push({ x: p.x + (Math.random() - 0.5) * 10, y: p.y, vy: 0, z: p.lift, life: 0.5 });
    }
    this.draw();
  }

  private draw(): void {
    const g = this.g, gt = this.gTop;
    g.clear(); gt.clear();
    if (this.state === 'snapback') {
      // 끊어진 줄 끝이 손으로 튀어 돌아온다
      const P = this.host.player(), k = Math.max(0, this.endMs / 900);
      const hx = P.x + this.dir.x * 6, hy = P.y + FOOT - 14;
      const len = 30 * k;
      gt.setDepth(20 + (P.y + 1) * Y_SORT.k);
      for (let i = 0; i < len; i++) gt.fillStyle(0xe2d6b6, 1).fillRect(Math.round(hx + this.dir.x * i + Math.sin(i * 0.6 + this.t * 30) * 2 * k), Math.round(hy + this.dir.y * i), 1, 1);
      return;
    }
    if (this.state === 'landed') {
      this.drawDrops(gt);
      return;
    }
    const h = this.o.haul, P = this.host.player();
    const tp = this.trapPos();
    const jit = this.shakeMs > 0 ? Math.round(Math.sin(this.t * 90) * 1.5) : 0;
    // 통발 — 물속은 짙은 그림자(깊을수록 흐림) · 들리면 제 색
    const tx = tp.x + jit, ty = tp.y - tp.lift;
    this.trapImg.setPosition(Math.round(tx), Math.round(ty));
    if (h.phase === 'air') {
      this.trapImg.clearTint().setAlpha(1).setDepth(20 + (tp.y) * Y_SORT.k);
      // 물 위 그림자
      g.setDepth(6.7);
      g.fillStyle(0x0a1a24, 0.35).fillRect(Math.round(tp.x) - 6, Math.round(tp.y) + 2, 12, 3);
    } else {
      const a = h.phase === 'bottom' ? 0.22 : 0.22 + (1 - tp.sub) * 0.5;
      this.trapImg.setTint(0x183848).setAlpha(a).setDepth(6.6);
      // 바닥을 끌 때 펄 · 모래가 인다
      if (h.phase === 'bottom' && Math.random() < 0.3) this.drops.push({ x: tp.x - this.dir.x * 6 + (Math.random() - 0.5) * 6, y: tp.y + (Math.random() - 0.5) * 6, vy: -8, z: 0.01, life: 0.4 });
    }
    // 줄 — 손에서 통발까지(팽팽할수록 곧고 색이 달아오른다)
    const ten = h.tensionKg / Math.max(1, h.maxPullKg);
    const col = h.snagged ? 0xd84a3a : ten > 0.95 ? 0xe0603a : ten > 0.7 ? 0xe5a03a : 0xe2d6b6;
    const hx = P.x + this.dir.x * 7, hy = P.y + FOOT - 15;
    const len = Math.hypot(tx - hx, ty - hy), n = Math.max(2, Math.ceil(len));
    const sag = h.snagged ? 0 : Math.max(0, (1 - ten) * Math.min(6, len * 0.12));
    const wob = h.jerk01 * 2.5;
    gt.setDepth(20 + (P.y + 1) * Y_SORT.k);
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const x = hx + (tx - hx) * u + Math.sin(u * 9 + this.t * 40) * wob * u + (h.snagged ? Math.sin(this.t * 70 + u * 6) * 0.8 : 0);
      const y = hy + (ty - hy) * u + Math.sin(u * Math.PI) * sag;
      // 물속 몫은 흐리게(물빛 아래)
      const under = h.phase !== 'air' && u > 0.55;
      (under ? g : gt).fillStyle(col, under ? 0.45 : 1).fillRect(Math.round(x), Math.round(y), 1, 1);
    }
    // 쓸린 줄 — 보푸라기
    if (h.chafe01 > 0.4) for (let k = 0; k < Math.round(h.chafe01 * 6); k++) {
      const u = 0.2 + ((k * 37) % 50) / 100;
      gt.fillStyle(0xf4efe2, 0.8).fillRect(Math.round(hx + (tx - hx) * u) + (k % 2 ? 1 : -1), Math.round(hy + (ty - hy) * u) - 1, 1, 1);
    }
    // 수면 고리(통발이 물을 깨고 나올 때)
    if (this.ringT >= 0) {
      const r = 3 + this.ringT * 18;
      for (let a = 0; a < 24; a++) {
        const an = (a / 24) * Math.PI * 2;
        g.fillStyle(0xdff0ff, 1 - this.ringT / 0.6).fillRect(Math.round(this.ringAt.x + Math.cos(an) * r), Math.round(this.ringAt.y + Math.sin(an) * r * 0.5), 1, 1);
      }
    }
    this.drawDrops(gt);
    this.drawHint(gt);
  }

  private drawDrops(gt: Phaser.GameObjects.Graphics): void {
    for (const d of this.drops) gt.fillStyle(d.vy === -8 ? 0x8a8a70 : 0xbfe0ee, Math.min(1, d.life * 2)).fillRect(Math.round(d.x), Math.round(d.y - d.z), 1, 1);
  }

  /** 머리 옆 1px 마우스 — 다음 손 단추가 깜빡인다 · 걸리면 좌우 화살표 */
  private drawHint(gt: Phaser.GameObjects.Graphics): void {
    const { x, y } = this.hintPoint;
    const ox = Math.round(x) - 4, oy = Math.round(y) - 6;
    const blink = Math.floor(this.t * 4) % 2 === 0;
    const INK = 0x1a1410, PAPER = 0xf4efe2, LIT = 0xe5a93b;
    if (this.o.haul.snagged) {
      // ◀ ▶ — 마우스를 좌우로 흔든다
      const sway = Math.round(Math.sin(this.t * 10) * 2);
      for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
        const bx = ox + 4 + sway + s * (5 + i);
        gt.fillStyle(INK, 1).fillRect(bx, oy + 6 - i, 1, 1 + i * 2);
        if (i > 0 && i < 3) gt.fillStyle(LIT, 1).fillRect(bx, oy + 6 - i + 1, 1, i * 2 - 1);
      }
      return;
    }
    // 몸(9 × 12) · 가운데 금 · 두 단추
    gt.fillStyle(INK, 1).fillRect(ox, oy, 9, 12);
    gt.fillStyle(PAPER, 1).fillRect(ox + 1, oy + 1, 7, 10);
    gt.fillStyle(INK, 1).fillRect(ox + 4, oy + 1, 1, 5).fillRect(ox + 1, oy + 5, 7, 1);
    const L = this.nextSide === 'L';
    gt.fillStyle(blink ? LIT : PAPER, 1).fillRect(L ? ox + 1 : ox + 5, oy + 1, 3, 4);
  }

  destroy(): void {
    this.g.destroy(); this.gTop.destroy(); this.trapImg.destroy();
  }
}
