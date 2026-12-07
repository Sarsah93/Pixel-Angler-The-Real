/**
 * @file RecipeLore.ts
 * @description 레시피 로어(짧은 설명·요리 팁·재료 팁) + 어종별 변형 이름·설명 (156차 — 확장 스펙 §14·§31·§32)
 *
 * ⚖ 레시피 정본은 154차 `FireRecipeDatabase.ts`다. 여기는 **말**만 둔다(설명·이름 규칙) — 조리 수치를 적지 않는다.
 * ⚖ 이름 규칙(§14~15): 기본 = `우럭 매운탕`. 수식어는 **최대 1개**, 우선순위 탄 → 일품 → 싱싱한 → 기름진 → 없음.
 * ⚖ 255차(Stage 7): 전복죽을 뺀 여덟 레시피가 주재료로 이름이 갈린다 — `우럭 지리 (맑은탕)` · `고등어구이` · `갈치조림` ·
 *   `한치볶음` · `바지락탕` · `붕장어구이`. 이름에 쓰는 어종 이름은 상에 오를 때 부르는 이름이다(`DISH_SPECIES_NAME` — 조피볼락 → 우럭).
 */

import type { DishNameModifier } from '../types/Cooking.js';
import { NAMUL_VEG, NAMUL_PERILLA_TAIL } from './NamulDishes.js';

export interface RecipeLore {
  shortDescriptionKo: string;
  shortDescriptionEn: string;
  cookingTipKo?: string;
  cookingTipEn?: string;
  ingredientTipKo?: string;
  ingredientTipEn?: string;
}

