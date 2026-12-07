/**
 * @file dine.cjs
 * @description 370차 — 식당 갈래 메뉴 그림(고깃집 · 조개구이 · 국밥 · 백반 · 포차 · 중식 · 분식 · 횟집 물회 · 회덮밥 · 마트 삼겹살).
 *  새 키(`art_dine_*`) — `ids`로 어느 아이템이 쓰는지 잇는다(`item_cards.cjs`가 `ItemImages.ts`를 쓴다). 지금 아이템은 16px 손그림(`px:it_dish_*`)이다.
 *  한 그림 = 가방 한 칸(한 그릇 · 한 접시 · 1인분 한 판). 날고기는 굽기 전 생고기 — 쟁반 위.
 *  생성 `NODE_USE_ENV_PROXY=1 node tools/gemini_item_art.cjs --looks tools/item_looks/dine.cjs --out <폴더>` · 설치는 같은 줄에 `--install`.
 */
'use strict';

const REF_FOOD = ['packages/client-pc/public/food/stew_red_whole.png', 'packages/client-pc/public/food/grill_fish.png', 'food assets/crops/asis/crop_strawberry.png'];
const REF_RAW = ['food assets/tackle/it_krill_block.png', 'packages/client-pc/public/food/grill_fish.png', 'food assets/crops/asis/crop_strawberry.png'];
const WHITE = '흰 그릇도 진한 윤곽선과 연회색 그늘로 또렷하게.';
const it = (key, id, file, nameKo, nameEn, aspect, refs, look, opt = {}) => [key, { ids: [id], file, nameKo, nameEn, aspect, refs, look, ...opt }];

