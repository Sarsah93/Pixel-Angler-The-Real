/**
 * @file StrayCatField.ts
 * @description 365차 — 첫 고양이 이야기: 홈타운 우편함 옆의 치즈 길고양이(아버지가 밥을 주던 녀석)
 *
 * 사용자 결정(365 묻기 첫째 묶음):
 *  - 첫 출조를 다녀온 뒤 집 앞 우편함 옆에 앉아 있다(`pet.trip.out` 플래그 — 바다 지역에 한 번 나간 뒤 홈타운에 돌아오면).
 *  - 처음엔 경계한다 — 다가가면 물러난다. 밥을 우편함 옆에 내려놓고 물러서면 그제야 와서 먹는다.
 *  - 서로 다른 날(KST) 사흘 밥을 주면 사흘째에 따라 들어온다 → 이름 짓기. 2살 수컷 치즈.
 *  - 첫 밥을 준 날 이웃이 「너희 아버지가 매일 생선 대가리 삶아 주던 녀석」이라고 일러 준다(혼잣말 속 기억).
 *  - 들어오는 날 기본 한 벌(밥그릇 · 물그릇 · 화장실 · 사료 한 봉지 — 「아버지가 맡겨 둔 것」).
 *
 * 판정은 core `feedStrayCat` · `strayTrust`. 이 모듈은 그림 · 걸음 · 내려놓은 밥 그릇만.
 */
import Phaser from 'phaser';
import { PET_BREEDS, petGrowth, strayTrust, strayFedToday, type StrayCatState } from '@tra/core';
import { ensurePetTexture, petFrameName } from '../../vox/PetSheets.js';
import { PET_FOOT_Y, PET_SEQ, type PetAnim } from '../../vox/VoxPet.js';
import { PetGait } from '../../vox/PetGait.js';
import { playSfx } from '../../audio/SfxBank.js';

/** 길고양이 품종 · 나이(사용자 결정 — 2살 수컷 치즈) */
export const STRAY_BREED = 'cat_cheese' as const;
export const STRAY_AGE_MONTHS = 24;

export interface StrayHost {
  /** 우편함 오른쪽 칸 바닥 한가운데(월드 px) — 고양이 자리 · 밥 자리 */
  home(): { x: number; y: number };
  player(): { x: number; y: number };
  /** 칸 크기(px) */
  tile: number;
  /** y 정렬 깊이 */
  depthOf(y: number): number;
}

export class StrayCatField {
  private img: Phaser.GameObjects.Image;
  private shadow: Phaser.GameObjects.Ellipse;
  private dish: Phaser.GameObjects.Graphics;
  x: number;
  y: number;
  private dir = 0;
  private anim: PetAnim = 'sit';
  private gait = new PetGait();   // 409(9) 발 박자 = 실제로 간 거리
  /** 내려놓은 밥(먹으러 오기 전) */
  private dishFull = false;
  private eatMs = 0;
  /** 사흘째 — 다 먹고 나서 주인에게 다가와 비빈다 */
  private comeToOwner = false;
  private onCame?: () => void;

  constructor(private scene: Phaser.Scene, private host: StrayHost, private st: () => StrayCatState) {
    const h = host.home();
    this.x = h.x; this.y = h.y;
    this.shadow = scene.add.ellipse(0, 0, 18, 6, 0x000000, 0.22);
    this.img = scene.add.image(0, 0, '__DEFAULT').setOrigin(0.5, PET_FOOT_Y / 64).setVisible(false);
    this.dish = scene.add.graphics();
    this.drawDish();
  }

  destroy(): void { this.img.destroy(); this.shadow.destroy(); this.dish.destroy(); }

  /** 밥을 내려놓을 수 있는 거리(우편함 둘레) */
  canPlaceFood(px: number, py: number): boolean {
    const h = this.host.home();
    return Math.hypot(h.x - px, h.y - py) < this.host.tile * 2.6;
  }

  /** 밥 내려놓기 — 주인이 물러서면 와서 먹는다. `adopt` = 사흘째(다 먹고 따라온다) */
  placeFood(adopt: boolean, onCame?: () => void): void {
    this.dishFull = true;
    this.comeToOwner = adopt;
    this.onCame = onCame;
    this.drawDish();
  }

  get eating(): boolean { return this.eatMs > 0; }

