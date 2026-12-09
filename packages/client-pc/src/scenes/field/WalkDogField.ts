/**
 * @file WalkDogField.ts
 * @description 368차 — 산책 동행: 목줄 단 강아지가 주인을 따라 걷는다 · 해변 · 공원에서 풀어 공 던지기 · 냄새 찾기 · 똥 · 지나는 개와 인사
 *
 * 사용자 결정(368 묻기):
 *  - 평소엔 목줄(2m · 맹견은 짧은 줄 + 입마개)로 곁을 따라온다. 모래밭 · 풀밭에서만 풀어 준다 — 멀어지면 부른다(오는지는 정 · 훈련).
 *  - 냄새 — 숨은 해루질 · 산나물 자리 · 바닥에 떨어진 물건 · 이야기 물건. **바람이 불어오는 쪽 냄새만** 멀리 맡는다(실제 풍향).
 *    맡으면 그쪽으로 줄을 당기고(줄이 팽팽 · 코끝에서 점 셋), 주인이 곁에 가면 찾는다.
 *  - 똥 — 걷다 보면 싼다. 배변봉투로 치운다. 못 본 척 두고 가면 본 이웃의 우호도가 준다.
 *  - 지나는 개와 인사(사교성대로 — 놀자 · 냄새 · 짖음 · 숨음).
 *
 * 판정은 core `simulation/PetWalk.ts`. 이 모듈은 그림 · 걸음 · 공 · 똥 그림만. 저장 · 우호도 · 아이템은 호스트(필드 씬).
 */
import Phaser from 'phaser';
import {
  PET_BREEDS, petGrowth, petAgeMonths, leashLengthM, needsMuzzle, canUnleash, recallChance, addWalkDistance, rollPoop,
  scentReachM, bearingDeg, petScent, greetDog, playWithPet, OFF_LEASH_RANGE_M, FETCH_THROW_M, POOP_PICKUP_GRACE_MS,
  particle, type PetState, type PetBreedId, type DogGreet, type PetWalkGear,
} from '@tra/core';
import { ensurePetTexture, petDepthAt, petFrameName } from '../../vox/PetSheets.js';
import { DEPTH_COT } from '../../vox/depth.js';
import { drawLeash3D, handPoint, imageOccluder, LeashBands, pointAboveGround, type LeashPt } from './Leash3D.js';
import { PET_FOOT_Y, PET_SEQ, petAttachPx, type PetAnim } from '../../vox/VoxPet.js';
import { playSfx } from '../../audio/SfxBank.js';

/** 캐릭터 눈금(세로 56px ≈ 1.7m) — 목줄 길이 그림 */
const PX_PER_M_CHAR = 32;
/** 8방향 단위 벡터(0 = 아래 · 시계 반대 아님 — `PET_DIRS` 순서) */
const DIR_V: readonly (readonly [number, number])[] = [[0, 1], [0.7, 0.7], [1, 0], [0.7, -0.7], [0, -1], [-0.7, -0.7], [-1, 0], [-0.7, 0.7]];

export type ScentKind = 'forage' | 'lost' | 'job';
export interface ScentTarget { key: string; x: number; y: number; kind: ScentKind }

/**
 * 368(2) — 사람 그림의 손 자리(사용자 리포트 「목줄이 사람의 어깨에서 선이 출발하는 것 같은데, 손에서 출발하게」).
 * 그림 칸(64px · 바닥 = 그림 y) 44번째 줄 · 정면은 가운데에서 좌우 약 10px(복셀 시트 실측). 옆모습은 몸 가운데.
 * 손은 비어 있는 쪽 — 오른손에 대 · 우산을 들었으면 왼손, 둘 다 비었으면 개에 가까운 손.
 */
export function leashHandPx(imgX: number, imgBottomY: number, facing: string, towardX: number, busy?: 'L' | 'R'): { x: number; y: number } {
  // 화면 x 오프셋 — [오른손, 왼손]
  const off: [number, number] = facing === 'down' ? [-10, 9] : facing === 'up' ? [9, -10] : facing === 'right' ? [2, -1] : [1, -2];
  const y = imgBottomY - 20;
  if (busy === 'R') return { x: imgX + off[1], y };
  if (busy === 'L') return { x: imgX + off[0], y };
  const r = imgX + off[0], l = imgX + off[1];
  return { x: Math.abs(r - towardX) <= Math.abs(l - towardX) ? r : l, y };
}

