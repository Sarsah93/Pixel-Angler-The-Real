/**
 * @file GuideTour.ts
 * @description 기능창 단계별 체험 가이드 (188차 — 사용자 지시 "기능을 텍스트로 표시하지 말고, USE CASE 시나리오로 한 번씩 써 보게 하라")
 *
 * 창을 **처음** 열면 말풍선이 그 창의 구성 요소 옆에 하나씩 뜬다.
 *  - 말풍선 문장은 **타이핑되듯** 한 글자씩 나온다(말풍선 클릭 · Enter = 바로 다 보기).
 *  - 설명할 자리는 **하이라이트**(주변을 어둡게 + 깜빡이는 금색 테두리)로 짚는다.
 *  - 단계는 두 종류다.
 *    ① 설명 단계 — [다음]을 눌러 넘어간다.
 *    ② 체험 단계 — `wait()`가 참이 될 때까지(유저가 그 기능을 **직접 써 볼 때까지**) 기다린다.
 *  - 가이드가 떠 있는 동안 **허용한 자리(`allow`) 밖의 입력은 막는다** — 화면 전체를 덮는 방패를
 *    허용 사각형만 뚫어 깐다. 키보드는 각 씬이 `GuideTour.blocksKey()`로 거른다.
 *  - 끝나면 세이브 플래그 `tour.<id>`를 켠다 — 다시 뜨지 않는다(다시 보기는 도움말 라이브러리 · 설정).
 *
 * 219차 — **창과 겹치지 않는다**(사용자 지적: 라디오 창 위에 말풍선 · 금색 테두리가 올라탔다).
 *  - 씬에 열린 창(`DraggablePanel` 전부 + 씬이 `setOccluders`로 알린 메뉴 등)을 매 프레임 본다.
 *  - 말풍선이 창에 걸리면 창 옆 · 화면 귀퉁이로 비키고, 자리가 없으면 창이 닫힐 때까지 숨는다.
 *  - 짚는 대상이 창에 가려지면 금색 테두리를 그리지 않는다(창보다 앞에 테두리가 뜨지 않게).
 *  - 가이드가 짚는 그 창(대상 · 기준이 그 창 안)은 가림 목록에서 뺀다.
 * 219차 — **가이드 밖 행동 막기**(사용자 지시: 가이드대로 하지 않고 고양이를 만지는 등 다른 행동을 못 하게 유도):
 *  - 단계에 `focus`(허용 행동 id 목록)를 두면, 씬은 행동 전에 `GuideTour.allows(id)`를 묻고
 *    거절이면 `GuideTour.nudge()` — 말풍선이 흔들리며 지금 할 일을 다시 보여 준다.
 *
 * 385 — **손 · 연결선 · 건너뛰기 · 혼잣말**(사용자 지시 — Gapday 가이드 규칙 · 「흰 장갑 픽셀 손으로 바로」 · 「주인공 혼잣말」):
 *  - 흰 장갑 손(`GuideHand`)이 할 일을 **해 보인다** — 누르기 · 두 번 · 끌기(`dragTo`) · 휠 · 우클릭 · 올려두기.
 *    단계에 `gesture`가 없으면 글과 대기 조건에서 고른다(`gestureFor`). 대상이 바뀌면 손이 미끄러져 옮겨 간다.
 *  - 해내면 대상 둘레에 반짝 터짐 · `result`가 있으면 결과 숫자(「+3」)가 떠오른다.
 *  - 말풍선이 대상에서 떨어져 앉으면(창을 비켜 섰을 때) 점선 연결선이 둘을 잇는다.
 *  - 「건너뛰기 [ESC]」는 막는 단계마다 말풍선 아래에 늘 있다(본 것으로 친다).
 *  - 짧은 말의 `[F]` · `[Space]` 같은 키는 글자 대신 **키캡 그림**으로.
 *  - 말은 주인공의 혼잣말 투다 — 「누르기」 같은 명령형 낱말은 「눌러 보자」로(`VOICE` — 한국어일 때만). 초상 · 이름은 달지 않는다(사용자 — 대화하는 가이드 봇이 아니다).
 * ⚠ 헤드리스(하네스)에서는 `scene.time` 타이머가 돌지 않는다(verify-render 스킬) —
 *   타이핑·폴링은 씬 `update` 이벤트로 돈다. 하네스는 `GuideTour.active.finish()`로 건너뛸 수 있다.
 */

import Phaser from 'phaser';
import { paintBrassPlate } from './HudPanelStyle.js';
import { UI, UI_TEXT } from './UiTheme.js';
import { GAME_WIDTH, GAME_HEIGHT } from '../PhaserConfig.js';
import { GameState } from '../store/GameState.js';
import { GUIDE_VOICE } from '@tra/core';
import { VoiceTyper } from '../audio/Voice.js';
import { DraggablePanel } from './DraggablePanel.js';
import { GuideHand, burst, floatResult, type GuideGesture } from './GuideHand.js';
import { getLocale, t } from '../i18n/I18n.js';

export type TourRect = Phaser.Geom.Rectangle;

export interface TourStep {
  /** 말풍선 문장 (한국어 원문 — `t()`로 번역) */
  text: string;
  /** 짚을 자리 (화면 좌표) — 창이 움직일 수 있으니 매 프레임 다시 묻는다 */
  target?: () => TourRect | null | undefined;
  /** 체험 단계 — 참이 되면 다음으로. 없으면 [다음] 버튼 */
  wait?: () => boolean;
  /** 입력을 허용할 자리. 기본 = 체험 단계면 target, 설명 단계면 없음 */
  allow?: () => (TourRect | null | undefined)[];
  /** 이 단계에서 허용할 키 (KeyboardEvent.code — 'KeyI' · 'Escape' …) */
  allowKeys?: string[];
  /** 해당 없으면 건너뛴다 (예: 빈 가방이면 드래그 체험 생략) */
  skipIf?: () => boolean;
  /** 단계에 들어설 때 한 번 */
  onEnter?: () => void;
  /**
   * 세상 안에서 직접 해 보는 단계 (걷기·뛰기·[F]) — 화면을 어둡게 하지 않고 입력도 막지 않는다.
   * 말풍선과 금색 테두리만 띄운다. 키 입력은 그대로 씬에 간다.
   */
  passive?: boolean;
  /**
   * 191차 — 말풍선을 기준 사각형의 어느 쪽에 붙일지. 'auto' = 짚는 대상이 화면 중심의 왼쪽이면 왼쪽.
   * 기본은 오른쪽이 들어가면 오른쪽.
   */
  side?: 'left' | 'right' | 'auto';
  /** 191차 — 말풍선 세로 위치를 이 사각형 가운데에 맞춘다(짚는 대상과 다를 때 — 예: 우클릭 메뉴를 짚되 아이템 높이에) */
  alignTo?: () => TourRect | null | undefined;
  /**
   * 191차 — 짚는 대상이 없을 때 말풍선 위쪽 y (없으면 화면 세로 가운데).
   * 274차 — 함수면 매 프레임 다시 묻는다(인자 = 글을 다 찍었을 때의 말풍선 높이). 프롤로그 코치가 HUD 왼쪽 기둥 아래에 선다.
   */
  dockY?: number | ((finalH: number) => number);
  /**
   * 219차 — 이 단계에서 허용하는 세상 행동 id(씬이 정한다 — 예: 집 'sofa' · 'stand' · 'father_box').
   * 없으면 막지 않는다. 빈 배열이면 세상 행동을 전부 막는다(걷기는 행동이 아니다).
   */
  focus?: string[];
  /**
   * 229차 — 말풍선 위쪽에 넣는 그림(글자만으로 설명하지 않는다). 폭은 말풍선 안쪽(272)에 맞추고
   * 높이는 `pictureH`(기본 76). 단계가 바뀌면 파괴된다.
   */
  picture?: () => Phaser.GameObjects.Container | null;
  pictureH?: number;
  /** 385 — 손 동작(없으면 `gestureFor`가 글 · 대기 조건으로 고른다) */
  gesture?: GuideGesture;
  /** 385 — 끌기 동작의 놓을 자리 */
  dragTo?: () => TourRect | null | undefined;
  /** 385 — 해냈을 때 대상 위로 떠오르는 결과 숫자(「+3」) */
  result?: () => string | null;
  /** 385 — 대상 안에서 한 번 더 짚을 칸(작은 테 — 「이 창의 이 칸」) */
  inner?: () => TourRect | null | undefined;
  /** 385 — 대상과 굵은 점선으로 이을 다른 자리(창의 칸 ↔ 세상의 그것) */
  linkTo?: () => TourRect | null | undefined;
}

