/**
 * @file PetDatabase.ts
 * @description 364차 — 반려동물 품종 22(고양이 10 · 강아지 12) — 몸틀 · 무늬 · 체중 · 성장 · 성격 · 들이는 길
 *
 * 사용자 결정(2026-12-06 · `.agents/PET_SPEC.md` §1):
 *  - 고양이 — 치즈 · 고등어 · 턱시도 · 삼색 / 늦게: 러시안블루 · 렉돌 · 스코티시폴드 · 아비시니안 · 벵갈 · 샴
 *  - 강아지 — 진돗개 백구 · 황구 · 웰시코기 · 푸들 · 말티즈 · 포메라니안 · 슈나우저 / 늦게: 비숑 · 치와와 · 골든 리트리버 · 보더콜리 · 핏불테리어
 *  - 늦은 품종은 깊은 이야기에서만 — 소유권 포기 · 구조 · 분양 · 파양(번식장 · 은퇴 활동견).
 *
 * 몸틀은 성체 복셀 칸(1px) — 주인공(키 56px · SD 3등신)에 맞춘 SD 비례(머리가 크다).
 * 체중 · 성체 개월 · 노령 개월은 실제 품종 값(대형견은 늦게 자라고 일찍 늙는다).
 */
import type { PetBreed, PetBreedId, PetSpecies } from '../types/Pets.js';

const CAT_NOSE = 0xe08a8a;
const DOG_NOSE = 0x2a2624;