  private drawDish(): void {
    const g = this.dish;
    g.clear();
    const h = this.host.home();
    const x = h.x - this.host.tile * 0.6, y = h.y + 2;
    g.fillStyle(0x000000, 0.2).fillEllipse(x, y + 1, 12, 4);
    g.fillStyle(0xb8c0c8, 1).fillEllipse(x, y, 11, 4);
    if (this.dishFull) g.fillStyle(0x9a5a2a, 1).fillEllipse(x, y - 1, 7, 2);
    g.setDepth(this.host.depthOf(y) - 0.0001);
  }

  update(delta: number): void {
    const st = this.st();
    const trust = strayTrust(st);
    const p = this.host.player();
    const home = this.host.home();
    const T = this.host.tile;
    const dist = Math.hypot(p.x - this.x, p.y - this.y);
    const fleeR = T * (4.2 - 3 * trust);
    let tx = this.x, ty = this.y, speed = 0;
    if (this.eatMs > 0) {
      this.eatMs -= delta;
      this.anim = 'eat'; this.dir = 6;
      if (this.eatMs <= 0) { this.dishFull = false; this.drawDish(); }
    } else if (this.comeToOwner && !this.dishFull) {
      // 사흘째 — 주인 발치로
      tx = p.x + 10; ty = p.y + 2; speed = 0.05;
      if (dist < 18) { this.comeToOwner = false; this.anim = 'sit'; this.dir = 6; playSfx('cat_trill'); const f = this.onCame; this.onCame = undefined; f?.(); }
    } else if (dist < fleeR) {
      // 경계 — 주인 반대쪽으로 물러난다(집 둘레 3칸 안)
      const ax = this.x - p.x, ay = this.y - p.y, d = Math.max(1, Math.hypot(ax, ay));
      tx = this.x + (ax / d) * T; ty = this.y + (ay / d) * T * 0.5; speed = 0.07;
    } else if (this.dishFull) {
      // 밥 — 주인이 멀어지면 다가가 먹는다
      tx = home.x - T * 0.6 + 8; ty = home.y; speed = 0.045;
      if (Math.hypot(tx - this.x, ty - this.y) < 2) { this.eatMs = 4200; playSfx('cat_eat', { gain: 0.6 }); }
    } else {
      tx = home.x; ty = home.y; speed = 0.03;
    }
    tx = Phaser.Math.Clamp(tx, home.x - T * 3, home.x + T * 3);
    ty = Phaser.Math.Clamp(ty, home.y - T * 1.5, home.y + T * 2);
    const dx = tx - this.x, dy = ty - this.y, d = Math.hypot(dx, dy);
    if (speed > 0 && d > 1.5 && this.eatMs <= 0) {
      const step = Math.min(d, speed * delta);
      this.x += (dx / d) * step; this.y += (dy / d) * step;
      this.anim = speed >= 0.07 ? 'run' : 'walk';
      this.dir = dirOf(dx, dy);
    } else if (this.eatMs <= 0) {
      this.anim = dist < fleeR * 1.4 ? 'sit' : (strayFedToday(st, Date.now()) ? 'lie' : 'sit');
      if (dist < fleeR * 1.6) this.dir = dirOf(p.x - this.x, p.y - this.y);
    }
    this.draw(delta);
  }

  private draw(delta: number): void {
    const growth = petGrowth(PET_BREEDS[STRAY_BREED], STRAY_AGE_MONTHS), key = ensurePetTexture(this.scene, STRAY_BREED, growth);
    this.shadow.setPosition(this.x, this.y + 1).setDepth(this.host.depthOf(this.y) - 0.0002);
    if (!key) { this.img.setVisible(false); return; }
    if (this.img.texture.key !== key) this.img.setTexture(key, petFrameName(this.dir, 0));
    const f = this.gait.step(this.anim, STRAY_BREED, growth, this.x, this.y, delta);
    this.img.setFrame(petFrameName(this.dir, PET_SEQ[f.anim][0] + f.idx));
    this.img.setPosition(Math.round(this.x), Math.round(this.y)).setVisible(true).setDepth(this.host.depthOf(this.y));
  }
}

function dirOf(dx: number, dy: number): number {
  const a = (Math.atan2(dx, dy) * 180) / Math.PI;
  return ((Math.round(a / 45) % 8) + 8) % 8;
}
