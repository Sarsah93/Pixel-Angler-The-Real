/**
 * @file LiveTankPanel.ts
 * @description 412 보관 수조 창 — 마당의 업소용 활어 수조에 산 고기를 넣고 꺼낸다.
 *
 *  - 왼쪽: 3D 수조(`LiveView3d` — 살림 창과 같은 엔진) · 아래 양쪽 여섯 칸씩(기력 막대 · 몫 그림). 칸막이를 빼면 한 통 열두 칸(414 — 큰 고기 한 마리도)
 *  - 오른쪽: 가방 · 쿨러 · 살림통의 산 고기. 누르면 알맞은 쪽에 들어간다. 첫 밤이 위험한 고기와 함께 못 두는 고기는 그림으로 먼저 알린다
 *  - 시간은 잠잘 때만 간다(core `advanceTank`). 전기료가 밀리면 어두워지고 새로 넣지 못한다
 */

import Phaser from 'phaser';
import {
  AQUARIUM_SPECS, blindSideStain, catchFishOf, firstNightRisk, liveShapeOf, pickTankSide, POWER_UPKEEP_KEY, tankBlock, tankLoadKg, tankSideCap, tankWeightG,
  type AquariumState, type TankBlock, type TankBody, type TankSide,
} from '@tra/core';
import { DraggablePanel } from './DraggablePanel.js';
import { GAME_WIDTH, GAME_HEIGHT } from '../PhaserConfig.js';
import { t } from '../i18n/I18n.js';
import { maybeStartTour, type TourRect, type TourStep } from './GuideTour.js';
import { ItemDetailPanel } from './ItemDetailPanel.js';
import { createItemIcon } from './ItemIcon.js';
import { addPixelIcon } from './PixelIcon.js';
import { LiveView3d, liveSpeciesOf } from './LiveView3d.js';
import { worldLabelStyle } from './WorldLabel.js';
import { playSfx } from '../audio/SfxBank.js';
import { GameState } from '../store/GameState.js';
import { InventoryStore } from '../store/InventoryStore.js';
import { LiveTankStore, TANK_WHY } from '../store/LiveTankStore.js';
import { LiveWellStore } from '../store/LiveWellStore.js';
import { catchToItem, liveCatches, takeLiveCatch, type LiveCatch } from '../store/CatchTransfer.js';
import type { LiveWellBody, LiveWellView } from '../fp3d/liveWell3d.mjs';

const FONT = '"Noto Sans KR", sans-serif';
const VW = 480, VH = 250, X0 = 10, LIST_W = 236, LIST_X = X0 + VW + 12, W = LIST_X + LIST_W + 10;
const CELL = 36, CELL_GAP = 3, SIDE_GAP = 18, BTN_H = 28, ROW_H = 40;
const H = 32 + 6 + VH + 8 + CELL + 14 + BTN_H + 10;
/** 냉각기가 맞추는 물 */
const WATER_C = 14;
const FROM_KO: Readonly<Record<LiveCatch['from'], string>> = { bag: '가방', cooler: '쿨러', well: '살림통' };
const vigorColor = (v: number): number => (v > 60 ? 0x6ac46a : v > 30 ? 0xe0b040 : 0xd8583c);

export class LiveTankPanel extends DraggablePanel {
  private readonly view: LiveView3d;
  private readonly vy: number;
  private readonly flash: Phaser.GameObjects.Text;
  private readonly tag: Phaser.GameObjects.Text;
  private readonly ui: Phaser.GameObjects.Container;
  private child?: Phaser.GameObjects.Container;
  /** 3D에 보이는 몸 — 같은 물건을 이어 써야 죽고 지치는 것이 그림에 이어진다 */
  private readonly bodies = new Map<string, LiveWellBody>();
  private flashMs = 0;
  private slowMs = 0;
  private sig = '';
  private scroll = 0;
  private puts = 0;
  /** 3D를 못 쓰는 기기에서 고른 칸 */
  private picked: string | null = null;
  private noGl = false;
  /** 전기가 들어오나(0.4초마다 다시 묻는다) */
  private lit = true;
  private readonly onTick = (_t: number, d: number): void => this.tick(d);
  private readonly onWheel = (p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number): void => {
    if (!this.listRect().contains(p.x, p.y)) return;
    const n = Phaser.Math.Clamp(this.scroll + Math.sign(dy), 0, Math.max(0, liveCatches().length - this.rows));
    if (n !== this.scroll) { this.scroll = n; this.build(); }
  };

