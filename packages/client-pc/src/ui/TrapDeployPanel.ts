/**
 * @file TrapDeployPanel.ts
 * @description 통발 설치 선택 패널 (121차) — 보유 통발(면허 등급 표시) × 미끼(생/선어/냉동미끼) × 추(409(13)) 선택 → 설치 모드.
 *
 * 409(13) — 추 칸과 막대 셋(던지는 거리 · 물살 버팀 · 끄는 무게). 추를 바꾸면 막대가 바로 움직여 무엇을 얻고 잃는지 보인다(글로 늘어놓지 않는다 — R15).
 *
 * 규칙: DraggablePanel 상속 · 일반 팝업 밴드(800) · 목록은 짧아 윈도우드 렌더 불요(통발 8종·미끼 ≤ 10) ·
 * 텍스트는 clampTextWidth. 선택은 상태 필드로 들고(i18n 훅이 setText를 바꾸므로 원문 비교 금지).
 */

import Phaser from 'phaser';
import { getTrapById, trapNeedsSinker, trapSinkerByItem, TRAP_ROPE_M, type TrapSinkerId, type TrapSpec } from '@tra/core';
import { DraggablePanel } from './DraggablePanel.js';
import { liveTargets } from '../store/CatchTransfer.js';   // 410
import { playSfx } from '../audio/SfxBank.js';
import { LIVE_PUT_WHY, LiveWellStore, type LiveKeepPick } from '../store/LiveWellStore.js';
import { InventoryStore, isBaitItem, type InvItem } from '../store/InventoryStore.js';
import { GameState } from '../store/GameState.js';
import { clampTextWidth, enforceTextBounds } from './TextFit.js';
import { cv } from './ColorAssist.js';
import { GuideTour, tourSeen, guideTipsEnabled } from './GuideTour.js';

const PANEL_W = 622;
const PANEL_H = 400;
const COL_W = 190;
const ROW_H = 26, ROWS = 8;
const GAP = 12;
const FONT = '"Noto Sans KR", sans-serif';
/** 끄는 무게 막대의 끝(kg) */
const MASS_FULL_KG = 5;

/**
 * 통발에 넣을 미끼 — 낱개 미끼만(280차). 곽 · 갑(청갯지렁이 1갑 · 곽크릴 등)은 고르면 한 통이 통째로 빠졌다
 * (설치 = 미끼 1 소모인데 그 1이 갑 하나였다). 열어서 낱개를 꺼내면 여기에 뜬다.
 */
function trapBaits(): InvItem[] {
  return InventoryStore.items.filter((i) => isBaitItem(i) && i.qty > 0 && i.slot >= 0);
}

/** 280차 — 낱개 미끼는 없고 열지 않은 갑 · 곽만 있는가(빈 목록 사유를 바꿔 말한다) */
function onlySealedBait(): boolean {
  return InventoryStore.items.some((i) => {
    if (i.qty <= 0 || i.slot < 0 || isBaitItem(i)) return false;
    const inner = InventoryStore.packContent(i);
    return !!inner && inner.subCategory.includes('미끼');
  });
}

export interface TrapGauge {
  /** 끝까지 눌러 던진 거리(m) */
  throwM: number;
  /** 다 담글 때까지 물살을 버티는 몫(0~1) */
  hold01: number;
  /** 통발 + 추(kg) */
  massKg: number;
}

export interface TrapDeployCallbacks {
  onClose: () => void;
  /** baitItem null = 미끼 없이 — keep(그 안에 맡길 산 것)이 있으면 던지지 않고 발치에 매단다 */
  onPick: (trapItem: InvItem, baitItem: InvItem | null, sinker: TrapSinkerId | null, keep: LiveKeepPick[]) => void;
  gauge: (spec: TrapSpec, sinker: TrapSinkerId | null) => TrapGauge;
}

interface Row { key: string; name: string; right: string; disabled?: boolean; pick: () => void }

