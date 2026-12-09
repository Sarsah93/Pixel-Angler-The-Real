/**
 * @file FpHud.ts
 * @description 373차 D — 1인칭 화면 위 것들을 다시 짰다(사용자 지시 「'?', '그만하기', '어창/밑밥' 디자인 바꾸라니까」 ·
 * 「'감아' … 너무 명령조 · AI 같지 않으면서 · 너무 많은 글이 아니면서 · 필요하면 화살표/하이라이트」 · 「글을 상시로 띄우면 안 되지 — 상황에 맞게」).
 *
 * - 허리 벨트(`FpBelt` — 시안 B4): 화면 아래 가운데 가죽 띠 한 줄에 칸 넷(뜰채 N · 갸프 K · 가방 I · 어창 수).
 *   평소엔 흐리고, 쓸 때가 오면(고기가 다 왔다 · 안내가 그 키를 말한다) 그 칸이 황동으로 빛난다.
 *   「? 그만하기」 단추 · 파란 어창 상자는 없앴다 — 그만두기는 ESC 일시정지 메뉴(필드 · 집 · 가게와 같은 길).
 * - 상황 한마디(`FpGuideLine` — 시안 D2): 엔진이 정한 주인공의 혼잣말 한 줄을 그 일이 일어난 자리 옆(대 끝 · 릴 · 발밑)에
 *   흰 테 글자로 잠깐 띄우고, 쓸 키는 종이 키캡 칩으로 앞에 붙인다. 화살표 · 릴 둘레 고리는 엔진 겹침 그림이 그린다.
 *   같은 말은 10초 안에 다시 띄우지 않는다 — 화면에 글이 늘 떠 있지 않게.
 */

import Phaser from 'phaser';
import { GAME_WIDTH, GAME_HEIGHT } from '../PhaserConfig.js';
import { worldLabelStyle } from '../ui/WorldLabel.js';
import { UI } from '../ui/UiTheme.js';
import { createItemIcon } from '../ui/ItemIcon.js';
import { applyScreenFixed } from '../ui/DraggablePanel.js';
import { t } from '../i18n/I18n.js';
import type { InvItem } from '../store/InventoryStore.js';

const FONT = '"Noto Sans KR", sans-serif';
const CHIP_PAPER = 0xe9dcc0, CHIP_EDGE = 0x5a4630;

/** 키 이름 → 칩 글(마우스는 낱말로) */
export function keyChipText(k: string): string {
  return k === 'LMB' ? '좌클릭' : k === 'RMB' ? '우클릭' : k === 'Wheel' ? '휠' : k;
}

/** 종이 키캡 칩 한 개 — 컨테이너(그림 + 글)를 돌려준다 */
export function makeKeyChip(scene: Phaser.Scene, k: string, size = 13): Phaser.GameObjects.Container {
  const txt = scene.add.text(0, 0, t(keyChipText(k)), { fontFamily: FONT, fontSize: `${size}px`, color: '#2A1F0E', fontStyle: 'bold' }).setOrigin(0.5);
  const w = Math.max(size + 9, Math.ceil(txt.width) + 10), h = size + 9;
  const g = scene.add.graphics();
  g.fillStyle(CHIP_EDGE, 1).fillRect(-w / 2, -h / 2, w, h + 3);
  g.fillStyle(CHIP_PAPER, 1).fillRect(-w / 2 + 1, -h / 2 + 1, w - 2, h - 2);
  const c = scene.add.container(0, 0, [g, txt]);
  c.setSize(w, h + 3);
  return c;
}

// ─────────────────────────────────────────────
// 허리 벨트
// ─────────────────────────────────────────────

export interface BeltSlotState {
  key: 'N' | 'K' | 'I' | 'C';
  item: InvItem | null;
  /** 칸 아래 작은 수(어창 3/12) */
  count?: string;
  /** 지금 쓸 때 — 황동으로 빛난다 */
  hot?: boolean;
  onClick?: () => void;
}

const SLOT = 46, GAP = 12;

