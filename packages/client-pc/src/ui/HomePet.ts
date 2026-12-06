/**
 * @file HomePet.ts
 * @description 364차 — 집 반려동물(고양이 · 강아지) — 복셀 8방향 그림 · 욕구 점수로 하는 일 고르기 · 반응 연출 · 소리
 *
 * 190차 `HomeCat`(2px 절차 그림 · 한 마리 고양이)을 대신한다. 사용자 결정(`.agents/PET_SPEC.md` §1):
 *  - 그림 = 복셀 굽기 8방향(`vox/VoxPet.ts` → `vox/PetSheets.ts`) · 성장 단계마다 다른 시트.
 *  - 하는 일 = 욕구 점수(core `scorePetActions`) — 배부름 · 기운 · 정 · 성격 · 시각(KST) · 날씨로 매 판 고른다.
 *    고양이는 새벽 · 해질녘에 우다다 · 비 오면 창가 · 소나기(천둥)면 숨기 · 맑은 낮이면 햇빛 칸에 눕기 · 주인이 들어오면 마중(강아지가 크게).
 *  - 길 = 바닥 칸 8방향 BFS(대각은 양옆 칸이 비었을 때만) — 가구 칸은 못 지나고 러그는 지난다.
 *  - 상호작용(쓰다듬기 · 밥)은 씬이 맡는다. 이 모듈은 움직임 · 반응 · 소리만. 상태는 `HomeStore.pets`(세이브).
 */

import Phaser from 'phaser';
import {
  PET_BREEDS, activityOf, choosePetAction, petActionDurationMs, petAgeMonths, petGrowth, petHungry, scorePetActions,
  type PetActionId, type PetActivity, type PetBreed, type PetContext, type PetState, type PetWeather,
} from '@tra/core';
import { IT, ROOM_W, ROOM_H, FLOOR_TOP } from '../data/HomeFurniture.js';
import { playSfx, type SfxName } from '../audio/SfxBank.js';
import { worldLabelStyle } from './WorldLabel.js';
import { PET_FOOT_Y, PET_SEQ, type PetAnim } from '../vox/VoxPet.js';
import { ensurePetTexture, onPetSheetReady, petFrameName } from '../vox/PetSheets.js';

type Cell = { c: number; r: number };

export interface PetHost {
  ox: number;
  oy: number;
  /** 그 칸을 지날 수 없는가(가구) */
  blocked(c: number, r: number): boolean;
  /** 잠자리(러그 가운데) */
  bedSpot(): { x: number; y: number } | null;
  /** 창 아래 바닥 칸 */
  windowCell(): Cell | null;
  /** 지금 햇빛이 드는 바닥 칸들 */
  sunCells(): Cell[];
  /** 숨을 곳(침대 · 옷장 옆 빈칸) */
  hideCell(): Cell | null;
  player(): { x: number; y: number };
  ownerSitting(): boolean;
  weather(): PetWeather;
  /** 이 아이의 상태(내 집 = `HomeStore.pets` · 남의 집 = 사본) */
  pet(): PetState;
  /** 다른 반려동물의 자리 · 가는 곳(겹쳐 서지 않게) */
  others?(): { x: number; y: number }[];
  /** 남의 집 구경 중 — 조르지 않는다 */
  visiting?: boolean;
  /** 365차 — 이 아이 밥이 담긴 밥그릇 앞 칸(없으면 null) */
  bowlCell?(): Cell | null;
  /** 365차 — 밥그릇에 닿아 먹기 시작했다(밥을 던다) */
  ateFromBowl?(): void;
  /** 365차 — 장난감 바구니 · 스크래처 앞 칸 */
  toyCell?(): Cell | null;
  /** 365차 — 화장실 앞 칸(먹고 나서 가끔 간다) */
  toiletCell?(): Cell | null;
}

const DIR_ROWS = 8;
const kstHour = (ms: number): number => { const d = new Date(ms + 9 * 3_600_000); return d.getUTCHours() + d.getUTCMinutes() / 60; };

