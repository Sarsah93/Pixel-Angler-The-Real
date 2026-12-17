/**
 * @file AffinityHeart.ts
 * @description 399(2) — 우호도가 오를 때 그 사람 이름표 오른쪽에 작은 하트 도트가 톡 떠올랐다 사라진다.
 *   사용자 결정 「오를 때만 하트」(시안 https://claude.ai/artifact/SmoGWDDSiKFwGabvFKdXMK 의 「가」).
 *   내릴 때 · 지금 사이는 보이지 않는다(숨은 값 — 258차 「위키로만」의 남은 몫).
 *   하트는 7 × 6칸 + 흰 테(필드 글자 흰 테 규칙 R14와 같은 결). 이름표를 따라 움직인다.
 *   399(3) — 집 · 가게 안 인물은 이름표가 없어 머리 위 오른쪽(의뢰 표시 옆)에 같은 하트가 뜬다(`InteriorSystem.heartAnchor`).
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

/** 하트가 설 자리 — 왼쪽 가운데 점 · 깊이 · 보임 · 화면 고정(방 안). null = 대상이 사라졌다 */
export interface HeartAnchor { x: number; y: number; depth: number; visible: boolean; fixed?: boolean }

/** 필드 이름표 오른쪽 2px */
export function labelHeartAnchor(label: Phaser.GameObjects.Text): () => HeartAnchor | null {
  return () => {
    if (!label.active) return null;
    const b = label.getBounds();
    return { x: b.right + 2, y: b.centerY, depth: label.depth + 0.0001, visible: label.visible };
  };
}

/** 대상 하나에 붙는 하트 하나 — 같은 사람에게 또 오르면 처음부터 다시 */
export class AffinityHearts {
  private live = new Map<object, { img: Phaser.GameObjects.Image; t0: number; at: () => HeartAnchor | null }>();

  constructor(private readonly scene: Phaser.Scene) {}

  /** 이 대상 옆에 하트를 띄운다(보이지 않으면 띄우지 않는다) */
  pop(key: object, at: () => HeartAnchor | null, now: number): void {
    const a = at();
    if (!a?.visible) return;
    const old = this.live.get(key);
    if (old) { old.t0 = now; old.at = at; return; }
    const img = this.scene.add.image(0, 0, ensureHeartTexture(this.scene)).setOrigin(0, 0.5);
    if (a.fixed) img.setScrollFactor(0);
    this.live.set(key, { img, t0: now, at });
    this.place(a, img, 0);
  }

  /** 매 프레임 — 대상을 따라가며 「톡 떠올랐다 사라짐」을 그린다 */
  tick(now: number): void {
    for (const [key, h] of this.live) {
      const k = (now - h.t0) / LIFE_MS;
      const a = h.at();
      if (k >= 1 || !a) { h.img.destroy(); this.live.delete(key); continue; }
      h.img.setVisible(a.visible);
      this.place(a, h.img, k);
    }
  }

  private place(a: HeartAnchor, img: Phaser.GameObjects.Image, k: number): void {
    // 시안 「가」 — 0 ~ 12% 커지며 나타나고(1.15배) · 20%에 제 크기 · 70%까지 4px 오르고 · 끝까지 8px 오르며 사라진다
    const scale = k < 0.12 ? 0.6 + (1.15 - 0.6) * (k / 0.12) : k < 0.2 ? 1.15 - 0.15 * ((k - 0.12) / 0.08) : 1;
    const rise = k < 0.2 ? 0 : k < 0.7 ? 4 * ((k - 0.2) / 0.5) : 4 + 4 * ((k - 0.7) / 0.3);
    const alpha = k < 0.12 ? k / 0.12 : k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
    img.setPosition(Math.round(a.x), Math.round(a.y - rise)).setScale(scale).setAlpha(alpha).setDepth(a.depth);
  }

  destroy(): void {
    for (const h of this.live.values()) h.img.destroy();
    this.live.clear();
  }
}