export const PET_BREEDS: Readonly<Record<PetBreedId, PetBreed>> = {
  // ── 고양이 ──────────────────────────────────────────
  cat_cheese: {
    id: 'cat_cheese', species: 'cat', nameKo: '치즈 고양이', nameEn: 'Orange tabby', size: 'small', adultKg: [3.5, 6.5], adultMonths: 12, seniorMonths: 120,
    body: { length: 22, girth: 11, leg: 7, head: 12, muzzle: 1.5, ear: 'upright', tail: 'long', fur: 0.2 },
    coat: { pattern: 'tabby', base: 0xe39a45, second: 0xb5622a, third: 0xf6e2c2, eye: 0xd8b032, nose: CAT_NOSE },
    temper: { active: 0.2, social: 0.4 }, scent: 0, groom: 1, late: false, routes: ['story', 'shelter'],
    descKo: '골목에서 흔히 만나는 주황 줄무늬 고양이. 넉살 좋고 밥을 잘 먹는다.',
  },
  cat_mackerel: {
    id: 'cat_mackerel', species: 'cat', nameKo: '고등어 고양이', nameEn: 'Mackerel tabby', size: 'small', adultKg: [3.5, 6], adultMonths: 12, seniorMonths: 120,
    body: { length: 22, girth: 11, leg: 7, head: 12, muzzle: 1.5, ear: 'upright', tail: 'long', fur: 0.2 },
    coat: { pattern: 'tabby', base: 0x8f8778, second: 0x3e3a34, third: 0xeae2d2, eye: 0xa9bb3c, nose: 0xc48078 },
    temper: { active: 0.4, social: 0.1 }, scent: 0, groom: 1, late: false, routes: ['story', 'shelter'],
    descKo: '등에 고등어 같은 회갈색 줄무늬. 영리하고 사냥 놀이를 좋아한다.',
  },
  cat_tuxedo: {
    id: 'cat_tuxedo', species: 'cat', nameKo: '턱시도 고양이', nameEn: 'Tuxedo cat', size: 'small', adultKg: [3.5, 6], adultMonths: 12, seniorMonths: 120,
    body: { length: 22, girth: 11, leg: 7, head: 12, muzzle: 1.5, ear: 'upright', tail: 'long', fur: 0.2 },
    coat: { pattern: 'tuxedo', base: 0x26242a, second: 0xf2f0ea, eye: 0xd9c23a, nose: 0x3a3236 },
    temper: { active: 0.5, social: 0.3 }, scent: 0, groom: 1, late: false, routes: ['story', 'shelter'],
    descKo: '검은 몸에 흰 가슴과 흰 양말. 말이 많고 호기심이 많다.',
  },
  cat_calico: {
    id: 'cat_calico', species: 'cat', nameKo: '삼색 고양이', nameEn: 'Calico cat', size: 'small', adultKg: [3, 5], adultMonths: 12, seniorMonths: 120,
    body: { length: 21, girth: 10, leg: 7, head: 12, muzzle: 1.5, ear: 'upright', tail: 'long', fur: 0.2 },
    coat: { pattern: 'calico', base: 0xf4efe6, second: 0xe08a3a, third: 0x2e2a2a, eye: 0xc9a33a, nose: CAT_NOSE },
    temper: { active: 0.2, social: -0.1 }, scent: 0, groom: 1, late: false, routes: ['story', 'shelter'], femaleOnly: true,
    descKo: '흰 바탕에 주황과 검정 얼룩. 거의 모두 암컷이고, 제 고집이 있다.',
  },
  cat_russianblue: {
    id: 'cat_russianblue', species: 'cat', nameKo: '러시안블루', nameEn: 'Russian Blue', size: 'small', adultKg: [3, 5.5], adultMonths: 14, seniorMonths: 132,
    body: { length: 23, girth: 10, leg: 8, head: 11, muzzle: 1.5, ear: 'upright', tail: 'long', fur: 0.3 },
    coat: { pattern: 'solid', base: 0x7d8a99, second: 0x66727f, eye: 0x5fbf6a, nose: 0x6f7480 },
    temper: { active: 0, social: -0.4 }, scent: 0, groom: 1, late: true, routes: ['rehome', 'breeder'],
    descKo: '은빛 도는 푸른 회색 털과 초록 눈. 낯을 가리지만 한 사람에게 깊이 정을 준다.',
  },
  cat_ragdoll: {
    id: 'cat_ragdoll', species: 'cat', nameKo: '렉돌', nameEn: 'Ragdoll', size: 'medium', adultKg: [4.5, 9], adultMonths: 36, seniorMonths: 132,
    body: { length: 27, girth: 14, leg: 8, head: 13, muzzle: 1.5, ear: 'upright', tail: 'plume', fur: 0.7 },
    coat: { pattern: 'colorpoint', base: 0xf1e8da, second: 0x6e5a4a, third: 0xfbf8f2, eye: 0x4f8fe0, nose: 0xc48078 },
    temper: { active: -0.5, social: 0.8 }, scent: 0, groom: 2, late: true, routes: ['rehome', 'rescue', 'breeder'],
    descKo: '안으면 인형처럼 몸을 맡긴다. 크고 느긋하며, 다 자라는 데 3년이 걸린다.',
  },
  cat_scottishfold: {
    id: 'cat_scottishfold', species: 'cat', nameKo: '스코티시폴드', nameEn: 'Scottish Fold', size: 'small', adultKg: [3, 6], adultMonths: 12, seniorMonths: 120,
    body: { length: 21, girth: 12, leg: 6, head: 13, muzzle: 1.2, ear: 'fold', tail: 'long', fur: 0.3 },
    coat: { pattern: 'tabby', base: 0xbab3a7, second: 0x6e665c, third: 0xf0ece4, eye: 0xd8a032, nose: CAT_NOSE },
    temper: { active: -0.2, social: 0.5 }, scent: 0, groom: 1.2, late: true, routes: ['rehome'],   // 367 — 등록 브리더는 폴드끼리 교배하지 않는다(관절 병)
    descKo: '앞으로 접힌 귀와 둥근 얼굴. 접힌 귀를 만드는 유전 탓에 관절이 약해 꾸준히 살펴야 한다.',
  },
  cat_abyssinian: {
    id: 'cat_abyssinian', species: 'cat', nameKo: '아비시니안', nameEn: 'Abyssinian', size: 'small', adultKg: [3, 5], adultMonths: 12, seniorMonths: 132,
    body: { length: 23, girth: 10, leg: 9, head: 11, muzzle: 1.8, ear: 'big', tail: 'long', fur: 0.15 },
    coat: { pattern: 'ticked', base: 0xc0703a, second: 0x5a3418, third: 0xe8c49a, eye: 0xc9a33a, nose: 0xc06a5a },
    temper: { active: 0.9, social: 0.5 }, scent: 0, groom: 0.8, late: true, routes: ['retired', 'breeder'],
    descKo: '털 한 올마다 짙은 띠가 있는 붉은 갈색. 높은 곳을 좋아하고 잠시도 가만있지 않는다.',
  },
  cat_bengal: {
    id: 'cat_bengal', species: 'cat', nameKo: '벵갈', nameEn: 'Bengal', size: 'medium', adultKg: [4, 7], adultMonths: 18, seniorMonths: 132,
    body: { length: 25, girth: 12, leg: 9, head: 11, muzzle: 1.8, ear: 'upright', tail: 'long', fur: 0.15 },
    coat: { pattern: 'spotted', base: 0xd9a35a, second: 0x3e2a1a, third: 0xf2e2c4, eye: 0x9fbf4a, nose: 0xb06050 },
    temper: { active: 1, social: 0.2 }, scent: 0, groom: 0.8, late: true, routes: ['rehome', 'breeder'],
    descKo: '표범 같은 장미 무늬. 기운이 넘쳐 좁은 집에서 놀아 주지 않으면 말썽을 부린다. 물을 좋아한다.',
  },
  cat_siamese: {
    id: 'cat_siamese', species: 'cat', nameKo: '샴', nameEn: 'Siamese', size: 'small', adultKg: [2.5, 5], adultMonths: 12, seniorMonths: 132,
    body: { length: 23, girth: 9, leg: 9, head: 10, muzzle: 2, ear: 'big', tail: 'thin', fur: 0.1 },
    coat: { pattern: 'colorpoint', base: 0xf0e6d4, second: 0x4a3a30, eye: 0x3f7fd8, nose: 0x4a3a34 },
    temper: { active: 0.6, social: 0.9 }, scent: 0, groom: 0.8, late: true, routes: ['retired', 'rescue', 'breeder'],
    descKo: '파란 눈과 짙은 얼굴 · 귀 · 발. 사람을 졸졸 따르며 큰 소리로 말을 건다.',
  },

  // ── 강아지 ──────────────────────────────────────────
  dog_jindo_white: {
    id: 'dog_jindo_white', species: 'dog', nameKo: '진돗개 백구', nameEn: 'Jindo (white)', size: 'medium', adultKg: [15, 23], adultMonths: 12, seniorMonths: 108,
    body: { length: 30, girth: 14, leg: 13, head: 14, muzzle: 5, ear: 'upright', tail: 'curl', fur: 0.35 },
    coat: { pattern: 'solid', base: 0xf2eee4, second: 0xd8cfbe, eye: 0x3a2a1e, nose: DOG_NOSE },
    temper: { active: 0.6, social: -0.2 }, scent: 0.85, groom: 1.2, late: false, routes: ['story', 'shelter'],
    descKo: '흰 털에 말린 꼬리. 한 주인에게 끝까지 충직하고 낯선 이를 경계한다. 냄새를 잘 맡는다.',
  },
  dog_jindo_yellow: {
    id: 'dog_jindo_yellow', species: 'dog', nameKo: '진돗개 황구', nameEn: 'Jindo (fawn)', size: 'medium', adultKg: [15, 23], adultMonths: 12, seniorMonths: 108,
    body: { length: 30, girth: 14, leg: 13, head: 14, muzzle: 5, ear: 'upright', tail: 'curl', fur: 0.35 },
    coat: { pattern: 'bicolor', base: 0xd59c52, second: 0xf2e0b8, eye: 0x3a2a1e, nose: DOG_NOSE },
    temper: { active: 0.6, social: -0.1 }, scent: 0.85, groom: 1.2, late: false, routes: ['story', 'shelter'],
    descKo: '누런 털에 배와 발은 밝은 빛. 영리하고 충직하며 산과 들에서 길을 잘 찾는다.',
  },
  dog_corgi: {
    id: 'dog_corgi', species: 'dog', nameKo: '웰시코기', nameEn: 'Welsh Corgi', size: 'medium', adultKg: [10, 14], adultMonths: 12, seniorMonths: 120,
    body: { length: 30, girth: 14, leg: 5, head: 13, muzzle: 4, ear: 'big', tail: 'stub', fur: 0.35 },
    coat: { pattern: 'bicolor', base: 0xd98a3a, second: 0xf4efe6, eye: 0x3a2a1e, nose: DOG_NOSE },
    temper: { active: 0.7, social: 0.8 }, scent: 0.5, groom: 1.4, late: false, routes: ['story', 'shelter'],
    descKo: '짧은 다리와 큰 귀, 둥근 엉덩이. 원래 소를 몰던 개라 부지런하고 털이 많이 빠진다.',
  },
  dog_poodle: {
    id: 'dog_poodle', species: 'dog', nameKo: '푸들', nameEn: 'Toy Poodle', size: 'toy', adultKg: [2, 4], adultMonths: 10, seniorMonths: 132,
    body: { length: 18, girth: 10, leg: 9, head: 11, muzzle: 3, ear: 'drop', tail: 'plume', fur: 0.6, curly: true },
    coat: { pattern: 'solid', base: 0xc98a5a, second: 0xa86c42, eye: 0x2a1e18, nose: 0x5a3a2a },
    temper: { active: 0.6, social: 0.8 }, scent: 0.4, groom: 2.2, late: false, routes: ['story', 'shelter'],
    descKo: '곱슬 털이 잘 빠지지 않는 대신 자주 다듬어야 한다. 머리가 좋아 훈련을 빨리 배운다.',
  },
  dog_maltese: {
    id: 'dog_maltese', species: 'dog', nameKo: '말티즈', nameEn: 'Maltese', size: 'toy', adultKg: [2, 3.5], adultMonths: 10, seniorMonths: 132,
    body: { length: 17, girth: 9, leg: 6, head: 11, muzzle: 2.5, ear: 'drop', tail: 'plume', fur: 0.8 },
    coat: { pattern: 'solid', base: 0xf6f4ee, second: 0xe2ddd2, eye: 0x1e1814, nose: DOG_NOSE },
    temper: { active: 0.3, social: 0.6 }, scent: 0.3, groom: 2.5, late: false, routes: ['story', 'shelter'],
    descKo: '눈처럼 흰 긴 털. 주인 곁을 떠나지 않으려 하고, 눈물 자국을 자주 닦아 줘야 한다.',
  },
  dog_pomeranian: {
    id: 'dog_pomeranian', species: 'dog', nameKo: '포메라니안', nameEn: 'Pomeranian', size: 'toy', adultKg: [1.8, 3.5], adultMonths: 10, seniorMonths: 132,
    body: { length: 15, girth: 11, leg: 5, head: 11, muzzle: 2, ear: 'small', tail: 'plume', fur: 1 },
    coat: { pattern: 'solid', base: 0xe08a3a, second: 0xc0702a, eye: 0x1e1814, nose: DOG_NOSE },
    temper: { active: 0.7, social: 0.4 }, scent: 0.3, groom: 2.2, late: false, routes: ['story', 'shelter'],
    descKo: '솜뭉치 같은 이중모. 몸은 작아도 겁이 없고 잘 짖는다.',
  },
  dog_schnauzer: {
    id: 'dog_schnauzer', species: 'dog', nameKo: '슈나우저', nameEn: 'Miniature Schnauzer', size: 'small', adultKg: [5, 8], adultMonths: 12, seniorMonths: 132,
    body: { length: 22, girth: 11, leg: 9, head: 12, muzzle: 4.5, ear: 'tipped', tail: 'stub', fur: 0.4, beard: true },
    coat: { pattern: 'saltpepper', base: 0x6e6e70, second: 0xd9d8d2, eye: 0x1e1814, nose: DOG_NOSE },
    temper: { active: 0.6, social: 0.4 }, scent: 0.6, groom: 1.6, late: false, routes: ['story', 'shelter'],
    descKo: '흰 수염과 눈썹이 할아버지 같다. 경계심이 있어 집을 잘 지키고 쥐를 잘 잡는다.',
  },
  dog_bichon: {
    id: 'dog_bichon', species: 'dog', nameKo: '비숑 프리제', nameEn: 'Bichon Frise', size: 'small', adultKg: [3, 6], adultMonths: 12, seniorMonths: 132,
    body: { length: 18, girth: 11, leg: 7, head: 12, muzzle: 2.5, ear: 'drop', tail: 'plume', fur: 0.9, curly: true },
    coat: { pattern: 'solid', base: 0xfaf8f2, second: 0xe6e0d4, eye: 0x1e1814, nose: DOG_NOSE },
    temper: { active: 0.4, social: 0.9 }, scent: 0.3, groom: 2.6, late: true, routes: ['retired', 'rehome', 'breeder'],
    descKo: '둥근 솜사탕 머리. 사람을 무척 좋아하고, 털이 빠지지 않는 대신 엉키기 쉽다.',
  },
  dog_chihuahua: {
    id: 'dog_chihuahua', species: 'dog', nameKo: '치와와', nameEn: 'Chihuahua', size: 'toy', adultKg: [1.5, 3], adultMonths: 10, seniorMonths: 144,
    body: { length: 14, girth: 8, leg: 6, head: 11, muzzle: 2, ear: 'big', tail: 'thin', fur: 0.1 },
    coat: { pattern: 'bicolor', base: 0xe2c08a, second: 0xf6ead4, eye: 0x1e1814, nose: 0x3a2e28 },
    temper: { active: 0.5, social: -0.3 }, scent: 0.3, groom: 0.6, late: true, routes: ['rescue', 'rehome', 'retired'],
    descKo: '세상에서 가장 작은 개. 추위를 많이 타고, 한 사람만 믿는다.',
  },
  dog_golden: {
    id: 'dog_golden', species: 'dog', nameKo: '골든 리트리버', nameEn: 'Golden Retriever', size: 'large', adultKg: [25, 34], adultMonths: 18, seniorMonths: 96,
    body: { length: 36, girth: 17, leg: 14, head: 16, muzzle: 5.5, ear: 'drop', tail: 'plume', fur: 0.55 },
    coat: { pattern: 'solid', base: 0xd9a24e, second: 0xb8823a, eye: 0x3a2618, nose: DOG_NOSE },
    temper: { active: 0.7, social: 1 }, scent: 0.8, groom: 1.8, late: true, routes: ['rehome', 'retired', 'breeder'],
    descKo: '누구에게나 꼬리를 흔드는 큰 금빛 개. 물과 물어오기를 좋아한다. 큰 집과 긴 산책이 필요하다.',
  },
  dog_bordercollie: {
    id: 'dog_bordercollie', species: 'dog', nameKo: '보더콜리', nameEn: 'Border Collie', size: 'medium', adultKg: [14, 20], adultMonths: 15, seniorMonths: 120,
    body: { length: 30, girth: 13, leg: 13, head: 13, muzzle: 4.5, ear: 'tipped', tail: 'plume', fur: 0.45 },
    coat: { pattern: 'bicolor', base: 0x26242a, second: 0xf4f2ec, eye: 0x5a3a20, nose: DOG_NOSE },
    temper: { active: 1, social: 0.5 }, scent: 0.7, groom: 1.4, late: true, routes: ['rehome', 'retired', 'breeder'],
    descKo: '양을 몰던 가장 영리한 개. 일거리를 주지 않으면 스스로 일을 만든다.',
  },
  dog_pitbull: {
    id: 'dog_pitbull', species: 'dog', nameKo: '핏불테리어', nameEn: 'Pit Bull Terrier', size: 'medium', adultKg: [16, 27], adultMonths: 18, seniorMonths: 120,
    body: { length: 30, girth: 16, leg: 11, head: 15, muzzle: 4.5, ear: 'tipped', tail: 'whip', fur: 0.05, stocky: true },
    coat: { pattern: 'bicolor', base: 0x857a74, second: 0xf2eee6, eye: 0x6a4a2a, nose: 0x5a5254 },
    temper: { active: 0.6, social: 0.9 }, scent: 0.6, groom: 0.6, late: true, routes: ['rescue', 'rehome'], dangerous: true,
    descKo: '단단한 가슴과 넓은 머리. 맹견 사육허가 대상이라 허가와 보험, 밖에서는 입마개가 필요하다. 사람을 무척 좋아한다.',
  },
};

export const PET_BREED_IDS = Object.keys(PET_BREEDS) as PetBreedId[];

export function petBreed(id: PetBreedId | string): PetBreed | undefined {
  return (PET_BREEDS as Record<string, PetBreed>)[id];
}

export function breedsOf(species: PetSpecies, opts: { late?: boolean } = {}): PetBreed[] {
  return PET_BREED_IDS.map((id) => PET_BREEDS[id]).filter((b) => b.species === species && (opts.late === undefined || b.late === opts.late));
}
