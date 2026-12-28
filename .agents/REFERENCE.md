# Pixel Angler The Real — 참고 절 (REFERENCE)

> **이 파일은 세션에 자동으로 읽히지 않는다.** 해당 시스템을 건드릴 때 찾아 읽는 표와 설명이다.
> 규칙(코딩 규칙 · 금지 사항)은 `.agents/AGENTS.md` §4 · §8에 있고, 시스템별 현재 상태는 `docs/wiki/02-SYSTEMS/*.md`가 정본이다.
>
> 2026-10-08에 `AGENTS.md` §5 · §6 · §6b · §6c를 그대로 옮겼다(사용자 결정 — 자동으로 읽히는 분량 줄이기).
> 내용은 옮길 때의 것 그대로다. 수치(어종 수 · 맵 수)가 낡았을 수 있으니 코드와 시스템 페이지로 확인한다.

---

## 1. 게임 시스템 목록 및 구현 상태 (구 AGENTS §5)

### ✅ 완료된 시스템 (수정 금지)
| 시스템 | 파일 |
|--------|------|
| 물때 계산 (TideCalculator) | `core/src/simulation/TideCalculator.ts` |
| 낚시 입질 엔진 (FishBiteEngine) | `core/src/simulation/FishBiteEngine.ts` |
| 줄 물리 (LinePhysics) | `core/src/simulation/LinePhysics.ts` |
| 캐스팅 모델 (CastingModel) | `core/src/simulation/CastingModel.ts` |
| 날씨 모델 (WeatherModel) | `core/src/simulation/WeatherModel.ts` |
| 해루질 엔진 (NightHuntingEngine) | `core/src/simulation/NightHuntingEngine.ts` |
| 통발 시스템 (TrapSystem) | `core/src/simulation/TrapSystem.ts` |
| 어종 DB | `core/src/db-schema/FishDatabase.ts` |
| 장비 DB | `core/src/db-schema/GearSpecs.ts` |
| 스팟 DB | `core/src/db-schema/SpotDatabase.ts` |
| 미끼 DB | `core/src/db-schema/BaitDatabase.ts` |
| 해루질 생물 DB | `core/src/db-schema/ShoreCreatureDatabase.ts` |
| 통발 DB | `core/src/db-schema/TrapDatabase.ts` |
| 레시피 DB | `core/src/db-schema/RecipeDatabase.ts` |
| 어신앱 스팟 DB | `core/src/db-schema/AnglerAppSpots.ts` |
| 활동 타입 | `core/src/types/Activities.ts` |
| 라이선스 타입 + DB | `core/src/types/License.ts` |
| Phaser 씬: Boot | `client-pc/src/scenes/BootScene.ts` |
| Phaser 씬: MainMenu | `client-pc/src/scenes/MainMenuScene.ts` |
| Phaser 씬: WorldMap | `client-pc/src/scenes/WorldMapScene.ts` |
| Phaser 씬: RegionField (실지형 타일맵) | `client-pc/src/scenes/RegionFieldScene.ts` |
| Phaser 씬: AnglerLog | `client-pc/src/scenes/AnglerLogScene.ts` |
| UI: LicensePanel | `client-pc/src/ui/LicensePanel.ts` |
| 퀘스트 DB | `core/src/db-schema/QuestDatabase.ts` |
| 경매 엔진 (AuctionEngine) | `core/src/simulation/AuctionEngine.ts` |
| 수산물 경락 시세 타입 + 어종 매핑 | `core/src/types/Economy.ts` |
| 어판장 수매가 산정 엔진 (농정원 API 연동) | `core/src/simulation/MarketPriceEvaluator.ts` |
| 통합 아이템 레이어 타입 (신선도/부패/변환 규칙) | `core/src/types/Item.ts` |
| 통합 아이템 DB (낚시점/마트/직판장/통조림) | `core/src/db-schema/UniversalItemDatabase.ts` |
| 무게추 봉돌 DB (고리/구멍/묶음추) | `core/src/db-schema/SinkerDatabase.ts` |
| 채비 추천 알고리즘 (지역/지형/물때/어종) | `core/src/simulation/RigRecommender.ts` |
| 루어 타입 + 카탈로그 (8종 17변종 — 타이라바 포함) | `core/src/types/Lure.ts` · `core/src/db-schema/LuresCatalogDB.ts` |
| 크기 등급(소/중/대) + 청물 주간·급심 게이트 | `core/src/simulation/SizeTierRules.ts` |
| 파이트 2D 물리 (측면하중·heading/displacement·movementProfile) | `core/src/simulation/FightPhysics2D.ts` |
| 회 뜨기 손질 FSM + 컷 판정 + 등급 | `core/src/simulation/ButcheryProcess.ts` · `core/src/db-schema/ButcheryProfiles.ts` · `core/src/types/Butchery.ts` |
| 회뜨기 수율 산출 (computeFilletYield — 양) + 회칼 3등급 DB | `core/src/simulation/ButcheryProcess.ts` · `core/src/db-schema/KnifeDatabase.ts` |
| UI: 회 뜨기 미니게임 패널 (방향 렌더·가이드 트레이스·회칼 게이팅·수율 결과) | `client-pc/src/ui/ButcheryPanel.ts` |
| 어종 실사 픽셀 이미지 에셋 (돌돔·용치놀래기 암/수 분기 포함 · 246차 57장 — 원본 `food assets/fish/` → 카드 · 아이콘) | `client-pc/public/fish/`(`tools/fish_cards.cjs` 생성물) · `data/FishTextures.ts` `FISH_IMAGE_FILES` · BootScene 표 반복 |
| 쿨러 스토어 — 매질(얼음 — 해수는 410부터 옛 세이브만)·개체별 신선도 엔진·세이브 직렬화 | `client-pc/src/store/CoolerStore.ts` |
| 인벤토리 스토어 — 신선도 상태 그래프(8단계)·세이브 직렬화 | `client-pc/src/store/InventoryStore.ts` |
| UI: 쿨러 패널 (얼음 · 비우기 두 단추·실시간 타이틀·드래그 이송·인벤토리로 넣기) | `client-pc/src/ui/CoolerPanel.ts` |
| 간이 SFX (WebAudio 합성 — 섭취음 등 오디오 에셋 전 플레이스홀더) | `client-pc/src/audio/Sfx.ts` |
| 피딩타임 계산기 (계절 시간창×조류×날씨) | `core/src/simulation/FeedingTimeCalculator.ts` |
| 보일링/스쿨링 필드 이벤트 (발생 롤·연출·착수 판정) | `client-pc/src/ui/FieldEventManager.ts` |
| 루어 채비 연산 (총중량/Cd/침강 프로파일) | `core/src/simulation/LureRig.ts` |
| 월드맵 핀포인트 노드 타입 + DB | `core/src/types/WorldMap.ts` |
| WorldMapScene 전면 개편 (픽셀 지도 + 동적 핀 + 툴팁) | `client-pc/src/scenes/WorldMapScene.ts` |
| 에셋 이미지 공개 디렉토리 구성 | `client-pc/public/` |
| 지역 상세 타일맵 타입 + 맵 그래프 | `core/src/types/RegionMap.ts` |
| 실지형 지도 → 타일/콜리전 변환 도구 | `tools/build_region_maps.py` |
| RegionFieldScene (속초 7개 맵 타일 렌더+충돌+전환+캐스팅+수심 타일+조명·날씨) | `client-pc/src/scenes/RegionFieldScene.ts` |
| 속초 지역 타일 데이터 (7개 맵 JSON) | `client-pc/public/data/sokcho/` |
| 부산 지역 타일 데이터 (8개 맵 JSON — 감천 서·동/암남/백운포) | `client-pc/public/data/busan/` |
| 입질 시퀀스 엔진 (구부러짐 3단계·패턴 7종·챔질 판정·어종 mock) | `core/src/simulation/BiteSequenceEngine.ts` |
| 조류 물리 엔진 (조수/반탄/조경 Hit Zone/횡/본류 5존) | `core/src/simulation/TidalCurrentEngine.ts` |
| 해저 지형 프로필 (거리 기반 연속 지형 — 암초·수초·수심, 어탐 전제) | `core/src/simulation/SeabedProfile.ts` |
| 뒷줄견제 홀드 물리 (H = 그 지점 홀드 + 정렬도 진행) | `core/src/simulation/LineTensionPhysics.ts` |
| 해양기상 API (NMPNT — 전국 76개 관측소 실측 수온·시정) | `core/src/api-client/MarineWeatherApiClient.ts` + `db-schema/MarineStations.ts` |
| 기상청 단기예보 API (SKY·PTY·파고 + 지역 격자 11곳) | `core/src/api-client/KmaVilageFcstApiClient.ts` + `db-schema/KmaGridPoints.ts` |
| MAFRA 수산물 경락가 API (2023 계절 시세 재현) | `core/src/api-client/MafraAuctionApiClient.ts` |
| KOSIS 시도별 어획량 API | `core/src/api-client/KosisCatchApiClient.ts` |
| 공공 API 통합 수집 서비스 (Mock 폴백) | `core/src/api-client/ExternalApiService.ts` |
| 어판장 수매가 산정 엔진 (어종·길이·등급 반영) | `core/src/simulation/MarketPriceEvaluator.ts` |
| KST 시간 유틸 (타임존 무관 한국시간·주야간 판정) | `core/src/utils/KstTime.ts` |
| 공공데이터 출처 표기 DB (저작권 고지) | `core/src/db-schema/DataAttributions.ts` |
| Phaser 씬: FirstPersonFishing (1인칭 — 챔질/조류/조법/원투/루어/가이드) | `client-pc/src/scenes/FirstPersonFishingScene.ts` |
| Phaser 씬: Credits (데이터 출처·저작권 화면) | `client-pc/src/scenes/CreditsScene.ts` |
| Phaser 씬: Settings (조작·낚시 탭 — 로드 위치/릴 핸들) | `client-pc/src/scenes/SettingsScene.ts` |
| 게임 팩토리 (createGame + 싱글턴 가드 — 이중 생성 차단) | `client-pc/src/game.ts` |
| 외부 데이터 캐시 스토어 (API 스냅샷 + 티커/날씨/시세 접근자) | `client-pc/src/store/ExternalDataStore.ts` |
| 인벤토리/채비 스토어 (8소켓 + 루어/원투/편대 병렬 모드) | `client-pc/src/store/InventoryStore.ts` |
| 채비 추천 스토어 (지역·물때·어종 → 채비 추천 캐시) | `client-pc/src/store/RecommendationStore.ts` |
| UI: RegionHud (KST 시계·날씨 배지 2×2·미니맵·퀵슬롯·로그) | `client-pc/src/ui/RegionHud.ts` |
| UI: DraggablePanel 공통 베이스 (+화면 고정 히트 보정) | `client-pc/src/ui/DraggablePanel.ts` |
| UI: UtilizationPanel (채비 조립·루어 모드·편대·추천 배너 + 요리 탭) | `client-pc/src/ui/UtilizationPanel.ts` |
| UI: 상점/인벤토리/수량/확인 팝업 | `client-pc/src/ui/ShopPanel.ts` 외 |

