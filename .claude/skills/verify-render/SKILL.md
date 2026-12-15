---
name: verify-render
description: Pixel Angler 실렌더/실동작 검증 하네스 작성 규칙. dev 서버 + Playwright(설치 Chrome)로 게임을 실제 렌더해 UI·패널·스프라이트·스토어 동작을 검증할 때 반드시 로드. "실렌더 검증", "스크린샷 검증", "하네스", "Playwright", "__INV", "브라우저에서 확인" 작업이면 이 스킬을 따른다.
---

# 실렌더 검증 하네스 (Playwright + dev 서버)

이 프로젝트의 표준 검증 방식. 헤드리스 추측 금지 — **실제 게임 인스턴스를 띄워 실마우스/실렌더로 확인**하고 스크린샷을 남긴다.

## 준비

```bash
npx pnpm --filter @tra/client-pc run dev   # → http://localhost:5173 (백그라운드 실행)
```

- typecheck가 통째로 깨져 보이면 십중팔구 **stale `@tra/core` dist** — `npx pnpm --filter @tra/core run build` 선행 (31·32차 반복 함정).
- Playwright는 설치하지 않는다 — npx 캐시 재사용 (아래 보일러플레이트). 없을 때만 `npx -p playwright@1.62.1 node ...`.
- ⚠ **core를 고쳤으면 `packages/client-pc/node_modules/.vite`를 지우고 dev를 재시작한다**(127차 실측) —
  vite dev는 `@tra/core`를 **사전 번들(deps)로 캐시**하므로, core를 다시 빌드해도 브라우저는 **옛 core를 계속 본다**.
  씬 코드(HMR)만 새 값이라 "배선은 맞는데 수치가 안 바뀐다"로 보이고, 조용히 잘못된 결론을 낸다.
- ⚠ **i18n·에셋을 고친 뒤에도 dev 재시작** — HMR `?t=` 분화로 하네스의 `/src/...ts` import가
  게임과 **다른 모듈 인스턴스**를 잡는다(120차). `setLocale(l)`은 **`setLocale(l, game)`으로 부를 것** —
  game 인자가 없으면 `refreshAll`이 안 돌아 이미 그려진 Text가 한국어로 남는다(127차 오진 1회).

## 하네스 보일러플레이트 (.cjs — scratchpad에 작성)

```js
const fs = require('fs');
const path = require('path');
function resolvePlaywright() {
  try { return require('playwright'); } catch { /* npx 캐시 탐색 */ }
  const base = path.join(process.env.LOCALAPPDATA || '', 'npm-cache', '_npx');
  for (const d of fs.existsSync(base) ? fs.readdirSync(base) : []) {
    const p = path.join(base, d, 'node_modules', 'playwright');
    if (fs.existsSync(p)) return require(p);
  }
  throw new Error('playwright not found');
}
const { chromium } = resolvePlaywright();

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });   // 설치된 Chrome 재사용 — 다운로드 금지
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));            // pageerror 0 = 필수 어서션
  await page.addInitScript(() => localStorage.setItem('tra_fp_guide_seen', '1'));  // 1인칭 첫진입 가이드 차단
  await page.goto('http://localhost:5173/', { waitUntil: 'domcontentloaded' });    // networkidle 금지(외부 API 폴링)
  await page.waitForFunction(() => {
    const g = globalThis.__PIXEL_ANGLER_GAME;
    return g && g.scene.isActive('MainMenuScene');                // 대상 씬 활성 대기
  }, { timeout: 30000 });
  // ... 검증 본문 ...
  console.log('[pageerror]', errors.length, errors.slice(0, 3));
  await browser.close();
})();
```

## 게임 상태 접근 — 절대 규칙

