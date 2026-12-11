/**
 * @file Dialogs.ts
 * @description 공통 다이얼로그 — 확인(예/아니오), 수량 지정
 *
 * ConfirmDialog: "…하시겠습니까?" 예/아니오 선택.
 * QuantityDialog: 수량 프리셋 1개, -/+ 버튼, 숫자 직접 입력(키보드), 합계 재화 표시.
 * 둘 다 드래그 이동/X 닫기/ESC(씬 스택) 지원.
 */

import { cv, cvCss } from './ColorAssist.js';
import Phaser from 'phaser';
import { GAME_WIDTH, GAME_HEIGHT } from '../PhaserConfig.js';
import { DraggablePanel } from './DraggablePanel.js';
import { TextInput } from './TextInput.js';

/** 본문 글 → 창 위 여백(헤더 32 + 8 + 14) */
const MSG_TOP = 54;
/** 본문 아래 ~ 단추 위 · 단추 아래 ~ 창 바닥 */
const MSG_GAP = 22, BTN_H = 36, MSG_BOTTOM = 16;
/** 창 폭 상한 — 이보다 긴 줄은 창 안에서 접는다 */
const MSG_MAX_W = 560;

/**
 * 381 B 뒤 — 확인 · 알림 창 본문을 먼저 만들어 실제 크기로 창을 잰다.
 * 폭은 가장 긴 줄에 맞춰 `minW` ~ `MSG_MAX_W`, 그보다 긴 줄은 창 안에서 접고, 높이는 접힌 줄까지 센 글 높이다.
 * (옛 셈 — 줄바꿈 기호 개수 × 줄 높이 — 은 저절로 접힌 줄을 몰라 글이 단추에 닿았다)
 */
function layoutMessage(scene: Phaser.Scene, message: string, minW: number, lineSpacing: number): { msg: Phaser.GameObjects.Text; w: number; h: number; btnY: number } {
  const msg = scene.add.text(0, MSG_TOP, message, {
    fontFamily: '"Noto Sans KR", sans-serif', fontSize: '13px', color: '#F0ECE1', align: 'center', lineSpacing,
  }).setOrigin(0.5, 0);
  const w = Math.min(MSG_MAX_W, Math.max(minW, Math.ceil(msg.width) + 64));
  msg.setWordWrapWidth(w - 48, true);
  msg.setX(w / 2);
  const btnY = MSG_TOP + Math.ceil(msg.height) + MSG_GAP + BTN_H / 2;
  return { msg, w, h: btnY + BTN_H / 2 + MSG_BOTTOM, btnY };
}

// ═══════════════════════════════════════════════════
// 확인 다이얼로그 (예 / 아니오)
// ═══════════════════════════════════════════════════
export class ConfirmDialog extends DraggablePanel {
  constructor(
    scene: Phaser.Scene, message: string, onYes: () => void, onCancel: () => void,
    /** 198차 — 버튼 글자를 행동으로(예: 「놓아주기」/「취소」). 생략하면 예/아니오 */
    labels?: { yes?: string; no?: string; danger?: boolean },
  ) {
    // 381 B 뒤 — 글을 먼저 만들어 실제 높이로 창을 잰다(접힌 줄까지 — 줄바꿈 기호 개수로 세면 단추에 닿는다)
    const { msg, w, h, btnY } = layoutMessage(scene, message, 400, 6);
    super(scene, {
      x: (GAME_WIDTH - w) / 2, y: (GAME_HEIGHT - h) / 2,
      width: w, height: h, title: '확인', onClose: onCancel, dim: true, depth: 950,
    });
    this.add(msg);

    this.addButton(w / 2 - 90, btnY, labels?.no ?? '아니오', 0x252a34, 0x3a4250, '#F0ECE1', onCancel);
    // 251차 — 색 구분 보정(되돌릴 수 없는 행동의 붉은 단추 ↔ 초록 단추)
    if (labels?.danger) this.addButton(w / 2 + 90, btnY, labels.yes ?? '예', 0x4a231b, cv(0xc8553d), cvCss('#FFD9CF'), onYes);
    else this.addButton(w / 2 + 90, btnY, labels?.yes ?? '예', 0x1d3a2c, cv(0x52b788), cvCss('#BFEBD3'), onYes);

    this.applyFix();
  }

