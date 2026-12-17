# 403차 — 지역 텃밭 2단계(필드 밭 · 밀린 사용료 · 알림 · 그 고장 씨앗 · 고장 날씨 · 자기 밭만)

| | |
|---|---|
| **날짜** | 2026-12-17 |
| **시스템** | `홈(텃밭)` · `지역 빌린 밭` · `경제` · `알림` |
| **트리거** | 사용자 「403 바로 시작」 — 앞서 「모두 추천대로」(지역 텃밭 2단계 다섯) + 「각자 자기 밭만 보이도록 하자」(402 답 4) |
| **커밋** | `52be62a` |
| **빌드·타입체크** | 3/3 · 루트 typecheck 0 · core 시험 1,077(새 9) |

---

## 1. 배경

- 300차 지역 빌린 밭은 **창 관리형**이었다 — 종묘사 안 탁자에서 창을 열어야만 밭이 보였다.
- 사용료는 창을 열 때만 냈고, 밀려도 새로 못 심는 것 말고는 아무 일이 없었다(알림도 없음).
- 특산 봉인(295)은 「그 고장에서 거둔 것」이면 찍혀, 아무 시금치 씨나 포항 밭에 심어도 「포항초」가 됐다.
- 빌린 밭도 마당처럼 속초 날씨(강수일 · 서리 날)로 자랐다.
- 앞서 낸 추천 다섯(사용자 「모두 추천대로」):
  1. 필드 밭 — 종묘사 옆에 빌린 네 칸을 그린다(401 · 402 그림 · 손에 든 것으로 일).
  2. 밀린 사용료 — 2주 밀리면 물이 끊기고, 4주면 종묘사가 거둬 우편함으로 보낸다.
  3. 알림 — 기한 하루 전 손목시계 · 일지 「나날」의 「앞으로」.
  4. 그 고장 씨앗 — 「포항초 같은 특산 씨앗은 그 고장 종묘사에서만 팝니다」.
  5. 고장별 날씨 — 빌린 밭은 그 고장 실제 비 · 기온으로 자란다.
- 402 답 4: 여러 사람이 같은 종묘사 밭을 빌리면 「각자 자기 밭만 보이도록」.

## 2. 설계 판단

| 물음 | 고른 것 | 까닭 |
|---|---|---|
| 「그 고장 씨앗」을 어떻게 가르나 | 따로 된 아이템 id(`seed_spinach__gyeongbuk_pohang` — 285 받은 씨앗 `_saved` 꼬리와 같은 방식) | 같은 id에 산지만 다르게 두면 여느 씨앗과 한 칸에 섞여 산지가 지워진다(295 섞임 규칙) |
| 봉인은 언제 찍나 | 칸에 심은 씨의 고장(`seedFrom`)을 적고, 거둘 때 「그 고장 씨앗 + 그 고장 밭」일 때만(core `harvestOriginOf`) | 「그 종묘사에서만 판다」가 뜻을 가지려면 씨가 봉인의 조건이어야 한다 |
| 403 전에 심은 칸 | `seedFrom`이 없으면 옛 규칙(밭 고장 = 산지) | 이미 심어 둔 사람의 봉인을 빼앗지 않는다(세이브 백필 불필요) |
| 마당(속초) 곰취 | 같은 규칙 — 홈타운 종묘사(설악종묘사)가 「속초 곰취 모종」을 판다 | 고장마다 규칙이 달라지지 않게 |
| 밭 자리 | 표로 적지 않고 문 둘레를 훑는다(core `pickRegionalPlotSpot`) | 지역마다 OSM 지도라 종묘사 둘레가 제각각 — 두 번 고른다(① 풀 · 맨땅 · 흙 + 둘레 소품 없음 ② 포장 마당까지 · 그 칸만 소품 없음) |
| 「자기 밭만」 | 밭은 내 세이브의 계약이 있을 때 로컬로만 그린다 — 함께 쓰는 세상 설치물(`MultiplayerClient`)에 넣지 않는다 | 같은 자리에 여러 사람의 밭이 겹쳐도 각자 자기 것만 본다 |
| 거둬 감(4주) | 다 된 칸만 거둬 편지에 붙이고(산지 규칙 그대로) 덜 자란 것은 종묘사 몫 · 계약 끝 | 추천안 그대로 |
| 물 끊김(2주) | 빗물통 설비 효과를 빼고(비만 맞는다), 다 내면 되돌린다 | 300차 「물은 종묘사가 준다」 = 빗물통 효과였다 |

## 3. 변경