export const RECIPE_LORE: Record<string, RecipeLore> = {
  stew_red: {
    shortDescriptionKo: '생선의 머리와 뼈인 서더리로 국물을 낸 얼큰한 매운탕.',
    shortDescriptionEn: 'A spicy maeuntang made from a fish head and frame.',
    cookingTipKo: '서더리가 많을수록 국물이 깊어지고, 살점은 마지막에 건져 먹기 좋습니다.',
    cookingTipEn: 'More frame makes a deeper broth; save the meat for the end.',
    ingredientTipKo: '손질 부산물인 머리·등뼈·갈비뼈를 모아 넣습니다.',
    ingredientTipEn: 'Use the head, spine and ribs left from fish preparation.',
  },
  stew_red_whole: {
    shortDescriptionKo: '어종 하나를 통째로 넣어 살과 국물을 함께 즐기는 얼큰한 매운탕.',
    shortDescriptionEn: 'A spicy maeuntang made with one whole fish.',
    cookingTipKo: '통생선은 살이 풀어지기 전에 한 번만 뒤집어 형태를 지켜 주세요.',
    cookingTipEn: 'Turn the whole fish only once before its flesh begins to fall apart.',
    ingredientTipKo: '서더리가 아니라 손질하지 않은 한 마리 생선을 사용합니다.',
    ingredientTipEn: 'Use one whole fish rather than a frame or dressed fillet.',
  },
  stew_clear: {
    shortDescriptionKo: '무와 대파로 시원하게 끓인 맑은 탕. 생선 맛이 그대로 난다.',
    shortDescriptionEn: 'A clear soup with radish and green onion — the fish speaks for itself.',
    cookingTipKo: '비린 향이 적고 신선한 생선일수록 맑은 맛이 삽니다.',
    cookingTipEn: 'The fresher and milder the fish, the cleaner the soup.',
  },
  grill_fish: {
    shortDescriptionKo: '소금만 뿌려 겉은 바삭하게, 속은 촉촉하게 구운 생선.',
    shortDescriptionEn: 'Fish grilled with salt — crisp outside, moist inside.',
    cookingTipKo: '기름진 생선은 풍미가 살지만 불이 세면 쉽게 탑니다.',
    cookingTipEn: 'Fatty fish taste richer but burn easily on high heat.',
  },
  braise_fish: {
    shortDescriptionKo: '간장·설탕 양념을 졸여 무와 함께 배어들게 한 조림.',
    shortDescriptionEn: 'Fish braised in soy and sugar until the radish soaks up the sauce.',
    ingredientTipKo: '살이 탄탄한 생선이 오래 졸여도 부서지지 않습니다.',
    ingredientTipEn: 'Firm fish survive a long braise without falling apart.',
  },
  stirfry_squid: {
    shortDescriptionKo: '고추장 양념에 센 불로 짧게 볶아 낸 오징어.',
    shortDescriptionEn: 'Squid flash-fried on high heat in gochujang sauce.',
    cookingTipKo: '오징어는 오래 볶을수록 질겨집니다 — 익는 순간 내리세요.',
    cookingTipEn: 'Squid gets tougher the longer it fries — take it off the moment it cooks.',
  },
  soup_clam: {
    shortDescriptionKo: '조개만으로 국물을 낸 개운한 탕.',
    shortDescriptionEn: 'A light soup whose broth comes from the clams alone.',
    cookingTipKo: '신선한 조개일수록 국물이 깊습니다.',
    cookingTipEn: 'Fresher clams make a deeper broth.',
  },
  porridge_abalone: {
    shortDescriptionKo: '참기름에 볶은 쌀과 전복을 뭉근히 끓인 죽.',
    shortDescriptionEn: 'Rice and abalone fried in sesame oil, then simmered into porridge.',
    ingredientTipKo: '전복이 클수록 맛이 진해집니다.',
    ingredientTipEn: 'The bigger the abalone, the richer the porridge.',
  },
  stirfry_namul: {
    shortDescriptionKo: '데친 나물을 들기름에 볶아 들깨가루로 감친 반찬.',
    shortDescriptionEn: 'Blanched greens fried in perilla oil and finished with perilla powder.',
    cookingTipKo: '센 불보다 중불에서 달달 볶아야 나물이 질기지 않습니다. 들깨가루는 나물이 부드러워진 뒤에 넣으세요.',
    cookingTipEn: 'Fry on medium rather than high heat so the greens stay tender. Add the perilla powder once they soften.',
    ingredientTipKo: '무청 · 배추 겉잎 · 토란대 · 고구마줄기 · 깻순 · 산나물 — 텃밭에서 버리던 것이 다 나물이 됩니다.',
    ingredientTipEn: 'Radish greens, outer cabbage leaves, taro stems, sweet potato stems, perilla shoots and wild greens — what the garden used to throw away all becomes namul.',
  },
  grill_eel: {
    shortDescriptionKo: '지방이 많은 장어를 소금이나 양념으로 구운 것.',
    shortDescriptionEn: 'Fatty eel grilled with salt or sauce.',
    cookingTipKo: '지방이 많아 불 조절이 어렵습니다. 자주 뒤집으세요.',
    cookingTipEn: 'All that fat makes the heat hard to control — turn it often.',
  },
  // ── 295차 — 지역 레시피 ──
  stew_cod_geoje: {
    shortDescriptionKo: '진해만 대구를 무 · 미나리와 맑게 끓인 거제의 겨울 국.',
    shortDescriptionEn: 'Geoje’s winter soup — Jinhae Bay cod simmered clear with radish and water parsley.',
    cookingTipKo: '대구는 오래 끓이면 살이 풀립니다. 무가 익은 뒤에 넣고 미나리는 불을 끄기 직전에.',
    cookingTipEn: 'Cod falls apart if boiled long. Add it after the radish is soft, the parsley just before the fire goes off.',
    ingredientTipKo: '거제에서 잡은 대구라야 「거제 대구탕」입니다 — 「요리 못 하는 선장」을 끝내면 배웁니다.',
    ingredientTipEn: 'It is Geoje cod soup only with Geoje cod — learned after “The Captain Who Can’t Cook”.',
  },
  grill_tilefish_jeju: {
    shortDescriptionKo: '소금 간한 제주 옥돔을 센 불에 구운 것. 살이 희고 달다.',
    shortDescriptionEn: 'Salted Jeju red tilefish grilled over a hot fire — white, sweet flesh.',
    cookingTipKo: '껍질 쪽을 먼저 굽고 한 번만 뒤집습니다. 기름은 적게.',
    cookingTipEn: 'Skin side first, turn once. Little oil.',
    ingredientTipKo: '제주 앞바다 옥돔 — 「해녀의 딸」을 끝내면 부순덕 할머니에게 배웁니다.',
    ingredientTipEn: 'Red tilefish from Jeju waters — taught by Grandmother Bu after “The Diver’s Daughter”.',
  },
  braise_saury_guryongpo: {
    shortDescriptionKo: '무를 깔고 꽁치를 간장 · 고춧가루 양념에 졸인 덕장 마을의 저녁.',
    shortDescriptionEn: 'Saury braised over radish in soy and chili — supper in the gwamegi village.',
    cookingTipKo: '국물이 자작해질 때까지 졸이되 꽁치는 한 번만 뒤집습니다.',
    cookingTipEn: 'Reduce until the liquid is scant; turn the saury only once.',
    ingredientTipKo: '구룡포에서 잡은 꽁치 — 「덕장」을 끝내면 배웁니다.',
    ingredientTipEn: 'Saury caught at Guryongpo — learned after “The Drying Racks”.',
  },
  stew_hamo_yeosu: {
    shortDescriptionKo: '뼈를 잘게 끊은 갯장어를 맑은 국물에 살짝 담갔다 건지는 여름 보양식.',
    shortDescriptionEn: 'Pike conger, bones finely scored, dipped briefly in clear broth — a summer restorative.',
    cookingTipKo: '국물이 팔팔 끓을 때 한 점씩. 오래 두면 질깁니다.',
    cookingTipEn: 'One piece at a time into a rolling boil. Left long, it toughens.',
    ingredientTipKo: '여수 앞바다 갯장어(하모) — 「잔잔함」을 끝내면 정우미에게 배웁니다.',
    ingredientTipEn: 'Pike conger (hamo) from Yeosu waters — taught by Jeong Umi after “Stillness”.',
  },
  // ── 370차 — 탁자 석쇠 ──
  grill_pork_belly: {
    shortDescriptionKo: '연탄 석쇠에 노릇하게 구운 삼겹살. 기름장에 찍어 쌈에 싼다.',
    shortDescriptionEn: 'Pork belly browned on a briquette grill, dipped and wrapped.',
    cookingTipKo: '석쇠가 충분히 달궈진 뒤 올리고, 핏물이 비치면 한 번 뒤집습니다.',
    cookingTipEn: 'Lay it on only once the grate is hot; turn once when the juices show.',
    ingredientTipKo: '고깃집에서 1인분씩 사거나 식자재마트 삼겹살로. 텃밭 상추 · 깻잎이 쌈이 됩니다.',
    ingredientTipEn: 'Buy it by the portion at a barbecue house or from the grocery. Garden lettuce and perilla make the wraps.',
  },
  grill_pork_neck: {
    shortDescriptionKo: '두툼하게 썬 목살 구이 — 기름이 적고 쫄깃하다.',
    shortDescriptionEn: 'Thick-cut pork neck — lean and chewy.',
    cookingTipKo: '두께가 있어 겉만 타기 쉽습니다. 불 가장자리로 옮겨 속까지 익히세요.',
    cookingTipEn: 'Thick cuts char outside first — move it to the edge of the fire to cook through.',
    ingredientTipKo: '고깃집 목살 1인분.',
    ingredientTipEn: 'A portion of pork neck from a barbecue house.',
  },
  grill_black_pork: {
    shortDescriptionKo: '껍질째 두껍게 썬 제주 흑돼지 구이.',
    shortDescriptionEn: 'Thick Jeju black pork, rind on.',
    cookingTipKo: '껍질 쪽을 먼저 바짝 굽고 소금에 찍어 먹습니다.',
    cookingTipEn: 'Crisp the rind side first and eat it with salt.',
    ingredientTipKo: '고깃집 흑돼지 1인분.',
    ingredientTipEn: 'A portion of black pork from a barbecue house.',
  },
  grill_beef_galbi: {
    shortDescriptionKo: '간장 양념에 재운 소갈비 구이.',
    shortDescriptionEn: 'Soy-marinated beef ribs.',
    cookingTipKo: '양념의 단맛이 금방 탑니다. 자주 뒤집고 소금은 넣지 않습니다.',
    cookingTipEn: 'The sweet marinade burns fast. Turn often and add no salt.',
    ingredientTipKo: '고깃집 양념 소갈비 1인분 — 이미 간이 되어 있습니다.',
    ingredientTipEn: 'A portion of marinated ribs — already seasoned.',
  },
  grill_shellfish: {
    shortDescriptionKo: '석쇠 위에서 입을 벌린 조개 — 바닷물 간 그대로.',
    shortDescriptionEn: 'Shellfish popped open on the grate, seasoned by the sea.',
    cookingTipKo: '입이 벌어지면 바로 뒤집어 국물을 지킵니다. 간은 하지 않습니다.',
    cookingTipEn: 'Turn them as soon as they open to keep the juice. No salt.',
    ingredientTipKo: '조개구이집 모둠이나 해루질로 캔 바지락 · 홍합 · 굴 · 전복. 잡아 온 것은 상차림 값만 냅니다.',
    ingredientTipEn: 'The house platter, or clams, mussels, oysters and abalone you foraged — bring your own and pay only for the table.',
  },
};

