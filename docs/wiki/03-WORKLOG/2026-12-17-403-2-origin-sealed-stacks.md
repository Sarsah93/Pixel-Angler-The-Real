# 403(2)차 — 산지별 칸 나누기(산지 도장 칸 `<id>@<지역>`)

| | |
|---|---|
| **날짜** | 2026-12-17 |
| **시스템** | `인벤` · `경제(특산)` · `홈(텃밭)` |
| **트리거** | 403 잔여 질문 「산지별 칸 나누기 / 지금처럼 두기」 → 사용자 「너 추천대로 우선 해봐. (아마 산지별 칸 나누기를 추천하려나?)」 |
| **커밋** | (커밋 뒤 적는다) |
| **빌드·타입체크** | 3/3 · 루트 typecheck 0 · core 시험 1,081(새 4) |

---

## 1. 배경

- 295차 섞임 규칙: 같은 id 칸에 산지가 다른 것이 들어오면 원산지를 지운다(`existing.originRegion = undefined`).
- 403에서 「포항초」는 포항 씨앗 + 포항 밭에서만 나게 됐는데, 가게에서 산 시금치 한 단과 한 칸에 쌓이는 순간 꼬리표가 사라졌다.
- 403 §6 잔여: 「같은 칸에 여느 시금치와 포항초가 섞이면 봉인이 지워진다 — 산지별 칸을 둘지는 따로 묻는다」.
- 사용자 답: 「너 추천대로 우선 해봐」 — 추천은 산지별 칸 나누기.

## 2. 설계 판단

### 2.1 섞이는 것은 두 갈래뿐

| 갈래 | 특산 열쇠 수 | 칸 | 섞이나 |
|---|---|---|---|
| 어획물 | 18 | 한 마리마다 다른 id(`inv_fish_…`) | 아니오 |
| 갯것 | 14 | 한 마리마다 다른 id(`inv_forage_…`) | 아니오 |
| 농산물 | 14(작물 17 id) | 같은 id에 수량 | **예** |
| 가공품 | 5 | 같은 id에 수량 | **예** |

### 2.2 방식

| 물음 | 고른 것 | 까닭 |
|---|---|---|
| 칸을 어떻게 가르나 | 특산이면 id를 `<카탈로그 id>@<지역>`으로 | 가방의 모든 창 · 단추 · 퀵슬롯은 **id로 칸을 가리킨다** — 같은 id 칸이 둘이면 `find` · `deleteInstance`가 엉뚱한 칸을 건드린다. id가 다르면 창 쪽은 손댈 것이 없다 |
| 한 칸 안에 산지별 수량 표 | 버림 | 팔 때 · 쓸 때 어느 몫을 쓰는지 UI가 복잡해진다 |
| 언제 찍나 | `canonicalizeItem`(불러오기 · `addItem` 둘 다 지난다) | 얻는 길(거두기 · 산나물 · 가공장 · 우편함 · 거래 · 보관함)을 하나하나 고치지 않는다 |
| 특산이 아닌 원산지 | 도장 없이 지금처럼(섞이면 지움) | 꼬리표가 서지 않는 원산지는 보이는 차이가 없다 |
| 같은 물건으로 셀 때 | `countOf` · `find` · `removeQty`가 도장 칸까지 | 요리 · 의뢰 · 방앗간 · 갈무리 · 가공장 · 심기가 카탈로그 id로 묻는다 |
| 뺄 때 순서 | 도장 없는 칸 먼저 | 특산(값 1.1 ~ 1.5배)을 남긴다 |
| 카탈로그 조회 | 조회 함수 입구에서 도장을 뗀다 | 282 개체 id(`#번호`)와 같은 길 — 부르는 곳이 아니라 받는 곳을 고친다 |

## 3. 변경

| 구분 | 파일 | 내용 |
|---|---|---|
| 수정 | [`core/src/rules/ItemInstance.ts`](../../../packages/core/src/rules/ItemInstance.ts) | `ITEM_ORIGIN_SEP`(`@`) · `unsealItemId` · `originSealOf` · `sealItemId` · `itemBaseId`가 도장도 뗀다 |
| 수정 | [`core/src/db-schema/CropDatabase.ts`](../../../packages/core/src/db-schema/CropDatabase.ts) | `parseProduceId`가 도장을 먼저 뗀다(→ `cropOfProduce` · `packOfLoose` · 날로 먹기 · 시세 · 판매 열쇠 전부) |
| 수정 | [`core/src/db-schema/NamulDishes.ts`](../../../packages/core/src/db-schema/NamulDishes.ts) | 나물 볶음 이름의 기본 id가 도장을 뗀다(다른 모듈을 import하지 않는 파일이라 글자로) |
| 신설 | [`core/src/rules/ItemOriginSeal.test.ts`](../../../packages/core/src/rules/ItemOriginSeal.test.ts) | 지킴 시험 4 |
| 수정 | [`client-pc/src/store/InventoryStore.ts`](../../../packages/client-pc/src/store/InventoryStore.ts) | `sealByOrigin`(canonicalize 안) · `stackIdOf` · `isSealedVariantOf` · `find` · `countOf` · `sealedVariantsOf` · `removeQty`(도장 없는 것 먼저) · `slotShortfall` · `hasStackFor`(뜯기 · 묶음 열기 · 포장 · 봉지) · 가공품 판매 열쇠 |
| 수정 | [`client-pc/src/data/SpecialtyTag.ts`](../../../packages/client-pc/src/data/SpecialtyTag.ts) | 가공품 특산 열쇠가 도장을 뗀다 |
| 수정 | [`client-pc/src/data/GiftTags.ts`](../../../packages/client-pc/src/data/GiftTags.ts) | `item:` 꼬리표는 카탈로그 id · 특산 꼬리표는 명산지 꼬리표와 한 길(`specialtyTagOf` — 「특」 등급 시금치도 포항초) |
| 수정 | [`client-pc/src/data/CropItems.ts`](../../../packages/client-pc/src/data/CropItems.ts) · [`ProcessedItems.ts`](../../../packages/client-pc/src/data/ProcessedItems.ts) · [`ItemVitals.ts`](../../../packages/client-pc/src/data/ItemVitals.ts) | 템플릿 · 설명 · 허기 · 수분 조회가 도장을 뗀다 |
| 수정 | [`client-pc/src/store/CureActions.ts`](../../../packages/client-pc/src/store/CureActions.ts) · [`FarmStore.ts`](../../../packages/client-pc/src/store/FarmStore.ts) | 갈무리 재료 · 심을 것 셈을 `countOf`로(도장 칸까지) |
| 수정 | [`client-pc/src/scenes/RegionFieldScene.ts`](../../../packages/client-pc/src/scenes/RegionFieldScene.ts) | 획득 알림 이름이 「포항 시금치 한 단」(`specialtyDisplayName`) |

