/**
 * @file PrerenderVehicleArt.ts
 * @description 자동 생성 — `tools/prerender/bake_game_vehicles.py`(PIXEL_GRID 3). 손으로 고치지 않는다.
 *
 * 차 · 배 모습 하나 = 가로 16칸 띠(칸 k = 앞이 위에서 시계 방향으로 k × 22.5도). 칸마다 기준점(한가운데 바닥) = (ax, ay).
 */
export interface PrerenderVehicleArt { file: string; fw: number; fh: number; ax: number; ay: number }

/** 각도 칸 수 */
export const VEHICLE_ANGLES = 16;

export const PRERENDER_VEHICLES: Readonly<Record<string, PrerenderVehicleArt>> = {
  'car_sedan_white': { file: 'prerender/vehicles/car_sedan_white.png', fw: 94, fh: 101, ax: 44, ay: 57 },
  'car_sedan_silver': { file: 'prerender/vehicles/car_sedan_silver.png', fw: 94, fh: 101, ax: 44, ay: 57 },
  'car_sedan_graphite': { file: 'prerender/vehicles/car_sedan_graphite.png', fw: 94, fh: 101, ax: 44, ay: 57 },
  'car_sedan_black': { file: 'prerender/vehicles/car_sedan_black.png', fw: 94, fh: 101, ax: 44, ay: 57 },
  'car_sedan_navy': { file: 'prerender/vehicles/car_sedan_navy.png', fw: 94, fh: 101, ax: 44, ay: 57 },
  'car_sedan_red': { file: 'prerender/vehicles/car_sedan_red.png', fw: 94, fh: 101, ax: 44, ay: 57 },
  'car_compact_white': { file: 'prerender/vehicles/car_compact_white.png', fw: 78, fh: 83, ax: 36, ay: 47 },
  'car_compact_red': { file: 'prerender/vehicles/car_compact_red.png', fw: 78, fh: 83, ax: 36, ay: 47 },
  'car_compact_green': { file: 'prerender/vehicles/car_compact_green.png', fw: 78, fh: 83, ax: 36, ay: 47 },
  'car_van_white': { file: 'prerender/vehicles/car_van_white.png', fw: 107, fh: 121, ax: 46, ay: 75 },
  'car_van_graphite': { file: 'prerender/vehicles/car_van_graphite.png', fw: 107, fh: 121, ax: 46, ay: 75 },
  'car_truck_blue_boxes': { file: 'prerender/vehicles/car_truck_blue_boxes.png', fw: 109, fh: 122, ax: 48, ay: 74 },
  'car_truck_blue': { file: 'prerender/vehicles/car_truck_blue.png', fw: 109, fh: 122, ax: 48, ay: 74 },
  'car_truck_white_net': { file: 'prerender/vehicles/car_truck_white_net.png', fw: 109, fh: 122, ax: 48, ay: 74 },
  'car_sedan_silver_taxi': { file: 'prerender/vehicles/car_sedan_silver_taxi.png', fw: 94, fh: 101, ax: 44, ay: 57 },
  'car_sedan_taxi_taxi': { file: 'prerender/vehicles/car_sedan_taxi_taxi.png', fw: 94, fh: 101, ax: 44, ay: 57 },
  'car_van_silver': { file: 'prerender/vehicles/car_van_silver.png', fw: 107, fh: 121, ax: 46, ay: 75 },
  'car_sedan_green': { file: 'prerender/vehicles/car_sedan_green.png', fw: 94, fh: 101, ax: 44, ay: 57 },
  'car_truck_green_net': { file: 'prerender/vehicles/car_truck_green_net.png', fw: 109, fh: 122, ax: 48, ay: 74 },
  'car_truck_red': { file: 'prerender/vehicles/car_truck_red.png', fw: 109, fh: 122, ax: 48, ay: 74 },
  'car_truck_red_boxes': { file: 'prerender/vehicles/car_truck_red_boxes.png', fw: 109, fh: 122, ax: 48, ay: 74 },
  'boat_156_48_2f66b0_9a3a30_40': { file: 'prerender/vehicles/boat_156_48_2f66b0_9a3a30_40.png', fw: 185, fh: 203, ax: 86, ay: 117 },
  'boat_124_40_e8eef2_2f66b0_50': { file: 'prerender/vehicles/boat_124_40_e8eef2_2f66b0_50.png', fw: 151, fh: 169, ax: 69, ay: 99 },
  'boat_140_44_b5403a_3a3f4a_42_nolamp': { file: 'prerender/vehicles/boat_140_44_b5403a_3a3f4a_42_nolamp.png', fw: 168, fh: 181, ax: 78, ay: 103 },
};