/** 어종별 변형 전용 설명 (§4 — 매운탕 3종 · 255차 대표 조합). 없으면 `variantDescription()`이 틀(`RECIPE_VARIANT_DESC`)로 문장을 만든다 */
export const DISH_VARIANT_LORE: Record<string, Record<string, { descKo: string; descEn: string }>> = {
  stew_red: {
    black_rockfish: { descKo: '담백하면서도 시원한 국물과 탄탄한 살이 특징인 매운탕.', descEn: 'A maeuntang known for its clean, refreshing broth and firm flesh.' },
    flatfish: { descKo: '담백하고 부드러운 광어 살이 들어간 깔끔한 매운탕.', descEn: 'A clean maeuntang with the mild, soft flesh of flounder.' },
    black_seabream: { descKo: '탄탄한 감성돔 살과 진한 생선 풍미가 어우러진 매운탕.', descEn: 'A maeuntang where firm seabream flesh meets a deep fish flavour.' },
  },
  stew_red_whole: {
    black_rockfish: { descKo: '우럭 한 마리를 통째로 넣어 살이 넉넉하고 국물이 시원한 매운탕.', descEn: 'A whole black rockfish maeuntang with generous flesh and a clean broth.' },
    flatfish: { descKo: '광어 한 마리를 통째로 넣어 담백한 살과 칼칼한 국물을 살린 매운탕.', descEn: 'A whole flounder maeuntang with mild flesh and a spicy broth.' },
    black_seabream: { descKo: '감성돔 한 마리를 통째로 넣어 탄탄한 살과 깊은 풍미를 낸 매운탕.', descEn: 'A whole black seabream maeuntang with firm flesh and deep flavour.' },
  },
  // ── 255차 — 이름난 조합만 따로 적는다(나머지는 틀 문장) ──
  stew_clear: {
    black_rockfish: { descKo: '우럭으로 끓인 맑은 탕. 탄탄한 살과 시원한 국물이 그대로 산다.', descEn: 'A clear soup of rockfish — firm flesh and a clean, refreshing broth.' },
    pacific_cod: { descKo: '대구 살이 부드럽게 풀어지는 맑은 탕. 지리 하면 먼저 떠오르는 시원한 맛이다.', descEn: 'A clear soup where tender cod flakes into the broth — the taste most people think of first.' },
    tiger_puffer: { descKo: '참복어로 끓인 맑은 탕. 살은 쫄깃하고 국물은 맑고 깊다.', descEn: 'A clear soup of tiger puffer — chewy flesh, a clear and deep broth.' },
  },
  grill_fish: {
    chub_mackerel: { descKo: '기름이 자글자글 배어 나오도록 구운 고등어. 고소하지만 비린 향도 함께 올라온다.', descEn: 'Mackerel grilled until the oil sizzles out — rich and savoury, with a fishy edge.' },
    blackthroat_seaperch: { descKo: '기름이 많아 살이 입에서 녹는 눈볼대를 소금만 뿌려 구운 것.', descEn: 'Blackthroat seaperch grilled with salt — so rich in oil the flesh melts in the mouth.' },
  },
  braise_fish: {
    hairtail: { descKo: '무와 함께 매콤하게 졸인 갈치. 부드러운 살이 양념을 머금는다.', descEn: 'Hairtail braised spicy with radish — the soft flesh soaks up the sauce.' },
  },
  stirfry_squid: {
    swordtip_squid: { descKo: '연하고 단 한치를 센 불에 짧게 볶아 낸 것.', descEn: 'Tender, sweet swordtip squid flash-fried on high heat.' },
    flying_squid: { descKo: '동해 오징어를 고추장 양념에 센 불로 볶아 낸, 누구나 아는 그 오징어볶음.', descEn: 'East Sea squid stir-fried hot in gochujang — the squid stir-fry everyone knows.' },
    squid: { descKo: '두툼하고 단 무늬오징어를 고추장 양념에 볶아 낸 것.', descEn: 'Thick, sweet bigfin reef squid stir-fried in gochujang sauce.' },
    cuttlefish: { descKo: '두툼한 갑오징어 살을 매콤하게 볶아 씹는 맛이 살아 있다.', descEn: 'Thick cuttlefish stir-fried spicy — it keeps its bite.' },
  },
  grill_eel: {
    conger_eel: { descKo: '기름진 붕장어에 양념을 발라 가며 구운 것. 피로가 풀린다.', descEn: 'Fatty conger eel grilled while basted with sauce. Takes the tiredness off.' },
    hagfish: { descKo: '쫄깃한 먹장어를 간장 양념에 구운 것. 씹을수록 고소하다.', descEn: 'Chewy hagfish grilled in soy sauce — the more you chew, the richer it gets.' },
  },
};

