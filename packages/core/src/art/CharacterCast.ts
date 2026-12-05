/**
 * @file CharacterCast.ts
 * @description 스토리 인물 45인 외형 캐스팅 (138차 · 254차 +2 · 286차 +2)
 *
 * 구 배선은 **NPC 텍스처 5장으로 38인을 돌려막았다**(탁만수 = 강두철 = `npc_grandfather`,
 * 도현수 = 배누리 = `npc_tourist_f`). 한 화면에 같은 얼굴이 둘 서 있었다.
 *
 * 여기서는 인물마다 **성별·연령·역할**만 표로 두고, 나머지(피부·머리색·머리모양·눈·입)는
 * **id 해시로 결정적 분화**한다 — 38인이 전부 다르면서도 팔레트는 한 벌로 묶인다.
 * 손으로 바꾸고 싶은 인물은 `CAST_OVERRIDE`에 한 줄만 적으면 된다.
 *
 * 331차 — 눈동자 크기(330의 `pupil`)를 인물에게도 준다(사용자 지시 「마을 인물들에게도 큰 눈동자 적용 … 왠만하면 초상화 느낌에 맞게」).
 * 이야기 인물은 그림 얼굴 초상을 보고 정한 표(`CAST_LARGE_PUPIL` — 눈이 크고 둥글게 그려진 사람), 표에 없는 사람은 나이 + 해시 규칙이다.
 * 새 특징을 **쓰지 않던 해시 자리**에서 뽑으므로 기존 인물의 다른 생김새(피부 · 머리 · 눈 색 · 옷)는 그대로다.
 *
 * ⚠ 결정적(deterministic)이어야 한다 — 세이브에 외형을 저장하지 않고 id로 매번 재생성하므로,
 *   해시 규칙을 바꾸면 **기존 세이브의 NPC 얼굴이 전부 바뀐다**. 규칙 변경은 차수 기록 대상.
 */

import {
  FACE_SHAPES,
  type CharAppearance, type CharConfig, type CharOutfit, type CharSex, type HairStyle,
  type MouthStyle, type PupilSize, HAIR_COLORS, CLOTH_COLORS, bareOutfit,
} from './CharacterArt.js';

export type CharAge = 'child' | 'teen' | 'young' | 'mid' | 'elder';
export type CharRole =
  | 'vendor' | 'official' | 'captain' | 'artisan' | 'student' | 'streamer'
  | 'office' | 'keeper' | 'drifter' | 'worker' | 'camper' | 'crew'
  | 'musician' | 'cook' | 'writer' | 'collector' | 'expert' | 'angler';

export interface CastTrait { sex: CharSex; age: CharAge; role: CharRole }