/** 가방에 든 추 — 잘 버티는 것부터 */
function ownedSinkers(): { id: TrapSinkerId; item: InvItem }[] {
  const order: TrapSinkerId[] = ['lead', 'brick', 'stone'];
  return InventoryStore.items.flatMap((item) => { const s = item.qty > 0 ? trapSinkerByItem(item.id) : undefined; return s ? [{ id: s.id, item }] : []; })
    .sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
}

export class TrapDeployPanel extends DraggablePanel {
  private cbs: TrapDeployCallbacks;
  private content: Phaser.GameObjects.Container;
  private selTrap: InvItem | null = null;
  private selBait: InvItem | null = null;
  private selSinker: TrapSinkerId | null = null;
  /** 410 — 미끼 없이(어류 그물이면 산 것을 맡겨 발치에 매단다) */
  private noBait = false;
  private readonly keep = new Map<string, LiveKeepPick>();
  /** 못 맡기는 까닭 */
  private note = '';
  /** 열마다 휠로 민 줄 수 · 전체 줄 수 */
  private readonly scroll = [0, 0, 0];
  private readonly rowCount = [0, 0, 0];
  private readonly onWheel = (p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number): void => {
    const k = Math.floor((p.x - this.x - this.colX(0)) / (COL_W + GAP)), y = p.y - this.y - this.contentTop;
    if (k < 0 || k > 2 || y < 0 || y > 22 + ROW_H * ROWS || this.rowCount[k]! <= ROWS) return;
    this.scroll[k]! += Math.sign(dy); this.render();
  };

  constructor(scene: Phaser.Scene, x: number, y: number, cbs: TrapDeployCallbacks) {
    super(scene, { x, y, width: PANEL_W, height: PANEL_H, title: '통발 놓기', onClose: cbs.onClose, depth: 800 });
    this.cbs = cbs;
    this.content = scene.add.container(0, 0);
    this.add(this.content);
    this.selTrap = InventoryStore.items.find((i) => i.trapSpecId && i.qty > 0) ?? null;
    this.selBait = trapBaits()[0] ?? null;
    this.selSinker = ownedSinkers()[0]?.id ?? null;
    this.render();
    this.applyFix();
    scene.input.on('wheel', this.onWheel);
    this.once(Phaser.GameObjects.Events.DESTROY, () => scene.input.off('wheel', this.onWheel));
    this.maybeTour();
  }

  private colX(k: number): number { return 14 + k * (COL_W + GAP); }

  private text(x: number, y: number, s: string, size: number, color: string, bold = false): Phaser.GameObjects.Text {
    const t = this.scene.add.text(x, y, s, { fontFamily: FONT, fontSize: `${size}px`, color, ...(bold ? { fontStyle: 'bold' } : {}) });
    this.content.add(t);
    return t;
  }

  private column(k: number, head: string, rows: Row[], sel: string | ReadonlySet<string> | null, emptyKo: string): void {
    const x = this.colX(k), top = this.contentTop;
    this.text(x, top, head, 12, '#F6D58A', true);
    if (!rows.length) { this.text(x, top + 22, emptyKo, 11, '#8D95A5').setWordWrapWidth(COL_W, true); return; }
    this.rowCount[k] = rows.length;
    const from = this.scroll[k] = Phaser.Math.Clamp(this.scroll[k]!, 0, Math.max(0, rows.length - ROWS));
    if (rows.length > ROWS) this.text(x + COL_W, top + 2, `${from + 1}–${from + ROWS} / ${rows.length}`, 10, '#8D95A5').setOrigin(1, 0);
    rows.slice(from, from + ROWS).forEach((r, i) => {
      const y = top + 22 + i * ROW_H, isSel = typeof sel === 'object' ? !!sel?.has(r.key) : r.key === sel;
      const bg = this.scene.add.rectangle(x, y, COL_W, ROW_H - 2, isSel ? 0x3b414e : 0x1f2229, r.disabled ? 0.5 : 0.95).setOrigin(0, 0).setStrokeStyle(1, isSel ? 0xe5a93b : 0x323742, 1);
      this.content.add(bg);
      clampTextWidth(this.text(x + 6, y + 3, r.name, 11, r.disabled ? '#8D95A5' : '#F0ECE1'), COL_W - 60);
      this.text(x + COL_W - 6, y + 3, r.right, 10, r.disabled ? '#ff9a9a' : '#DCD8CE').setOrigin(1, 0);
      if (!r.disabled) bg.setInteractive({ useHandCursor: true }).on('pointerdown', () => { r.pick(); this.render(); });
    });
  }

