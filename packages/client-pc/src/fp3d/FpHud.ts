/**
 * @file FpHud.ts
 * @description 373차 D — 1인칭 화면 위 것들을 다시 짰다(사용자 지시 「'?', '그만하기', '어창/밑밥' 디자인 바꾸라니까」 ·
 * 「'감아' … 너무 명령조 · AI 같지 않으면서 · 너무 많은 글이 아니면서 · 필요하면 화살표/하이라이트」 · 「글을 상시로 띄우면 안 되지 — 상황에 맞게」).
 *
 * - 허리 벨트(`FpBelt` — 시안 B4): 화면 아래 가운데 칸 넷(뜰채 N · 갸프 K · 가방 I · 어창 수 — 374(2)에 뒤 가죽 띠는 걷었다).
 *   평소엔 조금 흐리고, 쓸 때가 오면(고기가 다 왔다 · 안내가 그 키를 말한다) 그 칸이 황동으로 빛난다.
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
  key: 'N' | 'K' | 'I' | 'C' | 'V';
  item: InvItem | null;
  /** 칸 아래 작은 수(어창 3/12) */
  count?: string;
  /** 지금 쓸 때 — 황동으로 빛난다 */
  hot?: boolean;
  onClick?: () => void;
}

const SLOT = 46, GAP = 12;
/** 374(2) 칸 색 — 창 칸(UI.raised · inset)보다 한 단 밝게(바다 · 하늘 위에서 칸이 묻히지 않게) */
const SLOT_RIM = 0x6a7486, SLOT_FILL = 0x3d4554, SLOT_EMPTY = 0x2c323d;

export class FpBelt {
  readonly root: Phaser.GameObjects.Container;
  private slots: { key: string; frame: Phaser.GameObjects.Graphics; icon?: Phaser.GameObjects.GameObject; itemId?: string; count: Phaser.GameObjects.Text; x: number }[] = [];
  private alpha = 0.85;

  constructor(private readonly scene: Phaser.Scene, keys: BeltSlotState['key'][]) {
    const n = keys.length, W = n * SLOT + (n - 1) * GAP;
    const cx = GAME_WIDTH / 2, y = GAME_HEIGHT - 40;
    this.root = scene.add.container(0, 0).setDepth(92);
    // 374(2) 사용자 지시 「슬롯들 뒤에 있는 나무 판떼기만 제거 · 슬롯들 조금 더 밝은 톤으로」 — 띠 없이 칸만 선다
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
      g.fillStyle(st.hot ? UI.brass : SLOT_RIM, st.hot ? 0.6 + 0.4 * pulse : 1).fillRect(x + 1, yy + 1, SLOT - 2, SLOT - 2);
      g.fillStyle(st.item ? SLOT_FILL : SLOT_EMPTY, 1).fillRect(x + 3, yy + 3, SLOT - 6, SLOT - 6);
      (s.icon as unknown as { setAlpha?(a: number): void } | undefined)?.setAlpha?.(st.item ? 1 : 0.3);
    }
    // 평소엔 흐리게 · 쓸 때가 오면 또렷하게
    const want = focus || states.some((s) => s.hot) ? 1 : 0.85;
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

/** 대 끝 화살표와 말 사이(화면 px) — 화살표 반폭 + 여유 */
const TIP_GAP = 44;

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
    // 381 A 대 끝에는 엔진이 화살표를 그린다 — 말은 그 옆에 둔다(아래에 두면 위 · 아래 화살표가 글자를 덮었다)
    if (this.at === 'tip') { x -= TIP_GAP + this.c.width / 2; if (x - this.c.width / 2 < 16) x = a.x + TIP_GAP + this.c.width / 2; }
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

// ── 374 시안 E2 — 릴 옆 반고리(싸움 정보) ──────────────────────────────────────────

/** 장력 색 — 초록(여유) → 황동(조심) → 빨강(줄 세기에 닿아 간다) */
export function fightRingColor(frac: number): number {
  return frac >= 0.85 ? 0xc8553d : frac >= 0.6 ? 0xe5a93b : 0x52b788;
}

/**
 * 릴 옆 반고리 — 줄 장력(줄 세기의 몇 할인가)을 색 띠로, 드랙이 미끄러지기 시작하는 자리를 흰 눈금으로,
 * 권하는 드랙(줄 세기의 1/4 ~ 1/3)을 바깥 황동 줄로 보이고, 아래에 드랙 칸(「5/12」)을 적는다.
 * 「낚시 싸움 도움」을 켠 동안 · 싸우는 동안만(사용자 결정 — 시안 E2 · 물음 q18 「도움을 켠 동안만」).
 */
export class FpFightRing {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly label: Phaser.GameObjects.Text;
  private alpha = 0;

