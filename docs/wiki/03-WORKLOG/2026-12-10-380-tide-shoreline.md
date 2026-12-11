# 380차 — 물때 물가선(국립해양조사원 조석 예보 · 드러나는 갯벌 · 바위 · 들물 경고 · 밀려남)

| | |
|---|---|
| **날짜** | 2026-12-10 |
| **시스템** | `월드 · 필드`(물가 띠) · `해루질 · 통발`(채집 자리) · `경제 · 데이터`(조석 예보 API) |
| **트리거** | 사용자 답 「380 물때 물가선 (추천)」 + 물음 넷의 답 |
| **커밋** | 이 워크로그와 같은 커밋 |
| **빌드·타입체크** | 3/3 · 루트 typecheck 4/4 · core 102 파일 1,003 시험 |

---

## 1. 배경 — 왜 했나

계획(PLAN §2-0 미니게임 · `.agents/WORLD_TECHNIQUES_PLAN.md` 「물때따라 움직이는 물가선」)의 다음 차수. 착수 전 물음의 답:

- 범위 — **「그림 · 걷기 · 채집 (추천)」** — 간조에 드러난 칸은 걸을 수 있고 갯벌 채집 자리가 생긴다 · 만조에 잠기는 칸은 얕은 물(장화)
- 너비 — **「실제 조차 비례 · 상한 (추천)」** — 서해 최대 8칸 · 남해 · 제주 3칸 · 동해 1칸
- 들물 — **「경고 · 천천히 밀려남 (추천)」** — 혼잣말 경고 + 화살표 → 장화가 없으면 뭍 쪽으로 천천히 밀려난다(빠지거나 다치지 않는다)
- 물높이 — **「국립해양조사원 조석 예보」** → 이어서 「접속 허용 요청 (추천)」 · 활용 신청 여부 「모름」

## 2. 원인 · 조사 — 지금 있던 것과 확인한 것

| 항목 | 확인 |
|---|---|
| 물높이 | `calculateTideInfo` · `tideFlowStateAt` — 전국 한 곡선(음력 · 사인) · 지역 차이는 「동해 감쇠」뿐. 부잔교(357)는 조차 칸 수 표(`pontoonTideSteps`) |
| 예보 API | `OceanApiClient`(바다누리 · 파싱 TODO · 키 없음)는 쓰이지 않았다. 공공데이터포털 「해양수산부 국립해양조사원_조석예보(고, 저조)」(15156018 · `apis.data.go.kr/1192136/tideFcstHghLw`)가 있다 |
| 규격 | 상세 페이지 swagger · 참고문서(HWPX)를 받아 읽었다 — `obsCode`(DT_xxxx) · `reqDate` yyyyMMdd · `type=json` → `predcDt` "2025-11-11 01:30" · `predcTdlvVl` cm · `extrSe` 1 ~ 4. 지점 표 64곳(속초 DT_0012 · 포항 DT_0091 · 울산 DT_0020 · 부산 DT_0005 · 거제도 DT_0029 · 여수 DT_0016 · 제주 DT_0004 · 서귀포 DT_0010 · 모슬포 DT_0023 · 안흥 DT_0067 · 인천 DT_0001 · 울릉도 DT_0013 · 독도 DT_0903) |
| 접속 | 이 환경은 `data.go.kr` · `apis.data.go.kr`가 막혀 있었다(403 · DNS) → 사용자 승인으로 개인 환경 허용 목록에 세 곳을 더했다. 키 없이 부르면 `SERVICE_KEY_IS_NOT_REGISTERED_ERROR` · **CORS는 `https://sarsah93.github.io`에 열려 있다**(배포본에서 직접 부를 수 있다) |
| 키 | 배포 워크플로의 `VITE_DATA_GO_KR_API_KEY`(기상청 · 바다낚시지수와 같은 키). 이 서비스 활용 신청이 되어 있는지는 모른다 — 안 되어 있으면 계산값으로 돈다 |
| 지형 | 바닷가 16지역은 설계 격자(`TownArt`)로 굽는다 — 물때마다 다시 굽기는 무겁다. 얕은 물 한 칸(224 `wade` · `wadeWalls`)은 따로 막는 충돌 몸이 이미 있었다 |

## 3. 변경

