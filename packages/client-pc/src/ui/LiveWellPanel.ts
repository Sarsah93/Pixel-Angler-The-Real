/**
 * @file LiveWellPanel.ts
 * @description 410 살림 창 — 물 채운 살림 바칸 · 물에 담가 둔 망태기 속을 3D로 들여다본다(사용자 확정 시안 `docs/mockups/live_well_preview.html`).
 *
 * 3D(`fp3d/liveWell3d.mjs`)는 1px 그대로 옮긴다. 산소 · 수온 · 기력은 그림(물방울 · 온도계 · 칸 밑 막대)으로 보인다.
 *  - 끌면 돌고, 고기를 누르면 집어 올린다(팔팔한 놈은 손을 빠져나간다). 아래 칸을 눌러도 집는다
 *  - 집은 것은 가방 · 쿨러 · 다른 통으로 옮기거나 놓아준다. ESC는 도로 넣기
 *  - 바칸: 물 갈기(두레박 + 물가) · 기포기(가진 사람만) · 뚜껑 / 살림망: 들어 올리기 · 줄 내리기 · 거두기 / 410(5) 발치에 매단 통발: 거두기
 */

import Phaser from 'phaser';
import {
  blindSideStain, LIVE_WELLS, liveAirMinutes, liveCount, liveOxygenNeed, liveTraitsOf, oxygenSaturation, particle, type LiveBody,
} from '@tra/core';
import { DraggablePanel } from './DraggablePanel.js';
import { GAME_WIDTH, GAME_HEIGHT } from '../PhaserConfig.js';
import { t } from '../i18n/I18n.js';
import { GuideTour, guideTipsEnabled, tourSeen, type TourStep } from './GuideTour.js';
import { ItemDetailPanel } from './ItemDetailPanel.js';
import { createItemIcon } from './ItemIcon.js';
import { playSfx } from '../audio/SfxBank.js';
import { playRelease } from '../audio/Sfx.js';
import { CoolerStore } from '../store/CoolerStore.js';
import { InventoryStore } from '../store/InventoryStore.js';
import { TitleStore } from '../store/TitleStore.js';
import { LiveWellStore, liveEnvOf, type LiveWell } from '../store/LiveWellStore.js';
import { catchToItem, creatureIdOf, isFishId, liveTargets } from '../store/CatchTransfer.js';
import { TideForecastStore } from '../store/TideForecastStore.js';
import { resolveFishTexture } from '../data/FishTextures.js';
import { textureArtReader } from '../fp3d/textureArt.js';
import type { LiveWell3d, LiveWellSpecies } from '../fp3d/liveWell3d.mjs';
import { worldLabelStyle } from './WorldLabel.js';

const FONT = '"Noto Sans KR", sans-serif';
const VW = 400, VH = 250, VX = 10, W = VW + VX * 2;
const CELL = 32, CELL_GAP = 1.5, BTN_H = 28;
const H = 32 + 6 + VH + 8 + CELL + 8 + 8 + BTN_H + 10;
const TEX = 'live_well_view';
/** 이보다 얕으면 매단 통발이 바닥에 선다(m) */
const STAND_DEPTH_M = 0.95;

export interface LiveWellPanelConfig {
  kind: 'bakkan' | 'net' | 'trap';
  /** 매단 통발 — 어느 것인가 */
  trapId?: string;
  /** 두레박으로 물을 뜰 수 있는 물가인가 */
  nearSea: () => boolean;
  /** 망태기 — 지금 그 자리 수심(m) */
  netDepthM?: () => number;
  /** 살림망 · 매단 통발을 거둔다(가방에 돌려주는 일은 부르는 쪽) */
  onUnhang?: () => void;
  onClose: () => void;
}

