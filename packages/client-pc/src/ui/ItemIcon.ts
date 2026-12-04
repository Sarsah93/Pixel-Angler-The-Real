/**
 * @file ItemIcon.ts
 * @description 아이템 아이콘 렌더 헬퍼
 *
 * 우선순위: ① 실사 · 도트 텍스처 키(사용자가 넣은 그림 — 언제나 먼저) · 작물 초상(`px:crop_*` → `cropimg_` · `cropicon_` — 241 · 244)
 *  ①b 255차 — 장비 밖 아이템 그림(Gemini · `ItemImages.ts` — 아이템 id · 16px 키 · 같은 음식 별칭) · 상점 채소의 작물 초상 별칭
 *  ② 코드로 그린 아이템 그림(`ItemArtManifest` — **아이템 id** 로 찾는다. 세이브에 `iconTexture`가 없어도 나온다)
 *  ③ `iconTexture: 'px:<키>'` = 16x16 손그림 픽셀 아이콘 ④ 어획물 speciesId 폴백 ⑤ 레거시 이모지 문자열.
 * ⚠ ⑤는 구 아이템이 남겨둔 폴백일 뿐이다 — **새 아이템에는 이모지를 넣지 않는다**(AGENTS §4).
 * (인벤토리 소켓 / 상점 셀 / 퀵슬롯 / 상세보기 공용)
 */

import Phaser from 'phaser';
import { itemBaseId } from '@tra/core';
import { addPixelIcon } from './PixelIcon.js';
import { fitFishTexture, resolveFishTexture } from '../data/FishTextures.js';
import { ITEM_ART_BY_ID, ITEM_ART_BY_PREFIX, ITEM_ART_BY_PX } from '../data/ItemArtManifest.js';
import { ITEM_IMAGE_BY_ID, ITEM_IMAGE_BY_PX, ITEM_CROP_PORTRAIT_ALIAS, ITEM_TEXTURE_ALIAS } from '../data/ItemImages.js';
import { ensureTrimTexture } from './FilletSpeciesIcons.js';
import { ensureTrimPartTexture, trimPartIconOverride } from './TrimPartIcons.js';

/**
 * 구세이브·기존 카탈로그가 가진 픽셀 아이콘 키를 실제 투명 PNG 자산으로
 * 단계적으로 치환한다. 키를 여기서 해석하므로 모든 인벤토리/상점/상세보기
 * 렌더러가 같은 자산을 공유하고, 구세이브의 `px:it_*` 값도 깨지지 않는다.
 */
const RASTER_ICON_ALIASES: Record<string, string> = {
  'px:it_rod': 'item_spinning_rod',
  'px:it_reel': 'item_spinning_reel',
  'px:it_jighead': 'item_jighead',
  'px:it_worm': 'item_worm',
  'px:it_minnow': 'item_minnow',
  'px:it_metal_jig': 'item_metal_jig',
};

export interface ItemIconLike {
  /** 아이템 id — 코드로 그린 그림(`ItemArtManifest`)을 찾는 열쇠. 없으면 `iconTexture`만으로 해석한다 */
  id?: string;
  /** 레거시 이모지 아이콘 (최후 폴백 — 신규 아이템은 쓰지 않는다) */
  icon: string;
  /** 텍스처 키. `px:` 접두사면 픽셀 아이콘 아트 키 (예: 'px:it_bandage') */
  iconTexture?: string;
  /** 194차 — 무게추·타이라바 헤드 자중(g). 같은 그림을 무게에 맞춰 키우고 줄이는 데 쓴다 */
  sinkerWeightG?: number;
  /** 어획물 어종 ID — iconTexture가 비었을 때 텍스처 폴백 해소용 */
  speciesId?: string;
  /** 개체 체장 (돌돔 암수 분기 등 텍스처 해소용) */
  lengthCm?: number;
  /** 채비 아이콘 내부에 표시할 호수/부력 라벨용 이름 */
  name?: string;
  /** 327차 — 손질 부산물 종류(머리 · 척추뼈는 저장된 키보다 「종류 + 어종」으로 그림을 고른다 — `TrimPartIcons`) */
  byproductKind?: string;
}