/**
 * 어종 변형 설명 틀 (255차) — 전용 로어가 없는 조합의 문장. `sp` = 상에 오르는 이름(`우럭` · `고등어`).
 * 156차 자동 문장(「고등어로 만든 생선의 머리와 뼈인 서더리로 …」)이 어색해 레시피마다 한 문장을 둔다.
 */
export const RECIPE_VARIANT_DESC: Record<string, { ko: (sp: string) => string; en: (sp: string) => string }> = {
  stew_red: {
    ko: (sp) => `${sp} 머리와 뼈로 국물을 낸 얼큰한 서더리 매운탕.`,
    en: (sp) => `A spicy maeuntang with a broth drawn from ${sp} head and bones.`,
  },
  stew_red_whole: {
    ko: (sp) => `${sp} 한 마리를 통째로 넣어 살과 국물을 함께 즐기는 얼큰한 매운탕.`,
    en: (sp) => `A spicy maeuntang with a whole ${sp}, flesh and broth together.`,
  },
  stew_clear: {
    ko: (sp) => `${sp}${particleEuro(sp)} 끓인 맑은 탕. 무와 대파만 더해 ${sp} 맛이 그대로 난다.`,
    en: (sp) => `A clear soup of ${sp} — only radish and green onion, so the fish speaks for itself.`,
  },
  grill_fish: {
    ko: (sp) => `소금만 뿌려 겉은 바삭하게, 속은 촉촉하게 구운 ${sp}.`,
    en: (sp) => `${sp} grilled with salt — crisp outside, moist inside.`,
  },
  braise_fish: {
    ko: (sp) => `무를 깔고 간장 · 고춧가루 양념에 졸여 낸 ${sp}.`,
    en: (sp) => `${sp} braised over radish in a soy-chili sauce.`,
  },
  stirfry_squid: {
    ko: (sp) => `고추장 양념에 센 불로 짧게 볶아 낸 ${sp}.`,
    en: (sp) => `${sp} flash-fried on high heat in gochujang sauce.`,
  },
  soup_clam: {
    ko: (sp) => `${sp}만으로 국물을 낸 개운한 탕.`,
    en: (sp) => `A light soup whose broth comes from ${sp} alone.`,
  },
  grill_eel: {
    ko: (sp) => `간장 · 설탕 · 마늘 양념을 발라 구운 ${sp}.`,
    en: (sp) => `${sp} brushed with soy, sugar and garlic, then grilled.`,
  },
  // 285차 — 나물 볶음(주재료 = 나물 · `NamulDishes.ts`)
  stirfry_namul: {
    ko: (sp) => `데친 ${sp}${particleEulReul(sp)} 들기름에 달달 볶았다. 오래 볶을수록 부드러워진다.`,
    en: (sp) => `Blanched ${sp} fried gently in perilla oil — the longer it cooks, the softer it gets.`,
  },
};

