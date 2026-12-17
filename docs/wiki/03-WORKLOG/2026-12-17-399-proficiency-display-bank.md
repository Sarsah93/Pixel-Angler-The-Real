# 399차 — 숙련도 보이기(머리 위 · 오른쪽 알림 · 보상 카드) · 미리 익힌 몫 · 능력 괄호 지문 빼기 · 하트 시안

| | |
|---|---|
| **날짜** | 2026-12-17 |
| **시스템** | `성장` · `이야기` · `UI` |
| **트리거** | 398 제안 가 ~ 사에 사용자가 답함 — 「가 ~ 마 묶어서 진행해줘」 · 「(배우지 않은 기술) 1번이 나을 듯」 · 「그 사람 이름표 옆에 잠깐 뜨는 작은 하트 도트 정도로 일단 표현한 걸 시안으로 가볍게 확인해보자. 별로면 그냥 아예 숨기는 쪽으로」 · 「작업 다 하면, commit & push 하자」 |
| **커밋** | `55a6c70` |
| **빌드·타입체크** | 아래 §5 |

---

## 1. 배경 — 왜 했나

- 397 판단 10(「(손질 등급이 오른다.)」 같은 보상 괄호 지문)을 398에서 설계 제안 가 ~ 사로 돌렸다.
- 그때 본 지금 모습:
  - 의뢰 보상 카드는 「숙련도 +26」만 — 어느 기술인지 없다.
  - **배우지 않은 기술의 숙련도는 조용히 사라졌다** — 그런데 일지 글은 「(손질 등급이 오른다.)」라고 했다(오르지 않은 것을 올랐다고 말함).
  - 행동으로 오른 단계는 HUD 로그 한 줄뿐이었다.

## 2. 원인

- `GameState.grantProfXp`가 `rank <= 0`이면 `continue` — 지급도 기록도 없이 넘겼다(140차 「안 배운 기술은 익혀지지 않는다」).
- 숙련도 변화를 화면에 알리는 길이 없었다 — `_recentProfUps`(단계 오름) 큐를 필드가 로그로만 비웠다.
- 능력 지문은 답 깊이(`StoryChoiceDepth*`) 완료 답과 일지(`StoryNarrative`)에 같은 글로 열 곳 박혀 있었다.

## 3. 변경

| 구분 | 파일 | 내용 |
|---|---|---|
| 수정 | `core/db-schema/StoryChoiceDepth4 · 5 · 6 · 8.ts` · `StoryNarrative.ts` · `StoryChoicesEn.ts` | (가) 능력 괄호 열(경제 눈 · 유통 · 손질 등급 ×2 · 사고 확률 · 파이팅 초반 · 비거리 · 회 등급 · 농사 감각 · 생활 감각) → 세상 속 감각 한 줄(「(그 칼 무게가 손에 조금 익는다.)」 등) · 영문 함께 |
| 수정 | `client/store/GameState.ts` | (바 ①) `_profBank` · `profBanked()` · `drainProfBank()`(배우는 순간 숙련도로 · 단계 오르면 알림) · `grantProfXp` 반환 `{ applied, banked }` · `onProfGain` 콜백 · `noteProfUp`(로그 큐 · 수첩 · 알림 한 곳) · 세이브 `profBank`(없으면 빈 것) |
| 신설 | `client/store/ProfLabel.ts` | 기술 · 분야 이름(분야는 짧게 — 「채집 · 통발」 대신 「채집」) · 「OO 숙련 +N」 문구 · 행동 이름(`PROF_ACTION_KO` — SkillTreePanel에서 옮김) |
| 수정 | `client/store/StoryStore.ts` | (마) `applyOutcome`이 `RewardEntry[]`를 돌려준다 — `prof` 줄(기술 이름 · 그림 · `banked`) · 돈 · 물건 · 스킬 포인트도 종류대로 |
| 신설 | `client/ui/SkillIcon.ts` | 스킬 그림 굽기(SkillTreePanel에서 옮김 — 카드 · 알림이 같은 그림) |
| 수정 | `client/ui/RewardCard.ts` | `prof` 줄 = 기술 그림 + 황동 글 · 모아 둔 몫은 오른쪽 끝 회색 「미리 익힘」 |
| 신설 | `client/scenes/field/ProfFeed.ts` | (나 · 다 · 라) 머리 위 그림 + 「손질 손 +26」 · 오른쪽 알림 · 행동 몫은 행동 이름(「캐스팅」)으로 1분 묶음 · 단계 오름만 크게(황동 글 · 그림 황동 테 · `skill_learn` 소리) · 의뢰를 마치는 몫은 카드에 맡기고 거름 · 집 · 가게 안은 머리 위 생략 |
| 수정 | `client/ui/RegionHud.ts` | 알림 종류 `prof` · `profUp`(황동 테) · `iconTex` · 머리글 「숙련」 · 「숙련 단계」 · 「미리 익힌 몫」 |
| 수정 | `client/scenes/RegionFieldScene.ts` | `ProfFeed` 만들기 · `GameState.onProfGain` 잇기 · `update`에서 `tick` · 닫을 때 풀기 |
| 수정 | `client/ui/SkillTreePanel.ts` | 배우지 않은 기술 팝업에 「미리 익힌 몫 +N」 |
| 수정 | `client/i18n/en.ts` | 머리글 넷 |
| 신설 | `docs/artifacts/review/heart399.html` | (사) 이름표 옆 하트 시안 — https://claude.ai/artifact/SmoGWDDSiKFwGabvFKdXMK |

