/**
 * @file AffinityHeart.ts
 * @description 399(2) — 우호도가 오를 때 그 사람 이름표 오른쪽에 작은 하트 도트가 톡 떠올랐다 사라진다.
 *   사용자 결정 「오를 때만 하트」(시안 https://claude.ai/artifact/SmoGWDDSiKFwGabvFKdXMK 의 「가」).
 *   내릴 때 · 지금 사이는 보이지 않는다(숨은 값 — 258차 「위키로만」의 남은 몫).
 *   하트는 7 × 6칸 + 흰 테(필드 글자 흰 테 규칙 R14와 같은 결). 이름표를 따라 움직인다.
 */
import Phaser from 'phaser';

const TEX = 'aff_heart_up';
/** 7 × 6 하트 — X = 빨강 · h = 밝은 빨강(빛) */
const SHAPE = ['.hX.XX.', 'hhXXXXX', 'hXXXXXX', '.XXXXX.', '..XXX..', '...X...'];
const RED = 0xd6403a, HI = 0xf07c6c, EDGE = 0xffffff;
/** 떠올랐다 사라지는 데 걸리는 시간(ms) — 시안과 같다 */
const LIFE_MS = 1800;

/** 하트 텍스처(9 × 8 — 흰 테 포함)를 한 번 굽는다 */
function ensureHeartTexture(scene: Phaser.Scene): string {
  if (scene.textures.exists(TEX)) return TEX;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  const on = (x: number, y: number): boolean => (SHAPE[y]?.[x] ?? '.') !== '.';
  for (let y = -1; y <= 6; y++) for (let x = -1; x <= 7; x++) {
    if (on(x, y)) continue;
    let near = false;
    for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) if (on(x + dx, y + dy)) { near = true; break; }
    if (near) { g.fillStyle(EDGE, 1); g.fillRect(x + 1, y + 1, 1, 1); }
  }
  for (let y = 0; y < 6; y++) for (let x = 0; x < 7; x++) {
    const ch = SHAPE[y][x];
    if (ch === '.') continue;
    g.fillStyle(ch === 'h' ? HI : RED, 1);
    g.fillRect(x + 1, y + 1, 1, 1);
  }
  g.generateTexture(TEX, 9, 8);
  g.destroy();
  return TEX;
}

/** 이름표 하나에 붙는 하트 하나 — 같은 사람에게 또 오르면 처음부터 다시 */
export class AffinityHearts {
  private live = new Map<Phaser.GameObjects.Text, { img: Phaser.GameObjects.Image; t0: number }>();

  constructor(private readonly scene: Phaser.Scene) {}

  /** 이 이름표 옆에 하트를 띄운다(이름표가 보이지 않으면 띄우지 않는다) */
  pop(label: Phaser.GameObjects.Text | undefined, now: number): void {
    if (!label?.active || !label.visible) return;
    const old = this.live.get(label);
    if (old) { old.t0 = now; return; }
    const img = this.scene.add.image(0, 0, ensureHeartTexture(this.scene)).setOrigin(0, 0.5);
    this.live.set(label, { img, t0: now });
    this.place(label, img, 0);
  }

  /** 매 프레임 — 이름표를 따라가며 「톡 떠올랐다 사라짐」을 그린다 */
  tick(now: number): void {
    for (const [label, h] of this.live) {
      const k = (now - h.t0) / LIFE_MS;
      if (k >= 1 || !label.active) { h.img.destroy(); this.live.delete(label); continue; }
      h.img.setVisible(label.visible);
      this.place(label, h.img, k);
    }
  }

  private place(label: Phaser.GameObjects.Text, img: Phaser.GameObjects.Image, k: number): void {
    // 시안 「가」 — 0 ~ 12% 커지며 나타나고(1.15배) · 20%에 제 크기 · 70%까지 4px 오르고 · 끝까지 8px 오르며 사라진다
    const scale = k < 0.12 ? 0.6 + (1.15 - 0.6) * (k / 0.12) : k < 0.2 ? 1.15 - 0.15 * ((k - 0.12) / 0.08) : 1;
    const rise = k < 0.2 ? 0 : k < 0.7 ? 4 * ((k - 0.2) / 0.5) : 4 + 4 * ((k - 0.7) / 0.3);
    const alpha = k < 0.12 ? k / 0.12 : k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
    const b = label.getBounds();
    img.setPosition(Math.round(b.right + 2), Math.round(b.centerY - rise))
      .setScale(scale).setAlpha(alpha).setDepth(label.depth + 0.0001);
  }

  destroy(): void {
    for (const h of this.live.values()) h.img.destroy();
    this.live.clear();
  }
}
