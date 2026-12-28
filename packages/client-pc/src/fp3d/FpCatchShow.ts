/**
 * @file FpCatchShow.ts
 * @description 373차 D — 잡은 뒤 흐름(사용자 지시 「A3, A6를 섞고 싶어」).
 *
 * 1. 들어 보이기(엔진) — 낚아 올리면 입 쪽을 잡아 들거나 두 손바닥에 올려 팔딱이는 3D 장면(372(5)). 창 없이 잠깐 본다.
 * 2. 손에 든 모습(A3) — 아래에 이름 · 길이 한 줄과 단추 둘.
 *    「손 보이지 않기」를 누르면 손 · 대가 사라지고 고기만 눈앞에 떠서 마우스로 돌려 본다(끌기 = 좌우 · 위아래 · Shift 끌기 · 휠 = 굴림).
 *    「다음」을 누르면 3으로.
 * 3. 기록지(A6) — 잡은 순간을 사진 한 장으로 기울여 붙이고, 아래 여백에 날짜 · 장소 · 물때 · 길이 · 무게 · 성향 같은 기록을 적는다.
 *    사진 오른쪽에 「1 어창에 넣기 · 2 가방에 넣기 · 3 놓아주기」(숫자 키 · 클릭). 고르면 그 자리에 결과 한 줄 + 「Space 돌아가기」.
 *
 * 그림 판단: 사진은 엔진 캔버스를 그 순간 그대로 옮긴 것이다(실사 그림 카드가 아니라 3D 그대로 — 사용자 지적 「Gemini 사진이 그대로 박혀 있다」).
 * 글은 필드 글자 한 벌(흰 테 · R14) · 기록지는 종이 재질(수첩 · 쪽지와 같은 결) · 단추는 금속 단추.
 */

import Phaser from 'phaser';
import { GAME_WIDTH, GAME_HEIGHT } from '../PhaserConfig.js';
import { worldLabelStyle, WORLD_LABEL_WARN } from '../ui/WorldLabel.js';
import { paintOptionButton } from '../ui/HudPanelStyle.js';
import { UI } from '../ui/UiTheme.js';
import { applyScreenFixed } from '../ui/DraggablePanel.js';
import { TUNING } from '@tra/core';
import { playSfx } from '../audio/SfxBank.js';
import { addCatchStamp, addCodexCell, addRecordRuler } from './CatchStampArt.js';
import type { Fp3dLayer } from './Fp3dLayer.js';
import { t } from '../i18n/I18n.js';

/** 기록지 한 줄 */
export interface CatchRecordRow { label: string; value: string; warn?: boolean }

/** 고를 것 한 줄 — 숫자 키 · 이름 · 막힘 사유 */
export interface CatchChoice {
  key: string;
  label: string;
  disabled?: boolean;
  hint?: string;
  onPick: () => void;
}

export interface CatchCheer {
  /** 도장 글 */
  stamp: string;
  /** 큰 고기 — 오래 들어 보이고 물소리를 낮춘다 */
  big: boolean;
  /** 처음 만난 어종의 그림 · 도감 열기 */
  codex?: { texture: string; open: () => void };
  ruler?: { from: number; to: number };
}

export interface CatchShowOpts {
  layer: Fp3dLayer;
  /** 맨 위 한 줄(「감성돔 38.4cm」) */
  title: string;
  /** 무리 걸림 마릿수 */
  count: number;
  record: CatchRecordRow[];
  choices: CatchChoice[];
  /** 막힌 것을 눌렀을 때 · 결과 알림(씬의 짧은 말풍선) */
  flash: (msg: string) => void;
  /** 들어 보이는 3D 장면을 창 없이 보는 시간(초) */
  flapSec?: number;
  /** 413 축하 — 도장 하나 · 처음이면 도감 칸 · 내 기록이면 자 */
  cheer?: CatchCheer;
}

const FONT = '"Noto Sans KR", sans-serif';
const PHOTO_KEY = 'fp3d_photo';
const PAPER = 0xf4f0e6, PAPER_EDGE = 0x5a4630, INK = '#3a2e22', INK_MUTED = '#7a6a54';

