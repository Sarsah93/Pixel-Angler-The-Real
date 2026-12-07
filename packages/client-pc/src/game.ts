/**
 * @file game.ts
 * @description Phaser 게임 인스턴스 팩토리 — 부작용 없는 순수 모듈
 *
 * main.ts(엔트리)만 createGame()을 호출한다. 이 파일은 import해도
 * 아무것도 실행되지 않으므로, 테스트 하네스가 모듈을 다시 평가해도
 * 두 번째 Phaser.Game이 생성되지 않는다.
 *
 * 이중 생성 가드: Vite dev(HMR)나 검증 하네스의 동적 import(`import('/src/main.ts')`)로
 * 모듈이 재평가되어도 `globalThis.__PIXEL_ANGLER_GAME` 싱글턴을 재사용한다.
 * (과거 이 가드가 없어 하네스 import 시 캔버스가 2개 생기고 640px 오프셋으로
 *  겹쳐 보이는 검증 아티팩트가 있었음 — 2026-07-16 검증에서 발견)
 */

import Phaser from 'phaser';
import { PHASER_CONFIG } from './PhaserConfig.js';
import { installAudioUnlock } from './audio/Sfx.js';
import { BootScene } from './scenes/BootScene.js';
import { MainMenuScene } from './scenes/MainMenuScene.js';
import { CharacterCreateScene } from './scenes/CharacterCreateScene.js';
import { MultiplayerLobbyScene } from './scenes/MultiplayerLobbyScene.js';
import { WorldMapScene } from './scenes/WorldMapScene.js';
import { RegionFieldScene } from './scenes/RegionFieldScene.js';
import { HomeInteriorScene } from './scenes/HomeInteriorScene.js';
import { FirstPersonFishingScene } from './scenes/FirstPersonFishingScene.js';
import { AnglerLogScene } from './scenes/AnglerLogScene.js';
import { SettingsScene } from './scenes/SettingsScene.js';
import { CreditsScene } from './scenes/CreditsScene.js';
import { GameState } from './store/GameState.js';
import { fillPlayerAge } from '@tra/core';
import { initDevTuningPanel } from './dev/DevTuningPanel.js';
import { initDevPerfOverlay } from './dev/DevPerfOverlay.js';
import { initDevConsolePanel } from './dev/DevConsolePanel.js';
import { installI18n, setTextFiller } from './i18n/I18n.js';
import { installUiFontPolicy, loadUiFonts } from './ui/UiTheme.js';
import { installTextQuality } from './ui/TextQuality.js';
import { installGameCursor } from './ui/GameCursor.js';
import { installSharpPresent } from './ui/SharpPresent.js';
import { installLeaveGuard } from './LeaveGuard.js';
import { applyColorAssist, cursorOptionsOf, loadSettings } from './scenes/SettingsScene.js';
import { installUiClickSound } from './audio/UiClickHook.js';
import { setGuideTipsEnabled } from './ui/GuideTour.js';
import { installLoaderRetry } from './boot/NetRetry.js';
import { startPackManifest } from './boot/PackedImages.js';

/** 싱글턴 보관 키 — HMR/재평가를 넘어 유지된다 */
const GAME_KEY = '__PIXEL_ANGLER_GAME';

type GameHolder = { [GAME_KEY]?: Phaser.Game };

/**
 * 게임 인스턴스 생성 (또는 기존 인스턴스 재사용).
 * 엔트리(main.ts)에서만 호출할 것 — 다른 모듈은 game 인스턴스가 필요하면
 * 이 함수를 호출하지 말고 씬의 `this.game`을 쓰는 것이 원칙.
 */