/**
 * 요리 이름에 쓰는 어종 이름 (255차) — 도감의 정식 이름과 상에 오르는 이름이 다른 것만.
 * 나머지는 정식 이름에서 괄호 별칭을 뗀 것(`광어(넙치)` → `광어` · `홍합 (섭)` → `홍합` · `한치(창꼴뚜기)` → `한치`).
 */
export const DISH_SPECIES_NAME: Record<string, { ko: string; en: string }> = {
  black_rockfish: { ko: '우럭', en: 'Rockfish' },     // 조피볼락 — 매운탕 · 지리는 「우럭」으로 부른다
  chub_mackerel: { ko: '고등어', en: 'Mackerel' },
  pacific_cod: { ko: '대구', en: 'Cod' },             // 「태평양 대구구이」가 아니라 「대구구이」 · 「대구 지리」
  flying_squid: { ko: '오징어', en: 'Squid' },        // 289차 — 살오징어는 상에 오르면 그냥 「오징어볶음」
};

/** 틀로 만든 이름이 어색한 조합만 통째로 (255차) — 굴은 「굴탕」보다 「굴국」이다 */
export const DISH_VARIANT_NAME: Record<string, Record<string, { ko: string; en: string }>> = {
  soup_clam: { oyster_gigas: { ko: '굴국', en: 'Oyster Soup' } },
  stirfry_namul: {},
};