module.exports = Object.fromEntries([
  // ── 고깃집 날것(1인분) ──
  it('art_dine_pork_belly', 'dine_pork_belly', 'dine_pork_belly.png', '생삼겹살 1인분', 'Pork belly (raw)', '4:3', REF_RAW,
    '굽기 전 생삼겹살 1인분 — 작은 은색 스테인리스 쟁반 위에 두툼하게 썬 삼겹살 네 줄. 분홍 살과 흰 비계가 층층이 보인다. 양념 없음.'),
  it('art_dine_pork_neck', 'dine_pork_neck', 'dine_pork_neck.png', '목살 1인분', 'Pork neck (raw)', '4:3', REF_RAW,
    '굽기 전 생 돼지 목살 1인분 — 작은 은색 쟁반 위에 두툼한 목살 덩이 세 장. 진한 분홍 살에 흰 마블이 가늘게 퍼져 있다.'),
  it('art_dine_black_pork', 'dine_black_pork', 'dine_black_pork.png', '흑돼지 1인분', 'Jeju black pork (raw)', '4:3', REF_RAW,
    '굽기 전 제주 흑돼지 오겹살 1인분 — 나무 도마 위에 껍질째 두껍게 썬 고기 세 덩이. 껍질 쪽에 검은 털 자국 점, 두꺼운 흰 비계, 분홍 살.'),
  it('art_dine_beef_galbi', 'dine_beef_galbi', 'dine_beef_galbi.png', '양념 소갈비 1인분', 'Marinated beef short rib (raw)', '4:3', REF_RAW,
    '굽기 전 양념 소갈비 1인분 — 둥근 은색 접시 위에 뼈가 붙은 채 넓게 펼친 갈빗살 두 대. 간장 양념에 재워 진한 적갈색 · 윤기 · 깨 · 송송 썬 파.'),
  it('art_dine_ssam', 'dine_ssam', 'dine_ssam.png', '쌈 채소 한 바구니', 'Lettuce wraps', '1:1', REF_FOOD,
    '작은 플라스틱 소쿠리 하나에 담긴 쌈 채소 — 초록 상추 잎 여러 장 · 깻잎 몇 장 · 위에 풋고추 두 개와 마늘 몇 쪽.'),
  it('art_dine_doenjang', 'dine_doenjang', 'dine_doenjang.png', '된장찌개', 'Doenjang stew', '1:1', REF_FOOD,
    '검은 뚝배기 하나에 보글보글 끓는 된장찌개 — 갈색 국물 · 두부 깍둑 · 애호박 · 감자 · 송송 썬 파 · 빨간 고추 몇 점.'),
  it('art_dine_naengmyeon', 'dine_naengmyeon', 'dine_naengmyeon.png', '물냉면', 'Cold buckwheat noodles', '1:1', REF_FOOD,
    '스테인리스 냉면 그릇 하나 — 연한 갈색 살얼음 육수에 가는 회갈색 메밀면 한 타래, 위에 삶은 달걀 반쪽 · 오이채 · 배 한 조각 · 편육 한 장.'),
  // ── 조개구이 ──
  it('art_dine_shell_platter', 'dine_shell_platter', 'dine_shell_platter.png', '조개 모둠', 'Shellfish platter (raw)', '4:3', REF_RAW,
    '굽기 전 조개 모둠 — 넓은 은색 쟁반 위에 껍데기째인 가리비 · 대합 · 키조개 · 홍합 여러 개가 수북이. 가리비는 주황 살이 보이게 반쯤 벌어졌다.'),
  it('art_dine_jogaetang', 'dine_jogaetang', 'dine_jogaetang.png', '조개탕', 'Clear clam soup', '1:1', REF_FOOD,
    '흰 사기 대접 하나에 맑은 조개탕 — 투명한 연한 국물에 입 벌린 바지락 · 모시조개가 가득, 송송 썬 파 · 빨간 고추 몇 점. ' + WHITE, { keepWhite: true }),
  // ── 국밥 · 백반 ──
  it('art_dine_dwaeji_gukbap', 'dine_dwaeji_gukbap', 'dine_dwaeji_gukbap.png', '돼지국밥', 'Pork soup with rice', '1:1', REF_FOOD,
    '검은 뚝배기 하나에 뽀얀 흰 국물 돼지국밥 — 얇게 썬 수육 여러 장 · 송송 썬 파가 듬뿍 · 붉은 다대기 한 숟가락.'),
  it('art_dine_haejangguk', 'dine_haejangguk', 'dine_haejangguk.png', '해장국', 'Hangover soup', '1:1', REF_FOOD,
    '검은 뚝배기 하나에 얼큰한 해장국 — 붉은 기 도는 국물 · 우거지 · 선지 덩이 몇 개 · 콩나물 · 파.'),
  it('art_dine_sundae', 'dine_sundae', 'dine_sundae.png', '순대 한 접시', 'Blood sausage plate', '4:3', REF_FOOD,
    '흰 접시 하나에 순대 한 접시 — 검붉은 찹쌀순대를 동그랗게 썬 조각 여러 개 · 옆에 머리 고기 몇 점 · 간 한 조각 · 작은 소금 종지. ' + WHITE, { keepWhite: true }),
  it('art_dine_baekban', 'dine_baekban', 'dine_baekban.png', '백반 정식', 'Home-style set meal', '4:3', REF_FOOD,
    '작은 갈색 쟁반 하나 위의 백반 한 상 — 흰 쌀밥 공기 · 김치찌개 한 그릇 · 작은 반찬 접시 넷(배추김치 · 콩나물 · 계란말이 · 멸치볶음). ' + WHITE, { keepWhite: true }),
  it('art_dine_kimchi_jjigae', 'dine_kimchi_jjigae', 'dine_kimchi_jjigae.png', '김치찌개', 'Kimchi stew', '1:1', REF_FOOD,
    '작은 양은 냄비 하나에 끓는 김치찌개 — 붉은 국물 · 묵은 김치 · 두부 · 돼지고기 몇 점 · 파.'),
  // ── 포차 ──
  it('art_dine_eomuktang', 'dine_eomuktang', 'dine_eomuktang.png', '어묵탕', 'Fish cake soup', '1:1', REF_FOOD,
    '얕은 양은 냄비 하나에 어묵탕 — 맑은 국물에 꼬치에 꿴 물결 어묵 몇 개 · 둥근 무 조각 · 쑥갓 · 꼬치 끝이 냄비 밖으로 나와 있다.'),
  it('art_dine_gyeranmari', 'dine_gyeranmari', 'dine_gyeranmari.png', '계란말이', 'Rolled omelette', '4:3', REF_FOOD,
    '흰 직사각 접시 하나에 두툼한 노란 계란말이를 썬 조각 여섯 개가 한 줄 — 단면에 당근 · 파 점이 보인다 · 위에 케첩 한 줄. ' + WHITE, { keepWhite: true }),
  // ── 중식 ──
  it('art_dine_jjajang', 'dine_jjajang', 'dine_jjajang.png', '짜장면', 'Jajangmyeon', '1:1', REF_FOOD,
    '흰 사기 그릇 하나에 짜장면 — 굵은 노란 면 위에 검은 춘장 소스 · 깍둑 감자 · 양파 · 오이채 몇 가닥. ' + WHITE, { keepWhite: true }),
  it('art_dine_jjamppong', 'dine_jjamppong', 'dine_jjamppong.png', '짬뽕', 'Spicy seafood noodle soup', '1:1', REF_FOOD,
    '큰 흰 그릇 하나에 짬뽕 — 새빨간 국물 · 면 · 홍합 껍데기 여러 개 · 오징어 · 양배추 · 양파. ' + WHITE, { keepWhite: true }),
  it('art_dine_tangsuyuk', 'dine_tangsuyuk', 'dine_tangsuyuk.png', '탕수육', 'Sweet and sour pork', '4:3', REF_FOOD,
    '흰 접시 하나에 노릇하게 튀긴 탕수육 조각 수북이 — 위에 반투명한 주황 새콤달콤 소스 · 당근 · 오이 · 목이버섯. ' + WHITE, { keepWhite: true }),
  // ── 분식 ──
  it('art_dine_tteokbokki', 'dine_tteokbokki', 'dine_tteokbokki.png', '떡볶이', 'Tteokbokki', '1:1', REF_FOOD,
    '얕은 초록 멜라민 접시 하나에 떡볶이 — 윤기 나는 빨간 고추장 양념의 가래떡 · 세모 어묵 · 삶은 달걀 반쪽 · 파.'),
  it('art_dine_gimbap', 'dine_gimbap', 'dine_gimbap.png', '김밥 한 줄', 'Gimbap roll', '4:3', REF_FOOD,
    '은박지 위에 썰어 놓은 김밥 한 줄 — 검은 김 · 흰 밥 · 단면에 노란 단무지 · 주황 당근 · 초록 시금치 · 분홍 햄 · 노란 계란.'),
  it('art_dine_chicken', 'dine_chicken', 'dine_chicken.png', '후라이드 치킨', 'Fried chicken', '4:3', REF_FOOD,
    '종이 깔린 갈색 바구니 하나에 바삭한 황금색 후라이드 치킨 조각 여러 개 — 다리 · 날개 · 몸통 조각.'),
  // ── 횟집 ──
  it('art_dine_mulhoe', 'dine_mulhoe', 'dine_mulhoe.png', '물회', 'Cold raw fish soup', '1:1', REF_FOOD,
    '스테인리스 대접 하나에 물회 — 붉은 살얼음 육수에 흰 회 썬 것 · 채 썬 배 · 오이 · 상추 · 깨 · 위에 얼음 조각.'),
  it('art_dine_hoedeopbap', 'dine_hoedeopbap', 'dine_hoedeopbap.png', '회덮밥', 'Raw fish bibimbap', '1:1', REF_FOOD,
    '넓은 흰 대접 하나에 회덮밥 — 밥 위에 채 썬 상추 · 깻잎 · 오이 · 당근, 가운데 분홍 · 흰 회 조각 수북이, 빨간 초고추장 한 줄 · 깨. ' + WHITE, { keepWhite: true }),
  // ── 마트 ──
  it('art_cook_pork_belly', 'cook_pork_belly', 'cook_pork_belly.png', '삼겹살 (300g)', 'Pork belly pack', '4:3', REF_RAW,
    '마트 정육 포장 — 흰 스티로폼 트레이에 투명 랩을 씌운 생삼겹살 여러 줄(분홍 살 · 흰 비계 층). 라벨은 글자 없이 빨간 띠만.', { keepWhite: true }),
]);
