/**
 * @file TrapHaulPanel.ts
 * @description 408차 — 통발 걷기 창: ① 당기기(옆에서 본 물속) ② 열어 고르기(위에서 본 통발 · 자 · 통 · 바다) ③ 미끼 갈기.
 *
 * 사용자 답(408): 「손 번갈아 당기기」 · 「1px 판에서 하나씩」 · 「부표 · 바닥 · 미끼 갈기」.
 *  - 당기기: 왼쪽 · 오른쪽 버튼(또는 ← →)을 번갈아 눌러 줄을 끌어 올린다. 같은 손 두 번이면 줄이 미끄러진다.
 *    줄 색 = 장력(무거우면 붉다) · 산 것이 들면 줄이 움찔 · 바위에 걸리면 마우스를 좌우로 흔들어 뺀다 ·
 *    걸린 채 · 너무 무거운데 당기면 물가 모서리에 줄이 쓸려(보풀) 끊어진다. 판정은 core `TrapHaul`.
 *  - 고르기: 하나씩 집어 자에 대 보고, 작은 것 · 알밴 암컷 · 금어기 생물은 바다(왼쪽)로, 담을 것은 통(오른쪽)으로.
 *    맨손으로 게 · 성게를 집으면 물리거나 찔릴 수 있다(core `forageInjuryRoll` — 해루질과 같은 판정).
 *  - 미끼 갈기: 미끼를 고르면 그 통발을 곧장 다시 던질 수 있다(필드가 겨누기 시작) · 거두면 가방으로.
 *  - 그림은 모두 1px(바탕은 `Pix`로 굽고 움직이는 것은 정수 칸 사각형).
 *  - 조작 글자는 쓰지 않는다(R11) — 판마다 처음 열 때 가리킴 가이드(R15).
 *  - ESC · ✕ — 당기는 중이면 놓는다(통발은 물에 그대로) · 고르는 중이면 남은 것을 바다로 돌려보내고 거둔다.
 */
import Phaser from 'phaser';
import {
  TrapHaul, getCreatureById, forageInjuryRoll, resolveLegal, FISH_DATABASE,
  type TrapIndividual,
} from '@tra/core';
import { DraggablePanel } from './DraggablePanel.js';
import { GAME_WIDTH, GAME_HEIGHT } from '../PhaserConfig.js';
import { t } from '../i18n/I18n.js';
import { GuideTour, tourSeen, guideTipsEnabled, type TourOptions } from './GuideTour.js';
import { Pix, mix, makeNoise, fbm } from './ForageBoardArt.js';
import { playSfx } from '../audio/SfxBank.js';
import { InventoryStore, isBaitItem, type InvItem } from '../store/InventoryStore.js';
import { GameState } from '../store/GameState.js';
import { resolveFishTexture, fishIconKey } from '../data/FishTextures.js';
import { worldLabelStyle } from './WorldLabel.js';
import type { TrapHaulOpen, TrapHaulResult } from '../scenes/field/TrapFieldSystem.js';

const BX = 20;
const BW = 880;
const BH = 360;
const W = BW + BX * 2;
const H = 32 + 12 + BH + 16;
const FONT = '"Noto Sans KR", sans-serif';

type Stage = 'haul' | 'sort' | 'bait' | 'end';
const STAGE_TITLE: Record<Stage, string> = { haul: '통발 걷기', sort: '통발 고르기', bait: '미끼 갈기', end: '통발 걷기' };

/** 당기기 판 — 물가 · 수면 · 바닥 */
const QX = 150;            // 물가 끝(판 안 x)
const QUAY_TOP = 70;       // 물가 윗면
const PX_PER_M_V = 22;     // 세로 1m = 22px

/** 고르기 판 자리(판 안 좌표) */
const SEA = { x: 0, y: 0, w: 96, h: BH };
const TRAP = { x: 150, y: 40, w: 330, h: 190 };
const RULER = { x: 230, y: 282, w: 492, h: 30 };
const BUCKET = { x: 740, y: 70, w: 120, h: 120 };
const CM_PX = 12;

interface Rect { x: number; y: number; w: number; h: number }
type GeoKey = 'hands' | 'rope' | 'trap' | 'ruler' | 'sea' | 'bucket' | 'item';

const TOUR: Record<'haul' | 'sort', [string, GeoKey][]> = {
  haul: [
    ['왼쪽 오른쪽 번갈아 당기기', 'hands'],
    ['줄이 붉으면 무겁다', 'rope'],
    ['걸리면 좌우로 흔들기', 'trap'],
  ],
  sort: [
    ['하나씩 집어 자에 대 보기', 'item'],
    ['작은 것 알밴 것은 바다로', 'sea'],
    ['담을 것은 통에', 'bucket'],
  ],
};

/** 판 위 한 마리 */
interface SortItem {
  ind: TrapIndividual;
  img: Phaser.GameObjects.Image | null;
  x: number; y: number;      // 판 안 가운데
  home: { x: number; y: number };
  where: 'trap' | 'ruler' | 'gone';
  w: number; h: number;
  bitTried: boolean;
  wig: number;
}

interface Mote { x: number; y: number; vx: number; vy: number; life: number; c: number }

function inRect(x: number, y: number, r: Rect): boolean { return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h; }

function bakeTex(scene: Phaser.Scene, key: string, p: Pix): string {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const tex = scene.textures.createCanvas(key, p.w, p.h);
  if (!tex) return key;
  const ctx = tex.getContext(), img = ctx.createImageData(p.w, p.h);
  img.data.set(p.d); ctx.putImageData(img, 0, 0); tex.refresh();
  tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
  return key;
}

