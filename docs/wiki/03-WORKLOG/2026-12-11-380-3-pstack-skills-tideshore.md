# 380(3)차 — pstack 스킬 셋 들이기 · 물때 묶음을 `TideShore`로 떼기 (2026-12-11)

## 1. 배경

사용자 물음 — 「해당 세션(Pixel Angler The Real)에서 pstack을 쓰는 것에 대해 어떻게 생각해? (우리 프로젝트에서 이미 정해진 규칙들에서 효율적인 부분만 차용하고, 이해상충이 맞지 않는 부분은 선택적으로 배제한 후, 우리 프로젝트에서 놓치고 있는 부분들...예를 들면, 코드 품질 개선 등?에서 범용적으로 활용할 부분들이 많을 것 같아.)」 · 「웹 claude code에서는 설치할 수 없어?」.

답(선택지):

- 들이는 방법 「고른 스킬만 저장소로 옮겨 우리 규칙에 맞게 고침 (추천)」 — 웹 세션의 `/plugin` 설치는 남지 않고, 저장소 `settings.json`의 마켓플레이스 선언은 클라우드 세션에 실리지 않는다(문서 확인). 저장소 `.claude/skills/`는 클론과 함께 실린다.
- 옮길 것 「강한 코드 품질 검토」 · 「파급 범위 보기」 · 「마무리 정리 (deslop)」.
- 첫 적용 결과(380 물때 묶음 떼기) 「지금 빼기 (추천)」.

## 2. 원인 · 판단

- pstack-claude(커밋 `57e5f8d`)는 MIT 세 갈래(pstack · thermos · cursor-team-kit)라 출처와 라이선스 전문을 두면 옮겨 고칠 수 있다.
- 뺀 것과 이유: `no-comments`(절대 규칙 6 한국어 주석) · `make-pr-easy-to-review`(이력 고쳐 쓰기) · `arena` · `swarm` · `interrogate`(여러 모델 — 이 세션은 한 모델) · `poteto-mode`(101파일 자동 분기 — 「분석 먼저 · 확인 받고」 흐름과 겹침) · 시작 훅.
- 첫 검토(`code-quality-review`)의 발견: 380이 `RegionFieldScene.ts`를 11,689 → 11,861줄로 키웠다(물때 필드 10 · 함수 5 · 발밑 칸 식 5번 반복). 「이미 큰 파일은 더 키우지 않는다」 기준 위반.

## 3. 변경

| 구분 | 파일 | 내용 |
|---|---|---|
| 신설 | [`.claude/skills/code-quality-review/SKILL.md`](../../../.claude/skills/code-quality-review/SKILL.md) | 강한 구조 검토 — 큰 파일은 더 키우지 않기 · 계층(core / client) · 정본 도우미 목록 · 주석은 지우라 하지 않음 · 보고는 합니다체 · 큰 재구성은 확인 뒤 |
| 신설 | [`.claude/skills/blast-radius/SKILL.md`](../../../.claude/skills/blast-radius/SKILL.md) | 파급 범위 — 증명 다섯 단계 · 이 저장소에서 grep이 멈추는 곳(세이브 · 씬 생명주기 · 실행 순서 · i18n · 문자열 키 · core dist · 배포) |
| 신설 | [`.claude/skills/deslop/SKILL.md`](../../../.claude/skills/deslop/SKILL.md) | 군더더기 걷기 — 걷지 않는 것(한국어 JSDoc · 차수 표시 · 브라우저 저장소 try/catch · 세이브 폴백 · 재진입 가드 · dev 전역) |
| 신설 | [`.claude/skills/THIRD_PARTY_NOTICES.md`](../../../.claude/skills/THIRD_PARTY_NOTICES.md) | 출처 표 + MIT 전문 셋 |
| 수정 | `work-log` 스킬 §2 0번 · CLAUDE.md 스킬 목록 · AGENTS §4(15종) | 코드를 바꾼 차수는 기록 전에 `deslop` → `code-quality-review` |
| 신설 | [`scenes/field/TideShore.ts`](../../../packages/client-pc/src/scenes/field/TideShore.ts) | 380 물때 묶음(드러남 갱신 · 뭍 방향 · 구출 · 들물 경고 · 밀려남 · 화살표 · `TideFlats` 소유) — 발밑 칸 `footTile` 하나 |
| 수정 | [`RegionFieldScene.ts`](../../../packages/client-pc/src/scenes/RegionFieldScene.ts) | 필드 10 · 함수 5 삭제 → `tideShore` 하나 + `createTideShore`(칸 표는 getter — 지역을 다시 읽으면 새 배열) · 11,861 → 11,726줄 |

## 4. 구조상 위치

필드 → 물때 물가선(380) → **렌더 · 판정 연결 층**. 규칙(core `TideForecast`)과 청크 충돌 몸(`SeamlessChunks`)은 그대로. 작업 절차(스킬)는 문서 층.

## 5. 검증

| 대상 | 방법 | 결과 |
|---|---|---|
| 동작 같음 | 380 하네스를 새 구조(`fg380r.cjs`)와 옛 구조(`git stash` + `fg380old.cjs`)로 같은 날 돌림 | 세 지역 띠 칸 수 · 간조 e(5 · 3 · 1) · 만조 0 · 후보(태안 0 / 3,381 / 1,846 · 여수 20 / 1,677 / 981 · 속초 201 / 742 / 1,076) · 밀려남 → 띠 0 + 화살표 — 둘 다 같음 |
| 빌드 | `npx pnpm run build` · 루트 typecheck | 3/3 · 4/4 |

- 380 워크로그의 「태안 갯벌 후보 139」는 다른 상태에서 잰 값이었다 — 같은 날 옛 코드도 0이다(아래 6).

## 6. 잔여

- **태안 드러난 띠가 모두 바위로 분류된다**(갯벌 후보 0 · 사용자 첨부 캡처도 회색 바위). 서해 갯벌답지 않다 — `SeamlessChunks.computeTideBand`의 바닥 분류(바위 · 모래 · 섞임)가 태안 안흥 물가를 바위로 읽는 원인을 따로 본다(백로그 FR에 더함).
- 남은 pstack 스킬(TS 습관 · 원칙 다섯 등)은 필요할 때 같은 방식으로 옮긴다.

## 7. 위험 · 부작용

- `TideShoreHost.terrain` · `blocked`는 getter다 — 씬이 칸 표를 새 배열로 바꿔도(지역 다시 읽기) 늘 지금 배열을 고친다.
- 스킬은 이 세션부터 실린다. 옛 세션 기록은 그대로다.

## 8. 후속 반영

- 색인 · 시스템 페이지 world-field §6(물때 함정은 `TideShore`로 옮김 표시) · 백로그 FR · CLAUDE.md · AGENTS.