| 대상 | 올바른 접근 | 함정 |
|---|---|---|
| 게임 인스턴스 | `globalThis.__PIXEL_ANGLER_GAME` | — |
| 인벤토리 스토어 | `globalThis.__INV` (dev 전용 노출) | `import('/src/store/InventoryStore.ts')`는 **게임과 별개 모듈 인스턴스** (17·59차 실측) — 조작이 게임에 반영 안 됨 |
| GameState | `globalThis.__GS` (dev 전용) | 위와 동일 함정 (72차 실측) |
| 1인칭 낚시 씬 | `globalThis.__FP` (dev 전용) — `devForceBite()` / `devForceFight('dive'|'jump'|'lateral'|'none', dir)` · 패턴을 유지하려면 `fight.patternTimer = 9`도 같이 | 입질을 기다리지 말 것 — 강제한다(118차). 캐스팅은 물 쪽(우하)으로 조준: `mouse.move(900,440) → down 400ms → up`. HUD 값(장력 등)을 고정해 찍으려면 `fp.scene.pause()`(그리기는 계속) 뒤 `fp.renderFightUi(st)` · `renderTensionVignette()` 직접(251차 — 그냥 두면 물리가 값을 덮는다) |
| 맵 편집기(F7) 상태 | `globalThis.__MAPEDIT` (dev 전용 — `state`/`rotate`/`flip`/`toggleOverlap`/`isOpen`) | import한 `MapEditorPanel`은 게임과 별개 인스턴스 (106차 실측 — `mapEditorState` 동일성 false) |
| 채집·통발 필드 시스템 | `globalThis.__FIELD` (dev 전용 — `forage`(`allSpots`/`devForceSpot`/`candidateStats`) · `trapField`(`placing` 주입 → `confirmAt`/`devRewind`/`harvest`) · `cooler` · `tuning`(TUNING 실인스턴스) · `getTrapById`) | **실데이터 파고 ≥1.5m·풍속 ≥12m/s면 [F]가 거부된다**(121차 실측 2.1m) — `__FIELD.tuning.forage.maxWaveM = 9`로 올리고 진행. 적발 확률은 `tuning.forage.enforcementChance = 1`. 씬 진입은 `__GS.startNewGameInSlot(3)` → `scene.start('RegionFieldScene',{region:'gangwon_sokcho'})` |
| 불요리 | `globalThis.__COOK` (dev 전용 — `CookingStore` 실인스턴스) + `__FIELD.stoveField`(`placing` 주입 → `confirmAt` · `placeCheck` · `onInteractKey(shift)`) | 시간은 벽시계라 **`st.lastTickMs -= N·1000` 되감기 후 `__COOK.syncAll()`**(실 10초 = 조리 1분). 패널이 열린 채 스토어를 바꿔도 250ms 틱의 레이아웃 키가 따라온다 |
| 모듈 함수(렌더러 등) | `await import('/src/…​.ts')` — **`.ts` URL** | `.js` URL은 별개 모듈. 상태 없는 순수 함수 호출에만 사용 |
| 건물 그림 단위(239차) | `s.chunks.units`(`id` · `kind` · `wallH` · `poly` · `bottomY`) · `s.chunks.onRoadBand(x,y)` · `s.chunks.coveredByBuilding(x,y)` · 간판 자리 `s.shopSignSpot(door, seed, new Set())` | 단위는 **윤곽 좌상단 타일의 청크**가 소유 — 화면에 보여도 그 청크가 안 올라왔으면 이미지가 없다. 건물 뒤 가림은 `s.updateOccluders(130)`를 직접 돌리고 이미지 `alpha`(0.38)를 읽는다 |

- **해루질 놀이 판은 F10 「④-2b」로 바로 연다**(288) — 콘솔 DOM의 [시작] 단추를 누르면 필드 훅 `DevHooks.playForageGame(id, tool, underwater, keepCatch)`가 판을 연다(필드 밖이면 null).
  판은 `s.popupStack` 맨 위 `ForageGamePanel` — 처음 열면 체험 가이드가 판을 멈춰 두므로 `globalThis.__TOUR?.active?.dismiss?.(); p.devUnpause();` 뒤에 `p.tick(0, 33)`을 수동으로 돌린다.
  `import('/src/ui/GuideTour.ts')`의 `setGuideTipsEnabled`는 게임과 다른 인스턴스라 듣지 않는다(288 실측). 이기기 강제 = `p.gs.status = 'won'`(파기 이김은 닫히는 연출 700ms — 헤드리스는 1.6초 기다린다).
  가방이 차면(약 22개) 이김이 가방에 안 든다 — 돌 때마다 `__INV`에서 `forageCatch` 칸을 비운다.
- **패널 직접 생성 시** `scene.add.existing(panel)` 필수 — DraggablePanel(Container)은 자동 등록되지 않는다 (7차).
- **첫 열기 안내 말풍선(`GuideTour`)이 실마우스 누름을 막는다**(286차 — 일지 스크롤바 끌기가 0으로 나왔다) — 실마우스 하네스는
  `const G = await import('/src/ui/GuideTour.ts'); G.setGuideTipsEnabled(false)`를 창을 열기 **전에** 부른다(본 것으로 치지 않는다).
- **대본 장면(286)** — 대화창 `panel.actPlaying`이 참이면 말을 멈추는 몸짓 중이다(`advance()`는 무시된다). 하네스는 `panel.devFinishAct()`로 넘기고,
  필드 무대는 `s.dialogueStage`(`cigs` · `partnerId`)로 본다. 편을 처음부터 다시 보려면 `__STORY.devOfferQuest('N01-5')`.
- HMR 후에는 `?t=` 버전 분화 가능 — 이상하면 dev 서버 재시작 후 검증.
- ⚠ **vite dev는 `@tra/core`를 `@fs` 소스로 직접 서빙한다**(154차 실측) — core `tsc` 빌드가 **실패해도** 브라우저는 새 소스를
  그대로 돌린다. 타입 오류로 빠진 `TUNING` 키는 `undefined`가 되어 비교문이 조용히 통과한다(용량 판정이 그렇게 통과했다).
  하네스 전에 반드시 `npx pnpm --filter @tra/core run build`의 **오류 0**을 확인할 것.
