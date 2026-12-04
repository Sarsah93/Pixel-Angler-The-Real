/**
 * @file BreakwaterSignPanel.ts
 * @description PIXEL_GRID 5(5)(2026-12-04) — 방파제 입구 위험 표지판 읽기 창.
 *
 * 사용자 답 — 「출입 금지가 아니라, 수영 금지 · 방파제 위험 아이콘 표시와 설명글 등으로 보여 주고, 상호작용하면 내용 팝업」.
 * 표지판 그림(3D로 구운 `pr_bwsign_0`)을 크게 보이고, 그 아래 안내 글을 줄마다 둔다. 처음 읽을 때는 가이드가 그림과 글을 짚는다.
 */

import Phaser from 'phaser';
import { GAME_WIDTH, GAME_HEIGHT } from '../PhaserConfig.js';
import { DraggablePanel } from './DraggablePanel.js';
import { maybeStartTour, type TourOptions } from './GuideTour.js';
import { enforceTextBounds } from './TextFit.js';

const W = 460;
const PAD = 18;

/** 안내 글 — 표지판에 적힌 그대로(세상 속 글이다) */
const LINES: { text: string; color: string }[] = [
  { text: '방파제 주변 바다는 수영 금지 구역입니다.', color: '#ffb0a4' },
  { text: '테트라포드 위를 걷지 마십시오. 블록 사이 틈은 깊고 좁아서 빠지면 혼자 나오기 어렵습니다.', color: '#F0ECE1' },
  { text: '젖은 블록은 아주 미끄럽습니다. 비가 오거나 파도가 높은 날에는 더 조심하십시오.', color: '#F0ECE1' },
  { text: '틈으로 떨어진 물건은 꺼낼 수 없습니다.', color: '#F0ECE1' },
];

const BODY_STYLE = { fontFamily: '"Noto Sans KR", sans-serif', fontSize: '13px', lineSpacing: 4, wordWrap: { width: W - PAD * 2, useAdvancedWrap: true } };

/** 창 높이 — 글을 미리 만들어 실측한다(고정 y 금지) */
function measureHeight(scene: Phaser.Scene, artH: number): number {
  let y = 32 + 12 + artH + 12;
  for (const ln of LINES) { const t = scene.add.text(0, 0, ln.text, BODY_STYLE); y += t.height + 10; t.destroy(); }
  return Math.ceil(y + 18 + 16);
}

export class BreakwaterSignPanel extends DraggablePanel {
  private artRect?: Phaser.Geom.Rectangle;
  private rowRects!: Phaser.Geom.Rectangle[];
  private alive!: boolean;

  constructor(scene: Phaser.Scene, onClose: () => void) {
    const has = scene.textures.exists('pr_bwsign_0');
    const src = has ? scene.textures.get('pr_bwsign_0').getSourceImage() as HTMLImageElement : null;
    const K = 3, artH = src ? Math.round(src.height * 0.62) * K : 0;
    const H = measureHeight(scene, artH);
    super(scene, {
      x: (GAME_WIDTH - W) / 2, y: Math.max(16, Math.min((GAME_HEIGHT - H) / 2, GAME_HEIGHT - H - 16)), width: W, height: H, title: '방파제 안전 안내',
      onClose: () => { this.alive = false; onClose(); }, dim: true, depth: 880,
    });
    this.rowRects = [];
    this.alive = true;
    let y = this.contentTop + 12;
    if (src) {
      // 판만 보이게 — 기둥 아랫부분은 잘라 낸다(그림 위 62%)
      const img = scene.add.image(W / 2, y, 'pr_bwsign_0').setOrigin(0.5, 0).setScale(K).setCrop(0, 0, src.width, Math.round(src.height * 0.62));
      this.add(img);
      this.artRect = new Phaser.Geom.Rectangle(W / 2 - (src.width * K) / 2, y, src.width * K, artH);
      y += artH + 12;
    }
    for (const ln of LINES) {
      const t = scene.add.text(PAD, y, ln.text, { ...BODY_STYLE, color: ln.color });
      this.add(t);
      this.rowRects.push(new Phaser.Geom.Rectangle(PAD - 4, y - 2, W - PAD * 2 + 8, t.height + 4));
      y += t.height + 10;
    }
    const sig = scene.add.text(W - PAD, y + 2, '항만 관리소', { fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px', color: '#9CA3B2' }).setOrigin(1, 0);
    this.add(sig);
    enforceTextBounds(this, W - 8, 'BreakwaterSignPanel');
    this.applyFix();
    maybeStartTour(scene, () => this.buildTour());
  }

  private buildTour(): TourOptions {
    return {
      id: 'bwsign',
      anchor: () => this.panelBounds(),
      alive: () => this.alive,
      steps: [
        { text: '수영 금지', target: () => (this.artRect ? this.localRect(this.artRect.x, this.artRect.y, this.artRect.width / 2, this.artRect.height) : null) },
        { text: '테트라포드 틈 조심', target: () => (this.rowRects[1] ? this.localRect(this.rowRects[1].x, this.rowRects[1].y, this.rowRects[1].width, this.rowRects[1].height) : null) },
      ],
    };
  }
}
