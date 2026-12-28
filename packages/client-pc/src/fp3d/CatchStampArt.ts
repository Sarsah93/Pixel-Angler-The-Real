/**
 * @file CatchStampArt.ts
 * @description 413 — 기록지 위의 축하: 사진 위 붉은 도장 하나 · 도감 칸(그림자가 그림으로) · 옛 눈금을 넘어가는 자.
 *
 * 모두 기록지 컨테이너(가운데가 0,0 · 살짝 기울어 있음) 안의 좌표로 그려 부르는 쪽이 자리를 정한다.
 */

import type Phaser from 'phaser';
import { fitFishTexture } from '../data/FishTextures.js';
import { t } from '../i18n/I18n.js';

const FONT = '"Noto Sans KR", sans-serif';
const RED = 0xb23a2c, RED_CSS = '#b23a2c', INK = 0x3a2e22, INK_CSS = '#3a2e22', MUTED = 0x9a8866, PAPER_DARK = 0xe4dcc6;

/** 붉은 인주 도장 — 두 겹 테 안에 글. `play`면 위에서 눌러 찍는다 */
export function addCatchStamp(s: Phaser.Scene, x: number, y: number, label: string, play: boolean): Phaser.GameObjects.Container {
  const txt = s.add.text(0, 0, t(label), { fontFamily: FONT, fontSize: '26px', color: RED_CSS, fontStyle: 'bold' }).setOrigin(0.5);
  const w = Math.ceil(txt.width) + 30, h = 48, g = s.add.graphics();
  g.fillStyle(0xf4f0e6, 0.86).fillRect(-w / 2, -h / 2, w, h);
  g.lineStyle(3, RED, 1).strokeRect(-w / 2 + 1, -h / 2 + 1, w - 2, h - 2);
  g.lineStyle(1, RED, 1).strokeRect(-w / 2 + 6, -h / 2 + 6, w - 12, h - 12);
  const c = s.add.container(x, y, [g, txt]).setAngle(-9);
  if (play) {
    c.setScale(1.7).setAlpha(0);
    s.tweens.add({ targets: c, scale: 1, alpha: 1, duration: 170, delay: 260, ease: 'Quad.easeIn' });
  }
  return c;
}

/** 도감 칸 — 그림자로 있던 고기가 그림으로 채워진다. 누르거나 [N]이면 도감으로 */
export function addCodexCell(s: Phaser.Scene, x: number, y: number, texture: string, play: boolean, chip: (g: Phaser.GameObjects.Graphics, x: number, y: number) => Phaser.GameObjects.Text, onOpen: () => void): Phaser.GameObjects.Container {
  const W = 84, H = 62, g = s.add.graphics();
  g.fillStyle(MUTED, 1).fillRect(0, 0, W, H);
  g.fillStyle(PAPER_DARK, 1).fillRect(1, 1, W - 2, H - 2);
  const fit = fitFishTexture(s.textures, texture, W - 10, H - 12);
  const shade = s.add.image(W / 2, H / 2, fit.key).setDisplaySize(fit.w, fit.h).setTintFill(0x4a4032);
  const art = s.add.image(W / 2, H / 2, fit.key).setDisplaySize(fit.w, fit.h);
  const kt = chip(g, 0, H + 6);
  const cap = s.add.text(30, H + 16, t('도감'), { fontFamily: FONT, fontSize: '13px', color: INK_CSS, fontStyle: 'bold' }).setOrigin(0, 0.5);
  const hit = s.add.rectangle(W / 2, (H + 28) / 2, W, H + 28, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
  hit.on('pointerdown', onOpen);
  if (play) { art.setAlpha(0); s.tweens.add({ targets: art, alpha: 1, duration: 900, delay: 700 }); s.tweens.add({ targets: shade, alpha: 0, duration: 900, delay: 900 }); } else shade.setVisible(false);
  return s.add.container(x, y, [g, shade, art, kt, cap, hit]);
}

/** 줄자 — 옛 기록 눈금에서 새 기록까지 붉은 띠가 넘어간다 */
export function addRecordRuler(s: Phaser.Scene, x: number, y: number, w: number, from: number, to: number, play: boolean): Phaser.GameObjects.Container {
  const H = 20, max = to * 1.12, at = (cm: number): number => (cm / max) * w;
  const g = s.add.graphics();
  g.fillStyle(MUTED, 1).fillRect(0, 0, w, H);
  g.fillStyle(0xf0dc9a, 1).fillRect(1, 1, w - 2, H - 2);
  const step = to < 40 ? 1 : to < 120 ? 5 : 10;
  g.fillStyle(INK, 1);
  for (let cm = step, k = 1; cm < max; cm += step, k++) g.fillRect(Math.round(at(cm)), 1, 1, k % 5 === 0 ? 9 : 5);
  const band = s.add.graphics();
  const draw = (cm: number): void => {
    band.clear();
    band.fillStyle(RED, 0.32).fillRect(at(from), 1, at(cm) - at(from), H - 2);
    band.fillStyle(RED, 1).fillRect(Math.round(at(cm)) - 1, -5, 3, H + 7);
  };
  g.fillStyle(INK, 1).fillRect(Math.round(at(from)), -3, 2, H + 3);
  // 두 눈금이 가까우면 글이 겹친다 — 옛 기록은 눈금 왼쪽, 새 기록은 오른쪽 끝으로 민다
  const old = s.add.text(at(from) - 2, H + 5, `${from.toFixed(1)}cm`, { fontFamily: FONT, fontSize: '12px', color: '#7a6a54' }).setOrigin(1, 0);
  const now = s.add.text(Math.min(w, at(to) + 40), H + 3, `${to.toFixed(1)}cm`, { fontFamily: FONT, fontSize: '15px', color: RED_CSS, fontStyle: 'bold' }).setOrigin(1, 0);
  draw(play ? from : to);
  if (play) s.tweens.addCounter({ from, to, duration: 900, delay: 700, ease: 'Cubic.easeOut', onUpdate: (tw) => { if (band.active) draw(tw.getValue() ?? to); } });
  return s.add.container(x, y, [g, band, old, now]);
}
