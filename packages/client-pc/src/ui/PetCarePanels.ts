/**
 * @file PetCarePanels.ts
 * @description 365차 — 반려동물 돌봄 놀이 창: 놀아주기(고양이 낚싯대 장난감 · 강아지 공 던지기) · 털 손질(빗질 · 목욕 · 발톱)
 *
 * 사용자 결정(365 묻기 셋째 묶음):
 *  - 놀아주기 = 짧은 타이밍 놀이(약 20초).
 *    고양이: 마우스로 장난감을 흔들면 고양이가 웅크렸다 뛰어든다 — 뛰는 순간 당기면(누르기) 피한다.
 *    강아지: 방향을 겨누고 누르고 있다가 떼서 던지면 물어 온다 — 알맞은 거리면 신난다.
 *  - 털 손질 = 손질의 비늘 훑기처럼 문지르는 조작(확대한 옆모습).
 *    빗질 = 털 결대로(머리 → 꼬리) · 목욕 = 거품 → 헹굼 → 말리기 · 발톱 = 네 발을 차례로 짧게(깊이 깎으면 아파한다).
 *  - 창에 조작 글자를 쓰지 않는다(R11) — 처음 열 때 가이드가 짚는다(R15 — 짧은 말 · 가리킴).
 *
 * 판정 · 스탯 변화는 core(`playWithPet` · `groomPet`)가 한다 — 여기는 판 그리기와 입력, 결과 점수(0 ~ 1)만.
 */
import Phaser from 'phaser';
import { PET_BREEDS, petAgeMonths, petGrowth, particle, type PetState } from '@tra/core';
import { DraggablePanel } from './DraggablePanel.js';
import { GAME_WIDTH, GAME_HEIGHT } from '../PhaserConfig.js';
import { GuideTour, guideTipsEnabled, tourSeen, type TourOptions } from './GuideTour.js';
import { ensurePetTexture, petFrameName } from '../vox/PetSheets.js';
import { PET_FOOT_Y, PET_SEQ, type PetAnim } from '../vox/VoxPet.js';
import { PetGait } from '../vox/PetGait.js';
import { playSfx, type SfxName } from '../audio/SfxBank.js';

const W = 560;
const BOARD_H = 260;
const H = 32 + 12 + BOARD_H + 18;
const BX = 18;
const BW = W - 36;
const GAME_MS = 20_000;

/** 판 위 반려동물 그림 — 시트가 아직 없으면 그림자만 */
class BoardPet {
  readonly img: Phaser.GameObjects.Image;
  private shadow: Phaser.GameObjects.Ellipse;
  dir = 2;
  anim: PetAnim = 'sit';
  private gait = new PetGait();   // 409(9) 발 박자 = 실제로 간 거리
  constructor(private scene: Phaser.Scene, private pet: PetState, private scale: number) {
    this.shadow = scene.add.ellipse(0, 0, 34 * scale / 3, 9 * scale / 3, 0x000000, 0.25);
    this.img = scene.add.image(0, 0, '__DEFAULT').setOrigin(0.5, PET_FOOT_Y / 64).setScale(scale).setVisible(false);
  }
  parts(): Phaser.GameObjects.GameObject[] { return [this.shadow, this.img]; }
  draw(x: number, y: number, groundY: number, delta: number): void {
    const b = PET_BREEDS[this.pet.breedId], growth = petGrowth(b, petAgeMonths(this.pet, Date.now()));
    const key = ensurePetTexture(this.scene, this.pet.breedId, growth);
    this.shadow.setPosition(x, groundY + 2).setScale(Math.max(0.4, 1 - (groundY - y) / 220));
    if (!key) { this.img.setVisible(false); return; }
    if (this.img.texture.key !== key) this.img.setTexture(key, petFrameName(this.dir, 0));
    const f = this.gait.step(this.anim, this.pet.breedId, growth, x / this.scale, y / this.scale, delta);
    this.img.setFrame(petFrameName(this.dir, PET_SEQ[f.anim][0] + f.idx));
    this.img.setPosition(Math.round(x), Math.round(y)).setVisible(true);
  }
}

/** 하트 · 별 같은 작은 표시(글자 없이) */
function popHearts(scene: Phaser.Scene, parent: Phaser.GameObjects.Container, x: number, y: number, n: number, col = 0xff6a8a): void {
  for (let i = 0; i < n; i++) {
    const g = scene.add.graphics();
    g.fillStyle(col, 1);
    g.fillRect(-3, -2, 2, 2); g.fillRect(1, -2, 2, 2); g.fillRect(-4, -1, 8, 2); g.fillRect(-3, 1, 6, 1); g.fillRect(-2, 2, 4, 1); g.fillRect(-1, 3, 2, 1);
    g.setPosition(x + (i - (n - 1) / 2) * 12, y);
    parent.add(g);
    scene.tweens.add({ targets: g, y: y - 26 - i * 4, alpha: 0, duration: 900, delay: i * 90, onComplete: () => g.destroy() });
  }
}

/** 남은 시간 막대(글자 없이) */
function drawTimeBar(g: Phaser.GameObjects.Graphics, frac: number, y: number): void {
  g.fillStyle(0x1a2028, 1).fillRect(BX, y, BW, 4);
  g.fillStyle(frac > 0.25 ? 0x7fd6a8 : 0xf0a04a, 1).fillRect(BX, y, Math.round(BW * Math.max(0, frac)), 4);
}

