/**
 * @file TrapPeekPanel.ts
 * @description 408(2) 걷어 올린 통발을 작은 창에서 3D로 돌려 보며 하나씩 꺼낸다(사용자 결정 「작은 창 3D 돌려 보기」).
 * 409 — 안의 것은 복셀 생물이고, 「쏟기」로 문을 열어 선별 바구니에 쏟은 뒤 고른다(붙어 버티는 것은 흔들어 뗀다).
 *
 * 창 크기는 작물 상세 보기 언저리(320). 안의 3D(`fp3d/trapPeek3d.mjs`)는 1px 그대로 옮긴다(늘리지 않는다).
 *  - 끌면 통발이 돈다 · 안의 것들은 움직인다(게는 옆으로 · 새우는 튀고 · 문어는 입구로 기어 나간다)
 *  - 누르면 집는다 — 게는 등 쪽에서 집어야 안 물린다(core `crabPinchChance` — 통발을 돌려 등이 보이게)
 *  - 집은 것은 눈앞에 떠서 돌려 볼 수 있다 — 뒤집으면 배딱지(암수) · 알이 보인다 · 자에 대어 크기
 *  - 「담기」 · 「놓아주기」 — 놓아주면 바다로
 *  - 문어 단지는 속이 안 보인다 — 흔들어(좌우로 세게 끌어) 빼낸다(core `potShakeGain`)
 *  - 다 비우면 미끼를 골라 다시 던지거나 거둔다
 * 창에는 조작 글을 넣지 않는다(R11) — 처음 열 때 가리키는 가이드.
 */

import Phaser from 'phaser';
import {
  type TrapIndividual, trapCatchKind, crabPinchChance, octopusEscapeSec, potShakeGain, resolveLegal, getCreatureById, FISH_DATABASE,
  trapClingHold, slipperyGrabChance,
} from '@tra/core';
import { DraggablePanel } from './DraggablePanel.js';
import { GAME_WIDTH, GAME_HEIGHT } from '../PhaserConfig.js';
import { t } from '../i18n/I18n.js';
import { GuideTour, tourSeen, guideTipsEnabled } from './GuideTour.js';
import { playSfx } from '../audio/SfxBank.js';
import { InventoryStore, isBaitItem, type InvItem } from '../store/InventoryStore.js';
import { GameState } from '../store/GameState.js';
import { resolveFishTexture, fishIconKey } from '../data/FishTextures.js';
import { worldLabelStyle } from './WorldLabel.js';
import type { TrapPeekOpen, TrapPeekResult } from '../scenes/field/TrapFieldSystem.js';
import type { TrapPeekApi, TrapPeekItem, TrapPeekShape } from '../fp3d/trapPeek3d.mjs';

const FONT = '"Noto Sans KR", sans-serif';
const W = 320;
const VW = 300, VH = 176;
const VX = 10;
const BOTTOM_H = 58;
const H = 32 + 6 + VH + 6 + BOTTOM_H + 8;
const TEX = 'trap_peek_view';
const CM_PX = 4;

/** 통발 생김새 → 3D 모양 */
function trapShape(o: TrapPeekOpen): TrapPeekShape {
  const s = o.spec;
  if (s.id === 'trap_octopus_earthen') return 'pot';
  if (s.id === 'trap_octopus_pvc') return 'pvc';
  if (s.id === 'trap_spring') return 'spring';
  if (s.id === 'trap_crab_basic') return 'drum';   // 기본 게 통발은 납작한 북 모양 · 직육면체는 대형(프로)만
  return s.type === 'shrimp_trap' ? 'shrimp' : s.type === 'eel_trap' ? 'eel' : s.type === 'fish_trap' ? 'fish' : s.type === 'cuttle_trap' ? 'cuttle' : 'crab';
}

/** 복셀 생물이 빚을 그림 키 — 갯것은 카드 · 어종은 크기 · 암수대로 고른 카드 */
function voxArtKey(ind: TrapIndividual): string {
  return ind.isFishSpecies ? (resolveFishTexture(ind.creatureId, ind.sizeCm, ind.sex ?? 'F') ?? `fish_${ind.creatureId}`) : `forage_${ind.creatureId}`;
}

