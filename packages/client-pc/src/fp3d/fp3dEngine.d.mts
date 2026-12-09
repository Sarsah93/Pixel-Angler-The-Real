/** 373 — 3D 1인칭 낚시 엔진(fp3dEngine.mjs)의 타입 선언. 정본은 JS(시험장 묶음과 함께 쓴다) */

/** 게임이 모는 값 — 찌 잠김(m) · 대 끝 더하는 힘(kg) · 채비 자리(거리 m · 옆 m · 가라앉음 0~1 · 줄 장력) */
export interface Fp3dExt {
  floatSink: number;
  tipKg: number;
  rig: { dist: number; lat: number; settle?: number; Tn?: number } | null;
  /** 373 B 도움 보조 — 장력 호 · 드랙 칸을 겹침 그림에 */
  assist?: boolean;
  /** 373 B 싸움 안내(화살표 + 한마디) */
  tutor?: boolean;
  /** 373 B 스풀에 감아 둔 줄 길이(m) — 다 나가면 끊긴다 · 스풀이 얇아지는 그림 */
  spoolCapM?: number;
  /** 373 B 대가 견디는 힘(kg) */
  rodPowerKg?: number;
  /** 373 B 원줄 꼬임 0~1(소리 · 스풀 줄 고리) */
  twist?: number;
  /** 373 B 무리 걸림 — 같이 올라온 고기(몸 모양 · 길이 m) */
  extras?: { shape: Fp3dShape; lenM: number }[];
  /** 373 C 쓸 수 있는 뜰채 제원(없으면 null — 게임이 [N]을 넘기지 않는다) */
  netSpec?: Fp3dNetSpec | null;
  /** 373 C 쓸 수 있는 갸프 제원 */
  gaffSpec?: { ko: string; L: number; n: number; moment: number } | null;
}

/** 373 C 뜰채가 상했다(그물 찢어짐 · 자루 마디 부러짐) */
export interface Fp3dGearInfo { k: 'net_torn' | 'net_pole' }

/** 373 C 뜰채 — 자루(L · 마디 n) · 테 반지름 R(m) · 그물 재질 · 들 수 있는 무게 × 길이 · 테 한계 · 찢김 · 자루 꺾임 확률 */
export interface Fp3dNetSpec {
  ko: string; L: number; n: number; R: number; mesh: 'nylon' | 'rubber'; moment: number; ratedKg: number;
  torn: boolean; slipP: number; tearP: number; breakP: number;
}

/** 엔진 고기 · 장비 — 몸 모양(7)으로 시험장 어종 틀을 빌리고 게임 값으로 덮는다 */
export type Fp3dShape = 'deep' | 'flat' | 'fusi' | 'tuna' | 'squid' | 'cuttle' | 'octo';
export interface Fp3dGameFish {
  shape: Fp3dShape;
  fish?: { ko?: string; id?: string; kg?: number; lenM?: number; line?: number; reel?: number; rodLen?: number; rodKg?: number; action?: number };
  rig?: { main?: [string, number]; leader?: [string, number]; conn?: 'swivel' | 'direct'; rig?: string };
  /** core FightingPhase 생성 값(게임 규칙 그대로) — 엔진은 성격 배수만 곱한다 */
  fightOpts?: Record<string, unknown> & { patternWeights: { jump: number; dive: number; lateral: number }; intervalMult?: number };
  /** FishFatigueModel 달리기 힘 배수 */
  runPower?: number;
}

/** 싸움이 끝났다 — ev = landed · line_break · rub_break · wedge_break · lift_break · hook_off · lift_off · spit · escaped · injury · rod_drop */
export interface Fp3dEndInfo {
  ev: string;
  /** 끊어진 곳 — main · conn · sw · leader · hook */
  weak: string | null;
  weakKo: string | null;
  kg: number;
  t: number;
  pers: string | null;
  persLine: string;
  hpos: string | null;
  hposSay: string;
  gaffMark: 'head' | 'body' | 'tail' | null;
}

export interface Fp3dScreen {
  reel: [number, number] | null;
  tip: [number, number] | null;
  float: [number, number] | null;
  tension: number;
  slip: number;
  /** 대 끝에 걸린 힘(kg) */
  tipKg: number;
  /** 싸움 안내 한마디 · 화살표 */
  word: { w: string; arrow: string | null } | null;
  /** 373 C 엔진이 한 말(n = 몇 번째 — 바뀌면 새 말) */
  say: { t: string; cls: string; n: number } | null;
}

export interface Fp3dApi {
  EXT: Fp3dExt;
  /** 한 프레임(now = ms) */
  step(now: number): void;
  canvas: HTMLCanvasElement;
  size(): [number, number];
  host: HTMLElement;
  screen(): Fp3dScreen;
  setGear(g: Fp3dGameFish): void;
  hookUp(g?: Fp3dGameFish | null): void;
  key(code: string, down?: boolean): void;
  /** 겹침 그림 캔버스(도움 보조 · 안내 화살표) */
  overlay: HTMLCanvasElement;
  /** 3D 소리 켜고 끄기 · 음량 */
  sound(on: boolean, vol?: number): void;
  /** 373 C(2) 화면 점 크기 — 1 = 1280×720 · 2 = 640×360(기본) */
  setPx(n: number): void;
  sfx(kind: string, v?: number, pan?: number, dist?: number): void;
  /** 되살아남(324) */
  revive(plan: { recoverFrac: number; bonusDrop: number; patternSec: number }): void;
  /** 대 끝이 툭 처박힘 */
  jolt(sec?: number): void;
  /** 다음 프레임에 싸움을 끝낸다 */
  end(ev: string): void;
  applySky(): void;
  dispose(): void;
  /** 조작 · 상태(엔진 안 값 — 게임이 읽고 쓴다) */
  IN: { mx: number; my: number; down: boolean; rodYaw: number; rodEl: number };
  O: Record<string, unknown> & { hour: number; weather: string; wave: number; px: number; tide: number; month: number; tideK: string; glove: string; realSun: boolean };
  F: Record<string, unknown> & { on: boolean; bail: boolean; notch: number; dist: number; depth: number; t: number; kg?: number };
  LAND: Record<string, unknown> & { mode: string | null };
  info: { rects: number; tetrapods: number; buildings: number; ms: number };
}

export interface Fp3dEnv {
  S: unknown;
  C4: unknown;
  THREE: unknown;
  dom?: boolean;
  ext?: Fp3dExt;
  opts?: Record<string, unknown>;
  on?: (type: 'end' | 'gear', info: Fp3dEndInfo | Fp3dGearInfo) => void;
}

export function createFp3d(env: Fp3dEnv): Fp3dApi | null;