  private get gaugeY(): number { return this.contentTop + 22 + ROW_H * ROWS + 10; }

  /** 막대 하나 — 이름 · 값 · 채움 */
  private bar(k: number, label: string, value: string, u: number, color: number): void {
    const x = this.colX(k), y = this.gaugeY, w = Math.max(0, Math.min(1, u)) * COL_W;
    this.text(x, y, label, 11, '#DCD8CE');
    this.text(x + COL_W, y, value, 11, '#F0ECE1').setOrigin(1, 0);
    const g = this.scene.add.graphics();
    g.fillStyle(0x14161b, 1).fillRect(x, y + 18, COL_W, 8);
    g.fillStyle(cv(color), 1).fillRect(x + 1, y + 19, Math.max(0, Math.round(w) - 2), 6);
    this.content.add(g);
  }

  private render(): void {
    this.content.removeAll(true);
    const hasAdv = GameState.hasLicense('trap_advanced');
    const specOf = (i: InvItem): TrapSpec | undefined => getTrapById(i.trapSpecId ?? '');
    const locked = (i: InvItem): boolean => specOf(i)?.licenseTier === 'advanced' && !hasAdv;
    const spec = this.selTrap ? specOf(this.selTrap) : undefined, needs = !!spec && trapNeedsSinker(spec);
    this.column(0, '통발', InventoryStore.items.filter((i) => i.trapSpecId && i.qty > 0).map((i) => ({
      key: i.id, name: i.name, right: `${specOf(i)?.licenseTier === 'advanced' ? '심화' : '기본'} x${i.qty}`, disabled: locked(i), pick: () => { this.selTrap = i; },
    })), this.selTrap?.id ?? null, '없음 — 직판장에서 구매');
    const canKeep = spec?.type === 'fish_trap', living = canKeep && this.noBait ? liveTargets().flatMap(({ well, short }) => LiveWellStore.livingIn(well).map((q) => ({ ...q, well, short }))) : [];
    if (!canKeep) this.keep.clear();
    this.column(1, '미끼', [
      { key: 'none', name: '미끼 없이', right: '', pick: () => { this.noBait = !this.noBait; if (!this.noBait) this.keep.clear(); } },
      ...(this.noBait ? [] : trapBaits()).map((i) => ({ key: i.id, name: i.name, right: `x${i.qty}`, pick: () => { this.selBait = i; } })),
      ...living.map((q) => ({ key: q.uid + q.short, name: `${q.fish.nameKo} ${q.fish.lengthCm}cm`, right: q.short, pick: () => this.toggleKeep(q.uid + q.short, { well: q.well, uid: q.uid }) })),
    ], this.noBait ? new Set(['none', ...this.keep.keys()]) : this.selBait?.id ?? null,
      onlySealedBait() ? '낱개 미끼 없음 — 가방에서 갑을 열어 주세요' : '없음 — 직판장에서 구매');
    const sinkers = ownedSinkers();
    this.column(2, '추', needs && sinkers.length ? [
      ...sinkers.map(({ id, item }) => ({ key: id as string, name: item.name, right: `x${item.qty}`, pick: () => { this.selSinker = id; } })),
      { key: 'none', name: '안 단다', right: '', pick: () => { this.selSinker = null; } },
    ] : [], this.selSinker ?? 'none', spec && !needs ? '제 무게로 가라앉는다' : '없음 — 바닷가에서 돌을 줍거나 철물점에서 산다');

    const sinker = needs ? this.selSinker : null;
    if (spec) {
      const q = this.cbs.gauge(spec, sinker);
      const hang = this.keep.size > 0;   // 410(5) 산 것을 맡기면 던지지 않고 발치에 매단다
      if (!hang) this.bar(0, '던지는 거리', `${q.throwM.toFixed(1)}m`, q.throwM / TRAP_ROPE_M, 0x7fb4d8);
      if (!hang) this.bar(1, '물살 버팀', '', q.hold01, q.hold01 > 0.85 ? 0x4af2a1 : q.hold01 > 0.6 ? 0xe5b84a : 0xc86a5a);
      this.bar(2, '끄는 무게', `${q.massKg.toFixed(1)}kg`, q.massKg / MASS_FULL_KG, 0xc8a070);
      const y = this.gaugeY + 36;
      ([['담는 양', `${(spec.maxCapacityG / 1000).toFixed(1)}kg`], ['다 차는 시간', `${spec.baitDurationHours}시간`], ['깊이', `${spec.maxDepthM}m까지`]] as const).forEach(([a, b], k) => {
        this.text(this.colX(k), y, a, 10, '#8D95A5');
        this.text(this.colX(k) + COL_W, y, b, 10, '#DCD8CE').setOrigin(1, 0);
      });
    }

    if (this.note) this.text(this.colX(1) + COL_W / 2, PANEL_H - 61, this.note, 11, '#ff9a9a').setOrigin(0.5, 0);
    const canGo = !!this.selTrap && (this.noBait || !!this.selBait) && !locked(this.selTrap), by = PANEL_H - 30;
    const btn = this.scene.add.rectangle(PANEL_W / 2, by, 200, 28, canGo ? 0x1f5a3a : 0x2a3340, 1).setStrokeStyle(1, canGo ? 0x52b788 : 0x3a4a5a, 1);
    this.content.add(btn);
    this.text(PANEL_W / 2, by, this.keep.size ? '발치에 매달기' : '통발 들기', 12, canGo ? '#e8fff0' : '#6B7589', true).setOrigin(0.5);
    if (canGo) btn.setInteractive({ useHandCursor: true }).on('pointerdown', () => { this.cbs.onPick(this.selTrap!, this.noBait ? null : this.selBait, sinker, [...this.keep.values()]); this.cbs.onClose(); });
    enforceTextBounds(this.content, PANEL_W - 10, 'TrapDeployPanel');
    this.applyFix();
  }