/** 텍스처 → 픽셀(복셀 생물이 색과 모양을 뽑는다) — 키마다 한 번 */
function artReader(scene: Phaser.Scene): (key: string) => { w: number; h: number; d: Uint8ClampedArray } | null {
  const cache = new Map<string, { w: number; h: number; d: Uint8ClampedArray } | null>();
  return (key) => {
    if (cache.has(key)) return cache.get(key) ?? null;
    let out: { w: number; h: number; d: Uint8ClampedArray } | null = null;
    if (scene.textures.exists(key)) {
      const fr = scene.textures.getFrame(key);
      const cv = document.createElement('canvas'); cv.width = fr.cutWidth; cv.height = fr.cutHeight;
      const c = cv.getContext('2d', { willReadFrequently: true });
      if (c && cv.width > 0 && cv.height > 0) {
        c.drawImage(fr.source.image as CanvasImageSource, fr.cutX, fr.cutY, fr.cutWidth, fr.cutHeight, 0, 0, fr.cutWidth, fr.cutHeight);
        out = { w: cv.width, h: cv.height, d: c.getImageData(0, 0, cv.width, cv.height).data };
      }
    }
    cache.set(key, out);
    return out;
  };
}

/** 위에서 본 그림 — 갯것은 판 그림 · 어종은 아이콘 */
function topCanvas(scene: Phaser.Scene, ind: TrapIndividual): HTMLCanvasElement {
  let key: string | null = null;
  if (ind.isFishSpecies) {
    const card = resolveFishTexture(ind.creatureId, ind.sizeCm, ind.sex ?? 'F');
    const ik = card ? fishIconKey(card) : '';
    if (ik && scene.textures.exists(ik)) key = ik;
  } else {
    for (const k of [`forageboard_${ind.creatureId}`, `forage_dot_${ind.creatureId}`]) if (scene.textures.exists(k)) { key = k; break; }
  }
  const cv = document.createElement('canvas');
  if (!key) {
    cv.width = 16; cv.height = 10;
    const c = cv.getContext('2d')!; c.fillStyle = '#7a5a40'; c.fillRect(1, 1, 14, 8);
    return cv;
  }
  const fr = scene.textures.getFrame(key);
  cv.width = fr.cutWidth; cv.height = fr.cutHeight;
  const c = cv.getContext('2d')!;
  c.imageSmoothingEnabled = false;
  c.drawImage(fr.source.image as CanvasImageSource, fr.cutX, fr.cutY, fr.cutWidth, fr.cutHeight, 0, 0, fr.cutWidth, fr.cutHeight);
  return cv;
}

/**
 * 배 쪽 그림 — 등 그림의 실루엣에서 굽는다(같은 크기).
 * 게: 옅은 살빛 몸 · 가운데 배딱지(수컷 = 좁은 뾰족 · 암컷 = 넓고 둥근) · 알배기는 배딱지 밑 주황 알 덩이.
 * 새우: 옅은 배 · 알배기는 배 밑 청록 알. 문어: 옅은 살빛 · 빨판 점. 그 밖은 옅게.
 */