const DROP = ['....#....', '...#o#...', '...#o#...', '..#owo#..', '.#owooo#.', '.#owooo#.', '.#ooooo#.', '..#ooo#..', '...###...'];
const THERMO = ['...###...', '..#w.w#..', '..#wrw#..', '..#wrw#..', '..#wrw#..', '..#wrw#..', '.#wrrrw#.', '.#rrrrr#.', '.#wrrrw#.', '..#####..'];
const PAL: Readonly<Record<string, number>> = { '#': 0x0c1013, o: 0x5ab0e0, w: 0xe8f6ff, r: 0xd8583c };

export class LiveWellPanel extends DraggablePanel {
  private api: LiveWell3d | null = null;
  private readonly vy: number;
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly flash: Phaser.GameObjects.Text;
  private readonly tag: Phaser.GameObjects.Text;
  private readonly airText: Phaser.GameObjects.Text;
  private readonly cells: Phaser.GameObjects.Container;
  private readonly buttons: Phaser.GameObjects.Container;
  private child?: Phaser.GameObjects.Container;
  private readonly shown = new Set<string>();
  private drag: { x: number; y: number; moved: number } | null = null;
  private hover: string | null = null;
  private flashMs = 0;
  private slowMs = 0;
  private sig = '';
  /** 지금 물살 0 ~ 1 */
  private flow = 0;
  private slips = 0;
  private noGl = false;
  /** 3D를 못 쓰는 기기에서 고른 칸 */
  private picked: string | null = null;
  private readonly onMove = (p: Phaser.Input.Pointer): void => this.pointerMove(p);
  private readonly onUp = (p: Phaser.Input.Pointer): void => this.pointerUp(p);
  private readonly onWheel = (p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number): void => { if (this.inView(p)) this.api?.zoom(Math.exp(dy * 0.001)); };
  private readonly onTick = (_t: number, d: number): void => this.tick(d);

  constructor(scene: Phaser.Scene, private readonly cfg: LiveWellPanelConfig) {
    super(scene, { x: Math.round((GAME_WIDTH - W) / 2), y: Math.round((GAME_HEIGHT - H) / 2) - 16, width: W, height: H, title: cfg.kind === 'net' ? '살림망' : cfg.kind === 'trap' ? '매단 통발' : '살림통', onClose: cfg.onClose, dim: false, depth: 800 });
    this.vy = this.contentTop + 6;
    const tex = scene.textures.exists(TEX) ? scene.textures.get(TEX) as Phaser.Textures.CanvasTexture : scene.textures.createCanvas(TEX, VW, VH);
    if (tex) { const c = tex.getContext(); c.fillStyle = '#1b2328'; c.fillRect(0, 0, VW, VH); tex.refresh(); }
    const view = scene.add.image(VX, this.vy, TEX).setOrigin(0, 0);
    const zone = scene.add.zone(VX, this.vy, VW, VH).setOrigin(0, 0).setInteractive({ useHandCursor: true });
    zone.on('pointerdown', (p: Phaser.Input.Pointer) => { this.drag = { x: p.x, y: p.y, moved: 0 }; });
    this.g = scene.add.graphics();
    this.flash = scene.add.text(VX + VW / 2, this.vy + 12, '', worldLabelStyle(14)).setOrigin(0.5, 0).setVisible(false);
    this.tag = scene.add.text(0, 0, '', worldLabelStyle(12)).setOrigin(0.5, 1).setVisible(false);
    this.airText = scene.add.text(VX + 34, this.vy + 76, '', worldLabelStyle(11)).setOrigin(0.5, 0);
    this.cells = scene.add.container(0, this.vy + VH + 8);
    this.buttons = scene.add.container(0, H - BTN_H - 10);
    this.add([view, zone, this.g, this.airText, this.tag, this.flash, this.cells, this.buttons]);
    LiveWellStore.watching = cfg.kind === 'bakkan';
    LiveWellStore.openTrap = cfg.trapId ?? null;
    LiveWellStore.sync(); LiveWellStore.takeEvents();
    scene.input.on('pointermove', this.onMove);
    scene.input.on('pointerup', this.onUp);
    scene.input.on('wheel', this.onWheel);
    scene.events.on('update', this.onTick);
    this.refresh();
    void this.boot();
  }

