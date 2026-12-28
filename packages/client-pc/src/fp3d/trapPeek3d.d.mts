/** 409 통발 창(trapPeek3d.mjs — 들어온 입구로 쏟아 고르기)의 타입 선언 */
export interface TrapPeekItem {
  id: string;
  kind: string;
  /** 위에서 본 그림(등) — 복셀이 안 될 때의 판 그림 */
  top: HTMLCanvasElement;
  /** 아래에서 본 그림(배) */
  under: HTMLCanvasElement;
  /** 긴 변 몸길이(m) */
  lenM: number;
  /** 바닷속(`sea`) — 바닥 가까이 지내는 고기 · 바닥에 눕는 넙적한 고기 */
  benthic?: boolean;
  flat?: boolean;
  /** 문어 — 바구니에서 빠져나가기까지(초) · 0이면 가만히 */
  escapeSec?: number;
  /** 먹장어 — 잡힌 뒤 매듭을 짓기까지 · 매듭이 머리까지 가는 시간(초 · core `hagfishKnot`) */
  knot?: { delaySec: number; runSec: number } | null;
  /** 쏟을 때 그물에 붙어 버티는 힘(흔든 몫이 이만큼 쌓여야 떨어진다 — core `trapClingHold`) */
  hold?: number;
  /** 복셀 생물 설계 — 없으면 판 그림 */
  vox?: { id: string; isFish?: boolean; sizeCm?: number; sex?: 'M' | 'F'; berried?: boolean; artKey?: string; stain?: number };
}
/** crab = 대형 상자형(프로 게 통발) · drum = 납작한 북 모양(기본 게 통발) · spring = 세로 원통 접이식 */
export type TrapPeekShape = 'crab' | 'drum' | 'spring' | 'shrimp' | 'eel' | 'fish' | 'pot' | 'pvc' | 'cuttle';
export interface TrapPeekApi {
  canvas: HTMLCanvasElement;
  render(dt: number): { type: 'escape' | 'out' | 'poured' | 'slip' | 'hauled'; id: string }[];
  rotate(dx: number, dy: number): void;
  /** 411 검수 카메라(시안 · dev) — 켜면 확대 · 옮기기 · 따라보기 · 낮은 각도 */
  freeCam(on: boolean): void;
  zoom(f: number): void;
  pan(dx: number, dy: number): void;
  focus(id: string | null): void;
  resetView(): void;
  /** 손(마우스) 자리 — 창 안 px */
  hover(sx: number, sy: number): void;
  pick(sx: number, sy: number): string | null;
  holdItem(id: string | null): void;
  putBack(): void;
  remove(id: string): void;
  showingUnder(): boolean;
  behindDeg(id: string): number;
  /** 들어 기울인다 — 들어온 입구로 쏟아진다 */
  pour(): boolean;
  /** 흔든다 — 붙어 있던 것이 떨어지면 true */
  /** 409(2) mode = 좌우 흔들기 · 거꾸로 위아래 탁탁 털기 */
  shake(gain01: number, mode?: 'lateral' | 'tap'): boolean;
  clingersLeft(): boolean;
  screenOf(id: string): { x: number; y: number } | null;
  voxCount(): number;
  /** 검수 그림 — 안쪽 모양 · 충돌 점 · 벽 밖 블록 */
  setDebug(on: boolean): void;
  /** 검수 — 409(10) 그물에 걸린 발 수 · 엉킨 짝 · 나온 것 */
  /** 점검 도구용 — 생물 표 · 손 자리(모양은 안쪽 것이라 정하지 않는다) */
  probe(): { crit: Map<string, unknown>; hand: unknown; space: unknown; trapBody: unknown };
  snags(): { pins: { id: string; pins: number; hold: number; x: number[]; w: number; hung: boolean }[]; ties: { kind: 'leg' | 'claw'; a: string; b: string; t: number }[]; out: string[] };
  /** 검수 — 통발 안 · 바구니 위 생물 블록 중 벽 밖으로 나간 수 */
  outsideStats(): { out: number; total: number; per: { id: string; kind: string; out: number; total: number; wall: boolean; inTrap: boolean }[] };
  dispose(): void;
  readonly isPot: boolean;
  /** 바닷속 통발(`sea`)을 걷어 올린다 — 물 밖에 나오면 'hauled' */
  haul(): void;
  readonly phase: 'sea' | 'closed' | 'pouring' | 'tray';
  readonly holding: string | null;
}
export function createTrapPeek(env: {
  THREE: unknown; w: number; h: number;
  trap: TrapPeekShape;
  items: TrapPeekItem[];
  /** 409(13) 묶은 추 */
  sinker?: 'stone' | 'brick' | 'lead' | null;
  artOf?: (key: string) => { w: number; h: number; d: Uint8ClampedArray } | null;
  rng?: () => number;
  /** 통발만(투명 바탕) — 아이템 그림 찍기 */
  bare?: boolean;
  /** 바닷속에 놓인 통발로 연다 */
  sea?: boolean;
}): TrapPeekApi;