/**
 * 어종 이름이 앞에 붙는 레시피의 이름 틀 — `ko(어종)` / `en(Species)`.
 * 255차 — 지리는 게임의 레시피 이름 띄어쓰기(「지리 (맑은탕)」)를 그대로 잇는다 · 볶음 · 조개탕 추가.
 */
export const RECIPE_BASE_NAME: Record<string, { ko: (sp: string) => string; en: (sp: string) => string }> = {
  stew_red: { ko: (sp) => `${sp} 서더리 매운탕`, en: (sp) => `${sp} Fish-frame Maeuntang` },
  stew_red_whole: { ko: (sp) => `${sp} 매운탕`, en: (sp) => `${sp} Maeuntang` },
  stew_clear: { ko: (sp) => `${sp} 지리 (맑은탕)`, en: (sp) => `${sp} Jiri (clear soup)` },
  grill_fish: { ko: (sp) => `${sp}구이`, en: (sp) => `Grilled ${sp}` },
  braise_fish: { ko: (sp) => `${sp}조림`, en: (sp) => `Braised ${sp}` },
  stirfry_squid: { ko: (sp) => `${sp}볶음`, en: (sp) => `Stir-fried ${sp}` },
  soup_clam: { ko: (sp) => `${sp}탕`, en: (sp) => `${sp} Soup` },
  grill_eel: { ko: (sp) => `${sp}구이`, en: (sp) => `Grilled ${sp}` },
  stirfry_namul: { ko: (sp) => `${sp} 볶음`, en: (sp) => `Stir-fried ${sp}` },
};

