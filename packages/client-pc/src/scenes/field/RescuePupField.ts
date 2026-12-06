/**
 * @file RescuePupField.ts
 * @description 366차 — 첫 강아지 이야기: 속초 방파제에 묶여 버려진 황구 새끼
 *
 * 사용자 결정(366 묻기 첫째 묶음 — 「방파제에서 구조 → 공고 → 입양」):
 *  - 고양이가 식구가 되고 이틀 지난 뒤, 속초 방파제 위 난간에 목줄이 묶인 진도 황구 새끼(3개월)가 있다.
 *  - [F] 「목줄 풀어 주기」 → 혼잣말 → 품에 안는다(`rescue.stage = 'found'`) → 동물병원에 맡긴다(공고 10일).
 *  - 공고가 끝나면 입양비 없이 데려간다(병원 창 `VetDesk`).
 *
 * 자리는 속초항 내리는 자리에서 걸어서 닿는 방파제 칸 가운데 하나를 실행 중에 고른다(`pickBreakwaterSpot`).
 * 이 모듈은 그림 · 목줄 · 낑낑거림만 — 판정은 core `RescueDogState`.
 */
import Phaser from 'phaser';
import { PET_BREEDS, petGrowth, RESCUE_DOG_BREED, RESCUE_DOG_AGE_MONTHS } from '@tra/core';
import { ensurePetTexture, petFrameName } from '../../vox/PetSheets.js';
import { PET_FOOT_Y } from '../../vox/VoxPet.js';
import { playSfx } from '../../audio/SfxBank.js';

export class RescuePupField {
  private img: Phaser.GameObjects.Image;
  private shadow: Phaser.GameObjects.Ellipse;
  private leash: Phaser.GameObjects.Graphics;
  private whineMs = 2500;

  constructor(private scene: Phaser.Scene, readonly x: number, readonly y: number, depth: number) {
    this.shadow = scene.add.ellipse(x, y, 16, 5, 0x000000, 0.22).setDepth(depth - 0.0002);
    this.img = scene.add.image(x, y, '__DEFAULT').setOrigin(0.5, PET_FOOT_Y / 64).setVisible(false).setDepth(depth);
    // 난간 기둥에 묶인 짧은 목줄
    this.leash = scene.add.graphics().setDepth(depth - 0.0001);
    this.leash.lineStyle(1, 0x6a2a1a, 1).beginPath().moveTo(x - 2, y - 8).lineTo(x - 14, y - 12).strokePath();
    this.leash.fillStyle(0x5a5f66, 1).fillRect(x - 16, y - 20, 3, 20);
    this.leash.fillStyle(0x8a9098, 1).fillRect(x - 16, y - 20, 3, 2);
  }

  destroy(): void { this.img.destroy(); this.shadow.destroy(); this.leash.destroy(); }

  /** 몸에 닿을 만큼 가까운가(칸 크기 기준) */
  near(px: number, py: number, tile: number): boolean {
    return Math.hypot(px - this.x, py - this.y) < tile * 1.6;
  }

  update(delta: number, px: number, py: number, tile: number): void {
    if (!this.img.visible) {
      const key = ensurePetTexture(this.scene, RESCUE_DOG_BREED, petGrowth(PET_BREEDS[RESCUE_DOG_BREED], RESCUE_DOG_AGE_MONTHS));
      if (key) this.img.setTexture(key, petFrameName(0, 0)).setVisible(true);
    }
    // 가까이 오면 가끔 낑낑
    this.whineMs -= delta;
    if (this.whineMs <= 0) {
      this.whineMs = 4000 + Math.random() * 3000;
      if (Math.hypot(px - this.x, py - this.y) < tile * 8) playSfx('dog_whine', { gain: 0.45 });
    }
  }
}
