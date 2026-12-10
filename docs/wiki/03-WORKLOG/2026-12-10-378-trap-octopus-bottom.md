# 378차 — 입질 · 통발 결함 셋(통발 거르기 F30 · 돌문어 한 몸 F24 · 바닥 셋 F08)

| | |
|---|---|
| **날짜** | 2026-12-10 |
| **시스템** | `해루질 · 통발` · `낚시 루프(입질)` |
| **트리거** | 사용자 지시 「그 다음 377은 건너뛰고 다음 차수 진행해줘.」(PLAN §2-0 점검 · 결함 — 하모니 입질 감사 F30 · F24 · F08) + 물음 셋의 답 |
| **커밋** | 이 워크로그와 같은 커밋 |
| **빌드·타입체크** | 3/3 · 루트 typecheck 4/4 · core 100 파일 993 시험 |

---

## 1. 배경 — 왜 했나

288차 입질 감사(`.agents/inputs/288_bite_audit.md`)에서 남은 셋.

- **F30** — 「Trap creature pool ignores `eastSeaWeight`/`absentMonths` (TrapSystem) unlike forage. 꽃게 trap in Sokcho at full rate.」
- **F24** — 「돌문어 forage id `octopus_vulgaris` ≠ oracle `octopus` … encyclopedia/market/butchery treat them separately.」
- **F08** — 「Mud vs sand indistinguishable … 태안/인천 mudflats ≡ 속초 sand. 서해 갯벌 species (개서대 · 가숭어 · 양태) need mud.」

착수 전 물음 셋의 답:

- 통발 — **「해루질 · 낚시와 같은 거르기 (추천)」**
- 돌문어 — **「같은 돌문어로 합치기 (추천)」**
- 바닥 — **「셋으로 나눔 · 구역 표는 제가 정함 (추천)」**(입질만 바꾸고 화면 그림은 그대로)

## 2. 원인 — 지금 코드에서 확인한 것

| 결함 | 확인 |
|---|---|
| F30 | `calculateTrapCatch`는 분류 · 자리 · 금어기 · 통발 전용 바다(295)만 거른다. `absentMonths`(갯강구 1 · 2월 등) · 동해 배율(꽃게 0.15 · 오분자기 0)은 안 봤다. 통발 물고기(붕장어 · 볼락 …)는 제철 +15만 있고 낚시의 존재 가중(바다 · 철 · 수온 — 289)을 안 썼다 |
| F24 | 해루질 돌문어 칸의 어종 id = `octopus_vulgaris`. 손질 프로필(`getCephalopodProfile`) · 경락 매핑 · 어종 도감은 `octopus`에만 있어 **해루질 돌문어는 손질이 안 열렸다**. 돌문어는 해루질 · 통발 · 에기 세 길로 잡히는 한 동물이다 |
| F08 | `terrainFit`은 「여 / 여 아님」 둘뿐 — 진흙 · 모래 · 중층(`open`)을 같게 쳤다. 바위 비율만 낚시터 `snagRisk`에서 나온다 |

## 3. 변경

| 구분 | 파일 | 내용 |
|---|---|---|
| 수정 | core [`simulation/TrapSystem.ts`](../../../packages/core/src/simulation/TrapSystem.ts) | 생물 — `absentMonths`면 빼고 동해(`isEastSeaRegion` — 해루질과 같은 판정) 배율 0이면 뺀다 · 들어올 확률에 배율을 곱한다(`creatureSeaWeight` 신설 · export). 물고기 — 들어올 확률에 `speciesPresence`(바다 · 철 · 평년 수온)를 곱한다(지역을 모르면 걸지 않는다) |
| 수정 | core [`db-schema/ShoreCreatureDatabase.ts`](../../../packages/core/src/db-schema/ShoreCreatureDatabase.ts) | `FORAGE_SPECIES_ALIAS`(`octopus_vulgaris → octopus`) · `forageItemSpeciesId` · `forageCreatureOf`(채집물 칸의 어종 id → 갯것 생물). `getCreatureById`는 그대로(낚은 돌문어를 갯것으로 오인하지 않게) |
| 신설 | core [`rules/BottomSubstrate.ts`](../../../packages/core/src/rules/BottomSubstrate.ts) | 출조 구역 19곳의 진흙 몫(`AREA_MUD_SHARE` — 인천 0.85 · 안흥 0.7 · 남항 0.6 · 속초 0.15 · 제주 · 울릉 · 독도 0.05) · 바다 기본값 · `softBottomKindAt`(구역 + 던진 거리 4m 조각 해시 — 같은 자리면 늘 같은 바닥) |
| 수정 | core [`simulation/FishSpawningOracle.ts`](../../../packages/core/src/simulation/FishSpawningOracle.ts) | `SpawnContext.softBottom?` · `softBottomFit`(그 바닥을 맨 앞에 적은 종 1 · 둘째 0.85 · 중층 · 섞인 바닥 종 1 · 다른 무른 바닥만 0.5 · 바위 종 0.25). 없으면 옛 판정 |
| 수정 | core [`config/tuning.ts`](../../../packages/core/src/config/tuning.ts) | `TUNING.bottom` — `secondFit 0.85` · `otherSoftFit 0.5`(F8 슬라이더 둘) |
| 수정 | client `scenes/FirstPersonFishingScene.ts` | `buildSpawnCtx`에 `softBottom: softBottomKindAt(GameState.currentSpotId, region, distM)` |
| 수정 | client `scenes/field/ForageSystem.ts` · `TrapFieldSystem.ts` | 갯것 칸 · 쿨러의 어종 id = `forageItemSpeciesId` · 쿨러에 `forage: true` · 별명이 있으면 어종 도감 칸도 함께 채운다 |
| 수정 | client `store/CoolerStore.ts` · `HomeStore.ts`(수조) | `forage?` 표식(조례상 팔 수 없음 — 어종 id만으로 가를 수 없는 갯것) · 불러올 때 `octopus_vulgaris` 칸을 `octopus` + `forage`로 |
| 수정 | client `ui/CoolerPanel.ts` · `AquariumPanel.ts` | 쿨러 · 수조 → 가방 때 `forage` 표식이 있으면 채집물(`forageCatch`)로 · 가방 → 수조 때 표식을 옮긴다 |
| 수정 | client `data/SpeciesMigration.ts` | `octopus_vulgaris → octopus`(가방 칸 · 도감 어종 기록). 채집물 표식(`forageCatch`)은 그대로 남는다 |
| 수정 | client `ui/ItemDetailPanel.ts` | 채집물 상세의 생물 찾기 = `forageCreatureOf`(돌문어 크기 배율 · 암수 줄) |
| 신설 | core [`rules/Bite378.test.ts`](../../../packages/core/src/rules/Bite378.test.ts) | 지킴 시험 11 |

