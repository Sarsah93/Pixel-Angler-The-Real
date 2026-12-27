/** 409 복셀 생물(voxCreatures.mjs)의 타입 선언 */
export interface CreatureMotion {
  /** 0~1 — 걷기 · 기기 */ walk: number;
  /** 0~1 — 헤엄 */ swim: number;
  /** 0~1 — 놀람 */ startle: number;
  /** 0~1 — 물속(물고기는 물 밖이면 옆으로 눕는다) */ water?: number;
  /** 손에 들림 */ held?: boolean;
  /** 간 거리(cm) — 물결 · 길 따라가기 */ dist?: number;
  /** 머리 방향(라디안) */ heading?: number;
  /** 집게가 마주 볼 쪽(몸 기준 -1~1) */ face?: number;
  /** 문어 — 기지 않아도 팔끝을 붙인다(통발 그물에 매달림) */ grip?: boolean;
  /** 문어 — 팔끝이 붙을 자리로 맞춘다(통발 그물 · 바닥) */ surface?: (p: { x: number; y: number; z: number }) => { x: number; y: number; z: number };
  /** 문어 — 좁은 곳(단지)에서 팔을 더 말아 넣는 정도(0 = 보통) */ coil?: number;
  /** 먹장어 — 매듭이 꼬리에서 머리까지 간 몫(0 ~ 1 · 0이면 없음) */ knot?: number;
  /** 문어 — 숨은 자세(통 안): 팔은 aimArm으로 둔 그대로 · 숨쉬기만 */ hide?: boolean;
  /** 문어 — 눈이 볼 곳(세상 자리) */ look?: { x: number; y: number; z: number } | null;
  floorY?: number;
  /** 409 D 조개 — 열린 정도(0 ~ 1 · 놀라거나 들리면 닫는다) */ open?: number;
  /** 409 D 성게 — 위협 쪽(몸 기준 라디안 — 그쪽 가시가 곤두선다) */ threat?: number;
  /** 409 D 거북손 — 물 밖(판이 마르면 판을 닫는다) */ dry?: number;
  /** 장어 — 몸이 머리가 지나온 길을 그대로 밟는다(통발 안) */
  track?: boolean;
}
export interface VoxCreature {
  id: string;
  root: { position: { set(x: number, y: number, z: number): void; x: number; y: number; z: number }; rotation: { x: number; y: number; z: number }; scale: { setScalar(v: number): void } } & Record<string, unknown>;
  /** 한 덩어리 반지름(cm) */ rad: number;
  walkV: number; swimV: number;
  canSwim: boolean;
  sideways?: boolean; jet?: boolean; clings?: boolean; slippery?: boolean; pinchy?: boolean; fish?: boolean;
  anim(t: number, m: CreatureMotion, dt: number): void;
  gripCount?(): number;
  /** 문어 — 팔 k의 관절 자리(세상 · 팔뿌리부터 15개) */
  armPoints?(k: number): { x: number; y: number; z: number }[];
  /** 문어 — 팔 k의 마디가 차례로 pts를 따르게 돌린다(숨은 자세) */
  aimArm?(k: number, pts: unknown[]): void;
  releaseAll?(): void;
  cStart?(dir: number): void;
  /** 장어 — 길 따라 눕기(머리 앞 cm · 몸길이 cm · 굵기 cm) */
  track?: { headZ: number; len: number; r: number };
}
export function createCreatureFactory(env: {
  THREE: unknown;
  artOf: (key: string) => { w: number; h: number; d: Uint8ClampedArray } | null;
}): {
  build(spec: { id: string; isFish?: boolean; sizeCm?: number; sex?: 'M' | 'F'; berried?: boolean; artKey?: string; stepHz?: number }): VoxCreature | null;
  has(id: string, isFish?: boolean): boolean;
};
