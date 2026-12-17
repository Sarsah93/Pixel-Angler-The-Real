/**
 * @file FarmCellCard.ts
 * @description 402차 — 텃밭 칸 카드(사용자 「아이콘으로 띄우지 않고, 유저가 직접 해당 작물 칸으로부터 … 상세 정보를 스스로 파악하고,
 *              필요한 조치를 취하도록 … 현재 작물 상태 / 다음 작물 상태 / 다음까지 소요되는 시간, 장치 및 비용 / 지금 해야 하는 상호작용」).
 *
 * 칸을 밟고 잠깐 서 있으면(설정 「칸 카드」 = 밟으면 · 기본) 또는 [F]를 누르면(= [F]를 누를 때) 밭 옆에 작은 판이 뜬다.
 * 창이 아니다 — 끌지 않고, 밭을 덮지 않게 **구획 밖 옆**(그 칸에 가까운 쪽)에 붙고 칸까지 가는 가는 줄로 가리킨다.
 *  - 이름 · 단계 띠(심음 → 싹 → 자람 → (꽃) → 거둠 — 지금 자리가 황동)
 *  - 다음까지: 막대 + 날 수
 *  - 흙 물기: 막대 + 이 작물에 알맞은 띠(초록 테)
 *  - 지금 할 일: 일 그림 · 이름 / 드는 것(가진 수 / 필요한 수 — 모자라면 빨강 · 사는 값) · 걸리는 시간
 *  - 다음 할 일(흐리게) · 든 병
 * 글로 늘어놓지 않는다(R15) — 막대 · 그림 · 숫자. 가운뎃점 나열 없음.
 *
 * 화면 고정(scrollFactor 0) · 깊이 210(HUD 위 · 팝업 아래). 자리를 고를 때 HUD 예약 영역(`ScreenReserve`)을 피한다.
 */

import Phaser from 'phaser';
import { paintHudPanel, paintGauge } from './HudPanelStyle.js';
import { UI, UI_TEXT } from './UiTheme.js';
import { addPixelIcon } from './PixelIcon.js';
import { cv, cvCss } from './ColorAssist.js';
import { fieldReserved, overlapsReserved } from './ScreenReserve.js';
import { GAME_WIDTH, GAME_HEIGHT } from '../PhaserConfig.js';
import { t } from '../i18n/I18n.js';

const FONT = '"Noto Sans KR", sans-serif';
const W = 212;
const PAD = 10;

/** 드는 것 하나 */
export interface FarmCardPart { itemId: string; have: number; need: number; tool?: boolean; price?: number }

/** 지금 할 일 한 줄 */
export interface FarmCardTask {
  name: string;
  icon: (scene: Phaser.Scene, x: number, y: number) => Phaser.GameObjects.Image | null;
  parts: FarmCardPart[];
  /** 걸리는 시간(초) — 0이면 그리지 않는다 */
  secs: number;
  /** 손에 맞는 것이 다 있다 */
  ok: boolean;
}

/** 카드 한 장의 내용(필드 시스템이 칸 상태에서 만든다) */
export interface FarmCardModel {
  title: string;
  /** 제목 앞 그림(거둘 것 · 빈 칸이면 없음) */
  iconKey?: string;
  /** 단계 띠 — 이름들 · 지금 자리 */
  stages?: { names: string[]; at: number };
  /** 다음까지 — 이름 · 막대(0..1) · 꼬리(「3일」) */
  next?: { label: string; v: number; tail: string; done?: boolean };
  /** 흙 물기 — 지금 · 알맞은 띠 · 상태 */
  water?: { v: number; band: [number, number]; state: 'dry' | 'ok' | 'wet' };
  /** 한 줄 알림(빈 칸 · 말리는 중 · 거둔 뒤 쉼) */
  note?: { text: string; color?: string };
  tasks: FarmCardTask[];
  /** 다음 할 일(흐리게) */
  later?: string;
  /** 든 병 · 벌레 */
  sick?: string[];
}

export class FarmCellCard {
  private c: Phaser.GameObjects.Container;
  private line: Phaser.GameObjects.Graphics;
  private sig = '';
  private h = 0;

  constructor(private scene: Phaser.Scene) {
    this.c = scene.add.container(0, 0).setScrollFactor(0).setDepth(210).setVisible(false);
    this.line = scene.add.graphics().setScrollFactor(0).setDepth(209).setVisible(false);
  }

  get visible(): boolean { return this.c.visible; }

  hide(): void {
    this.c.setVisible(false);
    this.line.setVisible(false);
  }

  destroy(): void {
    this.c.destroy();
    this.line.destroy();
  }