/** 278차 — 요청 선택: `preempt` = 떠 있는 세상 안 말풍선을 밀어낸다 · `force` = 안내 말풍선을 꺼 둬도 연다(사용자가 직접 부른 다시 보기) */
export interface TourRequestOpts {
  preempt?: boolean;
  force?: boolean;
}

export interface TourOptions {
  /** 세이브 플래그 키 `tour.<id>` */
  id: string;
  steps: TourStep[];
  /** 말풍선을 좌·우에 붙일 기준(보통 창 외곽). 없으면 단계 target 기준 */
  anchor?: () => TourRect | null | undefined;
  /** 창이 닫혔는지 등 — 거짓이면 가이드를 접는다(플래그는 켜지 않는다 — 다음에 다시 뜬다) */
  alive?: () => boolean;
  onDone?: () => void;
  /** 191차 — 끝나도 `tour.<id>` 플래그를 남기지 않는다(프롤로그 코치처럼 상태로 판정하는 일회성 말풍선) */
  ephemeral?: boolean;
}

const BUBBLE_W = 320;
const PAD = 14;
const TYPE_MS = 26;
const DEPTH = 1400;
const FONT = '"Noto Sans KR", sans-serif';
/** 385 — 주인공 혼잣말 — 명령형 낱말을 혼잣말로(한국어일 때만 · 번역 키는 원문 그대로) */
const VOICE: Record<string, string> = {
  '누르기': '눌러 보자', '끌기': '끌어 보자', '휠 굴리기': '휠을 굴려 보자', '우클릭': '우클릭해 보자',
  '마우스 올리기': '마우스를 올려 보자', '닫기': '닫아 두자', '탭을 눌러 보세요': '탭을 눌러 보자', '끌어서 조절': '끌어서 맞춰 보자',
  '두 번 누르기': '두 번 눌러 보자', '열기': '열어 보자', '고르기': '골라 보자',
};
const voiced = (s: string): string => (getLocale() === 'ko' ? s.split('\n').map((l) => VOICE[l] ?? l).join('\n') : s);
/** 385 — 키캡 토큰 `[F]` · `[Space]` · `[ESC]`(8자 이하) */
const KEY_TOKEN = /\[([^\]\s]{1,8})\]/g;

/** 이미 본 가이드인가 */
/** 컨테이너 자식을 화면에 고정 — 카메라가 움직여도 말풍선 안 그림 · 글이 따라오지 않게 */
const pinChild = (o: Phaser.GameObjects.GameObject): void => {
  (o as Phaser.GameObjects.GameObject & { setScrollFactor?: (v: number) => void }).setScrollFactor?.(0);
};

export function tourSeen(id: string): boolean {
  return GameState.getFlag(`tour.${id}`);
}

/**
 * 277차 — 안내 말풍선 켜고 끄기(설정 「화면」 탭 · 사용자 지시 「테스트해야 하는데, 계속 떠서 방해돼」).
 * 끄면 새 가이드 요청을 받지 않고, 떠 있던 말풍선과 기다리던 요청도 닫는다 — **본 것으로 치지 않는다**
 * (다시 켜면 그 창 · 그 자리에서 다시 뜬다). 부팅 때 `game.ts`가 설정값으로 한 번 넣는다.
 */
let guideTipsOn = true;
export function guideTipsEnabled(): boolean { return guideTipsOn; }
export function setGuideTipsEnabled(on: boolean): void {
  guideTipsOn = on;
  if (!on) GuideTour.dismissAll();
}

/** 처음이면 가이드를 띄운다 — 다른 가이드가 진행 중이면 끝난 뒤 이어서 */
export function maybeStartTour(scene: Phaser.Scene, build: () => TourOptions | null): void {
  GuideTour.request(scene, build);
}

export class GuideTour {
  /** 지금 떠 있는 가이드 (씬과 무관하게 하나뿐) */
  static active: GuideTour | null = null;
  private static queue: { scene: Phaser.Scene; build: () => TourOptions | null; opt?: TourRequestOpts }[] = [];
  /** 다음 프레임에 열기로 한 요청 수 (request ~ 첫 update 사이) */
  private static pending = 0;

  /** 가이드가 떠 있거나 열릴 차례를 기다리는 중인가 — 프롤로그 코치는 이때 끼어들지 않는다 */
  static get busy(): boolean {
    return !!GuideTour.active || GuideTour.queue.length > 0 || GuideTour.pending > 0;
  }

  /**
   * 191차 — 세상(이동·상호작용)을 멈춰야 하는가. 세상 안 체험 단계(passive — 걷기·프롤로그 코치)는 멈추지 않는다.
   * 필드의 `uiBlocked`가 `GuideTour.active`만 보면 코치 말풍선이 떠 있는 동안 캐릭터가 얼어붙는다.
   */
  static get blocking(): boolean {
    const a = GuideTour.active;
    if (!a) return false;
    return !a.opts.steps[a.index]?.passive;
  }

  /** 219차 — 씬별 「창」 사각형 공급자(DraggablePanel이 아닌 메뉴 · 대화 상자 등) */
  private static occluderFns = new Map<Phaser.Scene, () => (TourRect | null | undefined)[]>();

  /** 219차 — 씬이 DraggablePanel 밖의 창(작은 고를 거리 메뉴 등)을 알린다. 씬이 내려가면 지운다. */
  static setOccluders(scene: Phaser.Scene, fn: () => (TourRect | null | undefined)[]): void {
    GuideTour.occluderFns.set(scene, fn);
    scene.events.once('shutdown', () => { if (GuideTour.occluderFns.get(scene) === fn) GuideTour.occluderFns.delete(scene); });
  }

  /**
   * 219차 — 지금 단계가 이 세상 행동을 허용하는가. 씬은 행동 직전에 묻고, 거절이면 `nudge()`를 부른다.
   * 가이드가 없거나 단계에 `focus`가 없으면 허용.
   */
  static allows(action: string): boolean {
    const st = GuideTour.active?.step;
    if (!st?.focus) return true;
    return st.focus.includes(action);
  }

  /** 219차 — 가이드 밖 행동을 하려 했다: 말풍선을 흔들어 지금 할 일을 다시 짚는다 */
  static nudge(): void {
    GuideTour.active?.shake();
  }

  /** 키 입력을 막아야 하는가 — 각 씬의 단축키 처리 앞에서 묻는다 */
  static blocksKey(code: string): boolean {
    const a = GuideTour.active;
    if (!a) return false;
    const step = a.opts.steps[a.index];
    if (!step) return true;
    if (step.passive) return false;
    if (step.allowKeys?.includes(code)) return false;
    // 설명 단계의 Enter·Space = [다음] — 말풍선이 받는다(아래 창으로 새지 않게 막는다)
    return true;
  }