- **`pnpm run build`를 돌리면 dev 서버가 죽는다**(240차 두 번 실측 — ECONNREFUSED) — 빌드 뒤 하네스 전에 dev 재시작.
- 도감(N) 하네스: 첫 열기 가이드가 ESC를 막는다 — `__GS.setFlag('tour.codex', true)` 뒤에 `scene.start('AnglerLogScene')`. 아이템 카드는 `Zone`(발견한 것만) · 상세는 `log.detailPanel`.
- **dev 서버를 `| head`로 파이프하지 말 것**(122차) — head가 닫히면 vite가 SIGPIPE로 죽어 하네스가 ECONNREFUSED. 로그는 `> vite.log 2>&1`로.
- **core 데이터가 하네스에 필요하면 `await import('/@id/@tra/core')`**(122차 — `REGION_DATABASE`·`FISH_DATABASE` 등. 상태 없는 데이터 전용).
- 도감 카드 전부 채우기 = `__DISC.devUnlockAll('fish', ids)` / `('creature', ids)` — **(kind, ids) 2인자**(122차).
- ⚠ **i18n 검증은 특히 위험** — `i18n/*.ts` 를 고친 뒤 하네스가 `import('/src/i18n/I18n.ts')` 하면
  HMR 분화로 **게임과 다른 인스턴스**(locale 기본 `ko`)를 잡아 `t()`가 전부 원문을 돌려준다.
  "고쳤는데 전 항목 미번역"으로 보인다(120차에 두 번). **i18n 수정 → dev 서버 재시작 → 스캔.**
  게임의 Text 객체를 직접 훑는 방식(`__i18nSrc` vs `text` 비교)은 이 함정이 없다 — 그쪽을 우선한다.
  ⚠ **데이터 배열은 번역 전 원문이다**(252차) — 예: `MainMenuScene.tickerMsgs`는 한국어 원문 그대로이고 번역은 `setText` 훅에서 일어난다.
  영어 잔존을 배열로 세면 전부 「남았다」로 나온다. 화면 글(`Text.text`)을 읽거나, 임시 `scene.add.text`에 `setText(원문)` 뒤 `.text`를 읽는다.
- **대화창은 단락이 여럿이면 `▼`에서 멈춘다**(167차) — 선택지 행(`panel.rows`)이 뜰 때까지 `panel.advance()`를 반복 호출한다.
  컷씬은 `cinematicActive`가 풀릴 때까지 폴링하되, 헤드리스는 fps 13·delta 16.7 고정이라 **벽시계로 약 4배** 걸린다(43초 각본 = 실 3분).
  퀘스트 상태는 `globalThis.__STORY`(dev 전용 — `devActivateQuest`·`devActivateAction`·`devSetActionStep`).
- **타이핑 · 쉼은 타이머 콜백을 손으로 돌려 잰다**(257차) — `p.typeTimer.callback.call(p.typeTimer.callbackScope)`를 반복 호출하며
  찍은 글자 수(`typed` · 컷씬 `sayTyped`)가 멈춘 자리와 횟수를 센다(혼잣말 20틱 · 대화 · 컷씬 25틱). 헤드리스 rAF를 기다리지 않는다.
  하네스 = scratchpad `r257.cjs`(혼잣말 · 저장 알림 · N24 대화 · 컷씬 띠). 혼잣말 창이 둘 열려 있으면 캡처가 가려진다 — `MonologuePanel` 자식을 먼저 닫는다.
- **287차 — 진행 중 화면**은 편 제목 · 물음 하나 · 행 [내 답 · 나가기]다(행 라벨 = `progressAskOf(q, i).answerKo`). 문장마다 `\n\n`이 끼므로 글 비교는 공백을 접어서 한다.
  갯것 · 작물은 F10 「④-2」 · 「④-3」 DOM 단추를 실제로 누른다(갯것은 채집 1회로 셈 — 지역 조건은 `__GS.currentRegionId`). 전 편 훑기는 scratchpad `sweep287.cjs` 패턴
  (편마다 `delete __STORY.quests[id]` — 남은 M1-11이 계장 대화를 총회 장면으로 가로챈다).
- **헤드리스 rAF는 프레임 간격이 300ms를 넘는다**(149·155차) — 시간 누적으로 도는 갱신(퀘스트 화살표 `updateQuestGuide` 400ms 등)은
  `waitForTimeout`으로 기다리지 말고 **씬 메서드를 직접 호출**(`s.updateQuestGuide(500)`). 2.5초를 기다려도 null이 나온다.
- **`update()`가 매 프레임 `nearWater`를 다시 계산한다**(155차) — 캐스팅 게이트를 하네스로 두드릴 때는 `s.nearWater = true`를
  **호출 직전마다** 다시 넣는다(한 번 넣고 두 번째 `tryStartCharge`를 부르면 `charging false`).
