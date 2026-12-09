/**
 * @file CharacterArt.ts
 * @description 필드 캐릭터 아트 (138차 바닐라 베이스 → 329차 도트 방식 → **345차 점 1px · 3등신 · 관절 자세**) — 순수 TS 픽셀 래스터라이저.
 *
 * ## 왜 코드가 도트를 소유하는가
 * 구 캐릭터는 외부 고해상 출력물을 런타임 축소해 썼다(260x467 → 52px). 그레인이 없어 지면(2px 도트)과 어긋났고
 * **장비 착용을 표현할 수 없었다**. 그래서 아트 격자를 코드가 소유한다(138차).
 *
 * ## 345차 — 정교한 캐릭터 (사용자 지시 2026-12-03)
 * 「지금 우리 게임에 적용된 탑다운 뷰의 캐릭터 이미지는 … 캡처 이미지의 좌측에 가까워. 우측처럼 … 좀 더 정교한 캐릭터 픽셀」 ·
 * 「우리 게임의 경우에는 일러스트(초상화)에 가까운 캐릭터 빌딩」. 질문 답:
 *  - **키 그대로(화면 56px) · 점 1px** — 셀 64 x 64 아트 px를 배율 1로 쓴다(329의 32칸 x 2배와 화면 크기가 같다).
 *    차 · 문 · 건물과의 비율은 그대로이고 칸 수만 두 배다(캐릭터만 소품의 2px 입자보다 곱다).
 *  - **3등신** — 머리(머리카락 포함) 18줄 · 몸 38줄. 329의 2.3등신(머리 43%)에서 머리를 줄이고 몸 · 팔다리를 늘렸다.
 *  - **코드로 찍기** — 부품(머리 모양 8 · 모자 5 · 옷 · 신발 · 든 것)을 그대로 조합한다. 캐릭터 만들기 · 장비 착용이 그대로 된다.
 *  - **동작**: 서기 · 걷기 4 · 달리기 4 · 앉기 · 낚시(대 들기 · 젖히기 · 던지기 · 감기 2) — 방향 넷마다.
 *
 * ## 그리는 방식
 *  - 몸은 **관절 자세**로 그린다 — 어깨 · 팔꿈치 · 손 · 엉덩이 · 무릎 · 발 좌표(자세 표 `poseOf`)를 잇는 굵기 있는 관(관절 사이 원기둥).
 *    관마다 빛(왼쪽 위)을 받는 쪽이 밝고 반대쪽이 그늘이다. 동작을 더하려면 자세 표에 한 줄을 더한다.
 *  - 옷은 관의 길이 비율로 덮는다 — 반팔 = 위팔 절반 · 긴팔 = 손목 · 반바지 = 허벅지 · 장화 = 무릎(`sleeveEnd` · `pantsEnd`).
 *  - 무리(머리카락 · 팔 · 몸통 · 다리 …)마다 번호가 있다. 위 무리가 아래 무리와 맞닿은 가장자리는 한 단 짙게 — 팔이 몸통에서,
 *    턱이 목에서, 앞머리가 이마에서 떨어져 읽힌다(참고 그림의 선 맛). 바깥에는 한 칸 테두리(살 옆 = 장밋빛 · 옷 옆 = 그 옷의 짙은 색).
 *  - 얼굴은 초상(그림 얼굴)의 문법을 따른다 — 속눈썹 줄 · 검은자 2 x 3칸 · 빛 한 점 · 볼 홍조 · 코 그늘 한 칸 · 입.
 *  - 머리카락은 정수리 둥근 모자 + 앞머리 뭉치(뭉치 사이 짙은 갈래) + 윤기 띠 + 옆머리 · 뒷머리 · 묶음(꽁지 · 땋기 · 상투)으로 짓는다.
 *  - 왼쪽 · 오른쪽은 옆모습(오른쪽은 왼쪽 그림의 좌우 뒤집기). 아래로 걸을 때 디딤 프레임에서 얼굴이 한 칸 돈다(329(2)의 15도 고개).
 *
 * ## 레이어(아래 → 위)
 *   뒷머리 → (먼 다리 · 먼 팔) → 다리 · 골반 → 몸통(속옷 · 상의 · 겉옷 · 가방) → 목 → 팔 → 머리 · 얼굴 → 머리카락 → 모자 → 든 것
 *
 * ## 바닐라 규약 (사용자 지시 2026-09-16)
 * 베이스는 **나체 + 언더웨어**(여성은 상의 속옷 포함)다. 상의/하의/신발은 전부 **장착 아이템**이다.
 *
 * ⚠ core 규칙 — Phaser/DOM 금지. 여기는 **RGBA 버퍼만** 만든다. 텍스처 굽기는 client `ui/CharacterSprite.ts`.
 * ⚠ 좌표 계약(client가 쓴다): 손 = `CHAR_HAND_Y` · 입 = `CHAR_MOUTH_Y` · 앉은 그림 자르기 = `CHAR_SEAT_Y`까지.
 */

export const CHAR_CELL = 64;
/** 발바닥 테두리 행(포함) — 셀 아래 두 줄은 비어 있다(329의 30행 × 2배 + 1과 같은 화면 자리) */
export const CHAR_FOOT_Y = 61;
/** 머리 꼭대기 행(테두리 포함) */
export const CHAR_HEAD_TOP = 6;
/** 손 행 — 건네는 물건이 뜨는 자리 */
export const CHAR_HAND_Y = 43;
/** 입 행 — 입가에 무는 것 · 숨 · 김이 뜨는 자리 */
export const CHAR_MOUTH_Y = 22;
/** 345차 — 앉은 그림(`CHAR_SIT`)을 이 행까지 담아 자른다(무릎까지 — 그 아래는 의자 · 바닥이 가린다) */
export const CHAR_SEAT_Y = 47;
/** 게임 표시 배율 — 345차부터 1(점 1px). 정수 고정 */
export const CHAR_SCALE = 1;

export type CharDir = 'down' | 'left' | 'right' | 'up';
/**
 * 0 = 대기 · 1~4 = 걷기(접지 → 통과 → 접지 → 통과) · 5~8 = 달리기 · 9 = 앉기 ·
 * 10 = 대 들기 · 11 = 젖히기 · 12 = 던지기 · 13 · 14 = 감기(345차)
 */
export type CharFrame = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;
export const CHAR_DIRS: CharDir[] = ['down', 'left', 'right', 'up'];
export const CHAR_FRAMES: CharFrame[] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
/** 345차 — 달리기 네 프레임 */
export const CHAR_RUN_SEQ: CharFrame[] = [5, 6, 7, 8];
/** 345차 — 앉기 */
export const CHAR_SIT: CharFrame = 9;
/** 345차 — 낚시 동작 */
export const CHAR_FISH = { hold: 10, windup: 11, release: 12, reelA: 13, reelB: 14 } as const satisfies Record<string, CharFrame>;

export type CharSex = 'm' | 'f';

// ─────────────────────────────────────────────────────────────
// 색 · 램프
// ─────────────────────────────────────────────────────────────


type Rgb = number;
/** [하이라이트, 기본, 음영] */
type Ramp = readonly [Rgb, Rgb, Rgb];

function mix(a: Rgb, b: Rgb, t: number): Rgb {
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return (r << 16) | (g << 8) | bl;
}

/**
 * 기본색 하나에서 3톤 램프를 만든다 — 커스터마이징 색이 임의로 들어와도
 * 명암 규칙이 흔들리지 않게 하는 단일 소스.
 * 하이라이트는 노랑 쪽으로, 음영은 보라 쪽으로 살짝 틀어 픽셀아트 특유의 온도차를 준다.
 */
export function ramp(base: Rgb): Ramp {
  return [mix(base, 0xfff2c8, 0.30), base, mix(base, 0x3a2a4a, 0.34)] as const;
}

/** 커스터마이징 팔레트 — 생성 UI가 그대로 소비한다 */
export const SKIN_TONES: Rgb[] = [0xf6d3b0, 0xe8b489, 0xd19a6e, 0xac7550, 0x8a5a3c];
export const HAIR_COLORS: Rgb[] = [
  0x2e2833, 0x4a3426, 0x7a5232, 0xb98a4e, 0xe0c78a,
  0x9a4a3a, 0x8d8f9a, 0xe8e6e0, 0x4d6b8a, 0x7a5a8f,
];
export const EYE_COLORS: Rgb[] = [0x3a2a22, 0x5a3b26, 0x2f5a6e, 0x3f6b3a, 0x6a3f6e, 0x8a4a3a];
export const CLOTH_COLORS: Rgb[] = [
  0xe8e2d4, 0x3d5a80, 0xc4553f, 0x5b6637, 0x2f8377,
  0xd1a72f, 0x8a5a8f, 0x9a9ea6, 0x4a4550, 0xc47430,
];


/** 359 — 머리 모양 12(뒤 넷 = 낮게 묶음 · 트윈테일 · 똥머리 · 민머리 — 복셀 인형에서 새로 고른다) */
export const HAIR_STYLES = ['short', 'bob', 'pony', 'long', 'buzz', 'curly', 'braid', 'topknot', 'ponyLow', 'twin', 'bun', 'none'] as const;
export type HairStyle = (typeof HAIR_STYLES)[number];
/**
 * 359 — 옛 그림(345 코드 그림 · 절차 초상 · 그림 초상 층)에 없는 머리 모양은 가장 가까운 모양으로 그린다(사용자 결정 「가까운 층으로 대신」).
 * 복셀 인형은 열두 가지를 그대로 그린다.
 */
export function legacyHairStyle(st: HairStyle | string): 'short' | 'bob' | 'pony' | 'long' | 'buzz' | 'curly' | 'braid' | 'topknot' {
  switch (st) {
    case 'ponyLow': return 'pony';
    case 'twin': return 'braid';
    case 'bun': return 'topknot';
    case 'none': return 'buzz';
    case 'short': case 'bob': case 'pony': case 'long': case 'buzz': case 'curly': case 'braid': case 'topknot': return st;
    default: return 'short';
  }
}
export const MOUTH_STYLES = ['smile', 'neutral', 'small', 'open'] as const;
export type MouthStyle = (typeof MOUTH_STYLES)[number];

/**
 * 얼굴형 — 실질적으로 **턱선**에서 읽힌다(이마~정수리는 머리카락이 덮으므로).
 * oval(계란형) = 넓은 이마 + 좁은 턱 / round(둥근형) = 위아래 모두 둥글게 / square(사각형) = 138차 기본형.
 */
export const FACE_SHAPES = ['oval', 'round', 'square'] as const;
export type FaceShape = (typeof FACE_SHAPES)[number];

/**
 * 330차 — 눈동자 크기(정면 눈).
 * small(작게) = 검은자 한 열 — [흰 · 검은자 · 흰] / large(크게) = 검은자 열 + 코 쪽 한 열 — [흰 · 검은자 · 눈동자](귀 쪽 한 열만 흰자).
 * 옆모습 · 뒤는 크기와 상관없이 같다.
 */
export const PUPIL_SIZES = ['small', 'large'] as const;
export type PupilSize = (typeof PUPIL_SIZES)[number];

// ─────────────────────────────────────────────────────────────
// 외형 · 복장 계약
// ─────────────────────────────────────────────────────────────

export interface CharAppearance {
  sex: CharSex;
  /** SKIN_TONES 인덱스 */
  skin: number;
  /** HAIR_COLORS 인덱스 */
  hair: number;
  hairStyle: HairStyle;
  /** 얼굴형 (턱선) */
  faceShape: FaceShape;
  /** EYE_COLORS 인덱스 */
  eye: number;
  /** 330차 — 눈동자 크기. 없으면(옛 세이브 · 인물 · 옛 판의 다른 접속자) 작게 */
  pupil?: PupilSize;
  mouth: MouthStyle;
  /** 볼 홍조 */
  blush: boolean;
  /** 눈썹 굵기 0~1 */
  brow: number;
  /** 수염 (없으면 -1, 아니면 HAIR_COLORS 인덱스) */
  beard: number;
  /** 359 — 수염 모양(복셀 인형): full 덥수룩 · short 짧게 깎은. 없으면 full */
  beardStyle?: 'full' | 'short';
  /** 359 — 앞머리 길이(복셀 인형): low 눈 바로 위까지(기본 · 이야기 인물) · high 한 칸 올려 이마와 눈썹이 보인다(캐릭터 만들기에서 고른다) */
  fringe?: 'low' | 'high';
  /** 351 — 복셀 캐릭터 조절 막대 값 · 늘어뜨린 머리 끝 모양(없으면 기본값 — 옛 세이브 · 인물) */
  vox?: VoxShape;
}

/**
 * 351 — 복셀 캐릭터 조절 막대(캐릭터 만들기). [키, 이름, 최소, 최대, 간격, 기본]
 * 값의 뜻은 시안판(`tools/vox346` · 게임 `src/vox/model.mjs` `SD_DEFAULTS`)과 같다 — 머리 형태는 SD 초안 하나(사용자 확정).
 */
export const VOX_BARS = [
  ['headSize', '머리 크기', 0.85, 1.15, 0.05, 1],
  ['foreD', '얼굴 두께', 5.8, 9.0, 0.2, 7.2],
  ['backD', '뒤통수 두께', 6.6, 10.6, 0.2, 8.8],
  ['eyeZ', '눈 높이', -3.0, 0.4, 0.2, -1.3],
  ['eyeGap', '눈 간격', 2.75, 4.5, 0.25, 3.5],
  ['noseZ', '코 높이', -5.0, -2.4, 0.2, -3.6],
  ['mouthZ', '입 높이', -7.0, -4.2, 0.2, -5.4],
  ['mouthY', '입 부분 두께', -1.5, 1.5, 0.25, 0],
  ['chinLen', '턱 길이', 0, 1.5, 0.25, 0.5],
  ['neckLen', '목 길이', 0, 3, 0.5, 1],
  ['earY', '귀 앞뒤', -3.0, 0.6, 0.2, -1.4],
  ['earZ', '귀 높이', -4.0, -0.8, 0.2, -2.4],
  ['earS', '귀 크기', 0.7, 1.4, 0.05, 1],
  ['femBody', '체형', 0, 3, 0.25, 1],
] as const;
export type VoxBarKey = (typeof VOX_BARS)[number][0];
/** 늘어뜨린 머리 끝 모양 — 일자 · 아래로 좁아짐 · 아래로 살짝 퍼짐(긴 · 포니테일 · 트윈테일 공통 — 349 사용자 결정) */
export type VoxTail = 'straight' | 'v' | 'a';
export interface VoxShape { bars?: Partial<Record<VoxBarKey, number>>; tail?: VoxTail }

