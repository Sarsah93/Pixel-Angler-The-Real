/**
 * 348차 — 3D로 구운 나무 · 풀 소품 그림의 표(자동 생성 — `tools/prerender/bake_game_trees.py` · 손으로 고치지 않는다).
 * 그림 = `public/prerender/trees/<id>_<각도>.png`(1px 도트 · 그림자 포함 · 세로축으로 0 · 120 · 240도 돌린 세 장). 기준점(ax, ay) = 줄기 밑동 — 소품을 놓는 점.
 * up = 기준점 위 높이 · halfW = 수관 반폭 · trunkW = 줄기 폭 · fixed = 흔들 때 밑에서 그대로 두는 줄 · sway = 꼭대기를 미는 px.
 */
export interface PrerenderArt { w: number; h: number; ax: number; ay: number; up: number; halfW: number; trunkW: number; fixed: number; sway: number }

export const PRERENDER_TREES: Readonly<Record<string, readonly PrerenderArt[]>> = {
  // 활엽수
  tree: [
    /* tree_0 */ { w: 194, h: 219, ax: 62, ay: 182, up: 155, halfW: 59, trunkW: 21, fixed: 56, sway: 3 },
    /* tree_1 */ { w: 225, h: 268, ax: 75, ay: 213, up: 154, halfW: 52, trunkW: 16, fixed: 73, sway: 3 },
    /* tree_2 */ { w: 224, h: 268, ax: 82, ay: 212, up: 152, halfW: 56, trunkW: 21, fixed: 74, sway: 3 },
  ],
  // 큰 활엽수
  tree_m2: [
    /* tree_m2_0 */ { w: 196, h: 234, ax: 62, ay: 195, up: 160, halfW: 58, trunkW: 21, fixed: 58, sway: 3 },
    /* tree_m2_1 */ { w: 233, h: 278, ax: 80, ay: 219, up: 170, halfW: 58, trunkW: 17, fixed: 79, sway: 4 },
    /* tree_m2_2 */ { w: 232, h: 278, ax: 81, ay: 219, up: 164, halfW: 57, trunkW: 22, fixed: 79, sway: 3 },
  ],
  // 산 활엽수
  tree_m1: [
    /* tree_m1_0 */ { w: 168, h: 197, ax: 55, ay: 165, up: 137, halfW: 51, trunkW: 14, fixed: 48, sway: 3 },
    /* tree_m1_1 */ { w: 199, h: 235, ax: 68, ay: 185, up: 136, halfW: 49, trunkW: 16, fixed: 66, sway: 3 },
    /* tree_m1_2 */ { w: 200, h: 235, ax: 70, ay: 187, up: 137, halfW: 50, trunkW: 16, fixed: 64, sway: 3 },
  ],
  // 가로수
  streettree: [
    /* streettree_0 */ { w: 135, h: 153, ax: 46, ay: 128, up: 106, halfW: 42, trunkW: 14, fixed: 38, sway: 2 },
    /* streettree_1 */ { w: 156, h: 185, ax: 54, ay: 144, up: 108, halfW: 36, trunkW: 14, fixed: 54, sway: 2 },
    /* streettree_2 */ { w: 156, h: 185, ax: 54, ay: 147, up: 107, halfW: 37, trunkW: 12, fixed: 51, sway: 2 },
  ],
  // 둥근 나무
  bush: [
    /* bush_0 */ { w: 112, h: 139, ax: 37, ay: 113, up: 88, halfW: 33, trunkW: 13, fixed: 37, sway: 2 },
    /* bush_1 */ { w: 136, h: 161, ax: 47, ay: 125, up: 93, halfW: 32, trunkW: 13, fixed: 47, sway: 2 },
    /* bush_2 */ { w: 136, h: 162, ax: 48, ay: 126, up: 90, halfW: 32, trunkW: 10, fixed: 47, sway: 2 },
  ],
  // 측백(초록)
  pine: [
    /* pine_0 */ { w: 127, h: 177, ax: 33, ay: 148, up: 119, halfW: 29, trunkW: 51, fixed: 43, sway: 2 },
    /* pine_1 */ { w: 145, h: 199, ax: 42, ay: 160, up: 119, halfW: 30, trunkW: 51, fixed: 53, sway: 2 },
    /* pine_2 */ { w: 145, h: 199, ax: 42, ay: 160, up: 119, halfW: 29, trunkW: 51, fixed: 53, sway: 2 },
  ],
  // 측백(단풍)
  pine2: [
    /* pine2_0 */ { w: 127, h: 177, ax: 33, ay: 148, up: 118, halfW: 29, trunkW: 52, fixed: 43, sway: 2 },
    /* pine2_1 */ { w: 144, h: 199, ax: 41, ay: 159, up: 118, halfW: 29, trunkW: 51, fixed: 54, sway: 2 },
    /* pine2_2 */ { w: 144, h: 199, ax: 41, ay: 160, up: 119, halfW: 29, trunkW: 54, fixed: 53, sway: 2 },
  ],
  // 큰 소나무
  pine_m: [
    /* pine_m_0 */ { w: 170, h: 207, ax: 39, ay: 173, up: 136, halfW: 59, trunkW: 11, fixed: 50, sway: 3 },
    /* pine_m_1 */ { w: 191, h: 242, ax: 70, ay: 203, up: 146, halfW: 44, trunkW: 11, fixed: 57, sway: 3 },
    /* pine_m_2 */ { w: 191, h: 242, ax: 67, ay: 181, up: 122, halfW: 47, trunkW: 33, fixed: 76, sway: 3 },
  ],
  // 관목
  tree2: [
    /* tree2_0 */ { w: 70, h: 83, ax: 24, ay: 66, up: 51, halfW: 20, trunkW: 7, fixed: 23, sway: 1 },
    /* tree2_1 */ { w: 81, h: 98, ax: 28, ay: 74, up: 50, halfW: 18, trunkW: 23, fixed: 30, sway: 1 },
    /* tree2_2 */ { w: 80, h: 98, ax: 29, ay: 75, up: 52, halfW: 17, trunkW: 15, fixed: 29, sway: 1 },
  ],
  // 덤불
  shrub: [
    /* shrub_0 */ { w: 56, h: 58, ax: 23, ay: 42, up: 29, halfW: 19, trunkW: 33, fixed: 19, sway: 1 },
    /* shrub_1 */ { w: 62, h: 75, ax: 28, ay: 47, up: 26, halfW: 19, trunkW: 28, fixed: 31, sway: 1 },
    /* shrub_2 */ { w: 62, h: 75, ax: 23, ay: 47, up: 27, halfW: 16, trunkW: 28, fixed: 31, sway: 1 },
  ],
  // 꽃 무더기
  flowers: [
    /* flowers_0 */ { w: 46, h: 39, ax: 21, ay: 24, up: 17, halfW: 18, trunkW: 31, fixed: 17, sway: 1 },
    /* flowers_1 */ { w: 47, h: 58, ax: 22, ay: 32, up: 19, halfW: 15, trunkW: 22, fixed: 28, sway: 1 },
    /* flowers_2 */ { w: 46, h: 58, ax: 20, ay: 33, up: 26, halfW: 14, trunkW: 17, fixed: 28, sway: 1 },
  ],
};