  static request(scene: Phaser.Scene, build: () => TourOptions | null, opt?: TourRequestOpts): void {
    if (!guideTipsOn && !opt?.force) return;   // 277차 — 설정에서 안내 말풍선을 껐다(278 — 사용자가 직접 부른 다시 보기는 연다)
    // 278차 — 판을 멈추고 기다리는 놀이 창의 안내는 세상 안 말풍선(물가 캐스팅 · 프롤로그 코치 — passive)을 밀어낸다.
    //   그 말풍선 뒤에 줄을 서면 영영 안 뜨고 판도 멈춘 채였다(사용자 리포트 — 갯강구 놀이). 밀린 쪽은 본 것으로 치지 않아 다시 뜬다.
    if (opt?.preempt) GuideTour.preemptPassive();
    // 191차 — 씬이 내려가면 그 씬이 걸어 둔 요청은 버린다. 씬 인스턴스·`scene.events`는 재사용되므로
    //   남겨 두면 다음 세대(재시작·새 게임)에서 **파괴된 창을 붙잡은 build**가 실행된다.
    let armed = false;
    const disarm = (): void => { if (armed) { armed = false; GuideTour.pending = Math.max(0, GuideTour.pending - 1); } };
    const purge = (): void => {
      scene.events.off('update', once);
      disarm();
      GuideTour.queue = GuideTour.queue.filter((q) => q.scene !== scene);
    };
    const enqueue = (): void => {
      GuideTour.queue.push({ scene, build, opt });
      scene.events.once('shutdown', purge);
    };
    // 창이 자리를 잡은 다음 프레임에 연다(생성자 안에서 바로 열면 좌표가 0이다)
    const once = (): void => {
      scene.events.off('update', once);
      scene.events.off('shutdown', purge);
      disarm();
      if (!guideTipsOn && !opt?.force) return;   // 277차 — 요청과 다음 프레임 사이에 꺼졌다
      if (opt?.preempt) GuideTour.preemptPassive();
      if (GuideTour.active) { enqueue(); return; }
      // 278차 — 닫힌 창의 build가 파괴된 씬 참조로 던지면(갯강구 놀이를 ESC로 닫은 뒤 「reading 'textures'」 — 화면 멈춤) 이 요청만 버린다
      let opts: TourOptions | null = null;
      try { opts = build(); } catch (e) { console.warn('[GuideTour] 안내를 만들지 못해 건너뜀', e); }
      // 235차 — 요청 ~ 다음 프레임 사이에 창이 닫혔으면 열지 않는다(파괴된 창의 사각형을 읽다가 게임 오류 배너가 떴다 —
      //   처음 연 가게를 바로 ESC로 닫으면 재현). 다음에 그 창을 다시 열 때 처음부터 다시 안내한다
      if (!opts || tourSeen(opts.id) || opts.steps.length === 0 || (opts.alive && !opts.alive())) { GuideTour.next(); return; }
      new GuideTour(scene, opts);
    };
    if (GuideTour.active) { enqueue(); return; }
    armed = true;
    GuideTour.pending++;
    scene.events.on('update', once);
    scene.events.once('shutdown', purge);
  }

  /** 278차 — 지금 떠 있는 것이 세상 안 말풍선(passive 단계)이면 접는다 — 기다리던 요청은 그대로 줄에 남긴다 */
  private static preemptPassive(): void {
    const a = GuideTour.active;
    if (!a || !a.opts.steps[a.index]?.passive) return;
    const q = GuideTour.queue;
    GuideTour.queue = [];   // teardown → next()가 줄의 다른 안내를 먼저 열지 않게
    a.teardown(false);
    GuideTour.queue = q;
  }

  /** 277차 — 떠 있는 말풍선 · 기다리는 요청을 모두 닫는다(본 것으로 치지 않음 — 다시 켜면 다시 뜬다) */
  static dismissAll(): void {
    GuideTour.queue = [];
    GuideTour.active?.teardown(false);
  }

  private static next(): void {
    while (GuideTour.queue.length && !GuideTour.active) {
      const n = GuideTour.queue.shift()!;
      if (!n.scene.sys.isActive() && !n.scene.sys.isPaused()) continue;
      GuideTour.request(n.scene, n.build, n.opt);
      return;
    }
  }

  readonly opts: TourOptions;
  private scene: Phaser.Scene;
  private index = -1;
  private dimG: Phaser.GameObjects.Graphics;
  private frameG: Phaser.GameObjects.Graphics;
  private shields: Phaser.GameObjects.Rectangle[] = [];
  private shieldSig = '';
  private bubble: Phaser.GameObjects.Container;
  private bubbleBg: Phaser.GameObjects.Graphics;
  private bodyText: Phaser.GameObjects.Text;
  private countText: Phaser.GameObjects.Text;
  private nextBtn: Phaser.GameObjects.Container;
  private nextLabel: Phaser.GameObjects.Text;
  private fullText = '';
  private typed = 0;
  /** 274차 — 이 단계 글을 다 찍었을 때의 본문 높이. 자리는 이 높이로 잡는다 — 찍는 동안 위 끝이 움직이지 않고 아래로만 자란다 */
  private fullTextH = 0;
  /**
   * 351 R15 — 가리킴 모드: 짚을 대상이 있고 말이 짧으면(한 줄 · 20자 이하) 큰 말풍선 대신
   * 「짧은 이름표 + 대상을 가리키는 통통 튀는 화살표」로 띄운다(사용자 — 「공격하기 버튼을 가리키는 화살표 + 직관적인 텍스트」).
   */
  private compact = false;
  private bw = BUBBLE_W;
  private arrowG: Phaser.GameObjects.Graphics;
  /** 211차 — 안내 말풍선 목소리(부드럽고 높낮이가 작다) */
  private readonly blips = new VoiceTyper(GUIDE_VOICE);
  private typeAcc = 0;
  private pulse = 0;
  /** 체험 단계 완료 후 다음으로 넘어가기까지 남은 시간 (ms) */
  private advanceIn = -1;
  /** 219차 — 흔들림(가이드 밖 행동) 남은 시간 · 창에 가려 숨었는가 */
  private shakeMs = 0;
  private occluded: TourRect[] = [];
  /** 219차 — 단계가 시작된 뒤 새로 열린 창(유저가 연 상세보기 등) — 막지 않고 덮지 않는다 */
  private baseline = new Set<DraggablePanel>();
  private freshOcc: TourRect[] = [];
  /** 219차 — 그중 모달(확인 · 수량 창 — depth 900대) — 어둡게 덮지 않고 방패에 구멍을 낸다(가두지 않게) */
  private modalOcc: TourRect[] = [];
  /**
   * 258차 — 떠 있는 작은 모달 창(확인 · 수량 · 장바구니 — 화면 40% 미만) · 위에 뜬 것이 뒤. 말풍선은 이 창을 **절대 덮지 않고**
   * 그 옆(오른쪽 → 왼쪽 → 아래 → 위)에 선다(사용자 「'수량 지정' 창을 가리지 않도록 … 우측에」).
   * 이 가이드가 짚는 창(앵커)이어도 마찬가지다 — 구: 앵커가 된 창은 가리개 목록에서 빠져 말풍선이 그 위에 앉았다.
   */
  private dialogOcc: TourRect[] = [];
  private updateFn: (time: number, delta: number) => void;
  private keyFn: (ev: KeyboardEvent) => void;
  private shutdownFn: () => void;
  /** 229차 — 이 단계의 그림 */
  private picture?: Phaser.GameObjects.Container;
  private pictureH = 0;
  /** 385 — 손 · 연결선 · 건너뛰기 · 혼잣말 얼굴 · 키캡 글 */
  private readonly hand: GuideHand;
  private readonly linkG: Phaser.GameObjects.Graphics;
  private readonly skipText: Phaser.GameObjects.Text;
  private rich?: Phaser.GameObjects.Container;
  private richW = 0;
  private richH = 0;