  private get well(): LiveWell | null { return this.cfg.kind === 'net' ? LiveWellStore.net : this.cfg.kind === 'trap' ? LiveWellStore.traps.get(this.cfg.trapId ?? '') ?? null : LiveWellStore.bakkan; }
  /** 3D 그릇의 모양 — 뜸 달린 망 · 통발은 묶은 자리대로(얕으면 바닥에 선다) */
  private get form(): 'float' | 'hang' | 'rock' | 'raft' | 'stand' | null {
    const w = this.well; if (!w || this.cfg.kind === 'bakkan') return null;
    if (this.cfg.kind === 'net') return w.state.kind === 'float' ? 'float' : null;
    const tie = w.state.tie ?? 'quay';
    return tie === 'raft' ? 'raft' : tie === 'shore' || (w.hung?.depthM ?? 9) < STAND_DEPTH_M ? 'stand' : tie === 'rock' ? 'rock' : 'hang';
  }
  private get heldId(): string | null { return this.api?.holding ?? this.picked; }

  private async boot(): Promise<void> {
    try {
      const [THREE, mod] = await Promise.all([import('three'), import('../fp3d/liveWell3d.mjs')]);
      if (!this.active) return;
      this.api = mod.createLiveWell3d({ THREE, w: VW, h: VH, kind: this.cfg.kind, form: this.form, artOf: textureArtReader(this.scene), traitsOf: liveTraitsOf });
      const S = this.well?.state;
      if (S) this.api.SP.waterY = S.filled ? this.api.SP.full * (this.cfg.kind === 'net' ? S.depth : 1) : 0;
      this.maybeTour();
    } catch { this.noGl = true; this.say('그림을 그릴 수 없다', 1600); }
  }

  private speciesOf(b: LiveBody): LiveWellSpecies {
    const f = this.well?.cargo[b.uid], id = creatureIdOf(b.id), isFish = isFishId(b.id), sex = f?.sex ?? 'F';
    return { id, isFish, sex, flat: !!liveTraitsOf(b.id).flat, art: isFish ? resolveFishTexture(b.id, f?.lengthCm ?? b.cm, sex) ?? `fish_${b.id}` : `forage_${id}`, stain: f ? blindSideStain(f) : 0 };
  }

  // ═══════════ 매 틀 ═══════════
  private tick(ms: number): void {
    if (!this.active) return;
    if (this.flashMs > 0 && (this.flashMs -= ms) <= 0) this.flash.setVisible(false);
    const w = this.well; if (!w) return;
    if ((this.slowMs -= ms) <= 0) {
      this.slowMs = 250;
      LiveWellStore.sync();
      const spot = this.cfg.kind === 'net' ? LiveWellStore.net : w.hung;
      this.flow = spot ? TideForecastStore.flowFor(spot.dataRegion).flow01 : 0;
      const [note] = LiveWellStore.takeNotes(); if (note) this.say(note, 2200);
      for (const e of LiveWellStore.takeEvents()) if (e.type === 'ink') { this.api?.ink(e.uid); this.say('먹물을 뿜었다'); }
      this.refresh();
    }
    if (!this.api) return;
    const S = w.state;
    for (const b of S.bodies) if (!this.shown.has(b.uid)) { this.shown.add(b.uid); this.api.add(b, this.speciesOf(b)); }
    for (const id of this.shown) if (!S.bodies.some((b) => b.uid === id)) { this.shown.delete(id); this.api.remove(id); }
    const env = liveEnvOf(this.cfg.kind === 'net' ? LiveWellStore.net!.regionId : LiveWellStore.currentRegion());
    if (this.api.render(Math.min(0.1, ms / 1000), { ...S, ...env, open: LIVE_WELLS[S.kind].open, flow: this.flow, dry: !S.filled, aerator: this.hasAerator })) {
      const tex = this.scene.textures.get(TEX) as Phaser.Textures.CanvasTexture;
      tex.getContext().drawImage(this.api.canvas, 0, 0); tex.refresh();
    }
    const at = !this.heldId && this.hover ? this.api.screenOf(this.hover) : null, body = at && LiveWellStore.body(w, this.hover!);
    this.tag.setVisible(!!body);
    if (at && body) this.tag.setText(this.nameOf(body)).setPosition(VX + Phaser.Math.Clamp(at.x, 50, VW - 50), this.vy + Math.max(22, at.y - 12));
  }