/** 1px 선(브레젠험) */
function pxLine(g: Phaser.GameObjects.Graphics, x0: number, y0: number, x1: number, y1: number, c: number, a = 1): void {
  x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  g.fillStyle(c, a);
  for (let n = 0; n < 4000; n++) {
    g.fillRect(x0, y0, 1, 1);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}

/** 판에 놓을 그림 키 — 갯것은 44px 판 그림 · 어종은 64px 아이콘(둘 다 1배로 그린다) */
function catchTexKey(scene: Phaser.Scene, ind: TrapIndividual): string | null {
  if (ind.isFishSpecies) {
    const card = resolveFishTexture(ind.creatureId, ind.sizeCm, ind.sex ?? 'F');
    if (!card) return null;
    const ik = fishIconKey(card);
    return scene.textures.exists(ik) ? ik : null;
  }
  for (const k of [`forageboard_${ind.creatureId}`, `forage_dot_${ind.creatureId}`]) if (scene.textures.exists(k)) return k;
  return null;
}

/** 통발에 넣을 낱개 미끼(통발 놓기 창과 같은 거르기) */
function trapBaits(): InvItem[] {
  return InventoryStore.items.filter((i) => isBaitItem(i) && i.qty > 0 && i.slot >= 0);
}

export class TrapHaulPanel extends DraggablePanel {
  private readonly opts: TrapHaulOpen;
  private readonly onEnd: (r: TrapHaulResult) => void;
  private readonly boardTop: number;
  private readonly haul: TrapHaul;
  private stage: Stage = 'haul';
  private finished = false;
  private paused = false;
  private readonly bg: Phaser.GameObjects.Image;
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly gTop: Phaser.GameObjects.Graphics;
  private readonly cardT: Phaser.GameObjects.Text;
  private readonly itemLayer: Phaser.GameObjects.Container;
  private readonly uiLayer: Phaser.GameObjects.Container;
  private readonly geo: Partial<Record<GeoKey, Rect>> = {};
  private readonly motes: Mote[] = [];
  private items: SortItem[] = [];
  private readonly kept: TrapIndividual[] = [];
  private readonly released: TrapIndividual[] = [];
  private drag: SortItem | null = null;
  private dragOff = { x: 0, y: 0 };
  private measured: SortItem | null = null;
  private readonly measureT: Phaser.GameObjects.Text;
  private readonly nameT: Phaser.GameObjects.Text;
  private lastPtrX = 0;
  private pullMs = 0;
  private lastSide: 'L' | 'R' = 'R';
  private endMs = 0;
  private snapAt = 0;
  private shakeMs = 0;
  private time = 0;
  private keyL?: Phaser.Input.Keyboard.Key;
  private keyR?: Phaser.Input.Keyboard.Key;
  private keyA?: Phaser.Input.Keyboard.Key;
  private keyD?: Phaser.Input.Keyboard.Key;
  private pickedBait: InvItem | null = null;

  constructor(scene: Phaser.Scene, opts: TrapHaulOpen, onEnd: (r: TrapHaulResult) => void, onClose: () => void) {
    super(scene, {
      x: Math.round((GAME_WIDTH - W) / 2), y: Math.max(8, Math.round((GAME_HEIGHT - H) / 2)), width: W, height: H,
      title: t(STAGE_TITLE.haul), onClose, dim: true, depth: 905,
    });
    this.opts = opts;
    this.onEnd = onEnd;
    this.boardTop = this.contentTop + 12;
    this.haul = new TrapHaul(opts.haul);
    this.bg = scene.add.image(BX, this.boardTop, this.bakeHaulBg()).setOrigin(0, 0);
    this.g = scene.add.graphics();
    this.itemLayer = scene.add.container(0, 0);
    this.gTop = scene.add.graphics();
    this.uiLayer = scene.add.container(0, 0);
    this.measureT = scene.add.text(0, 0, '', worldLabelStyle(14)).setOrigin(0.5, 1).setVisible(false);
    this.nameT = scene.add.text(0, 0, '', worldLabelStyle(13)).setOrigin(0.5, 1).setVisible(false);
    this.cardT = scene.add.text(BX + BW / 2, this.boardTop + BH / 2, '', {
      fontFamily: FONT, fontSize: '30px', color: '#ffffff', fontStyle: 'bold', stroke: '#0c1a26', strokeThickness: 8, align: 'center',
    }).setOrigin(0.5).setVisible(false);
    this.add([this.bg, this.g, this.itemLayer, this.gTop, this.uiLayer, this.measureT, this.nameT, this.cardT]);

    const hit = scene.add.rectangle(BX + BW / 2, this.boardTop + BH / 2, BW, BH, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
    hit.on('pointerdown', (p: Phaser.Input.Pointer) => this.onDown(p));
    hit.on('pointermove', (p: Phaser.Input.Pointer) => this.onMove(p));
    this.addAt(hit, this.list.indexOf(this.gTop));
    scene.input.on('pointerup', this.onUp, this);
    const kb = scene.input.keyboard;
    this.keyL = kb?.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT, false);
    this.keyR = kb?.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT, false);
    this.keyA = kb?.addKey(Phaser.Input.Keyboard.KeyCodes.A, false);
    this.keyD = kb?.addKey(Phaser.Input.Keyboard.KeyCodes.D, false);
    this.keyL?.on('down', this.strokeL, this); this.keyA?.on('down', this.strokeL, this);
    this.keyR?.on('down', this.strokeR, this); this.keyD?.on('down', this.strokeR, this);
    scene.events.on('update', this.tick, this);
    this.once('destroy', () => {
      scene.events.off('update', this.tick, this);
      scene.input.off('pointerup', this.onUp, this);
      this.keyL?.off('down', this.strokeL, this); this.keyA?.off('down', this.strokeL, this);
      this.keyR?.off('down', this.strokeR, this); this.keyD?.off('down', this.strokeR, this);
      if (!this.finished) this.closeEarly();
    });
    this.geoHaul();
    this.maybeTour('haul');
    this.draw();
    this.applyFix();
  }

  // ═══════════ 끝 ═══════════
  /** 끝나기 전에 닫았다 — 당기는 중이면 놓고(통발은 물에), 고르는 중이면 남은 것을 바다로 */
  private closeEarly(): void {
    this.finished = true;
    if (this.stage === 'haul') {
      this.onEnd({ outcome: 'quit', kept: [], released: [], wear01: this.haul.chafe01, rebait: null });
      return;
    }
    for (const it of this.items) if (it.where !== 'gone') this.released.push(it.ind);
    this.onEnd({ outcome: 'done', kept: this.kept.slice(), released: this.released.slice(), wear01: this.haul.chafe01, rebait: null });
  }

  private finish(r: TrapHaulResult): void {
    if (this.finished) return;
    this.finished = true;
    this.onEnd(r);
    this.requestClose();
  }

  // ═══════════ 가이드 ═══════════
  private maybeTour(kind: 'haul' | 'sort'): void {
    const id = `trap_${kind}_408`;
    if (!guideTipsEnabled() || tourSeen(id)) return;
    this.paused = true;
    GuideTour.request(this.scene, () => this.buildTour(id, kind), { preempt: true });
  }

  private buildTour(id: string, kind: 'haul' | 'sort'): TourOptions | null {
    if (!this.active || !this.scene) return null;
    const rectOf = (k: GeoKey): Phaser.Geom.Rectangle => {
      const r = this.geo[k] ?? { x: BX, y: this.boardTop, w: BW, h: BH };
      return this.localRect(r.x - 6, r.y - 6, r.w + 12, r.h + 12);
    };
    return {
      id,
      alive: () => this.active,
      anchor: () => this.localRect(0, 0, W, H),
      onDone: () => { this.paused = false; },
      steps: TOUR[kind].map(([text, k]) => ({ text, target: () => rectOf(k) })),
    };
  }

  // ═══════════ 입력 ═══════════
  private local(p: Phaser.Input.Pointer): { x: number; y: number } {
    return { x: p.x - this.x - BX, y: p.y - this.y - this.boardTop };
  }

  private onDown(p: Phaser.Input.Pointer): void {
    if (this.paused || this.finished) return;
    const l = this.local(p);
    this.lastPtrX = l.x;
    if (this.stage === 'haul') { this.stroke(p.rightButtonDown() ? 'R' : 'L'); return; }
    if (this.stage === 'sort' && p.leftButtonDown()) this.grab(l.x, l.y);
  }

  private onMove(p: Phaser.Input.Pointer): void {
    const l = this.local(p);
    if (this.stage === 'haul' && this.haul.snagged && !this.paused) {
      const dx = l.x - this.lastPtrX;
      if (Math.abs(dx) > 1) {
        if (this.haul.shake(dx)) { playSfx('work_step', { gain: 0.6, pitch: 1.3 }); this.burst(this.trapPos().x, this.trapPos().y, 0xd8d0c0, 8); }
      }
    }
    this.lastPtrX = l.x;
    if (this.drag) { this.drag.x = l.x - this.dragOff.x; this.drag.y = l.y - this.dragOff.y; }
  }

  private onUp = (p: Phaser.Input.Pointer): void => {
    if (!this.drag) return;
    const l = this.local(p);
    this.drop(this.drag, l.x, l.y);
    this.drag = null;
  };

  private strokeL(): void { if (this.stage === 'haul' && !this.paused) this.stroke('L'); }
  private strokeR(): void { if (this.stage === 'haul' && !this.paused) this.stroke('R'); }

  // ═══════════ 당기기 ═══════════
  private get pxPerM(): number {
    return Math.max(10, Math.min(34, (BW - QX - 70) / Math.max(4, this.opts.haul.distM)));
  }
  private get waterY(): number { return QUAY_TOP + Math.round((this.opts.haul.quayM ?? 2) * PX_PER_M_V); }
  /** 바닥 — 얕아도 물속이 보이게 하한 110px(실제 깊이는 고기 · 줄 길이에만 쓴다) */
  private get seabedY(): number { return Math.min(BH - 30, this.waterY + Math.max(110, Math.round(this.opts.haul.depthM * PX_PER_M_V))); }

  /** 통발이 지금 있는 자리(판 안) */
  private trapPos(): { x: number; y: number } {
    const h = this.haul;
    const nearX = QX + 18, lipY = QUAY_TOP + 2;
    if (h.phase === 'bottom') {
      const remain = Math.max(0, h.bottomM - h.inM);
      return { x: nearX + (remain + this.opts.haul.depthM * 0.5) * this.pxPerM, y: this.seabedY - 8 };
    }
    if (h.phase === 'water') {
      const u = (h.inM - h.bottomM) / h.waterM;
      const x0 = nearX + this.opts.haul.depthM * 0.5 * this.pxPerM;
      return { x: x0 + (nearX - x0) * u, y: this.seabedY - 8 + (this.waterY - (this.seabedY - 8)) * u };
    }
    const u = Math.min(1, (h.inM - h.bottomM - h.waterM) / h.airM);
    return { x: nearX, y: this.waterY + (lipY + 10 - this.waterY) * u };
  }

  private stroke(side: 'L' | 'R'): void {
    const h: TrapHaul = this.haul;
    if (h.phase === 'done' || h.phase === 'snapped') return;
    const before = h.phase;
    const r = h.stroke(side);
    this.lastSide = side;
    this.pullMs = 180;
    if (r.slipped) { playSfx('work_miss', { gain: 0.6 }); this.shakeMs = 120; }
    else if (r.snagged) { playSfx('deny', { gain: 0.5 }); this.shakeMs = 160; }
    else if (r.tooHeavy) { playSfx('work_miss', { gain: 0.5, pitch: 0.8 }); this.shakeMs = 100; }
    else { playSfx('trap_haul', { gain: 0.35, pitch: 0.9 + Math.random() * 0.2 }); const tp = this.trapPos(); if (this.haul.phase !== 'air') this.burst(tp.x, tp.y - 4, 0xbfe0ee, 3); }
    // 물 밖으로 나오는 순간 — 물보라 · 쏟아지는 물
    const now = h.phase as string;
    if (before === 'water' && now === 'air') { playSfx('plop', { gain: 0.9, pitch: 0.8 }); const tp = this.trapPos(); this.burst(tp.x, this.waterY, 0xdff0ff, 18); }
    if (now === 'done') { playSfx('forage_get', { gain: 0.6 }); this.endMs = 700; }
    if (now === 'snapped') { playSfx('deny', { gain: 0.9, pitch: 0.6 }); this.snapAt = 1; this.endMs = 1600; this.cardT.setText(t('줄이 끊어졌다')).setVisible(true); }
  }

  private geoHaul(): void {
    this.geo.hands = { x: BX + QX - 46, y: this.boardTop + QUAY_TOP - 34, w: 52, h: 40 };
    const tp = this.trapPos();
    this.geo.rope = { x: BX + QX, y: this.boardTop + QUAY_TOP, w: Math.max(40, tp.x - QX), h: Math.max(20, tp.y - QUAY_TOP) };
    this.geo.trap = { x: BX + tp.x - 16, y: this.boardTop + tp.y - 14, w: 32, h: 24 };
  }

  /** 당기기 판 바탕 — 하늘 · 물가 콘크리트 · 물(깊을수록 어둡고 디더) · 바닥(바위 · 모래 · 펄) */
  private bakeHaulBg(): string {
    const p = new Pix(BW, BH);
    const n = makeNoise(17);
    const wy = this.waterY, by = this.seabedY, bottom = this.opts.haul.bottom;
    for (let y = 0; y < BH; y++) for (let x = 0; x < BW; x++) {
      let c: number;
      if (x < QX && y >= QUAY_TOP) {
        // 물가 — 콘크리트 블록(줄눈 · 얼룩 · 물 닿는 아래는 젖어 어둡다)
        const v = fbm(n, x / 9, y / 9, 3);
        c = mix(0x8a8f92, 0x5d6266, v);
        if (y > wy) c = mix(c, 0x2e3a3c, 0.55);
        if ((y - QUAY_TOP) % 40 === 39 || (x + ((y - QUAY_TOP) / 40 | 0) * 37) % 74 === 73) c = mix(c, 0x3a3e40, 0.6);
        if (y === QUAY_TOP) c = 0xb4b8ba;
        if (x === QX - 1) c = 0x2a2e30;
      } else if (y < wy) {
        c = mix(0xbcd6e4, 0xe6eef0, y / wy);
      } else if (y < by + (bottom === 'reef' ? Math.round((n(x / 14, 3) - 0.5) * 26) : Math.round((n(x / 30, 7) - 0.5) * 6))) {
        // 물 — 깊을수록 어둡고 푸르다 · 2px 디더
        const d = (y - wy) / Math.max(1, by - wy);
        const base = mix(0x3c7c94, 0x123040, d);
        const dith = ((x >> 1) + (y >> 1)) % 2 === 0 && fbm(n, x / 40, y / 22, 2) > 0.62 ? 0.08 : 0;
        c = mix(base, 0x5ea6be, dith);
        if (y === wy) c = 0xdff0f6;
        else if (y === wy + 1 && (x % 11 < 5)) c = 0x9ccadc;
      } else {
        const v = fbm(n, x / 7, y / 7, 3);
        if (bottom === 'reef') c = mix(0x4a4844, 0x2a2826, v) ;
        else if (bottom === 'mud') c = mix(0x4a3a2a, 0x2e2418, v);
        else c = mix(0xb8a478, 0x8c7a56, v);
        if (bottom === 'sand' && ((x * 7 + y * 13) % 23 === 0)) c = 0xd8c8a0;
        if (bottom === 'reef' && v > 0.66) c = mix(c, 0x3a5a3a, 0.5);   // 바위 위 해조
      }
      p.put(x, y, c);
    }
    return bakeTex(this.scene, 'trap_haul_bg', p);
  }

  private drawHaul(): void {
    const g = this.g, gt = this.gTop, ox = BX, oy = this.boardTop;
    g.clear(); gt.clear();
    const h = this.haul;
    const tp = this.trapPos();
    const lipX = QX + 1, lipY = QUAY_TOP + 1;
    // 사람 — 물가에 쪼그려 앉아 줄을 번갈아 당긴다(당긴 손이 위로 · 몸이 살짝 젖혀진다) · 장갑이면 주황
    const glove = InventoryStore.wearingGloves;
    const skin = glove ? 0xd88a34 : 0xe8b48a, dark = glove ? 0x8a5018 : 0xa8704c;
    const lift = this.pullMs > 0 ? 6 : 0;
    const lean = this.pullMs > 0 ? -2 : 0;
    const fx = QX - 46, fy = QUAY_TOP;
    const sh = { x: fx + 8 + lean, y: fy - 40 };
    const hands = [
      { x: QX - 14, y: QUAY_TOP - 22 - (this.lastSide === 'L' ? lift : 0) },
      { x: QX - 28, y: QUAY_TOP - 12 - (this.lastSide === 'R' ? lift : 0) },
    ];
    this.drawFigure(g, ox, oy, fx, fy, sh, lean);
    // 줄 — 손 뒤쪽에서 손 둘을 지나 물가 모서리 · 통발로
    const ten = h.tensionKg / h.maxPullKg;
    const rc = ten > 1.3 ? 0xd84a3a : ten > 0.85 ? 0xe0a040 : 0xe8dcc0;
    const jx = h.jerk01 > 0.05 ? Math.round(Math.sin(this.time * 60) * 2 * h.jerk01) : 0;
    const snapped = h.phase === 'snapped';
    pxLine(g, ox + QX - 70, oy + QUAY_TOP - 6, ox + hands[1]!.x + 4, oy + hands[1]!.y + 4, 0xe8dcc0);
    pxLine(g, ox + hands[1]!.x + 4, oy + hands[1]!.y + 4, ox + hands[0]!.x + 4, oy + hands[0]!.y + 4, rc);
    pxLine(g, ox + hands[0]!.x + 4, oy + hands[0]!.y + 4, ox + lipX, oy + lipY, rc);
    if (!snapped) {
      // 물가에서 통발까지 — 팽팽하면 곧고, 움찔하면 떤다
      const mx = (lipX + tp.x) / 2 + jx, my = (lipY + tp.y) / 2 + (ten < 0.3 ? 8 : 0);
      pxLine(g, ox + lipX, oy + lipY, ox + mx, oy + my, rc);
      pxLine(g, ox + mx, oy + my, ox + tp.x, oy + tp.y - 6, rc);
    } else {
      // 끊어진 끝 — 물로 떨어지는 짧은 꼬리
      pxLine(g, ox + lipX, oy + lipY, ox + lipX + 10, oy + lipY + 24 + Math.min(40, this.snapAt * 30), 0xe8dcc0);
    }
    // 쓸린 줄 보풀 — 모서리에서 삐져나온 올
    const fray = Math.round(h.chafe01 * 10);
    g.fillStyle(0xf4ead0, 1);
    for (let i = 0; i < fray; i++) g.fillRect(ox + lipX + ((i * 5) % 7) - 3, oy + lipY + 1 + (i % 3), 1, 1 + (i % 2));
    // 팔(어깨 → 주먹) · 주먹(8 × 7)
    for (const hd of hands) this.thick(g, ox + sh.x, oy + sh.y, ox + hd.x + 3, oy + hd.y + 3, 2, 0x2a3a5a);
    for (const hd of hands) {
      const x = ox + hd.x, y = oy + hd.y;
      g.fillStyle(0x2a1a10, 1).fillRect(x - 1, y - 1, 9, 9);
      g.fillStyle(skin, 1).fillRect(x, y, 7, 7);
      g.fillStyle(dark, 1).fillRect(x, y + 5, 7, 2);
      g.fillStyle(dark, 1).fillRect(x + 2, y, 1, 5); g.fillRect(x + 4, y, 1, 5);
    }
    // 통발
    if (!snapped) this.drawTrapSide(gt, ox + tp.x, oy + tp.y, h.snagged);
    // 걸림 — 흔든 몫(통발 위 점 열 개)
    if (h.snagged) {
      for (let i = 0; i < 10; i++) {
        gt.fillStyle(i < h.shake01 * 10 ? 0xf2c040 : 0x3a3a3a, 1).fillRect(ox + tp.x - 15 + i * 3, oy + tp.y - 24, 2, 2);
      }
    }
    this.geoHaul();
  }

  /** 굵은 1px 선 — 선을 따라 반지름 r 원을 찍는다 */
  private thick(g: Phaser.GameObjects.Graphics, x0: number, y0: number, x1: number, y1: number, r: number, c: number): void {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
    g.fillStyle(c, 1);
    for (let i = 0; i <= n; i++) {
      const x = Math.round(x0 + (x1 - x0) * (i / n)), y = Math.round(y0 + (y1 - y0) * (i / n));
      g.fillRect(x - r, y - r + 1, r * 2, r * 2 - 1);
      g.fillRect(x - r + 1, y - r, r * 2 - 2, r * 2 + 1);
    }
  }

  /** 쪼그려 앉은 사람(옆모습 · 오른쪽 물을 본다) — 장화 · 굽힌 다리 · 기운 몸 · 머리 · 모자 */
  private drawFigure(g: Phaser.GameObjects.Graphics, ox: number, oy: number, fx: number, fy: number, sh: { x: number; y: number }, lean: number): void {
    const X = (v: number): number => ox + v, Y = (v: number): number => oy + v;
    const hip = { x: fx - 6 + lean, y: fy - 18 }, knee = { x: fx + 10, y: fy - 22 }, ankle = { x: fx + 6, y: fy - 4 };
    const knee2 = { x: fx + 4, y: fy - 20 }, ankle2 = { x: fx - 2, y: fy - 4 };
    // 뒷다리(어둡게) · 앞다리
    this.thick(g, X(hip.x), Y(hip.y), X(knee2.x), Y(knee2.y), 3, 0x1e2838);
    this.thick(g, X(knee2.x), Y(knee2.y), X(ankle2.x), Y(ankle2.y), 3, 0x1e2838);
    this.thick(g, X(hip.x), Y(hip.y), X(knee.x), Y(knee.y), 3, 0x2e3a52);
    this.thick(g, X(knee.x), Y(knee.y), X(ankle.x), Y(ankle.y), 3, 0x2e3a52);
    // 장화
    g.fillStyle(0x1a1410, 1).fillRect(X(ankle2.x - 4), Y(fy - 6), 9, 6).fillRect(X(ankle.x - 3), Y(fy - 6), 10, 6);
    g.fillStyle(0x3a3028, 1).fillRect(X(ankle.x - 2), Y(fy - 5), 8, 2);
    // 몸통(작업복) — 엉덩이에서 어깨로 앞으로 기운다
    this.thick(g, X(hip.x), Y(hip.y - 2), X(sh.x), Y(sh.y + 2), 5, 0x34507a);
    this.thick(g, X(hip.x + 1), Y(hip.y - 3), X(sh.x + 1), Y(sh.y + 1), 2, 0x4a6a98);
    // 머리 · 모자
    const hx = sh.x + 6, hy = sh.y - 9;
    g.fillStyle(0x2a1a10, 1).fillRect(X(hx - 5), Y(hy - 5), 11, 11);
    g.fillStyle(0xe8b48a, 1).fillRect(X(hx - 4), Y(hy - 4), 9, 9);
    g.fillStyle(0x2a1a10, 1).fillRect(X(hx + 2), Y(hy - 1), 1, 2);
    g.fillStyle(0xc84a3a, 1).fillRect(X(hx - 5), Y(hy - 6), 11, 4).fillRect(X(hx + 4), Y(hy - 3), 4, 1);
  }

  /** 옆에서 본 통발(26 × 16) — 그물 틀 · 걸리면 기운다 · 물 밖이면 안의 것 그림자 */
  private drawTrapSide(g: Phaser.GameObjects.Graphics, cx: number, cy: number, tilted: boolean): void {
    const octo = this.opts.spec.type === 'octopus_trap' && this.opts.spec.id.includes('earthen');
    const x0 = Math.round(cx) - 13, y0 = Math.round(cy) - 16 + (tilted ? 2 : 0);
    if (octo) {
      g.fillStyle(0x2a1810, 1).fillRect(x0 + 4, y0, 18, 16);
      g.fillStyle(0xa8643a, 1).fillRect(x0 + 5, y0 + 1, 16, 14);
      g.fillStyle(0xc88050, 1).fillRect(x0 + 6, y0 + 2, 5, 10);
      g.fillStyle(0x3a2010, 1).fillRect(x0 + 9, y0 + 1, 8, 2);
      return;
    }
    g.fillStyle(0x16221a, 1).fillRect(x0, y0, 26, 16);
    g.fillStyle(0x3a6a4a, 1).fillRect(x0 + 1, y0 + 1, 24, 14);
    g.fillStyle(0x16221a, 0.85);
    for (let x = x0 + 4; x < x0 + 25; x += 4) g.fillRect(x, y0 + 1, 1, 14);
    for (let y = y0 + 4; y < y0 + 15; y += 4) g.fillRect(x0 + 1, y, 24, 1);
    // 입구 깔때기
    g.fillStyle(0x16221a, 1).fillRect(x0 + 10, y0 + 5, 6, 6);
    g.fillStyle(0x7aa88a, 1).fillRect(x0 + 11, y0 + 6, 4, 4);
    // 물 밖 — 안에 든 것 그림자
    if (this.haul.phase === 'air' || this.haul.phase === 'done') {
      g.fillStyle(0x2a1c14, 0.9);
      const n = Math.min(6, this.opts.catch.length);
      for (let i = 0; i < n; i++) g.fillRect(x0 + 3 + i * 4, y0 + 10 - (i % 2) * 3, 3, 2);
      // 쏟아지는 물
      if (this.haul.phase === 'air') { g.fillStyle(0xcfe8f4, 0.9); for (let i = 0; i < 5; i++) g.fillRect(x0 + 3 + i * 5, y0 + 17 + ((this.time * 40 + i * 3) % 8), 1, 2); }
    }
  }

  // ═══════════ 고르기 ═══════════
  private beginSort(): void {
    this.stage = 'sort';
    this.setTitle(t(STAGE_TITLE.sort));
    this.bg.setTexture(this.bakeSortBg());
    this.cardT.setVisible(false);
    this.items = [];
    const rng = this.seeded(this.opts.catch.length * 977 + 13);
    for (const ind of this.opts.catch) {
      const key = catchTexKey(this.scene, ind);
      const img = key ? this.scene.add.image(0, 0, key) : null;
      const w = img ? img.width : 24, h = img ? img.height : 16;
      const x = TRAP.x + 20 + w / 2 + rng() * Math.max(1, TRAP.w - 40 - w);
      const y = TRAP.y + 24 + h / 2 + rng() * Math.max(1, TRAP.h - 44 - h);
      if (img) { img.setFlipX(rng() < 0.5); this.itemLayer.add(img); }
      this.items.push({ ind, img, x, y, home: { x, y }, where: 'trap', w, h, bitTried: false, wig: rng() * 6 });
    }
    this.geo.ruler = { x: BX + RULER.x, y: this.boardTop + RULER.y, w: RULER.w, h: RULER.h };
    this.geo.sea = { x: BX + SEA.x, y: this.boardTop + 40, w: SEA.w, h: BH - 80 };
    this.geo.bucket = { x: BX + BUCKET.x, y: this.boardTop + BUCKET.y, w: BUCKET.w, h: BUCKET.h };
    const first = this.items[0];
    this.geo.item = first ? { x: BX + first.x - first.w / 2, y: this.boardTop + first.y - first.h / 2, w: first.w, h: first.h } : { x: BX + TRAP.x, y: this.boardTop + TRAP.y, w: TRAP.w, h: TRAP.h };
    if (this.items.length === 0) { this.cardT.setText(t('빈 통발')).setVisible(true); this.endMs = 1200; return; }
    this.maybeTour('sort');
  }

  private seeded(seed: number): () => number {
    let s = seed >>> 0;
    return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }

  /** 고르기 판 바탕 — 물가 바닥(콘크리트) · 왼쪽 바다 띠 · 열린 통발 그물 · 자 · 통 */
  private bakeSortBg(): string {
    const p = new Pix(BW, BH);
    const n = makeNoise(29);
    for (let y = 0; y < BH; y++) for (let x = 0; x < BW; x++) {
      let c = mix(0x9a9c98, 0x74766f, fbm(n, x / 11, y / 11, 3));
      if (x < SEA.w) {
        const v = fbm(n, x / 18 + this.time * 0, y / 10, 2);
        c = mix(0x24607a, 0x3c8aa6, v);
        if ((y + (x >> 2)) % 17 === 0 && v > 0.5) c = 0xbfe0ee;
        if (x === SEA.w - 1) c = 0x2a2e30;
        if (x === SEA.w - 2) c = 0xc8cccc;
      }
      p.put(x, y, c);
    }
    // 열린 통발 — 그물 바닥(초록 실 격자) · 굵은 틀 · 위로 젖힌 문
    const T = TRAP;
    p.rect(T.x - 2, T.y - 2, T.w + 4, T.h + 4, 0x16221a);
    for (let y = T.y; y < T.y + T.h; y++) for (let x = T.x; x < T.x + T.w; x++) {
      const mesh = (x - T.x) % 8 === 0 || (y - T.y) % 8 === 0;
      p.put(x, y, mesh ? 0x2e5a3e : mix(0x6a6c66, 0x585a54, fbm(n, x / 7, y / 7, 2)));
    }
    p.rect(T.x, T.y - 24, T.w, 20, 0x16221a);
    for (let y = T.y - 23; y < T.y - 5; y++) for (let x = T.x + 1; x < T.x + T.w - 1; x++) if ((x - T.x) % 8 === 0 || (y - T.y) % 6 === 0) p.put(x, y, 0x4a7a5a);
    // 자 — 나무 자(눈금 1cm = 12px · 5cm마다 길게)
    const R = RULER;
    p.rect(R.x - 1, R.y - 1, R.w + 2, R.h + 2, 0x3a2410);
    for (let y = R.y; y < R.y + R.h; y++) for (let x = R.x; x < R.x + R.w; x++) p.put(x, y, mix(0xd8b47a, 0xc49a5c, fbm(n, x / 30, y / 4, 2)));
    for (let cm = 0; cm * CM_PX <= R.w - 2; cm++) {
      const x = R.x + 2 + cm * CM_PX, len = cm % 10 === 0 ? 14 : cm % 5 === 0 ? 10 : 6;
      p.rect(x, R.y, 1, len, 0x3a2410);
    }
    // 통 — 위에서 본 파란 통(물 담김)
    const B = BUCKET, cx = B.x + B.w / 2, cy = B.y + B.h / 2, rO = B.w / 2, rI = rO - 7;
    for (let y = B.y; y < B.y + B.h; y++) for (let x = B.x; x < B.x + B.w; x++) {
      const r = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      if (r > rO) continue;
      if (r > rO - 1.2) p.put(x, y, 0x10202c);
      else if (r > rI) p.put(x, y, r > rO - 3 ? 0x6c9ab8 : 0x3d6e8f);
      else p.put(x, y, mix(0x2a5a72, 0x4a8aa6, fbm(n, x / 9, y / 9, 2)));
    }
    return bakeTex(this.scene, 'trap_sort_bg', p);
  }

  private itemAt(x: number, y: number): SortItem | null {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i]!;
      if (it.where === 'gone') continue;
      if (Math.abs(x - it.x) <= it.w / 2 + 2 && Math.abs(y - it.y) <= it.h / 2 + 2) return it;
    }
    return null;
  }

  private grab(x: number, y: number): void {
    const it = this.itemAt(x, y);
    if (!it) return;
    // 맨손 — 게 집게 · 성게 가시(처음 집을 때 한 번)
    if (!it.bitTried && !it.ind.isFishSpecies) {
      it.bitTried = true;
      const c = getCreatureById(it.ind.creatureId);
      if (c) {
        const inj = forageInjuryRoll(c, 'hand', InventoryStore.wearingGloves, Math.random, GameState.skillMult('hand_injury'));
        if (inj.injured) {
          if (inj.status) GameState.rollStatus(inj.status, 1);
          this.shakeMs = 220;
          playSfx('deny', { gain: 0.7, pitch: 1.4 });
          this.flashName(it, c.category === 'crustacean' ? '집게에 물렸다' : '가시에 찔렸다');
          if (inj.dropped) return;
        }
      }
    }
    this.drag = it;
    this.dragOff = { x: x - it.x, y: y - it.y };
    if (this.measured === it) this.measured = null;
    it.where = 'trap';
    playSfx('item_move', { gain: 0.5 });
    // 끌고 있는 것을 맨 위로
    if (it.img) this.itemLayer.bringToTop(it.img);
  }

  private drop(it: SortItem, x: number, y: number): void {
    if (inRect(x, y, SEA)) { this.sendTo(it, 'sea'); return; }
    if (Math.hypot(x - (BUCKET.x + BUCKET.w / 2), y - (BUCKET.y + BUCKET.h / 2)) <= BUCKET.w / 2 + 10) { this.sendTo(it, 'bucket'); return; }
    if (inRect(x, y, { x: RULER.x - 10, y: RULER.y - 40, w: RULER.w + 20, h: RULER.h + 50 })) {
      // 자에 댄다 — 꼬리를 0에 맞춰 눕힌다
      if (this.measured && this.measured !== it) { const m = this.measured; m.x = m.home.x; m.y = m.home.y; m.where = 'trap'; }
      it.where = 'ruler';
      it.x = RULER.x + 2 + it.w / 2;
      it.y = RULER.y - it.h / 2 - 1;
      this.measured = it;
      playSfx('item_move', { gain: 0.4, pitch: 0.8 });
      return;
    }
    // 그 밖 — 놓은 자리가 통발 안이면 거기, 아니면 제자리
    if (inRect(x, y, TRAP)) { it.home = { x: it.x, y: it.y }; return; }
    it.x = it.home.x; it.y = it.home.y;
  }

  private sendTo(it: SortItem, to: 'sea' | 'bucket'): void {
    it.where = 'gone';
    if (this.measured === it) this.measured = null;
    it.img?.setVisible(false);
    if (to === 'sea') { this.released.push(it.ind); playSfx('plop', { gain: 0.7 }); this.burst(it.x, it.y, 0xdff0ff, 14); }
    else { this.kept.push(it.ind); playSfx('cooler_in', { gain: 0.6 }); this.burst(it.x, it.y, 0xbfe0ee, 8); }
    if (this.items.every((i) => i.where === 'gone')) this.endMs = 500;
  }

  private flashName(it: SortItem, msg: string): void {
    this.nameT.setText(t(msg)).setPosition(BX + it.x, this.boardTop + it.y - it.h / 2 - 4).setVisible(true);
    this.scene.time.delayedCall(900, () => { if (this.active) this.nameT.setVisible(false); });
  }

  private drawSort(): void {
    const g = this.g, gt = this.gTop, ox = BX, oy = this.boardTop;
    g.clear(); gt.clear();
    for (const it of this.items) {
      if (!it.img) continue;
      const live = it.where === 'trap' && this.drag !== it ? Math.round(Math.sin(this.time * 6 + it.wig) * it.ind.lively) : 0;
      it.img.setPosition(Math.round(ox + it.x + live), Math.round(oy + it.y));
      it.img.setVisible(it.where !== 'gone');
      // 알밴 암컷 — 배 밑으로 비어져 나온 주황 알 덩이(둥근 덩이 · 점무늬 · 짙은 테)
      if (it.ind.berried && it.where !== 'gone') {
        const cx = Math.round(ox + it.x + live), cy = Math.round(oy + it.y + it.h * 0.22);
        for (let y = -4; y <= 4; y++) for (let x = -7; x <= 7; x++) {
          const r = (x * x) / 49 + (y * y) / 16;
          if (r > 1) continue;
          gt.fillStyle(r > 0.7 ? 0x6a2a0a : (x + y) % 2 === 0 ? 0xf49a3a : 0xd8641c, 1).fillRect(cx + x, cy + y, 1, 1);
        }
      }
    }
    // 잰 것 — 끝 자리 황동 눈금 · 크기 글 · 그 생물의 법정 크기(붉은 눈금)
    const m = this.measured;
    if (m) {
      const endX = ox + RULER.x + 2 + Math.round(m.ind.sizeCm * CM_PX);
      gt.fillStyle(0xf2c040, 1).fillRect(endX, oy + RULER.y - 4, 1, RULER.h + 4);
      gt.fillStyle(0x2a1a0a, 1).fillRect(endX + 1, oy + RULER.y - 4, 1, RULER.h + 4);
      const legal = m.ind.isFishSpecies
        ? resolveLegal(FISH_DATABASE.find((f) => f.id === m.ind.creatureId) ?? {}, this.opts.regionId).minLegalSizeCm
        : resolveLegal(getCreatureById(m.ind.creatureId) ?? {}, this.opts.regionId).minLegalSizeCm;
      if (legal > 0) {
        const lx = ox + RULER.x + 2 + Math.round(legal * CM_PX);
        gt.fillStyle(0xd83a2a, 1).fillRect(lx, oy + RULER.y + RULER.h - 10, 2, 12);
      }
      this.measureT.setText(`${m.ind.nameKo}  ${m.ind.sizeCm}cm`).setPosition(endX, oy + RULER.y - 8).setVisible(true);
    } else this.measureT.setVisible(false);
    // 끌고 있는 것 이름
    if (this.drag) this.nameT.setText(this.drag.ind.nameKo).setPosition(ox + this.drag.x, oy + this.drag.y - this.drag.h / 2 - 4).setVisible(true);
    else if (!this.nameT.text.includes('물렸') && !this.nameT.text.includes('찔렸')) this.nameT.setVisible(false);
  }

  // ═══════════ 미끼 갈기 ═══════════
  private beginBait(): void {
    this.stage = 'bait';
    this.setTitle(t(STAGE_TITLE.bait));
    this.g.clear(); this.gTop.clear();
    this.measureT.setVisible(false); this.nameT.setVisible(false);
    this.cardT.setVisible(false);
    this.uiLayer.removeAll(true);
    const sc = this.scene;
    const baits = trapBaits().slice(0, 6);
    const cw = 120, ch = 108, gap = 14;
    const x0 = BX + Math.round((BW - (baits.length * cw + (baits.length - 1) * gap)) / 2), y0 = this.boardTop + 70;
    const cards: Phaser.GameObjects.Rectangle[] = [];
    baits.forEach((b, i) => {
      const x = x0 + i * (cw + gap);
      const bg = sc.add.rectangle(x, y0, cw, ch, 0x1f2a2e, 0.95).setOrigin(0, 0).setStrokeStyle(1, 0x3a4a52).setInteractive({ useHandCursor: true });
      const ik = b.iconTexture ? fishIconKey(b.iconTexture) : '';
      const icon = ik && sc.textures.exists(ik) ? sc.add.image(x + cw / 2, y0 + 44, ik) : null;
      const name = sc.add.text(x + cw / 2, y0 + ch - 8, b.name, { fontFamily: FONT, fontSize: '12px', color: '#f0ece1', align: 'center', wordWrap: { width: cw - 10 } }).setOrigin(0.5, 1);
      const qty = sc.add.text(x + cw - 6, y0 + 4, `×${b.qty}`, { fontFamily: FONT, fontSize: '11px', color: '#dcd8ce' }).setOrigin(1, 0);
      bg.on('pointerdown', () => {
        this.pickedBait = b;
        for (const c of cards) c.setStrokeStyle(1, 0x3a4a52);
        bg.setStrokeStyle(2, 0xe5a93b);
        playSfx('item_move', { gain: 0.5 });
        rethrow.setAlpha(1);
      });
      cards.push(bg);
      this.uiLayer.add([bg, ...(icon ? [icon] : []), name, qty]);
    });
    const by = this.boardTop + BH - 70;
    const mkBtn = (x: number, label: string, onClick: () => void): Phaser.GameObjects.Container => {
      const c = sc.add.container(x, by);
      const r = sc.add.rectangle(0, 0, 180, 40, 0x2a3a42, 1).setStrokeStyle(1, 0xc8963c).setInteractive({ useHandCursor: true });
      const tx = sc.add.text(0, 0, t(label), { fontFamily: FONT, fontSize: '16px', color: '#fff6e0', fontStyle: 'bold' }).setOrigin(0.5);
      r.on('pointerdown', onClick);
      c.add([r, tx]);
      this.uiLayer.add(c);
      return c;
    };
    const rethrow = mkBtn(BX + BW / 2 - 110, '다시 던지기', () => {
      if (!this.pickedBait) { playSfx('deny', { gain: 0.5 }); return; }
      this.finish({ outcome: 'done', kept: this.kept.slice(), released: this.released.slice(), wear01: this.haul.chafe01, rebait: this.pickedBait });
    });
    rethrow.setAlpha(this.pickedBait ? 1 : 0.4);
    mkBtn(BX + BW / 2 + 110, '거두기', () => {
      this.finish({ outcome: 'done', kept: this.kept.slice(), released: this.released.slice(), wear01: this.haul.chafe01, rebait: null });
    });
    if (baits.length === 0) rethrow.setVisible(false);
    this.bg.setTexture(this.bakeBaitBg());
    this.applyFix();
  }

  private bakeBaitBg(): string {
    const p = new Pix(BW, BH);
    const n = makeNoise(41);
    for (let y = 0; y < BH; y++) for (let x = 0; x < BW; x++) p.put(x, y, mix(0x9a9c98, 0x74766f, fbm(n, x / 11, y / 11, 3)));
    return bakeTex(this.scene, 'trap_bait_bg', p);
  }

  // ═══════════ 틱 ═══════════
  private burst(x: number, y: number, c: number, n: number): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = 20 + Math.random() * 60;
      this.motes.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, life: 0.5 + Math.random() * 0.4, c });
    }
  }

  private tick(_t: number, deltaMs: number): void {
    if (!this.active) return;
    const dt = Math.min(0.05, deltaMs / 1000);
    this.time += dt;
    if (this.pullMs > 0) this.pullMs -= deltaMs;
    if (this.shakeMs > 0) { this.shakeMs -= deltaMs; this.bg.x = BX + (this.shakeMs > 0 ? Math.round(Math.sin(this.time * 80) * 2) : 0); }
    if (!this.paused && this.stage === 'haul') this.haul.tick(dt);
    if (this.snapAt > 0) this.snapAt += dt;
    if (this.endMs > 0) {
      this.endMs -= deltaMs;
      if (this.endMs <= 0) {
        if (this.stage === 'haul' && this.haul.phase === 'snapped') { this.finish({ outcome: 'snapped', kept: [], released: [], wear01: 1, rebait: null }); return; }
        if (this.stage === 'haul') this.beginSort();
        else if (this.stage === 'sort') this.beginBait();
      }
    }
    if (this.stage === 'haul') this.drawHaul();
    else if (this.stage === 'sort') this.drawSort();
    else this.gTop.clear();
    // 물방울 · 물보라
    const gt = this.gTop;
    for (let i = this.motes.length - 1; i >= 0; i--) {
      const m = this.motes[i]!;
      m.life -= dt;
      if (m.life <= 0) { this.motes.splice(i, 1); continue; }
      m.vy += 220 * dt; m.x += m.vx * dt; m.y += m.vy * dt;
      gt.fillStyle(m.c, Math.min(1, m.life * 2)).fillRect(Math.round(BX + m.x), Math.round(this.boardTop + m.y), 1, 1);
    }
  }

  private draw(): void { this.drawHaul(); }

  // ═══════════ 하네스 ═══════════
  get haulState(): TrapHaul { return this.haul; }
  get stageName(): Stage { return this.stage; }
  get sortItems(): readonly SortItem[] { return this.items; }
  /** dev · 하네스 — 한 마리를 곧장 바다 · 통 · 자로 */
  devSend(idx: number, to: 'sea' | 'bucket' | 'ruler'): void {
    const it = this.items[idx];
    if (!it) return;
    if (to === 'ruler') this.drop(it, RULER.x + 40, RULER.y + 4);
    else this.sendTo(it, to);
  }
  devStroke(side: 'L' | 'R'): void { this.stroke(side); }
  devPickBait(i: number): void { const b = trapBaits()[i]; if (b) this.pickedBait = b; }
  devFinish(rethrow: boolean): void {
    this.finish({ outcome: 'done', kept: this.kept.slice(), released: this.released.slice(), wear01: this.haul.chafe01, rebait: rethrow ? this.pickedBait : null });
  }
}
