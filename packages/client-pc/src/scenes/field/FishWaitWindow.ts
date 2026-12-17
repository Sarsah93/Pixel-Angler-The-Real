/**
 * @file FishWaitWindow.ts
 * @description 375 기다림 창 — 찌 · 원투(봉돌) 채비를 던진 뒤 탑다운에 남아 작은 창으로 찌 · 초릿대를 본다
 * (345 계획 A1 · 사용자 결정 「탑다운 + 작은 창 · 그 자리에 선 채 · 탑다운에서 바로 챔질 · 루어는 1인칭」).
 *
 * - 1인칭 씬은 보이지 않은 채 기다림(조류 · 침강 · 입질)을 굴리고, 3D 엔진이 그린 화면 텍스처(`fp3d_view`)를 이 창이 잘라 보인다
 *   — 찌 채비는 찌를, 원투는 초릿대 끝을 가운데에 두고 정수 3배로 늘린다(엔진은 창 모드에서 굵은 점 640 × 360).
 * - 입질이 오면 테두리가 황동으로 깜빡인다(소리는 필드가 낸다). 창을 누르면 화면 전체 1인칭으로 펼친다.
 * - 창 자리는 주인공 옆 · 던진 쪽의 반대편이다. 필드 HUD 예약 영역(`ui/ScreenReserve`)과 겹치면 다른 후보로 옮긴다.
 * - 창 안에는 글을 넣지 않는다(R11 · R15) — 제목 띠의 한 낱말(「찌」 · 「초릿대」)만.
 */

import Phaser from 'phaser';
import { GAME_WIDTH, GAME_HEIGHT } from '../../PhaserConfig.js';
import { UI } from '../../ui/UiTheme.js';
import { fieldReserved, overlapsReserved, tagUiRect } from '../../ui/ScreenReserve.js';
import { makeKeyChip } from '../../fp3d/FpHud.js';
import { worldLabelStyle } from '../../ui/WorldLabel.js';
import { HOLDER_SNAP_W, HOLDER_SNAP_H, type HolderSnap } from './RodHolderWindows.js';

const TEX_KEY = 'fp3d_view';
/** 창 안쪽(그림) 크기 — 엔진 텍스처 64 × 44점을 3배 */
const K = 3, CW = 64, CH = 44;
const IW = CW * K, IH = CH * K;
const BAND = 16;
/** 375(2) 거치대 창 배경 — 엔진 화면을 이 배만큼 넓게 잘라 줄인다 */
const SNAP_ZOOM = 6;
const W = IW + 4, H = IH + BAND + 4;

export interface FishWaitFocus {
  /** 엔진 화면 자리(0~1) */
  p: [number, number];
  /** 엔진 텍스처 크기 */
  size: [number, number];
  /** 입질 중 */
  bite: boolean;
  /** 375(2) 릴 자리(엔진 화면 0~1) — 거치대 창의 대 방향 */
  reel?: [number, number] | null;
}

export class FishWaitWindow {
  readonly root: Phaser.GameObjects.Container;
  private readonly frame: Phaser.GameObjects.Graphics;
  private readonly title: Phaser.GameObjects.Text;
  private readonly hit: Phaser.GameObjects.Zone;
  private img?: Phaser.GameObjects.Image;
  private cx = -1;
  private cy = -1;
  private blinkT = 0;
  private placeT = 0;
  private x = 0;
  private y = 0;
  /** 창 아래 가리킴 칩(창을 따라 옮긴다) */
  private readonly hints = new Set<Phaser.GameObjects.Container>();