- **텃밭 땅지렁이**(248): `__FARM.till(plotId, idx)` 앞뒤로 `Math.random = () => 0.01`을 걸었다 풀면 반드시 드러난다 · 비는 `__FARM.rainingNow = () => true` 후 `rainWorms(plotId)` ·
  그림 수는 `__FIELD.farmField.devWormViews()` · 줍기는 `farmField.devAim(plotId, idx)` → `update(16)` → `options()[0].run()`(라벨 「지렁이 줍기」).
  바로 드러내기는 `__FARM.devWorms(plotId, idx, n)`.
- **채집 놀이 판 열기**: `__FIELD.forage.host.openForageGame(creature, 'hand', { dex: 1, underwater: false }, () => {})` — 팝업 스택은 `{ panel, close }` 묶음이다(`s.popupStack.map((e) => e.panel)` · 닫기는 `e.close()`).
- **첫 열기 안내(GuideTour)는 허용 키 말고 키를 막는다**(315) — 손질 창 Enter(씻기)가 조용히 안 먹었다. 하네스에서 `import('/src/ui/GuideTour.ts').setGuideTipsEnabled(false)`는 게임과 **다른 모듈 인스턴스**라 안 꺼진다 —
  창을 열기 전에 `__GS.setFlag('tour.<id>', true)`(예: `tour.butchery`)로 본 것으로 둔다.
- 필드 화살표·추적기 검증은 `__STORY.setTracked(id)` → `s.updateQuestGuide(500)` → `s.hud.trackerC.list`(Text)·`s.questGuideG.visible`.
- ⚠ **하네스의 `import('/src/store/…ts')`가 게임 전역을 갈아 끼울 수 있다**(235차 실측) — HMR로 게임 쪽 URL에 `?t=`가 붙은 상태면
  하네스 import가 **모듈을 새로 평가**하고, 모듈 끝의 `globalThis.__INV = InventoryStore`가 **새 인스턴스로 덮어쓴다**.
  이후 하네스(`__INV`)는 빈/시드 가방을, 게임 창은 원래 가방을 본다 — 「지급이 사라진다」로 보인다. `X === __INV` 동일성 검사 자체가 이 함정을 부른다.
  규칙: ① 소스를 고친 뒤 하네스 전 dev 서버 재시작 ② 시작할 때 `__INV0 = __INV`를 잡아 두고 끝에 `__INV === __INV0`만 확인(`r235lineage.cjs`)
  ③ 스토어는 import하지 말고 전역(`__INV` · `__STORY` · `__FARM`)만 쓴다.
- **일과가 있는 NPC(214차 — 정옥선 시장 03~19시 등)는 밤에 필드에 없다** — 낮 장면을 검증하려면 `addInitScript`에서 `Date`를 하위 클래스로 바꿔
  시계를 옮긴다(`new Date()` · `Date.now()` 둘 다 — `r235de.cjs`). `Date.now`만 바꾸면 KST 시각 계산(`new Date()`)이 어긋난다.
- **두 사람 하네스의 시계 검증**: B 탭 `Date.now`를 +7초 어긋나게 하고 `__MP.sharedNow() - Date.now()`가 서버 기준으로 맞는지 본다(`r235mp.cjs`).
  헤드리스는 왕복이 330~1,250ms라 두 탭의 공용 시각 차가 수백 ms까지 난다(측정 한계 — 기준을 300ms 아래로 잡지 말 것).
- **모듈 데이터 객체의 동일성(===) 비교 금지** (98차 실측) — 하네스가 import한 레지스트리와 게임/모듈이
  든 레지스트리는 인스턴스가 갈라질 수 있다(서버 재시작 직후에도 재현). 스프라이트 비교는
  **값 시그니처**(`w x h : rows[0]` 등)로 할 것.

## 텃밭 필드 하네스 (247차)

- 구획 놓기: `s.startPlacement(INV.find('inv_place_farm'))` → `s.pointerWorld = () => ({x, y})` → `s.confirmPlacement({x:0,y:0})` → `delete s.pointerWorld` · `s.cancelPlacement()`.
  자리는 `core.canPlaceAt(tx, ty, PLACEMENT_DEFS.farm_plot.rule, s.placementWorld()).ok`로 찾는다(구획 8×6 타일).
- 칸 상태는 `__FARM.plot(plotId).cells[i]`를 직접 세팅 + `core.plantCell(...)` → `__FARM.advanceAll(Date.now())`.
- **칸에 서기**: 발 = `o.tx*20 + (i%4)*40 + 20`, `o.ty*20 + ⌊i/4⌋*40 + 26` → `s.playerBody.setPosition(x, y - s.PLAYER_FOOT_OFFSET)` · `s.updateSpriteAndShadow()`
  → `F = __FIELD.farmField` · `F.host.pointer = () => null`(마우스가 겨눔을 바꾸지 않게) · `F.refreshAll(); F.update(16)`
  → 머리 위 안내는 `s.storyProxAt = 999; s.updateStoryProximity(16)` 뒤 `s.npcHintText.text`. 선택지는 `F.options()`, 겨눈 칸은 `F.devTarget()`.
