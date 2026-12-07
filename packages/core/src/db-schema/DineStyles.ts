/**
 * @file DineStyles.ts
 * @description 370차 식당 갈래 8 — 상차림 · 탁자 · 영업시간 · 간판 색 · 머무는 시간(사용자 결정 「추천대로」).
 *
 * - 갈래는 도구(`tools/classify_dine.py`)가 OSM 캐시의 원래 이름 · cuisine으로 미리 적는다(`RegionPoi.dine`).
 *   여기 `dineStyleFromName`은 그 갈래가 없는 가게(옛 지도 · 손 POI)를 화면 이름으로 가르는 폴백이다 — 낱말 표는 도구와 같다.
 * - 영업시간은 현실대로 — 고깃집 저녁 · 국밥 노포 24시간 · 포차 밤 · 횟집 점심 ~ 밤 · 중식 점심 ~ 저녁.
 * - 노포 고깃집(드럼통 탁자)은 가게마다 고정 — 이름에 「연탄」이 있거나 osmId 해시 40%.
 * 순수 TS — 렌더 없음.
 */

import type { DineStyle, DineStyleDef, DineTable } from '../types/Dine.js';

export const DINE_STYLES: Record<DineStyle, DineStyleDef> = {
  sashimi: { id: 'sashimi', nameKo: '횟집', nameEn: 'Raw-fish restaurant', open: 11, close: 22, table: 'floor', grill: false, accent: 0x2a6ab0,
    greetKo: '어서 오세요. 오늘 들어온 거 수조에 다 있어요.', greetEn: 'Come in. Everything that came in today is in the tank.', stayMin: 50, buysProduce: true },
  bbq: { id: 'bbq', nameKo: '고깃집', nameEn: 'Korean barbecue', open: 17, close: 24, table: 'grill_steel', grill: true, accent: 0xb0402a,
    greetKo: '어서 오세요. 불 금방 넣어 드릴게요.', greetEn: "Come in. I'll bring the coals right away.", stayMin: 55, buysProduce: true },
  shellgrill: { id: 'shellgrill', nameKo: '조개구이집', nameEn: 'Shellfish grill', open: 17, close: 2, table: 'grill_steel', grill: true, accent: 0xd0702a,
    greetKo: '어서 와요. 잡아 온 거 있으면 상차림 값만 받고 구워 드려요.', greetEn: "Welcome. Bring your own catch and you only pay for the table.", stayMin: 60, buysProduce: false },
  gukbap: { id: 'gukbap', nameKo: '국밥집', nameEn: 'Gukbap house', open: 0, close: 0, table: 'floor', grill: false, accent: 0x8a5a2a,
    greetKo: '앉아요. 국물 금방 나가.', greetEn: 'Sit down. The soup is coming.', stayMin: 22, buysProduce: true },
  baekban: { id: 'baekban', nameKo: '백반집', nameEn: 'Home-style diner', open: 7, close: 21, table: 'floor', grill: false, accent: 0x5a7a3a,
    greetKo: '어서 와요. 오늘 반찬 맛있게 됐어요.', greetEn: 'Come in. The side dishes came out well today.', stayMin: 28, buysProduce: true },
  pocha: { id: 'pocha', nameKo: '포장마차', nameEn: 'Pojangmacha', open: 18, close: 3, table: 'plastic_round', grill: false, accent: 0xd8603a,
    greetKo: '어서 와요. 아무 데나 앉아요.', greetEn: 'Come in. Sit anywhere.', stayMin: 70, buysProduce: false },
  chinese: { id: 'chinese', nameKo: '중식당', nameEn: 'Chinese restaurant', open: 11, close: 21, table: 'rotary', grill: false, accent: 0xb02a3a,
    greetKo: '어서 오세요. 몇 분이세요?', greetEn: 'Welcome. How many?', stayMin: 35, buysProduce: false },
  snack: { id: 'snack', nameKo: '분식 · 간식', nameEn: 'Snack bar', open: 10, close: 22, table: 'two_seat', grill: false, accent: 0xe0a030,
    greetKo: '어서 오세요. 주문은 여기서 해요.', greetEn: 'Hi. Order here.', stayMin: 18, buysProduce: false },
};

