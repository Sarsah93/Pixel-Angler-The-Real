/**
 * @file InteriorSystem.ts
 * @description 건물 실내 (215차 — 실내 공간 1단계: 가게 · 보건소 · 위판장).
 *
 * 필드 씬(`RegionFieldScene`) **위에 겹쳐 그리는 방**이다. 별도 씬으로 띄우지 않은 까닭:
 * 거래(`openShop` · 구매/판매 확인 · 시세) · 위판(출품 · 경매 · 맡겨 두기) · 진료 흐름이 전부 필드 씬
 * 메서드와 팝업 스택에 묶여 있다. 씬을 나누면 그 흐름을 통째로 옮기거나, 멈춘 필드 씬의 팝업을
 * 다른 씬 밑에 깔게 된다(씬 렌더 순서상 가려진다). 그래서 방은 필드 화면 고정층(depth 70~99)에 그리고,
 * [F]가 닿으면 필드 씬의 원래 흐름을 그대로 부른다.
 *
 *  - depth 70~99: 날씨(40대) · 세상 머리 위 안내(60대) 위, 지역 이름판(100) · HUD(200) · 팝업(800~) 아래.
 *  - 이동 · 충돌 · [F] 판정은 집 실내와 같은 규칙(발밑 AABB · 닿는 거리 26px · 현관 매트를 밟고 아래로 나가기).
 *  - 앉기(음식점 의자 · 보건소 대기 의자)는 집과 같은 자세(다리를 잘라 가구가 가린 것으로 읽힌다).
 *  - 사람(점원 · 간호사 · 경매사)은 `characterOf(시드)` — 같은 가게면 같은 얼굴. 다가가면 나를 본다.
 *  - 216차(2단계) — 인물의 집. 집 주인(`InteriorPerson.npcId`)은 필드와 같은 얼굴(`characterOf(npcId)`)로 서 있고,
 *    다가가 [F]면 「말 걸기」 → 필드의 대화창. 머리 위 의뢰 표시(물음표 · 느낌표)도 필드와 같다.
 */

import Phaser from 'phaser';
import {
  CHAR_CELL, CHAR_FOOT_Y, CHAR_SCALE, CHAR_SIT, TUNING, type CharDir,
} from '@tra/core';
import { GAME_WIDTH, GAME_HEIGHT } from '../../PhaserConfig.js';
import { worldLabelStyle } from '../../ui/WorldLabel.js';
import type { HeartAnchor } from './AffinityHeart.js';
import { CharacterSprite, ensureCharSheet, charFrameName, placeSeated, retextureOnVox } from '../../ui/CharacterSprite.js';
import { characterLook } from '../../data/EquipOutfit.js';
import { dressedOf } from './WeatherDress.js';   // 359 — 실내 차림
import { restoreHandCursor } from '../../ui/DraggablePanel.js';
import { bakeFixture, bakeInteriorBg, fixtureRise, FRAME } from '../../ui/InteriorArt.js';
import { PRERENDER_FIXTURES } from '../../data/PrerenderFixtureArt.js';
import {
  FLOOR_TOP, fixtureArtKey, type FixtureArt, type FixtureDef, type InteriorAction, type InteriorLayout, type InteriorPerson,
} from '../../data/InteriorLayouts.js';
import { fieldReserved, assertClear } from '../../ui/ScreenReserve.js';
import { addPixelIcon } from '../../ui/PixelIcon.js';
import { GameState } from '../../store/GameState.js';   // 324차 — 짐 무게(과적) 걸음 배율

/** 363 — 좌석 윗면 높이(3D 단위 = px) — `tools/prerender/fixtures.py` 모형과 같은 값 */
const SEAT_Z: Partial<Record<FixtureArt, number>> = { chair: 15.6, bench: 15.4, sofa: 15, cushion: 3, stool: 15, plastic_stool: 13.6 };   // 370 스툴 · 빨간 의자

/** 겹층 depth — 배경 · 집기/사람(+y) · 안내 */
const D_BACK = 70;
const D_BG = 71;
const D_OBJ = 72;
const D_HINT = 96;
const D_MENU = 98;
const FONT = '"Noto Sans KR", sans-serif';
/** [F]가 닿는 거리 — 발밑에서 집기 footprint 가장자리까지(px) */
const REACH_PX = 26;
/** 앉은 자세 — 머리끝부터 엉덩이까지만 보인다 */
/** 216차 — 사람에게 말이 닿는 거리(발 ↔ 발, px) */
const TALK_PX = 46;
/** 방 가로 위치 — 집과 같은 자리(198차 — 필드 HUD 상태 창을 피한 12px) */
const ROOM_SHIFT_X = 12;

/** 필드 씬이 맡는 일 */
export interface InteriorHost {
  /** 거래 · 위판 · 진료 · 경매 시간 */
  onAction(action: Exclude<InteriorAction, 'sit'>): void;
  /** 의자에서 「식사하기」 — 가방(음식) */
  onMeal(): void;
  /** 매트를 밟고 나간다 — 필드가 페이드 후 `destroy` (277차 — ESC는 나가기가 아니라 일시정지 메뉴) */
  onLeave(): void;
  /** 216차 — 집 주인에게 [F] 「말 걸기」 */
  onTalk?(npcId: string): void;
  /** 300차 — 집기 [F] 안내 글을 상황에 맞게(빌린 밭이 있으면 「빌린 밭」) — 없으면 기본 글 */
  actionHint?(action: InteriorAction): string | undefined;
  /** 370차 — 석쇠 탁자 의자에서 「구워 먹기」(식당 탁자 화덕 · 불요리 창) */
  onGrill?(): void;
  /** 370차 — 석쇠 위에 무엇이 올라 있나(연기) */
  grillBusy?(): boolean;
}

