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
  /** 373 D 잡은 고기를 들고 있는다(게임이 기록지를 닫을 때까지) */
  holdKeep?: boolean;
  /** 413 둘레 소리(바람 · 비 · 파도) 배율 — 큰 고기를 들어 보이는 동안 낮춘다. 없으면 1 */
  hush?: number;
  /** 373 D 손 보이지 않기 — 고기만 눈앞에 띄워 돌려 본다 */
  inspect?: boolean;
  /** 373 D 돌려 본 각(라디안 — x 위아래 · y 좌우 · z 굴림) */
  inspectRot?: { x: number; y: number; z: number };
  /** 373 D 테트라포드 위 단속 — 12초마다 걸릴 확률(밤엔 반) */
  patrolP?: number;
  /** 373 E 몸(체력 · 다친 몸)은 게임이 맡는다 — 엔진 출혈은 끄고, 체력은 게임이 매 프레임 넣는다 */
  gameBody?: boolean;
  /** 374 시안 E2 — 릴 옆 반고리는 게임이 그린다(엔진의 릴 둘레 장력 호를 끈다) */
  gameRing?: boolean;
  /** 374(2) 설정 「화면 흔들림」을 끔 — 고기 몸부림에 시점이 떨리지 않는다(넘어짐 · 쏠림은 그대로) */
  calm?: boolean;
  /** 375 기다림 창(원투 초릿대) — 시선을 이만큼(°) 든다(초릿대 끝이 화면 안에 들게) */
  lookUp?: number;
  /** 375(2) 대 · 손 · 줄을 빼고 그린다(거치 순간 거치대 창의 배경 한 장) */
  bare?: boolean;
  /** 381 A 게임이 정한 밑걸림 — true면 엔진이 채비를 그 자리에 박는다 · false면 풀어 준다 */
  snag?: boolean;
  /** 383 게임 채비를 엔진 흘림 물리(core `RigDrift`)로 — 던질 때마다 castId를 바꾼다 · 이것이 있으면 `rig`는 null로 둔다 */
  drift?: Fp3dDrift | null;
  /** 383 수면 흐름 띠 · 조목 거품 줄 */
  flowVis?: boolean;
  /** 381 B 구멍치기 — 구멍 수심(m) · 구멍 안 출렁임 진폭(m) · 주기(초) · 헤드랜턴 밝기(루멘 · 없으면 0) */
  hole?: { depth: number; ampM: number; periodS: number; lampLm: number } | null;
  /** 398 운항하는 배(필드의 배 그대로 · 최대 6) — 무대 칸 좌표 · 뱃머리 방향(라디안 · 0 = 북 · 시계 방향) · 길이 · 폭(m) · 선체 색 */
  traffic?: readonly { tx: number; ty: number; heading: number; lenM: number; beamM: number; hull: number }[];
  /** 405 밑밥 — 물속 구름(게임 좌표 덩이) · 잡어 떼 · 찌 둘레 빛 */
  chum?: {
    parcels: readonly { id: number; x: number; d: number; z: number; spread: number; alpha: number; type: string; contacted?: boolean }[];
    zako: { x: number; d: number; strength: number; radiusM: number } | null;
    glow: boolean;
  } | null;
  /** 405 밑밥 조준 고리 — 게임 좌표 · 비거리 안인가 */
  chumAim?: { d: number; x: number; ok: boolean; over?: number; power?: number } | null;
  /** 검수 하네스 — 한 프레임 최대 시간(초) · 밑밥 동작 멈춤 시각 */
  dtMax?: number;
  chumHoldT?: number;
}

/** 373 C 뜰채가 상했다(그물 찢어짐 · 자루 마디 부러짐) */
export interface Fp3dGearInfo { k: 'net_torn' | 'net_pole' | 'patrol' | 'rod_drop' }
/** 373 E 넘어져 다쳤다 — 엔진 `INJ` 키 · 그 뒤 엔진 체력 */
export interface Fp3dInjuryInfo { k: 'bruise' | 'scrape' | 'wrist' | 'ankle' | 'fracture'; hp: number }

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
  /** 410(5) 넙치류 배가 얼룩진 몫(0 ~ 1 — core `blindSideStain`) */
  stain?: number;
}

/** 싸움이 끝났다 — ev = landed · line_break · rub_break · wedge_break · lift_break · hook_off · lift_off · spit · escaped · injury · rod_drop · boat(398 — 지나가는 배가 줄을 걸었다 · 게임이 `end('boat')`) */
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

/** 381 A 밑걸림이 풀렸다(흔들기 · 늦추고 기다리기) · 끊었다(가장 약한 곳) */
export interface Fp3dSnagInfo {
  res: 'free' | 'break';
  how?: 'shake' | 'wait';
  weak?: string;
  weakKo?: string;
}

/** 381 B 구멍 채비 — 채비 깊이(m) · 내린 줄(m) · 바닥에 닿았나 · 한 번이라도 닿았나 · 고패질 톡 수 */
export interface Fp3dHoleState { depth: number; L: number; onBottom: boolean; touched: boolean; taps: number }