### 🚧 구현 진행 중 / 미완료
상세 내용은 `IMPLEMENTATION_PLAN.md` 참고

### ⬜ 예약된 씬 (미구현)
| 씬 | 단축키 | 설명 |
|---|---|---|
| `CraftScene` | `U` | Green Hell 스타일 제작대 (드래그 앤 드롭) |
| `TournamentScene` | — | 실시간 낚시 토너먼트 |

---

## 2. 필드 단축키 (`RegionFieldScene`) (구 AGENTS §6)

> 2026-07-07에 재설계했던 레거시 `FieldScene`(탑다운 2048 × 1536 월드)과 그 하위 씬 묶음(Fishing · Trap · NightHunting ·
> Cook · Condo · TackleRoom · Restaurant · TideChart)은 **삭제했다**(2026-10-08 사용자 결정). 필드는 §3의 `RegionFieldScene` 하나다.

아래는 `RegionFieldScene.setupInput()` 기준이다.

| 키 | 기능 |
|---|---|
| `방향키` | 캐릭터 이동 (일시정지 메뉴에서는 ↑↓ = 항목 이동) |
| `F` | **상호작용**(122차 E→F) — 오브젝트 > 건물 거래 > 채집 스팟(길게) > 통발 수거. 겹치면 고르는 창(178차) · `Shift+F` = 회수 |
| `E` | 장비창 (122차 — 상호작용에서 분리) |
| `I` / 벨트 가방 칸 | **가방 토글** — 쿨러 어획 드래그 이송 대상 + 슬롯 정리(사용/버리기) |
| `S` | 상태 창 |
| `U` | 활용 창 (`UtilizationPanel` — 채비 조립 등) |
| `B` | 쿨러 → 살림통(바칸이 있으면 · 410) → 닫기 |
| `T` | 통발 놓기 (121차 인-맵) |
| `H` | **채비 거두기**(369 — 매달기 → 훅 키퍼 → 감아올리기 · 줄이 대 끝에 감기면 서서 풀기) |
| `L` / `K` / `J` | 면허 · 허가 / 스킬 트리 / 일지 (122차) |
| `N` | 도감 · 조과첩 (`AnglerLogScene` — `pause + launch`) |
| `M` | 전체 지도 오버레이 (155차 — 미니맵 크기는 타이틀바 단추) |
| `R` | 자전거 승·하차 (탑승 시 이동 속도 2배 — 낚시/상점 진입 시 자동 하차) |
| `1`~`8` | 퀵슬롯 선택 (상단 숫자키) |
| `Enter` | 지역 채널 채팅 (145차) · 일시정지 메뉴에서는 선택 |
| `F1` | 도움말 라이브러리 |
| `ESC` | 설치 취소 → 맨 위 팝업 닫기 → 실내면 밖으로 → 일시정지 메뉴 |
| `H` (잡은 고기) | 손 보이지 않기 / 보이기 — 손 · 대가 사라지고 고기만 눈앞에 떠서 마우스 끌기로 좌우 · 위아래, Shift 끌기 · 휠로 굴려 본다 |
| `1` ~ `4` (기록지) | 어창에 넣기 · 가방에 넣기 · 놓아주기 · 집으로 보내기(큰 고기) |