export class HomePet {
  private scene: Phaser.Scene;
  private host: PetHost;
  readonly image: Phaser.GameObjects.Image;
  private shadow: Phaser.GameObjects.Ellipse;
  x = 0;
  y = 0;
  /** 0 ~ 7(아래부터 시계 방향) */
  private dir = 0;
  action: PetActionId = 'sit';
  private anim: PetAnim = 'sit';
  private animT = 0;
  private timer = 0;
  private path: { x: number; y: number }[] = [];
  private running = false;
  private hidden = false;
  private bubble?: Phaser.GameObjects.Text;
  private bubbleAt = 0;
  private texKey: string | null = null;
  private offReady: () => void;
  private justEnteredUntil = 0;
  private ownerAwayMin = 0;
  private voiceT = 15000 + Math.random() * 20000;
  private zoomLeft = 0;
  private faceOwnerOnArrive = false;

  constructor(scene: Phaser.Scene, host: PetHost) {
    this.scene = scene;
    this.host = host;
    const b = this.breed();
    this.shadow = scene.add.ellipse(0, 0, Math.max(12, b.body.length * 0.7), Math.max(5, b.body.girth * 0.45), 0x000000, 0.22).setDepth(18);
    this.image = scene.add.image(0, 0, '__DEFAULT').setOrigin(0.5, PET_FOOT_Y / 64).setVisible(false);
    this.offReady = onPetSheetReady(() => { if (this.image.active) this.sync(); });
    // 처음 자리 — 잠자리가 있으면 거기서 자고, 없으면 빈칸에 앉아 있다
    const bed = host.bedSpot();
    if (bed && Math.random() < 0.6) { this.x = bed.x; this.y = bed.y; this.setAction('sleep'); }
    else {
      const all: Cell[] = [];
      for (let r = FLOOR_TOP; r < ROOM_H; r++) for (let c = 0; c < ROOM_W; c++) if (this.free(c, r)) all.push({ c, r });
      const c = all.length ? all[Math.floor(Math.random() * all.length)]! : { c: 4, r: FLOOR_TOP + 3 };
      this.x = host.ox + (c.c + 0.5) * IT; this.y = host.oy + (c.r + 0.6) * IT;
      this.setAction('sit');
    }
    this.sync();
  }

  breed(): PetBreed { return PET_BREEDS[this.host.pet().breedId]; }
  get cat(): boolean { return this.breed().species === 'cat'; }
  hungry(): boolean { return petHungry(this.host.pet()); }
  /** 지금 몸 쓰는 정도(스탯 흐름) */
  activity(): PetActivity { return this.path.length && this.running ? 'play' : activityOf(this.action); }

  /** 지금 자리 · 가는 곳(다른 아이가 피한다) */
  spots(): { x: number; y: number }[] {
    const last = this.path[this.path.length - 1];
    return last ? [{ x: this.x, y: this.y }, last] : [{ x: this.x, y: this.y }];
  }

  bounds(): Phaser.Geom.Rectangle {
    const b = this.breed().body;
    const w = Math.max(24, b.length + 10), h = Math.max(22, b.leg + b.girth + b.head * 0.6);
    return new Phaser.Geom.Rectangle(this.x - w / 2, this.y - h, w, h + 6);
  }

  setHidden(h: boolean): void {
    this.hidden = h;
    this.image.setVisible(!h && !!this.texKey);
    this.shadow.setVisible(!h);
    this.bubble?.setVisible(!h);
  }

  destroy(): void {
    this.offReady();
    this.image.destroy(); this.shadow.destroy(); this.bubble?.destroy();
  }

  // ── 반응(씬이 부른다) ─────────────────────────────────

  /** 주인이 방에 들어왔다 — 비운 시간(분)이 길수록 반긴다 */
  ownerEntered(awayMin: number): void {
    this.ownerAwayMin = awayMin;
    this.justEnteredUntil = this.scene.time.now + 6000;
    this.timer = Math.min(this.timer, 300);
  }

  /** 다가와 [F] — 쳐다본다 */
  attend(): void {
    this.path = [];
    if (this.action !== 'sleep' && this.action !== 'nap_sun') this.setAction('sit', 8000);
    this.faceTo(this.host.player());
    if (this.action === 'sleep' || this.action === 'nap_sun') this.voice(this.cat ? 'cat_purr' : 'dog_pant', 0.5);
    else this.voice(this.cat ? (this.hungry() ? 'cat_beg' : 'cat_mew') : (this.hungry() ? 'dog_whine' : 'dog_pant'));
  }