export interface InteriorEnter {
  layout: InteriorLayout;
  /** 사람 얼굴 시드(같은 가게면 같은 얼굴) */
  seed: string;
  /** 216차 — 첫 사람의 인사말을 바꾼다(집 주인의 「들어와」) */
  greetKo?: string;
}

interface MenuItem { label: string; color?: string; run: () => void }

export class InteriorSystem {
  readonly layout: InteriorLayout;
  /** 방 왼쪽 위(화면 좌표) */
  readonly ox: number;
  readonly oy: number;
  private readonly scene: Phaser.Scene;
  private readonly host: InteriorHost;
  private readonly objs: Phaser.GameObjects.GameObject[] = [];
  private char!: CharacterSprite;
  private shadow!: Phaser.GameObjects.Ellipse;
  private hint!: Phaser.GameObjects.Text;
  private people: { img: Phaser.GameObjects.Image; p: InteriorPerson; sheet: string; dir: CharDir; mark?: Phaser.GameObjects.Image }[] = [];
  /** 216차 — 지금 말이 닿는 집 주인 */
  private nearPerson: InteriorPerson | null = null;
  private greetOverride?: string;
  private px = 0;
  private py = 0;
  private facing: CharDir = 'up';
  private near: FixtureDef | null = null;
  private seat: { f: FixtureDef; standX: number; standY: number } | null = null;
  private menu?: { c: Phaser.GameObjects.Container; items: MenuItem[]; rows: Phaser.GameObjects.Graphics[]; sel: number };
  private flashMsg?: Phaser.GameObjects.Text;
  private enteredAt: number;
  private leaving = false;
  private keyFn: (ev: KeyboardEvent) => void;
  /** 370차 — 석쇠 연기 */
  private smokeAcc = 0;
  private readonly puffs = new Set<Phaser.GameObjects.Arc>();
  /** 370차 — 손님(빈 의자에 앉은 마을 사람) · 도착 확률은 필드가 준다(시각 · 요일 · 비 · 축제) */
  private guests: { f: FixtureDef; img: Phaser.GameObjects.Image; leaveAt: number; seat: { x: number; y: number; dir: CharDir; back: boolean }; tex: string }[] = [];
  private guestCfg?: { seed: string; perMin: () => number; stayMin: () => number };
  private guestSerial = 0;
  private guestAcc = 0;

  constructor(scene: Phaser.Scene, host: InteriorHost, enter: InteriorEnter) {
    this.scene = scene;
    this.host = host;
    this.layout = enter.layout;
    const L = this.layout;
    const W = L.cols * L.it, H = L.rows * L.it;
    this.ox = Math.round((GAME_WIDTH - W) / 2 + ROOM_SHIFT_X);
    this.oy = Math.round((GAME_HEIGHT - H) / 2 + 10);
    this.enteredAt = scene.time.now;
    this.greetOverride = enter.greetKo;

    // 바깥(필드)을 덮는 어둠 + 방 배경
    this.keep(scene.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x07090d, 1).setOrigin(0, 0));
    const bg = scene.add.image(this.ox - FRAME, this.oy - FRAME, bakeInteriorBg(scene, L)).setOrigin(0, 0);
    this.keep(bg, D_BG);
    for (const f of L.fixtures) {
      // 363 — 3D로 구운 1px 붙박이(기준점 = 칸 바닥 한가운데). 없으면 옛 2px 그림
      const key = fixtureArtKey(L, f), art = PRERENDER_FIXTURES[key];
      const img = art && scene.textures.exists('pfx_' + key)
        ? scene.add.image(this.ox + (f.tx + f.fw / 2) * L.it, this.oy + (f.ty + f.fh / 2) * L.it, 'pfx_' + key).setOrigin(art.ax / art.w, art.ay / art.h)
        : scene.add.image(this.ox + f.tx * L.it, this.oy + f.ty * L.it - fixtureRise(f.art), bakeFixture(scene, L, f)).setOrigin(0, 0);
      this.keep(img, this.fixtureDepth(f));
    }
    // 사람
    L.people.forEach((p, i) => {
      // 216차 — 이야기 인물은 필드와 같은 얼굴
      const cfg = p.npcId ? dressedOf(p.npcId, undefined, true) : dressedOf(`${enter.seed}:${i}`, { role: p.role }, true);   // 359 — 실내는 평소 차림(추우면 니트)
      const sheet = ensureCharSheet(scene, cfg, CHAR_SCALE);
      const pad = (CHAR_CELL - 1 - CHAR_FOOT_Y) * CHAR_SCALE;
      const x = this.ox + p.tx * L.it, y = this.oy + p.ty * L.it;
      const img = scene.add.image(x, y + pad, sheet, charFrameName(p.dir, 0)).setOrigin(0.5, 1);
      retextureOnVox(img, cfg);   // 358 — 미리 구운 복셀 그림이 실리면 갈아입는다
      this.keep(img, D_OBJ + y * 0.001 + 0.0003);
      this.people.push({ img, p, sheet, dir: p.dir });
    });
    // 나 — 현관 매트 위에서 방을 바라본다
    this.px = this.ox + (L.mat.tx + L.mat.fw / 2) * L.it;
    this.py = this.oy + (L.rows - 0.75) * L.it;
    GameState.setUmbrellaOpen(false);   // 359(2) 실내에서는 우산을 접는다
    this.char = new CharacterSprite(scene, this.px, this.py, characterLook(), CHAR_SCALE);
    this.char.image.setScrollFactor(0);
    this.objs.push(this.char.image);
    this.char.setDir('up');
    const bodyH = this.char.bodyHeight;
    this.shadow = scene.add.ellipse(this.px, this.py, bodyH * 0.42, bodyH * 0.12, 0x000000, 0.28);
    this.keep(this.shadow, D_OBJ - 0.5);
    this.hint = scene.add.text(0, 0, '', worldLabelStyle(12)).setOrigin(0.5, 1).setVisible(false);
    this.keep(this.hint, D_HINT);
    this.placeSelf();
    this.greet();
    if (import.meta.env.DEV) assertClear(`interior.${L.key}`, this.frameRect(), fieldReserved(scene));