  private constructor(scene: Phaser.Scene, opts: TourOptions) {
    this.scene = scene;
    this.opts = opts;
    GuideTour.active = this;

    this.dimG = scene.add.graphics().setDepth(DEPTH).setScrollFactor(0);
    this.frameG = scene.add.graphics().setDepth(DEPTH + 3).setScrollFactor(0);
    this.arrowG = scene.add.graphics().setDepth(DEPTH + 4).setScrollFactor(0);
    this.linkG = scene.add.graphics().setDepth(DEPTH + 3).setScrollFactor(0);
    this.hand = new GuideHand(scene, DEPTH + 6);

    this.bubble = scene.add.container(0, 0).setDepth(DEPTH + 4).setScrollFactor(0);
    this.bubbleBg = scene.add.graphics();
    this.bodyText = scene.add.text(PAD, PAD, '', {
      fontFamily: FONT, fontSize: '15px', color: UI_TEXT.body, lineSpacing: 6,
      wordWrap: { width: BUBBLE_W - PAD * 2, useAdvancedWrap: true },
    });
    this.countText = scene.add.text(PAD, 0, '', { fontFamily: FONT, fontSize: '11px', color: UI_TEXT.muted });
    this.nextBtn = scene.add.container(0, 0);
    // 335차 — 「다음」은 황동 명판 단추(어두운 글자)
    const nbBg = scene.add.graphics();
    paintBrassPlate(nbBg, 0, 0, 76, 28);
    this.nextLabel = scene.add.text(38, 14, '다음', { fontFamily: FONT, fontSize: '13px', color: UI_TEXT.onBrass, fontStyle: 'bold' }).setOrigin(0.5);
    const nbHit = scene.add.rectangle(0, 0, 76, 28, 0xffffff, 0.001).setOrigin(0, 0).setInteractive({ useHandCursor: true });
    nbHit.on('pointerdown', () => this.onNext());
    this.nextBtn.add([nbBg, this.nextLabel, nbHit]);
    const bodyHit = scene.add.rectangle(0, 0, BUBBLE_W, 10, 0xffffff, 0.001).setOrigin(0, 0).setInteractive();
    bodyHit.on('pointerdown', () => this.completeTyping());
    this.bubble.add([this.bubbleBg, bodyHit, this.bodyText, this.countText, this.nextBtn]);
    // 385 — 상자 바닥 줄: 건너뛰기 · 다음
    this.skipText = scene.add.text(0, 0, t('건너뛰기'), { fontFamily: FONT, fontSize: '12px', color: UI_TEXT.muted }).setOrigin(1, 0.5)
      .setInteractive({ useHandCursor: true });
    this.skipText.on('pointerover', () => this.skipText.setColor('#F0ECE1'));
    this.skipText.on('pointerout', () => this.skipText.setColor(UI_TEXT.muted));
    this.skipText.on('pointerdown', () => this.teardown(true));
    this.bubble.add(this.skipText);
    this.bubble.setData('bodyHit', bodyHit);
    // 219차 — 컨테이너 안 자식도 화면 고정이어야 히트 판정이 맞는다(카메라가 움직이는 필드 · 실내에서
    //   「다음」이 눌리지 않았다 — 사용자 리포트). 자식 scrollFactor 1이면 카메라 이동량만큼 어긋난다.
    const fix = (o: Phaser.GameObjects.GameObject): void => {
      (o as unknown as { setScrollFactor?: (v: number) => void }).setScrollFactor?.(0);
      if (o instanceof Phaser.GameObjects.Container) o.list.forEach(fix);
    };
    fix(this.bubble);

    this.updateFn = (_t, delta) => this.tick(delta);
    scene.events.on('update', this.updateFn);
    this.keyFn = (ev: KeyboardEvent) => {
      if (GuideTour.active !== this) return;
      if (ev.code === 'Enter' || ev.code === 'Space' || ev.code === 'NumpadEnter') this.onNext();
      // 371 — ESC는 막는 안내를 언제나 닫는다(본 것으로 치지 않는다 — 그 창을 다시 열면 다시 뜬다). 씬의 ESC는 이 키를 막힌 것으로 보고 그냥 넘긴다
      //   한 박자 미룬다 — 같은 ESC가 씬 처리(창 닫기)까지 가지 않게(씬은 지금 막혀 있다고 본다)
      else if (ev.code === 'Escape' && !this.opts.steps[this.index]?.passive) window.setTimeout(() => this.teardown(false), 0);
    };
    scene.input.keyboard?.on('keydown', this.keyFn);
    this.shutdownFn = () => this.teardown(false);
    scene.events.once('shutdown', this.shutdownFn);

    this.go(0);
  }

  /** 하네스·디버그 — 남은 단계를 건너뛰고 끝낸다 */
  finish(): void { this.teardown(true); }

  /** 191차 — 완료 처리 없이 접는다(프롤로그 코치가 단계가 바뀌었을 때) */
  dismiss(): void { this.teardown(false); }

  private get step(): TourStep | undefined { return this.opts.steps[this.index]; }

  /** 219차 — 가이드 밖 행동 신호: 문장을 다 보이고 말풍선을 잠깐 흔든다 */
  shake(): void {
    this.completeTyping();
    this.shakeMs = 420;
  }

  /**
   * 219차 — 이 씬에 열린 창 사각형. 가이드가 짚는 창(대상 중심이 그 안 · 기준 사각형이 그 안)은 뺀다.
   * 가이드 자신의 그림(말풍선 · 방패)은 DraggablePanel이 아니므로 섞이지 않는다.
   */
  private collectOccluders(): TourRect[] {
    const list: TourRect[] = [];
    const modal: TourRect[] = [];
    const fresh: TourRect[] = [];
    const opened: TourRect[] = [];   // 단계가 시작된 뒤에 열린 창(모달 포함)
    const dialogs: { r: TourRect; depth: number }[] = [];
    for (const o of this.scene.children.list) {
      if (!(o instanceof DraggablePanel) || !o.active || !o.visible) continue;
      const b = o.panelBounds();
      list.push(b);
      if (!this.baseline.has(o)) opened.push(b);
      if (o.depth >= 900) {
        modal.push(b);
        if (b.width * b.height < GAME_WIDTH * GAME_HEIGHT * 0.4) dialogs.push({ r: b, depth: o.depth });   // 258차 — 손질 · 회썰기 같은 큰 모달은 뺀다
      } else if (!this.baseline.has(o)) fresh.push(b);
    }
    this.modalOcc = modal;
    this.dialogOcc = dialogs.sort((a, b) => a.depth - b.depth).map((d) => d.r);
    this.freshOcc = fresh;
    const extra = GuideTour.occluderFns.get(this.scene)?.() ?? [];
    for (const r of extra) if (r && r.width > 0 && r.height > 0) list.push(r);
    const target = this.targetRect();
    const anchor = this.opts.anchor?.() ?? null;
    // 371 — 대상이 든 창보다 **뒤에 있는 창**은 대상을 가리지 않는다(QA — 가방 · 장비 · 상세 창이 열린 채 일지(J)를 열면
    //   일지 첫 안내가 그 창들과 겹친다는 이유로 말풍선을 숨긴 채 화면 전체를 막았다). 대상 가운데를 품은 가장 앞 창 = 주인 창.
    let ownerDepth = -Infinity;
    if (target) {
      for (const o of this.scene.children.list) {
        if (!(o instanceof DraggablePanel) || !o.active || !o.visible) continue;
        const b = o.panelBounds();
        if (b.contains(target.centerX, target.centerY) && o.depth > ownerDepth) ownerDepth = o.depth;
      }
    }
    const behind = new Set<TourRect>();
    if (ownerDepth > -Infinity) {
      for (const o of this.scene.children.list) {
        if (o instanceof DraggablePanel && o.active && o.visible && o.depth < ownerDepth) {
          const b = o.panelBounds();
          const same = list.find((r) => r.x === b.x && r.y === b.y && r.width === b.width && r.height === b.height);
          if (same) behind.add(same);
        }
      }
    }
    return list.filter((r) => {
      if (behind.has(r)) return false;
      const grown = new Phaser.Geom.Rectangle(r.x - 2, r.y - 2, r.width + 4, r.height + 4);
      // 대상이 그 창 안에 있으면 「이 가이드가 설명하는 창」이다 — 단, **단계가 시작된 뒤에 열린 창**(라디오 혼잣말 등)은
      //   대상을 덮고 있어도 가리는 창이다(219차 — 상자 단계에 라디오 창이 상자 위를 덮었는데 테두리 · 말풍선이 그 위에 떴다)
      if (target && grown.contains(target.centerX, target.centerY) && !opened.includes(r)) return false;
      if (anchor && Phaser.Geom.Rectangle.ContainsRect(grown, anchor)) return false;
      return true;
    });
  }

