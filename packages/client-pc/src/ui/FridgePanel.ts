/**
 * @file FridgePanel.ts
 * @description 집 냉장고 패널 — 냉동고(위 4×2=8칸) + 냉장고(아래 4×4=16칸) + 인벤토리 이송
 *
 *  - 좌측: 냉동고/냉장고 소켓 그리드. 우측: 인벤토리(음식·어획물) 리스트.
 *  - 인벤토리 아이템 클릭 → 선택 구획(냉동/냉장)의 첫 빈칸에 보관 (상태 냉동/냉장 전환).
 *  - 보관 아이템 클릭 → 인벤토리로 꺼내기 (신선도 시계 재시작).
 *  - 보관 중에는 신선도 정지. 세이브(GameState.fridge)에 영속.
 *  - 326차 — 오른쪽 목록은 보이는 12줄만 그리고 휠로 넘긴다(옛 판은 13번째부터 「… 외 N개」로만 남아 넣을 길이 없었다).
 *  - 189차 — 조작 안내 문구(`아이템을 클릭해 보관 · 보관물 클릭해 꺼내기` · 호버 꼬리 `— 클릭 시 …`)를 걷었다(규칙 R11).
 *    처음 열 때 체험 가이드(`home_fridge`)가 짚고, 아래 줄은 결과만 보여 준다.
 */

import Phaser from 'phaser';
import { DraggablePanel } from './DraggablePanel.js';
import { cvCss } from './ColorAssist.js';
import { createItemIcon } from './ItemIcon.js';
import { setSlotLabel, SLOT_LABEL_PX } from './SlotLabel.js';
import { GameState } from '../store/GameState.js';
import { maybeStartTour, type TourOptions } from './GuideTour.js';
import { prologueProtects, PROLOGUE_PROTECT_MSG } from '../store/Prologue.js';
import {
  InventoryStore, InvItem,  CONDITION_COLOR, refreshCondition, condLabel} from '../store/InventoryStore.js';
import {
  FridgeStore, FridgeSection, FREEZER_SLOTS, FRIDGE_SLOTS, FRIDGE_COLS,
} from '../store/FridgeStore.js';
import { playSfx } from '../audio/SfxBank.js';
import { qtyBadge } from './QtyLabel.js';

const PANEL_W = 580;
const PANEL_H = 470;
const CELL = 42;
const CELL_GAP = 6;
/** 오른쪽 가방 목록 — 한 번에 보이는 줄 수 · 줄 높이 · 줄 폭 */
const LIST_ROWS = 12;
const LIST_ROW_H = 30;
const LIST_W = 190;

export class FridgePanel extends DraggablePanel {
  private gridC!: Phaser.GameObjects.Container;
  /** 385 — 칸에 든 물건 id → 칸 자리(패널 안 좌표) — 가이드가 그 칸을 짚는다 */
  private readonly cellAt = new Map<string, { x: number; y: number }>();
  private statusText!: Phaser.GameObjects.Text;
  private depositTo: FridgeSection = 'fridge';
  /** 가이드 판정 — 이번 창에서 넣은 횟수 · 꺼낸 횟수 */
  private deposits = 0;
  private withdraws = 0;
  /** 326차 — 오른쪽 목록의 맨 윗줄 번호(휠로 넘긴다) */
  private listScroll = 0;
  private readonly wheelFn: (p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number) => void;

  constructor(scene: Phaser.Scene, x: number, y: number, onClose: () => void) {
    super(scene, { x, y, width: PANEL_W, height: PANEL_H, title: '냉장고 (냉동고 · 냉장고)', onClose, depth: 850 });

    this.gridC = scene.add.container(0, 0);
    this.add(this.gridC);

    this.statusText = scene.add.text(PANEL_W / 2, PANEL_H - 18, '', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: '#BABFC9', align: 'center',
      wordWrap: { width: PANEL_W - 30 },
    }).setOrigin(0.5);
    this.add(this.statusText);