/**
 * 아이콘 게임오브젝트 생성 — 이미지 우선, 없으면 이모지 텍스트.
 * sizePx는 정사각 기준 표시 크기 (이미지는 종횡비 유지 fit).
 *
 * iconTexture가 비어 있거나 로드되지 않았어도, 어획물이면 speciesId로 텍스처를
 * 폴백 해소한다 (텍스처 배선 전에 낚은 구세이브 어획물도 이미지로 표시).
 */
/**
 * 194차 — 무게별 라인업이 **한 그림**을 쓰는 아이템의 크기 배율(사용자 지시: 사이즈별 별도 이미지 없이 비율로).
 * 타이라바 헤드: 부피 ∝ 무게라 지름 ∝ 무게^(1/3) — 200g = 1.0 · 40g ≈ 0.58. 무게가 없으면 이름의 「NNg」로 읽는다.
 */
const WEIGHT_SCALED_ICONS: Record<string, number> = { tairaba_head_red: 200 };
export function iconWeightScale(item: ItemIconLike): number {
  const ref = item.iconTexture ? WEIGHT_SCALED_ICONS[item.iconTexture] : undefined;
  if (!ref) return 1;
  const g = item.sinkerWeightG ?? Number(item.name?.match(/(\d+)\s*g/)?.[1] ?? NaN);
  if (!Number.isFinite(g) || g <= 0) return 1;
  return Math.max(0.55, Math.min(1, Math.cbrt(g / ref)));
}

/**
 * 241차 — 작물 초상(사진 → 도트 · `public/crops/`)이 있으면 16px 손그림(`px:crop_*`) 대신 그것을 쓴다.
 *  칸(≤ 72px)은 64px 아이콘 판(`cropicon_*` — 면적 평균이라 축소 떨림이 없다), 상세 · 도감은 초상(`cropimg_*`).
 *  244차 — `cropimg_*`는 상세 창 칸(228×90)에 맞춘 카드 판(`crops/<id>_card.png`)이다. 셀 6px 원본은 싣지 않는다.
 *  어종 에셋과 같은 출처 한 장에서 두 크기를 내므로 가방과 상세가 같은 그림을 보인다.
 */
export function cropPortraitTexture(scene: Phaser.Scene, iconTexture: string | undefined, sizePx: number): string | undefined {
  // 255차 — 상점 요리 재료 채소(옛 코드 그림 키 `art_radish` 등)도 같은 작물의 초상을 쓴다(`ITEM_CROP_PORTRAIT_ALIAS`)
  const alias = iconTexture ? ITEM_CROP_PORTRAIT_ALIAS[iconTexture] : undefined;
  if (!alias && !iconTexture?.startsWith('px:crop_')) return undefined;
  const id = alias ?? iconTexture!.slice(3);
  const key = sizePx > 72 ? `cropimg_${id}` : `cropicon_${id}`;
  if (scene.textures.exists(key)) return key;
  const alt = sizePx > 72 ? `cropicon_${id}` : `cropimg_${id}`;
  return scene.textures.exists(alt) ? alt : undefined;
}

/**
 * 코드로 그린 아이템 그림의 텍스처 키(없으면 undefined).
 * 사용자가 넣은 실사 · 도트(`px:` 가 아닌 텍스처 키)가 있으면 건드리지 않는다 — 그쪽이 언제나 먼저다.
 * 찾는 순서: 아이템 id → id 접두사(뒤에 번호 · 어종이 붙는 것) → 16x16 아이콘 키의 대체 그림.
 * 세이브에 든 옛 아이템(`iconTexture` 없음 · 이모지뿐 · `px:` 키)도 id 로 그림을 찾는다.
 */
export function itemArtKeyOf(item: { id?: string; iconTexture?: string }): string | undefined {
  const t = item.iconTexture;
  if (t && !t.startsWith('px:')) return undefined;
  if (item.id) {
    const byId = ITEM_ART_BY_ID[itemBaseId(item.id)];   // 282차 — 개체 id는 번호를 떼고
    if (byId) return byId;
    for (const [prefix, key] of ITEM_ART_BY_PREFIX) if (item.id.startsWith(prefix)) return key;
  }
  return t ? ITEM_ART_BY_PX[t] : undefined;
}