  private toggleKeep(key: string, pick: LiveKeepPick): void {
    if (this.keep.delete(key)) { this.note = ''; return; }
    const why = LiveWellStore.canKeep(this.keep.values(), pick);
    this.note = why === 'ok' ? '' : LIVE_PUT_WHY[why];
    if (why === 'ok') this.keep.set(key, pick); else playSfx('deny');
  }

  /** 추 칸과 버팀 막대를 처음 한 번 짚는다 */
  private maybeTour(): void {
    const id = 'trap_sinker_40913';
    const spec = this.selTrap ? getTrapById(this.selTrap.trapSpecId ?? '') : undefined;
    if (!guideTipsEnabled() || tourSeen(id) || !spec || !trapNeedsSinker(spec)) return;
    const at = (k: number, y: number, h: number) => (): Phaser.Geom.Rectangle => new Phaser.Geom.Rectangle(this.x + this.colX(k) - 4, this.y + y, COL_W + 8, h);
    GuideTour.request(this.scene, () => ({
      id, alive: () => this.active, anchor: () => new Phaser.Geom.Rectangle(this.x, this.y, PANEL_W, PANEL_H),
      steps: [
        { text: '통발에 묶을 추', target: at(2, this.contentTop - 4, 22 + ROW_H * 4) },
        { text: '빨가면 쓸려 간다', target: at(1, this.gaugeY - 4, 36) },
      ],
    }));
  }
}