export interface WalkHost {
  /** 주인 발 자리 · 걷는 중 · 바라보는 쪽 */
  player(): { x: number; y: number; moving: boolean; facing: 'up' | 'down' | 'left' | 'right' };
  /** 368(2) 주인 손 자리(목줄이 나가는 곳) — 개 쪽 x를 받아 빈손을 고른다 */
  playerHand(towardX: number): { x: number; y: number };
  /** 370(2) 주인 그림(목줄 입체 가림) · 그 그림의 월드 점 깊이(`vox/depth.ts` — 없으면 null) */
  playerImage?(): Phaser.GameObjects.Image | null;
  playerDepthAt?(wx: number, wy: number): number | null;
  /** 칸 크기(px) · 한 칸의 지도 미터 */
  tile: number;
  metersPerTile: number;
  terrainAtPx(x: number, y: number): string | null;
  walkablePx(x: number, y: number): boolean;
  depthOf(y: number): number;
  /** 바람(불어오는 쪽 방위 · m/s) */
  wind(): { fromDeg: number | null; speed: number };
  /** 냄새 맡을 것(가까운 것 — 숨은 채집 자리 · 떨어진 물건 · 일감 물건) */
  scentTargets(): ScentTarget[];
  /** 냄새를 따라가 찾았다(주인이 곁에 왔다) */
  onFound(t: ScentTarget): void;
  /** 지나는 개(행인이 데리고 걷는) */
  passerbyDogs(): { id: number; x: number; y: number; social: number }[];
  /** 주인이 낚시 · 대화 등으로 멈춰 있다(개는 곁에 앉는다) */
  busy(): boolean;
  /** 주인이 가게 안에 들어갔다 — 문 앞에 묶어 두고 기다린다 */
  tied?(): boolean;
  /** 떠오르는 짧은 말(흰 테 글자) */
  say(msg: string): void;
  /** 산책 거리가 쌓였다(저장 표시) */
  onProgress?(justMet: boolean): void;
  /** 똥을 두고 간 채 말미가 지났다 — 본 사람이 있으면 호스트가 우호도를 깎는다 */
  onPoopLeft(x: number, y: number): void;
  /** 입마개 · 짧은 줄로 걷는 중 1초마다 — 곁의 경계하던 이웃(호스트가 하루 한 번 셈) */
  onMuzzledTick?(x: number, y: number): void;
}

interface Poop { x: number; y: number; g: Phaser.GameObjects.Graphics; atMs: number }

type Mode = 'heel' | 'free' | 'fetch' | 'recall' | 'greet' | 'sniff';

export class WalkDogField {
  private img: Phaser.GameObjects.Image;
  private shadow: Phaser.GameObjects.Ellipse;
  /** 371 — 땅 y 띠마다 깊이를 따로 준 목줄(나무 · 건물과 앞뒤) */
  private leashG: LeashBands;
  private fxG: Phaser.GameObjects.Graphics;
  private ballG: Phaser.GameObjects.Graphics;
  x: number;
  y: number;
  private dir = 0;
  private anim: PetAnim = 'idle';
  private t = 0;
  private trail: { x: number; y: number }[] = [];
  /** 목줄을 풀었나 */
  offLeash = false;
  private mode: Mode = 'heel';
  private modeMs = 0;
  /** 372(5) 걷기 그림인데 자리가 그대로인 시간(ms) — 120ms 넘으면 서 있는 그림 */
  private stuckMs = 0;
  /** 이번 외출에 걸은 거리(m) · 아직 넘기지 않은 거리 */
  private outingM = 0;
  private pendingM = 0;
  private scent: ScentTarget | null = null;
  private scentCheckMs = 0;
  private scentCooldown = new Map<string, number>();
  private poops: Poop[] = [];
  private greetCooldown = new Map<number, number>();
  private greetWith: { x: number; y: number; kind: DogGreet } | null = null;
  private freeTarget: { x: number; y: number } | null = null;
  private recallRetryMs = 0;
  /** 불렀는데 못 들은 척했다 — 잠시 뒤 저절로 다시 부른다 */
  private wantRecall = false;
  private ball: { x0: number; y0: number; x1: number; y1: number; t: number; dur: number; landed: boolean; held: boolean } | null = null;
  private muzzleTickMs = 0;
  private tiredSaid = false;

  /** 368(2) 채운 것(목걸이 · 하네스 형태) — 그림 시트와 줄 거는 자리가 바뀐다 */
  constructor(private scene: Phaser.Scene, private host: WalkHost, private petRef: () => PetState | null, private gearRef: () => PetWalkGear = () => 'collar') {
    const p = host.player();
    this.x = p.x - 18; this.y = p.y + 4;
    this.shadow = scene.add.ellipse(0, 0, 18, 6, 0x000000, 0.22);
    this.img = scene.add.image(0, 0, '__DEFAULT').setOrigin(0.5, PET_FOOT_Y / 64).setVisible(false);
    this.leashG = new LeashBands(scene, (y) => host.depthOf(y));
    this.fxG = scene.add.graphics();
    this.ballG = scene.add.graphics();
    this.placeNear(p.x, p.y);
  }

  destroy(): void {
    this.flushDistance();
    this.img.destroy(); this.shadow.destroy(); this.leashG.destroy(); this.fxG.destroy(); this.ballG.destroy();
    for (const p of this.poops) p.g.destroy();
    this.poops = [];
  }

  private get pet(): PetState | null { return this.petRef(); }
  get name(): string { return this.pet?.name ?? ''; }
  get busyBall(): boolean { return !!this.ball; }
  /** 냄새를 따라가는 중인가(하네스 · 안내) */
  get sniffing(): ScentTarget | null { return this.scent; }

  /** 주인 곁 걸을 수 있는 칸으로 옮긴다(지역 들어올 때 · 너무 멀어졌을 때) */
  placeNear(px: number, py: number): void {
    const T = this.host.tile;
    for (const [dx, dy] of [[-0.5, 0.2], [0.5, 0.2], [0, 0.5], [-0.5, -0.3], [0.5, -0.3], [0, -0.5]] as const) {
      const x = px + dx * T, y = py + dy * T;
      if (this.host.walkablePx(x, y)) { this.x = x; this.y = y; this.trail = []; return; }
    }
    this.x = px; this.y = py; this.trail = [];
  }