- 손에 든 것 = `INV.assignQuickslot(1, id)` + `GS.updatePlayer({ activeQuickslotIndex: 1 })`. 물 붓기 양은 `F.devPour(ms)`.
- 창을 지울 때 `popupStack.pop()` + `destroy()`는 씬이 쥔 참조(`s.helpPanel` 등)를 안 지운다 — 다음 `openHelpLibrary`가 죽은 창에 `showTopic`을 불러
  오류가 난다(하네스 탓). 씬 참조가 있는 창은 `popupStack[...].close()`로 닫는다.
- 작업 장면은 `top.devFinish(1)`로 끝내고, 털기 → 키질처럼 이어 뜨는 장면은 그 뒤 수백 ms 기다려 다음 `popupStack` 꼭대기를 본다.

## dev 전용 스위치 (340 · 341 — 브랜치 `claude/map-redesign-339`)

| 스위치 | 뜻 |
|---|---|
| 주소 `?design=0` | 재설계 지역(속초)을 옛 지도로 연다 — 전후 비교 |
| `globalThis.__WIND = [m/s, 불어오는 쪽 도]` | 소품 움직임의 바람을 고정한다(2초 안에 반영 — `s.animWind.at = -1e9`로 바로) |
| `globalThis.__HUD_TITLE = 'tick' \| 'underline' \| 'plate'` | HUD 창 제목 모양(씬을 열기 전에 넣는다 — `addInitScript`) |

- 재설계 지도 감사는 「걷는 칸 BFS + 고가 두 끝 잇기」로 한다 — 고가 상판은 걷는 격자가 아니라서, 잇지 않으면 다리 건너 가게가 전부 「못 닿음」으로 나온다.
- 움직임 검증은 화면이 아니라 `slot.anims[].cur`(지금 프레임)를 여러 번 읽어 값이 바뀌는지 본다. 보여 줄 때는 12장쯤 찍어 GIF로 묶는다.

## 자주 틀리는 시그니처·측정

- 맵 편집 하네스: `s.toggleMapEditor()` → `__MAPEDIT.state` 설정 → `s.editBeginStroke(ptr)`/`s.editFinishStroke()`.
  포인터는 **스크린 좌표**(`tile*32 - camera.scrollX`)로 만든다. 저장 왕복을 테스트하면 `patch.json`이
  덮이므로 **백업 후 복원**할 것(106차 — 사용자 편집분 보호).
- `drawPixelButcherFish(g, geom, tint, state, sprites)` — sprites가 **5번째** (3번째 아님).
- 텍스트 오버플로 측정은 **origin 보정**: 우측 끝 = `x + width * (1 - originX)` — origin 0.5를 `x+width`로 재면 오판 (54차).
- InventoryPanel 그리드: 셀 피치 = SLOT(66) + GAP(7) = **73px**, 시작 = `panel.x + gridX0` / `panel.y + gridY0`.
- 실마우스: `page.mouse.click(x, y)` / 우클릭 `{ button: 'right' }` / 드래그 = `mouse.move → down → move(스텝) → up`.
- ⚠ **`page.keyboard.press`는 아래 씬(MainMenuScene 메뉴 등)까지 구동한다** (97차 실측 — Enter 연타로
  NEW GAME이 시작돼 `InventoryStore.resetAll()`이 중간 지급분을 지움). 마우스는 topOnly 게이트가 있지만
  **키보드에는 없다** — 패널 버튼류 확정은 `panel.onKey({ code: 'Enter', shiftKey: false })` 직접 호출로.
- 헤드리스에서 `--virtual-time-budget` 방식은 Phaser 트윈/타이머가 진행되지 않는다 — 트윈 결과 검증은 실브라우저 + `waitForTimeout`.
- ⚠ **헤드리스에서 "게임 시간"을 벽시계로 재지 말 것**(132차 실측) — 헤드리스 크롬의 rAF는 **초당 2회** 수준이고
  `update()`의 `dt`는 `Math.min(0.05, …)`로 클램프되므로, 게임은 실시간의 **1/10 속도**로 흐른다
  (10m 파이트가 벽시계 **110초**로 측정됐다). 지속 시간·속도를 재려면 **씬의 `update(now, 16.67)`를 수동 스텝**으로
  돌리고(`for (…) fp.update(performance.now(), 16.67)`) 씬이 누적한 게임 시간 필드(예: `fightElapsedSec`)를 읽는다.
  같은 이유로 `page.waitForTimeout` 기반의 "N초 뒤 상태" 어서션은 전부 실제보다 훨씬 적게 진행된 상태를 본다.
- ⚠ **`pkill -f <스크립트명>`은 하네스가 아니라 자기 자신을 죽인다**(132차) — 호출한 bash의 커맨드라인에도 그 문자열이
  들어 있어 셸이 먼저 종료된다(exit 144). `ps -eo pid,args | awk '$2 ~ /node$/ && /<이름>/ {print $1}' | xargs kill`처럼
  **프로세스 실행 파일까지 좁혀서** 지정할 것.
