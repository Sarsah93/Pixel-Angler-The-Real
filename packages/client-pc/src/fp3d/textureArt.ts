/**
 * @file textureArt.ts
 * @description 409 — Phaser 텍스처 → 픽셀(복셀 생물이 도감 그림에서 색과 모양을 뽑는다). 통발 창 · 해루질 놀이판 · 1인칭 고기가 같이 쓴다.
 */
import Phaser from 'phaser';
import { FISH_TEXTURE } from '../data/FishTextures.js';

export type ArtPixels = { w: number; h: number; d: Uint8ClampedArray };

/**
 * 키마다 한 번 읽어 둔다. `fish_<어종 id>` 키가 없으면 도감 그림 표(`FISH_TEXTURE`)의 키로 찾는다
 * (어종 id와 그림 키가 다른 어종 — 예: 감성돔).
 */
export function textureArtReader(scene: Phaser.Scene): (key: string) => ArtPixels | null {
  const cache = new Map<string, ArtPixels | null>();
  return (key) => {
    if (cache.has(key)) return cache.get(key) ?? null;
    let k = key;
    if (!scene.textures.exists(k) && k.startsWith('fish_')) k = FISH_TEXTURE[k.slice(5)] ?? k;
    let out: ArtPixels | null = null;
    if (scene.textures.exists(k)) {
      const fr = scene.textures.getFrame(k);
      const cv = document.createElement('canvas'); cv.width = fr.cutWidth; cv.height = fr.cutHeight;
      const c = cv.getContext('2d', { willReadFrequently: true });
      if (c && cv.width > 0 && cv.height > 0) {
        c.drawImage(fr.source.image as CanvasImageSource, fr.cutX, fr.cutY, fr.cutWidth, fr.cutHeight, 0, 0, fr.cutWidth, fr.cutHeight);
        out = { w: cv.width, h: cv.height, d: c.getImageData(0, 0, cv.width, cv.height).data };
      }
    }
    cache.set(key, out);
    return out;
  };
}