export type ShirtKind = 'none' | 'tee' | 'shirt' | 'hoodie' | 'knit';
export type PantsKind = 'none' | 'jeans' | 'shorts' | 'waders' | 'skirt';
export type ShoesKind = 'none' | 'sneakers' | 'boots' | 'rubber';
/** 359 headband — 이마에만 두르는 머리띠(정수리 머리가 보인다 · 바람) */
export type HatKind = 'none' | 'cap' | 'beanie' | 'sun' | 'bandana' | 'visor' | 'headband';
/** 359 padding 패딩 · raincoat 우비(날씨 차림) */
export type OuterKind = 'none' | 'vest' | 'apron' | 'jacket' | 'padding' | 'raincoat';
/** 359 umbrella 우산(덮개 색 = 배낭 자리 색 `packColor`) */
export type HeldKind = 'none' | 'rod' | 'net' | 'crate' | 'gaff' | 'can' | 'umbrella';
/** 361 세워 든 낚싯대의 릴 모양 — 스피닝 · 베이트 · 양축(돌돔 · 지깅 — 둥근 통) · 레버 드랙(큰 통) · 없음 */
export type ReelLook = 'spin' | 'bait' | 'drum' | 'drum_l' | 'none';

export interface CharOutfit {
  shirt: ShirtKind; shirtColor: Rgb;
  pants: PantsKind; pantsColor: Rgb;
  shoes: ShoesKind; shoesColor: Rgb;
  hat: HatKind; hatColor: Rgb;
  /** 359 — 모자 띠 무늬 색(두건의 가로 줄 — 정옥선). 없으면 무늬 없음 */
  hatStripe?: Rgb;
  /** 359(2) 겉옷 어깨 배색(브랜드 옷 — 없으면 한 색) */
  outerTrim?: Rgb;
  /** 359(2) 겉옷 가슴 반사띠 */
  outerReflect?: boolean;
  /** 359(2) 주인공 우산 갓 색(배낭 색과 따로 — 없으면 배낭 자리 색) */
  umbColor?: Rgb;
  /** 359(5) 우산을 쥔 손(없으면 오른손) */
  umbHand?: 'L' | 'R';
  /** 371(2) 손 도구(낚싯대 · 뜰채 · 물뿌리개)를 쥔 손 — 장비창 손 칸(없으면 오른손). 왼손이면 자세가 거울이고 릴 핸들은 반대 손 */
  heldHand?: 'L' | 'R';
  /** 361 세워 든 낚싯대의 릴 모양(주인공 = 장착한 릴 종류 · 없으면 스피닝) */
  reelLook?: ReelLook;
  outer: OuterKind; outerColor: Rgb;
  gloves: boolean; glovesColor: Rgb;
  pack: boolean; packColor: Rgb;
  held: HeldKind;
  /** 373 C(2) 허리에 찬 뜰채 · 갸프(그 사람의 왼쪽 · 오른쪽 허리 — 장비창 허리 칸). 없으면 빈 허리 */
  waistL?: 'net' | 'gaff';
  waistR?: 'net' | 'gaff';
}

export interface CharConfig {
  look: CharAppearance;
  outfit: CharOutfit;
  /**
   * 288차 — 주인공 나이(만 나이 · 살). 정본 = 22세(`PLAYER_CANON_AGE` — `.agents/PLAYER_SCENARIO.md` §0 「한여름(22)」 ·
   * 이야기 본문 「내가 스물둘이라는 게」). 사용자 지시 「캐릭터 나이를 구체적으로 추가 지정하자 … 그 이후 생성 시 나이 커스터마이징」 —
   * 지금은 캐릭터 만들기에서 정하지 않고 정본 값으로 둔다. 없으면(구세이브 · 인물 그림) `playerAgeOf`가 정본 값을 돌려준다.
   * 나이에 따른 얼굴(흰머리 · 수염 · 주름) · 호칭은 이 값을 읽는다(다음 차수).
   */
  age?: number;
}

/** 288차 — 주인공 정본 나이(살) */
export const PLAYER_CANON_AGE = 22;

/** 288차 — 주인공 나이(없으면 정본 22세) */
export function playerAgeOf(cfg: Pick<CharConfig, 'age'> | undefined | null): number {
  const a = cfg?.age;
  return typeof a === 'number' && Number.isFinite(a) && a > 0 ? Math.round(a) : PLAYER_CANON_AGE;
}

export function defaultAppearance(sex: CharSex = 'm'): CharAppearance {
  return {
    sex, skin: 1, hair: 0, hairStyle: sex === 'f' ? 'bob' : 'short',
    faceShape: 'oval',
    eye: 0, pupil: 'small', mouth: 'smile', blush: true, brow: 0.5, beard: -1,
  };
}

/** 나체 + 언더웨어 (바닐라) */
export function bareOutfit(): CharOutfit {
  return {
    shirt: 'none', shirtColor: CLOTH_COLORS[0],
    pants: 'none', pantsColor: CLOTH_COLORS[1],
    shoes: 'none', shoesColor: 0x4a4550,
    hat: 'none', hatColor: CLOTH_COLORS[1],
    outer: 'none', outerColor: CLOTH_COLORS[9],
    gloves: false, glovesColor: 0x9a9ea6,
    pack: false, packColor: 0x5e4228,
    held: 'none',
  };
}

/** 캐릭터 생성 직후 입고 있는 기본 한 벌 — 상의·하의만 (188차 사용자 결정: 그 외 지급품 없음) */
export function starterOutfit(sex: CharSex = 'm'): CharOutfit {
  return {
    ...bareOutfit(),
    shirt: 'tee', shirtColor: sex === 'f' ? 0xd1a72f : 0xe8e2d4,
    pants: 'jeans', pantsColor: 0x3d5a80,
  };
}


// ─────────────────────────────────────────────────────────────
// 345차 — 판 · 무리 · 팔레트
// ─────────────────────────────────────────────────────────────

const N = CHAR_CELL;
const CX = 32;
const INK = 0x160f1c;

type View = 'front' | 'side' | 'back';

/** 재질 — 테두리 색을 정한다 */
const M_SKIN = 1;
const M_HAIR = 2;
const M_CLOTH = 3;
const M_HELD = 4;

/** 무리 번호(그리는 차례 · 큰 수가 위) — 위 무리가 아래 무리와 맞닿은 가장자리에 안쪽 선이 선다 */
const P_HAIR_BACK = 1;
const P_FAR_LEG = 2;
const P_FAR_ARM = 3;
const P_LEG_A = 4;
const P_LEG_B = 5;
const P_TORSO = 6;
const P_PACK = 7;
const P_NECK = 8;
const P_ARM_A = 9;
const P_ARM_B = 10;
const P_HEAD = 11;
const P_HAIR = 12;
const P_HAT = 13;
const P_HELD = 14;

class Canvas {
  readonly c = new Int32Array(N * N).fill(-1);
  readonly p = new Uint8Array(N * N);
  readonly m = new Uint8Array(N * N);
  set(x: number, y: number, col: Rgb, pid: number, mat: number): void {
    x = Math.floor(x); y = Math.floor(y);
    if (x < 0 || y < 0 || x >= N || y >= N) return;
    const i = y * N + x;
    this.c[i] = col; this.p[i] = pid; this.m[i] = mat;
  }
  get(x: number, y: number): number {
    if (x < 0 || y < 0 || x >= N || y >= N) return -1;
    return this.c[y * N + x];
  }
  pid(x: number, y: number): number {
    if (x < 0 || y < 0 || x >= N || y >= N) return 0;
    return this.p[y * N + x];
  }
  clear(x: number, y: number): void {
    if (x < 0 || y < 0 || x >= N || y >= N) return;
    const i = y * N + x;
    this.c[i] = -1; this.p[i] = 0; this.m[i] = 0;
  }
}

function luma(c: Rgb): number {
  return (((c >> 16) & 255) * 299 + ((c >> 8) & 255) * 587 + (c & 255) * 114) / 1000;
}
function scaleRgb(c: Rgb, kr: number, kg: number, kb: number): Rgb {
  return (Math.min(255, Math.round(((c >> 16) & 255) * kr)) << 16) | (Math.min(255, Math.round(((c >> 8) & 255) * kg)) << 8) | Math.min(255, Math.round((c & 255) * kb));
}
function brighten(c: Rgb, k: number): Rgb {
  return scaleRgb(c, k, k, k);
}
function pickOf<T>(arr: readonly T[], i: number): T {
  return arr[Math.max(0, Math.min(arr.length - 1, i | 0))];
}

/** 살 5단 + 볼 · 입 · 테두리 — 그늘은 붉은 쪽으로 물든다 */
interface SkinPal { a: Rgb; b: Rgb; c: Rgb; d: Rgb; e: Rgb; hi: Rgb; blush: Rgb; lip: Rgb; lipS: Rgb; ink: Rgb; inkIn: Rgb }
function skinPal(look: CharAppearance): SkinPal {
  const t = pickOf(SKIN_TONES, look.skin);
  const deep = scaleRgb(t, 0.78, 0.55, 0.52);
  const ink = scaleRgb(t, 0.52, 0.34, 0.36);
  return {
    hi: mix(t, 0xfff6e6, 0.35),
    a: t, b: mix(t, deep, 0.22), c: mix(t, deep, 0.45), d: mix(t, deep, 0.68), e: mix(t, deep, 0.92),
    blush: mix(t, 0xe4708a, 0.38), lip: mix(t, 0xd2485a, 0.5), lipS: mix(t, 0xa8404a, 0.55),
    ink, inkIn: mix(ink, t, 0.3),
  };
}

/** 머리카락 5단 — 짙은 머리는 윤기를 푸른 쪽으로, 밝은 머리는 노란 쪽으로 */
interface HairPal { K: Rgb; k: Rgb; h: Rgb; j: Rgb; J: Rgb }
function hairPal(idx: number): HairPal {
  const base0 = pickOf(HAIR_COLORS, idx);
  const dark = luma(base0) < 70;
  const base = dark ? mix(base0, 0x07070c, 0.45) : base0;
  return {
    K: base,
    k: mix(base, dark ? 0x9aa0c8 : 0xfff4dc, dark ? 0.22 : 0.22),
    h: mix(base, dark ? 0xc0c8f0 : 0xfffbe8, dark ? 0.48 : 0.46),
    j: mix(base, dark ? 0x020204 : 0x3a2440, dark ? 0.45 : 0.32),
    J: mix(base, 0x0a0610, dark ? 0.7 : 0.55),
  };
}

/** 옷 4단 */
interface ClothPal { H: Rgb; L: Rgb; N: Rgb; D: Rgb; X: Rgb }
function clothPal(c: Rgb): ClothPal {
  return { H: mix(c, 0xfff8ea, 0.34), L: mix(c, 0xfff4e0, 0.16), N: c, D: mix(c, 0x1a1530, 0.3), X: mix(c, 0x120e22, 0.52) };
}
/** 빛 값(−1 ~ 1) → 옷 단 */
function clothTone(p: ClothPal, lv: number): Rgb {
  return lv > 0.62 ? p.H : lv > 0.22 ? p.L : lv > -0.38 ? p.N : lv > -0.78 ? p.D : p.X;
}
function skinTone(s: SkinPal, lv: number): Rgb {
  return lv > 0.62 ? s.hi : lv > 0.1 ? s.a : lv > -0.45 ? s.b : lv > -0.8 ? s.c : s.d;
}

const LX = -0.78, LY = -0.62;

// ─────────────────────────────────────────────────────────────
// 자세 — 관절 좌표(정면 기준 A = 보는 쪽에서 왼쪽 · 옆모습 A = 가까운 쪽)
// ─────────────────────────────────────────────────────────────

type Pt = readonly [number, number];
interface Limb { a: Pt; b: Pt; c: Pt }
interface Pose {
  /** 윗몸(몸통 · 머리 · 어깨) 세로 밀기 — + = 아래 */
  bob: number;
  /** 옆모습 앞으로 숙임(어깨가 앞으로 가는 px — 음수 = 앞) */
  lean: number;
  armA: Limb; armB: Limb;
  legA: Limb; legB: Limb;
  /** 낚싯대 — 손잡이 끝 · 끝(초릿대) · 휨(+ = 아래로) */
  rod?: { butt: Pt; tip: Pt; bend: number };
  /** 얼굴을 한 칸 돌린다(아래로 걸을 때 디딤 — 329(2)의 15도 고개) */
  faceDx?: number;
  sit?: boolean;
}

const mirrorPt = (p: Pt): Pt => [64 - p[0], p[1]];
const mirrorLimb = (l: Limb): Limb => ({ a: mirrorPt(l.a), b: mirrorPt(l.b), c: mirrorPt(l.c) });
const L = (a: Pt, b: Pt, c: Pt): Limb => ({ a, b, c });

/** 정면 · 뒤 — 어깨 · 엉덩이 자리 */
function frontJoints(sex: CharSex): { sh: Pt; hip: Pt } {
  return { sh: [sex === 'f' ? 25.6 : 24.8, 28.2], hip: [29.2, 41.5] };
}

