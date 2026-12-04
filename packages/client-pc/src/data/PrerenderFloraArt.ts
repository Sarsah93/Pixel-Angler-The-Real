/**
 * 356차 — 3D로 구운 들꽃 포기 그림의 표(자동 생성 — `tools/prerender/bake_game_flora.py` · 손으로 고치지 않는다).
 * 텍스처 키 = `flora_<종 id>_<모습>`(모습: bloom · bud · leaf · picked — 동백은 tree · tree_bare · bloom = 떨어진 꽃).
 * 기준점(ax, ay) = 포기 밑동(땅) — 필드는 포기 자리에 이 점을 놓는다. 그림에 그림자가 들어 있다.
 */
export interface PrerenderFloraArt { file: string; w: number; h: number; ax: number; ay: number }

export const PRERENDER_FLORA: Readonly<Record<string, PrerenderFloraArt>> = {
  'flora_flower_haedanghwa_bloom': { file: 'prerender/flora/haedanghwa_bloom.png', w: 38, h: 46, ax: 16, ay: 31 },
  'flora_flower_haedanghwa_bud': { file: 'prerender/flora/haedanghwa_bud.png', w: 37, h: 46, ax: 16, ay: 31 },
  'flora_flower_haedanghwa_leaf': { file: 'prerender/flora/haedanghwa_leaf.png', w: 37, h: 46, ax: 16, ay: 31 },
  'flora_flower_haedanghwa_picked': { file: 'prerender/flora/haedanghwa_picked.png', w: 37, h: 46, ax: 16, ay: 31 },
  'flora_flower_gaetmekkot_bloom': { file: 'prerender/flora/gaetmekkot_bloom.png', w: 32, h: 34, ax: 13, ay: 19 },
  'flora_flower_gaetmekkot_bud': { file: 'prerender/flora/gaetmekkot_bud.png', w: 32, h: 34, ax: 13, ay: 19 },
  'flora_flower_gaetmekkot_leaf': { file: 'prerender/flora/gaetmekkot_leaf.png', w: 32, h: 34, ax: 13, ay: 19 },
  'flora_flower_gaetmekkot_picked': { file: 'prerender/flora/gaetmekkot_picked.png', w: 32, h: 34, ax: 13, ay: 19 },
  'flora_flower_wonchuri_bloom': { file: 'prerender/flora/wonchuri_bloom.png', w: 40, h: 49, ax: 16, ay: 33 },
  'flora_flower_wonchuri_bud': { file: 'prerender/flora/wonchuri_bud.png', w: 38, h: 48, ax: 16, ay: 32 },
  'flora_flower_wonchuri_leaf': { file: 'prerender/flora/wonchuri_leaf.png', w: 36, h: 38, ax: 16, ay: 22 },
  'flora_flower_wonchuri_picked': { file: 'prerender/flora/wonchuri_picked.png', w: 36, h: 45, ax: 16, ay: 29 },
  'flora_flower_suguk_bloom': { file: 'prerender/flora/suguk_bloom.png', w: 43, h: 50, ax: 19, ay: 33 },
  'flora_flower_suguk_bud': { file: 'prerender/flora/suguk_bud.png', w: 43, h: 49, ax: 19, ay: 33 },
  'flora_flower_suguk_leaf': { file: 'prerender/flora/suguk_leaf.png', w: 43, h: 49, ax: 19, ay: 33 },
  'flora_flower_suguk_picked': { file: 'prerender/flora/suguk_picked.png', w: 43, h: 49, ax: 19, ay: 33 },
  'flora_flower_haeguk_bloom': { file: 'prerender/flora/haeguk_bloom.png', w: 32, h: 37, ax: 15, ay: 23 },
  'flora_flower_haeguk_bud': { file: 'prerender/flora/haeguk_bud.png', w: 31, h: 37, ax: 15, ay: 23 },
  'flora_flower_haeguk_leaf': { file: 'prerender/flora/haeguk_leaf.png', w: 31, h: 37, ax: 15, ay: 23 },
  'flora_flower_haeguk_picked': { file: 'prerender/flora/haeguk_picked.png', w: 31, h: 37, ax: 15, ay: 23 },
  'flora_flower_gujeolcho_bloom': { file: 'prerender/flora/gujeolcho_bloom.png', w: 39, h: 45, ax: 14, ay: 32 },
  'flora_flower_gujeolcho_bud': { file: 'prerender/flora/gujeolcho_bud.png', w: 35, h: 44, ax: 12, ay: 31 },
  'flora_flower_gujeolcho_leaf': { file: 'prerender/flora/gujeolcho_leaf.png', w: 34, h: 43, ax: 12, ay: 29 },
  'flora_flower_gujeolcho_picked': { file: 'prerender/flora/gujeolcho_picked.png', w: 34, h: 43, ax: 12, ay: 29 },
  'flora_flower_yuchae_bloom': { file: 'prerender/flora/yuchae_bloom.png', w: 38, h: 50, ax: 13, ay: 36 },
  'flora_flower_yuchae_bud': { file: 'prerender/flora/yuchae_bud.png', w: 38, h: 50, ax: 13, ay: 36 },
  'flora_flower_yuchae_leaf': { file: 'prerender/flora/yuchae_leaf.png', w: 36, h: 47, ax: 13, ay: 33 },
  'flora_flower_yuchae_picked': { file: 'prerender/flora/yuchae_picked.png', w: 36, h: 47, ax: 13, ay: 33 },
  'flora_flower_dongbaek_tree': { file: 'prerender/flora/dongbaek_tree.png', w: 75, h: 88, ax: 26, ay: 70 },
  'flora_flower_dongbaek_tree_bare': { file: 'prerender/flora/dongbaek_tree_bare.png', w: 75, h: 88, ax: 26, ay: 70 },
  'flora_flower_dongbaek_bloom': { file: 'prerender/flora/dongbaek_bloom.png', w: 23, h: 20, ax: 11, ay: 12 },
};