  constructor(private readonly scene: Phaser.Scene, depth = 71) {
    this.g = scene.add.graphics().setDepth(depth);
    this.label = scene.add.text(0, 0, '', worldLabelStyle(12)).setOrigin(0.5, 0).setDepth(depth);
    this.g.setScrollFactor(0); this.label.setScrollFactor(0);
  }

  /**
   * @param on 보일 때인가(싸우는 중 · 도움 켬 · 릴이 화면 안)
   * @param reel 릴 화면 자리(게임 좌표)
   * @param tension 줄 장력 ÷ 줄 세기(0 ~ 1)
   * @param drag 드랙 ÷ 줄 세기(장력이 여기 닿으면 스풀이 미끄러진다)
   * @param advised 권하는 드랙 범위(줄 세기 비율)
   */
  update(on: boolean, reel: { x: number; y: number } | null, tension: number, drag: number, advised: [number, number], notch: number, notches: number, dt: number): void {
    this.alpha = Phaser.Math.Clamp(this.alpha + (on && reel ? dt * 8 : -dt * 8), 0, 1);
    const g = this.g;
    g.clear();
    if (this.alpha <= 0 || !reel) { this.label.setVisible(false); return; }
    // 릴 왼쪽 위 — 릴 둘레 안내 고리(373 D) · 손과 겹치지 않게 한 뼘 떨어져
    const cx = Math.round(reel.x - 124), cy = Math.round(reel.y - 14), R = 30, a0 = Math.PI, span = Math.PI;
    const at = (f: number): number => a0 + span * Phaser.Math.Clamp(f, 0, 1);
    const A = this.alpha;
    g.lineStyle(11, 0x0c0e12, 0.62 * A).beginPath().arc(cx, cy, R, a0, a0 + span).strokePath();
    // 권하는 드랙 — 바깥 가는 황동 줄
    g.lineStyle(2, 0xe5a93b, 0.9 * A).beginPath().arc(cx, cy, R + 6, at(advised[0]), at(advised[1])).strokePath();
    // 장력 띠 — 아슬아슬하면 깜빡
    const t = Phaser.Math.Clamp(tension, 0, 1);
    const blink = t >= 0.92 && Math.floor(this.scene.time.now / 160) % 2 === 0;
    if (t > 0.005 && !blink) g.lineStyle(7, fightRingColor(t), A).beginPath().arc(cx, cy, R, a0, at(t)).strokePath();
    // 드랙 눈금 — 장력이 여기 닿으면 줄이 나간다
    const ad = at(drag), c = Math.cos(ad), s = Math.sin(ad);
    g.lineStyle(3, 0x0c0e12, A).lineBetween(cx + c * (R - 7), cy + s * (R - 7), cx + c * (R + 7), cy + s * (R + 7));
    g.lineStyle(1.5, 0xffffff, A).lineBetween(cx + c * (R - 6), cy + s * (R - 6), cx + c * (R + 6), cy + s * (R + 6));
    this.label.setText(`${notch}/${notches}`).setPosition(cx, cy - 14).setAlpha(A).setVisible(true);
  }

  destroy(): void { this.g.destroy(); this.label.destroy(); }
}

// ── 374 시안 G1 — 놓친 순간(짧게 + 일지에) ─────────────────────────────────────────

/** 잃은 채비 한 칸 */
export interface FpLostItem { item: InvItem; qty: number }

/**
 * 374(2) 라인 카운터 숫자 창(물음 q19 — 사용자 결정 「라인 카운터 릴일 때만」).
 * 장착한 릴이 숫자 창을 달았으면(`ReelItemSpec.lineCounter`) 릴 아래에 풀린 줄(m)을 띄운다 — 싸움 중엔 고기까지, 흘리는 동안엔 채비까지.
 * 액정(`digital`) = 연두빛 바탕에 검은 숫자 0.1m · 숫자 바퀴(`mechanical`) = 검은 칸 셋에 흰 숫자 1m.
 */
export class FpLineCounter {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly label: Phaser.GameObjects.Text;
  private alpha = 0;