// ═══════════════════════════════════════════════════
// 놀아주기
// ═══════════════════════════════════════════════════

type CatPhase = 'watch' | 'crouch' | 'leap' | 'land';

export class PetPlayPanel extends DraggablePanel {
  private g: Phaser.GameObjects.Graphics;
  private gTop: Phaser.GameObjects.Graphics;
  private bp: BoardPet;
  private cat: boolean;
  private boardTop: number;
  private groundY: number;
  private elapsed = 0;
  private paused: boolean;
  private finished = false;
  private scores: number[] = [];
  private aim = { x: 0, y: 0 };
  private lastAim = { x: 0, y: 0, t: 0 };
  private pressed = false;
  private holding = false;
  // 고양이
  private phase: CatPhase = 'watch';
  private phaseMs = 0;
  private calmMs = 0;
  private catX = 0;
  private catY = 0;
  private leapFrom = { x: 0, y: 0 };
  private leapTo = { x: 0, y: 0 };
  private dodged = false;
  private featherKick = 0;
  // 강아지
  private power = 0;
  private charging = false;
  private chargeT = 0;
  private ball: { x: number; y: number; vx: number; vy: number; t: number; dur: number; from: { x: number; y: number }; to: { x: number; y: number }; state: 'fly' | 'rest' | 'carried' } | null = null;
  private dog = { x: 0, y: 0, state: 'wait' as 'wait' | 'fetch' | 'return' | 'drop', t: 0 };
  private throwScore = 0;
  private readonly tourId: string;

  /** 하네스용 */
  get devState(): { elapsed: number; scores: number[]; phase: CatPhase; dog: string } { return { elapsed: this.elapsed, scores: [...this.scores], phase: this.phase, dog: this.dog.state }; }

