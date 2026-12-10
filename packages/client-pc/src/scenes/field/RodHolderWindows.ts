/**
 * @file RodHolderWindows.ts
 * @description 375(2) 거치대 창 줄 — 걸어 둔 낚싯대마다 작은 초릿대 창 하나(345 계획 A4 · 사용자 결정 「거치 순간 3D를 찍어 배경」).
 *
 * - 배경은 거치하는 순간의 3D 화면에서 대 · 손을 뺀 한 장이다(엔진 `EXT.bare` — `FishWaitWindow.snapshot`).
 *   텍스처는 세이브에 들지 않는다 — 다시 켜면 하늘 · 바다만 칠한 바탕에 같은 대를 그린다.
 * - 그 위에 초릿대 · 원줄을 점으로 그린다 — 대기 곧게 · 입질 까딱(테두리 황동 깜빡) · 걸림 크게 휘어 들썩 · 밑걸림 휜 채 · 엉킴 살짝 휨.
 * - 화면 고정 줄이다. 필드는 HUD 예약 영역(`ui/ScreenReserve`)을 피해 자리를 찾고, 펼친 1인칭은 왼쪽 위 모서리에 둔다.
 * - 창 안에 글은 없다 — 제목 띠의 번호만(R11 · R15). 잡는 것은 그 대 앞에서 [F](`RodHolderSystem`).
 */

import Phaser from 'phaser';
import { GAME_WIDTH, GAME_HEIGHT } from '../../PhaserConfig.js';
import { UI } from '../../ui/UiTheme.js';
import { fieldReserved, overlapsReserved, tagUiRect } from '../../ui/ScreenReserve.js';
import { worldLabelStyle } from '../../ui/WorldLabel.js';
import { cv } from '../../ui/ColorAssist.js';
import { GameState, type ParkedRodSave } from '../../store/GameState.js';

/** 창 그림 크기(엔진 텍스처 점) · 배율 */
export const HOLDER_SNAP_W = 48;
export const HOLDER_SNAP_H = 32;
const K = 2;
const IW = HOLDER_SNAP_W * K, IH = HOLDER_SNAP_H * K;
const BAND = 14;
const W = IW + 4, H = IH + BAND + 4;
const GAP = 8;

/** 거치 순간 찍은 한 장 — 텍스처 키 · 초릿대 끝(창 점) · 끝에서 릴까지(창 점) */
export interface HolderSnap { key: string | null; tip: [number, number]; butt: [number, number] }

/** 대 id → 찍은 한 장(필드 · 1인칭이 함께 본다 · 메모리만) */
const SNAPS = new Map<string, HolderSnap>();

export function registerHolderSnap(rodId: string, snap: HolderSnap): void { SNAPS.set(rodId, snap); }

/** 텍스처가 없을 때의 대 자리 — 오른쪽 아래에서 위로 세운 대 */
const DEFAULT_SNAP: HolderSnap = { key: null, tip: [24, 7], butt: [30, 40] };

interface Cell { img?: Phaser.GameObjects.Image; key: string | null }