function frontPose(frame: CharFrame, sex: CharSex, held: HeldKind): Pose {
  const { sh, hip } = frontJoints(sex);
  const shB = mirrorPt(sh), hipB = mirrorPt(hip);
  const armDown = (s: Pt, dx = 0, dy = 0): Limb => L(s, [s[0] - 1.0 + dx * 0.4, 35.6 + dy * 0.5], [s[0] - 0.8 + dx, 42.6 + dy]);
  const leg = (h: Pt, kdy = 0, fdy = 0, fdx = 0): Limb => L(h, [h[0] + fdx * 0.4, 50.6 + kdy], [h[0] + fdx, 58.6 + fdy]);
  const mB = (l: Limb): Limb => mirrorLimb(l);
  let p: Pose;
  switch (frame) {
    case 1: p = { bob: 0, lean: 0, armA: armDown(sh, 1.2, -1.2), armB: mB(armDown(sh, -0.6, 0.4)), legA: leg(hip, 0.6, 0.8), legB: leg(hipB, -1.4, -2.2), faceDx: -1 }; break;
    case 2: p = { bob: -1, lean: 0, armA: armDown(sh), armB: mB(armDown(sh)), legA: leg(hip), legB: leg(hipB, -1, -1.6) }; break;
    case 3: p = { bob: 0, lean: 0, armA: armDown(sh, -0.6, 0.4), armB: mB(armDown(sh, 1.2, -1.2)), legA: leg(hip, -1.4, -2.2), legB: leg(hipB, 0.6, 0.8), faceDx: 1 }; break;
    case 4: p = { bob: -1, lean: 0, armA: armDown(sh), armB: mB(armDown(sh)), legA: leg(hip, -1, -1.6), legB: leg(hipB) }; break;
    case 5: case 7: {
      const fwdA = frame === 5;
      const runArm = (s: Pt, fwd: boolean): Limb => fwd ? L(s, [s[0] - 0.6, 34.2], [s[0] + 2.6, 37.2]) : L(s, [s[0] - 1.8, 34.6], [s[0] - 1.2, 39.6]);
      const a = runArm(sh, !fwdA), b = mB(runArm(sh, fwdA));
      const fwdLeg = (h: Pt): Limb => leg(h, 0.4, 1.0);
      const backLeg = (h: Pt): Limb => L(h, [h[0] + (h[0] < 32 ? -0.4 : 0.4), 48.4], [h[0], 52.6]);
      p = { bob: 1, lean: 0, armA: a, armB: b, legA: fwdA ? fwdLeg(hip) : backLeg(hip), legB: fwdA ? backLeg(hipB) : fwdLeg(hipB) };
      break;
    }
    case 6: case 8: {
      const upA = frame === 8;
      const bent = (s: Pt): Limb => L(s, [s[0] - 1.2, 34.4], [s[0] + 0.8, 38.4]);
      p = { bob: -1, lean: 0, armA: bent(sh), armB: mB(bent(sh)), legA: upA ? L(hip, [hip[0], 47.6], [hip[0], 54.6]) : leg(hip, 0, -0.6), legB: upA ? leg(hipB, 0, -0.6) : L(hipB, [hipB[0], 47.6], [hipB[0], 54.6]) };
      break;
    }
    case 9: {
      // 앉기 — 허벅지가 보는 쪽으로 나와 짧아 보이고 무릎이 내려온다 · 손은 무릎 위
      const lap = (s: Pt, h: Pt): Limb => L(s, [s[0] - 0.4, 35.4], [h[0] + 0.6, 42.4]);
      p = { bob: 0, lean: 0, armA: lap(sh, hip), armB: mB(lap(sh, hip)), legA: L(hip, [hip[0] - 0.4, 46.4], [hip[0] - 0.6, 54.6]), legB: mB(L(hip, [hip[0] - 0.4, 46.4], [hip[0] - 0.6, 54.6])), sit: true };
      break;
    }
    case 10: case 13: case 14: {
      // 대 들기 · 감기 — 두 손이 배 앞에서 대를 잡는다 · 대는 보는 쪽(아래) 오른쪽으로 뻗는다
      const r = frame === 14 ? 1 : 0;
      p = {
        bob: 0, lean: 0,
        armA: L(sh, [sh[0] + 0.2, 35.2], [30.2 + r * 0.6, 38.6 + r]),
        armB: L(shB, [shB[0] + 0.4, 35.4], [35.2, 37.4]),
        legA: leg(hip, 0, 0, -0.8), legB: leg(hipB, 0, 0, 0.8),
        rod: { butt: [30.6, 41.6], tip: [53.5, 61.0], bend: frame === 10 ? 1.0 : 2.4 },
      };
      break;
    }
    case 11:
      // 젖히기 — 두 손이 오른 어깨 위 · 대는 등 뒤로 넘어가 위로 선다
      p = {
        bob: 0, lean: 0,
        armA: L(sh, [sh[0] + 4.0, 31.6], [39.6, 25.4]),
        armB: L(shB, [shB[0] + 1.6, 28.4], [42.4, 23.0]),
        legA: leg(hip, 0, 0.4, -1.2), legB: leg(hipB, 0, -0.4, 1.2),
        rod: { butt: [38.0, 28.6], tip: [55.0, 1.6], bend: -1.0 },
      };
      break;
    case 12:
      // 던지기 — 팔을 앞(아래)으로 뻗고 대가 보는 쪽으로 쏟아진다
      p = {
        bob: 1, lean: 0,
        armA: L(sh, [sh[0] + 1.6, 34.8], [30.6, 39.8]),
        armB: L(shB, [shB[0] - 1.2, 34.6], [34.4, 40.6]),
        legA: leg(hip, 0.6, 1.0, -1.2), legB: leg(hipB, -0.8, -1.2, 1.2),
        rod: { butt: [31.4, 37.0], tip: [44.0, 63.0], bend: 0.6 },
      };
      break;
    default:
      p = { bob: 0, lean: 0, armA: armDown(sh), armB: mB(armDown(sh)), legA: leg(hip), legB: leg(hipB) };
  }
  // 든 것이 있으면(낚시 · 앉기 · 달리기 밖) 오른손(보는 쪽 왼쪽 A)은 앞으로 내밀어 든다
  if (held !== 'none' && frame <= 4) {
    if (held === 'crate') { p.armA = L(sh, [sh[0] + 0.6, 34.6], [27.6, 38.2]); p.armB = mirrorLimb(p.armA); }
    else p.armA = L(sh, [sh[0] - 0.4, 35.0], [sh[0] + 0.4, 40.6]);
  }
  return p;
}

/** 옆모습(왼쪽을 본다 — 앞 = −x). A = 가까운 쪽 · B = 먼 쪽 */
function sidePose(frame: CharFrame, held: HeldKind): Pose {
  const sh: Pt = [32.6, 28.4], hip: Pt = [32.4, 41.6];
  const arm = (e: Pt, h: Pt, s: Pt = sh): Limb => L(s, e, h);
  const leg = (k: Pt, f: Pt, h: Pt = hip): Limb => L(h, k, f);
  const stand = { arm: arm([32.4, 35.6], [31.8, 42.6]), leg: leg([32.2, 50.6], [32.2, 58.6]) };
  let p: Pose;
  switch (frame) {
    case 1: case 3: {
      const fwd = leg([29.6, 50.2], [27.2, 58.6]), back = leg([34.4, 50.4], [37.2, 58.0]);
      const aF = arm([30.8, 35.2], [28.4, 41.2]), aB = arm([34.0, 35.2], [36.4, 41.4]);
      p = frame === 1
        ? { bob: 0, lean: 0, armA: aB, armB: aF, legA: fwd, legB: back }
        : { bob: 0, lean: 0, armA: aF, armB: aB, legA: back, legB: fwd };
      break;
    }
    case 2: case 4: {
      const pass = leg([30.8, 49.2], [33.4, 56.4]);
      p = frame === 2
        ? { bob: -1, lean: 0, armA: stand.arm, armB: stand.arm, legA: stand.leg, legB: pass }
        : { bob: -1, lean: 0, armA: stand.arm, armB: stand.arm, legA: pass, legB: stand.leg };
      break;
    }
    case 5: case 7: {
      const fwd = leg([27.6, 48.6], [24.4, 56.8]), back = leg([35.8, 50.2], [40.6, 53.4]);
      const aF = arm([29.6, 34.2], [26.2, 31.6]), aB = arm([35.6, 33.6], [38.0, 37.6]);
      p = frame === 5
        ? { bob: 1, lean: -2, armA: aB, armB: aF, legA: fwd, legB: back }
        : { bob: 1, lean: -2, armA: aF, armB: aB, legA: back, legB: fwd };
      break;
    }
    case 6: case 8: {
      const plant = leg([31.6, 50.2], [32.0, 58.6]), knee = leg([28.6, 46.4], [31.4, 52.8]);
      const aF = arm([30.6, 34.4], [27.6, 33.0]), aB = arm([34.6, 34.2], [36.4, 38.2]);
      p = frame === 6
        ? { bob: -1, lean: -2, armA: aF, armB: aB, legA: plant, legB: knee }
        : { bob: -1, lean: -2, armA: aB, armB: aF, legA: knee, legB: plant };
      break;
    }
    case 9: {
      // 앉기 — 허벅지가 앞으로 눕고 정강이가 내려온다 · 손은 무릎 위
      const thigh = (dx: number): Limb => leg([25.4 + dx, 43.0], [25.0 + dx, 53.6], [33.2, 42.8]);
      p = { bob: 0, lean: 0, armA: arm([31.6, 35.4], [27.0, 41.0]), armB: arm([32.8, 35.6], [28.4, 41.6]), legA: thigh(0), legB: thigh(1.6), sit: true };
      break;
    }
    case 10: case 13: case 14: {
      const r = frame === 13 ? 0 : frame === 14 ? 1 : 0;
      p = {
        bob: 0, lean: -1,
        armA: arm([31.2, 34.6], [27.4 + r * 0.6, 37.6 + r * 1.2]),
        armB: arm([33.4, 35.4], [30.4, 39.6]),
        legA: leg([30.4, 50.4], [29.2, 58.6]), legB: leg([34.0, 50.4], [35.4, 58.6]),
        rod: { butt: [32.6, 41.4], tip: [6.0, frame === 10 ? 14.0 : 18.0], bend: frame === 10 ? 1.2 : 3.2 },
      };
      break;
    }
    case 11:
      p = {
        bob: 0, lean: 1,
        armA: arm([35.8, 25.4], [36.6, 20.4]),
        armB: arm([36.6, 26.8], [38.0, 21.8]),
        legA: leg([29.6, 50.4], [28.4, 58.6]), legB: leg([35.2, 50.6], [37.6, 58.6]),
        rod: { butt: [35.0, 25.0], tip: [61.0, 3.0], bend: -1.2 },
      };
      break;
    case 12:
      p = {
        bob: 1, lean: -3,
        armA: arm([28.4, 30.6], [24.4, 30.8]),
        armB: arm([29.8, 31.4], [25.8, 32.6]),
        legA: leg([28.6, 50.0], [26.2, 58.6]), legB: leg([35.6, 50.2], [38.6, 58.4]),
        rod: { butt: [28.2, 34.0], tip: [2.0, 21.0], bend: 0.8 },
      };
      break;
    default:
      p = { bob: 0, lean: 0, armA: stand.arm, armB: arm([32.8, 35.6], [32.4, 42.4]), legA: stand.leg, legB: leg([32.8, 50.6], [33.0, 58.6]) };
  }
  if (held !== 'none' && frame <= 8) p.armA = held === 'crate' ? arm([30.0, 34.2], [26.4, 37.4]) : arm([31.0, 35.0], [28.4, 39.6]);
  if (held === 'crate' && frame <= 8) p.armB = arm([31.0, 34.6], [27.4, 38.0]);
  return p;
}

/** 뒤 — 정면 자세의 좌우를 바꾼다(보는 쪽 왼쪽 = 인물의 왼팔). 낚싯대는 위로 선다 */
function backPose(frame: CharFrame, sex: CharSex, held: HeldKind): Pose {
  const f = frontPose(frame <= 9 ? frame : 0, sex, held);
  const p: Pose = { ...f, armA: mirrorLimb(f.armB), armB: mirrorLimb(f.armA), legA: mirrorLimb(f.legB), legB: mirrorLimb(f.legA), faceDx: 0 };
  const { sh, hip } = frontJoints(sex);
  const shB = mirrorPt(sh);
  if (frame === 10 || frame === 13 || frame === 14) {
    const r = frame === 14 ? 1 : 0;
    p.armA = L(sh, [sh[0] + 1.2, 35.0], [29.8, 38.0 + r]); p.armB = L(shB, [shB[0] - 0.6, 35.2], [34.6, 37.2]);
    p.rod = { butt: [33.0, 41.0], tip: [40.0, 1.0], bend: frame === 10 ? 0.6 : 1.6 };
  } else if (frame === 11) {
    p.armA = L(sh, [sh[0] + 1.6, 31.0], [29.2, 26.4]); p.armB = L(shB, [shB[0] + 0.2, 31.4], [33.4, 25.6]);
    p.rod = { butt: [31.0, 27.4], tip: [56.0, 52.0], bend: -0.8 };
  } else if (frame === 12) {
    p.armA = L(sh, [sh[0] + 1.6, 30.0], [30.4, 24.4]); p.armB = L(shB, [shB[0] - 1.0, 30.0], [34.0, 24.0]);
    p.rod = { butt: [32.0, 29.0], tip: [36.0, 0.5], bend: 0.4 };
  }
  if (frame >= 10) { p.legA = L(hip, [hip[0] - 0.4, 50.6], [hip[0] - 0.8, 58.6]); p.legB = mirrorLimb(p.legA); }
  return p;
}

function poseOf(view: View, frame: CharFrame, cfg: CharConfig): Pose {
  const held = cfg.outfit.held;
  return view === 'side' ? sidePose(frame, held) : view === 'back' ? backPose(frame, cfg.look.sex, held) : frontPose(frame, cfg.look.sex, held);
}

// ─────────────────────────────────────────────────────────────
// 관(팔 · 다리) · 몸통
// ─────────────────────────────────────────────────────────────