  constructor(scene: Phaser.Scene, private pet: PetState, private onEnd: (score01: number) => void, onClose: () => void) {
    super(scene, {
      x: (GAME_WIDTH - W) / 2, y: (GAME_HEIGHT - H) / 2, width: W, height: H,
      title: `${pet.name || PET_BREEDS[pet.breedId].nameKo}${particle(pet.name || PET_BREEDS[pet.breedId].nameKo, '과', '와')} 놀기`, onClose, dim: true, depth: 920,
    });
    this.cat = PET_BREEDS[pet.breedId].species === 'cat';
    this.boardTop = this.contentTop + 6;
    this.groundY = this.boardTop + BOARD_H - 40;
    const bg = scene.add.graphics();
    this.paintBoard(bg);
    this.g = scene.add.graphics();
    this.bp = new BoardPet(scene, pet, this.cat ? 3 : 2);
    this.gTop = scene.add.graphics();
    this.add([bg, this.g, ...this.bp.parts(), this.gTop]);
    this.catX = BX + 110; this.catY = this.groundY;
    this.dog.x = BX + BW / 2; this.dog.y = this.boardTop + BOARD_H / 2 + 20;
    this.aim = { x: BX + BW * 0.6, y: this.groundY - 40 };
    const hit = scene.add.rectangle(BX + BW / 2, this.boardTop + BOARD_H / 2, BW, BOARD_H, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
    hit.on('pointermove', (p: Phaser.Input.Pointer) => this.aimFrom(p));
    hit.on('pointerdown', (p: Phaser.Input.Pointer) => { this.aimFrom(p); this.pressed = true; this.holding = true; });
    this.add(hit);
    scene.input.on('pointerup', this.onUp, this);
    scene.events.on('update', this.tick, this);
    this.once('destroy', () => {
      scene.events.off('update', this.tick, this);
      scene.input.off('pointerup', this.onUp, this);
      if (!this.finished) { this.finished = true; this.onEnd(this.result()); }
    });
    this.tourId = this.cat ? 'pet_play_cat' : 'pet_play_dog';
    this.paused = guideTipsEnabled() && !tourSeen(this.tourId);
    if (this.paused) GuideTour.request(scene, () => this.buildTour(), { preempt: true });
    this.applyFix();
  }

  private onUp = (): void => {
    this.holding = false;
    if (!this.cat && this.charging) this.throwBall();
  };

  private aimFrom(p: Phaser.Input.Pointer): void {
    this.aim.x = Phaser.Math.Clamp(p.x - this.x, BX + 4, BX + BW - 4);
    this.aim.y = Phaser.Math.Clamp(p.y - this.y, this.boardTop + 4, this.boardTop + BOARD_H - 4);
  }

  private paintBoard(g: Phaser.GameObjects.Graphics): void {
    if (this.cat) {   // 옆에서 본 방 — 벽 · 걸레받이 · 마룻바닥
      g.fillStyle(0xe8dcc4, 1).fillRect(BX, this.boardTop, BW, BOARD_H);
      g.fillStyle(0xd8c8a8, 1).fillRect(BX, this.boardTop, BW, 6);
      g.fillStyle(0x8a6a44, 1).fillRect(BX, this.groundY - 6, BW, 6);
      g.fillStyle(0xb8875a, 1).fillRect(BX, this.groundY, BW, this.boardTop + BOARD_H - this.groundY);
      g.fillStyle(0xa87a4e, 1);
      for (let x = BX; x < BX + BW; x += 46) g.fillRect(x, this.groundY, 2, this.boardTop + BOARD_H - this.groundY);
    } else {          // 위에서 본 마루 — 판자 줄
      g.fillStyle(0xb8875a, 1).fillRect(BX, this.boardTop, BW, BOARD_H);
      g.fillStyle(0xa87a4e, 1);
      for (let y = this.boardTop; y < this.boardTop + BOARD_H; y += 22) g.fillRect(BX, y, BW, 2);
      g.lineStyle(4, 0x6a4a2c, 1).strokeRect(BX + 2, this.boardTop + 2, BW - 4, BOARD_H - 4);
    }
  }

  private buildTour(): TourOptions | null {
    if (!this.active || !this.scene) return null;
    const board = (): Phaser.Geom.Rectangle => this.localRect(BX, this.boardTop, BW, BOARD_H);
    return {
      id: this.tourId,
      alive: () => this.active,
      anchor: () => this.localRect(0, 0, W, H),
      onDone: () => { this.paused = false; },
      steps: this.cat
        ? [
          { text: '장난감을 흔든다.', target: board },
          { text: '웅크리면 기다린다.', target: () => this.localRect(this.catX - 50, this.groundY - 60, 100, 70) },
          { text: '뛰는 순간 누른다.', target: board },
        ]
        : [
          { text: '던질 쪽을 겨눈다.', target: board },
          { text: '누르고 있다가 뗀다.', target: () => this.localRect(this.dog.x - 40, this.dog.y - 70, 80, 90) },
          { text: '알맞은 거리면 신난다.', target: board },
        ],
    };
  }

  private tick(_t: number, delta: number): void {
    if (!this.active || this.finished) return;
    const dt = Math.min(50, delta);
    if (!this.paused) this.elapsed += dt;
    if (this.cat) this.stepCat(dt); else this.stepDog(dt);
    this.pressed = false;
    if (!this.active) return;
    this.draw();
    if (this.elapsed >= GAME_MS && (this.cat ? this.phase !== 'leap' : this.dog.state === 'wait')) this.finish();
  }

  // ── 고양이: 낚싯대 장난감 ──
  private stepCat(dt: number): void {
    const now = this.elapsed;
    const sp = Math.hypot(this.aim.x - this.lastAim.x, this.aim.y - this.lastAim.y) / Math.max(1, now - this.lastAim.t) * 1000;
    this.lastAim = { x: this.aim.x, y: this.aim.y, t: now };
    this.featherKick = Math.max(0, this.featherKick - dt);
    this.phaseMs += dt;
    if (this.paused) return;
    const dx = this.aim.x - this.catX;
    this.bp.dir = dx >= 0 ? 2 : 6;
    switch (this.phase) {
      case 'watch': {
        this.bp.anim = 'sit';
        const near = Math.abs(dx) < 230 && this.aim.y > this.groundY - 110;
        this.calmMs = near && sp < 320 ? this.calmMs + dt : Math.max(0, this.calmMs - dt * 0.5);
        if (this.pressed) this.calmMs = 0;
        // 멀면 살금살금 다가간다
        if (Math.abs(dx) > 200) { this.catX += Math.sign(dx) * 0.05 * dt; this.bp.anim = 'walk'; }
        if (this.calmMs > 500) { this.phase = 'crouch'; this.phaseMs = 0; this.calmMs = 700 + Math.random() * 700; }
        break;
      }
      case 'crouch': {
        this.bp.anim = 'lie';
        if (this.pressed) { this.scores.push(0.15); this.phase = 'watch'; this.phaseMs = 0; this.calmMs = 0; playSfx('cat_mew', { gain: 0.6 }); break; }
        if (Math.abs(dx) > 260) { this.phase = 'watch'; this.phaseMs = 0; this.calmMs = 0; break; }
        if (this.phaseMs >= this.calmMs) {
          this.phase = 'leap'; this.phaseMs = 0; this.dodged = false;
          this.leapFrom = { x: this.catX, y: this.groundY };
          this.leapTo = { x: Phaser.Math.Clamp(this.aim.x, BX + 30, BX + BW - 30), y: Math.max(this.boardTop + 40, this.aim.y) };
        }
        break;
      }
      case 'leap': {
        this.bp.anim = 'run';
        const T = 480, k = Math.min(1, this.phaseMs / T);
        this.catX = this.leapFrom.x + (this.leapTo.x - this.leapFrom.x) * k;
        this.catY = this.groundY - Math.sin(k * Math.PI) * Math.max(30, this.groundY - this.leapTo.y + 20);
        if (this.pressed && !this.dodged && this.phaseMs < 420) {
          this.dodged = true; this.featherKick = 360;
          this.aim.y = Math.max(this.boardTop + 8, this.aim.y - 90);
          this.scores.push(1); popHearts(this.scene, this, this.catX, this.catY - 70, 3);
          playSfx('cat_trill');
        }
        if (k >= 1) {
          if (!this.dodged) { this.scores.push(0.6); popHearts(this.scene, this, this.catX, this.groundY - 70, 1); playSfx('cat_meow', { gain: 0.6 }); }
          this.catY = this.groundY; this.phase = 'land'; this.phaseMs = 0;
        }
        break;
      }
      case 'land':
        this.bp.anim = this.dodged ? 'sit' : 'eat';
        if (this.phaseMs > 900) { this.phase = 'watch'; this.phaseMs = 0; this.calmMs = 0; }
        break;
    }
    this.catX = Phaser.Math.Clamp(this.catX, BX + 30, BX + BW - 30);
  }

  // ── 강아지: 공 던지기 ──
  private stepDog(dt: number): void {
    const d = this.dog;
    if (this.paused) { this.bp.anim = 'sit'; return; }
    if (d.state === 'wait') {
      this.bp.anim = this.charging ? 'beg' : 'sit';
      this.bp.dir = dirOf(this.aim.x - d.x, this.aim.y - d.y);
      if (this.holding && !this.charging && !this.ball) { this.charging = true; this.chargeT = 0; }
      if (this.charging) { this.chargeT += dt; this.power = (1 - Math.cos((this.chargeT / 1400) * Math.PI * 2)) / 2; }
    }
    const b = this.ball;
    if (b && b.state === 'fly') {
      b.t += dt;
      const k = Math.min(1, b.t / b.dur);
      b.x = b.from.x + (b.to.x - b.from.x) * k; b.y = b.from.y + (b.to.y - b.from.y) * k;
      if (k >= 1) { b.state = 'rest'; d.state = 'fetch'; playSfx('dog_bark', { gain: 0.7, pitch: this.dogPitch() }); }
    }
    if (d.state === 'fetch' && b) this.runDogTo(b.x, b.y, dt, () => { b.state = 'carried'; d.state = 'return'; });
    if (d.state === 'return' && b) {
      this.runDogTo(BX + BW / 2, this.boardTop + BOARD_H / 2 + 20, dt, () => { d.state = 'drop'; d.t = 0; });
      b.x = d.x; b.y = d.y - 6;
    }
    if (d.state === 'drop') {
      this.bp.anim = 'beg'; this.bp.dir = 0;
      d.t += dt;
      if (d.t > 700) {
        this.scores.push(this.throwScore);
        if (this.throwScore >= 0.9) { popHearts(this.scene, this, d.x, d.y - 60, 3); playSfx('dog_pant', { pitch: this.dogPitch() }); }
        this.ball = null; d.state = 'wait';
      }
    }
  }

  private dogPitch(): number {
    const s = PET_BREEDS[this.pet.breedId].size;
    return s === 'large' ? 0.8 : s === 'medium' ? 0.95 : s === 'toy' ? 1.25 : 1.1;
  }

  private runDogTo(x: number, y: number, dt: number, onArrive: () => void): void {
    const d = this.dog, dx = x - d.x, dy = y - d.y, dist = Math.hypot(dx, dy);
    const step = 0.22 * dt;
    this.bp.anim = 'run';
    this.bp.dir = dirOf(dx, dy);
    if (dist <= step) { d.x = x; d.y = y; onArrive(); return; }
    d.x += (dx / dist) * step; d.y += (dy / dist) * step;
  }

  private throwBall(): void {
    this.charging = false;
    if (this.ball || this.dog.state !== 'wait') return;
    const d = this.dog;
    const ang = Math.atan2(this.aim.y - d.y, this.aim.x - d.x);
    const maxR = 300;
    const r = 40 + this.power * maxR;
    let tx = d.x + Math.cos(ang) * r, ty = d.y + Math.sin(ang) * r;
    const inside = tx > BX + 10 && tx < BX + BW - 10 && ty > this.boardTop + 10 && ty < this.boardTop + BOARD_H - 10;
    tx = Phaser.Math.Clamp(tx, BX + 14, BX + BW - 14); ty = Phaser.Math.Clamp(ty, this.boardTop + 14, this.boardTop + BOARD_H - 14);
    // 알맞은 거리(힘 0.5 ~ 0.85 · 벽에 안 맞음) = 신난다 · 짧으면 시큰둥 · 벽에 맞으면 어리둥절
    this.throwScore = !inside ? 0.3 : this.power < 0.3 ? 0.4 : this.power <= 0.88 ? 1 : 0.7;
    this.ball = { x: d.x, y: d.y - 10, vx: 0, vy: 0, t: 0, dur: 260 + r * 1.2, from: { x: d.x, y: d.y - 10 }, to: { x: tx, y: ty }, state: 'fly' };
    playSfx('panel_open', { gain: 0.4, pitch: 1.6 });
  }

  private draw(): void {
    const g = this.g, gt = this.gTop;
    g.clear(); gt.clear();
    drawTimeBar(g, 1 - this.elapsed / GAME_MS, this.boardTop + BOARD_H + 6);
    if (this.cat) {
      this.bp.draw(this.catX, this.catY, this.groundY, this.scene.game.loop.delta);
      // 낚싯대 장난감 — 위 오른쪽에서 내려온 막대 · 줄 · 깃털
      const rx = Math.min(BX + BW - 6, this.aim.x + 120), ry = this.boardTop + 6;
      const fx = this.aim.x, fy = this.aim.y - (this.featherKick > 0 ? Math.sin(this.featherKick / 360 * Math.PI) * 30 : 0);
      gt.lineStyle(4, 0x8a5a2a, 1).lineBetween(BX + BW - 4, ry + 4, rx, ry + 34);
      gt.lineStyle(1.5, 0x4a3a2a, 1).lineBetween(rx, ry + 34, fx, fy);
      gt.fillStyle(0xe84a6a, 1).fillEllipse(fx, fy + 9, 14, 22);
      gt.fillStyle(0xf6d04a, 1).fillEllipse(fx - 5, fy + 14, 7, 14);
      gt.fillStyle(0x4ab0d8, 1).fillEllipse(fx + 5, fy + 15, 7, 14);
      if (this.phase === 'crouch' && this.phaseMs > this.calmMs - 400) {   // 엉덩이 실룩 — 곧 뛴다
        this.bp.img.x += Math.sin(this.phaseMs / 30) * 1.5;
      }
    } else {
      this.bp.draw(this.dog.x, this.dog.y, this.dog.y, this.scene.game.loop.delta);
      const d = this.dog;
      if (d.state === 'wait') {   // 겨눈 쪽 화살 · 힘 막대
        const ang = Math.atan2(this.aim.y - d.y, this.aim.x - d.x);
        const len = 40 + this.power * 300 * (this.charging ? 1 : 0.15);
        gt.lineStyle(2, 0xd8b46a, 0.85).lineBetween(d.x, d.y - 10, d.x + Math.cos(ang) * len, d.y - 10 + Math.sin(ang) * len);
        gt.fillStyle(0xd8b46a, 0.85).fillCircle(d.x + Math.cos(ang) * len, d.y - 10 + Math.sin(ang) * len, 4);
        if (this.charging) {
          const bx = d.x + 34, by = d.y - 50;
          gt.fillStyle(0x1a2028, 1).fillRect(bx, by, 8, 44);
          gt.fillStyle(0x3a6a4a, 1).fillRect(bx + 1, by + 1 + 42 * (1 - 0.88), 6, 42 * (0.88 - 0.5));   // 알맞은 띠
          gt.fillStyle(0xf6d04a, 1).fillRect(bx + 1, by + 1 + 42 * (1 - this.power), 6, 3);
        }
      }
      if (this.ball) {
        const b = this.ball;
        const lift = b.state === 'fly' ? Math.sin(Math.min(1, b.t / b.dur) * Math.PI) * 30 : 0;
        gt.fillStyle(0x000000, 0.25).fillEllipse(b.x, b.y + 4, 9, 4);
        gt.fillStyle(0xd8e04a, 1).fillCircle(b.x, b.y - lift, 4);
        gt.fillStyle(0xf4f87a, 1).fillCircle(b.x - 1, b.y - lift - 1, 1.5);
      }
    }
  }

  private result(): number {
    if (!this.scores.length) return 0.1;
    return this.scores.reduce((a, b) => a + b, 0) / this.scores.length;
  }

  private finish(): void {
    if (this.finished) return;
    this.finished = true;
    this.onEnd(this.result());
    this.requestClose();
  }

  /** 하네스용 — 고양이 판 한 판 자동(뛰는 순간 누름) */
  devPress(): void { this.pressed = true; }
  devSkipTour(): void { this.paused = false; GuideTour.active?.finish(); }
}

/** 움직이는 쪽 → 방향 행(0 아래 · 2 오른쪽 · 4 위 · 6 왼쪽) */
function dirOf(dx: number, dy: number): number {
  const a = (Math.atan2(dx, dy) * 180) / Math.PI;
  return ((Math.round(a / 45) % 8) + 8) % 8;
}

// ═══════════════════════════════════════════════════
// 털 손질 — 빗질 · 목욕 · 발톱
// ═══════════════════════════════════════════════════

export type GroomKind = 'brush' | 'bath' | 'nails';

export class PetGroomPanel extends DraggablePanel {
  private g: Phaser.GameObjects.Graphics;
  private gTop: Phaser.GameObjects.Graphics;
  private bp: BoardPet;
  private boardTop: number;
  private groundY: number;
  private elapsed = 0;
  private paused: boolean;
  private finished = false;
  private holding = false;
  private prev: { x: number; y: number } | null = null;
  // 빗질: 등줄기 표본 · 거꾸로 빗은 횟수
  private back: { x: number; y: number; done: boolean }[] = [];
  private against = 0;
  private flinchMs = 0;
  // 목욕: 몸 격자(거품 · 헹굼 · 말리기)
  private stage = 0;
  private cells: { x: number; y: number; v: number }[] = [];
  private drops: { x: number; y: number; vy: number; life: number }[] = [];
  // 발톱
  private paw = 0;
  private clip = 0;
  private clipScores: number[] = [];
  private hurts = 0;
  private bodyR = new Phaser.Geom.Rectangle();
  private readonly tourId: string;
  private readonly cat: boolean;

