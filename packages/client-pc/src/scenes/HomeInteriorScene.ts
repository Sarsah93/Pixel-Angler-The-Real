/**
 * @file HomeInteriorScene.ts
 * @description 집 실내 (Tier 0 소형 원룸) — 침대 저장 · 현관 매트→홈타운 외부 · 첫 입장 가구 안내 혼잣말(186차)
 *   · 188차 프롤로그 「떠나는 날 아침」 — 새 캐릭터는 여기 침대 옆에서 눈을 뜬다(`wake`).
 *     아버지의 낚시 상자 · 가방(I)/장비(E)/일지(J) 창 · 「지금 할 일」 띠 · 첫 걸음 체험 가이드.
 *   · 189차 집 정리 — 사용자 지시:
 *     ① 「살펴보기」 폐지: 첫 입장 혼잣말로 한 번 설명했으면 같은 말을 되풀이하지 않는다. [F]는 **할 수 있는 일이 있는 가구**에만.
 *     ② 가구 회수·재배치(`ui/HomeDecorMode.ts` — 방 오른쪽 위 [가구 배치]).
 *     ③ 소파 = 한쪽을 보는 2인용 그림 + [F] 앉기 → 옆에 고를 거리(휴식하기 · 일어나기).
 *     ④ 화분 = 물뿌리개를 손에 들었을 때만 [F] 물 주기. ⑤ 옷장 = 장비 보관함. ⑥ 의자 = [F] 앉기.
 *     ⑦ 문 대신 현관 매트 — [F] 「나가기」 판정을 없애고, 매트를 밟고 아래로 걸어 나가면 바로 밖이다.
 *   · 190차 집 살림 — 사용자 지시 7건:
 *     ① 창·조명 = 시각·날씨(`ui/HomeAmbience.ts`) — 협탁 스탠드 [F] 켜고 끄기, 창밖에 비·노을
 *        (279차부터 방 안은 늘 밝다 — 어두워지는 것은 가구 배치 모드뿐).
 *     ② 라디오 [F](소파에 앉아서도) = 오늘·내일 물때와 날씨 예보 방송(`data/RadioBroadcast.ts`).
 *     ③ 식탁 앞 의자에 앉아 먹으면 허기 +25%(「식사하기」 → 가방 음식 탭).
 *     ④ 반려동물(`ui/HomePet.ts` — 364차 고양이 · 강아지 · 복셀 · 욕구 점수) — [F] 쓰다듬기 · 손질 부산물로 밥 주기.
 *     ⑤ 벽 장식 [F] — 책(어류 도감 · 물때표) · 달력(납부일) · 어탁(최대어) (`ui/HomeInfoPanels.ts`).
 *     ⑥ 생활용품점 가구 → 「넣어 둔 가구」(배치 모드에서 꺼내 놓는다). ⑦ 관상 수조 [F](`ui/AquariumPanel.ts`).
 *
 * HOMETOWN_HOME_SPEC (2026-07-28):
 *  - 시작 사이즈 Tier 0: 원룸 12×10 타일 (hometown_interior_mockup.svg 레이아웃).
 *  - **저장은 이 씬의 침대에서만** — GameState.locationTag = 'hometown_interior'
 *    (TUNING.save.allowedTags). 213차 — 「저장만 하기」(잠 없이) / 「자기」(실시간 · 다 자면 하루 마감 + 저장 · 도중에 깨면 잔 만큼만).
 *  - 가구 배치는 `HomeStore`(세이브) — 기본 배치·그림은 `data/HomeFurniture.ts`.
 *  - 진입: RegionFieldScene 문 → pause + launch. 복귀: stop() + resume (규칙 준수).
 */

import Phaser from 'phaser';
import { LedgerStore } from '../store/LedgerStore.js';
import { DayReportPanel, type DayReportMode } from '../ui/DayReportPanel.js';
import { ConsignListPanel } from '../ui/ConsignListPanel.js';
import { setAmbience } from '../audio/Ambience.js';
import { playMusic } from '../audio/Music.js';
import { weatherSoundFrom } from '../audio/WeatherSound.js';
import { wakeLine, offlineWakeLines } from '../data/WakeLines.js';
import { settleDueConsignments } from '../store/ConsignSettle.js';
import { playCoin, playUiClick } from '../audio/Sfx.js';
import { CHAR_SCALE, CHAR_SIT, CHAR_HEAD_TOP, CHAR_HAND_Y, TUNING, kstParts, sleepFraction, hometownFallbackReasonKo, characterOf, liveVisitBetween, MP_VISIT_REASON_KO, type CharDir } from '@tra/core';
import { GAME_WIDTH, GAME_HEIGHT } from '../PhaserConfig.js';
import { GameState } from '../store/GameState.js';
import { CraftingStore } from '../store/CraftingStore.js';
import { CraftResultDialog } from '../ui/CraftResultDialog.js';
import { StoryStore } from '../store/StoryStore.js';
import { TitleStore } from '../store/TitleStore.js';
import { pumpTitleBanners, titleTagStyle, TITLE_RARITY_COLOR } from '../ui/TitleBanner.js';
import { pumpTideFlow } from '../ui/TideFlowNotifier.js';
import { pumpMillReady } from '../ui/MillNotifier.js';
import { FridgePanel } from '../ui/FridgePanel.js';
import { CookingPanel } from '../ui/CookingPanel.js';
import { CookingStore } from '../store/CookingStore.js';
import { fadeOutThen } from './SceneFade.js';
import { CharacterSprite } from '../ui/CharacterSprite.js';
import { characterLook } from '../data/EquipOutfit.js';
import { MonologuePanel } from '../ui/MonologuePanel.js';
import { InventoryStore, FATHER_BOX_ITEMS, type InvItem } from '../store/InventoryStore.js';
import { QUEST_REWARD_ITEMS } from '../data/QuestRewardItems.js';
import { InventoryPanel } from '../ui/InventoryPanel.js';
import { UtilizationPanel, type UtilizationTab } from '../ui/UtilizationPanel.js';
import { EquipmentPanel } from '../ui/EquipmentPanel.js';
import { JournalPanel } from '../ui/JournalPanel.js';
import { ItemDetailPanel } from '../ui/ItemDetailPanel.js';
import { DraggablePanel, restoreHandCursor } from '../ui/DraggablePanel.js';
import { HomeStoragePanel } from '../ui/HomeStoragePanel.js';
import { HomeDecorMode } from '../ui/HomeDecorMode.js';
import { GuideTour, maybeStartTour } from '../ui/GuideTour.js';
import { PrologueCoach, type CoachStage } from '../ui/PrologueCoach.js';
import { getLocale } from '../i18n/I18n.js';
import { HomeStore, createHomeViewStore, type HomeStorageKind, type HomeStoreManager } from '../store/HomeStore.js';
import { MultiplayerClient } from '../net/MultiplayerClient.js';
import { pumpHomeViewPush, takeHostRequest, pumpGuestView, guestViewSerial, guestEndedReason } from '../net/VisitSync.js';   // 307차 — 집 구경
import {
  IT, ROOM_W, ROOM_H, DOOR_MAT, FLOOR_TOP, FURN_DEFS, WALL_DECOR, footprint, seatsOf, addFurnitureArt, ensureFurnitureIcon,
  chairFacesTable, useSideOf, useSideWord, useSideOpen, useReach, USE_SIDE_WORD,
  type FurnInstance, type FurnAction, type WallDecorId,
} from '../data/HomeFurniture.js';
import { HomeAmbience, type AmbienceLight } from '../ui/HomeAmbience.js';
import { HomePet } from '../ui/HomePet.js';
import {
  PET_BREEDS, feedPet, petFull, petPetting, petFoodVerdict, petMealGramsOf, kibbleFullGain, PET_FOOD_FULL,
  playWithPet, petCanPlay, groomPet, trainPet, petCommandsOf, petTrainGainsLeft, cleanToilet, toiletLevel, toiletAfterMeal,
  PET_TOILET_SUPPLY_PER_PACK, particle, sendOffBiteBonus, petRestRecoveryMult, PET_SENDOFF_MIN_AFFECTION, kstDayIndex,
  canGiveMed, givePetMed, tummyChanceOfMeal,
  type PetCommand, type PetSpecies, type PetState, type PetWeather,
} from '@tra/core';
import { PetPlayPanel, PetGroomPanel, type GroomKind } from '../ui/PetCarePanels.js';
import { packRemaining, takeFromPack, packLeftLabel } from '../data/PetItems.js';
import { TideTablePanel, CalendarPanel, FishRecordPanel } from '../ui/HomeInfoPanels.js';
import { AquariumPanel, tankFishTexture } from '../ui/AquariumPanel.js';
import { FarmPanel } from '../ui/FarmPanel.js';
import { FarmStore, INDOOR_PLOT } from '../store/FarmStore.js';
import { ConfirmDialog, NameDialog } from '../ui/Dialogs.js';
import { KarmaStore } from '../store/KarmaStore.js';
import { PauseMenu } from '../ui/PauseMenu.js';
import { FloraStore, PRESS_SLOTS } from '../store/FloraStore.js';   // 356 C — 압화
import { FLOWER_SUB, BOUQUET_SUB } from '../data/FlowerItems.js';
import { wildFlowerOf, HARNESS_SHAPES, HARNESS_SIZES, HARNESS_SHAPE_KO, harnessItemId, type PetWalkGear } from '@tra/core';
import type { FarmFacility } from '@tra/core';
import { buildRadioBroadcast } from '../data/RadioBroadcast.js';
import { fitFishTexture, resolveFishTexture } from '../data/FishTextures.js';
import { fieldReserved, overlapsReserved, assertClear } from '../ui/ScreenReserve.js';
import {
  markPrologue, syncPrologue, prologueKeyAllowed, prologueRunning, prologueStepDone, PROLOGUE_PHOTO_ID, PROLOGUE_SQUID_ID,
} from '../store/Prologue.js';
import { playSfx } from '../audio/SfxBank.js';
import { worldLabelStyle } from '../ui/WorldLabel.js';

/**
 * 방 가로 위치 — 화면 가운데에서 12px 오른쪽(198차). 가운데 그대로면 방 액자 왼쪽(328)이 필드 HUD 상태 창
 * 오른쪽 끝(336)을 8px 덮었다(겹침 감사). 오른쪽은 「지금 할 일」(1033~)까지 여유가 있다.
 */
const ROOM_SHIFT_X = 12;
const OX = (GAME_WIDTH - ROOM_W * IT) / 2 + ROOM_SHIFT_X;
const OY = (GAME_HEIGHT - ROOM_H * IT) / 2 + 10;
const FONT = '"Noto Sans KR", sans-serif';

/** [F]가 닿는 거리 — 발밑에서 가구 footprint 가장자리까지(px). 바로 옆 칸에 서야 닿는다 */
const REACH_PX = 18;   // 363차 — 칸 32px(1m)
/** 앉은 자세 — 머리끝부터 엉덩이까지만 보인다(다리는 가구가 가린다) */
/** 앉은 그림을 손 행까지 담아 자른다 — 345차부터 앉은 자세 그림(`CHAR_SIT`)을 쓴다(팔이 무릎 위) */
const SEAT_ROWS = (CHAR_HAND_Y + 1) * CHAR_SCALE;
/** 소파 휴식 — 한 번에 풀리는 피로(최대치 대비 %) · 소파에서는 이 아래로는 안 풀린다(침대 몫) */
const SOFA_REST_PCT = 35;
const SOFA_REST_FLOOR_PCT = 35;
/** 190차 — 고양이를 쓰다듬으면 풀리는 피로(최대치 대비 %) · 그 간격 */
const CAT_CALM_PCT = 3;
const CAT_CALM_GAP_MS = 30 * 60 * 1000;
/** 소파에서 라디오가 닿는 거리(칸) */
const RADIO_REACH_TILES = 2.6;
/** 벽 장식 그림 (drawRoom과 판정이 같은 값을 쓴다) */
const WALL_Y = { calendar: 0.18, fishprint: 0.3 };
/**
 * 363차 — 방 그림 자리(1px · 칸 32px = 1m). 벽은 위 두 줄(64px) 중 56px가 선 벽면이고 아래 8px는 벽 밑 바닥이다.
 * drawRoom · 창 빛 · 안내 · 판정이 같은 값을 쓴다(방 원점 기준 px).
 */
const WALL_H = 56;
const ROOM_WIN = { x: ROOM_W * IT - Math.round(IT * 4.4), y: 7, w: Math.round(IT * 2.4), h: WALL_H - 22 };
const ROOM_CLOCK = { x: Math.round(IT * 2.6), y: 22, r: 10 };
const ROOM_BOOKS_Y = 33;

/**
 * 첫 입장 안내 혼잣말 (186차 — 사용자 지시 "집으로 들어왔을 때 멈추면서 하나하나 안내").
 * 189차: **첫 입장 때 한 번만** 쓴다(가구 앞 「살펴보기」로 되풀이하던 것은 폐지).
 * 쓸 수 있는 가구는 그 쓰는 법을 둘째 문장에 담는다(R4 — 정의문이 아니라 주인공의 말).
 */
const LOOK_TEXT: Record<string, string> = {
  door_mat: '현관 매트. 매트를 밟고 아래로 걸어 나가면 바로 밖이다.',
  plant: '화분 하나가 아직 살아 있다. 누가 물을 주고 있었던 모양이다.\n물뿌리개를 손에 들고 화분 앞에 서면 물을 줄 수 있다.',
  sofa: '낡은 2인용 소파. 아버지는 여기서 라디오 물때 방송을 켜 놓고 졸곤 했다.\n소파 앞에서 [F]를 누르면 앉는다. 앉아서 잠깐 쉴 수도 있다.',
  shelf: '수납 선반. 낚시 잡지 몇 권과 쓰다 만 채비 상자가 그대로 올려져 있다.\n[F]로 열어 낚시용품이나 자잘한 물건을 올려 둘 수 있다.',
  fridge: '냉장고는 아직 돌아간다. 위칸은 얼리고 아래칸은 차게 둔다.\n[F]로 열어 잡은 고기나 먹을 것을 넣어 두면, 넣어 둔 동안은 상하지 않는다.',
  sink: '개수대에서 수돗물이 나온다. 요리할 때 물 걱정은 없겠다.\n개수대나 가스레인지 앞에서 [F]를 누르면 요리를 시작한다.',
  stove: '가스레인지 두 구. 집 화구는 가스가 떨어질 일이 없다.\n[F]로 조리를 시작한다 — 재료는 가방에서 꺼내 넣는다.',
  island: '식탁. 둘이 앉으면 딱 맞는 크기다. 밥은 늘 여기서 먹었다.\n식탁에 붙은 의자는 등받이 뒤에서 [F]를 누르면 빼서 앉는다.',
  rug: '러그. 볕이 드는 자리라 고양이가 여기서 자주 잔다.',
  cat: '우리 집 식구다. 밥 챙기는 것은 이제 내 몫이다.\n앞에서 [F]를 누르면 쓰다듬는다. 손질하고 남은 부산물을 가방에 넣어 오면 밥도 줄 수 있다.',
  radio: '아버지 라디오. 소파에 앉아 물때 방송을 듣곤 했다.\n[F]로 켜면 오늘과 내일 물때, 바다 날씨를 알려 준다. 소파에 앉아서도 켤 수 있다.',
  calendar: '벽에 걸린 달력. 아버지 글씨로 납부일이 적혀 있다.\n[F]로 보면 다가오는 납부일을 알 수 있다.',
  fishprint: '어탁 액자. 언젠가 내가 낚은 큰 고기로 바꿔 걸고 싶다.\n[F]로 보면 지금까지 낚은 가장 큰 고기의 기록이 나온다.',
  bed: '아버지 침대. 이불 끝이 반듯하게 접혀 있다.\n침대 발치에서 [F]를 누르면 쉴 수 있다. 오늘 한 일을 기록(저장)하는 것도 이 침대에서만 된다.',
  stand: '머리맡 협탁. 스탠드가 아직 켜진다. 안경을 늘 두던 자리에 먼지만 앉았다.\n밤에는 협탁 앞에서 [F]로 스탠드를 켜고 끈다.',
  wardrobe: '옷장. 아버지 옷가지가 아직 걸려 있다.\n[F]로 열어 장비를 걸어 둘 수 있다. 가방이 한결 가벼워진다.',
  clock: '벽시계는 멈추지 않고 가고 있다. 누가 건전지를 갈아 두었나.',
  books: '벽 선반의 책. 물때표, 어류 도감, 손때 묻은 매듭 책.\n책 아래에서 [F]를 누르면 도감이나 물때표를 펼쳐 본다.',
  window: '창 너머로 바다가 보인다. 해가 지면 노을이, 비가 오면 빗줄기가 보인다.',
};

/** 188차 — 프롤로그 기상 혼잣말 (새 캐릭터가 침대 옆에서 눈을 뜬다) */
const WAKE_MONOLOGUE: string[] = [
  '……눈을 떴다. 천장 무늬가 낯설다. 이 집에서 잤던 게 몇 해 만인지 세어 보다 그만뒀다.',
  '이 방은 아버지가 쓰던 방이다. 장례를 치르고는 한 번도 들어오지 않았는데, 이제 갈 데가 여기밖에 없다.',
  '침대 발치에 아버지의 낚시 상자가 그대로 놓여 있다.',
  '속초행 막차는 밤에 한 대뿐이라고 했다. 떠나기 전에 챙길 것부터 챙기자.',
];

/** 188차 — 아버지의 낚시 상자를 처음 열 때 */
const BOX_MONOLOGUE: string[] = [
  '상자를 열었다. 아버지가 아끼던 대와 릴이 가지런히 들어 있다.',
  '그 아래에 사진 한 장이 끼워져 있다. 바다 앞에서 찍은 우리 가족이다.',
  '상자째로 어깨에 멨다. 오늘부터 이게 내 낚시 가방이다.',
];

/** 첫 입장 안내 순서 — 매트에서 시작해 방을 한 바퀴 돌고 다시 매트로 */
const TOUR_ORDER = [
  'door_mat', 'plant', 'sofa', 'radio', 'shelf', 'fridge', 'sink', 'stove', 'island',
  'rug', 'cat', 'bed', 'stand', 'wardrobe', 'clock', 'books', 'calendar', 'fishprint', 'window',
] as const;
const TOUR_INTRO = '아버지 집이다. 떠날 때 모습 그대로다. 우선 하나씩 둘러보자.';
const TOUR_OUTRO = '대충 다 둘러봤다. 쓸 수 있는 가구 앞에 서면 머리 위에 [F]가 뜬다. 가구 자리는 오른쪽 위 [가구 배치]에서 바꾼다.';

/** 가구가 지금 받을 수 있는 [F] 행동 → 머리 위 문구 (스탠드는 켜짐에 따라 바뀐다 — `hintOf`) */
const ACTION_LABEL: Record<FurnAction, string> = {
  bed: '[F] 침대 — 저장 · 잠',
  fridge: '[F] 냉장고 열기',
  cook: '[F] 주방 — 요리',
  sofa: '[F] 앉기',
  chair: '[F] 앉기',
  wardrobe: '[F] 옷장 열기',
  shelf: '[F] 선반 열기',
  plant: '[F] 물 주기',
  father_box: '[F] 낚시 상자 열기',
  lamp: '[F] 스탠드 켜기',
  radio: '[F] 라디오 켜기',
  aquarium: '[F] 수조 보기',
  grow: '[F] 기르는 것 보기',
  vase: '[F] 꽃병',
  pet_bowl: '[F] 밥그릇',
  water_bowl: '[F] 물 갈기',
  toilet: '[F] 화장실 치우기',
};
const WALL_LABEL: Record<WallDecorId, string> = {
  books: '[F] 책 보기',
  calendar: '[F] 달력 보기',
  fishprint: '[F] 어탁 보기',
};

/** [F]가 닿는 대상 — 가구 · 고양이 · 벽 장식 */
type NearTarget =
  | { kind: 'furn'; f: FurnInstance; action: FurnAction }
  | { kind: 'cat'; i: number }
  | { kind: 'wall'; id: WallDecorId }
  /** 365차 — 바닥에 실수한 자리 */
  | { kind: 'mess'; i: number };

/** `action` = 가이드 단계가 허용해야 하는 행동 id(219차) — 없으면 늘 고를 수 있다 */
interface MenuItem { label: string; color?: string; run: () => void; action?: string }
/** 308차 — 같은 집 집 안에 있는 다른 사람 하나(위치 알림 1초 사이를 걸음으로 메운다) */
interface RoomPeerView {
  name: string;
  sprite: CharacterSprite;
  tag: Phaser.GameObjects.Text;
  shadow: Phaser.GameObjects.Ellipse;
  /** 지금 그린 자리 · 알림이 준 목표 자리(화면 px) */
  x: number; y: number; tx: number; ty: number;
  facing: CharDir;
  seat?: string;
}

interface OpenMenu {
  kind: 'bed' | 'seat' | 'cat' | 'books' | 'peer';
  c: Phaser.GameObjects.Container;
  items: MenuItem[];
  rows: Phaser.GameObjects.Graphics[];
  /** 219차 — 고를 거리 글자(가이드가 막은 줄을 흐리게) */
  labels?: Phaser.GameObjects.Text[];
  sel: number;
  onCancel: () => void;
}
interface Seat {
  f: FurnInstance;
  sx: number;
  sy: number;
  behind: boolean;
  standX: number;
  standY: number;
}

/**
 * 267차 — 집 안에서 들리는 먼 파도 세기(0~1). 0.12는 실내인데도 파도가 또렷해 「집 안에서도 파도 소리」 지적을 받았다 —
 * 0.04(약 -10dB · 실내 먹먹함 0.6배는 별도)로 낮춘다. 사용자 「파도 소리를 좀 줄이거나(집 안이므로)」.
 */
const INDOOR_SEA = 0.04;

