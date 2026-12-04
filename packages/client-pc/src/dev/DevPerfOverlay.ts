/**
 * @file DevPerfOverlay.ts
 * @description 355차 — 개발 전용 성능 표시(Shift+F8 토글 · DOM 오버레이 — DevTuningPanel 패턴).
 *
 * 사용자 결정(2026-12-04): 「재기만 지금, 고치기는 나중」 — UI · 렌더 최적화는 출시 견적이 나온 뒤 숫자가 큰 곳부터.
 * 그때 무엇이 무거운지 바로 보이도록 지금은 재는 것만 둔다:
 *  초당 프레임 · 프레임 시간(평균 · 가장 긴 것 — 최근 120장) · 켜진 씬 · 씬마다 화면 객체 수(컨테이너 속까지) · 텍스처 수.
 * 프로덕션 빌드에서는 즉시 반환한다.
 */

import type Phaser from 'phaser';

let root: HTMLDivElement | null = null;
let timer = 0;
let raf = 0;
const frames: number[] = [];
let last = 0;

/** 엔트리(game.ts)에서 1회 — Shift+F8 토글 */
export function initDevPerfOverlay(): void {
  if (!import.meta.env.DEV) return;
  window.addEventListener('keydown', (e) => {
    if (e.code === 'F8' && e.shiftKey) { e.preventDefault(); e.stopImmediatePropagation(); toggle(); }
  }, true);
}

function toggle(): void {
  if (root) { root.remove(); root = null; clearInterval(timer); cancelAnimationFrame(raf); return; }
  root = document.createElement('div');
  Object.assign(root.style, {
    position: 'fixed', left: '8px', bottom: '8px', zIndex: '99999', padding: '6px 9px',
    background: 'rgba(10,12,16,0.82)', color: '#cfe8d0', font: '11px/1.45 monospace', whiteSpace: 'pre',
    pointerEvents: 'none', border: '1px solid #3a4250',
  });
  document.body.appendChild(root);
  frames.length = 0; last = performance.now();
  const loop = (t: number): void => { frames.push(t - last); last = t; if (frames.length > 120) frames.shift(); raf = requestAnimationFrame(loop); };
  raf = requestAnimationFrame(loop);
  timer = window.setInterval(paint, 500);
}

/** 컨테이너 속까지 센 화면 객체 수 */
function deepCount(list: Phaser.GameObjects.GameObject[]): number {
  let n = 0;
  for (const o of list) {
    n++;
    const kids = (o as unknown as { list?: Phaser.GameObjects.GameObject[] }).list;
    if (Array.isArray(kids)) n += deepCount(kids);
  }
  return n;
}

function paint(): void {
  if (!root) return;
  const game = (globalThis as unknown as { __PIXEL_ANGLER_GAME?: Phaser.Game }).__PIXEL_ANGLER_GAME;
  const avg = frames.length ? frames.reduce((a, b) => a + b, 0) / frames.length : 0;
  const max = frames.length ? Math.max(...frames) : 0;
  const lines = [`fps ${game ? game.loop.actualFps.toFixed(0) : '-'}   frame ${avg.toFixed(1)}ms (max ${max.toFixed(0)})`];
  if (game) {
    for (const s of game.scene.getScenes(true)) lines.push(`${s.scene.key.padEnd(24)} obj ${deepCount(s.children.list)}`);
    lines.push(`textures ${Object.keys(game.textures.list).length}`);
  }
  root.textContent = lines.join('\n');
}