export class FpBelt {
  readonly root: Phaser.GameObjects.Container;
  private slots: { key: string; frame: Phaser.GameObjects.Graphics; icon?: Phaser.GameObjects.GameObject; itemId?: string; count: Phaser.GameObjects.Text; x: number }[] = [];
  private alpha = 0.6;

  constructor(private readonly scene: Phaser.Scene, keys: BeltSlotState['key'][]) {
    const n = keys.length, W = n * SLOT + (n - 1) * GAP;
    const cx = GAME_WIDTH / 2, y = GAME_HEIGHT - 40;
    this.root = scene.add.container(0, 0).setDepth(92);
    // 가죽 띠(칸 뒤로 지나간다)
    const strap = scene.add.graphics();
    strap.fillStyle(0x2c1d10, 1).fillRect(cx - W / 2 - 40, y - 9, W + 80, 18);
    strap.fillStyle(0x5c3f26, 1).fillRect(cx - W / 2 - 39, y - 8, W + 78, 16);
    strap.fillStyle(0x8a623c, 1).fillRect(cx - W / 2 - 39, y - 8, W + 78, 2);
    strap.fillStyle(0x3b2816, 1);
    for (let x = cx - W / 2 - 34; x < cx + W / 2 + 36; x += 8) strap.fillRect(x, y + 5, 3, 1);   // 바느질
    this.root.add(strap);
    keys.forEach((k, i) => {
      const x = cx - W / 2 + i * (SLOT + GAP) + SLOT / 2;
      const frame = scene.add.graphics();
      const chip = makeKeyChip(scene, k === 'C' ? '' : k, 11);
      chip.setPosition(x - SLOT / 2 + 4, y - SLOT / 2 - 2);
      if (k === 'C') chip.setVisible(false);
      const count = scene.add.text(x + SLOT / 2 - 3, y + SLOT / 2 - 3, '', { fontFamily: FONT, fontSize: '11px', color: '#F0ECE1', fontStyle: 'bold', stroke: '#0c0e12', strokeThickness: 3 }).setOrigin(1, 1);
      const hit = scene.add.rectangle(x, y, SLOT, SLOT, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
      hit.on('pointerdown', (p: Phaser.Input.Pointer) => { p.event?.stopPropagation?.(); this.clickers.get(k)?.(); });
      this.root.add([frame, chip, count, hit]);
      this.slots.push({ key: k, frame, count, x });
    });
    applyScreenFixed(this.root);
    this.root.setAlpha(this.alpha);
  }

  private clickers = new Map<string, () => void>();

  /** 칸마다 지금 상태 — 아이템이 바뀌었을 때만 그림을 다시 만든다 */
  set(states: BeltSlotState[], dt: number, focus: boolean): void {
    const y = GAME_HEIGHT - 40, now = this.scene.time.now;
    for (const st of states) {
      const s = this.slots.find((q) => q.key === st.key);
      if (!s) continue;
      if (st.onClick) this.clickers.set(st.key, st.onClick);
      const id = st.item?.id;
      if (id !== s.itemId) {
        (s.icon as Phaser.GameObjects.GameObject & { destroy(): void } | undefined)?.destroy();
        s.icon = st.item ? createItemIcon(this.scene, s.x, y, st.item, SLOT - 12) : undefined;
        if (s.icon) this.root.addAt(s.icon, this.root.getIndex(s.frame) + 1);
        s.itemId = id;
      }
      s.count.setText(st.count ?? '');
      const g = s.frame; g.clear();
      const x = s.x - SLOT / 2, yy = y - SLOT / 2;
      const pulse = st.hot ? 0.5 + 0.5 * Math.sin(now / 180) : 0;
      g.fillStyle(UI.edge, 1).fillRect(x, yy, SLOT, SLOT);
      g.fillStyle(st.hot ? UI.brass : UI.bevelHi, st.hot ? 0.6 + 0.4 * pulse : 1).fillRect(x + 1, yy + 1, SLOT - 2, SLOT - 2);
      g.fillStyle(st.item ? UI.raised : UI.inset, 1).fillRect(x + 3, yy + 3, SLOT - 6, SLOT - 6);
      (s.icon as unknown as { setAlpha?(a: number): void } | undefined)?.setAlpha?.(st.item ? 1 : 0.3);
    }
    // 평소엔 흐리게 · 쓸 때가 오면 또렷하게
    const want = focus || states.some((s) => s.hot) ? 1 : 0.6;
    this.alpha += (want - this.alpha) * Math.min(1, dt * 6);
    this.root.setAlpha(this.alpha);
  }

  /** 벨트 위쪽 경계(안내 한마디가 겹치지 않게) */
  get topY(): number { return GAME_HEIGHT - 40 - SLOT / 2 - 14; }

  setVisible(v: boolean): void { this.root.setVisible(v); }
  destroy(): void { this.root.destroy(); }
}

// ─────────────────────────────────────────────
// 상황 한마디
// ─────────────────────────────────────────────

export interface GuideWord { w: string; at?: 'tip' | 'reel' | 'low'; keys?: string[] }

export class FpGuideLine {
  private c?: Phaser.GameObjects.Container;
  private cur = '';
  /** 지금 말이 사라진 뒤에도 남는 시간(초) */
  private holdT = 0;
  private shownAt = new Map<string, number>();
  private at: GuideWord['at'] = 'tip';

