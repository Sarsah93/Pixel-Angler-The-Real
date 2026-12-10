# 375차 (2) — 거치대 창(걸어 나가면 저절로 거치 · 대마다 초릿대 창 줄 · 잡으면 기다림 창)

| | |
|---|---|
| **날짜** | 2026-12-10 |
| **시스템** | `낚시` `필드` |
| **트리거** | 사용자 지시 「145차 테스트 배포 실행해줘. 거치대, 초릿대 창도 진행해줘.」 + 물음 다섯의 답 + 중간 제안 하나 |
| **커밋** | 이 워크로그와 같은 커밋 |
| **빌드·타입체크** | 3/3 · 루트 typecheck 4/4 · core simulation 51 파일 603 + 새 시험 2 |

---

## 1. 배경 — 왜 했나

345 계획 A4(`.agents/CAST_VIEW_SPEC.md` §2)는 「거치대마다 작은 초릿대 창 한 줄 · 입질이면 흔들림 · 그 대 앞에서 [F] = 1인칭 싸움 · 걸어 다녀도 보임」이었다.
373에서 1인칭이 3D가 되면서 거치대는 `FP3D_PAUSED.park`로 잠시 빼 두었다(필드에서 잡으면 「거치대는 준비 중이다」).
375에서 찌 · 원투가 탑다운 기다림 창이 되어, 옛 2D 1인칭의 「거치하기」 단추 자리가 사라졌다.

사용자 원문: 「145차 테스트 배포 실행해줘. 거치대, 초릿대 창도 진행해줘.」

착수 전에 물었다(분석 먼저).

- 거치하는 방법 — 사용자 「둘 다 고려했을 때, 더 좋거나 최적화된 방법이 있을까?」 → 제안 「걸어 나가면 저절로 거치」 → **「저절로 거치 (추천)」**
- 창 그림 — **「거치 순간 3D를 찍어 배경 (추천)」**(3D 엔진은 한 번에 한 화면이라 여러 대를 동시에 3D로 못 비춘다)
- 입질 중인 대를 [F]로 잡으면 — **「손에 들고 기다림 창으로 (추천)」**(걸린 대는 어느 쪽이든 바로 싸움)
- 거치대 밑걸림 — **「거치대 밑걸림도 잠시 끔」**(1인칭 밑걸림이 아직 3D로 안 옮겨짐)

중간 제안(사용자 캡처 — 1인칭 위 가운데 창): 「그 위치를 좌측 상단 모서리로 두는 건 어떻게 생각해?」 → 찬성하고 옮겼다.
위 가운데는 오른손으로 든 대가 지나가고, 오른쪽 위는 테트라포드 단속 경고 표지 자리다.

## 2. 원인 · 설계

- **옛 흐름** — 2D 1인칭의 [거치하기] 단추(`buildParkButton`) → `fp_park` → 필드 `resume`에서 `RodHolderSystem.park`.
  1인칭 안의 다른 거치대는 평면 판 위 칩(`buildParkChips`). 둘 다 3D 화면에는 자리가 없다.
- **새 흐름(저절로 거치)** — 기다림 창에서 걸으려 하면(`askRetrieveFpWindow`) 먼저 `canWindowPark`(원투 · 봉돌 안착 · 입질 · 걸림 없음 · 거치대 남음)와
  `RodHolderSystem.canParkHere`(남의 집 마당 · 상한)를 본다. 맞으면 묻지 않고 거치, 아니면 지금처럼 「채비를 거둘까?」.
- **거치 순간 한 장** — 엔진에 이미 「대 · 손 감추기」가 있었다(373 D 고기 돌려 보기 `hideRig`). `EXT.bare`로 같은 목록을 감춘다.
  1인칭이 bare 프레임을 3번 그린 뒤(`windowParkReady`) 필드 기다림 창이 `fp3d_view`를 잘라 새 캔버스 텍스처로 남기고(`FishWaitWindow.snapshot`),
  1인칭은 `fp_park`를 남기고 끝난다(`windowParkCommit`). 창이 끝나는 길(`onFpWindowEnded`)이 거치대를 세운다.