  get devState(): { elapsed: number; stage: number; paw: number; hurts: number; against: number; cover: number } {
    return { elapsed: this.elapsed, stage: this.stage, paw: this.paw, hurts: this.hurts, against: this.against, cover: this.coverage() };
  }

  constructor(scene: Phaser.Scene, private pet: PetState, private kind: GroomKind, private onEnd: (q01: number, hurts: number) => void, onClose: () => void) {
    const name = pet.name || PET_BREEDS[pet.breedId].nameKo;
    super(scene, {
      x: (GAME_WIDTH - W) / 2, y: (GAME_HEIGHT - H) / 2, width: W, height: H,
      title: kind === 'brush' ? `${name} 빗질` : kind === 'bath' ? `${name} 목욕` : `${name} 발톱 깎기`, onClose, dim: true, depth: 920,
    });
    this.cat = PET_BREEDS[pet.breedId].species === 'cat';
    this.boardTop = this.contentTop + 6;
    this.groundY = this.boardTop + BOARD_H - 36;
    const bg = scene.add.graphics();
    bg.fillStyle(kind === 'bath' ? 0xcfe4ec : 0xe8dcc4, 1).fillRect(BX, this.boardTop, BW, BOARD_H);
    bg.fillStyle(kind === 'bath' ? 0xa8c8d8 : 0xb8875a, 1).fillRect(BX, this.groundY, BW, this.boardTop + BOARD_H - this.groundY);
    this.g = scene.add.graphics();
    this.bp = new BoardPet(scene, pet, 4);
    this.bp.dir = 2;
    this.bp.anim = kind === 'nails' ? 'lie' : 'idle';
    this.gTop = scene.add.graphics();
    this.add([bg, this.g, ...this.bp.parts(), this.gTop]);
    this.layoutBody();
    const hit = scene.add.rectangle(BX + BW / 2, this.boardTop + BOARD_H / 2, BW, BOARD_H, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
    hit.on('pointerdown', (p: Phaser.Input.Pointer) => { this.holding = true; this.prev = this.local(p); });
    hit.on('pointermove', (p: Phaser.Input.Pointer) => this.onMove(this.local(p)));
    this.add(hit);
    scene.input.on('pointerup', this.onUp, this);
    scene.events.on('update', this.tick, this);
    this.once('destroy', () => {
      scene.events.off('update', this.tick, this);
      scene.input.off('pointerup', this.onUp, this);
      if (!this.finished) { this.finished = true; this.onEnd(this.quality() * 0.5, this.hurts); }
    });
    this.tourId = `pet_groom_${kind}`;
    this.paused = guideTipsEnabled() && !tourSeen(this.tourId);
    if (this.paused) GuideTour.request(scene, () => this.buildTour(), { preempt: true });
    this.applyFix();
  }

  private local(p: Phaser.Input.Pointer): { x: number; y: number } { return { x: p.x - this.x, y: p.y - this.y }; }

  /** 확대한 옆모습의 몸통 자리 — 머리 = 오른쪽 */
  private layoutBody(): void {
    const b = PET_BREEDS[this.pet.breedId].body;
    const s = 4;
    const len = Math.max(28, b.length) * s * 0.95, tall = Math.max(18, b.leg + b.girth) * s * 0.9;
    const cx = BX + BW / 2;
    this.bodyR.setTo(cx - len / 2, this.groundY - tall, len, tall * 0.62);
    // 빗질 — 등줄기 표본 16(머리 뒤 → 꼬리 앞)
    this.back = [];
    for (let i = 0; i < 16; i++) {
      const k = i / 15;
      this.back.push({ x: this.bodyR.right - this.bodyR.width * 0.2 - k * this.bodyR.width * 0.62, y: this.bodyR.y + this.bodyR.height * 0.22 + Math.sin(k * Math.PI) * -4, done: false });
    }
    // 목욕 — 몸 격자 8 × 3
    this.cells = [];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 8; c++) {
      this.cells.push({ x: this.bodyR.x + this.bodyR.width * (0.1 + c * 0.11), y: this.bodyR.y + this.bodyR.height * (0.25 + r * 0.3), v: 0 });
    }
  }

