/**
 * @file ProfFeed.ts
 * @description 399 — 숙련도가 붙는 것을 화면이 보인다(사용자 결정 「가 ~ 마 묶어 진행」 · 398 제안 나 · 다 · 라).
 *
 *  - 나. 머리 위: 기술 그림 + 짧은 글(「손질 손 +26」) — 흰 테 글자로 잠깐 떠올랐다 사라진다.
 *  - 다. 오른쪽 획득 알림: 아이템과 같은 줄에 기술 그림 + 「손질 손 숙련 +26」(30초 남는다).
 *  - 라. 행동마다 붙는 작은 몫(던질 때마다 +1)은 행동 이름(「캐스팅」)으로 1분씩 묶어 오른쪽 알림 한 줄로만 — 머리 위에는 띄우지 않는다.
 *        단계가 오를 때만 머리 위에 크게(황동 테 · 소리) + 황동 테 알림.
 *  - 의뢰를 마치는 순간의 몫은 보상 카드 한 장이 맡는다(385 「카드 한 장」) — 여기서는 거른다. 단계가 오른 것은 그래도 띄운다.
 *
 *  GameState가 부르는 때는 어느 씬이든 될 수 있다(1인칭 낚시 · 손질 창). 쌓아 두었다가 필드가 도는 동안(`tick`) 보인다.
 */
import Phaser from 'phaser';
import type { ProfGainEvent } from '../../store/GameState.js';
import type { ItemToastData } from '../../ui/RegionHud.js';
import { profGainText } from '../../store/ProfLabel.js';
import { ensureSkillIcon } from '../../ui/SkillIcon.js';
import { worldLabelStyle } from '../../ui/WorldLabel.js';
import { playSfx } from '../../audio/SfxBank.js';

/**
 * 행동 몫 묶음 — 처음 붙은 뒤 이만큼 모아 한 줄로 낸다. 던지기는 한 번에 +1이고 30초 ~ 1분 간격이라
 * 잠잠한 시간으로 끊으면 던질 때마다 「+1」 한 줄이 된다(398 제안 「몇 초씩」을 1분으로 — 시끄럽지 않게).
 */
const ACT_WINDOW_MS = 60_000;
/** 황동(단계 오름) — 흰 테 위에서 읽히는 짙은 황동 */
const BRASS_INK = '#7a4f08';

export interface ProfFeedHost {
  scene: Phaser.Scene;
  /** 머리 위 글이 설 자리(세상 좌표 — 머리 꼭대기). null = 띄우지 않는다(집 · 가게 안) */
  anchor(): { x: number; y: number } | null;
  toast(d: ItemToastData): void;
}

interface ActPile { skillId: string; label: string; xp: number; first: number }

export class ProfFeed {
  private queue: ProfGainEvent[] = [];
  private piles = new Map<string, ActPile>();
  private floats: Phaser.GameObjects.Container[] = [];

  constructor(private readonly host: ProfFeedHost) {}

  /** GameState.onProfGain — 지금은 쌓기만(그리기는 tick) */
  push(e: ProfGainEvent, paying: boolean): void {
    if (e.kind === 'grant' && paying) return;   // 의뢰를 마치는 몫은 보상 카드가
    this.queue.push(e);
  }

  tick(now: number): void {
    const q = this.queue;
    this.queue = [];
    for (const e of q) {
      if (e.kind === 'act') {
        const p = this.piles.get(e.label);
        if (p) p.xp += e.xp;
        else this.piles.set(e.label, { skillId: e.skillId, label: e.label, xp: e.xp, first: now });
      } else if (e.kind === 'level') {
        this.showLevel(e);
      } else {
        this.showGain(e);
      }
    }
    for (const [k, p] of this.piles) {
      if (now - p.first < ACT_WINDOW_MS) continue;
      this.piles.delete(k);
      const xp = Math.round(p.xp);
      if (xp <= 0) continue;
      this.host.toast({ kind: 'prof', name: profGainText(p.label, xp), qty: 1, iconTex: this.icon(p.skillId) });
    }
  }

  /** 이야기에서 배운 몫 · 배우는 순간 들어온 미리 익힌 몫 */
  private showGain(e: ProfGainEvent): void {
    const xp = Math.round(e.xp);
    this.float(e.skillId, `${e.label} +${xp}`, false);
    this.host.toast({ kind: 'prof', name: profGainText(e.label, xp), qty: 1, iconTex: this.icon(e.skillId), banked: !!e.banked });
  }

  /** 단계가 올랐다 — 머리 위 크게 · 황동 · 소리 */
  private showLevel(e: ProfGainEvent): void {
    const text = `${e.label} ${e.level ?? 1}단계`;
    this.float(e.skillId, text, true);
    this.host.toast({ kind: 'profUp', name: text, qty: 1, iconTex: this.icon(e.skillId) });
    playSfx('skill_learn');
  }

  private icon(skillId: string): string | undefined {
    return ensureSkillIcon(this.host.scene, skillId, 1) ?? undefined;
  }

  /** 머리 위 — 기술 그림 + 흰 테 글자. 앞서 뜬 것이 있으면 그 위로 */
  private float(skillId: string, text: string, big: boolean): void {
    const at = this.host.anchor();
    if (!at) return;
    const sc = this.host.scene;
    this.floats = this.floats.filter((f) => f.active);
    const top = Math.min(at.y, ...this.floats.map((f) => f.y - 22));
    const c = sc.add.container(Math.round(at.x), Math.round(top)).setDepth(63.5);
    const t = sc.add.text(0, 0, text, worldLabelStyle(big ? 14 : 12, { bold: true, ink: big ? BRASS_INK : undefined })).setOrigin(0, 1);
    const tex = this.icon(skillId);
    const iconPx = big ? 2 : 1;
    const img = tex ? sc.add.image(0, 0, big ? (ensureSkillIcon(sc, skillId, iconPx) ?? tex) : tex).setOrigin(0, 1) : null;
    const iw = img ? img.displayWidth + 4 : 0;
    const w = iw + t.width;
    if (img) { img.setPosition(-w / 2, -1); c.add(img); }
    t.setX(-w / 2 + iw);
    c.add(t);
    if (big && img) {
      // 황동 테 — 그림 둘레 한 겹(단계가 올랐을 때만)
      const g = sc.add.graphics();
      g.lineStyle(2, 0xc9962e, 1);
      g.strokeRect(img.x - 2, img.y - img.displayHeight - 2, img.displayWidth + 4, img.displayHeight + 4);
      g.lineStyle(1, 0xffffff, 1);
      g.strokeRect(img.x - 3.5, img.y - img.displayHeight - 3.5, img.displayWidth + 7, img.displayHeight + 7);
      c.addAt(g, 0);
    }
    this.floats.push(c);
    if (big) {
      c.setScale(0.6);
      sc.tweens.add({ targets: c, scale: 1, duration: 220, ease: 'Back.easeOut' });
      sc.tweens.add({ targets: c, y: c.y - 26, alpha: 0, delay: 1600, duration: 900, onComplete: () => c.destroy() });
    } else {
      sc.tweens.add({ targets: c, y: c.y - 22, alpha: 0, duration: 1400, ease: 'Sine.easeIn', onComplete: () => c.destroy() });
    }
  }

  destroy(): void {
    for (const f of this.floats) f.destroy();
    this.floats = [];
    this.queue = [];
    this.piles.clear();
  }
}