function underCanvas(top: HTMLCanvasElement, ind: TrapIndividual): HTMLCanvasElement {
  const w = top.width, h = top.height;
  const src = top.getContext('2d')!.getImageData(0, 0, w, h);
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const c = cv.getContext('2d')!;
  const out = c.createImageData(w, h);
  const kind = trapCatchKind(ind);
  const pale = kind === 'crab' ? [236, 224, 198] : kind === 'octopus' ? [238, 210, 196] : kind === 'shrimp' ? [240, 214, 200] : [214, 214, 206];
  let x0 = w, x1 = 0, y0 = h, y1 = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (src.data[i + 3]! < 40) continue;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    const lum = (src.data[i]! * 0.3 + src.data[i + 1]! * 0.59 + src.data[i + 2]! * 0.11) / 255;
    const k = 0.55 + lum * 0.5;
    out.data[i] = Math.min(255, pale[0]! * k); out.data[i + 1] = Math.min(255, pale[1]! * k); out.data[i + 2] = Math.min(255, pale[2]! * k); out.data[i + 3] = 255;
  }
  const put = (x: number, y: number, r: number, g: number, b: number): void => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const i = (y * w + x) * 4;
    if (out.data[i + 3] === 0) return;
    out.data[i] = r; out.data[i + 1] = g; out.data[i + 2] = b;
  };
  const cx = Math.round((x0 + x1) / 2), bw = x1 - x0, bh = y1 - y0;
  if (kind === 'crab') {
    // 배딱지 — 몸 가운데 아래쪽
    const top0 = y0 + Math.round(bh * 0.42), len = Math.max(4, Math.round(bh * 0.4));
    for (let k = 0; k < len; k++) {
      const u = k / len;
      const half = ind.sex === 'F' || ind.berried ? Math.round(bw * 0.16 * Math.sin(Math.PI * (0.15 + u * 0.8))) + 1 : Math.max(1, Math.round(bw * 0.05 * (1 - u) + 1));
      for (let dx = -half; dx <= half; dx++) {
        const edge = Math.abs(dx) === half || k === 0 || k === len - 1;
        put(cx + dx, top0 + k, edge ? 150 : 214, edge ? 128 : 196, edge ? 96 : 160);
      }
    }
    if (ind.berried) {
      // 알 덩이 — 배딱지 밑으로 부풀어 나온 주황 알
      const ry = Math.round(len * 0.55), rx = Math.round(bw * 0.2) + 1, cy = top0 + Math.round(len * 0.55);
      for (let y = -ry; y <= ry; y++) for (let x = -rx; x <= rx; x++) {
        if ((x * x) / (rx * rx) + (y * y) / (ry * ry) > 1) continue;
        const dot = (x + y * 3) % 3 === 0;
        put(cx + x, cy + y, dot ? 250 : 224, dot ? 168 : 120, dot ? 70 : 32);
      }
    }
  } else if (kind === 'shrimp' && ind.berried) {
    const cy = y0 + Math.round(bh * 0.62);
    for (let x = x0 + Math.round(bw * 0.3); x < x0 + Math.round(bw * 0.65); x++) for (let y = cy - 1; y <= cy + 1; y++) put(x, y, (x + y) % 2 ? 60 : 90, (x + y) % 2 ? 120 : 150, 120);
  } else if (kind === 'octopus') {
    for (let y = y0; y <= y1; y += 3) for (let x = x0 + ((y >> 1) % 3); x <= x1; x += 4) put(x, y, 250, 236, 226);
  }
  c.putImageData(out, 0, 0);
  return cv;
}

/** 통발에 넣을 낱개 미끼(통발 놓기 창과 같은 거르기) */
function trapBaits(): InvItem[] {
  return InventoryStore.items.filter((i) => isBaitItem(i) && i.qty > 0 && i.slot >= 0);
}

/** 몸길이(m) — 판 그림의 긴 변 */
function lenMOf(ind: TrapIndividual): number {
  const k = trapCatchKind(ind), s = ind.sizeCm / 100;
  return k === 'crab' ? s * 1.9 : k === 'octopus' ? s * 0.55 : k === 'shrimp' ? s * 1.15 : k === 'snail' ? s * 1.1 : s;
}

type Mode = 'loading' | 'trap' | 'held' | 'bait' | 'nogl';