/** 인물 표 — 나이·역할은 `StoryArcs`의 roleKo에서 그대로 옮겼다 */
export const CAST_TRAITS: Record<string, CastTrait> = {
  okseon: { sex: 'f', age: 'elder', role: 'vendor' },
  hyeonsu: { sex: 'm', age: 'young', role: 'angler' },
  coop: { sex: 'm', age: 'mid', role: 'official' },
  baram: { sex: 'm', age: 'mid', role: 'drifter' },
  tak_mansu: { sex: 'm', age: 'elder', role: 'artisan' },
  tak_saebyeok: { sex: 'm', age: 'child', role: 'student' },
  kang_ducheol: { sex: 'm', age: 'elder', role: 'official' },
  bae_nuri: { sex: 'f', age: 'teen', role: 'student' },
  ha_sua: { sex: 'f', age: 'teen', role: 'student' },
  mo_jinju: { sex: 'f', age: 'teen', role: 'expert' },
  seo_harin: { sex: 'f', age: 'young', role: 'streamer' },
  na_gibeom: { sex: 'm', age: 'young', role: 'expert' },
  go_hosu: { sex: 'm', age: 'young', role: 'student' },
  mo_taejo: { sex: 'm', age: 'young', role: 'angler' },
  baek_haneul: { sex: 'm', age: 'young', role: 'student' },
  yeo_gangsan: { sex: 'm', age: 'mid', role: 'expert' },
  jim_kang: { sex: 'm', age: 'mid', role: 'collector' },
  go_manseok: { sex: 'm', age: 'elder', role: 'captain' },
  go_haena: { sex: 'f', age: 'young', role: 'crew' },
  lee_suyeon: { sex: 'f', age: 'teen', role: 'cook' },
  han_bom: { sex: 'f', age: 'teen', role: 'cook' },
  namgung_hyeon: { sex: 'm', age: 'elder', role: 'worker' },
  chae_geumja: { sex: 'f', age: 'young', role: 'captain' },
  chae_pado: { sex: 'm', age: 'young', role: 'crew' },
  oh_gayun: { sex: 'f', age: 'young', role: 'office' },
  jeong_umi: { sex: 'f', age: 'mid', role: 'camper' },
  song_gibaek: { sex: 'm', age: 'elder', role: 'keeper' },
  ma_gamgi: { sex: 'm', age: 'mid', role: 'writer' },
  oh_serin: { sex: 'f', age: 'young', role: 'angler' },
  mara: { sex: 'f', age: 'young', role: 'office' },
  yu_ria: { sex: 'f', age: 'mid', role: 'streamer' },
  oh_sera: { sex: 'f', age: 'mid', role: 'office' },
  yeon_taeo: { sex: 'm', age: 'young', role: 'expert' },
  seok_dokgu: { sex: 'm', age: 'child', role: 'student' },
  seok_daeyang: { sex: 'm', age: 'elder', role: 'keeper' },
  dan_cheolho: { sex: 'm', age: 'mid', role: 'office' },
  ha_minji: { sex: 'f', age: 'young', role: 'musician' },
  // 138차 증설 4인
  yu_harang: { sex: 'f', age: 'young', role: 'streamer' },
  oh_sechan: { sex: 'm', age: 'mid', role: 'official' },
  ha_nui: { sex: 'f', age: 'mid', role: 'artisan' },
  chae_surim: { sex: 'f', age: 'mid', role: 'expert' },
  // 254차 — N24 건너편 가게(찌 가게 두 집)
  mun_pilgu: { sex: 'm', age: 'elder', role: 'artisan' },
  cha_yeongbae: { sex: 'm', age: 'mid', role: 'vendor' },
  // 286차 — N01-5 「해녀의 딸」(서귀포 해녀 모녀)
  bu_sundeok: { sex: 'f', age: 'mid', role: 'worker' },
  kang_haesol: { sex: 'f', age: 'young', role: 'worker' },
};