  petReact(): void {
    this.path = [];
    this.setAction(this.cat ? 'sit' : 'beg', 6000);
    this.faceTo(this.host.player());
    this.hearts(3);
    this.voice(this.cat ? 'cat_purr' : 'dog_pant');
  }

  /** 365차 — 돌봄 반응(훈련 · 놀이 뒤 — 자세를 잠깐 보인다) */
  perform(anim: PetAnim, ms = 2500, hearts = 0): void {
    this.path = [];
    this.setAction('sit', ms, anim);
    this.faceTo(this.host.player());
    if (hearts) this.hearts(hearts);
  }

  /** 365차 — 싫다(물러나 돌아앉는다) */
  shy(): void {
    this.path = [];
    this.dir = (this.dir + 4) % 8;
    this.setAction('sit', 3000, 'sit');
    this.voice(this.cat ? 'cat_mew' : 'dog_whine', 0.6);
  }

  eatReact(): void {
    this.path = [];
    this.setAction('eat', 3200);
    this.faceTo(this.host.player());
    this.hearts(1);
    this.voice(this.cat ? 'cat_eat' : 'dog_eat');
  }

  refuseReact(): void {
    this.path = [];
    this.setAction('sit', 3000);
    this.dir = (this.dir + 4) % 8;
    this.voice(this.cat ? 'cat_sniff' : 'dog_pant', 0.8);
  }

  /** 소파에 앉은 주인 곁으로 */
  comeSitNear(px: number, py: number): void {
    const t = this.nearestFreeCell(px, py);
    if (t && this.walkTo(t, false)) { this.action = 'follow'; this.faceOwnerOnArrive = true; }
  }

  relocateIfBlocked(): void {
    const c = this.myCell();
    this.path = [];
    if (this.free(c.c, c.r)) return;
    const n = this.nearestFreeCell(this.x, this.y);
    if (!n) return;
    this.x = this.host.ox + (n.c + 0.5) * IT; this.y = this.host.oy + (n.r + 0.6) * IT;
    this.setAction('sit', 3000);
    this.sync();
  }

  // ── 매 프레임 ────────────────────────────────────────

  update(delta: number): void {
    if (this.hidden) return;
    this.animT += delta;
    if (this.path.length) this.stepWalk(delta);
    else {
      this.timer -= delta;
      if (this.timer <= 0) this.decide();
    }
    // 배고프면 곁에서 조른다(남의 집 아이는 조르지 않는다)
    if (!this.host.visiting && this.action === 'beg' && !this.path.length && this.hungry()) {
      const p = this.host.player();
      if (Math.hypot(p.x - this.x, p.y - this.y) < 100 && this.scene.time.now - this.bubbleAt > 7000) {
        this.say(this.cat ? '야옹' : '낑낑');
        this.voice(this.cat ? 'cat_beg' : 'dog_whine');
        this.voiceT = Math.max(this.voiceT, 20000);
      }
    }
    // 평소 가끔 소리
    this.voiceT -= delta;
    if (this.voiceT <= 0) {
      this.voiceT = 40000 + Math.random() * 50000;
      const sleeping = this.action === 'sleep' || this.action === 'nap_sun';
      if (this.cat) {
        if (sleeping) { if (Math.random() < 0.5) this.voice('cat_purr', 0.4); }
        else if (this.action !== 'eat' && this.action !== 'hide') { const r = Math.random(); this.voice(r < 0.4 ? 'cat_trill' : r < 0.75 ? 'cat_mew' : 'cat_meow', 0.75); }
      } else if (!sleeping && this.action !== 'hide') this.voice(Math.random() < 0.6 ? 'dog_pant' : this.barkName(), 0.6);
    }
    this.sync();
  }

  /** 지금 형편 → 욕구 점수 → 다음 할 일 */
  private decide(): void {
    if (this.zoomLeft > 0) { this.zoomOnce(); return; }
    const pet = this.host.pet(), now = Date.now();
    const sun = this.host.sunCells();
    const ctx: PetContext = {
      hourKst: kstHour(now), weather: this.host.weather(),
      ownerHere: !this.host.visiting, ownerJustEntered: this.scene.time.now < this.justEnteredUntil, ownerAwayMin: this.ownerAwayMin,
      ownerSitting: this.host.ownerSitting(),
      hasSunSpot: sun.length > 0, hasWindow: !!this.host.windowCell(),
      hasBowlFood: !!this.host.bowlCell?.(), hasToy: !!this.host.toyCell?.(), hasHide: !!this.host.hideCell(), hasMat: !!this.host.bedSpot(),
      current: this.action,
    };
    const a = choosePetAction(scorePetActions(pet, ctx, now));
    if (a === 'greet') this.justEnteredUntil = 0;
    this.begin(a, sun);
  }

