/**
 * @file ClothingArt.ts
 * @description 359(2) 겉옷 · 우산 그림 표 (자동 생성 — `node tools/bake_clothing_art.mjs` · 수동 편집 금지)
 *
 * 복셀 인형에서 옷만 구워 낸 그림(사용자 결정 — 어색하면 나중에 바꾼다). 카드 `items/clothing/<파일>` · 아이콘 `items/clothing/icon/<파일>`.
 * 텍스처 키 = 아이템의 `iconTexture`(`art_<아이템 id>` — `data/ShopCatalog.ts` `clothingShopEntry`).
 */

/** 텍스처 키 → 파일 */
export const CLOTHING_ART_FILES: Record<string, string> = {
  art_cl_pad_saiso: 'cl_pad_saiso.png',
  art_cl_pad_tideway: 'cl_pad_tideway.png',
  art_cl_pad_tideway_1: 'cl_pad_tideway_1.png',
  art_cl_pad_rockline: 'cl_pad_rockline.png',
  art_cl_pad_rockline_1: 'cl_pad_rockline_1.png',
  art_cl_pad_farsea: 'cl_pad_farsea.png',
  art_cl_pad_farsea_1: 'cl_pad_farsea_1.png',
  art_cl_pad_farsea_2: 'cl_pad_farsea_2.png',
  art_cl_vest_saiso: 'cl_vest_saiso.png',
  art_cl_vest_tideway: 'cl_vest_tideway.png',
  art_cl_vest_tideway_1: 'cl_vest_tideway_1.png',
  art_cl_vest_farsea: 'cl_vest_farsea.png',
  art_cl_vest_farsea_1: 'cl_vest_farsea_1.png',
  art_cl_rain_cvs: 'cl_rain_cvs.png',
  art_cl_rain_saiso: 'cl_rain_saiso.png',
  art_cl_rain_rockline: 'cl_rain_rockline.png',
  art_cl_rain_rockline_1: 'cl_rain_rockline_1.png',
  art_cl_rain_farsea: 'cl_rain_farsea.png',
  art_cl_rain_farsea_1: 'cl_rain_farsea_1.png',
  art_cl_umb_cvs: 'cl_umb_cvs.png',
  art_cl_umb_saiso: 'cl_umb_saiso.png',
  art_cl_umb_tideway: 'cl_umb_tideway.png',
  art_cl_umb_tideway_1: 'cl_umb_tideway_1.png',
  art_cl_umb_farsea: 'cl_umb_farsea.png',
  art_cl_umb_farsea_1: 'cl_umb_farsea_1.png',
};