/** 손으로 굳힌 외형 (해시 결과를 덮어쓴다) */
export const CAST_OVERRIDE: Record<string, Partial<CharAppearance> & { outfit?: Partial<CharOutfit> }> = {
  // 267차 사용자 지시 「정옥선은 할머니라 흰머리 장발, 모자」 — 장발 · 백발 · 약간 그을린 피부(해시값 4 = 가장 짙은 피부는 초상에서 다른 인종으로 읽혔고, 3도 너무 짙었다)
  okseon: { hairStyle: 'long', hair: 7, skin: 2, outfit: { hat: 'bandana', hatColor: 0xece6da, hatStripe: 0xc4553f } },   // 359 초상 — 흰 두건 · 붉은 줄
  tak_mansu: { hair: 7, beard: 7, beardStyle: 'full', outfit: { hat: 'sun', hatColor: 0xd1a72f } },
  kang_ducheol: { hair: 6, beard: 6, beardStyle: 'short', outfit: { hat: 'cap', hatColor: 0x3d5a80 } },
  go_manseok: { hair: 7, beard: 7, outfit: { hat: 'beanie', hatColor: 0x5b6637 } },
  hyeonsu: { hair: 0, hairStyle: 'short', mouth: 'neutral', blush: false, outfit: { shirt: 'shirt', shirtColor: 0xc4553f, held: 'rod' } },
  bae_nuri: { hairStyle: 'pony', hair: 3 },
  seo_harin: { hairStyle: 'long', hair: 5, outfit: { hat: 'visor', hatColor: 0xd1a72f } },
  baram: { hairStyle: 'long', hair: 1, beard: 1, outfit: { hat: 'headband', hatColor: 0x5b6637 } },   // 359 초상 — 이마에만 두른 머리띠
  yu_harang: { hairStyle: 'pony', hair: 9, outfit: { hat: 'visor', hatColor: 0xc4553f, shirt: 'tee', shirtColor: 0x2f8377 } },
  oh_sechan: { hair: 0, beard: 0, beardStyle: 'short', outfit: { hat: 'cap', hatColor: 0x2f8377, outer: 'vest', outerColor: 0xd1a72f } },
  ha_nui: { hairStyle: 'braid', hair: 2, outfit: { outer: 'apron', outerColor: 0x8a6340 } },
  chae_surim: { hairStyle: 'bob', hair: 0, outfit: { shirt: 'shirt', shirtColor: 0xe8e2d4, outer: 'jacket', outerColor: 0x9a9ea6 } },
  // 254차 — 문필구는 흰머리 · 돋보기 대신 작업 앞치마, 차영배는 검은 머리 · 조끼(두 사람이 한눈에 갈리게)
  mun_pilgu: { hair: 7, beard: 6, beardStyle: 'short', outfit: { hat: 'beanie', hatColor: 0x8a6340, outer: 'apron', outerColor: 0x5b6637 } },
  cha_yeongbae: { hair: 0, hairStyle: 'short', beard: 0, beardStyle: 'short', outfit: { outer: 'vest', outerColor: 0x3d5a80 } },
  // 359 — 그림 초상에 맞춘 수염(초상 = 정본): 마감기는 짙은 짧은 수염
  ma_gamgi: { beard: 0, beardStyle: 'short' },
  // 286차 — 해녀 어머니는 볕에 그은 피부 · 희끗한 단발 · 물수건 두건, 딸은 검은 묶음 머리 · 후드(물가 일옷)
  bu_sundeok: { hairStyle: 'bob', hair: 6, skin: 2, outfit: { hat: 'bandana', hatColor: 0x2f8377, shirt: 'knit', shirtColor: 0x4a4550 } },
  kang_haesol: { hairStyle: 'pony', hair: 0, outfit: { shirt: 'hoodie', shirtColor: 0x3d5a80, shoes: 'rubber', shoesColor: 0x4a4550 } },
};

/**
 * 331차 — 눈동자가 큰 이야기 인물(23 / 45). 그림 얼굴 초상(`public/faces/<id>.png`)에서 눈이 크고 둥글게, 눈동자가 눈을 가득 채워 그려진 사람이다.
 * 여기 없는 인물은 「작게」다 — 초상의 눈이 가늘거나(어르신 · 웃는 눈 · 반쯤 감은 눈) 날카로운 사람(도현수 · 채파도 · 모태조).
 * 초상을 다시 그리면 이 표도 같이 본다. 한 사람만 바꾸려면 `CAST_OVERRIDE`에 `pupil`을 적어도 된다(그쪽이 이긴다).
 */
export const CAST_LARGE_PUPIL: ReadonlySet<string> = new Set([
  // 아이 · 청소년
  'tak_saebyeok', 'seok_dokgu', 'bae_nuri', 'ha_sua', 'mo_jinju', 'lee_suyeon', 'han_bom',
  // 젊은이
  'seo_harin', 'na_gibeom', 'baek_haneul', 'go_haena', 'chae_geumja', 'oh_serin', 'mara', 'yeon_taeo', 'ha_minji', 'yu_harang', 'kang_haesol',
  // 중년
  'jeong_umi', 'yu_ria', 'oh_sera', 'ha_nui', 'chae_surim',
]);

/**
 * 331차 — 인물의 눈동자 크기.
 * 이야기 인물 = 초상을 보고 정한 표. 표에 없는 사람(마을 사람 · 지나가는 사람 · 가게 점원 — 초상이 없다)은 초상에서 본 경향을 따른다:
 * 아이 · 청소년은 크게, 젊은이는 셋 중 둘, 중년은 셋 중 하나, 어르신은 작게. 해시는 다른 특징이 쓰지 않는 자리(15)에서 읽는다.
 */