  // ── 목줄 · 부르기 · 공 ───────────────────────────────

  /** 풀어 주기 / 부르기 — 결과 말을 돌려준다 */
  toggleLeash(): string {
    const pet = this.pet;
    if (!pet) return '';
    if (!this.offLeash) {
      const r = canUnleash(pet, this.host.terrainAtPx(this.x, this.y) ?? this.host.terrainAtPx(this.host.player().x, this.host.player().y));
      if (!r.ok) return r.whyKo ?? '';
      this.offLeash = true;
      this.mode = 'free'; this.freeTarget = null; this.modeMs = 0;
      playSfx('dog_yip', { gain: 0.5 });
      return `${pet.name}${particle(pet.name, '이', '가')} 신나게 달려 나간다`;
    }
    return this.call();
  }

  /** 부른다 — 오면 다시 목줄 */
  call(): string {
    const pet = this.pet;
    if (!pet || !this.offLeash) return '';
    if (Math.random() < recallChance(pet)) {
      this.wantRecall = false;
      this.mode = 'recall'; this.ball = null; this.ballG.clear();
      return `${pet.name}, 이리 와!`;
    }
    this.recallRetryMs = 2500;
    this.wantRecall = true;   // 잠시 뒤 다시 부른다
    return `${pet.name}${particle(pet.name, '은', '는')} 못 들은 척한다`;
  }

  /** 공 던지기(풀어 둔 때 · 공이 있을 때) — 바라보는 쪽으로 */
  throwBall(): boolean {
    const pet = this.pet;
    if (!pet || !this.offLeash || this.ball || pet.stats.energy < 15) return false;
    const p = this.host.player();
    const T = this.host.tile;
    const dist = (FETCH_THROW_M / this.host.metersPerTile) * T;
    const v = p.facing === 'up' ? [0, -1] : p.facing === 'down' ? [0, 1] : p.facing === 'left' ? [-1, 0] : [1, 0];
    let x1 = p.x + v[0]! * dist, y1 = p.y + v[1]! * dist;
    for (let k = 0; k < 12 && !this.host.walkablePx(x1, y1); k++) { x1 -= v[0]! * dist / 12; y1 -= v[1]! * dist / 12; }
    this.ball = { x0: p.x, y0: p.y - 24, x1, y1, t: 0, dur: 650, landed: false, held: false };
    this.mode = 'fetch'; this.modeMs = 0;
    playSfx('panel_open', { gain: 0.3, pitch: 1.8 });
    return true;
  }

  // ── 똥 ────────────────────────────────────────────

  /** 주인 곁(1칸)의 똥 번호 */
  poopNear(px: number, py: number): number {
    const T = this.host.tile;
    return this.poops.findIndex((p) => Math.hypot(p.x - px, p.y - py) < T * 1.1);
  }
  /** 치운다(봉투는 호스트가 덜었다) */
  pickPoop(i: number): void {
    const p = this.poops[i];
    if (!p) return;
    p.g.destroy();
    this.poops.splice(i, 1);
  }
  get poopCount(): number { return this.poops.length; }

  private dropPoop(): void {
    const g = this.scene.add.graphics();
    const x = Math.round(this.x - DIR_V[this.dir]![0] * 8), y = Math.round(this.y - DIR_V[this.dir]![1] * 4);
    g.fillStyle(0x000000, 0.2).fillEllipse(x, y + 1, 9, 3);
    g.fillStyle(0x5a3a1e, 1).fillEllipse(x, y - 1, 7, 4);
    g.fillStyle(0x7a5230, 1).fillEllipse(x - 1, y - 3, 4, 3);
    g.setDepth(this.host.depthOf(y) - 0.0003);
    this.poops.push({ x, y, g, atMs: Date.now() });
    this.anim = 'sit';
    this.host.say(`${this.name}${particle(this.name, '이', '가')} 볼일을 봤다`);
  }

  // ── 매 프레임 ─────────────────────────────────────