  constructor(
    private readonly scene: Phaser.Scene,
    kind: 'float' | 'tip',
    private readonly anchor: () => { px: number; py: number; dirX: number },
    onOpen: () => void,
    onStrike: () => void,
  ) {
    this.root = scene.add.container(0, 0).setDepth(195).setScrollFactor(0);
    this.frame = scene.add.graphics().setScrollFactor(0);
    this.title = scene.add.text(0, 0, kind === 'float' ? '찌' : '초릿대', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px', color: '#f6d58a', fontStyle: 'bold',
    }).setScrollFactor(0);
    this.hit = scene.add.zone(0, 0, W, H).setOrigin(0, 0).setScrollFactor(0).setInteractive({ useHandCursor: true });
    this.hit.on('pointerdown', (p: Phaser.Input.Pointer) => { if (p.rightButtonDown()) onStrike(); else onOpen(); });
    this.root.add([this.frame, this.title, this.hit]);
    this.place(true);
  }

  /** 창 안쪽 화면 사각형(겹침 · 클릭 판정) */
  get rect(): Phaser.Geom.Rectangle { return new Phaser.Geom.Rectangle(this.x, this.y, W, H); }

  /** 자리 — 주인공 옆, 던진 쪽의 반대편 위. HUD와 겹치면 다른 후보 */
  private place(force = false): void {
    const a = this.anchor();
    const gap = 36;
    const left = a.px - gap - W, right = a.px + gap;
    const up = a.py - H - 24, down = a.py + 24;
    const xs = a.dirX >= 0 ? [left, right] : [right, left];
    const cands: [number, number][] = [];
    for (const x of xs) for (const y of [up, down]) cands.push([x, y]);
    const clampX = (x: number): number => Phaser.Math.Clamp(x, 8, GAME_WIDTH - W - 8);
    const clampY = (y: number): number => Phaser.Math.Clamp(y, 8, GAME_HEIGHT - H - 8);
    const reserved = fieldReserved(this.scene);
    let pick: [number, number] | null = null;
    for (const [x, y] of cands) {
      const r = new Phaser.Geom.Rectangle(clampX(x), clampY(y), W, H);
      if (overlapsReserved(r, reserved).length === 0) { pick = [r.x, r.y]; break; }
    }
    pick ??= [clampX(cands[0]![0]), clampY(cands[0]![1])];
    if (!force && Math.abs(pick[0] - this.x) < 2 && Math.abs(pick[1] - this.y) < 2) return;
    this.x = Math.round(pick[0]); this.y = Math.round(pick[1]);
    this.title.setPosition(this.x + 8, this.y + 2);
    this.hit.setPosition(this.x, this.y);
    tagUiRect(this.frame, 'fishWaitWindow', this.x, this.y, W, H);
    for (const b of this.hints) b.setPosition(this.x, this.y);
  }

  /** 한 프레임 — 엔진 화면에서 찌 · 초릿대 자리를 잘라 비춘다 */
  update(focus: FishWaitFocus | null, dt: number): void {
    this.placeT -= dt;
    if (this.placeT <= 0) { this.placeT = 1; this.place(); }
    if (!this.img && this.scene.textures.exists(TEX_KEY)) {
      this.img = this.scene.add.image(0, 0, TEX_KEY).setOrigin(0, 0).setScrollFactor(0).setScale(K);
      this.root.addAt(this.img, 1);
    }
    const bite = !!focus?.bite;
    this.blinkT = bite ? this.blinkT + dt : 0;
    const g = this.frame;
    g.clear();
    const on = bite && Math.sin(this.blinkT * 14) > -0.2;
    g.fillStyle(on ? UI.brass : UI.edge, 1).fillRect(this.x - 2, this.y - 2, W + 4, H + 4);
    g.fillStyle(UI.inset, 1).fillRect(this.x, this.y, W, H);
    g.fillStyle(UI.raised, 1).fillRect(this.x, this.y, W, BAND);
    g.fillStyle(UI.brass, 1).fillRect(this.x, this.y, 3, BAND);
    const img = this.img;
    if (!img || !focus) { img?.setVisible(false); return; }
    const [tw, th] = focus.size;
    // 비출 자리는 부드럽게 따라간다(찌가 출렁일 때 창이 떨지 않게)
    const tx = focus.p[0] * tw, ty = focus.p[1] * th;
    if (this.cx < 0) { this.cx = tx; this.cy = ty; }
    const k = 1 - Math.exp(-dt * 6);
    this.cx += (tx - this.cx) * k; this.cy += (ty - this.cy) * k;
    const sx = Math.round(Phaser.Math.Clamp(this.cx - CW / 2, 0, Math.max(0, tw - CW)));
    const sy = Math.round(Phaser.Math.Clamp(this.cy - CH * 0.55, 0, Math.max(0, th - CH)));
    const ix = this.x + 2, iy = this.y + BAND + 2;
    img.setVisible(true).setCrop(sx, sy, CW, CH).setPosition(ix - sx * K, iy - sy * K);
  }

  /**
   * 375(2) 거치 순간 한 장 — 대 · 손을 뺀 3D 화면(엔진 `EXT.bare`)에서 초릿대 끝 둘레를 잘라 새 텍스처로 남긴다.
   * 거치대 창(`RodHolderWindows`)의 배경이 된다. 초릿대 끝 · 손잡이 쪽 방향은 그 위에 대를 다시 그릴 자리다.
   */
  snapshot(key: string, focus: FishWaitFocus): HolderSnap | null {
    if (!this.scene.textures.exists(TEX_KEY)) return null;
    const src = this.scene.textures.get(TEX_KEY).getSourceImage() as HTMLCanvasElement | HTMLImageElement;
    const [tw, th] = focus.size;
    const px = focus.p[0] * tw, py = focus.p[1] * th;
    // 엔진 화면을 넓게(창의 SNAP_ZOOM배) 잘라 줄인다 — 초릿대 끝 둘레의 하늘만이 아니라 수평선 · 바다까지 든다
    const cw = Math.min(tw, HOLDER_SNAP_W * SNAP_ZOOM), ch = Math.min(th, HOLDER_SNAP_H * SNAP_ZOOM);
    const sx = Math.round(Phaser.Math.Clamp(px - cw / 2, 0, Math.max(0, tw - cw)));
    const sy = Math.round(Phaser.Math.Clamp(py - ch * 0.12, 0, Math.max(0, th - ch)));
    if (this.scene.textures.exists(key)) this.scene.textures.remove(key);
    const ct = this.scene.textures.createCanvas(key, HOLDER_SNAP_W, HOLDER_SNAP_H);
    if (!ct) return null;
    ct.context.imageSmoothingEnabled = true;
    ct.context.drawImage(src, sx, sy, cw, ch, 0, 0, HOLDER_SNAP_W, HOLDER_SNAP_H);
    ct.refresh();
    const reel = focus.reel;
    const butt: [number, number] = reel ? [(reel[0] * tw - px) * HOLDER_SNAP_W / cw, (reel[1] * th - py) * HOLDER_SNAP_H / ch] : [30, 40];
    return { key, tip: [(px - sx) * HOLDER_SNAP_W / cw, (py - sy) * HOLDER_SNAP_H / ch], butt };
  }

  /** 처음 입질 때 한 번 — 창 아래에 「우클릭 챔질」을 가리킨다(R15 · 3.5초) */
  pointStrike(): void { this.pointKey('RMB', '챔질', 0, 3000); }

  /** 405 — 밑밥을 한 번도 던져 보지 않았으면 창 아래에 「C 밑밥」(입질 칩과 겹치지 않게 한 줄 아래) */
  pointChum(): void { this.pointKey('C', '밑밥', 24, 4500); }

  private pointKey(key: string, label: string, dy: number, holdMs: number): void {
    const chip = makeKeyChip(this.scene, key, 12);
    const word = this.scene.add.text(0, 0, label, worldLabelStyle(14)).setOrigin(0, 0.5);
    const y = H + 16 + dy;   // 창 왼쪽 위 기준 — 창이 자리를 옮기면 따라간다
    chip.setPosition(W / 2 - (chip.width + 6 + word.width) / 2 + chip.width / 2, y);
    word.setPosition(chip.x + chip.width / 2 + 6, y);
    const box = this.scene.add.container(this.x, this.y, [chip, word]).setScrollFactor(0);
    chip.setScrollFactor(0); word.setScrollFactor(0);
    this.root.add(box);
    this.hints.add(box);
    this.scene.tweens.add({ targets: box, alpha: { from: 1, to: 0 }, delay: holdMs, duration: 500, onComplete: () => { this.hints.delete(box); box.destroy(); } });
  }

  destroy(): void { this.root.destroy(); }
}