export class FpCatchShow {
  phase: 'flap' | 'look' | 'card' | 'done' = 'flap';
  private t = 0;
  private readonly flapSec: number;
  private handsHidden = false;
  private rot = { x: 0, y: 0, z: 0 };
  private dragFrom: { x: number; y: number } | null = null;
  private lookC?: Phaser.GameObjects.Container;
  private handsBtnLabel?: Phaser.GameObjects.Text;
  /** 기록지 전체(사진 + 고를 것) — SPACE 돌아가기 판정에 씬이 쓴다 */
  root?: Phaser.GameObjects.Container;
  private choiceC?: Phaser.GameObjects.Container;
  private choiceRows: { c: CatchChoice; label: Phaser.GameObjects.Text; mark: Phaser.GameObjects.Graphics; y: number; x: number }[] = [];
  private sel = -1;
  /** 도장은 한 번만 찍는다(고를 것이 바뀌어 다시 그릴 때는 찍힌 채로) */
  private cheered = false;
  /** 사진을 자를 가운데(들어 보인 고기 입 자리 — 0~1) */
  private focus: [number, number] | null = null;

  constructor(private readonly scene: Phaser.Scene, private opts: CatchShowOpts) {
    this.flapSec = opts.flapSec ?? (opts.cheer?.big ? TUNING.townNews.bigHoldSec : 2.4);
    const ext = opts.layer.ext;
    ext.hush = opts.cheer?.big ? 0.25 : 1;
    ext.holdKeep = true; ext.inspect = false; ext.inspectRot = this.rot;
  }

  /** 기록지가 떠 있는 동안 고를 것을 바꾼다(어창 정리 창에서 돌아왔을 때) */
  setChoices(choices: CatchChoice[], record?: CatchRecordRow[], title?: string, count?: number): void {
    this.opts = { ...this.opts, choices, ...(record ? { record } : {}), ...(title ? { title } : {}), ...(count ? { count } : {}) };
    if (this.phase === 'card') { this.root?.destroy(); this.root = undefined; this.buildCard(); }
  }

  setVisible(v: boolean): void { this.root?.setVisible(v); this.lookC?.setVisible(v); }

  update(dt: number): void {
    this.t += dt;
    if (this.phase === 'flap' && this.t >= this.flapSec) this.enterLook();
    if (this.phase === 'look') {
      const p = this.scene.input.activePointer;
      if (this.handsHidden && p.isDown && p.leftButtonDown()) {
        if (this.dragFrom) {
          const dx = p.x - this.dragFrom.x, dy = p.y - this.dragFrom.y;
          const shift = !!(p.event as MouseEvent | undefined)?.shiftKey;
          if (shift) this.rot.z += dx * 0.012; else { this.rot.y += dx * 0.012; this.rot.x += dy * 0.012; }
        }
        this.dragFrom = { x: p.x, y: p.y };
      } else this.dragFrom = null;
    }
  }

  /** 휠 — 돌려 보는 동안은 굴림(드랙 노브를 건드리지 않는다). 먹었으면 true */
  onWheel(dy: number): boolean {
    if (this.phase === 'done') return false;
    if (this.phase === 'look' && this.handsHidden) this.rot.z += dy > 0 ? 0.15 : -0.15;
    return true;
  }

  /** 키 — 먹었으면 true */
  onKey(code: string): boolean {
    if (this.phase === 'flap') { if (code === 'Space' || code === 'Enter') { this.enterLook(); return true; } return false; }
    if (this.phase === 'look') {
      if (code === 'KeyH') { this.toggleHands(); return true; }
      if (code === 'Space' || code === 'Enter') { this.next(); return true; }
      return false;
    }
    if (code === 'KeyN' && this.opts.cheer?.codex && (this.phase === 'card' || this.phase === 'done')) { this.opts.cheer.codex.open(); return true; }
    if (this.phase === 'card') {
      const i = this.opts.choices.findIndex((c) => `Digit${c.key}` === code || `Numpad${c.key}` === code);
      if (i >= 0) { this.pick(i); return true; }
      if (code === 'ArrowUp' || code === 'ArrowDown') { this.sel = (this.sel + (code === 'ArrowUp' ? -1 : 1) + this.choiceRows.length) % this.choiceRows.length; this.paintSel(); return true; }
      if ((code === 'Enter') && this.sel >= 0) { this.pick(this.sel); return true; }
      return code === 'Space';   // 고르기 전 SPACE는 아무 일도 하지 않는다(실수로 나가지 않게)
    }
    return false;
  }