  private go(i: number): void {
    let n = i;
    while (n < this.opts.steps.length && this.opts.steps[n].skipIf?.()) n++;
    if (n >= this.opts.steps.length) { this.teardown(true); return; }
    this.index = n;
    this.advanceIn = -1;
    // 219차 — 이 단계가 시작될 때 이미 떠 있던 창들. 그 뒤에 열린 창은 유저가 연 것이다(✕ · 조작을 막지 않는다)
    this.baseline = new Set(this.scene.children.list.filter((o): o is DraggablePanel => o instanceof DraggablePanel));
    const st = this.opts.steps[n];
    st.onEnter?.();
    this.fullText = voiced(t(st.text));
    this.typed = 0;
    this.typeAcc = 0;
    // 351 R15 — 가리킴 모드(짧은 말 + 대상)
    //   353 — 두 줄까지(이름 + 짧은 설명 한 줄 · 줄마다 22자 이하). 누르는 단계는 「누르기」 한마디, 설명 단계는 두 줄(사용자 지시)
    const lines = this.fullText.split('\n');
    // 385 — 짧은 이름표는 세상 안 코치(passive)에만. 막는 단계는 해설 상자(말 · 건너뛰기 · 다음)
    this.compact = !!st.passive && !!st.target && !st.picture && lines.length <= 2 && lines.every((l) => l.length <= 22);
    if (this.compact) {
      this.bodyText.setStyle({ fontSize: lines.length > 1 ? '15px' : '16px', fontStyle: lines.length > 1 ? 'normal' : 'bold' }).setLineSpacing(2).setWordWrapWidth(null);
    } else {
      this.bodyText.setStyle({ fontSize: '17px', fontStyle: 'normal' }).setLineSpacing(6).setWordWrapWidth(BUBBLE_W - PAD * 2, true);
    }
    // 274차 — 다 찍었을 때의 높이를 먼저 잰다(같은 Text · 같은 줄바꿈 폭). 화면에는 그리지 않은 채 바로 비운다
    this.bodyText.setText(this.fullText);
    this.fullTextH = this.bodyText.height;
    this.bodyText.setText('');
    // 229차 — 단계 그림(있으면 글 위에)
    this.picture?.destroy();
    this.picture = undefined;
    this.pictureH = 0;
    const pic = st.picture?.();
    if (pic) {
      this.picture = pic;
      this.pictureH = (st.pictureH ?? 76) + 10;
      pic.setPosition(PAD, PAD);
      this.bubble.addAt(pic, 2);   // 배경 · 본문 히트 위, 글 아래
      pic.iterate(pinChild);
      pic.setScrollFactor(0);
    }
    this.bodyText.setY(PAD + this.pictureH);
    this.rich?.destroy(); this.rich = undefined;
    if (this.compact) {
      // 짧은 이름표는 찍지 않고 바로 — 한 줄 폭에 맞춘 작은 말풍선
      this.typed = this.fullText.length;
      this.bodyText.setText(this.fullText);
      this.blips.say(this.fullText.charAt(0));
      // 385 — 키 이름은 키캡 그림으로
      if (KEY_TOKEN.test(this.fullText)) this.buildRich(this.fullText);
      KEY_TOKEN.lastIndex = 0;
      const textW = this.rich ? this.richW : Math.ceil(this.bodyText.width);
      this.bw = textW + PAD * 2 + (st.wait ? 0 : 76 + 10);
    } else this.bw = BUBBLE_W;
    this.skipText.setVisible(!this.compact && !st.passive);
    const total = this.opts.steps.filter((s) => !s.skipIf?.()).length;
    const pos = this.opts.steps.slice(0, n + 1).filter((s) => !s.skipIf?.()).length;
    this.countText.setText(total > 1 ? `${pos} / ${total}` : '');   // 191차 — 한 단계짜리(프롤로그 코치)는 쪽수 없이
    const last = n === this.opts.steps.length - 1 || this.opts.steps.slice(n + 1).every((s) => s.skipIf?.());
    this.nextLabel.setText(t(last ? '확인' : '다음'));
    this.layoutBubble();
  }

  private completeTyping(): void {
    if (this.typed < this.fullText.length) { this.typed = this.fullText.length; this.bodyText.setText(this.fullText); this.layoutBubble(); }
  }

  private onNext(): void {
    const st = this.step;
    if (!st) return;
    if (this.typed < this.fullText.length) { this.completeTyping(); return; }
    if (st.wait) return;   // 체험 단계는 직접 해 봐야 넘어간다
    this.go(this.index + 1);
  }

  private tick(delta: number): void {
    if (GuideTour.active !== this) return;
    if (this.opts.alive && !this.opts.alive()) { this.teardown(false); return; }
    const st = this.step;
    if (!st) return;
    // 219차 — 단계 도중에 대상이 사라지면(버린 아이템 등) 그 단계를 건너뛴다 — 기다릴 수 없는 일을 기다리며 화면을 막지 않는다
    if (st.skipIf?.() && this.advanceIn < 0) { this.go(this.index + 1); return; }
    // 타이핑
    if (this.typed < this.fullText.length) {
      this.typeAcc += delta;
      const add = Math.floor(this.typeAcc / TYPE_MS);
      if (add > 0) {
        this.typeAcc -= add * TYPE_MS;
        const from = this.typed;
        this.typed = Math.min(this.fullText.length, this.typed + add);
        for (let i = from; i < this.typed; i++) this.blips.say(this.fullText.charAt(i));
        this.bodyText.setText(this.fullText.slice(0, this.typed));
        this.layoutBubble();
      }
    }
    // 체험 단계 — 직접 해 보면 잠깐 뒤 다음으로
    if (st.wait && this.advanceIn < 0 && st.wait()) {
      this.advanceIn = 380;
      // 385 — 해냈다: 반짝 터짐 + 결과 숫자
      const r = this.targetRect();
      if (r) {
        burst(this.scene, r, DEPTH + 6);
        const res = st.result?.();
        if (res) floatResult(this.scene, r.centerX, r.y - 4, res, DEPTH + 7);
      }
    }
    if (this.advanceIn >= 0) {
      this.advanceIn -= delta;
      if (this.advanceIn <= 0) { this.go(this.index + 1); return; }
    }
    this.pulse += delta;
    if (this.shakeMs > 0) this.shakeMs = Math.max(0, this.shakeMs - delta);
    this.occluded = this.collectOccluders();
    this.drawHighlight();
    this.layoutBubble();
    // 385 — 손 · 연결선 · 건너뛰기
    const r = this.targetRect();
    const hidden = !!r && this.occluded.some((o) => Phaser.Geom.Rectangle.Overlaps(o, r));
    this.hand.update(delta, hidden || this.advanceIn >= 0 ? 'none' : this.gestureFor(st), r, st.dragTo?.() ?? null, st.passive ? 2 : 3);
    this.drawLink(hidden ? null : r);
  }

  /** 385 — 손 동작 고르기: 단계가 정했으면 그것 · 아니면 대기 조건과 낱말로 */
  private gestureFor(st: TourStep): GuideGesture {
    if (st.gesture) return st.gesture;
    if (!st.target) return 'none';
    if (st.passive) return 'hover';
    if (!st.wait) return 'none';
    const s = st.text;
    if (/끌/.test(s)) return st.dragTo ? 'drag' : 'hover';
    if (/휠/.test(s)) return 'wheel';
    if (/우클릭/.test(s)) return 'rtap';
    if (/두 번/.test(s)) return 'tap2';
    if (/올리/.test(s)) return 'hover';
    return 'tap';
  }