  update(delta: number): void {
    const pet = this.pet;
    if (!pet) { this.img.setVisible(false); this.leashG.clear(); return; }
    this.t += delta;
    if (this.host.tied?.()) {
      // 가게 문 앞에 묶어 둠 — 앉아 기다리다 엎드린다
      this.modeMs += delta;
      this.anim = this.modeMs > 9000 ? 'lie' : 'sit';
      this.leashG.clear(); this.fxG.clear();
      this.offLeash = false; this.scent = null; this.ball = null; this.ballG.clear();
      this.draw(pet, { ...this.host.player(), facing: 'down' }, 0);
      this.leashG.clear();
      return;
    }
    const p = this.host.player();
    const T = this.host.tile;
    const now = Date.now();
    // 주인이 순간이동했다(지역 안 이동 · 계단 등) — 곁으로
    if (Math.hypot(p.x - this.x, p.y - this.y) > T * 12) { this.placeNear(p.x, p.y); this.mode = this.offLeash ? 'free' : 'heel'; }
    // 발자국(목줄 따라가기)
    const last = this.trail[this.trail.length - 1];
    if (!last || Math.hypot(last.x - p.x, last.y - p.y) > 6) { this.trail.push({ x: p.x, y: p.y }); if (this.trail.length > 40) this.trail.shift(); }

    const leashPx = leashLengthM(pet) * PX_PER_M_CHAR;
    const tired = pet.stats.energy < 12;
    let tx = this.x, ty = this.y, speed = 0;
    this.modeMs += delta;

    // 냄새 — 0.5초마다
    this.scentCheckMs -= delta;
    if (this.scentCheckMs <= 0 && this.mode !== 'fetch' && this.mode !== 'recall') { this.scentCheckMs = 500; this.checkScent(pet); }

    // 지나는 개와 인사
    if (!this.greetWith && this.mode !== 'fetch' && this.mode !== 'recall') this.checkGreet(pet, now);

    if (this.host.busy() && !this.offLeash) {
      // 주인이 낚시 · 대화 중 — 곁에 앉아 기다린다
      tx = p.x - 16; ty = p.y + 6; speed = 0.06;
      if (Math.hypot(tx - this.x, ty - this.y) < 3) { speed = 0; this.anim = this.modeMs > 8000 ? 'lie' : 'sit'; }
    } else if (this.greetWith) {
      const g = this.greetWith;
      speed = 0;
      this.dir = dirOf(g.x - this.x, g.y - this.y);
      // 368(2) 놀자 = 앞을 내리고 엉덩이 드는 절(기지개 자세)과 서기를 번갈아 · 냄새 = 고개 반만 숙인 냄새 맡기
      this.anim = g.kind === 'play' ? (Math.floor(this.modeMs / 450) % 2 ? 'idle' : 'stretch') : g.kind === 'sniff' ? 'sniff' : g.kind === 'bark' ? 'sit' : 'idle';
      if (g.kind === 'hide') { tx = p.x + (p.x - g.x) * 0.2; ty = p.y + 4; speed = 0.07; }
      if (this.modeMs > 2200) { this.greetWith = null; this.mode = this.offLeash ? 'free' : 'heel'; }
    } else if (this.mode === 'fetch' && this.ball) {
      const b = this.ball;
      if (!b.landed) { speed = 0; this.anim = 'beg'; this.dir = dirOf(b.x1 - this.x, b.y1 - this.y); }
      else if (!b.held) { tx = b.x1; ty = b.y1; speed = 0.16; if (Math.hypot(tx - this.x, ty - this.y) < 6) { b.held = true; playSfx('dog_yip', { gain: 0.4 }); } }
      else {
        tx = p.x + 10; ty = p.y + 4; speed = 0.14;
        if (Math.hypot(tx - this.x, ty - this.y) < 8) {
          this.ball = null; this.ballG.clear();
          playWithPet(pet, 0.6, now);
          this.mode = 'free'; this.modeMs = 0; this.anim = 'sit';
          this.host.say('공을 물어 왔다');
        }
      }
    } else if (this.mode === 'recall') {
      tx = p.x - 14; ty = p.y + 4; speed = 0.15;
      if (Math.hypot(tx - this.x, ty - this.y) < 10) { this.offLeash = false; this.mode = 'heel'; this.anim = 'sit'; this.modeMs = 0; this.trail = []; }
    } else if (this.offLeash) {
      // 풀어 둠 — 주인 둘레를 뛰논다 · 냄새가 있으면 그리로 가서 앉는다(가리킨다)
      const range = (OFF_LEASH_RANGE_M / this.host.metersPerTile) * T;
      const terrHere = this.host.terrainAtPx(p.x, p.y);
      if (this.wantRecall || Math.hypot(p.x - this.x, p.y - this.y) > range || !canUnleash(pet, terrHere).ok) {
        this.recallRetryMs -= delta;
        if (this.recallRetryMs <= 0) { const msg = this.call(); if (msg) this.host.say(msg); }
      }
      if (this.scent) {
        tx = this.scent.x; ty = this.scent.y + 4; speed = 0.12;
        if (Math.hypot(tx - this.x, ty - this.y) < 8) { speed = 0; this.anim = 'sit'; this.dir = dirOf(p.x - this.x, p.y - this.y); }
      } else {
        if (!this.freeTarget || Math.hypot(this.freeTarget.x - this.x, this.freeTarget.y - this.y) < 6 || this.modeMs > 4000) {
          this.modeMs = 0;
          const a = Math.random() * Math.PI * 2, r = T * (1 + Math.random() * 3.5);
          const fx = p.x + Math.cos(a) * r, fy = p.y + Math.sin(a) * r;
          this.freeTarget = this.host.walkablePx(fx, fy) ? { x: fx, y: fy } : { x: p.x, y: p.y + 10 };
        }
        tx = this.freeTarget.x; ty = this.freeTarget.y; speed = tired ? 0.05 : 0.12;
      }
    } else if (this.scent) {
      // 목줄 — 냄새 쪽으로 앞장서 당긴다(줄 끝까지)
      const sx = this.scent.x - p.x, sy = this.scent.y - p.y, sd = Math.max(1, Math.hypot(sx, sy));
      const lead = Math.min(leashPx * 0.95, sd);
      tx = p.x + (sx / sd) * lead; ty = p.y + (sy / sd) * lead; speed = 0.11;
    } else {
      // 목줄 — 주인이 지나온 자리를 줄 길이만큼 뒤에서 따라온다
      const follow = leashPx * 0.6;
      let target = this.trail[0] ?? { x: p.x, y: p.y };
      for (let k = this.trail.length - 1; k >= 0; k--) {
        const q = this.trail[k]!;
        if (Math.hypot(q.x - p.x, q.y - p.y) >= follow) { target = q; break; }
      }
      tx = target.x; ty = target.y + 2;
      // 371(5) 주인이 돌아서 반대쪽으로 가면 지나온 자리 목표가 개가 이미 선 자리(개보다 주인에게 멀다) — 그때는 주인 쪽으로 줄 길이 0.6만큼 뒤를 노린다
      //   (옛 식은 「안 움직여도 됨」이 되어 줄에만 끌려왔다 — 사용자 리포트 「펫이 저 상태로 끌려오는 현상」)
      const dogD = Math.hypot(this.x - p.x, this.y - p.y);
      if (p.moving && dogD > follow && Math.hypot(tx - p.x, ty - p.y) >= dogD - 2) { tx = p.x + ((this.x - p.x) / dogD) * follow; ty = p.y + ((this.y - p.y) / dogD) * follow; }
      const d = Math.hypot(tx - this.x, ty - this.y);
      speed = d > leashPx * 0.4 ? (p.moving ? 0.09 : 0.06) : 0;
      if (!p.moving && d < leashPx * 0.5) {
        speed = 0;
        this.anim = this.modeMs > 6000 ? 'sit' : 'idle';
      } else this.modeMs = 0;
    }

    // 움직이기(걸을 수 있는 칸만 · 축 나눠 미끄러지기)
    const x0 = this.x, y0 = this.y;
    const dx = tx - this.x, dy = ty - this.y, d = Math.hypot(dx, dy);
    if (speed > 0 && d > 1.5) {
      const step = Math.min(d, speed * (tired ? 0.7 : 1) * delta);
      const nx = this.x + (dx / d) * step, ny = this.y + (dy / d) * step;
      const ox = this.x, oy = this.y;
      if (this.host.walkablePx(nx, ny)) { this.x = nx; this.y = ny; }
      else if (this.host.walkablePx(nx, this.y)) this.x = nx;
      else if (this.host.walkablePx(this.x, ny)) this.y = ny;
      const moved = Math.hypot(this.x - ox, this.y - oy);
      this.anim = speed >= 0.11 ? 'run' : 'walk';
      this.dir = dirOf(dx, dy);
      this.addDistance(moved, pet, now);
    }
    // 목줄 — 줄 길이보다 멀어지면 끌려온다(막힌 곳이면 곁으로)
    if (!this.offLeash && this.mode !== 'recall') {
      const ld = Math.hypot(this.x - p.x, this.y - p.y);
      // 372(5) 줄 끝에 딱 붙어 선 개가 소수점 오차로 매 프레임 「끌려옴」이 되어 제자리 걸음하던 것 — 반 픽셀 여유(사용자 리포트 「측면에서 idle일 때 펫이 혼자 제자리 걸음함」)
      if (ld > leashPx + 0.5) {
        const k = leashPx / ld;
        const nx = p.x + (this.x - p.x) * k, ny = p.y + (this.y - p.y) * k;
        if (this.host.walkablePx(nx, ny)) {
          this.addDistance(Math.hypot(nx - this.x, ny - this.y), pet, now); this.x = nx; this.y = ny;
          // 371(5) 끌려올 때는 주인 쪽을 보고 걷거나 뛴다(앉은 자세 · 옛 방향 그대로 미끄러지지 않게)
          this.anim = ld - leashPx > 0.06 * delta ? 'run' : 'walk'; this.dir = dirOf(p.x - this.x, p.y - this.y); this.modeMs = 0;
        }
        else if (ld > leashPx * 2) this.placeNear(p.x, p.y);
      }
    }
    // 372(5) 걷기 · 뛰기 그림은 실제로 움직였을 때만 — 막혀 못 가거나 줄 끝에서 멈추면 서 있는 그림(제자리 걸음 금지)
    if ((this.anim === 'walk' || this.anim === 'run') && Math.hypot(this.x - x0, this.y - y0) < 0.004 * delta) {
      this.stuckMs += delta;
      if (this.stuckMs > 120) this.anim = 'idle';
    } else this.stuckMs = 0;
    if (tired && !this.tiredSaid) { this.tiredSaid = true; this.host.say(`${pet.name}${particle(pet.name, '이', '가')} 헥헥거린다`); playSfx('dog_pant', { gain: 0.4 }); }
    if (!tired) this.tiredSaid = false;

    // 냄새를 찾았다 — 주인이 곁(1.3칸)에 왔다
    if (this.scent && Math.hypot(this.scent.x - p.x, this.scent.y - p.y) < T * 1.3) {
      const found = this.scent;
      this.scent = null;
      this.scentCooldown.set(found.key, now + 120_000);
      this.host.onFound(found);
    }
    // 똥 — 말미가 지나면 본 사람에게 셈 · 그림은 한동안 남는다
    for (let i = this.poops.length - 1; i >= 0; i--) {
      const q = this.poops[i]!;
      if (now - q.atMs > POOP_PICKUP_GRACE_MS && q.atMs > 0) { this.host.onPoopLeft(q.x, q.y); q.atMs = -(now); }
      else if (q.atMs < 0 && now + q.atMs > 90_000) { q.g.destroy(); this.poops.splice(i, 1); }
    }
    // 입마개 · 짧은 줄 — 곁의 경계하던 이웃
    if (needsMuzzle(pet) && this.host.onMuzzledTick) {
      this.muzzleTickMs -= delta;
      if (this.muzzleTickMs <= 0) { this.muzzleTickMs = 1000; this.host.onMuzzledTick(this.x, this.y); }
    }
    this.updateBall(delta);
    this.draw(pet, p, leashPx);
  }

