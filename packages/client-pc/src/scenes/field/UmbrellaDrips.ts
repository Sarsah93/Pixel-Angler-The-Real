/**
 * @file UmbrellaDrips.ts
 * @description 359(5) 우산 빗방울 — 비 올 때 편 우산의 살 끝에서 물방울이 똑똑 떨어져 땅에서 튄다(주인공 · 마을 사람).
 *
 * 사용자 결정(359(5)): 「살 끝에서 똑똑 · 땅에서 튐」.
 *  - 살 끝 자리는 텍스처를 만들 때 칸마다 적어 둔 것(`umbrellaTipsAt` — 갓을 그린 그 방향 · 그 자세의 살 끝)이다.
 *  - 땅은 살 끝 바로 아래 — 갓 가장자리 높이(약 45칸 × cos 20°)만큼 내려간 자리. 몸보다 뒤에 떨어지는 방울은 몸 뒤에 그린다.
 *  - 화면 안 사람만 · 한꺼번에 떠 있는 방울은 `MAX_DROPS`까지.
 */
import Phaser from 'phaser';
import { liveCharacterImages, umbrellaTipsAt } from '../../ui/CharacterSprite.js';

/** 살 끝 → 땅 — 갓 가장자리 높이(머리 가운데 31 + 16.5칸) × cos 20° */
const RIM_DROP_PX = 44;
const MAX_DROPS = 80;
const DROP_COLOR = 0xb8d4e6, SPLASH_COLOR = 0xd6e8f2;

interface Drop { obj: Phaser.GameObjects.Rectangle; vy: number; groundY: number; splash: number }

export class UmbrellaDrips {
  private drops: Drop[] = [];
  private timers = new WeakMap<Phaser.GameObjects.Image, number>();

  constructor(private readonly scene: Phaser.Scene) {}

  /** `raining` = 지금 이 지역에 비가 오나(눈은 안 떨어진다) */
  update(dtMs: number, raining: boolean, view: Phaser.Geom.Rectangle): void {
    const dt = Math.min(dtMs, 100) / 1000;
    if (raining) for (const img of liveCharacterImages()) {
      if (!img.active || !img.visible || !view.contains(img.x, img.y - 30)) continue;
      const tips = umbrellaTipsAt(img);
      if (!tips || !tips.length) continue;
      let t = (this.timers.get(img) ?? Math.random() * 300) - dtMs;
      if (t <= 0) {
        t = 180 + Math.random() * 320;
        if (this.drops.length < MAX_DROPS) this.spawn(img, tips[Math.floor(Math.random() * tips.length)]!);
      }
      this.timers.set(img, t);
    }
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i]!;
      if (d.splash > 0) {
        d.splash -= dtMs;
        d.obj.setAlpha(Math.max(0, d.splash / 160));
        if (d.splash <= 0) { d.obj.destroy(); this.drops.splice(i, 1); }
        continue;
      }
      d.vy += 900 * dt;
      d.obj.y += d.vy * dt;
      if (d.obj.y >= d.groundY) {
        // 땅에서 튐 — 가로로 납작한 점 하나가 잠깐 퍼졌다 사라진다
        d.obj.setPosition(d.obj.x, d.groundY).setSize(3, 1).setFillStyle(SPLASH_COLOR, 0.9);
        d.obj.setDisplayOrigin(1.5, 0.5);
        d.splash = 160;
      }
    }
  }

  private spawn(img: Phaser.GameObjects.Image, tip: readonly [number, number]): void {
    const left = img.x - img.displayWidth * img.originX, top = img.y - img.displayHeight * img.originY;
    const sx = img.displayWidth / img.frame.width, sy = img.displayHeight / img.frame.height;
    const x = left + tip[0] * sx, y = top + tip[1] * sy;
    const groundY = y + RIM_DROP_PX * sy;
    // 땅 자리가 발보다 위면(몸 뒤쪽 살 끝) 몸 뒤에 그린다
    const behind = groundY < img.y - 4;
    const obj = this.scene.add.rectangle(x, y + 1, 1, 2, DROP_COLOR, 0.85).setDepth(img.depth + (behind ? -0.002 : 0.002));
    this.drops.push({ obj, vy: 30 + Math.random() * 30, groundY, splash: 0 });
  }

  destroy(): void {
    for (const d of this.drops) d.obj.destroy();
    this.drops = [];
  }
}
