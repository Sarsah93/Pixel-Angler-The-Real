/**
 * @file ForageGamePanel.ts
 * @description 224차 — 채집 손놀림 놀이 창(덮치기 · 줍기 · 떼기 · 파기 · 당기기).
 *
 * 판정은 core `ForageMinigame`(순수 함수) — 여기는 판 그리기와 입력(마우스 · Space)만.
 *  - 마우스를 판 위에서 움직이면 손이 따라간다(덮치기 · 줍기). 누르면 덮친다 · 뗀다 · 판다 · 당긴다.
 *  - Space도 누르기/누르고 있기와 같다.
 *  - 창에 조작 글자를 쓰지 않는다(R11) — 갈래마다 처음 열 때 가리킴 가이드가 짚어 준다.
 *  - 278차 — 놀이 가이드는 세상 안 말풍선을 밀어내고(`preempt`) 1.5초 안에 자기 가이드가 뜨지 않으면 판을 그냥 시작한다. 제목줄 「방법」으로 다시 본다.
 *  - ESC · ✕ = 포기 → 그 생물은 사라진다(사용자 지시 「놓친 생물은 사라지도록」).
 *  - 293차 — 떼기: 틈 · 집게 끝 · 가장자리 길은 생물 그림 **위** 층 · 길은 그림 크기에서 잰다. 파기: 녀석을 「도구 끝이 닿는 선」에 그린다(core `reach`).
 *  - 379차 — 판을 두 배로(880 × 360 · 바닥은 1px 그림 1:1) · 생물 · 손 도구도 두 배 ·
 *    튀는 모래 · 돌 부스러기 · 물방울 · 먹물(점 입자) · 생물 움직임 · 잡았을 때 들어 올림 ·
 *    밤이면 랜턴 빛 원(루멘 → 반경 — 빛 밖은 어둠) · 실측 파고가 높으면 물결이 판을 쓸고 지나간다 ·
 *    가이드는 가리킴(대상 위 화살표 + 짧은 말 — R15).
 */

import { colorVisionMode, cv, drawHatch, shapeCuesOn } from './ColorAssist.js';
import Phaser from 'phaser';
import {
  createForageGame, stepForageGame, mulberry32, isWildGreen, forageBehaviorOf, WILD_GREEN_GAME_LABEL,
  type ForageGameState, type ForageGameInput, type ForageTool, type ShoreCreature, type ForageGameKind,
} from '@tra/core';
import { DraggablePanel } from './DraggablePanel.js';
import { GAME_WIDTH, GAME_HEIGHT } from '../PhaserConfig.js';
import { t } from '../i18n/I18n.js';
import { GuideTour, tourSeen, guideTipsEnabled, type TourOptions } from './GuideTour.js';
import { forageSpotTexKey, type ForageBoardOpts } from '../scenes/field/ForageSystem.js';
import { ensureForageBed, bedKindFor, toolSpriteKey, addToolSprite, BED_W, BED_H, type ForageBedKind } from './ForageBoardArt.js';
import { InventoryStore } from '../store/InventoryStore.js';
import { playSfx } from '../audio/SfxBank.js';
import type { BoardCreatureApi } from '../fp3d/boardCreature3d.mjs';
import { textureArtReader } from '../fp3d/textureArt.js';

/** 229차 — 손그림 도구 스프라이트의 「끝」이 위를 향하는가(손 · 장갑 = 손가락 위 / 집게 · 갈퀴 · 갈고리 = 끝이 아래) */
const TIP_UP: Record<string, boolean> = { fg_hand: true, fg_glove: true, fg_tongs: false, fg_rake: false, fg_gaff: false };
/** 1자형 혼무시 도트(파기 판 · 구멍 속 · 끌려 나오는 연출)를 쓰는 생물 */
const STRAIGHT_WORM_IDS = new Set(['marphysa_sanguinea', 'perinereis_aibuhitensis']);

/** 379차 — 판 배율(옛 판 480 × 180 기준 길이의 두 배). 바닥 그림은 1px 1:1 */
const S = 2;
const BX = 20;
const BW = BED_W;
const BOARD_H = BED_H;
const W = BW + BX * 2;
const H = 32 + 12 + BOARD_H + 16;
/** 옆에서 본 물가(떼기) 그림의 바위 윗선 — `ForageBoardArt` shore 하늘 104 + 바다 72 */
const SHORE_ROCK_TOP = 176;
/** 끝난 뒤 창을 닫기까지(들어 올림 · 달아남 연출) */
const END_SHOW_MS = 720;

/** 놀이 갈래 이름 — 창 제목 */
export const FORAGE_GAME_LABEL: Record<ForageGameKind, string> = {
  snatch: '덮치기', pick: '줍기', pry: '떼기', dig: '파기', pull: '당기기',
};

/** 299차 — 창 제목의 놀이 이름: 산나물은 뜯기 · 캐기 · 꺾기, 갯것은 갈래 이름 */
export function forageGameTitleLabel(creature: ShoreCreature, kind: ForageGameKind): string {
  if (isWildGreen(creature)) {
    const b = forageBehaviorOf(creature);
    if (b === 'leaf' || b === 'root' || b === 'shoot') return WILD_GREEN_GAME_LABEL[b];
  }
  return FORAGE_GAME_LABEL[kind];
}

/** 379차 — 가이드가 짚는 판 위 자리(창 안 좌표 — 그릴 때마다 갱신) */
type GeoKey = 'creature' | 'hand' | 'gap' | 'tool' | 'count' | 'hole' | 'noise' | 'tension' | 'progress' | 'time';
interface GeoRect { x: number; y: number; w: number; h: number }

/**
 * 379차 — 가리킴 가이드(R15): 대상 위 화살표 + 짧은 말 한두 줄(줄마다 22자 이하).
 * 갈래마다 짚는 차례. 산나물은 같은 갈래에 말만 바꾼다.
 */
const TOUR_POINTS: Record<ForageGameKind, [string, GeoKey][]> = {
  snatch: [
    ['달아나는 녀석\n움찔하면 곧 튄다', 'creature'],
    ['손\n누르면 그 자리를 덮친다', 'hand'],
  ],
  pick: [
    ['느리게 기는 녀석', 'creature'],
    ['손을 올리고 누르기', 'hand'],
  ],
  pry: [
    ['들린 틈\n끝이 닿을 때 누르기', 'gap'],
    ['끝은 저절로 오간다', 'tool'],
    ['다 채우면 떨어진다', 'count'],
  ],
  dig: [
    ['누르고 있으면 판다', 'hole'],
    ['소란\n크면 깊이 숨는다', 'noise'],
    ['끝이 닿으면 잡힌다', 'creature'],
  ],
  pull: [
    ['누르고 있으면 당긴다', 'creature'],
    ['밝은 칸에서만\n끌려 나온다', 'tension'],
    ['부풀면 손 떼기', 'creature'],
  ],
};
const GREEN_TOUR_POINTS: Record<'leaf' | 'root' | 'shoot', [string, GeoKey][]> = {
  leaf: [['잎', 'creature'], ['손을 올리고 누르기', 'hand']],
  root: [['누르고 있으면 캔다', 'hole'], ['소란\n크면 뿌리가 끊긴다', 'noise'], ['끝이 닿으면 캔다', 'creature']],
  shoot: [['마디\n끝이 닿을 때 꺾기', 'gap'], ['끝은 저절로 오간다', 'tool'], ['다 채우면 꺾인다', 'count']],
};
const TOUR_TAIL: [string, GeoKey | 'how'][] = [['남은 시간', 'time'], ['다시 보기', 'how']];

/** 379차 — 판 위 점 입자(모래 · 돌 부스러기 · 물방울 · 먹물 · 반짝임). 1px 세계라 네모 점으로 찍는다 */
interface Mote {
  x: number; y: number; vx: number; vy: number;
  /** 아래로 당기는 힘(px/ms²) */
  g: number;
  life: number; max: number;
  c: number; s: number; a: number;
  /** 크기가 자라는 빠르기(먹물 구름) */
  grow: number;
}

