/**
 * @file MainMenuScene.ts
 * @description 메인 메뉴 씬 (2026-07-15 전면 개편)
 *
 * 구성:
 *  - 배경: 시간대 연동 하늘/바다 그라데이션 + 별/달빛 반사 + 등대·배 실루엣 +
 *    떠 있는 찌와 파문 (구 캐릭터/방파제 도트는 제거)
 *  - 타이틀: PIXEL ANGLER / THE REAL 2단 로고 (잘림 없이 중앙 정렬)
 *  - 메뉴 뷰 스택: main(게임 시작/도감/설정/게임 종료)
 *      → start(새 게임/이어하기) → slots(저장 슬롯 3개 선택)
 *  - 키보드 ↑↓/Enter + 마우스 hover 동기화 (폰트/레이아웃 불변 — 선택은 색+바만)
 *  - ESC: 이전 뷰로 복귀
 *
 * 저장/불러오기: GameState 슬롯 API (saveToSlot/loadFromSlot/getSlotMeta) 사용.
 */

import { whenPlayerSheetReady } from '../ui/CharacterSprite.js';
import Phaser from 'phaser';
import { setAmbience } from '../audio/Ambience.js';
import { playMusic } from '../audio/Music.js';
import { GameState, SAVE_SLOT_COUNT } from '../store/GameState.js';
import { characterLook } from '../data/EquipOutfit.js';
import { MultiplayerClient } from '../net/MultiplayerClient.js';
import { ExternalDataStore } from '../store/ExternalDataStore.js';
import { kstParts, climatologySstC } from '@tra/core';
import { GAME_WIDTH, GAME_HEIGHT } from '../PhaserConfig.js';
import { setLoadingStage, showLoadingThen } from '../ui/LoadingOverlay.js';
import { ensureTitleLogo } from '../ui/TitleLogo.js';
import { playSfx } from '../audio/SfxBank.js';
import { playUiClick } from '../audio/Sfx.js';
import { worldLabelStyle } from '../ui/WorldLabel.js';
import { paintHudPanel, paintInsetSlot, paintTitleMark, titleColor } from '../ui/HudPanelStyle.js';
import { NoticeDialog } from '../ui/Dialogs.js';
import { takeSaveResetNotice } from '../store/SaveEpoch.js';
import { UI } from '../ui/UiTheme.js';

type MenuView = 'main' | 'mode' | 'start' | 'slots';
type SlotMode = 'new' | 'load';

interface MenuEntry {
  label: string;
  sub?: string;
  disabled?: boolean;
  action: () => void;
}

// ── 메뉴 패널 배치 ──────────────────────────────────
const PANEL_W = 340;
const PANEL_X = GAME_WIDTH - PANEL_W - 96;
const PANEL_Y = 236;
const ROW_H = 46;
const SLOT_ROW_H = 74;

/**
 * 타이틀 로고 배치 (252차 — 코드로 굽는 로고 `ui/TitleLogo.ts` · 글자 · 색은 `data/TitleLogoArt.ts`).
 * 옛 그림 로고(991×359 PNG)의 밝은 반투명 판(2026-08-04 가시성 보정)은 없앴다 — 글자에 짙은 테 · 입체가 있다.
 */
const TITLE_LOGO = {
  /** 로고 중심 x — 화면 중앙 기준 오프셋 (+ = 오른쪽). 우측 메뉴 패널(x=844~)과 겹치지 않게 왼쪽으로 */
  offsetX: -90,
  /** 로고 중심 y */
  y: 158,
  /** 로고 전체가 천천히 떠오르는 폭(px) · 주기(ms) */
  driftPx: 5,
  driftMs: 2600,
  /** 찌가 따로 까딱이는 폭(px) · 주기(ms) */
  bobPx: 2,
  bobMs: 900,
} as const;

export class MainMenuScene extends Phaser.Scene {
  private view: MenuView = 'main';
  private slotMode: SlotMode = 'new';
  private selectedIndex = 0;
  private entries: MenuEntry[] = [];

  private panelContainer!: Phaser.GameObjects.Container;
  private rowObjs: { bg: Phaser.GameObjects.Graphics; label: Phaser.GameObjects.Text; sub?: Phaser.GameObjects.Text; y: number; h: number }[] = [];
  private environmentText?: Phaser.GameObjects.Text;
  /** API 연동 상태 패널 행 (점 + 텍스트) */
  private apiStatusRows: { dot: Phaser.GameObjects.Arc; text: Phaser.GameObjects.Text }[] = [];
  /** 하단 정보 티커 메시지 목록 (지역별 환경/시세/어획량/입질 전망 순환) */
  private tickerMsgs: string[] = [];
  private tickerIdx = 0;
  private tickerEvent?: Phaser.Time.TimerEvent;
  /** 덮어쓰기 확인 대기 중인 슬롯 (new 모드 2단계 클릭) */
  private confirmSlot: number | null = null;
  /** 342차 — 떠 있는 알림 창(저장 기록을 비웠다) — 떠 있는 동안 메뉴 키는 듣지 않는다 */
  private noticeDlg: NoticeDialog | null = null;
  /** 삭제 확인 대기 중인 슬롯 (2단계 클릭) */
  private deleteConfirmSlot: number | null = null;

  /** 씬 전환(페이드아웃) 진행 중 — 이중 클릭/키 입력으로 전환이 겹치는 것을 막는다 */
  private isTransitioning = false;

  /** 로비에서 돌아올 때 슬롯 화면으로 바로 (143차 — 멀티는 세션 → 슬롯 → 캐릭터 순) */
  private gotoSlots = false;

  constructor() {
    super({ key: 'MainMenuScene' });
  }

  init(data?: { gotoSlots?: boolean }): void {
    this.gotoSlots = data?.gotoSlots === true;
    // 197차 — 빈 start가 로비의 `{ gotoSlots: true }`를 다시 쓰지 않게 읽은 뒤 비운다
    this.sys.settings.data = {};
  }