  private buildTour(): TourOptions | null {
    if (!this.active || !this.scene) return null;
    const bodyR = (): Phaser.Geom.Rectangle => this.localRect(this.bodyR.x - 10, this.bodyR.y - 20, this.bodyR.width + 20, this.bodyR.height + 40);
    const steps = this.kind === 'brush'
      ? [{ text: '머리에서 꼬리 쪽으로.', target: bodyR }, { text: '결을 거슬러 빗으면 싫어한다.', target: bodyR }]
      : this.kind === 'bath'
        ? [{ text: '거품을 낸다.', target: bodyR }, { text: '헹군다.', target: bodyR }, { text: '닦아 말린다.', target: bodyR }]
        : [{ text: '누르고 있으면 들어간다.', target: () => this.localRect(BX + BW / 2 - 90, this.boardTop + 20, 180, 160) }, { text: '분홍 앞에서 뗀다.', target: () => this.localRect(BX + BW / 2 - 90, this.boardTop + 20, 180, 160) }];
    return { id: this.tourId, alive: () => this.active, anchor: () => this.localRect(0, 0, W, H), onDone: () => { this.paused = false; }, steps };
  }

  private onUp = (): void => {
    if (this.kind === 'nails' && this.holding && !this.paused) this.releaseClip();
    this.holding = false; this.prev = null;
  };