export function createGame(): Phaser.Game {
  // 이중 생성 가드 — 이미 만들어진 인스턴스가 있으면 재사용
  const holder = globalThis as GameHolder;
  const existing = holder[GAME_KEY];
  if (existing) return existing;

  GameState.initialize();
  // 텍스트 렌더 품질 — Phaser.Game 생성 전에 프로토타입을 덮어야 모든 Text가 탄다 (143차)
  installTextQuality();
  // 251차 — 색 구분 보정 · 모양으로도 표시(HUD가 처음 그려지기 전에)
  applyColorAssist(loadSettings());
  // 277차 — 안내 말풍선 켜고 끄기(설정 「화면」 탭)
  setGuideTipsEnabled(loadSettings().showGuideTips !== false);
  // 335차 — 글꼴 정책(픽셀 글꼴의 제 크기로 옮긴다)도 Text 생성 전에. 글꼴 파일은 지금부터 싣고 BootScene이 끝나기를 기다린다
  installUiFontPolicy(loadSettings().uiFont === 'system' ? 'system' : 'pixel');
  if (loadSettings().uiFont !== 'system') void loadUiFonts();
  // 다국어 훅 — Phaser Text 생성 전에 설치해야 모든 텍스트가 사전을 탄다 (117차)
  installI18n(loadSettings().language === 'en' ? 'en' : 'ko');
  // 359 — 이야기 글의 주인공 나이 자리 표시(캐릭터 만들기에서 고른 나이)
  setTextFiller((s) => fillPlayerAge(s, GameState.playerAge));
  // dev 전용 튜닝 슬라이더 오버레이 (F8) — 프로덕션에서는 즉시 반환/데드코드 제거
  initDevTuningPanel();
  initDevPerfOverlay();
  // dev 전용 크리에이티브 콘솔 (F10) — 아이템/어종 지급·무적·도감 해금
  initDevConsolePanel();
  // 211차 — 첫 클릭 · 키 입력에 오디오를 깨운다(브라우저 자동재생 정책)
  installAudioUnlock();

  // 씬 등록 순서가 곧 씬 키 우선순위
  const config: Phaser.Types.Core.GameConfig = {
    ...PHASER_CONFIG,
    scene: [
      BootScene,
      MainMenuScene,
      MultiplayerLobbyScene,
      CharacterCreateScene,
      WorldMapScene,
      RegionFieldScene,
      HomeInteriorScene,
      FirstPersonFishingScene,
      AnglerLogScene,
      SettingsScene,
      CreditsScene,
    ],
  };

  // 371 앞 — 요청 수 제한(429) · 끊김이면 다시 받기 · 켤 때 그림은 묶은 판으로(목록을 지금 받기 시작 — BootScene이 기다린다)
  installLoaderRetry();
  startPackManifest();
  installStaleTextGuard();
  installKeyRepeatGuard();   // 300 D — 누르고 있는 키의 반복 입력은 게임에 넣지 않는다
  const game = new Phaser.Game(config);
  holder[GAME_KEY] = game;
  installCrashGuards(game);
  // 332차 — 진행 중인 판을 브라우저 쪽에서 벗어나게 하는 길(새로고침 키 · 뒤로 가기 · 끌어다 놓기 · 오른쪽 클릭 메뉴 …)을 막는다
  installLeaveGuard(game);
  // 336차 — 창이 정수 배가 아닐 때(1920 폭 = 1.5배) 글자 · 도트가 번지지 않게 정수 배로 키운 뒤 줄여 보여 준다
  installSharpPresent(game, loadSettings().sharpScale !== false, loadSettings().integerScale === true);
  // 250차 — 게임 마우스 포인터(찌 화살 · 누를 수 있는 곳은 흰 테) · 251차 — 설정 「접근성」의 색 · 테 · 크기
  installGameCursor(game, cursorOptionsOf(loadSettings()));
  // 252차 — 누를 수 있는 곳(손 커서)을 누르면 딸깍
  installUiClickSound(game);
  return game;
}

/**
 * Vite HMR용 게임 인스턴스 정리.
 *
 * Phaser 씬은 모듈이 갱신되어도 기존 Game 인스턴스 안에 남아 있으므로,
 * UI 모듈만 바뀐 상태에서 싱글턴을 재사용하면 구 패널 클래스가 계속 그려질
 * 수 있다. 엔트리의 HMR dispose에서 호출해 다음 평가 때 최신 씬 클래스로
 * 게임을 다시 만들 수 있게 한다.
 */
export function disposeGame(): void {
  const holder = globalThis as GameHolder;
  const existing = holder[GAME_KEY];
  if (!existing) return;

  try {
    existing.destroy(true);
  } finally {
    delete holder[GAME_KEY];
  }
}