## 4. 구조상 위치

- 성장 → 숙련도 → **보이는 길**(판정은 그대로 — `profGain` · 임계 · 배율 바뀜 없음).
- 데이터 층: 세이브 필드 하나(`profBank`) 더함 — 옛 세이브는 빈 것으로 시작(백필).
- 렌더 층: 필드 HUD 알림 · 머리 위 글 · 보상 카드.
- 행동 몫(던질 때마다 +1)은 모으지 않는다 — 「미리 익힌 몫」은 이야기가 준 몫만(배우지 않은 기술의 행동은 140차 그대로 익혀지지 않는다).

## 5. 검증

| 대상 | 방법 | 결과 |
|---|---|---|
| 미리 익힌 몫 | 새 게임 · `grantProfXp({skillId:'life_fillet'},26)` · `({category:'fishing'},22)` | 손질 손 26 · 낚시 9기술 각 22 모아 둠 · 숙련도 0 · 오른쪽 「미리 익힌 몫」 두 줄 · 머리 위 「손질 손 +26」 · 「낚시 +22」 |
| 배우는 순간 | `learnSkill('fish_cast')` | 숙련도 22 · 몫 0 · 1단계 · 「롱캐스트 1단계」 황동 알림 |
| 행동 묶음 | `addProficiency('cast')` ×5 → 1분 뒤 | 「캐스팅 숙련 +5」 한 줄 |
| 단계 오름 | `grantProfXp({skillId:'fish_cast'},400)` | 5단계 · 머리 위 황동 글 + 그림 황동 테 · 황동 알림 |
| 보상 카드 | `showRewardCard` · 이야기 `applyOutcome` | 「손질 손 숙련 +26 · 미리 익힘」 · 「롱캐스트 숙련 +30」 · 「생활 숙련 +20」(분야) |
| 세이브 | `buildSaveData` → `applySaveData` | `profBank` 저장 · 다시 불러 40 · 옛 세이브(필드 없음) 0 |
| 하트 시안 | 헤드리스 렌더 · 400px 폭 | pageerror 0 · 가로 넘침 0 |
| 빌드 · 시험 | core 빌드 · vitest · 루트 build · typecheck · `check_talks --all --strict` | 0 오류 · 1,063 통과 · 3/3 · 4/4 · 오류 0(옛 경고 16) |

- 하네스: scratchpad `s399/h1.cjs` · `h2.cjs` · `h3.cjs` · `h4.cjs`(하트 바탕 그림).
- pageerror 0.

## 6. 잔여

- ~~하트 시안 답 기다림~~ → 399(2) 「오를 때만 하트」로 게임에 넣음(아래).
- 398 질문 중 답이 오지 않은 것: N19-3 「틈」 · N01-5 합니다체 일곱 줄 · 배누리 부름말 · 가까워진 뒤의 말 · 「도감」 · 「개체」 · N04-6 · N07-2 · 조행록 12장 이름 · 거치대에 배가 닿을 때.
- 보상 카드 실제 의뢰 완료 화면(대화창 위)은 하네스로 띄운 카드만 봤다.