  /** 385 — 말풍선이 대상에서 떨어져 앉았으면 점선으로 잇는다(가장 가까운 변끼리) */
  private drawLink(target: TourRect | null): void {
    const g = this.linkG; g.clear();
    // 385 — 창의 칸 ↔ 세상의 그것: 굵은 점선(먹선 + 흰 대시)
    const to = target ? this.step?.linkTo?.() : null;
    if (target && to) {
      const ax = target.centerX, ay = target.centerY, bx = to.centerX, by = to.centerY;
      const L = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / (L || 1), uy = (by - ay) / (L || 1);
      const off = (this.pulse / 40) % 22;
      for (let d = off; d < L - 4; d += 22) {
        const e = Math.min(L, d + 12);
        g.lineStyle(7, UI.edge, 0.55).lineBetween(ax + ux * d, ay + uy * d, ax + ux * e, ay + uy * e);
        g.lineStyle(4, 0xf4f1e6, 0.95).lineBetween(ax + ux * d, ay + uy * d, ax + ux * e, ay + uy * e);
      }
      g.lineStyle(3, UI.brass, 1).strokeCircle(bx, by, 10 + Math.abs(Math.sin(this.pulse / 300)) * 3);
    }
    if (!target || !this.bubble.visible) return;
    const b = this.bubble.getBounds();
    const gap = Math.max(b.x - target.right, target.x - b.right, b.y - target.bottom, target.y - b.bottom);
    if (gap < 40) return;   // 붙어 있으면 꼬리 · 화살표가 맡는다
    const bx = Phaser.Math.Clamp(target.centerX, b.x, b.right), by = Phaser.Math.Clamp(target.centerY, b.y, b.bottom);
    const tx = Phaser.Math.Clamp(bx, target.x, target.right), ty = Phaser.Math.Clamp(by, target.y, target.bottom);
    const L = Math.hypot(tx - bx, ty - by), n = Math.floor(L / 8);
    for (let i = 1; i < n; i++) {
      const k = i / n, x = Math.round(bx + (tx - bx) * k), y = Math.round(by + (ty - by) * k);
      g.fillStyle(UI.edge, 0.9).fillRect(x - 2, y - 2, 4, 4);
      g.fillStyle(UI.brass, 1).fillRect(x - 1, y - 1, 2, 2);
    }
  }

  /** 385 — 짧은 말에 키캡을 섞어 그린다(줄마다 왼쪽부터) */
  private buildRich(text: string): void {
    const sc = this.scene;
    const c = sc.add.container(0, 0);
    const style = this.bodyText.style;
    const fs = parseInt(String(style.fontSize), 10) || 15;
    let y = 0, maxW = 0;
    for (const line of text.split('\n')) {
      let x = 0, lineH = fs + 6;
      let last = 0;
      const parts: { s: string; key: boolean }[] = [];
      for (const m of line.matchAll(KEY_TOKEN)) {
        if (m.index! > last) parts.push({ s: line.slice(last, m.index), key: false });
        parts.push({ s: m[1], key: true });
        last = m.index! + m[0].length;
      }
      if (last < line.length) parts.push({ s: line.slice(last), key: false });
      for (const p of parts) {
        if (p.key) {
          const k = keycap(sc, p.s, Math.max(10, fs - 3));
          k.setPosition(x, y + lineH / 2);
          c.add(k); x += (k.getData('w') as number) + 3;
        } else {
          const tx = sc.add.text(x, y + lineH / 2, p.s, { fontFamily: FONT, fontSize: `${fs}px`, color: String(style.color), fontStyle: String(style.fontStyle) }).setOrigin(0, 0.5);
          c.add(tx); x += Math.ceil(tx.width);
        }
      }
      maxW = Math.max(maxW, x); y += lineH;
    }
    this.rich = c; this.richW = Math.ceil(maxW); this.richH = y;
    this.bubble.add(c);
    c.iterate(pinChild);
    c.setScrollFactor(0);
    this.bodyText.setText('');
  }

  private targetRect(): TourRect | null {
    const r = this.step?.target?.();
    return r ?? null;
  }

  private drawHighlight(): void {
    const r = this.targetRect();
    const g = this.dimG;
    g.clear();
    g.fillStyle(0x000814, 0.5);
    if (this.step?.passive || this.modalOcc.length || this.freshOcc.length) {
      // 세상 안 체험 — 어둡게 하지 않는다 / 219차 — 확인 창이 떠 있으면 그 창을 어둡게 덮지 않는다
    } else if (!r) {
      g.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    } else {
      const x = Math.max(0, r.x - 4), y = Math.max(0, r.y - 4);
      const x2 = Math.min(GAME_WIDTH, r.right + 4), y2 = Math.min(GAME_HEIGHT, r.bottom + 4);
      g.fillRect(0, 0, GAME_WIDTH, y);
      g.fillRect(0, y2, GAME_WIDTH, GAME_HEIGHT - y2);
      g.fillRect(0, y, x, y2 - y);
      g.fillRect(x2, y, GAME_WIDTH - x2, y2 - y);
    }
    const f = this.frameG;
    f.clear();
    // 219차 — 창이 대상을 가리면 테두리를 그리지 않는다(창보다 앞에 뜨면 안 된다)
    const hidden = !!r && this.occluded.some((o) => Phaser.Geom.Rectangle.Overlaps(o, r));
    if (r && !hidden) {
      // 385 — 굵고 둥근 테(먹선 + 황동 4px) · 숨 쉬듯 2px 부풀었다 줄어든다
      const breathe = Math.round(Math.abs(Math.sin(this.pulse / 420)) * 2);
      const col = this.shakeMs > 0 ? 0xff8a5a : UI.brass;
      const fr = (rr: TourRect, pad: number, w: number): void => {
        const x = Math.round(rr.x) - pad, y = Math.round(rr.y) - pad, ww = Math.round(rr.width) + pad * 2, hh = Math.round(rr.height) + pad * 2;
        const rad = Math.min(10, ww / 4, hh / 4);
        f.lineStyle(w + 3, UI.edge, 0.85).strokeRoundedRect(x, y, ww, hh, rad);
        f.lineStyle(w, col, 1).strokeRoundedRect(x, y, ww, hh, rad);
      };
      fr(r, 6 + breathe, 4);
      const inner = this.step?.inner?.();
      if (inner) fr(inner, 3, 3);
    }
    this.syncShields(r);
  }