  private begin(a: PetActionId, sun: Cell[]): void {
    const p = this.host.player();
    const toPx = (c: Cell, run = false): boolean => this.walkTo(c, run);
    this.action = a;
    switch (a) {
      case 'sleep': {
        const bed = this.host.bedSpot();
        if (bed && this.walkTo(this.cellOf(bed.x, bed.y), false, bed)) return;
        break;
      }
      case 'nap_sun': if (sun.length && toPx(sun[Math.floor(Math.random() * sun.length)]!)) return; break;
      case 'rest_mat': {
        const bed = this.host.bedSpot();
        if (bed && this.walkTo(this.cellOf(bed.x, bed.y), false)) return;
        break;
      }
      case 'wander': { const c = this.randomCell(); if (c && toPx(c)) return; break; }
      case 'beg': case 'follow': case 'greet': {
        const c = this.nearestFreeCell(p.x, p.y);
        this.faceOwnerOnArrive = true;
        if (c && this.walkTo(c, a === 'greet')) {
          if (a === 'greet') { this.voice(this.cat ? 'cat_trill' : this.barkName()); if (!this.cat) this.hearts(2); }
          return;
        }
        break;
      }
      case 'window': { const c = this.host.windowCell(); if (c && toPx(c)) return; break; }
      case 'hide': { const c = this.host.hideCell(); if (c && this.walkTo(c, true)) { if (!this.cat) this.voice('dog_whine', 0.7); return; } break; }
      case 'zoomies': this.zoomLeft = 2 + Math.floor(Math.random() * 3); this.zoomOnce(); return;
      case 'play': { const c = this.host.toyCell?.() ?? this.randomCell(); if (c && this.walkTo(c, true)) return; break; }
      case 'eat': { const c = this.host.bowlCell?.(); if (c && this.walkTo(c, false)) return; break; }
      default: break;
    }
    this.arrive();
  }

  private zoomOnce(): void {
    this.zoomLeft--;
    const c = this.randomCell();
    if (c && this.walkTo(c, true)) { this.action = 'zoomies'; return; }
    this.zoomLeft = 0; this.arrive();
  }

  /** 목적지에 닿음 — 하는 일의 자세로 */
  private arrive(): void {
    const a = this.action;
    if (this.faceOwnerOnArrive) { this.faceTo(this.host.player()); this.faceOwnerOnArrive = false; }
    switch (a) {
      case 'sleep': case 'nap_sun': this.setAction(a, undefined, this.cat || a === 'sleep' ? 'sleep' : 'lie'); break;
      case 'rest_mat': case 'hide': this.setAction(a, undefined, 'lie'); break;
      case 'window': this.dir = 4; this.setAction(a, undefined, 'sit'); break;
      case 'beg': this.setAction(a, undefined, this.cat ? 'sit' : 'beg'); break;
      case 'greet': this.setAction(a, undefined, this.cat ? 'sit' : 'beg'); break;
      case 'play': this.setAction(a, undefined, this.cat ? 'stretch' : 'stretch'); break;
      case 'stretch': this.setAction(a, undefined, 'stretch'); break;
      case 'wander': case 'zoomies': this.setAction('sit', 2500 + Math.random() * 3000, 'idle'); break;
      case 'follow': this.setAction(a, undefined, this.cat ? 'sit' : 'lie'); break;
      case 'eat': {   // 365차 — 밥그릇 앞에 닿으면 먹는다(밥이 없어졌으면 그냥 앉는다)
        const c = this.host.bowlCell?.();
        if (c) { this.dir = 4; this.host.ateFromBowl?.(); this.voice(this.cat ? 'cat_eat' : 'dog_eat', 0.8); this.setAction('eat', 4200); }
        else this.setAction('sit');
        break;
      }
      default: this.setAction(a); break;
    }
  }