export class TrapPeekPanel extends DraggablePanel {
  private readonly opts: TrapPeekOpen;
  private readonly onResult: (r: TrapPeekResult) => void;
  private api: TrapPeekApi | null = null;
  private mode: Mode = 'loading';
  private readonly viewImg: Phaser.GameObjects.Image;
  private readonly zone: Phaser.GameObjects.Zone;
  private readonly bottom: Phaser.GameObjects.Container;
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly flash: Phaser.GameObjects.Text;
  private readonly byId = new Map<string, TrapIndividual>();
  private readonly kept: TrapIndividual[] = [];
  private readonly released: TrapIndividual[] = [];
  private readonly escaped: TrapIndividual[] = [];
  private readonly vy: number;
  private drag: { x: number; y: number; moved: number; down: boolean } | null = null;
  private heldId: string | null = null;
  private sawUnder = false;
  private pickedBait: InvItem | null = null;
  private emitted = false;
  private flashMs = 0;
  private t0 = 0;
  private readonly onMove = (p: Phaser.Input.Pointer): void => this.pointerMove(p);
  private readonly onUp = (p: Phaser.Input.Pointer): void => this.pointerUp(p);
  private readonly onTick = (_t: number, d: number): void => this.tick(d);

  constructor(scene: Phaser.Scene, opts: TrapPeekOpen, playerScreenX: number, onResult: (r: TrapPeekResult) => void, onClose: () => void) {
    // 주인공 옆(던진 쪽 반대편) — 화면 안
    const side = playerScreenX < GAME_WIDTH / 2 ? 1 : -1;
    const x = Math.round(Math.max(16, Math.min(GAME_WIDTH - W - 16, playerScreenX + side * 60 - (side < 0 ? W : 0))));
    super(scene, { x, y: Math.max(16, Math.round((GAME_HEIGHT - H) / 2) - 20), width: W, height: H, title: t(opts.spec.nameKo), onClose, depth: 870 });
    this.opts = opts;
    this.onResult = onResult;
    this.vy = this.contentTop + 6;
    opts.catch.forEach((ind, i) => this.byId.set(`c${i}`, ind));
    // 3D 그림 — 1px 그대로
    if (!scene.textures.exists(TEX)) scene.textures.createCanvas(TEX, VW, VH);
    this.viewImg = scene.add.image(VX, this.vy, TEX).setOrigin(0, 0);
    this.g = scene.add.graphics();
    this.zone = scene.add.zone(VX, this.vy, VW, VH).setOrigin(0, 0).setInteractive({ useHandCursor: true });
    this.zone.on('pointerdown', (p: Phaser.Input.Pointer) => { this.drag = { x: p.x, y: p.y, moved: 0, down: true }; });
    this.flash = scene.add.text(VX + VW / 2, this.vy + 14, '', worldLabelStyle(13)).setOrigin(0.5, 0).setVisible(false);
    this.bottom = scene.add.container(0, this.vy + VH + 6);
    this.add([this.viewImg, this.g, this.zone, this.flash, this.bottom]);
    scene.input.on('pointermove', this.onMove);
    scene.input.on('pointerup', this.onUp);
    scene.events.on('update', this.onTick);
    this.applyFix();
    void this.boot();
  }

  private async boot(): Promise<void> {
    try {
      const [THREE, mod] = await Promise.all([import('three'), import('../fp3d/trapPeek3d.mjs')]);
      if (!this.active) return;
      const items: TrapPeekItem[] = [...this.byId].map(([id, ind]) => {
        const top = topCanvas(this.scene, ind);
        const kind = trapCatchKind(ind);
        const shape = trapShape(this.opts);
        return {
          id, kind, top, under: underCanvas(top, ind), lenM: lenMOf(ind), escapeSec: kind === 'octopus' ? octopusEscapeSec(ind) : 0,
          hold: trapClingHold(ind, shape === 'pot' || shape === 'pvc'),
          vox: { id: ind.creatureId, isFish: !!ind.isFishSpecies, sizeCm: ind.sizeCm, sex: ind.sex, berried: !!ind.berried, artKey: voxArtKey(ind) },
        };
      });
      this.api = mod.createTrapPeek({ THREE: THREE as unknown, w: VW, h: VH, trap: trapShape(this.opts), items, artOf: artReader(this.scene) });
      this.setMode(this.byId.size ? 'trap' : 'bait');
      this.maybeTour();
    } catch {
      // WebGL을 못 쓰면 — 알리고, 남은 것은 되는 대로(돌려보낼 것은 놓아주고 나머지는 담는다)
      this.setMode('nogl');
      for (const ind of this.byId.values()) (ind.undersized || ind.berried || ind.closed ? this.released : this.kept).push(ind);
      this.byId.clear();
      this.showFlash('그림을 그릴 수 없다', 2000);
      this.scene.time.delayedCall(1200, () => { if (this.active) this.setMode('bait'); });
    }
  }

