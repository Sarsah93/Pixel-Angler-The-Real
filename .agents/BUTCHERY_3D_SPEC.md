# 손질 3D — 이어받기 (다른 생선으로 넓히기)

> 2026-12-29 · 415(12)까지. 감성돔 한 마리로 완성한 시안을 다른 생선으로 넓힐 때 먼저 읽는다.
> 시안: https://claude.ai/artifact/QWQELMxowMmzNZFQdocbp3 — 같은 주소에 다시 발행한다.

## 1. 지금 있는 것

머리 따기 → 배 가르기 → 앞면 뜨기 → 뒷면 뜨기 → 갈빗대 · 막 → 등살 · 지아이 → 껍질 → 회 → 간장 · 와사비. 게임은 아직 이 엔진을 부르지 않는다.

| 파일(`packages/client-pc/src/fp3d/butcher3d/`) | 맡은 일 |
|---|---|
| `fishAnatomy.mjs` | 몸 안 어느 점이 무엇인가 — 윤곽 · 등뼈 · 뱃속 · 가시 · 갈빗대 |
| `fishBody.mjs` · `fishSkin.mjs` · `organs.mjs` | 자른 자국 표와 그림 · 껍질과 지느러미 · 내장 |
| `butcher3d.mjs` | 앞막(머리 ~ 한 장 뜨기) · 두 손 · 카메라 · 마우스 |
| `filletAct.mjs` · `fleshPiece.mjs` | 뒷막(갈빗대 ~ 접시) |
| `garnishAct.mjs` | 간장 · 와사비 |
| `handRig.mjs` · `handSolve.mjs` · `knifeModel.mjs` | 손 뼈대와 팔 · 손가락 풀이 · 칼 |

## 2. PC에서 처음 할 일

1. 브랜치를 받는다: `git fetch origin claude/project-review-task-planning-yopbck` → `git checkout claude/project-review-task-planning-yopbck`.
2. `npx pnpm install` (Node 20 이상).
3. 점검용 브라우저: `npx -y playwright@1.62.1 --version` 한 번 — 크롬이 깔려 있으면 그것을 쓴다.
4. 돌려 보기: `node tools/bundle_butcher3d.mjs` → `node tools/butcher_hand_audit.cjs head1 side` → 숫자가 나오면 준비 끝.
5. 견줄 때는 인자 없이 전체로 돌린다(약 50초). 단계만 골라 돌리면 숫자가 달라진다. 감성돔은 9 ~ 11 사이에서 흔들린다.

- 두 곳에서 같은 엔진을 동시에 고치지 않는다. PC에서 시작하면 클라우드 세션은 `butcher3d/`를 건드리지 않는다.
- 사용자가 준 손질 영상 · 칼 사진 · 회 사진은 저장소에 없다(참고만 · 올리지 않는다). 필요하면 다시 받는다.

## 3. 도구

| 명령 | 무엇을 보나 |
|---|---|
| `node tools/bundle_butcher3d.mjs` | 페이지가 읽는 한 파일로 묶기 |
| `node tools/butcher_hand_audit.cjs [단계 …]` | 관통 · 손목 · 팔 방향 · 떨림 · 단계 사이(전부 약 50초). 6mm를 넘으면 어긋남 |
| `node tools/butcher_look.cjs <폴더> stage side,slice#2` | 시작부터 끝까지 한 장(위 게임 화면 · 아래 옆에서) |
| `node tools/butcher_look.cjs <폴더> on head1` | 그 단계 끝에서 다음 단계로 이어지는 4초 |
| `node tools/butcher_look.cjs <폴더> page` | 시안 페이지를 진짜 마우스로 |

## 4. 첫 작업 — 감성돔 값을 표로 빼기 ✅ 415(13)

끝났다. 아래 표의 값은 모두 `fishSpec.mjs`로 갔다. 쓰는 법은 이렇다.

- 새 생선은 `FISH`에 줄을 더하고 `FISH_ORDER`에 넣는다. 감성돔과 다른 것만 적는다(없는 키는 기준 생선 것을 제 몸으로 옮겨 쓴다).
- 엔진 파일에 몸 자리를 적을 때는 감성돔 cm로 적고 `RX(x)` · `RY(x, y)`로 감싼다. 크기 · 틈은 감싸지 않는다. 몸높이 · 두께를 따라가야 하는 양은 `KD` · `KW`를 곱한다.
- 모듈 맨 위 값은 `onFish(() => { … })`로 채운다. 엔진은 `createButcher3d({ fish })`로 만들고, 생선을 바꾸면 새로 만든다.
- 점검 `node tools/butcher_hand_audit.cjs --fish=nongeo` · 그림 `FISH=nongeo node tools/butcher_look.cjs <폴더> stage loin,pin`.
- 「생선 이름이면」 같은 갈래를 엔진에 넣지 않는다. 감성돔에서 원래 값이 나오는 식으로 일반화한다.