  private enterLook(): void {
    if (this.phase !== 'flap') return;
    this.phase = 'look';
    this.opts.layer.ext.hush = 1;
    this.snapshot();
    const s = this.scene, c = s.add.container(0, 0).setDepth(110);
    const title = s.add.text(GAME_WIDTH / 2, GAME_HEIGHT - 118, t(this.opts.title) + (this.opts.count > 1 ? `  x${this.opts.count}` : ''), worldLabelStyle(24)).setOrigin(0.5);
    c.add(title);
    const mk = (cx: number, key: string, label: string, onClick: () => void): Phaser.GameObjects.Text => {
      const w = 176, h = 36, x = cx - w / 2, y = GAME_HEIGHT - 84;
      const g = s.add.graphics(); paintOptionButton(g, x, y, w, h, false);
      const kg = s.add.graphics(); const kt = this.keyChip(kg, x + 10, y + 8, key);
      const lb = s.add.text(x + 20 + kt.width + 14, y + h / 2, t(label), { fontFamily: FONT, fontSize: '14px', color: '#F0ECE1', fontStyle: 'bold' }).setOrigin(0, 0.5);
      const hit = s.add.rectangle(cx, y + h / 2, w, h, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
      hit.on('pointerover', () => { g.clear(); paintOptionButton(g, x, y, w, h, true); lb.setColor('#F6D58A'); });
      hit.on('pointerout', () => { g.clear(); paintOptionButton(g, x, y, w, h, false); lb.setColor('#F0ECE1'); });
      hit.on('pointerdown', (p: Phaser.Input.Pointer) => { p.event?.stopPropagation?.(); onClick(); });
      c.add([g, kg, kt, lb, hit]);
      return lb;
    };
    this.handsBtnLabel = mk(GAME_WIDTH / 2 - 98, 'H', '손 보이지 않기', () => this.toggleHands());
    mk(GAME_WIDTH / 2 + 98, 'Space', '다음', () => this.next());
    applyScreenFixed(c);
    c.setAlpha(0); s.tweens.add({ targets: c, alpha: 1, duration: 220 });
    this.lookC = c;
  }

  private toggleHands(): void {
    this.handsHidden = !this.handsHidden;
    this.opts.layer.ext.inspect = this.handsHidden;
    if (this.handsHidden) { this.rot.x = 0; this.rot.y = 0; this.rot.z = 0; }
    this.handsBtnLabel?.setText(t(this.handsHidden ? '손 보이기' : '손 보이지 않기'));
  }

  private next(): void {
    if (this.phase !== 'look') return;
    this.phase = 'card';
    this.opts.layer.ext.inspect = false; this.handsHidden = false;
    this.lookC?.destroy(); this.lookC = undefined;
    this.buildCard();
  }

  /** 들어 보인 순간을 사진 한 장으로(엔진 캔버스를 그대로 옮긴다) */
  private snapshot(): void {
    const api = this.opts.layer.api;
    if (!api) return;
    this.focus = api.screen().hold ?? null;
    const src = api.canvas, tx = this.scene.textures;
    if (tx.exists(PHOTO_KEY)) tx.remove(PHOTO_KEY);
    const ct = tx.createCanvas(PHOTO_KEY, src.width, src.height);
    if (!ct) return;
    ct.getContext().drawImage(src, 0, 0);
    ct.refresh();
  }

  /** 키 칩(종이 키캡) — 그림과 글을 돌려준다(부르는 쪽이 컨테이너에 넣는다) */
  private keyChip(g: Phaser.GameObjects.Graphics, x: number, y: number, key: string): Phaser.GameObjects.Text {
    const w = key.length > 1 ? 14 + key.length * 7 : 22, h = 20;
    g.fillStyle(PAPER_EDGE, 1).fillRect(x, y, w, h + 3);
    g.fillStyle(0xe9dcc0, 1).fillRect(x + 1, y + 1, w - 2, h - 2);
    return this.scene.add.text(x + w / 2, y + h / 2, key, { fontFamily: FONT, fontSize: key.length > 1 ? '11px' : '13px', color: '#2A1F0E', fontStyle: 'bold' }).setOrigin(0.5);
  }

  private buildCard(): void {
    const s = this.scene, root = s.add.container(0, 0).setDepth(110);
    this.root = root;
    root.add(s.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x05070b, 0.42));
    // ── 사진(기울여 붙인 한 장) ──
    const pc = s.add.container(330, GAME_HEIGHT / 2 + 6).setAngle(-3);
    const PW = 452, PH = 600, photoW = 420, photoH = 236;
    const frame = s.add.graphics();
    frame.fillStyle(0x000000, 0.35).fillRect(-PW / 2 + 8, -PH / 2 + 10, PW, PH);
    frame.fillStyle(PAPER_EDGE, 1).fillRect(-PW / 2 - 1, -PH / 2 - 1, PW + 2, PH + 2);
    frame.fillStyle(PAPER, 1).fillRect(-PW / 2, -PH / 2, PW, PH);
    pc.add(frame);
    const top = -PH / 2 + 16;
    if (s.textures.exists(PHOTO_KEY)) {
      const img = s.add.image(0, top + photoH / 2, PHOTO_KEY);
      const src = s.textures.get(PHOTO_KEY).getSourceImage() as { width: number; height: number };
      // 사진 칸에 맞게 가운데를 잘라 채운다(16:9)
      //   들어 보인 고기가 있으면 그 자리를 가운데로 1.7배 당겨 자른다(고기가 사진의 주인공)
      const zoom = this.focus ? 1.7 : 1;
      const k = Math.max(photoW / src.width, photoH / src.height) * zoom;
      const cw = photoW / k, ch = photoH / k;
      const fx = this.focus ? this.focus[0] * src.width : src.width / 2, fy = this.focus ? (this.focus[1] + 0.12) * src.height : src.height / 2;
      const cx0 = Phaser.Math.Clamp(fx - cw / 2, 0, src.width - cw), cy0 = Phaser.Math.Clamp(fy - ch / 2, 0, src.height - ch);
      img.setScale(k);
      img.setCrop(cx0, cy0, cw, ch);
      // setCrop은 그림 원점을 옮기지 않는다 — 자른 칸의 가운데가 사진 칸 가운데에 오게 민다
      img.setPosition((src.width / 2 - (cx0 + cw / 2)) * k, top + photoH / 2 + (src.height / 2 - (cy0 + ch / 2)) * k);
      pc.add(img);
    } else {
      const g = s.add.graphics(); g.fillStyle(0x1a2230, 1).fillRect(-photoW / 2, top, photoW, photoH); pc.add(g);
    }
    if (this.opts.count > 1) pc.add(s.add.text(photoW / 2 - 10, top + 10, `x${this.opts.count}`, worldLabelStyle(22)).setOrigin(1, 0));
    const cheer = this.opts.cheer, play = !!cheer && !this.cheered;
    this.cheered = true;
    if (play) playSfx('hammer', { gain: 0.5 });
    // ── 기록(사진 아래 여백 — 손글씨 쪽지처럼) ──
    let y = top + photoH + 14;
    const ttl = s.add.text(-photoW / 2, y, t(this.opts.title), { fontFamily: FONT, fontSize: '22px', color: INK, fontStyle: 'bold' });
    pc.add(ttl);
    y += ttl.height + 10;
    const line = s.add.graphics(); line.lineStyle(1, 0xcdbb95, 1).lineBetween(-photoW / 2, y - 4, photoW / 2, y - 4); pc.add(line);
    if (cheer?.codex) pc.add(addCodexCell(s, photoW / 2 - 84, y + 4, cheer.codex.texture, play, (g, x, cy) => this.keyChip(g, x, cy, 'N'), cheer.codex.open));
    for (const r of this.opts.record) {
      if (y > PH / 2 - (cheer?.ruler ? 76 : 28)) break;
      const lb = s.add.text(-photoW / 2, y, t(r.label), { fontFamily: FONT, fontSize: '12px', color: INK_MUTED });
      const val = s.add.text(-photoW / 2 + 64, y - 1, t(r.value), { fontFamily: FONT, fontSize: '14px', color: r.warn ? '#a03020' : INK, wordWrap: { width: photoW - 64 } });
      pc.add([lb, val]);
      y += Math.max(22, val.height + 6);
    }
    if (cheer?.ruler) pc.add(addRecordRuler(s, -photoW / 2, PH / 2 - 54, photoW, cheer.ruler.from, cheer.ruler.to, play));
    if (cheer) pc.add(addCatchStamp(s, -photoW / 2 + 84, top + photoH - 34, cheer.stamp, play));
    root.add(pc);
    // ── 고를 것(사진 오른쪽 — A6 그대로) ──
    this.buildChoices();
    applyScreenFixed(root);
    root.setAlpha(0); s.tweens.add({ targets: root, alpha: 1, duration: 200 });
  }