export const DINE_STYLE_IDS = Object.keys(DINE_STYLES) as DineStyle[];

/** 화면 이름으로 가르는 폴백 — `tools/classify_dine.py` RULES와 같은 차례 · 같은 낱말 */
const NAME_RULES: [DineStyle, RegExp][] = [
  ['pocha', /포차|포장마차|주막|호프|술집|이자카야|선술집|펍|pub/i],
  ['shellgrill', /조개|가리비|굴구이|생선구이|조개구이|장어구이|꼼장어|곰장어|양미리|도루묵/],
  ['sashimi', /횟|회센터|회 센터|활어|물회|대게|홍게|킹크랩|수산|해녀|전복|해물|해산|곰치|복국|복어|아구|아귀|게장|문어|오징어|멍게|성게|매운탕|초밥|스시|일식|사시미|고등어|갈치|옥돔|자리|섭/],
  ['gukbap', /국밥|해장국|순대국|설렁탕|곰탕|감자탕|뼈해장|갈비탕/],   // 370 — 「돼지국밥」 · 「갈비탕」이 고깃집으로 가지 않게 고깃집보다 먼저
  ['bbq', /고기|갈비|삼겹|숯불|정육|한우|돼지|흑돼지|곱창|막창|닭갈비|오리|불고기|양꼬치|생고기|목살|연탄|구이|바베큐|바비큐|고깃/],
  ['chinese', /반점|중화|짬뽕|짜장|마라|중국|향|루$|각$|성$|원$/],
  ['snack', /분식|김밥|떡볶이|치킨|통닭|피자|버거|돈까스|돈가스|라멘|우동|파스타|스테이크|레스토랑|브런치|샌드|타코|카레|쌀국수|베트남|Pizza|Burger|Chicken|맥도|롯데리아|맘스|서브웨이|KFC/],
  ['gukbap', /국밥|해장|순대|설렁|곰탕|감자탕|국수|칼국수|냉면|막국수|순두부|밀면|뚝배기|탕$|탕 |추어|두부/],
  ['baekban', /식당|밥상|백반|한정식|기사|집밥|밥집|한식|정식/],
];

/** 0 ~ 1 해시(가게마다 고정) */
function hash01(n: number): number {
  return ((Math.imul(Math.abs(n | 0), 2654435761) >>> 0) / 4294967296);
}

/** 화면 이름으로 갈래 — 모르면 해시로 백반 · 고깃집 · 국밥 … (도구의 내륙 비율) */
export function dineStyleFromName(name: string, seed: number): DineStyle {
  for (const [k, re] of NAME_RULES) if (re.test(name)) return k;
  const u = hash01(seed);
  const mix: [DineStyle, number][] = [['baekban', 0.35], ['bbq', 0.25], ['gukbap', 0.15], ['snack', 0.1], ['chinese', 0.08], ['pocha', 0.07]];
  let acc = 0;
  for (const [k, w] of mix) { acc += w; if (u < acc) return k; }
  return 'baekban';
}

/** 노포인가 — 고깃집은 드럼통 탁자(이름에 「연탄」이 있거나 가게 해시 40%) */
export function dineIsOld(style: DineStyle, name: string, seed: number): boolean {
  if (style !== 'bbq') return false;
  return /연탄|노포|원조|옛날/.test(name) || hash01(seed * 31 + 7) < 0.4;
}

/** 이 가게의 탁자 */
export function dineTableOf(style: DineStyle, name: string, seed: number): DineTable {
  return dineIsOld(style, name, seed) ? 'grill_drum' : DINE_STYLES[style].table;
}

/** 지금(KST 시 · 분) 영업 중인가 — 자정 넘김 · 24시간 포함 */
export function dineIsOpen(style: DineStyle, hour: number, minute = 0): boolean {
  const d = DINE_STYLES[style];
  if (d.open === d.close) return true;
  const t = hour + minute / 60;
  return d.close > d.open ? t >= d.open && t < d.close : t >= d.open || t < d.close;
}