---

## 3. RegionFieldScene — 실지형 기반 지역 타일맵 (구 AGENTS §6b · 2026-07-14 신규)

WorldMapScene에서 지역(현재 속초)을 선택해 진입하는 **실제 지형 기반 탑다운 타일맵 필드**.

### 데이터 파이프라인
```
pixelazed/<region>/*.png  (실제 지형 지도)
        │  tools/build_region_maps.py  (색상 분류 → 타일 그리드 + POI)
        ▼
packages/client-pc/public/data/<region>/<mapId>.json
        │  RegionFieldScene.preload() this.load.json
        ▼
타일 렌더 + 충돌 + 맵 전환
```
- **재생성 명령**: `py tools/build_region_maps.py sokcho`
- **타일 문자 규칙**: `.`=육지/도로(이동가능) `~`=바다(이동불가·낚시) `#`=건물(충돌) `,`=잔디
- 지형 분류 규칙/색 팔레트를 바꾸려면 `tools/build_region_maps.py`의 `classify()` 수정 후 재생성.

### 씬 구조 (`RegionFieldScene.ts`)
- **top-level 씬**. WorldMapScene에서 `scene.start('RegionFieldScene', { region })`로 진입, `ESC` → `scene.start('WorldMapScene')`.
- **맵 간 이동**: `scene.restart({ region, mapId, entryEdge, entryT })` — 지형 그래프(`SOKCHO_MAP_GRAPH`)의 링크 방향으로 엣지 접근 시 인접 맵 로드. 진입 엣지 반대편에서 스폰.
- **충돌**: 바다·건물 타일을 행 단위로 병합한 정적 바디 + `physics.add.collider`.
- **렌더**: 타일을 `generateTexture`로 1회 베이킹 후 이미지 배치(맵당 텍스처 캐시).
- **낚시 캐스팅**: 바다 인접 + 낚싯대(퀵슬롯 0) 상태에서 좌클릭 또는 `C` 유지 → 힘이 한 번 차오름(대를 젖힘) → 떼면 휘두름 → **휘두르는 도중 한 번 더 누르면 원줄을 놓는다**(371 방아쇠 — 그 대 기울기가 탄도 · 안 누르면 앞에 처박힘) → 착수하면 루어 · 에깅은 `FirstPersonFishingScene`(§4)을 `pause + launch`, **찌 · 원투(봉돌)는 기다림 창**(375 — 1인칭 씬을 `windowed`로 숨긴 채 `launch` · 필드는 멈추지 않는다 · 필드 우클릭 = 챔질 · 창 클릭 = 펼치기 · 걸으면 「채비를 거둘까?」). 던지기 자세(오버헤드 · 쓰리쿼터)는 장비창에서 고른다(「만리포 서프」 뒤).

