/**
 * @file SkillIcon.ts
 * @description 스킬 아이콘 굽기(SkillTreePanel에서 옮김 — 399 보상 카드 · 숙련도 알림도 같은 그림을 쓴다).
 */
import Phaser from 'phaser';
import { SKILL_ICON_ART } from '../data/SkillIconArt.js';
import { ensurePixelIcon } from './PixelIcon.js';
import { canvasContextOf, destroyCanvasTexture, refreshCanvasTexture } from './CanvasTextureGuard.js';

/**
 * 스킬 아이콘 텍스처를 (없으면) 굽는다 — `PixelIcon.ensurePixelIcon`과 같은 방식이지만
 * 아트 원본이 `SKILL_ICON_ART`(스킬 id 키)라 따로 둔다. 키 = `sk_<id>_<배율>`.
 * 아트가 없는 id는 공용 스킬 아이콘(`rw_skill`)으로 대신한다.
 */
export function ensureSkillIcon(scene: Phaser.Scene, id: string, scale: number): string | null {
  const art = SKILL_ICON_ART[id];
  const s = Math.max(1, Math.round(scale));
  if (!art) return ensurePixelIcon(scene, 'rw_skill', s);
  const texKey = `sk_${id}_${s}`;
  if (scene.textures.exists(texKey)) return texKey;
  const w = art.w * s, h = art.h * s;
  const canvas = scene.textures.createCanvas(texKey, w, h);
  if (!canvas) return null;
  const ctx = canvasContextOf(canvas);
  if (!ctx) { destroyCanvasTexture(canvas); return null; }
  try { ctx.clearRect(0, 0, w, h); } catch { destroyCanvasTexture(canvas); return null; }
  for (let y = 0; y < art.h; y++) {
    const row = art.rows[y] ?? '';
    for (let x = 0; x < art.w; x++) {
      const ch = row[x];
      if (!ch || ch === '.') continue;
      const rgb = art.pal[ch];
      if (rgb === undefined) continue;
      ctx.fillStyle = `#${rgb.toString(16).padStart(6, '0')}`;
      ctx.fillRect(x * s, y * s, s, s);
    }
  }
  if (!refreshCanvasTexture(canvas, `스킬 아이콘 ${texKey}`)) { destroyCanvasTexture(canvas); return null; }
  return texKey;
}
