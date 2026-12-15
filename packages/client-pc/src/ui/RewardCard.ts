/**
 * @file RewardCard.ts
 * @description 385 — 의뢰를 끝낸 순간 대화창 위로 오르는 보상 카드 한 장.
 *   사용자 결정 「대사가 끝나는 순간 보상 카드 한 장」 — 전에는 「달성」 · 「완료 — XP」 · 돈 · 물건 토스트가 따로따로 떠올랐다.
 *   카드는 받은 것을 그림(물건 그림 · 16px 픽셀 아이콘)과 숫자로 한 번에 보인다. 4.5초 뒤 저절로 · 누르면 바로 접힌다.
 */
import Phaser from 'phaser';
import { GAME_WIDTH, GAME_HEIGHT } from '../PhaserConfig.js';
import type { RewardEntry } from '../store/StoryStore.js';
import { InventoryStore } from '../store/InventoryStore.js';
import { paintHudPanel, paintTitleMark } from './HudPanelStyle.js';
import { UI_TEXT } from './UiTheme.js';
import { addPixelIcon } from './PixelIcon.js';
import { createItemIcon } from './ItemIcon.js';
import { clampTextWidth } from './TextFit.js';

const W = 340, ROW = 26, PAD = 14, HEAD = 30;
const ICON: Record<RewardEntry['kind'], string> = {
  xp: 'rw_xp', coin: 'rw_coin', item: 'rw_shop', license: 'rw_license', skill: 'rw_skill', shop: 'rw_shop', region: 'rw_rep', recipe: 'rw_skill', other: 'rw_rep',
};

/** 카드 한 장을 띄운다. `aboveY` = 이 y 위에 선다(대화창 윗변) — 없으면 화면 가운데 위 */
export function showRewardCard(scene: Phaser.Scene, titleKo: string, entries: RewardEntry[], aboveY?: number): Phaser.GameObjects.Container {
  const rows = entries.slice(0, 7);
  const H = HEAD + PAD + rows.length * ROW + PAD - 6;
  const x = Math.round((GAME_WIDTH - W) / 2);
  const y = Math.round(Math.max(12, (aboveY ?? GAME_HEIGHT * 0.45) - H - 10));
  const c = scene.add.container(x, y).setDepth(965).setScrollFactor(0).setAlpha(0);
  const g = scene.add.graphics();
  paintHudPanel(g, 0, 0, W, H, { alpha: 0.96 });
  c.add(g);
  const head = scene.add.text(PAD, HEAD / 2, '의뢰를 마쳤다', { fontSize: '14px', color: UI_TEXT.accent }).setOrigin(0, 0.5);
  const mark = scene.add.graphics();
  paintTitleMark(mark, PAD, HEAD / 2, head.width, 14);
  c.add(mark);
  const sub = scene.add.text(W - PAD, HEAD / 2, titleKo, { fontSize: '11px', color: UI_TEXT.muted }).setOrigin(1, 0.5);
  clampTextWidth(sub, W - PAD - head.width - 40);
  c.add([head, sub]);
  rows.forEach((e, i) => {
    const ry = HEAD + PAD + i * ROW + ROW / 2 - 6;
    const item = e.itemId ? InventoryStore.find(e.itemId) : undefined;
    const icon = item ? createItemIcon(scene, 0, 0, item, 22) : addPixelIcon(scene, ICON[e.kind], 0, 0, 16);
    if (icon) { icon.setPosition(PAD + 11, ry); c.add(icon); }
    const t = scene.add.text(PAD + 30, ry, e.text, { fontSize: '14px', color: e.kind === 'xp' || e.kind === 'coin' ? UI_TEXT.accent : UI_TEXT.body }).setOrigin(0, 0.5);
    clampTextWidth(t, W - PAD * 2 - 32);
    c.add(t);
  });
  c.setSize(W, H).setInteractive(new Phaser.Geom.Rectangle(0, 0, W, H), Phaser.Geom.Rectangle.Contains);
  const fold = (): void => {
    if (!c.active) return;
    scene.tweens.add({ targets: c, alpha: 0, y: y - 8, duration: 260, onComplete: () => c.destroy() });
  };
  c.on('pointerdown', fold);
  scene.tweens.add({ targets: c, alpha: 1, y: { from: y + 10, to: y }, duration: 240, ease: 'Back.easeOut' });
  scene.time.delayedCall(4500, fold);
  return c;
}