### 속초 맵 체인 (7개)
```
속초항 남측 ↕ 속초항 중앙 ↕ 속초항 북측 ↔ 연결로 ↔ 동명항 북측 ↕ 동명항 중앙 ↕ 동명항 남측(방파제)
(sokchohang_3   sokchohang_2   sokchohang_1   bridge   dongmyeonghang_1  _2  _3)
```

### 알려진 튜닝 항목
- 동명항 남측/중앙은 대부분 바다(방파제 낚시 맵) — 좁은 대각 통로는 `bridge_diagonals` 후처리로 통행성 확보했으나, 세밀 튜닝 여지 있음.
- POI는 현재 식당 아이콘 색만 자동 추출(제네릭 마커). 카페/마트 구분 및 건물별 상호작용(진입 씬 연결)은 추후.

## 4. FirstPersonFishingScene — 1인칭 낚시 조작 (구 AGENTS §6c · 373 C 3D 기준)

캐스팅 착수 시 RegionFieldScene `pause + launch`로 진입. 종료는 `stop + resume`.
375 — 찌 · 원투는 먼저 **창 모드**(`windowed` — 보이지 않음 · 입력 · 엔진 소리 끔 · 굵은 점 · 베일 닫음 · 놀던 시간 · 몸은 필드가 센다)로 돌고, 필드 창(`scenes/field/FishWaitWindow`)이 엔진 텍스처 `fp3d_view`를 잘라 보인다. 걸리거나 창을 누르면 `expandFromWindow`(필드 `pause` · 이 씬 보임) — 그 뒤는 아래 조작 그대로.
375(2) — 원투 봉돌이 바닥에 닿은 뒤 걸어 나가면 저절로 거치한다(`canWindowPark` → `windowParkBegin` · 엔진 `EXT.bare` → 필드 `FishWaitWindow.snapshot` → `windowParkCommit`). 거치대 창 줄은 `scenes/field/RodHolderWindows`(필드 = HUD 피해 위 · 펼친 1인칭 = 왼쪽 위). 그 대 앞 [F]는 기다림 창으로 이어진다(걸린 대는 바로 펼침).