아래는 빼기 전의 자리 목록이다(기록).

지금 코드에는 감성돔(전장 35cm)의 치수가 여러 파일에 박혀 있다. **생선을 늘리기 전에** 한 표로 모은다. 감성돔 그림과 점검 숫자가 그대로면 끝난 것이다.

| 지금 있는 곳 | 값 |
|---|---|
| `fishAnatomy` | `BODY`(윤곽 · 두께) · `SPINE` · `WALL`(뱃속 천장) · `X_TAIL` · `X_VENT` · `XMAX` · `RIB_GAP` · 두께의 둥글기(0.7 · 0.58) |
| `fishBody` | `HEAD_LINE`(머리 칼선) · `HEAD_Z` · 격자 범위 `Y0` · `Y1` |
| `fishSkin` | 등 · 옆 · 배의 색과 무늬 · 비늘 크기 · `FINS`(지느러미 살) |
| `organs` | 내장 크기와 자리 |
| `filletAct` | `X0` · `X1` · `XG`(꼬리 손잡이) · `X_RIB` · `front`(갈빗대 앞선) · `S_END` · `PIN` · 살빛과 혈합육 빛 |
| `fleshPiece` | `CX` · `CY` · `HIDE`(껍질 두께) · 셰이더 살빛 |
| `butcher3d` | 도마 가운데(`setCenter`) · 왼손이 짚는 자리(x 12 ~ 28에 흩어짐) · 카메라 자리 · `FREE_END` · `X_BELLY` |

손이 짚는 자리는 cm가 아니라 「몸길이의 몇 할 · 등과 배 사이의 몇 할」로 바꿔 둔다. 그래야 길고 가는 생선에서도 살 위에 앉는다.

## 5. 생선을 늘리는 차례(제안 — 사용자 확인 뒤)

| 묶음 | 생선 | 다른 점 |
|---|---|---|
| ② 긴 몸 ✅ 415(13) 첫 판 | 농어 · 숭어 · 우럭 | 사용자 지시로 돔류보다 먼저 했다. 남은 어긋남은 워크로그 415(13) §6. 나눠 긋기는 아직 필요 없었다 |
| ① 돔류 | 참돔 · 벵에돔 · 돌돔 | 공정이 같다. 윤곽 · 껍질 · 살빛만 바뀐다 |
| ③ 등푸른 | 고등어 · 전갱이 · 방어 | 붉은 혈합육 · 얇은 껍질(손으로 벗긴다) · 모비늘 |
| ④ 납작 | 광어 · 도다리 | 공정이 다르다 — 다섯 장 뜨기 · 엔가와. 새 앞막이 필요하다 |

공정 차이는 core `ButcheryProfiles` · `ButcheryProcess`가 이미 갖고 있다. 거기서 읽어 맞춘다.

## 6. 지킬 것

- 손 자리는 힘으로 정한다. 영상은 참고이고, 인체와 물리로 가능한지를 먼저 본다(스킬 `creature-motion`).
- 껍질은 새로 그린다. 도감 도트 그림은 비율과 색만 참고한다(아이템 사진용).
- 새 생선마다 점검 전체 + `stage` · `on` 그림을 눈으로 보고 나서 보인다.
- 함정 목록은 `docs/wiki/02-SYSTEMS/butchery.md` §6.

## 덧붙임(2026-12-30) — 뱃살 · 접시

- 한 장에서 등살과 뱃살 두 덩어리가 나온다. 뱃살 단계는 등살 단계의 `kin` + `part: 1`이고, 엔진은 뱃살을 CY에서 뒤집은 등살로 다룬다(`filletAct.mjs`의 `B` · `H()` · 띠 함수).
- 접시는 `PLATE_SIZES`(소 · 중 · 대 — 게임의 `inv_plate_s` · `_m` · `_l`). 특대(`inv_plate_xl`)는 도마에 안 놓여 보류다.
- 담음새: 바깥 고리 등살 · 안쪽 고리 뱃살 · 가운데 꽃. 점의 바깥 끝을 한 둘레에 맞춘다(`TIP_R` · `tipAt`).

### 접시에 대한 결정(2026-12-30 사용자 확정)

- 특대 접시는 지금 만들지 않는다. 방어처럼 큰 생선을 할 때 만들고, 조리대도 그때 그린다.
- 게임에 넣을 때 접시는 가진 것 중에서 고르게 하고, 회 무게에 맞는 크기(`plateFor`)를 먼저 권한다. 지금 게임에 구현하지는 않는다.