/** 379차 — 밤 어둠 판(가운데가 뚫린 빛 원). 반경마다 한 장 굽는다 — 2px 입자 디더 · 여섯 단 */
function ensureLampDark(scene: Phaser.Scene, r: number): string {
  const key = `fg_dark_${r}`;
  if (scene.textures.exists(key)) return key;
  const w = BW * 2, h = BOARD_H * 2;
  const tex = scene.textures.createCanvas(key, w, h);
  if (!tex) return '';
  const ctx = tex.getContext();
  const im = ctx.createImageData(w, h);
  const d = im.data;
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const cx = w / 2, cy = h / 2, inner = r * 0.45, STEPS = 6, DARK = 0.86;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dist = Math.hypot(x - cx, y - cy);
      const tt = Math.max(0, Math.min(1, (dist - inner) / Math.max(1, r - inner)));
      const q = tt * STEPS, fl = Math.floor(q), th = (BAYER[((y >> 1) & 3) * 4 + ((x >> 1) & 3)]! + 0.5) / 16;
      const level = Math.min(STEPS, fl + (q - fl > th ? 1 : 0)) / STEPS;
      const i = (y * w + x) * 4;
      if (level <= 0) { d[i] = 255; d[i + 1] = 214; d[i + 2] = 150; d[i + 3] = 14; continue; }   // 빛 안 — 따뜻한 기운
      d[i] = 4; d[i + 1] = 9; d[i + 2] = 20; d[i + 3] = Math.round(level * DARK * 255);
    }
  }
  ctx.putImageData(im, 0, 0);
  tex.refresh();
  tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
  return key;
}

/** 379차 — 랜턴 밝기(lm) → 판 위 빛 반경(px). 800lm ≈ 218 · 1,400lm ≈ 314 · 랜턴 없음 = 달빛 96 */
export function forageLampRadiusPx(lumens: number): number {
  if (lumens <= 0) return 96;
  return Math.round((90 + Math.min(1400, lumens) * 0.16) / 8) * 8;
}

/** 379차 — 파고(m) → 물결이 판을 쓰는 간격(ms). 0.6m 아래는 쓸지 않는다(0) */
export function forageWashPeriodMs(waveM: number): number {
  if (waveM < 0.6) return 0;
  return Math.round(Math.max(3200, Math.min(8000, 9000 - waveM * 2400)));
}

export class ForageGamePanel extends DraggablePanel {
  private gs: ForageGameState;
  private readonly creature: ShoreCreature;
  private readonly rng: () => number;
  /** 생물 아래 층(그림자 · 구멍) */
  private readonly g: Phaser.GameObjects.Graphics;
  /** 293차 — 생물 그림 위 층(입자 · 덮치는 그림자) */
  private readonly gTop: Phaser.GameObjects.Graphics;
  /** 379차 — 물결 · 물빛(어둠 아래) */
  private readonly gWash: Phaser.GameObjects.Graphics;
  /** 379차 — 어둠 위 층(판정 고리 · 틈 · 막대 · 남은 시간 — 밤에도 읽힌다) */
  private readonly gUi: Phaser.GameObjects.Graphics;
  private readonly img: Phaser.GameObjects.Image | null;
  /** 409 D — 복셀 3D 생물(준비되면 img가 이 그림을 쓴다 · WebGL이 없으면 옛 그림 그대로) */
  private vox: BoardCreatureApi | null = null;
  private voxKey = '';
  private voxSize = 0;
  /** 옛 그림(판 그림)의 크기 — 배율 · 긴 변 계산은 늘 이것으로 */
  private frameW = 1;
  private frameH = 1;
  /** 지금 화면에 보이는 몸 크기(px) — 판정 자리 · 그림자 */
  private dispW = 0;
  private dispH = 0;
  private voxLong = 0;
  private voxAt = { x: 0, y: 0 };
  private voxPrev: { x: number; y: number } | null = null;
  private lastDtMs = 16;
  /** 파기 판 갯지렁이 — 실제 굵기로 그리면 실처럼 가늘어 두 배로 키운다(옛 1자형 그림과 비슷한 크기) */
  private voxBoost = 1;
  /** 229차 — 손 도구 스프라이트 · 1자형 지렁이(파기) */
  private readonly toolImg: Phaser.GameObjects.Image | null;
  private readonly toolKey: string;
  private wormImg: Phaser.GameObjects.Image | null;
  /** 379차 — 밤 어둠 판(빛 원 자리로 옮기고 판 밖은 잘라 낸다) */
  private readonly dark: Phaser.GameObjects.Image | null = null;
  private lightX = 0;
  private lightY = 0;
  private lightToX = 0;
  private lightToY = 0;
  private readonly bedKind: ForageBedKind;
  /** 379차 — 물결 쓸기(파고 기반) — 다음까지 남은 시간 · 지금 쓸고 있는 시간(-1 = 없음) */
  private readonly washPeriod: number;
  private readonly washReach: number;
  private washIn = 0;
  private washT = -1;
  private readonly motes: Mote[] = [];
  private readonly geo: Partial<Record<GeoKey, GeoRect>> = {};
  private closeAtMs = 0;
  private endMs = 0;
  private closing = false;
  private shakeMs = 0;
  /** 225차 — 사진 도트 판 그림인가(머리 왼쪽) · 필드 도트 16px 대비 배율 · 마지막으로 본 방향 */
  private boardArt = false;
  private imgBase = 1;
  /** 299(2)차 — 그림이 코드 도트(산나물 포기)면 정수 배율로만 그린다 */
  private pixelArt = false;
  /** 288차 — 개체 크기 배율(미리 굴린 크기 — 큰 꽃게는 크게) */
  private sizeMul = 1;
  private lastFaceRight = false;
  private readonly boardTop: number;
  private aimX = 0.5;
  private pressed = false;
  private holding = false;
  private paused: boolean;
  private finished = false;
  private readonly onEnd: (s: ForageGameState) => void;
  private readonly underwater: boolean;
  private keySpace?: Phaser.Input.Keyboard.Key;
  /** 278차 — 이 판의 가이드 id · 가이드를 기다린 시간(못 뜨면 판을 그냥 시작한다) */
  private readonly tourId: string;
  private tourWaitMs = 0;
  /** 278차 — 가이드를 Space · 클릭으로 닫은 그 누름이 판의 첫 수가 되지 않게 잠깐 입력을 버린다 */
  private graceMs = 0;
  private howRect: GeoRect = { x: 0, y: 0, w: 0, h: 0 };
  /** 379차 — 떼기 집게 끝(부스러기가 튀는 자리) */
  private pryTip = { x: 0, y: 0 };