  constructor(scene: Phaser.Scene, private readonly tankId: string, onClose: () => void) {
    super(scene, { x: Math.round((GAME_WIDTH - W) / 2), y: Math.round((GAME_HEIGHT - H) / 2) - 10, width: W, height: H, title: '활어 수조', onClose, dim: false, depth: 800 });
    this.vy = this.contentTop + 6;
    this.view = new LiveView3d(scene, this, {
      x: X0, y: this.vy, w: VW, h: VH, key: 'live_tank_view', kind: 'tank', divided: !this.tank.open,
      onPress: (uid, x, y) => { if (uid) this.grab(uid); else this.view.api?.scare(x, y, 30); },
      onReady: () => maybeStartTour(this.scene, () => ({ id: 'live_tank', anchor: () => this.panelBounds(), alive: () => this.active, steps: this.tourSteps() })),
      onFail: () => { this.noGl = true; this.say('그림을 그릴 수 없다'); },
    });
    this.flash = scene.add.text(X0 + VW / 2, this.vy + 12, '', worldLabelStyle(14)).setOrigin(0.5, 0).setVisible(false);
    this.tag = scene.add.text(0, 0, '', worldLabelStyle(12)).setOrigin(0.5, 1).setVisible(false);
    this.ui = scene.add.container(0, 0);
    this.add([...this.view.parts, this.ui, this.tag, this.flash]);
    scene.events.on('update', this.onTick); scene.input.on('wheel', this.onWheel);
    this.refresh();
  }

  private get tank(): AquariumState { return LiveTankStore.tank(this.tankId); }
  private get heldId(): string | null { return this.view.api?.holding ?? this.picked; }
  private find(uid: string): TankBody | undefined { return this.tank.bodies.find((b) => b.uid === uid); }
  private readonly rows = Math.floor((H - 32 - 34 - 10) / ROW_H);
  private listRect(): TourRect { return this.localRect(LIST_X - 4, this.vy + 22, LIST_W + 8, this.rows * ROW_H + 4); }

  // ═══════════ 매 틀 ═══════════
  private tick(ms: number): void {
    if (!this.active) return;
    if (this.flashMs > 0 && (this.flashMs -= ms) <= 0) this.flash.setVisible(false);
    if ((this.slowMs -= ms) <= 0) { this.slowMs = 400; this.refresh(); }
    const lit = this.lit, water: LiveWellView = {
      filled: true, tempC: WATER_C, o2: 8, ink: 0, foul: 0, bubbler: lit, lid: true, depth: 1, seaC: WATER_C, airC: WATER_C, sun: 1, waveM: 0, open: false, lit,
    };
    this.view.render(ms, water, this.tank.bodies.map((b) => this.bodyOf(b)), (b) => { const f = this.find(b.uid)?.fish; return liveSpeciesOf(b, f, f ? blindSideStain(f) : 0); });
    this.view.placeTag(this.tag, (uid) => { const f = this.find(uid)?.fish; return f ? `${t(f.nameKo)} ${f.lengthCm}cm` : ''; });
  }
  private bodyOf(b: TankBody): LiveWellBody {
    let v = this.bodies.get(b.uid);
    if (!v) this.bodies.set(b.uid, v = { uid: b.uid, ...liveShapeOf(b.fish.speciesId, b.fish.lengthCm), vigor: b.vigor, skin: b.fish.scuff ?? 100, dead: b.dead, side: b.side });
    v.vigor = b.vigor; v.dead = b.dead; v.side = b.side;
    return v;
  }
  private say(s: string, ms = 1600): void { this.flash.setText(t(s)).setVisible(true); this.flashMs = ms; }
  private deny(s: string): void { playSfx('deny'); this.say(s); }

  // ═══════════ 칸 · 목록 · 단추 ═══════════
  /** 바뀐 것이 있을 때만 다시 짠다 */
  private refresh(): void {
    this.lit = LiveTankStore.powered;
    const sig = [this.heldId, this.lit, this.tank.open, LiveWellStore.bakkanFilled, ...this.tank.bodies.map((b) => `${b.uid}${b.side}${b.vigor}${b.dead}`), ...liveCatches().map((c) => `${c.from}${c.ref}${Math.round(c.vigor)}`)].join('|');
    if (sig !== this.sig) { this.sig = sig; this.build(); }
  }
  private build(): void {
    this.ui.removeAll(true);
    this.buildCells(); this.buildButtons(); this.buildList();
    this.applyFix();
  }
  private text(x: number, y: number, s: string, size: number, color = '#F0ECE1', bold = false): Phaser.GameObjects.Text {
    const o = this.scene.add.text(x, y, s, { fontFamily: FONT, fontSize: `${size}px`, color, ...(bold ? { fontStyle: 'bold' } : {}) });
    this.ui.add(o); return o;
  }
  private bar(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, v: number): void {
    g.fillStyle(0x14181b, 1).fillRect(x, y, w, 4);
    if (v > 0) g.fillStyle(vigorColor(v), 1).fillRect(x + 1, y + 1, Math.max(1, Math.round((w - 2) * v / 100)), 2);
  }
  private icon(key: string, x: number, y: number, size: number): void { const o = addPixelIcon(this.scene, key, x, y, size); if (o) this.ui.add(o); }