/** 383 게임이 엔진에 넘기는 채비 — 던진 거리 · 채비 갈래 · 제원 · 물 흐름 · 바닥 수심(던진 거리 축) */
export interface Fp3dDrift {
  castId: number;
  dist: number;
  kind: 'float' | 'sinker';
  /** sliding — 찌 채비가 유동찌(기본)인가 · false = 고정찌 */
  spec: { lineDiaMm: number; leaderM: number; floatBuoyG?: number; floatMassG?: number; sinkerG: number; baitG: number; sliding?: boolean };
  flow: { flow01: number; flooding: boolean; regionMaxMps: number; floodBearingDeg: number };
  slackM?: number;
  bedAtDist?: (distM: number) => number;
}
/** 383 엔진이 돌려주는 채비 — 바라보는 쪽 거리 · 오른쪽 옆(m) · 미끼 깊이 · 장력 · 미끼가 물보다 빨리 움직이는 정도 · 조목 · 땅까지 */
export interface Fp3dDriftOut {
  dist: number; lat: number; baitLat: number; baitDepth: number; settled: boolean; tensionKg: number; slipMps: number;
  lineOut: number; home: boolean; seam: number; shoreM: number; speedMps: number;
}
export interface Fp3dScreen {
  reel: [number, number] | null;
  tip: [number, number] | null;
  float: [number, number] | null;
  tension: number;
  /** 고기 힘이 드랙을 넘쳐 줄이 끌려 나가는 몫(kg) */
  slip: number;
  /** 382 감는 동안 스풀이 헛도는 빠르기(m/s) — 감는 빠르기 − 실제로 감긴 빠르기(꼬임의 원인) */
  reelSlip?: number;
  /** 대 끝에 걸린 힘(kg) */
  tipKg: number;
  /** 374(2) 풀린 줄(m) — 싸움 중엔 고기까지 · 흘리는 동안엔 채비까지(라인 카운터 릴 숫자 창) */
  lineM?: number;
  /** 381 B 구멍치기 중이면 구멍 채비 상태 */
  hole?: Fp3dHoleState | null;
  /** 싸움 안내 한마디 · 화살표 */
  /** 373 D 싸움 안내 — 주인공 혼잣말 한 줄 · 가리킬 자리 · 쓸 키 · 화살표 · 릴 고리 */
  /** 373 D 들어 보인 고기 입 자리(0~1 — 기록지 사진을 그쪽으로 자른다) */
  hold?: [number, number] | null;
  word: { w: string; arrow: string | null; at?: 'tip' | 'reel' | 'low'; keys?: string[] } | null;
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
  /** 398 물에 든 줄 끝(무대 칸 좌표) — 싸우는 동안은 고기 · 흘리는 동안은 채비 · 구멍치기 · 없으면 null */
  lineEnd(): [number, number] | null;
  /** 381 A 걸린 채비를 끊는다(떠날 때) — 끊어진 곳(main · conn · sw · leader · hook) · 걸려 있지 않으면 null */
  snagCut(): string | null;
  /** 373 D 들어 보이기를 끝낸다 */
  holdEnd(): void;
  applySky(): void;
  dispose(): void;
  /** 조작 · 상태(엔진 안 값 — 게임이 읽고 쓴다) */
  IN: { mx: number; my: number; down: boolean; rodYaw: number; rodEl: number; hold: boolean; aim: boolean };
  /** 405 밑밥 — 주걱 던지기(물에 닿기까지 초 · 던지는 중이면 0) · 화면 점 → 물 위 자리(게임 좌표) · 던지는 중인가 */
  chumThrow(o: {
    d: number; x: number; flightSec: number; type: string;
    /** 406 투척 형태 · 풀리는 때 · 조각(물에 닿는 때 atSec — 날기 시작한 뒤 초) */
    form?: 'spray' | 'break' | 'lump'; breakSec?: number | null; pieces?: { x: number; d: number; atSec: number }[];
  }): number;
  /** 406 C를 누르는 동안 빈 손이 주걱을 떠 들고 기다린다 */
  chumCharge(on: boolean): void;
  waterPick(mx: number, my: number): { d: number; x: number } | null;
  chumBusy(): boolean;
  tileToGame(tx: number, ty: number): { d: number; x: number };
  gameToTile(d: number, x: number): [number, number];
  windLocal(): { x: number; d: number };
  /** 383 흘림 물리 채비(없으면 null) */
  rdOut(): Fp3dDriftOut | null;
  /** 383 게임 좌표(거리 · 옆 · 깊이)의 물 흐름 → 옆(x) · 앞(d) m/s */
  flowLocal(dist: number, lat: number, depth: number): { x: number; d: number };
  O: Record<string, unknown> & { hour: number; weather: string; wave: number; px: number; tide: number; month: number; tideK: string; glove: string; realSun: boolean };
  F: Record<string, unknown> & { on: boolean; bail: boolean; notch: number; dist: number; depth: number; t: number; kg?: number };
  LAND: Record<string, unknown> & { mode: string | null };
  /** 373 D 서는 자리 · 젖음(0~1) · 단속 횟수 */
  P: Record<string, unknown> & { wet: number; fines: number; foot: unknown; hp: number; inj: { bruise: number; scrape: boolean; wrist: boolean; ankle: boolean; fracture: boolean } };
  info: { rects: number; tetrapods: number; buildings: number; ms: number };
}

export interface Fp3dEnv {
  S: unknown;
  C4: unknown;
  THREE: unknown;
  dom?: boolean;
  ext?: Fp3dExt;
  opts?: Record<string, unknown>;
  /** 409 D — 복셀 생물 모듈(voxCreatures) — 있으면 고기를 어종 그림 복셀 몸으로 그린다 */
  voxFish?: { build(spec: { id: string; isFish?: boolean; sizeCm?: number; artKey?: string }): unknown };
  on?: (type: 'end' | 'gear' | 'injury' | 'snag', info: Fp3dEndInfo | Fp3dGearInfo | Fp3dInjuryInfo | Fp3dSnagInfo) => void;
}

export function createFp3d(env: Fp3dEnv): Fp3dApi | null;