  // ═══════════ 그리기 ═══════════
  private tick(deltaMs: number): void {
    if (!this.active) return;
    const dt = Math.min(0.05, deltaMs / 1000);
    this.t0 += dt;
    if (this.flashMs > 0) { this.flashMs -= deltaMs; if (this.flashMs <= 0) this.flash.setVisible(false); }
    if (!this.api) return;
    const ev = this.api.render(dt);
    for (const e of ev) {
      if (e.type === 'poured') { this.setMode('trap'); continue; }
      const ind = this.byId.get(e.id);
      if (!ind) continue;
      if (e.type === 'escape') {
        this.byId.delete(e.id);
        this.escaped.push(ind);
        playSfx('plop', { gain: 0.6, pitch: 1.2 });
        this.showFlash('빠져나갔다', 1300);
        if (!this.byId.size) this.setMode('bait');
      } else if (e.type === 'out') {
        playSfx('work_step', { gain: 0.5, pitch: 0.8 });
      }
    }
    const tex = this.scene.textures.get(TEX) as Phaser.Textures.CanvasTexture;
    const ctx = tex.getContext();
    ctx.drawImage(this.api.canvas, 0, 0);
    tex.refresh();
    if (this.mode === 'held') this.drawRuler();
    if (this.mode === 'held' && !this.sawUnder && this.api.showingUnder()) this.sawUnder = true;
  }

  private showFlash(s: string, ms: number): void {
    this.flash.setText(t(s)).setVisible(true);
    this.flashMs = ms;
  }

  /** 아래 칸을 그 판에 맞게 다시 짠다 */
  private setMode(m: Mode): void {
    this.mode = m;
    this.bottom.removeAll(true);
    for (const o of this.baitParts) o.destroy();
    this.baitParts = [];
    this.g.clear();
    const sc = this.scene;
    if (m === 'trap') {
      // 닫힌 통발 — 「쏟기」(문을 열고 바구니에 쏟는다) · 쏟은 뒤에는 담은 것 줄
      if (this.api?.phase === 'closed') this.bottom.add(this.button(W - VX - 96, 26, 96, '쏟기', () => this.pour()));
      this.drawKeptStrip();
    } else if (m === 'held') {
      const ind = this.heldInd();
      if (!ind) return;
      const name = sc.add.text(VX, 2, `${ind.nameKo}  ${ind.sizeCm}cm`, { fontFamily: FONT, fontSize: '13px', color: '#f0ece1' });
      this.bottom.add(name);
      this.bottom.add(this.button(W - VX - 132, 26, 62, '담기', () => this.decide('keep')));
      this.bottom.add(this.button(W - VX - 64, 26, 64, '놓아주기', () => this.decide('release')));
    } else if (m === 'bait') {
      this.api?.holdItem(null);
      const baits = trapBaits().slice(0, 5);
      const cw = 40;
      baits.forEach((b, i) => {
        const x = VX + 6 + i * (cw + 4), y = this.vy + VH - cw - 6;
        const bg = sc.add.rectangle(x, y, cw, cw, 0x1f2a2e, 0.92).setOrigin(0, 0).setStrokeStyle(1, 0x3a4a52).setInteractive({ useHandCursor: true });
        const ik = b.iconTexture ? fishIconKey(b.iconTexture) : '';
        const icon = ik && sc.textures.exists(ik) ? sc.add.image(x + cw / 2, y + cw / 2, ik).setDisplaySize(32, 32) : null;
        bg.on('pointerdown', () => {
          this.pickedBait = b;
          playSfx('item_move', { gain: 0.5 });
          this.setMode('bait');
        });
        if (this.pickedBait?.id === b.id) bg.setStrokeStyle(2, 0xe5a93b);
        this.add([bg, ...(icon ? [icon] : [])]);
        this.baitParts.push(bg, ...(icon ? [icon] : []));   // 판이 바뀌면 지운다(위 정리)
      });
      const re = this.button(VX, 26, 136, '다시 던지기', () => {
        if (!this.pickedBait) { playSfx('deny', { gain: 0.5 }); return; }
        this.finish(this.pickedBait);
      });
      re.setAlpha(this.pickedBait ? 1 : 0.4).setVisible(baits.length > 0);
      this.bottom.add(re);
      this.bottom.add(this.button(W - VX - 96, 26, 96, '거두기', () => this.finish(null)));
      this.drawKeptStrip();
    }
    this.applyFix();
  }
  private baitParts: Phaser.GameObjects.GameObject[] = [];