  constructor(scene: Phaser.Scene) {
    this.g = scene.add.graphics().setDepth(71).setScrollFactor(0);
    this.label = scene.add.text(0, 0, '', { fontFamily: '"Courier New", monospace', fontSize: '15px', color: '#1d2a1a', fontStyle: 'bold' })
      .setOrigin(0.5).setDepth(72).setScrollFactor(0);
    this.g.setAlpha(0); this.label.setAlpha(0);
  }

  /** kind = 그 릴의 숫자 창(없으면 숨김) · reel = 릴 화면 자리 · lineM = 풀린 줄 */
  update(kind: 'digital' | 'mechanical' | undefined, reel: { x: number; y: number } | null, lineM: number, dt: number): void {
    const on = !!kind && !!reel;
    this.alpha += ((on ? 1 : 0) - this.alpha) * Math.min(1, dt * 8);
    this.g.setAlpha(this.alpha); this.label.setAlpha(this.alpha);
    if (!on || !reel) return;
    const W = 74, H = 24, cx = reel.x - 124, cy = reel.y + 40;   // 반고리(릴 왼쪽 · 반지름 30) 바로 아래
    const x = cx - W / 2, y = cy - H / 2, g = this.g;
    g.clear();
    g.fillStyle(0x0c0e12, 0.9).fillRect(x - 2, y - 2, W + 4, H + 4);
    const m = Math.max(0, lineM);
    if (kind === 'digital') {
      g.fillStyle(0x9fae8c, 1).fillRect(x, y, W, H);
      g.fillStyle(0xb8c6a2, 1).fillRect(x, y, W, 2);
      this.label.setColor('#1d2a1a').setText(`${m.toFixed(1)}m`);
    } else {
      // 숫자 바퀴 셋 — 칸마다 위아래 그늘(둥근 바퀴)
      const cw = 18, gap = 3, x0 = cx - (cw * 3 + gap * 2) / 2 - 8;
      g.fillStyle(0x2a2620, 1).fillRect(x, y, W, H);
      for (let i = 0; i < 3; i++) {
        const xx = x0 + i * (cw + gap);
        g.fillStyle(0x111111, 1).fillRect(xx, y + 2, cw, H - 4);
        g.fillStyle(0x000000, 0.5).fillRect(xx, y + 2, cw, 3).fillRect(xx, y + H - 5, cw, 3);
      }
      const d = String(Math.min(999, Math.round(m))).padStart(3, '0').split('').join(' ');
      this.label.setColor('#f0ece1').setText(`${d} m`);
    }
    this.label.setPosition(cx, cy);
  }

  setVisible(v: boolean): void { this.g.setVisible(v); this.label.setVisible(v); }
  destroy(): void { this.g.destroy(); this.label.destroy(); }
}

/**
 * 놓친 순간 — 3D 장면 위에 한마디(「줄이 터졌다」)와 잃은 채비 그림 줄만 띄운다. 까닭은 일지(J)에 남기고,
 * 2초 뒤 저절로 필드로(다음 던지기). 화면이 짧게 흔들린다(사용자 결정 — 시안 G1 · 물음 q20 · q21 · q22).
 */
export function showFpMissed(scene: Phaser.Scene, title: string, lost: readonly FpLostItem[], depth = 120): Phaser.GameObjects.Container {
  const c = scene.add.container(0, 0).setDepth(depth);
  applyScreenFixed(c);
  const y0 = Math.round(GAME_HEIGHT * 0.3);
  const head = scene.add.text(GAME_WIDTH / 2, y0, title, worldLabelStyle(24)).setOrigin(0.5);
  c.add(head);
  const shown = lost.slice(0, 8), S = 40, GAP = 10, w = shown.length * S + (shown.length - 1) * GAP;
  shown.forEach((l, i) => {
    const x = GAME_WIDTH / 2 - w / 2 + i * (S + GAP) + S / 2, y = y0 + 52;
    const slot = scene.add.graphics();
    slot.fillStyle(0x0c0e12, 0.55).fillRect(x - S / 2, y - S / 2, S, S);
    slot.lineStyle(1, 0xc8553d, 0.9).strokeRect(x - S / 2 + 0.5, y - S / 2 + 0.5, S - 1, S - 1);
    c.add(slot);
    c.add(createItemIcon(scene, x, y, l.item, S - 8));
    if (l.qty > 1) c.add(scene.add.text(x + S / 2 - 2, y + S / 2 - 1, `${l.qty}`, worldLabelStyle(11)).setOrigin(1, 1));
  });
  c.setAlpha(0);
  scene.tweens.add({ targets: c, alpha: 1, duration: 160 });
  return c;
}