/** 관 한 마디 — 둥근 끝 원기둥. `paint(t, lv)` = 길이 비율 t(0~1) · 빛 값 lv(−1 ~ 1, + = 밝음) → 색(null = 비움) */
function tube(cv: Canvas, a: Pt, b: Pt, r0: number, r1: number, paint: (t: number, lv: number) => Rgb | null, pid: number, mat: number | ((t: number) => number)): void {
  const [ax, ay] = a, [bx, by] = b;
  const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy || 1e-6;
  const R = Math.max(r0, r1) + 1;
  const x0 = Math.floor(Math.min(ax, bx) - R), x1 = Math.ceil(Math.max(ax, bx) + R);
  const y0 = Math.floor(Math.min(ay, by) - R), y1 = Math.ceil(Math.max(ay, by) + R);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const px = x + 0.5, py = y + 0.5;
    let t = ((px - ax) * dx + (py - ay) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    const cx = ax + dx * t, cy = ay + dy * t;
    const ox = px - cx, oy = py - cy;
    const d = Math.hypot(ox, oy);
    const r = r0 + (r1 - r0) * t;
    if (d > r) continue;
    const lv = d < 0.01 ? 0.2 : ((ox / r) * LX + (oy / r) * LY) * Math.min(1, d / r + 0.25);
    const col = paint(t, lv);
    if (col === null) continue;
    cv.set(x, y, col, pid, typeof mat === 'number' ? mat : mat(t));
  }
}

/** 원(손 · 발 끝 · 묶은 머리) */
function disc(cv: Canvas, cx: number, cy: number, rx: number, ry: number, paint: (lv: number, ux: number, uy: number) => Rgb | null, pid: number, mat: number): void {
  for (let y = Math.floor(cy - ry - 1); y <= Math.ceil(cy + ry + 1); y++) for (let x = Math.floor(cx - rx - 1); x <= Math.ceil(cx + rx + 1); x++) {
    const ux = (x + 0.5 - cx) / rx, uy = (y + 0.5 - cy) / ry;
    const d = ux * ux + uy * uy;
    if (d > 1) continue;
    const col = paint((ux * LX + uy * LY) * Math.min(1, Math.sqrt(d) + 0.3), ux, uy);
    if (col !== null) cv.set(x, y, col, pid, mat);
  }
}

interface Ctx { cv: Canvas; view: View; cfg: CharConfig; s: SkinPal; pose: Pose; frame: CharFrame }

/** 몸통 줄마다 반폭(정면 · 뒤) — y = 몸통 위에서부터 */
function torsoHalfFront(row: number, sex: CharSex): number {
  const m = [5.6, 7.2, 7.8, 7.8, 7.6, 7.4, 7.2, 7.0, 6.8, 6.6, 6.4, 6.4, 6.4, 6.6, 6.8, 6.8];
  const f = [5.2, 6.4, 6.8, 6.8, 6.6, 6.4, 6.0, 5.6, 5.4, 5.4, 5.6, 6.0, 6.4, 6.8, 7.0, 7.0];
  const arr = sex === 'f' ? f : m;
  return arr[Math.max(0, Math.min(arr.length - 1, row))];
}
/** 옆모습 몸통 줄마다 [앞, 뒤] 반폭(가운데 기준) */
function torsoSpanSide(row: number, sex: CharSex): [number, number] {
  const front = sex === 'f'
    ? [3.0, 4.0, 4.6, 5.2, 5.4, 5.0, 4.2, 3.6, 3.4, 3.4, 3.6, 3.8, 4.0, 4.2, 4.2, 4.2]
    : [3.0, 4.2, 4.6, 4.8, 4.8, 4.6, 4.4, 4.2, 4.0, 3.8, 3.8, 3.8, 4.0, 4.2, 4.2, 4.2];
  const back = [3.4, 4.4, 4.8, 4.8, 4.6, 4.2, 3.8, 3.6, 3.6, 3.8, 4.0, 4.4, 4.6, 4.8, 4.8, 4.6];
  const i = Math.max(0, Math.min(15, row));
  return [front[i], back[i]];
}

const TORSO_TOP = 26;
const HEM_Y = 39;      // 상의 단(이 행까지)
const WAIST_Y = 38;    // 허리띠
const PELVIS_BOT = 43; // 골반 끝

/** 상의가 몸통을 덮는가 · 소매 끝(관 길이 비율 — 위팔 0~1, 아래팔 1~2) */
function sleeveEnd(o: CharOutfit): number {
  if (o.outer === 'jacket') return 1.9;
  if (o.shirt === 'none') return 0;
  if (o.shirt === 'tee') return 0.55;
  if (o.shirt === 'shirt') return 1.55;   // 걷어 올린 소매
  return 1.9;
}
/** 바지 끝(다리 관 길이 비율 — 허벅지 0~1, 정강이 1~2) · 신발 위끝 */
function pantsEnd(o: CharOutfit): number {
  if (o.pants === 'jeans' || o.pants === 'waders') return 2.0;
  if (o.pants === 'shorts') return 0.62;
  return 0;
}
function shoeTop(o: CharOutfit): number {
  if (o.pants === 'waders') return 1.45;
  if (o.shoes === 'rubber') return 1.25;
  if (o.shoes === 'boots') return 1.62;
  return 2.0;
}

const BRIEF_M = 0x5a6b8a, BRIEF_F = 0xd88aa0;

/** 다리 한 짝 — 허벅지 · 정강이 · 발 */
function drawLeg(c: Ctx, lg: Limb, pid: number, far: boolean): void {
  const { cv, cfg, s, view } = c;
  const o = cfg.outfit;
  const pe = pantsEnd(o), st = shoeTop(o);
  const pants = clothPal(o.pantsColor), shoe = clothPal(o.pants === 'waders' ? mix(o.pantsColor, 0x101018, 0.35) : o.shoesColor);
  const brief = clothPal(cfg.look.sex === 'f' ? BRIEF_F : BRIEF_M);
  const shod = o.pants === 'waders' || o.shoes !== 'none';
  const dimC = (col: Rgb): Rgb => (far ? mix(col, INK, 0.22) : col);
  const paintAt = (T: number, lv: number): Rgb => {
    if (shod && T >= st) return dimC(clothTone(shoe, lv));
    if (T < pe) return dimC(clothTone(pants, lv + (T > 1.85 ? -0.4 : 0)));
    if (T < 0.16 && o.pants !== 'skirt') return dimC(clothTone(brief, lv));
    return dimC(skinTone(s, lv));
  };
  const matAt = (T: number): number => ((shod && T >= st) || T < pe || T < 0.16 ? M_CLOTH : M_SKIN);
  const ankle: Pt = [lg.c[0], lg.c[1] - 1.4];
  tube(cv, lg.a, lg.b, 3.2, 2.7, (t, lv) => paintAt(t, lv), pid, (t) => matAt(t));
  tube(cv, lg.b, ankle, 2.6, 2.0, (t, lv) => paintAt(1 + t, lv), pid, (t) => matAt(1 + t));
  // 무릎 주름(긴 바지) — 무릎 자리 한 칸 그늘
  if (pe >= 2 && !far) cv.set(lg.b[0] + (view === 'side' ? -1 : 0.6), lg.b[1], dimC(pants.D), pid, M_CLOTH);
  // 발
  const fx = lg.c[0], fy = lg.c[1];
  const footCol = (lv: number, ux: number, uy: number): Rgb => {
    if (!shod) return dimC(skinTone(s, lv - 0.1));
    if (o.shoes === 'sneakers' && o.pants !== 'waders' && uy > 0.45) return dimC(0xe8e6e0);   // 흰 밑창
    return dimC(clothTone(shoe, lv + (ux < -0.3 && view === 'side' ? 0.3 : 0)));
  };
  if (view === 'side') disc(cv, fx - 1.6, fy + 0.2, 3.6, 1.9, footCol, pid, shod ? M_CLOTH : M_SKIN);
  else if (view === 'back') disc(cv, fx, fy + 0.2, 2.6, 1.9, footCol, pid, shod ? M_CLOTH : M_SKIN);
  else disc(cv, fx, fy + 0.2, 2.8, 1.9, footCol, pid, shod ? M_CLOTH : M_SKIN);
}

/** 팔 한 짝 — 위팔 · 아래팔 · 손 */
function drawArm(c: Ctx, am: Limb, pid: number, far: boolean): void {
  const { cv, cfg, s } = c;
  const o = cfg.outfit;
  const se = sleeveEnd(o);
  const sleeve = clothPal(o.outer === 'jacket' ? o.outerColor : o.shirtColor);
  const dimC = (col: Rgb): Rgb => (far ? mix(col, INK, 0.24) : col);
  const paintAt = (T: number, lv: number): Rgb => {
    if (T < se) {
      // 소매 끝 한 줄은 접단(한 단 짙게) · 니트는 골지
      const cuff = se - T < 0.14 && se < 1.95;
      return dimC(clothTone(sleeve, lv - (cuff ? 0.45 : 0)));
    }
    return dimC(skinTone(s, lv));
  };
  const matAt = (T: number): number => (T < se ? M_CLOTH : M_SKIN);
  const wrist: Pt = [am.c[0] + (am.b[0] - am.c[0]) * 0.18, am.c[1] + (am.b[1] - am.c[1]) * 0.18];
  tube(cv, am.a, am.b, 2.5, 2.1, (t, lv) => paintAt(t, lv), pid, (t) => matAt(t));
  tube(cv, am.b, wrist, 2.0, 1.7, (t, lv) => paintAt(1 + t, lv), pid, (t) => matAt(1 + t));
  const glove = clothPal(o.glovesColor);
  disc(cv, am.c[0], am.c[1], 1.9, 2.0, (lv) => dimC(o.gloves ? clothTone(glove, lv) : skinTone(s, lv + 0.1)), pid, o.gloves ? M_CLOTH : M_SKIN);
}