function pupilOf(npcId: string, age: CharAge, h: number): PupilSize {
  if (CAST_TRAITS[npcId]) return CAST_LARGE_PUPIL.has(npcId) ? 'large' : 'small';
  const r = (h >>> 15) % 3;
  if (age === 'child' || age === 'teen') return 'large';
  if (age === 'young') return r < 2 ? 'large' : 'small';
  if (age === 'mid') return r === 0 ? 'large' : 'small';
  return 'small';
}

// ── 결정적 해시 ─────────────────────────────────────────────
function hash32(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h >>> 0;
}
function pick<T>(arr: readonly T[], h: number, salt: number): T {
  return arr[(h >>> salt) % arr.length];
}

const HAIR_BY_AGE: Record<CharAge, number[]> = {
  child: [0, 1, 2], teen: [0, 1, 2, 3, 4, 9], young: [0, 1, 2, 3, 4, 5, 9],
  mid: [0, 1, 2, 5, 6], elder: [6, 7, 8],
};
/** 358 — 나이대 → 대표 나이(살) */
export const CAST_AGE_YEARS: Record<CharAge, number> = { child: 9, teen: 15, young: 27, mid: 45, elder: 70 };
const STYLE_M: HairStyle[] = ['short', 'buzz', 'curly', 'short', 'topknot'];
const STYLE_F: HairStyle[] = ['bob', 'pony', 'long', 'braid', 'curly'];
const MOUTHS: MouthStyle[] = ['smile', 'neutral', 'small', 'smile'];

/** 역할 → 복장 원형 */
function outfitOfRole(role: CharRole, h: number, sex: CharSex): CharOutfit {
  const c1 = pick(CLOTH_COLORS, h, 3);
  const c2 = pick(CLOTH_COLORS, h, 11);
  const o: CharOutfit = {
    ...bareOutfit(),
    shirt: 'tee', shirtColor: c1,
    pants: sex === 'f' && (h & 8) ? 'skirt' : 'jeans', pantsColor: c2,
    shoes: 'sneakers', shoesColor: pick(CLOTH_COLORS, h, 17),
  };
  switch (role) {
    case 'vendor': return { ...o, outer: 'apron', outerColor: 0xe8e2d4, shoes: 'rubber', shoesColor: 0x4a4550 };
    case 'cook': return { ...o, outer: 'apron', outerColor: 0xe8e2d4 };
    case 'official': return { ...o, shirt: 'shirt', outer: 'jacket', outerColor: 0x3d5a80, hat: 'cap', hatColor: 0x2f3f5c, shoes: 'boots' };
    case 'captain': return { ...o, shirt: 'knit', outer: 'jacket', outerColor: 0x2a3f5c, hat: 'cap', hatColor: 0x1a2740, shoes: 'rubber', pants: 'waders', pantsColor: 0x5b6637 };
    case 'crew': return { ...o, hat: 'cap', hatColor: c1, outer: 'vest', outerColor: 0xc47430, shoes: 'rubber' };
    case 'artisan': return { ...o, outer: 'vest', outerColor: 0x5e4228, hat: 'bandana', hatColor: 0x8a5a3c };
    case 'keeper': return { ...o, shirt: 'knit', hat: 'beanie', hatColor: c2, shoes: 'boots' };
    case 'worker': return { ...o, shirt: 'hoodie', hat: 'cap', hatColor: 0x4a4550, shoes: 'boots' };
    case 'drifter': return { ...o, shirt: 'knit', outer: 'vest', outerColor: 0x5b6637, hat: 'bandana', hatColor: 0xc4553f, pack: true, shoes: 'boots' };
    case 'streamer': return { ...o, shirt: 'tee', shirtColor: 0xd1a72f, hat: 'visor', hatColor: c2 };
    case 'office': return { ...o, shirt: 'shirt', shirtColor: 0xe8e2d4, pants: 'jeans', pantsColor: 0x4a4550 };
    case 'camper': return { ...o, shirt: 'knit', hat: 'beanie', hatColor: c1, pack: true, shoes: 'boots' };
    case 'musician': return { ...o, shirt: 'knit', shirtColor: c2 };
    case 'writer': return { ...o, shirt: 'hoodie', shirtColor: 0x8d8f9a };
    case 'collector': return { ...o, outer: 'jacket', outerColor: 0x4a4550, shoes: 'boots' };
    case 'expert': return { ...o, shirt: 'shirt', outer: 'vest', outerColor: 0x5b6637, shoes: 'boots', held: 'rod' };
    case 'angler': return { ...o, outer: 'vest', outerColor: 0xc47430, hat: 'cap', hatColor: c2, shoes: 'rubber' };
    case 'student': default: return { ...o, shirt: (h & 4) ? 'hoodie' : 'tee', pants: (h & 2) ? 'shorts' : o.pants };
  }
}