  private buildCells(): void {
    const T = this.tank, cap = tankSideCap(T), step = CELL + CELL_GAP, y = this.vy + VH + 8, g = this.scene.add.graphics();
    for (const side of (T.open ? [0] : [0, 1]) as TankSide[]) {
      const list = T.bodies.filter((b) => T.open || b.side === side);
      for (let i = 0; i < cap; i++) {
        const x = X0 + (T.open ? (SIDE_GAP - CELL_GAP) / 2 : side * (cap * step - CELL_GAP + SIDE_GAP)) + i * step, b = list[i], on = !!b && b.uid === this.heldId;
        const r = this.scene.add.rectangle(x, y, CELL, CELL, 0x20282d, 1).setOrigin(0, 0).setStrokeStyle(on ? 2 : 1, on ? 0xe5a93b : 0x3a464d);
        this.ui.add(r);
        if (!b) continue;
        const icon = createItemIcon(this.scene, x + CELL / 2, y + CELL / 2, { id: 'live_view', name: b.fish.nameKo, icon: '', iconTexture: b.fish.iconTexture, speciesId: b.fish.speciesId }, CELL - 6);
        if (b.dead) icon.setAlpha(0.4);
        this.ui.add(icon);
        this.icon(b.lot === 'trade' ? 'price_tag' : 'it_rod', x + CELL - 7, y + CELL - 7, 12);
        if (!b.dead && b.nights === 0 && firstNightRisk(b.vigor) > 0) this.icon('night_risk', x + 8, y + 8, 14);
        this.bar(g, x, y + CELL + 2, CELL, b.dead ? 0 : b.vigor);
        r.setInteractive({ useHandCursor: true });
        r.on('pointerover', () => { this.view.hover = b.uid; }).on('pointerout', () => { if (this.view.hover === b.uid) this.view.hover = null; });
        r.on('pointerdown', () => { if (this.heldId === b.uid) this.putBack(); else if (!this.heldId) this.grab(b.uid); });
      }
    }
    this.ui.add(g);
  }

  private buildButtons(): void {
    const y = H - BTN_H - 10, uid = this.heldId, list: { label: string; run: () => void }[] = [];
    if (uid) {
      const dead = this.find(uid)?.dead;
      list.push({ label: '가방으로', run: () => this.toBag(uid) });
      if (!dead && InventoryStore.hasBakkan() && LiveWellStore.bakkanFilled) list.push({ label: '살림통으로', run: () => this.toWell(uid) });
      if (!this.tank.open) list.push({ label: '건너편으로', run: () => this.cross(uid) });
      list.push({ label: '자세히', run: () => this.detail(uid) }, { label: '도로 넣기', run: () => this.putBack() });
    } else {
      const T = this.tank, S = AQUARIUM_SPECS[T.specId]!;
      const n = this.text(X0 + 2, y + 6, `${T.bodies.length} / ${S.capacity}마리`, 13);
      const kg = this.text(n.x + n.width + 18, y + 6, `${tankLoadKg(T).toFixed(1)} / ${S.maxKg} kg`, 13);
      if (this.lit) this.text(kg.x + kg.width + 18, y + 6, `${WATER_C}℃`, 13, '#8ddcf5');
      else list.push({ label: '전기료 내기', run: () => this.payPower() });
      list.push({ label: T.open ? '칸막이 끼우기' : '칸막이 빼기', run: () => this.divide(!!T.open) });
    }
    const gap = 6, bw = 92;
    list.forEach((b, i) => {
      const x = uid ? X0 + i * (bw + gap) : X0 + VW - (list.length - i) * (bw + gap) + gap;
      const r = this.scene.add.rectangle(x, y, bw, BTN_H, 0x2a3a42, 1).setOrigin(0, 0).setStrokeStyle(1, 0xc8963c).setInteractive({ useHandCursor: true });
      r.setName(b.label).on('pointerdown', b.run);
      this.ui.add(r);
      this.text(x + bw / 2, y + BTN_H / 2, t(b.label), 13, '#fff6e0', true).setOrigin(0.5);
    });
  }