## 4. 구조상 위치

- `인벤 → 아이템 id 체계 → 산지 도장 칸` — **계약 층**(아이템 id 문법이 하나 늘었다).
- 282 개체 id(`<id>#<번호>`)와 짝: 개체는 한 개씩, 도장 칸은 수량으로 쌓인다(`isInstanceId`는 `#`만 본다).
- 판정은 295 명산지 꼬리표(`specialtyTagOf`) 그대로 — 칸을 가르는 기준과 꼬리표가 서는 기준이 같다.

## 5. 검증

| 대상 | 방법 | 결과 |
|---|---|---|
| core 지킴 | `ItemOriginSeal.test.ts` | 4 통과(도장 찍기 · 떼기 · 개체 id 그대로 · 수확물 조회 · 나물 이름) · 전체 1,081 통과 |
| 합침 | 하네스 `s4032/h1.cjs` — 포항 시금치 3 · 가게 것 2 · 속초 것 1 | 칸 둘(`crop_spinach@gyeongbuk_pohang` ×3 · `crop_spinach` ×3) · `countOf` 6 |
| 값 | 같은 상태 · 포항 가게 / 부산 가게 | 도장 칸 900 / 1,040원(산지 밖 택배 차익) · 도장 없는 칸 600원 |
| 이름 · 선물 | `specialtyDisplayName` · `giftViewOf` | 「포항 시금치 한 단 (200g) · 상」 · `specialty:pohang_spinach`(「특」 등급도) |
| 빼기 | `removeQty('crop_spinach', 4)` | 도장 없는 3 → 도장 칸 1(남은 도장 칸 2) · 모자라면 false(아무것도 안 뺌) |
| 가공품 | 구룡포 과메기 5 · 속초 과메기 2 | 칸 둘 · 3,120 / 2,400원 · 「포항 과메기」 |
| 세이브 | 저장 → 불러오기 · 옛 세이브(도장 없는 id + 포항 원산지) | 그대로 · 옛 칸이 도장 칸으로 · 다시 넣으면 같은 칸에 쌓임 |
| 가공장 재료 | 울릉 명이 3 → 명이 장아찌 재료 셈 | 3(도장 칸도 센다) |
| 화면 | 가방 「음식」 탭 · 획득 알림 | 칸 다섯(포항 ×3 · 시금치 ×2 · 포항 특 · 과메기 ×5 · 과메기 ×2) · 도장 칸만 명산지 배지 · 알림 「포항 과메기 ×5」 |
| pageerror | 하네스 둘 | 0 |

## 6. 잔여

- 포장한 팩(대저 방울토마토 — 특산 열쇠는 낱개)은 여전히 특산이 아니다 — 포장 · 뜯기가 원산지를 넘기지 않는다(403 전과 같다).
- 갈무리를 한 시간 안에 걷으면 돌려받는 재료는 도장 없는 칸으로 들어간다(덜어 간 칸 id를 기록하지 않는다).
- 도장 칸 특산 마늘 · 감자를 씨로 심어도 그 고장 씨앗(`seedFrom`)으로 치지 않는다.
- 산지가 같은데 등급이 다른 칸은 지금처럼 따로다(`_sp` · `_nm`).

## 7. 위험·부작용

- **아이템 id에 `@`가 새로 들어간다** — id를 그대로 표 열쇠로 쓰는 새 코드는 `itemBaseId`(또는 `unsealItemId`)를 거쳐야 한다(시스템 페이지 함정에 올림).
- 옛 세이브의 특산 칸은 불러올 때 이름표가 바뀐다 — 퀵슬롯은 옛 id → 새 id 표(`idRemap`)로 옮겨지고, 옮겨지지 않은 참조도 `find`가 도장 칸을 찾는다.
- `find(카탈로그 id)`가 도장 칸을 돌려줄 수 있다 — 그 칸 수량만 보고 판단하는 곳은 셈이 모자랄 수 있다(갈무리 · 심기는 `countOf`로 고쳤다).
- 성능: `find` · `countOf`가 칸마다 `indexOf('@')` 한 번 — 가볍다.

## 8. 후속 반영

- [x] 워크로그 색인 · 인벤 시스템 페이지(함정) · 백로그 · AGENTS §9 · PLAN · CLAUDE
- [x] 아티팩트 다섯(남은 과업 · 구현 라이브러리 · 채비 순서도 · 위키 · 복셀 시안)