  private nameOf(b: LiveBody): string { const f = this.well?.cargo[b.uid]; return f ? `${t(f.nameKo)} ${f.lengthCm}cm` : ''; }
  private get hasAerator(): boolean { return !!InventoryStore.find('inv_aerator'); }
  private say(s: string, ms = 1500): void { this.flash.setText(t(s)).setVisible(true); this.flashMs = ms; }

  // ═══════════ 막대 · 칸 · 단추 ═══════════
  /** 산소 · 수온 막대와 칸 밑 기력 줄은 자주, 칸 · 단추는 바뀔 때만 */
  private refresh(): void {
    const w = this.well; if (!w) return;
    this.drawGauges(w);
    const S = w.state, held = this.heldId;
    const sig = [S.filled, S.bubbler, S.lid, LiveWellStore.netLifted, held, this.hasAerator, liveTargets().length, ...S.bodies.map((b) => `${b.uid}${b.dead}${b.eaten}`)].join('|');
    if (sig === this.sig) return;
    this.sig = sig;
    this.buildCells(w); this.buildButtons(w);
    this.applyFix();
  }

  private drawGauges(w: LiveWell): void {
    const S = w.state, g = this.g, x0 = VX + 8, y0 = this.vy + 8;
    g.clear();
    const px = (rows: string[], x: number, y: number): void => rows.forEach((r, j) => [...r].forEach((c, i) => { const col = PAL[c]; if (col != null) g.fillStyle(col, 1).fillRect(x + i, y + j, 1, 1); }));
    const bar = (x: number, k: number, col: number, mark: number | null): void => {
      g.fillStyle(0x0c1013, 1).fillRect(x, y0 + 14, 9, 50).fillStyle(0x39464d, 1).fillRect(x + 1, y0 + 15, 7, 48);
      const h = Math.round(48 * Phaser.Math.Clamp(k, 0, 1));
      g.fillStyle(col, 1).fillRect(x + 1, y0 + 63 - h, 7, h).fillStyle(0xffffff, 0.35).fillRect(x + 2, y0 + 63 - h, 1, h);
      if (mark != null) g.fillStyle(0xf0d28a, 1).fillRect(x - 2, y0 + 63 - Math.round(48 * Phaser.Math.Clamp(mark, 0, 1)), 13, 1);
    };
    if (S.filled) {
      const need = liveOxygenNeed(S), top = oxygenSaturation(10), T = S.bodies.filter((b) => !b.dead).map((b) => liveTraitsOf(b.id));
      const hot = Math.min(99, ...T.map((q) => q.hot)), cold = Math.max(-9, ...T.map((q) => q.cold));
      px(DROP, x0 + 4, y0 + 3); bar(x0 + 4, S.o2 / top, S.o2 > need * 1.5 ? 0x5ab0e0 : S.o2 > need ? 0xe0b040 : 0xd8583c, need ? need / top : null);
      px(THERMO, x0 + 30, y0 + 2); bar(x0 + 30, S.tempC / 35, S.tempC > hot || S.tempC < cold ? 0xd8583c : S.tempC > hot - 3 ? 0xe0b040 : 0x7cc08a, hot < 99 ? hot / 35 : null);
      const min = liveAirMinutes(S);
      this.airText.setX(x0 + 8).setText(min < 60 ? `${min}분` : '');
    } else this.airText.setText('');
    // 칸 밑 기력
    this.cellBars(w);
  }
  private cellBars(w: LiveWell): void {
    const y = this.vy + VH + 8 + CELL + 2;
    w.state.bodies.filter((b) => !b.eaten).forEach((b, i) => {
      const x = this.cellX(i), v = b.vigor / 100;
      this.g.fillStyle(0x14181b, 1).fillRect(x, y, CELL, 4);
      if (!b.dead) this.g.fillStyle(b.vigor > 60 ? 0x6ac46a : b.vigor > 30 ? 0xe0b040 : 0xd8583c, 1).fillRect(x + 1, y + 1, Math.max(1, Math.round((CELL - 2) * v)), 2);
    });
  }
  private cellX(i: number): number { return VX + Math.round(i * (CELL + CELL_GAP)); }