  private buildChoices(): void {
    const s = this.scene, root = this.root!;
    this.choiceC?.destroy();
    const c = s.add.container(0, 0);
    this.choiceC = c;
    this.choiceRows = [];
    const x0 = 650, n = this.opts.choices.length, gap = 64, y0 = GAME_HEIGHT / 2 - ((n - 1) * gap) / 2;
    this.opts.choices.forEach((ch, i) => {
      const y = y0 + i * gap;
      const kg = s.add.graphics();
      const kx = x0, ky = y - 13;
      kg.fillStyle(PAPER_EDGE, 1).fillRect(kx, ky, 26, 29);
      kg.fillStyle(ch.disabled ? 0xb8ae98 : 0xe9dcc0, 1).fillRect(kx + 1, ky + 1, 24, 24);
      const kt = s.add.text(kx + 13, ky + 13, ch.key, { fontFamily: FONT, fontSize: '15px', color: '#2A1F0E', fontStyle: 'bold' }).setOrigin(0.5);
      const mark = s.add.graphics();
      const label = s.add.text(x0 + 40, y, t(ch.label), worldLabelStyle(24)).setOrigin(0, 0.5);
      if (ch.disabled) label.setAlpha(0.5);
      const hit = s.add.rectangle(x0 + 150, y, 330, 52, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
      hit.on('pointerover', () => { this.sel = i; this.paintSel(); });
      hit.on('pointerdown', () => this.pick(i));
      c.add([mark, kg, kt, label, hit]);
      this.choiceRows.push({ c: ch, label, mark, y, x: x0 });
      if (ch.disabled && ch.hint) c.add(s.add.text(x0 + 40, y + 20, t(ch.hint), worldLabelStyle(12, { ink: WORLD_LABEL_WARN })).setOrigin(0, 0));
    });
    root.add(c);
    this.paintSel();
  }

  private paintSel(): void {
    this.choiceRows.forEach((r, i) => {
      r.mark.clear();
      if (i === this.sel && !r.c.disabled) { r.mark.fillStyle(UI.brass, 1).fillRect(r.x - 14, r.y - 12, 5, 24); r.label.setScale(1.05); }
      else r.label.setScale(1);
    });
  }

  private pick(i: number): void {
    const ch = this.opts.choices[i];
    if (!ch || this.phase !== 'card') return;
    if (ch.disabled) { if (ch.hint) this.opts.flash(ch.hint); return; }
    ch.onPick();
  }

  /** 고른 뒤 — 고를 것 자리에 결과 한 줄 · 채비 보충 줄 · 「Space 돌아가기」 */
  showResult(message: string, warn?: string): void {
    const s = this.scene, root = this.root;
    if (!root) return;
    this.phase = 'done';
    this.choiceC?.destroy(); this.choiceC = undefined; this.choiceRows = [];
    const c = s.add.container(0, 0);
    const x0 = 650;
    const msg = s.add.text(x0, GAME_HEIGHT / 2 - 40, t(message), worldLabelStyle(20, { wrap: 520 })).setOrigin(0, 0.5);
    c.add(msg);
    let y = msg.y + msg.height / 2 + 16;
    if (warn) { const w = s.add.text(x0, y, t(warn), worldLabelStyle(14, { ink: WORLD_LABEL_WARN, wrap: 520 })); c.add(w); y += w.height + 14; }
    const kg = s.add.graphics();
    const kt = this.keyChip(kg, x0, y + 2, 'Space');
    c.add([kg, kt, s.add.text(x0 + 70, y + 12, t('필드로 돌아가기'), worldLabelStyle(18)).setOrigin(0, 0.5)]);
    root.add(c);
  }

  /** 끝 — 엔진의 들어 보이기도 풀어 준다(다시 던진 셈) */
  destroy(): void {
    this.phase = 'done';
    this.opts.layer.ext.inspect = false; this.opts.layer.ext.hush = 1;
    this.opts.layer.api?.holdEnd();
    this.lookC?.destroy(); this.lookC = undefined;
    this.root?.destroy(); this.root = undefined;
  }
}