  private addButton(cx: number, cy: number, label: string, fill: number, stroke: number, color: string, onClick: () => void): void {
    // 335차 — 단추: 먹선 → 색 테 1px → 바탕(각진 픽셀 단추)
    const bg = this.scene.add.graphics();
    bg.fillStyle(0x0c0e12, 1); bg.fillRect(cx - 70, cy - 18, 140, 36);
    bg.fillStyle(stroke, 1); bg.fillRect(cx - 69, cy - 17, 138, 34);
    bg.fillStyle(fill, 1); bg.fillRect(cx - 68, cy - 16, 136, 32);
    bg.fillStyle(0xffffff, 0.08); bg.fillRect(cx - 68, cy - 16, 136, 2);
    const txt = this.scene.add.text(cx, cy, label, {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '12px', color, fontStyle: 'bold',
    }).setOrigin(0.5);
    const hit = this.scene.add.rectangle(cx, cy, 140, 36, 0xffffff, 0.001)
      .setInteractive({ useHandCursor: true });
    hit.on('pointerover', () => txt.setColor('#ffffff'));
    hit.on('pointerout', () => txt.setColor(color));
    hit.on('pointerdown', onClick);
    this.add([bg, txt, hit]);
  }
}

// ═══════════════════════════════════════════════════
// 알림 창 (단추 하나) — 342차: 저장 기록을 비웠다는 알림
// ═══════════════════════════════════════════════════
export class NoticeDialog extends DraggablePanel {
  constructor(scene: Phaser.Scene, title: string, message: string, onOk: () => void, okLabel = '확인') {
    const { msg, w, h, btnY: cy } = layoutMessage(scene, message, 460, 8);
    super(scene, {
      x: (GAME_WIDTH - w) / 2, y: (GAME_HEIGHT - h) / 2,
      width: w, height: h, title, onClose: onOk, dim: true, depth: 950,
    });
    this.add(msg);
    const cx = w / 2;
    const bg = scene.add.graphics();
    bg.fillStyle(0x0c0e12, 1); bg.fillRect(cx - 70, cy - 18, 140, 36);
    bg.fillStyle(cv(0x52b788), 1); bg.fillRect(cx - 69, cy - 17, 138, 34);
    bg.fillStyle(0x1d3a2c, 1); bg.fillRect(cx - 68, cy - 16, 136, 32);
    bg.fillStyle(0xffffff, 0.08); bg.fillRect(cx - 68, cy - 16, 136, 2);
    const color = cvCss('#BFEBD3');
    const txt = scene.add.text(cx, cy, okLabel, { fontFamily: '"Noto Sans KR", sans-serif', fontSize: '12px', color, fontStyle: 'bold' }).setOrigin(0.5);
    const hit = scene.add.rectangle(cx, cy, 140, 36, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
    hit.on('pointerover', () => txt.setColor('#ffffff'));
    hit.on('pointerout', () => txt.setColor(color));
    hit.on('pointerdown', onOk);
    this.add([bg, txt, hit]);
    this.applyFix();
  }
}

// ═══════════════════════════════════════════════════
// 이름 짓기 (364차 — 반려동물) — 한글은 IME 숨김 입력으로 받는다(R7)
// ═══════════════════════════════════════════════════
export class NameDialog extends DraggablePanel {
  private nameInput: TextInput;
  private valueText: Phaser.GameObjects.Text;
  private caretOn = true;
  private caretTimer: Phaser.Time.TimerEvent;
  private cur: string;