- ⚠ **하네스 실행 중에는 소스를 고치지 말 것**(132차) — vite HMR이 페이지를 리로드해
  `page.evaluate: Execution context was destroyed`로 죽는다. 코드 수정 → 빌드 → dev 재시작 → 하네스 순으로.
- ⚠ **실브라우저(playwright) 헤드리스에서도 `scene.time` 타이머 이벤트가 발화하지 않는다**(128차 실측 —
  씬 status 5·`time.paused` false·`time.now` 증가인데도 **새로 등록한 프로브 이벤트조차 0회**).
  1초 루프로 갱신되는 HUD(시계·상태 패널·스트립)는 **콜백을 직접 호출**해 검증할 것(`hud.updateStatus()`).
- ⚠ **`__GS.vitals`는 게터가 매번 새 객체를 만든다**(128차) — `__GS.vitals.hunger = 62`는 버려진다.
  `__GS.commitVitals({ ...__GS.vitals, hunger: 62, hydration: 41 })`로 실필드에 쓸 것.
- ⚠ **픽셀 아이콘·도트 아트는 반드시 실사이즈(16px) 스크린샷을 육안 확인**(128차) — 10배 미리보기에서는
  다 그럴듯해 보이지만 16px에서 형태가 뭉개진다(마스크가 흰 알약, 뼈가 나비넥타이로 읽혀 3종 재작업).
  판정 어서션으로는 절대 못 잡는 종류의 결함이다.
- **손질 완주 하네스는 부산물 팝업(모달·depth 1600)에 막힌다**(92차) — 작업/섹션 완료마다 뜨며 이후 입력이 전부 무시된다.
  settle 루프에서 `if (panel.byproductPopup) panel.confirmByproductPopup(false)`(확인 후 계속)를 태울 것.
- `process.jumpTo` 직접 호출은 `renderedOrientation`/`renderedRotation`을 스냅하지 않는다 — 하네스 점프는 `panel.devJumpToTask(secIdx, taskId)` 사용(둘 다 스냅).

- **가방(I) 단축키는 프롤로그 게이트(`hotkeyOk`)에 막힌다**(241차) — 새 게임 직후 하네스는 `scene.toggleInventory()`를 직접 부른다.
- **새 게임 직후 홈타운은 바로 집 안(`HomeInteriorScene`)이다**(261차) — 필드 씬 활성을 기다리면 180초 뒤 타임아웃(필드는 `status 6` 멈춤).
  `HomeInteriorScene`이 활성이면 `g.scene.stop('HomeInteriorScene'); g.scene.resume('RegionFieldScene')` 뒤 다시 기다린다.
- **건물 · 가게 검증 수치**(261차) — `sc.synthBuildings`(합성 발자국) · `sc.chunks.unitNear(x, y, px)` · `unitById('syn_<osmId>')` · `u.doors` · `sc.poiDoors[i]` ·
  `sc.chunks.insideBuildingArt(x, y)` · 발자국 안 충돌은 `sc.physics.overlapRect(...)`. 레거시 맵은 `sc.legacyUnits` · `sc.legacyBuildingImgs`.
  배경 음악은 `--autoplay-policy=no-user-gesture-required`로 띄우고 `__MUSIC.state().playing`을 본다.
  탭은 `invPanel.currentTab = 'food'; invPanel.renderGrid()`, 칸 좌표 = `panel.x + gridX0 + col*73 + 33` / `panel.y + gridY0 + row*73 + 33`
  (그 탭의 아이템을 slot 순으로 센 인덱스). 메뉴 닫기는 ESC가 아니라 `invPanel.closeContextMenu()`(ESC는 가방까지 닫는다).
- 텃밭 지급은 `(await import('/src/data/CropItems.ts')).cropItemTemplate(id)` → `__INV.addItem(tpl, n)` · 작물별 거둔 횟수는 `__FARM.harvestsOf('tomato')` ·
  상세 데이터는 `buildItemDetail({...tpl, slot: -1, qty: 1})`.

- **텃밭 작업 장면**(245): `FarmWorkPanel.devTargets()`(무대 좌표 · `role` 수꽃/암꽃 · 끌기 `dest`) → `devStageToScreen(x, y)`로 화면 좌표 → 실마우스.
  손이 끝난 뒤 `devSkipTime()`을 부르고 창이 닫힐 때까지 기다린다(시간이 다 차야 `onDone`). 텃밭 창 단추는 `buttonRect('care_<id>')`.
  칸 상태는 `__FARM.plot(id).cells[i]`(심기 = core `plantCell`을 과거 시각으로 → `__FARM.advanceAll(now)`). 묶음 단추 라벨은 「일 (n칸)」.