## 7. 위험·부작용

- 머리 위 글이 다른 떠오르는 안내(`floatingHint`)와 같은 자리에 겹칠 수 있다 — 숙련도 글끼리는 위로 쌓이지만 안내 글과는 서로 모른다(깊이 63 · 63.5).
- 분야 지급(낚시 9기술)은 배우지 않은 기술마다 몫이 쌓인다 — 나중에 배우는 기술이 많을수록 한 번에 단계가 오를 수 있다(설계상 「헛되지 않게」).

## 8. 후속 반영

- [x] 워크로그 · 색인 · 시스템 페이지(`progression.md` §4 · §6) · 백로그
- [x] AGENTS §9 · PLAN · CLAUDE.md 이어받기
- [x] 아티팩트 다섯(남은 과업 · 구현 라이브러리 · 채비 순서도 · 위키 · 복셀 시안)
- [x] 커밋 · 푸시(사용자 지시 「작업 다 하면, commit & push 하자」)

---

## 399(2) — 「오를 때만 하트」(게임에 넣음)

- **트리거**: 시안을 본 사용자 결정 「오를 때만 하트」(시안 「가」).
- **변경**:

| 구분 | 파일 | 내용 |
|---|---|---|
| 신설 | `client/scenes/field/AffinityHeart.ts` | 7 × 6칸 하트 + 흰 테(9 × 8 텍스처 한 번 굽기) · 이름표 오른쪽 2px · 1.8초(0.6 → 1.15 → 1배로 나타남 · 8px 오르며 사라짐) · 이름표를 따라감 · 같은 사람에게 또 오르면 처음부터 · 이름표가 안 보이면 띄우지 않음 |
| 수정 | `client/store/StoryStore.ts` | `addAffinity`가 실제로 오른 때만 `onAffinityUp(npcId)`(내릴 때 · 상한에 막혀 그대로일 때는 부르지 않음) |
| 수정 | `client/scenes/RegionFieldScene.ts` | `AffinityHearts` 만들기 · `onAffinityUp` → 그 인물 이름표 · `update`에서 `tick` · 닫을 때 풀기 |

- **검증**: 속초 정옥선 — 우호도 −0.02 → 하트 0개 · +0.05 → 1개 · 350ms 뒤 화면에 이름표 오른쪽 빨간 하트(scratchpad `s399/h5.cjs` · `heart_game_crop.png`) · pageerror 0 · 빌드 3/3 · typecheck 4/4.
- **잔여**: ~~집 · 가게 안 인물~~ → 399(3)에서 넣음(아래). 선물 · 대화 · 의뢰 · 산책 등 우호도가 오르는 모든 길이 `addAffinity` 하나를 지나므로 따로 이을 곳은 없다.
- **위험**: 없음(그림 하나 · 숨은 값의 크기는 보이지 않는다).

## 399(3) — 집 · 가게 안 인물에도 하트

- **트리거**: 사용자 「집 · 가게 안 인물에도 하트 넣어줘.」
- **원인**: 방 안(`InteriorSystem`) 인물은 이름표가 없다(258 — 의뢰 표시가 머리 위 그 자리) → 하트가 설 이름표가 없었다.
- **변경**:
  - `AffinityHeart.ts` — 하트가 이름표가 아니라 「설 자리 함수」(`HeartAnchor` — 점 · 깊이 · 보임 · 화면 고정)를 따른다 · 필드는 `labelHeartAnchor`.
  - `InteriorSystem.heartAnchor(npcId)` — 머리 꼭대기 6px 위 · 몸 가운데에서 오른쪽 10px(의뢰 표시 16px 칸 바로 옆) · 화면 고정 · 그 사람이 이 방에 없으면 null.
  - `RegionFieldScene` — 방 안이면 방 안 그 사람, 아니면 필드 이름표.
- **검증**: 정옥선 집 안(`enterNpcHome`) · 우호도 +0.05 → 하트 1개 · 머리 위 오른쪽에 뜸(scratchpad `s399/h6.cjs` · `heart_room_crop.png`) · pageerror 0.
- **잔여**: 가게 안 주인은 대부분 이름 없는 사람(`role`만)이라 우호도가 없다 — 이야기 인물이 서 있는 방이면 같은 길로 뜬다.
