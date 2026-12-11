---
name: deslop
description: Pixel Angler 마무리 정리 — 이번 차수 변경에서 AI가 흔히 남기는 군더더기(어울리지 않는 주석 · 믿을 수 있는 경로의 과한 방어 코드 · 이상한 try/catch · 깊은 중첩 · 주변과 다른 문체)를 걷어 낸다. 동작은 그대로. 코드를 바꾼 차수를 마치기 전(code-quality-review 앞), 또는 "정리", "군더더기", "deslop" 이면 로드한다. pstack deslop(MIT)을 우리 규칙에 맞게 옮긴 것.
---

# 마무리 정리 (군더더기 걷기)

> 출처: pstack-claude `deslop`(원본 cursor/plugins cursor-team-kit · MIT · © 2026 Cursor) — 우리 규칙에 맞게 옮기고 고쳤다.
> 라이선스 전문은 [`../THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md).

범위 = 이번 차수의 변경(차수 첫 커밋의 부모부터 + 커밋하지 않은 변경). 그 밖의 옛 코드는 건드리지 않는다.

## 걷어 낼 것

- 주변 문체와 어긋나는 주석 · 코드를 그대로 되풀이하는 주석(「i를 1 올린다」)
- 믿을 수 있는 경로의 과한 방어 — 이미 타입이 보장하는 null 검사 · 일어날 수 없는 경우의 분기
- 이유 없는 try/catch · 오류를 삼키는 catch
- 타입 오류를 피하려고만 쓴 캐스트(`as`) — `any`는 원래 금지(AGENTS §4)
- 이른 반환으로 펼 수 있는 깊은 중첩
- 쓰이지 않는 인자 · 변수 · 내보내기(빌드가 `noUnusedLocals`로 잡지만 `_` 접두사로 숨긴 것도 본다)

## 걷지 않는 것 (우리 규칙)

- **파일 상단 한국어 JSDoc · 핵심 주석 · 차수 표시**(`// 380(2) …` · 사용자 리포트 인용) — 절대 규칙 6이고 다음 세션의 길잡이다.
- **일부러 둔 try/catch** — 브라우저 저장소(localStorage · IndexedDB — 사생활 창에서 던진다) · 웹 워커 · WebGL 문맥 · 외부 API 호출 · 세이브 읽기.
- **세이브 폴백 3단계**(스킬 `save-migration`) · 씬 재진입 가드(스킬 `scene-transition`) · 페이드 안전망 `fadeOutThen` — 방어처럼 보여도 정본이다.
- dev 전역(`__GS` · `__INV` · `__FIELD` 등)과 그 게이트.

## 지킬 것

- 동작은 그대로(분명한 버그를 고칠 때만 예외 — 그때는 보고에 적는다).
- 작고 좁게 고친다. 넓게 다시 쓰지 않는다.
- 고친 뒤 이번 차수를 검증한 것을 다시 돌린다 — `npx pnpm run build` · 루트 `npx pnpm run typecheck` · core 시험 · 화면이면 스킬 `verify-render`.
  실패한 고침은 되돌린다.
- 사용자에게는 한두 문장(합니다체)으로 무엇을 걷었는지만 말한다.