  create(): void {
    setAmbience({ sea: 0.3, rain: 0 });   // 211차 — 메인 메뉴 — 잔잔한 파도
    void playMusic('menu');   // 261차 — 배경 음악: 새벽 항구
    this.view = 'main';
    this.selectedIndex = 0;
    this.confirmSlot = null;
    this.isTransitioning = false;

    this.drawBackground();
    this.drawTitle();

    if (this.gotoSlots && MultiplayerClient.isMulti) {
      // 세션까지 잡고 돌아왔다 — [새로 시작 / 이어하기]부터.
      // ⚠ 188차 — 구 구현은 곧장 '새 슬롯' 목록으로 보내서 145차 멀티 이어하기(저장 캐릭터로 재접속,
      //   `rejoinSession`)에 닿는 길이 없었다(AG ⑤a).
      this.view = 'start';
    }

    this.panelContainer = this.add.container(0, 0).setDepth(50);
    this.buildView();

    this.drawBottomBar();
    this.drawApiStatusPanel();
    this.setupKeyboard();
    void this.loadEnvironmentData();
    // 공공 OpenAPI 일괄 수집 (스타트업 1회 — 낚시지수/경락가/어획량 캐시)
    void ExternalDataStore.fetchAll();

    this.cameras.main.fadeIn(350, 1, 8, 18);

    // 342차 — 큰 업데이트로 저장 기록을 비웠으면 한 번 알린다(지울 저장이 있었던 사람에게만)
    this.noticeDlg = null;
    const note = takeSaveResetNotice();
    if (note) {
      const dlg = new NoticeDialog(this, '알림', note, () => this.closeNotice());
      this.add.existing(dlg);
      this.noticeDlg = dlg;
    }
  }

  /** 342차 — 알림 창 닫기(단추 · ✕ · Enter · ESC) */
  private closeNotice(): void {
    const dlg = this.noticeDlg;
    if (!dlg) return;
    this.noticeDlg = null;
    dlg.destroy();
    this.buildView();   // 슬롯 줄이 비워진 상태를 다시 그린다
  }