- **자르기 실측** — 처음에는 창과 같은 크기(48 × 32)로 잘라 하늘만 보였다. 창 모드 화면(640 × 360 · 시선 25° 듦)에서
  초릿대 끝 y 0.30 · 수평선 y 0.69를 재고, 6배(288 × 192)로 넓게 잘라 끝을 위 12%에 두니 수평선 · 바다가 든다.
- **대 그림** — 끝 자리 · 끝에서 릴까지(엔진 `SCR.reel`)를 같은 축척으로 남겨 그 선을 따라 점으로 대를 그린다(엔진 대는 감췄다).
  입질 = 끝이 까딱 · 걸림 = 4.5점 휘어 들썩 · 밑걸림 3.5점 · 엉킴 1.5점. 텍스처는 세이브에 들지 않는다 — 다시 켜면 하늘 · 바다 칠 위에 같은 대.
- **밑걸림** — core `ParkedRodStepEnv.noSnag`(=`FP3D_PAUSED.snag`). 이미 밑걸림인 대를 잡으면 그냥 집는다(`restoreParked`).

## 3. 변경

| 구분 | 파일 | 내용 |
|---|---|---|
| 신설 | [`scenes/field/RodHolderWindows.ts`](../../../packages/client-pc/src/scenes/field/RodHolderWindows.ts) | 거치대 창 줄 — 대마다 100 × 82 창(배경 한 장 + 점 대) · 필드 = HUD 예약 영역 피해 위부터 · 1인칭 = 왼쪽 위 · `flash` · `pointOnce` · `foldFrom` |
| 수정 | [`scenes/field/FishWaitWindow.ts`](../../../packages/client-pc/src/scenes/field/FishWaitWindow.ts) | `snapshot(key, focus)` — 6배 넓게 잘라 48 × 32 · 끝 · 릴 자리 · `reel` 필드 |
| 수정 | [`scenes/FirstPersonFishingScene.ts`](../../../packages/client-pc/src/scenes/FirstPersonFishingScene.ts) | `canWindowPark` · `windowParkBegin/Ready/Commit` · `parkRequest` · `ext.bare` · 펼친 화면 거치대 줄 · 창 모드에서는 거치대 굴림을 필드에 맡김 |
| 삭제 | 같은 파일 | 옛 2D `buildParkButton` · `parkRod` · `buildParkChips` · `renderParkChips` · 칩 상수 · 거치 말풍선(평면 판 자리라 3D에 없다) |
| 수정 | [`scenes/RegionFieldScene.ts`](../../../packages/client-pc/src/scenes/RegionFieldScene.ts) | 걸어 나가면 거치 · 창 끝에서 거치대 세움 · 접히는 그림 · 「걸어 두자」 · 첫 거치 때 줄 짚기 · 잡으면 기다림 창(채비 자리 · `castBusy`) · 손에 든 대가 물에 있으면 못 잡음 |
| 수정 | [`scenes/field/RodHolderSystem.ts`](../../../packages/client-pc/src/scenes/field/RodHolderSystem.ts) | `park`가 대 id를 돌려줌 · `canParkHere` · `pickUpBlocked` · `noSnag` |
| 수정 | [`fp3d/fp3dEngine.mjs`](../../../packages/client-pc/src/fp3d/fp3dEngine.mjs) · `.d.mts` | `EXT.bare` — 대 · 손 · 줄 감추고 그림 |
| 수정 | [`fp3d/Fp3dPaused.ts`](../../../packages/client-pc/src/fp3d/Fp3dPaused.ts) | `park: false` |
| 수정 | core [`ParkedRodSim.ts`](../../../packages/core/src/simulation/ParkedRodSim.ts) · `types/SnagDrag.ts` | `noSnag` |
| 신설 | core [`ParkedRod375b.test.ts`](../../../packages/core/src/simulation/ParkedRod375b.test.ts) | 끄면 안 걸림 · 대조 |
| 수정 | `data/HelpContent.ts` · `i18n/en_help.ts` · `i18n/en_ui.ts` | 원투 거치대 도움말 다섯 줄 · 새 말 넷 |

