/** 408(2) 작은 3D 통발 창(trapPeek3d.mjs)의 타입 선언 */
export interface TrapPeekItem {
  id: string;
  kind: string;
  /** 위에서 본 그림(등) */
  top: HTMLCanvasElement;
  /** 아래에서 본 그림(배) */
  under: HTMLCanvasElement;
  /** 긴 변 몸길이(m) */
  lenM: number;
  /** 문어 — 빠져나가기까지(초) · 0이면 가만히 */
  escapeSec?: number;
}
export interface TrapPeekApi {
  canvas: HTMLCanvasElement;
  render(dt: number): { type: 'escape' | 'out'; id: string }[];
  rotate(dx: number, dy: number): void;
  pick(sx: number, sy: number): string | null;
  holdItem(id: string | null): void;
  putBack(): void;
  remove(id: string): void;
  showingUnder(): boolean;
  behindDeg(id: string): number;
  shakePot(gain01: number): boolean;
  potHasInside(): boolean;
  screenOf(id: string): { x: number; y: number } | null;
  dispose(): void;
  readonly isPot: boolean;
  readonly holding: string | null;
}
export function createTrapPeek(env: {
  THREE: unknown; w: number; h: number;
  trap: 'crab' | 'shrimp' | 'eel' | 'fish' | 'pot' | 'pvc';
  items: TrapPeekItem[];
  rng?: () => number;
}): TrapPeekApi;
