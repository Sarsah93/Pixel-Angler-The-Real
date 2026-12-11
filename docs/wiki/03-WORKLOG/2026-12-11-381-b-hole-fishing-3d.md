# 381차 B — 구멍치기 3D (2026-12-11)

## 1. 배경

373 A에서 3D 1인칭으로 옮기며 구멍치기를 잠시 껐다(`FP3D_PAUSED.hole` — 필드에서 「구멍치기는 준비 중이다」).
사용자 답(381 설계):

- 「테트라포드 위에 선 채 발밑 틈을 내려다봄 (추천)」 · 「베일 열고 스르르 → 바닥 톡 → 고패질 (추천)」
- 기법 셋 「구멍 안 출렁임」 · 「물때에 따른 구멍 깊이」 · 「밤 헤드랜턴 빛」(장비한 헤드랜턴 밝기대로)
- 「발판에서 시작하고 끝냄」 · 「마우스 위아래로 대 들기」 · 처박힘 「2초」 · 「들어뽑기 + 큰 고기는 갸프」
- 「구멍치기도 '복셀 캐릭터 시안판' 아티팩트에 넣어줘」

## 2. 분석 · 발견한 결함

- 엔진에는 테트라포드 더미 · 발판(`TET_TOPS`) · 미끄러짐 · 처박힘(`F.wedge`) · 쓸림 끊김(`wedge_break`) · 들어뽑기(`liftOut`)가 이미 있었다 — 틈 무대 · 수직 채비만 없었다.
- **구멍 깊이가 물높이가 아니라 물살 세기로 계산되고 있었다**(`tideLevel01: calculateTideInfo().currentStrength`) → 380 조석 예보 물높이(`TideForecastStore.levelFor`)로.
- 구멍치기로 들어갈 때 3D 무대(`stage`)를 넘기지 않았다.
- 시험 중 발견: 엔진 구멍 깊이(구멍 수심 5.6m)와 게임 바닥(그 자리 해저 단면 3.35m)이 달라 게임이 먼저 「바닥」으로 보고 밑걸림을 굴렸다 → 엔진에 해저 단면 깊이를 넘긴다(한 값).
- 첫 시안은 상판 높이(물 위 4.1m) 블록 · 발 앞 1.4m 구멍이라 거의 수직으로 내려다봐야 했다(팔이 화면 위로 몰림) → 발판은 물 위 0.8 ~ 3.4m(2m 언저리), 구멍은 발 앞 2.4 ~ 4.2m · 둘레에 물 위로 솟은 블록 둘 이상(「틈」), 고개는 20°만 더 숙이고 구멍이 대 · 손에 가리지 않게 24° 돌려 본다.

## 3. 변경

