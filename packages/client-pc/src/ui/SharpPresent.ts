/**
 * @file SharpPresent.ts
 * @description 창이 게임 화면(1280 × 720)의 정수 배가 아닐 때도 또렷하게 보이게 하는 마지막 단계 (336차 — 사용자 「글자 번짐 없도록」)
 *
 * 배경: 게임은 1280 × 720으로 그리고, 창이 그보다 크면 브라우저가 캔버스를 늘린다. 1920 폭(1.5배)에서는 부드럽게 늘리느라
 * 글자 획(1px)이 세 칸에 걸친 흐린 띠가 된다(`index.html` `image-rendering: auto` — 143차).
 * 가장 가까운 이웃으로 늘리면 또렷하지만 1.5배에서는 칸 폭이 1 · 2 · 1 · 2px로 들쭉날쭉해 글자가 깨진다.
 *
 * 그래서 두 단계로 늘린다 — **정수 배로 또렷하게 키운 뒤, 조금만 부드럽게 줄인다**.
 *  1) 덧씌운 캔버스(게임 화면의 K배 — K = 올림한 배율)에 게임 화면을 가장 가까운 이웃으로 복사한다(프레임마다).
 *  2) 그 캔버스를 브라우저가 창 크기로 부드럽게 줄여 보여 준다(2배 → 1.5배면 0.75배 축소).
 * 한 칸은 「꽉 찬 화면 px 하나 + 절반 섞인 px 하나」가 되어 획이 또렷하게 남는다.
 *
 * 배율이 정수면(1배 · 2배 · 3배) 덧씌우지 않고 게임 캔버스를 그대로 가장 가까운 이웃으로 늘린다.
 * 1배보다 작게 줄일 때는 예전처럼 부드럽게 줄인다.
 *
 * ⚠ 입력은 게임 캔버스가 그대로 받는다 — 덧씌운 캔버스는 `pointer-events: none`이다(커서 · 끌기 · 오른쪽 클릭 그대로).
 * ⚠ 복사는 `POST_RENDER`에서 한다 — 그 프레임의 WebGL 버퍼가 살아 있는 동안만 읽힌다.
 */

import Phaser from 'phaser';

/** 덧씌우는 캔버스의 최대 배수 — 3배(3840 × 2160)를 넘기면 복사 비용만 는다 */
const MAX_K = 3;
/** 정수 배율로 보는 허용 오차 */
const INT_EPS = 0.02;

export type SharpMode = 'off' | 'integer' | 'supersample';

interface SharpState { mode: SharpMode; scale: number; k: number }

let enabled = true;
let state: SharpState = { mode: 'off', scale: 1, k: 1 };
let relayout: (() => void) | null = null;

/** 켜고 끄기(설정) — 끄면 예전처럼 브라우저가 부드럽게 늘린다 */
export function setSharpPresent(on: boolean): void {
  enabled = on;
  relayout?.();
}

/** 지금 상태(dev · 검증용) */
export function sharpPresentState(): SharpState { return { ...state }; }

/** 게임을 만든 뒤 한 번 */
export function installSharpPresent(game: Phaser.Game, on: boolean): void {
  enabled = on;
  const src = game.canvas;
  const over = document.createElement('canvas');
  over.id = 'sharp-present';
  over.style.cssText = 'position:fixed;left:0;top:0;pointer-events:none;z-index:1;display:none;';
  document.body.appendChild(over);
  const ctx = over.getContext('2d', { alpha: false });
  if (!ctx) return;

  const layout = (): void => {
    const rect = src.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const scale = rect.width > 0 ? (rect.width * dpr) / src.width : 1;
    const near = Math.round(scale);
    let mode: SharpMode = 'off';
    let k = 1;
    if (enabled && scale > 1 + INT_EPS) {
      if (Math.abs(scale - near) <= INT_EPS) mode = 'integer';
      else { mode = 'supersample'; k = Math.min(MAX_K, Math.ceil(scale)); }
    }
    state = { mode, scale, k };
    src.classList.toggle('crisp', mode === 'integer');
    if (mode !== 'supersample') { over.style.display = 'none'; return; }
    const w = src.width * k, h = src.height * k;
    if (over.width !== w || over.height !== h) { over.width = w; over.height = h; }
    over.style.display = 'block';
    over.style.left = `${rect.left}px`;
    over.style.top = `${rect.top}px`;
    over.style.width = `${rect.width}px`;
    over.style.height = `${rect.height}px`;
  };
  relayout = layout;

  game.events.on(Phaser.Core.Events.POST_RENDER, () => {
    if (state.mode !== 'supersample') return;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(src, 0, 0, over.width, over.height);
  });
  game.scale.on(Phaser.Scale.Events.RESIZE, layout);
  window.addEventListener('resize', layout);
  document.addEventListener('fullscreenchange', layout);
  // 가운데 맞춤 여백 · 모니터 배율(DPR)이 바뀌는 것은 이벤트가 따로 없다 — 가볍게 다시 잰다
  window.setInterval(layout, 700);
  layout();
  if (import.meta.env.DEV) {
    (globalThis as unknown as { __SHARP?: unknown }).__SHARP = { set: setSharpPresent, state: sharpPresentState };
  }
}