  /**
   * 보여 준다 — `plot` = 구획의 세상 사각형 · `cell` = 칸의 세상 사각형 · `left` = 구획 왼쪽에 붙일지(그 칸에 가까운 쪽).
   * 내용이 같으면 다시 그리지 않고 자리만 맞춘다(카메라가 움직인다).
   */
  show(model: FarmCardModel, plot: Phaser.Geom.Rectangle, cell: Phaser.Geom.Rectangle, left: boolean): void {
    const sig = JSON.stringify(model, (k, v) => (k === 'icon' ? undefined : v));
    if (sig !== this.sig) { this.sig = sig; this.build(model); }
    this.place(plot, cell, left);
    this.c.setVisible(true);
    this.line.setVisible(true);
  }

  /** 하네스 · 감사용 — 화면 사각형 */
  rect(): Phaser.Geom.Rectangle { return new Phaser.Geom.Rectangle(this.c.x, this.c.y, W, this.h); }

  private place(plot: Phaser.Geom.Rectangle, cell: Phaser.Geom.Rectangle, left: boolean): void {
    const cam = this.scene.cameras.main;
    const sx = (x: number): number => (x - cam.worldView.x) * cam.zoom;
    const sy = (y: number): number => (y - cam.worldView.y) * cam.zoom;
    const cellMidY = sy(cell.centerY);
    const reserved = fieldReserved(this.scene);
    const at = (onLeft: boolean): Phaser.Geom.Rectangle => {
      const x = onLeft ? sx(plot.x) - 10 - W : sx(plot.right) + 10;
      const y = Math.max(8, Math.min(GAME_HEIGHT - 8 - this.h, Math.round(cellMidY - this.h / 2)));
      return new Phaser.Geom.Rectangle(Math.round(x), y, W, this.h);
    };
    const fits = (r: Phaser.Geom.Rectangle): boolean => r.x >= 8 && r.right <= GAME_WIDTH - 8 && !overlapsReserved(r, reserved).length;
    let r = at(left);
    if (!fits(r)) { const o = at(!left); if (fits(o)) { r = o; left = !left; } }
    // 양쪽 다 화면 밖이면 화면 안으로 민다(밭이 화면보다 넓은 확대 — 칸 위를 조금 덮더라도 보이게)
    r.x = Math.max(8, Math.min(GAME_WIDTH - 8 - W, r.x));
    this.c.setPosition(r.x, r.y);
    // 칸까지 가는 가는 줄(가리킴) — 카드 가장자리 → 칸 가장자리 가운데
    const g = this.line;
    g.clear();
    const x0 = left ? r.right : r.x;
    const y0 = Math.max(r.y + 12, Math.min(r.bottom - 12, cellMidY));
    const x1 = left ? sx(cell.x) + 2 : sx(cell.right) - 2;
    g.lineStyle(1, 0x101418, 0.6); g.lineBetween(x0, y0 + 1, x1, cellMidY + 1);
    g.lineStyle(1, UI.brassLight, 0.95); g.lineBetween(x0, y0, x1, cellMidY);
    g.fillStyle(UI.brassLight, 1); g.fillRect(Math.round(x1) - 1, Math.round(cellMidY) - 1, 3, 3);
  }