| 구분 | 파일 | 내용 |
|---|---|---|
| 수정 | [`core/db-schema/RegionalPlots.ts`](../../../packages/core/src/db-schema/RegionalPlots.ts) | 단계 `PlotRentStage`(`paid` · `locked` · `dry` · `seized`) · `PLOT_RENT_RULES`(2주 · 4주 · 하루 전) · `plotRentStage` · `plotRentDryAtMs` · `plotRentSeizeAtMs` · `plotRentRemindDue` · 계약 `remindedForMs` · `noticedStage` · 고장 기후 표 `REGIONAL_FARM_CLIMATES`(평년 강수일수 · 서리 날 이동 · 씨) · `farmClimateOf` · `localSeedOffers` · `harvestOriginOf` |
| 수정 | [`core/db-schema/CropDatabase.ts`](../../../packages/core/src/db-schema/CropDatabase.ts) | `LOCAL_SEED_SEP` · `localSeedItemId` · `parseLocalSeedId` · `cropStartOfItem`이 꼬리를 뗀다 |
| 신설 | [`core/simulation/RegionalPlotSpot.ts`](../../../packages/core/src/simulation/RegionalPlotSpot.ts) | `pickRegionalPlotSpot` — 문 둘레 빈 땅(둘레 걸을 땅 · 문 앞 길 비움 · 가까운 곳 · 풀밭 많은 곳) |
| 수정 | [`core/types/Farming.ts`](../../../packages/core/src/types/Farming.ts) · [`FarmSim.ts`](../../../packages/core/src/simulation/FarmSim.ts) · [`CropCareSim.ts`](../../../packages/core/src/simulation/CropCareSim.ts) | `FarmClimate` · `FarmEnv.frostShiftDays` · `FarmPlantCtx.frostShiftDays` · `FarmCellState.seedFrom` · `climateRainAt(ms, climate?)` · 첫서리 · 늦서리 판정에 이동 · `plantCell`이 `seedFrom = ''` |
| 시험 | `core/simulation/Farm403.test.ts` | 단계 · 하루 전 한 번 · 고장 기후(속초 표 = 옛 값) · 늦서리 이동 · 그 고장 씨앗 · 봉인 · 밭 자리 |
| 수정 | [`client/store/FarmStore.ts`](../../../packages/client-pc/src/store/FarmStore.ts) | `plotRegion` · `originOf`(거두기 · 솎기 · 나누기 · 씨 받기 · 털기 · 모종 꺼내기 · 일하며 딴 것 — 칸이 비기 전에 센다) · `env(now, plotId)` 그 고장 비 · 서리 · `plantCtx(plotId)` 그 고장 기온 · 심을 때 `seedFrom` · `seizeRegionalPlot` · `setRegionalWater` |
| 수정 | [`client/store/RegionalPlotStore.ts`](../../../packages/client-pc/src/store/RegionalPlotStore.ts) | `pump`(하루 전 · 자동 납부 · 단계 알림 · 거둬 감 → 우편함) · `applyStage`(잠금 · 물) · `stage` · 계약 세이브 두 필드 |
| 수정 | [`client/ui/MillNotifier.ts`](../../../packages/client-pc/src/ui/MillNotifier.ts) | 알림 펌프가 `RegionalPlotStore.pump`를 먼저 부른다 — 채널 「[텃밭]」 · 손목시계 알람(거둬 간 편지도 같은 판에) |
| 수정 | [`client/ui/JournalPanel.ts`](../../../packages/client-pc/src/ui/JournalPanel.ts) | 「나날」 「앞으로」에 빌린 밭 사용료(다음 기한 · 밀림 · 물 끊김 · 거둬 가기까지) |
| 수정 | [`client/data/CropItems.ts`](../../../packages/client-pc/src/data/CropItems.ts) · [`ShopCatalog.ts`](../../../packages/client-pc/src/data/ShopCatalog.ts) | 그 고장 씨앗 아이템(「포항 시금치 씨앗 (1칸 분)」 · 값 1.5배) · 종묘사 진열 앞자리(`shopDefFor` — 그 고장일 때만 · 홈타운 = 속초) |
| 수정 | [`client/scenes/field/FarmFieldSystem.ts`](../../../packages/client-pc/src/scenes/field/FarmFieldSystem.ts) | 칸 놓임 일반화(`layoutOf` · `FarmPlotLayout` — 칸 수 · 열 · 칸 px) · `dropPlot` · 칸 카드 「거두면 「포항초」」 |
| 수정 | [`client/scenes/RegionFieldScene.ts`](../../../packages/client-pc/src/scenes/RegionFieldScene.ts) | 심리스 지역 빌린 밭(`computeRentPlot` · `rentPlotNow` · `initRentPlotField`) — 계약이 있을 때만 바탕 그림 · 칸 · 카드 · [F] · 손에 든 것 |
| 수정 | [`client/scenes/SeamlessChunks.ts`](../../../packages/client-pc/src/scenes/SeamlessChunks.ts) | `propNear` — 청크가 실리기 전에도 설계 소품 · 나무 자리를 본다 |
| 수정 | [`client/ui/FarmPanel.ts`](../../../packages/client-pc/src/ui/FarmPanel.ts) | 「특산」 표시는 그 고장 씨앗 · 그 칸만 · 「이 밭」 칸에 물 끊김 · 돌려받는 날 · 「저절로 나간다」 |
| 수정 | `client/data/HelpContent.ts` · `i18n/en_help.ts` · `en_farm.ts` · `I18n.ts` | 도움말 「다른 고장에서 밭 빌리기」 세 쪽 다시 · 영어 |