/** 해시 → 얼굴 · 머리(인물 · 그림 묶음 공용) */
function castLook(key: string, t: CastTrait, h: number): CharAppearance {
  const hairPool = HAIR_BY_AGE[t.age];
  return {
    sex: t.sex,
    skin: (h >>> 7) % 5,
    hair: hairPool[(h >>> 13) % hairPool.length],
    hairStyle: t.sex === 'f' ? pick(STYLE_F, h, 19) : pick(STYLE_M, h, 19),
    faceShape: pick(FACE_SHAPES, h, 27),
    eye: (h >>> 23) % 6,
    pupil: pupilOf(key, t.age, h),
    mouth: pick(MOUTHS, h, 9),
    blush: t.age === 'child' || t.age === 'teen' || ((h >>> 3) & 1) === 1,
    brow: t.sex === 'm' ? 0.8 : 0.45,
    beard: t.sex === 'm' && (t.age === 'elder' || (t.age === 'mid' && ((h >>> 21) & 1) === 1))
      ? (t.age === 'elder' ? 7 : 1) : -1,
  };
}

// ── 358 이름 없는 사람의 그림 묶음 ─────────────────────────────
//
// 사용자 결정(351): 이야기 인물은 한 명씩 그림 파일, 가게 주인 · 행인은 「나이 · 성별별 수십 벌을 id로 골라 입힌다」.
// 복셀 그림은 한 명에 7초쯤 굽는다 — 가게 · 행인 수천 명을 다 굽지 않고, 차림 원형 여덟 × 나이대 × 생김새 몇 벌만 미리 굽는다.
// 옷 색은 그릴 때 바꾸므로(팔레트 교체) 같은 벌을 입은 두 사람도 옷 색은 다르다.
// ⚠ 이름 없는 사람의 얼굴 · 머리는 이 묶음에서 온다(358 전에는 id 해시 — 얼굴이 바뀌었다).