    // 326차 — 목록 위에서 휠을 굴리면 한 줄씩 넘어간다(다른 창의 휠은 건드리지 않는다)
    this.wheelFn = (p, _o, _dx, dy) => {
      if (!this.listRect().contains(p.x, p.y)) return;
      const max = Math.max(0, InventoryStore.getByCategory('food').length - LIST_ROWS);
      const n = Phaser.Math.Clamp(this.listScroll + (dy > 0 ? 1 : -1), 0, max);
      if (n !== this.listScroll) { this.listScroll = n; this.render(); this.applyFix(); }
    };
    scene.input.on('wheel', this.wheelFn);

    this.render();
    this.applyFix();
    maybeStartTour(scene, () => this.buildTour());
  }

  override destroy(fromScene?: boolean): void {
    this.scene?.input?.off('wheel', this.wheelFn);
    super.destroy(fromScene);
  }

  // ── 첫 열기 가이드 (189차 — tour id 'home_fridge') ──
  private sectionRect(section: FridgeSection): Phaser.Geom.Rectangle {
    const w = FRIDGE_COLS * (CELL + CELL_GAP) - CELL_GAP;
    const freezerRows = Math.ceil(FREEZER_SLOTS / FRIDGE_COLS);
    const y0 = this.contentTop + 8;
    if (section === 'freezer') return this.localRect(14, y0 - 4, w + 8, 26 + freezerRows * (CELL + CELL_GAP) + 4);
    const y1 = y0 + 26 + freezerRows * (CELL + CELL_GAP) + 10;
    return this.localRect(14, y1 - 4, w + 8, 26 + Math.ceil(FRIDGE_SLOTS / FRIDGE_COLS) * (CELL + CELL_GAP) + 4);
  }

  private listRect(): Phaser.Geom.Rectangle {
    const x0 = 18 + FRIDGE_COLS * (CELL + CELL_GAP) + 24;
    return this.localRect(x0 - 4, this.contentTop + 4, LIST_W + 16, LIST_ROWS * LIST_ROW_H + 30);
  }

  private buildTour(): TourOptions {
    const stored = (): number => FridgeStore.filledCount('freezer') + FridgeStore.filledCount('fridge');
    return {
      id: 'home_fridge',
      anchor: () => this.panelBounds(),
      alive: () => this.active,
      steps: [
        {
          text: '냉동고와 냉장고\n넣어 두면 상하지 않는다',
          target: () => this.sectionRect('freezer'),
        },
        {
          text: '누르기',
          target: () => this.listRect(),
          skipIf: () => InventoryStore.getByCategory('food').length === 0,
          wait: () => this.deposits > 0,
        },
        {
          text: '누르기',
          target: () => (FridgeStore.filledCount('freezer') > 0 ? this.sectionRect('freezer') : this.sectionRect('fridge')),
          skipIf: () => stored() === 0,
          wait: () => this.withdraws > 0,
        },
      ],
    };
  }

  private setStatus(msg: string): void {
    this.statusText.setText(msg);
  }

  private render(): void {
    this.gridC.removeAll(true);
    this.cellAt.clear();
    const leftX = 18;
    let y = this.contentTop + 8;

    // ── 냉동고 (4×2) ──
    y = this.renderSection('freezer', '냉동고', leftX, y, FREEZER_SLOTS, 0x3e4552);
    y += 10;
    // ── 냉장고 (4×4) ──
    this.renderSection('fridge', '냉장고', leftX, y, FRIDGE_SLOTS, 0x1d4a30);

    // ── 우측 인벤토리 리스트 (음식·어획물) ──
    this.renderInventoryList(leftX + FRIDGE_COLS * (CELL + CELL_GAP) + 24, this.contentTop + 8);
  }

  /** 385 — 그 물건이 든 칸(화면 좌표) — 없으면 null */
  itemGuideRect(id: string): Phaser.Geom.Rectangle | null {
    const c = this.cellAt.get(id);
    return c ? this.localRect(c.x, c.y, CELL, CELL) : null;
  }

  /** 구획 헤더 + 그리드. 반환 = 다음 y */
  private renderSection(section: FridgeSection, label: string, x0: number, y0: number, count: number, tone: number): number {
    const scene = this.scene;
    const cols = FRIDGE_COLS;
    const rows = Math.ceil(count / cols);
    const selected = this.depositTo === section;

    // 헤더 (보관 구획 선택 토글)
    const hdrBg = scene.add.graphics();
    hdrBg.fillStyle(selected ? tone : 0x191c22, selected ? 0.95 : 0.85);
    hdrBg.fillRect(x0, y0, cols * (CELL + CELL_GAP) - CELL_GAP, 20);
    hdrBg.lineStyle(1.2, selected ? 0xe5a93b : 0x4d5667, 0.9);
    hdrBg.strokeRect(x0, y0, cols * (CELL + CELL_GAP) - CELL_GAP, 20);
    const filled = FridgeStore.filledCount(section);
    const hdr = scene.add.text(x0 + 8, y0 + 10, `${label}  ${filled}/${count}${selected ? '  ◀ 보관 대상' : ''}`, {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px',
      color: selected ? '#F6D58A' : '#9CA3B2', fontStyle: 'bold',
    }).setOrigin(0, 0.5);
    const hHit = scene.add.rectangle(x0 + (cols * (CELL + CELL_GAP)) / 2, y0 + 10, cols * (CELL + CELL_GAP), 20, 0xffffff, 0.001)
      .setInteractive({ useHandCursor: true });
    hHit.on('pointerdown', () => { this.depositTo = section; this.render(); this.applyFix(); });
    this.gridC.add([hdrBg, hdr, hHit]);

    const gy = y0 + 26;
    for (let idx = 0; idx < count; idx++) {
      const col = idx % cols, row = Math.floor(idx / cols);
      const sx = x0 + col * (CELL + CELL_GAP);
      const sy = gy + row * (CELL + CELL_GAP);
      const item = FridgeStore.get(section, idx);

      const box = scene.add.graphics();
      box.fillStyle(0x191c22, 0.92);
      box.fillRect(sx, sy, CELL, CELL);
      box.lineStyle(1.2, 0x343a45, 0.8);
      box.strokeRect(sx, sy, CELL, CELL);
      this.gridC.add(box);

      if (item) {
        this.cellAt.set(item.id, { x: sx, y: sy });
        const icon = createItemIcon(scene, sx + CELL / 2, sy + CELL / 2 - 4, item, 24);
        this.gridC.add(icon);
        if (item.condition) {
          const badge = scene.add.text(sx + 3, sy + 2, condLabel(item), {
            fontFamily: '"Noto Sans KR", sans-serif', fontSize: '7px',
            color: cvCss(CONDITION_COLOR[item.condition]), fontStyle: 'bold',
            backgroundColor: '#050f1ecc', padding: { x: 1, y: 1 },
          });
          this.gridC.add(badge);
        }
        const hit = scene.add.rectangle(sx + CELL / 2, sy + CELL / 2, CELL, CELL, 0xffffff, 0.001)
          .setInteractive({ useHandCursor: true });
        hit.on('pointerover', () => this.setStatus(item.name));
        hit.on('pointerdown', () => this.withdraw(section, idx));
        this.gridC.add(hit);
      }
    }
    return gy + rows * (CELL + CELL_GAP);
  }

  /** 우측 인벤토리(음식/어획물) 리스트 — 클릭 시 선택 구획에 보관 */
  private renderInventoryList(x0: number, y0: number): void {
    const scene = this.scene;
    const title = scene.add.text(x0, y0, '보관할 아이템 (음식·어획물)', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px', color: '#ffd9a0', fontStyle: 'bold',
    });
    this.gridC.add(title);

    const items = InventoryStore.getByCategory('food');
    const listY = y0 + 22;
    const rowH = LIST_ROW_H;
    const maxRows = LIST_ROWS;
    this.listScroll = Phaser.Math.Clamp(this.listScroll, 0, Math.max(0, items.length - maxRows));
    if (items.length === 0) {
      this.gridC.add(scene.add.text(x0, listY, '보관할 음식/어획물이 없습니다', {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: '#697285',
      }));
      return;
    }
    items.slice(this.listScroll, this.listScroll + maxRows).forEach((item, i) => {
      refreshCondition(item);
      const ry = listY + i * rowH;
      const rowBg = scene.add.graphics();
      rowBg.fillStyle(0x191c22, 0.85);
      rowBg.fillRect(x0, ry, LIST_W, rowH - 3);
      rowBg.lineStyle(1, 0x343a45, 0.7);
      rowBg.strokeRect(x0, ry, LIST_W, rowH - 3);
      const icon = createItemIcon(scene, x0 + 15, ry + (rowH - 3) / 2, item, 20);
      // 188차 — 글씨 축소(setScale) 대신 이름 축약 (수량 꼬리는 지킨다)
      const nameTxt = setSlotLabel(scene.add.text(x0 + 30, ry + (rowH - 3) / 2, '', {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: `${SLOT_LABEL_PX}px`, color: '#F0ECE1',
      }).setOrigin(0, 0.5), item.name, 150, qtyBadge(item) ? ` ${qtyBadge(item)}` : '');
      const hit = scene.add.rectangle(x0 + LIST_W / 2, ry + (rowH - 3) / 2, LIST_W, rowH - 3, 0xffffff, 0.001)
        .setInteractive({ useHandCursor: true });
      hit.on('pointerover', () => this.setStatus(item.name));
      hit.on('pointerdown', () => this.deposit(item));
      this.gridC.add([rowBg, icon, nameTxt, hit]);
    });
    // 326차 — 넘치면 스크롤 막대와 「몇 번째 ~ 몇 번째 / 전체」(집 보관함과 같은 문법)
    if (items.length > maxRows) {
      const trackH = maxRows * rowH - 3;
      const tx = x0 + LIST_W + 5;
      const thumbH = Math.max(18, trackH * (maxRows / items.length));
      const thumbY = listY + (trackH - thumbH) * (this.listScroll / Math.max(1, items.length - maxRows));
      const sb = scene.add.graphics();
      sb.fillStyle(0x343a45, 0.6); sb.fillRect(tx, listY, 4, trackH);
      sb.fillStyle(0xe5a93b, 0.9); sb.fillRect(tx, thumbY, 4, thumbH);
      this.gridC.add(sb);
      this.gridC.add(scene.add.text(x0 + LIST_W, listY + maxRows * rowH,
        `${this.listScroll + 1}–${Math.min(items.length, this.listScroll + maxRows)} / ${items.length}`, {
          fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: '#8891A2',
        }).setOrigin(1, 0));
    }
  }

  /** 인벤토리 → 냉장고 보관 */
  private deposit(item: InvItem): void {
    // 219차 — 프롤로그에 아직 쓸 물건(오징어 · 대 · 릴 · 사진)은 다시 넣지 않는다(나가서 막힘 방지)
    if (prologueProtects(item.id)) { this.setStatus(PROLOGUE_PROTECT_MSG); return; }
    if (FridgeStore.firstEmpty(this.depositTo) < 0) {
      playSfx('deny');
      this.setStatus(`${this.depositTo === 'freezer' ? '냉동고' : '냉장고'}가 가득 찼습니다`);
      return;
    }
    const moved = InventoryStore.find(item.id);
    if (!moved) return;
    FridgeStore.place(this.depositTo, moved);
    InventoryStore.removeItem(moved.id, true);   // 스택 전체 이동
    playSfx('cooler_in', { pitch: this.depositTo === 'freezer' ? 1.25 : 1 });
    this.deposits++;
    GameState.markDirty();
    this.scene.events.emit('inventory-changed');
    this.setStatus(`${item.name} → ${this.depositTo === 'freezer' ? '냉동고' : '냉장고'}에 보관했습니다`);
    this.render();
    this.applyFix();
  }

  /** 냉장고 → 인벤토리 꺼내기 */
  private withdraw(section: FridgeSection, slot: number): void {
    const item = FridgeStore.get(section, slot);
    if (!item) return;
    if (InventoryStore.freeSlotCount('food') <= 0 && !InventoryStore.find(item.id)) {
      playSfx('deny');
      this.setStatus('가방(음식)에 빈 칸이 없습니다');
      return;
    }
    const taken = FridgeStore.take(section, slot);
    if (!taken) return;
    playSfx('item_move');
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { slot: _s, qty, ...rest } = taken;
    InventoryStore.addItem(rest, Math.max(1, qty));
    this.withdraws++;
    GameState.markDirty();
    this.scene.events.emit('inventory-changed');
    this.setStatus(`${taken.name}을(를) 인벤토리로 꺼냈습니다`);
    this.render();
    this.applyFix();
  }
}