  private button(x: number, y: number, w: number, label: string, onClick: () => void): Phaser.GameObjects.Container {
    const sc = this.scene, h = 26;
    const c = sc.add.container(x, y);
    const r = sc.add.rectangle(0, 0, w, h, 0x2a3a42, 1).setOrigin(0, 0).setStrokeStyle(1, 0xc8963c).setInteractive({ useHandCursor: true });
    const tx = sc.add.text(w / 2, h / 2, t(label), { fontFamily: FONT, fontSize: '13px', color: '#fff6e0', fontStyle: 'bold' }).setOrigin(0.5);
    r.on('pointerdown', onClick);
    c.add([r, tx]);
    c.setSize(w, h);
    return c;
  }

  /** 담은 것 — 아래 칸 왼쪽에 16px 그림 줄 */
  private drawKeptStrip(): void {
    const sc = this.scene;
    const y = this.mode === 'bait' ? 0 : 6;
    this.kept.slice(-10).forEach((ind, i) => {
      const cv = topCanvas(sc, ind);
      const key = `trap_peek_kept_${this.kept.indexOf(ind)}_${ind.creatureId}`;
      if (!sc.textures.exists(key)) sc.textures.addCanvas(key, cv);
      const img = sc.add.image(VX + 8 + i * 18, y + 9, key).setOrigin(0.5);
      const s = 16 / Math.max(cv.width, cv.height);
      img.setScale(s >= 1 ? 1 : 1 / Math.ceil(1 / s));
      this.bottom.add(img);
    });
  }

  /** 자 — 몸길이 · 금지체장 빨간 눈금 */
  private drawRuler(): void {
    const ind = this.heldInd();
    const g = this.g;
    g.clear();
    if (!ind) return;
    const legal = ind.isFishSpecies
      ? resolveLegal(FISH_DATABASE.find((f) => f.id === ind.creatureId) ?? {}, this.opts.regionId).minLegalSizeCm
      : resolveLegal(getCreatureById(ind.creatureId) ?? {}, this.opts.regionId).minLegalSizeCm;
    const ox = VX, oy = this.vy + VH + 6 + 20;
    const maxCm = Math.min(44, Math.max(ind.sizeCm, legal) + 4);
    const w = Math.round(maxCm * CM_PX);
    g.fillStyle(0xe8d8a8, 1).fillRect(ox, oy, w, 5);
    g.fillStyle(0x5a4a2a, 1);
    for (let c = 0; c <= maxCm; c++) g.fillRect(ox + c * CM_PX, oy, 1, c % 5 === 0 ? 4 : 2);
    if (legal > 0 && legal <= maxCm) g.fillStyle(0xd84a3a, 1).fillRect(ox + Math.round(legal * CM_PX), oy - 2, 1, 9);
    const sx = ox + Math.min(w, Math.round(ind.sizeCm * CM_PX));
    g.fillStyle(0x2a6ab4, 1).fillRect(ox, oy + 5, sx - ox, 2);
  }

  private heldInd(): TrapIndividual | undefined { return this.heldId ? this.byId.get(this.heldId) : undefined; }