/** 받침에 따라 `을`/`를` */
function particleEulReul(word: string): string {
  const ch = word.charCodeAt(word.length - 1);
  if (ch < 0xac00 || ch > 0xd7a3) return '를';
  return (ch - 0xac00) % 28 === 0 ? '를' : '을';
}

// 285차 — 나물 볶음 변형 이름 · 설명(들깨볶음은 통째 이름 — 「토란대 들깨볶음」)
for (const v of NAMUL_VEG) {
  const plain = `veg_${v.key}`, per = `${plain}${NAMUL_PERILLA_TAIL}`;
  DISH_SPECIES_NAME[plain] = { ko: v.ko, en: v.en };
  DISH_SPECIES_NAME[per] = { ko: v.ko, en: v.en };
  DISH_VARIANT_NAME.stirfry_namul![per] = { ko: `${v.ko} 들깨볶음`, en: `${v.en.charAt(0).toUpperCase()}${v.en.slice(1)} with perilla seed` };
  (DISH_VARIANT_LORE.stirfry_namul ??= {})[per] = {
    descKo: `데친 ${v.ko}${particleEulReul(v.ko)} 들기름에 볶다가 들깨가루로 감쳤다. 자작한 국물이 배어 고소하다.`,
    descEn: `Blanched ${v.en} fried in perilla oil and finished with perilla powder — the broth thickens and turns nutty.`,
  };
}

export const DISH_MODIFIER_KO: Record<DishNameModifier, string> = { burnt: '탄', prime: '일품', fresh: '싱싱한', fatty: '기름진' };
export const DISH_MODIFIER_EN: Record<DishNameModifier, string> = { burnt: 'Burnt', prime: 'Prime', fresh: 'Fresh', fatty: 'Fatty' };

/**
 * 기본 이름 — 어종이 있고 틀이 있으면 `우럭 매운탕`, 아니면 레시피 이름.
 * `speciesId`를 주면 통째 이름 예외(`DISH_VARIANT_NAME` — 굴국)를 먼저 본다.
 */
export function dishBaseName(
  recipeId: string, recipeNameKo: string, recipeNameEn: string, speciesKo?: string | null, speciesEn?: string | null, speciesId?: string | null,
): { ko: string; en: string } {
  const own = speciesId ? DISH_VARIANT_NAME[recipeId]?.[speciesId] : undefined;
  if (own && speciesKo) return { ko: own.ko, en: own.en };
  const t = RECIPE_BASE_NAME[recipeId];
  if (t && speciesKo) return { ko: t.ko(speciesKo), en: t.en(speciesEn ?? speciesKo) };
  return { ko: recipeNameKo, en: recipeNameEn };
}

/** 받침에 따라 `으로`/`로` */
export function particleEuro(word: string): string {
  const ch = word.charCodeAt(word.length - 1);
  if (ch < 0xac00 || ch > 0xd7a3) return '로';
  const jong = (ch - 0xac00) % 28;
  return jong === 0 || jong === 8 ? '로' : '으로';
}

/** 변형 설명 — 전용 로어 → 레시피 틀(`RECIPE_VARIANT_DESC`) → `감성돔으로 만든 …` 순 */
export function variantDescription(recipeId: string, speciesId: string | null, speciesKo: string | null, speciesEn: string | null): { ko: string; en: string } {
  const lore = RECIPE_LORE[recipeId];
  const own = speciesId ? DISH_VARIANT_LORE[recipeId]?.[speciesId] : undefined;
  if (own) return { ko: own.descKo, en: own.descEn };
  const shortKo = lore?.shortDescriptionKo ?? '';
  const shortEn = lore?.shortDescriptionEn ?? '';
  if (!speciesKo) return { ko: shortKo, en: shortEn };
  const tpl = RECIPE_VARIANT_DESC[recipeId];
  if (tpl) return { ko: tpl.ko(speciesKo), en: tpl.en(speciesEn ?? speciesKo) };
  return { ko: `${speciesKo}${particleEuro(speciesKo)} 만든 ${shortKo}`, en: `Made with ${speciesEn ?? speciesKo}. ${shortEn}` };
}