export class HomeInteriorScene extends Phaser.Scene {
  /** 위치 판정용 논리 좌표 (스프라이트 발밑) */
  private px = 0;
  private py = 0;
  /** 186차 — 필드와 같은 캐릭터 시트(구 `man-*` 외부 출력물은 138차에 폐기됐다) */
  private charSprite!: CharacterSprite;
  /** 204차 — 머리 위 타이틀(혼자 있는 집 안에서도 — 사용자 지시) */
  private homeTitle?: Phaser.GameObjects.Text;
  private homeTitleKey = '';
  private playerShadow!: Phaser.GameObjects.Ellipse;
  private facing: CharDir = 'down';
  /** 186차 — 가구 안내 혼잣말 진행 중(이동·[F]·ESC를 막는다) */
  private tourPanel?: MonologuePanel;
  private tourSpot?: Phaser.GameObjects.Container;
  private tourSpotTween?: Phaser.Tweens.Tween;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private hintText!: Phaser.GameObjects.Text;
  /** 189차 — 확장 패널(침대 메뉴 · 앉은 자리 고를 거리). 구 `bedMenu`는 이것의 'bed' 종류다 */
  private menu?: OpenMenu;
  private fridgePanel?: FridgePanel;
  /** 154차 — 집 주방 조리 패널 (가스레인지 [F]) */
  private cookPanel?: CookingPanel;
  private cookSyncAcc = 0;
  private near: NearTarget | null = null;
  /** 190차 — 창·조명 · 고양이 · 수조 속 고기(방 안 그림) · 라디오 소리 물결 */
  private ambience?: HomeAmbience;
  /** 364차 — 집 반려동물(고양이 · 강아지 — 많아야 둘) */
  private pets: HomePet[] = [];
  private sunG?: Phaser.GameObjects.Graphics;
  private petTickAcc = 0;
  /** 365차 — 바닥 실수 자리 그림 · 그릇 · 화장실 그림 키(바뀌면 가구 다시 그림) */
  private messG?: Phaser.GameObjects.Graphics;
  private petFurnSig = '';
  /**
   * 수조 속 고기. 가로 수조는 x(`a0`~`a1`)로 헤엄치고 y가 일렁인다. 274차 — 세로로 놓은 수조(`vertical`)는
   * 위에서 보는 물낯을 따라 y로 헤엄치고(그림을 90° 돌린다) x가 일렁인다. `base` = 일렁임 기준.
   */
  private tankSwim: { img: Phaser.GameObjects.Image; a0: number; a1: number; v: number; base: number; ph: number; vertical: boolean }[] = [];
  private bubbleAcc = 0;
  private radioWaves?: Phaser.Time.TimerEvent;
  /** 189차 — 가구 그림(인스턴스마다 하나) */
  private furnViews = new Map<string, Phaser.GameObjects.Container>();
  private clockG?: Phaser.GameObjects.Graphics;
  private clockAcc = 0;
  private seat: Seat | null = null;
  private decor?: HomeDecorMode;
  private decorBtn?: Phaser.GameObjects.Container;
  private enteredAt = 0;
  private leaving = false;
  /** 188차 — 프롤로그 기상(새 게임) 진입인가 */
  private wake = false;
  /**
   * 307차 — 남의 집 구경(보기만)인가. 그 집 안은 집주인이 올린 사본(`viewStore`)으로 그리고 앉기만 된다 —
   * 내 집 상태(`HomeStore`) · 세이브는 읽지도 쓰지도 않는다. 판 번호 · 머묾 점검 · 집주인 쪽 청 묻기 간격.
   */
  private visit = false;
  private viewStore?: HomeStoreManager;
  private visitSerial = 0;
  private visitCheckAt = 0;
  private visitMiss = 0;
  private hostAskAt = 0;
  /** 308차 — 마지막으로 입힌 집 안 모습(같으면 다시 그리지 않는다 — 앉은 손님을 일으키지 않게) */
  private visitInteriorSig = '';
  /** 308차 — 같은 집 집 안의 다른 사람 · 들어옴 한 줄을 아직 띄우지 않는 때(들어선 직후 이미 있던 사람) · 알린 자리 */
  private roomPeers = new Map<string, RoomPeerView>();
  private roomPeerQuietUntil = 0;
  private roomRepX = 0;
  private roomRepY = 0;
  /** 집 안 상태 — 내 집이면 `HomeStore`(세이브), 남의 집 구경 중이면 그 집 사본 */
  private get hs(): HomeStoreManager { return this.viewStore ?? HomeStore; }
  /** 188차 — 실내에서 여는 창(가방·장비·일지·상세보기·보관함) — ESC는 위에서부터 닫는다 */
  private popups: { panel: DraggablePanel; close: () => void }[] = [];
  private invPanel: InventoryPanel | null = null;
  private equipPanel: EquipmentPanel | null = null;
  private journalPanel: JournalPanel | null = null;
  /** 318차 — 활용 창(U — 채비하기 · 요리(도마) · 밑밥 · 제작). 필드와 같은 창이다 */
  private utilPanel: UtilizationPanel | null = null;
  /** 191차 — 프롤로그 말풍선 코치 (구 상단 「지금 할 일」 띠·금색 자리 표시를 대신한다) */
  private coach?: PrologueCoach;
  private syncAcc = 0;
  /** 첫 걸음 체험 — 걸은 거리(px) · 뛴 시간(ms) · 앉은 횟수 · 일어선 횟수 */
  private walked = 0;
  private ranMs = 0;
  private satCount = 0;
  private stoodCount = 0;

  constructor() {
    super({ key: 'HomeInteriorScene' });
  }

  init(data?: { wake?: boolean; visit?: boolean }): void {
    // ⚠ 197차 — Phaser는 `launch(key)`를 데이터 없이 부르면 **지난번 데이터를 그대로 다시 넘긴다**
    //   (`Systems.start`: `if (data) settings.data = data`). 새 게임의 `{ wake: true }`가 남아,
    //   속초에 다녀와 집에 들어올 때마다 기상 혼잣말이 다시 나왔다(QA 리포트). 읽은 뒤 비우고,
    //   상자를 이미 열었으면(프롤로그 첫 단계 통과) 기상은 다시 하지 않는다.
    this.visit = !!data?.visit && GameState.visitingHometown;
    this.wake = !this.visit && !!data?.wake && !prologueStepDone('box');
    this.sys.settings.data = {};
  }

  create(): void {
    setAmbience({ sea: INDOOR_SEA, indoor: true });   // 211차 — 집 안 — 창 너머 먼 파도(253차 — 날씨는 창이 생긴 뒤 `syncWeatherSound` · 267차 더 낮춤)
    void playMusic('home');   // 261차 — 배경 음악: 옛집(가 · 나 번갈아)
    // 307차 — 남의 집 구경: 집주인이 올린 집 안 사본으로 그린다(내 집 · 세이브는 그대로)
    this.viewStore = this.visit ? createHomeViewStore(GameState.visitView?.interior) : undefined;
    this.visitInteriorSig = this.visit ? JSON.stringify(GameState.visitView?.interior ?? null) : '';
    this.visitSerial = guestViewSerial();
    this.visitCheckAt = 0; this.visitMiss = 0; this.hostAskAt = 0;
    // 308차 — 같은 집 안의 다른 사람(장면을 다시 열 때 지난번 그림을 붙들지 않게)
    this.roomPeers = new Map();
    this.roomPeerQuietUntil = this.time.now + 2500;
    this.events.once('shutdown', () => {
      for (const v of this.roomPeers.values()) { v.sprite.image.destroy(); v.tag.destroy(); v.shadow.destroy(); }
      this.roomPeers.clear();
      MultiplayerClient.clearRoom();
    });
    if (!this.visit) this.time.delayedCall(1200, () => this.maybeShowUnseenDay(0));   // 211차 — 자는 사이 넘어간 하루
    this.homeTitle = undefined;   // 204차 — 재진입 시 파괴된 Text를 다시 쓰지 않게
    this.homeTitleKey = '';
    // 저장 정책의 유일한 허용 위치 — 침대 상호작용 지점 (HOMETOWN_HOME_SPEC §4) · 307차 — 남의 집 침대에서는 저장하지 않는다
    if (!this.visit) GameState.locationTag = 'hometown_interior';
    this.cameras.main.fadeIn(300, 0, 10, 20);
    this.menu = undefined;
    this.fridgePanel = undefined;
    this.pauseMenu = undefined;   // 277차 — 재진입 시 파괴된 메뉴를 다시 쓰지 않게
    this.pauseTitleArmed = false;
    this.cookPanel = undefined;
    this.near = null;
    this.nearBlocked = null;
    this.nearWrong = null;
    this.tankSwim = [];
    this.radioWaves = undefined;
    GameState.mealAtTable = false;
    this.popups = [];
    this.invPanel = null;
    this.equipPanel = null;
    this.journalPanel = null;
    this.utilPanel = null;
    this.walked = 0; this.ranMs = 0; this.satCount = 0; this.stoodCount = 0;
    this.wakeStarted = false;
    this.tourPanel = undefined;
    this.tourSpot = undefined;
    this.tourSpotTween = undefined;
    this.furnViews = new Map();
    this.seat = null;
    this.decor = undefined;
    this.decorBtn = undefined;   // 307차 — 구경 모드는 단추를 만들지 않는다(지난 입장의 파괴된 단추를 붙들지 않게)
    this.leaving = false;
    this.enteredAt = this.time.now;

    this.drawRoom();
    this.drawFishPrintInk();
    this.clockG = this.add.graphics().setDepth(2);
    this.drawClockHands();
    // 191차 — 연 상자는 가방이 되어 방에 없다 (세이브 로드가 기본 배치를 다시 채우므로 입장마다 정리)
    if (GameState.getFlag('prologue.box')) this.hs.discard('father_box');
    this.buildFurniture(null);
    // 190차 — 창·조명 (시각·날씨)
    this.ambience = new HomeAmbience(this, {
      ox: OX, oy: OY, w: ROOM_W * IT, h: ROOM_H * IT,
      win: { x: OX + ROOM_WIN.x, y: OY + ROOM_WIN.y, w: ROOM_WIN.w, h: ROOM_WIN.h },
      lights: () => this.litSources(),
      // 279차 — 실내는 늘 밝다(QA). 가구 배치 중의 어둠은 배치 모드가 따로 깐다(배치할 가구 · 놓을 자리만 밝게)
      dimMul: () => 0,
    });
    this.syncWeatherSound();
    // 364차 — 반려동물(고양이 · 강아지)
    this.pets = [];
    this.sunG = this.add.graphics().setDepth(2).setBlendMode(Phaser.BlendModes.ADD);
    this.petTickAcc = 0;
    this.sendOffShown = false;   // 365차
    // 368차 — 산책 나갔던 강아지는 집에 들어오면 목줄을 푼다
    if (!this.visit) {
      const walked = this.hs.endWalk();
      if (walked) {
        GameState.markDirty();
        this.time.delayedCall(700, () => this.flash(`목줄을 풀자 ${walked.name}${particle(walked.name, '이', '가')} 물그릇으로 달려간다.`));
      }
    }
    // 366차 — 이동장에 넣어 데리고 나갔던 아이는 집에 들어오면 나온다
    if (!this.visit) {
      const back = this.hs.releaseCarried();
      if (back) {
        GameState.markDirty();
        GameState.refreshCarryWeight();
        this.time.delayedCall(700, () => this.flash(`이동장을 열자 ${back.name}${particle(back.name, '이', '가')} 나왔다.`));
      }
    }
    for (const st of this.hs.presentPets()) {
      const sp = PET_BREEDS[st.breedId].species;
      const pet = (): PetState => (sp === 'cat' ? this.hs.pets.cat : this.hs.pets.dog) ?? st;
      this.pets.push(new HomePet(this, {
        ox: OX, oy: OY,
        blocked: (c, r) => this.cellBlocked(c, r),
        bedSpot: () => {
          // 365차 — 방석 · 개집 · 캣타워가 있으면 그곳이 잠자리
          const own = this.hs.placed.find((f) => f.kind === 'pet_cushion') ?? this.hs.placed.find((f) => f.kind === (sp === 'cat' ? 'cat_tower' : 'dog_house'));
          if (own) { const c = own.kind === 'pet_cushion' ? { c: own.tx, r: own.ty } : this.besideFurn(own.kind); if (c) return { x: OX + (c.c + 0.5) * IT, y: OY + (c.r + 0.6) * IT }; }
          const rug = this.hs.placed.find((f) => f.kind === 'rug');
          if (!rug) return null;
          const { w, h } = footprint(rug.kind, rug.dir);
          return { x: OX + (rug.tx + w / 2) * IT, y: OY + (rug.ty + h / 2) * IT + 6 };
        },
        windowCell: () => this.petWindowCell(),
        sunCells: () => this.petSunCells(),
        hideCell: () => this.petHideCell(),
        player: () => ({ x: this.px, y: this.py }),
        ownerSitting: () => !!this.seat,
        weather: () => this.petWeather(),
        pet,
        others: () => this.pets.filter((o) => o.breed().species !== sp).flatMap((o) => o.spots()),
        visiting: !!this.visit,
        // 365차 — 밥그릇 · 장난감 · 화장실
        bowlCell: () => (this.visit || !this.hs.care.bowls[sp] ? null : this.besideFurn('pet_bowl')),
        ateFromBowl: () => { const st = pet(); if (this.hs.eatFromBowl(st)) { this.refreshPetFurn(); GameState.markDirty(); } },
        toyCell: () => this.besideFurn(sp === 'cat' ? 'cat_tower' : 'toy_basket') ?? this.besideFurn('toy_basket') ?? this.besideFurn('scratcher'),
        toiletCell: () => this.besideFurn(sp === 'cat' ? 'litter_box' : 'pad_tray'),
      }));
    }
    if (!this.visit) {
      this.hs.settlePets(Date.now());
      const away = (Date.now() - this.hs.leftHomeMs) / 60_000;
      for (const p of this.pets) p.ownerEntered(away);
      // 365차 — 집에 돌아오면 배웅 출조는 끝 · 하루 한 번 쥐 선물(현관 매트 앞)
      this.hs.care.sendOffActive = 0;
      const mat = { c: DOOR_MAT.tx, r: DOOR_MAT.ty - 1 };
      if (this.hs.rollMouseGift(mat)) {
        const nm = this.hs.pets.cat?.name ?? '고양이';
        this.time.delayedCall(900, () => this.flash(`현관 앞에 쥐가 놓여 있다. ${nm}${particle(nm, '이', '가')} 뽐내듯 쳐다본다.`));
      }
    }
    this.drawSunPatch();
    this.messG = this.add.graphics().setDepth(7);
    this.drawMess();
    this.events.once('shutdown', () => {
      this.messG?.destroy(); this.messG = undefined;
      this.ambience?.destroy(); this.ambience = undefined;
      for (const p of this.pets) p.destroy();
      this.pets = [];
      this.sunG?.destroy(); this.sunG = undefined;
      if (!this.visit) { this.hs.settlePets(Date.now()); this.hs.leftHomeMs = Date.now(); }
      this.radioWaves?.remove(); this.radioWaves = undefined;
      GameState.mealAtTable = false;
    });
    // 190차 — 도감(AnglerLogScene)에서 돌아오면 페이드인 + 하늘·불빛 다시 읽기
    const onResume = (): void => { this.cameras.main.fadeIn(220, 0, 10, 20); this.ambience?.refresh(); this.syncWeatherSound(); };
    this.events.on('resume', onResume);
    this.events.once('shutdown', () => this.events.off('resume', onResume));
    // 266차 — WebGL 컨텍스트 복구 뒤 어둠 RenderTexture는 비어 있다 — 불빛을 다시 그린다(필드 청크는 RegionFieldScene이 굽는다)
    const onWebglRestored = (): void => { this.ambience?.refreshLights(); this.decor?.repaint(); console.warn('[PixelAngler] WebGL 복구 — 집 어둠 다시 그리기'); };
    this.game.renderer.on(Phaser.Renderer.Events.RESTORE_WEBGL, onWebglRestored);
    this.events.once('shutdown', () => this.game.renderer.off(Phaser.Renderer.Events.RESTORE_WEBGL, onWebglRestored));

    // 플레이어 — 188차 프롤로그 기상은 침대 왼편 · 그 밖에는 현관 매트 위에서 방을 바라본다
    if (this.wake) { this.px = OX + 12.5 * IT; this.py = OY + 3.6 * IT; this.facing = 'down'; }   // 363차 — 침대(13~14 · 2~3) 왼편
    else { this.px = OX + (DOOR_MAT.tx + DOOR_MAT.fw / 2) * IT; this.py = OY + (DOOR_MAT.ty + 0.25) * IT; this.facing = 'up'; }
    GameState.setUmbrellaOpen(false);   // 359(2) 실내에서는 우산을 접는다
    this.charSprite = new CharacterSprite(this, this.px, this.py, characterLook(), CHAR_SCALE);
    this.charSprite.image.setY(this.py + this.charSprite.footPad).setDepth(20 + this.py * 0.001);
    this.charSprite.setDir(this.facing);
    const bodyH = this.charSprite.bodyHeight;
    this.playerShadow = this.add.ellipse(this.px, this.py, bodyH * 0.42, bodyH * 0.12, 0x000000, 0.28).setDepth(18);

    this.cursors = this.input.keyboard!.createCursorKeys();
    this.input.keyboard!.on('keydown', (ev: KeyboardEvent) => this.onKey(ev));
    // 188차 — 실내에서도 가방(I)·장비(E)·일지(J). 프롤로그 중에는 배운 만큼만 열린다
    this.input.keyboard!.on('keydown-I', () => { if (this.hotkeyOk('KeyI')) this.toggleInventory(); });
    this.input.keyboard!.on('keydown-E', () => { if (this.hotkeyOk('KeyE')) this.toggleEquipment(); });
    this.input.keyboard!.on('keydown-J', () => { if (this.hotkeyOk('KeyJ')) this.toggleJournal(); });
    // 318차 — 집 안에서도 활용 창(U). 사용자 리포트 「홈타운과 집 내부에서는 왜 U키를 누를 수 없도록 … 칼 장착하고 회뜨려고 하는데 아예 안먹히네?」
    //   — 실내에는 U 연결이 아예 없었다(가방 · 장비 · 일지만). 도마 손질 · 회썰기 · 채비 · 제작이 필드와 같은 창으로 열린다.
    this.input.keyboard!.on('keydown-U', () => { if (this.hotkeyOk('KeyU')) this.toggleUtilization('tackles'); });
    const onInv = (): void => {
      syncPrologue();
      this.charSprite.setConfig(characterLook());
      if (this.seat) this.applySeatPose();
    };
    this.events.on('inventory-changed', onInv);
    this.events.once('shutdown', () => this.events.off('inventory-changed', onInv));

    // 257차 — 바탕 상자 없이 검은 글자 + 흰 테(R14 — 필드와 같은 한 벌)
    this.hintText = this.add.text(this.px, this.py - 40, '', worldLabelStyle(11)).setOrigin(0.5, 1).setDepth(30).setVisible(false);

    // 186차 — 구 상단 문구(`집 (Tier 0 원룸) — 침대에서 저장 · 문으로 나가기`)는 개발 메모였다(§8-9).
    //   안내는 첫 입장 혼잣말과 가구 앞 [F] 힌트가 맡는다.
    this.events.once('shutdown', () => { this.tourSpotTween?.stop(); this.tourPanel?.destroy(); });
    // 191차 — 상단 「지금 할 일 · 목표 · 방법」 띠는 지웠다(규칙 R11 — 글자 나열 금지). 프롤로그는 말풍선 코치가 잇는다.
    this.coach = new PrologueCoach(this);
    // 219차 — 가이드가 피할 창: 캐릭터 옆 작은 고를 거리(앉기 · 고양이 · 침대) — DraggablePanel(라디오 · 냉장고 …)은 가이드가 스스로 찾는다
    GuideTour.setOccluders(this, () => [this.menu ? this.menu.c.getBounds() : null]);
    this.events.once('shutdown', () => { this.coach?.destroy(); this.coach = undefined; });
    if (!this.visit) this.buildDecorButton();   // 307차 — 남의 집 가구는 옮기지 않는다
    syncPrologue();
    this.refreshDecorButton();
    if (this.visit) {
      // 307차 — 들어서며 한마디(혼잣말 한 줄 — 무엇을 할 수 있는지 나열하지 않는다 · R11)
      const owner = GameState.hometownStay.ownerName;
      const line = owner ? `${owner} 씨 집 안이다. 만지지 말고 구경만 하자.` : '남의 집 안이다. 만지지 말고 구경만 하자.';
      this.time.delayedCall(420, () => this.flash(line));
    } else if (this.wake) {
      // 188차 — 프롤로그: 186차 가구 순회 안내 대신 기상 혼잣말 → 첫 걸음 체험 가이드
      GameState.setFlag('intro.homeTour');
      GameState.markDirty();
      this.time.delayedCall(320, () => this.startWake());
    } else if (!GameState.getFlag('intro.homeTour')) {
      // 페이드인이 끝난 뒤에 열어야 첫 단락이 어둠 속에서 타이핑되지 않는다
      this.time.delayedCall(320, () => this.startTour());
    }
  }

  // ── 키 입력 ─────────────────────────────────────────

  /** 확장 패널 · 배치 모드 · ESC를 한곳에서 받는다 (단축키 I·E·J는 각자) */
  private onKey(ev: KeyboardEvent): void {
    if (this.leaving) return;
    // 213차 — 자는 중: ESC · Enter · Space · F = 일어나기(가이드가 떠 있으면 가이드가 먼저)
    if (this.sleepState) {
      if (!GuideTour.blocking && ['Escape', 'Enter', 'Space', 'KeyF'].includes(ev.code)) this.wakeUp(false);
      return;
    }
    // 277차 — 일시정지 메뉴가 떠 있으면 키는 메뉴만 받는다(ESC = 닫기)
    if (this.pauseMenu) {
      if (ev.code === 'Escape') this.closePause();
      else if (ev.code === 'ArrowUp') this.pauseMenu.move(-1);
      else if (ev.code === 'ArrowDown') this.pauseMenu.move(1);
      else if (ev.code === 'Enter' || ev.code === 'Space') this.pauseMenu.activate();
      return;
    }
    if (ev.code === 'Escape') { this.onEscape(); return; }
    if (this.decor) {
      if (ev.code === 'KeyR' && !GuideTour.blocksKey('KeyR')) this.decor.rotate();
      return;
    }
    if (this.menu && !this.popups.length && !this.tourPanel) {
      if (GuideTour.blocksKey(ev.code)) return;
      const m = this.menu;
      if (ev.code === 'ArrowUp') { m.sel = (m.sel + m.items.length - 1) % m.items.length; this.paintMenu(); return; }
      if (ev.code === 'ArrowDown') { m.sel = (m.sel + 1) % m.items.length; this.paintMenu(); return; }
      if (ev.code === 'Enter' || ev.code === 'Space' || ev.code === 'KeyF') { const it = m.items[m.sel]; if (it) this.runMenuItem(it); return; }
      return;
    }
    if (ev.code === 'KeyF' && !this.tourPanel && !this.popups.length && !GuideTour.blocksKey('KeyF')) this.tryInteract();
  }

  private onEscape(): void {
    if (this.tourPanel) return;   // 혼잣말 창이 ESC를 '다음'으로 받는다
    if (GuideTour.blocksKey('Escape')) return;
    if (this.decor) { this.decor.escape(); return; }
    if (this.popups.length) {
      // 334차 — 창이 띄운 확인 창(모달)이 떠 있으면 그것만 닫는다(필드 `closeTopPopup`과 같은 규칙)
      for (const e of this.popups) {
        const m = e.panel as unknown as { closeModalChild?: () => boolean };
        if (m.closeModalChild?.()) return;
      }
      const top = this.popups[this.popups.length - 1];
      // 318차 — 활용 창이 띄운 손질 · 회썰기 · 가이드는 그 창이 먼저 닫는다(필드 `closeTopPopup`과 같은 위임 — 손질 도중 U 창째 닫으면 부산물 기록이 사라진다)
      const intercept = top.panel as unknown as { onEscIntercept?: () => boolean };
      if (intercept.onEscIntercept?.()) return;
      top.close();
      return;
    }
    if (this.cookPanel) { this.closeCook(); return; }
    if (this.fridgePanel) { this.closeFridge(); return; }
    if (this.menu) { this.menu.onCancel(); return; }
    // 267차 — ESC로는 집 밖으로 나가지 않는다(사용자 「집 안에서 esc 누르면 집 밖으로 나가짐 … 바로 나가지는 것 금지」).
    //   나가는 길은 문 앞 매트 [F]뿐이다.
    // 277차 — 열린 창이 없을 때의 ESC = 일시정지 메뉴(필드 · 가게 안과 같은 메뉴 — 사용자 지시 「esc는 … pause menu가 나오도록」)
    this.openPause();
  }

  // ── 일시정지 메뉴 (277차) ─────────────────────────────

  private pauseMenu?: PauseMenu;
  private pauseTitleArmed = false;

  /** 계속하기 · 환경설정 · 타이틀 화면 — 저장은 침대, 집으로 가기는 이미 집이라 없다 */
  private openPause(): void {
    if (this.pauseMenu || this.leaving) return;
    this.pauseTitleArmed = false;
    this.pauseMenu = new PauseMenu(this, [
      { label: '계속하기', action: () => this.closePause() },
      { label: '환경설정', action: () => this.openSettingsFromPause() },
      {
        label: '타이틀 화면',
        action: () => {
          // 필드와 같다 — 저장하지 않은 진행이 있으면 한 번 더 고를 때 나간다
          if (GameState.isDirty && !this.pauseTitleArmed) {
            this.pauseTitleArmed = true;
            this.flash('저장되지 않은 진행이 있습니다 — 한 번 더 선택하면 이동합니다', 1010);
            return;
          }
          this.gotoTitle();
        },
      },
    ]);
  }