  private buildList(): void {
    const all = liveCatches(), T = this.tank, powered = this.lit, g = this.scene.add.graphics();
    this.text(LIST_X, this.vy + 2, '산 고기', 13, '#ffd9a0', true);
    this.scroll = Phaser.Math.Clamp(this.scroll, 0, Math.max(0, all.length - this.rows));
    if (all.length > this.rows) this.text(LIST_X + LIST_W, this.vy + 4, `${this.scroll + 1}–${Math.min(all.length, this.scroll + this.rows)} / ${all.length}`, 11, '#8891A2').setOrigin(1, 0);
    if (!all.length) this.text(LIST_X, this.vy + 28, '가진 것 가운데 산 고기가 없다', 12, '#8891A2');
    all.slice(this.scroll, this.scroll + this.rows).forEach((c, i) => {
      const y = this.vy + 24 + i * ROW_H, f = c.fish, pick = pickTankSide(T, { fish: f, vigor: c.vigor, powered }), why = 'why' in pick ? pick.why : null, risk = firstNightRisk(c.vigor);
      const r = this.scene.add.rectangle(LIST_X, y, LIST_W, ROW_H - 4, 0x20282d, 1).setOrigin(0, 0).setStrokeStyle(1, 0x3a464d).setInteractive({ useHandCursor: true });
      r.setName(`row${i}`).on('pointerdown', () => this.putIn(c));
      r.on('pointerover', () => { r.setStrokeStyle(1, 0xe5a93b); if (why) this.say(this.whyText(why, c)); else if (risk > 0) this.say('첫 밤에 죽을 수 있다'); }).on('pointerout', () => r.setStrokeStyle(1, 0x3a464d));
      this.ui.add(r);
      const icon = createItemIcon(this.scene, LIST_X + 19, y + 18, { id: 'live_view', name: f.nameKo, icon: '', iconTexture: f.iconTexture, speciesId: f.speciesId }, 28);
      this.ui.add(icon);
      const name = this.text(LIST_X + 38, y + 4, t(f.nameKo), 12), sub = this.text(LIST_X + 38, y + 19, `${f.lengthCm} cm`, 11, '#BABFC9');
      const from = this.text(LIST_X + LIST_W - 6, y + 19, FROM_KO[c.from], 11, '#8891A2').setOrigin(1, 0);
      this.bar(g, LIST_X + 38 + 56, y + 25, 62, c.vigor);
      if (why === 'clash') this.icon('clash_bite', LIST_X + LIST_W - 14, y + 11, 16);
      else if (risk > 0) this.icon('night_risk', LIST_X + LIST_W - 14, y + 11, 16);
      if (why) for (const o of [icon, name, sub, from]) o.setAlpha(0.45);
    });
    this.ui.add(g);
  }

  // ═══════════ 넣기 · 집기 · 옮기기 ═══════════
  private changed(): void { GameState.markDirty(); this.scene.events.emit('inventory-changed'); this.refresh(); }

  private putIn(c: LiveCatch): void {
    if (this.heldId) this.putBack();
    const pick = pickTankSide(this.tank, { fish: c.fish, vigor: c.vigor, powered: LiveTankStore.powered });
    if ('why' in pick) { this.deny(this.whyText(pick.why, c)); return; }
    const fish = takeLiveCatch(c);
    if (!fish) return;
    LiveTankStore.put(this.tankId, catchFishOf(fish), c.vigor);
    playSfx('plop', { gain: 0.7 }); this.puts++;
    this.changed();
  }
  private whyText(why: TankBlock, c: LiveCatch): string {
    const T = this.tank;
    return why === 'long' && !T.open && tankBlock({ ...T, open: true }, 0, { fish: c.fish, vigor: c.vigor, powered: true }) !== 'long' ? '칸막이를 빼야 들어간다' : TANK_WHY[why];
  }
  private grab(uid: string): void {
    if (this.noGl) this.picked = uid; else if (!this.view.api) return; else this.view.api.hold(uid);
    this.view.hover = null;
    playSfx('item_move', { gain: 0.5 }); this.refresh();
  }
  private putBack(): void { this.view.api?.putBack(); this.picked = null; playSfx('plop', { gain: 0.5 }); this.refresh(); }
  private gone(uid: string): void { this.view.remove(uid); this.bodies.delete(uid); this.picked = null; this.changed(); }