  constructor(private readonly scene: Phaser.Scene) {}

  /** 매 프레임 — 엔진의 지금 말(없으면 null) · 자리(게임 좌표) */
  update(word: GuideWord | null, anchors: { tip: { x: number; y: number } | null; reel: { x: number; y: number } | null; low: { x: number; y: number } }, dt: number): void {
    const now = this.scene.time.now;
    if (word && word.w !== this.cur) {
      const last = this.shownAt.get(word.w) ?? -1e9;
      if (now - last > 10_000 || !this.c) this.show(word);
    }
    if (!word && this.c) {
      this.holdT -= dt;
      if (this.holdT <= 0) this.hide();
    } else if (word && word.w === this.cur) this.holdT = 1.6;
    if (!this.c) return;
    const a = this.at === 'reel' ? anchors.reel : this.at === 'low' ? anchors.low : anchors.tip;
    if (!a) return;
    let x = a.x, y = a.y;
    if (this.at === 'tip') y += 56;
    else if (this.at === 'reel') { x -= 40 + this.c.width / 2; y -= 70; }
    x = Phaser.Math.Clamp(x, this.c.width / 2 + 16, GAME_WIDTH - this.c.width / 2 - 16);
    y = Phaser.Math.Clamp(y, 40, GAME_HEIGHT - 120);
    this.c.setPosition(Math.round(x), Math.round(y));
  }

  private show(word: GuideWord): void {
    this.hide(true);
    const s = this.scene;
    this.cur = word.w; this.at = word.at ?? 'tip'; this.holdT = 1.6;
    this.shownAt.set(word.w, s.time.now);
    const parts: Phaser.GameObjects.GameObject[] = [];
    let x = 0;
    for (const k of word.keys ?? []) {
      const chip = makeKeyChip(s, k, 13);
      chip.setPosition(x + chip.width / 2, 0);
      x += chip.width + 6;
      parts.push(chip);
    }
    const txt = s.add.text(x, 0, t(word.w), worldLabelStyle(17)).setOrigin(0, 0.5);
    parts.push(txt);
    const w = x + txt.width;
    parts.forEach((p) => (p as unknown as { x: number }).x -= w / 2);
    const c = s.add.container(0, 0, parts).setDepth(72);
    c.setSize(w, 26);
    applyScreenFixed(c);
    c.setAlpha(0);
    s.tweens.add({ targets: c, alpha: 1, duration: 160 });
    this.c = c;
  }

  private hide(now = false): void {
    const c = this.c;
    if (!c) return;
    this.c = undefined; this.cur = '';
    if (now) { c.destroy(); return; }
    this.scene.tweens.add({ targets: c, alpha: 0, duration: 220, onComplete: () => c.destroy() });
  }

  clear(): void { this.hide(true); }
}