  private addDistance(px: number, pet: PetState, now: number): void {
    if (px <= 0) return;
    const m = (px / this.host.tile) * this.host.metersPerTile;
    this.pendingM += m; this.outingM += m;
    if (this.pendingM >= 50) this.flushDistance(pet, now);
  }

  private flushDistance(pet = this.pet, now = Date.now()): void {
    if (!pet || this.pendingM <= 0) return;
    const g = addWalkDistance(pet, this.pendingM, now);
    this.pendingM = 0;
    if (g.justMet) this.host.say('오늘 산책은 넉넉하다');
    this.host.onProgress?.(g.justMet);
    if (rollPoop(pet, this.outingM)) this.dropPoop();
  }

  private checkScent(pet: PetState): void {
    const sc = petScent(pet);
    if (sc <= 0) return;
    const now = Date.now();
    const w = this.host.wind();
    const T = this.host.tile;
    if (this.scent) {
      // 아직 그 자리가 있나
      if (!this.host.scentTargets().some((t) => t.key === this.scent!.key)) this.scent = null;
      return;
    }
    let best: ScentTarget | null = null, bestScore = Infinity;
    for (const t of this.host.scentTargets()) {
      if ((this.scentCooldown.get(t.key) ?? 0) > now) continue;
      const dx = t.x - this.x, dy = t.y - this.y;
      const dm = (Math.hypot(dx, dy) / T) * this.host.metersPerTile;
      const reach = scentReachM(sc, w.fromDeg, w.speed, bearingDeg(dx, dy));
      if (dm > reach) continue;
      const score = dm / reach;
      if (score < bestScore) { bestScore = score; best = t; }
    }
    if (best) {
      this.scent = best;
      playSfx('dog_whine', { gain: 0.35 });
      this.host.say(`${pet.name}${particle(pet.name, '이', '가')} 킁킁거린다`);
    }
  }

