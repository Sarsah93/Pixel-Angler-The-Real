# 373차 C(2) — 1인칭 고운 점 · 조작 보기(? · F1) · 허리에 찬 뜰채 · 갸프

| | |
|---|---|
| **날짜** | 2026-12-09 |
| **시스템** | `낚시` `설정` `캐릭터 그림` `가방 · 장비` |
| **트리거** | 사용자 「1) 1~4 다 추천대로 ㄱㄱ」(373 C 보고의 질문 넷) |
| **커밋** | 이 워크로그와 같은 커밋 |
| **빌드·타입체크** | 3/3 · 루트 typecheck 0 오류 |

---

## 1. 배경 — 왜 했나

373 C 보고 뒤 사용자가 물은 것과 답:

- 「2px로 보여지는데, 1px로도 실시간으로 바꿀 수 있지?」 → 추천 1: 설정 한 줄 + 느리면 저절로 굵은 점.
- 「그만하기 옆에 붙어있는 '?'와 우측 중단에 있는 '가이드'를 더 나은 방향으로 정리」 → 추천 2(가 ~ 마):
  - 가: `?` 하나만 · 그만하기에서 떼어 왼쪽 위로.
  - 나: `?` · F1 = 「조작 보기」 — 지금 쓸 수 있는 키를 대 끝 · 릴 · 손 자리에 가리켜 띄운다(낚시는 멈추지 않는다).
  - 다: 싸우는 동안 `?` · 그만하기 단추를 감춘다.
  - 라: 긴 글은 필드 도움말 라이브러리(F1)로 · 1인칭 가이드 허브 · 「가이드」 단추 삭제.
  - 마: 싸움 중 그만두기는 한 번 묻는다.
- 추천 3: 뜰채 여덟 · 갸프 셋 그림(Gemini · 약 0.4달러).
- 추천 4: 허리에 찬 뜰채 · 갸프를 필드 캐릭터 그림에도.

## 2. 원인 · 판단

- **허리에 찬 것이 손에 들려 보였다**(373 C 결함): `outfitWithGear`가 장착한 손 도구를 모두 `held`로 덮어, 허리 칸에 찬 뜰채 · 갸프가 필드 캐릭터 손에 들렸다.
  → 허리 칸(`equippedWaist`)이면 `held`가 아니라 `waistL` · `waistR`로 넘긴다.
- **1px**: 엔진이 원래 `O.px`(픽셀 크기)를 받는다 — 바꾸면 내부 해상도만 다시 잡으면 된다(`setPx`). 겹침 그림은 화면 폭 비례(`u = IW/320`)라 1px에서도 크기가 같다.
- **느린 컴퓨터**: 1px은 그리는 점이 넷 배다. 40fps 아래가 3초 넘게 이어지면 굵은 점으로 돌아가고 짧은 말풍선 「화면을 굵은 점으로 바꿨다」(설정 값은 그대로 — 다음 1인칭에서 다시 시도).
- **Gemini 그림**: 11장 모두 HTTP 402(선불 크레딧 소진) — 뽑지 못했다. 지금 그림(옛 뜰채 · 채집 갈고리)을 그대로 쓴다.

## 3. 변경 — 어디를 어떻게