  private closePause(): void {
    this.pauseMenu?.close();
    this.pauseMenu = undefined;
  }

  /** 환경설정 — 설정 씬을 위에 띄우고(pause + launch) 닫으면 이 씬으로 돌아온다 */
  private openSettingsFromPause(): void {
    this.closePause();
    this.scene.pause();
    this.scene.launch('SettingsScene', { returnScene: 'HomeInteriorScene' });
  }

  /** 타이틀 화면 — 아래에 멈춰 있는 필드도 함께 끝낸다 */
  private gotoTitle(): void {
    if (this.leaving) return;
    this.closePause();
    this.leaving = true;
    fadeOutThen(this, () => {
      this.scene.stop('RegionFieldScene');
      this.scene.start('MainMenuScene');
    }, 280);
  }

  /**
   * 191차 — 프롤로그 집 안 단계(저장 전)에는 집 밖으로 나가지 않는다.
   * 사용자 리포트: 안내 도중 ESC를 누르니 마당으로 나가져 말풍선 흐름이 끊겼다. 문 앞 매트도 같다.
   */
  private prologueHoldsDoor(): boolean {
    if (this.visit || !prologueRunning() || prologueStepDone('save')) return false;   // 307차 — 남의 집 문은 내 프롤로그와 무관
    this.flash('아직 집에서 챙길 것이 남았다.');
    return true;
  }

  // ── 프롤로그 (188차) ─────────────────────────────────

  /** 기상 혼잣말 → 첫 걸음 체험(걷기 · 뛰기 · 소파에 앉았다 일어서기 · 낚시 상자 열기) */
  private wakeStarted = false;
  private startWake(): void {
    if (this.wakeStarted) return;   // 지연 호출과 직접 호출이 겹쳐도 한 번만
    this.wakeStarted = true;
    this.facing = 'down';
    this.charSprite.setDir('down');
    const panel = new MonologuePanel(this, WAKE_MONOLOGUE, () => {
      panel.destroy();
      this.tourPanel = undefined;
      this.startFirstSteps();
    });
    this.add.existing(panel);
    this.tourPanel = panel;
  }

  private roomRect(): Phaser.Geom.Rectangle {
    return new Phaser.Geom.Rectangle(OX - 20, OY - 20, ROOM_W * IT + 40, ROOM_H * IT + 40);
  }

  private startFirstSteps(): void {
    const sofa = this.tourRect('sofa');
    const sofaSide: 'left' | 'right' = sofa && sofa.centerX < OX + (ROOM_W * IT) / 2 ? 'left' : 'right';
    maybeStartTour(this, () => ({
      id: 'home_first_steps',
      anchor: () => this.roomRect(),
      alive: () => this.scene.isActive(),
      steps: [
        {
          text: '방향키로 걷기',
          passive: true,
          focus: [],   // 219차 — 걷기 · 뛰기를 배우는 동안 가구 · 고양이 [F]는 쉰다
          wait: () => this.walked >= 140,
        },
        {
          text: 'Shift로 뛰기',
          passive: true,
          focus: [],
          wait: () => this.ranMs >= 500,
        },
        {
          text: '[F]로 앉기',
          passive: true,
          target: () => this.tourRect('sofa'),
          side: 'auto',
          focus: ['sofa', 'chair'],
          wait: () => this.satCount > 0,
        },
        {
          // 191차 — 사용자 문안 그대로 · 소파가 방 왼편이면 말풍선도 왼편에
          text: '누르기',
          passive: true,
          target: () => this.menuRect(),
          // 메뉴는 앉은 자리 옆 어디에든 뜰 수 있다 — 말풍선은 소파가 있는 쪽에 둔다
          side: sofaSide,
          focus: ['stand'],   // 219차 — 라디오 · 휴식은 이 단계를 마친 뒤에(사용자 지적: 라디오 창이 가이드와 겹쳤다)
          wait: () => this.stoodCount > 0,
        },
        {
          text: '[F]로 열기',
          passive: true,
          target: () => this.tourRect('father_box'),
          side: 'auto',
          focus: ['father_box'],   // 219차 — 고양이 · 라디오 등은 상자를 연 뒤에(사용자 지적)
          wait: () => GameState.getFlag('prologue.box'),
        },
      ],
    }));
  }

  /** 단축키를 받아도 되는가 — 대화·안내·메뉴·배치 중이 아니고, 가이드·프롤로그 단계가 허용할 때 */
  private hotkeyOk(code: string): boolean {
    if (this.tourPanel || this.menu?.kind === 'bed' || this.fridgePanel || this.cookPanel || this.decor || this.leaving || this.pauseMenu) return false;
    return !GuideTour.blocksKey(code) && prologueKeyAllowed(code);
  }

  /** 222차 — 제작 큐 진행 + 끝난 건 결과 창 */
  private pumpCrafting(): void {
    if (CraftingStore.tick(Date.now(), true).length) this.events.emit('inventory-changed');
    if (this.craftResult?.active || !CraftingStore.hasReports() || this.leaving) return;
    const reports = CraftingStore.takeReports();
    this.craftResult = this.openPopup((close) => new CraftResultDialog(this, reports, close),
      () => { this.craftResult = undefined; });
  }

  private openPopup<T extends DraggablePanel>(make: (close: () => void) => T, onClosed?: () => void): T {
    let entry: { panel: DraggablePanel; close: () => void } | null = null;
    const close = (): void => {
      if (!entry) return;
      const e = entry; entry = null;
      this.popups = this.popups.filter((x) => x !== e);
      e.panel.destroy();
      onClosed?.();
      this.refreshDecorButton();
    };
    const panel = make(close);
    this.add.existing(panel);
    panel.raiseToTop();
    entry = { panel, close };
    this.popups.push(entry);
    return panel;
  }

  private toggleInventory(): void {
    if (this.invPanel) { this.popups.find((e) => e.panel === this.invPanel)?.close(); return; }
    this.invPanel = this.openPopup(
      (close) => new InventoryPanel(this, 70, 60, {
        onClose: close,
        onOpenDetail: (item) => this.openItemDetail(item),
        onOpenTackle: () => this.toggleUtilization('tackles', true),   // 318차 — 실내에도 활용 창이 있다
      }),
      () => { this.invPanel = null; },
    );
  }

  /** 318차 — 활용 창(U) 열고 닫기 — 필드 `RegionFieldScene.toggleUtilization`과 같은 규칙(같은 키 = 닫기 · forceOpen = 그 탭으로 다시 열기) */
  private toggleUtilization(tab: UtilizationTab, forceOpen = false): void {
    if (this.utilPanel) {
      this.popups.find((e) => e.panel === this.utilPanel)?.close();
      if (!forceOpen) return;
    }
    this.utilPanel = this.openPopup(
      (close) => new UtilizationPanel(this, close, tab),
      () => { this.utilPanel = null; },
    );
  }

  private toggleEquipment(): void {
    if (this.equipPanel) { this.popups.find((e) => e.panel === this.equipPanel)?.close(); return; }
    this.equipPanel = this.openPopup(
      (close) => new EquipmentPanel(this, GAME_WIDTH - 420, 22, close,
        () => { this.charSprite.setConfig(characterLook()); syncPrologue(); }),
      () => { this.equipPanel = null; },
    );
  }

  private toggleJournal(): void {
    if (this.journalPanel) { this.popups.find((e) => e.panel === this.journalPanel)?.close(); return; }
    markPrologue('journal');   // 371 — 기록 먼저(옛: 창을 그린 뒤 기록해 첫 화면에 그 목표가 체크되지 않은 채 남았다 — QA 캡처)
    this.journalPanel = this.openPopup((close) => new JournalPanel(this, {
      onClose: close,
      onOpenDay: (pages, idx) => { this.openPopup((c2) => new DayReportPanel(this, pages, idx, 'past', c2)); },
      onOpenConsign: () => { this.openPopup((c2) => new ConsignListPanel(this, { onClose: c2, canRetrieve: false })); },
    }), () => { this.journalPanel = null; });
  }

  private openItemDetail(item: InvItem): void {
    if (item.id === PROLOGUE_PHOTO_ID) markPrologue('photo');
    this.openPopup((close) => new ItemDetailPanel(this, item, 180 + this.popups.length * 24, 100 + this.popups.length * 24, close));
  }

  /** 아버지의 낚시 상자 — 처음 한 번 대·릴·가족사진을 가방에 넣는다 (그 뒤로는 [F]가 뜨지 않는다) */
  private openFatherBox(): void {
    if (GameState.getFlag('prologue.box')) return;
    for (const tpl of FATHER_BOX_ITEMS) if (!InventoryStore.find(tpl.id)) InventoryStore.addItem({ ...tpl }, 1);
    const photo = QUEST_REWARD_ITEMS.find((q) => q.id === PROLOGUE_PHOTO_ID);
    if (photo && !InventoryStore.find(PROLOGUE_PHOTO_ID)) InventoryStore.addItem({ ...photo, bound: true }, 1);
    GameState.setFlag('prologue.box');
    GameState.markDirty();
    this.events.emit('inventory-changed');
    markPrologue('box');
    this.clearSpot();
    const r = this.tourRect('father_box');
    const panel = new MonologuePanel(this, BOX_MONOLOGUE, () => {
      panel.destroy();
      this.tourPanel = undefined;
      this.clearSpot();
      // 191차 — 상자는 이제 내 가방이다(방에서 치운다). 가방 = 인벤토리(I)가 이 순간 열린다.
      this.takeBoxAsBag();
      this.refreshDecorButton();
    });
    this.add.existing(panel);
    this.tourPanel = panel;
    if (r) { panel.setDimAlpha(0); this.drawSpot(r); }
  }

  /** 191차 — 아버지의 낚시 상자를 가방으로 메고 간다 — 방에서 치운다(구세이브는 입장 때 정리) */
  private takeBoxAsBag(): void {
    if (!this.hs.find('father_box') && !this.hs.stored.some((f) => f.id === 'father_box')) return;
    this.hs.discard('father_box');
    this.buildFurniture(null);
    for (const p of this.pets) p.relocateIfBlocked();
  }

  /** 배치 모드 단추 — 프롤로그 동안 · 배치 중에는 숨긴다 */
  private refreshDecorButton(): void {
    this.decorBtn?.setVisible(!prologueRunning() && !this.decor);
  }

  /** 191차 — 프롤로그 코치: 지금 단계의 말풍선 (집 안 단계만 — 마당부터는 필드 씬이 잇는다) */
  private coachStage(): CoachStage | null {
    if (this.visit || !prologueRunning() || this.decor) return null;   // 307차 — 남의 집에서는 내 프롤로그를 짚지 않는다
    const room = (): Phaser.Geom.Rectangle => this.roomRect();
    const anyPopup = this.popups.length > 0 || !!this.fridgePanel || !!this.cookPanel;
    // 짚을 자리가 없는 안내 — 방 오른편에 꼬리 없이. 창이 떠 있으면 창들 옆으로 비킨다(둘 다 막히면 아래 가운데).
    //   열린 창 구성이 바뀌면 자리도 바뀌어야 하므로 단계 키에 붙인다.
    const openB = this.openPanelBounds();
    const dock = (key: string, text: string): CoachStage => openB
      ? { key: `${key}@${Math.round(openB.x)}:${Math.round(openB.right)}`, text, anchor: () => openB, side: 'right', dockY: GAME_HEIGHT - 150, focus: [] }
      : { key, text, anchor: room, side: 'right', dockY: OY + 30, focus: [] };
    const inv = this.invPanel;
    const invB = (): Phaser.Geom.Rectangle | null => (this.invPanel?.active ? this.invPanel.panelBounds() : null);
    if (!prologueStepDone('box')) {
      // 새 게임(기상) 입장은 첫 걸음 가이드가 상자까지 맡는다 — 혼잣말이 열리기 전 틈에 끼어들지 않게
      if (this.wake || anyPopup || this.menu) return null;
      return { key: 'box', text: '[F]로 열기',
        target: () => this.tourRect('father_box'), anchor: room, side: 'auto', focus: ['father_box'] };
    }
    if (!prologueStepDone('rod')) {
      if (!inv) return dock('bag', '[I] 가방 열기');
      const rod = InventoryStore.items.find((i) => i.tool === 'rod' && !i.equipped);
      // 385 — 물건이 다른 탭에 있으면 먼저 그 탭을 누르게 한다(구: 탭에다 「우클릭」을 붙였다)
      if (rod && !this.invPanel?.itemTabShown(rod.id)) return { key: 'rod_tab', text: '누르기', target: () => this.invPanel?.itemGuideRect(rod.id), anchor: invB, focus: [] };
      return { key: 'rod', text: '우클릭',
        target: () => (rod ? this.invPanel?.itemGuideRect(rod.id) : null), anchor: invB, focus: [] };
    }
    if (!prologueStepDone('reel')) {
      const eq = this.equipPanel;
      if (!eq) return dock('reel_open', '[E] 장비창 열기');
      const both = (): Phaser.Geom.Rectangle | null => {
        const b = this.equipPanel?.active ? this.equipPanel.panelBounds() : null;
        const i = invB();
        return b && i ? Phaser.Geom.Rectangle.Union(b, i) : b;
      };
      if (!inv) return { key: 'reel_bag', text: '[I] 가방 열기', anchor: both, focus: [] };
      return { key: 'reel_fit', text: '끌어 놓기',
        target: () => this.equipPanel?.slotGuideRect('reel'), anchor: both, focus: [] };
    }
    if (!prologueStepDone('photo')) {
      if (!inv) return dock('photo_bag', '[I] 가방 열기');
      if (!this.invPanel?.itemTabShown(PROLOGUE_PHOTO_ID)) return { key: 'photo_tab', text: '누르기', target: () => this.invPanel?.itemGuideRect(PROLOGUE_PHOTO_ID), anchor: invB, focus: [] };
      return { key: 'photo', text: '우클릭',
        target: () => this.invPanel?.itemGuideRect(PROLOGUE_PHOTO_ID), anchor: invB, focus: [] };
    }
    if (!prologueStepDone('journal')) return dock('journal', '[J] 일지 열기');
    if (!prologueStepDone('squid')) {
      if (this.fridgePanel) {
        // 385 — 오징어가 든 칸을 짚는다(구: 짚을 칸이 없어 빈 자리에 「누르기」만 떴다)
        return { key: 'squid_take', text: '누르기',
          target: () => (this.fridgePanel?.active ? this.fridgePanel.itemGuideRect(PROLOGUE_SQUID_ID) : null),
          anchor: () => (this.fridgePanel?.active ? this.fridgePanel.panelBounds() : null), focus: [] };
      }
      if (anyPopup) return dock('squid_close', '창 닫고 냉장고로');
      return { key: 'squid', text: '[F]로 냉동고 열기',
        target: () => this.tourRect('fridge'), anchor: room, side: 'auto', focus: ['fridge'] };
    }
    if (!prologueStepDone('save')) {
      if (this.menu?.kind === 'bed') {
        return { key: 'save_menu', text: '누르기', target: () => this.menuRect(), anchor: room, side: 'auto', focus: ['bed'] };
      }
      if (anyPopup) return dock('save_close', '창 닫고 침대로');
      return { key: 'save', text: '[F]로 저장하기',
        target: () => this.tourRect('bed'), anchor: room, side: 'auto', focus: ['bed'] };
    }
    if (!prologueStepDone('leave')) {
      if (anyPopup) return null;
      return { key: 'leave', text: '현관 매트 밟기',
        target: () => this.tourRect('door_mat'), anchor: room, side: 'auto', focus: [] };
    }
    return null;
  }

  /** 열린 창(가방·장비·일지·상세보기·냉장고·조리)을 모두 덮는 사각형 — 없으면 null */
  private openPanelBounds(): Phaser.Geom.Rectangle | null {
    const list: Phaser.Geom.Rectangle[] = this.popups.filter((e) => e.panel.active).map((e) => (e.panel as DraggablePanel).panelBounds());
    if (this.fridgePanel?.active) list.push(this.fridgePanel.panelBounds());
    if (this.cookPanel?.active) list.push(this.cookPanel.panelBounds());
    if (!list.length) return null;
    return list.reduce((a, b) => Phaser.Geom.Rectangle.Union(a, b));
  }

  /** 코치가 끼면 안 되는 순간 — 혼잣말·앉은 자리 메뉴·나가는 중 */
  private coachBlocked(): boolean {
    return !!this.tourPanel || this.leaving || !!this.seat || (!!this.menu && this.menu.kind !== 'bed');
  }

  // ── 첫 입장 안내 (186차) ─────────────────────────────

  /** 안내에 쓰는 대상 사각형(화면 좌표). 벽 장식(시계·책·창)과 현관 매트는 가구 목록 밖이라 따로 잰다. */
  private tourRect(id: string): Phaser.Geom.Rectangle | null {
    if (id === 'clock') return new Phaser.Geom.Rectangle(OX + ROOM_CLOCK.x - 14, OY + ROOM_CLOCK.y - 14, 28, 28);
    if (id === 'books' || id === 'calendar' || id === 'fishprint') return this.wallRect(id);
    if (id === 'cat') return this.pets[0] ? this.pets[0].bounds() : null;
    if (id === 'window') return new Phaser.Geom.Rectangle(OX + ROOM_WIN.x - 4, OY + ROOM_WIN.y - 4, ROOM_WIN.w + 8, ROOM_WIN.h + 8);
    if (id === 'door_mat') {
      return new Phaser.Geom.Rectangle(OX + DOOR_MAT.tx * IT - 4, OY + DOOR_MAT.ty * IT - 4, DOOR_MAT.fw * IT + 8, DOOR_MAT.fh * IT + 24);
    }
    const f = this.hs.find(id);
    if (!f) return null;
    const { w, h } = footprint(f.kind, f.dir);
    return new Phaser.Geom.Rectangle(OX + f.tx * IT - 4, OY + f.ty * IT - 4, w * IT + 8, h * IT + 8);
  }

  /** 벽 장식 그림 영역 (화면 좌표) — 그리기 · 판정 · 안내가 같은 값을 쓴다 */
  private wallRect(id: WallDecorId): Phaser.Geom.Rectangle {
    const d = WALL_DECOR.find((w) => w.id === id)!;
    const x = OX + d.x0 * IT, w = (d.x1 - d.x0) * IT;
    if (id === 'books') return new Phaser.Geom.Rectangle(x - 3, OY + ROOM_BOOKS_Y - 22, w + 6, 26);
    if (id === 'calendar') return new Phaser.Geom.Rectangle(x, OY + Math.round(IT * WALL_Y.calendar) + 2, w, 26);
    return new Phaser.Geom.Rectangle(x, OY + Math.round(IT * WALL_Y.fishprint) + 2, w, 22);
  }

  private startTour(): void {
    const steps: { id: string | null; text: string }[] = [{ id: null, text: TOUR_INTRO }];
    for (const id of TOUR_ORDER) if (this.tourRect(id)) steps.push({ id, text: LOOK_TEXT[id]! });
    steps.push({ id: null, text: TOUR_OUTRO });
    let i = 0;
    const next = (): void => {
      if (i >= steps.length) {
        this.clearSpot();
        GameState.setFlag('intro.homeTour');
        GameState.markDirty();
        return;
      }
      const st = steps[i++]!;
      this.showLook(st.id, st.text, next);
    };
    next();
  }

  /** 대상 하나를 비추고 혼잣말 한 단락 — 닫히면 `onDone` */
  private showLook(id: string | null, text: string, onDone: () => void): void {
    this.clearSpot();
    const r = id ? this.tourRect(id) : null;
    // 캐릭터가 그쪽을 바라본다
    if (r && !this.seat) {
      const dx = r.centerX - this.px, dy = r.centerY - this.py;
      this.facing = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
      this.charSprite.setDir(this.facing);
    }
    const panel = new MonologuePanel(this, [text], () => {
      panel.destroy();
      this.tourPanel = undefined;
      onDone();
    });
    this.add.existing(panel);
    this.tourPanel = panel;
    if (r) {
      // 창이 대상을 가리지 않게 — 방 아래쪽 대상이면 창을 위로 올린다
      if (r.bottom > GAME_HEIGHT - 330) panel.setY(24);
      panel.setDimAlpha(0);
      this.drawSpot(r);
    }
  }

