/**
 * @file GuideHand.ts
 * @description 385 — 가이드의 **흰 장갑 손**(사용자 지시 「흰 장갑 픽셀 손으로 바로」 · Gapday 가이드 규칙 — 손 제스처로 할 일을 보인다).
 *
 * 글로 「누르세요 · 끄세요」라고 쓰지 않고, 손이 그 동작을 **해 보인다**(R15 — 가리킴).
 *  - tap   : 손가락이 다가와 꾹 누른다(눌린 자리에 물결 고리)
 *  - tap2  : 두 번 빠르게
 *  - hover : 대상 위에 떠서 살짝 흔들린다(마우스 올리기 · 설명 단계 · 세상 안 코치)
 *  - drag  : 집어서(누름) 끌어다(잔상 점선) 놓는다
 *  - wheel : 손가락 옆에 위아래 화살 — 휠 굴리기
 *  - rtap  : 누르면서 작은 마우스의 오른쪽 단추가 빛난다 — 우클릭
 * 대상이 바뀌면 손은 새 자리로 **미끄러져 간다**(순간이동하지 않는다 — 눈이 따라간다).
 * 해냈을 때는 `burst`(반짝 터짐) · `floatResult`(+3 같은 결과 숫자 — 흰 테 글자)를 띄운다.
 * 그림은 1px 도트 장갑(16 × 19)을 정수 2배로 — 손끝(검지 끝)이 원점이다.
 */
import Phaser from 'phaser';
import { worldLabelStyle } from './WorldLabel.js';

export type GuideGesture = 'tap' | 'tap2' | 'hover' | 'drag' | 'wheel' | 'rtap' | 'none';

type Rect = Phaser.Geom.Rectangle;

const GLOVE_KEY = 'guide_glove385';
/** 기본 배율(세상 안 코치) — 막는 단계는 3배(참고 화면처럼 큰 손) */
const SCALE = 2;
/** 1 먹선 · 2 흰 장갑 · 3 그늘 · 4 소매 */
const GLOVE: string[] = [
  '....11..........',
  '...1221.........',
  '...1221.........',
  '...1221.........',
  '...1221.........',
  '...122111.......',
  '...12212211.....',
  '.1112212212111..',
  '122122122122221.',
  '1222222222222231',
  '1222222222222231',
  '.122222222222231',
  '.122222222222231',
  '..12222222222331',
  '..1222222222231.',
  '...12222222231..',
  '...14444444441..',
  '...14444444441..',
  '...11111111111..',
];
const PAL: Record<string, number> = { 1: 0x1b1d22, 2: 0xf7f6f1, 3: 0xc3c7cf, 4: 0xd6d9de };
/** 손끝(검지 끝) — 그림 안 좌표 */
const TIP = { x: 4.5, y: 0.5 };

function ensureGlove(scene: Phaser.Scene): void {
  if (scene.textures.exists(GLOVE_KEY)) return;
  const g = scene.make.graphics({}, false);
  GLOVE.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const c = PAL[row[x]];
      if (c === undefined) continue;
      g.fillStyle(c, 1); g.fillRect(x, y, 1, 1);
    }
  });
  g.generateTexture(GLOVE_KEY, GLOVE[0].length, GLOVE.length);
  g.destroy();
}

const easeInOut = (t: number): number => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

export class GuideHand {
  private readonly img: Phaser.GameObjects.Image;
  private readonly fx: Phaser.GameObjects.Graphics;
  private cur: { x: number; y: number } | null = null;
  private clock = 0;
  private lastGesture: GuideGesture = 'none';

  constructor(scene: Phaser.Scene, depth: number) {
    ensureGlove(scene);
    this.fx = scene.add.graphics().setDepth(depth).setScrollFactor(0);
    this.img = scene.add.image(0, 0, GLOVE_KEY).setDepth(depth + 0.1).setScrollFactor(0)
      .setOrigin(TIP.x / GLOVE[0].length, TIP.y / GLOVE.length).setScale(SCALE).setVisible(false);
  }

  destroy(): void { this.img.destroy(); this.fx.destroy(); }