/** 몸통 — 맨몸 · 속옷 · 상의 · 하의 윗부분 · 겉옷 · 가방 끈 */
function drawTorso(c: Ctx): void {
  const { cv, cfg, s, view, pose } = c;
  const o = cfg.outfit, sex = cfg.look.sex;
  const shirt = clothPal(o.shirtColor), pants = clothPal(o.pantsColor), outer = clothPal(o.outerColor);
  const brief = clothPal(sex === 'f' ? BRIEF_F : BRIEF_M);
  const top = TORSO_TOP + pose.bob;
  for (let y = top; y <= PELVIS_BOT; y++) {
    const row = y - top;
    const lean = view === 'side' ? pose.lean * Math.max(0, (WAIST_Y - y) / (WAIST_Y - top)) : 0;
    let xl: number, xr: number, cx: number;
    if (view === 'side') {
      const [f, b] = torsoSpanSide(Math.min(15, row), sex);
      cx = 32.6 + lean;
      xl = cx - f; xr = cx + b;
    } else {
      const hw = y >= WAIST_Y ? torsoHalfFront(Math.max(row, 13), sex) : torsoHalfFront(row, sex);
      cx = CX; xl = cx - hw; xr = cx + hw;
    }
    for (let x = Math.round(xl); x < Math.round(xr); x++) {
      const u = (x + 0.5 - (xl + xr) / 2) / ((xr - xl) / 2);
      // 빛 — 왼쪽이 밝고 오른쪽이 그늘(원기둥) · 어깨 첫 줄은 위에서 빛을 받는다
      let lv = -u * 0.9 + (row <= 1 ? 0.45 : 0) - (y >= HEM_Y - 1 && y <= HEM_Y ? 0.25 : 0);
      if (view === 'back') lv -= 0.05;
      let col: Rgb, mat = M_CLOTH;
      const lower = y > HEM_Y || (o.shirt === 'none' && o.outer !== 'jacket' && y >= WAIST_Y);
      if (!lower) {
        if (o.shirt !== 'none' || o.outer === 'jacket') col = clothTone(o.shirt !== 'none' ? shirt : outer, lv);
        else if (sex === 'f' && row >= 4 && row <= 7) col = clothTone(brief, lv);
        else { col = skinTone(s, lv); mat = M_SKIN; }
        // 몸의 결 — 가슴 아래 · 배 가운데 그늘(맨몸)
        if (mat === M_SKIN && view === 'front' && (row === 8 && Math.abs(u) < 0.5)) col = s.b;
      } else if (o.pants !== 'none' && o.pants !== 'skirt') {
        col = clothTone(pants, lv - (y === WAIST_Y || y === WAIST_Y + 1 ? 0.5 : 0));
      } else if (y >= WAIST_Y + 1) {
        col = clothTone(brief, lv);
      } else { col = skinTone(s, lv); mat = M_SKIN; }
      cv.set(x, y, col, P_TORSO, mat);
    }
  }
  const T = (row: number): number => top + row;
  const midX = view === 'side' ? 32.6 + pose.lean : CX;
  // 옷의 결
  if (o.shirt !== 'none' && view !== 'back') {
    const p = shirt;
    if (view === 'front') {
      if (o.shirt === 'tee') { for (let x = 30; x <= 33; x++) cv.set(x, T(0), s.c, P_TORSO, M_SKIN); cv.set(30, T(1), p.D, P_TORSO, M_CLOTH); cv.set(33, T(1), p.D, P_TORSO, M_CLOTH); }
      else if (o.shirt === 'shirt') {
        for (let x = 30; x <= 33; x++) cv.set(x, T(0), s.c, P_TORSO, M_SKIN);
        cv.set(29, T(0), p.H, P_TORSO, M_CLOTH); cv.set(29, T(1), p.L, P_TORSO, M_CLOTH); cv.set(34, T(0), p.L, P_TORSO, M_CLOTH); cv.set(34, T(1), p.N, P_TORSO, M_CLOTH);   // 깃
        for (let y = T(1); y <= HEM_Y; y++) cv.set(32, y, p.D, P_TORSO, M_CLOTH);                          // 여밈
        for (const r of [3, 6, 9]) cv.set(31, T(r), p.H, P_TORSO, M_CLOTH);                                 // 단추
        cv.set(27, T(4), p.D, P_TORSO, M_CLOTH); cv.set(28, T(4), p.D, P_TORSO, M_CLOTH);                    // 가슴 주머니
      } else if (o.shirt === 'hoodie') {
        for (let x = 30; x <= 33; x++) cv.set(x, T(0), s.c, P_TORSO, M_SKIN);
        for (let x = 28; x <= 35; x++) cv.set(x, T(0) - 1, x === 28 || x === 35 ? p.D : p.N, P_TORSO, M_CLOTH);   // 후드 테
        cv.set(30, T(1), p.H, P_TORSO, M_CLOTH); cv.set(30, T(2), p.H, P_TORSO, M_CLOTH); cv.set(33, T(1), p.H, P_TORSO, M_CLOTH); cv.set(33, T(2), p.H, P_TORSO, M_CLOTH);   // 끈
        for (let x = 28; x <= 35; x++) { cv.set(x, HEM_Y - 3, p.D, P_TORSO, M_CLOTH); }                        // 주머니
        for (let y = HEM_Y - 2; y <= HEM_Y - 1; y++) { cv.set(28, y, p.D, P_TORSO, M_CLOTH); cv.set(35, y, p.D, P_TORSO, M_CLOTH); }
      } else {
        for (let x = 30; x <= 33; x++) cv.set(x, T(0) - 1, p.L, P_TORSO, M_CLOTH);                           // 목까지 올라오는 니트
        for (let x = 29; x <= 34; x++) cv.set(x, T(0), x % 2 ? p.N : p.D, P_TORSO, M_CLOTH);
        for (let x = 25; x <= 38; x += 2) cv.set(x, HEM_Y, p.X, P_TORSO, M_CLOTH);                           // 골지 단
        for (let y = T(3); y < HEM_Y - 1; y += 2) cv.set(31, y, p.D, P_TORSO, M_CLOTH);                      // 꽈배기
      }
      // 옷 주름 — 겨드랑이 아래 비스듬한 그늘 두 줄
      if (o.outer !== 'jacket' && o.outer !== 'vest') { cv.set(26, T(6), p.D, P_TORSO, M_CLOTH); cv.set(27, T(7), p.D, P_TORSO, M_CLOTH); cv.set(37, T(8), p.X, P_TORSO, M_CLOTH); }
    } else {
      if (o.shirt === 'hoodie') { for (let y = T(0) - 1; y <= T(3); y++) for (let x = 35; x <= 37; x++) cv.set(x, y, x === 37 ? p.D : p.N, P_TORSO, M_CLOTH); }   // 등 뒤로 넘긴 후드
      else if (o.shirt === 'knit') { cv.set(29, T(0) - 1, p.L, P_TORSO, M_CLOTH); cv.set(30, T(0) - 1, p.L, P_TORSO, M_CLOTH); }
      else if (o.shirt === 'shirt') { cv.set(29, T(0), p.H, P_TORSO, M_CLOTH); for (let y = T(2); y <= HEM_Y; y++) cv.set(Math.round(midX - 4), y, p.D, P_TORSO, M_CLOTH); }
    }
  } else if (o.shirt === 'hoodie' && view === 'back') {
    const p = shirt;
    for (let y = T(0) - 1; y <= T(4); y++) for (let x = 28; x <= 35; x++) {
      const e = Math.abs(x + 0.5 - 32) / 4.2 + Math.max(0, (y - T(2)) / 3);
      if (e <= 1) cv.set(x, y, e > 0.75 ? p.D : y === T(0) - 1 ? p.L : p.N, P_PACK, M_CLOTH);
    }
  }
  // 허리띠 버클(바지)
  if (o.pants === 'jeans' && view === 'front' && o.shirt === 'none') cv.set(31, WAIST_Y, 0xd8c070, P_TORSO, M_CLOTH);
  if (o.pants === 'jeans' && view !== 'side') {
    // 앞섶 · 주머니 선
    if (view === 'front') for (let y = WAIST_Y + 2; y <= PELVIS_BOT; y++) cv.set(32, y, pants.D, P_TORSO, M_CLOTH);
  }
  // 가슴장화 — 가슴받이 · 멜빵
  if (o.pants === 'waders') {
    const p = pants;
    for (let y = T(6); y <= HEM_Y; y++) for (let x = view === 'side' ? Math.round(midX - 4) : 27; x <= (view === 'side' ? Math.round(midX + 4) : 36); x++) {
      cv.set(x, y, clothTone(p, view === 'side' ? 0 : -((x + 0.5 - 32) / 5) * 0.9 + (y === T(6) ? 0.5 : 0)), P_TORSO, M_CLOTH);
    }
    if (view !== 'side') for (let y = T(1); y < T(6); y++) { cv.set(28, y, p.D, P_TORSO, M_CLOTH); cv.set(35, y, p.D, P_TORSO, M_CLOTH); }
    else for (let y = T(1); y < T(6); y++) cv.set(Math.round(midX), y, p.D, P_TORSO, M_CLOTH);
  }
  // 치마 — 골반에서 퍼지는 사다리꼴 · 주름
  if (o.pants === 'skirt') {
    const p = pants;
    for (let y = WAIST_Y; y <= 48; y++) {
      const k = (y - WAIST_Y) / 10;
      const hw = view === 'side' ? 5.2 + k * 2.4 : 6.4 + k * 2.8;
      const cx = view === 'side' ? 33.0 : CX;
      for (let x = Math.round(cx - hw); x < Math.round(cx + hw); x++) {
        const u = (x + 0.5 - cx) / hw;
        const pleat = (x - Math.round(cx - hw)) % 3 === 2 && y > WAIST_Y + 1;
        cv.set(x, y, clothTone(p, -u * 0.9 - (pleat ? 0.5 : 0) - (y === 48 ? 0.4 : 0)), P_PACK, M_CLOTH);
      }
    }
  }
  // 겉옷
  if (o.outer !== 'none') {
    const p = outer;
    if (o.outer === 'apron') {
      if (view !== 'back') {
        const x0 = view === 'side' ? Math.round(midX - 5) : 27, x1 = view === 'side' ? Math.round(midX - 1) : 36;
        for (let y = T(4); y <= 49; y++) for (let x = x0; x <= x1; x++) cv.set(x, y, clothTone(p, -((x - x0) / Math.max(1, x1 - x0) - 0.5) * 1.4 + (y === T(4) ? 0.5 : 0) - (y === 49 ? 0.5 : 0)), P_PACK, M_CLOTH);
        if (view === 'front') { for (let x = 29; x <= 34; x++) cv.set(x, 41, p.D, P_PACK, M_CLOTH); cv.set(29, 42, p.D, P_PACK, M_CLOTH); cv.set(34, 42, p.D, P_PACK, M_CLOTH); }
        for (let y = T(0); y < T(4); y++) { cv.set(view === 'side' ? Math.round(midX - 2) : 29, y, p.D, P_PACK, M_CLOTH); if (view === 'front') cv.set(34, y, p.D, P_PACK, M_CLOTH); }   // 목끈
      } else {
        for (let x = 25; x <= 38; x++) cv.set(x, WAIST_Y - 1, p.D, P_PACK, M_CLOTH);
        cv.set(31, WAIST_Y, p.N, P_PACK, M_CLOTH); cv.set(32, WAIST_Y, p.N, P_PACK, M_CLOTH); cv.set(30, WAIST_Y + 1, p.D, P_PACK, M_CLOTH); cv.set(33, WAIST_Y + 1, p.D, P_PACK, M_CLOTH);   // 매듭
      }
    } else {
      // 조끼 · 재킷 — 앞섶이 열려 상의가 가운데로 보인다
      for (let y = T(0); y <= (o.outer === 'jacket' ? HEM_Y + 1 : HEM_Y); y++) {
        const row = y - top;
        if (view === 'side') {
          const [f, b] = torsoSpanSide(Math.min(15, row), sex);
          const cx = 32.6 + pose.lean * Math.max(0, (WAIST_Y - y) / (WAIST_Y - top));
          for (let x = Math.round(cx - f + 1); x < Math.round(cx + b); x++) cv.set(x, y, clothTone(p, -((x + 0.5 - cx) / 4.5) * 0.9 + (row <= 1 ? 0.4 : 0)), P_PACK, M_CLOTH);
          cv.set(Math.round(cx - f + 1), y, p.D, P_PACK, M_CLOTH);
        } else {
          const hw = torsoHalfFront(row, sex) + 0.4;
          for (let x = Math.round(CX - hw); x < Math.round(CX + hw); x++) {
            const u = (x + 0.5 - CX) / hw;
            if (view === 'front' && Math.abs(u) < (row <= 2 ? 0.2 + row * 0.1 : 0.4)) continue;       // 열린 앞섶 · 깃의 V
            cv.set(x, y, clothTone(p, -u * 0.9 + (row <= 1 ? 0.4 : 0) - (Math.abs(u) < 0.5 && view === 'front' ? 0.35 : 0)), P_PACK, M_CLOTH);
          }
          if (view === 'front') { cv.set(28, T(9), p.D, P_PACK, M_CLOTH); cv.set(29, T(9), p.D, P_PACK, M_CLOTH); cv.set(35, T(9), p.D, P_PACK, M_CLOTH); cv.set(34, T(9), p.D, P_PACK, M_CLOTH); }   // 주머니
        }
      }
    }
  }
  // 가방 — 뒤는 배낭 · 앞 · 옆은 멜빵
  if (o.pack) {
    const p = clothPal(o.packColor);
    if (view === 'back') {
      for (let y = T(2); y <= T(12); y++) for (let x = 26; x <= 37; x++) {
        const edge = x === 26 || x === 37 || y === T(2) || y === T(12);
        cv.set(x, y, clothTone(p, -((x + 0.5 - 31.5) / 6) * 0.9 + (y === T(2) ? 0.6 : 0) - (edge ? 0.3 : 0)), P_PACK, M_CLOTH);
      }
      for (let x = 27; x <= 36; x++) cv.set(x, T(5), p.D, P_PACK, M_CLOTH);                                // 덮개
      cv.set(31, T(6), 0xd8c070, P_PACK, M_CLOTH); cv.set(32, T(6), 0xd8c070, P_PACK, M_CLOTH);
      for (let y = T(8); y <= T(11); y++) { cv.set(28, y, p.D, P_PACK, M_CLOTH); cv.set(35, y, p.D, P_PACK, M_CLOTH); }
    } else if (view === 'side') {
      const bx = Math.round(32.6 + pose.lean * 0.5 + 4);
      for (let y = T(2); y <= T(12); y++) for (let x = bx; x <= bx + 4; x++) cv.set(x, y, clothTone(p, (x === bx ? 0.4 : x === bx + 4 ? -0.7 : 0) + (y === T(2) ? 0.5 : 0)), P_PACK, M_CLOTH);
      for (let y = T(1); y <= T(8); y++) cv.set(Math.round(31.6 + pose.lean * 0.6), y, p.D, P_PACK, M_CLOTH);
    } else {
      for (let y = T(1); y <= T(9); y++) { cv.set(27, y, p.D, P_PACK, M_CLOTH); cv.set(36, y, p.D, P_PACK, M_CLOTH); }
    }
  }
  // 목
  const nb = pose.bob, nx0 = view === 'side' ? Math.round(31 + pose.lean) : 30;
  for (let y = 23 + nb; y <= TORSO_TOP + nb; y++) for (let x = nx0; x <= nx0 + 3; x++) {
    if (y === TORSO_TOP + nb && o.shirt !== 'none' && o.shirt !== 'tee' && o.shirt !== 'shirt') continue;
    if (cv.pid(x, y) === P_TORSO && cv.m[y * N + x] === M_CLOTH) continue;
    cv.set(x, y, y <= 24 + nb ? s.d : x >= nx0 + 2 ? s.c : s.b, P_NECK, M_SKIN);
  }
}

// ─────────────────────────────────────────────────────────────
// 머리 · 얼굴
// ─────────────────────────────────────────────────────────────

const HEAD_CY = 15.6;
/** 정면 · 뒤 — 줄마다 반폭(정수리 7행 ~ 턱 24행) */
function skullHalf(y: number, face: FaceShape): number {
  const top = [3.6, 5.6, 6.8, 7.4, 7.8, 8.0, 8.0, 8.0, 8.0, 8.0, 8.0];          // 7 ~ 17
  if (y < 7) return 0;
  if (y <= 17) return top[y - 7];
  const jaw: Record<FaceShape, number[]> = {
    oval: [7.8, 7.4, 6.8, 6.0, 5.0, 3.8, 2.4],                                 // 18 ~ 24
    round: [7.9, 7.7, 7.3, 6.6, 5.8, 4.6, 3.0],
    square: [8.0, 7.9, 7.6, 7.2, 6.4, 5.2, 3.6],
  };
  const j = jaw[face] ?? jaw.oval;
  return y - 18 < j.length ? j[y - 18] : 0;
}
/** 옆모습 — 줄마다 [앞 끝, 뒤 끝] (왼쪽을 본다) */
function skullSide(y: number, face: FaceShape): [number, number] | null {
  const rows: Record<number, [number, number]> = {
    7: [29, 37], 8: [27, 39], 9: [26, 40], 10: [25, 41], 11: [25, 41], 12: [25, 41], 13: [25, 41], 14: [25, 41],
    15: [25, 41], 16: [25, 41], 17: [25, 41], 18: [24, 40], 19: [24, 40], 20: [25, 39],
  };
  if (rows[y]) return rows[y];
  const jaw: Record<FaceShape, [number, number][]> = {
    oval: [[25, 38], [26, 37], [27, 35], [28, 33]],
    round: [[25, 38], [25, 37], [26, 36], [27, 34]],
    square: [[25, 38], [25, 38], [26, 37], [27, 35]],
  };
  const j = jaw[face] ?? jaw.oval;
  return y >= 21 && y <= 24 ? j[y - 21] : null;
}