/**
 * 255차 — 장비 밖 아이템 그림(Gemini · `ItemImages.ts`)과 같은 음식 별칭의 텍스처 키(없으면 undefined).
 * 찾는 순서: 아이템 id(가구처럼 텍스처 키가 필드 그림을 가리키는 것) → 16px 키(씨앗 · 모종 · 농사 도구) →
 * 옛 그림 키 · 16px 키의 별칭(상점 전복죽 = 불요리 전복죽 · 예전에 만든 요리의 `px:it_dish_<계열>`).
 * 옛 코드 그림 키(`art_*`)를 Gemini 그림으로 바꾼 것은 키가 같으므로 여기서 찾지 않아도 그대로 나온다.
 */
export function itemImageKeyOf(scene: Phaser.Scene, item: { id?: string; iconTexture?: string }): string | undefined {
  const byId = item.id ? ITEM_IMAGE_BY_ID[itemBaseId(item.id)] : undefined;
  if (byId && scene.textures.exists(byId)) return byId;
  const t = item.iconTexture;
  const byPx = t ? ITEM_IMAGE_BY_PX[t] : undefined;
  if (byPx && scene.textures.exists(byPx)) return byPx;
  for (const k of [t, itemArtKeyOf(item)]) {
    const a = k ? ITEM_TEXTURE_ALIAS[k] : undefined;
    if (a && scene.textures.exists(a)) return a;
  }
  return undefined;
}

/**
 * 356차 — 들꽃 카드(`flowerimg_<id>` — Gemini)가 아직 없으면 3D로 구운 꽃핀 포기(`flora_<id>_bloom`)를 쓴다.
 * 카드를 설치하면(`ITEM_IMAGE_FILES`) 그 키가 실려 이 대체는 저절로 빠진다.
 */
function flowerIconFallback(scene: Phaser.Scene, key: string | undefined): string | undefined {
  if (key?.startsWith('pressedimg_')) return ensurePressedTexture(scene, key);
  if (!key?.startsWith('flowerimg_') || scene.textures.exists(key)) return undefined;
  const alt = `flora_${key.slice('flowerimg_'.length)}_bloom`;
  return scene.textures.exists(alt) ? alt : undefined;
}

/**
 * 356 C — 압화 그림(`pressedimg_<종>`): 크림색 종이 위에 납작하게 눌린 꽃(구운 꽃핀 포기의 빛깔을 바래게) — 처음 그릴 때 굽는다.
 * 카드 그림(Gemini)이 생기면 그 키가 먼저 실려 이 굽기는 건너뛴다.
 */
export function ensurePressedTexture(scene: Phaser.Scene, key: string): string | undefined {
  if (scene.textures.exists(key)) return key;
  const src = `flora_${key.slice('pressedimg_'.length)}_bloom`;
  if (!scene.textures.exists(src)) return undefined;
  const img = scene.textures.get(src).getSourceImage() as HTMLImageElement | HTMLCanvasElement;
  const W = 40, H = 48;
  const ct = scene.textures.createCanvas(key, W, H);
  if (!ct) return undefined;
  const ctx = ct.getContext();
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#5a4a32'; ctx.fillRect(2, 2, W - 4, H - 4);
  ctx.fillStyle = '#efe6cf'; ctx.fillRect(3, 3, W - 6, H - 6);
  ctx.fillStyle = '#e2d6b8'; ctx.fillRect(3, H - 8, W - 6, 5);
  const s = Math.min((W - 10) / img.width, (H - 14) / img.height, 1);
  const dw = Math.max(1, Math.round(img.width * s)), dh = Math.max(1, Math.round(img.height * s * 0.85));
  ctx.globalAlpha = 0.82;
  ctx.drawImage(img, Math.round((W - dw) / 2), Math.round((H - 6 - dh) / 2), dw, dh);
  ctx.globalAlpha = 1;
  ct.refresh();
  return key;
}