  private checkGreet(pet: PetState, now: number): void {
    const T = this.host.tile;
    for (const o of this.host.passerbyDogs()) {
      if ((this.greetCooldown.get(o.id) ?? 0) > now) continue;
      if (Math.hypot(o.x - this.x, o.y - this.y) > T * 0.9) continue;
      this.greetCooldown.set(o.id, now + 90_000);
      const r = greetDog(pet, o.social);
      this.greetWith = { x: o.x, y: o.y, kind: r.kind };
      this.mode = 'greet'; this.modeMs = 0;
      if (r.kind === 'bark') playSfx('dog_bark', { gain: 0.45 });
      else if (r.kind === 'play') playSfx('dog_yip', { gain: 0.4 });
      this.host.say(r.kind === 'play' ? '꼬리를 흔든다' : r.kind === 'sniff' ? '서로 냄새를 맡는다' : r.kind === 'bark' ? '왈왈 짖는다' : '뒤로 숨는다');
      return;
    }
  }

  private updateBall(delta: number): void {
    const b = this.ball;
    const g = this.ballG;
    g.clear();
    if (!b) return;
    let bx: number, by: number, lift = 0;
    if (!b.landed) {
      b.t += delta;
      const k = Math.min(1, b.t / b.dur);
      bx = b.x0 + (b.x1 - b.x0) * k; by = b.y0 + (b.y1 + 0 - b.y0) * k;
      lift = Math.sin(k * Math.PI) * 26;
      if (k >= 1) b.landed = true;
    } else if (b.held) {
      bx = this.x + DIR_V[this.dir]![0] * 9; by = this.y - 8; lift = 0;
    } else { bx = b.x1; by = b.y1; }
    g.fillStyle(0x000000, 0.2).fillEllipse(bx, by + 1 + (b.held ? 8 : 0), 6, 2);
    g.fillStyle(0xd8e04a, 1).fillCircle(bx, by - 3 - lift, 3);
    g.fillStyle(0xf4f87a, 1).fillCircle(bx - 1, by - 4 - lift, 1);
    g.setDepth(this.host.depthOf(by) + 0.001);
  }

  /** 자세 한 장의 길이(ms) */
  private frameMs(): number {
    return this.anim === 'walk' ? 95 : this.anim === 'run' ? 70 : this.anim === 'eat' ? 260 : this.anim === 'sniff' ? 220 : 900;
  }

  /** 370(2) 마지막으로 그린 목줄 — 그린 점 · 가린 점(검수) */
  lastLeash: { shown: number; hidden: number } = { shown: 0, hidden: 0 };

