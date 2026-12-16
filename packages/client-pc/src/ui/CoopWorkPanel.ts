/**
 * @file CoopWorkPanel.ts
 * @description 389차 — 어촌계 공동작업 손놀림 놀이 창(양망 보조 → 걸린 것 떼기 → 미역 고르기).
 *
 * 사용자 지시(388 답 10 · 389): 「메인부터 실제 행동(양망 보조, 미역 정리) 하게 하고, 연출로도 넣어야 해.
 *  단순 클릭만으로 스토리를 읽는 단순 전개하면 흥미가 매우 떨어져.」 · 「M1-10 세 가지 다 진행해줘」.
 *
 * 판정은 core `CoopWorkGame`(순수 함수), 여기는 판 그리기와 입력만.
 *  - 양망 보조: 옆에서 본 배 끝. 앞사람이 몸을 젖히면(예고) 박자에 맞춰 누른다(마우스 · Space). 혼자 당기면 줄이 붉어지고 그물코가 터진다.
 *  - 걸린 것 떼기: 위에서 본 그물. 걸린 것 위에 손을 올려 누르고 있으면 빠진다 — 누른 채 홱 움직이면 터진다.
 *  - 미역 고르기: 판 위 미역을 끌어 상품 · 하품 · 버림 상자에 넣는다(상자를 눌러도 된다).
 *  - 앞사람의 외침은 창 안 말풍선(core `COOP_SHOUT`) — 조작 글자는 쓰지 않는다(R11). 판마다 처음 열 때 가리킴 가이드(R15).
 *  - ESC · ✕ = 그만두기 — 품삯도 목표도 없다(일한 것이 없다).
 */
import Phaser from 'phaser';
import {
  COOP_STAGES, COOP_SHOUT, createCoopStage, stepCoopStage, coopStageScore, coopGrade, haulLean, mulberry32,
  type CoopGrade, type CoopInput, type CoopStageKind, type CoopStageState, type CoopStats, type PickItem, type SeaweedPiece,
} from '@tra/core';
import { DraggablePanel } from './DraggablePanel.js';
import { GAME_WIDTH, GAME_HEIGHT } from '../PhaserConfig.js';
import { t, getLocale } from '../i18n/I18n.js';
import { GuideTour, tourSeen, guideTipsEnabled, type TourOptions } from './GuideTour.js';
import { addToolSprite, toolSpriteKey } from './ForageBoardArt.js';
import { playSfx } from '../audio/SfxBank.js';

const BX = 20;
const BW = 880;
const BH = 360;
const W = BW + BX * 2;
const H = 32 + 12 + BH + 16;
const FONT = '"Noto Sans KR", sans-serif';

/** 판 이름 — 창 제목 · 판 사이 표지 */
const STAGE_LABEL: Record<CoopStageKind, string> = { haul: '양망 보조', pick: '걸린 것 떼기', sort: '미역 고르기' };
/** 상자 이름 */
const CRATE_LABEL = ['상품', '하품', '버림'] as const;
/** 판 점수 → 도장 글 */
const STAMP: Record<CoopGrade, string> = { good: '잘함', ok: '보통', poor: '서툶' };

/** 판 사이 표지 · 판 끝 도장 길이(ms) */
const INTRO_MS = 1100;
const OUTRO_MS = 900;
const END_MS = 1500;

/** 가리킴 가이드가 짚는 자리(창 안 좌표) */
type GeoKey = 'front' | 'line' | 'dots' | 'item' | 'time' | 'piece' | 'c0' | 'c1' | 'c2';
interface Rect { x: number; y: number; w: number; h: number }

/** 판마다 가리킴(R15 — 대상 위 화살표 + 짧은 말) */
const TOUR_POINTS: Record<CoopStageKind, [string, GeoKey][]> = {
  haul: [
    ['앞사람\n몸이 젖혀질 때 같이 당기기', 'front'],
    ['혼자 당기면\n그물코가 터진다', 'line'],
    ['다 올리면 끝', 'dots'],
  ],
  pick: [
    ['누르고 있으면 빠진다', 'item'],
    ['홱 잡아채면\n그물코가 터진다', 'item'],
    ['남은 시간', 'time'],
  ],
  sort: [
    ['끌어서 상자에 넣기', 'piece'],
    ['길고 검푸르면 상품', 'c0'],
    ['짧거나 구멍 나면 하품', 'c1'],
    ['누렇거나 미역이 아니면\n버림', 'c2'],
  ],
};

/** 점 입자(실밥 · 물방울 · 반짝임) */
interface Mote { x: number; y: number; vx: number; vy: number; g: number; life: number; max: number; c: number; s: number }

/** 빠져서 바구니로 날아가는 것 */
interface Flying { it: PickItem; x0: number; y0: number; ms: number }

export interface CoopWorkResult {
  /** 그만두었다(품삯 · 목표 없음) */
  quit: boolean;
  scores: number[];
  grade: CoopGrade;
  stats: CoopStats;
}

export class CoopWorkPanel extends DraggablePanel {
  private readonly rng: () => number;
  private readonly onEnd: (r: CoopWorkResult) => void;
  private readonly boardTop: number;
  /** 판 바탕(판이 바뀔 때만 다시 그린다) */
  private readonly gBg: Phaser.GameObjects.Graphics;
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly gUi: Phaser.GameObjects.Graphics;
  private readonly glove: Phaser.GameObjects.Image | null;
  private readonly shoutG: Phaser.GameObjects.Graphics;
  private readonly shoutT: Phaser.GameObjects.Text;
  private readonly cardT: Phaser.GameObjects.Text;
  private readonly crateTs: Phaser.GameObjects.Text[] = [];
  private stageIdx = 0;
  private st: CoopStageState;
  private readonly scores: number[] = [];
  private readonly stats: CoopStats = { haulTears: 0, haulMisses: 0, haulBeats: 0, pickYanked: 0, pickLeft: 0, sortWrong: 0 };
  private phase: 'intro' | 'play' | 'outro' | 'end' = 'intro';
  private phaseMs = 0;
  private finished = false;
  private closing = false;
  private paused = false;
  private tourWaitMs = 0;
  private graceMs = 0;
  private aimX = 0.5;
  private aimY = 0.5;
  private onBoard = false;
  private pressed = false;
  private holding = false;
  private dropReq: 0 | 1 | 2 | undefined;
  /** 미역 끌기 — 판 위 자리(창 안 좌표) */
  private drag: { x: number; y: number } | null = null;
  private keySpace?: Phaser.Input.Keyboard.Key;
  private readonly motes: Mote[] = [];
  private readonly flying: Flying[] = [];
  private readonly geo: Partial<Record<GeoKey, Rect>> = {};
  private shoutMs = 0;
  private shoutX = 0;
  private shoutY = 0;
  private shakeMs = 0;
  /** 주인공이 당긴 몸짓(ms 남음) */
  private pullMs = 0;
  /** 앞 프레임 판정 수(소리 · 입자를 바뀐 것만) */
  private seen = { judged: 0, tears: 0, out: 0, sorted: 0, beatsPast: 0 };
  /** 상자 깜빡임(맞음 · 틀림) */
  private crateFlash: { idx: number; ok: boolean; ms: number } | null = null;