/** 차림 원형 — 장소 · 직업(사용자 결정 「어시장 = 장화 · 앞치마 · 방파제 = 낚시 조끼 · 모자 · 관광지 = 배낭」) */
export type CastArch = 'market' | 'angler' | 'captain' | 'tourist' | 'plain' | 'office' | 'worker' | 'jacket';
export type CastBand = 'child' | 'teen' | 'adult' | 'elder';
const ROLE_ARCH: Record<CharRole, CastArch> = {
  vendor: 'market', cook: 'market', official: 'jacket', captain: 'captain', crew: 'angler', artisan: 'worker',
  keeper: 'worker', worker: 'worker', drifter: 'tourist', streamer: 'plain', office: 'office', camper: 'tourist',
  musician: 'plain', writer: 'plain', collector: 'jacket', expert: 'angler', angler: 'angler', student: 'plain',
};
/** 나이대마다 그리는 원형(없는 원형은 그 나이대의 첫 원형으로) · 생김새 벌 수 */
export const CAST_BANK: Record<CastBand, { arches: CastArch[]; variants: number }> = {
  adult: { arches: ['market', 'angler', 'captain', 'tourist', 'plain', 'office', 'worker', 'jacket'], variants: 3 },
  elder: { arches: ['market', 'angler', 'captain', 'worker', 'plain', 'jacket'], variants: 2 },
  teen: { arches: ['plain', 'tourist', 'worker', 'market'], variants: 2 },
  child: { arches: ['plain', 'tourist'], variants: 2 },
};
const bandOf = (a: CharAge): CastBand => (a === 'young' || a === 'mid' ? 'adult' : a);
/** 이름 없는 사람의 id인가(가게 · 행인 · 엑스트라 · 현장 인물 · 가게 안 사람) — 이야기 인물 id에는 `:` · 접두가 없다 */
export function isAnonymousCastId(id: string): boolean {
  return !CAST_TRAITS[id] && (/^(poi_|amb_|extra:|trigger:)/.test(id) || id.includes(':'));
}
/** 원형 → 옷 종류(색은 `colors`에서) — v = 생김새 벌 번호(평상복 · 사무복의 둘째 벌은 후드 · 치마) */
function archOutfit(arch: CastArch, sex: CharSex, v: number, band: CastBand, h: number): CharOutfit {
  const c = (salt: number) => pick(CLOTH_COLORS, h, salt);
  const o: CharOutfit = { ...bareOutfit(), shirt: 'tee', shirtColor: c(3), pants: 'jeans', pantsColor: c(11), shoes: 'sneakers', shoesColor: c(17) };
  switch (arch) {
    case 'market': return { ...o, outer: 'apron', outerColor: 0xe8e2d4, shoes: 'rubber', shoesColor: 0x4a4550, hat: v === 1 ? 'bandana' : 'none', hatColor: c(5) };
    case 'angler': return { ...o, outer: 'vest', outerColor: (h & 16) ? 0xc47430 : 0x5b6637, hat: 'cap', hatColor: c(7), shoes: 'rubber', shoesColor: 0x4a4550 };
    case 'captain': return { ...o, shirt: 'knit', outer: 'jacket', outerColor: c(21), hat: 'cap', hatColor: 0x1a2740, shoes: 'rubber', shoesColor: 0x36323a, pants: 'waders', pantsColor: 0x5b6637 };
    case 'tourist': return { ...o, shirt: band === 'child' || v === 1 ? 'tee' : 'hoodie', hat: band === 'child' ? 'sun' : 'cap', hatColor: c(7), pack: true, packColor: c(25), shoes: 'boots', pants: band === 'child' ? 'shorts' : 'jeans' };
    case 'plain': return { ...o, shirt: v === 1 ? 'hoodie' : 'tee', pants: sex === 'f' && v === 1 ? 'skirt' : band === 'child' && v === 0 ? 'shorts' : 'jeans' };
    case 'office': return { ...o, shirt: 'shirt', shirtColor: (h & 32) ? 0xe8e2d4 : c(3), pants: sex === 'f' && v === 1 ? 'skirt' : 'jeans', pantsColor: 0x4a4550, shoes: 'boots' };
    case 'worker': return { ...o, shirt: v === 1 ? 'knit' : 'hoodie', hat: v === 1 ? 'beanie' : 'cap', hatColor: c(7), shoes: 'boots', shoesColor: 0x5e4228 };
    case 'jacket': return { ...o, shirt: 'shirt', outer: 'jacket', outerColor: c(21), shoes: 'boots', hat: v === 1 ? 'cap' : 'none', hatColor: 0x2f3f5c };
  }
}
/** 묶음 한 벌의 생김새 — 같은 벌은 누가 입어도 같은 얼굴 · 머리 */
function bankLook(sex: CharSex, band: CastBand, arch: CastArch, v: number): { look: CharAppearance; age: CharAge } {
  const key = `bank358:${sex}:${band}:${arch}:${v}`;
  const h = hash32(key);
  const age: CharAge = band === 'adult' ? (v % 2 === 0 ? 'young' : 'mid') : band;
  const look = castLook(key, { sex, age, role: 'angler' }, h);
  if (age === 'child') { look.brow = 0.2; look.blush = true; }
  return { look, age };
}
/** 묶음에서 한 벌 — 나이대 · 원형 · 벌 번호(옷 색은 `colorKey`의 해시) */
export function castBankConfig(sex: CharSex, band: CastBand, arch: CastArch, v: number, colorKey = ''): CharConfig {
  const { look, age } = bankLook(sex, band, arch, v);
  return { look, outfit: archOutfit(arch, sex, v, band, hash32(colorKey || `bank358:${arch}:${v}`)), age: CAST_AGE_YEARS[age] };
}
/** 묶음 전체(미리 굽는 도구가 쓴다) */
export function castBankConfigs(): CharConfig[] {
  const out: CharConfig[] = [];
  for (const band of Object.keys(CAST_BANK) as CastBand[]) {
    const b = CAST_BANK[band];
    for (const sex of ['m', 'f'] as CharSex[]) for (const arch of b.arches) for (let v = 0; v < b.variants; v++) out.push(castBankConfig(sex, band, arch, v));
  }
  return out;
}