  /** 허용 사각형만 뚫은 입력 방패 */
  private syncShields(target: TourRect | null): void {
    const st = this.step;
    if (st?.passive) {
      if (this.shields.length) { this.shields.forEach((sh) => sh.destroy()); this.shields = []; }
      this.shieldSig = 'passive';
      return;
    }
    const holes = [...(st?.allow ? st.allow() : st?.wait && target ? [target] : []), ...this.modalOcc, ...this.freshOcc]
      .filter((h): h is TourRect => !!h)
      .map((h) => new Phaser.Geom.Rectangle(Math.max(0, Math.floor(h.x)), Math.max(0, Math.floor(h.y)),
        Math.ceil(h.width), Math.ceil(h.height)));
    const sig = holes.map((h) => `${h.x},${h.y},${h.width},${h.height}`).join('|');
    if (sig === this.shieldSig && this.shields.length) return;
    this.shieldSig = sig;
    this.shields.forEach((s) => s.destroy());
    this.shields = [];
    const ys = new Set<number>([0, GAME_HEIGHT]);
    for (const h of holes) { ys.add(Math.min(GAME_HEIGHT, h.y)); ys.add(Math.min(GAME_HEIGHT, h.bottom)); }
    const ySorted = [...ys].sort((a, b) => a - b);
    for (let i = 0; i < ySorted.length - 1; i++) {
      const y0 = ySorted[i], y1 = ySorted[i + 1];
      if (y1 <= y0) continue;
      const spans = holes.filter((h) => h.y <= y0 && h.bottom >= y1).map((h) => [h.x, h.right] as [number, number]).sort((a, b) => a[0] - b[0]);
      let x = 0;
      const push = (x0: number, x1: number): void => {
        if (x1 - x0 < 1) return;
        const s = this.scene.add.rectangle(x0, y0, x1 - x0, y1 - y0, 0x000000, 0.001)
          .setOrigin(0, 0).setDepth(DEPTH + 1).setScrollFactor(0).setInteractive();
        // 아무 일도 하지 않는다 — 아래 창으로 클릭이 새지 않게 삼킨다
        s.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => ev.stopPropagation());
        this.shields.push(s);
      };
      for (const [a, b] of spans) { if (a > x) push(x, a); x = Math.max(x, b); }
      if (x < GAME_WIDTH) push(x, GAME_WIDTH);
    }
  }

  private layoutBubble(): void {
    if (this.compact) { this.layoutCompact(); return; }
    this.arrowG.clear();
    const textH = Math.max(this.bodyText.height, 20) + this.pictureH;
    const st = this.step;
    const btnShown = !st?.wait && this.typed >= this.fullText.length;
    // 191차 — 단추도 쪽수도 없는 말풍선(체험 대기 · 한 단계짜리)은 아래 여백을 줄인다
    //   385 — 막는 단계는 늘 바닥 줄이 있다(건너뛰기)
    const footer = !st?.wait || this.countText.text !== '' || !st?.passive;
    const boxH = (th: number): number => (footer ? PAD + th + 12 + 28 + PAD : PAD + th + PAD);
    const h = boxH(textH);
    // 274차 — 자리는 다 찍었을 때의 높이(hf)로 잡는다. 찍는 동안 가운데 맞춤 · 아래 끝 맞춤이 위 끝을 끌어올려
    //   말풍선이 위아래로 함께 자랐다(사용자 「위 아래로 같이 커지니까 상태창과 … 물때 표시 알림 등이 방해받아」). 이제 아래로만 자란다
    const hf = Math.max(h, boxH(Math.max(this.fullTextH, 20) + this.pictureH));
    this.countText.setPosition(PAD, h - PAD - 21);
    this.nextBtn.setPosition(BUBBLE_W - PAD - 76, h - PAD - 28).setVisible(btnShown);
    this.skipText.setPosition(btnShown ? BUBBLE_W - PAD - 76 - 14 : BUBBLE_W - PAD, h - PAD - 14);
    (this.bubble.getData('bodyHit') as Phaser.GameObjects.Rectangle).setSize(BUBBLE_W, h);

    const target = this.targetRect();
    const anchor = this.opts.anchor?.() ?? target;
    const align = st?.alignTo?.() ?? target;
    const ty = align ? align.centerY : GAME_HEIGHT / 2;
    let bx: number, by: number, tail: 'left' | 'right' | 'none' = 'none';
    // 385 — 손이 대상 오른쪽 아래로 뻗으므로(마우스 그림까지) 손이 있는 단계는 상자를 그만큼 더 띄운다
    const g0 = st ? this.gestureFor(st) : 'none';
    const GAP = g0 === 'none' ? 18 : g0 === 'wheel' || g0 === 'rtap' ? 86 : 52;
    const fitsRight = !!anchor && anchor.right + GAP + BUBBLE_W <= GAME_WIDTH - 6;
    const fitsLeft = !!anchor && anchor.x - 18 - BUBBLE_W >= 6;
    let side = st?.side ?? 'right';
    if (side === 'auto') side = target && target.centerX < GAME_WIDTH / 2 ? 'left' : 'right';
    const goLeft = side === 'left' ? fitsLeft : !fitsRight && fitsLeft;
    if (anchor && goLeft) { bx = anchor.x - 18 - BUBBLE_W; tail = 'right'; }
    else if (anchor && fitsRight) { bx = anchor.right + GAP; tail = 'left'; }
    else { bx = (GAME_WIDTH - BUBBLE_W) / 2; }
    by = Phaser.Math.Clamp(ty - hf / 2, 8, GAME_HEIGHT - hf - 8);
    const dockY = typeof st?.dockY === 'function' ? st.dockY(hf) : st?.dockY;
    if (!align && dockY !== undefined) by = Phaser.Math.Clamp(dockY, 8, GAME_HEIGHT - hf - 8);
    if (tail === 'none' && target) by = target.bottom + 16 + hf <= GAME_HEIGHT ? target.bottom + 16 : Math.max(8, target.y - 16 - hf);
    // 191차 — 짚는 대상이 없는 말풍선(걷기·뛰기·단축키 안내)에는 꼬리를 달지 않는다 — 가리킬 것이 없다
    let pointAt = !!target || !!st?.alignTo;
    // 219차 — 열린 창에 걸리면 비킨다: 창들 옆 → 화면 네 귀퉁이 · 위아래 가운데. 자리가 없으면 숨는다.
    const occ = this.occluded;
    const hits = (x: number, y: number): boolean => {
      const rr = new Phaser.Geom.Rectangle(x - 4, y - 4, BUBBLE_W + 8, hf + 8);
      return occ.some((o) => Phaser.Geom.Rectangle.Overlaps(o, rr));
    };
    let show = true;
    // 258차 — 작은 모달 창이 떠 있으면 말풍선은 그 창 옆에 선다(오른쪽 → 왼쪽 → 아래 → 위). 다른 일반 창은 덮어도 된다 —
    //   모달이 떠 있는 동안 나머지 창은 눌리지 않는다. 짚는 대상이 그 창 안이면 꼬리로 그 창을 가리킨다.
    const dlg = this.dialogOcc[this.dialogOcc.length - 1];
    let besideDialog = false;
    if (dlg) {
      const clampY = (y: number): number => Phaser.Math.Clamp(y, 8, GAME_HEIGHT - hf - 8);
      const midY = clampY(dlg.centerY - hf / 2);
      const cands: [number, number, 'left' | 'right' | 'none'][] = [
        [dlg.right + 18, midY, 'left'], [dlg.x - 18 - BUBBLE_W, midY, 'right'],
        [dlg.centerX - BUBBLE_W / 2, dlg.bottom + 16, 'none'], [dlg.centerX - BUBBLE_W / 2, dlg.y - 16 - hf, 'none'],
      ];
      const overDialog = (x: number, y: number): boolean => {
        const rr = new Phaser.Geom.Rectangle(x - 4, y - 4, BUBBLE_W + 8, hf + 8);
        return this.dialogOcc.some((o) => Phaser.Geom.Rectangle.Overlaps(o, rr));
      };
      const ok = cands.find(([x, y]) => x >= 6 && y >= 6 && x + BUBBLE_W <= GAME_WIDTH - 6 && y + hf <= GAME_HEIGHT - 6 && !overDialog(x, y));
      if (ok) {
        [bx, by] = ok;
        const aimsDialog = !!target && dlg.contains(target.centerX, target.centerY);
        tail = aimsDialog ? ok[2] : 'none';
        pointAt = aimsDialog;
        besideDialog = true;
      }
    }
    if (!besideDialog && occ.length && hits(bx, by)) {
      const U = occ.reduce((a, b) => Phaser.Geom.Rectangle.Union(a, b));
      const clampY = (y: number): number => Phaser.Math.Clamp(y, 8, GAME_HEIGHT - hf - 8);
      // 274차 — 위 끝을 정해 둔 말풍선(코치 · dockY)은 비킬 때도 그 높이를 먼저 지킨다(옆으로만 비킨다)
      const keepY = dockY !== undefined && !align ? [[U.x - 18 - BUBBLE_W, by], [U.right + 18, by]] as [number, number][] : [];
      const cands: [number, number][] = [
        ...keepY,
        [U.x - 18 - BUBBLE_W, clampY(ty - hf / 2)], [U.right + 18, clampY(ty - hf / 2)],
        [U.x - 18 - BUBBLE_W, 8], [U.right + 18, 8],
        [(GAME_WIDTH - BUBBLE_W) / 2, U.y - 16 - hf], [(GAME_WIDTH - BUBBLE_W) / 2, U.bottom + 16],
        [8, 8], [GAME_WIDTH - BUBBLE_W - 8, 8], [8, GAME_HEIGHT - hf - 8], [GAME_WIDTH - BUBBLE_W - 8, GAME_HEIGHT - hf - 8],
      ];
      const ok = cands.find(([x, y]) => x >= 6 && y >= 6 && x + BUBBLE_W <= GAME_WIDTH - 6 && y + hf <= GAME_HEIGHT - 6 && !hits(x, y));
      if (ok) { [bx, by] = ok; tail = 'none'; pointAt = false; } else show = !!st?.passive ? false : true;   // 371 — 막는 단계는 숨지 않는다
    }
    this.bubble.setVisible(show);
    const shakeX = this.shakeMs > 0 ? Math.round(Math.sin(this.shakeMs / 22) * 6) : 0;
    this.bubble.setPosition(Math.round(bx) + shakeX, Math.round(by));

    const g = this.bubbleBg;
    g.clear();
    // 335차 — 창과 같은 문법: 그림자 → 먹선 → 황동 2px 테 → 돋은 바탕. 꼬리는 계단 세모(픽셀)
    const rim = this.shakeMs > 0 ? 0xff8a5a : UI.brass;
    g.fillStyle(0x000000, 0.35); g.fillRect(3, 4, BUBBLE_W, h);
    g.fillStyle(UI.edge, 1); g.fillRect(0, 0, BUBBLE_W, h);
    g.fillStyle(rim, 1); g.fillRect(1, 1, BUBBLE_W - 2, h - 2);
    g.fillStyle(UI.raised, 0.98); g.fillRect(3, 3, BUBBLE_W - 6, h - 6);
    if (tail !== 'none' && pointAt) {
      const yy = Math.round(Phaser.Math.Clamp(ty - by, 14, h - 14));
      g.fillStyle(rim, 1);
      for (let i = 0; i < 9; i++) {
        const half = 8 - i;
        if (tail === 'left') g.fillRect(-1 - i, yy - half, 1, half * 2 + 1);
        else g.fillRect(BUBBLE_W + i, yy - half, 1, half * 2 + 1);
      }
    }
  }

  /** 351 R15 — 가리킴 모드 배치: 대상 위(자리가 없으면 아래)에 이름표 · 그 사이 화살표가 대상을 가리키며 통통 튄다 */
  private layoutCompact(): void {
    const st = this.step;
    const target = this.targetRect();
    const ARW = 16, GAP = 6;
    const btn = !st?.wait;
    const textH = this.rich ? this.richH : Math.ceil(this.bodyText.height);
    const h = PAD + Math.max(textH, btn ? 28 : 20) - 4 + PAD - 4;
    const bw = this.bw;
    this.bodyText.setPosition(PAD, Math.round((h - this.bodyText.height) / 2));
    this.rich?.setPosition(PAD, Math.round((h - textH) / 2));
    this.countText.setText('');
    this.nextBtn.setPosition(bw - PAD - 76, Math.round((h - 28) / 2)).setVisible(btn);
    (this.bubble.getData('bodyHit') as Phaser.GameObjects.Rectangle).setSize(bw, h);
    const ag = this.arrowG; ag.clear();
    if (!target) return;
    const hidden = this.occluded.some((o) => Phaser.Geom.Rectangle.Overlaps(o, target));
    const above = target.y - GAP - ARW - h - 6 >= 8;
    const below = target.bottom + 6 + GAP + ARW + h <= GAME_HEIGHT - 8;
    const inside = !above && !below;   // 큰 대상(창 전체) — 이름표를 대상 위쪽 안에 두고 화살표는 뺀다
    const bx = Phaser.Math.Clamp(Math.round(target.centerX - bw / 2), 8, GAME_WIDTH - bw - 8);
    const by = inside ? Math.round(target.y + 10) : above ? Math.round(target.y - 6 - GAP - ARW - h) : Math.round(target.bottom + 6 + GAP + ARW);
    const shakeX = this.shakeMs > 0 ? Math.round(Math.sin(this.shakeMs / 22) * 6) : 0;
    // 371 — 입력을 막는 단계는 말풍선을 숨기지 않는다(숨으면 아무것도 못 누르는 채 멈춘다 — QA)
    this.bubble.setPosition(bx + shakeX, by).setVisible(!(hidden && st?.passive));
    const g = this.bubbleBg; g.clear();
    const rim = this.shakeMs > 0 ? 0xff8a5a : UI.brass;
    g.fillStyle(0x000000, 0.35); g.fillRect(3, 4, bw, h);
    g.fillStyle(UI.edge, 1); g.fillRect(0, 0, bw, h);
    g.fillStyle(rim, 1); g.fillRect(1, 1, bw - 2, h - 2);
    g.fillStyle(UI.raised, 0.98); g.fillRect(3, 3, bw - 6, h - 6);
    if (hidden || inside) return;
    // 화살표 — 계단 세모 + 짧은 대 · 먹선 테두리 · 통통 튐(3px)
    const bob = Math.round(Math.sin(this.pulse / 170) * 3);
    const cx = Math.round(target.centerX);
    const tipY = above ? Math.round(target.y - 4) + Math.min(0, bob) - 2 : Math.round(target.bottom + 4) - Math.min(0, bob) + 2;
    const dir = above ? -1 : 1;   // 화살 끝에서 말풍선 쪽으로
    const tri = (col: number, grow: number): void => {
      ag.fillStyle(col, 1);
      for (let i = 0; i < 8 + grow; i++) { const half = i; ag.fillRect(cx - half, tipY + dir * (i - grow), half * 2 + 1, 1); }
      ag.fillRect(cx - 2 - grow, tipY + dir * (8 - grow), 5 + grow * 2, 1);
      for (let k = 8; k < ARW + grow; k++) ag.fillRect(cx - 2 - grow, tipY + dir * k, 5 + grow * 2, 1);
    };
    tri(UI.edge, 1);
    tri(rim, 0);
  }

  private teardown(done: boolean): void {
    if (GuideTour.active !== this) return;
    GuideTour.active = null;
    this.scene.events.off('update', this.updateFn);
    this.scene.events.off('shutdown', this.shutdownFn);
    this.scene.input.keyboard?.off('keydown', this.keyFn);
    this.shields.forEach((s) => s.destroy());
    this.dimG.destroy();
    this.frameG.destroy();
    this.arrowG.destroy();
    this.linkG.destroy();
    this.hand.destroy();
    this.picture?.destroy();
    this.bubble.destroy();
    if (done) {
      if (!this.opts.ephemeral) {
        GameState.setFlag(`tour.${this.opts.id}`);
        GameState.markDirty();
      }
      this.opts.onDone?.();
    }
    GuideTour.next();
  }
}