## 4. 구조상 위치

- 통발 → 수거 계산(판정 층) — 해루질 스팟 굴림과 같은 거르기 표를 쓴다.
- 갯것 → 가방 · 쿨러 · 수조 칸(데이터 층) — 어종 id는 하나, 「팔 수 없음」은 표식이 든다.
- 입질 → 스폰 가중 `intrinsicWeight` → 지형 적합(판정 층). 화면(해저 그림)은 그대로다.

## 5. 검증

| 대상 | 방법 | 결과 |
|---|---|---|
| 통발 동해 배율 | 게 통발 400번 · 9월 · 속초 대 태안 | 태안 꽃게 몫 > 0.2 · 속초 < 태안 × 0.6 |
| 통발 없는 달 | 1월 부산 갯바위 300번 | 갯강구 0 |
| 통발 물고기 존재 가중 | 장어 통발 500번 · 속초 1월 대 부산 7월 | 붕장어 속초 < 부산(속초도 드물게 듦) |
| 돌문어 한 몸 | `forageItemSpeciesId` · `forageCreatureOf` · 손질 프로필 | `octopus` · 생물 역조회 · 손질 프로필 있음 · `getCreatureById('octopus')` 없음 |
| 바닥 표 | 출조 구역 전부 표에 있음 · 1,000조각 진흙 몫 | 인천 > 0.75 · 속초 < 0.25 |
| 지형 적합 · 입질 몫 | `softBottomFit` 값 · 인천 문절망둑 펄 대 모래 | 펄 > 모래 · 바닥 없으면 옛 판정 |
| 전체 | core vitest · 빌드 · 루트 typecheck | §표 머리 |

## 6. 잔여

- 해저 그림에 진흙 · 모래를 그리지 않았다(사용자 결정 — 입질만) — 화면 바닥 색 · 1인칭 바닥 재질은 다음.
- 실측 퇴적물 지도(국립해양조사원)로 구역 표를 바꾸는 일 — 표 하나만 갈아 끼우면 된다.
- 통발에 든 갯것의 크기는 여전히 체장 하한 기반 근사(`calculateTrapCatch`) — 종별 크기(288)로 바꾸는 일.
- 감사 남은 것(F09 깊은 바다 · F12 도감 ↔ 엔진 · F15 지역 물때 · F17 날씨 · F28 집어등 …) — 백로그 DD 줄.

## 7. 위험 · 부작용

- 무른 바닥에서 「모래 · 진흙 둘 다 사는 종」의 덜 좋아하는 쪽이 1 → 0.85로 내려갔다(모래를 앞에 적은 종이 많다 → 서해 펄 구역에서 그 종들 몫이 조금 준다). 바위 + 모래 종(감성돔 등)은 펄 바닥에서 1 → 0.5. `TUNING.bottom`으로 조율한다.
- 통발 수확량이 동해에서 준다(꽃게 · 민꽃게 · 낙지 · 바지락) — 의도.
- 옛 세이브의 해루질 돌문어 칸은 불러올 때 `octopus`가 되고 이름 · 그림 · 채집물 표식은 그대로다. 쿨러 · 수조 칸은 `forage` 표식이 붙는다.

## 8. 후속 반영

- [x] 03-WORKLOG 색인 · 02-SYSTEMS `night-hunting-trap.md` · `fishing-loop.md` · 04-BACKLOG(DD 줄 · FQ 아래) · AGENTS §9 · PLAN · CLAUDE.md
- [x] 아티팩트 4개(남은 과업 · 구현 라이브러리 · 순서도 「378차 기준」 · 위키) — 복셀 시안은 영향 없음