/** 인물 id → 외형. 표에 없으면 id 해시만으로 만든다(엑스트라 NPC 공용). 358 — 이름 없는 사람은 그림 묶음에서 */
export function characterOf(npcId: string, fallback?: Partial<CastTrait>): CharConfig {
  const h = hash32(npcId);
  const t: CastTrait = CAST_TRAITS[npcId] ?? {
    sex: fallback?.sex ?? ((h >>> 1) & 1 ? 'f' : 'm'),
    age: fallback?.age ?? (['young', 'mid', 'teen', 'elder'] as CharAge[])[(h >>> 5) % 4],
    role: fallback?.role ?? 'angler',
  };
  if (isAnonymousCastId(npcId)) {
    const band = bandOf(t.age), b = CAST_BANK[band];
    const want = ROLE_ARCH[t.role] ?? 'plain';
    const arch = b.arches.includes(want) ? want : b.arches[0]!;
    return castBankConfig(t.sex, band, arch, (h >>> 9) % b.variants, npcId);
  }
  const look = castLook(npcId, t, h);
  let outfit = outfitOfRole(t.role, h, t.sex);
  const ov = CAST_OVERRIDE[npcId];
  if (ov) {
    const { outfit: oo, ...lo } = ov;
    Object.assign(look, lo);
    if (oo) outfit = { ...outfit, ...oo };
  }
  // 아이는 체형이 아니라 복장·머리로만 구분한다(스켈레톤은 1종 유지 — 레이어 정합 보장)
  if (t.age === 'child') { look.brow = 0.2; look.blush = true; }
  if (HAIR_COLORS[look.hair] === undefined) look.hair = 0;
  // 358 — 나이대 대표 나이(살). 복셀 그림이 나이 체형(아이 · 청소년 · 노인)을 이 값으로 고른다 — 옛 코드 그림 · 초상은 읽지 않는다
  return { look, outfit, age: CAST_AGE_YEARS[t.age] };
}

/**
 * 359 — 날씨 차림을 고를 때 쓰는 「누구인가」: 이야기 인물인가(표식 보존) · 일하는 사람인가(비 오면 우비 — 어시장 · 낚시 · 배 · 일꾼) · 고정 씨앗.
 */
const WORK_ARCH = new Set<CastArch>(['market', 'angler', 'captain', 'worker']);
export function castWearWho(npcId: string, fallback?: Partial<CastTrait>): { story: boolean; worker: boolean; seed: number } {
  const h = hash32(npcId);
  const t = CAST_TRAITS[npcId];
  const role = t?.role ?? fallback?.role ?? 'angler';
  return { story: !!t, worker: WORK_ARCH.has(ROLE_ARCH[role] ?? 'plain'), seed: h };
}

/** 표에 등재된 전 인물 id */
export function castIds(): string[] { return Object.keys(CAST_TRAITS); }