  constructor(
    scene: Phaser.Scene, creature: ShoreCreature, tool: ForageTool, opts: ForageBoardOpts,
    onEnd: (s: ForageGameState) => void, onClose: () => void,
  ) {
    const seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0;
    const rng = mulberry32(seed);
    const state = createForageGame(creature, tool, rng, opts.dex);
    super(scene, {
      x: Math.round((GAME_WIDTH - W) / 2), y: Math.max(8, Math.round((GAME_HEIGHT - H) / 2)), width: W, height: H,
      title: `${creature.nameKo} — ${forageGameTitleLabel(creature, state.kind)}`, onClose, dim: true, depth: 905,
    });
    // 제목은 i18n 훅이 바꾸지 못하는 조합 문자열 — 따로 번역해 붙인다
    this.setTitle(`${t(creature.nameKo)} — ${t(forageGameTitleLabel(creature, state.kind))}`);
    this.gs = state;
    this.creature = creature;
    this.rng = rng;
    this.onEnd = onEnd;
    this.underwater = opts.underwater;
    this.sizeMul = opts.sizeMul ?? 1;   // 288차 — 이 녀석의 크기(그 종 보통 크기 = 1)
    this.boardTop = this.contentTop + 12;
    // 379차 — 1px 바닥 그림(880 × 360)을 1:1로 깐다. 그 위에 그래픽 · 생물 · 손 도구 · 물결 · 어둠 · 판정 층 순
    this.bedKind = bedKindFor(state.kind, opts.underwater, isWildGreen(creature));   // 299차 — 산나물은 풀밭 바탕
    const bed = scene.add.image(BX, this.boardTop, ensureForageBed(scene, this.bedKind)).setOrigin(0, 0);
    this.add(bed);
    this.g = scene.add.graphics();
    this.add(this.g);
    // 225차 — 사진 도트 판 그림(forageboard_*)이 있으면 그쪽(머리 왼쪽 · 크기는 필드 도트 16px 기준으로 맞춘다)
    const boardKey = `forageboard_${creature.id}`;
    const key = scene.textures.exists(boardKey) ? boardKey : forageSpotTexKey(creature);
    this.boardArt = key === boardKey;
    this.img = scene.textures.exists(key) ? scene.add.image(0, 0, key).setScale(3) : null;
    if (this.img) {
      const f = this.img.frame;
      this.pixelArt = isWildGreen(creature);   // 299(2)차 — 포기 도트는 정수 배율로만(2px 입자가 뭉개지지 않게)
      this.imgBase = (this.pixelArt ? 24 : 16) / Math.max(1, f.width, f.height);
      this.frameW = f.width; this.frameH = f.height;
      this.add(this.img);
    }
    // 229차 — 파기 판의 지렁이는 1자형 도트(구멍 속에 세로로 · 이기면 끌려 나온다)
    this.wormImg = state.kind === 'dig' && STRAIGHT_WORM_IDS.has(creature.id) && scene.textures.exists('honmushi_straight_px')
      ? scene.add.image(0, 0, 'honmushi_straight_px').setAngle(-90).setScale(1.5 * S) : null;
    if (this.wormImg) { this.add(this.wormImg); this.img?.setVisible(false); }
    this.gTop = scene.add.graphics();
    this.add(this.gTop);
    // 229차 — 손 도구 스프라이트(맨손 · 장갑 · 집게 · 갈퀴 · 갈고리) — 379차 두 배로 굽는다
    this.toolKey = toolSpriteKey(tool, InventoryStore.wearingGloves);
    this.toolImg = addToolSprite(scene, this.toolKey, 2 * S);
    if (this.toolImg) { this.toolImg.setVisible(false); this.add(this.toolImg); }
    this.gWash = scene.add.graphics();
    this.add(this.gWash);
    // 379차 — 밤: 랜턴 빛 원(루멘 → 반경) 밖은 어둠
    if (opts.night) {
      const dk = ensureLampDark(scene, forageLampRadiusPx(opts.lampLumens ?? 0));
      if (dk) { this.dark = scene.add.image(0, 0, dk).setOrigin(0, 0); this.add(this.dark); }
    }
    this.lightX = this.lightToX = BX + BW / 2;
    this.lightY = this.lightToY = this.boardTop + BOARD_H / 2;
    // 379차 — 실측 파고: 물가 판(바위 · 얕은 물 · 옆 물가 · 바위 틈)만 쓸린다. 파기 단면 · 풀밭은 아니다
    const washable = this.bedKind === 'rock' || this.bedKind === 'water' || this.bedKind === 'shore' || this.bedKind === 'crevice';
    const waveM = opts.waveM ?? 0;
    this.washPeriod = washable ? forageWashPeriodMs(waveM) : 0;
    this.washReach = Math.max(0.14, Math.min(0.45, 0.14 + (waveM - 0.6) * 0.2));
    this.washIn = this.washPeriod > 0 ? 1200 + this.rng() * 1600 : 0;
    this.gUi = scene.add.graphics();
    this.add(this.gUi);

    // 입력 — 판 위 누르기 · 움직이기 / Space
    const hit = scene.add.rectangle(BX + BW / 2, this.boardTop + BOARD_H / 2, BW, BOARD_H, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
    hit.on('pointerdown', (p: Phaser.Input.Pointer) => { this.aimFromPointer(p); this.pressed = true; this.holding = true; });
    hit.on('pointermove', (p: Phaser.Input.Pointer) => this.aimFromPointer(p));
    this.add(hit);
    scene.input.on('pointerup', this.onPointerUp, this);
    this.keySpace = scene.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE, false);
    this.keySpace?.on('down', this.onSpaceDown, this);
    this.keySpace?.on('up', this.onSpaceUp, this);
    scene.events.on('update', this.tick, this);
    if (this.img && !isWildGreen(creature)) void this.bootVox(state.kind);
    this.once('destroy', () => {
      scene.events.off('update', this.tick, this);
      this.vox?.dispose(); this.vox = null;
      if (this.voxKey && scene.textures.exists(this.voxKey)) scene.textures.remove(this.voxKey);
      scene.input.off('pointerup', this.onPointerUp, this);
      this.keySpace?.off('down', this.onSpaceDown, this);
      this.keySpace?.off('up', this.onSpaceUp, this);
      // 끝나기 전에 닫았다 = 포기 → 놓친 것으로 친다
      if (!this.finished) { this.finished = true; this.gs.status = 'lost'; this.gs.lost = 'escaped'; this.onEnd(this.gs); }
    });

    // 처음이면 가이드가 끝날 때까지 판을 멈춘다(R11)
    // 278차 _v3 · 293차 _v4 → 379차 가리킴 가이드로 바꿔 갈래마다 다시 보여 준다(_v5)
    this.tourId = `forage_${state.kind}_v5`;
    this.paused = guideTipsEnabled() && !tourSeen(this.tourId);   // 277차 — 안내 말풍선을 끈 동안은 멈추지 않는다
    if (this.paused) GuideTour.request(scene, () => this.buildTour(this.tourId), { preempt: true });
    this.buildHowButton();
    this.draw();
    this.applyFix();
  }

  /**
   * 278차 — 제목줄 「방법」: 언제든 이 판의 안내를 다시 본다(안내 말풍선을 꺼 둬도). 보는 동안 판은 멈춘다.
   * 사용자 리포트 「미니게임 어떻게 하는 지 모르겠고 … 가이드가 충분하지 않으며 없음」.
   */
  private buildHowButton(): void {
    const w = 52, h = 22, x = W - 34 - w, y = 5;
    this.howRect = { x, y, w, h };
    const g = this.scene.add.graphics();
    const paint = (hover: boolean): void => {
      g.clear();
      g.fillStyle(hover ? 0x1d4a6e : 0x13324c, 1).fillRoundedRect(x, y, w, h, 4);
      g.lineStyle(1.5, hover ? 0x7fd0ff : 0x3d7fae, 1).strokeRoundedRect(x, y, w, h, 4);
    };
    paint(false);
    const label = this.scene.add.text(x + w / 2, y + h / 2, '방법', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '12px', color: '#d0e8f5', fontStyle: 'bold',
    }).setOrigin(0.5);
    const hit = this.scene.add.rectangle(x + w / 2, y + h / 2, w, h, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
    hit.on('pointerover', () => paint(true));
    hit.on('pointerout', () => paint(false));
    hit.on('pointerdown', () => this.replayTour());
    this.add([g, label, hit]);
  }

  /** 278차 — 「방법」: 판을 멈추고 안내를 처음부터(본 것으로 치지 않는 다시 보기) */
  private replayTour(): void {
    if (this.finished || GuideTour.active?.opts.id === `${this.tourId}_again`) return;
    this.paused = true;
    this.tourWaitMs = 0;
    GuideTour.request(this.scene, () => {
      const o = this.buildTour(`${this.tourId}_again`);
      return o ? { ...o, ephemeral: true } : null;
    }, { preempt: true, force: true });
  }

  /** 하네스용 — 「방법」 누르기 */
  devReplayTour(): void { this.replayTour(); }

  private onPointerUp = (): void => { this.holding = false; };

  /** 252차 — 판이 한 걸음 나아간 뒤 바뀐 것만 소리로 · 379차 — 같은 순간에 점 입자도 튄다 */
  private sfxAt = 0;
  private stepEffects(b: { pryHits: number; pryMiss: number; snMiss: number; snStrike: number; depth: number; flinch: boolean; prog: number; phase: string }): void {
    const g = this.gs;
    const now = performance.now();
    const top = this.boardTop;
    if (g.pry) {
      const tx = this.pryTip.x, ty = this.pryTip.y;
      if (g.pry.hits > b.pryHits) {
        playSfx('forage_pry', { pitch: 1 + g.pry.hits * 0.06 });
        this.burst(tx, ty, 14, [0xe8dcc0, 0xb8aa8a, 0x7a7266], 0.12, 0.26, -Math.PI, 0, 0.0009, 2, 360);   // 돌 · 껍데기 부스러기
        this.shakeMs = 120;
      } else if (g.pry.misses > b.pryMiss) {
        playSfx('forage_miss');
        this.burst(tx, ty, 6, [0x8a8478, 0x5a554c], 0.05, 0.12, -Math.PI, 0, 0.0006, 2, 260);
      }
    }
    if (g.snatch) {
      const n = g.snatch;
      const cy = top + BOARD_H * 0.58;
      if (n.strikeMs > 0 && b.snStrike <= 0) playSfx('farm_weed', { pitch: 1.3, gain: 0.8 });
      if (b.snStrike > 0 && n.strikeMs <= 0) {   // 손이 바닥을 덮쳤다 — 모래(물속이면 거품) 고리
        const hx = BX + n.handX * BW;
        const sand = this.underwater ? [0xd8eef8, 0xa8d4ea] : [0xd8c8a0, 0xb8a680, 0xe8dcbc];
        this.burst(hx, cy + 8, 22, sand, 0.08, 0.2, -Math.PI, 0, this.underwater ? -0.00004 : 0.0006, 2, 420);
        this.shakeMs = 160;
      }
      if (n.misses > b.snMiss) playSfx('forage_miss');
      // 달릴 때 — 뒤로 모래가 조금씩 튄다
      if ((n.phase === 'dash' || n.phase === 'bolt') && this.rng() < 0.45) {
        const cx = BX + n.x * BW;
        this.burst(cx - n.dir * 26, cy + 18, 1, this.underwater ? [0xc8e6f4] : [0xd0c09a, 0xb8a680], 0.04, 0.09,
          n.dir > 0 ? -Math.PI * 0.95 : -Math.PI * 0.55, n.dir > 0 ? -Math.PI * 0.45 : -Math.PI * 0.05, 0.0005, 2, 300);
      }
      if (n.phase === 'tell' && b.phase !== 'tell') this.burst(BX + n.x * BW - n.dir * 20, cy + 16, 5, [0xe8e2c8], 0.05, 0.1, -Math.PI * 0.9, -Math.PI * 0.1, 0.0005, 2, 280);
    }
    if (g.dig) {
      const hole = this.geo.hole;
      if (g.dig.depth > b.depth + 1e-4) {
        if (now - this.sfxAt > 260) { this.sfxAt = now; playSfx('forage_dig'); }
        if (hole && this.rng() < 0.6) {   // 구멍에서 흙이 양옆으로 퍼 올려진다
          const side = this.rng() < 0.5 ? -1 : 1;
          this.burst(hole.x + hole.w / 2 + side * hole.w * 0.3, hole.y + hole.h, 2, [0xb8a680, 0x96825e, 0xd8c8a0], 0.16, 0.3,
            side < 0 ? -Math.PI * 0.85 : -Math.PI * 0.35, side < 0 ? -Math.PI * 0.62 : -Math.PI * 0.15, 0.0011, 2, 620);
        }
      }
      if (g.dig.flinch && !b.flinch) playSfx('worm', { pitch: 1.5, gain: 0.6 });
    }
    if (g.pull) {
      const cr = this.geo.creature;
      if (g.pull.progress > b.prog + 1e-4) {
        if (now - this.sfxAt > 380) { this.sfxAt = now; playSfx('knife_gut', { pitch: 1.2, gain: 0.7 }); }
        if (cr && this.rng() < 0.3) this.burst(cr.x + this.rng() * cr.w, cr.y + cr.h * 0.7, 1, [0xcfe4ee, 0x8fb0c0], 0.03, 0.08, Math.PI * 0.3, Math.PI * 0.7, 0.0006, 2, 500);   // 물방울
      }
      if (g.pull.phase === 'surge' && cr && this.rng() < 0.35) this.inkPuff(cr.x + cr.w / 2, cr.y + cr.h * 0.8, 1);
    }
  }