  private build(m: FarmCardModel): void {
    const s = this.scene;
    this.c.removeAll(true);
    const bg = s.add.graphics();
    this.c.add(bg);
    const add = <T extends Phaser.GameObjects.GameObject>(o: T): T => { this.c.add(o); return o; };
    const text = (x: number, y: number, str: string, size: number, color: string, bold = false, wrap = 0): Phaser.GameObjects.Text =>
      add(s.add.text(x, y, t(str), { fontFamily: FONT, fontSize: `${size}px`, color, fontStyle: bold ? 'bold' : 'normal', ...(wrap ? { wordWrap: { width: wrap } } : {}) }));
    const g = s.add.graphics();
    let y = PAD;
    // 제목
    let tx = PAD;
    if (m.iconKey) { const ic = addPixelIcon(s, m.iconKey, PAD + 8, y + 8, 16); if (ic) { add(ic); tx = PAD + 20; } }
    const title = text(tx, y, m.title, 14, UI_TEXT.accent, true, W - tx - PAD);
    y = Math.max(y + 18, title.y + title.height) + 6;
    // 단계 띠
    if (m.stages) {
      const n = m.stages.names.length;
      const x0 = PAD + 8, x1 = W - PAD - 8, step = (x1 - x0) / Math.max(1, n - 1);
      g.fillStyle(0x0a0c0f, 1); g.fillRect(x0, y + 4, x1 - x0, 3);
      g.fillStyle(cv(0x6ac46a), 1); g.fillRect(x0, y + 5, Math.round(step * Math.min(n - 1, m.stages.at)), 1);
      m.stages.names.forEach((nm, i) => {
        const cx = Math.round(x0 + step * i);
        const cur = i === m.stages!.at, past = i < m.stages!.at;
        g.fillStyle(0x0a0c0f, 1); g.fillRect(cx - 4, y + 1, 9, 9);
        g.fillStyle(cur ? UI.brassLight : past ? cv(0x6ac46a) : UI.inset, 1); g.fillRect(cx - 3, y + 2, 7, 7);
        if (cur) { g.fillStyle(0xffffff, 0.6); g.fillRect(cx - 3, y + 2, 3, 1); }
        const lab = text(cx, y + 12, nm, 10, cur ? UI_TEXT.accent : past ? UI_TEXT.body : UI_TEXT.muted, cur);
        lab.setOrigin(0.5, 0);
        if (i === 0) lab.setX(Math.max(cx, PAD + lab.width / 2));
        if (i === n - 1) lab.setX(Math.min(cx, W - PAD - lab.width / 2));
      });
      y += 30;
    }
    if (m.note) { const nt = text(PAD, y, m.note.text, 11, m.note.color ?? UI_TEXT.body, false, W - PAD * 2); y = nt.y + nt.height + 6; }
    // 다음까지
    if (m.next) {
      const lab = text(PAD, y, m.next.label, 11, UI_TEXT.muted);
      const tail = text(W - PAD, y, m.next.tail, 11, m.next.done ? cvCss('#8affb0') : UI_TEXT.body, true).setOrigin(1, 0);
      const gx = PAD + Math.ceil(lab.width) + 6, gw = Math.max(24, W - PAD - Math.ceil(tail.width) - 6 - gx);
      paintGauge(g, gx, y + 3, gw, 8, m.next.v, cv(0x6ac46a));
      y += 18;
    }
    // 흙 물기
    if (m.water) {
      const ic = addPixelIcon(s, 'hydration', PAD + 6, y + 7, 12);
      if (ic) add(ic);
      const gx = PAD + 16, gw = W - PAD * 2 - 16;
      const col = m.water.state === 'dry' ? cv(0xffa040) : m.water.state === 'wet' ? cv(0x3a78c8) : cv(0x4fb8e0);
      paintGauge(g, gx, y + 3, gw, 8, m.water.v, col);
      // 알맞은 띠(초록 테)
      const bx = gx + 1 + Math.round((gw - 2) * m.water.band[0]), bw = Math.max(2, Math.round((gw - 2) * (m.water.band[1] - m.water.band[0])));
      g.lineStyle(1, cv(0x6ae08a), 1); g.strokeRect(bx + 0.5, y + 2.5, bw - 1, 9);
      y += 18;
    }
    // 지금 할 일
    if (m.tasks.length) {
      g.fillStyle(UI.brassDark, 0.8); g.fillRect(PAD, y + 1, W - PAD * 2, 1);
      y += 6;
      for (const tk of m.tasks) {
        const ic = tk.icon(s, PAD + 8, y + 8);
        if (ic) { if (!tk.ok) ic.setAlpha(0.45); add(ic); }
        const nm = text(PAD + 20, y + 1, tk.name, 12, tk.ok ? UI_TEXT.body : UI_TEXT.muted, true);
        if (tk.secs > 0) text(W - PAD, y + 2, `${tk.secs}초`, 10, UI_TEXT.muted).setOrigin(1, 0);
        y = Math.max(y + 18, nm.y + nm.height + 2);
        // 드는 것 — 그림 · 가진 수/필요한 수(모자라면 빨강 · 사는 값)
        let px = PAD + 20;
        for (const p of tk.parts) {
          const short = p.have < p.need;
          const pic = addPixelIcon(s, p.itemId, px + 6, y + 6, 12) ?? addPixelIcon(s, `it_${p.itemId.replace(/^(farm|inv)_/, '')}`, px + 6, y + 6, 12);
          if (pic) add(pic);
          const cnt = text(px + 14, y, p.tool ? (short ? '없음' : '있음') : `${p.have}/${p.need}`, 10, short ? UI_TEXT.danger : UI_TEXT.body, short);
          px += 14 + Math.ceil(cnt.width) + 4;
          if (short && p.price) { const pr = text(px, y, `${p.price.toLocaleString()}원`, 10, UI_TEXT.muted); px += Math.ceil(pr.width) + 8; }
          else px += 4;
          if (px > W - PAD - 30) { px = PAD + 20; y += 14; }
        }
        if (tk.parts.length) y += 16;
      }
    }
    if (m.sick?.length) {
      const sk = text(PAD, y, m.sick.join(', '), 11, UI_TEXT.danger, true, W - PAD * 2);
      y = sk.y + sk.height + 4;
    }
    if (m.later) { const lt = text(PAD, y, m.later, 10, UI_TEXT.muted, false, W - PAD * 2); y = lt.y + lt.height + 2; }
    this.h = Math.ceil(y + PAD - 2);
    paintHudPanel(bg, 0, 0, W, this.h, { alpha: 0.92, studs: false });
    this.c.add(g);
    this.c.bringToTop(g);
    // 글 · 그림은 판 위로
    for (const o of [...this.c.list]) if (o !== bg && o !== g) this.c.bringToTop(o);
  }
}