  private setAction(a: PetActionId, ms?: number, anim?: PetAnim): void {
    this.action = a;
    this.timer = ms ?? petActionDurationMs(a);
    this.anim = anim ?? (a === 'sleep' || a === 'nap_sun' ? 'sleep' : a === 'eat' ? 'eat' : a === 'stretch' ? 'stretch' : a === 'groom_self' ? 'sit' : a === 'sit' ? (Math.random() < 0.5 ? 'sit' : 'idle') : 'idle');
    this.animT = 0;
  }

  private stepWalk(delta: number): void {
    const next = this.path[0]!;
    const dx = next.x - this.x, dy = next.y - this.y;
    const d = Math.hypot(dx, dy);
    const b = this.breed();
    const baseSpeed = (b.size === 'large' ? 0.06 : b.size === 'toy' ? 0.05 : 0.055) * (petGrowth(b, petAgeMonths(this.host.pet(), Date.now())) === 'senior' ? 0.7 : 1);
    const step = baseSpeed * (this.running ? 2.3 : 1) * delta;
    if (d > 0.5) this.dir = dirOf(dx, dy);
    this.anim = this.running ? 'run' : 'walk';
    if (d <= step) { this.x = next.x; this.y = next.y; this.path.shift(); if (!this.path.length) this.arrive(); }
    else { this.x += (dx / d) * step; this.y += (dy / d) * step; }
  }

  private sync(): void {
    const pet = this.host.pet(), b = this.breed();
    const g = petGrowth(b, petAgeMonths(pet, Date.now()));
    const key = ensurePetTexture(this.scene, pet.breedId, g);
    this.texKey = key;
    if (!key) { this.image.setVisible(false); this.shadow.setPosition(this.x, this.y + 1).setVisible(!this.hidden); return; }
    if (this.image.texture.key !== key) this.image.setTexture(key, petFrameName(this.dir, 0));
    const [c0, n] = PET_SEQ[this.anim];
    const ms = this.anim === 'walk' ? 95 : this.anim === 'run' ? 70 : this.anim === 'idle' ? 650 : this.anim === 'eat' ? 260 : 1000;
    const col = c0 + (n > 1 ? Math.floor(this.animT / ms) % n : 0);
    this.image.setFrame(petFrameName(this.dir, col));
    this.image.setVisible(!this.hidden).setAlpha(this.action === 'hide' && !this.path.length ? 0.75 : 1)
      .setPosition(Math.round(this.x), Math.round(this.y) + 2).setDepth(20 + this.y * 0.001);
    this.shadow.setPosition(this.x, this.y + 1);
    if (this.bubble) this.bubble.setPosition(this.x, this.bounds().y - 2);
  }

  private barkName(): SfxName { return this.breed().size === 'toy' || this.breed().size === 'small' ? 'dog_yip' : 'dog_bark'; }

  /** 소리 — 멀수록 작게 · 주인 왼쪽이면 왼쪽에서 · 큰 개는 낮게 */
  private voice(name: SfxName, gainMul = 1): void {
    if (this.hidden) return;
    const p = this.host.player();
    const d = Math.hypot(p.x - this.x, p.y - this.y);
    const gain = Math.max(0.3, Math.min(1, 1.15 - d / 420)) * gainMul;
    const pan = Math.max(-0.6, Math.min(0.6, (this.x - p.x) / 320));
    const size = this.breed().size;
    const pitch = name.startsWith('dog_') ? (size === 'large' ? 0.8 : size === 'medium' ? 0.95 : size === 'toy' ? 1.25 : 1.1) : 1;
    playSfx(name, { gain, pan, pitch });
  }

  private faceTo(p: { x: number; y: number }): void { this.dir = dirOf(p.x - this.x, p.y - this.y); }

  private say(text: string): void {
    this.bubbleAt = this.scene.time.now;
    this.bubble?.destroy();
    const b = this.scene.add.text(this.x, this.bounds().y - 2, text, worldLabelStyle(11)).setOrigin(0.5, 1).setDepth(31);
    this.bubble = b;
    this.scene.time.delayedCall(1800, () => { if (this.bubble === b) { b.destroy(); this.bubble = undefined; } });
  }