  constructor(scene: Phaser.Scene, title: string, initial: string, onDone: (name: string) => void, onCancel: () => void, maxLength = 8) {
    const w = 360, h = 170;
    super(scene, { x: (GAME_WIDTH - w) / 2, y: (GAME_HEIGHT - h) / 2, width: w, height: h, title, onClose: () => { this.nameInput.close(); onCancel(); }, dim: true, depth: 950 });
    this.cur = initial;
    const boxY = this.contentTop + 18;
    const box = scene.add.graphics();
    box.fillStyle(0x0c0e12, 1); box.fillRect(40, boxY, w - 80, 34);
    box.fillStyle(cv(0xd8b46a), 1); box.fillRect(41, boxY + 1, w - 82, 32);
    box.fillStyle(0x1b2028, 1); box.fillRect(42, boxY + 2, w - 84, 30);
    this.valueText = scene.add.text(w / 2, boxY + 17, initial, { fontFamily: '"Noto Sans KR", sans-serif', fontSize: '16px', color: '#F0ECE1', fontStyle: 'bold' }).setOrigin(0.5);
    this.add([box, this.valueText]);
    const done = (): void => {
      const v = this.cur.trim();
      if (!v) return;
      this.nameInput.close();
      onDone(v);
    };
    // 단추 — 「정하기」
    const cx = w / 2, cy = h - 32;
    const bg = scene.add.graphics();
    bg.fillStyle(0x0c0e12, 1); bg.fillRect(cx - 70, cy - 18, 140, 36);
    bg.fillStyle(cv(0x52b788), 1); bg.fillRect(cx - 69, cy - 17, 138, 34);
    bg.fillStyle(0x1d3a2c, 1); bg.fillRect(cx - 68, cy - 16, 136, 32);
    const color = cvCss('#BFEBD3');
    const txt = scene.add.text(cx, cy, '정하기', { fontFamily: '"Noto Sans KR", sans-serif', fontSize: '12px', color, fontStyle: 'bold' }).setOrigin(0.5);
    const hit = scene.add.rectangle(cx, cy, 140, 36, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
    hit.on('pointerdown', done);
    this.add([bg, txt, hit]);
    this.nameInput = new TextInput(scene, {
      value: initial, maxLength,
      onChange: (v) => { this.cur = v; this.render(); },
      onSubmit: done,
      onCancel: () => { this.nameInput.close(); onCancel(); },
    });
    this.caretTimer = scene.time.addEvent({ delay: 500, loop: true, callback: () => { this.caretOn = !this.caretOn; this.render(); } });
    this.once('destroy', () => { this.caretTimer.remove(); this.nameInput.close(); });
    this.applyFix();
  }

  private render(): void {
    if (!this.valueText.active) return;
    this.valueText.setText(this.cur + (this.caretOn ? '|' : ' '));
  }
}

// ═══════════════════════════════════════════════════
// 수량 지정 다이얼로그
// ═══════════════════════════════════════════════════
export interface QuantityDialogConfig {
  itemName: string;
  unitPrice: number;
  /** 지정 가능 최대 수량 */
  maxQty: number;
  /** '구매' | '판매' 등 액션 라벨 */
  actionLabel: string;
  /** 221차 — 처음 보이는 수량(없으면 1) */
  initialQty?: number;
  /** 221차 — 확인 단추 글자(없으면 「{actionLabel} 확인」) */
  confirmLabel?: string;
  /** 243차 — 이름 아래 줄(없으면 「개당 N 원 · 최대 M개」) — 값이 없는 수량 고르기(포장하기)용 */
  subText?: string;
  /** 243차 — 합계 줄(없으면 「합계: N 원」) */
  totalFor?: (qty: number) => string;
  onConfirm: (qty: number) => void;
  onCancel: () => void;
}

export class QuantityDialog extends DraggablePanel {
  private qty = 1;
  private cfg: QuantityDialogConfig;
  private qtyText!: Phaser.GameObjects.Text;
  private totalText!: Phaser.GameObjects.Text;
  private keyHandler: (ev: KeyboardEvent) => void;
  /** 직접 입력 버퍼 (숫자 키 입력 시 갱신) */
  private typedBuffer = '';

  constructor(scene: Phaser.Scene, cfg: QuantityDialogConfig) {
    const w = 400, h = 250;
    super(scene, {
      x: (GAME_WIDTH - w) / 2, y: (GAME_HEIGHT - h) / 2,
      width: w, height: h, title: '수량 지정', onClose: cfg.onCancel, dim: true, depth: 950,
    });
    this.cfg = cfg;
    this.qty = Phaser.Math.Clamp(Math.round(cfg.initialQty ?? 1), 1, Math.max(1, cfg.maxQty));

    const name = scene.add.text(w / 2, this.contentTop + 12, cfg.itemName, {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '14px', color: '#7FD6A8', fontStyle: 'bold',
    }).setOrigin(0.5);
    const sub = scene.add.text(w / 2, this.contentTop + 34, cfg.subText ?? `개당 ${cfg.unitPrice.toLocaleString()} 원 · 최대 ${cfg.maxQty}개`, {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: '#9CA3B2',
    }).setOrigin(0.5);
    this.add([name, sub]);

    // 수량 표시 + -/+ 버튼
    const qy = this.contentTop + 82;
    this.qtyText = scene.add.text(w / 2, qy, String(this.qty), {
      fontFamily: 'monospace', fontSize: '30px', color: '#F0ECE1', fontStyle: 'bold',
    }).setOrigin(0.5);
    this.add(this.qtyText);

    this.addStepButton(w / 2 - 90, qy, '-', -1);
    this.addStepButton(w / 2 + 90, qy, '+', 1);
    // 221차 — 한 번에 1개 · 전부(판매 목록에 묶음 통째로 담기 등)
    this.addJumpChip(36, qy, '1개', () => 1);
    this.addJumpChip(w - 36, qy, '최대', () => this.cfg.maxQty);

    this.totalText = scene.add.text(w / 2, qy + 42, '', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '13px', color: '#ffe28a', fontStyle: 'bold',
    }).setOrigin(0.5);
    this.add(this.totalText);
    this.refresh();