  private draw(pet: PetState, p: { x: number; y: number; facing: string }, leashPx: number): void {
    const breed = PET_BREEDS[pet.breedId as PetBreedId];
    const growth = petGrowth(breed, petAgeMonths(pet, Date.now()));
    const gear = this.gearRef();
    const key = ensurePetTexture(this.scene, pet.breedId, growth, gear);
    this.shadow.setPosition(this.x, this.y + 1).setDepth(this.host.depthOf(this.y) - 0.0002);
    if (key) {
      if (this.img.texture.key !== key) this.img.setTexture(key, petFrameName(this.dir, 0));
      const [c0, n] = PET_SEQ[this.anim];
      this.img.setFrame(petFrameName(this.dir, c0 + (n > 1 ? Math.floor(this.t / this.frameMs()) % n : 0)));
      this.img.setPosition(Math.round(this.x), Math.round(this.y)).setVisible(true).setDepth(this.host.depthOf(this.y));
    } else this.img.setVisible(false);
    // 목줄 — 주인 손에서 목까지(팽팽하면 곧게 · 느슨하면 처짐)
    const g = this.leashG;
    g.clear();
    const [hx, hy] = DIR_V[this.dir]!;
    // 370(2) 줄 거는 자리 — 그 자세(앉음 · 엎드림 · 숙임)의 고리 점을 모형에서(목걸이는 목 앞 위 · 하네스는 등 고리)
    const nf = PET_SEQ[this.anim][1];
    const idx = nf > 1 ? Math.floor(this.t / this.frameMs()) % nf : 0;
    const at = petAttachPx(pet.breedId, growth, this.dir, gear === 'collar' ? 'neck' : 'back', this.anim, idx);
    const fx0 = Math.round(this.x), fy0 = Math.round(this.y);
    const ring: LeashPt = { x: fx0 + at.dx, s: fy0 + at.dy, w: at.d + fy0 * DEPTH_COT };
    if (!this.offLeash && this.mode !== 'recall') {
      const hand = this.host.playerHand(ring.x);
      const pimg = this.host.playerImage?.() ?? null;
      const a = handPoint(hand.x, hand.y, pimg ? pimg.y : p.y, this.host.playerDepthAt ?? null);
      const dist = Math.hypot(ring.x - a.x, ring.s - a.s);
      const sag = Math.max(0, 1 - dist / leashPx) * 14;
      // 줄 토막마다 개 · 사람 그림의 깊이와 견준다 — 뒤로 지나가는 토막은 그리지 않는다
      const dogOcc = key ? imageOccluder(this.img, (sx, sy) => petDepthAt(key, sx, sy)) : null;
      const pd = this.host.playerDepthAt;
      const manOcc = pd ? (px: number, py: number, w: number): boolean => { const d = pd(px + 0.5, py + 0.5); return d !== null && d > w + 1.5; } : null;
      g.setGrounds(p.y, this.y);   // 371 — 손 쪽 땅 = 사람 발 · 고리 쪽 땅 = 개 발
      this.lastLeash = drawLeash3D(g, 0xc83a3a, a, ring, sag, [dogOcc, manOcc]);
    }
    // 입마개(맹견) — 주둥이 쪽 작은 바구니
    const fx = this.fxG;
    fx.clear();
    if (needsMuzzle(pet) && key) {
      const mzx = this.x + hx * 12, mzy = this.y - 12 + hy * 3;
      fx.fillStyle(0x2a2a30, 0.9).fillRect(Math.round(mzx) - 2, Math.round(mzy) - 2, 5, 4);
      fx.fillStyle(0x8a8a96, 1).fillRect(Math.round(mzx) - 1, Math.round(mzy) - 1, 1, 2).fillRect(Math.round(mzx) + 1, Math.round(mzy) - 1, 1, 2);
    }
    // 냄새 — 코끝에서 그쪽으로 점 셋(가리킴)
    if (this.scent) {
      const sx = this.scent.x - this.x, sy = this.scent.y - this.y, sd = Math.max(1, Math.hypot(sx, sy));
      const ph = (this.t / 160) % 3;
      for (let k = 0; k < 3; k++) {
        const a = 0.35 + 0.5 * (Math.abs(k - ph) < 1 ? 1 : 0);
        const r = 14 + k * 9;
        fx.fillStyle(0xf8f4e0, a).fillCircle(this.x + (sx / sd) * r, this.y - 10 + (sy / sd) * r, 1.6);
      }
    }
    fx.setDepth(this.host.depthOf(this.y) + 0.0005);
  }
}

function dirOf(dx: number, dy: number): number {
  const a = (Math.atan2(dx, dy) * 180) / Math.PI;
  return ((Math.round(a / 45) % 8) + 8) % 8;
}

// ═══════════════════════════════════════════════════
// 지나는 개 — 행인 몇이 개를 데리고 걷는다(사람마다 정해진 대로)
// ═══════════════════════════════════════════════════

/** 행인과 그 개 사이(px) — 개 몸 폭(약 20px)보다 넓게 */
const PASSERBY_SIDE_PX = 24;
const PASSERBY_BREEDS: readonly PetBreedId[] = ['dog_corgi', 'dog_maltese', 'dog_poodle', 'dog_pomeranian', 'dog_schnauzer', 'dog_jindo_white', 'dog_jindo_yellow'];