/** 385 — 키캡 그림(어두운 돋은 칸 + 밝은 윗면 + 글자) — 원점은 왼쪽 가운데, `getData('w')` = 폭 */
export function keycap(scene: Phaser.Scene, label: string, size = 11): Phaser.GameObjects.Container {
  const c = scene.add.container(0, 0);
  const tx = scene.add.text(0, 0, label, { fontFamily: FONT, fontSize: `${size}px`, color: '#1b1d22', fontStyle: 'bold' }).setOrigin(0.5, 0.5);
  const w = Math.max(size + 8, Math.ceil(tx.width) + 10), h = size + 9;
  const g = scene.add.graphics();
  g.fillStyle(0x1b1d22, 1).fillRect(0, -h / 2, w, h + 2);
  g.fillStyle(0x9aa0ab, 1).fillRect(1, -h / 2 + 1, w - 2, h);
  g.fillStyle(0xeceae3, 1).fillRect(1, -h / 2 + 1, w - 2, h - 3);
  tx.setPosition(w / 2, -1);
  c.add([g, tx]);
  c.setData('w', w);
  return c;
}

// dev 하네스 전용 — 진행 중 가이드 확인·건너뛰기(`__TOUR.active?.finish()`). 프로덕션 미노출(`__INV`/`__GS`와 같은 규칙)
if (import.meta.env.DEV) (globalThis as unknown as { __TOUR?: unknown }).__TOUR = GuideTour;