  // ═══════════════════════════════════════════════════
  // 배경 — 시간대 연동 바다 풍경
  // ═══════════════════════════════════════════════════
  private drawBackground(): void {
    const hour = new Date().getHours();
    const isNight = hour >= 20 || hour < 5;
    const isDusk = (hour >= 17 && hour < 20) || (hour >= 5 && hour < 7);

    const horizonY = GAME_HEIGHT * 0.58;
    const g = this.add.graphics().setDepth(0);

    // ── 하늘 (세로 밴드 그라데이션) ──
    const skyTop = isNight ? 0x040a18 : isDusk ? 0x2a1436 : 0x2a6a9e;
    const skyBottom = isNight ? 0x0e2238 : isDusk ? 0xc4552e : 0x7db8dc;
    const bands = 24;
    for (let i = 0; i < bands; i++) {
      const c = Phaser.Display.Color.Interpolate.ColorWithColor(
        Phaser.Display.Color.ValueToColor(skyTop),
        Phaser.Display.Color.ValueToColor(skyBottom),
        bands - 1, i,
      );
      g.fillStyle(Phaser.Display.Color.GetColor(c.r, c.g, c.b), 1);
      g.fillRect(0, (horizonY / bands) * i, GAME_WIDTH, horizonY / bands + 1);
    }

    // ── 바다 ──
    const seaTop = isNight ? 0x0a1d32 : isDusk ? 0x3a2a48 : 0x1d5580;
    const seaBottom = isNight ? 0x04101e : isDusk ? 0x1a1228 : 0x0e3450;
    for (let i = 0; i < bands; i++) {
      const c = Phaser.Display.Color.Interpolate.ColorWithColor(
        Phaser.Display.Color.ValueToColor(seaTop),
        Phaser.Display.Color.ValueToColor(seaBottom),
        bands - 1, i,
      );
      g.fillStyle(Phaser.Display.Color.GetColor(c.r, c.g, c.b), 1);
      const y0 = horizonY + ((GAME_HEIGHT - horizonY) / bands) * i;
      g.fillRect(0, y0, GAME_WIDTH, (GAME_HEIGHT - horizonY) / bands + 1);
    }

    // ── 달/해 + 수면 반사광 ──
    const orbX = GAME_WIDTH * 0.76;
    const orbY = 96;
    if (isNight) {
      const glow = this.add.circle(orbX, orbY, 34, 0xeef2dc, 0.12).setDepth(1);
      this.add.circle(orbX, orbY, 20, 0xeef2dc, 0.95).setDepth(1);
      this.add.circle(orbX + 7, orbY - 4, 16, skyTop, 1).setDepth(1);
      this.tweens.add({ targets: glow, alpha: 0.22, scale: 1.15, duration: 2600, yoyo: true, repeat: -1 });
    } else {
      const sun = this.add.circle(orbX, orbY, 26, isDusk ? 0xff9a4a : 0xffd75e, 1).setDepth(1);
      const glow = this.add.circle(orbX, orbY, 40, isDusk ? 0xff9a4a : 0xffd75e, 0.18).setDepth(1);
      this.tweens.add({ targets: [sun, glow], y: orbY + 4, duration: 4000, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    }
    // 반사광 기둥 (일렁이는 가로 조각들)
    for (let i = 0; i < 14; i++) {
      const ry = horizonY + 12 + i * 22;
      if (ry > GAME_HEIGHT - 30) break;
      const w = 46 - i * 2.4 + Math.random() * 16;
      const shard = this.add.rectangle(orbX + (Math.random() - 0.5) * 24, ry, w, 3,
        isNight ? 0xd8e4c8 : 0xffd75e, isNight ? 0.14 : 0.16).setDepth(2);
      this.tweens.add({
        targets: shard, alpha: 0.04, scaleX: 0.6,
        duration: 1600 + Math.random() * 1800, yoyo: true, repeat: -1, delay: Math.random() * 1500,
      });
    }

    // ── 별 (야간/황혼) ──
    if (isNight || isDusk) {
      for (let i = 0; i < 70; i++) {
        const star = this.add.rectangle(
          Phaser.Math.Between(0, GAME_WIDTH), Phaser.Math.Between(0, horizonY * 0.85),
          Phaser.Math.Between(1, 2), Phaser.Math.Between(1, 2),
          0xffffff, Phaser.Math.FloatBetween(0.25, 0.9),
        ).setDepth(1);
        this.tweens.add({
          targets: star, alpha: 0.08,
          duration: Phaser.Math.Between(900, 2600), yoyo: true, repeat: -1,
          delay: Phaser.Math.Between(0, 2200),
        });
      }
    }

    // ── 수평선 파도 라인 (애니메이션) ──
    const waveG = this.add.graphics().setDepth(3);
    this.time.addEvent({
      delay: 50, loop: true,
      callback: () => {
        const t = this.time.now / 900;
        waveG.clear();
        for (let row = 0; row < 6; row++) {
          const baseY = horizonY + 8 + row * 26;
          waveG.lineStyle(1, isNight ? 0x3a6a94 : 0x7fb8d8, 0.22 - row * 0.02);
          waveG.beginPath();
          for (let x = 0; x <= GAME_WIDTH; x += 10) {
            const y = baseY + Math.sin(x / (60 + row * 14) + t + row) * (2.5 + row * 0.5);
            if (x === 0) waveG.moveTo(x, y); else waveG.lineTo(x, y);
          }
          waveG.strokePath();
        }
      },
    });

    // ── 등대 실루엣 (좌측) + 점멸 등불 ──
    const lg = this.add.graphics().setDepth(4);
    const lx = 108, lyBase = horizonY + 6;
    lg.fillStyle(0x0a1626, 1);
    lg.fillRect(lx - 30, lyBase - 8, 110, 10);                  // 방파제 끝
    lg.fillRect(lx - 8, lyBase - 66, 16, 60);                   // 몸통
    lg.fillRect(lx - 12, lyBase - 76, 24, 12);                  // 등탑
    lg.fillTriangle(lx - 12, lyBase - 76, lx + 12, lyBase - 76, lx, lyBase - 88);
    const beacon = this.add.circle(lx, lyBase - 70, 4, 0xffd75e, 0.95).setDepth(5);
    this.tweens.add({ targets: beacon, alpha: 0.1, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

    // ── 원거리 배 실루엣 (집어등) ──
    const boat = this.add.container(GAME_WIDTH * 0.4, horizonY - 4).setDepth(4);
    const bg2 = this.add.graphics();
    bg2.fillStyle(0x0a1626, 1);
    bg2.fillRect(-26, -5, 52, 7);
    bg2.fillRect(-4, -16, 3, 12);
    boat.add(bg2);
    if (isNight) {
      const lamp = this.add.circle(10, -10, 2.5, 0xffe28a, 0.95);
      boat.add(lamp);
      this.tweens.add({ targets: lamp, alpha: 0.4, duration: 900, yoyo: true, repeat: -1 });
    }
    this.tweens.add({ targets: boat, y: horizonY - 1, duration: 3200, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

    // ── 떠 있는 찌 + 파문 (좌하단 포인트) ──
    const fbX = 240, fbY = GAME_HEIGHT * 0.78;
    const bobber = this.add.container(fbX, fbY).setDepth(5);
    const bobG = this.add.graphics();
    bobG.fillStyle(0xff5a3a, 1);
    bobG.fillEllipse(0, -4, 9, 11);
    bobG.fillStyle(0xfff2dd, 1);
    bobG.fillEllipse(0, 3, 7, 8);
    bobG.fillStyle(0x222222, 1);
    bobG.fillRect(-1, -14, 2, 6);
    bobber.add(bobG);
    this.tweens.add({ targets: bobber, y: fbY + 5, angle: 4, duration: 1900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    const ring = this.add.circle(fbX, fbY + 6, 10, 0x000000, 0).setStrokeStyle(1.5, 0xbfe0f0, 0.5).setDepth(4);
    this.tweens.add({ targets: ring, scale: 2.6, alpha: 0, duration: 2400, repeat: -1, ease: 'Sine.easeOut' });

    // ── 갈매기 ──
    for (let i = 0; i < 3; i++) {
      const gull = this.add.text(-40 - i * 180, Phaser.Math.Between(60, horizonY * 0.6), '⌒', {
        fontFamily: 'monospace', fontSize: '11px', color: isNight ? '#5a7a94' : '#e8f4fd',
      }).setAlpha(0.65).setDepth(2);
      this.tweens.add({
        targets: gull, x: GAME_WIDTH + 60,
        duration: Phaser.Math.Between(16000, 26000), repeat: -1, delay: i * 3000,
        onRepeat: () => { gull.x = -60; gull.y = Phaser.Math.Between(60, horizonY * 0.6); },
      });
    }
  }

  // ═══════════════════════════════════════════════════
  // 타이틀 로고 (252차 — 데이터로 굽는 픽셀 로고 · 그림 파일 없음)
  // ═══════════════════════════════════════════════════
  private drawTitle(): void {
    const T = TITLE_LOGO;
    const art = ensureTitleLogo(this);
    const wrap = this.add.container(GAME_WIDTH / 2 + T.offsetX, T.y).setDepth(11);
    // 정수 배율(1배) 그대로 — 칸이 고르게 보이게 화면 좌표도 정수로
    const logo = this.add.image(0, 0, art.key).setOrigin(0, 0);
    const left = -Math.round(logo.width / 2), top = -Math.round(logo.height / 2);
    logo.setPosition(left, top);
    // 찌(i의 점) — 로고와 따로 살짝 까딱인다
    const float = this.add.image(left + art.floatX, top + art.floatY, art.floatKey).setOrigin(0, 0);
    wrap.add([logo, float]);
    this.tweens.add({ targets: wrap, y: `+=${T.driftPx}`, duration: T.driftMs, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.tweens.add({ targets: float, y: `+=${T.bobPx}`, duration: T.bobMs, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }

  // ═══════════════════════════════════════════════════
  // 메뉴 뷰 구성 (main / start / slots)
  // ═══════════════════════════════════════════════════
  private buildView(): void {
    this.panelContainer.removeAll(true);
    this.rowObjs = [];
    this.selectedIndex = 0;
    this.confirmSlot = null;
    this.deleteConfirmSlot = null;

    switch (this.view) {
      case 'main': this.entries = this.buildMainEntries(); break;
      case 'mode': this.entries = this.buildModeEntries(); break;
      case 'start': this.entries = this.buildStartEntries(); break;
      case 'slots': this.entries = this.buildSlotEntries(); break;
    }

    const titleH = 54;
    const isSlot = this.view === 'slots';

    // 행 높이는 **내용으로 정한다** — 부제를 고정 오프셋(ry+38)에 박고 rowH를 46으로 두면
    // 라벨+부제 스택(≈38px)이 상자보다 커져 아래로 밀려 나온다(실측 위반 · 사용자 리포트).
    // 부제 텍스트를 먼저 만들어 실제 높이를 재고, 그 합으로 상자를 키운 뒤 스택을 세로 중앙에 놓는다.
    const SUB_GAP = 5;
    const ROW_PAD = 11;
    const LABEL_H = 20;
    const subTexts: (Phaser.GameObjects.Text | undefined)[] = this.entries.map((entry) => {
      if (!entry.sub) return undefined;
      return this.add.text(0, 0, entry.sub, {
        fontFamily: '\"Noto Sans KR\", sans-serif', fontSize: '10px',
        color: entry.disabled ? '#3a4652' : '#8B93A4', lineSpacing: 3,
        wordWrap: { width: PANEL_W - 68 },
      }).setOrigin(0, 0);
    });
    const rowHs = this.entries.map((_entry, i) => {
      const subH = subTexts[i]?.height ?? 0;
      const stack = LABEL_H + (subH ? SUB_GAP + subH : 0);
      return Math.max(isSlot ? SLOT_ROW_H : ROW_H, Math.ceil(stack + ROW_PAD * 2));
    });
    const rowTops: number[] = [];
    let flowY = PANEL_Y + titleH;
    rowHs.forEach((h) => { rowTops.push(flowY); flowY += h + 8; });
    const panelH = (flowY - 8) - PANEL_Y + 18;

    // 패널 프레임 — 336차: 다른 창과 같은 틀(각진 판 + 황동 가는 줄 + 리벳) · 제목은 황동 명판
    const frame = this.add.graphics();
    paintHudPanel(frame, PANEL_X, PANEL_Y, PANEL_W, panelH, { alpha: 0.94 });
    frame.fillStyle(UI.edge, 0.9);
    frame.fillRect(PANEL_X + 12, PANEL_Y + 40, PANEL_W - 24, 1);
    frame.fillStyle(UI.bevelHi, 0.5);
    frame.fillRect(PANEL_X + 12, PANEL_Y + 41, PANEL_W - 24, 1);
    this.panelContainer.add(frame);

    // 뷰 타이틀
    const viewTitle = this.view === 'main' ? '메인 메뉴'
      : this.view === 'mode' ? '플레이 방식'
      : this.view === 'start' ? '게임 시작'
      : this.slotMode === 'new' ? '새로 시작 — 슬롯 고르기' : '이어하기 — 슬롯 고르기';
    const titleText = this.add.text(PANEL_X + 24, PANEL_Y + 22, viewTitle, {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '12px', color: titleColor(), fontStyle: 'bold',
    }).setOrigin(0, 0.5);
    paintTitleMark(frame, PANEL_X + 24, PANEL_Y + 22, titleText.width, 12);
    this.panelContainer.add(titleText);

    // 항목 행
    this.entries.forEach((entry, i) => {
      const rowH = rowHs[i];
      const ry = rowTops[i];
      const bg = this.add.graphics();

      const sub = subTexts[i];
      const subH = sub?.height ?? 0;
      const stackH = LABEL_H + (subH ? SUB_GAP + subH : 0);
      const stackTop = isSlot ? ry + 4 : ry + (rowH - stackH) / 2;

      const label = this.add.text(PANEL_X + 34, stackTop + LABEL_H / 2, entry.label, {
        fontFamily: '"Noto Sans KR", sans-serif', fontSize: '16px', fontStyle: 'bold',
        color: entry.disabled ? '#4E5564' : '#F0ECE1',
      }).setOrigin(0, 0.5);
      sub?.setPosition(PANEL_X + 34, stackTop + LABEL_H + SUB_GAP);

      const hit = this.add.rectangle(PANEL_X + PANEL_W / 2, ry + rowH / 2, PANEL_W - 16, rowH, 0xffffff, 0.001)
        .setInteractive({ useHandCursor: !entry.disabled });
      hit.on('pointerover', () => {
        if (entry.disabled) return;
        this.selectedIndex = i;
        this.paintRows();
      });
      hit.on('pointerdown', () => {
        if (entry.disabled || this.isTransitioning) return;   // 전환(페이드) 중 재클릭 차단
        this.selectedIndex = i;
        this.paintRows();
        entry.action();
      });

      this.panelContainer.add([bg, label, hit]);
      if (sub) this.panelContainer.add(sub);
      this.rowObjs.push({ bg, label, sub, y: ry, h: rowH });

      // 슬롯 뷰: 데이터가 있는 슬롯에 삭제 버튼 (2단계 확인)
      if (this.view === 'slots' && i < SAVE_SLOT_COUNT && GameState.getSlotMeta(i + 1).exists) {
        this.addSlotDeleteButton(i + 1, ry, rowH);
      }
    });

    // 하단 조작 힌트
    const hint = this.add.text(PANEL_X + PANEL_W / 2, PANEL_Y + panelH + 14,
      this.view === 'main' ? '↑↓ 이동 · Enter 선택' : '↑↓ 이동 · Enter 선택 · ESC 뒤로',
      { fontFamily: '"Noto Sans KR", sans-serif', fontSize: '10px', color: '#697285' },
    ).setOrigin(0.5, 0);
    this.panelContainer.add(hint);

    this.paintRows();
  }

  /**
   * 슬롯 삭제 버튼 (행 우측) — 1차 클릭: 삭제 확인 표시, 2차 클릭: 삭제.
   * 다른 곳을 조작하면 확인 상태는 초기화된다.
   */
  private addSlotDeleteButton(slot: number, rowY: number, rowH: number): void {
    const bx = PANEL_X + PANEL_W - 46;
    const by = rowY + rowH / 2;

    const bg = this.add.graphics();
    const label = this.add.text(bx, by, '삭제', {
      fontFamily: '"Noto Sans KR", sans-serif', fontSize: '11px', color: '#ff9a9a', fontStyle: 'bold',
    }).setOrigin(0.5);

    const paint = (confirming: boolean): void => {
      bg.clear();
      bg.fillStyle(confirming ? 0x7a2020 : 0x3a2020, 0.95);
      bg.fillRect(bx - 28, by - 15, 56, 30);
      bg.lineStyle(1.5, confirming ? 0xff6a5a : 0x8a4a4a, 1);
      bg.strokeRect(bx - 28, by - 15, 56, 30);
      label.setText(confirming ? '확인' : '삭제');
      label.setColor(confirming ? '#ffffff' : '#ff9a9a');
    };
    paint(false);

    const hit = this.add.rectangle(bx, by, 56, 30, 0xffffff, 0.001)
      .setInteractive({ useHandCursor: true });
    hit.on('pointerover', () => label.setColor('#ffffff'));
    hit.on('pointerout', () => label.setColor(this.deleteConfirmSlot === slot ? '#ffffff' : '#ff9a9a'));
    hit.on('pointerdown', () => {
      if (this.isTransitioning) return;   // 전환 중 슬롯 삭제/뷰 재구축 차단
      if (this.deleteConfirmSlot === slot) {
        GameState.deleteSlot(slot);
        this.buildView();   // 슬롯 목록 갱신 (LOAD 뷰에서 저장이 모두 사라지면 빈 슬롯 표시)
      } else {
        this.deleteConfirmSlot = slot;
        paint(true);
        const row = this.rowObjs[slot - 1];
        row?.label.setText(`슬롯 ${slot} — 정말 삭제하시겠습니까?`);
        row?.label.setColor('#ff6a5a');
      }
    });

    this.panelContainer.add([bg, label, hit]);
  }

  /** 선택 표시 — 폰트/텍스트는 절대 바꾸지 않고 색 + 좌측 바 + 배경만 변경 */
  private paintRows(): void {
    this.rowObjs.forEach((row, i) => {
      const entry = this.entries[i];
      const selected = i === this.selectedIndex && !entry.disabled;
      row.bg.clear();
      // 336차 — 고른 줄 = 돋은 판 + 황동 띠 · 나머지 = 파인 칸
      if (selected) {
        row.bg.fillStyle(UI.edge, 1);
        row.bg.fillRect(PANEL_X + 12, row.y, PANEL_W - 24, row.h);
        row.bg.fillStyle(UI.brassDark, 1);
        row.bg.fillRect(PANEL_X + 13, row.y + 1, PANEL_W - 26, row.h - 2);
        row.bg.fillStyle(0x303746, 1);
        row.bg.fillRect(PANEL_X + 14, row.y + 2, PANEL_W - 28, row.h - 4);
        row.bg.fillStyle(UI.brass, 1);
        row.bg.fillRect(PANEL_X + 14, row.y + 2, 4, row.h - 4);
      } else {
        paintInsetSlot(row.bg, PANEL_X + 12, row.y, PANEL_W - 24, row.h, { alpha: entry.disabled ? 0.6 : 0.9 });
      }
      row.label.setColor(entry.disabled ? '#4E5564' : selected ? '#F6D58A' : '#F0ECE1');
    });
  }

  // ── 뷰별 항목 정의 ──────────────────────────────────
  private buildMainEntries(): MenuEntry[] {
    return [
      { label: '게임 시작', action: () => { this.view = 'mode'; this.buildView(); } },
      { label: '도감', action: () => this.openAnglerLog() },
      { label: '설정', action: () => this.openSettings() },
      // 공공데이터 이용약관의 출처 표시 의무 이행 화면
      { label: '데이터 출처', action: () => this.openCredits() },
      { label: '게임 종료', action: () => this.quitGame() },
    ];
  }

  /** 혼자 / 여럿이 (143차) — 멀티는 세션을 먼저 잡고 돌아온다 */
  private buildModeEntries(): MenuEntry[] {
    return [
      {
        label: '혼자 하기',
        sub: '이 컴퓨터에만 저장되는 나만의 바다',
        action: () => { MultiplayerClient.leave(); this.view = 'start'; this.buildView(); },
      },
      {
        label: '여럿이 하기',
        sub: '방을 열거나 코드로 참가해 같은 바다에서',
        action: () => this.fadeOutThen(240, () => this.scene.start('MultiplayerLobbyScene')),
      },
      { label: '뒤로', action: () => { this.view = 'main'; this.buildView(); } },
    ];
  }

  private buildStartEntries(): MenuEntry[] {
    const anySave = this.anySlotExists();
    return [
      { label: '새로 시작', sub: '처음부터 새 캐릭터로', action: () => { this.slotMode = 'new'; this.view = 'slots'; this.buildView(); } },
      {
        label: '이어하기',
        sub: anySave ? '저장해 둔 곳에서부터' : '아직 저장된 여정이 없습니다',
        disabled: !anySave,
        action: () => { this.slotMode = 'load'; this.view = 'slots'; this.buildView(); },
      },
      { label: '뒤로', action: () => { this.view = 'mode'; this.buildView(); } },
    ];
  }

  private buildSlotEntries(): MenuEntry[] {
    const entries: MenuEntry[] = [];
    for (let s = 1; s <= SAVE_SLOT_COUNT; s++) {
      const meta = GameState.getSlotMeta(s);
      if (meta.exists) {
        const when = meta.savedAt
          ? `${meta.savedAt.getFullYear()}.${String(meta.savedAt.getMonth() + 1).padStart(2, '0')}.${String(meta.savedAt.getDate()).padStart(2, '0')} ${String(meta.savedAt.getHours()).padStart(2, '0')}:${String(meta.savedAt.getMinutes()).padStart(2, '0')}`
          : '-';
        entries.push({
          label: `슬롯 ${s} — ${meta.nickname}`,
          sub: `Lv.${meta.level} · ${(meta.coins ?? 0).toLocaleString()}원 · 저장 ${when}`,
          action: () => this.onSlotPicked(s, true),
        });
      } else {
        entries.push({
          label: `슬롯 ${s} — 빈 슬롯`,
          sub: this.slotMode === 'new' ? '새 여정을 시작합니다' : '저장된 데이터가 없습니다',
          disabled: this.slotMode === 'load',
          action: () => this.onSlotPicked(s, false),
        });
      }
    }
    entries.push({
      label: '뒤로',
      action: () => { this.view = 'start'; this.buildView(); },   // 188차 — 멀티도 [새로 시작 / 이어하기]를 거친다
    });
    return entries;
  }

  private anySlotExists(): boolean {
    for (let s = 1; s <= SAVE_SLOT_COUNT; s++) {
      if (GameState.getSlotMeta(s).exists) return true;
    }
    return false;
  }

  // ── 슬롯 선택 처리 ──────────────────────────────────
  private onSlotPicked(slot: number, exists: boolean): void {
    if (this.isTransitioning) return;   // 이중 시작 방지 (startNewGameInSlot 재실행 차단)
    if (this.slotMode === 'load') {
      if (!exists) return;
      if (!GameState.loadFromSlot(slot)) return;
      // 145차 이어하기 — 멀티면 저장된 캐릭터 그대로 세션에 다시 붙는다(새로 만들지 않는다).
      if (MultiplayerClient.isMulti) { void this.rejoinSession(); return; }
      this.startAdventure();
      return;
    }
    // NEW GAME: 기존 데이터가 있으면 2단계 확인 (덮어쓰기)
    if (exists && this.confirmSlot !== slot) {
      this.confirmSlot = slot;
      const row = this.rowObjs[slot - 1];
      row?.label.setText(`슬롯 ${slot} — 덮어쓰시겠습니까? (다시 선택)`);
      row?.label.setColor('#ff8a5a');
      return;
    }
    GameState.startNewGameInSlot(slot);
    // 138차 — 새 게임은 캐릭터 만들기를 거친다(이어하기는 곧장 필드로)
    this.fadeOutThen(280, () => this.scene.start('CharacterCreateScene'));
  }

  /**
   * 페이드아웃 후 액션 — **폴백 타이머 + 이중 실행 가드** (46차 RegionFieldScene·52차
   * WorldMapScene와 동일 패턴). `camerafadeoutcomplete` 단독 대기는 fadeIn 중에 다시
   * fadeOut이 걸리면 이벤트가 발화하지 않아 **검정 화면에서 멈춘다** — 도감/설정에서
   * 돌아온 직후(fadeIn 220ms) 같은 항목을 다시 고르면 재현되는 경로였다.
   */
  private fadeOutThen(fadeMs: number, action: () => void, rgb: [number, number, number] = [1, 8, 18]): void {
    if (this.isTransitioning) return;
    this.isTransitioning = true;
    let done = false;
    const run = (): void => {
      if (done) return;
      done = true;
      action();
    };
    this.cameras.main.fadeOut(fadeMs, rgb[0], rgb[1], rgb[2]);
    this.cameras.main.once('camerafadeoutcomplete', run);
    this.time.delayedCall(fadeMs + 150, run);
  }

  /** 하위 씬에서 복귀(resume) 시 — 페이드인 + 전환 잠금 해제 */
  private onReturnFadeIn(): void {
    this.events.once('resume', () => {
      this.isTransitioning = false;
      this.cameras.main.fadeIn(220, 1, 8, 18);
    });
  }

  /**
   * 저장된 캐릭터로 세션에 재접속한다 (145차).
   * 서버는 이름이 아니라 `userId`로 사람을 알아보므로, 같은 기기에서 같은 슬롯을 열면
   * **마지막에 서 있던 자리**(`MultiplayerClient.resume`)까지 돌려받는다.
   */
  private async rejoinSession(): Promise<void> {
    const name = GameState.player.nickname;
    const res = await MultiplayerClient.claimName(name, characterLook());
    if (!res.ok) {
      this.setSlotNotice(res.duplicate
        ? '같은 이름이 이미 접속해 있습니다.'
        : (res.reasonKo ?? '세션에 접속하지 못했습니다.'));
      return;
    }
    const r = MultiplayerClient.resume;
    // 305차 — 서버가 기억한 자리가 홈타운이면 그 집 id도 넘긴다(남의 집이면 필드 init이 내 집으로 돌린다 — 방문 허락이 없다)
    this.fadeOutThen(320, () => showLoadingThen('맵 불러오는 중', () => whenPlayerSheetReady(() => this.scene.start('RegionFieldScene', {
      region: r?.regionId || 'hometown',
      ...(r?.homeId ? { hometownOwner: r.homeId } : {}),
    }), () => setLoadingStage('캐릭터 준비 중'))));
  }

  /** 슬롯 화면 하단 안내 — 실패 사유를 그 자리에 보여준다 */
  private setSlotNotice(msg: string): void {
    const row = this.rowObjs[0];
    row?.label.setText(msg);
    row?.label.setColor('#ff8a5a');
  }

  private startAdventure(): void {
    // 시작 지점 = 홈타운(집) — 출조는 버스정류장/전국 지도에서 (HOMETOWN_HOME_SPEC)
    this.fadeOutThen(320, () => showLoadingThen('맵 불러오는 중', () => whenPlayerSheetReady(() => this.scene.start('RegionFieldScene', { region: 'hometown' }), () => setLoadingStage('캐릭터 준비 중'))));
  }

  // ── 도감 / 설정 / 종료 ─────────────────────────────
  private openAnglerLog(): void {
    this.fadeOutThen(200, () => {
      this.scene.pause('MainMenuScene');
      this.scene.launch('AnglerLogScene', { returnScene: 'MainMenuScene' });
    });
    this.onReturnFadeIn();
  }

  /** 데이터 출처·저작권 고지 (공공데이터 이용약관 출처 표시 의무) */
  private openCredits(): void {
    this.fadeOutThen(200, () => {
      this.scene.pause('MainMenuScene');
      this.scene.launch('CreditsScene', { returnScene: 'MainMenuScene' });
    });
    this.onReturnFadeIn();
  }

  private openSettings(): void {
    this.fadeOutThen(200, () => {
      this.scene.pause('MainMenuScene');
      this.scene.launch('SettingsScene', { returnScene: 'MainMenuScene' });
    });
    this.onReturnFadeIn();
  }

  private quitGame(): void {
    this.fadeOutThen(420, () => {
      // 저장은 집 침대에서만 (HOMETOWN_HOME_SPEC) — 종료 시 자동 저장하지 않는다.
      window.close();
      // 브라우저는 스크립트가 열지 않은 탭의 window.close()를 무시한다 — 여기 도달하면
      // 안내를 잠시 보여주고 **메뉴를 다시 활성화**한다. (구 구현은 isTransitioning이
      // true로 남아 메뉴 전체가 영구 잠기는 소프트락 — 2026-08-10 전수검사에서 발견)
      const msg = this.add.text(GAME_WIDTH / 2, GAME_HEIGHT / 2,
        GameState.isDirty
          ? '저장되지 않은 진행이 있습니다 — 집 침대에서 저장할 수 있습니다.\n창을 닫아 게임을 종료하세요.'
          : '창을 닫아 게임을 종료하세요.', {
          ...worldLabelStyle(16, { align: 'center' }), lineSpacing: 6,   // 257차 — 바탕 상자 없이 흰 테 글자
        }).setOrigin(0.5).setDepth(200);
      this.cameras.main.fadeIn(200, 0, 0, 0);
      this.time.delayedCall(2600, () => { msg.destroy(); this.isTransitioning = false; });
    }, [0, 0, 0]);
  }

  // ═══════════════════════════════════════════════════
  // 하단 정보 바 (시간 + 실황 환경)
  // ═══════════════════════════════════════════════════
  private drawBottomBar(): void {
    const barY = GAME_HEIGHT - 26;
    const bg = this.add.graphics().setDepth(40);
    bg.fillStyle(0x0f1013, 0.85);
    bg.fillRect(0, barY - 6, GAME_WIDTH, 32);

    const timeText = this.add.text(16, barY, '', {
      fontFamily: 'monospace', fontSize: '11px', color: '#F6D58A',
    }).setDepth(41);
    const tick = (): void => {
      const now = new Date();
      timeText.setText(`${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`);
    };
    tick();
    this.time.addEvent({ delay: 1000, loop: true, callback: tick });

    this.environmentText = this.add.text(GAME_WIDTH / 2, barY, '실황 환경 데이터 로드 중...', {
      fontFamily: 'monospace', fontSize: '11px', color: '#697285',
    }).setOrigin(0.5, 0).setDepth(41);

    this.add.text(GAME_WIDTH - 16, barY, 'v0.7 dev', {
      fontFamily: 'monospace', fontSize: '11px', color: '#4D5461',
    }).setOrigin(1, 0).setDepth(41);

    // ── 리소스 저작권 푸터 (2026-09-02 사용자 지시 — "리소스 사용은 메인화면에서 남겨야") ──
    //  요약 한 줄 상시 표기 + 전체 목록은 [데이터 출처](CreditsScene ← DataAttributions.ts).
    //  ⚠ 새 외부 리소스(위성·DEM 등)를 쓰게 되면 DataAttributions 등록과 함께 이 줄도 갱신할 것
    //    (Sentinel-2는 이용약관상 출처 표기 의무 — 래스터 보강 스펙 §7).
    this.add.text(GAME_WIDTH / 2, barY - 17,
      '지도 © OpenStreetMap contributors (ODbL) · © Copernicus Sentinel data 2026 · 에셋 Kenney (CC0) · FisherG · 기상청/해양수산부/MAFRA/KOSIS 공공데이터 — 전체 출처: 메뉴 [데이터 출처]', {
        fontFamily: 'monospace', fontSize: '9px', color: '#545C6B',
      }).setOrigin(0.5, 0).setDepth(41);
  }

  // ═══════════════════════════════════════════════════
  // API 연동 상태 패널 (좌하단 — 소스별 실데이터/Mock)
  // ═══════════════════════════════════════════════════
  private drawApiStatusPanel(): void {
    this.apiStatusRows = [];
    const list = ExternalDataStore.getApiStatusList();
    const rowH = 15;
    const panelW = 252;
    const panelH = 24 + list.length * rowH + 8;
    const x = 12;
    // 381 B 뒤 — 출처 줄(바닥 띠 위 17px) 위로 띄운다(창 바닥이 출처 줄 앞부분을 덮고 있었다)
    const y = GAME_HEIGHT - 26 - 17 - 8 - panelH;

    const bg = this.add.graphics().setDepth(40);
    paintHudPanel(bg, x, y, panelW, panelH, { alpha: 0.8, studs: false, shadow: false });

    this.add.text(x + 10, y + 7, '실시간 데이터 연동', {
      fontFamily: 'monospace', fontSize: '10px', color: '#F6D58A',
    }).setDepth(41);

    for (let i = 0; i < list.length; i++) {
      const ry = y + 24 + i * rowH + 5;
      const dot = this.add.circle(x + 14, ry, 3, 0x5a6a78, 1).setDepth(41);
      const text = this.add.text(x + 24, ry - 5, '', {
        fontFamily: 'monospace', fontSize: '10px', color: '#697285',
      }).setDepth(41);
      this.apiStatusRows.push({ dot, text });
    }
    this.refreshApiStatus();
  }

  /** 상태 갱신 — 수집 전/후 공용 (실데이터 초록 / Mock 주황 / 수집 중 회색) */
  private refreshApiStatus(): void {
    const list = ExternalDataStore.getApiStatusList();
    for (let i = 0; i < this.apiStatusRows.length && i < list.length; i++) {
      const row = this.apiStatusRows[i];
      const s = list[i];
      if (!row.text.active) continue;
      const pending = s.detail === '수집 중';
      row.dot.setFillStyle(pending ? 0x5a6a78 : s.live ? 0x3ade7e : 0xe8963a, 1);
      row.text.setText(`${s.name}  ${s.detail}`);
      row.text.setColor(pending ? '#697285' : s.live ? '#8fd8ae' : '#d8a878');
    }
  }

  private async loadEnvironmentData(): Promise<void> {
    // 공공 API 수집 완료 후 연동 상태 패널 갱신 + 하단 정보 티커 가동
    await ExternalDataStore.fetchAll();
    if (!this.scene.isActive()) return;
    this.refreshApiStatus();
    this.buildTickerMessages();
    this.startTicker();
  }

  // ═══════════════════════════════════════════════════
  // 하단 정보 티커 — 서비스 지역별 환경/시세/어획량/입질 전망 순환
  // ═══════════════════════════════════════════════════
  /**
   * 지역별 4종 메시지 생성:
   * ① 실황 환경 + 7단계 낚시 등급 ② 경락 시세 변동 TOP5(거래량×지역 선호)
   * ③ 어획량 상위 어종 ④ 선호 어종 입질 확률(서식 환경별)
   */
  private buildTickerMessages(): void {
    const kindLabel: Record<string, string> = {
      clear: '맑음', partly: '구름많음', cloudy: '흐림', rain: '비',
      sleet: '진눈깨비', snow: '눈', shower: '소나기', fog: '안개',
    };
    const msgs: string[] = [];

    for (const regionId of ExternalDataStore.getServicedRegionIds()) {
      const name = ExternalDataStore.getRegionName(regionId);

      // ① 실황 환경 + 낚시 등급 (7단계)
      const kma = ExternalDataStore.getKmaWeather(regionId);
      const marine = ExternalDataStore.getRegionMarineWeather(regionId);
      const grade = ExternalDataStore.getFishingGrade(regionId);
      const envParts: string[] = [kindLabel[ExternalDataStore.getWeatherKind(regionId)] ?? ''];
      if (kma?.tempC !== undefined) envParts.push(`기온 ${kma.tempC}°C`);
      const waterTemp = ExternalDataStore.getWaterTempC(regionId);
      if (waterTemp !== undefined) envParts.push(`수온 ${waterTemp.toFixed(1)}°C`);
      else {   // 289차 — 실측이 없으면 입질이 쓰는 평년 수온(지역 × 달)을 「약」으로 보인다
        const kp = kstParts();
        envParts.push(`수온 약 ${climatologySstC(regionId, Number(kp.mo), Number(kp.d)).toFixed(0)}°C`);
      }
      const wind = kma?.windSpeedMs ?? marine?.windSpeedMs;
      if (wind !== undefined) envParts.push(`풍속 ${wind}m/s`);
      const wave = ExternalDataStore.getWaveHeightM(regionId);
      if (wave !== undefined) envParts.push(`파고 ${wave}m`);
      msgs.push(`[${name}] ${envParts.filter(Boolean).join(' · ')} | 낚시하기 ${grade.label}`);

      // ② 경락 시세 변동 TOP5
      const movers = ExternalDataStore.getTopMarketMovers(regionId, 5);
      if (movers.length > 0) {
        const line = movers.map((m, i) => {
          const arrow = m.changePct > 0 ? `▲${m.changePct}%` : m.changePct < 0 ? `▼${Math.abs(m.changePct)}%` : '보합';
          return `${i + 1}위 ${m.name} ${m.pricePerKg.toLocaleString()}원/kg ${arrow}`;
        }).join(' · ');
        msgs.push(`[${name} 경락 시세] ${line}`);
      }

      // ③ 어획량 상위 어종
      const catches = ExternalDataStore.getRegionTopCatch(regionId, 5);
      if (catches.length > 0) {
        const period = catches[0].period;
        // 252차 — 가상 데이터(period 'mock')면 시점을 빼고 띠에 「mock」을 쓰지 않는다(R1)
        const periodLabel = period.length === 6 ? `${period.slice(0, 4)}.${period.slice(4)}` : period === 'mock' ? '' : period;
        const line = catches.map((c) => `${c.speciesName} ${c.value.toLocaleString()}${c.unit}`).join(' · ');
        msgs.push(`[${name} 어획량${periodLabel ? ` ${periodLabel}` : ''}] ${line}`);
      }

      // ④ 선호 어종 입질 확률 (서식 환경별)
      const outlook = ExternalDataStore.getRegionBiteOutlook(regionId, 4);
      if (outlook.length > 0) {
        const line = outlook.map((o) => `${o.name}(${o.habitatLabel}·${o.layerLabel}) ${o.pct}%`).join(' · ');
        msgs.push(`[${name} 입질 전망] ${line}`);
      }
    }

    this.tickerMsgs = msgs;
    this.tickerIdx = 0;
  }

  /** 8초 간격 페이드 순환 표시 */
  private startTicker(): void {
    const text = this.environmentText;
    if (!text || !text.active || this.tickerMsgs.length === 0) return;

    const apply = (msg: string): void => {
      if (!text.active) return;
      text.setText(msg);
      text.setColor('#F6D58A');
      // 긴 메시지(시세 TOP5 등)가 좌측 시계/우측 버전 표기와 겹치지 않도록 축소
      text.setScale(1);
      if (text.width > 1060) text.setScale(1060 / text.width);
    };
    const fadeTo = (msg: string): void => {
      if (!text.active) return;
      this.tweens.add({
        targets: text, alpha: 0, duration: 220,
        onComplete: () => {
          apply(msg);
          if (text.active) this.tweens.add({ targets: text, alpha: 1, duration: 220 });
        },
      });
    };

    // 첫 메시지는 즉시 표시 ("로드 중" 공백 제거), 이후 순환은 페이드 전환
    apply(this.tickerMsgs[0]);
    this.tickerEvent?.remove();
    this.tickerEvent = this.time.addEvent({
      delay: 8000, loop: true,
      callback: () => {
        this.tickerIdx = (this.tickerIdx + 1) % this.tickerMsgs.length;
        fadeTo(this.tickerMsgs[this.tickerIdx]);
      },
    });
  }

  // ═══════════════════════════════════════════════════
  // 키보드 내비게이션
  // ═══════════════════════════════════════════════════
  private setupKeyboard(): void {
    const move = (dir: number): void => {
      if (this.noticeDlg) return;
      const n = this.entries.length;
      let next = this.selectedIndex;
      // disabled 항목 건너뛰기
      for (let step = 0; step < n; step++) {
        next = (next + dir + n) % n;
        if (!this.entries[next]?.disabled) break;
      }
      if (next !== this.selectedIndex) playSfx('tab');
      this.selectedIndex = next;
      this.confirmSlot = null;
      this.deleteConfirmSlot = null;
      this.paintRows();
    };

    this.input.keyboard?.on('keydown-UP', () => move(-1));
    this.input.keyboard?.on('keydown-DOWN', () => move(1));
    const activate = (): void => {
      if (this.noticeDlg) { this.closeNotice(); return; }
      if (this.isTransitioning) return;   // 전환(페이드) 중 Enter 연타 차단
      const entry = this.entries[this.selectedIndex];
      if (entry && !entry.disabled) { playUiClick(); entry.action(); }
    };
    this.input.keyboard?.on('keydown-ENTER', activate);
    this.input.keyboard?.on('keydown-SPACE', activate);

    this.input.keyboard?.on('keydown-ESC', () => {
      if (this.noticeDlg) { this.closeNotice(); return; }
      if (this.view === 'slots') { this.view = 'start'; this.buildView(); }
      else if (this.view === 'start' || this.view === 'mode') { this.view = 'main'; this.buildView(); }
    });
  }
}