## 4. 구조상 위치

`낚시 → 기다림(탑다운) → 거치대` — **판정 층**(거치 조건 · 밑걸림 끔)과 **렌더 층**(창 줄 · 한 장).
세이브 형식(`ParkedRodSave`)은 그대로다 — 창 배경 텍스처는 메모리만.

## 5. 검증

| 대상 | 방법 | 결과 |
|---|---|---|
| 저절로 거치 | scratchpad `park375b.cjs` — 실제 봉돌 캐스팅 → 기다림 창 → 봉돌 안착 → 걸으려 함 | 거치대 1 · 1인칭 끝 · 필드 채비 그림 정리 · 창 줄 (430, 10) 100 × 82 · 배경 텍스처 실림 |
| 창 배경 | 6배 자르기 스크린샷 | 하늘 · 수평선 · 바다 · 점 대(끝 빨강) · 줄 |
| 걸린 대 잡기 | 가짜 둘째 대(hooked) 곁에서 [F] | 곧바로 펼친 1인칭 싸움 · 필드 멈춤 · 다른 대가 왼쪽 위 (14, 14) 창 |
| 입질 중인 대 잡기 | `park375d.cjs` | 기다림 창 · 입질 이어짐 · 거리 7.6m 그대로 · 던지기 안내 말풍선 안 뜸(`castBusy`) |
| 밑걸림 끔 | core 시험 2 | 파고 3m · 물살 1 · 5g 봉돌 200번 굴려도 걸림 0 · 끄지 않으면 걸림 |
| 공통 | 모든 하네스 | pageerror 0 |

못 본 것: 걸어 둔 대가 셋일 때 줄 폭(3 × 100 + 16 = 316px — 필드는 HUD를 피해 내려간다) · 실제 입질이 와서 창이 깜빡이는 순간(dev 단계 바꾸기로 봄).

## 6. 잔여

- 거치대 밑걸림 — 1인칭 밑걸림(`FP3D_PAUSED.snag`)을 3D로 들일 때 함께 켠다.
- 다시 켠 뒤 창 배경은 하늘 · 바다 칠이다(텍스처를 세이브하지 않는다) — 필요하면 그 대를 한 번 잡았다 거는 것으로 새로 찍힌다.
- 창을 눌러 그 대로 걸어가기 · 창에서 바로 챔질은 넣지 않았다(계획 A4 — 그 대 앞에서 [F]).

## 7. 위험 · 부작용

- 원투를 들고 걸으면 묻지 않고 건다 — 거두려면 대 앞에서 [F]로 잡고 다시 걸어 「감아 들이기」(거치대가 다 찼거나 없으면 지금처럼 묻는다).
- 거치 순간 3프레임 동안 기다림 창에 대 없는 화면이 비친다(곧 접힌다).
- 옛 2D 칩 · 단추 · 「rod_holder」 말풍선을 지웠다 — 같은 안내는 첫 거치 때 줄 짚기(`guideSeen.holderRow`).

## 8. 후속 반영

- [x] 워크로그 · 색인 · 시스템 페이지 · 백로그 · AGENTS · PLAN · CLAUDE.md · REFERENCE · CAST_VIEW_SPEC
- [x] 아티팩트 다섯 — 남은 과업 설계 130 · 구현 라이브러리 130 · 채비 모딩 순서도 113 · 위키 188(조직 밖 열람 경고 — 늘 있던 것) · 복셀 캐릭터 시안 64(엔진 `EXT.bare`)