  private buildCells(w: LiveWell): void {
    this.cells.removeAll(true);
    const sc = this.scene, bodies = w.state.bodies.filter((b) => !b.eaten);
    for (let i = 0; i < LIVE_WELLS[w.state.kind].slots; i++) {
      const b = bodies[i], x = this.cellX(i), on = !!b && b.uid === this.heldId;
      const r = sc.add.rectangle(x, 0, CELL, CELL, 0x20282d, 1).setOrigin(0, 0).setStrokeStyle(on ? 2 : 1, on ? 0xe5a93b : 0x3a464d);
      this.cells.add(r);
      const f = b && w.cargo[b.uid]; if (!f) continue;
      const icon = createItemIcon(sc, x + CELL / 2, CELL / 2, { id: 'live_view', name: f.nameKo, icon: '', iconTexture: f.iconTexture, speciesId: f.speciesId }, CELL - 6);
      if (b.dead) icon.setAlpha(0.4);
      this.cells.add(icon);
      r.setInteractive({ useHandCursor: true });
      r.on('pointerover', () => { this.hover = b.uid; }).on('pointerout', () => { if (this.hover === b.uid) this.hover = null; });
      r.on('pointerdown', () => { if (this.heldId === b.uid) this.putBack(); else if (!this.heldId) this.grab(b.uid, true); });
    }
  }