interface PasserbyDog { id: number; breed: PetBreedId; social: number; img: Phaser.GameObjects.Image; shadow: Phaser.GameObjects.Ellipse; leash: LeashBands; x: number; y: number; dir: number; t: number }

export class PasserbyDogs {
  private dogs = new Map<number, PasserbyDog>();

  constructor(private scene: Phaser.Scene, private seed: number, private depthOf: (y: number) => number) {}

  /** 이 행인이 개를 데리고 걷는가 · 품종 · 사교성 */
  private profile(id: number): { breed: PetBreedId; social: number; side: number } | null {
    let h = (Math.imul(id + 1, 0x9e3779b1) ^ this.seed) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
    if (h % 7 !== 0) return null;
    // 368(2) 개는 사람 옆으로 비켜 걷는다(발 앞에 서면 사람 몸을 통째로 가려 한 덩어리로 보였다)
    return { breed: PASSERBY_BREEDS[(h >>> 8) % PASSERBY_BREEDS.length]!, social: ((h >>> 16) % 100) / 66 - 0.5, side: (h >>> 4) & 1 ? 1 : -1 };
  }

  update(delta: number, walkers: { id: number; x: number; y: number; moving: boolean; dir?: string; imgY?: number; busy?: 'L' | 'R' }[], camX: number, camY: number): void {
    const seen = new Set<number>();
    for (const w of walkers) {
      if (Math.abs(w.x - camX) > 900 || Math.abs(w.y - camY) > 600) continue;
      const pr = this.profile(w.id);
      if (!pr) continue;
      seen.add(w.id);
      let d = this.dogs.get(w.id);
      if (!d) {
        d = {
          id: w.id, breed: pr.breed, social: pr.social, x: w.x + pr.side * PASSERBY_SIDE_PX, y: w.y, dir: 0, t: 0,
          img: this.scene.add.image(0, 0, '__DEFAULT').setOrigin(0.5, PET_FOOT_Y / 64).setVisible(false),
          shadow: this.scene.add.ellipse(0, 0, 14, 5, 0x000000, 0.2),
          leash: new LeashBands(this.scene, this.depthOf),
        };
        this.dogs.set(w.id, d);
      }
      d.t += delta;
      const tx = w.x + pr.side * PASSERBY_SIDE_PX, ty = w.y - 1;
      const dx = tx - d.x, dy = ty - d.y, dist = Math.hypot(dx, dy);
      const moving = dist > 2;
      if (moving) { const step = Math.min(dist, 0.09 * delta); d.x += (dx / dist) * step; d.y += (dy / dist) * step; d.dir = dirOf(dx, dy); }
      if (dist > 120) { d.x = tx; d.y = ty; }
      const key = ensurePetTexture(this.scene, d.breed, 'adult');
      d.shadow.setPosition(d.x, d.y + 1).setDepth(this.depthOf(d.y) - 0.0002);
      if (key) {
        if (d.img.texture.key !== key) d.img.setTexture(key, petFrameName(d.dir, 0));
        const [c0, n] = PET_SEQ[moving ? 'walk' : 'idle'];
        d.img.setFrame(petFrameName(d.dir, c0 + (n > 1 ? Math.floor(d.t / (moving ? 95 : 900)) % n : 0)));
        d.img.setPosition(Math.round(d.x), Math.round(d.y)).setVisible(true).setDepth(this.depthOf(d.y));
      }
      // 370(2) 행인의 개도 목 앞 고리 · 입체 가림(개 그림만 — 행인 그림은 깊이 지도가 없다)
      const anim: PetAnim = moving ? 'walk' : 'idle';
      const [, an] = PET_SEQ[anim];
      const at = petAttachPx(d.breed, 'adult', d.dir, 'neck', anim, an > 1 ? Math.floor(d.t / (moving ? 95 : 900)) % an : 0);
      const fx0 = Math.round(d.x), fy0 = Math.round(d.y);
      const ring: LeashPt = { x: fx0 + at.dx, s: fy0 + at.dy, w: at.d + fy0 * DEPTH_COT };
      const hand = leashHandPx(w.x, w.imgY ?? w.y + 2, w.dir ?? 'down', ring.x, w.busy);   // 368(2) 행인도 손에서
      d.leash.setGrounds(w.y, d.y);
      drawLeash3D(d.leash, 0x3a5aa0, pointAboveGround(hand.x, hand.y, w.y), ring, 2, [key ? imageOccluder(d.img, (sx, sy) => petDepthAt(key, sx, sy)) : null]);
    }
    for (const [id, d] of this.dogs) {
      if (seen.has(id)) continue;
      d.img.destroy(); d.shadow.destroy(); d.leash.destroy();
      this.dogs.delete(id);
    }
  }

  /** 지금 보이는 개(인사 판정) */
  list(): { id: number; x: number; y: number; social: number }[] {
    return [...this.dogs.values()].map((d) => ({ id: d.id, x: d.x, y: d.y, social: d.social }));
  }

  destroy(): void {
    for (const d of this.dogs.values()) { d.img.destroy(); d.shadow.destroy(); d.leash.destroy(); }
    this.dogs.clear();
  }
}