export function createItemIcon(
  scene: Phaser.Scene,
  x: number,
  y: number,
  item: ItemIconLike,
  sizePx: number,
): Phaser.GameObjects.Image | Phaser.GameObjects.Text | Phaser.GameObjects.Container {
  sizePx *= iconWeightScale(item);
  // 327차 — 머리 · 척추뼈 부산물은 「종류 + 어종」으로 지금 쓸 그림을 고른다(옛 세이브의 키 → 어종 그림 · 오려 낸 머리)
  const partKey = trimPartIconOverride(scene, item);
  if (partKey) item = { ...item, iconTexture: partKey };
  // 316 — 굽는 텍스처(어종 필렛 `trimsp_*` · 장어 결과물 `trim_eel_*`)는 다시 불러온 뒤 처음 그릴 때 굽는다
  //  327차 — 오려 낸 머리(`trimhead_*`)도
  ensureTrimTexture(scene, item.iconTexture);
  ensureTrimPartTexture(scene, item.iconTexture);
  // 241차 작물 초상이 코드로 그린 그림보다 먼저다(사진 → 도트 · Gemini 변환본). 그다음 코드 그림 · 원래 텍스처 키
  //  255차 — 옛 그림 키가 작물 초상 별칭이면 그 초상 · 그다음 Gemini 아이템 그림 · 같은 음식 별칭
  const portrait = cropPortraitTexture(scene, item.iconTexture, sizePx) ?? cropPortraitTexture(scene, itemArtKeyOf(item), sizePx);
  const image = portrait ? undefined : itemImageKeyOf(scene, item);
  const artKey = portrait || image ? undefined : itemArtKeyOf(item);
  const rasterKey = portrait ?? image
    ?? (artKey && scene.textures.exists(artKey) ? artKey : undefined)
    ?? flowerIconFallback(scene, item.iconTexture)
    ?? (item.iconTexture ? RASTER_ICON_ALIASES[item.iconTexture] ?? item.iconTexture : undefined);
  if (rasterKey && scene.textures.exists(rasterKey)) {
    // 246차 — 어종 그림은 칸(≤ 72px)이면 64px 아이콘 판, 크면 카드 판(fitFishTexture — 다른 텍스처는 그대로 맞춘다)
    const fit = fitFishTexture(scene.textures, rasterKey, sizePx, sizePx);
    const img = scene.add.image(0, 0, fit.key).setOrigin(0.5);
    img.setDisplaySize(fit.w, fit.h);
    // 166차 — 제로찌(`float_zero`)는 도트에 '00'이 각인돼 있어 라벨을 겹치지 않는다
    const labelKeys = new Set(['float_hole', 'float_tilt', 'subfloat_light', 'subfloat_heavy']);
    if (item.iconTexture && labelKeys.has(item.iconTexture) && item.name) {
      const label = item.name.match(/0{1,3}|G\d+|[-+]?\d+(?:\.\d+)?B?|[-+]?\d+(?:\.\d+)?호/)?.[0]?.replace('호', '');
      if (label) {
        const c = scene.add.container(x, y);
        c.add(img);
        c.add(scene.add.text(0, 1, label, {
          fontFamily: 'monospace', fontSize: `${Math.max(7, Math.round(sizePx * 0.28))}px`,
          color: '#17202a', fontStyle: 'bold', stroke: '#f6e8ba', strokeThickness: 1,
        }).setOrigin(0.5));
        return c;
      }
    }
    img.setPosition(x, y);
    return img;
  }
  // 129차 — `px:<키>` 는 16x16 손그림 픽셀 아이콘(PixelIconArt). 신규 아이템은 이모지 대신 이걸 쓴다(§4).
  if (item.iconTexture?.startsWith('px:')) {
    const key = item.iconTexture.slice(3);
    const img = addPixelIcon(scene, key, x, y, sizePx);
    if (img) return img;
  }
  let texKey = item.iconTexture && scene.textures.exists(item.iconTexture) ? item.iconTexture : undefined;
  if (!texKey && item.speciesId) {
    const resolved = resolveFishTexture(item.speciesId, item.lengthCm ?? 0, 'F');
    if (resolved && scene.textures.exists(resolved)) texKey = resolved;
    // 224차 — 사진이 없는 채집물은 필드 도트(`forage_dot_<id>`)로(이모지 대신)
    else if (scene.textures.exists(`forage_dot_${item.speciesId}`)) texKey = `forage_dot_${item.speciesId}`;
  }
  if (texKey) {
    const fit = fitFishTexture(scene.textures, texKey, sizePx, sizePx);
    return scene.add.image(x, y, fit.key).setOrigin(0.5).setDisplaySize(fit.w, fit.h);
  }
  return scene.add.text(x, y, item.icon, { fontSize: `${Math.round(sizePx * 0.85)}px` }).setOrigin(0.5);
}