  /** 매 프레임 — 대상이 없거나 가려지면 숨는다 */
  update(dt: number, gesture: GuideGesture, target: Rect | null, dragTo: Rect | null, scale = SCALE): void {
    this.fx.clear();
    if (gesture === 'none' || !target) { this.img.setVisible(false); this.cur = null; return; }
    if (gesture !== this.lastGesture) { this.clock = 0; this.lastGesture = gesture; }
    this.clock += dt;
    const tx = target.centerX, ty = target.centerY;
    let want = { x: tx, y: ty }, press = 0, alpha = 1;
    const g = this.fx;
    if (gesture === 'drag' && dragTo) {
      const p = (this.clock % 2000) / 2000;
      const to = { x: dragTo.centerX, y: dragTo.centerY };
      const m = p < 0.2 ? 0 : p < 0.75 ? easeInOut((p - 0.2) / 0.55) : 1;
      want = { x: tx + (to.x - tx) * m, y: ty + (to.y - ty) * m };
      press = p > 0.12 && p < 0.8 ? 1 : 0;
      alpha = p > 0.88 ? 1 - (p - 0.88) / 0.12 : 1;
      if (m > 0.02) this.dotted(tx, ty, want.x, want.y, 0xffffff, 0.75 * alpha);
      if (p > 0.75 && p < 0.9) this.ring(to.x, to.y, (p - 0.75) / 0.15, 0x8affb0);
      // 큰 움직임 중에는 미끄러짐(glide) 대신 바로 따라간다
      this.cur = { ...want };
    } else if (gesture === 'tap' || gesture === 'rtap' || gesture === 'tap2') {
      const period = gesture === 'tap2' ? 1300 : 1100;
      const p = (this.clock % period) / period;
      const presses = gesture === 'tap2' ? [[0.32, 0.42], [0.52, 0.62]] : [[0.38, 0.56]];
      const inPress = presses.find(([a, b]) => p >= a && p <= b);
      const approach = p < presses[0][0] ? 1 - easeInOut(p / presses[0][0]) : p > presses[presses.length - 1][1] ? easeInOut((p - presses[presses.length - 1][1]) / (1 - presses[presses.length - 1][1])) : 0;
      want = { x: tx + 16 * approach, y: ty + 20 * approach };
      press = inPress ? 1 : 0;
      for (const [a] of presses) if (p >= a && p < a + 0.3) this.ring(tx, ty, (p - a) / 0.3, gesture === 'rtap' ? 0xffb35c : 0xffe08a);
      if (gesture === 'rtap') this.mouse(tx + 20 * scale, ty + 7 * scale, press > 0);
    } else if (gesture === 'wheel') {
      want = { x: tx + 4, y: ty + 6 + Math.sin(this.clock / 260) * 2 };
      const ph = (this.clock % 900) / 900;
      const mx = tx + 20 * scale, my = ty + 7 * scale;
      this.chevron(mx, my - 16 - ph * 8, -1, 1 - ph);
      this.chevron(mx, my + 16 + ph * 8, 1, 1 - ph);
      this.mouse(mx, my, false, true);
    } else {
      // hover — 대상 오른쪽 아래에 떠서 흔들린다
      want = { x: tx + 6, y: ty + 8 + Math.sin(this.clock / 300) * 3 };
    }
    // 미끄러져 옮겨 간다(멀리 바뀐 대상) · 가까우면 바로
    if (!this.cur) this.cur = { x: want.x + 40, y: want.y + 50 };
    const k = Math.min(1, dt / 110);
    const far = Math.hypot(want.x - this.cur.x, want.y - this.cur.y) > 24;
    this.cur = far ? { x: this.cur.x + (want.x - this.cur.x) * k, y: this.cur.y + (want.y - this.cur.y) * k } : want;
    this.img.setVisible(true).setAlpha(alpha).setPosition(Math.round(this.cur.x), Math.round(this.cur.y))
      .setScale(scale, scale * (press ? 0.9 : 1));
    if (press) g.fillStyle(0x000000, 0.25).fillEllipse(this.cur.x + 6, this.cur.y + 4, 10, 4);
  }