  /** 스포트라이트 — 대상 밖을 어둡게 + 금색 테 점멸 (창의 dim은 0으로 두고 이것이 대신한다) */
  private drawSpot(r: Phaser.Geom.Rectangle): void {
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.5);
    g.fillRect(0, 0, GAME_WIDTH, r.top);
    g.fillRect(0, r.bottom, GAME_WIDTH, GAME_HEIGHT - r.bottom);
    g.fillRect(0, r.top, r.left, r.height);
    g.fillRect(r.right, r.top, GAME_WIDTH - r.right, r.height);
    const frame = this.add.graphics();
    frame.lineStyle(2, 0xffd257, 1);
    frame.strokeRoundedRect(r.x, r.y, r.width, r.height, 6);
    this.tourSpotTween = this.tweens.add({ targets: frame, alpha: 0.25, duration: 520, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.tourSpot = this.add.container(0, 0, [g, frame]).setDepth(941.5);
  }

  private clearSpot(): void {
    this.tourSpotTween?.stop(); this.tourSpotTween = undefined;
    this.tourSpot?.destroy(); this.tourSpot = undefined;
  }

  // ── 렌더 ─────────────────────────────────────────────

  /**
   * 방 — 173차 재작성 · 189차 현관.
   *
   * 구 구현은 **단색 바닥 + 격자선 + 색 사각형 가구**였고, 그 위에 `주방`·`저장★ 침대`·
   * `지하실 (확장 예약)`·`평수 확장` 같은 **개발 메모가 글자로 박혀** 있었다(§8-9 위반 —
   * 확장 계획은 플레이어의 말이 아니다). 이제 재질을 도트로 그리고, 안내는 [F] 힌트가 맡는다.
   * 189차: 「가로로 누운 문」 그림을 걷어내고, 아래 벽을 터서 **현관 문턱 + 매트**를 깔았다.
   */
  /**
   * 방 — 363차: 1px 그림(바깥과 같은 입자). 캔버스에 한 번 칠해 텍스처 하나로 깐다(점 20만 개를 Graphics로 그리지 않는다).
   * 마루(널빤지 · 결 · 엇갈린 이음매) · 선 벽(회벽 · 징두리 판벽 · 몰딩) · 벽 밑 그림자 · 창 · 시계 판 · 벽 선반과 책 · 달력 · 어탁 액자 · 현관.
   */
  private drawRoom(): void {
    const W = ROOM_W * IT, H = ROOM_H * IT;
    const PAD = 20;                         // 액자(외벽) 두께
    const CW = W + PAD * 2, CH = H + PAD * 2 + 4;
    const key = `home_room_${CW}x${CH}`;
    if (this.textures.exists(key)) this.textures.remove(key);
    const tex = this.textures.createCanvas(key, CW, CH);
    if (!tex) return;
    const ctx = tex.getContext();
    const img = ctx.createImageData(CW, CH);
    const D = img.data;
    const put = (x: number, y: number, col: number, a = 1): void => {
      x = Math.round(x) + PAD; y = Math.round(y) + PAD;
      if (x < 0 || y < 0 || x >= CW || y >= CH) return;
      const i = (y * CW + x) * 4;
      const r = (col >> 16) & 255, g = (col >> 8) & 255, b = col & 255;
      if (a >= 1) { D[i] = r; D[i + 1] = g; D[i + 2] = b; D[i + 3] = 255; return; }
      D[i] = Math.round(D[i]! * (1 - a) + r * a); D[i + 1] = Math.round(D[i + 1]! * (1 - a) + g * a); D[i + 2] = Math.round(D[i + 2]! * (1 - a) + b * a);
      D[i + 3] = Math.max(D[i + 3]!, Math.round(a * 255));
    };
    const rect = (x: number, y: number, w: number, h: number, col: number, a = 1): void => {
      for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) put(x + xx, y + yy, col, a);
    };
    const hash = (x: number, y: number): number => {
      let n = (0x9e37 ^ Math.imul(x, 374761393) ^ Math.imul(y, 668265263)) >>> 0;
      n = Math.imul(n ^ (n >>> 13), 1274126177) >>> 0;
      return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
    };
    // ── 외벽(액자) ──
    rect(-PAD, -PAD, CW, CH - 4, 0x3a2718);
    rect(-PAD + 5, -PAD + 5, CW - 10, CH - 14, 0x4f3622);
    // ── 마루 ── 폭 16px(약 50cm) 널빤지 · 1px 결 · 널마다 엇갈린 이음매
    const PW = 16, PL = 72;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const plank = Math.floor(x / PW);
      const base = plank % 3 === 0 ? 0xb88a45 : plank % 3 === 1 ? 0xb08240 : 0xb48643;
      const grain = hash(x + plank * 97, Math.floor(y / 3));
      put(x, y, grain < 0.1 ? 0xa0742f : grain > 0.93 ? 0xc79a52 : base);
    }
    for (let p = 0; p * PW < W; p++) {
      for (let y = 0; y < H; y++) put(p * PW, y, 0x8f6628, 0.75);
      const off = Math.floor(hash(p, 7) * PL);
      for (let y = off; y < H; y += PL) for (let x = 1; x < PW; x++) put(p * PW + x, y, 0x8f6628, 0.55);
    }
    // ── 선 벽 ── 위는 회벽 · 아래 14px는 징두리 판벽 · 몰딩 · 벽 밑 그림자
    for (let y = 0; y < WALL_H; y++) for (let x = 0; x < W; x++) {
      const wain = y >= WALL_H - 14;
      put(x, y, wain ? (x % 6 === 0 ? 0x5e3e22 : x % 6 === 1 ? 0x86603a : 0x7a5330) : (hash(x, y + 999) > 0.95 ? 0xdcc9a8 : hash(x, y + 333) < 0.04 ? 0xc8b28e : 0xd2bd9a));
    }
    for (let x = 0; x < W; x++) { put(x, WALL_H - 15, 0x8a6138); put(x, WALL_H - 14, 0x5a3c22); put(x, WALL_H, 0x3a2718, 0.45); put(x, WALL_H + 1, 0x3a2718, 0.25); }
    for (let x = 0; x < W; x++) put(x, 0, 0x5a3c22);                                             // 천장 몰딩
    // ── 창 ── 창틀 · 유리(하늘) · 가운데 문살. 창으로 드는 빛은 `HomeAmbience`가 그린다
    const wn = ROOM_WIN;
    rect(wn.x - 2, wn.y - 2, wn.w + 4, wn.h + 4, 0x5a3c22);
    for (let y = 0; y < wn.h; y++) for (let x = 0; x < wn.w; x++) put(wn.x + x, wn.y + y, hash(x, y) > 0.86 ? 0xcfe8f5 : y < wn.h * 0.4 ? 0xb8dcef : 0xaed4ea);
    for (let y = 0; y < wn.h; y++) { put(wn.x + wn.w / 2, wn.y + y, 0x5a3c22); put(wn.x + wn.w / 2 + 1, wn.y + y, 0x6a4728); }
    for (let x = 0; x < wn.w; x++) put(wn.x + x, wn.y + wn.h + 2, 0x8a6138);                      // 창턱
    // ── 벽시계 판 ── 바늘은 실제 시각대로 `drawClockHands`
    const ck = ROOM_CLOCK;
    for (let y = -ck.r - 2; y <= ck.r + 2; y++) for (let x = -ck.r - 2; x <= ck.r + 2; x++) {
      const d = Math.hypot(x, y);
      if (d <= ck.r + 1.5) put(ck.x + x, ck.y + y, d > ck.r - 0.5 ? 0x3a2718 : 0xf2e2b8);
    }
    for (let a = 0; a < 12; a++) put(ck.x + Math.round(Math.cos(a * Math.PI / 6) * (ck.r - 2)), ck.y + Math.round(Math.sin(a * Math.PI / 6) * (ck.r - 2)), 0x3a2718);
    // ── 벽 선반 + 책 ──
    const bk = WALL_DECOR.find((d) => d.id === 'books')!;
    const sx = Math.round(bk.x0 * IT), sw = Math.round((bk.x1 - bk.x0) * IT);
    for (let x = 0; x < sw; x++) { put(sx + x, ROOM_BOOKS_Y, 0x8a6138); put(sx + x, ROOM_BOOKS_Y + 1, 0x5a3c22); put(sx + x, ROOM_BOOKS_Y + 2, 0x3a2718, 0.4); }
    const books = [0xb04a3a, 0x3a6ea5, 0x3f9e63, 0xc2913a, 0x8a5aa8, 0x6a8a9a, 0xd9cdb4];
    let bx = sx + 3;
    books.forEach((col, i) => {
      const bw = 5 + (i % 2), bh = 13 + (i % 3) * 3;
      for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) put(bx + x, ROOM_BOOKS_Y - bh + y, y === 0 ? 0xf2ead8 : x === bw - 1 ? (col & 0xfefefe) >> 1 : col);
      put(bx + 1, ROOM_BOOKS_Y - bh + 4, 0xf2ead8, 0.7);
      bx += bw + 1;
    });
    // ── 달력 ── 붉은 머리띠 · 날짜 칸 · 오늘
    const cal = this.wallRect('calendar');
    const cx0 = cal.x - OX, cy0 = cal.y - OY;
    for (let y = 0; y < cal.height; y++) for (let x = 0; x < cal.width; x++) {
      put(cx0 + x, cy0 + y, y < 6 ? 0xb04a3a : (x === 0 || x === cal.width - 1 || y === cal.height - 1) ? 0xc8bca0 : 0xf4ead2);
    }
    put(cx0 + cal.width / 2, cy0 - 1, 0x3a2718);
    const today = Number(kstParts().d);
    for (let k = 0; k < 28; k++) put(cx0 + 3 + (k % 7) * 2.6, cy0 + 9 + Math.floor(k / 7) * 4, k + 1 === Math.min(28, today) ? 0xd03a2a : 0x8a7a64);
    // ── 어탁 액자 ── 나무 테 + 한지(먹으로 뜬 고기는 `drawFishPrintInk`)
    const fp = this.wallRect('fishprint');
    const fx0 = fp.x - OX, fy0 = fp.y - OY;
    for (let y = 0; y < fp.height; y++) for (let x = 0; x < fp.width; x++) {
      const edge = x < 2 || x >= fp.width - 2 || y < 2 || y >= fp.height - 2;
      put(fx0 + x, fy0 + y, edge ? ((x + y) % 4 === 0 ? 0x4a3018 : 0x5a3c22) : (hash(x, y + 77) > 0.9 ? 0xe6dcc4 : 0xf2ead8));
    }
    put(fx0 + fp.width - 5, fy0 + fp.height - 5, 0xb03a2a); put(fx0 + fp.width - 4, fy0 + fp.height - 5, 0xb03a2a);
    // ── 현관 ── 문턱 · 바깥 돌계단 · 문설주 · 매트
    const mx = DOOR_MAT.tx * IT, my = DOOR_MAT.ty * IT, mw = DOOR_MAT.fw * IT;
    for (let y = 0; y < PAD; y++) for (let x = 0; x < mw; x++) put(mx + x, H + y, y < 3 ? 0x2a1a0e : y === 9 ? 0x9a927c : y === 15 ? 0x847c68 : hash(x, y + 400) > 0.85 ? 0xc9c2b0 : 0xb5ad98);
    for (let y = -4; y < PAD; y++) { put(mx - 1, H + y, 0x2a1a0e); put(mx + mw, H + y, 0x2a1a0e); }
    for (let y = 0; y < IT * 1.2; y++) for (let x = 0; x < mw; x++) put(mx + x, H - y, 0xfff3c4, 0.06);    // 열린 문으로 드는 빛
    for (let y = 4; y < IT - 3; y++) for (let x = 4; x < mw - 4; x++) {
      const edge = x < 7 || x > mw - 8 || y < 7 || y > IT - 6;
      put(mx + x, my + y, edge ? 0x6e2f22 : ((x >> 1) + (y >> 1)) % 3 === 0 ? 0xa8563a : 0x96492f);
    }
    for (let x = 6; x < mw - 6; x += 3) { put(mx + x, my + 3, 0xd8c8a0); put(mx + x, my + IT - 3, 0xd8c8a0); }   // 술
    ctx.putImageData(img, 0, 0);
    tex.refresh();
    this.add.image(OX - PAD, OY - PAD, key).setOrigin(0, 0).setDepth(1);
  }

  /** 벽시계 바늘 — 실제 한국 시각을 따른다 (30초마다 다시 그린다) */
  private drawClockHands(): void {
    const g = this.clockG;
    if (!g) return;
    g.clear();
    const cx = OX + ROOM_CLOCK.x, cy = OY + ROOM_CLOCK.y;
    const p = kstParts();
    const h = (Number(p.hh) % 12) + Number(p.mi) / 60, m = Number(p.mi);
    const hand = (ang: number, len: number, col: number): void => {
      g.fillStyle(col, 1);
      for (let t = 0; t <= len; t += 0.7) g.fillRect(Math.round(cx + Math.sin(ang) * t), Math.round(cy - Math.cos(ang) * t), 1, 1);
    };
    hand((h / 12) * Math.PI * 2, 4, 0x3a2718);
    hand((m / 60) * Math.PI * 2, 7, 0x5a3c22);
    g.fillStyle(0xb04a3a, 1); g.fillRect(cx, cy, 1, 1);
  }

  /** 어탁 — 지금까지 낚은 가장 큰 고기를 먹빛 실루엣으로 액자 속 한지에 얹는다 (190차) */
  private drawFishPrintInk(): void {
    // 307차 — 남의 집이면 그 집 주인이 낚은 가장 큰 고기(집주인이 올린 모습)
    const fp = GameState.visitView?.interior?.fishPrint;
    const mine = [...GameState.player.caughtFishHistory].sort((a, b) => b.lengthCm - a.lengthCm)[0];
    const best = this.visit ? (fp ? { fishSpeciesId: fp.speciesId, lengthCm: fp.lengthCm } : undefined) : mine;
    if (!best) return;
    const key = resolveFishTexture(best.fishSpeciesId, best.lengthCm, 'M');
    if (!key || !this.textures.exists(key)) return;
    const r = this.wallRect('fishprint');
    const img = this.add.image(r.centerX - 2, r.centerY, key).setTintFill(0x1e1e24).setAlpha(0.85).setDepth(2);
    const src = this.textures.get(key).getSourceImage() as HTMLImageElement;
    const sc = Math.min((r.width - 14) / src.width, (r.height - 10) / src.height);
    img.setDisplaySize(src.width * sc, src.height * sc);
  }

  /** 가구 depth — 러그는 바닥, 나머지는 바닥선(y)으로 캐릭터와 앞뒤를 가린다 */
  private furnDepth(f: FurnInstance): number {
    if (FURN_DEFS[f.kind].floor) return 6;
    const { h } = footprint(f.kind, f.dir);
    return 20 + (OY + (f.ty + h) * IT - 9) * 0.001;
  }

  /**
   * 가구 — 인스턴스마다 Graphics 하나(189차 — 옮기고 돌리려면 따로 그려야 한다).
   * 라벨 글자는 없다 — 무엇인지는 그림이 말하고, 무엇을 할 수 있는지는 [F] 힌트가 말한다.
   */
  private buildFurniture(hideId: string | null): void {
    for (const v of this.furnViews.values()) v.destroy();
    this.furnViews.clear();
    for (const s of this.tankSwim) s.img.destroy();
    this.tankSwim = [];
    for (const f of this.hs.placed) {
      if (f.id === hideId) continue;
      // 190차 — 화분 목마름 · 스탠드 켜짐은 개체마다 다르다 · 363차 — 3D로 구운 그림(`addFurnitureArt`)
      const g = addFurnitureArt(this, f.kind, f.dir, { plantDry: this.hs.plantDry(f.id), lampOn: this.hs.isLampOn(f.id), ...this.vaseArt(f), ...this.petFurnArt(f) });
      g.setPosition(OX + f.tx * IT, OY + f.ty * IT).setDepth(this.furnDepth(f));
      this.furnViews.set(f.id, g);
      if (f.kind === 'aquarium') this.buildTankFish(f);
    }
    this.ambience?.refreshLights();
  }

  /** 수조 속 고기 — 유리 안에서 좌우로 헤엄친다 (190차 · 274차 세로 수조는 위아래로) */
  private buildTankFish(f: FurnInstance): void {
    const { w, h } = footprint(f.kind, f.dir);
    const vertical = f.dir === 'left' || f.dir === 'right';
    const x0 = OX + f.tx * IT, y0 = OY + f.ty * IT;
    this.hs.tank(f.id).forEach((fish, i) => {
      const key = tankFishTexture(fish, this);
      if (!key || !this.textures.exists(key)) return;
      const len = Phaser.Math.Clamp(5 + fish.lengthCm * 0.25, 6, 13);   // 363차 — 수조 1.2m에 맞춘 크기
      const fit = fitFishTexture(this.textures, key, len, 999);
      const v = (i % 2 ? -1 : 1) * (0.01 + (i % 3) * 0.004);
      let img: Phaser.GameObjects.Image;
      let a0: number, a1: number;
      if (vertical) {
        // 위에서 보는 물낯(위 끝 ~ 앞 유리면) 안 — 가운데 줄 근처에서 위아래로
        // 363차 — 구운 세로 수조의 물낯(칸 중심 기준 위로 0.94 × 32px)
        a0 = y0 + (h * IT) / 2 - 46; a1 = y0 + (h * IT) / 2 - 12;
        const cx = x0 + (w * IT) / 2 + (((i * 7) % 5) - 2);
        img = this.add.image(cx, a0 + 8 + ((i * 23) % Math.max(1, a1 - a0 - 16)), fit.key).setAngle(v > 0 ? 90 : -90);
      } else {
        a0 = x0 + (w * IT) / 2 - 16; a1 = x0 + (w * IT) / 2 + 16;
        const top = y0 - 6, bottom = y0 + 4;
        img = this.add.image(a0 + 12 + ((i * 23) % (a1 - a0 - 24)), top + ((i * 7) % Math.max(1, bottom - top)), fit.key);
      }
      img.setDisplaySize(len, Math.max(4, fit.h)).setDepth(this.furnDepth(f) + 0.0001);
      this.tankSwim.push({ img, a0, a1, v, base: vertical ? img.x : img.y, ph: i * 1.3, vertical });
    });
  }

  private animateTanks(delta: number): void {
    for (const s of this.tankSwim) {
      const half = s.img.displayWidth / 2;
      s.ph += delta / 700;
      if (s.vertical) {
        let ny = s.img.y + s.v * delta;
        if (ny - half < s.a0 || ny + half > s.a1) { s.v = -s.v; ny = s.img.y + s.v * delta; }
        s.img.setPosition(s.base + Math.sin(s.ph) * 2, ny).setAngle(s.v > 0 ? 90 : -90);
      } else {
        let nx = s.img.x + s.v * delta;
        if (nx - half < s.a0 || nx + half > s.a1) { s.v = -s.v; nx = s.img.x + s.v * delta; }
        s.img.setPosition(nx, s.base + Math.sin(s.ph) * 2).setFlipX(s.v < 0);
      }
    }
    // 이따금 공기 방울
    this.bubbleAcc += delta;
    if (this.bubbleAcc < 900) return;
    this.bubbleAcc = 0;
    for (const f of this.hs.placed) {
      if (f.kind !== 'aquarium') continue;
      const { w, h } = footprint(f.kind, f.dir);
      const depth = this.furnDepth(f) + 0.0002;
      if (f.dir === 'left' || f.dir === 'right') {
        // 274차 — 세로 수조: 앞 유리면 안에서 짧게 오른다
        const by0 = OY + f.ty * IT + (h * IT) / 2 - 12;
        const b = this.add.rectangle(OX + f.tx * IT + (w * IT) / 2 - 3 + Math.random() * 6, by0, 1, 1, 0xe8f6ff, 0.9).setDepth(depth);
        this.tweens.add({ targets: b, y: by0 - 20, alpha: 0.2, duration: 900, onComplete: () => b.destroy() });
        continue;
      }
      const bx = OX + f.tx * IT + (w * IT) / 2 - 14 + Math.random() * 28;
      const b = this.add.rectangle(bx, OY + f.ty * IT + 5, 1, 1, 0xe8f6ff, 0.9).setDepth(depth);
      this.tweens.add({ targets: b, y: OY + f.ty * IT - 7, alpha: 0.2, duration: 1400, onComplete: () => b.destroy() });
    }
  }

  /**
   * 253차 — 창밖 날씨(홈타운 · 창 그림과 같은 값)를 벽 너머 소리로 — 비 · 바람 · 천둥이 먹먹하게 들린다.
   * 홈타운은 관측이 없어 날씨 종류로 굵기를 가늠한다(`weatherSoundFrom`).
   */
  private syncWeatherSound(): void {
    const kind = this.ambience?.weather ?? 'clear';
    setAmbience({ sea: INDOOR_SEA, ...weatherSoundFrom(kind), indoor: true });
  }

  /** 지금 켜져 있는 불빛 — 스탠드(따뜻한 노랑) · 수조(푸른빛) */
  private litSources(): AmbienceLight[] {
    const out: AmbienceLight[] = [];
    for (const f of this.hs.placed) {
      if (f.kind === 'stand' && this.hs.isLampOn(f.id)) {
        out.push({ x: OX + f.tx * IT + IT / 2, y: OY + f.ty * IT - 9, r: 150, color: 0xffd98a });
      } else if (f.kind === 'aquarium') {
        const { w, h } = footprint(f.kind, f.dir);
        // 274차 — 세로 수조는 물낯 한가운데에서 빛난다
        const vertical = f.dir === 'left' || f.dir === 'right';
        out.push({ x: OX + (f.tx + w / 2) * IT, y: OY + f.ty * IT + (vertical ? (h * IT) / 2 - 28 : -2), r: 64, color: 0x5ab8ff });
      }
    }
    return out;
  }

  /** 그 칸을 지날 수 없는가 (고양이 길찾기 — 가구 칸) */
  private cellBlocked(c: number, r: number): boolean {
    if (c < 0 || c >= ROOM_W || r < FLOOR_TOP || r >= ROOM_H) return true;
    return this.hs.placed.some((f) => {
      if (!FURN_DEFS[f.kind].collides) return false;
      const { w, h } = footprint(f.kind, f.dir);
      return c >= f.tx && c < f.tx + w && r >= f.ty && r < f.ty + h;
    });
  }

  // ── 가구 배치 (189차) ─────────────────────────────────

  private buildDecorButton(): void {
    const w = 150, h = 34;
    // 198차 — 화면 오른쪽 끝(GAME_WIDTH 기준)이 아니라 **방 액자 오른쪽 위**에 앵커한다.
    //   구 좌표는 필드 HUD의 미니맵 아래쪽을 덮었다(사용자 지적). 놓은 뒤 HUD 예약 영역과 겹치는지 확인한다.
    const { x, y } = this.decorButtonSpot(w, h);
    const c = this.add.container(x, y).setDepth(70);
    const bg = this.add.graphics();
    const paint = (hover: boolean): void => {
      bg.clear();
      bg.fillStyle(hover ? 0x1d3a56 : 0x14283c, 0.95); bg.fillRoundedRect(0, 0, w, h, 6);
      bg.lineStyle(1.5, 0xffd257, hover ? 1 : 0.7); bg.strokeRoundedRect(0, 0, w, h, 6);
    };
    paint(false);
    const t = this.add.text(w / 2, h / 2, '가구 배치', { fontFamily: FONT, fontSize: '14px', color: '#ffe9b0', fontStyle: 'bold' }).setOrigin(0.5);
    const hit = this.add.rectangle(0, 0, w, h, 0xffffff, 0.001).setOrigin(0, 0).setInteractive({ useHandCursor: true });
    hit.on('pointerover', () => paint(true));
    hit.on('pointerout', () => paint(false));
    hit.on('pointerdown', () => this.openDecor());
    c.add([bg, t, hit]);
    this.decorBtn = c;
  }

  /** [가구 배치] 자리 — 방 액자 오른쪽 위 바깥 → 막히면 왼쪽 위 바깥 (HUD 예약 영역을 피한다) */
  private decorButtonSpot(w: number, h: number): { x: number; y: number } {
    const reserved = fieldReserved(this);
    const frameTop = OY - 20, frameRight = OX + ROOM_W * IT + 20, frameLeft = OX - 20;
    const cands = [
      new Phaser.Geom.Rectangle(frameRight - w, frameTop - 8 - h, w, h),
      new Phaser.Geom.Rectangle(frameLeft, frameTop - 8 - h, w, h),
    ];
    const pick = cands.find((r) => overlapsReserved(r, reserved).length === 0) ?? cands[0];
    assertClear('home.decorButton', pick, reserved);
    return { x: pick.x, y: pick.y };
  }

  /** 배치 모드 — 서 있을 때 · 창이 다 닫혔을 때만 */
  openDecor(): void {
    if (this.visit || this.decor || prologueRunning() || this.leaving) return;
    if (this.tourPanel || this.popups.length || this.fridgePanel || this.cookPanel || this.menu || this.seat) return;
    if (GuideTour.active && GuideTour.blocksKey('KeyF')) return;
    this.hintText.setVisible(false);
    this.decorBtn?.setVisible(false);
    for (const p of this.pets) p.setHidden(true);   // 190차 — 배치 중에는 반려동물이 비킨다(칸이 가려지지 않게)
    this.decor = new HomeDecorMode(this, {
      ox: OX, oy: OY,
      redraw: (hideId) => this.buildFurniture(hideId),
      playerTile: () => ({ x: (this.px - OX) / IT, y: (this.py - OY) / IT }),
      artState: () => ({ plantDry: false, lampOn: false }),
      onExit: () => {
        this.decor = undefined;
        this.buildFurniture(null);
        for (const p of this.pets) { p.setHidden(false); p.relocateIfBlocked(); }
        this.refreshDecorButton();
        restoreHandCursor(this);
      },
    });
    this.ambience?.refreshLights();
  }

  // ── 이동/충돌 (간이 AABB — 물리 미사용) ──────────────

  update(_t: number, delta: number): void {
    LedgerStore.playTick(delta);   // 211차 — 하루 기록 놀던 시간
    // 213차 — 자는 중: 잠 막대만 흐르고 다른 건 멈춘다(창밖 날씨 · 불빛은 계속)
    if (this.sleepState) { this.stepSleep(delta); this.ambience?.update(delta); return; }
    GameState.noteAwake(delta);   // 213차 — 잠 가부(깨어 논 시간)
    this.pumpVisit(delta);   // 307차 — 집 구경(손님: 끝나면 밖으로 · 새 모습 / 집주인: 청 묻기 · 모습 올리기)
    if (this.leaving) return;
    this.reportRoomPos();   // 308차 — 내 방 안 자리를 알린다(앉아 있거나 창이 열려 있어도)
    this.syncRoomPeers(delta);   // 308차 — 같은 집 안의 다른 사람을 그린다
    if (this.menu) this.paintMenu();   // 219차 — 가이드 단계가 바뀌면 막힌 고를 거리 색도 따라 바뀐다
    // 222차 — 제작 큐(벽시계). 집 안에서는 손이 늘 비어 있다.
    this.craftAcc += delta;
    if (this.craftAcc >= 250) { this.craftAcc = 0; this.pumpCrafting(); }
    this.consignAcc += delta;   // 213차 — 맡겨 둔 위판 정산(회차가 열렸으면)
    if (this.consignAcc >= 1000) { this.consignAcc = 0; this.settleConsignments(); }
    pumpTitleBanners(this);   // 203차 — 숨은 업적 달성 배너(고양이 집사 …)
    pumpTideFlow(this, { toastY: 60 });   // 204차 — 「물때 감각」
    pumpMillReady(this, { toastY: 84 });   // 285차 — 방앗간 「다 됐다」
    this.updateHomeTitle();
    // 154차 — 집 주방 화구는 wall-clock으로 계속 끓는다(패널이 닫혀 있어도). 1초마다 동기화.
    this.cookSyncAcc += delta;
    if (this.cookSyncAcc >= 1000) { this.cookSyncAcc = 0; CookingStore.syncAll(); }
    // 188차 — 프롤로그 동기화(1초) · 「지금 할 일」 짚기
    this.syncAcc += delta;
    if (this.syncAcc >= 1000) { this.syncAcc = 0; syncPrologue(); this.refreshDecorButton(); }
    this.clockAcc += delta;
    if (this.clockAcc >= 30000) { this.clockAcc = 0; this.drawClockHands(); }
    this.coach?.update(this.coachStage(), this.coachBlocked());
    // 190차 — 창밖 비·눈 · 불빛 · 수조 · 고양이는 앉아 있거나 창이 열려 있어도 흐른다
    this.ambience?.update(delta);
    this.animateTanks(delta);
    if (!this.decor) for (const p of this.pets) p.update(delta);
    // 364차 — 반려동물 스탯(켜 둔 동안 · 하는 일대로) · 햇빛 칸
    this.petTickAcc += delta;
    if (this.petTickAcc >= 2000) {
      this.petTickAcc = 0;
      if (!this.visit) this.hs.settlePets(Date.now(), (st) => this.pets.find((p) => p.breed().species === PET_BREEDS[st.breedId].species)?.activity() ?? 'rest');
      this.drawSunPatch();
      this.drawMess();
      this.refreshPetFurn();
    }
    if (this.seat) {   // 앉아 있는 동안은 자세만 지킨다(텍스처가 바뀌면 자르기가 풀릴 수 있다)
      this.applySeatPose();
      this.hintText.setVisible(false);
      return;
    }
    const tourBlocks = !!GuideTour.active && GuideTour.blocksKey('ArrowUp');
    if (this.menu || this.fridgePanel || this.cookPanel || this.tourPanel || this.popups.length || this.decor || this.leaving || tourBlocks || this.pauseMenu) {
      this.charSprite.update(delta, false);
      this.hintText.setVisible(false);
      return;
    }
    // 144차 — Shift 홀드 달리기(실내는 12x10칸이라 피로 드레인 없이 조작감만 통일)
    // 324차 — 집 안에서도 짐 무게가 걸음을 늦춘다(70kg을 넘으면 제자리)
    const enc = GameState.encumbrance;
    const running = !!this.cursors.shift?.isDown && enc.canRun;
    const spd = 0.13 * delta * (running ? 1 + (TUNING.vitals.runSpeedMult - 1) * enc.runBonus : 1) * enc.moveMult;
    let dx = 0, dy = 0;
    if (this.cursors.left.isDown) { dx = -spd; this.facing = 'left'; }
    else if (this.cursors.right.isDown) { dx = spd; this.facing = 'right'; }
    if (this.cursors.up.isDown) { dy = -spd; this.facing = 'up'; }
    else if (this.cursors.down.isDown) { dy = spd; this.facing = 'down'; }
    if (dx !== 0 && dy !== 0) { dx *= 0.707; dy *= 0.707; }

    const ox = this.px, oy = this.py;
    if (!this.collides(this.px + dx, this.py)) this.px += dx;
    if (!this.collides(this.px, this.py + dy)) this.py += dy;
    const moved = Math.hypot(this.px - ox, this.py - oy);
    this.walked += moved;
    if (running && moved > 0) this.ranMs += delta;

    this.charSprite.image.setPosition(this.px, this.py + this.charSprite.footPad).setDepth(20 + this.py * 0.001);
    this.playerShadow.setPosition(this.px, this.py);
    this.charSprite.setDir(this.facing);
    this.charSprite.setFacing8(dx, dy);   // 351차 — 복셀 8방향
    this.charSprite.update(delta, dx !== 0 || dy !== 0, running ? TUNING.vitals.runSpeedMult : 1);
    // 189차 — 현관 매트를 밟고 아래로 걸어 나가면 밖이다(들어오자마자 다시 나가지 않게 0.5초 유예)
    if (this.cursors.down.isDown && this.onMatEdge() && this.time.now - this.enteredAt > 500) {
      if (!this.prologueHoldsDoor()) { this.exitToField(); return; }
      this.py -= 6;   // 매트 끝에서 한 발 물린다(메시지가 매 프레임 다시 뜨지 않게)
    }
    this.updateProximity();
  }

  /** 매트 아래 끝에 닿았는가 */
  private onMatEdge(): boolean {
    const c = (this.px - OX) / IT;
    return c >= DOOR_MAT.tx && c <= DOOR_MAT.tx + DOOR_MAT.fw && this.py >= OY + ROOM_H * IT - 10;
  }

  private collides(px: number, py: number): boolean {
    // 방 경계 (상단 벽 밴드 아래부터. py = 발밑)
    if (px < OX + 8 || px > OX + ROOM_W * IT - 8) return true;
    if (py < OY + FLOOR_TOP * IT || py > OY + ROOM_H * IT - 4) return true;
    // 가구 AABB (발밑 기준 — 발이 가구 앞면에 닿으면 정지)
    for (const f of this.hs.placed) {
      if (!FURN_DEFS[f.kind].collides) continue;
      const { w: fw, h: fh } = footprint(f.kind, f.dir);
      const x = OX + f.tx * IT, y = OY + f.ty * IT, w = fw * IT, h = fh * IT;
      if (px > x - 6 && px < x + w + 6 && py > y + 3 && py < y + h + 6) return true;   // 363차 — 칸 32px · 3D 앞면
    }
    return false;
  }

  /** 머리 위 [F] 문구 */
  private hintOf(t: NearTarget): string {
    if (t.kind === 'cat') { const pp = this.pets[t.i]; const st = pp ? this.petState(pp) : null; return `[F] ${st?.name || '반려동물'}`; }
    if (t.kind === 'wall') return WALL_LABEL[t.id];
    if (t.kind === 'mess') return this.hs.care.accidents[t.i]?.mouse ? '[F] 쥐 치우기' : '[F] 치우기';
    if (t.action === 'lamp') return this.hs.isLampOn(t.f.id) ? '[F] 스탠드 끄기' : '[F] 스탠드 켜기';
    return ACTION_LABEL[t.action];
  }

  /** 이 가구가 **지금** 받을 수 있는 [F] 행동 (없으면 null — 그 가구 앞에는 아무것도 뜨지 않는다) */
  private actionOf(f: FurnInstance): FurnAction | null {
    const a = FURN_DEFS[f.kind].action;
    if (!a) return null;
    if (this.visit) return a === 'sofa' || a === 'chair' ? a : null;   // 307차 — 남의 집은 앉기만(보관함 · 침대 · 부엌 · 불 · 수조 · 화분 전부 막힘)
    if (a === 'plant') return this.holdingCan() ? 'plant' : null;
    if (a === 'father_box') return GameState.getFlag('prologue.box') ? null : 'father_box';
    return a;
  }

  private holdingCan(): boolean {
    return InventoryStore.getHandEquipped('R')?.tool === 'watering_can' || InventoryStore.getHandEquipped('L')?.tool === 'watering_can';
  }

  /**
   * 발밑에서 닿는 것 가운데 가장 가까운 것.
   * 275차 — 가구는 **쓰는 쪽(바라보는 쪽)**에 섰을 때만 닿는다(`useSideOf` · `useReach` — 사용자 「가구는 바라보는 쪽에서만 쓰게 해줘」).
   *   옆 · 뒤에서 닿는 거리면 `nearWrong`에 남겨 [F]를 눌렀을 때 「냉장고 앞으로 돌아가자」를 띄운다.
   */
  private updateProximity(): void {
    let best: NearTarget | null = null;
    let bestD = REACH_PX;
    // 219차 — 가이드 단계가 허용하지 않는 대상은 뒤로 미룬다(허용 대상이 닿으면 그것이 먼저).
    //   닿는 것이 막힌 대상뿐이면 [F]를 눌렀을 때 말풍선이 흔들려 지금 할 일을 다시 짚는다.
    let blocked: NearTarget | null = null;
    let blockedD = REACH_PX;
    let wrong: FurnInstance | null = null;
    let wrongD = REACH_PX;
    const consider = (t: NearTarget, d: number): boolean => {
      if (!GuideTour.allows(this.nearActionId(t))) {
        if (d < blockedD) { blockedD = d; blocked = t; }
        return false;
      }
      return true;
    };
    const layout = this.hs.placed;
    const lx = this.px - OX, ly = this.py - OY;
    for (const f of layout) {
      const action = this.actionOf(f);
      if (!action) continue;
      const side = useSideOf(f, layout);
      if (!side) continue;
      const d = useReach(f, side, lx, ly);
      if (d === Infinity) {
        const around = useReach(f, 'any', lx, ly);
        if (around < wrongD) { wrongD = around; wrong = f; }
        continue;
      }
      if (d < bestD && consider({ kind: 'furn', f, action }, d)) { bestD = d; best = { kind: 'furn', f, action }; }
    }
    // 190차 — 벽 장식: 바로 아래 바닥(벽에 붙어 선 자리)에서
    const fromWall = this.py - (OY + FLOOR_TOP * IT);
    if (fromWall < REACH_PX && !this.visit) {   // 307차 — 남의 집 책장 · 달력은 보기만
      for (const d of WALL_DECOR) {
        const dx = Math.max(OX + d.x0 * IT - this.px, 0, this.px - (OX + d.x1 * IT));
        if (dx > 10) continue;
        const dd = dx + fromWall;
        if (dd < bestD && consider({ kind: 'wall', id: d.id }, dd)) { bestD = dd; best = { kind: 'wall', id: d.id }; }
      }
    }
    // 365차 — 바닥에 실수한 자리
    if (!this.visit) this.hs.care.accidents.forEach((a, i) => {
      const d = Math.hypot(OX + (a.c + 0.5) * IT - this.px, OY + (a.r + 0.6) * IT - this.py);
      if (d < 30 && d < bestD && consider({ kind: 'mess', i }, d)) { best = { kind: 'mess', i }; bestD = d; }
    });
    // 190차 — 고양이: 발치에 있으면 가구보다 먼저
    if (!this.visit) this.pets.forEach((p, i) => {   // 307차 — 남의 집 반려동물은 지켜보기만 · 364차 둘까지
      const d = Math.hypot(p.x - this.px, p.y - this.py);
      if (d < 28 && d - 9 < bestD && consider({ kind: 'cat', i }, d - 9)) { best = { kind: 'cat', i }; bestD = d - 9; }
    });
    this.near = best;
    this.nearBlocked = best ? null : blocked;
    this.nearWrong = best || blocked ? null : wrong;
    if (best) {
      // 204차 — 머리 위 타이틀이 있으면 그 위로 비켜 선다
      const lift = this.homeTitle?.visible ? this.homeTitle.height + 2 : 0;
      this.hintText.setText(this.hintOf(best)).setPosition(this.px, this.py - this.charSprite.bodyHeight - 10 - lift).setVisible(true);
    } else {
      this.hintText.setVisible(false);
    }
  }

  /** 219차 — 가이드 단계 허용 판정에 쓰는 행동 id (가구 = 행동 이름 · 고양이 · 벽 장식) */
  private nearActionId(t: NearTarget): string {
    if (t.kind === 'cat') return 'cat';
    if (t.kind === 'wall') return 'wall';
    if (t.kind === 'mess') return 'mess';
    return t.action;
  }

  /** 219차 — 닿는 것이 가이드가 막은 대상뿐일 때(그것에 [F]를 누르면 말풍선이 흔들린다) */
  private nearBlocked: NearTarget | null = null;
  /** 275차 — 옆 · 뒤에서 닿는 가구(쓰는 쪽이 아니다) — [F]를 누르면 어디로 돌아가야 하는지 알려 준다 */
  private nearWrong: FurnInstance | null = null;

  private tryInteract(): void {
    if (this.menu || this.fridgePanel || this.cookPanel || this.decor) return;
    if (!this.near) {
      if (this.nearBlocked) GuideTour.nudge();
      else if (this.nearWrong) this.flashWrongSide(this.nearWrong);
      return;
    }
    const t = this.near;
    if (!GuideTour.allows(this.nearActionId(t))) { GuideTour.nudge(); return; }
    if (t.kind === 'cat') { this.openCatMenu(t.i); return; }
    if (t.kind === 'wall') { this.useWall(t.id); return; }
    if (t.kind === 'mess') { this.cleanMess(t.i); return; }
    const { f, action } = t;
    switch (action) {
      case 'lamp': this.toggleLamp(f); break;
      case 'radio': this.playRadio(f); break;
      case 'aquarium': this.openAquarium(f); break;
      case 'bed': this.openBedMenu(); break;
      case 'fridge': this.openFridge(); break;
      case 'cook': this.openCook(); break;
      case 'sofa':
      case 'chair': this.sitOn(f); break;
      case 'wardrobe': this.openStorage('wardrobe'); break;
      case 'shelf': this.openStorage('shelf'); break;
      case 'plant': this.waterPlant(f); break;
      case 'vase': this.useVase(f); break;
      case 'father_box': this.openFatherBox(); break;
      case 'grow': this.openGrow(); break;
      case 'pet_bowl': this.useBowl(); break;
      case 'water_bowl': this.useWaterBowl(); break;
      case 'toilet': this.useToilet(f); break;
    }
  }

  /** 235차 — 집 안 선반 텃밭(시루 · 수경 재배기). 설비는 집에 놓인 가구로 정한다 */
  private openGrow(): void {
    if (this.popups.some((e) => e.panel instanceof FarmPanel)) return;
    const fac: FarmFacility[] = [];
    for (const f of this.hs.placed) {
      if (f.kind === 'sprout_jar') fac.push('sproutJar');
      if (f.kind === 'hydro_rack') fac.push('hydroRack');
    }
    FarmStore.setIndoorFacilities(fac);
    this.openPopup((close) => new FarmPanel(this, GAME_WIDTH / 2 - 390, 50, {
      plotId: INDOOR_PLOT, onClose: close,
      onChanged: () => this.events.emit('inventory-changed'),
      confirm: (msg, yes, labels) => {
        this.openPopup((c2) => new ConfirmDialog(this, msg, () => { c2(); yes(); }, c2, labels));
      },
      openPopup: (build) => { this.openPopup(build); },   // 238차 — 가식 작업 장면
    }));
  }

  // ── 확장 패널 (189차) — 침대 메뉴 · 앉은 자리 고를 거리 ──

  /** 캐릭터 옆에 붙는 작은 고를 거리 창. ↑↓ · Enter/F · 마우스로 고르고 ESC는 `onCancel` */
  private openMenu(kind: OpenMenu['kind'], title: string, items: MenuItem[], onCancel: () => void): void {
    this.closeMenu();
    const w = 190, rowH = 32, headH = 28;
    const h = headH + items.length * rowH + 8;
    let x = this.px + 30, y = this.py - this.charSprite.bodyHeight - 6;
    if (x + w > GAME_WIDTH - 8) x = this.px - 30 - w;
    y = Phaser.Math.Clamp(y, 8, GAME_HEIGHT - h - 8);
    const c = this.add.container(x, y).setDepth(100);
    const bg = this.add.graphics();
    bg.fillStyle(0x0a1628, 0.96); bg.fillRoundedRect(0, 0, w, h, 7);
    bg.lineStyle(2, 0x2a5a8a, 1); bg.strokeRoundedRect(0, 0, w, h, 7);
    c.add(bg);
    c.add(this.add.text(12, headH / 2 + 2, title, { fontFamily: FONT, fontSize: '13px', color: '#ffe28a', fontStyle: 'bold' }).setOrigin(0, 0.5));
    const rows: Phaser.GameObjects.Graphics[] = [];
    const labels: Phaser.GameObjects.Text[] = [];
    items.forEach((it, i) => {
      const ry = headH + i * rowH;
      const rg = this.add.graphics();
      const t = this.add.text(18, ry + rowH / 2, it.label, {
        fontFamily: FONT, fontSize: '14px', color: it.color ?? '#e8f2fa', fontStyle: 'bold',
      }).setOrigin(0, 0.5);
      const hit = this.add.rectangle(6, ry + 2, w - 12, rowH - 4, 0xffffff, 0.001).setOrigin(0, 0).setInteractive({ useHandCursor: true });
      hit.on('pointerover', () => { if (this.menu) { this.menu.sel = i; this.paintMenu(); } });
      hit.on('pointerdown', () => this.runMenuItem(it));
      rows.push(rg);
      labels.push(t);
      c.add([rg, t, hit]);
    });
    this.menu = { kind, c, items, rows, labels, sel: 0, onCancel };
    this.paintMenu();
  }

  /** 219차 — 가이드 단계가 막은 고를 거리는 흐리게 · 고르면 말풍선이 흔들린다 */
  private runMenuItem(it: MenuItem): void {
    if (it.action && !GuideTour.allows(it.action)) { GuideTour.nudge(); return; }
    it.run();
  }

  private paintMenu(): void {
    const m = this.menu;
    if (!m) return;
    // 219차 — 가이드가 막은 항목에는 커서를 두지 않는다(첫 허용 항목으로)
    const okAt = (i: number): boolean => { const it = m.items[i]; return !!it && (!it.action || GuideTour.allows(it.action)); };
    if (!okAt(m.sel)) { const j = m.items.findIndex((_, i) => okAt(i)); if (j >= 0) m.sel = j; }
    m.labels?.forEach((t, i) => {
      const it = m.items[i];
      const ok = !it?.action || GuideTour.allows(it.action);
      t.setColor(ok ? (it?.color ?? '#e8f2fa') : '#56677a');
    });
    const w = 190, rowH = 32, headH = 28;
    m.rows.forEach((g, i) => {
      g.clear();
      if (i !== m.sel) return;
      g.fillStyle(0x1d3a56, 1); g.fillRoundedRect(6, headH + i * rowH + 2, w - 12, rowH - 4, 5);
      g.lineStyle(1.5, 0xffd257, 0.9); g.strokeRoundedRect(6, headH + i * rowH + 2, w - 12, rowH - 4, 5);
    });
  }

  private closeMenu(): void {
    this.menu?.c.destroy();
    this.menu = undefined;
    restoreHandCursor(this);
  }

  /** 고를 거리 창 영역 (가이드 하이라이트용) */
  private menuRect(): Phaser.Geom.Rectangle | null {
    const m = this.menu;
    if (!m) return null;
    const b = m.c.getBounds();
    return new Phaser.Geom.Rectangle(b.x - 4, b.y - 4, b.width + 8, b.height + 8);
  }

  // ── 앉기 (189차) ─────────────────────────────────────

  /** 204차 — 머리 위 타이틀: 단 것이 바뀌면 글자를, 매 프레임 자리만 */
  private updateHomeTitle(): void {
    const def = TitleStore.equippedDef();
    if (!def || !this.charSprite) { this.homeTitle?.setVisible(false); this.homeTitleKey = ''; return; }
    if (!this.homeTitle || !this.homeTitle.active) {
      this.homeTitle = this.add.text(0, 0, '', titleTagStyle()).setOrigin(0.5, 1);
      this.homeTitleKey = '';
    }
    if (this.homeTitleKey !== def.id) {
      this.homeTitleKey = def.id;
      this.homeTitle.setText(def.nameKo).setColor(TITLE_RARITY_COLOR[def.rarity]);
    }
    const img = this.charSprite.image;
    // 앉으면 다리를 잘라 그림이 내려가므로 이미지 위쪽 기준으로 붙인다
    const top = img.y - img.displayHeight * img.originY;
    this.homeTitle.setVisible(img.visible).setPosition(img.x, top - 2).setDepth(img.depth + 0.0007);
  }

  private sitOn(f: FurnInstance): void {
    const seats = seatsOf(f.kind, f.dir).map((s) => ({ ...s, sx: OX + f.tx * IT + s.x, sy: OY + f.ty * IT + s.y }));
    if (!seats.length) return;
    seats.sort((a, b) => Math.hypot(a.sx - this.px, a.sy - this.py) - Math.hypot(b.sx - this.px, b.sy - this.py));
    const s = seats[0]!;
    this.seat = { f, sx: s.sx, sy: s.sy, behind: s.behind, standX: this.px, standY: this.py };
    this.facing = f.dir;
    this.charSprite.update(0, false);
    this.charSprite.setDir(f.dir);
    this.playerShadow.setVisible(false);
    this.hintText.setVisible(false);
    this.applySeatPose();
    this.satCount++;
    // 190차 — 식탁 앞 의자면 「식사하기」(허기 +25%) · 라디오 곁 소파면 「라디오 듣기」
    // 307차 — 남의 집에서는 앉았다 일어서기만(쉬기 · 라디오 · 식사는 내 집에서)
    const atTable = !this.visit && f.kind === 'chair' && this.chairAtTable(f);
    GameState.mealAtTable = atTable;
    const radio = !this.visit && f.kind === 'sofa' ? this.radioNear(f) : undefined;
    const items: MenuItem[] = [];
    if (f.kind === 'sofa' && !this.visit) items.push({ label: '휴식하기', color: '#9fd0e4', run: () => this.restOnSofa(), action: 'rest' });
    if (radio) items.push({ label: '라디오 듣기', color: '#ffd9a0', run: () => this.playRadio(radio), action: 'radio' });
    if (atTable) items.push({ label: '식사하기', color: '#ffd9a0', run: () => this.openMealBag(), action: 'meal' });
    items.push({ label: '일어나기', run: () => this.standUp(), action: 'stand' });
    this.openMenu('seat', FURN_DEFS[f.kind].nameKo, items, () => this.standUp());
    // 정이 든 고양이는 소파에 앉으면 곁으로 온다
    if (f.kind === 'sofa') for (const p of this.pets) { const st = this.petState(p); if (st && st.stats.affection >= 30 && !p.hungry()) p.comeSitNear(s.sx, s.sy); }
  }

  /** 앉은 자세 — 엉덩이를 좌석에 맞추고 다리를 잘라 낸다(가구가 가린 것으로 읽힌다) */
  private applySeatPose(): void {
    const s = this.seat;
    if (!s) return;
    this.charSprite.setPose(CHAR_SIT);
    const img = this.charSprite.image;
    const fh = img.frame.height;
    img.setCrop(0, 0, img.frame.width, SEAT_ROWS);
    img.setPosition(s.sx, s.sy + (fh - SEAT_ROWS));
    img.setDepth(this.furnDepth(s.f) + (s.behind ? -0.0005 : 0.0005));
  }

  private standUp(): void {
    const s = this.seat;
    if (!s) return;
    this.seat = null;
    GameState.mealAtTable = false;
    this.closeMenu();
    this.px = s.standX; this.py = s.standY;
    this.charSprite.setPose(null);
    this.charSprite.image.setCrop();
    this.charSprite.image.setPosition(this.px, this.py + this.charSprite.footPad).setDepth(20 + this.py * 0.001);
    this.playerShadow.setPosition(this.px, this.py).setVisible(true);
    this.stoodCount++;
  }

  /**
   * 소파에서 잠깐 쉬기 — 피로가 최대치의 35%만큼 풀린다. 다만 소파로는 35% 아래까지는 못 내려간다
   * (개운하게 다 풀리는 건 침대 몫 — 침대처럼 하루를 넘기거나 병을 고치지도 않는다).
   */
  private restOnSofa(): void {
    const v = GameState.vitals;
    const max = Math.max(1, v.maxFatigue);
    const before = v.fatigue;
    const floor = (max * SOFA_REST_FLOOR_PCT) / 100;
    if (before <= floor + 0.5) { this.flash('지금은 그다지 피곤하지 않다.'); return; }
    // 365차 — 반려동물이 곁에 와 있으면 더 잘 쉰다(정 100 = +25%)
    const near = this.pets.map((p) => ({ p, st: this.petState(p) })).filter(({ p, st }) => !!st && Math.hypot(p.x - this.px, p.y - this.py) < IT * 2.2);
    const petMul = near.length ? Math.max(...near.map(({ st }) => petRestRecoveryMult(st!.stats.affection))) : 1;
    const after = Math.max(floor, before - (max * SOFA_REST_PCT * petMul) / 100);
    GameState.applyIntake(0, 0, 0, before - after);   // 양수 = 피로 감소
    GameState.markDirty();
    // 잠깐 눈을 감았다 뜨는 연출 (결과는 이미 반영됐다 — 연출이 돌지 않는 환경에서도 같다)
    const dim = this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x000000, 1).setOrigin(0, 0).setDepth(95).setAlpha(0);
    this.tweens.add({ targets: dim, alpha: 0.55, duration: 450, yoyo: true, hold: 350, onComplete: () => dim.destroy() });
    this.flash(`소파에서 잠깐 눈을 붙였다 — 피로 ${Math.round((before / max) * 100)}% → ${Math.round((after / max) * 100)}%`);
  }

  /** 이 의자가 식탁을 바라보고 붙어 있는가 (275차 — 판정은 `chairFacesTable` 하나 · 쓰는 쪽 판정과 같다) */
  private chairAtTable(f: FurnInstance): boolean {
    return chairFacesTable(f, this.hs.placed);
  }

  /**
   * 275차 — 옆 · 뒤에서 [F]를 눌렀을 때. 쓰는 쪽에 설 자리가 있으면 「냉장고 앞으로 돌아가자.」,
   * 벽이나 다른 가구가 쓰는 쪽을 다 막았으면(275차 전에 돌려 둔 배치) 돌려 놓으라고 한다.
   */
  private flashWrongSide(f: FurnInstance): void {
    const layout = this.hs.placed;
    const side = useSideOf(f, layout);
    if (!side || side === 'any') return;
    const name = FURN_DEFS[f.kind].nameKo;
    const word = USE_SIDE_WORD[useSideWord(f, side)];
    this.flash(useSideOpen(f, side, layout)
      ? `${name} ${word.to} 돌아가자.`
      : `${name} ${word.subj} 막혀 있다. 가구 배치에서 돌려 놓아야겠다.`);
  }

  /** 소파 곁(몇 칸 안)의 라디오 */
  private radioNear(sofa: FurnInstance): FurnInstance | undefined {
    const sw = footprint(sofa.kind, sofa.dir);
    const cx = sofa.tx + sw.w / 2, cy = sofa.ty + sw.h / 2;
    return this.hs.placed.find((o) => o.kind === 'radio' && Math.hypot(o.tx + 0.5 - cx, o.ty + 0.5 - cy) <= RADIO_REACH_TILES);
  }

  /** 식탁에서 「식사하기」 — 가방을 음식 칸으로 펼친다 */
  private openMealBag(): void {
    if (!this.invPanel) this.toggleInventory();
    this.invPanel?.showTab('food');
  }

  // ── 스탠드 · 라디오 · 수조 (190차) ───────────────────

  private toggleLamp(f: FurnInstance): void {
    this.hs.toggleLamp(f.id);
    playSfx('toggle_on');
    GameState.markDirty();
    this.buildFurniture(null);   // 갓 그림 + 불빛(refreshLights)
  }

  /** 라디오 방송 — 아나운서의 말을 한 단락씩 타이핑. 처음 들으면 주인공의 혼잣말이 하나 따라온다 */
  private playRadio(src: FurnInstance): void {
    if (this.tourPanel) return;
    this.hintText.setVisible(false);
    const lines = buildRadioBroadcast(getLocale() === 'en' ? 'en' : 'ko', new Date(), StoryStore.currentChapter());   // 292차 — 열린 바다만
    this.startRadioWaves(src);
    const panel = new MonologuePanel(this, lines, () => {
      panel.destroy();
      this.tourPanel = undefined;
      this.radioWaves?.remove(); this.radioWaves = undefined;
      if (!GameState.getFlag('home.radioHeard')) {
        GameState.setFlag('home.radioHeard');
        GameState.markDirty();
        const after = new MonologuePanel(this, ['아버지가 늘 틀어 놓던 그 목소리다. 물때 이름을 따라 외우던 게 생각난다.'], () => {
          after.destroy(); this.tourPanel = undefined;
        });
        this.add.existing(after);
        this.tourPanel = after;
      }
    }, '라디오', { portraitKey: ensureFurnitureIcon(this, 'radio'), name: '라디오' });
    this.add.existing(panel);
    this.tourPanel = panel;
  }

  /** 방송 중 — 라디오에서 소리 물결이 피어오른다 */
  private startRadioWaves(src: FurnInstance): void {
    this.radioWaves?.remove();
    // 363 — 원탁 위 라디오의 안테나 끝(원탁 윗면 18 + 안테나 17 → 화면 위 33px)
    const x = OX + src.tx * IT + 24, y = OY + src.ty * IT + IT / 2 - 33;
    this.radioWaves = this.time.addEvent({
      delay: 650, loop: true, callback: () => {
        const g = this.add.graphics().setDepth(31);
        g.fillStyle(0xfff3c4, 0.9);
        for (let a = -50; a <= 50; a += 25) {
          const r = 5;
          g.fillRect(Math.round(Math.sin((a * Math.PI) / 180) * r), -Math.round(Math.cos((a * Math.PI) / 180) * r), 1, 1);
        }
        g.setPosition(x, y);
        this.tweens.add({ targets: g, y: y - 14, scale: 2, alpha: 0, duration: 1200, onComplete: () => g.destroy() });
      },
    });
  }

  private openAquarium(f: FurnInstance): void {
    if (this.popups.some((e) => e.panel instanceof AquariumPanel)) return;
    this.openPopup((close) => new AquariumPanel(this, f.id, GAME_WIDTH / 2 - 340, 60, close, () => this.buildFurniture(null)));
  }

  // ── 고양이 (190차) ───────────────────────────────────

  private petState(p: HomePet): PetState | null {
    return p.breed().species === 'cat' ? this.hs.pets.cat : this.hs.pets.dog;
  }

  /** 365차 — 가방에서 이 아이에게 손으로 줄 수 있는 것 후보(먹이 · 간식 · 생선밥 · 손질 부산물 — 못 주는 것도 골라 보면 까닭을 말한다) */
  private feedCandidates(sp: PetSpecies): InvItem[] {
    const out: InvItem[] = [];
    for (const it of InventoryStore.items) {
      if (it.qty <= 0 || it.condition === 'spoiled') continue;
      const pf = !!it.petFood && (!it.petSpecies || it.petSpecies === sp);
      const byp = !!it.byproductKind || it.subCategory === '부산물' || it.id.startsWith('inv_nakaochi_') || it.id.startsWith('inv_byp_chiai_');
      if (pf || byp) out.push(it);
    }
    // 먹이 → 날로 줄 수 있는 살 → 그 밖(말리는 것)
    const rank = (it: InvItem): number => (it.petFood ? 0 : petFoodVerdict(it, sp).ok ? 1 : 2);
    return out.sort((a, b) => rank(a) - rank(b)).slice(0, 7);
  }

  private hasTool(tool: NonNullable<InvItem['petTool']>): boolean {
    return InventoryStore.items.some((i) => i.petTool === tool && i.qty > 0);
  }
  private supplyItem(kind: NonNullable<InvItem['petSupply']>): InvItem | undefined {
    return InventoryStore.items.find((i) => i.petSupply === kind && i.qty > 0);
  }
  private treatItem(sp: PetSpecies): InvItem | undefined {
    return InventoryStore.items.find((i) => i.petFood === 'treat' && (!i.petSpecies || i.petSpecies === sp) && i.qty > 0);
  }

  /**
   * 365차 — 반려동물 메뉴: 쓰다듬기 · 밥 주기 · 놀아주기 · 빗질 · 목욕 · 발톱 깎기 · 훈련 · 이름 짓기.
   * 도구가 없는 일은 줄에 올리지 않는다(빗 · 발톱깎이 · 샴푸 · 장난감 · 간식 — 생활용품점 사이소).
   */
  private openCatMenu(i: number): void {
    const p = this.pets[i];
    const st = p ? this.petState(p) : null;
    if (!p || !st) return;
    p.attend();
    const sp = PET_BREEDS[st.breedId].species;
    const items: MenuItem[] = [{ label: '쓰다듬기', color: '#ffb0c4', run: () => this.petCat(p, st), action: 'cat' }];
    // 366차 — 처방받은 약(하루 한 번)
    if (canGiveMed(st, Date.now())) items.push({ label: '약 먹이기', color: '#ff9a9a', run: () => this.giveMed(p, st), action: 'cat' });
    if (this.feedCandidates(sp).length) items.push({ label: '밥 주기', color: '#ffd9a0', run: () => this.openFeedMenu(p, st), action: 'cat' });
    if (this.hasTool(sp === 'cat' ? 'wand' : 'ball')) items.push({ label: '놀아주기', color: '#a8e0ff', run: () => this.startPlay(p, st), action: 'cat' });
    if (this.hasTool('brush')) items.push({ label: '빗질', color: '#e8d8a8', run: () => this.startGroom(p, st, 'brush'), action: 'cat' });
    if (this.supplyItem('shampoo')) items.push({ label: '목욕', color: '#9fe8d8', run: () => this.startGroom(p, st, 'bath'), action: 'cat' });
    if (this.hasTool('clipper')) items.push({ label: '발톱 깎기', color: '#f0c0a0', run: () => this.startGroom(p, st, 'nails'), action: 'cat' });
    if (this.treatItem(sp)) items.push({ label: '훈련', color: '#c8f0a0', run: () => this.openTrainMenu(p, st), action: 'cat' });
    // 368차 — 산책(강아지 · 목줄)
    if (!this.visit && sp === 'dog') items.push({ label: '산책 가자', color: '#c8e8a0', run: () => this.startWalk(p, st), action: 'cat' });
    // 366차 — 이동장(병원 · 맡기기에 데려갈 때)
    if (!this.visit && InventoryStore.items.some((i) => i.petCarrier && i.qty > 0)) {
      items.push({ label: '이동장에 넣기', color: '#9ad0f0', run: () => this.putPetInCarrier(p, st), action: 'cat' });
    }
    items.push({ label: '이름 짓기', color: '#ffe9a8', run: () => this.renamePet(st), action: 'cat' });
    items.push({ label: '그만두기', color: '#8faabf', run: () => this.closeMenu() });
    this.openMenu('cat', st.name || PET_BREEDS[st.breedId].nameKo, items, () => this.closeMenu());
  }

  /** 366차 — 처방받은 약을 하루 한 번 먹인다 */
  private giveMed(p: HomePet, st: PetState): void {
    this.closeMenu();
    const cured = givePetMed(st, Date.now());
    p.perform('sit', 1800, cured ? 2 : 0);
    playSfx('panel_open', { gain: 0.4, pitch: 1.3 });
    GameState.markDirty();
    this.flash(cured ? `${st.name}${particle(st.name, '이', '가')} 다 나았다.` : `약을 먹였다. ${st.sick?.medsLeft ?? 0}번 남았다.`);
  }

  /** 368차 — 목줄을 채운다 · 문을 나서면 함께 걷는다(집에는 없다) */
  private startWalk(p: HomePet, st: PetState, gear?: PetWalkGear): void {
    this.closeMenu();
    // 368(2) 하네스가 가방에 있으면 무엇을 채울지 고른다(몸집에 맞지 않는 것은 그렇다고만)
    if (gear === undefined) {
      const owned = HARNESS_SHAPES.filter((sh) => HARNESS_SIZES.some((sz) => (InventoryStore.find(harnessItemId(sh, sz))?.qty ?? 0) > 0));
      if (owned.length) {
        const items: MenuItem[] = [{ label: '목줄만', color: '#c8e8a0', run: () => this.startWalk(p, st, 'collar'), action: 'cat' }];
        for (const sh of owned) {
          const fit = !!this.hs.fittingHarness(sh);
          items.push(fit
            ? { label: HARNESS_SHAPE_KO[sh], color: '#c8e8a0', run: () => this.startWalk(p, st, sh), action: 'cat' }
            : { label: `${HARNESS_SHAPE_KO[sh]} (안 맞음)`, color: '#8a96a0', run: () => { this.closeMenu(); p.shy(); this.flash('몸집에 안 맞는다.'); } });
        }
        items.push({ label: '그만두기', color: '#8faabf', run: () => this.closeMenu() });
        this.openMenu('cat', '무엇을 채울까', items, () => this.closeMenu());
        return;
      }
      gear = 'collar';
    }
    const r = this.hs.startWalk(Date.now(), gear);
    if (!r.ok) { p.shy(); this.flash(r.why ?? '나갈 수 없다.'); return; }
    const i = this.pets.indexOf(p);
    if (i >= 0) { this.pets.splice(i, 1); p.destroy(); }
    GameState.markDirty();
    playSfx('dog_yip', { gain: 0.5 });
    this.flash(`${st.name}${particle(st.name, '이', '가')} 꼬리를 흔들며 문 앞에서 기다린다.`);
  }

  /** 366차 — 이동장에 넣는다 · 집을 나서면 들고 나간다(무게도 짐에 든다) */
  private putPetInCarrier(p: HomePet, st: PetState): void {
    this.closeMenu();
    const sp = PET_BREEDS[st.breedId].species;
    const r = this.hs.putInCarrier(sp);
    if (!r.ok) { p.shy(); this.flash(r.why ?? '넣을 수 없다.'); return; }
    const i = this.pets.indexOf(p);
    if (i >= 0) { this.pets.splice(i, 1); p.destroy(); }
    GameState.markDirty();
    GameState.refreshCarryWeight();
    playSfx('door_close', { gain: 0.5, pitch: 1.6 });
    this.flash(`${st.name}${particle(st.name, '을', '를')} 이동장에 넣었다.`);
  }

  /** 밥 주기 — 가방에서 고른다 */
  private openFeedMenu(p: HomePet, st: PetState): void {
    const sp = PET_BREEDS[st.breedId].species;
    const items: MenuItem[] = this.feedCandidates(sp).map((it) => ({
      label: it.name.length > 11 ? it.name.slice(0, 10) + '…' : it.name,
      color: it.petFood || petFoodVerdict(it, sp).ok ? '#ffd9a0' : '#8faabf',
      run: () => this.feedCat(p, st, it),
      action: 'cat',
    }));
    items.push({ label: '그만두기', color: '#8faabf', run: () => this.closeMenu() });
    this.openMenu('cat', '밥 주기', items, () => this.closeMenu());
  }

  /** 훈련 — 간식을 들고 명령 */
  private openTrainMenu(p: HomePet, st: PetState): void {
    const sp = PET_BREEDS[st.breedId].species;
    const word: Record<PetCommand, string> = { sit: '앉아', paw: '손', wait: '기다려', come: '이리 와' };
    const items: MenuItem[] = petCommandsOf(sp).map((cmd) => ({ label: word[cmd], color: '#c8f0a0', run: () => this.trainCmd(p, st, cmd), action: 'cat' }));
    items.push({ label: '그만두기', color: '#8faabf', run: () => this.closeMenu() });
    this.openMenu('cat', '훈련', items, () => this.closeMenu());
  }

  /** 364차 — 이름 짓기(한글 IME) */
  private renamePet(st: PetState): void {
    this.closeMenu();
    this.openPopup((close) => new NameDialog(this, '이름 짓기', st.name, (name) => {
      st.name = name;
      GameState.markDirty();
      close();
      this.flash(`이제부터 「${name}」(이)다.`);
    }, close));
  }

  private petCat(p: HomePet, st: PetState): void {
    this.closeMenu();
    const now = Date.now();
    const cat = PET_BREEDS[st.breedId].species === 'cat';
    if (now - st.lastPetMs > 3000 && cat) TitleStore.bump('catPet');   // 203차 — 「고양이 집사」(연타는 3초에 한 번)
    petPetting(st, now);
    p.petReact();
    const v = GameState.vitals;
    if (now - st.lastCalmMs > CAT_CALM_GAP_MS && v.fatigue > 0.5) {
      st.lastCalmMs = now;
      GameState.applyIntake(0, 0, 0, Math.min(v.fatigue, (Math.max(1, v.maxFatigue) * CAT_CALM_PCT) / 100));
      this.flash(cat ? `${st.name}${particle(st.name, '을', '를')} 쓰다듬었다. 골골거리는 소리에 마음이 조금 풀린다.` : `${st.name}${particle(st.name, '이', '가')} 꼬리를 흔들며 손을 핥는다. 마음이 조금 풀린다.`);
    } else {
      this.flash(cat ? `${st.name}${particle(st.name, '이', '가')} 눈을 가늘게 뜨고 골골거린다.` : `${st.name}${particle(st.name, '이', '가')} 배를 보이며 벌렁 눕는다.`);
    }
    GameState.markDirty();
  }

  /**
   * 365차 — 손으로 밥 주기. 판정은 core `petFoodVerdict`(날것은 고양이만 · 뼈 · 내장 · 두족류는 말린다 · 머리 · 껍질은 익혀서).
   * 사료는 한 끼 g만큼 봉지에서 덜고, 날것은 배탈 확률이 조금 있다.
   */
  private feedCat(p: HomePet, st: PetState, item: InvItem): void {
    this.closeMenu();
    const now = Date.now();
    const sp = PET_BREEDS[st.breedId].species;
    const v = petFoodVerdict(item, sp);
    if (!v.ok) { p.shy(); this.flash(v.whyKo ?? '이건 줄 수 없다.'); return; }
    if (petFull(st) && v.kind !== 'treat') {
      p.refuseReact();
      this.flash('배가 부른 모양이다. 냄새만 맡고 돌아앉는다.');
      return;
    }
    let gain = PET_FOOD_FULL[v.kind ?? 'wet'] ?? 30;
    let frac = 1;
    if (v.kind === 'kibble') {
      const meal = petMealGramsOf(st, now);
      const got = this.usePack(item.id, meal);
      if (got <= 0) return;
      gain = kibbleFullGain(got, meal); frac = got / meal;
    } else if (!InventoryStore.removeQty(item.id, 1)) return;
    const overfull = st.stats.full > 75 && v.kind !== 'treat';   // 366 — 배부른데 또 먹이면 탈이 날 수 있다
    feedPet(st, gain, now, !!v.liked);
    if (v.kind !== 'treat') toiletAfterMeal(this.hs.care.toilets[sp], frac, now);
    // 366차 — 날것 · 오래된 것 · 과식은 배탈(PET_RAW_TUMMY_CHANCE = 날것 몫)
    const stale = item.condition === 'bad' || item.condition === 'thawed';
    if (!st.sick && Math.random() < tummyChanceOfMeal({ raw: v.raw, stale, overfull })) st.sick = { kind: 'tummy', sinceMs: now };
    KarmaStore.add('cat_fed');   // 356 C
    p.eatReact();
    GameState.markDirty();
    this.events.emit('inventory-changed');
    this.flash(`${st.name}${particle(st.name, '이', '가')} ${item.name}${particle(item.name, '을', '를')} 맛있게 먹는다.`);
  }

  // ── 365차 — 놀이 · 털 손질 · 훈련 ─────────────────────

  private startPlay(p: HomePet, st: PetState): void {
    this.closeMenu();
    if (!petCanPlay(st)) { p.shy(); this.flash(st.sick ? '속이 안 좋은지 꼼짝을 안 한다.' : '지쳐서 눈만 끔뻑인다.'); return; }
    this.openPopup((close) => new PetPlayPanel(this, st, (score) => {
      playWithPet(st, score, Date.now());
      p.perform(score >= 0.7 ? (p.cat ? 'stretch' : 'beg') : 'sit', 2500, score >= 0.7 ? 3 : 1);
      GameState.markDirty();
    }, close));
  }

  private startGroom(p: HomePet, st: PetState, kind: GroomKind): void {
    this.closeMenu();
    if (kind === 'bath') {
      const sh = this.supplyItem('shampoo');
      if (!sh) return;
      this.usePack(sh.id, 1);
      this.events.emit('inventory-changed');
    }
    this.openPopup((close) => new PetGroomPanel(this, st, kind, (q, hurts) => {
      groomPet(st, kind, q, Date.now(), hurts);
      if (hurts) p.shy(); else p.perform('sit', 2500, q >= 0.7 ? 2 : 0);
      GameState.markDirty();
    }, close));
  }

  private trainCmd(p: HomePet, st: PetState, cmd: PetCommand): void {
    this.closeMenu();
    const sp = PET_BREEDS[st.breedId].species;
    const treat = this.treatItem(sp);
    if (!treat) return;
    const now = Date.now();
    const r = trainPet(st, cmd, now);
    if (r.treatUsed) { InventoryStore.removeQty(treat.id, 1); this.events.emit('inventory-changed'); }
    if (r.obeyed) {
      p.perform(cmd === 'paw' ? 'beg' : cmd === 'wait' ? 'lie' : 'sit', 2600, r.gain > 0 ? 2 : 1);
      this.flash(r.gain > 0 ? `${st.name}${particle(st.name, '이', '가')} 해냈다. 간식을 줬다.` : `${st.name}${particle(st.name, '이', '가')} 해냈다. 오늘은 이만 쉬자.`);
    } else {
      p.shy();
      this.flash(r.tooMuch ? `${st.name}${particle(st.name, '이', '가')} 지겨워한다.` : `${st.name}${particle(st.name, '이', '가')} 딴청을 부린다.`);
    }
    if (petTrainGainsLeft(st, now) === 0 && r.gain > 0) this.time.delayedCall(1800, () => this.flash('오늘 연습은 충분하다.'));
    GameState.markDirty();
  }

  // ── 365차 — 밥그릇 · 물그릇 · 화장실 · 바닥 ─────────────

  /** 가구 앞(쓰는 쪽) 빈칸 — 반려동물이 그 앞에 와 앉는다 */
  private besideFurn(kind: FurnInstance['kind']): { c: number; r: number } | null {
    const f = this.hs.placed.find((x) => x.kind === kind);
    if (!f) return null;
    const { w, h } = footprint(f.kind, f.dir);
    const cand = [[f.tx, f.ty + h], [f.tx - 1, f.ty], [f.tx + w, f.ty], [f.tx, f.ty - 1]];
    for (const [c, r] of cand) if (r! >= FLOOR_TOP && r! < ROOM_H && c! >= 0 && c! < ROOM_W && !this.cellBlocked(c!, r!)) return { c: c!, r: r! };
    return FURN_DEFS[f.kind].collides ? null : { c: f.tx, r: f.ty };
  }

  /** 밥그릇 · 화장실 그림 상태 */
  private petFurnArt(f: FurnInstance): { bowlFull?: boolean; toiletDirty?: boolean } {
    if (f.kind === 'pet_bowl') return { bowlFull: !!(this.hs.care.bowls.cat || this.hs.care.bowls.dog) };
    if (f.kind === 'litter_box') return { toiletDirty: toiletLevel(this.hs.care.toilets.cat) >= 1 };
    if (f.kind === 'pad_tray') return { toiletDirty: toiletLevel(this.hs.care.toilets.dog) >= 1 };
    return {};
  }

  /** 그릇 · 화장실 그림이 바뀌었으면 가구를 다시 그린다 */
  private refreshPetFurn(): void {
    const c = this.hs.care;
    const sig = `${!!(c.bowls.cat || c.bowls.dog)}|${toiletLevel(c.toilets.cat) >= 1}|${toiletLevel(c.toilets.dog) >= 1}`;
    if (sig === this.petFurnSig) return;
    const first = !this.petFurnSig;
    this.petFurnSig = sig;
    if (!first && !this.decor) this.buildFurniture(null);
  }

  /** 바닥 실수 자리 */
  private drawMess(): void {
    const g = this.messG;
    if (!g) return;
    g.clear();
    for (const a of this.hs.care.accidents) {
      const x = OX + (a.c + 0.5) * IT, y = OY + (a.r + 0.62) * IT;
      if (a.mouse) {   // 쥐 — 회색 몸 · 분홍 귀 · 꼬리
        g.fillStyle(0x000000, 0.2).fillEllipse(x, y + 3, 14, 4);
        g.fillStyle(0x8a8088, 1).fillEllipse(x, y, 11, 6);
        g.fillStyle(0xe8a0a8, 1).fillCircle(x - 4, y - 3, 1.5);
        g.lineStyle(1, 0xb8aeb4, 1).lineBetween(x + 5, y + 1, x + 10, y + 3);
        continue;
      }
      g.fillStyle(a.sp === 'cat' ? 0x7a5a30 : 0xc8b040, 0.55).fillEllipse(x, y, 14, 7);
      g.fillStyle(a.sp === 'cat' ? 0x5a3a1a : 0xa89020, 0.6).fillEllipse(x - 2, y - 1, 6, 3);
    }
  }

  private cleanMess(i: number): void {
    const a = this.hs.care.accidents[i];
    this.hs.care.accidents.splice(i, 1);
    this.drawMess();
    GameState.markDirty();
    playSfx('farm_weed', { gain: 0.6 });
    if (a?.mouse) {
      const cat = this.hs.pets.cat;
      if (cat) cat.stats.affection = Math.min(100, cat.stats.affection + 1);
      this.flash('치웠다. 그래도 잘했다고 해 주자.');
    } else this.flash('닦아 냈다.');
  }

  /** 밥그릇 — 누구 것인지 고른 뒤(둘이면) 가방에서 담을 것을 고른다 */
  private useBowl(): void {
    const pets = this.hs.homePets();
    if (!pets.length) { this.flash('아직 밥을 줄 아이가 없다.'); return; }
    if (pets.length === 1) { this.openBowlFoods(PET_BREEDS[pets[0]!.breedId].species); return; }
    this.openMenu('cat', '밥그릇', [
      ...pets.map((st) => ({ label: st.name, color: '#ffd9a0', run: () => this.openBowlFoods(PET_BREEDS[st.breedId].species) })),
      { label: '그만두기', color: '#8faabf', run: () => this.closeMenu() },
    ], () => this.closeMenu());
  }

  private openBowlFoods(sp: PetSpecies): void {
    const st = this.hs.pets[sp];
    if (!st) return;
    const now = Date.now();
    const foods = InventoryStore.items.filter((i) => i.qty > 0 && (i.petFood === 'kibble' || i.petFood === 'wet' || i.petFood === 'fishmeal')
      && (!i.petSpecies || i.petSpecies === sp) && i.condition !== 'spoiled');
    const cur = this.hs.care.bowls[sp];
    if (!foods.length) {
      this.closeMenu();
      this.flash(cur ? `${cur.name}${particle(cur.name, '이', '가')} 아직 담겨 있다.` : '담을 밥이 없다.');
      return;
    }
    const items: MenuItem[] = foods.slice(0, 6).map((it) => ({
      label: it.petFood === 'kibble' ? `${it.name.replace(/ \(\d+kg\)/, '')} ${packLeftLabel(it)}` : it.name,
      color: '#ffd9a0',
      run: () => {
        this.closeMenu();
        const live = InventoryStore.find(it.id);
        if (!live) return;
        let amount = 1;
        const kind = live.petFood as 'kibble' | 'wet' | 'fishmeal';
        const itemId = live.id, itemName = live.name;
        if (kind === 'kibble') {
          amount = this.usePack(itemId, petMealGramsOf(st, now));
          if (amount <= 0) return;
        } else if (!InventoryStore.removeQty(live.id, 1)) return;
        const prev = this.hs.care.bowls[sp];
        this.hs.care.bowls[sp] = prev && prev.itemId === itemId && kind === 'kibble' ? { ...prev, amount: prev.amount + amount } : { itemId, name: itemName.replace(/ \(\d+kg\)/, ''), kind, amount };
        this.events.emit('inventory-changed');
        this.refreshPetFurn();
        GameState.markDirty();
        playSfx('panel_open', { gain: 0.5, pitch: 0.7 });
        this.flash(kind === 'kibble' ? `밥그릇에 ${amount}g 담았다.` : `${itemName}${particle(itemName, '을', '를')} 밥그릇에 담았다.`);
      },
    }));
    items.push({ label: '그만두기', color: '#8faabf', run: () => this.closeMenu() });
    this.openMenu('cat', `${st.name} 밥그릇`, items, () => this.closeMenu());
  }

  private useWaterBowl(): void {
    const first = this.hs.changeWater();
    GameState.markDirty();
    playSfx('farm_water', { gain: 0.7 });
    this.flash(first ? '물을 새로 갈아 줬다.' : '물은 오늘 이미 갈았다.');
  }

  /** 화장실 치우기 — 모래 · 패드가 다 떨어졌으면 가방에서 새것을 뜯는다 */
  private useToilet(f: FurnInstance): void {
    const sp: PetSpecies = f.kind === 'litter_box' ? 'cat' : 'dog';
    const t = this.hs.care.toilets[sp];
    if (toiletLevel(t) === 0) { this.flash('깨끗하다.'); return; }
    if (t.supplyLeft <= 0) {
      const sup = this.supplyItem(sp === 'cat' ? 'litter' : 'pad');
      if (!sup) { this.flash(sp === 'cat' ? '새 모래가 없다.' : '새 패드가 없다.'); return; }
      t.supplyLeft += this.usePack(sup.id, sup.packUses ?? PET_TOILET_SUPPLY_PER_PACK[sp]);
      this.events.emit('inventory-changed');
    }
    cleanToilet(t);
    this.refreshPetFurn();
    GameState.markDirty();
    playSfx('forage_dig', { gain: 0.6 });
    this.flash('깨끗이 치웠다.');
  }

  /**
   * 뜯어 쓰는 양 덜기 — 남은 양을 고치고 다 쓴 개수만큼 가방에서 뺀다(`removeQty` — 장부 · 칸 정리가 같이 돈다).
   * @returns 덜어 낸 양
   */
  private usePack(id: string, amount: number): number {
    const live = InventoryStore.find(id);
    if (!live) return 0;
    const before = live.qty;
    const got = takeFromPack(live, amount);
    const used = before - live.qty;
    live.qty = before;
    if (used > 0) InventoryStore.removeQty(id, used);
    return got;
  }

  /** 하네스용 — 남은 양 */
  devPackLeft(id: string): number { const it = InventoryStore.find(id); return it ? packRemaining(it) : 0; }

  // ── 반려동물의 자리(364차) ───────────────────────────

  /** 창 아래 바닥 칸 */
  private petWindowCell(): { c: number; r: number } | null {
    const c = Math.floor((ROOM_WIN.x + ROOM_WIN.w / 2) / IT);
    for (const r of [FLOOR_TOP, FLOOR_TOP + 1]) for (const dc of [0, -1, 1]) if (!this.cellBlocked(c + dc, r)) return { c: c + dc, r };
    return null;
  }

  /** 지금 햇빛이 드는 바닥 칸 — 맑은 낮(9 ~ 16시 반) 창 아래, 해를 따라 오전엔 오른쪽 · 오후엔 왼쪽으로 비스듬히 */
  private petSunCells(): { c: number; r: number }[] {
    const w = this.ambience?.weather ?? 'clear';
    if (w !== 'clear' && w !== 'partly') return [];
    const d = new Date(Date.now() + 9 * 3_600_000), h = d.getUTCHours() + d.getUTCMinutes() / 60;
    if (h < 9 || h >= 16.5) return [];
    const shift = Math.round((12.75 - h) * 0.7), sg = Math.sign(shift);
    const c0 = Math.floor(ROOM_WIN.x / IT), c1 = Math.floor((ROOM_WIN.x + ROOM_WIN.w - 1) / IT);
    const out: { c: number; r: number }[] = [];
    for (let k = 0; k < 3; k++) {
      const r = FLOOR_TOP + 1 + k, off = sg * Math.min(Math.abs(shift), k + 1);
      for (let c = c0 + off; c <= c1 + off; c++) if (c >= 0 && c < ROOM_W && !this.cellBlocked(c, r)) out.push({ c, r });
    }
    return out;
  }

  /** 햇빛 칸을 바닥에 옅게 */
  private drawSunPatch(): void {
    const g = this.sunG;
    if (!g) return;
    g.clear();
    g.fillStyle(0xffd890, 0.13);
    for (const { c, r } of this.petSunCells()) g.fillRect(OX + c * IT, OY + r * IT, IT, IT);
  }

  /** 숨을 곳 — 옷장 · 침대 옆 빈칸 */
  private petHideCell(): { c: number; r: number } | null {
    for (const kind of ['wardrobe', 'bed'] as const) {
      const f = this.hs.placed.find((x) => x.kind === kind);
      if (!f) continue;
      const { w, h } = footprint(f.kind, f.dir);
      for (let r = f.ty - 1; r <= f.ty + h; r++) for (let c = f.tx - 1; c <= f.tx + w; c++) {
        if (r >= FLOOR_TOP && r < ROOM_H && c >= 0 && c < ROOM_W && !this.cellBlocked(c, r)) return { c, r };
      }
    }
    return null;
  }

  /** 창밖 날씨 → 반려동물 날씨(소나기 = 천둥으로 본다) */
  private petWeather(): PetWeather {
    const w = this.ambience?.weather ?? 'clear';
    return w === 'shower' ? 'thunder' : w === 'rain' || w === 'sleet' ? 'rain' : w === 'snow' ? 'snow' : w === 'cloudy' || w === 'fog' ? 'cloudy' : 'clear';
  }

  // ── 벽 장식 (190차) ──────────────────────────────────

  private useWall(id: WallDecorId): void {
    this.hintText.setVisible(false);
    if (id === 'books') {
      this.openMenu('books', '책', [
        { label: '어류 도감', color: '#9fd0e4', run: () => this.openCodex() },
        { label: '물때표', color: '#9fd0e4', run: () => { this.closeMenu(); this.openPopup((close) => new TideTablePanel(this, GAME_WIDTH / 2 - 330, 70, close)); } },
        ...this.pressRows(),
        { label: '그만두기', color: '#8faabf', run: () => this.closeMenu() },
      ], () => this.closeMenu());
      return;
    }
    if (id === 'calendar') { this.openPopup((close) => new CalendarPanel(this, GAME_WIDTH / 2 - 320, 80, close)); return; }
    this.openPopup((close) => new FishRecordPanel(this, GAME_WIDTH / 2 - 280, 70, close));
  }

  /**
   * 356 C — 책 사이에 꽃 끼우기(압화). 가방의 시들지 않은 생화 한 송이 → 실제 하루 뒤 압화(`FloraStore.press`).
   * 다 마른 꽃이 있으면 「꺼내기」가 먼저 뜬다. 남의 집에서는 책장을 보기만 한다(`visit` — 벽 장식 판정에서 이미 막는다).
   */
  private pressRows(): { label: string; color: string; run: () => void }[] {
    const rows: { label: string; color: string; run: () => void }[] = [];
    const now = Date.now();
    const list = FloraStore.pressList();
    const ready = list.filter((p) => p.readyAt <= now).length;
    if (ready) {
      rows.push({ label: `누른 꽃 꺼내기 (${ready})`, color: '#F0A0C0', run: () => {
        const sps = FloraStore.takeReady(now);
        const back: string[] = [];
        for (const sp of sps) {
          const tpl = InventoryStore.seedTemplate(`pressed_${sp}`);
          if (!tpl || !InventoryStore.addItem(tpl, 1)) back.push(sp);
          else FloraStore.markPressed(sp);   // 도감 「들풀」 칸이 압화 그림으로
        }
        if (back.length) FloraStore.unTake(back, now);
        GameState.markDirty();
        this.closeMenu();
        this.events.emit('inventory-changed');
        this.flash(back.length ? '가방이 가득 찼습니다' : '잘 말랐다');
      } });
    }
    const pending = list.length - ready;
    if (pending) rows.push({ label: `마르는 중인 꽃 ${pending}`, color: '#8faabf', run: () => this.closeMenu() });
    const flowers = InventoryStore.items.filter((i) => i.subCategory === FLOWER_SUB && i.condition !== 'bad' && i.condition !== 'spoiled');
    if (flowers.length && list.length < PRESS_SLOTS) {
      rows.push({ label: '꽃을 책 사이에 끼우기', color: '#F0A0C0', run: () => {
        this.openMenu('books', '어느 꽃을', [
          ...flowers.slice(0, 8).map((it) => ({ label: it.name, color: '#F0A0C0', run: () => {
            const sp = it.id.split('#')[0]!;
            if (!InventoryStore.removeQty(it.id, 1) || !FloraStore.press(sp)) { this.closeMenu(); return; }
            playSfx('use_item');
            GameState.markDirty();
            this.closeMenu();
            this.events.emit('inventory-changed');
            this.flash(`${it.name} — 하루 뒤에 마른다`);
          } })),
          { label: '그만두기', color: '#8faabf', run: () => this.closeMenu() },
        ], () => this.closeMenu());
      } });
    }
    return rows;
  }

  /** 어류 도감 — 필드의 N과 같은 도감 씬을 띄운다(닫으면 이 방으로 돌아온다) */
  private openCodex(): void {
    this.closeMenu();
    this.scene.pause();
    this.scene.launch('AnglerLogScene', { returnScene: 'HomeInteriorScene' });
  }

  // ── 꽃병 (356 C) ─────────────────────────────────────

  /** 꽃병 그림 상태(꽃 색 · 시듦 · 꽃다발) */
  private vaseArt(f: FurnInstance): { vaseColor?: number; vaseWilted?: boolean; vaseBouquet?: boolean } {
    if (f.kind !== 'vase') return {};
    const v = this.hs.vaseOf(f.id);
    if (!v) return {};
    return { vaseColor: wildFlowerOf(v.sp)?.color ?? 0xf0a0c0, vaseWilted: this.hs.vaseAge(f.id) >= 0.66, vaseBouquet: v.bouquet };
  }

  /**
   * 꽃병 [F] — 비었으면 가방의 생화 · 꽃다발을 고른다(꽃병에서는 두 배 · 꽃다발은 세 배 오래 간다).
   * 꽂혀 있으면 「꽃 바꾸기」 · 시들었으면 「시든 꽃 치우기」. 꽃의 시계는 가방에서 흐른 만큼 이어 간다.
   */
  private useVase(f: FurnInstance): void {
    const v = this.hs.vaseOf(f.id);
    const age = this.hs.vaseAge(f.id);
    const candidates = InventoryStore.items.filter((i) => (i.subCategory === FLOWER_SUB || i.subCategory === BOUQUET_SUB) && i.condition !== 'spoiled');
    const putRows = candidates.slice(0, 7).map((it) => ({ label: it.name, color: '#F0A0C0', run: () => {
      const sp = it.id.split('#')[0]!.replace(/^bouquet_/, '');
      const since = it.conditionSinceMs ?? Date.now();
      const spent = Math.max(0, Date.now() - since);   // 가방에서 흐른 시간 — 꽃병 배율로 나눠 이어 간다
      if (!InventoryStore.removeQty(it.id, 1)) { this.closeMenu(); return; }
      const bouquet = it.subCategory === BOUQUET_SUB;
      this.hs.setVase(f.id, { sp, bouquet, sinceMs: Date.now() - spent * (bouquet ? 3 : 2) });
      playSfx('use_item');
      GameState.markDirty();
      this.closeMenu();
      this.events.emit('inventory-changed');
      this.buildFurniture(null);
      this.flash(`${it.name} — 꽃병에 꽂았다`);
    } }));
    const cancel = { label: '그만두기', color: '#8faabf', run: () => this.closeMenu() };
    if (v && age >= 1) {
      this.openMenu('books', '꽃병', [{ label: '시든 꽃 치우기', color: '#c8b48a', run: () => {
        this.hs.setVase(f.id, undefined); GameState.markDirty(); this.closeMenu(); this.buildFurniture(null); this.flash('말라 버린 꽃을 치웠다');
      } }, ...putRows, cancel], () => this.closeMenu());
      return;
    }
    if (!candidates.length) { this.flash(v ? '꽃이 꽂혀 있다' : '꽂을 꽃이 없다'); return; }
    this.openMenu('books', v ? '꽃 바꾸기' : '꽃병', [...putRows, cancel], () => this.closeMenu());
  }

  // ── 화분 (189차) ─────────────────────────────────────

  private waterPlant(f: FurnInstance): void {
    const wasDry = this.hs.plantDry(f.id);
    this.hs.waterPlant(f.id);
    if (wasDry) KarmaStore.add('home_care');   // 356 C — 목마른 화분에 물
    playSfx('farm_water');
    GameState.markDirty();
    this.buildFurniture(null);
    // 물방울 몇 점 — 화분 위에서 떨어진다
    const x0 = OX + f.tx * IT + IT / 2, y0 = OY + f.ty * IT + 8;
    for (let i = 0; i < 6; i++) {
      const d = this.add.rectangle(x0 - 8 + i * 3, y0 - 10 - (i % 3) * 6, 2, 4, 0x9fd0e8, 0.95).setDepth(60);
      this.tweens.add({ targets: d, y: y0 + 18, alpha: 0, duration: 420 + i * 40, onComplete: () => d.destroy() });
    }
    this.flash(wasDry ? '화분에 물을 줬다. 처졌던 잎이 다시 고개를 든다.' : '화분에 물을 줬다.');
  }

  // ── 옷장 · 수납 선반 (189차) ─────────────────────────

  private openStorage(kind: HomeStorageKind): void {
    if (this.popups.some((e) => e.panel instanceof HomeStoragePanel)) return;
    this.openPopup((close) => new HomeStoragePanel(this, kind, GAME_WIDTH / 2 - 310, 70, close));
  }

  // ── 냉장고 (냉동고 8칸 + 냉장고 16칸) ─────────────────
  private openFridge(): void {
    if (this.fridgePanel) return;
    const panel = new FridgePanel(this, GAME_WIDTH / 2 - 290, 60, () => this.closeFridge());
    this.add.existing(panel);
    this.fridgePanel = panel;
  }

  private closeFridge(): void {
    this.fridgePanel?.destroy();
    this.fridgePanel = undefined;
    syncPrologue();   // 188차 — 냉동 오징어를 챙겼는가
    this.refreshDecorButton();
  }

  // ── 주방 — 가스레인지 (154차 불요리 · 연료 무한 · 수돗물) ─────────────────
  private openCook(): void {
    if (this.cookPanel) return;
    const stove = CookingStore.ensureHomeStove();
    const panel = new CookingPanel(this, GAME_WIDTH / 2 - 450, 60, stove, {
      onClose: () => this.closeCook(),
      onChanged: () => this.events.emit('inventory-changed'),
    });
    this.add.existing(panel);
    this.cookPanel = panel;
  }

  private closeCook(): void {
    this.cookPanel?.destroy();
    this.cookPanel = undefined;
  }

  // ── 침대 — 저장하고 쉬기 / 그냥 쉬기 ─────────────────

  private openBedMenu(): void {
    // 213차 — 저장과 잠을 나눈다(사용자 확정 D): 저장은 언제나 · 잠은 피곤하거나 오래 깨어 있었을 때(A)
    const gate = GameState.sleepGate();
    this.openMenu('bed', '침대', [
      {
        label: '저장만 하기', color: '#4af2a1', run: () => {
          markPrologue('save');   // 188차 — 프롤로그 「침대에서 저장한다」 (저장 스냅샷에 담기게 저장 전에)
          const ok = GameState.save();
          playSfx(ok ? 'save' : 'deny');
          if (ok) StoryStore.event({ kind: 'custom', key: 'bedSave' });   // 134차 — M1-03 침대 저장 목표
          this.closeBedMenu();
          this.flash(ok ? `슬롯 ${GameState.activeSlot ?? 1}에 저장했다.` : '저장에 실패했습니다');
        },
      },
      {
        label: '자기', color: gate.ok ? '#9fd0e4' : '#5f7486', run: () => {
          this.closeBedMenu();
          if (!gate.ok) {
            this.openPopup((close) => new MonologuePanel(this, [
              '아직 잠이 오지 않는다. 눈만 말똥말똥하다.',
              '조금 더 움직이다 피곤해지면 자자. 잠깐 쉬고 싶으면 소파도 있다.',
            ], close));
            return;
          }
          this.startSleep();
        },
      },
      // 211차 — 지난 날들(최대 14장)을 다시 펼친다
      ...(LedgerStore.closedPages().length > 0 ? [{
        label: '지난 날 돌아보기', color: '#e8d49a', run: () => { this.closeBedMenu(); this.openDayReport('past'); },
      }] : []),
      { label: '그만두기', color: '#8faabf', run: () => this.closeBedMenu() },
    ], () => this.closeBedMenu());
  }

  // ── 213차 B — 잠(실시간 · 중간에 깰 수 있다) ─────────

  private sleepState: {
    elapsed: number;
    c: Phaser.GameObjects.Container;
    dim: Phaser.GameObjects.Rectangle;
    bar: Phaser.GameObjects.Graphics;
    clock: Phaser.GameObjects.Text;
    fatigue0: number;
  } | null = null;
  private consignAcc = 0;
  private craftAcc = 0;
  private craftResult?: CraftResultDialog;
  /** 잠 창 자리(가이드가 짚는다) */
  private static readonly SLEEP_W = 320;
  private static readonly SLEEP_H = 112;

  /** 하네스 — 지금 자는 중인가 · 잔 비율 */
  get sleeping(): boolean { return !!this.sleepState; }
  get sleepFrac(): number { return this.sleepState ? sleepFraction(this.sleepState.elapsed) : 0; }

  private sleepRect(): Phaser.Geom.Rectangle {
    const W = HomeInteriorScene.SLEEP_W, H = HomeInteriorScene.SLEEP_H;
    return new Phaser.Geom.Rectangle(Math.round((GAME_WIDTH - W) / 2), Math.round(GAME_HEIGHT * 0.62), W, H);
  }

  /** 침대에 눕는다 — 화면이 어두워지고 잠 막대가 차오른다. 다 차면 하룻밤, 그 전에 일어나면 잔 만큼 */
  startSleep(): void {
    if (this.sleepState) return;
    playSfx('sleep');
    const r = this.sleepRect();
    // ⚠ rectangle의 6번째 인자는 채움 알파다 — 0으로 만들면 객체 알파를 올려도 안 보인다(213차 실측)
    const dim = this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x02060c, 1).setOrigin(0, 0).setDepth(930).setAlpha(0).setInteractive();
    this.tweens.add({ targets: dim, alpha: 0.82, duration: 600 });
    const c = this.add.container(r.x, r.y).setDepth(931);
    const bg = this.add.graphics();
    bg.fillStyle(0x0a1628, 0.92).fillRoundedRect(0, 0, r.width, r.height, 8);
    bg.lineStyle(1, 0x2a5a8a, 0.9).strokeRoundedRect(0, 0, r.width, r.height, 8);
    const clock = this.add.text(r.width / 2, 12, '', { fontFamily: FONT, fontSize: '22px', color: '#e8eef4', fontStyle: 'bold' }).setOrigin(0.5, 0);
    const bar = this.add.graphics();
    const btnW = 120, btnH = 30, bx = (r.width - btnW) / 2, by = r.height - btnH - 10;
    const btn = this.add.graphics();
    btn.fillStyle(0x24425e, 1).fillRoundedRect(bx, by, btnW, btnH, 6);
    btn.lineStyle(1, 0x9fd0e4, 0.8).strokeRoundedRect(bx, by, btnW, btnH, 6);
    const btnT = this.add.text(bx + btnW / 2, by + btnH / 2, '일어나기', { fontFamily: FONT, fontSize: '14px', color: '#e8eef4', fontStyle: 'bold' }).setOrigin(0.5);
    const hit = this.add.rectangle(bx + btnW / 2, by + btnH / 2, btnW, btnH, 0, 0).setInteractive({ useHandCursor: true }).setName('wakeBtn');
    hit.on('pointerdown', () => { if (!GuideTour.blocking) this.wakeUp(false); });
    c.add([bg, clock, bar, btn, btnT, hit]);
    this.hintText.setVisible(false);
    this.sleepState = { elapsed: 0, c, dim, bar, clock, fatigue0: GameState.vitals.fatigue };
    this.drawSleep();
    // 처음 잘 때 한 번 — 다 자면 하루가 넘어가고 저장된다 / 도중에 깨면 잔 만큼만
    maybeStartTour(this, () => ({
      id: 'sleep',
      anchor: () => this.sleepRect(),
      alive: () => !!this.sleepState,
      steps: [
        { text: '막대가 다 차면 하룻밤을 다 잔 것이다 — 하루가 저물고, 일어나며 저장된다.',
          target: () => new Phaser.Geom.Rectangle(r.x + 16, r.y + 44, r.width - 32, 20) },
        { text: '도중에 일어나면 잔 만큼만 풀린다. 하루는 넘어가지 않고, 저장도 되지 않는다.',
          target: () => new Phaser.Geom.Rectangle(r.x + bx, r.y + by, btnW, btnH) },
      ],
    }));
  }

  private drawSleep(): void {
    const st = this.sleepState;
    if (!st) return;
    const r = this.sleepRect();
    const k = kstParts();
    st.clock.setText(`${k.hh}:${k.mi}`);
    const frac = sleepFraction(st.elapsed);
    const x = 16, y = 44, w = r.width - 32, h = 20;
    st.bar.clear();
    st.bar.fillStyle(0x111f30, 1).fillRoundedRect(x, y, w, h, 4);
    // 밤하늘 → 새벽빛으로 차오른다
    const col = Phaser.Display.Color.Interpolate.ColorWithColor(
      Phaser.Display.Color.ValueToColor(0x2a3f7a), Phaser.Display.Color.ValueToColor(0xf2c27a), 100, Math.round(frac * 100));
    st.bar.fillStyle(Phaser.Display.Color.GetColor(col.r, col.g, col.b), 1).fillRoundedRect(x, y, Math.max(6, w * frac), h, 4);
    st.bar.lineStyle(1, 0x5a7a9a, 0.8).strokeRoundedRect(x, y, w, h, 4);
  }

  private stepSleep(delta: number): void {
    const st = this.sleepState;
    if (!st) return;
    if (!GuideTour.blocking) st.elapsed += delta / 1000;   // 가이드가 말하는 동안은 잠도 멈춘다
    this.drawSleep();
    if (sleepFraction(st.elapsed) >= 1) this.wakeUp(true);
  }

  /**
   * 일어난다. full = 하룻밤을 다 잤다 → 하루 마감(이야기 날짜 · 장부 · 정기 지출) + 저장 + 결산 + 지금 시각 혼잣말.
   * 아니면 선잠 — 잔 비율만큼만 회복(하루 · 저장 없음).
   */
  wakeUp(full: boolean): void {
    const st = this.sleepState;
    if (!st) return;
    const frac = full ? 1 : sleepFraction(st.elapsed);
    this.sleepState = null;
    this.tweens.add({ targets: [st.dim, st.c], alpha: 0, duration: 400, onComplete: () => { st.dim.destroy(); st.c.destroy(true); } });
    playUiClick();
    const locale = getLocale() === 'en' ? 'en' : 'ko';
    if (!full) {
      const max = Math.max(1, GameState.vitals.maxFatigue);
      GameState.napRecover(frac);
      const after = GameState.vitals.fatigue;
      this.flash(`잠깐 눈을 붙였다 — 피로 ${Math.round((st.fatigue0 / max) * 100)}% → ${Math.round((after / max) * 100)}%`);
      return;
    }
    const rec = this.restInBed();
    const ok = GameState.save();   // 다 자면 저장된다(사용자 확정 — 「저장하고 자기」 = 자기)
    if (ok) StoryStore.event({ kind: 'custom', key: 'bedSave' });
    this.flash(ok ? rec : `${rec}\n저장에 실패했습니다`);
    const say = (): void => { this.openPopup((close) => new MonologuePanel(this, [wakeLine(locale)], close)); };
    if (!this.openDayReport('today', say)) say();
  }

  /** 213차 — 맡겨 둔 위판이 회차를 지났으면 정산하고 알린다 */
  private settleConsignments(): void {
    const r = settleDueConsignments();
    if (!r) return;
    if (r.netWon > 0) playCoin(r.netWon);
    this.flash(r.soldLots > 0
      ? `위판장에서 연락이 왔다 — 맡긴 물건 ${r.soldLots}건 낙찰, ${r.netWon.toLocaleString()}원이 들어왔다.`
      : '위판장에서 연락이 왔다 — 맡긴 물건이 유찰돼 집 앞 우편함으로 돌아왔다.');   // 296차
  }

  /**
   * 211차 — 하루 결산 창. 'today' = 방금 닫은 장(마지막 장), 'past' = 지난 장들을 최근 것부터.
   * 장부에 닫힌 장이 없으면 열지 않는다.
   */
  openDayReport(mode: DayReportMode, onClosed?: () => void): DayReportPanel | null {
    const pages = LedgerStore.closedPages();
    if (!pages.length) return null;
    const last = pages[pages.length - 1]!;
    LedgerStore.markShown(last.no);
    // 프롤로그(집 · 고향 단계)의 첫 잠은 안내 말풍선이 이어지는 중이라 결산을 띄우지 않는다(장은 그대로 닫혀 있다 —
    //   침대 「지난 날 돌아보기」로 볼 수 있다)
    if (mode === 'today' && prologueRunning()) return null;
    return this.openPopup((close) => new DayReportPanel(this, pages, pages.length - 1, mode, close), onClosed);
  }

  /**
   * 211차 — 자지 않고 날짜가 넘어가 자정에 닫힌 장이 있으면 들어오자마자 한 번 보여 준다.
   * 혼잣말 · 메뉴 · 창 · 가이드 · 프롤로그가 진행 중이면 2초 뒤 다시 본다(최대 30번 — 1분).
   */
  private maybeShowUnseenDay(tries: number): void {
    if (!this.scene.isActive() || (!LedgerStore.unseenClosed() && !GameState.hasWakeNote)) return;
    const busy = !!this.tourPanel || !!this.menu || this.popups.length > 0 || !!this.decor || GuideTour.blocking || prologueRunning() || !!this.sleepState;
    if (busy) { if (tries < 30) this.time.delayedCall(2000, () => this.maybeShowUnseenDay(tries + 1)); return; }
    // 213차 E — 꺼 둔 사이 잤다면 먼저 「잘 잤다 · 지금 몇 시」 혼잣말, 그다음 지난 하루
    const note = GameState.consumeWakeNote();
    const report = (): void => { if (LedgerStore.unseenClosed()) this.openDayReport('past'); };
    if (note) this.openPopup((close) => new MonologuePanel(this, offlineWakeLines(note.offlineMs, getLocale() === 'en' ? 'en' : 'ko'), close), report);
    else report();
  }

  /** 하네스·구 코드 호환 — 침대 메뉴가 열려 있는가 */
  get bedMenu(): Phaser.GameObjects.Container | undefined {
    return this.menu?.kind === 'bed' ? this.menu.c : undefined;
  }

  /**
   * 수면 회복 (125차 — SPEC §4-2): 피로 0 · HP +50% · 허기/수분 −10.
   * `life_sleep` 배율은 P5 배선 시 곱한다(현재 노드는 wired:false).
   */
  private restInBed(): string {
    GameState.sleepRecover();
    const v = GameState.vitals;
    const base = `푹 쉬었습니다 — 피로 0 · 체력 ${Math.round(v.hp)}/${v.maxHp} · 허기 ${Math.round(v.hunger)}% · 수분 ${Math.round(v.hydration)}%`;
    // 171차 — 하루가 지나면 정기 지출 알림을 함께 준다(모르고 연체하는 상태를 만들지 않는다).
    const due = GameState.upkeepAlerts();
    if (!due.length) return base;
    const over = due.filter((d) => d.overdue);
    const head = over.length ? over[0]! : due[0]!;
    const tail = due.length > 1 ? ` 외 ${due.length - 1}건` : '';
    return `${base}\n${over.length ? '연체' : '납부일'}: ${head.nameKo}${tail} — 면허·허가 창(L)에서 납부`;
  }

  private closeBedMenu(): void {
    if (this.menu?.kind === 'bed') this.closeMenu();
  }

  private flashMsg?: Phaser.GameObjects.Text;
  private flash(msg: string, depth = 120): void {
    this.flashMsg?.destroy();
    // 198차 — 방 아래 바깥(구 y = 방 밑변 + 26)은 필드 HUD 퀵슬롯 띠 윗변을 덮었다 → 방 안 바닥 아래쪽(현관 위)
    // 257차 — 「슬롯 1에 저장했다」 같은 알림도 바탕 상자 없이 흰 테 글자(사용자 지시 · 상점 실내 `InteriorSystem.flash`와 같은 모양)
    this.flashMsg = this.add.text(OX + (ROOM_W * IT) / 2, OY + ROOM_H * IT - 44, msg, worldLabelStyle(13, { align: 'center' })).setOrigin(0.5).setDepth(depth);
    const mine = this.flashMsg;
    this.time.delayedCall(2600, () => { if (this.flashMsg === mine) { mine.destroy(); this.flashMsg = undefined; } });
  }

  // ── 307차 집 구경 ─────────────────────────────────

  /**
   * 손님: 방문이 끝났거나(배웅 · 집주인이 나감) 머물 수 없으면 밖으로 나가고, 집주인이 새 모습을 올리면 다시 그린다.
   * 집주인: 집 안에 있는 동안에도 청을 묻고(필드는 멈춰 있다) 들인 동안 집 모습을 올린다(가구를 옮기면 그것도).
   */
  private pumpVisit(delta: number): void {
    if (this.leaving) return;
    if (this.visit) {
      const ended = guestEndedReason();
      if (ended) { this.leaveVisit(ended); return; }
      this.visitCheckAt += delta;
      if (this.visitCheckAt >= 2000) {
        this.visitCheckAt = 0;
        const fb = GameState.checkHometownStay();
        this.visitMiss = fb ? this.visitMiss + 1 : 0;
        if (fb && (this.visitMiss >= 2 || fb === 'notConnected')) { this.leaveVisit(hometownFallbackReasonKo(fb)); return; }
      }
      pumpGuestView();
      if (this.visitSerial !== guestViewSerial()) { this.visitSerial = guestViewSerial(); this.applyVisitInterior(); }
      return;
    }
    pumpHomeViewPush();
    this.hostAskAt += delta;
    if (this.hostAskAt < 500) return;
    this.hostAskAt = 0;
    if (this.popups.length || this.menu || this.decor || this.tourPanel || this.pauseMenu || this.fridgePanel || this.cookPanel || GuideTour.blocking) return;
    const v = takeHostRequest();
    if (!v) return;
    playSfx('notice');
    this.openPopup((close) => new ConfirmDialog(
      this, `${v.fromName} 씨가 집 구경을 오고 싶어 합니다.\n들이시겠습니까?`,
      () => { close(); void MultiplayerClient.respondVisit(v.id, true); },
      () => { close(); void MultiplayerClient.respondVisit(v.id, false); },
      { yes: '들이기', no: '사양하기' },
    ));
  }

  /**
   * 집주인이 새 집 안 모습을 올렸다 — 사본을 바꿔 가구를 다시 그린다(내가 선 칸이 막혔으면 현관으로 비킨다).
   * 308차 — 집 안이 그대로면(집주인의 15초 확인 판) 아무것도 하지 않는다 — 앉아 있던 손님이 15초마다 일어섰다.
   * 바뀌었어도 앉은 가구가 그 자리 그대로면 계속 앉아 있다.
   */
  private applyVisitInterior(): void {
    if (!this.visit) return;
    const iv = GameState.visitView?.interior;
    const sig = JSON.stringify(iv ?? null);
    if (sig === this.visitInteriorSig) return;
    this.visitInteriorSig = sig;
    const next = createHomeViewStore(iv);
    if (this.seat) {
      const was = this.seat.f, now = next.find(was.id);
      if (now && now.tx === was.tx && now.ty === was.ty && now.dir === was.dir && now.kind === was.kind) this.seat.f = now;
      else this.standUp();
    }
    this.viewStore = next;
    this.buildFurniture(null);
    for (const p of this.pets) p.relocateIfBlocked();
    if (this.collides(this.px, this.py)) {
      this.px = OX + (DOOR_MAT.tx + DOOR_MAT.fw / 2) * IT; this.py = OY + (DOOR_MAT.ty + 0.25) * IT;
      this.charSprite.image.setPosition(this.px, this.py + this.charSprite.footPad).setDepth(20 + this.py * 0.001);
      this.playerShadow.setPosition(this.px, this.py);
    }
  }

  // ── 308차 집 안에서 서로 보기 ─────────────────────────

  /** 내 방 안 자리(칸 단위)를 위치 알림에 싣는다 — 앉아 있으면 그 자리 · 그 가구 */
  private reportRoomPos(): void {
    if (!MultiplayerClient.isConnected || !this.charSprite) return;
    const s = this.seat;
    const moving = !s && Math.hypot(this.px - this.roomRepX, this.py - this.roomRepY) > 0.3;
    this.roomRepX = this.px; this.roomRepY = this.py;
    MultiplayerClient.reportRoom(s
      ? { x: (s.sx - OX) / IT, y: (s.sy - OY) / IT, facing: s.f.dir, moving: false, seat: s.f.id }
      : { x: (this.px - OX) / IT, y: (this.py - OY) / IT, facing: this.facing, moving });
  }

  /**
   * 같은 집(세션 지역 키) 집 안에 있는 사람 — 집주인은 손님을, 손님은 집주인을 본다.
   * 알림은 1초마다라 그 사이를 걸음(0.24px/ms)으로 메우고, 4칸 넘게 떨어지면 바로 옮긴다.
   * 들어선 뒤 2.5초가 지나 새로 들어오거나 나가면 한 줄로 알린다.
   */
  private syncRoomPeers(delta: number): void {
    const list = MultiplayerClient.isConnected ? MultiplayerClient.peersInRoom() : [];
    const alive = new Set<string>();
    const quiet = this.time.now < this.roomPeerQuietUntil;
    for (const p of list) {
      alive.add(p.playerId);
      const tx = OX + p.room.x * IT, ty = OY + p.room.y * IT;
      let v = this.roomPeers.get(p.playerId);
      if (!v) {
        const sprite = new CharacterSprite(this, tx, ty, p.look ?? characterOf(`mp_${p.playerId}`), CHAR_SCALE);
        const pid = p.playerId;
        sprite.image.setInteractive({ useHandCursor: false });
        sprite.image.on('pointerdown', (ptr: Phaser.Input.Pointer) => { if (ptr.rightButtonDown()) this.openPeerMenu(pid); });
        const bodyH = sprite.bodyHeight;
        const shadow = this.add.ellipse(tx, ty, bodyH * 0.42, bodyH * 0.12, 0x000000, 0.28).setDepth(18);
        const tag = this.add.text(tx, ty, p.name, worldLabelStyle(10)).setOrigin(0.5, 1);
        v = { name: p.name, sprite, tag, shadow, x: tx, y: ty, tx, ty, facing: p.room.facing };
        this.roomPeers.set(pid, v);
        if (!quiet) this.flash(`${p.name} 씨가 들어왔다.`);
      }
      v.tx = tx; v.ty = ty; v.facing = p.room.facing; v.seat = p.room.seat;
      if (v.name !== p.name) { v.name = p.name; v.tag.setText(p.name); }
    }
    for (const [id, v] of this.roomPeers) {
      if (alive.has(id)) continue;
      v.sprite.image.destroy(); v.tag.destroy(); v.shadow.destroy();
      this.roomPeers.delete(id);
      if (!quiet && !this.leaving) this.flash(`${v.name} 씨가 나갔다.`);
    }
    for (const v of this.roomPeers.values()) this.placeRoomPeer(v, delta);
  }

  /** 다른 사람 한 명을 그 자리에 — 앉아 있으면 내 앉은 자세와 같은 자르기 · 가구 앞뒤 */
  private placeRoomPeer(v: RoomPeerView, delta: number): void {
    const img = v.sprite.image;
    const f = v.seat ? this.hs.find(v.seat) : undefined;
    if (f && (f.kind === 'sofa' || f.kind === 'chair')) {
      const seats = seatsOf(f.kind, f.dir).map((s) => ({ ...s, sx: OX + f.tx * IT + s.x, sy: OY + f.ty * IT + s.y }));
      seats.sort((a, b) => Math.hypot(a.sx - v.tx, a.sy - v.ty) - Math.hypot(b.sx - v.tx, b.sy - v.ty));
      const st = seats[0];
      if (st) {
        v.x = st.sx; v.y = st.sy;
        v.sprite.setDir(f.dir);
        v.sprite.setPose(CHAR_SIT);
        v.sprite.update(0, false);
        const fh = img.frame.height;
        img.setCrop(0, 0, img.frame.width, SEAT_ROWS);
        img.setPosition(st.sx, st.sy + (fh - SEAT_ROWS)).setDepth(this.furnDepth(f) + (st.behind ? -0.0004 : 0.0004));
        v.shadow.setVisible(false);
        v.tag.setPosition(st.sx, img.y - img.displayHeight + CHAR_HEAD_TOP * CHAR_SCALE - 3).setDepth(img.depth + 0.0007);
        return;
      }
    }
    const d = Math.hypot(v.tx - v.x, v.ty - v.y);
    if (d > IT * 4) { v.x = v.tx; v.y = v.ty; }
    else if (d > 0) { const k = Math.min(d, 0.24 * delta) / d; v.x += (v.tx - v.x) * k; v.y += (v.ty - v.y) * k; }
    v.sprite.setPose(null);
    img.setCrop();
    img.setPosition(v.x, v.y + v.sprite.footPad).setDepth(20 + v.y * 0.001);
    v.sprite.setDir(v.facing);
    v.sprite.update(delta, d > 1);
    v.shadow.setVisible(true).setPosition(v.x, v.y);
    v.tag.setPosition(v.x, img.y - img.displayHeight + CHAR_HEAD_TOP * CHAR_SCALE - 3).setDepth(img.depth + 0.0007);
  }

  /** 다른 사람 우클릭 — 손님은 「집 구경 마치기」 · 집주인은 「손님 배웅하기」 */
  private openPeerMenu(pid: string): void {
    if (this.menu || this.popups.length || this.decor || this.leaving || this.pauseMenu || this.tourPanel || this.sleepState) return;
    const me = MultiplayerClient.playerId;
    const v = liveVisitBetween(MultiplayerClient.visits, me, pid);
    const name = this.roomPeers.get(pid)?.name ?? '';
    const items: MenuItem[] = [];
    if (v && v.status === 'accepted' && v.fromPlayerId === me) {
      items.push({ label: '집 구경 마치기', color: '#ffd9a0', run: () => { this.closeMenu(); void MultiplayerClient.endVisit(v.id); this.leaveVisit(MP_VISIT_REASON_KO.endedByGuest); } });
    }
    if (v && v.status === 'accepted' && v.toPlayerId === me) {
      items.push({ label: '손님 배웅하기', color: '#ffd9a0', run: () => { this.closeMenu(); void MultiplayerClient.endVisit(v.id); } });
    }
    if (!items.length) return;
    items.push({ label: '그만두기', color: '#8faabf', run: () => this.closeMenu() });
    this.openMenu('peer', name, items, () => this.closeMenu());
  }

  /** 구경하던 방문이 끝났다 — 밖으로 나가면 필드가 그 까닭으로 내 집으로 옮긴다 */
  private leaveVisit(reason: string): void {
    this.closePause();
    this.registry.set('visitReturn', reason);
    this.exitToField();
  }

  /** 365차 — 오늘 처음 나가는 길이면 배웅 연출 뒤 다시 나간다(true = 연출 중) */
  private sendOffShown = false;
  private trySendOff(): boolean {
    if (this.sendOffShown) return false;
    const now = Date.now(), day = kstDayIndex(now);
    const care = this.hs.care;
    const fans = this.pets.filter((p) => { const st = this.petState(p); return !!st && st.stats.affection >= PET_SENDOFF_MIN_AFFECTION && !p.hungry(); });
    if (!fans.length || care.sendOffDay === day) return false;
    this.sendOffShown = true;
    care.sendOffDay = day;
    care.sendOffActive = Math.max(...fans.map((p) => sendOffBiteBonus(this.petState(p)!.stats.affection)));
    GameState.markDirty();
    for (const p of fans) p.comeSitNear(this.px, this.py - 4);
    const names = fans.map((p) => this.petState(p)!.name);
    const nm = names.length > 1 ? `${names[0]}${particle(names[0]!, '과', '와')} ${names[1]}` : names[0]!;
    this.flash(`${nm}${particle(nm, '이', '가')} 문 앞까지 따라 나왔다.`);
    this.time.delayedCall(1600, () => this.exitToField());
    return true;
  }

  /** 현관 → 홈타운 외부 복귀 (stop + resume 규칙 — RegionFieldScene 재생성 금지) */
  private exitToField(): void {
    if (this.leaving) return;
    if (this.seat) this.standUp();
    // 365차 — 배웅: 정이 50 넘는 아이가 문 앞까지 따라 나와 앉는다(그날 첫 출조 입질 보탬 · 상태 창 발자국)
    if (!this.visit && this.trySendOff()) return;
    playSfx('door_close');
    this.leaving = true;
    // 188차 — 프롤로그: 저장까지 마치고 나서야 「집을 나선다」 (앞 단계를 건너뛴 채 나가면 다시 들어와 이어 한다)
    if (!this.visit && prologueStepDone('save')) markPrologue('leave');
    MultiplayerClient.clearRoom();   // 308차 — 마당으로 나가면 방 안 자리를 거둔다
    GameState.locationTag = 'hometown';
    fadeOutThen(this, () => {
      this.scene.stop();
      this.scene.resume('RegionFieldScene');
    }, 220);
  }
}
