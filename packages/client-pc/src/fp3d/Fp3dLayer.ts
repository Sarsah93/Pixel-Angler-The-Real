/**
 * @file Fp3dLayer.ts
 * @description 373 — 1인칭 낚시 화면 전체를 3D 엔진(`fp3dEngine.mjs` — 시험장과 같은 원본)이 그린다.
 *
 * - three와 엔진은 1인칭에 들어갈 때 늦게 싣는다(필드 번들을 키우지 않는다).
 * - 엔진은 떼어 둔 WebGL 캔버스에 저해상도로 그리고, 이 층이 매 프레임 그것을 Phaser 캔버스 텍스처로 옮겨
 *   화면 크기로 늘린다(픽셀 아트 — 계단 없이 정수 배).
 * - WebGL을 못 쓰는 컴퓨터는 `load()`가 false — 씬이 알리고 필드로 돌려보낸다(옛 2D 화면은 없앴다).
 * - 무대는 core `buildFp3dStage`(설계 격자 · 옛 지도는 지도 칸).
 */
import Phaser from 'phaser';
import * as core from '@tra/core';
import type { Fp3dStage, WeatherKind } from '@tra/core';
import { GAME_WIDTH, GAME_HEIGHT } from '../PhaserConfig.js';
import { textureArtReader } from './textureArt.js';
import type { Fp3dApi, Fp3dEndInfo, Fp3dGearInfo, Fp3dInjuryInfo, Fp3dSnagInfo, Fp3dExt, Fp3dGameFish } from './fp3dEngine.mjs';

/** WebGL을 쓸 수 있는가(엔진은 WebGL 1 이상 — three r128) */
export function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl') || c.getContext('experimental-webgl'));
  } catch {
    return false;
  }
}

/** 게임 날씨 → 엔진 하늘(맑음 · 흐림 · 비) */
export function fp3dWeatherOf(k: WeatherKind | undefined): 'clear' | 'cloudy' | 'rain' {
  if (k === 'rain' || k === 'shower' || k === 'sleet' || k === 'snow') return 'rain';
  if (k === 'cloudy' || k === 'fog' || k === 'partly') return 'cloudy';
  return 'clear';
}

export interface Fp3dLayerInit {
  stage: Fp3dStage;
  /** 엔진 고를 것(시각 · 날씨 · 바람 · 물높이 · 물때 · 달 · 장갑 …) */
  opts: Record<string, unknown>;
  /** 장비(대 · 릴 · 줄) — 싸움 전 대 모양 */
  gear?: Fp3dGameFish;
  onEnd: (info: Fp3dEndInfo) => void;
  /** 373 C 뜰채가 상했다 */
  onGear?: (info: Fp3dGearInfo) => void;
  /** 373 E 넘어져 다쳤다 */
  onInjury?: (info: Fp3dInjuryInfo) => void;
  /** 381 A 밑걸림이 풀렸다 · 끊었다 */
  onSnag?: (info: Fp3dSnagInfo) => void;
  depth?: number;
}

const TEX_KEY = 'fp3d_view';

export class Fp3dLayer {
  api: Fp3dApi | null = null;
  /** 게임이 매 프레임 쓰는 값(찌 잠김 · 대 끝 힘 · 채비 자리) */
  readonly ext: Fp3dExt = { floatSink: 0, tipKg: 0, rig: null };
  private tex?: Phaser.Textures.CanvasTexture;
  private img?: Phaser.GameObjects.Image;
  private dead = false;

  constructor(private readonly scene: Phaser.Scene) {}

  /** 엔진을 싣고 무대를 짓는다 — 실패(WebGL 없음 · 싣기 실패)면 false */
  async load(init: Fp3dLayerInit): Promise<boolean> {
    if (!webglAvailable()) return false;
    try {
      const [THREE, eng, vox] = await Promise.all([import('three'), import('./fp3dEngine.mjs'), import('./voxCreatures.mjs')]);
      if (this.dead) return false;
      // 409 D — 고기는 통발 창과 같은 복셀 생물 모듈로 빚는다(도감 그림 · 헤엄 마디 · C자 튕김)
      const voxFish = vox.createCreatureFactory({ THREE: THREE as unknown, artOf: textureArtReader(this.scene) });
      const api = eng.createFp3d({
        S: init.stage, C4: core, THREE: THREE as unknown, dom: false, ext: this.ext, opts: init.opts, voxFish,
        on: (type, info) => { if (type === 'end') init.onEnd(info as Fp3dEndInfo); else if (type === 'gear') init.onGear?.(info as Fp3dGearInfo); else if (type === 'injury') init.onInjury?.(info as Fp3dInjuryInfo); else if (type === 'snag') init.onSnag?.(info as Fp3dSnagInfo); },
      });
      if (!api) return false;
      if (this.dead) { api.dispose(); return false; }
      this.api = api;
      if (init.gear) api.setGear(init.gear);
      const [w, h] = api.size();
      if (this.scene.textures.exists(TEX_KEY)) this.scene.textures.remove(TEX_KEY);
      const tex = this.scene.textures.createCanvas(TEX_KEY, w, h);
      if (!tex) { api.dispose(); this.api = null; return false; }
      this.tex = tex;
      this.img = this.scene.add.image(0, 0, TEX_KEY).setOrigin(0, 0).setDisplaySize(GAME_WIDTH, GAME_HEIGHT).setDepth(init.depth ?? 0).setScrollFactor(0);
      return true;
    } catch (e) {
      console.warn('[fp3d] 엔진을 싣지 못함', e);
      return false;
    }
  }

  /** 한 프레임 — 엔진을 돌리고 그린 것을 화면 텍스처로 옮긴다 */
  step(now: number): void {
    const api = this.api, tex = this.tex;
    if (!api || !tex) return;
    api.step(now);
    const [w, h] = api.size();
    if (tex.width !== w || tex.height !== h) { tex.setSize(w, h); this.img?.setDisplaySize(GAME_WIDTH, GAME_HEIGHT); }
    const ctx = tex.getContext();
    ctx.drawImage(api.canvas, 0, 0);
    // 373 B 겹침 그림(도움 보조 · 싸움 안내 화살표) — 켰을 때만
    if (this.ext.assist || this.ext.tutor) ctx.drawImage(api.overlay, 0, 0);
    tex.refresh();
  }

  /** 엔진 화면 자리(0~1) → 게임 화면 좌표 */
  toGame(p: [number, number] | null | undefined): { x: number; y: number } | null {
    return p ? { x: p[0] * GAME_WIDTH, y: p[1] * GAME_HEIGHT } : null;
  }

  destroy(): void {
    this.dead = true;
    this.api?.dispose();
    this.api = null;
    this.img?.destroy();
    this.img = undefined;
    if (this.scene.textures.exists(TEX_KEY)) this.scene.textures.remove(TEX_KEY);
    this.tex = undefined;
  }
}