function drawHead(c: Ctx): void {
  const { cv, cfg, s, view, pose } = c;
  const look = cfg.look;
  const face = look.faceShape ?? 'oval';
  const b = pose.bob;
  const lx = view === 'side' ? Math.round(pose.lean) : 0;
  for (let y = 7; y <= 24; y++) {
    if (view === 'side') {
      const span = skullSide(y, face);
      if (!span) continue;
      for (let x = span[0]; x <= span[1]; x++) {
        const u = (x - 33) / 8;
        let col = u > 0.55 ? s.b : s.a;
        if (y >= 23 && x > span[0] + 1) col = s.c;
        if (x === span[1] && y >= 12) col = s.c;
        if (y <= 9 && x <= 30) col = s.hi;
        cv.set(x + lx, y + b, col, P_HEAD, M_SKIN);
      }
    } else {
      const hw = skullHalf(y, face);
      if (hw <= 0) continue;
      const w = Math.round(hw);
      for (let x = CX - w; x < CX + w; x++) {
        const u = (x + 0.5 - CX) / hw;
        let col = u > 0.62 ? s.b : u < -0.72 && y < 20 ? s.hi : s.a;
        if (u > 0.85) col = s.c;
        if (y >= 22) col = u > 0.2 ? s.c : s.b;
        if (y === 24) col = s.c;
        cv.set(x, y + b, col, P_HEAD, M_SKIN);
      }
    }
  }
  // 귀
  if (view === 'side') {
    for (let y = 15; y <= 19; y++) for (let x = 34; x <= 36; x++) {
      const inner = x === 35 && y >= 16 && y <= 18;
      cv.set(x + lx, y + b, inner ? s.d : x === 34 ? s.c : y === 15 ? s.a : s.b, P_HEAD, M_SKIN);
    }
  } else {
    for (let y = 16; y <= 19; y++) {
      cv.set(CX - 9, y + b, y === 16 ? s.b : s.c, P_HEAD, M_SKIN); cv.set(CX + 8, y + b, y === 16 ? s.c : s.d, P_HEAD, M_SKIN);
    }
    if (view === 'front') { cv.set(CX - 9, 17 + b, s.d, P_HEAD, M_SKIN); cv.set(CX + 8, 17 + b, s.e, P_HEAD, M_SKIN); }
  }
  if (view !== 'back') drawFace(c, lx);
}

function drawFace(c: Ctx, lx: number): void {
  const { cv, cfg, s, view, pose } = c;
  const look = cfg.look;
  const b = pose.bob, fd = view === 'front' ? (pose.faceDx ?? 0) : 0;
  const eyeC = pickOf(EYE_COLORS, look.eye);
  const hp = hairPal(look.hair);
  const lash = mix(hp.J, 0x140c14, 0.5);
  const pupil = mix(eyeC, 0x08060c, 0.72);
  const iris = mix(eyeC, 0xffffff, 0.08);
  const irisLit = mix(brighten(eyeC, 1.5), 0xffffff, 0.12);
  const white = 0xf6f7fb, whiteS = 0xd2d6e0, glint = 0xffffff;
  const browC = mix(hp.K, s.d, 0.3);
  const put = (x: number, y: number, col: Rgb): void => cv.set(x + lx + fd, y + b, col, P_HEAD, M_SKIN);
  const big = look.pupil === 'large';
  if (view === 'side') {
    // 옆모습 — 한 눈(검은자가 앞) · 코끝 · 입술 한 칸
    for (let x = 26; x <= 28; x++) put(x, 16, lash);
    if (look.sex === 'f') put(25, 16, lash);
    put(26, 17, pupil); put(27, 17, pupil); put(28, 17, white);
    put(26, 18, iris); put(27, 18, glint); put(28, 18, white);
    put(26, 19, irisLit); put(27, 19, irisLit); put(28, 19, whiteS);
    put(26, 14, browC); put(27, 14, browC); put(28, 14, browC);
    if (look.brow > 0.6) { put(27, 13, browC); put(28, 13, browC); }
    put(24, 19, s.a); put(24, 20, s.c); put(25, 20, s.b);                     // 코끝 · 콧방울 그늘
    if (look.blush) { put(28, 21, s.blush); put(29, 21, s.blush); }
    if (look.mouth === 'open') { put(25, 22, 0x7a3038); put(26, 22, 0x7a3038); put(26, 23, 0xc8606a); }
    else if (look.mouth === 'smile') { put(25, 22, s.lip); put(26, 21, s.lipS); }
    else put(25, 22, look.mouth === 'neutral' ? s.lipS : s.lip);
    if (look.beard >= 0) {
      const bp = hairPal(look.beard);
      for (let y = 21; y <= 24; y++) for (let x = 26; x <= 35; x++) {
        const at = cv.get(x + lx, y + b);
        if (at >= 0 && cv.pid(x + lx, y + b) === P_HEAD && (y >= 23 || x >= 30)) put(x, y, (x + y) % 3 === 0 ? bp.k : bp.K);
      }
      put(25, 21, bp.K);
    }
    return;
  }
  // 정면 — 두 눈(속눈썹 줄 · 검은자 2 x 3 · 빛 한 점) · 눈썹 · 코 그늘 · 입 · 홍조
  const eye = (x0: number, nose: 1 | -1): void => {
    const cs = nose > 0 ? [x0, x0 + 1, x0 + 2, x0 + 3] : [x0 + 3, x0 + 2, x0 + 1, x0];   // [바깥, …, 코 쪽]
    for (const x of cs) put(x, 16, lash);
    put(cs[0] - nose, 16, look.sex === 'f' ? lash : s.b);                    // 눈꼬리(여성은 속눈썹이 한 칸 길다)
    if (look.sex === 'f') put(cs[0] - nose, 15, lash);
    const ir = big ? [cs[1], cs[2], cs[3]] : [cs[1], cs[2]];
    for (let r = 0; r < 3; r++) for (const x of cs) {
      const y = 17 + r;
      if (ir.includes(x)) put(x, y, r === 0 ? pupil : r === 1 ? iris : irisLit);
      else put(x, y, r === 2 ? whiteS : white);
    }
    put(ir[0], 18, glint);                                                    // 빛 한 점(왼쪽 위에서 오는 빛)
    put(cs[3] + nose, 19, s.b);                                               // 눈 아래 결
  };
  eye(26, 1); eye(34, -1);
  // 눈썹(앞머리가 덮지 않은 자리만 보인다)
  const brow = (x0: number, dir: 1 | -1): void => {
    for (let i = 0; i < 3; i++) put(x0 + i * dir, i === 0 ? 14 : 13, browC);
    if (look.brow > 0.6) put(x0 + dir, 14, browC);
  };
  brow(26, 1); brow(37, -1);
  put(32, 20, s.c); put(32, 21, s.b); put(31, 20, s.hi);                     // 코(오른쪽 그늘 · 콧등 빛)
  if (look.blush) { put(26, 20, s.blush); put(27, 20, s.blush); put(36, 20, s.blush); put(37, 20, s.blush); }
  if (look.mouth === 'open') { put(30, 22, 0x6a2832); put(31, 22, 0x6a2832); put(32, 22, 0x6a2832); put(31, 23, 0xc8606a); put(30, 23, 0x8a3a42); put(32, 23, 0x8a3a42); }
  else if (look.mouth === 'smile') { put(29, 21, s.c); put(30, 22, s.lipS); put(31, 22, s.lip); put(32, 22, s.lip); put(33, 22, s.lipS); put(34, 21, s.c); }
  else if (look.mouth === 'neutral') { put(30, 22, s.lipS); put(31, 22, s.lipS); put(32, 22, s.lipS); put(33, 22, s.lipS); }
  else { put(31, 22, s.lip); put(32, 22, s.lipS); }
  if (look.beard >= 0) {
    const bp = hairPal(look.beard);
    // 턱수염 — 턱선을 따라 귀 밑까지(입은 비운다) · 콧수염
    for (let y = 20; y <= 24; y++) for (let x = 22; x <= 41; x++) {
      if (cv.pid(x + fd, y + b) !== P_HEAD) continue;
      const hw = skullHalf(y, look.faceShape ?? 'oval');
      const edge = Math.abs(x + 0.5 - CX) > hw - 2.2 || y >= 23;
      const mouth = y === 22 && x >= 29 && x <= 34;
      if (edge && !mouth) put(x, y, (x * 7 + y) % 4 === 0 ? bp.k : bp.K);
    }
    for (let x = 30; x <= 33; x++) put(x, 21, bp.K);
  }
}

// ─────────────────────────────────────────────────────────────
// 머리카락
// ─────────────────────────────────────────────────────────────

interface HairStyleDef {
  /** 앞머리 아랫선(정면 · 기본 행) · 뭉치 깊이 */
  bang: number; depth: number;
  /** 옆머리 끝 행(정면) · 얼굴 밖으로 나오는 폭 */
  side: number; sideW: number;
  /** 뒷머리 끝 행(뒤 · 옆) */
  back: number;
  /** 정수리 부풂 */
  puff: number;
  /** 묶음 */
  tie?: 'pony' | 'braid' | 'bun';
  /** 짧게 깎음(살이 비친다) */
  buzz?: boolean;
  /** 앞머리를 넘겨 이마가 드러난다 */
  slick?: boolean;
  /** 곱슬(윤곽이 울퉁불퉁) */
  curl?: boolean;
}
const HAIR_DEFS: Record<ReturnType<typeof legacyHairStyle>, HairStyleDef> = {
  short: { bang: 12, depth: 3, side: 18, sideW: 1, back: 22, puff: 0.4 },
  bob: { bang: 13, depth: 2, side: 25, sideW: 2, back: 25, puff: 0.6 },
  pony: { bang: 12, depth: 3, side: 20, sideW: 1, back: 21, puff: 0.3, tie: 'pony' },
  long: { bang: 13, depth: 3, side: 37, sideW: 2, back: 39, puff: 0.6 },
  buzz: { bang: 10, depth: 0, side: 16, sideW: 0, back: 21, puff: -0.4, buzz: true },
  curly: { bang: 13, depth: 2, side: 21, sideW: 3, back: 24, puff: 1.6, curl: true },
  braid: { bang: 13, depth: 2, side: 22, sideW: 1, back: 22, puff: 0.4, tie: 'braid' },
  topknot: { bang: 10, depth: 0, side: 17, sideW: 0, back: 21, puff: 0.1, tie: 'bun', slick: true },
};

/** 앞머리 뭉치 — 4칸마다 끝이 뾰족한 뭉치(깊이 0 ~ depth) */
function bangDrop(x: number, depth: number, seed: number): number {
  if (depth <= 0) return 0;
  const k = ((x - 23 + seed) % 4 + 4) % 4;
  return [0, depth - 1, depth, depth - 2 < 0 ? 0 : depth - 2][k];
}

/** 뒷머리 덩어리(정면 — 몸 뒤 · 긴 머리 · 단발이 어깨 너머로 보인다). 몸보다 먼저 그린다 */
function drawHairBack(c: Ctx): void {
  const { cv, cfg, view, pose } = c;
  if (view !== 'front') return;
  const look = cfg.look;
  const d = HAIR_DEFS[legacyHairStyle(look.hairStyle)];
  const hp = hairPal(look.hair);
  const b = pose.bob;
  const put = (x: number, y: number, col: Rgb, pid: number): void => cv.set(x, y + b, col, pid, M_HAIR);
    // 뒷머리 덩어리(몸 뒤 — 긴 머리 · 단발이 어깨 너머로 보인다)
    if ((look.hairStyle === 'long' || look.hairStyle === 'bob' || look.hairStyle === 'curly')) {
      for (let y = 18; y <= d.back; y++) {
        const k = (y - 18) / Math.max(1, d.back - 18);
        const hw = 9.6 + d.sideW * 0.6 + Math.sin(k * Math.PI) * 1.2 - (y === d.back ? 1.5 : 0);
        for (let x = Math.round(CX - hw); x < Math.round(CX + hw); x++) {
          const u = (x + 0.5 - CX) / hw;
          put(x, y, u > 0.3 ? hp.J : (x % 3 === 0 ? hp.j : hp.K), P_HAIR_BACK);
        }
      }
    }
}