    // 앉은 자리 고를 거리(↑↓ · Enter/Space) — [F]는 필드 핸들러가 `interact()`로 넘긴다
    this.keyFn = (ev: KeyboardEvent): void => {
      const m = this.menu;
      if (!m) return;
      if (ev.code === 'ArrowUp') { m.sel = (m.sel + m.items.length - 1) % m.items.length; this.paintMenu(); }
      else if (ev.code === 'ArrowDown') { m.sel = (m.sel + 1) % m.items.length; this.paintMenu(); }
      else if (ev.code === 'Enter' || ev.code === 'Space') m.items[m.sel]?.run();
    };
    scene.input.keyboard?.on('keydown', this.keyFn);
  }

  private keep<T extends Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.ScrollFactor & Phaser.GameObjects.Components.Depth>(o: T, depth = D_BACK): T {
    o.setScrollFactor(0).setDepth(depth);
    this.objs.push(o);
    return o;
  }

  private fixtureDepth(f: FixtureDef): number {
    if (f.art === 'rug') return D_BG + 0.5;   // 깔개는 바닥 — 사람 · 가구 밑
    return D_OBJ + (this.oy + (f.ty + f.fh) * this.layout.it - 10) * 0.001;
  }

  // ── 바깥에서 묻는 것 ───────────────────────────────

  /** 방 액자(화면) — 겹침 감사 · 가이드 */
  frameRect(): Phaser.Geom.Rectangle {
    const L = this.layout;
    return new Phaser.Geom.Rectangle(this.ox - FRAME, this.oy - FRAME, L.cols * L.it + FRAME * 2, L.rows * L.it + FRAME * 2);
  }

  /** 행동이 걸린 집기의 화면 사각형(가이드 · 하네스) */
  actionRect(action: InteriorAction): Phaser.Geom.Rectangle | null {
    const L = this.layout;
    const f = L.fixtures.find((x) => x.action === action);
    if (!f) return null;
    const art = PRERENDER_FIXTURES[fixtureArtKey(L, f)];
    if (art) {
      // 363 — 구운 그림의 화면 상자(그림자 쪽 꼬리는 빼고 발자리 폭까지)
      const cx = this.ox + (f.tx + f.fw / 2) * L.it, cy = this.oy + (f.ty + f.fh / 2) * L.it;
      const x = Math.min(this.ox + f.tx * L.it, cx - art.ax), top = Math.min(this.oy + f.ty * L.it, cy - art.ay);
      return new Phaser.Geom.Rectangle(x, top, Math.max(f.fw * L.it, cx - art.ax + art.w - x), this.oy + (f.ty + f.fh) * L.it - top);
    }
    const rise = fixtureRise(f.art);
    return new Phaser.Geom.Rectangle(this.ox + f.tx * L.it, this.oy + f.ty * L.it - rise, f.fw * L.it, f.fh * L.it + rise);
  }

  /**
   * 366차 — 붙박이 위에 그림 하나 얹기(병원 보호 칸에 있는 아이 등). 발 = 붙박이 한가운데 · 깊이 = 그 붙박이 바로 앞.
   * 실내를 나가면 다른 겹층 물건과 함께 지워진다.
   */
  placeOnFixture(id: string, key: string, frame: string | undefined, originY: number, dy = 0): Phaser.GameObjects.Image | null {
    const L = this.layout;
    const f = L.fixtures.find((x) => x.id === id);
    if (!f) return null;
    const img = this.scene.add.image(this.ox + (f.tx + f.fw / 2) * L.it, this.oy + (f.ty + f.fh / 2) * L.it + dy, key, frame).setOrigin(0.5, originY);
    return this.keep(img, this.fixtureDepth(f) + 0.0005);
  }

  /**
   * 366차 — 빈 바닥 칸에 그림 하나(맡긴 아이 등). 매트 위 두 줄에서 붙박이 · 사람과 겹치지 않는 칸을 찾는다.
   * `nth` = 몇 번째 빈 칸(여럿을 나란히 둘 때).
   */
  placeOnFloor(nth: number, key: string, frame: string | undefined, originY: number): Phaser.GameObjects.Image | null {
    const L = this.layout;
    const busy = (x: number, y: number): boolean => L.fixtures.some((f) => x >= f.tx && x < f.tx + f.fw && y >= f.ty && y < f.ty + f.fh)
      || L.people.some((p) => Math.floor(p.tx) === x && Math.floor(p.ty) === y);
    const free: { x: number; y: number }[] = [];
    for (const y of [L.rows - 3, L.rows - 4, L.rows - 5]) {
      for (let x = 1; x < L.cols - 1; x++) if (!busy(x, y) && !(x >= L.mat.tx - 1 && x <= L.mat.tx + L.mat.fw && y >= L.rows - 3)) free.push({ x, y });
    }
    const c = free[Math.min(free.length - 1, nth * 3 + 2)];
    if (!c) return null;
    const py = this.oy + (c.y + 0.8) * L.it;
    const img = this.scene.add.image(this.ox + (c.x + 0.5) * L.it, py, key, frame).setOrigin(0.5, originY);
    return this.keep(img, D_OBJ + (py - 10) * 0.001);
  }

  /** 현관 매트(화면) */
  matRect(): Phaser.Geom.Rectangle {
    const L = this.layout;
    return new Phaser.Geom.Rectangle(this.ox + L.mat.tx * L.it, this.oy + (L.rows - 1) * L.it, L.mat.fw * L.it, L.it);
  }

  /** 지금 [F]가 닿는 행동 */
  get nearAction(): InteriorAction | null { return this.near?.action ?? null; }
  /** 216차 — 지금 말이 닿는 집 주인 */
  get nearNpc(): string | null { return this.nearPerson?.npcId ?? null; }

  /** 216차 — 집 주인의 화면 사각형(가이드 · 하네스) */
  personRect(npcId: string): Phaser.Geom.Rectangle | null {
    const h = this.people.find((x) => x.p.npcId === npcId);
    if (!h) return null;
    const b = h.img.getBounds();
    return new Phaser.Geom.Rectangle(b.x - 4, b.y - 4, b.width + 8, b.height + 8);
  }

  /**
   * 216차 — 집 주인 머리 위 의뢰 표시(필드 `npcMarkerIcon`과 같은 키 · null = 지움).
   * 258차 — 몸 오른쪽(어깨 높이)에 두면 인물 그림에 겹쳤다(사용자 지적) → 머리 위로. 방 안에는 이름표가 없어 그 자리다.
   */
  setMark(npcId: string, key: string | null): void {
    const h = this.people.find((x) => x.p.npcId === npcId);
    if (!h) return;
    h.mark?.destroy();
    h.mark = undefined;
    if (!key) return;
    const img = addPixelIcon(this.scene, key, h.img.x, h.img.y - h.img.displayHeight - 6, 16);
    if (!img) return;
    img.setScrollFactor(0).setDepth(D_OBJ + h.img.y * 0.001 + 0.0009);
    this.objs.push(img);
    h.mark = img;
  }

  /**
   * 399(3) — 우호도 하트가 설 자리(방 안에는 이름표가 없다 → 머리 위 오른쪽, 의뢰 표시 옆).
   * 이 방에 그 사람이 없으면 null — 필드 이름표가 대신 받는다.
   */
  heartAnchor(npcId: string): (() => HeartAnchor | null) | null {
    const h = this.people.find((x) => x.p.npcId === npcId);
    if (!h) return null;
    return () => {
      if (!h.img.active) return null;
      const top = h.img.y - h.img.displayHeight;
      return { x: h.img.x + 10, y: top - 6, depth: D_OBJ + h.img.y * 0.001 + 0.001, visible: h.img.visible, fixed: true };
    };
  }

  /** 하네스 — 집 주인 앞으로 순간 이동 */
  devStandAtPerson(npcId: string): boolean {
    const h = this.people.find((x) => x.p.npcId === npcId);
    if (!h) return false;
    const L = this.layout;
    const fx = this.ox + h.p.tx * L.it, fy = this.oy + h.p.ty * L.it;
    for (const [x, y] of [[fx, fy + 34], [fx - 34, fy + 4], [fx + 34, fy + 4], [fx, fy - 30]] as [number, number][]) {
      if (!this.collides(x, y)) { this.px = x; this.py = y; this.placeSelf(); this.updateNear(); return this.nearPerson?.npcId === npcId; }
    }
    return false;
  }
  get menuOpen(): boolean { return !!this.menu; }
  get seated(): boolean { return !!this.seat; }
  get player(): { x: number; y: number } { return { x: this.px, y: this.py }; }

  /** 하네스 — 행동 집기 앞으로 순간 이동 */
  devStandAt(action: InteriorAction): boolean {
    const L = this.layout;
    const f = L.fixtures.find((x) => x.action === action);
    if (!f) return false;
    const cand: [number, number][] = [
      [this.ox + (f.tx + f.fw / 2) * L.it, this.oy + (f.ty + f.fh) * L.it + 18],
      [this.ox + f.tx * L.it - 16, this.oy + (f.ty + f.fh / 2) * L.it + 10],
      [this.ox + (f.tx + f.fw) * L.it + 16, this.oy + (f.ty + f.fh / 2) * L.it + 10],
    ];
    for (const [x, y] of cand) {
      if (!this.collides(x, y)) { this.px = x; this.py = y; this.placeSelf(); this.updateNear(); return this.near?.action === action; }
    }
    return false;
  }

  // ── 매 프레임 ──────────────────────────────────────

  update(delta: number, cursors: Phaser.Types.Input.Keyboard.CursorKeys, blocked: boolean): void {
    this.facePeople();
    this.tickSmoke(delta);
    this.tickGuests(delta);
    if (this.leaving) return;
    if (this.seat) { this.applySeatPose(); this.hint.setVisible(false); return; }
    if (blocked || this.menu) {
      this.char.update(delta, false);
      this.hint.setVisible(false);
      return;
    }
    // 324차 — 가게 안에서도 짐 무게가 걸음을 늦춘다(70kg을 넘으면 제자리)
    const enc = GameState.encumbrance;
    const running = !!cursors.shift?.isDown && enc.canRun;
    const spd = 0.13 * delta * (running ? 1 + (TUNING.vitals.runSpeedMult - 1) * enc.runBonus : 1) * enc.moveMult;
    let dx = 0, dy = 0;
    if (cursors.left.isDown) { dx = -spd; this.facing = 'left'; }
    else if (cursors.right.isDown) { dx = spd; this.facing = 'right'; }
    if (cursors.up.isDown) { dy = -spd; this.facing = 'up'; }
    else if (cursors.down.isDown) { dy = spd; this.facing = 'down'; }
    if (dx !== 0 && dy !== 0) { dx *= 0.707; dy *= 0.707; }
    if (!this.collides(this.px + dx, this.py)) this.px += dx;
    if (!this.collides(this.px, this.py + dy)) this.py += dy;
    this.placeSelf();
    this.char.setDir(this.facing);
    this.char.update(delta, dx !== 0 || dy !== 0, running ? TUNING.vitals.runSpeedMult : 1);
    // 현관 매트를 밟고 아래로 걸어 나가면 밖이다(들어오자마자 다시 나가지 않게 0.5초 유예)
    if (cursors.down.isDown && this.onMatEdge() && this.scene.time.now - this.enteredAt > 500) {
      this.leave();
      return;
    }
    this.updateNear();
  }

  private placeSelf(): void {
    this.char.image.setPosition(this.px, this.py + this.char.footPad).setDepth(D_OBJ + this.py * 0.001);
    this.shadow.setPosition(this.px, this.py);
  }

  /** 사람은 내가 가까이 오면 나를 본다(멀어지면 제 방향으로) */
  private facePeople(): void {
    for (const h of this.people) {
      const dx = this.px - h.img.x, dy = this.py - (h.img.y - (CHAR_CELL - 1 - CHAR_FOOT_Y) * CHAR_SCALE);
      const close = Math.hypot(dx, dy) < this.layout.it * 3.2;
      const dir: CharDir = !close ? h.p.dir : Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'up' : 'down');
      if (dir !== h.dir) { h.dir = dir; h.img.setFrame(charFrameName(dir, 0)); }
    }
  }

  private onMatEdge(): boolean {
    const L = this.layout;
    const c = (this.px - this.ox) / L.it;
    return c >= L.mat.tx && c <= L.mat.tx + L.mat.fw && this.py >= this.oy + L.rows * L.it - 10;
  }

  private collides(px: number, py: number): boolean {
    const L = this.layout;
    if (px < this.ox + 12 || px > this.ox + L.cols * L.it - 12) return true;
    if (py < this.oy + L.it * FLOOR_TOP + 6 || py > this.oy + L.rows * L.it - 6) return true;
    for (const f of L.fixtures) {
      if (f.solid === false) continue;
      const x = this.ox + f.tx * L.it, y = this.oy + f.ty * L.it, w = f.fw * L.it, h = f.fh * L.it;
      if (px > x - 8 && px < x + w + 8 && py > y + 6 && py < y + h + 12) return true;
    }
    // 216차 — 방 한가운데 선 사람(집 주인)은 지나갈 수 없다(발 기준 작은 상자)
    for (const h of this.people) {
      if (!h.p.npcId) continue;
      const fx = this.ox + h.p.tx * L.it, fy = this.oy + h.p.ty * L.it;
      if (Math.abs(px - fx) < 20 && py > fy - 14 && py < fy + 10) return true;
    }
    return false;
  }

  /** 발밑에서 가장 가까운 행동 집기 (닿는 거리 안에서만) */
  private updateNear(): void {
    const L = this.layout;
    let best: FixtureDef | null = null;
    let bestD = REACH_PX;
    for (const f of L.fixtures) {
      if (!f.action) continue;
      if (f.action === 'sit' && this.guestAt(f)) continue;   // 370차 — 손님이 앉은 자리
      const x0 = this.ox + f.tx * L.it, y0 = this.oy + f.ty * L.it;
      const dx = Math.max(x0 - this.px, 0, this.px - (x0 + f.fw * L.it));
      const dy = Math.max(y0 - this.py, 0, this.py - (y0 + f.fh * L.it));
      const d = Math.hypot(dx, dy);
      if (d < bestD) { bestD = d; best = f; }
    }
    // 216차 — 집 주인이 집기보다 가까우면 말 걸기가 먼저
    let person: InteriorPerson | null = null;
    for (const h of this.people) {
      if (!h.p.npcId) continue;
      const d = Math.hypot(this.px - this.ox - h.p.tx * L.it, this.py - this.oy - h.p.ty * L.it);
      if (d < TALK_PX && d < bestD + REACH_PX) { person = h.p; break; }
    }
    this.nearPerson = person;
    this.near = person ? null : best;
    const text = person ? '[F] 말 걸기' : best ? this.hintOf(best.action!) : null;
    if (text) {
      this.hint.setText(text).setPosition(this.px, this.py - this.char.bodyHeight - 10).setVisible(true);
    } else {
      this.hint.setVisible(false);
    }
  }

  private hintOf(a: InteriorAction): string {
    const own = this.host.actionHint?.(a);
    if (own) return own;
    switch (a) {
      case 'trade': return this.layout.template === 'food' ? '[F] 주문하기' : '[F] 물건 보기';
      case 'consign': return '[F] 위판 창구';
      case 'clinic': return '[F] 진료 접수';
      case 'sit': return '[F] 앉기';
      case 'schedule': return '[F] 경매 시간 보기';
      case 'mill': return '[F] 깨 맡기기 · 찾기';
      case 'process': return '[F] 맡기기 · 찾기';   // 295차 — 가공장
      case 'rentPlot': return '[F] 밭 빌리기';   // 300차 — 종묘사
      case 'vet': return '[F] 진료 접수';   // 366차 — 동물병원
      case 'shelter': return '[F] 보호 중인 아이';
    }
  }

  // ── [F] · ESC ───────────────────────────────────────

  /** [F] — 고를 거리가 떠 있으면 고른 것, 아니면 닿은 집기 */
  interact(): void {
    if (this.leaving) return;
    if (this.menu) { this.menu.items[this.menu.sel]?.run(); return; }
    if (this.nearPerson?.npcId) { this.host.onTalk?.(this.nearPerson.npcId); return; }
    const f = this.near;
    if (!f?.action) return;
    if (f.action === 'sit') { this.sitOn(f); return; }
    this.host.onAction(f.action);
  }

  /**
   * ESC — 고를 거리가 떠 있으면 접고, 앉아 있으면 일어선다(true). 아니면 false.
   * 277차 — false일 때 필드는 **일시정지 메뉴**를 연다(구: 밖으로 나가기). 나가기는 매트를 밟는다(사용자 지시 —
   * 「편의점이나 마트에서 esc 버튼 누르면 나가지도록 되어있는데, 그러면 안됨 … pause menu가 나오도록」 · 267 집과 같은 규칙).
   */
  escape(): boolean {
    if (this.menu) { this.closeMenu(); return true; }
    if (this.seat) { this.standUp(); return true; }
    return false;
  }

  leave(): void {
    if (this.leaving) return;
    if (this.seat) this.standUp();
    this.leaving = true;
    this.hint.setVisible(false);
    this.host.onLeave();
  }

  // ── 손님(370차) ─────────────────────────────────────

  /** 앉을 수 있는 빈 자리(손님 · 내가 앉은 자리를 뺀다) */
  private freeSeats(): FixtureDef[] {
    const taken = new Set(this.guests.map((g) => g.f.id));
    if (this.seat) taken.add(this.seat.f.id);
    return this.layout.fixtures.filter((f) => f.action === 'sit' && !taken.has(f.id));
  }

  /** 이 자리에 손님이 앉아 있나 */
  private guestAt(f: FixtureDef): boolean { return this.guests.some((g) => g.f.id === f.id); }

  /**
   * 손님을 들인다 — 처음 `initial`명은 이미 앉아 있고(남은 시간은 머무는 시간의 아무 때), 그 뒤로는 분당 `perMin()`명꼴로 온다.
   * 머무는 시간 = `stayMin()`(분 · 게임 시계는 실시간)
   */
  enableGuests(initial: number, seed: string, perMin: () => number, stayMin: () => number): void {
    this.guestCfg = { seed, perMin, stayMin };
    const now = this.scene.time.now;
    const free = Phaser.Utils.Array.Shuffle(this.freeSeats());
    for (let i = 0; i < initial && i < free.length; i++) this.seatGuest(free[i]!, now + stayMin() * 60_000 * Math.random(), false);
  }

  private seatGuest(f: FixtureDef, leaveAt: number, fade: boolean): void {
    const L = this.layout, scene = this.scene;
    const cfg = dressedOf(`${this.guestCfg?.seed ?? 'dine'}:guest${this.guestSerial++}`, undefined, true);
    const dir: CharDir = f.seatDir ?? 'down';
    const sheet = ensureCharSheet(scene, cfg, CHAR_SCALE);
    const img = scene.add.image(0, 0, sheet, charFrameName(dir, CHAR_SIT)).setOrigin(0.5, 1).setScrollFactor(0);
    retextureOnVox(img, cfg);
    // 내가 앉을 때와 같은 자리 · 같은 자르기(applySeatPose)
    const sx = this.ox + (f.tx + 0.5) * L.it;
    const sy = this.oy + (f.ty + f.fh / 2) * L.it - Math.round((SEAT_Z[f.art] ?? 14) * 0.94) + 6;
    const back = dir === 'up' && (f.art === 'chair' || f.art === 'sofa' || f.art === 'plastic_stool');
    // 393 — 엉덩이 = 좌석 윗면(sy − 6) · 복셀 그림이 늦게 실려 텍스처가 바뀌면 다시 붙인다(`tickGuests`)
    const seat = { x: sx, y: sy - 6, dir, back };
    placeSeated(img, seat.x, seat.y, dir, back);
    img.setDepth(this.fixtureDepth(f) + (back ? -0.0005 : 0.0005));
    this.objs.push(img);
    if (fade) { img.setAlpha(0); scene.tweens.add({ targets: img, alpha: 1, duration: 500 }); }
    this.guests.push({ f, img, leaveAt, seat, tex: img.texture.key });
  }

  private tickGuests(delta: number): void {
    const c = this.guestCfg;
    if (!c) return;
    const now = this.scene.time.now;
    for (const g of [...this.guests]) {
      if (g.img.active && g.img.texture.key !== g.tex) { g.tex = g.img.texture.key; placeSeated(g.img, g.seat.x, g.seat.y, g.seat.dir, g.seat.back); }
      if (now < g.leaveAt) continue;
      this.guests.splice(this.guests.indexOf(g), 1);
      this.scene.tweens.add({ targets: g.img, alpha: 0, duration: 500, onComplete: () => g.img.destroy() });
    }
    this.guestAcc += delta;
    if (this.guestAcc < 1000) return;
    this.guestAcc -= 1000;
    if (Math.random() >= c.perMin() / 60) return;
    const free = this.freeSeats();
    if (free.length <= 2) return;   // 내가 앉을 자리는 늘 남긴다
    this.seatGuest(free[Math.floor(Math.random() * free.length)]!, now + c.stayMin() * 60_000, true);
  }

  /** dev — 손님 수 */
  get guestCount(): number { return this.guests.length; }

  // ── 석쇠 연기(370차) ────────────────────────────────

  /** 앉은 의자에 가장 가까운 석쇠 탁자 */
  private grillTable(): FixtureDef | null {
    const s = this.seat;
    if (!s?.f.grill) return null;
    let best: FixtureDef | null = null, bd = Infinity;
    for (const f of this.layout.fixtures) {
      if (f.art !== 'grill_table' && f.art !== 'drum_table') continue;
      const d = Math.hypot(f.tx + f.fw / 2 - (s.f.tx + 0.5), f.ty + f.fh / 2 - (s.f.ty + 0.5));
      if (d < bd) { bd = d; best = f; }
    }
    return best;
  }

  /** 석쇠에 올린 것이 있으면 탁자 한가운데에서 연기가 오른다(덕트 쪽으로 빨려 들 듯 가늘게) */
  private tickSmoke(delta: number): void {
    const t = this.host.grillBusy?.() ? this.grillTable() : null;
    if (!t) { this.smokeAcc = 0; return; }
    this.smokeAcc += delta;
    if (this.smokeAcc < 260) return;
    this.smokeAcc = 0;
    const L = this.layout;
    const x = this.ox + (t.tx + t.fw / 2) * L.it + Phaser.Math.Between(-6, 6);
    const y = this.oy + (t.ty + t.fh / 2) * L.it - 22;
    const p = this.scene.add.circle(x, y, Phaser.Math.Between(3, 5), 0xd8d4cc, 0.55).setScrollFactor(0).setDepth(this.fixtureDepth(t) + 0.002);
    this.puffs.add(p);
    this.scene.tweens.add({
      targets: p, y: y - 40 - Phaser.Math.Between(0, 14), x: x + Phaser.Math.Between(-8, 8), scale: 2.4, alpha: 0, duration: 1500,
      onComplete: () => { this.puffs.delete(p); p.destroy(); },
    });
  }

  // ── 앉기 ────────────────────────────────────────────

  private sitOn(f: FixtureDef): void {
    const L = this.layout;
    this.seat = { f, standX: this.px, standY: this.py };
    // 의자 · 의자 칸 중 내게 가까운 칸 가운데에 앉는다
    const cells = Array.from({ length: f.fw }, (_, i) => this.ox + (f.tx + i + 0.5) * L.it);
    const sx = cells.reduce((a, b) => (Math.abs(b - this.px) < Math.abs(a - this.px) ? b : a));
    // 363 — 엉덩이 = 좌석 윗면(구운 모형 높이 × 0.94 위) · 발 기준점은 그보다 6px 아래(`applySeatPose`)
    const sy = this.oy + (f.ty + f.fh / 2) * L.it - Math.round((SEAT_Z[f.art] ?? 14) * 0.94) + 6;
    this.px = sx; this.py = sy;
    this.facing = f.seatDir ?? 'down';
    this.char.update(0, false);
    this.char.setDir(this.facing);
    this.shadow.setVisible(false);
    this.hint.setVisible(false);
    this.applySeatPose();
    const items: MenuItem[] = [];
    if (f.grill && this.host.onGrill) items.push({ label: '구워 먹기', color: '#ffb070', run: () => this.host.onGrill?.() });   // 370차
    if (L.template === 'food') items.push({ label: '식사하기', color: '#ffd9a0', run: () => this.host.onMeal() });
    items.push({ label: '일어나기', run: () => this.standUp() });
    this.openMenu(items);
  }

  /** 엉덩이를 좌석에 맞춘다(393 — 다리는 등을 보일 때만 자른다 · `placeSeated`) */
  private applySeatPose(): void {
    const s = this.seat;
    if (!s) return;
    this.char.setPose(CHAR_SIT);
    const img = this.char.image;
    // 등을 보이고 앉으면(위를 본다) 의자 등받이 · 소파 등이 몸 앞에 온다
    const back = s.f.seatDir === 'up' && (s.f.art === 'chair' || s.f.art === 'sofa' || s.f.art === 'plastic_stool');
    placeSeated(img, this.px, this.py - 6, this.facing, back);
    img.setDepth(this.fixtureDepth(s.f) + (back ? -0.0005 : 0.0005));
  }

  standUp(): void {
    const s = this.seat;
    if (!s) return;
    this.seat = null;
    this.closeMenu();
    this.px = s.standX; this.py = s.standY;
    this.char.setPose(null);
    this.char.image.setCrop();
    this.shadow.setVisible(true);
    this.placeSelf();
  }

  private openMenu(items: MenuItem[]): void {
    this.closeMenu();
    const w = 170, rowH = 30, h = items.length * rowH + 12;
    let x = this.px + 30, y = this.py - this.char.bodyHeight - 6;
    if (x + w > GAME_WIDTH - 8) x = this.px - 30 - w;
    y = Phaser.Math.Clamp(y, 8, GAME_HEIGHT - h - 8);
    const c = this.scene.add.container(x, y).setScrollFactor(0).setDepth(D_MENU);
    const bg = this.scene.add.graphics();
    bg.fillStyle(0x0a1628, 0.96); bg.fillRoundedRect(0, 0, w, h, 7);
    bg.lineStyle(2, 0x2a5a8a, 1); bg.strokeRoundedRect(0, 0, w, h, 7);
    c.add(bg);
    const rows: Phaser.GameObjects.Graphics[] = [];
    items.forEach((it, i) => {
      const ry = 6 + i * rowH;
      const rg = this.scene.add.graphics();
      const t = this.scene.add.text(16, ry + rowH / 2, it.label, {
        fontFamily: FONT, fontSize: '14px', color: it.color ?? '#e8f2fa', fontStyle: 'bold',
      }).setOrigin(0, 0.5);
      const hit = this.scene.add.rectangle(6, ry + 2, w - 12, rowH - 4, 0xffffff, 0.001).setOrigin(0, 0).setInteractive({ useHandCursor: true });
      hit.on('pointerover', () => { if (this.menu) { this.menu.sel = i; this.paintMenu(); } });
      hit.on('pointerdown', () => it.run());
      rows.push(rg);
      c.add([rg, t, hit]);
    });
    this.menu = { c, items, rows, sel: 0 };
    this.paintMenu();
  }

  private paintMenu(): void {
    const m = this.menu;
    if (!m) return;
    const w = 170, rowH = 30;
    m.rows.forEach((g, i) => {
      g.clear();
      if (i !== m.sel) return;
      g.fillStyle(0x1d3a56, 1); g.fillRoundedRect(6, 6 + i * rowH + 2, w - 12, rowH - 4, 5);
      g.lineStyle(1.5, 0xffd257, 0.9); g.strokeRoundedRect(6, 6 + i * rowH + 2, w - 12, rowH - 4, 5);
    });
  }

  private closeMenu(): void {
    this.menu?.c.destroy();
    this.menu = undefined;
    restoreHandCursor(this.scene);
  }

  // ── 말 · 알림 ───────────────────────────────────────

  /** 들어서면 점원이 한마디 (말풍선 — 몇 초 뒤 옅어진다) */
  private greet(): void {
    const h = this.greetOverride ? this.people[0] : this.people.find((x) => x.p.greetKo);
    const msg = this.greetOverride ?? h?.p.greetKo;
    if (!h || !msg) return;
    // 257차 — 머리 위 인사도 바탕 상자 없이 흰 테 글자(R14)
    const t = this.scene.add.text(h.img.x, h.img.y - h.img.displayHeight - 4, msg, worldLabelStyle(12, { align: 'center', wrap: 260 })).setOrigin(0.5, 1);
    // 방 밖으로 나가지 않게
    const fr = this.frameRect();
    t.setX(Phaser.Math.Clamp(t.x, fr.x + t.width / 2 + 4, fr.right - t.width / 2 - 4));
    this.keep(t, D_HINT);
    this.scene.tweens.add({ targets: t, alpha: 0, delay: this.greetOverride ? 3400 : 2600, duration: 600 });
  }

  /** 방 안 바닥 아래쪽(현관 위)에 한 줄 알림 — 필드의 머리 위 알림은 방에 가려 보이지 않는다 */
  flash(msg: string): void {
    this.flashMsg?.destroy();
    const L = this.layout;
    const t = this.scene.add.text(this.ox + (L.cols * L.it) / 2, this.oy + L.rows * L.it - L.it - 16, msg, worldLabelStyle(13, { align: 'center' })).setOrigin(0.5);
    this.keep(t, D_HINT + 1);
    this.flashMsg = t;
    this.scene.tweens.add({ targets: t, alpha: 0, delay: 2200, duration: 500, onComplete: () => { if (this.flashMsg === t) this.flashMsg = undefined; } });
  }

  destroy(): void {
    this.closeMenu();
    this.scene.input.keyboard?.off('keydown', this.keyFn);
    this.char.image.setCrop();
    for (const o of this.objs) o.destroy();
    this.objs.length = 0;
    for (const p of this.puffs) { this.scene.tweens.killTweensOf(p); p.destroy(); }
    for (const g of this.guests) this.scene.tweens.killTweensOf(g.img);
    this.guests = [];
    this.guestCfg = undefined;
    this.puffs.clear();
    this.people = [];
    this.flashMsg = undefined;
  }
}
