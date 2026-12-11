# 380(4)차 — 바위 앞에서 펄로 바뀌는 띠 (2026-12-11)

## 1. 배경

380(3) 검증에서 태안 안흥의 드러난 띠가 모두 바위로 분류돼 갯벌 채집 자리가 0곳이었다(사용자 첨부 캡처의 태안 화면도 회색 바위).
사용자 답 「원인 분석 먼저 (추천)」 → 「바위 앞에서 펄로 바뀌는 띠 (추천)」.

## 2. 원인

- 띠의 바닥 종류는 만조 물가에 맞닿은 땅 칸(씨앗)에서 물려받는다(`SeamlessChunks.computeWade` → `computeTideBand`).
- 태안 안흥 물가에 맞닿은 땅(실측 — 게임 안 `tileAt`): 포장 `p` 1,993 + 항만 쪽 735 · 바위 `k` 1,610 + 249 · 방파제 183 · 섬 151. 모래 · 갯벌(`s` · `t` · `d`) **0칸**.
  `seamless.json`에도 `s` · `t` · `d`가 없고, OSM 캐시(`taean_anheung.part_0_0.json`)에 `wetland` · `tidalflat` · `mud` 0건(수집 질의는 `natural=wetland`를 묻는다 — 데이터가 비어 있다).
- 입질 바닥(378 `mudShareOf`)은 안흥을 진흙 70%로 본다 — 낚시는 펄, 물가 그림은 바위로 엇갈렸다.

## 3. 변경

| 구분 | 파일 | 내용 |
|---|---|---|
| 수정 | [`core/rules/BottomSubstrate.ts`](../../../packages/core/src/rules/BottomSubstrate.ts) | `intertidalKindAt` — 씨앗 두 띠(`INTERTIDAL_SEED_BANDS`)는 그대로, 바깥은 진흙 몫만큼 6칸 덩어리(`INTERTIDAL_PATCH_TILES`)째 무른 바닥 |
| 신설 | [`core/rules/Intertidal380b.test.ts`](../../../packages/core/src/rules/Intertidal380b.test.ts) | 지킴 시험 3 — 씨앗 띠 그대로 · 몫 0 · 비율 ≈ 몫 · 같은 덩어리 같은 바닥 |
| 수정 | [`SeamlessChunks.ts`](../../../packages/client-pc/src/scenes/SeamlessChunks.ts) | 설정 `tideMudShare` · `tideKey` → `computeTideBand` 뒤 한 번 |
| 수정 | [`RegionFieldScene.ts`](../../../packages/client-pc/src/scenes/RegionFieldScene.ts) | `tideMudShare()` = `mudShareOf(출조 구역, 지역)` · 무른 바닥 그림의 갯벌 여부도 몫(≥ 0.5)으로(전에는 띠 상한 ≥ 6) |
| 수정 | [`field/TideFlats.ts`](../../../packages/client-pc/src/scenes/field/TideFlats.ts) | 바위 · 펄 경계 — 잡음으로 흔든 자리의 칸 바닥을 써서 칸 계단이 안 보이게(R13 정신) |

## 4. 구조상 위치

필드 → 물때 물가선 → **판정(바닥 종류) + 렌더**. 입질 바닥과 같은 몫을 쓴다(한 값).

## 5. 검증

| 대상 | 방법 | 결과 |
|---|---|---|
| 채집 후보(간조) | 380 하네스 `fg380m.cjs` | 태안 갯벌 0 → 2,251 · 바위 웅덩이 3,381 → 1,130 · 여수 갯벌 20 → 328 · 속초 그대로(띠 2 — 씨앗 띠만) |
| 만조 · 밀려남 | 같은 하네스 | 세 지역 e 0 · 밀려남 → 띠 0 + 화살표(그대로) |
| 육안 | `taean_low2.png`(scratchpad) | 물가 두 띠 짙은 바위 → 바깥 펄 · 웅덩이 · 경계 물결 모양 |
| 빌드 · 시험 | build 3/3 · 루트 typecheck · core 1,006 | 통과 |

## 6. 잔여

- 진짜 갯벌 분포 자료(해양수산부 · 국립해양조사원)는 들이지 않았다 — 필요하면 지역 데이터에 굽는다(백로그 FR).
- 출조 구역 없이 들어간 지역(dev 진입)은 바다 기본 몫(서해 0.7 · 남해 0.4)을 쓴다.

## 7. 위험 · 부작용

- 남해(몫 0.4)도 바깥 띠에 펄 덩어리가 생긴다(여수 328곳) — 남해 갯바위 앞 모래 · 펄과 맞는다. 동해 · 제주는 띠가 1 ~ 3칸이라 거의 그대로.

## 8. 후속 반영

- 색인 · 백로그 FR ⑤ 닫음 · 시스템 페이지 world-field §6 · 아티팩트(라이브러리 항목 · 위키 카드 줄 · 과업 줄 · 순서도 기준 줄).