  private buildButtons(w: LiveWell): void {
    this.buttons.removeAll(true);
    const S = w.state, list: { label: string; run: () => void; on?: boolean; dim?: boolean }[] = [];
    if (this.heldId) {
      const uid = this.heldId, dead = LiveWellStore.body(w, uid)?.dead;
      list.push({ label: '가방으로', run: () => this.toBag(uid) });
      if (InventoryStore.hasCooler()) list.push({ label: '쿨러로', run: () => this.toCooler(uid), dim: CoolerStore.isFull() });
      if (!dead) for (const q of liveTargets()) if (q.well !== w) list.push({ label: q.toward, run: () => this.toWell(uid, q.well) });
      list.push({ label: '자세히', run: () => this.detail(uid) }, { label: dead ? '버리기' : '놓아주기', run: () => this.release(uid) }, { label: '도로 넣기', run: () => this.putBack() });
    } else if (this.cfg.kind === 'bakkan') {
      const why = !InventoryStore.find('inv_bucket') ? '두레박이 없다' : !this.cfg.nearSea() ? '물가에서 뜬다' : '';
      list.push({ label: S.filled ? '물 갈기' : '물 채우기', dim: !!why, run: () => this.fill(why) });
      if (S.filled) {
        if (this.hasAerator) list.push({ label: '기포기', on: S.bubbler, run: () => { S.bubbler = !S.bubbler; playSfx('item_move', { gain: 0.5 }); this.refresh(); } });
        list.push({ label: '뚜껑', on: S.lid, run: () => { S.lid = !S.lid; playSfx('work_step', { gain: 0.5, pitch: 0.9 }); this.refresh(); } });
        if (!S.bodies.length) list.push({ label: '물 버리기', run: () => { if (LiveWellStore.drain()) playSfx('farm_water', { pitch: 0.7 }); this.refresh(); } });
      }
    } else if (this.cfg.kind === 'trap') {
      list.push({ label: '거두기', dim: liveCount(S) > 0, run: () => this.takeDown(S) });
    } else {
      const up = LiveWellStore.netLifted;
      list.push({ label: up ? '물에 내리기' : '들어 올리기', run: () => { LiveWellStore.liftNet(!up, this.cfg.netDepthM?.()); playSfx('rinse', { pitch: up ? 0.8 : 1.1, gain: 0.6 }); this.refresh(); } });
      if (!up && S.depth < 0.75) list.push({ label: '줄 내리기', on: true, run: () => { LiveWellStore.liftNet(false, this.cfg.netDepthM?.()); playSfx('rinse', { pitch: 0.8, gain: 0.6 }); this.refresh(); } });
      list.push({ label: '거두기', dim: liveCount(S) > 0, run: () => this.takeDown(S) });
    }
    const gap = 6, bw = Math.min(92, Math.floor((VW - gap * (list.length - 1)) / list.length));
    list.forEach((b, i) => {
      const c = this.scene.add.container(VX + i * (bw + gap), 0);
      const r = this.scene.add.rectangle(0, 0, bw, BTN_H, b.on ? 0x4a5a3a : 0x2a3a42, 1).setOrigin(0, 0).setStrokeStyle(1, b.on ? 0xe5c060 : 0xc8963c).setInteractive({ useHandCursor: true });
      c.add([r, this.scene.add.text(bw / 2, BTN_H / 2, t(b.label), { fontFamily: FONT, fontSize: bw < 64 ? '12px' : '13px', color: '#fff6e0', fontStyle: 'bold' }).setOrigin(0.5)]);
      if (b.dim) c.setAlpha(0.45);
      r.on('pointerdown', b.run);
      this.buttons.add(c);
    });
  }

  private takeDown(S: LiveWell['state']): void {
    if (liveCount(S)) { playSfx('deny'); this.say('안에 든 것부터 꺼낸다'); return; }
    this.cfg.onUnhang?.(); this.requestClose();
  }

  private fill(why: string): void {
    if (why) { playSfx('deny'); this.say(why); return; }
    const first = !LiveWellStore.bakkanFilled;
    LiveWellStore.fill();
    if (!first) this.api?.swapWater();
    playSfx('rinse', { pitch: 0.8 });
    this.refresh();
  }

  // ═══════════ 집기 · 옮기기 ═══════════
  /** 집는다 — 팔팔할수록 손을 빠져나간다(두 번 놓치면 거의 잡힌다) */
  private grab(uid: string, sure = false): void {
    const w = this.well, b = w && LiveWellStore.body(w, uid); if (!b) return;
    if (this.noGl) { this.picked = uid; this.refresh(); return; }
    if (!this.api) return;
    const at = this.api.screenOf(uid);
    if (at) this.api.scare(at.x, at.y);
    if (!sure && !b.dead && b.kind !== 'snail' && b.kind !== 'other' && Math.random() < b.vigor / 100 * 0.55 - this.slips * 0.2) { this.slips++; playSfx('plop', { gain: 0.4, pitch: 1.4 }); this.say('빠져나갔다', 900); return; }
    this.slips = 0; this.hover = null;
    if (!b.dead) b.vigor = Math.max(1, b.vigor - 2);
    this.api.hold(uid); playSfx('item_move', { gain: 0.5 });
    this.refresh();
  }
  private putBack(): void { this.api?.putBack(); this.picked = null; playSfx('plop', { gain: 0.5 }); this.refresh(); }
  private gone(uid: string): void { this.shown.delete(uid); this.api?.remove(uid); this.picked = null; this.refresh(); }