- ⚠ **`popupStack` 항목의 `close()`는 아무것도 돌려주지 않는다**(245) — 하네스에서 `top.close?.() ?? stack.pop().panel.destroy()` 꼴로 쓰면
  `??`가 늘 오른쪽까지 돌아 창을 하나 더 닫는다. 닫기는 `s.popupStack[s.popupStack.length - 1].close()` 한 줄로.
- **영어 남은 한글 검사는 Text의 `__i18nSrc`로 원문을 함께 뽑는다**(245) — 번역 키는 원문과 글자 하나까지 같아야 해서, 원문을 그대로 받아
  `en_*.ts` 키와 앞 14자로 견주면 「키 없음」과 「원문만 바뀐 옛 키」가 갈린다(도움말 전 항목은 `openHelpLibrary(topicId)`로 돈다).

## 주인공 복셀 시트 굽기를 기다린다 (380(2))

- 빈 브라우저(하네스는 늘 새 프로필)에서는 주인공 시트를 처음 굽는다 — 이 컨테이너 헤드리스에서 **25 ~ 36초**(실제 브라우저 5 ~ 8초).
  `scene.start('RegionFieldScene')`로 바로 들어가면 굽는 동안 주인공 자리는 투명 칸(`chr_blank_*`) + 머리 위 점 셋이다(380(2) 전에는 옛 2D 그림이 섰다 — 사용자가 캡처에서 「이전 캐릭터」로 봤다).
- 사람이 볼 캡처는 `s.charSprite.image.texture.key`가 `chv_`로 시작할 때까지 기다린 뒤 찍는다. 실제 게임 진입은 `whenPlayerSheetReady`(20초 상한)가 먼저 기다린다.

## 증거 기준 (385 — pstack create-verification-skill에서 빌린 방식)

- **사용자가 가는 길로 증명한다** — 할 수 있으면 실제 마우스 · 키보드(`page.mouse.click` · `page.keyboard.type`)로 누르고 친다.
  씬 메서드 · 스토어 setter를 직접 부르는 것은 준비(순간이동 · 아이템 지급) 단계에만 쓰고, 검증하려는 동작 자체는 입력으로 한다.
  직접 불러야만 하면(헤드리스 타이머 함정 등) 보고에 「직접 호출」이라고 적는다.
- **행동과 그 뒤 상태를 함께 남긴다** — 마지막 화면 한 장이 아니라, 누르기 전 · 누른 뒤 상태 값(스토어 · 핀 · 퀘스트 상태)과 스크린샷.
- **보이는 것 옆에 부수 효과도 본다** — 저장 · 지급 · 핀 · 플래그가 실제로 바뀌었나.
- **먼저 점검(doctor)** — dev 서버가 살아 있나(`curl -s -o /dev/null -w '%{http_code}' localhost:5173`) · core 빌드가 오류 0인가 · 다른 하네스가 같은 파일명으로 찍고 있지 않나.
- **내가 띄운 것만 끈다** — 이름으로 죽이지 않는다(위 좀비 절). 증거(스크린샷 · 로그)는 정리 뒤에도 scratchpad에 남긴다.
- 숫자(성능)를 보고하면 스킬 `perf-check`의 일곱 물음을 함께 거친다.

## 검증 종료 기준

1. 시나리오별 수치 어서션(depth·좌표·아이템 수량 등) 콘솔 출력 → PASS 판정.
2. **스크린샷** 저장(scratchpad) 후 Read로 육안 확인 — 레이아웃/겹침/방향은 눈으로 본다. **HUD/패널이 "보이는지"도 반드시 눈으로**
   (118차: `statusC.add(statusC)`로 상태 패널이 통째로 안 그려졌는데 상태값 어서션은 전부 PASS였다).
3. `pageerror 0` 확인.
4. 마지막에 `npx pnpm run build`(3/3) + `npx pnpm --filter @tra/client-pc run typecheck`(0 오류).

## 좀비 프로세스 (117차 실측)

- 하네스가 타임아웃/크래시로 죽으면 **헤드리스 Chrome과 node가 남아** 다음 하네스의 스크린샷을 덮어쓰거나(백그라운드
  하네스가 같은 파일명으로 저장) dev 서버를 느리게 만든다. 이상하면 먼저 정리:
  `Get-CimInstance Win32_Process | ? { $_.CommandLine -match 'headless' } | % { Stop-Process -Id $_.ProcessId -Force }`
- 백그라운드로 띄운 하네스는 **끝나기 전에 같은 출력 파일명으로 새 하네스를 돌리지 말 것**(116차 — 재캡처로 복구).
- "Target crashed"가 **포인터 이동만으로** 나면 코드 문제(중첩 컨테이너 + GeometryMask + 인터랙티브 자식 — ui-panel 스킬)다.
  `git stash`로 이등분해 원인 파일을 좁힌다.