  // ═══════════ 입력 ═══════════
  private local(p: Phaser.Input.Pointer): { x: number; y: number } { return { x: p.x - this.x - VX, y: p.y - this.y - this.vy }; }

  private pointerMove(p: Phaser.Input.Pointer): void {
    if (this.api && this.mode === 'trap') { const l = this.local(p); this.api.hover(l.x, l.y); }
    if (!this.drag?.down || !this.api) return;
    const dx = p.x - this.drag.x, dy = p.y - this.drag.y;
    this.drag.moved += Math.abs(dx) + Math.abs(dy);
    this.drag.x = p.x; this.drag.y = p.y;
    if (this.mode !== 'trap' && this.mode !== 'held') return;
    // 기울인 통발 — 좌우로 세게 끌면 흔들린다(그물에 붙어 버티던 것이 떨어진다)
    if (this.mode === 'trap' && this.api.phase === 'pouring' && this.api.clingersLeft()) {
      if (this.api.shake(potShakeGain(dx))) playSfx('work_step', { gain: 0.6, pitch: 1.2 });
      this.api.rotate(dx * 0.3, dy);
      return;
    }
    this.api.rotate(dx, dy);
  }

  private pointerUp(p: Phaser.Input.Pointer): void {
    const d = this.drag;
    this.drag = null;
    if (!d?.down || !this.api || d.moved > 6) return;
    if (this.mode !== 'trap') return;
    const l = this.local(p);
    const id = this.api.pick(l.x, l.y);
    if (id) this.grab(id);
  }

  /** 집는다 — 게는 등 쪽에서 · 앞에서 손을 넣으면 집게에 물릴 수 있다 */
  private grab(id: string): void {
    const ind = this.byId.get(id);
    if (!ind || !this.api) return;
    if (trapCatchKind(ind) === 'crab') {
      const deg = this.api.behindDeg(id);
      const gloves = InventoryStore.wearingGloves;
      const p = crabPinchChance(deg, ind) * (gloves ? 0.3 : 1) * GameState.skillMult('hand_injury');
      if (Math.random() < p) {
        GameState.rollStatus('bleed', 1);
        playSfx('deny', { gain: 0.7, pitch: 1.4 });
        this.showFlash('집게에 물렸다', 1400);
        this.scene.cameras.main.shake(120, 0.004);
        if (!gloves) return;   // 맨손이면 놓친다
      }
    }
    // 장어 · 먹장어 — 미끄러워 손에서 빠진다(장갑이면 덜)
    if (Math.random() < slipperyGrabChance(ind, InventoryStore.wearingGloves)) {
      playSfx('plop', { gain: 0.5, pitch: 1.4 });
      this.showFlash('미끄러졌다', 1100);
      return;
    }
    playSfx('item_move', { gain: 0.5 });
    this.heldId = id;
    this.sawUnder = false;
    this.api.holdItem(id);
    this.setMode('held');
  }

  /** 문을 열고 바구니에 쏟는다 */
  private pour(): void {
    if (!this.api?.pour()) return;
    playSfx('work_step', { gain: 0.7, pitch: 0.7 });
    this.setMode('trap');
  }

  private decide(what: 'keep' | 'release'): void {
    const id = this.heldId, ind = this.heldInd();
    if (!id || !ind || !this.api) return;
    this.api.remove(id);
    this.byId.delete(id);
    this.heldId = null;
    if (what === 'keep') { this.kept.push(ind); playSfx('cooler_in', { gain: 0.6 }); }
    else { this.released.push(ind); playSfx('plop', { gain: 0.7 }); }
    this.setMode(this.byId.size ? 'trap' : 'bait');
  }

  /** ESC — 든 것이 있으면 통발에 도로 넣는다(창을 닫지 않는다) */
  onEscIntercept(): boolean {
    if (this.mode !== 'held' || !this.api) return false;
    this.api.putBack();
    this.heldId = null;
    this.setMode('trap');
    return true;
  }