  /** 379차 — 점 입자 한 무더기(각도 a0 ~ a1 · 속도 v0 ~ v1 px/ms · 중력 · 크기 · 수명 ms) */
  private burst(x: number, y: number, n: number, colors: number[], v0: number, v1: number, a0: number, a1: number, grav: number, size: number, life: number): void {
    for (let i = 0; i < n && this.motes.length < 220; i++) {
      const a = a0 + (a1 - a0) * this.rng(), v = v0 + (v1 - v0) * this.rng();
      this.motes.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: grav,
        life: 0, max: life * (0.7 + this.rng() * 0.6), c: colors[Math.floor(this.rng() * colors.length)]!,
        s: size + (this.rng() < 0.3 ? 1 : 0), a: 1, grow: 0,
      });
    }
  }

  /** 379차 — 먹물 구름(자라며 옅어지는 어두운 점) */
  private inkPuff(x: number, y: number, n: number): void {
    for (let i = 0; i < n && this.motes.length < 220; i++) {
      const a = this.rng() * Math.PI * 2, v = 0.01 + this.rng() * 0.03;
      this.motes.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 0, life: 0, max: 900 + this.rng() * 500, c: 0x0a0a14, s: 6, a: 0.45, grow: 0.018 });
    }
  }

  private stepMotes(dt: number): void {
    for (let i = this.motes.length - 1; i >= 0; i--) {
      const m = this.motes[i]!;
      m.life += dt;
      if (m.life >= m.max) { this.motes.splice(i, 1); continue; }
      m.vy += m.g * dt;
      m.x += m.vx * dt; m.y += m.vy * dt;
      m.vx *= 0.995; m.s += m.grow * dt;
    }
  }

  private drawMotes(): void {
    const gt = this.gTop, top = this.boardTop;
    for (const m of this.motes) {
      if (m.x < BX || m.x > BX + BW || m.y < top || m.y > top + BOARD_H) continue;
      const k = 1 - m.life / m.max;
      const s = Math.max(1, Math.round(m.s));
      gt.fillStyle(m.c, m.a * Math.min(1, k * 1.6));
      gt.fillRect(Math.round(m.x - s / 2), Math.round(m.y - s / 2), s, s);
    }
  }

  private onSpaceDown = (): void => { this.pressed = true; this.holding = true; };
  private onSpaceUp = (): void => { this.holding = false; };

  private aimFromPointer(p: Phaser.Input.Pointer): void {
    const lx = p.x - this.x;
    this.aimX = Phaser.Math.Clamp((lx - BX) / BW, 0, 1);
  }

  /** 379차 — 가리킴 가이드(R15): 판 위 대상마다 화살표 + 짧은 말. 그림 · 긴 문장은 넣지 않는다 */
  private buildTour(id: string): TourOptions | null {
    // 278차 — 요청 ~ 실행 사이에 창이 닫혔다(ESC로 포기) — 파괴된 창은 `scene`이 없다
    if (!this.active || !this.scene) return null;
    const b = isWildGreen(this.creature) ? forageBehaviorOf(this.creature) : null;
    const points = b === 'leaf' || b === 'root' || b === 'shoot' ? GREEN_TOUR_POINTS[b] : TOUR_POINTS[this.gs.kind];
    const redGreen = colorVisionMode() === 'redgreen';
    const rectOf = (k: GeoKey | 'how'): Phaser.Geom.Rectangle => {
      const r = k === 'how' ? this.howRect : this.geo[k];
      if (!r) return this.localRect(BX, this.boardTop, BW, BOARD_H);
      const pad = k === 'how' || k === 'time' ? 2 : 6;
      // 379 — 파기 구멍은 입구가 판 맨 위라 말풍선이 제목줄 위로 올라간다 — 파 내려갈 구멍 안쪽을 가리킨다
      if (k === 'hole') return this.localRect(r.x - pad, r.y + 90, r.w + pad * 2, 120);
      return this.localRect(r.x - pad, r.y - pad, r.w + pad * 2, r.h + pad * 2);
    };
    return {
      id,
      alive: () => this.active,
      anchor: () => this.localRect(0, 0, W, H),
      onDone: () => { this.resumeAfterTour(); },
      steps: [...points, ...TOUR_TAIL].map(([text, k]) => ({
        text: redGreen ? text.replace('밝은 칸', '밝은 파란 칸') : text,
        target: () => rectOf(k),
      })),
    };
  }

  /** 278차 — 가이드가 끝나면 판을 연다. 가이드를 닫은 누름은 판에 넘기지 않는다(손을 뗐다가 다시 눌러야 한다) */
  private resumeAfterTour(): void {
    this.paused = false;
    this.tourWaitMs = 0;
    this.pressed = false;
    this.holding = false;
    this.graceMs = 250;
  }

  /** 하네스용 — 이 판의 상태 */
  get gameState(): ForageGameState { return this.gs; }
  /** 하네스용 — 가이드 없이 바로 시작 */
  devUnpause(): void { this.paused = false; }
  /** 하네스용 — 지금 물결을 쓸게 한다 */
  devWash(): void { if (this.washPeriod > 0) { this.washT = 0; this.washIn = this.washPeriod; } }

  private tick(_time: number, delta: number): void {
    if (!this.active) return;
    const dt = Math.min(50, delta);
    this.lastDtMs = dt;
    this.stepMotes(dt);
    this.stepWash(dt);
    if (this.shakeMs > 0) this.shakeMs -= dt;
    const lk = 1 - Math.exp(-dt / 90);
    this.lightX += (this.lightToX - this.lightX) * lk;
    this.lightY += (this.lightToY - this.lightY) * lk;
    if (this.finished) {
      // 379차 — 끝난 뒤 잠깐(들어 올림 · 달아남)을 보여 주고 닫는다
      this.endMs += dt;
      this.draw();
      if (!this.closing && this.endMs >= this.closeAtMs) { this.closing = true; this.requestClose(); }
      return;
    }
    if (this.paused) {
      this.pressed = false;
      // 278차 — 이 판의 가이드가 떠 있지도 열릴 차례도 아니면 1.5초 뒤 판을 그냥 시작한다(멈춘 채 남지 않게)
      const mine = GuideTour.active?.opts.id;
      if (mine === this.tourId || mine === `${this.tourId}_again`) this.tourWaitMs = 0;
      else if ((this.tourWaitMs += delta) > 1500) this.resumeAfterTour();
      this.draw();
      return;
    }
    if (this.graceMs > 0) {
      this.graceMs -= delta;
      this.pressed = false;
      this.holding = false;
      this.draw();
      return;
    }
    const input: ForageGameInput = { aimX: this.aimX, press: this.pressed, hold: this.holding };
    this.pressed = false;
    const g = this.gs;
    const before = {
      pryHits: g.pry?.hits ?? 0, pryMiss: g.pry?.misses ?? 0, snMiss: g.snatch?.misses ?? 0, snStrike: g.snatch?.strikeMs ?? 0,
      depth: g.dig?.depth ?? 0, flinch: g.dig?.flinch ?? false, prog: g.pull?.progress ?? 0, phase: g.snatch?.phase ?? g.pull?.phase ?? '',
    };
    stepForageGame(this.gs, input, delta, this.rng, this.creature);
    this.stepEffects(before);
    if (this.gs.status !== 'play') this.finish();
    this.draw();
  }

  /** 379차 — 끝: 결과를 먼저 알리고(onEnd) 잠깐 연출한 뒤 닫는다 */
  private finish(): void {
    this.finished = true;
    this.endMs = 0;
    this.closeAtMs = END_SHOW_MS;
    this.onEnd(this.gs);
    const cr = this.geo.creature;
    const cx = cr ? cr.x + cr.w / 2 : BX + BW / 2, cy = cr ? cr.y + cr.h / 2 : this.boardTop + BOARD_H / 2;
    if (this.gs.status === 'won') {
      this.burst(cx, cy, 20, [0xffe28a, 0xffffff, 0xfff2c0], 0.1, 0.24, 0, Math.PI * 2, 0, 2, 520);   // 반짝임
      playSfx('forage_get', { gain: 0.8 });
      // 229차 — 파기에서 이기면 1자형 지렁이가 구멍 밖으로 끌려 나온다
      if (this.wormImg) {
        const wy = this.wormImg.y;
        this.scene.tweens.add({ targets: this.wormImg, y: wy - 70 * S, angle: -70, duration: 520, ease: 'Back.easeOut' });
      }
    } else {
      const why = this.gs.lost;
      if (why === 'torn') this.inkPuff(cx, cy, 14);
      else if (why !== 'clamped') this.burst(cx, cy + 10, 12, this.underwater ? [0xd8eef8, 0xa8d4ea] : [0xd8c8a0, 0xb8a680], 0.06, 0.16, -Math.PI, 0, 0.0005, 2, 380);
      this.closeAtMs = 520;
    }
  }

  /** 379차 — 물결 쓸기 시계 */
  private stepWash(dt: number): void {
    if (this.washPeriod <= 0) return;
    if (this.washT >= 0) {
      this.washT += dt;
      if (this.washT > 1700) this.washT = -1;
      return;
    }
    if (this.paused) return;
    this.washIn -= dt;
    if (this.washIn <= 0) {
      this.washT = 0;
      this.washIn = this.washPeriod * (0.8 + this.rng() * 0.4);
      playSfx('rinse', { gain: 0.45, pitch: 0.7 + this.rng() * 0.15 });
    }
  }

  /** 229차 — 손 도구 스프라이트를 놓는다. `tipTo`는 끝이 향할 방향(단위 벡터). 안 주면 위를 본다 */
  private placeTool(x: number, y: number, tipTo?: { x: number; y: number }, scale = 1): void {
    const tl = this.toolImg;
    if (!tl) return;
    tl.setVisible(true).setPosition(Math.round(x), Math.round(y)).setScale(scale);
    if (tipTo) {
      const deg = Math.atan2(tipTo.y, tipTo.x) * 180 / Math.PI;
      tl.setAngle(TIP_UP[this.toolKey] ? deg + 90 : deg - 90);
    } else tl.setAngle(0);
    this.geo.tool = { x: tl.x - tl.displayWidth / 2, y: tl.y - tl.displayHeight / 2, w: tl.displayWidth, h: tl.displayHeight };
  }

  /** 379차 — 덮치거나 떼어 낼 때 판이 잠깐 흔들린다(생물 · 손 그림만) */
  private jolt(): number {
    return this.shakeMs > 0 ? (this.rng() - 0.5) * 4 * Math.min(1, this.shakeMs / 120) : 0;
  }

  /** 379차 — 이겼을 때 녀석을 들어 올리는 정도(0 ~ 1) */
  private winLift(): number {
    if (!this.finished || this.gs.status !== 'won') return 0;
    const k = Math.min(1, this.endMs / 360);
    return 1 - (1 - k) * (1 - k);
  }

  /** 379차 — 놓쳤을 때 녀석이 흐려지는 정도(1 → 0) */
  private lossFade(): number {
    if (!this.finished || this.gs.status === 'won' || this.gs.lost === 'clamped') return 1;
    return Math.max(0, 1 - this.endMs / 420);
  }

  // ═══════════════════════════════════════════════════
  // 그리기
  // ═══════════════════════════════════════════════════

  private draw(): void {
    const g = this.g;
    g.clear();
    this.gTop.clear();
    this.gWash.clear();
    this.gUi.clear();
    const top = this.boardTop;
    const s = this.gs;
    this.toolImg?.setVisible(false);
    if (s.snatch) this.drawSnatch();
    else if (s.pry) this.drawPry();
    else if (s.dig) this.drawDig();
    else if (s.pull) this.drawPull();
    if (this.img) {
      this.img.setAlpha(this.lossFade());
      const b = this.img;
      this.geo.creature = { x: b.x - this.cw() / 2, y: b.y - this.ch() / 2, w: this.cw(), h: this.ch() };
    }
    if (this.wormImg?.visible) {
      const b = this.wormImg;
      this.geo.creature = { x: b.x - b.displayHeight / 2, y: b.y - b.displayWidth / 2, w: b.displayHeight, h: b.displayWidth };
    }
    this.stepVox();
    this.drawMotes();
    this.drawWater();
    this.drawDark();
    const u = this.gUi;
    u.lineStyle(2, 0x0a1628, 1);
    u.strokeRect(BX, top, BW, BOARD_H);
    // 남은 시간 — 판 위쪽 가는 줄
    const left = Math.max(0, 1 - s.t / s.limitMs);
    u.fillStyle(0x0a1628, 0.8); u.fillRect(BX, top - 7, BW, 4);
    u.fillStyle(left > 0.3 ? 0x9fd0e4 : 0xff9a6a, 1); u.fillRect(BX, top - 7, BW * left, 4);
    this.geo.time = { x: BX, y: top - 8, w: BW, h: 6 };
  }

  /** 379차 — 물빛(얕은 물 판 · 흐르는 빛 무늬)과 물결 쓸기 */
  private drawWater(): void {
    const w = this.gWash, top = this.boardTop, tt = this.gs.t + this.endMs;
    if (this.bedKind === 'water') {   // 바닥 위를 흐르는 빛 무늬
      w.fillStyle(0xe6f8ff, 0.16);
      for (let i = 0; i < 70; i++) {
        const sp = 0.012 + (i % 3) * 0.004;
        const x = BX + ((i * 197 + tt * sp) % BW);
        const y = top + ((i * 113 + Math.sin(tt * 0.0011 + i) * 18 + BOARD_H * 2) % BOARD_H);
        const len = 3 + (i % 4);
        for (let k = 0; k < len; k++) w.fillRect(Math.round(x + k * 2), Math.round(y + Math.sin(k * 0.9 + i) * 2), 2, 2);
      }
    }
    if (this.washT < 0) return;
    const p = this.washT / 1700;
    const env = p < 0.38 ? 1 - Math.pow(1 - p / 0.38, 2) : 0.5 + 0.5 * Math.cos(Math.PI * (p - 0.38) / 0.62);
    const y0 = this.bedKind === 'shore' ? SHORE_ROCK_TOP : 0;
    const span = (BOARD_H - y0) * this.washReach * env;
    if (span < 2) return;
    const under = this.bedKind === 'water';
    const sheet = under ? 0xd8f2ff : 0x8cc8e4;
    for (let x = 0; x < BW; x += 2) {
      const wob = Math.sin(x * 0.019 + this.washT * 0.005) * 9 + Math.sin(x * 0.061 - this.washT * 0.004) * 4 + Math.sin(x * 0.17) * 2;
      const fy = Math.round(Math.max(0, span + wob * Math.min(1, span / 40)));
      if (fy <= 0) continue;
      const X = BX + x, Y0 = top + y0;
      // 물 — 뒤쪽은 옅고 앞쪽 띠는 조금 진하다(물이 바닥을 덮으며 비친다)
      const back = Math.max(0, fy - 26);
      if (back > 0) { w.fillStyle(sheet, under ? 0.06 : 0.13); w.fillRect(X, Y0, 2, back); }
      w.fillStyle(sheet, under ? 0.1 : 0.24); w.fillRect(X, Y0 + back, 2, fy - back);
      // 앞선 거품 — 굵기가 고르지 않은 흰 띠(틈틈이 빈다)
      const hsh = ((x * 2654435761) >>> 0) % 11;
      if (hsh < 8) {
        const th = 2 + (hsh % 3) * 2;
        w.fillStyle(0xffffff, under ? 0.3 : 0.82); w.fillRect(X, Y0 + fy - th, 2, th);
      }
      // 앞선 뒤로 흩어진 거품 방울
      if (hsh === 2 || hsh === 9) { w.fillStyle(0xf2fbff, 0.6); w.fillRect(X, Y0 + fy - 10 - (hsh % 5) * 3, 2, 2); }
      // 물러갈 때 남는 거품 점
      if (p > 0.45 && hsh === 5) { w.fillStyle(0xffffff, 0.55 * (1 - p)); w.fillRect(X, Math.round(Y0 + (BOARD_H - y0) * this.washReach * 0.9 + wob), 2, 2); }
    }
  }

  /** 379차 — 밤 어둠: 빛 원을 빛 자리로 옮기고 판 밖은 잘라 낸다 */
  private drawDark(): void {
    const d = this.dark;
    if (!d) return;
    const ix = Math.round(this.lightX - BW), iy = Math.round(this.lightY - BOARD_H);
    d.setPosition(ix, iy);
    d.setCrop(BX - ix, this.boardTop - iy, BW, BOARD_H);
  }

  private setLight(x: number, y: number): void { this.lightToX = x; this.lightToY = y; }

  /** 지금 보이는 몸 크기(px) — 3D면 비춘 몸 상자, 옛 그림이면 그림 크기 */
  private cw(): number { return this.vox ? this.dispW : (this.img?.displayWidth ?? 0); }
  private ch(): number { return this.vox ? this.dispH : (this.img?.displayHeight ?? 0); }

  /** 409 D — 복셀 3D 생물 띄우기(three는 필요할 때 싣는다 · 실패하면 옛 그림) */
  private async bootVox(kind: ForageGameKind): Promise<void> {
    try {
      const [THREE, mod] = await Promise.all([import('three'), import('../fp3d/boardCreature3d.mjs')]);
      if (!this.active || !this.img) return;
      const view = kind === 'pry' ? 'side' : kind === 'dig' ? 'section' : 'top';
      const api = mod.createBoardCreature({
        THREE: THREE as unknown, artOf: textureArtReader(this.scene), view, upright: kind === 'dig',
        spec: { id: this.creature.id, artKey: `forage_${this.creature.id}` },
      });
      if (!api) return;
      this.vox = api;
      this.voxKey = `forage_vox_${Math.floor(Math.random() * 1e9)}`;
      // 파기 판의 1자형 지렁이 그림은 3D 갯지렁이가 맡는다
      if (this.wormImg) { this.wormImg.destroy(); this.wormImg = null; this.img.setVisible(true); this.voxBoost = 2; }
      this.draw();
    } catch {
      this.vox = null;   // WebGL을 못 쓰면 옛 그림 그대로
    }
  }

  /** 409 D — 판 상태 → 3D 몸 동작 · 한 틀 그리고 텍스처에 옮긴다 */
  private stepVox(): void {
    const v = this.vox, img = this.img;
    if (!v || !img || this.voxLong <= 0) return;
    const s = this.gs, id = this.creature.id;
    const won = this.finished && s.status === 'won';
    let walk = 0, startle = 0, held = won, open = 1, face = 0, threat = 0, dxPx = 0;
    if (s.snatch) {
      const n = s.snatch;
      const moving = n.phase === 'dash' || n.phase === 'bolt';
      walk = moving ? 1 : 0.15;
      startle = n.phase === 'tell' ? 1 : Math.min(1, n.alarm);
      const dir = moving || n.phase === 'tell' ? n.dir : this.lastFaceRight ? 1 : -1;
      // 게는 옆으로 걷는다(앞이 우리를 본다) · 나머지는 가는 쪽을 본다
      face = v.creature.sideways ? 0 : (dir > 0 ? Math.PI / 2 : -Math.PI / 2);
      threat = (n.handX > n.x ? 0 : Math.PI) - face;
      if (this.voxPrev && !this.finished) dxPx = this.voxAt.x - this.voxPrev.x;
    } else if (s.pry) {
      const p = s.pry;
      startle = p.flash ? 1 : 0;
      open = 1 - p.hits / Math.max(1, p.need);
      face = id === 'capitulum_mitella' ? 0 : Math.PI / 2;
    } else if (s.dig) {
      walk = 0.3; startle = s.dig.flinch ? 1 : 0; face = 0;
    } else if (s.pull) {
      startle = s.pull.phase === 'calm' ? 0 : 1; held = held || this.holding; face = 0;
    }
    this.voxPrev = { ...this.voxAt };
    const scene0 = this.scene;
    const drew = v.step(this.lastDtMs / 1000, { longPx: this.voxLong, dxPx, face, walk, startle, held, open, threat });
    if (!drew && scene0.textures.exists(this.voxKey)) return;   // 12fps — 새로 찍은 틀에만 옮긴다
    const e = v.extent();
    this.dispW = e.w; this.dispH = e.h;
    const scene = this.scene;
    if (v.size !== this.voxSize || !scene.textures.exists(this.voxKey)) {
      if (scene.textures.exists(this.voxKey)) scene.textures.remove(this.voxKey);
      scene.textures.createCanvas(this.voxKey, v.size, v.size);
      this.voxSize = v.size;
      img.setTexture(this.voxKey);
    }
    const tex = scene.textures.get(this.voxKey) as Phaser.Textures.CanvasTexture;
    const ctx = tex.getContext();
    ctx.clearRect(0, 0, v.size, v.size);
    ctx.drawImage(v.canvas, 0, 0);
    tex.refresh();
  }

  private setCreature(x: number, y: number, scale: number, tint?: number, angle = 0, faceRight?: boolean): void {
    if (!this.img) {
      this.g.fillStyle(tint ?? 0xc8b898, 1);
      this.g.fillEllipse(x, y, 30 * scale / 3, 22 * scale / 3);
      return;
    }
    // 도트가 뭉개지지 않게 1배 이상이면 0.5 단위로 맞춘다(379차 — 판 배율 S를 곱한 뒤)
    const k = scale * this.imgBase * this.sizeMul * S;
    if (this.vox) {
      // 409 D — 3D 생물: 긴 변만 넘기고 1px 그대로(늘리지 않는다) · 방향은 3D 몸이 돈다(뒤집지 않는다)
      this.voxLong = Math.max(this.frameW, this.frameH) * k * this.voxBoost;
      this.voxAt = { x: Math.round(x), y: Math.round(y) };
      this.img.setPosition(this.voxAt.x, this.voxAt.y).setScale(1).setFlipX(false).setAngle(this.gs.snatch ? 0 : angle);
      if (tint !== undefined) this.img.setTint(tint); else this.img.clearTint();
      return;
    }
    const ks = this.pixelArt ? Math.max(2 * S, Math.min(3 * S, Math.round(k))) : k >= 1 ? Math.round(k * 2) / 2 : k;
    this.img.setPosition(Math.round(x), Math.round(y)).setScale(ks).setAngle(angle);
    if (this.boardArt) this.img.setFlipX(faceRight === true);   // 판 그림은 머리가 왼쪽 — 오른쪽으로 달리면 뒤집는다
    if (tint !== undefined) this.img.setTint(tint); else this.img.clearTint();
  }

  /** 379차 — 녀석 발밑 그림자(바닥에 붙어 보이게) */
  private footShadow(x: number, y: number, w: number, a = 0.3): void {
    this.g.fillStyle(0x000000, a);
    this.g.fillEllipse(x, y, w, Math.max(6, w * 0.22));
  }

  private drawSnatch(): void {
    const n = this.gs.snatch!;
    const g = this.g, u = this.gUi;
    const top = this.boardTop;
    const cy = top + BOARD_H * 0.58;
    // 바위 틈(양 끝) — 숨을 구멍
    if (n.holes) {
      for (const hx of [BX + 22, BX + BW - 22]) {
        g.fillStyle(0x07121c, 0.95); g.fillEllipse(hx, cy, 52, 120);
        g.fillStyle(0x000000, 0.6); g.fillEllipse(hx, cy + 6, 34, 92);
      }
    }
    const tt = this.gs.t;
    const cx = BX + n.x * BW + this.jolt();
    const moving = n.phase === 'dash' || n.phase === 'bolt';
    const shake = n.phase === 'tell' ? Math.sin(tt * 0.09) * 3 * S : 0;
    // 기는 걸음 — 달릴 땐 통통 튀고, 쉴 땐 숨 쉬듯 오르내린다
    const bob = moving ? -Math.abs(Math.sin(tt * 0.045)) * 3 * S : Math.sin(tt * 0.004) * S;
    const lift = this.winLift() * 70 * S;
    // 움찔 — 튈 쪽 반대로 모래가 튄다(예고)
    if (n.phase === 'tell') {
      g.lineStyle(2, 0xe8e2c8, 0.8);
      for (let k = 0; k < 3; k++) g.lineBetween(cx - n.dir * (36 + k * 10), cy + 16 - k * 12, cx - n.dir * (52 + k * 12), cy + 8 - k * 14);
    }
    const alarmTint = n.alarm > 0.05 ? Phaser.Display.Color.GetColor(255, Math.round(255 - n.alarm * 140), Math.round(255 - n.alarm * 140)) : undefined;
    const face = n.phase === 'tell' || moving ? n.dir > 0 : this.lastFaceRight;
    const scuttle = moving && this.boardArt ? Math.sin(tt * 0.06) * 4 : 0;
    this.setCreature(cx + shake, cy + bob - lift, 3, alarmTint, (moving && !this.boardArt ? n.dir * 8 : 0) + scuttle, face);
    if (n.phase === 'tell' || moving) this.lastFaceRight = n.dir > 0;
    const cw = this.img ? this.cw() : 60, ch = this.img ? this.ch() : 40;
    this.footShadow(cx, cy + ch * 0.42 + 4, cw * (0.9 - this.winLift() * 0.4), 0.28);
    // 손 — 잡히는 반경 고리 · 덮치는 중이면 그림자가 줄어든다. 손 그림은 고리 위에서 따라온다(229차)
    const hx = BX + n.handX * BW + this.jolt();
    const r = n.catchR * BW;
    u.lineStyle(2, 0xffffff, 0.85);
    u.strokeCircle(hx, cy, r);
    let hoverK = 1, handY = cy - 10 * S;
    if (n.strikeMs > 0) {
      const k = n.strikeMs / Math.max(1, n.strikeTotalMs);
      hoverK = 1 - k * 0.25;
      handY = cy - 10 * S - k * 26 * S;   // 위에서 내려온다
      this.gTop.fillStyle(0x000000, 0.3);
      this.gTop.fillCircle(hx, cy, r * (1 + k * 2.2));
      u.lineStyle(3, 0xffe28a, 0.9);
      u.strokeCircle(hx, cy, r * (1 + k * 2.2));
    } else if (!this.finished) handY += Math.sin(tt * 0.006) * 2;   // 노리는 손이 살짝 떠 있다
    if (this.finished && this.gs.status === 'won') handY = cy - 10 * S - this.winLift() * 70 * S;
    this.placeTool(hx, handY, undefined, hoverK);
    this.geo.hand = { x: hx - r - 4, y: cy - r - 4, w: r * 2 + 8, h: r * 2 + 8 };
    this.setLight(hx, cy);
    // 놓친 횟수 — 손 위 점
    for (let i = 0; i < n.misses; i++) { u.fillStyle(0xff6a5a, 1); u.fillCircle(hx - 16 + i * 16, cy - r - 20, 5); }
  }

  /**
   * 떼기 — 옆에서 본 바위 위의 껍데기. 껍데기 앞쪽 가장자리(아래 반원)를 따라 집게 끝(맨손이면 손끝)이 오가고,
   * 껍데기가 살짝 들린 틈이 초록 호로 보인다. 끝이 틈에 닿을 때 누르면 비집어 들어간다.
   */
  private drawPry(): void {
    const p = this.gs.pry!;
    const g = this.g;
    const top = this.boardTop;
    const flash = p.flash;
    // 293차 — 바위는 판 아래쪽(옆에서 본 물가 — 위 하늘 · 바다) · 그림은 바위 안에 들어가게 크기를 맞춘다
    const cx = BX + BW / 2 + this.jolt(), cy = top + 236;
    let k = 8.4;
    if (this.img) {
      const raw = k * this.imgBase * this.sizeMul * S;
      const fit = Math.min(1, 220 / Math.max(1, this.frameH * raw), (BW - 300) / Math.max(1, this.frameW * raw));
      k *= fit;
    }
    // 껍데기 — 맞힐수록 조금씩 들린다 · 이기면 바위에서 떨어져 들린다
    const liftK = p.hits / Math.max(1, p.need);
    const lift = this.winLift() * 60 * S;
    const tilt = this.winLift() * -14 + (flash?.kind === 'miss' ? Math.sin(this.gs.t * 0.08) * 2 : 0);
    this.setCreature(cx, cy - liftK * 4 - lift, k * (flash?.kind === 'miss' ? 0.97 : 1), flash?.kind === 'miss' ? 0xff9a8a : undefined, tilt);
    // 가장자리 길은 **그림 크기**에서 잰다. 길 · 틈 · 집게는 그림 위 층(어둠 위 — 밤에도 틈이 보인다)
    const a = this.img ? this.cw() / 2 + 10 * S : 74 * S, b = this.img ? this.ch() / 2 + 8 * S : 54 * S, ry = cy;
    g.fillStyle(0x000000, 0.22); g.fillEllipse(cx, cy + 10 + liftK * 8, a * 2, b * 1.6);
    if (this.finished && this.gs.status === 'won') return;
    const gt = this.gUi;
    // 가장자리 앞쪽 반원 — 각도 θ = π(1 − 바늘) (왼쪽 → 아래 → 오른쪽)
    const at = (v: number): { x: number; y: number; nx: number; ny: number } => {
      const th = Math.PI * (1 - Math.max(0, Math.min(1, v)));
      const x = cx + a * Math.cos(th), y = ry + b * Math.sin(th);
      const nx = b * Math.cos(th), ny = a * Math.sin(th), l = Math.hypot(nx, ny) || 1;
      return { x, y, nx: nx / l, ny: ny / l };
    };
    const arc = (v0: number, v1: number, w: number, color: number, alpha = 1): void => {
      gt.lineStyle(w, color, alpha);
      gt.beginPath();
      const n = 36;
      for (let i = 0; i <= n; i++) { const q = at(v0 + (v1 - v0) * (i / n)); if (i === 0) gt.moveTo(q.x, q.y); else gt.lineTo(q.x, q.y); }
      gt.strokePath();
    };
    arc(0, 1, 4, 0xe8d8b8, 0.55);                                   // 가장자리 길
    arc(p.zoneC - p.zoneW / 2, p.zoneC + p.zoneW / 2, 22, 0x0a0e14); // 들린 틈(어둠)
    arc(p.zoneC - p.zoneW / 2, p.zoneC + p.zoneW / 2, 10, flash?.kind === 'hit' ? 0xffffff : cv(0x4af2a1));
    const zc = at(p.zoneC);
    this.geo.gap = { x: zc.x - 26, y: zc.y - 18, w: 52, h: 36 };
    // 집게 끝(또는 손끝) — 바깥에서 가장자리로 들이댄다(끝이 껍데기 쪽을 본다)
    const q = at(p.needle);
    const into = { x: -q.nx, y: -q.ny };
    this.placeTool(q.x + q.nx * 52, q.y + q.ny * 52, into, 1);
    this.setLight(q.x, q.y);
    this.pryTip = { x: q.x, y: q.y };
    gt.fillStyle(0x000000, 0.25); gt.fillCircle(q.x + q.nx * 10, q.y + q.ny * 10, 9);
    if (flash) {
      gt.lineStyle(3, cv(flash.kind === 'hit' ? 0x4af2a1 : 0xff6a5a), 1);
      gt.strokeCircle(q.x, q.y, 14 + (1 - flash.ms / 320) * 18);
      // 251차 — 「모양으로도 표시」: 헛짚으면 고리 안에 X
      if (flash.kind !== 'hit' && shapeCuesOn()) {
        gt.lineStyle(3, 0xffffff, 1);
        gt.lineBetween(q.x - 9, q.y - 9, q.x + 9, q.y + 9); gt.lineBetween(q.x + 9, q.y - 9, q.x - 9, q.y + 9);
      }
    }
    // 비집을 횟수 — 판 왼쪽 아래
    const ux = this.gUi;
    for (let i = 0; i < p.need; i++) {
      const x = BX + 36 + i * 34, y = top + BOARD_H - 32;
      ux.lineStyle(3, 0xffe28a, 1); ux.strokeCircle(x, y, 11);
      if (i < p.hits) { ux.fillStyle(0xffe28a, 1); ux.fillCircle(x, y, 7); }
    }
    this.geo.count = { x: BX + 20, y: top + BOARD_H - 48, w: p.need * 34, h: 32 };
  }

  private drawDig(): void {
    const d = this.gs.dig!;
    const g = this.g, u = this.gUi;
    const top = this.boardTop;
    const mid = BX + BW / 2;
    const surf = top + 16, span = BOARD_H - 32;
    // 바닥 단면은 구운 그림. 판 구멍만 여기서 — 가장자리는 파낸 모래가 쌓인다
    const depthPx = span * d.depth;
    const hw = 36;
    g.fillStyle(0x2a2218, 1); g.fillRect(mid - hw, surf, hw * 2, depthPx);
    g.fillStyle(0x1a140c, 0.6); g.fillRect(mid - hw, surf, 8, depthPx); g.fillRect(mid + hw - 8, surf, 8, depthPx);
    // 구멍 바닥의 젖은 빛 · 벽에 남은 갈퀴 자국
    if (depthPx > 4) {
      g.fillStyle(0x4a3e2c, 1); g.fillRect(mid - hw + 8, surf + depthPx - 4, hw * 2 - 16, 4);
      g.fillStyle(0x3a3020, 0.8);
      for (let yy = 12; yy < depthPx - 6; yy += 18) g.fillRect(mid - hw + 10, surf + yy, hw * 2 - 20, 2);
    }
    if (depthPx > 10) {   // 파낸 흙 둔덕(깊을수록 높다)
      const mound = Math.min(22, 6 + depthPx * 0.08);
      g.fillStyle(0xb8a680, 1);
      g.fillEllipse(mid - hw - 34, surf + 2, 64, mound); g.fillEllipse(mid + hw + 34, surf + 2, 64, mound);
      g.fillStyle(0x96825e, 1);
      g.fillEllipse(mid - hw - 30, surf + 5, 44, mound * 0.5); g.fillEllipse(mid + hw + 30, surf + 5, 44, mound * 0.5);
    }
    this.geo.hole = { x: mid - hw, y: surf, w: hw * 2, h: Math.max(20, depthPx) };
    // 녀석 — 293차: 그림 **윗변**을 「도구 끝이 닿는 선」(녀석 깊이 − reach)에 둔다. 구멍 바닥이 그 선에 닿는 순간 = 잡힘
    const lineY = (v: number): number => surf + span * Math.max(0, Math.min(1, v));
    const reachY = lineY(d.prey - d.reach);
    const wig = Math.sin(this.gs.t * (d.flinch ? 0.05 : 0.012)) * (d.flinch ? 6 : 3) * S;
    if (this.wormImg && !this.finished) {
      const half = this.wormImg.displayWidth / 2;   // 세워 둔 그림(−90°)의 세로 반
      const wy = Math.min(reachY + half, top + BOARD_H - 8 - half);
      this.wormImg.setPosition(Math.round(mid + wig * 0.5), Math.round(wy)).setAngle(-90 + (d.flinch ? wig : wig * 0.3));
      if (d.flinch) this.wormImg.setTint(0xffb0a0); else this.wormImg.clearTint();
    } else if (!this.wormImg) {
      const half = this.img ? Math.max(16, (this.vox ? this.ch() : this.frameH * 2.6 * this.imgBase * this.sizeMul * S) / 2) : 20;
      const wy = Math.min(reachY + half, top + BOARD_H - 8 - half);
      const lift = this.winLift() * Math.max(0, wy - surf + 30);
      this.setCreature(mid + wig, wy - lift, 2.6, d.flinch ? 0xffb0a0 : undefined, d.flinch ? wig * 1.5 : 0);
    }
    // 갈퀴(손) — 끝이 구멍 바닥에 온다(끝이 아래) · 누르고 있으면 흔들린다
    const holeBottom = Math.min(surf + depthPx, top + BOARD_H - 12);
    if (!this.finished) {
      const bob = this.holding && !this.paused ? Math.sin(this.gs.t * 0.03) * 4 * S : 0;
      const th = this.toolImg ? this.toolImg.displayHeight : 96;
      this.placeTool(mid + 4, Math.max(top + th * 0.4, holeBottom - th * 0.42) + bob, { x: 0, y: 1 }, 1);
    }
    this.setLight(mid, Math.max(top + 60, holeBottom - 20));
    // 소란 막대(오른쪽)
    const bw = 28, mx = BX + BW - 64, mh = BOARD_H - 48, my = top + 24;
    u.fillStyle(0x0a1628, 0.9); u.fillRect(mx, my, bw, mh);
    const col = Phaser.Display.Color.Interpolate.ColorWithColor(
      Phaser.Display.Color.ValueToColor(cv(0x4af2a1)), Phaser.Display.Color.ValueToColor(cv(0xff5a4a)), 100, Math.round(d.noise * 100));
    u.fillStyle(Phaser.Display.Color.GetColor(col.r, col.g, col.b), 1);
    u.fillRect(mx, my + mh * (1 - d.noise), bw, mh * d.noise);
    // 251차 — 「모양으로도 표시」: 녀석이 움찔하는 소란 문턱에 눈금 · 넘은 부분 빗금
    if (shapeCuesOn()) {
      const ty = my + mh * (1 - d.calm);
      if (d.noise > d.calm) drawHatch(u, mx, my + mh * (1 - d.noise), bw, mh * (d.noise - d.calm), 0x101418, 0.85, 5);
      u.lineStyle(3, 0xffffff, 0.95); u.lineBetween(mx - 6, ty, mx + bw + 6, ty);
    }
    u.lineStyle(2, 0x2a5a8a, 1); u.strokeRect(mx, my, bw, mh);
    this.geo.noise = { x: mx, y: my, w: bw, h: mh };
  }

  private drawPull(): void {
    const p = this.gs.pull!;
    const g = this.g, u = this.gUi;
    const top = this.boardTop;
    const mid = BX + BW / 2;
    // 바위 틈은 구운 그림. 녀석은 틈 가운데에서 끌려 올라온다 · 손은 그 위에서 당긴다
    const prog = Math.max(0, Math.min(1, p.progress));
    const oy = top + 200 - prog * 140 - this.winLift() * 60 * S;
    const puff = p.phase === 'tell' ? 1.18 : 1;
    const shake = p.phase === 'surge' ? Math.sin(this.gs.t * 0.1) * 4 * S : 0;
    const sway = Math.sin(this.gs.t * 0.005) * 4;   // 다리가 흐느적거린다
    this.setCreature(mid + shake, oy, 3 * puff, p.phase === 'calm' ? undefined : 0xff7a6a, sway);
    const pullK = this.holding && !this.paused ? 1 : 0;
    if (!(this.finished && this.gs.status !== 'won')) this.placeTool(mid + 68 + shake * 0.5, oy - 52 - pullK * 12, { x: -0.5, y: 1 }, 1);
    this.setLight(mid, oy);
    if (p.phase === 'surge') {   // 먹물 기운 — 틈 위로 번진다
      g.fillStyle(0x0a0a14, 0.35); g.fillEllipse(mid, oy + 20, 180, 72);
    }
    // 긴장 막대 — 밝은 칸 = 끌려 나오는 범위
    const by = top + 290, bw = BW - 200, bx = BX + 100, bh = 22;
    u.fillStyle(0x0a1628, 0.9); u.fillRect(bx, by, bw, bh);
    u.fillStyle(cv(0x4af2a1), 0.35); u.fillRect(bx + bw * 0.3, by, bw * 0.55, bh);
    u.fillStyle(cv(0xff5a4a), 0.4); u.fillRect(bx + bw * 0.85, by, bw * 0.15, bh);
    // 251차 — 「모양으로도 표시」: 위험 칸 빗금 · 끌려 나오는 범위 경계 눈금
    drawHatch(u, bx + bw * 0.85, by, bw * 0.15, bh, 0xffffff, 0.6, 6);
    if (shapeCuesOn()) {
      u.lineStyle(3, 0xffffff, 0.9);
      for (const k of [0.3, 0.85]) u.lineBetween(bx + bw * k, by - 4, bx + bw * k, by + bh + 4);
    }
    const tx = bx + Math.min(1, p.tension) * bw;
    u.fillStyle(0xffffff, 1); u.fillRect(tx - 3, by - 7, 6, bh + 14);
    u.lineStyle(2, 0x2a5a8a, 1); u.strokeRect(bx, by, bw, bh);
    this.geo.tension = { x: bx, y: by, w: bw, h: bh };
    // 끌어낸 정도 — 가는 막대
    u.fillStyle(0x0a1628, 0.9); u.fillRect(bx, by + bh + 12, bw, 8);
    u.fillStyle(0xffe28a, 1); u.fillRect(bx, by + bh + 12, bw * prog, 8);
    this.geo.progress = { x: bx, y: by + bh + 12, w: bw, h: 8 };
  }
}