function drawHair(c: Ctx): void {
  const { cv, cfg, s, view, pose } = c;
  const look = cfg.look;
  const d = HAIR_DEFS[legacyHairStyle(look.hairStyle)];
  const hp = hairPal(look.hair);
  const b = pose.bob;
  const lx = view === 'side' ? Math.round(pose.lean) : 0;
  const buzzC = mix(s.c, hp.K, 0.55), buzzH = mix(s.b, hp.K, 0.4);
  const rx = 9.1 + d.puff * 0.6 + (view === 'side' ? 0.6 : 0), ry = 9.4 + d.puff * 0.5;
  // 머리끝(테두리 제외)은 7행 — 부푼 머리도 정수리는 넘치지 않게 타원 가운데를 내린다(곱슬은 한 줄 더 오른다)
  const cy = Math.max(HEAD_CY - 0.2, (d.curl ? 6.0 : 7.0) + ry - 0.3);
  const crownCx = view === 'side' ? 34.2 : CX;
  const put = (x: number, y: number, col: Rgb, pid = P_HAIR): void => cv.set(x + lx, y + b, col, pid, M_HAIR);
  // 정수리(가마) — 결은 여기서 퍼진다. 정면 = 이마 위 · 옆 = 뒤통수 쪽 위 · 뒤 = 뒤통수
  const crownX = view === 'side' ? 36.4 : CX + 1, crownY = view === 'back' ? 8.6 : view === 'side' ? 6.0 : 5.2;
  const bandOf = (x: number, y: number): number => {
    const ang = Math.atan2(x + 0.5 - crownX, y + 0.5 - crownY);
    return Math.floor(((ang + Math.PI) / (Math.PI * 2)) * (d.curl ? 34 : 28));
  };
  /**
   * 머리카락 한 칸의 색 — 정수리에서 퍼지는 갈래(띠)마다 결이 서고, 갈래 경계는 짙은 선,
   * 정수리를 두른 윤기 띠는 갈래 하나 걸러 끊기며(만화 머릿결), 오른쪽 · 아래 가장자리는 그늘이다.
   */
  const shade = (x: number, y: number, u: number, v: number): Rgb => {
    if (d.buzz) return u < -0.3 && v < -0.3 ? buzzH : (x + y) % 2 === 0 ? buzzC : mix(buzzC, hp.K, 0.25);
    const band = bandOf(x, y);
    const edge = band !== bandOf(x - 1, y) || band !== bandOf(x, y - 1);
    const dist = Math.hypot((x + 0.5 - crownX) / rx, (y + 0.5 - crownY) / ry);
    const lit = -(u * 0.75 + v * 0.45);
    if (Math.abs(dist - (view === 'back' ? 0.5 : 0.58)) < 0.075 && band % 2 === 0 && u < 0.5) return (x + y) % 4 === 0 ? hp.k : hp.h;
    if (edge && dist > 0.3) return lit > 0.3 ? hp.K : hp.j;
    if (u > 0.66 || v > 0.62 || dist > 1.25) return hp.j;
    if (lit > 0.42) return hp.k;
    return hp.K;
  };
  /** 정수리 아래로 늘어진 머리(뒷머리 · 긴 머리) — 세로 갈래 · 왼쪽이 밝다 */
  const hang = (x: number, y: number, x0: number, x1: number): Rgb => {
    const w = Math.max(1, x1 - x0);
    const u = (x + 0.5 - x0) / w;
    const sway = Math.round(Math.sin(y * 0.35) * 0.8);
    const k = ((x + sway) % 3 + 3) % 3;
    if (k === 0 && u > 0.12 && u < 0.92) return hp.j;
    if (u < 0.28) return y % 5 === 0 ? hp.h : hp.k;
    if (u > 0.78) return hp.J;
    return hp.K;
  };
  const curlEdge = (x: number, y: number): number => (d.curl ? Math.sin(x * 1.7 + y * 0.9) * 0.6 + Math.cos(y * 1.3) * 0.4 : 0);

  if (view === 'front' || view === 'back') {
    const back = view === 'back';
    for (let y = 4; y <= (back ? d.back : Math.max(d.side, 17)); y++) for (let x = 20; x < 44; x++) {
      const u = (x + 0.5 - CX) / rx, v = (y + 0.5 - cy) / ry;
      const inCap = u * u + v * v <= 1 + curlEdge(x, y) * 0.12;
      let on = false;
      if (back) {
        // 뒤 — 정수리 모자 + 목덜미까지 내려온 뒷머리(아래로 갈수록 좁다)
        if (inCap && y <= 18) on = true;
        else if (y > 15 && y <= d.back) {
          const k = (y - 15) / Math.max(1, d.back - 15);
          const hw = (8.4 + d.sideW * 0.7) - k * (d.back > 30 ? 1.2 : 3.2) + curlEdge(x, y);
          on = Math.abs(x + 0.5 - CX) < hw;
        }
      } else {
        const hairline = d.slick ? d.bang : d.bang + bangDrop(x, d.depth, look.hair);
        if (inCap && y <= hairline) on = true;
        // 이마 가장자리 · 옆머리 — 얼굴 바깥 두 칸과 그 밖
        const ax = Math.abs(x + 0.5 - CX);
        if (y > 11 && y <= d.side && ax >= 6.2 && ax <= 8.6 + d.sideW + curlEdge(x, y)) on = true;
        if (d.slick && y > 9 && y <= 14 && ax >= 7.2 && ax <= 8.8) on = true;
      }
      if (!on) continue;
      if (d.buzz && !back && y > 12) continue;
      let col = shade(x, y, u, v);
      if (!back && !d.slick && !d.buzz) {
        // 앞머리 뭉치 사이 짙은 갈래(뭉치 끝에서 위로 세 칸)
        const k = ((x - 23 + look.hair) % 4 + 4) % 4;
        if (k === 0 && y >= d.bang - 2 && y <= d.bang + 1 && y >= 9) col = hp.j;
        if (y === d.bang + bangDrop(x, d.depth, look.hair) && k === 2) col = hp.k;     // 뭉치 끝 빛
      }
      if (back && y > 17 && !d.buzz) { const hw2 = (8.4 + d.sideW * 0.7) + 1; col = hang(x, y, CX - hw2, CX + hw2); }   // 뒤 — 늘어진 머리의 세로 결
      if (!back && y > d.bang + 2 && Math.abs(x + 0.5 - CX) >= 6.2) col = x < CX ? (y % 3 === 0 ? hp.j : hp.K) : hp.j;   // 옆머리
      put(x, y, col);
    }
    // 묶음
    if (d.tie === 'bun') {
      disc(cv, CX, 6.2 + b, 3.6, 3.0, (lv) => (lv > 0.4 ? hp.h : lv > -0.3 ? hp.K : hp.j), P_HAIR, M_HAIR);
      for (let x = 30; x <= 33; x++) put(x, 8, hp.J);
    } else if (d.tie === 'pony' && back) {
      for (let y = 14; y <= 33; y++) {
        const hw = 2.6 - (y - 14) * 0.06 + Math.sin(y * 0.8) * 0.3;
        for (let x = Math.round(CX - hw); x < Math.round(CX + hw); x++) put(x, y, x < CX ? (y % 4 === 0 ? hp.k : hp.K) : hp.j);
      }
      for (let x = 30; x <= 33; x++) put(x, 14, 0xc84a4a);                                 // 고무줄
    } else if (d.tie === 'braid') {
      const xs = back ? [28, 36] : [24, 40];
      for (const bx of xs) for (let y = 21; y <= 37; y++) {
        const seg = (y - 21) % 3;
        for (let x = bx - 1; x <= bx + 1; x++) {
          const ox = x - bx + (seg === 1 ? 0.5 : -0.5);
          if (Math.abs(ox) > 1.3) continue;
          put(x, y, seg === 2 ? hp.j : ox < 0 ? hp.k : hp.K);
        }
        if (y === 37) { put(bx - 1, 38, hp.K); put(bx, 38, hp.j); put(bx, 36, 0xc84a4a); }
      }
    }
    if (!back && look.hairStyle === 'long') {
      // 긴 머리 — 어깨 앞으로 넘어온 머리 두 줄기
      for (const sgn of [-1, 1]) for (let y = 18; y <= d.side; y++) {
        const ax = 7.2 + (y - 18) * 0.06;
        const w = y > d.side - 3 ? 1.4 : 2.4;
        for (let x = Math.round(CX + sgn * ax - (sgn < 0 ? w : 0)); x < Math.round(CX + sgn * ax + (sgn > 0 ? w : 0)); x++) put(x, y, sgn < 0 ? (y % 4 === 0 ? hp.k : hp.K) : hp.j);
      }
    }
    return;
  }

  // 옆모습(왼쪽을 본다) — 정수리 모자 + 앞머리 몇 가닥 + 귀 뒤로 넘어간 머리 + 뒷머리
  for (let y = 4; y <= d.back; y++) for (let x = 20; x < 46; x++) {
    const u = (x + 0.5 - crownCx) / rx, v = (y + 0.5 - cy) / ry;
    const inCap = u * u + v * v <= 1 + curlEdge(x, y) * 0.12;
    let on = false;
    const frontLine = d.slick ? 11 : d.bang + (x <= 27 ? bangDrop(x + 1, Math.min(2, d.depth), look.hair) : 0);
    if (inCap && (y <= frontLine || (x >= 32 && y <= 14) || x >= 37)) on = true;
    if (y > 17 && x < 34) on = false;                                         // 얼굴 · 귀 앞은 비운다
    if (inCap && y > 14 && y <= 19 && x >= 33 && x <= 37 && !(look.hairStyle === 'bob' || look.hairStyle === 'long' || look.hairStyle === 'curly')) on = false;   // 귀가 드러나는 머리
    // 뒷머리 — 목덜미 아래로
    if (y > 15 && y <= d.back && x >= 34) {
      const k = (y - 15) / Math.max(1, d.back - 15);
      const xb = 41.4 + d.sideW * 0.5 - k * (d.back > 30 ? 1.0 : 2.6) + curlEdge(x, y);
      if (x < xb) on = true;
    }
    if (look.hairStyle === 'bob' || look.hairStyle === 'long' || look.hairStyle === 'curly') {
      if (y > 13 && y <= Math.min(d.back, 25) && x >= 31 && x < 42 + d.sideW) on = true;
    }
    if (!on) continue;
    if (d.buzz && x < 30 && y > 10) continue;
    let col = shade(x, y, u, v);
    if (!d.buzz && y > 18 && x >= 34) col = hang(x, y, 33, 43);                              // 목덜미 아래로 늘어진 머리
    put(x, y, col);
  }
  if (d.tie === 'bun') disc(cv, 37.6 + lx, 6.6 + b, 3.4, 3.0, (lv) => (lv > 0.4 ? hp.h : lv > -0.3 ? hp.K : hp.j), P_HAIR, M_HAIR);
  if (d.tie === 'pony') {
    for (let y = 12; y <= 32; y++) {
      const t = (y - 12) / 20;
      const cx2 = 41.6 + Math.sin(t * Math.PI * 0.6) * 1.6;
      const hw = 2.5 - t * 1.1;
      for (let x = Math.round(cx2 - hw); x < Math.round(cx2 + hw); x++) put(x, y, x < cx2 ? (y % 4 === 0 ? hp.k : hp.K) : hp.j);
    }
    put(41, 12, 0xc84a4a); put(41, 13, 0xc84a4a);
  }
  if (d.tie === 'braid') for (let y = 20; y <= 37; y++) {
    const seg = (y - 20) % 3;
    for (let x = 36; x <= 38; x++) put(x, y, seg === 2 ? hp.j : x === 36 ? hp.k : hp.K);
  }
}

// ─────────────────────────────────────────────────────────────
// 모자
// ─────────────────────────────────────────────────────────────

const CROWN_HATS: ReadonlySet<HatKind> = new Set<HatKind>(['cap', 'beanie', 'sun']);

function drawHat(c: Ctx): void {
  const { cv, cfg, s, view, pose } = c;
  const o = cfg.outfit;
  if (o.hat === 'none') return;
  const p = clothPal(o.hatColor);
  const b = pose.bob;
  const lx = view === 'side' ? Math.round(pose.lean) : 0;
  const cx = view === 'side' ? 33.4 : CX;
  const put = (x: number, y: number, col: Rgb): void => cv.set(x + lx, y + b, col, P_HAT, M_CLOTH);
  if (CROWN_HATS.has(o.hat)) {
    // 모자 아래 머리카락(정수리 · 묶음)은 지운다 — 옆머리 · 뒷머리는 남는다
    for (let y = 0; y <= 11 + b; y++) for (let x = 0; x < N; x++) if (cv.pid(x, y) === P_HAIR) cv.clear(x, y);
  }
  const dome = (y0: number, y1: number, rx: number): void => {
    for (let y = y0; y <= y1; y++) {
      const v = (y + 0.5 - y1 - 0.5) / (y1 - y0 + 1);
      const hw = rx * Math.sqrt(Math.max(0, 1 - v * v));
      for (let x = Math.round(cx - hw); x < Math.round(cx + hw); x++) {
        const u = (x + 0.5 - cx) / Math.max(1, hw);
        put(x, y, clothTone(p, -u * 0.9 - v * 0.5 - 0.1));
      }
    }
  };
  if (o.hat === 'cap') {
    dome(5, 12, 9.4);
    if (view === 'front') {
      for (let x = 23; x <= 40; x++) put(x, 13, x < 26 ? p.L : x > 37 ? p.D : p.N);               // 챙 — 보는 쪽으로 나온 띠
      for (let x = 24; x <= 39; x++) put(x, 14, p.D);
      for (let x = 25; x <= 38; x++) cv.set(x, 15 + b, s.d, P_HEAD, M_SKIN);                      // 챙 그늘
      put(31, 9, p.H); put(32, 9, p.H); put(31, 10, p.L);                                         // 마크
    } else if (view === 'side') {
      for (let x = 19; x <= 30; x++) { put(x, 12, x < 22 ? p.L : p.N); put(x, 13, p.D); }
    } else {
      for (let x = 30; x <= 33; x++) put(x, 12, s.c);
      put(29, 11, p.D); put(34, 11, p.D);
    }
  } else if (o.hat === 'beanie') {
    dome(5, 13, 9.6);
    for (let y = 11; y <= 13; y++) for (let x = Math.round(cx - 9.6); x < Math.round(cx + 9.6); x++) put(x, y, (x % 2 === 0) ? p.L : p.N);   // 접은 단 골지
    for (let x = Math.round(cx - 9.6); x < Math.round(cx + 9.6); x++) put(x, 13, p.D);
  } else if (o.hat === 'sun') {
    // 챙 넓은 모자 — 챙 타원 먼저, 위에 모자 몸통
    for (let y = 9; y <= 15; y++) for (let x = Math.round(cx - 14); x < Math.round(cx + 14); x++) {
      const u = (x + 0.5 - cx) / 14, v = (y + 0.5 - 12.4) / 3.4;
      if (u * u + v * v > 1) continue;
      put(x, y, clothTone(p, -u * 0.7 - v * 0.6 + 0.1));
    }
    dome(5, 11, 7.2);
    for (let x = Math.round(cx - 7.2); x < Math.round(cx + 7.2); x++) put(x, 10, mix(p.D, 0xa04040, 0.4));   // 띠
  } else if (o.hat === 'bandana' || o.hat === 'headband') {
    for (let y = 10; y <= 12; y++) for (let x = 0; x < N; x++) {
      const pid = cv.pid(x, y + b);
      if (pid !== P_HAIR && pid !== P_HEAD) continue;
      put(x - lx, y, clothTone(p, y === 10 ? 0.4 : y === 12 ? -0.5 : 0) );
    }
    if (view !== 'front') { const kx = view === 'side' ? 41 : 33; put(kx, 12, p.N); put(kx + 1, 13, p.D); put(kx + 1, 14, p.N); put(kx + 2, 15, p.D); }
    if (view === 'front') { put(29, 11, p.H); put(35, 11, p.H); }
  } else {
    // 챙 모자(위가 트인) — 이마 띠 + 챙
    for (let x = Math.round(cx - 9); x < Math.round(cx + 9); x++) { put(x, 11, p.L); put(x, 12, p.N); }
    if (view === 'front') { for (let x = 24; x <= 39; x++) { put(x, 13, p.N); put(x, 14, p.D); } for (let x = 25; x <= 38; x++) cv.set(x, 15 + b, s.d, P_HEAD, M_SKIN); }
    else if (view === 'side') for (let x = 19; x <= 30; x++) { put(x, 12, p.L); put(x, 13, p.D); }
  }
}