| 구분 | 파일 | 내용 |
|---|---|---|
| 신설 | core [`rules/TideForecast.ts`](../../../packages/core/src/rules/TideForecast.ts) | 지점 표 `KHOA_TIDE_STATIONS`(데이터 지역 16) · 응답 풀기 `parseTideHighLowJson` · 극치 사이 코사인 `tideLevelAt` · 드러나는 칸 수 `intertidalSteps`(100cm당 한 칸 · 상한 `INTERTIDAL_STEP_CAP`) · `tideExposureSteps` · 예보 없을 때 `fallbackTideLevel`(지역 대조차 × 몇 물) |
| 신설 | core [`rules/TideForecast380.test.ts`](../../../packages/core/src/rules/TideForecast380.test.ts) | 지킴 시험 6 |
| 수정 | core `types/Foraging.ts` · `db-schema/ShoreCreatureDatabase.ts` | 채집 자리 `tidal_flat`(드러난 모래 · 갯벌) — 바지락 · 낙지 · 청갯지렁이 · 혼무시 |
| 신설 | client [`store/TideForecastStore.ts`](../../../packages/client-pc/src/store/TideForecastStore.ts) | 어제 · 오늘 · 내일을 받아 잇는다 · 브라우저에 닷새 남김 · 거절 · 실패 10분 쉼 · `levelFor(dataRegion)` → `source: khoa / calc` · `probe` · `statusRow` · dev `devLevel01` · `devRising` |
| 수정 | client `scenes/SeamlessChunks.ts` | **물가 띠**(`computeTideBand` — 얕은 물 칸을 씨앗(띠 1)으로 바다 쪽 물 칸에 상한 + 1칸까지 · 항만 물 · 부잔교 둘레 2칸 제외 · 바닥 종류 물려받음) · 띠 칸 충돌 몸을 띠 번호별로 굽고 `setTideExposure(e, canWade)`로 켜고 끔(다시 굽지 않는다) · `wadeAt`이 띠 e + 1로 옮겨 감 · `tideBandAt` · `tideKindAt` · `tideExposedAt` · `tideBandTiles` |
| 신설 | client [`scenes/field/TideFlats.ts`](../../../packages/client-pc/src/scenes/field/TideFlats.ts) | 드러난 땅 그림 층(깊이 0.45 · 청크마다 띠 칸 사각형만 캔버스) — **등고선**(띠 번호를 칸 가운데 사이로 쌍선형 + 노이즈 → e + 0.5 아래 땅 · e + 1.5 아래 얕은 물)으로 칸 계단 없이 · 모래(젖을수록 짙음 · 물결 자국 · 조개 조각 · 자갈) · 서해 갯벌(윤기 · 게 구멍) · 갯바위(해초 · 따개비 · 틈) · 고인 물 · 물가 거품 · 얕은 물은 바닥이 비치는 옅은 물 · 한 프레임 한 장 |
| 수정 | client `scenes/RegionFieldScene.ts` | 물때 고리(2초마다 — 예보 → 칸 수 → `applyTideExposure`: 바뀐 띠의 `terrain` 'water' ↔ 'tidal' · `blocked` · 채집 다시 굴림) · 부잔교 높이도 예보로 · 장화 판정 · **들물 경고**(「물이 들어온다」 + 발밑 황동 화살표 4초) · **밀려남**(잠긴 띠에 서 있으면 네 방향 중 띠 번호가 작은 쪽으로 110px/s · 3초 막히면 가장 가까운 뭍으로) · 「장화를 신고 들어섰다」는 장화일 때만 |
| 수정 | client `scenes/field/ForageSystem.ts` | `onTideChanged` · 드러난 띠(물가에서 두 띠까지)가 `tidal_flat`(모래 · 갯벌) · `tidepool`(갯바위) 후보 · 수위 = 예보 |
| 수정 | client `store/ExternalDataStore.ts` · `scenes/MainMenuScene.ts`(목록) · `i18n/en.ts` | 「실시간 데이터 연동」에 「조석 예보 (해양조사원)」 줄(`16개 지역` / `계산 물때`) · 영어 |

## 4. 구조상 위치

- 월드 · 필드 → 물가(데이터 + 판정 + 렌더 층). 지도 파일(설계 격자 · terrain)은 그대로 — 띠는 불러올 때 계산하고, 물때는 충돌 몸 켜기 · 끄기와 칸 표 갈아 끼우기 · 그림 층으로만 바뀐다.
- 데이터: 물높이 출처가 하나로 모였다(`TideForecastStore.levelFor`) — 부잔교 · 물가선 · 장화 수심 · 채집 수위.
- 손대지 않은 것: HUD 물때 칩 · 입질 물때(`tideFlowStateAt`) · 해루질 물때 창은 여전히 계산 물때.