  private toBag(uid: string): void {
    if (InventoryStore.freeSlotCount('food') <= 0) { this.deny('가방이 가득 찼다'); return; }
    const got = LiveTankStore.take(this.tankId, uid); if (!got) return;
    InventoryStore.addItem(catchToItem(got.fish, got.condition), 1);
    playSfx('rinse', { pitch: 1.3, gain: 0.7 }); this.gone(uid);
  }
  private toWell(uid: string): void {
    const b = this.find(uid); if (!b) return;
    const why = LiveWellStore.canPut(LiveWellStore.bakkan, { ...b.fish, weightG: tankWeightG(b) });
    if (why !== 'ok') { this.deny(why === 'full' ? '더 들어갈 자리가 없다' : '들어가지 않는다'); return; }
    const got = LiveTankStore.take(this.tankId, uid)!;
    LiveWellStore.put(LiveWellStore.bakkan, got.fish, got.vigor);
    playSfx('plop', { gain: 0.7 }); this.gone(uid);
  }
  private cross(uid: string): void {
    const why = LiveTankStore.move(this.tankId, uid);
    if (why) { this.deny(TANK_WHY[why]); return; }
    playSfx('plop', { gain: 0.7 }); this.gone(uid);   // 건너편 물에서 새로 헤엄친다
  }
  /** 칸막이를 끼우거나(on) 뺀다 — 고기는 헤엄치던 쪽에 남는다 */
  private divide(on: boolean): void {
    const api = this.view.api, why = LiveTankStore.setDivider(this.tankId, on, (uid) => api?.xOf(uid));
    if (why) { this.deny(why === 'long' ? '칸막이에 걸리는 긴 고기가 있다' : '함께 두면 다치는 사이가 있다'); return; }
    for (const b of this.tank.bodies) this.bodyOf(b);
    this.view.setDivider(on);
    playSfx(on ? 'trap_place' : 'rinse', { gain: 0.6 }); this.changed();
  }
  private payPower(): void {
    const r = GameState.payUpkeep(POWER_UPKEEP_KEY);
    if (!r.ok) { this.deny(r.reason ?? '낼 수 없다'); return; }
    playSfx('confirm'); this.say('불이 들어왔다'); this.changed();
  }
  private detail(uid: string): void {
    const b = this.find(uid); if (!b) return;
    this.child?.destroy();
    const item = { ...catchToItem({ ...b.fish, weightG: tankWeightG(b) }, b.dead ? 'fresh' : 'live', 'live_view'), slot: 0, qty: 1 };
    const p = new ItemDetailPanel(this.scene, item, this.x + 40, this.y + 30, () => { p.destroy(); this.child = undefined; });
    this.scene.add.existing(p); this.child = p;
  }

  /** ESC — 상세 창 → 든 것 도로 넣기 → 창 닫기 */
  onEscIntercept(): boolean {
    if (this.child) { this.child.destroy(); this.child = undefined; return true; }
    if (!this.heldId) return false;
    this.putBack(); return true;
  }

  private tourSteps(): TourStep[] {
    return [
      { text: '눌러서 넣기', target: () => this.listRect(), skipIf: () => !liveCatches().length, wait: () => this.puts > 0 },
      { text: '고기마다 남은 기운', target: () => this.localRect(X0, this.vy + VH + 6, VW, CELL + 10) },
      { text: '큰 고기는\n칸막이를 빼고', target: () => this.localRect(X0 + VW - 92, H - BTN_H - 10, 92, BTN_H), skipIf: () => !!this.tank.open },
      { text: '잠을 자면\n여기도 하루가 간다', target: () => this.localRect(X0, this.vy, VW, VH) },
    ];
  }

  // ═══════════ dev · 검증 ═══════════
  devState(): { held: string | null; shown: number; wall: number; gl: boolean; flash: string } { return { held: this.heldId, shown: this.view.count, wall: this.view.api?.audit() ?? 0, gl: !!this.view.api, flash: this.flash.visible ? this.flash.text : '' }; }
  devPress(name: string): boolean { const o = this.ui.getByName(name); o?.emit('pointerdown'); return !!o; }
  devGrab(uid: string): void { this.grab(uid); }

  override destroy(fromScene?: boolean): void {
    if (this.scene) { this.scene.events.off('update', this.onTick); this.scene.input.off('wheel', this.onWheel); this.view.destroy(); }
    this.child?.destroy();
    super.destroy(fromScene);
  }
}
