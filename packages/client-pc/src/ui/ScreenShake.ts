/**
 * @file ScreenShake.ts
 * @description 374(2) 화면 흔들림 한 곳 — 설정 「화면 흔들림」(접근성 탭)을 끄면 흔들지 않는다
 * (사용자 지시 「놓쳤을 때의 화면 흔들림 … 설정 등에서 기능 켜고 끄기 추가」).
 * 카메라를 흔드는 곳(놓친 순간 · 장비 고장 · 해루질 · 통발 · 입질 손맛)은 모두 이것을 부른다.
 */

import type Phaser from 'phaser';
import { loadSettings } from '../scenes/SettingsScene.js';

/** 지금 설정이 흔들림을 허락하는가(옛 설정본에는 없다 → 켬) */
export function screenShakeOn(): boolean {
  return loadSettings().screenShake !== false;
}

/** 카메라를 흔든다 — 설정이 꺼져 있으면 아무것도 하지 않는다 */
export function shakeScreen(scene: Phaser.Scene, ms: number, intensity: number): void {
  if (!screenShakeOn()) return;
  scene.cameras.main.shake(ms, intensity);
}