// ─────────────────────────────────────────────────────────────
// 든 것 · 낚싯대
// ─────────────────────────────────────────────────────────────

/** 굵기 있는 선(1 ~ 2칸) — 낚싯대 · 자루 */
function stroke(cv: Canvas, a: Pt, b: Pt, bend: number, w0: number, w1: number, colAt: (t: number) => Rgb, pid: number): void {
  const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 2) + 2;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const k = Math.sin(t * Math.PI * 0.5) * t;                                 // 끝으로 갈수록 휜다(아래로)
    const x = a[0] + (b[0] - a[0]) * t;
    const y = a[1] + (b[1] - a[1]) * t + bend * k;
    const w = w0 + (w1 - w0) * t;
    const col = colAt(t);
    cv.set(x, y, col, pid, M_HELD);
    if (w > 1.2) cv.set(x + 0.6, y + 0.6, mix(col, INK, 0.25), pid, M_HELD);
  }
}

const ROD = 0x2b2f3a, ROD_HI = 0x6a7486, ROD_TIP = 0xe6dcc4, GRIP = 0x6a4a32, REEL = 0xb8bec8;

function drawRod(c: Ctx): void {
  const r = c.pose.rod;
  if (!r) return;
  const { cv } = c;
  stroke(cv, r.butt, r.tip, r.bend, 2, 1, (t) => (t < 0.16 ? GRIP : t > 0.9 ? ROD_TIP : (Math.floor(t * 40) % 7 === 0 ? ROD_HI : ROD)), P_HELD);
  // 릴 — 손잡이 위 둥근 몸
  const rx = r.butt[0] + (r.tip[0] - r.butt[0]) * 0.12, ry = r.butt[1] + (r.tip[1] - r.butt[1]) * 0.12 + 1.6;
  disc(cv, rx, ry, 1.8, 1.6, (lv) => (lv > 0.3 ? 0xe4e8ee : lv > -0.3 ? REEL : 0x6a707c), P_HELD, M_HELD);
}

function drawHeld(c: Ctx): void {
  const { cv, cfg, view, pose, frame } = c;
  const k = cfg.outfit.held;
  if (k === 'none' || frame >= 9) return;
  const hand = pose.armA.c;
  const wood = clothPal(0x8a6340);
  const fwd = view === 'side' ? -1 : view === 'front' ? -0.4 : 0.4;
  if (k === 'rod' || k === 'gaff') {
    const len = k === 'rod' ? 30 : 18;
    const tip: Pt = [hand[0] + fwd * len * 0.55, hand[1] - len];
    const butt: Pt = [hand[0] - fwd * 2, hand[1] + 3];
    if (k === 'rod') stroke(cv, butt, tip, 0.6, 2, 1, (t) => (t < 0.14 ? GRIP : t > 0.9 ? ROD_TIP : ROD), P_HELD);
    else {
      stroke(cv, butt, tip, 0, 2, 2, (t) => (t > 0.92 ? 0xb9bcc0 : t % 0.2 < 0.03 ? wood.D : wood.N), P_HELD);
      cv.set(tip[0] + fwd * 2, tip[1], 0xb9bcc0, P_HELD, M_HELD); cv.set(tip[0] + fwd * 2, tip[1] + 1, 0xb9bcc0, P_HELD, M_HELD); cv.set(tip[0] + fwd, tip[1] + 2, 0xb9bcc0, P_HELD, M_HELD);
    }
  } else if (k === 'net') {
    // 뜰채 — 얼굴을 가리지 않게 몸 바깥(정면 · 뒤 = 보는 쪽 왼쪽 · 옆 = 등 뒤)으로 기울여 든다
    const out = view === 'side' ? 1 : -1;
    const top: Pt = view === 'side' ? [hand[0] + 15, hand[1] - 9] : [hand[0] + out * 9, hand[1] - 16];
    stroke(cv, [hand[0], hand[1] + 3], top, 0, 2, 1, () => wood.N, P_HELD);
    const mesh = clothPal(0x9a9ea6);
    disc(cv, top[0], top[1] - 4, 4.4, 4.2, (_lv, ux, uy) => (ux * ux + uy * uy > 0.6 ? mesh.D : (Math.round((ux + 1) * 4) + Math.round((uy + 1) * 4)) % 2 === 0 ? mesh.L : null), P_HELD, M_HELD);
  } else if (k === 'can') {
    const tin = clothPal(0x4f9a5a);
    for (let y = -2; y <= 3; y++) for (let x = -2; x <= 2; x++) cv.set(hand[0] + x + fwd, hand[1] + y, y === -2 ? tin.L : x === 2 ? tin.D : y === 3 ? tin.D : tin.N, P_HELD, M_HELD);
    cv.set(hand[0] + fwd, hand[1] - 3, 0xcfd4da, P_HELD, M_HELD);
  } else if (k === 'crate' && view !== 'back') {
    const box = clothPal(0x8a6340);
    const x0 = view === 'side' ? 21 : 25, x1 = view === 'side' ? 30 : 38, y0 = 33 + pose.bob, y1 = 41 + pose.bob;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const edge = x === x0 || x === x1 || y === y0 || y === y1;
      cv.set(x, y, edge ? box.D : y === y0 + 1 ? box.L : (y - y0) % 3 === 0 ? box.D : box.N, P_HELD, M_CLOTH);
    }
    // 상자 위로 손가락
    disc(cv, x0 + 1.5, y0 + 3, 1.6, 1.6, (lv) => skinTone(c.s, lv), P_HELD, M_SKIN);
    disc(cv, x1 - 0.5, y0 + 3, 1.6, 1.6, (lv) => skinTone(c.s, lv - 0.3), P_HELD, M_SKIN);
  }
}

// ─────────────────────────────────────────────────────────────
// 조립 — 안쪽 선 · 바깥 테두리
// ─────────────────────────────────────────────────────────────

function finish(cv: Canvas, s: SkinPal, hp: HairPal): Int32Array {
  const out = new Int32Array(cv.c);
  // ① 안쪽 선 — 위 무리가 아래 무리와 맞닿은 가장자리를 한 단 짙게(든 것 · 같은 무리 제외)
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x;
    const pid = cv.p[i];
    if (pid === 0 || pid === P_HELD) continue;
    let lower = false;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const q = cv.pid(x + dx, y + dy);
      if (q !== 0 && q < pid && q !== P_HELD) {
        // 목 위의 머리(턱) · 몸통 위의 목은 턱 · 목선만 — 옆으로 닿은 것은 선을 긋지 않는다
        if ((pid === P_HEAD && q === P_NECK) && dy !== 1) continue;
        if (pid === P_NECK && q === P_TORSO) continue;
        lower = true; break;
      }
    }
    if (!lower) continue;
    const m = cv.m[i];
    out[i] = m === M_SKIN ? s.inkIn : m === M_HAIR ? hp.J : mix(cv.c[i], INK, 0.42);
  }
  // ② 바깥 테두리 — 빈 칸 중 그림에 닿은 칸
  const res = new Int32Array(out);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x;
    if (cv.c[i] >= 0) continue;
    let pick = -1;
    for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0], [0, 1]] as const) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
      const j = ny * N + nx;
      if (cv.c[j] < 0 || cv.m[j] === M_HELD) continue;
      if (pick < 0 || (cv.m[pick] === M_HAIR && cv.m[j] !== M_HAIR)) pick = j;
    }
    if (pick < 0) continue;
    const m = cv.m[pick];
    res[i] = m === M_SKIN ? s.ink : m === M_HAIR ? mix(hp.J, INK, 0.5) : mix(cv.c[pick], INK, 0.72);
  }
  return res;
}

function viewOf(dir: CharDir): View {
  return dir === 'down' ? 'front' : dir === 'up' ? 'back' : 'side';
}

// ─────────────────────────────────────────────────────────────
// 공개 API
// ─────────────────────────────────────────────────────────────

/** 셀 1장 래스터 (RGBA · 길이 64*64*4) */
export function renderCharCell(dir: CharDir, frame: CharFrame, cfg: CharConfig): Uint8ClampedArray {
  const view = viewOf(dir);
  const s = skinPal(cfg.look);
  const pose = poseOf(view, frame, cfg);
  const cv = new Canvas();
  const c: Ctx = { cv, view, cfg, s, pose, frame };
  const sideView = view === 'side';
  const shiftArm = (l: Limb): Limb => ({ a: [l.a[0] + (sideView ? pose.lean : 0), l.a[1] + pose.bob], b: [l.b[0] + (sideView ? pose.lean * 0.6 : 0), l.b[1] + pose.bob], c: [l.c[0] + (sideView ? pose.lean * 0.4 : 0), l.c[1] + (frame >= 10 ? 0 : pose.bob)] });
  const armA = shiftArm(pose.armA), armB = shiftArm(pose.armB);
  c.pose = { ...pose, armA, armB };
  // 뒤로 젖힌 팔(낚시 젖히기 · 뒤에서 본 던지기)은 머리 뒤로 간다
  drawHairBack(c);
  if (sideView) {
    drawLeg(c, pose.legB, P_FAR_LEG, true);
    drawArm(c, armB, P_FAR_ARM, true);
    drawLeg(c, pose.legA, P_LEG_A, false);
    drawTorso(c);
    if (frame === 11) drawRod(c);
    drawArm(c, armA, P_ARM_A, false);
  } else {
    drawLeg(c, pose.legA, P_LEG_A, false);
    drawLeg(c, pose.legB, P_LEG_B, false);
    drawTorso(c);
    if (view === 'back' && frame >= 10) drawRod(c);
    drawArm(c, armA, P_ARM_A, false); drawArm(c, armB, P_ARM_B, false);
  }
  drawHead(c);
  drawHair(c);
  drawHat(c);
  if (!(view === 'back' && frame >= 10) && !(sideView && frame === 11)) drawRod(c);
  drawHeld(c);
  // 앞머리가 이마에 드리운 그늘 — 머리카락 바로 아래 얼굴 칸 한 줄
  if (view === 'front') {
    for (let x = 22; x < 42; x++) for (let y = 9; y < 24; y++) {
      if (cv.pid(x, y) === P_HAIR && cv.pid(x, y + 1) === P_HEAD && cv.m[(y + 1) * N + x] === M_SKIN) {
        const cur = cv.get(x, y + 1);
        if (cur === s.a || cur === s.hi || cur === s.b) cv.set(x, y + 1, s.c, P_HEAD, M_SKIN);
      }
    }
  }
  const px = finish(cv, s, hairPal(cfg.look.hair));
  const rgba = new Uint8ClampedArray(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const col = px[y * N + (dir === 'right' ? N - 1 - x : x)];   // 오른쪽 = 왼쪽 그림의 좌우 뒤집기
    if (col < 0) continue;
    const o = (y * N + x) * 4;
    rgba[o] = (col >> 16) & 255; rgba[o + 1] = (col >> 8) & 255; rgba[o + 2] = col & 255; rgba[o + 3] = 255;
  }
  return rgba;
}

/** 시트 1장 (열 = 프레임 15 · 행 = 방향 4) → 960 x 256 */
export function renderCharSheet(cfg: CharConfig): { w: number; h: number; data: Uint8ClampedArray } {
  const w = CHAR_CELL * CHAR_FRAMES.length;
  const h = CHAR_CELL * CHAR_DIRS.length;
  const out = new Uint8ClampedArray(w * h * 4);
  CHAR_DIRS.forEach((d, r) => {
    CHAR_FRAMES.forEach((f, c) => {
      const cell = renderCharCell(d, f, cfg);
      for (let y = 0; y < CHAR_CELL; y++) {
        const src = y * CHAR_CELL * 4;
        const dst = ((r * CHAR_CELL + y) * w + c * CHAR_CELL) * 4;
        out.set(cell.subarray(src, src + CHAR_CELL * 4), dst);
      }
    });
  });
  return { w, h, data: out };
}

/** 설정 → 캐시 키 (텍스처 재사용 판정용) — 345차 그림 판(`v345`)을 앞에 붙인다 */
export function charCfgKey(cfg: CharConfig): string {
  const l = cfg.look; const o = cfg.outfit;
  return [
    'v345', l.sex, l.skin, l.hair, l.hairStyle, l.faceShape, l.eye, l.pupil ?? 'small', l.mouth, l.blush ? 1 : 0, l.brow, l.beard,
    o.shirt, o.shirtColor, o.pants, o.pantsColor, o.shoes, o.shoesColor,
    o.hat, o.hatColor, o.outer, o.outerColor, o.gloves ? 1 : 0, o.glovesColor,
    o.pack ? 1 : 0, o.packColor, o.held, l.vox ? JSON.stringify(l.vox) : '',
    // 373 C(2) 허리에 찬 것 — 있을 때만 붙인다(옛 키 그대로)
    ...(o.waistL || o.waistR ? [`w${o.waistL ?? '-'}${o.waistR ?? '-'}`] : []),
  ].join('_');
}

export function makeCharConfig(look: Partial<CharAppearance>, outfit?: Partial<CharOutfit>): CharConfig {
  const base = defaultAppearance(look.sex ?? 'm');
  return {
    look: { ...base, ...look },
    outfit: { ...bareOutfit(), ...(outfit ?? {}) },
  };
}