  private toBag(uid: string): void {
    const w = this.well, b = w && LiveWellStore.body(w, uid), f = w?.cargo[uid]; if (!w || !b || !f) return;
    const got = LiveWellStore.take(w, uid)!;
    if (!InventoryStore.addItem(catchToItem(got.fish, got.condition), 1)) { w.state.bodies.push(got.body); w.cargo[uid] = f; playSfx('deny'); this.say('가방이 가득 찼다'); return; }
    playSfx('item_move'); this.gone(uid);
  }
  private toCooler(uid: string): void {
    const w = this.well; if (!w) return;
    if (CoolerStore.isFull()) { playSfx('deny'); this.say('쿨러가 가득 찼다'); return; }
    const got = LiveWellStore.take(w, uid); if (!got) return;
    CoolerStore.add(got.fish, got.condition); playSfx('cooler_in'); this.gone(uid);
  }
  private toWell(uid: string, to: LiveWell): void {
    const w = this.well, b = w && LiveWellStore.body(w, uid), f = w?.cargo[uid]; if (!w || !b || !f) return;
    const why = LiveWellStore.canPut(to, f);
    if (why !== 'ok') { playSfx('deny'); this.say(why === 'dry' ? '물부터 채워야 한다' : why === 'full' ? '더 들어갈 자리가 없다' : '들어가지 않는다'); return; }
    const got = LiveWellStore.take(w, uid)!;
    LiveWellStore.put(to, { ...got.fish, scuff: got.body.skin }, got.body.vigor - 4);
    playSfx('plop', { gain: 0.7 }); this.gone(uid);
  }
  private release(uid: string): void {
    const w = this.well, got = w && LiveWellStore.take(w, uid); if (!got) return;
    if (!got.body.dead) { TitleStore.bump('release'); playRelease(); } else playSfx('plop', { gain: 0.6, pitch: 0.7 });
    this.gone(uid);
    this.say(got.body.dead ? '바다에 버렸다' : `${particle(got.fish.nameKo, '을', '를')} 놓아주었다`);
  }
  private detail(uid: string): void {
    const w = this.well, b = w && LiveWellStore.body(w, uid), f = w?.cargo[uid]; if (!b || !f) return;
    this.child?.destroy();
    const item = { ...catchToItem(f, b.dead ? 'fresh' : 'live'), id: 'live_view', slot: 0, qty: 1 };
    const p = new ItemDetailPanel(this.scene, item, this.x + 40, this.y + 30, () => { p.destroy(); this.child = undefined; });
    this.scene.add.existing(p); this.child = p;
  }

  // ═══════════ 입력 ═══════════
  private inView(p: Phaser.Input.Pointer): boolean { const x = p.x - this.x - VX, y = p.y - this.y - this.vy; return x >= 0 && y >= 0 && x < VW && y < VH; }
  private pointerMove(p: Phaser.Input.Pointer): void {
    if (!this.api) return;
    const d = this.drag;
    if (d) { const dx = p.x - d.x, dy = p.y - d.y; d.moved += Math.abs(dx) + Math.abs(dy); d.x = p.x; d.y = p.y; if (d.moved > 5) this.api.rotate(dx, dy); return; }
    if (this.heldId || !this.inView(p)) return;
    this.hover = this.api.pick(p.x - this.x - VX, p.y - this.y - this.vy);
  }
  private pointerUp(p: Phaser.Input.Pointer): void {
    const d = this.drag; this.drag = null;
    if (!d || d.moved > 5 || !this.api || this.heldId) return;
    const x = p.x - this.x - VX, y = p.y - this.y - this.vy, id = this.api.pick(x, y);
    if (id) this.grab(id); else this.api.scare(x, y, 30);
  }
  /** ESC — 상세 창 → 든 것 도로 넣기 → 창 닫기 */
  onEscIntercept(): boolean {
    if (this.child) { this.child.destroy(); this.child = undefined; return true; }
    if (!this.heldId) return false;
    this.putBack(); return true;
  }