| 구분 | 위치 | 내용 |
|---|---|---|
| 수정 | [`fp3dEngine.mjs`](../../../packages/client-pc/src/fp3d/fp3dEngine.mjs) · `.d.mts` | API `setPx(n)` — 픽셀 크기를 바꾸고 내부 해상도를 다시 잡는다 |
| 수정 | [`SettingsScene.ts`](../../../packages/client-pc/src/scenes/SettingsScene.ts) | 화면 탭 「1인칭 화면」 굵은 점 · 고운 점(`fp3dFinePx` · 기본 굵은 점) · 바꾸면 곧바로 `fp3d-px` 알림 |
| 수정 | [`FirstPersonFishingScene.ts`](../../../packages/client-pc/src/scenes/FirstPersonFishingScene.ts) | `fp3dPx` · `watchFp3dFps`(저절로 굵은 점) · `?` 단추 왼쪽 위(36, 36) · F1 · `/` 키 = `toggleControlsHint` · 조작 보기 겹침(`controlsFor` · `updateControlsHint` — 상태마다 키 · 대 끝 · 릴 · 손에 선) · 첫 입질 때 한 번 저절로 · 싸우는 동안 `?` · 그만하기 감춤 · ESC 싸움 중 「고기를 놓고 그만둘까요?」(그만두기 · 계속 싸우기) |
| 삭제 | 같은 파일 | `buildGuideBookButton` · `toggleGuideHub`(1인칭 가이드 허브 · 「가이드」 단추) — 긴 글은 필드 도움말 라이브러리 |
| 수정 | [`EquipOutfit.ts`](../../../packages/client-pc/src/data/EquipOutfit.ts) | 허리 칸 뜰채 · 갸프 → `waist` 자국(손에 들지 않음) |
| 수정 | `core/src/art/CharacterArt.ts` | `CharOutfit.waistL` · `waistR`(선택) · `charCfgKey`에 있을 때만 붙임(옛 키 그대로) |
| 수정 | [`vox/VoxChar.ts`](../../../packages/client-pc/src/vox/VoxChar.ts) · [`vox/model.mjs`](../../../packages/client-pc/src/vox/model.mjs) | 모양 키에 허리 둘(있을 때만) · 골반 옆 홀더 고리 · 뜰채 = 옆으로 세운 테 + 그물 + 아래 · 뒤로 줄인 자루 · 갸프 = 줄인 자루 + 위 갈고리 |
| 수정 | `tools/gemini_tackle_art.cjs` | 그림 묶음 `landing`(뜰채 8 · 갸프 3 — 생김새 글) — 크레딧이 돌아오면 그대로 돌린다 |
| 수정 | `.agents/REFERENCE.md` §4 | F1 · `?` = 조작 보기 · ESC 싸움 중 확인 |

## 4. 구조상 위치

`낚시 루프 → 1인칭 → 화면 · 조작 안내` + `캐릭터 그림 → 복셀 옷차림`. **렌더 · 입력** 층. 판정 · 세이브 변화 없음(설정 한 필드 — 없으면 굵은 점).

## 5. 검증

| 대상 | 방법 | 결과 |
|---|---|---|
| 고운 점 | `fp373.cjs` — 흘림 중 `fp3d-px` 1 | 화면 점이 곧바로 고와짐 · 헤드리스(느림)에서 `fpsLowT`가 쌓임(1.2초 → 3초 넘으면 굵은 점) |
| 조작 보기 | 같은 하네스 — 흘림 · 싸움 중 `?` | 상태마다 키 목록 · 대 끝 · 릴 · 손에 선(373 C(2) 앞부분 스크린샷) |
| 허리 그림 | `waist373.cjs` — 뜰채 허리(우) · 갸프 허리(좌) · 시트 8방향 4배 | 옆 · 뒤 · 비스듬히에서 테 · 자루 · 갈고리 보임 · 손은 빈손 · pageerror 0 |
| 빌드 | `npx pnpm run build` · 루트 typecheck | 3/3 · 0 오류 |

## 6. 잔여 — 왜 안 했나 · 착수 조건

- **뜰채 · 갸프 그림 11장**: Gemini 선불 크레딧 소진(402). 크레딧이 돌아오면 `NODE_USE_ENV_PROXY=1 node tools/gemini_tackle_art.cjs --out <폴더> --group landing` → `--install` → `node tools/tackle_cards.cjs` → `ShopCatalog.landingEntries` 아이콘 키 · 옛 세이브 아이콘 백필.
- **1인칭 UI 다시 짜기**(사용자 요청 2): 시안판 발행 — https://claude.ai/artifact/HzthshzU7rDSaWS9cYWMgP (갈래 일곱 · 시안 36 · 질문 22 · 원본 `docs/mockups/fp_ui_373/`). 답을 받은 뒤 구현.
- **373 D**: core 규칙 · 세이브 · 장갑 색 · 아티팩트 다섯.

## 7. 위험 · 부작용

- 마을 사람 시트 키는 그대로다(허리 필드가 없으면 키에 넣지 않는다). 주인공은 허리에 차면 새 시트를 굽는다(한 번).
- 1인칭 가이드 허브를 지웠다 — 처음 하는 사람의 긴 설명은 필드 도움말 라이브러리(F1)와 조작 보기 겹침이 맡는다.

## 8. 후속 반영

- [x] 워크로그 · 인덱스
- [x] REFERENCE §4 · AGENTS §9 · PLAN · CLAUDE.md
- [ ] 아티팩트 다섯 — 373 D에서