    // 하단 버튼
    const btnY = h - 34;
    this.addActionButton(w / 2 - 90, btnY, '취소', 0x2b3039, 0x5b6579, '#9CA3B2', cfg.onCancel);
    this.addActionButton(w / 2 + 90, btnY, cfg.confirmLabel ?? `${cfg.actionLabel} 확인`, 0x0d4a2e, 0x52b788, '#7FD6A8', () => cfg.onConfirm(this.qty));

    // 숫자 직접 입력
    this.keyHandler = (ev: KeyboardEvent) => {
      if (/^[0-9]$/.test(ev.key)) {
        this.typedBuffer = (this.typedBuffer + ev.key).slice(-4);
        const n = parseInt(this.typedBuffer, 10);
        this.qty = Phaser.Math.Clamp(Number.isNaN(n) || n < 1 ? 1 : n, 1, this.cfg.maxQty);
        this.refresh();
      } else if (ev.key === 'Backspace') {
        this.typedBuffer = this.typedBuffer.slice(0, -1);
        const n = parseInt(this.typedBuffer || '1', 10);
        this.qty = Phaser.Math.Clamp(Number.isNaN(n) ? 1 : n, 1, this.cfg.maxQty);
        this.refresh();
      }
    };
    scene.input.keyboard?.on('keydown', this.keyHandler);

    this.applyFix();
  }

  private addStepButton(cx: number, cy: number, label: string, delta: number): void {
    const bg = this.scene.add.graphics();
    bg.fillStyle(0x3e4553, 0.95);
    bg.fillRect(cx - 24, cy - 20, 48, 40);
    bg.lineStyle(1.5, 0xc9973f, 0.95);
    bg.strokeRect(cx - 24, cy - 20, 48, 40);
    const txt = this.scene.add.text(cx, cy, label, {
      fontFamily: 'monospace', fontSize: '22px', color: '#F6D58A', fontStyle: 'bold',
    }).setOrigin(0.5);
    const hit = this.scene.add.rectangle(cx, cy, 48, 40, 0xffffff, 0.001)
      .setInteractive({ useHandCursor: true });
    hit.on('pointerdown', () => {
      this.typedBuffer = '';
      this.qty = Phaser.Math.Clamp(this.qty + delta, 1, this.cfg.maxQty);
      this.refresh();
    });
    this.add([bg, txt, hit]);
  }

  private addJumpChip(cx: number, cy: number, label: string, to: () => number): void {
    const bg = this.scene.add.graphics();
    bg.fillStyle(0x191c22, 0.95); bg.fillRect(cx - 22, cy - 13, 44, 26);
    bg.lineStyle(1.2, 0x424958, 0.95); bg.strokeRect(cx - 22, cy - 13, 44, 26);
    const txt = this.scene.add.text(cx, cy, label, {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px', color: '#B1B7C2', fontStyle: 'bold',
    }).setOrigin(0.5);
    const hit = this.scene.add.rectangle(cx, cy, 44, 26, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
    hit.on('pointerover', () => txt.setColor('#ffffff'));
    hit.on('pointerout', () => txt.setColor('#B1B7C2'));
    hit.on('pointerdown', () => {
      this.typedBuffer = '';
      this.qty = Phaser.Math.Clamp(to(), 1, Math.max(1, this.cfg.maxQty));
      this.refresh();
    });
    this.add([bg, txt, hit]);
  }

  private addActionButton(cx: number, cy: number, label: string, fill: number, stroke: number, color: string, onClick: () => void): void {
    const bg = this.scene.add.graphics();
    bg.fillStyle(fill, 0.95);
    bg.fillRect(cx - 80, cy - 18, 160, 36);
    bg.lineStyle(1.5, stroke, 0.95);
    bg.strokeRect(cx - 80, cy - 18, 160, 36);
    const txt = this.scene.add.text(cx, cy, label, {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '13px', color, fontStyle: 'bold',
    }).setOrigin(0.5);
    const hit = this.scene.add.rectangle(cx, cy, 160, 36, 0xffffff, 0.001)
      .setInteractive({ useHandCursor: true });
    hit.on('pointerover', () => txt.setColor('#ffffff'));
    hit.on('pointerout', () => txt.setColor(color));
    hit.on('pointerdown', onClick);
    this.add([bg, txt, hit]);
  }

  private refresh(): void {
    this.qtyText.setText(String(this.qty));
    this.totalText.setText(this.cfg.totalFor ? this.cfg.totalFor(this.qty) : `합계: ${(this.qty * this.cfg.unitPrice).toLocaleString()} 원`);
  }

  override destroy(fromScene?: boolean): void {
    this.scene?.input?.keyboard?.off('keydown', this.keyHandler);
    super.destroy(fromScene);
  }
}