  private hearts(n: number): void {
    const top = this.bounds().y;
    for (let i = 0; i < n; i++) {
      const g = this.scene.add.graphics().setDepth(31);
      g.fillStyle(0xff7a9a, 1);
      for (const [x, y] of [[0, 0], [1, 0], [3, 0], [4, 0], [0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [1, 2], [2, 2], [3, 2], [2, 3]]) g.fillRect(x!, y!, 1, 1);
      g.setPosition(Math.round(this.x - 2 + (i - (n - 1) / 2) * 8), Math.round(top));
      this.scene.tweens.add({ targets: g, y: g.y - 18, alpha: 0, delay: i * 180, duration: 1100, onComplete: () => g.destroy() });
    }
  }

  // ── 길찾기(8방향 · 대각은 양옆 칸이 비었을 때만) ─────────

  private free(c: number, r: number): boolean {
    return c >= 0 && c < ROOM_W && r >= FLOOR_TOP && r < ROOM_H && !this.host.blocked(c, r);
  }
  private cellOf(x: number, y: number): Cell { return { c: Math.floor((x - this.host.ox) / IT), r: Math.floor((y - 1 - this.host.oy) / IT) }; }
  private myCell(): Cell { return this.cellOf(this.x, this.y); }

  private flood(): Map<string, string | null> {
    const start = this.myCell();
    const prev = new Map<string, string | null>();
    const key = (c: number, r: number): string => `${c},${r}`;
    prev.set(key(start.c, start.r), null);
    const q: [number, number][] = [[start.c, start.r]];
    while (q.length) {
      const [c, r] = q.shift()!;
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
        const nc = c + dc, nr = r + dr, k = key(nc, nr);
        if (prev.has(k) || !this.free(nc, nr)) continue;
        if (dc && dr && (!this.free(c + dc, r) || !this.free(c, r + dr))) continue;
        prev.set(k, key(c, r));
        q.push([nc, nr]);
      }
    }
    return prev;
  }

  private randomCell(): Cell | null {
    const reach = [...this.flood().keys()].map((k) => { const [c, r] = k.split(',').map(Number) as [number, number]; return { c, r }; }).filter((x) => this.free(x.c, x.r));
    return reach.length ? reach[Math.floor(Math.random() * reach.length)]! : null;
  }

  private nearestFreeCell(px: number, py: number): Cell | null {
    let best: Cell | null = null, bd = Infinity;
    for (const k of this.flood().keys()) {
      const [c, r] = k.split(',').map(Number) as [number, number];
      const d = Math.hypot(this.host.ox + (c + 0.5) * IT - px, this.host.oy + (r + 0.6) * IT - py);
      if (d < 20) continue;   // 주인 발밑 칸은 피한다
      const cx = this.host.ox + (c + 0.5) * IT, cy = this.host.oy + (r + 0.6) * IT;
      if ((this.host.others?.() ?? []).some((o) => Math.hypot(o.x - cx, o.y - cy) < IT * 0.9)) continue;   // 다른 아이가 선 칸
      if (d < bd) { bd = d; best = { c, r }; }
    }
    return best;
  }

  /** 그 칸까지 — 길이 없으면 false. 이미 그 칸이면 바로 닿음 */
  private walkTo(t: Cell, run: boolean, exact?: { x: number; y: number }): boolean {
    const prev = this.flood();
    let k: string | null | undefined = `${t.c},${t.r}`;
    if (!prev.has(k)) return false;
    const cells: { x: number; y: number }[] = [];
    while (k) {
      const [cc, rr] = k.split(',').map(Number) as [number, number];
      cells.unshift({ x: this.host.ox + (cc + 0.5) * IT + (Math.random() - 0.5) * 6, y: this.host.oy + (rr + 0.6) * IT + (Math.random() - 0.5) * 4 });
      k = prev.get(k);
    }
    cells.shift();
    if (exact) cells.push(exact);
    this.running = run;
    if (!cells.length) { this.arrive(); return true; }
    this.path = cells;
    return true;
  }
}

/** 움직이는 쪽 → 방향 행(0 아래 · 2 오른쪽 · 4 위 · 6 왼쪽) */
function dirOf(dx: number, dy: number): number {
  const a = (Math.atan2(dx, dy) * 180) / Math.PI;
  return ((Math.round(a / 45) % DIR_ROWS) + DIR_ROWS) % DIR_ROWS;
}