  // ═══════════ 가이드 ═══════════
  private maybeTour(): void {
    const id = `live_well_${this.cfg.kind}`;
    if (!guideTipsEnabled() || tourSeen(id)) return;
    const rect = (x: number, y: number, w: number, h: number) => (): Phaser.Geom.Rectangle => new Phaser.Geom.Rectangle(this.x + x, this.y + y, w, h);
    const view = rect(VX, this.vy, VW, VH), btn = (i: number, n: number) => { const bw = Math.min(92, Math.floor((VW - 6 * (n - 1)) / n)); return rect(VX + i * (bw + 6), H - BTN_H - 10, bw, BTN_H); };
    const S = (): LiveWell['state'] | undefined => this.well?.state;
    const steps: TourStep[] = this.cfg.kind === 'bakkan' ? [
      { text: '물부터 채우기', target: btn(0, 1), skipIf: () => !!S()?.filled || !InventoryStore.find('inv_bucket') || !this.cfg.nearSea(), wait: () => !!S()?.filled },
      { text: '숨쉴 산소\n바닥나면 물 갈기', target: rect(VX + 8, this.vy + 6, 18, 74), skipIf: () => !S()?.filled },
      { text: '물 온도\n볕에 두면 데워진다', target: rect(VX + 34, this.vy + 6, 18, 74), skipIf: () => !S()?.filled },
      { text: '고기마다 남은 기운', target: rect(VX, this.vy + VH + 8, VW, CELL + 8) },
      { text: '눌러서 집기', target: view, skipIf: () => !S()?.bodies.length },
    ] : this.cfg.kind === 'trap' ? [
      { text: '입구를 졸라매\n새 나가지 않는다', target: view },
      { text: '고기마다 남은 기운', target: rect(VX, this.vy + VH + 8, VW, CELL + 8) },
    ] : [
      { text: '파도가 치면\n그물에 쓸린다', target: view },
      { text: '고기마다 남은 기운', target: rect(VX, this.vy + VH + 8, VW, CELL + 8) },
      { text: '떠나기 전에 거두기', target: btn(1, 2) },
    ];
    GuideTour.request(this.scene, () => ({ id, alive: () => this.active, anchor: rect(0, 0, W, H), steps }), { preempt: true });
  }

  // ═══════════ dev · 검증 ═══════════
  devState(): { held: string | null; shown: number; wall: number; gl: boolean; flash: string } { return { held: this.heldId, shown: this.shown.size, wall: this.api?.audit() ?? 0, gl: !!this.api, flash: this.flash.visible ? this.flash.text : '' }; }
  devGrab(uid: string): void { this.grab(uid, true); }
  devPress(label: string): boolean { for (const c of this.buttons.list as Phaser.GameObjects.Container[]) { const [r, tx] = c.list as [Phaser.GameObjects.Rectangle, Phaser.GameObjects.Text]; if (tx.text === t(label)) { r.emit('pointerdown'); return true; } } return false; }

  override destroy(fromScene?: boolean): void {
    if (this.scene) {
      this.scene.input.off('pointermove', this.onMove); this.scene.input.off('pointerup', this.onUp); this.scene.input.off('wheel', this.onWheel);
      this.scene.events.off('update', this.onTick);
    }
    LiveWellStore.watching = false; LiveWellStore.openTrap = null;
    if (this.cfg.kind === 'net' && LiveWellStore.netLifted) LiveWellStore.liftNet(false, this.cfg.netDepthM?.());   // 창을 닫으면 다시 물에 내린다
    this.child?.destroy();
    this.api?.dispose(); this.api = null;
    super.destroy(fromScene);
  }
}
