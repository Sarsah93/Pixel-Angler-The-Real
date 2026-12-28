/**
 * @file TownTalk.ts
 * @description 413 — 지나가는 말: 곁을 지나는 마을 사람 머리 위에 소식 한 줄이 떴다 사라진다(필드 글자 한 벌 · R14).
 *
 * 들어선 지 1분 뒤부터 3분 간격으로, 한 번 들를 때 두 번까지(`TUNING.townNews`). 창 · 장면 · 끝낼 의뢰가 있으면 기다린다.
 */

import type Phaser from 'phaser';
import { TUNING } from '@tra/core';
import { TownNewsStore } from '../../store/TownNewsStore.js';
import { getLocale } from '../../i18n/I18n.js';
import { worldLabelStyle } from '../../ui/WorldLabel.js';

const SHOW_MS = 5200, FADE_MS = 500;

export interface TownTalkCtx {
  regionId: string;
  x: number; y: number;
  walkers: readonly { id: number; x: number; y: number }[];
  view: Phaser.Geom.Rectangle;
  /** 발에서 머리 위까지(px — 음수) */
  headDy: number;
  /** 지금은 말하지 않는다(때가 됐을 때 · 말하는 동안만 묻는다) */
  busy: () => boolean;
}

export class TownTalk {
  private waitMs = TUNING.townNews.streetFirstSec * 1000;
  private left = TUNING.townNews.streetMax;
  private live: { text: Phaser.GameObjects.Text; id: number; ms: number } | null = null;

  constructor(private readonly scene: Phaser.Scene) {}

  update(delta: number, c: TownTalkCtx): void {
    if (this.live) {
      const { text, id } = this.live, w = c.walkers.find((x) => x.id === id);
      this.live.ms -= delta;
      if (this.live.ms <= 0 || !w || c.busy()) { text.destroy(); this.live = null; return; }
      text.setPosition(w.x, w.y + c.headDy).setAlpha(Math.min(1, this.live.ms / FADE_MS));
      return;
    }
    this.waitMs -= delta;
    if (this.waitMs > 0 || this.left <= 0) return;
    if (c.busy()) { this.waitMs = 1000; return; }
    const near = c.walkers.filter((w) => c.view.contains(w.x, w.y + c.headDy))
      .map((w) => ({ w, d: Math.hypot(w.x - c.x, w.y - c.y) })).filter((o) => o.d <= TUNING.townNews.streetHearPx).sort((a, b) => a.d - b.d)[0]?.w;
    if (!near) return;
    const says = TownNewsStore.street(c.regionId);
    if (!says) { this.waitMs = 5000; return; }
    const text = this.scene.add.text(near.x, near.y + c.headDy, says[getLocale() === 'en' ? 'en' : 'ko'], worldLabelStyle(12, { wrap: 240 })).setOrigin(0.5, 1).setDepth(63);
    this.live = { text, id: near.id, ms: SHOW_MS };
    this.left--;
    this.waitMs = TUNING.townNews.streetGapSec * 1000;
  }

  /** dev — 기다리지 않고 다음 한마디 */
  devNow(): void { this.waitMs = 0; this.left = Math.max(1, this.left); }

  destroy(): void { this.live?.text.destroy(); this.live = null; }
}