export class RodHolderWindows {
  private readonly root: Phaser.GameObjects.Container;
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly bgG: Phaser.GameObjects.Graphics;
  private readonly nums: Phaser.GameObjects.Text[] = [];
  private readonly cells: Cell[] = [];
  private toast?: Phaser.GameObjects.Text;
  private toastT = 0;
  private placeT = 0;
  private x = 0;
  private y = 0;
  private n = -1;
  private t = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    /** 이 줄에 보일 거치대(놓은 순서) */
    private readonly list: () => readonly ParkedRodSave[],
    /** 'field' = HUD를 피해 자리를 찾는다 · 'fp' = 왼쪽 위 모서리 */
    private readonly mode: 'field' | 'fp',
    depth = 194,
  ) {
    this.root = scene.add.container(0, 0).setDepth(depth).setScrollFactor(0);
    this.bgG = scene.add.graphics().setScrollFactor(0);
    this.g = scene.add.graphics().setScrollFactor(0);
    this.root.add([this.bgG, this.g]);
  }

  /** 줄 전체 사각형(없으면 null) */
  get rect(): Phaser.Geom.Rectangle | null {
    return this.n > 0 ? new Phaser.Geom.Rectangle(this.x, this.y, this.rowW(this.n), H) : null;
  }

  private rowW(n: number): number { return n * W + Math.max(0, n - 1) * GAP; }

  /** 자리 — 필드는 HUD와 겹치지 않는 첫 자리(위 가운데부터 아래로) · 1인칭은 위 가운데 */
  private place(n: number): void {
    const w = this.rowW(n);
    // 1인칭은 왼쪽 위 모서리 — 위 가운데는 오른손으로 든 대가 지나가고 오른쪽 위는 단속 경고 표지 자리다(사용자 제안)
    let pick: [number, number] = this.mode === 'fp' ? [14, 14] : [Math.round(GAME_WIDTH / 2 - w / 2), 10];
    if (this.mode === 'field') {
      const reserved = fieldReserved(this.scene);
      const xs = [GAME_WIDTH / 2 - w / 2, GAME_WIDTH / 2 - w / 2 - 160, GAME_WIDTH / 2 - w / 2 + 160];
      let found = false;
      for (let y = 10; y < GAME_HEIGHT - H - 8 && !found; y += 12) {
        for (const x0 of xs) {
          const x = Phaser.Math.Clamp(x0, 8, GAME_WIDTH - w - 8);
          if (overlapsReserved(new Phaser.Geom.Rectangle(x, y, w, H), reserved).length === 0) { pick = [Math.round(x), y]; found = true; break; }
        }
      }
    }
    this.x = pick[0]; this.y = pick[1];
    tagUiRect(this.bgG, 'rodHolderWindows', this.x, this.y, w, H);
  }

  /** 줄 수가 바뀌면 칸을 다시 만든다 */
  private rebuild(list: readonly ParkedRodSave[]): void {
    for (const c of this.cells) c.img?.destroy();
    this.cells.length = 0;
    for (const t of this.nums) t.destroy();
    this.nums.length = 0;
    this.n = list.length;
    this.place(this.n);
    list.forEach((_r, i) => {
      const num = this.scene.add.text(0, 0, String(i + 1), {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: '#f6d58a', fontStyle: 'bold',
      }).setScrollFactor(0);
      this.nums.push(num);
      this.cells.push({ key: null });
      this.root.add(num);
    });
    this.root.bringToTop(this.g);
  }

  /** 한 프레임 */
  update(dt: number): void {
    const list = this.list();
    this.t += dt;
    if (list.length !== this.n) this.rebuild(list);
    this.placeT -= dt;
    if (this.placeT <= 0 && this.n > 0) { this.placeT = 1; this.place(this.n); }
    if (this.toast && (this.toastT -= dt) <= 0) { this.toast.destroy(); this.toast = undefined; }
    const g = this.g, bg = this.bgG;
    g.clear(); bg.clear();
    if (this.n <= 0) return;
    const pruneKeep = new Set(GameState.parkedRods.map((r) => r.id));
    for (const id of [...SNAPS.keys()]) {
      if (pruneKeep.has(id)) continue;
      const k = SNAPS.get(id)?.key;
      SNAPS.delete(id);
      if (k && this.scene.textures.exists(k)) this.scene.textures.remove(k);
    }
    list.forEach((rod, i) => {
      const x = this.x + i * (W + GAP), y = this.y;
      const ix = x + 2, iy = y + BAND + 2;
      const snap = SNAPS.get(rod.id) ?? DEFAULT_SNAP;
      const alert = rod.phase === 'bite' || rod.phase === 'hooked';
      const on = alert && Math.sin(this.t * (rod.phase === 'hooked' ? 20 : 14)) > -0.2;
      bg.fillStyle(on ? cv(UI.brass) : UI.edge, 1).fillRect(x - 2, y - 2, W + 4, H + 4);
      bg.fillStyle(UI.inset, 1).fillRect(x, y, W, H);
      bg.fillStyle(UI.raised, 1).fillRect(x, y, W, BAND);
      bg.fillStyle(UI.brass, 1).fillRect(x, y, 3, BAND);
      this.nums[i]?.setPosition(x + 7, y + 1);
      // 배경 — 찍은 한 장 · 없으면 하늘과 바다
      const cell = this.cells[i]!;
      const key = snap.key && this.scene.textures.exists(snap.key) ? snap.key : null;
      if (cell.key !== key) {
        cell.img?.destroy(); cell.img = undefined; cell.key = key;
        if (key) { cell.img = this.scene.add.image(0, 0, key).setOrigin(0, 0).setScrollFactor(0).setScale(K); this.root.addAt(cell.img, 1); }
      }
      if (cell.img) cell.img.setPosition(ix, iy);
      else {
        bg.fillStyle(0x26395a, 1).fillRect(ix, iy, IW, Math.round(IH * 0.42));
        bg.fillStyle(0x1d2d48, 1).fillRect(ix, iy + Math.round(IH * 0.42), IW, Math.round(IH * 0.12));
        bg.fillStyle(0x235582, 1).fillRect(ix, iy + Math.round(IH * 0.54), IW, IH - Math.round(IH * 0.54));
      }
      this.drawRod(ix, iy, snap, rod);
    });
  }

  /** 초릿대 · 원줄 — 창 점 단위(정수 K배)로 찍는다 */
  private drawRod(ix: number, iy: number, snap: HolderSnap, rod: ParkedRodSave): void {
    const g = this.g;
    const seed = rod.parkedAtMs % 1000;
    const t = this.t;
    const shake = rod.phase === 'bite' ? Math.sin(t * 18 + seed) * 1.3 * (0.6 + 0.4 * Math.abs(Math.sin(t * 2.3))) : 0;
    const bend = rod.phase === 'hooked' ? 4.5 + Math.sin(t * 7 + seed) * 1.4
      : rod.phase === 'snagged' ? 3.5 : rod.phase === 'tangled' ? 1.5 : 0;
    const [tx0, ty0] = snap.tip;
    const bl = Math.hypot(snap.butt[0], snap.butt[1]) || 1;
    const bx = snap.butt[0] / bl, by = snap.butt[1] / bl;
    // 끝은 아래로 휘고(걸림 · 밑걸림) 옆으로 까딱인다(입질)
    const tx = tx0 - by * shake, ty = ty0 + bend + bx * shake * 0.4;
    // 끝에서 릴까지 — 창 밖으로 나가도 된다(점은 창 안만 찍는다) · 너무 짧으면 12점까지 늘인다
    const L = Math.max(12, bl);
    const baseX = tx0 + bx * L, baseY = ty0 + by * L;
    const cx = (baseX + tx0) / 2 - by * bend * 0.6, cy = (baseY + ty0) / 2 + bend * 0.35;
    const dot = (px: number, py: number, col: number, alpha = 1): void => {
      const qx = Math.round(px), qy = Math.round(py);
      if (qx < 0 || qy < 0 || qx >= HOLDER_SNAP_W || qy >= HOLDER_SNAP_H) return;
      g.fillStyle(col, alpha).fillRect(ix + qx * K, iy + qy * K, K, K);
    };
    // 원줄 — 끝에서 물 쪽 아래로 늘어진다
    const lx = tx - 5, ly = HOLDER_SNAP_H;
    for (let s = 0; s <= 1; s += 1 / 40) {
      const sag = Math.sin(s * Math.PI) * 2;
      dot(tx + (lx - tx) * s - sag, ty + (ly - ty) * s, 0xd8d3c4, 0.75);
    }
    // 대 — 손잡이 쪽은 두 점 굵기 · 끝으로 갈수록 한 점
    const steps = 70;
    for (let k = 0; k <= steps; k++) {
      const s = k / steps;   // 0 = 손잡이 · 1 = 끝
      const u = 1 - s;
      const px = u * u * baseX + 2 * u * s * cx + s * s * tx;
      const py = u * u * baseY + 2 * u * s * cy + s * s * ty;
      dot(px, py, 0x2a2018);
      if (s < 0.55) dot(px + 1, py, 0x3a2c20);
    }
    dot(tx, ty, cv(0xe0453a));
  }

  /** 1인칭 — 다른 대에 생긴 일 한 줄(줄 아래 3.5초) */
  flash(msg: string): void {
    const r = this.rect;
    if (!r) return;
    this.toast?.destroy();
    this.toast = this.scene.add.text(r.x, r.bottom + 6, msg, worldLabelStyle(12, { wrap: Math.max(260, r.width) })).setOrigin(0, 0).setScrollFactor(0);
    this.root.add(this.toast);
    this.toastT = 3.5;
  }

  /** 처음 걸어 둔 순간 한 번 — 줄을 황동 테로 짚는다(R15 · 3.5초) */
  pointOnce(): void {
    const r = this.rect;
    if (!r) return;
    const ring = this.scene.add.graphics().setScrollFactor(0);
    ring.lineStyle(3, UI.brassLight, 1).strokeRect(r.x - 6, r.y - 6, r.width + 12, r.height + 12);
    const word = this.scene.add.text(r.centerX, r.bottom + 10, '걸어 둔 낚싯대', worldLabelStyle(13)).setOrigin(0.5, 0).setScrollFactor(0);
    this.root.add([ring, word]);
    this.scene.tweens.add({ targets: ring, alpha: { from: 1, to: 0.25 }, yoyo: true, repeat: 4, duration: 320 });
    this.scene.tweens.add({ targets: [ring, word], alpha: 0, delay: 3200, duration: 400, onComplete: () => { ring.destroy(); word.destroy(); } });
  }

  /** 접히는 그림 — 기다림 창 자리에서 줄의 마지막 칸으로 황동 테가 줄어든다 */
  foldFrom(from: Phaser.Geom.Rectangle): void {
    const r = this.rect;
    if (!r) return;
    const to = new Phaser.Geom.Rectangle(r.right - W, r.y, W, H);
    const ghost = this.scene.add.graphics().setScrollFactor(0).setDepth(this.root.depth + 1);
    const p = { k: 0 };
    this.scene.tweens.add({
      targets: p, k: 1, duration: 260, ease: 'Quad.easeIn',
      onUpdate: () => {
        const x = from.x + (to.x - from.x) * p.k, y = from.y + (to.y - from.y) * p.k;
        const w = from.width + (to.width - from.width) * p.k, h = from.height + (to.height - from.height) * p.k;
        ghost.clear().lineStyle(2, UI.brass, 1 - p.k * 0.5).strokeRect(x, y, w, h);
      },
      onComplete: () => ghost.destroy(),
    });
  }

  setVisible(v: boolean): void { this.root.setVisible(v); }

  destroy(): void {
    this.toast?.destroy();
    this.root.destroy();
  }
}
