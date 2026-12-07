/**
 * @file en_dine.ts
 * @description 370차 식당 넓히기 영어 사전 — 갈래 이름 · 인사 · 메뉴 이름 · 설명 · 「구워 먹기」 문구.
 * 키 = 코드에 적힌 한국어 원문 그대로. `en.ts`의 EN_DICT에 합쳐진다. 수치가 끼는 문장은 `EN_DINE_RULES`.
 */
type Rule = [RegExp, string | ((m: RegExpExecArray, tr: (s: string) => string) => string)];

export const EN_DINE: Record<string, string> = {
  // ── 갈래 ──
  '횟집': 'Raw-fish restaurant', '고깃집': 'Korean barbecue', '조개구이집': 'Shellfish grill', '노포 국밥': 'Old-style soup house',
  '국밥집': 'Soup house', '백반집': 'Home-style diner', '포장마차': 'Street tent bar', '중식당': 'Chinese restaurant', '분식 · 간식': 'Snack bar', '분식': 'Snack bar',
  // ── 인사 ──
  '어서 오세요. 오늘 들어온 거 수조에 다 있어요.': 'Come in. Everything that came in today is in the tank.',
  '어서 오세요. 불 금방 넣어 드릴게요.': "Come in. I'll bring the coals right away.",
  '어서 와요. 잡아 온 거 있으면 상차림 값만 받고 구워 드려요.': 'Welcome. Bring your own catch and you only pay for the table.',
  '앉아요. 국물 금방 나가.': 'Sit down. The soup is coming.',
  '어서 와요. 오늘 반찬 맛있게 됐어요.': 'Come in. The side dishes came out well today.',
  '어서 와요. 아무 데나 앉아요.': 'Come in. Sit anywhere.',
  '어서 오세요. 몇 분이세요?': 'Welcome. How many?',
  '어서 오세요. 주문은 여기서 해요.': 'Hi. Order here.',
  // ── 메뉴 ──
  '물회': 'Cold raw fish soup', '회덮밥': 'Raw fish rice bowl',
  '생삼겹살 1인분 (200g)': 'Pork belly, 1 serving (200g)', '목살 1인분 (200g)': 'Pork neck, 1 serving (200g)',
  '흑돼지 1인분 (200g)': 'Jeju black pork, 1 serving (200g)', '양념 소갈비 1인분 (250g)': 'Marinated beef short rib, 1 serving (250g)',
  '쌈 채소 한 바구니': 'Basket of lettuce wraps', '된장찌개': 'Doenjang stew', '물냉면': 'Cold buckwheat noodles',
  '조개 모둠 (600g)': 'Shellfish platter (600g)', '조개탕': 'Clear clam soup',
  '돼지국밥': 'Pork soup with rice', '해장국': 'Hangover soup', '순대 한 접시': 'Plate of sundae',
  '백반 정식': 'Home-style set meal', '김치찌개': 'Kimchi stew',
  '어묵탕': 'Fish cake soup', '계란말이': 'Rolled omelette',
  '짜장면': 'Jajangmyeon', '짬뽕': 'Spicy seafood noodles', '탕수육 (소)': 'Sweet and sour pork (small)',
  '떡볶이': 'Tteokbokki', '김밥 한 줄': 'Gimbap roll', '후라이드 치킨 반 마리': 'Half fried chicken',
  '삼겹살 (300g)': 'Pork belly (300g)',
  '생삼겹살': 'Pork belly', '목살': 'Pork neck', '흑돼지': 'Jeju black pork', '양념 소갈비': 'Marinated beef short rib', '조개 모둠': 'Shellfish platter', '탕수육': 'Sweet and sour pork',
  // ── 메뉴 설명 ──
  '살얼음 육수에 회 · 채소 · 국수. 더운 날 바닷가의 한 그릇.': 'Raw fish, vegetables and noodles in icy broth. A seaside bowl for a hot day.',
  '밥 위에 회와 채소 · 초고추장.': 'Raw fish and vegetables over rice, with chili sauce.',
  '연탄 석쇠에 직접 굽는다.': 'Grill it yourself on the briquette grate.',
  '두툼하게 썬 목살. 탁자 석쇠에 굽는다.': 'Thick-cut pork neck. Grill it at the table.',
  '껍질째 두껍게 썬 제주 흑돼지.': 'Thick-cut Jeju black pork with the skin on.',
  '간장 양념에 재운 소갈비. 간이 되어 있다.': 'Short rib marinated in soy sauce. Already seasoned.',
  '상추 · 깻잎. 구이에 곁들이면 한 끼가 든든해진다.': 'Lettuce and perilla leaves. Wrap your grilled meat for a filling meal.',
  '고기 먹고 마지막에 밥 한 공기와.': 'With a bowl of rice after the meat.',
  '고깃집 후식 냉면.': 'Cold noodles to finish a barbecue.',
  '가리비 · 대합 · 키조개. 탁자 석쇠에 올린다.': 'Scallops, clams and pen shells. Put them on the table grate.',
  '맑게 끓인 조개 국물.': 'Clear clam broth.',
  '뽀얀 국물에 밥을 말아 먹는다.': 'Rice in a milky pork broth.',
  '새벽 뱃일 끝나고 먹는 한 그릇.': 'A bowl after the dawn boat work.',
  '찹쌀순대 · 머리 고기 · 내장.': 'Sticky-rice sausage, head meat and offal.',
  '밥 · 국 · 반찬 여섯 가지. 그날 들어온 것으로.': 'Rice, soup and six side dishes from what came in today.',
  '묵은지로 끓인 찌개.': 'Stew made with aged kimchi.',
  '큰 냄비에 어묵 · 무 · 꼬치. 둘이 나눠 먹는다.': 'Fish cakes, radish and skewers in a big pot. Made for two.',
  '두툼하게 만 계란말이.': 'A thick rolled omelette.',
  '춘장에 볶은 짜장. 빨리 나온다.': 'Noodles in black bean sauce. Comes out fast.',
  '해물을 넣은 얼큰한 국물.': 'Spicy broth with seafood.',
  '튀긴 돼지고기에 새콤달콤한 소스.': 'Fried pork with sweet and sour sauce.',
  '고추장 떡볶이 한 접시.': 'A plate of rice cakes in chili paste.',
  '들고 나가 먹기 좋다.': 'Good to take out.',
  '바삭하게 튀긴 닭.': 'Crispy fried chicken.',
  '석쇠 · 팬에 굽는다. 냉장고에 두면 오래간다.': 'Grill or pan-fry it. Keeps longer in the fridge.',
  // ── 구워 먹기 ──
  '구워 먹기': 'Grill at the table', '소금 한 줌': 'A pinch of salt', '돈이 모자란다': 'Not enough money',
  '내고 굽기': 'Pay and grill', '연탄은 가게에서 넣어 줍니다': 'The shop brings the briquettes',
  '가게 석쇠입니다': "It's the shop's grate", '가게 화덕입니다': "It's the shop's grill",
  '[식당] 석쇠에 남긴 것은 가게에서 치웠다': '[Restaurant] The shop cleared what you left on the grate',
  '연탄 화덕': 'Briquette grill',
};

export const EN_DINE_RULES: Rule[] = [
  [/^상차림 값 ([\d,]+)원$/, 'Table charge ₩$1'],
];