- **순간이동 뒤 같은 프레임에 대화창을 열지 말 것**(167차) — `update()`가 `uiBlocked`면 스프라이트 동기화 전에 반환해 플레이어 그림이 옛 자리에 남는다. `s.updateSpriteAndShadow()` 직접 호출 + 수백 ms 대기 후 `openDialogue`.
- **충돌 · 걷기는 물리를 손으로 한 틱씩 돌려 잰다**(258차) — 헤드리스 rAF로는 몇 초를 기다려도 몇 걸음 못 간다.
  `sc.chunks.preloadAround(x, y)`(청크 몸체 생성) → `pb.body.reset(x, y)` → `for (…) { pb.body.setVelocity(0, -150); sc.physics.world.step(1 / 60); }`
  → `world.postUpdate()` → `pb.setPosition(pb.body.center.x, pb.body.center.y)`(안 하면 그림이 옛 자리) → `sc.updateSpriteAndShadow()`.
  판정은 몸 윗변(`pb.body.top`)과 벽 그림 바닥선 · 그리기 순서는 `20 + 몸 중심 y × 0.001` 대 건물 `20 + bottomY × 0.001`.
- **날씨를 고정해 1인칭 비 · 수면 빗방울을 본다**(259차) — 게임 시작 전 `globalThis.__EXT.getWeatherKind = () => 'rain'`(또는 'shower' · 'sleet') →
  필드에서 `s.enterFirstPersonFishing(x, y, c, r)`(물 칸) → `globalThis.__FP.rainSplash`(없으면 비가 아닌 날) · 헤드리스는 rAF가 느려
  `fp.updateRainSplash(1 / 30)`을 몇십 번 직접 부르고 `scene.pause()` 뒤 스크린샷을 찍는다(수 · 원근 분포는 `rainSplash.list`의 `d` · `p`).
- **하네스에서 다른 씬(세계 지도 등)을 열 때 `game.scene.start(key)`는 필드를 멈추지 않는다**(259차) — 필드가 위에 그대로 그려진다.
  씬 안의 `this.scene.start`와 다르다. `game.scene.stop('RegionFieldScene')` 뒤 `start`한다.
- **가이드 단계는 점프해서 본다**(258차) — `const t = globalThis.__TOUR.active; t.go(t.opts.steps.findIndex((s) => /문장/.test(s.text)))` →
  상황(모달 등)을 만든 뒤 `for (…) t.tick(16)`로 타이핑 · 자리 잡기를 돌리고 `t.bubble.getBounds()`를 잰다. 끝나면 `t.dismiss()`.
  상점은 `sc.openShop(kind, branch)`(문 앞에 갈 필요 없음) · 팔 물건은 `(await import('/src/store/Prologue.ts')).prologueSquid()` 틀에서
  `qty` · `slot`을 뺀 뒤 `__INV.addItem(t, 2)` · 상점 품목 표는 `SHOP_CATALOG[*].sells`(`items` 아님) · 수량 창은 `shop.askSellQty(item, cb)`.
- **싸움(파이팅)을 여러 판 돌릴 때는 판마다 1인칭 씬을 새로 띄운다**(324차) — 한 `FirstPersonFishingScene`에서 `enterFight`를 되풀이하면
  챔질 연출(`playHookUpEffect`)이 죽은 글자 객체를 건드려 `Cannot read properties of null (reading 'context')`가 난다(하네스 탓 — 게임 결함 아님).
  `game.scene.stop('FirstPersonFishingScene')` → 필드에서 `s.scene.launch('FirstPersonFishingScene', {…})` → `__FP` 대기 → `fp.scene.pause()` →
  `fp.pendingFish = …; fp.enterFight(); for (…) fp.updateFighting(1 / 30, { x: 0, y: 0 })`. 결과는 `fp.failAndExit` · `fp.onLanded`를 갈아 끼워 받는다.
  `renderFightUi` · `tickReelSound` · `playHookUpEffect`는 빈 함수로 막고, `Math.random`을 시드 난수로 바꾸면 판이 재현된다(끝나면 되돌린다).
  채비는 `Object.defineProperty(__INV, 'reelSpec', { get: … })` · `__INV.lineCapacityKg = () => …`로 바꿔 끼운다. 예 = scratchpad `r324c.cjs`.
- **`page.evaluate` 화살표가 Phaser 객체를 돌려주면 파이프가 죽는다**(324차) — `page.evaluate(() => fp.scene.resume())`는 ScenePlugin을 직렬화하려다
  「Cannot create a string longer than 0x1fffffe8」로 브라우저 연결이 끊긴다. 중괄호로 감싸 아무것도 돌려주지 않는다(`() => { fp.scene.resume(); }`).
- **무거운 하네스와 typecheck · 빌드를 같이 돌리지 않는다**(324차) — 컨테이너 메모리가 모자라 작업 프로세스가 죽는다(exit 137).
  긴 하네스는 `timeout`을 걸어 백그라운드로 돌리고, 그동안 `packages/` 아래 소스는 고치지 않는다(HMR이 페이지를 다시 읽는다 — 문서는 괜찮다).
