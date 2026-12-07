# 370(3)차 — 켤 때 요청 줄이기(그림 묶은 판 · 다시 받기 · 맵 「다시 시도」)

| | |
|---|---|
| **날짜** | 2026-12-07 |
| **시스템** | `UI` `배포` |
| **트리거** | QA 버그 리포트(배포본 「Rate limit exceeded」) · 사용자 지시 |
| **커밋** | 이 차수 커밋(브랜치 → main · 137차 배포) |
| **빌드·타입체크** | 3/3 · 루트 typecheck 0 · client 0 · vitest 925 |

---

## 1. 배경

- QA: 「인벤에서 가족사진 상세보기하고 … J 눌렀더니 … 멈춤」 · 「새로하기로 진입해도 맵데이터를 불러오지 못했다는 팝업이 뜬다」.
- 이어서 QA 화면: `sarsah93.github.io` 「Rate limit exceeded — Please wait a few minutes before retrying your request.」(GitHub Pages).
- 사용자 결정(질문 창): 「묶기 + 필요할 때 싣기 + 다시 받기」 · 「우선 수정 진행해주고, main과 gh-pages 재배포해줘. 이후 곧바로 371부터 차례대로」.

## 2. 원인

- GitHub Pages는 IP마다 요청 수를 막는다. 게임은 켜서 메인 메뉴까지 **PNG 3,523장 · 요청 3,534번**을 보냈다
  (실측 — 배포 빌드를 하위 경로로 띄운 헤드리스. 건물 그림 1,228 · 아이템 542 · 장비 330 · 작물 226 · 도움말 98 …).
  몇 번 다시 켜면 같은 IP에서 수천~만 번이 되어 막힌다.
- Phaser 로더는 4xx · 5xx를 그 자리에서 실패로 끝낸다(`File.onLoad` — 다시 받지 않음). 맵 JSON이 429를 맞으면
  `RegionFieldScene.create()`가 「맵 데이터를 불러오지 못했습니다」 뒤 2.2초 만에 메인 메뉴로 보냈다.
- 앞 세션 dev에서 본 같은 팝업은 컨테이너 디스크 I/O 오류였다(원인 다름 — 371 인계 문서 §0).

## 3. 변경

| 구분 | 위치 | 내용 |
|---|---|---|
| 신설 | [`tools/pack_boot_images.cjs`](../../../tools/pack_boot_images.cjs) | 빌드 뒤 dist의 켤 때 싣는 폴더(규칙 표 `RULES` — 작물은 `_card` · `_icon`, 회 그림은 `_piece`만) PNG를 4096px 판으로 선반 쌓기 · 판 이름에 내용 해시(Pages 10분 캐시) · 목록 `packed/manifest.json`(경로 → [판, x, y, w, h]) · 순수 Node(zlib) · 8비트 비인터레이스 · 색 보정 덩어리(gAMA · iCCP · cHRM) 없는 것만 · 2048px 넘는 것은 낱개 |
| 신설 | [`boot/PackedImages.ts`](../../../packages/client-pc/src/boot/PackedImages.ts) | 목록 받기(`startPackManifest` — 게임 만들 때 · 없으면 dev처럼 낱개) · BootScene `load.image(key, url)` 가로채기(`beginPacked` — 판은 **바이트**로 받는다: 그림으로 받으면 판째 GPU에 오른다) · 판마다 한 번 풀어(`createImageBitmap`) 칸을 잘라 원래 키로 `addImage`(`finishPacked`) · 판을 못 받으면 그 그림만 낱개로 |
| 신설 | [`boot/NetRetry.ts`](../../../packages/client-pc/src/boot/NetRetry.ts) | Phaser `File.onLoad` · `onError`를 감싸 0 · 408 · 425 · 429 · 500~504면 0.8 · 1.6 · 3.2 · 6.4초(+흔들림) 뒤 다시 받기(4번) · 404는 다시 받지 않음 · `fetchWithRetry` |
| 수정 | [`scenes/BootScene.ts`](../../../packages/client-pc/src/scenes/BootScene.ts) | preload는 가림막만 · create에서 목록을 기다린 뒤 싣기 → 자르기 → 예전 create 몸(`afterLoad`) |
| 수정 | [`game.ts`](../../../packages/client-pc/src/game.ts) | `installLoaderRetry()` · `startPackManifest()` |
| 수정 | [`scenes/RegionFieldScene.ts`](../../../packages/client-pc/src/scenes/RegionFieldScene.ts) | 맵 파일 실패 화면 = 「잠시 뒤 다시 시도해 주세요」 + [다시 시도](같은 데이터로 씬 다시) · [메인 메뉴] — 자동으로 메인 메뉴로 보내지 않는다 |
| 수정 | `client-pc/package.json` | `build` = tsc · vite build · 판 묶기 |
| 수정 | `i18n/en_ui.ts` | 「다시 시도」 · 실패 문구 영어 |