## 4. 구조상 위치

- 홈 → 텃밭 → 지역 빌린 밭: **판정 층**(core — 단계 · 기후 · 봉인 · 자리) + **저장소**(자동 납부 · 거둬 감 · 산지) + **렌더 층**(필드 밭 · 카드 · 일지).
- 세이브: 계약 두 필드 · 칸 `seedFrom` 모두 선택(없으면 옛 규칙) — 백필 불필요.
- 멀티: 밭은 로컬 그림 — 세상 설치물 · 위치 알림에 실리지 않는다.

## 5. 검증

| 대상 | 방법 | 결과 |
|---|---|---|
| 밭 자리 여섯 | 하네스 `s403/h2.cjs`(고장마다 새 게임 · 빌림 · 지역 진입) | 포항 365px · 부산 290 · 여수 304 · 태안 187 · 제주 187 · 울릉 329(문에서 밭 가운데) — 첫 판정만으로는 부산 · 태안 · 제주가 자리 없음(둘레 칸 411/563이 소품 옆) → 두 번째 판정(포장 마당)으로 셋 다 찾음 |
| 거두기 · 봉인 | `s403/h1.cjs`(포항) | 그 고장 씨앗 칸 → `crop_spinach_nm` 산지 포항 · 여느 씨앗 칸 → 산지 없음(같은 칸에 섞이면 295 규칙대로 지워짐) |
| 단계 | 같은 하네스(기한 옮기기) | 하루 전 알림 한 번(두 번째 펌프 0줄) · 자동 납부 3,000원 · 돈 0 → 잠금 · 2주 → 물 끊김(빗물통 빠짐) · 4주 → 거둬 감 · 계약 · 구획 없음 · 우편함 「빌려 드린 밭을 돌려받았습니다」 + 시금치 4(산지 포항) |
| 칸 카드 · 심기 | `s403/h4.cjs`(4월 고정 시계) | 칸 밟음 → 카드 · [F] 「텃밭 창 열기」 · 그 고장 씨앗 심기 → `seedFrom` 포항 |
| 일지 | 같은 하네스 | 「앞으로」 「구룡포 종묘사 밭 사용료 · 3,000원 · 저절로 나감 · 7일 뒤」 |
| 가게 | `shopDefFor('nursery', …, 'gyeongbuk_pohang')` | 포항 시금치 씨앗 375 · 포항 부추 씨앗 450 · 포항 부추 포기 모종 3,750 |
| core | vitest | 114 파일 · 1,077 통과 |
| 빌드 | 루트 build · typecheck | 3/3 · 0 · pageerror 0 |

## 6. 잔여

- ~~같은 칸에 여느 시금치와 「포항초」가 섞이면 봉인이 지워진다~~ ✅403(2) 산지 도장 칸 — [403(2)](2026-12-17-403-2-origin-sealed-stacks.md).
- 받은 씨앗(285)은 그 고장 씨앗에서 받아도 여느 받은 씨앗이 된다.
- 거둬 갈 때 그 밭 걸대 · 장독(285)에 걸어 둔 것은 다루지 않았다(빌린 밭 갈무리는 드물다).
- 빌린 밭 칸 크기는 마당과 같은 40px(사람 기준) — 심리스 지도 타일(64px · 5m)로 재면 실제보다 크다.
- 실황 날씨는 「지금 한 시간」만 그 고장 것을 쓰고, 지난 시간은 고장 평년 강수일로 메운다.

## 7. 위험·부작용

- 마당(속초) 곰취 봉인도 이제 「속초 곰취 모종」(설악종묘사)을 심어야 찍힌다 — 403 전에 심은 칸은 옛 규칙.
- 포장 마당에 밭이 놓이는 고장(태안 · 제주)은 흙 그림이 포장 위에 얹힌다(바탕 그림이 덮는다).
- 알림 펌프가 5초마다 계약 수만큼(최대 여섯) 단계를 센다 — 가볍다.

## 8. 후속 반영

- [x] 워크로그 색인 · 홈 시스템 페이지 · 백로그 · AGENTS §9 · PLAN · CLAUDE
- [x] 아티팩트 다섯(남은 과업 · 구현 라이브러리 · 채비 순서도 · 위키 · 복셀 시안)