  private onMove(p: { x: number; y: number }): void {
    if (!this.holding || this.paused || this.finished) { this.prev = p; return; }
    const prev = this.prev ?? p;
    this.prev = p;
    const dx = p.x - prev.x;
    if (this.kind === 'brush') {
      if (Math.abs(dx) < 1.5) return;
      if (dx > 3 && this.nearBack(p)) {   // 꼬리 → 머리 = 결을 거스름
        if (this.flinchMs <= 0) { this.against++; this.flinchMs = 500; playSfx(this.cat ? 'cat_mew' : 'dog_whine', { gain: 0.6 }); }
        return;
      }
      for (const s of this.back) if (!s.done && Math.hypot(s.x - p.x, s.y - p.y) < 13) s.done = true;
      if (Math.random() < 0.25) this.drops.push({ x: p.x, y: p.y, vy: 0.02, life: 500 });   // 빠진 털
    } else if (this.kind === 'bath') {
      for (const c of this.cells) {
        if (Math.hypot(c.x - p.x, c.y - p.y) > 26) continue;
        if (this.stage === 0) c.v = Math.min(1, c.v + 0.2);
        else if (this.stage === 1 && c.v > 0) { c.v = Math.max(0, c.v - 0.2); if (Math.random() < 0.3) this.drops.push({ x: c.x, y: c.y, vy: 0.15, life: 700 }); }
        else if (this.stage === 2) c.v = Math.min(1, c.v + 0.2);
      }
    }
  }

