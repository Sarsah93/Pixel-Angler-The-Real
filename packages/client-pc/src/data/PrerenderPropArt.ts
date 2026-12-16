/**
 * 349차 — 3D로 구운 길가 · 물가 소품 그림의 표(자동 생성 — `tools/prerender/bake_game_props.py` · 손으로 고치지 않는다).
 * 그림 = `public/prerender/props/<id>_<v>.png`. 기준점(ax, ay) = 바닥 가운데. 값의 뜻은 `PrerenderTreeArt.ts`와 같다.
 * `PRERENDER_FACING`의 소품은 v = 바라보는 쪽(0 남 · 1 동 · 2 북 · 3 서 — 화면 아래가 남), 나머지는 자리마다 고르는 각도다.
 */
import type { PrerenderArt } from './PrerenderTreeArt.js';

export const PRERENDER_PROPS: Readonly<Record<string, readonly PrerenderArt[]>> = {
  // 가로등
  lamp: [
    /* lamp_0 */ { w: 65, h: 118, ax: 9, ay: 96, up: 85, halfW: 6, trunkW: 8, fixed: 56, sway: 1 },
    /* lamp_1 */ { w: 76, h: 108, ax: 8, ay: 98, up: 89, halfW: 17, trunkW: 8, fixed: 46, sway: 1 },
    /* lamp_2 */ { w: 66, h: 118, ax: 10, ay: 110, up: 101, halfW: 6, trunkW: 8, fixed: 48, sway: 1 },
    /* lamp_3 */ { w: 75, h: 108, ax: 21, ay: 98, up: 89, halfW: 18, trunkW: 8, fixed: 46, sway: 1 },
  ],
  // 가로등 B
  lamp2: [
    /* lamp2_0 */ { w: 61, h: 108, ax: 9, ay: 88, up: 77, halfW: 6, trunkW: 6, fixed: 51, sway: 1 },
    /* lamp2_1 */ { w: 69, h: 101, ax: 8, ay: 90, up: 81, halfW: 14, trunkW: 8, fixed: 43, sway: 1 },
    /* lamp2_2 */ { w: 62, h: 108, ax: 10, ay: 99, up: 89, halfW: 6, trunkW: 8, fixed: 45, sway: 1 },
    /* lamp2_3 */ { w: 68, h: 101, ax: 18, ay: 90, up: 81, halfW: 15, trunkW: 8, fixed: 43, sway: 1 },
  ],
  // 벤치
  bench: [
    /* bench_0 */ { w: 73, h: 55, ax: 30, ay: 36, up: 31, halfW: 27, trunkW: 54, fixed: 31, sway: 1 },
    /* bench_1 */ { w: 42, h: 84, ax: 10, ay: 55, up: 50, halfW: 14, trunkW: 21, fixed: 49, sway: 1 },
    /* bench_2 */ { w: 74, h: 55, ax: 31, ay: 44, up: 30, halfW: 27, trunkW: 4, fixed: 23, sway: 1 },
    /* bench_3 */ { w: 42, h: 84, ax: 19, ay: 55, up: 50, halfW: 15, trunkW: 21, fixed: 49, sway: 1 },
  ],
  // 신호등
  traffic: [
    /* traffic_0 */ { w: 78, h: 135, ax: 15, ay: 99, up: 92, halfW: 12, trunkW: 8, fixed: 73, sway: 1 },
    /* traffic_1 */ { w: 93, h: 115, ax: 8, ay: 106, up: 101, halfW: 34, trunkW: 8, fixed: 49, sway: 1 },
    /* traffic_2 */ { w: 79, h: 137, ax: 16, ay: 128, up: 123, halfW: 12, trunkW: 8, fixed: 58, sway: 1 },
    /* traffic_3 */ { w: 94, h: 115, ax: 38, ay: 106, up: 101, halfW: 35, trunkW: 8, fixed: 49, sway: 1 },
  ],
  // 정지 표지
  sign_stop: [
    /* sign_stop_0 */ { w: 67, h: 86, ax: 14, ay: 79, up: 74, halfW: 10, trunkW: 4, fixed: 37, sway: 1 },
    /* sign_stop_1 */ { w: 50, h: 96, ax: 5, ay: 89, up: 63, halfW: 2, trunkW: 4, fixed: 32, sway: 1 },
    /* sign_stop_2 */ { w: 67, h: 88, ax: 14, ay: 81, up: 76, halfW: 10, trunkW: 4, fixed: 37, sway: 1 },
    /* sign_stop_3 */ { w: 49, h: 96, ax: 6, ay: 89, up: 63, halfW: 2, trunkW: 4, fixed: 32, sway: 1 },
  ],
  // 경고 표지
  sign_warn: [
    /* sign_warn_0 */ { w: 73, h: 87, ax: 16, ay: 80, up: 75, halfW: 12, trunkW: 4, fixed: 37, sway: 1 },
    /* sign_warn_1 */ { w: 51, h: 100, ax: 5, ay: 93, up: 63, halfW: 2, trunkW: 4, fixed: 32, sway: 1 },
    /* sign_warn_2 */ { w: 73, h: 90, ax: 16, ay: 83, up: 77, halfW: 13, trunkW: 4, fixed: 38, sway: 1 },
    /* sign_warn_3 */ { w: 50, h: 100, ax: 6, ay: 93, up: 63, halfW: 2, trunkW: 4, fixed: 32, sway: 1 },
  ],
  // 안내 표지
  sign_blue: [
    /* sign_blue_0 */ { w: 68, h: 83, ax: 15, ay: 77, up: 72, halfW: 12, trunkW: 4, fixed: 35, sway: 1 },
    /* sign_blue_1 */ { w: 49, h: 94, ax: 5, ay: 88, up: 80, halfW: 2, trunkW: 4, fixed: 38, sway: 1 },
    /* sign_blue_2 */ { w: 68, h: 85, ax: 15, ay: 78, up: 73, halfW: 12, trunkW: 4, fixed: 36, sway: 1 },
    /* sign_blue_3 */ { w: 48, h: 94, ax: 6, ay: 88, up: 80, halfW: 3, trunkW: 4, fixed: 38, sway: 1 },
  ],
  // 세움 간판
  aboard: [
    /* aboard_0 */ { w: 41, h: 47, ax: 14, ay: 36, up: 31, halfW: 10, trunkW: 20, fixed: 23, sway: 1 },
    /* aboard_1 */ { w: 33, h: 55, ax: 10, ay: 40, up: 35, halfW: 6, trunkW: 8, fixed: 29, sway: 1 },
    /* aboard_2 */ { w: 41, h: 47, ax: 14, ay: 36, up: 31, halfW: 10, trunkW: 20, fixed: 23, sway: 1 },
    /* aboard_3 */ { w: 33, h: 55, ax: 10, ay: 40, up: 35, halfW: 6, trunkW: 8, fixed: 29, sway: 1 },
  ],
  // 자판기
  vending: [
    /* vending_0 */ { w: 59, h: 76, ax: 17, ay: 61, up: 56, halfW: 14, trunkW: 28, fixed: 37, sway: 1 },
    /* vending_1 */ { w: 52, h: 84, ax: 14, ay: 65, up: 60, halfW: 10, trunkW: 21, fixed: 43, sway: 1 },
    /* vending_2 */ { w: 60, h: 76, ax: 18, ay: 61, up: 56, halfW: 14, trunkW: 28, fixed: 37, sway: 1 },
    /* vending_3 */ { w: 52, h: 84, ax: 14, ay: 65, up: 60, halfW: 11, trunkW: 21, fixed: 43, sway: 1 },
  ],
  // 포장마차
  pojang: [
    /* pojang_0 */ { w: 128, h: 119, ax: 48, ay: 92, up: 78, halfW: 45, trunkW: 86, fixed: 58, sway: 1 },
    /* pojang_1 */ { w: 93, h: 155, ax: 31, ay: 110, up: 105, halfW: 27, trunkW: 50, fixed: 87, sway: 1 },
    /* pojang_2 */ { w: 129, h: 119, ax: 49, ay: 92, up: 78, halfW: 45, trunkW: 86, fixed: 58, sway: 1 },
    /* pojang_3 */ { w: 93, h: 155, ax: 31, ay: 110, up: 105, halfW: 27, trunkW: 50, fixed: 87, sway: 1 },
  ],
  // 쓰레기통
  trash: [
    /* trash_0 */ { w: 40, h: 52, ax: 14, ay: 37, up: 32, halfW: 10, trunkW: 18, fixed: 28, sway: 1 },
    /* trash_1 */ { w: 46, h: 59, ax: 17, ay: 41, up: 32, halfW: 10, trunkW: 18, fixed: 31, sway: 1 },
    /* trash_2 */ { w: 46, h: 59, ax: 17, ay: 41, up: 32, halfW: 11, trunkW: 18, fixed: 31, sway: 1 },
  ],
  // 철망 휴지통
  trash2: [
    /* trash2_0 */ { w: 39, h: 52, ax: 13, ay: 37, up: 32, halfW: 10, trunkW: 20, fixed: 28, sway: 1 },
    /* trash2_1 */ { w: 46, h: 58, ax: 17, ay: 41, up: 33, halfW: 10, trunkW: 20, fixed: 30, sway: 1 },
    /* trash2_2 */ { w: 46, h: 58, ax: 17, ay: 41, up: 33, halfW: 10, trunkW: 20, fixed: 30, sway: 1 },
  ],
  // 소화전
  hydrant: [
    /* hydrant_0 */ { w: 33, h: 43, ax: 11, ay: 31, up: 23, halfW: 7, trunkW: 12, fixed: 21, sway: 1 },
    /* hydrant_1 */ { w: 36, h: 48, ax: 12, ay: 35, up: 23, halfW: 6, trunkW: 12, fixed: 22, sway: 1 },
    /* hydrant_2 */ { w: 36, h: 48, ax: 13, ay: 35, up: 23, halfW: 7, trunkW: 12, fixed: 22, sway: 1 },
  ],
  // 화분
  pot: [
    /* pot_0 */ { w: 39, h: 48, ax: 13, ay: 35, up: 27, halfW: 10, trunkW: 14, fixed: 24, sway: 1 },
    /* pot_1 */ { w: 42, h: 56, ax: 15, ay: 40, up: 28, halfW: 9, trunkW: 14, fixed: 27, sway: 1 },
    /* pot_2 */ { w: 41, h: 56, ax: 15, ay: 40, up: 26, halfW: 9, trunkW: 14, fixed: 26, sway: 1 },
  ],
  // 볼라드
  bollard: [
    /* bollard_0 */ { w: 25, h: 34, ax: 8, ay: 25, up: 18, halfW: 5, trunkW: 10, fixed: 16, sway: 1 },
  ],
  // 어상자
  crate: [
    /* crate_0 */ { w: 49, h: 45, ax: 19, ay: 31, up: 26, halfW: 17, trunkW: 34, fixed: 24, sway: 1 },
  ],
  // 그물 더미
  netpile: [
    /* netpile_0 */ { w: 45, h: 44, ax: 20, ay: 28, up: 18, halfW: 15, trunkW: 30, fixed: 23, sway: 1 },
    /* netpile_1 */ { w: 47, h: 60, ax: 21, ay: 35, up: 18, halfW: 11, trunkW: 20, fixed: 32, sway: 1 },
    /* netpile_2 */ { w: 48, h: 60, ax: 21, ay: 35, up: 17, halfW: 13, trunkW: 20, fixed: 32, sway: 1 },
  ],
  // 부표 더미
  buoys: [
    /* buoys_0 */ { w: 45, h: 48, ax: 17, ay: 37, up: 26, halfW: 15, trunkW: 27, fixed: 21, sway: 1 },
    /* buoys_1 */ { w: 45, h: 57, ax: 19, ay: 37, up: 25, halfW: 12, trunkW: 16, fixed: 30, sway: 1 },
    /* buoys_2 */ { w: 45, h: 60, ax: 17, ay: 38, up: 24, halfW: 10, trunkW: 13, fixed: 32, sway: 1 },
  ],
  // 울타리
  fence: [
    /* fence_0 */ { w: 81, h: 30, ax: 36, ay: 24, up: 19, halfW: 33, trunkW: 4, fixed: 14, sway: 1 },
  ],
  // 바윗돌
  boulder: [
    /* boulder_0 */ { w: 44, h: 44, ax: 19, ay: 27, up: 18, halfW: 15, trunkW: 29, fixed: 24, sway: 1 },
    /* boulder_1 */ { w: 47, h: 57, ax: 21, ay: 34, up: 18, halfW: 11, trunkW: 20, fixed: 30, sway: 1 },
    /* boulder_2 */ { w: 47, h: 57, ax: 21, ay: 34, up: 19, halfW: 12, trunkW: 22, fixed: 31, sway: 1 },
  ],
  // 물속 바위
  searock: [
    /* searock_0 */ { w: 46, h: 46, ax: 21, ay: 27, up: 18, halfW: 18, trunkW: 33, fixed: 26, sway: 1 },
    /* searock_1 */ { w: 50, h: 61, ax: 24, ay: 34, up: 18, halfW: 17, trunkW: 20, fixed: 34, sway: 1 },
    /* searock_2 */ { w: 50, h: 61, ax: 24, ay: 34, up: 19, halfW: 17, trunkW: 30, fixed: 35, sway: 1 },
  ],
  // 빨간 등대
  lighthouse_red: [
    /* lighthouse_red_0 */ { w: 94, h: 144, ax: 23, ay: 120, up: 108, halfW: 19, trunkW: 38, fixed: 67, sway: 1 },
  ],
  // 초록 등대
  lighthouse_green: [
    /* lighthouse_green_0 */ { w: 94, h: 144, ax: 23, ay: 120, up: 108, halfW: 19, trunkW: 38, fixed: 67, sway: 1 },
  ],
  // 흰 등대
  lighthouse_white: [
    /* lighthouse_white_0 */ { w: 94, h: 144, ax: 23, ay: 120, up: 108, halfW: 19, trunkW: 38, fixed: 67, sway: 1 },
  ],
  // 큰 등대
  lighthouse_major: [
    /* lighthouse_major_0 */ { w: 132, h: 206, ax: 30, ay: 175, up: 161, halfW: 27, trunkW: 54, fixed: 95, sway: 1 },
  ],
  // 초록 등표
  beacon_green: [
    /* beacon_green_0 */ { w: 57, h: 93, ax: 11, ay: 80, up: 73, halfW: 8, trunkW: 16, fixed: 42, sway: 1 },
  ],
  // 정자
  pavilion: [
    /* pavilion_0 */ { w: 135, h: 155, ax: 51, ay: 114, up: 94, halfW: 48, trunkW: 94, fixed: 79, sway: 1 },
  ],
  // 수조
  fishtank: [
    /* fishtank_0 */ { w: 66, h: 49, ax: 26, ay: 38, up: 33, halfW: 23, trunkW: 46, fixed: 24, sway: 1 },
    /* fishtank_1 */ { w: 66, h: 49, ax: 26, ay: 38, up: 33, halfW: 23, trunkW: 46, fixed: 24, sway: 1 },
    /* fishtank_2 */ { w: 66, h: 49, ax: 26, ay: 38, up: 33, halfW: 23, trunkW: 46, fixed: 24, sway: 1 },
    /* fishtank_3 */ { w: 66, h: 49, ax: 26, ay: 38, up: 33, halfW: 23, trunkW: 46, fixed: 24, sway: 1 },
    /* fishtank_4 */ { w: 66, h: 49, ax: 26, ay: 38, up: 33, halfW: 23, trunkW: 46, fixed: 24, sway: 1 },
    /* fishtank_5 */ { w: 66, h: 49, ax: 26, ay: 38, up: 33, halfW: 23, trunkW: 46, fixed: 24, sway: 1 },
    /* fishtank_6 */ { w: 66, h: 49, ax: 26, ay: 38, up: 33, halfW: 23, trunkW: 46, fixed: 24, sway: 1 },
    /* fishtank_7 */ { w: 66, h: 49, ax: 26, ay: 38, up: 33, halfW: 23, trunkW: 46, fixed: 24, sway: 1 },
  ],
  // 파라솔 탁자
  parasol: [
    /* parasol_0 */ { w: 91, h: 99, ax: 32, ay: 82, up: 65, halfW: 28, trunkW: 12, fixed: 43, sway: 1 },
    /* parasol_1 */ { w: 91, h: 99, ax: 32, ay: 82, up: 63, halfW: 28, trunkW: 12, fixed: 42, sway: 1 },
    /* parasol_2 */ { w: 91, h: 99, ax: 32, ay: 82, up: 65, halfW: 28, trunkW: 12, fixed: 43, sway: 1 },
    /* parasol_3 */ { w: 91, h: 99, ax: 32, ay: 82, up: 65, halfW: 28, trunkW: 12, fixed: 43, sway: 1 },
    /* parasol_4 */ { w: 91, h: 99, ax: 32, ay: 82, up: 65, halfW: 27, trunkW: 12, fixed: 43, sway: 1 },
    /* parasol_5 */ { w: 91, h: 99, ax: 32, ay: 82, up: 65, halfW: 28, trunkW: 12, fixed: 43, sway: 1 },
    /* parasol_6 */ { w: 91, h: 99, ax: 32, ay: 82, up: 65, halfW: 28, trunkW: 12, fixed: 43, sway: 1 },
    /* parasol_7 */ { w: 91, h: 99, ax: 32, ay: 82, up: 65, halfW: 28, trunkW: 12, fixed: 43, sway: 1 },
    /* parasol_8 */ { w: 91, h: 99, ax: 32, ay: 82, up: 65, halfW: 29, trunkW: 12, fixed: 43, sway: 1 },
    /* parasol_9 */ { w: 91, h: 99, ax: 32, ay: 82, up: 65, halfW: 29, trunkW: 12, fixed: 43, sway: 1 },
  ],
  // 깃발(빨강)
  flag: [
    /* flag_0 */ { w: 107, h: 98, ax: 33, ay: 89, up: 84, halfW: 9, trunkW: 14, fixed: 43, sway: 1 },
    /* flag_1 */ { w: 107, h: 98, ax: 33, ay: 89, up: 84, halfW: 29, trunkW: 14, fixed: 43, sway: 1 },
    /* flag_2 */ { w: 107, h: 98, ax: 33, ay: 89, up: 84, halfW: 29, trunkW: 14, fixed: 43, sway: 1 },
    /* flag_3 */ { w: 107, h: 98, ax: 33, ay: 89, up: 84, halfW: 29, trunkW: 14, fixed: 43, sway: 1 },
    /* flag_4 */ { w: 107, h: 98, ax: 33, ay: 89, up: 84, halfW: 29, trunkW: 14, fixed: 43, sway: 1 },
    /* flag_5 */ { w: 107, h: 98, ax: 33, ay: 89, up: 84, halfW: 29, trunkW: 14, fixed: 43, sway: 1 },
    /* flag_6 */ { w: 107, h: 98, ax: 33, ay: 89, up: 84, halfW: 29, trunkW: 14, fixed: 43, sway: 1 },
    /* flag_7 */ { w: 107, h: 98, ax: 33, ay: 89, up: 84, halfW: 30, trunkW: 14, fixed: 43, sway: 1 },
    /* flag_8 */ { w: 107, h: 98, ax: 33, ay: 89, up: 84, halfW: 30, trunkW: 14, fixed: 43, sway: 1 },
    /* flag_9 */ { w: 107, h: 98, ax: 33, ay: 89, up: 84, halfW: 30, trunkW: 14, fixed: 43, sway: 1 },
    /* flag_10 */ { w: 107, h: 98, ax: 33, ay: 89, up: 84, halfW: 30, trunkW: 14, fixed: 43, sway: 1 },
    /* flag_11 */ { w: 107, h: 98, ax: 33, ay: 89, up: 84, halfW: 30, trunkW: 14, fixed: 43, sway: 1 },
    /* flag_12 */ { w: 107, h: 98, ax: 33, ay: 89, up: 84, halfW: 30, trunkW: 14, fixed: 43, sway: 1 },
  ],
  // 깃발(파랑)
  flag_b: [
    /* flag_b_0 */ { w: 107, h: 98, ax: 33, ay: 89, up: 84, halfW: 9, trunkW: 14, fixed: 43, sway: 1 },
    /* flag_b_1 */ { w: 107, h: 98, ax: 33, ay: 89, up: 84, halfW: 29, trunkW: 14, fixed: 43, sway: 1 },
    /* flag_b_2 */ { w: 107, h: 98, ax: 33, ay: 89, up: 84, halfW: 29, trunkW: 14, fixed: 43, sway: 1 },
    /* flag_b_3 */ { w: 107, h: 98, ax: 33, ay: 89, up: 84, halfW: 29, trunkW: 14, fixed: 43, sway: 1 },
    /* flag_b_4 */ { w: 107, h: 98, ax: 33, ay: 89, up: 84, halfW: 29, trunkW: 14, fixed: 43, sway: 1 },
    /* flag_b_5 */ { w: 107, h: 98, ax: 33, ay: 89, up: 84, halfW: 29, trunkW: 14, fixed: 43, sway: 1 },
    /* flag_b_6 */ { w: 107, h: 98, ax: 33, ay: 89, up: 84, halfW: 29, trunkW: 14, fixed: 43, sway: 1 },
    /* flag_b_7 */ { w: 107, h: 98, ax: 33, ay: 89, up: 84, halfW: 30, trunkW: 14, fixed: 43, sway: 1 },
    /* flag_b_8 */ { w: 107, h: 98, ax: 33, ay: 89, up: 84, halfW: 30, trunkW: 14, fixed: 43, sway: 1 },
    /* flag_b_9 */ { w: 107, h: 98, ax: 33, ay: 89, up: 84, halfW: 30, trunkW: 14, fixed: 43, sway: 1 },
    /* flag_b_10 */ { w: 107, h: 98, ax: 33, ay: 89, up: 84, halfW: 30, trunkW: 14, fixed: 43, sway: 1 },
    /* flag_b_11 */ { w: 107, h: 98, ax: 33, ay: 89, up: 84, halfW: 30, trunkW: 14, fixed: 43, sway: 1 },
    /* flag_b_12 */ { w: 107, h: 98, ax: 33, ay: 89, up: 84, halfW: 30, trunkW: 14, fixed: 43, sway: 1 },
  ],
  // 깃발(노랑)
  flag_y: [
    /* flag_y_0 */ { w: 107, h: 98, ax: 33, ay: 89, up: 84, halfW: 9, trunkW: 14, fixed: 43, sway: 1 },
    /* flag_y_1 */ { w: 107, h: 98, ax: 33, ay: 89, up: 84, halfW: 29, trunkW: 14, fixed: 43, sway: 1 },
    /* flag_y_2 */ { w: 107, h: 98, ax: 33, ay: 89, up: 84, halfW: 29, trunkW: 14, fixed: 43, sway: 1 },
    /* flag_y_3 */ { w: 107, h: 98, ax: 33, ay: 89, up: 84, halfW: 29, trunkW: 14, fixed: 43, sway: 1 },
    /* flag_y_4 */ { w: 107, h: 98, ax: 33, ay: 89, up: 84, halfW: 29, trunkW: 14, fixed: 43, sway: 1 },
    /* flag_y_5 */ { w: 107, h: 98, ax: 33, ay: 89, up: 84, halfW: 29, trunkW: 14, fixed: 43, sway: 1 },
    /* flag_y_6 */ { w: 107, h: 98, ax: 33, ay: 89, up: 84, halfW: 29, trunkW: 14, fixed: 43, sway: 1 },
    /* flag_y_7 */ { w: 107, h: 98, ax: 33, ay: 89, up: 84, halfW: 30, trunkW: 14, fixed: 43, sway: 1 },
    /* flag_y_8 */ { w: 107, h: 98, ax: 33, ay: 89, up: 84, halfW: 30, trunkW: 14, fixed: 43, sway: 1 },
    /* flag_y_9 */ { w: 107, h: 98, ax: 33, ay: 89, up: 84, halfW: 30, trunkW: 14, fixed: 43, sway: 1 },
    /* flag_y_10 */ { w: 107, h: 98, ax: 33, ay: 89, up: 84, halfW: 30, trunkW: 14, fixed: 43, sway: 1 },
    /* flag_y_11 */ { w: 107, h: 98, ax: 33, ay: 89, up: 84, halfW: 30, trunkW: 14, fixed: 43, sway: 1 },
    /* flag_y_12 */ { w: 107, h: 98, ax: 33, ay: 89, up: 84, halfW: 30, trunkW: 14, fixed: 43, sway: 1 },
  ],
  // 뜬 부표(주황)
  buoy: [
    /* buoy_0 */ { w: 45, h: 53, ax: 19, ay: 33, up: 28, halfW: 15, trunkW: 19, fixed: 31, sway: 1 },
    /* buoy_1 */ { w: 45, h: 53, ax: 19, ay: 33, up: 27, halfW: 15, trunkW: 20, fixed: 31, sway: 1 },
    /* buoy_2 */ { w: 45, h: 53, ax: 19, ay: 33, up: 28, halfW: 15, trunkW: 19, fixed: 31, sway: 1 },
  ],
  // 뜬 부표(노랑)
  buoy_y: [
    /* buoy_y_0 */ { w: 45, h: 53, ax: 19, ay: 33, up: 28, halfW: 15, trunkW: 19, fixed: 31, sway: 1 },
    /* buoy_y_1 */ { w: 45, h: 53, ax: 19, ay: 33, up: 27, halfW: 15, trunkW: 20, fixed: 31, sway: 1 },
    /* buoy_y_2 */ { w: 45, h: 53, ax: 19, ay: 33, up: 28, halfW: 15, trunkW: 19, fixed: 31, sway: 1 },
  ],
  // 채소 줄
  vegrow: [
    /* vegrow_0 */ { w: 75, h: 32, ax: 35, ay: 22, up: 15, halfW: 32, trunkW: 64, fixed: 16, sway: 1 },
  ],
  // 테트라포드
  tetrapod: [
    /* tetrapod_0 */ { w: 53, h: 70, ax: 16, ay: 47, up: 40, halfW: 18, trunkW: 13, fixed: 39, sway: 1 },
    /* tetrapod_1 */ { w: 51, h: 67, ax: 18, ay: 47, up: 33, halfW: 14, trunkW: 29, fixed: 33, sway: 1 },
    /* tetrapod_2 */ { w: 51, h: 69, ax: 17, ay: 47, up: 36, halfW: 15, trunkW: 8, fixed: 36, sway: 1 },
    /* tetrapod_3 */ { w: 51, h: 71, ax: 18, ay: 52, up: 33, halfW: 15, trunkW: 13, fixed: 32, sway: 1 },
    /* tetrapod_4 */ { w: 53, h: 70, ax: 22, ay: 47, up: 40, halfW: 19, trunkW: 14, fixed: 39, sway: 1 },
    /* tetrapod_5 */ { w: 55, h: 67, ax: 21, ay: 49, up: 34, halfW: 17, trunkW: 11, fixed: 32, sway: 1 },
  ],
  // 방파제 계단
  bwstair: [
    /* bwstair_0 */ { w: 79, h: 100, ax: 32, ay: 64, up: 58, halfW: 29, trunkW: 58, fixed: 59, sway: 1 },
    /* bwstair_1 */ { w: 78, h: 95, ax: 35, ay: 62, up: 57, halfW: 31, trunkW: 62, fixed: 56, sway: 1 },
    /* bwstair_2 */ { w: 80, h: 88, ax: 33, ay: 52, up: 35, halfW: 29, trunkW: 58, fixed: 50, sway: 1 },
    /* bwstair_3 */ { w: 83, h: 95, ax: 34, ay: 62, up: 57, halfW: 31, trunkW: 62, fixed: 56, sway: 1 },
  ],
  // 방파제 위험 표지판
  bwsign: [
    /* bwsign_0 */ { w: 88, h: 72, ax: 28, ay: 65, up: 60, halfW: 25, trunkW: 4, fixed: 31, sway: 1 },
    /* bwsign_1 */ { w: 44, h: 114, ax: 6, ay: 90, up: 83, halfW: 2, trunkW: 4, fixed: 57, sway: 1 },
    /* bwsign_2 */ { w: 88, h: 74, ax: 28, ay: 68, up: 63, halfW: 25, trunkW: 4, fixed: 31, sway: 1 },
    /* bwsign_3 */ { w: 43, h: 114, ax: 7, ay: 90, up: 83, halfW: 3, trunkW: 4, fixed: 57, sway: 1 },
  ],
  // 추락 방지턱
  ybarrier: [
    /* ybarrier_0 */ { w: 43, h: 35, ax: 18, ay: 25, up: 20, halfW: 14, trunkW: 28, fixed: 18, sway: 1 },
    /* ybarrier_1 */ { w: 26, h: 52, ax: 9, ay: 34, up: 28, halfW: 6, trunkW: 12, fixed: 29, sway: 1 },
    /* ybarrier_2 */ { w: 43, h: 35, ax: 18, ay: 25, up: 20, halfW: 14, trunkW: 28, fixed: 18, sway: 1 },
    /* ybarrier_3 */ { w: 26, h: 52, ax: 9, ay: 34, up: 28, halfW: 6, trunkW: 12, fixed: 29, sway: 1 },
  ],
  // 안벽 사다리
  ladder: [
    /* ladder_0 */ { w: 41, h: 51, ax: 24, ay: 18, up: 13, halfW: 8, trunkW: 16, fixed: 38, sway: 1 },
    /* ladder_1 */ { w: 33, h: 59, ax: 19, ay: 23, up: 18, halfW: 4, trunkW: 7, fixed: 43, sway: 1 },
    /* ladder_2 */ { w: 41, h: 51, ax: 24, ay: 20, up: 14, halfW: 8, trunkW: 16, fixed: 37, sway: 1 },
    /* ladder_3 */ { w: 33, h: 59, ax: 21, ay: 23, up: 18, halfW: 5, trunkW: 7, fixed: 43, sway: 1 },
  ],
  // 안벽 V자 계단
  qstair: [
    /* qstair_0 */ { w: 83, h: 47, ax: 47, ay: 20, up: 15, halfW: 33, trunkW: 66, fixed: 33, sway: 1 },
  ],
  // 안벽 넓은 계단(세 칸)
  qstair_wide: [
    /* qstair_wide_0 */ { w: 211, h: 99, ax: 111, ay: 72, up: 67, halfW: 97, trunkW: 194, fixed: 54, sway: 1 },
  ],
  // 부잔교
  pontoon: [
    /* pontoon_0 */ { w: 210, h: 82, ax: 101, ay: 51, up: 42, halfW: 98, trunkW: 194, fixed: 48, sway: 1 },
  ],
  // 부잔교 연결 다리
  gangway: [
    /* gangway_0 */ { w: 48, h: 127, ax: 27, ay: 27, up: 20, halfW: 11, trunkW: 22, fixed: 108, sway: 1 },
    /* gangway_1 */ { w: 48, h: 127, ax: 27, ay: 27, up: 20, halfW: 11, trunkW: 22, fixed: 108, sway: 1 },
    /* gangway_2 */ { w: 48, h: 127, ax: 27, ay: 27, up: 20, halfW: 11, trunkW: 22, fixed: 108, sway: 1 },
    /* gangway_3 */ { w: 48, h: 127, ax: 27, ay: 27, up: 20, halfW: 11, trunkW: 22, fixed: 108, sway: 1 },
    /* gangway_4 */ { w: 48, h: 127, ax: 27, ay: 27, up: 20, halfW: 11, trunkW: 22, fixed: 108, sway: 1 },
  ],
  // 부잔교 연결 다리(북쪽 안벽 — 남쪽 그림을 뒤집음)
  gangway_n: [
    /* gangway_n_0 */ { w: 48, h: 127, ax: 27, ay: 99, up: 95, halfW: 11, trunkW: 22, fixed: 66, sway: 1 },
    /* gangway_n_1 */ { w: 48, h: 127, ax: 27, ay: 99, up: 92, halfW: 11, trunkW: 22, fixed: 65, sway: 1 },
    /* gangway_n_2 */ { w: 48, h: 127, ax: 27, ay: 99, up: 89, halfW: 11, trunkW: 22, fixed: 64, sway: 1 },
    /* gangway_n_3 */ { w: 48, h: 127, ax: 27, ay: 99, up: 86, halfW: 11, trunkW: 22, fixed: 62, sway: 1 },
    /* gangway_n_4 */ { w: 48, h: 127, ax: 27, ay: 99, up: 83, halfW: 11, trunkW: 22, fixed: 61, sway: 1 },
  ],
  // 우물
  well: [
    /* well_0 */ { w: 62, h: 74, ax: 20, ay: 55, up: 44, halfW: 17, trunkW: 28, fixed: 37, sway: 1 },
  ],
  // 바닷가 데크
  deck: [
    /* deck_0 */ { w: 118, h: 50, ax: 61, ay: 23, up: 18, halfW: 53, trunkW: 104, fixed: 34, sway: 1 },
  ],
  // 우편함
  mailbox: [
    /* mailbox_0 */ { w: 40, h: 51, ax: 12, ay: 42, up: 37, halfW: 9, trunkW: 6, fixed: 24, sway: 1 },
  ],
  // 버스 정류장
  busstop: [
    /* busstop_0 */ { w: 67, h: 65, ax: 20, ay: 55, up: 45, halfW: 19, trunkW: 5, fixed: 28, sway: 1 },
  ],
};

export const PRERENDER_FACING: ReadonlySet<string> = new Set(['lamp', 'lamp2', 'bench', 'traffic', 'sign_stop', 'sign_warn', 'sign_blue', 'aboard', 'vending', 'pojang', 'bwstair', 'bwsign', 'ybarrier', 'ladder']);

/** PIXEL_GRID 4 — 움직이는 소품: v = 움직임 칸(게임 코드 그림과 같은 차례) · 값 = 서 있는 칸 */
export const PRERENDER_ANIM: Readonly<Record<string, number>> = { fishtank: 0, parasol: 0, flag: 0, flag_b: 0, flag_y: 0, buoy: 1, buoy_y: 1, gangway: 0, gangway_n: 0 };