| 구분 | 파일 | 내용 |
|---|---|---|
| 수정 | [`fp3d/fp3dEngine.mjs`](../../../packages/client-pc/src/fp3d/fp3dEngine.mjs) | `EXT.hole` · `HOLE` · `holeSetup`(발판 · 틈 고르기 `holeGap`) · `holeRig`(베일 열면 1m/s로 줄 L · 감으면 줄어듦 · 대를 세운 만큼 뜸 · 바닥 톡 + 소리 + 대 끝 힘 · 출렁임 · 물보라에 젖음) · 틈 그림(검푸른 물 원 · 어두운 우물) · 헤드랜턴(`SpotLight` — 밤 · 루멘) · 걸면 고기는 틈 속 그 깊이 · 위아래로만 싸움 · 2초 안에 1m 띄우지 못하면 처박힘 · 바닥에서 파고들면 처박힘 · 틈에서는 뜰채 안 됨 · 깊이 0.45m 안에서 감으면 들어뽑기 · 혼잣말 넷 · 시험장 단추 `fp3dHole` |
| 수정 | [`fp3dEngine.d.mts`](../../../packages/client-pc/src/fp3d/fp3dEngine.d.mts) | `Fp3dExt.hole` · `Fp3dHoleState` · `Fp3dScreen.hole` |
| 수정 | [`FirstPersonFishingScene.ts`](../../../packages/client-pc/src/scenes/FirstPersonFishingScene.ts) | `applyHoleRig`(엔진 채비 깊이 · 바닥 → 입질 · 밑걸림 · 톡마다 리액션 · 다 감으면 회수) · `holeExt`(해저 단면 깊이 · 출렁임 · 헤드랜턴) · 끌림 거리 = 위아래 · 구멍에서 거리 감기 없음 · 구멍 혼잣말 |
| 수정 | [`RegionFieldScene.ts`](../../../packages/client-pc/src/scenes/RegionFieldScene.ts) | 구멍치기 다시 켬 · 그 블록 쪽 3D 무대 · 구멍 깊이 = 물높이 |
| 수정 | [`core/simulation/HoleFishing.ts`](../../../packages/core/src/simulation/HoleFishing.ts) · [`tuning.ts`](../../../packages/core/src/config/tuning.ts) | `holeSurge`(파고 → 진폭 0.3/m · 상한 0.6m · 주기 5 + 2.5/m초) · `TUNING.hole.surge*` |
| 신설 | [`core/simulation/HoleSurge381.test.ts`](../../../packages/core/src/simulation/HoleSurge381.test.ts) | 지킴 시험 2 |
| 수정 | [`InventoryStore.ts`](../../../packages/client-pc/src/store/InventoryStore.ts) · [`ForageSystem.ts`](../../../packages/client-pc/src/scenes/field/ForageSystem.ts) | `bestLampLumens` 한 곳(해루질 판 · 구멍치기) |
| 수정 | [`Fp3dPaused.ts`](../../../packages/client-pc/src/fp3d/Fp3dPaused.ts) | `hole` 칸 삭제 |
| 수정 | [`docs/artifacts/vox346/index.html`](../../artifacts/vox346/index.html) | 시안판 「구멍치기」 단추 · 설명 |

## 4. 구조상 위치

낚시 → 1인칭 3D → **채비 깊이 · 바닥 · 싸움 축은 엔진, 입질 · 밑걸림 · 손실은 게임**(373 A · 381 A 나눔 그대로).

## 5. 검증

하네스 `hole381.cjs` · `holefield.cjs`(scratchpad — 속초 빨간 등대 방파제 테트라포드).

| 대상 | 결과 |
|---|---|
| 발판 · 틈 | 발판 물 위 2.0m · 구멍 발 앞 3.0m · 둘레 블록 8 · 화면에 블록 사이 틈과 내려가는 줄 |
| 내리기 · 바닥 | 베일 열면 줄이 내려가 해저 단면 3.35m에서 「톡」(onBottom · touched) · 혼잣말 「바닥에 닿았다. 베일을 닫자」 |
| 고패질 | 마우스 위아래 4번 → 톡 3 · 「대를 들었다 놓아 바닥을 톡톡」 |
| 처박힘 | 걸고 감지 않으면 2초 뒤 처박힘 · 「틈으로 파고들었다」 · 「바위 틈에 박혔다. 잠깐 늦춰 주자」 |
| 헤드랜턴 | 밤 800lm — 틈 둘레 블록이 밝다 · 없으면 어둡다(`h_night.png`) |
| 빌드 · 시험 | 아래 §8 |

pageerror 0.

## 6. 잔여

- 사석(`b`) 구멍은 블록 발판이 없어 상판 끝에서 발 앞 물을 구멍으로 쓴다(사석 돌 위에 서기는 다음).
- 들어뽑기 · 갸프의 구멍 전용 연출(틈에서 끌어 올리는 각도)은 지금 엔진 랜딩 그대로.
- 출렁임 · 처박힘 2초 · 내리기 1m/s는 실플레이 조율 대상(`TUNING.hole.surge*` · 엔진 상수).

## 7. 위험 · 부작용

- 구멍치기가 다시 열린다 — 테트라포드 · 사석 칸을 짧게 누르면 들어간다(옛 미끄러짐 굴림 그대로).
- 대 끝 혼잣말 자리(381 A)와 같이 쓴다. 싸움 안내를 끈 사람도 구멍치기 안내는 보인다(처음 하는 조법이라).

## 8. 후속 반영

- 시스템 페이지 `fishing-loop.md` · 색인 · 백로그 N9 · AGENTS §9 · PLAN · CLAUDE.md.
- 아티팩트 4 + 복셀 시안(구멍치기 단추).