  private nearBack(p: { x: number; y: number }): boolean { return this.back.some((s) => Math.hypot(s.x - p.x, s.y - p.y) < 26); }

  private coverage(): number {
    if (this.kind === 'brush') return this.back.filter((s) => s.done).length / this.back.length;
    if (this.kind === 'bath') {
      const want = this.stage === 1 ? 0 : 1;
      return this.cells.filter((c) => (want ? c.v >= 0.8 : c.v <= 0.05)).length / this.cells.length;
    }
    return this.paw / 4;
  }

  private quality(): number {
    if (this.kind === 'brush') return Math.max(0, this.coverage() * (1 - Math.min(0.6, this.against * 0.08)));
    if (this.kind === 'bath') return Math.max(0.3, (this.stage + this.coverage()) / 3 * (1 - Math.max(0, (this.elapsed - 25_000) / 60_000)));
    return this.clipScores.length ? this.clipScores.reduce((a, b) => a + b, 0) / 4 : 0;
  }

  private tick(_t: number, delta: number): void {
    if (!this.active || this.finished) return;
    const dt = Math.min(50, delta);
    if (!this.paused) this.elapsed += dt;
    this.flinchMs = Math.max(0, this.flinchMs - dt);
    if (this.kind === 'nails' && this.holding && !this.paused) this.clip = Math.min(1.25, this.clip + dt / 1100);
    for (const d of this.drops) { d.y += d.vy * dt; d.life -= dt; }
    this.drops = this.drops.filter((d) => d.life > 0);
    // 다음 단계 · 끝
    if (this.kind === 'brush' && this.coverage() >= 0.95) this.finish();
    if (this.kind === 'bath' && this.coverage() >= 0.9) {
      if (this.stage < 2) {
        this.stage++;
        if (this.stage === 2) for (const c of this.cells) c.v = 0;
        playSfx(this.stage === 1 ? 'panel_open' : 'toggle_on', { gain: 0.4 });
      } else this.finish();
    }
    if (this.kind === 'nails' && this.paw >= 4) this.finish();
    if (this.elapsed > 45_000) this.finish();
    if (this.finished || !this.active) return;   // 끝나 닫힌 창은 그리지 않는다
    this.draw();
  }

  /** 발톱 — 뗀 깊이로 점수: 0.55 ~ 0.8 = 딱 좋음 · 0.85 넘으면 분홍(혈관) → 아파한다 */
  private releaseClip(): void {
    const c = this.clip;
    this.clip = 0;
    if (c < 0.12) return;
    let s: number;
    if (c > 0.85) { s = 0.2; this.hurts++; playSfx(this.cat ? 'cat_meow' : 'dog_whine'); this.flinchMs = 700; }
    else if (c >= 0.55) { s = 1; popHearts(this.scene, this, BX + BW / 2, this.boardTop + 30, 1); }
    else s = 0.5 + c * 0.5;
    this.clipScores.push(s);
    this.paw++;
    playSfx('knife_gut', { gain: 0.5, pitch: 1.8 });
  }