  constructor(scene: Phaser.Scene, onEnd: (r: CoopWorkResult) => void, onClose: () => void) {
    super(scene, {
      x: Math.round((GAME_WIDTH - W) / 2), y: Math.max(8, Math.round((GAME_HEIGHT - H) / 2)), width: W, height: H,
      title: t(STAGE_LABEL.haul), onClose, dim: true, depth: 905,
    });
    this.rng = mulberry32((Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0);
    this.onEnd = onEnd;
    this.boardTop = this.contentTop + 12;
    this.gBg = scene.add.graphics();
    this.g = scene.add.graphics();
    this.gUi = scene.add.graphics();
    this.add([this.gBg, this.g]);
    // 공동작업은 늘 장갑을 낀다(계장 「장갑은 저기 있다」)
    this.glove = addToolSprite(scene, toolSpriteKey('hand', true), 3);
    if (this.glove) { this.glove.setVisible(false); this.add(this.glove); }
    this.add(this.gUi);
    for (let i = 0; i < 3; i++) {
      const tx = scene.add.text(0, 0, t(CRATE_LABEL[i]!), { fontFamily: FONT, fontSize: '16px', color: '#fff6e0', fontStyle: 'bold', stroke: '#2a1a0a', strokeThickness: 4 }).setOrigin(0.5).setVisible(false);
      this.crateTs.push(tx);
      this.add(tx);
    }
    this.shoutG = scene.add.graphics();
    this.shoutT = scene.add.text(0, 0, '', { fontFamily: FONT, fontSize: '15px', color: '#1a1a1a', fontStyle: 'bold' }).setOrigin(0.5);
    this.cardT = scene.add.text(BX + BW / 2, this.boardTop + BH / 2, '', {
      fontFamily: FONT, fontSize: '34px', color: '#ffffff', fontStyle: 'bold', stroke: '#0c1a26', strokeThickness: 8, align: 'center',
    }).setOrigin(0.5);
    this.add([this.shoutG, this.shoutT, this.cardT]);

    const hit = scene.add.rectangle(BX + BW / 2, this.boardTop + BH / 2, BW, BH, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
    hit.on('pointerdown', (p: Phaser.Input.Pointer) => this.onDown(p));
    hit.on('pointermove', (p: Phaser.Input.Pointer) => this.aimFrom(p));
    hit.on('pointerover', () => { this.onBoard = true; });
    hit.on('pointerout', () => { this.onBoard = false; });
    this.add(hit);
    scene.input.on('pointerup', this.onUp, this);
    this.keySpace = scene.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE, false);
    this.keySpace?.on('down', this.onSpaceDown, this);
    this.keySpace?.on('up', this.onSpaceUp, this);
    scene.events.on('update', this.tick, this);
    this.once('destroy', () => {
      scene.events.off('update', this.tick, this);
      scene.input.off('pointerup', this.onUp, this);
      this.keySpace?.off('down', this.onSpaceDown, this);
      this.keySpace?.off('up', this.onSpaceUp, this);
      // 끝나기 전에 닫았다 = 그만두기
      if (!this.finished) { this.finished = true; this.onEnd({ quit: true, scores: this.scores.slice(), grade: 'poor', stats: this.stats }); }
    });

    this.st = createCoopStage(COOP_STAGES[0]!, this.rng);
    this.beginStage();
    this.applyFix();
  }

  // ═══════════ 판 차례 ═══════════
  private get kind(): CoopStageKind { return this.st.kind; }

  private beginStage(): void {
    this.phase = 'intro';
    this.phaseMs = 0;
    this.setTitle(`${t(STAGE_LABEL[this.kind])}  ${this.stageIdx + 1} / ${COOP_STAGES.length}`);
    this.seen = { judged: 0, tears: 0, out: 0, sorted: 0, beatsPast: 0 };
    this.flying.length = 0;
    this.drag = null;
    this.crateFlash = null;
    for (const tx of this.crateTs) tx.setVisible(this.kind === 'sort');
    this.drawBackground();
    this.cardT.setText(t(STAGE_LABEL[this.kind])).setVisible(true).setAlpha(1);
    this.draw();
  }

  private startPlay(): void {
    this.phase = 'play';
    this.phaseMs = 0;
    this.cardT.setVisible(false);
    const tourId = `coop_${this.kind}_v1`;
    this.paused = guideTipsEnabled() && !tourSeen(tourId);
    this.tourWaitMs = 0;
    if (this.paused) GuideTour.request(this.scene, () => this.buildTour(tourId), { preempt: true });
    const first = this.kind === 'pick' ? COOP_SHOUT.pickStart : this.kind === 'sort' ? COOP_SHOUT.sortStart : null;
    if (first) this.shout(first, BX + 120, this.boardTop + 34);
  }

  private endStage(): void {
    const sc = coopStageScore(this.st);
    this.scores.push(sc);
    const s = this.st;
    if (s.haul) { this.stats.haulTears = s.haul.tears; this.stats.haulMisses = s.haul.misses; this.stats.haulBeats = s.haul.beats.length; }
    if (s.pick) { this.stats.pickYanked = s.pick.items.filter((i) => i.yanked).length; this.stats.pickLeft = s.pick.items.filter((i) => !i.out).length; }
    if (s.sort) this.stats.sortWrong = s.sort.wrong + (s.sort.pieces.length - s.sort.idx);
    this.phase = 'outro';
    this.phaseMs = 0;
    this.holding = false;
    this.drag = null;
    playSfx('confirm', { gain: 0.6 });
    this.cardT.setText(t(STAMP[coopGrade([sc])])).setVisible(true).setAlpha(1);
  }

  private nextStage(): void {
    this.stageIdx++;
    if (this.stageIdx >= COOP_STAGES.length) { this.finishAll(); return; }
    this.st = createCoopStage(COOP_STAGES[this.stageIdx]!, this.rng);
    this.beginStage();
  }

  private finishAll(): void {
    this.finished = true;
    this.phase = 'end';
    this.phaseMs = 0;
    const grade = coopGrade(this.scores);
    this.onEnd({ quit: false, scores: this.scores.slice(), grade, stats: { ...this.stats } });
    const parts = COOP_STAGES.map((k, i) => `${t(STAGE_LABEL[k])}  ${t(STAMP[coopGrade([this.scores[i] ?? 0])])}`);
    this.cardT.setFontSize(24).setText(parts.join('\n')).setVisible(true).setAlpha(1);
    playSfx('forage_get', { gain: 0.8 });
  }

  // ═══════════ 입력 ═══════════
  private aimFrom(p: Phaser.Input.Pointer): void {
    const lx = p.x - this.x, ly = p.y - this.y;
    this.aimX = Math.max(0, Math.min(1, (lx - BX) / BW));
    this.aimY = Math.max(0, Math.min(1, (ly - this.boardTop) / BH));
    if (this.drag) { this.drag.x = lx; this.drag.y = ly; }
  }

  private onDown(p: Phaser.Input.Pointer): void {
    this.aimFrom(p);
    this.onBoard = true;
    if (this.phase !== 'play' || this.paused || this.graceMs > 0) return;
    if (this.kind === 'sort') {
      const lx = p.x - this.x, ly = p.y - this.y;
      const pr = this.geo.piece;
      if (pr && lx >= pr.x && lx <= pr.x + pr.w && ly >= pr.y && ly <= pr.y + pr.h) {
        this.drag = { x: lx, y: ly };
        playSfx('item_move', { gain: 0.5 });
        return;
      }
      const c = this.crateAt(lx, ly);
      if (c !== null) this.dropReq = c;   // 상자를 눌러도 지금 미역이 그 상자로
      return;
    }
    this.pressed = true;
    this.holding = true;
  }

  private onUp = (p: Phaser.Input.Pointer): void => {
    this.holding = false;
    if (!this.drag) return;
    const lx = p.x - this.x, ly = p.y - this.y;
    const c = this.crateAt(lx, ly);
    if (c !== null) this.dropReq = c;
    this.drag = null;
  };

  private onSpaceDown(): void {
    if (this.phase !== 'play' || this.paused || this.graceMs > 0 || this.kind !== 'haul') return;
    this.pressed = true;
    this.holding = true;
  }
  private onSpaceUp(): void { this.holding = false; }

  /** 미역 상자 자리(창 안 좌표) */
  private crateRect(i: number): Rect {
    const w = 220, h = 92, gap = 50;
    const x0 = BX + (BW - (w * 3 + gap * 2)) / 2;
    return { x: x0 + i * (w + gap), y: this.boardTop + BH - h - 14, w, h };
  }
  private crateAt(lx: number, ly: number): 0 | 1 | 2 | null {
    for (const i of [0, 1, 2] as const) {
      const r = this.crateRect(i);
      if (lx >= r.x && lx <= r.x + r.w && ly >= r.y - 20 && ly <= r.y + r.h) return i;
    }
    return null;
  }

  // ═══════════ 가이드 ═══════════
  private buildTour(id: string): TourOptions | null {
    if (!this.active || !this.scene) return null;
    const rectOf = (k: GeoKey): Phaser.Geom.Rectangle => {
      const r = this.geo[k] ?? { x: BX, y: this.boardTop, w: BW, h: BH };
      return this.localRect(r.x - 6, r.y - 6, r.w + 12, r.h + 12);
    };
    return {
      id,
      alive: () => this.active,
      anchor: () => this.localRect(0, 0, W, H),
      onDone: () => this.resumeAfterTour(),
      steps: TOUR_POINTS[this.kind].map(([text, k]) => ({ text, target: () => rectOf(k) })),
    };
  }

  private resumeAfterTour(): void {
    this.paused = false;
    this.tourWaitMs = 0;
    this.pressed = false;
    this.holding = false;
    this.graceMs = 250;
  }

  // ═══════════ 하네스 ═══════════
  get stage(): CoopStageState { return this.st; }
  get stagePhase(): string { return this.phase; }
  devUnpause(): void { this.paused = false; this.graceMs = 0; if (this.phase === 'intro') this.phaseMs = INTRO_MS; }
  /** 하네스 — 다음 프레임 입력을 넣는다 */
  devInput(i: Partial<CoopInput>): void {
    if (i.aimX !== undefined) this.aimX = i.aimX;
    if (i.aimY !== undefined) this.aimY = i.aimY;
    if (i.press) this.pressed = true;
    if (i.hold !== undefined) this.holding = i.hold;
    if (i.drop !== undefined) this.dropReq = i.drop;
  }
  /** 하네스 — 이 판을 그 자리에서 끝낸다(점수는 지금까지) */
  devEndStage(): void { if (this.phase === 'play') { this.st.status = 'done'; } }

  // ═══════════ 한 프레임 ═══════════
  private tick(_time: number, delta: number): void {
    if (!this.active) return;
    const dt = Math.min(50, delta);
    this.stepMotes(dt);
    if (this.shoutMs > 0) this.shoutMs -= dt;
    if (this.shakeMs > 0) this.shakeMs -= dt;
    if (this.pullMs > 0) this.pullMs -= dt;
    if (this.crateFlash && (this.crateFlash.ms -= dt) <= 0) this.crateFlash = null;
    for (const f of this.flying) f.ms += dt;
    this.phaseMs += dt;
    if (this.phase === 'intro') {
      this.cardT.setAlpha(Math.min(1, (INTRO_MS - this.phaseMs) / 300 + 0.2));
      if (this.phaseMs >= INTRO_MS) this.startPlay();
      this.draw();
      return;
    }
    if (this.phase === 'outro') {
      if (this.phaseMs >= OUTRO_MS) this.nextStage();
      else this.draw();
      return;
    }
    if (this.phase === 'end') {
      if (!this.closing && this.phaseMs >= END_MS) { this.closing = true; this.requestClose(); }
      return;
    }
    if (this.paused) {
      this.pressed = false;
      const mine = GuideTour.active?.opts.id;
      if (mine?.startsWith(`coop_${this.kind}`)) this.tourWaitMs = 0;
      else if ((this.tourWaitMs += delta) > 1500) this.resumeAfterTour();
      this.draw();
      return;
    }
    if (this.graceMs > 0) { this.graceMs -= delta; this.pressed = false; this.holding = false; this.draw(); return; }
    const input: CoopInput = { press: this.pressed, hold: this.holding, aimX: this.aimX, aimY: this.aimY };
    if (this.dropReq !== undefined) { input.drop = this.dropReq; this.dropReq = undefined; }
    this.pressed = false;
    if (input.press && this.kind === 'haul') this.pullMs = 260;
    stepCoopStage(this.st, input, dt);
    this.stepEffects();
    if (this.st.status === 'done') this.endStage();
    this.draw();
  }

  /** 판이 한 걸음 나아간 뒤 바뀐 것만 소리 · 입자 · 외침 */
  private stepEffects(): void {
    const top = this.boardTop;
    const h = this.st.haul;
    if (h) {
      const judged = h.judged.filter((j) => j !== null).length;
      if (judged > this.seen.judged && h.last) {
        const hand = this.handPoint();
        if (h.last.verdict === 'perfect') { playSfx('work_step', { pitch: 1.25, gain: 0.8 }); this.burst(hand.x, hand.y, 12, [0xfff2c0, 0xffffff], 0.08, 0.2, 0, Math.PI * 2, 0, 2, 380); }
        else if (h.last.verdict === 'good') { playSfx('work_step', { gain: 0.6 }); this.burst(hand.x, hand.y, 5, [0xffffff], 0.05, 0.12, 0, Math.PI * 2, 0, 2, 260); }
        else if (h.last.verdict === 'miss') {
          playSfx('work_miss', { gain: 0.6 });
          const i = h.last.beat;
          if (i > 0 && h.judged[i - 1] === 'miss') this.shout(COOP_SHOUT.miss, this.frontX() - 10, top + 120);
        }
      }
      this.seen.judged = judged;
      if (h.tears > this.seen.tears) {
        playSfx('forage_miss');
        playSfx('knife_gut', { pitch: 0.7, gain: 0.6 });
        const r = this.geo.line;
        if (r) this.burst(r.x + r.w * 0.6, r.y + r.h * 0.5, 18, [0x6a9a8a, 0xd8d0b0, 0xff6a50], 0.1, 0.26, -Math.PI, 0, 0.0008, 2, 520);
        this.shakeMs = 220;
        this.shout(COOP_SHOUT.tear, this.frontX() - 10, top + 120);
      } else if (h.last?.verdict === 'extra' && h.last.at === this.st.t) playSfx('work_miss', { pitch: 1.4, gain: 0.4 });
      this.seen.tears = h.tears;
      // 앞사람이 당기는 박자마다 외침 · 줄 소리 · 너울 예고
      const past = h.beats.filter((b) => b <= this.st.t).length;
      if (past > this.seen.beatsPast) {
        const b = COOP_SHOUT.beat[(past - 1) % COOP_SHOUT.beat.length]!;
        this.shout(b, this.frontX() - 10, top + 120, 520);
        playSfx('trap_haul', { gain: 0.35, pitch: 1.1 });
        if (h.swell[past]) this.time(() => this.shout(COOP_SHOUT.swell, this.frontX() - 10, top + 120, 900), 560);
      }
      this.seen.beatsPast = past;
    }
    const p = this.st.pick;
    if (p) {
      const out = p.items.filter((i) => i.out).length;
      if (out > this.seen.out && p.last) {
        const it = p.items[p.last.idx]!;
        const x = BX + it.x * BW, y = top + it.y * BH;
        this.flying.push({ it, x0: x, y0: y, ms: 0 });
        if (p.last.yanked) {
          playSfx('forage_miss');
          this.burst(x, y, 16, [0x3a7a6a, 0x5a9a8a, 0xd8d0b0], 0.1, 0.24, 0, Math.PI * 2, 0.0006, 2, 480);
          this.shakeMs = 180;
          this.shout(COOP_SHOUT.yank, BX + 120, top + 34);
        } else {
          playSfx('forage_get', { gain: 0.55 });
          this.burst(x, y, 8, [0xcfe4ee, 0xffffff], 0.05, 0.14, -Math.PI, 0, 0.0006, 2, 420);
        }
      }
      this.seen.out = out;
    }
    const s = this.st.sort;
    if (s) {
      if (s.idx > this.seen.sorted && s.last) {
        const put = s.pieces[s.last.idx]!.put ?? 0;
        this.crateFlash = { idx: put, ok: s.last.ok, ms: 420 };
        if (s.last.ok) playSfx('storage_in', { gain: 0.6 });
        else { playSfx('deny', { gain: 0.6 }); this.shout(COOP_SHOUT.wrong, BX + 120, top + 34, 800); }
        const r = this.crateRect(put);
        this.burst(r.x + r.w / 2, r.y + 10, 8, [0xcfe4ee, 0x8fb0c0], 0.04, 0.12, -Math.PI, 0, 0.0007, 2, 420);   // 물방울
      }
      this.seen.sorted = s.idx;
    }
  }

  private time(fn: () => void, ms: number): void { this.scene.time.delayedCall(ms, () => { if (this.active) fn(); }); }

  private shout(line: { ko: string; en: string }, x: number, y: number, ms = 1200): void {
    this.shoutT.setText(getLocale() === 'en' ? line.en : line.ko);
    this.shoutX = x; this.shoutY = y;
    this.shoutMs = ms;
  }

  // ═══════════ 입자 ═══════════
  private burst(x: number, y: number, n: number, colors: number[], v0: number, v1: number, a0: number, a1: number, grav: number, size: number, life: number): void {
    for (let i = 0; i < n && this.motes.length < 200; i++) {
      const a = a0 + (a1 - a0) * this.rng(), v = v0 + (v1 - v0) * this.rng();
      this.motes.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: grav, life: 0, max: life * (0.7 + this.rng() * 0.6), c: colors[Math.floor(this.rng() * colors.length)]!, s: size });
    }
  }
  private stepMotes(dt: number): void {
    for (let i = this.motes.length - 1; i >= 0; i--) {
      const m = this.motes[i]!;
      m.life += dt;
      if (m.life >= m.max) { this.motes.splice(i, 1); continue; }
      m.vy += m.g * dt;
      m.x += m.vx * dt; m.y += m.vy * dt;
    }
  }

  // ═══════════ 그림 ═══════════
  /** 판 바탕 — 판이 바뀔 때 한 번 */
  private drawBackground(): void {
    const g = this.gBg;
    g.clear();
    const x0 = BX, y0 = this.boardTop;
    if (this.kind === 'haul') {
      // 하늘 · 먼 바다 · 배 끝 갑판(옆에서 본 모습)
      const sky = [0x8cbcd8, 0x9cc8e0, 0xaed2e6, 0xc2dcec];
      sky.forEach((c, i) => g.fillStyle(c, 1).fillRect(x0, y0 + i * 34, BW, 34));
      g.fillStyle(0x2e6a8a, 1).fillRect(x0, y0 + 136, BW, BH - 136);
      g.fillStyle(0x3a7a9a, 1);
      for (let yy = 150; yy < BH; yy += 22) for (let xx = (yy * 7) % 40; xx < 300; xx += 46) g.fillRect(x0 + xx, y0 + yy, 18, 2);
      // 갑판(뱃전 오른쪽)
      g.fillStyle(0x6a4a30, 1).fillRect(x0 + 250, y0 + 262, BW - 250, BH - 262);
      g.fillStyle(0x8a6444, 1).fillRect(x0 + 250, y0 + 262, BW - 250, 8);
      g.fillStyle(0x5a3e28, 1);
      for (let xx = 280; xx < BW; xx += 60) g.fillRect(x0 + xx, y0 + 274, 2, BH - 274);
      // 뱃전 · 롤러
      g.fillStyle(0xd8d0c0, 1).fillRect(x0 + 236, y0 + 232, 18, BH - 232);
      g.fillStyle(0x9a3a2a, 1).fillRect(x0 + 236, y0 + 300, 18, 8);
      g.fillStyle(0x404850, 1).fillCircle(x0 + 246, y0 + 238, 12);
      g.fillStyle(0x8a929a, 1).fillCircle(x0 + 246, y0 + 238, 6);
      // 그물 더미 자리 · 먼 산
      g.fillStyle(0x6a8aa0, 1).fillRect(x0 + 520, y0 + 120, 360, 16);
      g.fillStyle(0x5a7a90, 1).fillRect(x0 + 600, y0 + 108, 140, 14);
    } else if (this.kind === 'pick') {
      // 위에서 본 갑판 · 펼친 그물
      g.fillStyle(0x7a5a3c, 1).fillRect(x0, y0, BW, BH);
      g.fillStyle(0x6a4c32, 1);
      for (let yy = 36; yy < BH; yy += 40) g.fillRect(x0, y0 + yy, BW, 2);
      g.fillStyle(0x8a6a48, 1);
      for (let yy = 4; yy < BH; yy += 40) g.fillRect(x0, y0 + yy, BW, 2);
      // 바구니(오른쪽 아래)
      g.fillStyle(0x3a5a7a, 1).fillRect(x0 + BW - 96, y0 + BH - 84, 80, 70);
      g.fillStyle(0x2a4a6a, 1);
      for (let xx = 4; xx < 80; xx += 12) g.fillRect(x0 + BW - 96 + xx, y0 + BH - 84, 4, 70);
      this.drawMesh(g, x0 + 40, y0 + 40, BW - 160, BH - 70, 0x2e6a5a, 0.9);
    } else {
      // 작업대 위(젖은 나무) · 상자 셋
      g.fillStyle(0x8a6a46, 1).fillRect(x0, y0, BW, BH);
      g.fillStyle(0x7a5c3a, 1);
      for (let yy = 30; yy < BH; yy += 46) g.fillRect(x0, y0 + yy, BW, 3);
      for (const i of [0, 1, 2]) {
        const r = this.crateRect(i);
        g.fillStyle(0x5a3a22, 1).fillRect(r.x, r.y, r.w, r.h);
        g.fillStyle(0x7a5232, 1).fillRect(r.x + 4, r.y + 4, r.w - 8, r.h - 8);
        g.fillStyle(0x4a2e1a, 1);
        for (let yy = 22; yy < r.h; yy += 22) g.fillRect(r.x + 4, r.y + yy, r.w - 8, 3);
        this.crateTs[i]!.setPosition(r.x + r.w / 2, r.y - 12);
        this.geo[`c${i}` as GeoKey] = r;
      }
    }
  }

  /** 마름모 그물코 */
  private drawMesh(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, color: number, alpha: number): void {
    g.lineStyle(2, color, alpha);
    const step = 30;
    for (let k = -h; k < w; k += step) {
      // 오른쪽 아래로 가는 줄 · 왼쪽 아래로 가는 줄 — 사각형 안만
      const ax = Math.max(0, k), ay = ax - k;
      const bx = Math.min(w, k + h), by = bx - k;
      if (ay <= h && by >= 0) g.lineBetween(x + ax, y + ay, x + bx, y + by);
      const cx = Math.min(w, w - k), cy = w - k - cx;
      const dx = Math.max(0, w - k - h), dy = w - k - dx;
      if (cy <= h && dy >= 0) g.lineBetween(x + cx, y + cy, x + dx, y + dy);
    }
    g.lineStyle(3, 0x1e4a3e, alpha).strokeRect(x, y, w, h);
  }

  private frontX(): number { return BX + 430; }
  /** 주인공 손(줄을 쥔 자리) */
  private handPoint(): { x: number; y: number } {
    const lean = this.pullMs > 0 ? this.pullMs / 260 : 0;
    return { x: BX + 600 + (-11 + Math.round(lean * 5)) * 3, y: this.boardTop + 262 - 75 };
  }

  private draw(): void {
    const g = this.g, u = this.gUi;
    g.clear(); u.clear();
    const sh = this.shakeMs > 0 ? Math.round((this.rng() - 0.5) * 6) : 0;
    this.g.x = sh;
    if (this.kind === 'haul') this.drawHaul(g, u);
    else if (this.kind === 'pick') this.drawPick(g, u);
    else this.drawSort(g, u);
    // 점 입자
    for (const m of this.motes) {
      const a = 1 - m.life / m.max;
      u.fillStyle(m.c, a).fillRect(Math.round(m.x / 2) * 2, Math.round(m.y / 2) * 2, m.s, m.s);
    }
    // 앞사람 외침(말풍선)
    this.shoutG.clear();
    const showShout = this.shoutMs > 0 && this.phase === 'play';
    this.shoutT.setVisible(showShout);
    if (showShout) {
      const tw = this.shoutT.width + 20, th = this.shoutT.height + 10;
      const bx = Math.max(BX + 4, Math.min(BX + BW - tw - 4, this.shoutX - tw / 2)), by = this.shoutY - th;
      this.shoutG.fillStyle(0xffffff, 0.95).fillRoundedRect(bx, by, tw, th, 6);
      this.shoutG.lineStyle(2, 0x1a1a1a, 1).strokeRoundedRect(bx, by, tw, th, 6);
      this.shoutG.fillStyle(0xffffff, 0.95).fillTriangle(this.shoutX - 6, by + th - 1, this.shoutX + 6, by + th - 1, this.shoutX, by + th + 8);
      this.shoutT.setPosition(bx + tw / 2, by + th / 2);
    }
    // 판 사이 표지 · 끝 — 판을 어둡게
    if (this.phase === 'intro' || this.phase === 'outro' || this.phase === 'end') {
      u.fillStyle(0x0c1a26, this.phase === 'intro' ? 0.45 : 0.35).fillRect(BX, this.boardTop, BW, BH);
    }
  }

  /** 사람 한 명(옆모습 — 바다 쪽 왼쪽을 본다). lean 0~1 = 뒤(오른쪽)로 젖힘 */
  private drawPerson(g: Phaser.GameObjects.Graphics, x: number, footY: number, lean: number, coat: number, trim: number, hat: number): { hx: number; hy: number } {
    // 2px 칸 위에 찍는다 — `r(가로칸, 세로칸, 너비칸, 높이칸)`(발 가운데 기준 · 위가 음수) · 한 칸 = 3px
    const K = 3;
    const r = (cx: number, cy: number, w: number, h: number, c: number): void => { g.fillStyle(c, 1).fillRect(x + cx * K, footY + cy * K, w * K, h * K); };
    const dx = Math.round(lean * 5);
    // 다리 · 장화
    r(-4, -14, 3, 10, 0x2a2a30); r(1, -14, 3, 10, 0x2a2a30);
    r(-5, -4, 5, 4, 0x1a1a1e); r(1, -4, 5, 4, 0x1a1a1e);
    // 몸통(젖힌 만큼 위가 오른쪽으로)
    for (let i = 0; i < 6; i++) {
      const ox = Math.round((dx * (i + 1)) / 6);
      r(-5 + ox, -17 - i * 3, 10, 3, i === 0 ? trim : coat);
    }
    // 머리 · 모자 · 눈(왼쪽 = 바다를 본다)
    r(-4 + dx, -40, 7, 7, 0xe0b088);
    r(-3 + dx, -38, 1, 1, 0x2a1a10);
    r(-5 + dx, -42, 10, 3, hat);
    // 팔 — 어깨에서 앞(왼쪽)으로 줄을 쥔다 · 장갑
    r(-10 + dx, -26, 10 , 3, coat);
    r(-12 + dx, -26, 3, 3, 0xe8d070);
    return { hx: x + (-11 + dx) * K, hy: footY - 25 * K };
  }

  private drawHaul(g: Phaser.GameObjects.Graphics, u: Phaser.GameObjects.Graphics): void {
    const h = this.st.haul!;
    const top = this.boardTop;
    const t = this.st.t;
    const foot = top + 262;
    // 너울 — 다음 박자가 너울이면 바다가 부푼다
    const nextIdx = h.beats.findIndex((b) => b > t);
    const swellK = nextIdx >= 0 && h.swell[nextIdx] ? Math.max(0, 1 - (h.beats[nextIdx]! - t) / 1600) : 0;
    if (swellK > 0) g.fillStyle(0x3a7a9a, 0.8).fillRect(BX, top + 136 - Math.round(swellK * 16 / 2) * 2, 236, Math.round(swellK * 16 / 2) * 2 + 2);
    // 앞사람(노란 비옷) · 주인공(주황 앞치마)
    const front = this.drawPerson(g, this.frontX(), foot, haulLean(h, t), 0xd8b030, 0xb89020, 0x2a3a5a);
    const me = this.drawPerson(g, BX + 600, foot, this.pullMs > 0 ? this.pullMs / 260 : 0, 0xc86a30, 0x3a5a8a, 0x3a3a3a);
    this.geo.front = { x: this.frontX() - 40, y: top + 128, w: 76, h: 136 };
    // 줄: 바다 속 → 롤러 → 앞사람 손 → 내 손 → 그물 더미
    const sea = { x: BX + 40, y: top + 340 };
    const roll = { x: BX + 246, y: top + 228 };
    const pile = { x: BX + 760, y: foot - 6 };
    const sag = h.slack * 46;
    const strainC = h.strain > 0.55 ? Phaser.Display.Color.Interpolate.ColorWithColor(
      Phaser.Display.Color.ValueToColor(0xe8e0c8), Phaser.Display.Color.ValueToColor(0xe84a30), 100, Math.round((h.strain - 0.55) / 0.45 * 100)) : null;
    const lineC = strainC ? Phaser.Display.Color.GetColor(strainC.r, strainC.g, strainC.b) : 0xe8e0c8;
    g.lineStyle(4, lineC, 1);
    const curve = new Phaser.Curves.QuadraticBezier(
      new Phaser.Math.Vector2(sea.x, sea.y), new Phaser.Math.Vector2((sea.x + roll.x) / 2 + 10, (sea.y + roll.y) / 2 + sag), new Phaser.Math.Vector2(roll.x, roll.y));
    curve.draw(g, 24);
    g.lineBetween(roll.x, roll.y, front.hx, front.hy);
    g.lineBetween(front.hx, front.hy, me.hx, me.hy);
    g.lineStyle(4, 0xe8e0c8, 1).lineBetween(me.hx, me.hy, pile.x - 40, pile.y - 10);
    this.geo.line = { x: sea.x, y: roll.y - 10, w: roll.x - sea.x, h: sea.y - roll.y + 20 };
    // 물속 그물(줄 아래로 늘어진 그물코)
    const pts = curve.getPoints(10);
    g.lineStyle(2, 0x2e5a4a, 0.85);
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i]!, b = pts[i + 1]!;
      g.lineBetween(a.x, a.y, b.x - 8, b.y + 26);
      g.lineBetween(b.x, b.y, a.x + 8, a.y + 26);
    }
    // 그물 더미 — 끌어올린 만큼
    const n = Math.round(h.hauled * 6);
    for (let i = 0; i < n; i++) {
      const w = 120 - i * 12;
      g.fillStyle(i % 2 ? 0x2e6a5a : 0x3a7a6a, 1).fillRect(pile.x - w / 2, pile.y - 6 - i * 8, w, 8);
    }
    // 박자 점(위) — 맞음 흰 · 딱 맞음 금 · 놓침 붉은 · 아직 어두운
    const dotW = 14, gap = 6, total = h.beats.length * (dotW + gap) - gap;
    const dx0 = BX + (BW - total) / 2, dy = top + 14;
    this.geo.dots = { x: dx0, y: dy, w: total, h: dotW };
    h.judged.forEach((j, i) => {
      const c = j === 'perfect' ? 0xffd860 : j === 'good' ? 0xffffff : j === 'miss' ? 0xc0402a : 0x2a3a4a;
      u.fillStyle(c, 1).fillRect(dx0 + i * (dotW + gap), dy, dotW, dotW);
      u.lineStyle(2, 0x0c1a26, 1).strokeRect(dx0 + i * (dotW + gap), dy, dotW, dotW);
    });
  }

  private itemXY(it: PickItem): { x: number; y: number } {
    return { x: BX + it.x * BW, y: this.boardTop + it.y * BH };
  }

  /** 걸린 것 하나(위에서 본 모습) */
  private drawItem(g: Phaser.GameObjects.Graphics, it: PickItem, x: number, y: number, a = 1): void {
    const v = it.variant;
    if (it.kind === 'fish') {
      const body = [0xc8d0d8, 0x7aa0a8, 0xa89070][v]!, back = [0x7a8a9a, 0x3a6a7a, 0x6a5a40][v]!;
      g.fillStyle(body, a).fillEllipse(x, y, 64, 22);
      g.fillStyle(back, a).fillRect(x - 24, y - 6, 48, 4);
      g.fillStyle(body, a).fillTriangle(x + 28, y, x + 44, y - 12, x + 44, y + 12);
      g.fillStyle(0x1a1a1a, a).fillRect(x - 24, y - 4, 4, 4);
      if (it.yanked) g.fillStyle(0xb03a2a, a).fillRect(x - 6, y + 2, 10, 4);   // 상한 자국
    } else if (it.kind === 'crab') {
      g.lineStyle(4, 0x8a2a1a, a);
      for (const s of [-1, 1]) for (let k = 0; k < 3; k++) g.lineBetween(x + s * 12, y - 6 + k * 7, x + s * 28, y - 10 + k * 10);
      g.fillStyle(0xb04a30, a).fillEllipse(x, y, 36, 26);
      g.fillStyle(0xc85a3a, a).fillRect(x - 26, y - 18, 10, 8).fillRect(x + 16, y - 18, 10, 8);
      g.fillStyle(0x1a1a1a, a).fillRect(x - 6, y - 12, 4, 4).fillRect(x + 2, y - 12, 4, 4);
    } else if (it.kind === 'weed') {
      const c = [0x4a6a24, 0x5a7a2e, 0x3e5a20][v]!;
      for (let k = 0; k < 5; k++) g.fillStyle(0x1a2410, a).fillEllipse(x - 20 + k * 10, y + (k % 2 ? -6 : 6), 26, 18);
      g.fillStyle(c, a);
      for (let k = 0; k < 5; k++) g.fillEllipse(x - 20 + k * 10, y + (k % 2 ? -6 : 6), 22, 14);
      g.fillStyle(0x7a8a3a, a).fillRect(x - 14, y - 2, 28, 3);   // 젖은 윤기
    } else {
      if (v === 0) {   // 비닐
        g.fillStyle(0xd8e4ee, 0.85 * a).fillRect(x - 20, y - 14, 40, 30);
        g.fillStyle(0xb8c8d8, a).fillRect(x - 12, y - 22, 6, 10).fillRect(x + 6, y - 22, 6, 10);
      } else {   // 병
        g.fillStyle(0x4aa0c8, 0.9 * a).fillRect(x - 22, y - 8, 36, 16);
        g.fillStyle(0x3a80a8, a).fillRect(x + 14, y - 4, 10, 8);
      }
    }
  }

  private drawPick(g: Phaser.GameObjects.Graphics, u: Phaser.GameObjects.Graphics): void {
    const p = this.st.pick!;
    const top = this.boardTop;
    let firstLive: Rect | null = null;
    p.items.forEach((it, i) => {
      if (it.out) return;
      const { x, y } = this.itemXY(it);
      this.drawItem(g, it, x, y);
      // 걸린 그물코(위에 두 가닥)
      g.lineStyle(2, 0x2e6a5a, 1).lineBetween(x - 30, y - 14, x + 14, y + 16).lineBetween(x + 26, y - 14, x - 10, y + 16);
      if (!firstLive) firstLive = { x: x - 34, y: y - 22, w: 68, h: 44 };
      if (it.progress > 0) {
        u.lineStyle(4, i === p.under ? 0xffffff : 0xb0c0c8, 1);
        u.beginPath();
        u.arc(x, y, 34, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * it.progress, false);
        u.strokePath();
      }
    });
    this.geo.item = firstLive ?? undefined;
    // 바구니로 날아가는 것
    const bx = BX + BW - 56, by = top + BH - 50;
    for (const f of this.flying) {
      const k = Math.min(1, f.ms / 380);
      if (k >= 1) continue;
      const x = f.x0 + (bx - f.x0) * k, y = f.y0 + (by - f.y0) * k - Math.sin(k * Math.PI) * 60;
      this.drawItem(g, f.it, x, y, 1 - k * 0.3);
    }
    // 남은 시간 막대
    const left = Math.max(0, 1 - this.st.t / this.st.limitMs);
    this.geo.time = { x: BX + 40, y: top + 10, w: BW - 160, h: 10 };
    u.fillStyle(0x0c1a26, 0.6).fillRect(BX + 40, top + 10, BW - 160, 10);
    u.fillStyle(left < 0.25 ? 0xe86a40 : 0xe8e0c8, 1).fillRect(BX + 40, top + 10, Math.round((BW - 160) * left), 10);
    // 손(장갑)
    if (this.glove) {
      const show = this.onBoard && this.phase === 'play';
      this.glove.setVisible(show);
      if (show) this.glove.setPosition(BX + this.aimX * BW, top + this.aimY * BH + (this.holding ? 4 : 0));
    }
  }

  /** 미역 한 장(가로로 누운 잎 — 길이 · 빛 · 구멍) 또는 섞여 든 것 */
  private drawSeaweed(g: Phaser.GameObjects.Graphics, p: SeaweedPiece, cx: number, cy: number, scale = 1): Rect {
    if (p.junk === 'stone') {
      g.fillStyle(0x6a6a6a, 1).fillEllipse(cx, cy, 70 * scale, 44 * scale);
      g.fillStyle(0x8a8a88, 1).fillEllipse(cx - 8 * scale, cy - 8 * scale, 30 * scale, 14 * scale);
      return { x: cx - 40 * scale, y: cy - 26 * scale, w: 80 * scale, h: 52 * scale };
    }
    if (p.junk === 'rope') {
      g.lineStyle(6 * scale, 0xc8a860, 1);
      for (let k = 0; k < 3; k++) g.strokeEllipse(cx + k * 6 * scale, cy, (60 - k * 14) * scale, (34 - k * 8) * scale);
      return { x: cx - 36 * scale, y: cy - 22 * scale, w: 84 * scale, h: 44 * scale };
    }
    const len = p.lenCm * 5 * scale;
    const c = p.tone === 'dark' ? 0x2e3a22 : p.tone === 'olive' ? 0x6a6a2a : 0xb8a050;
    const mid = p.tone === 'dark' ? 0x4a5a2e : p.tone === 'olive' ? 0x8a8a3a : 0xd0bc6a;
    const x0 = cx - len / 2;
    for (let k = 0; k < len; k += 6 * scale) {
      const hh = (20 + Math.sin((k / scale) * 0.09 + p.variant) * 8) * scale;
      g.fillStyle(c, 1).fillRect(Math.round(x0 + k), Math.round(cy - hh), Math.ceil(6 * scale), Math.round(hh * 2));
    }
    g.fillStyle(mid, 1).fillRect(x0, cy - 2 * scale, len, 4 * scale);   // 가운데 줄기
    g.fillStyle(0x8a6a46, 1);
    for (let k = 0; k < p.holes; k++) g.fillCircle(x0 + len * (0.25 + k * 0.22), cy + (k % 2 ? 9 : -9) * scale, 6 * scale);
    return { x: x0 - 4, y: cy - 30 * scale, w: len + 8, h: 60 * scale };
  }

  private drawSort(g: Phaser.GameObjects.Graphics, u: Phaser.GameObjects.Graphics): void {
    const s = this.st.sort!;
    const top = this.boardTop;
    // 상자 안 — 넣은 것을 작게 쌓는다
    for (const i of [0, 1, 2] as const) {
      const r = this.crateRect(i);
      const put = s.pieces.filter((p) => p.put === i);
      put.forEach((p, k) => {
        const c = p.junk ? 0x7a7a78 : p.tone === 'dark' ? 0x2e3a22 : p.tone === 'olive' ? 0x6a6a2a : 0xb8a050;
        g.fillStyle(c, 1).fillRect(r.x + 14 + (k % 6) * 32, r.y + r.h - 22 - Math.floor(k / 6) * 12, 28, 8);
      });
      if (this.crateFlash?.idx === i) u.lineStyle(4, this.crateFlash.ok ? 0x9ae07a : 0xe8584a, 1).strokeRect(r.x - 2, r.y - 2, r.w + 4, r.h + 4);
    }
    // 남은 미역(오른쪽 위에 쌓인 더미)
    const left = s.pieces.length - s.idx - 1;
    for (let k = 0; k < Math.max(0, left); k++) g.fillStyle(k % 2 ? 0x3a4a26 : 0x2e3a22, 1).fillRect(BX + BW - 150, top + 26 + k * 7, 120, 6);
    // 지금 미역 — 판 가운데(끄는 중이면 손을 따라)
    const cur = s.pieces[s.idx];
    if (cur && this.phase === 'play') {
      const cx = this.drag ? this.drag.x : BX + BW / 2 - 40, cy = this.drag ? this.drag.y : top + 120;
      const r = this.drawSeaweed(g, cur, cx, cy, this.drag ? 0.8 : 1);
      if (!this.drag) this.geo.piece = r;
    }
    // 남은 시간 막대
    const tl = Math.max(0, 1 - this.st.t / this.st.limitMs);
    this.geo.time = { x: BX + 40, y: top + 10, w: BW - 220, h: 10 };
    u.fillStyle(0x0c1a26, 0.6).fillRect(BX + 40, top + 10, BW - 220, 10);
    u.fillStyle(tl < 0.25 ? 0xe86a40 : 0xe8e0c8, 1).fillRect(BX + 40, top + 10, Math.round((BW - 220) * tl), 10);
  }
}