| 입력 | 기능 |
|---|---|
| `우클릭` | **챔질** — 초릿대 구부러짐 단계별 성공률 (1단계 5% / 2단계 20% / 3단계 100%, 릴리즈 구간은 실패) |
| `좌클릭 홀드` | 릴링 — 거리 좁힘(383부터 화면 좌우 당김 없음 — 찌 · 원투는 엔진 흘림 물리 · 대 방향대로 끌려옴). **발앞 0.5m까지 다 감으면 채비 회수 → 탑다운 복귀**. 입질 1~2단계 중 1초 유지 시 입질 유도(70% 3단계 승격) |
| `좌클릭 탭` | 호핑 (루어 머리 들기) |
| `좌클릭 더블탭` | 트위칭/저킹 — 0.8s 쿨다운, 1m 상승 후 0.6m 하강 |
| `↑ 홀드` | 드리프트 = 리프트(루어 수심 상승, 떼면 재침강 — 383부터 찌 · 원투는 대를 세운 만큼 물리로) |
| `마우스`(드리프트) | **대 방향**(383) — 옆으로 벌리면 대 끝이 옮겨 가고, 줄이 팽팽할 때만 채비가 그쪽으로 조금 끌려온다(장력 수 g). 바람에 줄 배가 지면 배 쪽으로 끌린다. 옛 `←`/`→` 채비 옮기기는 383에 없앴다 |
| `마우스` | **싸움 중 대 방향**(373) — 위로 세우면 버티기 · 옆으로 눕히면 고기 머리 돌리기(옛 ↑ · ← / →) |
| `N` | **뜰채**(373 C · 384) — 꺼내기 / 접기 · `W/A/S/D` 테 옮기기(담근 뒤엔 천천히) · `SPACE` 담그기 → 대로 고기를 테 위로 끌어와 수면 고리가 초록이면 `SPACE` 뜨기 · 꺼낸 동안 시선 고정. 허리 칸 · 손에 있으면 곧바로, 가방에만 있으면 2.5초 뒤(`LANDING_DRAW_SEC`). 없으면 「뜰채가 없다」 |
| `K` | **갸프**(373 C · 384) — 꺼내기(고기가 충분히 지쳐야) / 접기 · `W/A/S/D` 갈고리 옮기기(담근 뒤엔 천천히) · `SPACE` 고기 밑 물에 담그기 → 대로 아가미 뒤를 갈고리 위로 끌어와 수면 고리가 초록이면 `SPACE` 밑에서 찍어 올리기(「찍었다」 · 둔탁한 소리 · 상처 · 몸통 값 −20% · 꼬리 −8%) · 시선 고정 |
| `G` | **턱 잡기** — 발판이 수면 1m 안일 때 · 6kg 아래 |
| (계속 감기) | **들어뽑기** — 뜰채 · 손 없이 감아 들어 올림(6kg 아래 · 가장 약한 곳이 버티면) |
| `F` | 발판 내려서기 / 올라서기(테트라포드 등) |
| `H` | (드리프트) 뒷줄견제 — 383부터 찌 · 원투는 베일을 연 채 줄을 잡아 더 나가지 않게(엔진 흘림 물리 `holdLine` — 찌가 멈추고 미끼가 흐름에 앞선다). 루어 · 옛 설명: **그 지점 홀드**(≈0.02m 미세 상승 후 정지, 침강·드리프트 정지, 정렬도만 진행) + 리액션 트리거. 목줄이 조류로 하류 θ(중간 조류 ~70°)만큼 스트리밍 → 밑밥 3D 겹침 동조 |
| `R` | **베일 열기 / 닫기 전환**(371(6) — 옛: 누르고 있는 동안만). 착수하면 열린 채로 시작(필드에서 던질 때 연 베일) · 핸들을 처음 돌리면(드리프트는 220ms 넘게 누른 감기 · 싸움은 바로) 저절로 닫힘 · 열린 채 챔질하면 닫으며 성공률 ×0.5. 베이트 릴은 클러치(같은 키) — 열린 채 엄지 견제는 `H` |
| `마우스 휠` | **릴 드랙 노브**(371(6)) — 위로 조임 · 아래로 풂 · 12칸(제곱 눈금 · 릴 최대 드랙까지) · 릴마다 `dragNotch` 저장 · 싸움 중에도. 릴 앞 노브 옆에 칸 게이지 1.4초. 대를 든 필드에서도(머리 위 칸 게이지) |
| `C` | 밑밥 투척 — 373 A부터 3D로 옮기는 동안 쉰다(`FP3D_PAUSED.chum`) |
| `I` | **인벤토리 토글** — 쿨러 어획 드래그 이송 대상 + 슬롯 정리(사용/버리기). 파이팅/가이드 중 열림 불가 |
| `V` | 살림통 · 살림망 들여다보기(410 — 벨트 칸 V) |
| 벨트 어창 칸 클릭 | **어창 3x3 팝업**(373 D — 화면 아래 가운데 허리 벨트 오른쪽 끝 칸 · 옛 파란 상자 삭제) — 우클릭 메뉴: 상세보기/가방으로/놓아주기(확인창) · 패널 밖 드래그 = 가방 이송 |
| `SPACE` | 잡은 고기(373 D) — 들어 보이기 건너뛰기 · 「다음」 · 기록지에서 고른 뒤 필드 복귀(고르기 전에는 나가지 않는다) |
| `F1` / `/` | **조작 칩**(373 D) — 지금 쓸 수 있는 키를 대 끝 · 릴 · 아래 자리 옆 종이 키캡 칩 + 한 낱말로 4초(선 없음 · 상시 아님 · 낚시는 멈추지 않는다). 첫 입질 때 한 번 저절로 「우클릭 챔질」. `?` 단추 · 가이드 허브는 없다 |
| `ESC` | 열린 창(확인 · 정리 · 가방 · 어창 · 조작 칩)부터 닫고, 그다음은 **일시정지 메뉴**(373 D — 계속하기 · 환경설정 · 낚시 그만하기 · 필드 · 집 · 가게와 같은 `PauseMenu` · 메뉴 동안 낚시 멈춤). 싸움 중 그만하기는 「고기를 놓고 그만둘까요?」 · 기록지를 고르기 전에는 막힌다 |