## 4. 구조상 위치

`UI 프레임 → 부트 로딩 → 그림 전달`. 계약(텍스처 키 · 크기 · 원본 그림 width/height/drawImage)은 그대로 — 그림을 쓰는 코드는 바뀌지 않는다.
원본 PNG는 dist에 그대로 남는다(판을 못 받을 때의 길 · 나중에 따로 싣는 그림).

## 5. 검증

| 대상 | 방법 | 결과 |
|---|---|---|
| 켤 때 요청 | 배포 빌드를 하위 경로(`/Pixel-Angler-The-Real/`)로 띄운 헤드리스 · `request` 수 | 메인 메뉴까지 **3,534 → 57번** · 18.3 → 9.8초 |
| 그림이 같은가 | 판에서 자른 텍스처 40장(건물 25 · 도움말 15)을 원본 파일과 픽셀 대조 | 40 / 40 같음(차이 ≤ 1) · 비트맵 텍스처 3,516 |
| 새 게임 | 메인 → 캐릭터 만들기 → 집 안 | 집 안 진입 · 추가 요청 3 · pageerror 0 · 4xx = KAMIS 스냅샷 1(원래 있음) |
| 429 섞기 | 처음 요청의 8%와 맵 JSON 두 번에 429를 돌려주는 서버 | 429 네 번 모두 다시 받아 집 안 진입 · pageerror 0 |
| 맵이 끝내 막힘 | 맵 JSON에 늘 429 | 21.5초 뒤 「다시 시도」 · 「메인 메뉴」 화면 · 그 자리에 머무름 |
| 빌드 | `pnpm run build` · 루트 typecheck · core vitest | 3/3 · 0 · 925 통과 · 묶기 81.7초(3,538장 → 15판 · 57.1MB, 원본 72MB) |

재현 하네스: scratchpad `req2.cjs`(요청 · 대조 · 새 게임) · `srv429.cjs`(하위 경로 + 429 섞는 서버).

## 6. 잔여

- 「필요할 때 싣기」는 이번에 하지 않았다 — 판으로 요청 수 목표(100 안팎)를 이미 넘어섰고, 받는 양(57MB)을 줄이는 일은 도움말 · 카드 그림을
  창을 열 때 싣도록 소비처를 바꿔야 한다. 착수 조건: 첫 로딩 시간이 다시 문제가 될 때(지금 9.8초 · 로컬).
- 다른 씬이 나중에 싣는 그림(회 그림 옆 · 위 · 인물 판 등)은 낱개 그대로다.
- dev 서버는 목록이 없어 예전처럼 낱개로 받는다(판 검수는 배포 빌드로).

## 7. 위험 · 부작용

- 새 그림 폴더를 켤 때 싣게 되면 `RULES`에 넣어야 묶인다(안 넣어도 낱개로 받으니 동작은 같다 — 요청만 는다).
- 빌드가 약 82초 길어진다(CI 포함).
- 텍스처 원본이 그림 요소가 아니라 ImageBitmap이다 — `getSourceImage()`를 쓰는 곳은 width · height · drawImage만 쓴다(전수 확인).

## 8. 후속 반영

- [x] 워크로그 · 색인 · AGENTS §9 · PLAN · CLAUDE.md
- [x] 스킬 `deploy-ghpages`(판 묶기 · 요청 수 제한)
- [ ] 아티팩트 — 게임 규칙 변경 없음(로딩 · 실패 화면) · 371과 함께 다시 발행