## 5. 검증

| 대상 | 방법 | 결과 |
|---|---|---|
| core 규칙 | vitest `TideForecast380` | 6/6 — 응답 풀기 · 한국 시각 · 극치 사이 · 칸 수 · 예보 없을 때 · 바닷가 데이터 지역 전부 지점 있음 |
| 띠 계산 | 하네스 `fg380.cjs` — 태안 안흥 · 여수 · 속초 | 띠 칸 수 태안 1,271 ~ 2,245(9줄) · 여수 722 ~ 981(4줄) · 속초 929 · 1,076(2줄) |
| 간조 · 만조 | `devLevel01` 0 / 1 | 드러난 칸 태안 5 · 여수 3 · 속초 1 → 만조 0 · 칸 표 'tidal' ↔ 'water' · 채집 후보 갯벌 139 · 20 · 201 · 바위 웅덩이 3,412 · 1,677 · 742 |
| 밀려남 | 간조에 바깥 띠에 세운 뒤 만조 | 세 지역 모두 뭍(띠 0)으로 · 화살표 뜸. 여수 첫 시도는 못 나왔다 — 밀어내는 힘을 90ms만 걸어 프레임이 긴 브라우저에서 끊겼다 → 프레임 길이의 2.5배로 |
| 그림 | 스크린샷 `v380/sheet3.png` | 태안 바위 해안 곡선 물가 · 여수 부잔교 둘레는 드러나지 않음 · 속초 한 칸 |
| 연동 표시 | 메인 메뉴 | 「조석 예보 (해양조사원) 계산 물때」(이 컨테이너엔 키 없음) |
| 오류 | pageerror | 0 (404 하나 = 기존 농산물 시세 스냅샷) |
| 예보 실호출 | 키 없이 | `SERVICE_KEY_IS_NOT_REGISTERED_ERROR` · CORS 허용 확인. **키를 넣은 실호출은 배포본에서 확인할 몫** |

## 6. 잔여

- **예보 실호출** — 배포본 메인 메뉴 「조석 예보」 줄이 「16개 지역」(초록)이면 예보, 「계산 물때」면 키가 이 서비스에 활용 신청되지 않은 것이다(공공데이터포털에서 「해양수산부 국립해양조사원_조석예보(고, 저조)」 활용 신청).
- HUD 물때 칩 · 입질 물때 · 해루질 물때 창도 예보로 옮길지(지금은 계산 물때 — 시각이 예보와 몇십 분 어긋날 수 있다).
- 그림 — 바위 해안이 넓게 드러나면 짙은 판이 크다(태안) · 여울 · 갯골 같은 물길은 없다 · 만조선 흔적(마른 띠)은 없다.
- 레거시 맵(홈타운 · 옛 부산)은 띠가 없다(심리스만).
- 띠는 얕은 물 씨앗(모래 · 흙 · 갯바위 물가)에서만 자란다 — 직벽(안벽 · 방파제) 앞은 드러나지 않는다(의도).

## 7. 위험 · 부작용

- 띠 칸 충돌 몸이 늘었다(띠 번호마다 한 줄 토막 — 서해는 청크당 수십 개). 켜고 끄기는 물때 칸이 바뀔 때만 돈다.
- 드러난 칸 수가 바뀌면 채집 자리를 다시 굴린다 — 그 자리에 있던 녀석이 사라질 수 있다(물이 들고 나는 것과 같은 뜻).
- `terrain`을 띠 칸만 갈아 끼우므로 걷기 · 스폰 · 반려동물 길찾기가 드러난 칸을 뭍으로 본다. 저장할 때 드러난 칸에 서 있다가 만조에 불러오면 뭍으로 밀려난다.
- 새 그림 층 텍스처는 보이는 청크만(멀어지면 지운다).

## 8. 후속 반영

- [x] 워크로그 색인 · 시스템 페이지 [월드](../02-SYSTEMS/world-field.md) · [해루질](../02-SYSTEMS/night-hunting-trap.md) §4 · §6 · 백로그 · AGENTS §9 · PLAN · CLAUDE.md
- [x] 아티팩트 4(복셀 시안은 영향 없음)
