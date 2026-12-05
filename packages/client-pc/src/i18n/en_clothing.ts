/**
 * @file en_clothing.ts
 * @description 359(2) 겉옷 · 우산 · 옷가게 · 브랜드 매장 영어 사전.
 * 옷 이름은 core `CLOTHING_SPECS`의 `nameEn`에서 바로 만든다(색 갈래 포함). 설명 · 가게 말은 손으로.
 */
import { CLOTHING_SPECS, CLOTHING_BRANDS } from '@tra/core';

const NAMES: Record<string, string> = Object.fromEntries(CLOTHING_SPECS.map((s) => [s.nameKo, s.nameEn]));
const BRANDS: Record<string, string> = Object.fromEntries(Object.values(CLOTHING_BRANDS).map((b) => [`${b.nameKo} ${b.logo}`, b.logo]));

export const EN_CLOTHING: Record<string, string> = {
  ...NAMES,
  ...BRANDS,
  // 옷 설명
  '두툼하지만 무겁고 솔기가 금방 터진다. 바다 바람은 그럭저럭 막는다.': 'Thick but heavy, and the seams split fast. Keeps the sea wind out, more or less.',
  '어깨 배색이 들어간 중간 값 패딩. 가볍고 오래 입는다.': 'A mid-priced puffer with contrast shoulders. Light and long-lasting.',
  '방수 겉감에 가슴 반사띠. 물보라 맞는 갯바위에서 버틴다.': 'Waterproof shell with a reflective chest band. Holds up on spray-soaked rocks.',
  '거위털을 채운 고급 다운. 가장 가볍고 가장 따뜻하다.': 'Premium goose down. The lightest and the warmest.',
  '얇은 누빔 조끼. 쌀쌀한 날 한 겹.': 'A thin quilted vest. One layer for a chilly day.',
  '가볍게 걸치는 누빔 조끼. 팔이 자유로워 던지기가 편하다.': 'A light quilted vest. Free arms make casting easy.',
  '다운을 얇게 채운 조끼. 무게를 거의 느끼지 못한다.': 'A thinly filled down vest. You barely feel it.',
  '얇은 비닐 우비. 갑자기 쏟아질 때 한나절 버틴다.': 'A thin plastic poncho. Lasts half a day in a sudden downpour.',
  '노란 비옷. 솔기로 물이 조금씩 샌다.': 'A yellow raincoat. Water seeps in a little at the seams.',
  '심실링 방수 겉옷. 비도 물보라도 들이치지 않는다.': 'Seam-sealed rain shell. Neither rain nor spray gets in.',
  '숨 쉬는 방수 막. 오래 입어도 안이 눅눅하지 않다.': 'A breathable waterproof membrane. Stays dry inside all day.',
  '투명 비닐우산. 살이 약해 금방 휜다.': 'A clear plastic umbrella. Weak ribs bend fast.',
  '검은 장우산. 무겁지만 넉넉하다.': 'A long black umbrella. Heavy but roomy.',
  '튼튼한 살 여덟 개. 바닷바람에도 잘 뒤집히지 않는다.': 'Eight sturdy ribs. Rarely flips in the sea wind.',
  '단추 하나로 펴지는 가벼운 우산.': 'A light umbrella that opens at the press of a button.',
  // 가게
  '옷가게': 'Clothing Store', '브랜드 매장': 'Brand Store', '옷가게 · 브랜드 매장': 'Clothing & Brand Stores',
  '바닷바람 막을 거 찾으세요? 패딩은 저쪽이에요.': 'Looking for something against the sea wind? Puffers are over there.',
  '어서 오세요. 이번 철 새로 들어온 겉옷이 있어요.': "Welcome. This season's new outerwear just came in.",
  '날이 차죠? 겉옷은 이쪽이에요.': "Chilly out, right? Outerwear's this way.",
  '어서 오세요. 이번 철 새로 들어온 거 보세요.': "Welcome. Have a look at this season's arrivals.",
  // 수선
  '수선하기': 'Mend', '수선': 'Mend', '수선 불가': "Can't mend", '닳은 옷이 없습니다.': 'Nothing worn out.',
  '수선할 옷을 먼저 고르세요.': 'Pick something to mend first.', '일회용이라 고칠 수 없습니다.': "It's disposable — it can't be mended.",
  '수선\n닳은 옷': 'Mend\nworn clothes',
  // 상세보기
  '내구도': 'Durability', '따뜻함': 'Warmth', '비 막기': 'Rain', '다 닳음 — 효과 절반': 'Worn out — half effect', '우산': 'Umbrella', '상의': 'Top',
};