/**
 * 파괴된 Text 갱신 방어 (191차 — 마지막 방어선).
 *
 * Phaser 씬 인스턴스는 재사용되어 클래스 필드가 직전 세대의 **파괴된** Text를 붙잡고 있을 수 있다.
 * 그 Text에 `setText`/`setColor`가 한 번만 닿아도 `updateText → Frame.setSize → updateUVs`가
 * `data.drawImage`(data = null)에서 예외를 내고 그 씬은 그리다 만 채 멈춘다
 * (2026-08-29 홈타운 재진입 · 2026-10-01 두 번째 캐릭터 만들기 — 둘 다 같은 스택).
 * 원인은 각 씬의 create/init 리셋으로 고치고, 여기서는 **놓친 경로가 있어도 게임이 멈추지 않게**
 * 죽은 Text의 갱신을 무시하고 경고만 남긴다(다음 재현에서 스택으로 출처를 찾는다).
 */
/**
 * 300 D — 누르고 있는 키의 반복 입력(OS 오토리피트)을 게임에 넣지 않는다.
 *  Phaser는 `addKey`로 만든 Key가 없는 코드의 keydown을 반복마다 다시 흘려, U를 누르고 있으면 채비 창이 초당 수십 번 열리고 닫혔다
 *  (실측 keydown 5 → 토글 5). 창 · 대화 · 상호작용 단축키는 「한 번 누름 = 한 번」이어야 한다.
 *  글을 치는 DOM 입력(`ui/TextInput` — 백스페이스 꾹)과 목록을 훑는 화살표 · Page · Home · End는 그대로 둔다.
 *  window 캡처 단계에서 끊으므로 Phaser(버블)에는 닿지 않는다. HMR로 게임을 다시 만들어도 한 번만 건다.
 */
const KEY_REPEAT_KEEP = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End']);
let keyRepeatGuardOn = false;
function installKeyRepeatGuard(): void {
  if (keyRepeatGuardOn || typeof window === 'undefined') return;
  keyRepeatGuardOn = true;
  window.addEventListener('keydown', (ev) => {
    if (!ev.repeat || KEY_REPEAT_KEEP.has(ev.key)) return;
    const el = ev.target as HTMLElement | null;
    if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
  }, { capture: true });
}

function installStaleTextGuard(): void {
  const proto = Phaser.GameObjects.Text.prototype as unknown as {
    updateText: (this: Phaser.GameObjects.Text) => Phaser.GameObjects.Text;
    __staleGuard?: boolean;
  };
  if (proto.__staleGuard) return;
  proto.__staleGuard = true;
  const orig = proto.updateText;
  let warned = 0;
  proto.updateText = function (this: Phaser.GameObjects.Text) {
    const frame = this.frame as (Phaser.Textures.Frame & { data?: unknown }) | undefined;
    if (!this.scene || !frame || !frame.data) {
      if (warned++ < 5) console.warn('[StaleTextGuard] 파괴된 Text 갱신을 건너뜀', JSON.stringify(this.text?.slice?.(0, 40) ?? ''), new Error().stack);
      return this;
    }
    return orig.call(this);
  };
}

/**
 * "에러 표시 없는 검은 화면" 방어 2종 (2026-08-10 전수검사).
 *
 * 1) WebGL 컨텍스트 유실 — GPU 부하·드라이버 리셋 시 캔버스가 JS 에러 0으로 검게 멈춘다
 *    (씬은 계속 활성이라 유저는 원인을 알 수 없음). 안내 오버레이를 띄우고 클릭 시 새로고침.
 *    브라우저가 컨텍스트를 복구(webglcontextrestored)하면 오버레이는 자동 제거된다.
 *    266차 — 다른 창 · 탭에 있다가 돌아올 때 브라우저가 컨텍스트를 끊었다 돌려주는 일이 잦다(사용자 리포트 「돌아오면 검정 화면」).
 *    Phaser 3.90은 텍스처 · 셰이더를 되살리지만 **RenderTexture 내용은 비어 있다** — 씬이 `RESTORE_WEBGL`에 청크 · 지붕 · 건물 아틀라스 · 집 어둠을 다시 굽는다.
 *    그래서 오버레이는 「되살리는 중」이고, 돌아오지 않을 때만 클릭 새로고침이다.
 * 2) 처리되지 않은 런타임 예외 — 씬 create 도중 예외가 나면 그 씬이 그리다 만 채 멈춰
 *    검은 화면처럼 보인다. 콘솔을 열지 않아도 알 수 있게 상단 배너로 1회 노출한다.
 */