  // ═══════════ 가이드 ═══════════
  private maybeTour(): void {
    const id = 'trap_peek_4082';
    if (!guideTipsEnabled() || tourSeen(id)) return;
    const view = (): Phaser.Geom.Rectangle => new Phaser.Geom.Rectangle(this.x + VX, this.y + this.vy, VW, VH);
    const firstCrab = [...this.byId].find(([, i]) => trapCatchKind(i) === 'crab')?.[0];
    const crabRect = (): Phaser.Geom.Rectangle | null => {
      const s = firstCrab && this.api?.screenOf(firstCrab);
      return s ? new Phaser.Geom.Rectangle(this.x + VX + s.x - 18, this.y + this.vy + s.y - 18, 36, 36) : null;
    };
    const pourRect = (): Phaser.Geom.Rectangle => new Phaser.Geom.Rectangle(this.x + W - VX - 96, this.y + this.vy + VH + 6 + 26, 96, 26);
    GuideTour.request(this.scene, () => ({
      id, alive: () => this.active,
      anchor: () => new Phaser.Geom.Rectangle(this.x, this.y, W, H),
      steps: [
        { text: '끌어서 돌려 보기', target: view, gesture: 'drag' as const },
        { text: '쏟기', target: pourRect, wait: () => this.api?.phase !== 'closed' },
        { text: '좌우로 흔들어 떼기', target: view, gesture: 'drag' as const, wait: () => this.api?.phase === 'tray', skipIf: () => this.api?.phase === 'tray' },
        { text: '게는 등 쪽에서 집기', target: () => crabRect() ?? view(), skipIf: () => !firstCrab },
        { text: '집은 것은 뒤집어 보기', target: view },
      ],
    }), { preempt: true });
  }

  // ═══════════ 끝 ═══════════
  private finish(rebait: InvItem | null): void {
    this.sendResult(rebait);
    this.requestClose();
  }

  private sendResult(rebait: InvItem | null): void {
    if (this.emitted) return;
    this.emitted = true;
    // 고르지 않은 것은 바다로(빠져나간 것은 이미 바다에 있다)
    const rest = [...this.byId.values()];
    this.onResult({ kept: this.kept.slice(), released: [...this.released, ...rest, ...this.escaped], rebait });
  }

  // ═══════════ dev · 검증 ═══════════
  devState(): { mode: Mode; left: number; kept: number; released: number; escaped: number; held: string | null; under: boolean } {
    return { mode: this.mode, left: this.byId.size, kept: this.kept.length, released: this.released.length, escaped: this.escaped.length, held: this.heldId, under: this.sawUnder };
  }
  devIds(): string[] { return [...this.byId.keys()]; }
  devGrab(id: string): void { this.grab(id); }
  devRotate(dx: number, dy: number): void { this.api?.rotate(dx, dy); }
  devDecide(what: 'keep' | 'release'): void { this.decide(what); }
  devBehind(id: string): number { return this.api?.behindDeg(id) ?? -1; }
  devShakePot(n: number): boolean { let out = false; for (let i = 0; i < n; i++) out = this.api?.shake(potShakeGain(200)) || out; return out; }
  devPour(): void { this.pour(); }
  devPhase(): string { return this.api?.phase ?? 'none'; }
  devVoxCount(): number { return this.api?.voxCount() ?? 0; }
  devHover(sx: number, sy: number): void { this.api?.hover(sx, sy); }
  devScreenOf(id: string): { x: number; y: number } | null { return this.api?.screenOf(id) ?? null; }
  devPickBait(i = 0): void { const b = trapBaits()[i]; if (b) { this.pickedBait = b; this.setMode('bait'); } }
  devFinish(rebait: boolean): void { this.finish(rebait ? this.pickedBait : null); }

  destroy(fromScene?: boolean): void {
    if (this.scene) {
      this.sendResult(null);
      this.scene.input.off('pointermove', this.onMove);
      this.scene.input.off('pointerup', this.onUp);
      this.scene.events.off('update', this.onTick);
    }
    for (const o of this.baitParts) o.destroy();
    this.api?.dispose();
    this.api = null;
    super.destroy(fromScene);
  }
}