  private ring(x: number, y: number, p: number, color: number): void {
    const r = 4 + p * 16;
    this.fx.lineStyle(3, 0x1b1d22, 0.5 * (1 - p)).strokeCircle(x, y, r + 1);
    this.fx.lineStyle(2, color, 1 - p).strokeCircle(x, y, r);
  }

  private dotted(x0: number, y0: number, x1: number, y1: number, color: number, a: number): void {
    const L = Math.hypot(x1 - x0, y1 - y0), n = Math.floor(L / 7);
    for (let i = 0; i <= n; i++) {
      const t = i / Math.max(1, n);
      const x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
      this.fx.fillStyle(0x1b1d22, a * 0.8).fillRect(Math.round(x) - 2, Math.round(y) - 2, 4, 4);
      this.fx.fillStyle(color, a).fillRect(Math.round(x) - 1, Math.round(y) - 1, 2, 2);
    }
  }

  private chevron(x: number, y: number, dir: 1 | -1, a: number): void {
    const g = this.fx;
    for (const [col, grow] of [[0x1b1d22, 1], [0xffe08a, 0]] as [number, number][]) {
      g.fillStyle(col, a);
      for (let i = 0; i < 7 + grow; i++) g.fillRect(Math.round(x) - i, Math.round(y) + dir * (i - grow), i * 2 + 1, 1);
    }
  }

  /** 작은 마우스 — 우클릭이면 오른쪽 단추가 빛나고, 휠이면 휠 칸이 빛난다 */
  private mouse(x: number, y: number, rightLit: boolean, wheelLit = false): void {
    const g = this.fx;
    g.fillStyle(0x1b1d22, 1).fillRoundedRect(x - 7, y - 9, 14, 18, 5);
    g.fillStyle(0xe8e6df, 1).fillRoundedRect(x - 6, y - 8, 12, 16, 4);
    g.fillStyle(0x1b1d22, 1).fillRect(x - 6, y - 2, 12, 1).fillRect(x, y - 8, 1, 6);
    if (rightLit) g.fillStyle(0xffb35c, 1).fillRect(x + 1, y - 7, 4, 5);
    if (wheelLit) g.fillStyle(0xffe08a, 1).fillRect(x - 1, y - 7, 3, 4);
  }
}

/** 해냈을 때 — 대상 둘레에 반짝 터짐(별 조각 여덟 · 0.5초) */
export function burst(scene: Phaser.Scene, r: Rect, depth: number): void {
  const g = scene.add.graphics().setDepth(depth).setScrollFactor(0);
  const cx = r.centerX, cy = r.centerY, R0 = Math.max(10, Math.min(40, Math.max(r.width, r.height) / 2));
  const st = { p: 0 };
  scene.tweens.add({
    targets: st, p: 1, duration: 520, ease: 'Sine.easeOut',
    onUpdate: () => {
      g.clear();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2, d = R0 + st.p * 18;
        const x = Math.round(cx + Math.cos(a) * d), y = Math.round(cy + Math.sin(a) * d);
        g.fillStyle(0x1b1d22, 1 - st.p).fillRect(x - 2, y - 2, 5, 5);
        g.fillStyle(i % 2 ? 0xffe08a : 0x8affb0, 1 - st.p).fillRect(x - 1, y - 1, 3, 3);
      }
    },
    onComplete: () => g.destroy(),
  });
}

/** 결과 숫자(「+3」 · 「+1」) — 흰 테 글자가 대상 위로 떠오르며 사라진다(R14 — 바탕 상자 없음) */
export function floatResult(scene: Phaser.Scene, x: number, y: number, text: string, depth = 1500, color = '#1f7a45'): void {
  const t = scene.add.text(x, y, text, worldLabelStyle(26, { bold: true, ink: color })).setOrigin(0.5, 1).setDepth(depth).setScrollFactor(0).setScale(0.4);
  // 튀어 오른다(0.4 → 1.15 → 1) · 잠깐 머물렀다 · 떠오르며 사라진다
  scene.tweens.chain({ targets: t, tweens: [
    { scale: 1.15, duration: 160, ease: 'Back.easeOut' },
    { scale: 1, duration: 120 },
    { y: y - 36, alpha: 0, delay: 650, duration: 700, ease: 'Sine.easeIn' },
  ], onComplete: () => t.destroy() });
}