function installCrashGuards(game: Phaser.Game): void {
  const makeDiv = (css: string, html: string): HTMLDivElement => {
    const div = document.createElement('div');
    div.style.cssText = css;
    div.innerHTML = html;
    document.body.appendChild(div);
    return div;
  };

  // ── 1) WebGL 컨텍스트 유실 오버레이 ──
  game.events.once(Phaser.Core.Events.READY, () => {
    const canvas = game.canvas;
    if (!canvas) return;
    let lostOverlay: HTMLDivElement | null = null;
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();   // 기본 처리를 막아야 복구(restored) 이벤트를 받을 수 있다
      if (lostOverlay) return;
      lostOverlay = makeDiv(
        'position:fixed;inset:0;z-index:99999;display:flex;flex-direction:column;align-items:center;justify-content:center;'
        + 'background:#05090f;color:#d0e8f5;font-family:"Noto Sans KR",sans-serif;text-align:center;cursor:pointer;',
        '<div style="font-size:20px;font-weight:bold;margin-bottom:12px;">화면을 되살리는 중입니다</div>'
        + '<div style="font-size:14px;color:#8faabf;line-height:1.7;">그래픽 장치(WebGL) 연결이 잠시 끊겼습니다 — 다른 창 · 프로그램의 GPU 사용이 원인일 수 있습니다.<br>'
        + '보통 몇 초 안에 그대로 돌아옵니다. 돌아오지 않으면 화면을 클릭해 새로고침하세요. (마지막 침대 저장 이후 진행은 복구되지 않습니다)</div>',
      );
      lostOverlay.addEventListener('click', () => location.reload());
      console.error('[PixelAngler] WebGL context lost — 오버레이 표시');
    });
    canvas.addEventListener('webglcontextrestored', () => {
      lostOverlay?.remove();
      lostOverlay = null;
      console.warn('[PixelAngler] WebGL context restored — 씬이 RenderTexture 그림을 다시 굽는다(RESTORE_WEBGL)');
    });
  });

  // ── 2) 전역 런타임 에러 배너 (1회) ──
  let errorBannerShown = false;
  const reportRuntimeError = (error: unknown, source: string, location = ''): void => {
    const err = error instanceof Error ? error : undefined;
    const message = String(err?.message ?? error ?? '알 수 없는 오류');
    const stack = err?.stack ?? '';
    const scenes = game.scene.getScenes(true).map((s) => s.scene.key).join(',') || '(없음)';
    // 배너는 짧게 유지하되, 다음 재현에서 원인을 잃지 않도록 전체 진단을 남긴다.
    console.error('[PixelAngler] 런타임 오류', {
      source, message, location, scenes, stack,
    });
    (globalThis as Record<string, unknown>).__PIXEL_ANGLER_LAST_ERROR = {
      source, message, location, scenes, stack, at: new Date().toISOString(),
    };
    showErrorBanner(`${message}${location ? ` (${location})` : ''}`);
  };
  const showErrorBanner = (summary: string): void => {
    if (errorBannerShown) return;
    errorBannerShown = true;
    const banner = makeDiv(
      'position:fixed;top:0;left:0;right:0;z-index:99998;background:#5a1616;color:#ffd9d0;'
      + 'font-family:"Noto Sans KR",sans-serif;font-size:12px;line-height:1.6;padding:8px 14px;'
      + 'border-bottom:1px solid #a04030;',
      `<b>게임 내부 오류가 발생했습니다</b> — 화면이 멈췄다면 새로고침(F5)하세요. `
      + `<span style="color:#e8a89a">${summary.replace(/</g, '&lt;').slice(0, 300)}</span>`
      + ' <span style="float:right;cursor:pointer;font-weight:bold;">✕</span>',
    );
    banner.querySelector('span[style*="float"]')?.addEventListener('click', () => banner.remove());
  };
  window.addEventListener('error', (ev) => {
    if (!ev.error) return;   // 리소스 로드 실패(img 등)는 제외 — 스크립트 예외만
    const location = ev.filename ? `${ev.filename}:${ev.lineno}:${ev.colno}` : '';
    reportRuntimeError(ev.error, 'window.error', location);
  });
  window.addEventListener('unhandledrejection', (ev) => {
    reportRuntimeError(ev.reason, 'unhandledrejection');
  });
}