- 어획 성공(373 D): **들어 보이기**(엔진 3D — 입 쪽을 잡거나 두 손바닥 · 퍼덕임 2.4초) → **손에 든 모습**(아래 이름 · 길이 + 「손 보이지 않기 H」 · 「다음 Space」) → **기록지**(그 순간 사진 + 날짜 · 장소 · 물때 · 크기 · 등급 · 성향 · 바늘 · 상처 · 오른쪽 1 ~ 4). 보호 개체는 놓아주기 하나.
- 화면 위 상시 요소는 허리 벨트(뜰채 N · 갸프 K · 가방 I · 어창 수)뿐이다 — 평소 흐리고 쓸 때 빛난다. 싸움 안내는 주인공 혼잣말 한 줄 + 키 칩을 그 일이 일어난 자리 옆에(같은 말 10초 안에 다시 안 띄움) · 화살표 · 릴 고리는 엔진 겹침 그림.
- 화면 위 상태 줄은 **상황만** 말한다(채비 흘리는 중 · 입질 감지 · 챔질 성공 · 베일 열림 / 클러치 열림). 하단 조작 띠는 199차에 삭제(R11) — 키는 상황 가이드·F1 가이드북.
- 파이팅(371(6)): 드랙 = 노브 한 값(줄 풀림 · 싸움 같음 — core `FightInput.dragKg`). 장력이 드랙을 넘으면 스풀이 미끄러지고(텐션은 드랙에서 멈춤 · 넘친 만큼 줄이 나감) 그동안 감으면 거리 0 · 원줄 꼬임 마모(`reelFight.twistWearPerSec`).
  줄터짐은 드랙 ≥ 줄 세기(텐션 100)와 순간 충격(줄 세기 × `shockBreakFrac` × 드랙 여유)뿐 — 옛 「70+ 무작위 헛돎 · 88+ 0.55초 과부하」는 지웠다.
  안전 구간 아래 끝 = `FightStatus.safeMinPct`(드랙을 풀면 함께 내려간다) · 게이지 위 흰 삼각 = 드랙 · 황동 띠 = 권하는 드랙(1/4 ~ 1/3) · 드랙이 줄 세기 15% 아래면 챔질 성공률이 준다(`hooksetDragMult`).
- 착수 줄(371(6)): 필드 `CastFlightSim.lineOut` · 엉킴(백래시)을 `castLine`으로 넘겨 스풀을 이어 쓴다(넘침 문턱 × 0.75까지) · 엉킨 채비는 입질 ×0.3.
- 대를 쥔 손 = 장비창 손 칸(왼손이면 거울 — 371(2)) · 릴 핸들은 늘 반대 손. 옛 설정 「낚시」 탭(로드 위치 · 릴 핸들)은 371(2)에 지웠다(모순 선택을 없앰).