  private draw(): void {
    const g = this.g, gt = this.gTop;
    g.clear(); gt.clear();
    const delta = this.scene.game.loop.delta;
    const jitter = this.flinchMs > 0 ? Math.sin(this.flinchMs / 25) * 2 : 0;
    if (this.kind === 'nails') {
      this.bp.img.setVisible(false);
      this.drawPawCloseup(gt);
    } else {
      this.bp.anim = this.flinchMs > 0 ? 'sit' : 'idle';   // 선 옆모습 — 등줄기가 가로로 보인다
      this.bp.draw(BX + BW / 2 + jitter, this.groundY, this.groundY, delta);
    }
    if (this.kind === 'brush') {
      for (let i = 0; i < this.back.length - 1; i++) {   // 결 방향 표시(옅은 점선 화살)
        const a = this.back[i]!, b = this.back[i + 1]!;
        gt.lineStyle(2, a.done ? 0x7fd6a8 : 0xd8b46a, a.done ? 0.5 : 0.75).lineBetween(a.x, a.y - 12, b.x, b.y - 12);
      }
      const tail = this.back[this.back.length - 1]!;
      gt.fillStyle(0xd8b46a, 0.85).fillTriangle(tail.x - 8, tail.y - 12, tail.x, tail.y - 17, tail.x, tail.y - 7);
      for (const d of this.drops) gt.fillStyle(0xc8b490, d.life / 500).fillRect(d.x, d.y, 2, 2);
      if (this.holding && this.prev) { gt.fillStyle(0xa8703a, 1).fillRect(this.prev.x - 12, this.prev.y - 3, 24, 5); gt.fillStyle(0xc8ccd4, 1).fillRect(this.prev.x - 11, this.prev.y + 2, 22, 3); }
    }
    if (this.kind === 'bath') {
      for (const c of this.cells) {
        if (this.stage <= 1 && c.v > 0.05) {
          gt.fillStyle(0xffffff, 0.85 * c.v);
          gt.fillCircle(c.x - 6, c.y, 6 * c.v + 2); gt.fillCircle(c.x + 5, c.y - 3, 5 * c.v + 2); gt.fillCircle(c.x, c.y + 5, 5 * c.v + 1);
        }
        if (this.stage === 2 && c.v < 0.8) { gt.fillStyle(0x6ab0e0, 0.55); gt.fillRect(c.x - 2, c.y, 2, 4); }
      }
      for (const d of this.drops) gt.fillStyle(0x6ab0e0, d.life / 700).fillRect(d.x, d.y, 2, 4);
      // 단계 표시 — 점 셋(글자 없이)
      for (let i = 0; i < 3; i++) g.fillStyle(i < this.stage ? 0x7fd6a8 : i === this.stage ? 0xd8b46a : 0x5a6470, 1).fillCircle(BX + BW / 2 - 16 + i * 16, this.boardTop + 14, 5);
      if (this.holding && this.prev) {
        const col = this.stage === 0 ? 0x7ac8b0 : this.stage === 1 ? 0x6ab0e0 : 0xf4f4f4;
        gt.fillStyle(col, 1).fillRoundedRect(this.prev.x - 10, this.prev.y - 7, 20, 14, 3);
      }
    }
    drawTimeBar(g, this.kind === 'nails' ? 1 - this.paw / 4 : this.coverage(), this.boardTop + BOARD_H + 6);
  }

  /** 발 확대 — 발톱 하나 · 하얀 끝 · 분홍 혈관 · 깎는 선 */
  private drawPawCloseup(g: Phaser.GameObjects.Graphics): void {
    const cx = BX + BW / 2, cy = this.boardTop + 120;
    const fur = PET_BREEDS[this.pet.breedId].coat;
    const base = fur.base;
    g.fillStyle(base, 1).fillEllipse(cx - 40, cy + 20, 140, 90);
    g.fillStyle(0xe8a0a8, 1).fillEllipse(cx - 46, cy + 40, 46, 28);   // 발바닥
    for (const [tx, ty] of [[-10, 6], [6, 22], [-26, -8], [-4, 40]] as const) g.fillStyle(0xe8a0a8, 1).fillEllipse(cx + tx, cy + ty, 16, 13);   // 발가락 젤리
    // 발톱(오른쪽으로 휜 갈고리)
    const tipX = cx + 70, rootX = cx - 10;
    g.fillStyle(0xf4f0e8, 1).fillTriangle(rootX, cy - 22, rootX, cy + 10, tipX, cy + 14);
    g.fillStyle(0xf0a0a8, 1).fillTriangle(rootX, cy - 16, rootX, cy + 6, rootX + (tipX - rootX) * 0.42, cy + 4);   // 혈관(퀵)
    // 깎는 선 — 끝에서 뿌리 쪽으로 들어간다
    const x = tipX - (tipX - rootX) * Math.min(1.25, this.clip) * 0.75;
    const danger = this.clip > 0.85;
    g.lineStyle(3, danger ? 0xe84a3a : this.clip >= 0.55 ? 0x3a9a5a : 0x2a2e33, 1).lineBetween(x, cy - 30, x, cy + 26);
    // 네 발 표시
    for (let i = 0; i < 4; i++) g.fillStyle(i < this.paw ? 0x7fd6a8 : i === this.paw ? 0xd8b46a : 0x5a6470, 1).fillCircle(BX + BW / 2 - 24 + i * 16, this.boardTop + 14, 5);
    if (this.flinchMs > 0) g.fillStyle(0xe84a3a, 0.15 * (this.flinchMs / 700)).fillRect(BX, this.boardTop, BW, BOARD_H);
  }

  private finish(): void {
    if (this.finished) return;
    this.finished = true;
    this.onEnd(this.quality(), this.hurts);
    this.requestClose();
  }

  /** 하네스용 */
  devSkipTour(): void { this.paused = false; GuideTour.active?.finish(); }
  devStroke(x0: number, y0: number, x1: number, y1: number, steps = 12): void {
    this.holding = true; this.prev = { x: x0, y: y0 };
    for (let i = 1; i <= steps; i++) this.onMove({ x: x0 + (x1 - x0) * i / steps, y: y0 + (y1 - y0) * i / steps });
    this.holding = false; this.prev = null;
  }
  devBody(): Phaser.Geom.Rectangle { return this.bodyR; }
  devClip(depth: number): void { this.holding = true; this.clip = depth; this.onUp(); }
}

/** 하트 표시를 씬 밖에서도(쓰다듬기 등) */
export { popHearts };
export type { SfxName };
