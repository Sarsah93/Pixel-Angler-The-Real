/**
 * @file en_forage.ts
 * @description 인-맵 채집(해루질)·어장·통발 영어 사전 (121차). 키 = 코드 원문. `en.ts` EN_DICT에 합쳐진다.
 * 수치가 끼는 문장(스팟 힌트·단속·침지 라벨)은 `en.ts` EN_RULES의 121차 규칙이 캡처 재번역한다.
 */
export const EN_FORAGE: Record<string, string> = {
  // ── 356차 들꽃 ──
  '해당화': 'Beach rose', '갯메꽃': 'Beach morning glory', '원추리': 'Daylily', '수국': 'Hydrangea', '해국': 'Seashore aster',
  '구절초': 'Korean chrysanthemum', '유채꽃': 'Canola flower', '동백꽃': 'Camellia', '들꽃': 'Wildflowers', '들풀': 'Wild Plants',
  '모래언덕': 'Sand dunes', '갯바위 위': 'Atop the rocks', '길가 풀밭': 'Roadside grass', '들판': 'Open fields',
  '떨어진 꽃을 줍는다': 'Gather fallen blooms', '한 송이씩 꺾는다': 'Pick one stem at a time', '압화로 남겼다': 'Kept as a pressed flower',
  '줍기': 'Pick up', '싱싱함': 'Fresh', '조금 시듦': 'Wilting', '시듦': 'Wilted', '말라 버림': 'Dried up',
  '갓 꺾은 꽃. 꽃잎이 팽팽하다.': 'Freshly picked. The petals are firm.',
  '꽃잎 끝이 조금 처졌다. 아직 건넬 만하다.': 'The petal tips droop a little. Still fine to give.',
  '꽃잎이 축 늘어졌다. 곧 말라 버린다.': 'The petals hang limp. It will dry out soon.',
  '바싹 말라 버렸다. 선물로는 어렵다.': 'Dried right out. Not much of a gift now.',
  '꽃이 피어 있다': 'In bloom', '꽃을 책 사이에 끼우기': 'Press a flower in a book', '어느 꽃을': 'Which flower', '잘 말랐다': 'Nicely dried',
  '꽃다발 묶기': 'Tie a bouquet', '꽃병': 'Vase', '[F] 꽃병': '[F] Vase', '꽃 바꾸기': 'Change flowers', '시든 꽃 치우기': 'Clear the wilted flowers',
  '말라 버린 꽃을 치웠다': 'Cleared away the dried flowers', '꽃이 꽂혀 있다': 'Flowers are in it', '꽂을 꽃이 없다': 'No flowers to put in',
  '꺾은 꽃을 꽂아 두면 가방보다 두 배 오래 간다.': 'Flowers kept in it last twice as long as in your bag.', '꽃다발': 'Bouquet', '압화': 'Pressed flower', '봉오리가 맺혔다': 'In bud', '가방이 가득 찼습니다': 'Your bag is full',
  // ── 도구·아이템 ──
  '헤드랜턴 (800lm)': 'Headlamp (800 lm)', '채집 집게': 'Foraging Tongs', '채집 갈고리': 'Foraging Gaff',
  '해루질 도구': 'Foraging Tools', '통발': 'Trap', '채집물': 'Foraged',
  '맨손': 'bare hands', '집게': 'tongs', '뜰채': 'dip net', '갈고리': 'gaff',
  // ── 어장 ──
  '마을어장': 'village fishery', '협동양식장': 'co-op farm', '정치망': 'set net', '패류 양식장': 'shellfish farm',
  '가두리 양식장': 'cage farm', '어장': 'fishery',
  '(채취 금지)': '(no gathering)',
  // ── 힌트·상태 ──
  '던질 자리를 물 위에서 클릭하세요': 'Click on the water where you want to throw it',
  '여기에는 놓을 수 없습니다': 'You cannot place it here',
  '물 위에만 놓을 수 있습니다': 'Only on water', '너무 멉니다 — 물가에 더 가까이': 'Too far — get closer to the water',
  '뭍에서 너무 먼 물입니다': 'Too far from shore', '이미 통발이 있습니다': 'There is already a trap here',
  '통발이 없습니다 — 직판장에서 구매': 'No traps — buy one at the fish market', '통발이 없습니다': 'No traps',
  '미끼가 없습니다': 'No bait', '설치 불가': 'Cannot deploy',
  '통발 조업 기본 면허가 필요합니다 — L 면허 창': 'Basic trap licence required — press L',
  '해루질 입문 허가가 필요합니다 — L 면허 창': 'Basic gleaning permit required — press L',
  '지금은 위험합니다': 'Too dangerous right now',
  '너울에 미끄러졌다! 갯바위 주의': 'Slipped on the swell! Mind the rocks', '이끼에 미끄러졌다!': 'Slipped on the algae!',
  '쿨러와 인벤토리가 가득 찼습니다 — 놓아주었습니다': 'Cooler and inventory are full — released',
  '통발이 조류에 쓸려 사라졌다…': 'The trap was swept away by the current…', '빈 통발…': 'Empty trap…',
  '낮에는 야행성 생물이 숨는다 — 야간(일몰 후)이 적기': 'Nocturnal creatures hide by day — after sunset is best',
  '조위가 높다 — 간조 전후가 적기': 'Tide is high — around low tide is best',
  '통발 놓기': 'Set a Trap', '통발 (보유)': 'Traps (owned)', '미끼': 'Bait', '없음 — 직판장에서 구매': 'None — buy at the fish market', '낱개 미끼 없음 — 가방에서 갑을 열어 주세요': 'No loose bait — open a pack in your bag',
  '통발과 미끼를 고르세요': 'Choose a trap and bait', '설치 위치 고르기': 'Choose a spot', '심화': 'adv.', '기본': 'basic',
  '설치 = 통발 1 + 미끼 1 소모 · 수거 시 통발 반환(분실·파손 제외) · 침지는 실시간 · 산란기 도루묵(10~12월) 포획은 조례 위반':
    'Deploy = 1 trap + 1 bait · trap returned on retrieval (unless lost/broken) · soak time is real time · sandfish caught in spawning season (Oct–Dec) violates the ordinance',
  '분실/파손': 'lost/broken', '수거 적기': 'ready', '수거 없음': 'no catch', '수확 없음': 'no catch',
  '[통발] 분실된 통발을 정리했습니다': '[Trap] Cleared the lost trap',
  '갯바위 채집은 추후 개방됩니다': 'Rock gathering opens later',
  // ── 도움말 ──
  '채집 · 통발': 'Gleaning · Traps', '해루질 (인-맵 채집)': 'Gleaning (in-map foraging)', '강원 조례 규제': 'Gangwon ordinance',
  '통발 조업': 'Trap fishing',
};
