/**
 * @file DayJobs.ts
 * @description 일용직(품삯) 일감 — Ch1 「얼음 나르기」·공동작업의 실시스템 (135차, STORY_SPEC_v3 §2 튜토리얼)
 *
 * 스토리가 "실습생은 가난하다"를 성립시키려면 **낚싯대 어획물 판매 없이도 굴러가는 수입원**이
 * 먼저 있어야 한다(§0.5-6). 품삯이 그 자리다 — NPC에게 말을 걸어 하루 몇 번 일하고 돈을 받는다.
 *
 * 설계 원칙
 *  - **행동력을 쓴다**: 피로↑ · 허기·수분↓ (`applyVitalsAction` 과 같은 축). 공짜 돈이 아니다.
 *  - **하루 상한**(`perDay`)이 있다. 하루는 침대 수면으로만 넘어가므로(125차 활동 시간 규칙)
 *    무한 반복 파밍이 불가능하다.
 *  - 완료 시 `questKey`(= `custom` 목표의 placeKey)를 스토리 이벤트로 흘려 퀘스트 목표를 자동으로 닫는다.
 *
 * ⚠ 수치는 전부 **초기값**이다 — 실플레이 조율은 `TUNING.job` 슬라이더(F8).
 * 292차 — 속초 밖 8지역 인물 18편(지역마다 2~3 · 그 사람이 서 있는 지역에서만 — 출장(291) 나온 사람은 자기 지역 일감을 들고 오지 않는다).
 */

import type { StoryLicenseId } from '../types/Story.js';
import { festivalById, festivalPhase, FESTIVAL_JOB_PEAK_WAGE } from './Festivals.js';
import { TUNING } from '../config/tuning.js';

export interface DayJobDef {
  id: string;
  /** 발주 NPC (StoryArcs npcId) */
  npcId: string;
  /** 지역 id — 해당 지역에서만 노출 */
  regionId: string;
  nameKo: string;
  nameEn: string;
  descKo: string;
  descEn: string;
  /** 293차 — 「일손이 필요하진 않으세요?」에 그 사람이 하는 말(그 사람 말투 · `{player} 씨`). 정의문(「손이 모자랄 때 부르는 일이다」)을 찍지 않는다(R4) */
  askKo: string;
  askEn: string;
  /** 품삯 (원) */
  wage: number;
  /** 소요 활동 시간(분) — 안내 표기 + 드레인 산정 기준 */
  minutes: number;
  /** 피로 증가 (0~100 축) */
  fatigue: number;
  /** 허기 감소 (%) */
  hunger: number;
  /** 수분 감소 (%) */
  hydration: number;
  /** 하루 최대 횟수 */
  perDay: number;
  /** 최소 레벨 */
  minLevel: number;
  /** 항구 평판 증가 (없으면 0) */
  rep?: number;
  /** 어촌계 공동작업 — 실습생 증(unlock.trainee) 이후에만 열린다 */
  needsTrainee?: boolean;
  /** 389차 — 손으로 하는 일(놀이 창을 거친다 · 품삯은 놀이 등급 배율). 없으면 대화창에서 바로 끝나는 일 */
  play?: 'coop';
  /** 389차 — 이 이야기를 받은 뒤부터 맡긴다(진행 중이어도 — 그 이야기의 목표가 이 일감일 때 · `requiresQuest`는 마친 뒤) */
  opensWith?: string;
  /** 요구 자격 (없으면 누구나) */
  requires?: StoryLicenseId;
  /**
   * 완료 시 흘릴 스토리 이벤트 키 — `custom` 목표의 `placeKey`와 매칭된다.
   * (`communityWork` 목표는 `job:coop_work` 를 별도로 인정한다 — StoryStore.match)
   */
  questKey: string;
  /** 작업 로그 한 줄 (완료 안내) */
  flavorKo: string;
  flavorEn: string;
  /** 298차 — 축제 일손: 그 축제 달에만 뜨고 절정 주에는 품삯이 오른다(`FESTIVAL_JOB_PEAK_WAGE`) */
  festivalId?: string;
  /**
   * 388차 — 이력: 이 이야기를 끝내야 그 사람이 이 일을 맡긴다(사용자 「메인 퀘스트에서 날랐던 이력이 발생해야,
   *   같은 일을 맡길 수 있게」). 끝내기 전에는 일감 목록에 아예 뜨지 않는다(R2).
   */
  requiresQuest?: string;
  /**
   * 388차 — 운반 일감: 클릭 한 번에 품삯이 들어오지 않는다. 물건을 받아 들고 정해진 자리까지 걸어가 내려놓고,
   *   맡긴 사람에게 돌아가 품삯을 받는다(메인 「얼음 나르기」(M1-02)와 같은 행동). 자리는 그날그날 무작위다.
   */
  delivery?: DeliveryDef;
}

/** 388차 — 운반 일감의 물건과 내려놓을 자리들 */
export interface DeliveryDef {
  /** 받아 드는 물건(심부름 · 귀속) */
  itemId: string;
  spots: DeliverySpotDef[];
  /** 돌아왔을 때 맡긴 사람의 말 — [녹지 않았다, 녹아서 덜 쳐준다] */
  paidKo: [string, string];
  paidEn: [string, string];
  /** 아직 내려놓지 않았는데 다시 말을 걸었을 때 */
  pendingKo: string;
  pendingEn: string;
}

/**
 * 388차 — 내려놓을 자리. 위치는 그 지역 지도에서 찾는다:
 *  `placeKey` = 이야기 장소(경매장 하역대 등) · `poiName` = 그 이름의 가게 문 앞.
 * 맡긴 사람이 그 자리를 건물 이름으로 말한다(`sayKo`).
 */
export interface DeliverySpotDef {
  id: string;
  placeKey?: string;
  poiName?: string;
  /** 지도 표시 · 할 일 줄에 쓰는 자리 이름 */
  labelKo: string;
  labelEn: string;
  /** 맡길 때 하는 말(그 사람 말투) */
  sayKo: string;
  sayEn: string;
}

export const DAY_JOBS: DayJobDef[] = [
  {
    id: 'ice_haul',
    npcId: 'okseon',
    regionId: 'gangwon_sokcho',
    nameKo: '얼음 나르기', nameEn: 'Hauling Ice',
    descKo: '좌판 뒤 얼음 상자를 맡은 자리까지 들고 간다. 멀수록 품삯이 붙고, 얼음은 녹는다.',
    descEn: 'Carry an ice crate from behind the stall to wherever she says. The further, the better the pay — and the ice melts.',
    askKo: '마침 잘 왔다. 얼음 갈 데가 있는데 손이 모자라.',
    askEn: "Good timing. There's ice that needs to go somewhere and I'm short a pair of hands.",
    wage: 12000, minutes: 50, fatigue: 9, hunger: 6, hydration: 8,
    perDay: 2, minLevel: 1, rep: 1,
    // 388차 — 처음 얼음을 날라 본 것은 「얼음 나르기」(M1-02)다. 그 일을 해 봤으니 맡긴다
    requiresQuest: 'M1-02',
    questKey: 'job:ice_haul',
    flavorKo: '얼음 상자를 다 옮겼다. 손끝이 아리다.',
    flavorEn: 'The crates are moved. Your fingertips sting.',
    delivery: {
      itemId: 'quest_ice_crate',
      spots: [
        { id: 'auction', placeKey: 'poi:auction-ice-drop', labelKo: '경매장 하역대', labelEn: 'the auction-hall loading dock',
          sayKo: '이번 건 경매장 하역대 옆에 내려놓고 와. 가깝다고 뛰진 말고.',
          sayEn: "This one goes next to the auction-hall loading dock. It's close, but don't run." },
        { id: 'dongmyeong', poiName: '동명항횟집', labelKo: '동명항횟집 앞', labelEn: 'outside Dongmyeonghang Sashimi House',
          sayKo: '동명항횟집 알지? 그 집 문 앞에 두고 와. 좀 걸어야 돼.',
          sayEn: 'You know Dongmyeonghang Sashimi House? Leave it at their door. It\'s a bit of a walk.' },
        // 관광수산시장 안 횟집 — 시장 건물 자체는 문 앞이 다른 가게 문과 겹친다(388 실측)
        { id: 'tourist_market', poiName: '속초외할머니횟집', labelKo: '관광수산시장 외할머니횟집 앞', labelEn: 'outside Oehalmeoni Sashimi House in the Tourist Market',
          sayKo: '오늘은 관광수산시장 안 외할머니횟집까지 가야 돼. 멀어서 가는 동안 얼음이 녹는다. 쉬지 말고 가. 품삯은 넉넉히 쳐 주마.',
          sayEn: "Today it's all the way to Oehalmeoni Sashimi House in the Tourist Market. It's far, so the ice melts on the way. Don't stop. I'll pay you well for it." },
      ],
      paidKo: ['됐다. 받어, 품삯이다.', '물이 꽤 흘렀네. 녹은 만큼은 뺐다. 받어.'],
      paidEn: ["Done. Here, your wages.", "A fair bit of water ran off. I took off what melted. Here."],
      pendingKo: '상자는 갖다 놓고 왔냐? 아직이면 얼른 가.',
      pendingEn: 'Did you drop the crate off? If not, get going.',
    },
  },
  {
    id: 'net_mend',
    npcId: 'kang_ducheol',
    regionId: 'gangwon_sokcho',
    nameKo: '그물 손질 거들기', nameEn: 'Helping Mend Nets',
    descKo: '찢어진 코를 골라 묶는다. 매듭 하나에 한 번씩 잔소리가 붙는다.',
    descEn: 'Pick out the torn meshes and tie them. One lecture per knot.',
    askKo: '일손이라? 그물이나 좀 거들게. 매듭 틀리면 잔소리 들을 각오는 하고, {player} 씨.',
    askEn: 'A hand? Help with the nets. And brace for an earful if you tie a knot wrong, {player}.',
    wage: 8000, minutes: 40, fatigue: 6, hunger: 4, hydration: 4,
    perDay: 3, minLevel: 1,
    questKey: 'job:net_mend',
    flavorKo: '매듭 스무 개. 손은 기억한다.',
    flavorEn: 'Twenty knots. The hands remember.',
  },
  {
    id: 'coop_work',
    npcId: 'coop',
    regionId: 'gangwon_sokcho',
    nameKo: '어촌계 공동작업', nameEn: 'Co-op Community Work',
    descKo: '양망 보조와 미역 정리. 이름 대신 "실습생"으로 불린다.',
    descEn: 'Net hauling and sorting seaweed. They call you "trainee", not by name.',
    askKo: '실습생이면 공동작업에 나와라. 양망 보조하고 미역 정리다.',
    askEn: 'If you\'re a trainee, come out for the community work. Net hauling and seaweed sorting.',
    wage: 25000, minutes: 120, fatigue: 18, hunger: 14, hydration: 16,
    perDay: 1, minLevel: 1, rep: 2, needsTrainee: true, play: 'coop', opensWith: 'M1-10',
    questKey: 'job:coop_work',
    flavorKo: '허리가 끊어질 것 같지만, 저녁에 국을 한 그릇 얻어먹었다.',
    flavorEn: 'Your back is breaking, but they gave you a bowl of soup at dusk.',
  },

// 292차 — 속초 밖 지역의 품삯 일감
  // ── busan ──
  {
    id: 'fish_prep_assist',
    npcId: 'na_gibeom',
    regionId: 'busan',
    nameKo: '가게 손질 거들기', nameEn: 'Helping at the Fish Stall',
    descKo: '…비늘 치고, 도마 닦고, 얼음 다시 깔아요. 말은 안 해도 돼요.',
    descEn: "...Scale the fish, wipe the boards, lay fresh ice. You don't have to talk.",
    askKo: '…손질 거들어 줄래요. 말은 안 해도 돼요, {player} 씨.',
    askEn: '…Could you help with the prep. You don\'t have to talk, {player}.',
    wage: 10000, minutes: 45, fatigue: 7, hunger: 5, hydration: 5,
    perDay: 2, minLevel: 1,
    questKey: 'job:fish_prep_assist',
    flavorKo: '칼 소리만 났다. 그게 편했다.',
    flavorEn: 'Only the knives made a sound. That suited me.',
  },
  {
    id: 'tank_count_assist',
    npcId: 'chae_surim',
    regionId: 'busan',
    nameKo: '수조 검역 보조', nameEn: 'Quarantine Tank Assistant',
    descKo: '수조 물 갈고, 폐사 수 세서 적어요. 느낌 말고 숫자로요. 규정대로.',
    descEn: 'Change the tank water, count the dead and write it down. Numbers, not impressions. By the book.',
    askKo: '보조가 한 사람 필요해요. 규정대로만 해 주시면 돼요, {player} 씨.',
    askEn: 'I need one assistant. Just follow the rules to the letter, {player}.',
    wage: 14000, minutes: 60, fatigue: 6, hunger: 4, hydration: 5,
    perDay: 2, minLevel: 2, rep: 1,
    questKey: 'job:tank_count_assist',
    flavorKo: '여덟 수조, 폐사 셋. 숫자로 적었다.',
    flavorEn: 'Eight tanks, three dead. I wrote it down as numbers.',
  },
  {
    id: 'old_tackle_sort',
    npcId: 'jim_kang',
    regionId: 'busan',
    nameKo: '옛 채비 상자 가리기', nameEn: 'Sorting Old Tackle Boxes',
    descKo: '상자째 들여온 옛 채비다. 녹슨 건 버리고 쓸 만한 건 골라. 루어는 손대지 마.',
    descEn: 'Old tackle, bought by the crate. Toss the rust, keep what still works. Leave the lures alone.',
    askKo: '옛 채비 상자 좀 가려 줘, {player} 씨. 루어는 내가 본다.',
    askEn: 'Sort the old tackle boxes for me, {player}. I\'ll handle the lures.',
    wage: 9000, minutes: 40, fatigue: 5, hunger: 3, hydration: 3,
    perDay: 2, minLevel: 1,
    questKey: 'job:old_tackle_sort',
    flavorKo: '녹슨 바늘 한 통. 루어는 보기만 했다.',
    flavorEn: 'A tin of rusted hooks. The lures I only looked at.',
  },
  // ── ulsan ──
  {
    id: 'deck_wash',
    npcId: 'go_manseok',
    regionId: 'ulsan',
    nameKo: '갑판 물청소 · 얼음 싣기', nameEn: 'Deck Wash and Ice Loading',
    descKo: '손님 내리면 갑판에 물 뿌리고 솔질. 얼음은 창고에서 날라 실어. 미끄러지면 네 탓이다.',
    descEn: "Once the passengers are off, hose and scrub the deck. Haul the ice from the shed and load it. Slip, and that's on you.",
    askKo: '갑판 청소할 사람 구하던 참이다. 미끄러져도 내 탓 아니다, {player} 씨.',
    askEn: 'I was just looking for someone to wash the deck. Slip and it\'s on you, {player}.',
    wage: 15000, minutes: 60, fatigue: 11, hunger: 7, hydration: 10,
    perDay: 1, minLevel: 1, rep: 1,
    questKey: 'job:deck_wash',
    flavorKo: '갑판에서 비린내 대신 물 냄새가 난다. 턱짓 한 번이 품삯 영수증이다.',
    flavorEn: 'The deck smells of water instead of fish. One nod of his chin is my receipt.',
  },
  {
    id: 'lifejacket_sort',
    npcId: 'go_haena',
    regionId: 'ulsan',
    nameKo: '구명조끼 · 명단 맞추기', nameEn: 'Life Jackets and the Passenger List',
    descKo: '내일 손님 열두 분이에요. 구명조끼 크기별로 걸어 두고, 명단이랑 수 맞춰 주세요.',
    descEn: 'Twelve passengers tomorrow. Hang the life jackets by size and match the count to the list.',
    askKo: '내일 손님 준비가 남았어요. {player} 씨가 도와주시면 빨라져요.',
    askEn: 'Tomorrow\'s guest prep is still waiting. It\'d go faster with your help, {player}.',
    wage: 8000, minutes: 35, fatigue: 5, hunger: 3, hydration: 3,
    perDay: 2, minLevel: 1,
    questKey: 'job:lifejacket_sort',
    flavorKo: '열두 벌, 열두 이름. 하나도 안 비었다.',
    flavorEn: 'Twelve jackets, twelve names. Nothing missing.',
  },
  // ── gyeongbuk_pohang ──
  {
    id: 'night_stock_sort',
    npcId: 'namgung_hyeon',
    regionId: 'gyeongbuk_pohang',
    nameKo: '야간 입고 정리', nameEn: 'Night Stock Intake',
    descKo: '야간 입고. 상자 까서 선반. 전표대로. 질문은 안 받아.',
    descEn: 'Night intake. Open the crates, shelve them. As the slip says. No questions.',
    askKo: '야간 입고 있어. 전표대로만. 질문은 안 받아, {player} 씨.',
    askEn: 'Night stock\'s in. Follow the slips. No questions, {player}.',
    wage: 22000, minutes: 110, fatigue: 14, hunger: 10, hydration: 8,
    perDay: 1, minLevel: 2,
    questKey: 'job:night_stock_sort',
    flavorKo: '새벽에 셔터가 반쯤 내려왔다. 질문은 하나만 했다.',
    flavorEn: 'The shutter came halfway down at dawn. I asked one question.',
  },
  {
    id: 'rock_kitchen_carry',
    npcId: 'han_bom',
    regionId: 'gyeongbuk_pohang',
    nameKo: '갯바위 조리 짐 나르기', nameEn: 'Carrying the Rock-Kitchen Gear',
    descKo: '버너랑 냄비랑 도마요! 등대 밑 갯바위까지요. 제가 들면 꼭 하나 떨어뜨려요.',
    descEn: 'The burner, the pot, the cutting board! Down to the rocks under the lighthouse. When I carry them, I always drop one.',
    askKo: '짐 나르는 거 도와주실래요, {player} 씨? 제가 들면 꼭 하나 떨어뜨려요!',
    askEn: 'Could you help me carry the gear, {player}? I always drop one when I carry it!',
    wage: 7000, minutes: 30, fatigue: 6, hunger: 4, hydration: 4,
    perDay: 2, minLevel: 1,
    questKey: 'job:rock_kitchen_carry',
    flavorKo: '냄비 하나 안 떨어뜨렸다. 갯바위가 부엌이 됐다.',
    flavorEn: 'Not a single pot dropped. The rocks became a kitchen.',
  },
  // ── gyeongnam_geoje ──
  {
    id: 'mooring_check',
    npcId: 'chae_geumja',
    regionId: 'gyeongnam_geoje',
    nameKo: '계류줄 · 방현재 점검', nameEn: 'Mooring Line and Fender Check',
    descKo: '계류줄 닳은 데 보고, 방현재는 물때 맞춰 높이 다시 매요. 배 얘기니까 대충은 안 돼요.',
    descEn: "Check the mooring lines for chafe and re-hang the fenders for the tide. It's the boat, so no shortcuts.",
    askKo: '배 손볼 데가 있어요. 대충은 안 되는 일이라 {player} 씨면 믿고 맡길게요.',
    askEn: 'There\'s boat work to do. It can\'t be done halfway, so I\'ll trust you with it, {player}.',
    wage: 11000, minutes: 45, fatigue: 6, hunger: 4, hydration: 5,
    perDay: 2, minLevel: 1, rep: 1,
    questKey: 'job:mooring_check',
    flavorKo: '줄 세 가닥, 방현재 여섯. 배가 부두를 긁지 않는다.',
    flavorEn: 'Three lines, six fenders. The boat no longer scrapes the pier.',
  },
  {
    id: 'bait_set_count',
    npcId: 'chae_pado',
    regionId: 'gyeongnam_geoje',
    nameKo: '손님 미끼통 챙기기', nameEn: 'Packing the Passenger Bait Kits',
    descKo: '손님 수대로 미끼통이랑 뜰채랑 걸레요! 저 혼자 세면 꼭 하나 빠져요. 선장님한테 또 혼나요.',
    descEn: 'One bait bucket, net and rag per passenger! When I count alone, one always goes missing. And the skipper gets me again.',
    askKo: '미끼통 세는 거 같이 해요, {player} 씨! 저 혼자 세면 꼭 하나 빠져요.',
    askEn: 'Count the bait buckets with me, {player}! One always goes missing when I count alone.',
    wage: 7000, minutes: 30, fatigue: 5, hunger: 3, hydration: 3,
    perDay: 3, minLevel: 1,
    questKey: 'job:bait_set_count',
    flavorKo: '열 세트, 열 손님. 파도 씨가 두 번 세고 안심했다.',
    flavorEn: 'Ten kits, ten passengers. Pado counted twice before he relaxed.',
  },
  // ── jeonnam_yeosu ──
  {
    id: 'hotel_luggage',
    npcId: 'oh_gayun',
    regionId: 'jeonnam_yeosu',
    nameKo: '호텔 짐 나르기', nameEn: 'Hotel Luggage Run',
    descKo: '…단체 손님 짐이에요. 로비에서 객실까지. 말은 안 걸어도 돼요. 저도 안 할 거라서요.',
    descEn: "...A tour group's luggage. Lobby to the rooms. You don't have to make conversation. I won't either.",
    askKo: '…짐 나를 사람이 필요해요. 말은 안 걸어도 돼요, {player} 씨.',
    askEn: '…I need someone to carry luggage. You don\'t have to make conversation, {player}.',
    wage: 13000, minutes: 50, fatigue: 8, hunger: 5, hydration: 6,
    perDay: 2, minLevel: 1,
    questKey: 'job:hotel_luggage',
    flavorKo: '가방 서른 개. 엘리베이터 거울에 비친 얼굴이 둘 다 피곤했다.',
    flavorEn: 'Thirty bags. Both faces in the elevator mirror looked tired.',
  },
  {
    id: 'camper_tidy',
    npcId: 'jeong_umi',
    regionId: 'jeonnam_yeosu',
    nameKo: '캠핑카 정리', nameEn: 'Tidying the Camper',
    descKo: '물탱크 채우고, 어닝 걷고, 의자 넷 접어요. 좁은 데 사는 건 정리가 반이에요.',
    descEn: 'Fill the water tank, roll up the awning, fold the four chairs. Living small is half tidying.',
    askKo: '캠핑카 정리 좀 거들어요, {player} 씨. 좁은 데 사는 건 정리가 반이에요.',
    askEn: 'Help me tidy the camper, {player}. Living small is half tidying.',
    wage: 8000, minutes: 35, fatigue: 5, hunger: 3, hydration: 4,
    perDay: 2, minLevel: 1,
    questKey: 'job:camper_tidy',
    flavorKo: '의자 넷을 접으니 캠핑카가 다시 집이 됐다.',
    flavorEn: 'Four chairs folded, and the camper was a home again.',
  },
  // ── chungnam_taean ──
  {
    id: 'hulk_rust_scrape',
    npcId: 'song_gibaek',
    regionId: 'chungnam_taean',
    nameKo: '뱃전 녹 긁기 · 칠하기', nameEn: 'Scraping and Painting the Hull',
    descKo: '뱃전 녹을 긁고 칠해 주게. 이 배는 내 집이라, 비 새면 곤란하구먼.',
    descEn: "Scrape the rust off the hull and paint it. This boat's my house. A leak would be a bother.",
    askKo: '뱃전 녹 좀 긁어 주겠나, {player} 씨. 이 배가 내 집이라서 말이야.',
    askEn: 'Would you scrape the rust off the hull, {player}? This boat\'s my home, you see.',
    wage: 16000, minutes: 75, fatigue: 11, hunger: 8, hydration: 10,
    perDay: 1, minLevel: 1, rep: 1,
    questKey: 'job:hulk_rust_scrape',
    flavorKo: '붉은 녹이 회색 칠 밑으로 들어갔다. 노인은 고맙다는 말 대신 차를 내왔다.',
    flavorEn: 'The red rust went under grey paint. Instead of thanks, the old man brought tea.',
  },
  {
    id: 'storyboard_sort',
    npcId: 'ma_gamgi',
    regionId: 'chungnam_taean',
    nameKo: '콘티 종이 맞추기', nameEn: 'Sorting the Storyboard Pages',
    descKo: '콘티 종이가 바람에 다 섞였어요. 번호대로 맞춰 주세요. 아마요, 마흔두 장일 거예요. 아니, 마흔셋.',
    descEn: 'The wind shuffled all my storyboard pages. Put them back in order. Probably forty-two of them. No, forty-three.',
    askKo: '콘티가 다 섞였어요. 도와주실래요, {player} 씨? 아마 마흔두 장… 아니, 마흔셋.',
    askEn: 'The storyboards are all mixed up. Could you help, {player}? Probably forty-two sheets… no, forty-three.',
    wage: 7000, minutes: 30, fatigue: 5, hunger: 3, hydration: 3,
    perDay: 2, minLevel: 1,
    questKey: 'job:storyboard_sort',
    flavorKo: '마흔세 장이었다. 한 장은 갈매기 그림이었다.',
    flavorEn: 'Forty-three pages. One of them was a drawing of a seagull.',
  },
  // ── jeju ──
  {
    id: 'haenyeo_locker_tidy',
    npcId: 'bu_sundeok',
    regionId: 'jeju',
    nameKo: '해녀 탈의장 정리', nameEn: "Tidying the Divers' Changing Hut",
    descKo: '탈의장 바닥 닦고 테왁은 벽에 걸어라. 남의 망사리는 손대지 말고.',
    descEn: "Mop the changing hut floor and hang the floats on the wall. Don't touch anyone's catch net.",
    askKo: '탈의장 치울 사람 하나 있으면 좋지. 남의 망사리는 손대지 말고, {player} 씨.',
    askEn: 'Wouldn\'t mind someone cleaning the changing room. Just don\'t touch anyone else\'s net bag, {player}.',
    wage: 9000, minutes: 40, fatigue: 6, hunger: 4, hydration: 5,
    perDay: 2, minLevel: 1, rep: 1,
    questKey: 'job:haenyeo_locker_tidy',
    flavorKo: '테왁 아홉 개를 벽에 걸었다. 하나는 임자가 쉬는 중이다.',
    flavorEn: 'Nine floats on the wall. One of them belongs to someone resting.',
  },
  {
    id: 'contest_flyer',
    npcId: 'oh_serin',
    regionId: 'jeju',
    nameKo: '대회 전단 돌리기', nameEn: 'Handing Out Contest Flyers',
    descKo: '항구 한 바퀴 돌면서 낚시하는 분들께 전단 나눠 주세요! 제 계산으로는요, 쉰 장이면 돼요.',
    descEn: 'Walk the harbor and hand these flyers to anyone fishing! By my count, fifty should do it.',
    askKo: '전단 돌리는 거 도와주세요, {player} 씨! 제 계산으로는 쉰 장이면 돼요.',
    askEn: 'Help me hand out flyers, {player}! By my count, fifty should do it.',
    wage: 7000, minutes: 30, fatigue: 5, hunger: 3, hydration: 4,
    perDay: 1, minLevel: 1,
    questKey: 'job:contest_flyer',
    flavorKo: '쉰 장을 다 돌렸다. 두 장은 바람이 먼저 받아 갔다.',
    flavorEn: 'All fifty handed out. The wind took two before anyone else could.',
  },
  {
    id: 'shoot_assist',
    npcId: 'yu_ria',
    regionId: 'jeju',
    nameKo: '촬영 보조', nameEn: 'Shoot Assistant',
    descKo: '반사판 들고, 구도 들어가면 숨 참아요. 진짜로요, 한 컷에 열 번은 찍어요.',
    descEn: "Hold the reflector, and when we're in frame, hold your breath. Really. Ten takes per shot.",
    askKo: '촬영 보조 구해요. 반사판 들 손이 하나 모자라요, {player} 씨.',
    askEn: 'I need a shoot assistant. I\'m one pair of hands short for the reflector, {player}.',
    wage: 12000, minutes: 60, fatigue: 6, hunger: 4, hydration: 6,
    perDay: 1, minLevel: 1,
    questKey: 'job:shoot_assist',
    flavorKo: '열한 번째에 됐다. 반사판 든 팔이 떨린다.',
    flavorEn: 'The eleventh take was the one. My reflector arm is shaking.',
  },
  // ── incheon ──
  {
    id: 'club_tackle_tidy',
    npcId: 'dan_cheolho',
    regionId: 'incheon',
    nameKo: '회사 동호회 채비 정리', nameEn: 'Tidying the Company Club Tackle',
    descKo: '동호회 채비 가방 열 개요. 엉킨 줄 풀고 바늘 수 맞춰 줘요. 총무가 그만뒀거든요. 십 년 만에.',
    descEn: 'Ten tackle bags from the company club. Untangle the lines and count the hooks. Our treasurer quit. After ten years.',
    askKo: '동호회 채비 가방이 열 개 쌓였어요. 총무가 그만뒀거든요, {player} 씨.',
    askEn: 'Ten club tackle bags are piled up. Our treasurer quit, {player}.',
    wage: 9000, minutes: 40, fatigue: 5, hunger: 3, hydration: 3,
    perDay: 2, minLevel: 1,
    questKey: 'job:club_tackle_tidy',
    flavorKo: '가방 열 개, 엉킨 줄 열한 뭉치. 총무가 왜 그만뒀는지 알 것 같다.',
    flavorEn: 'Ten bags, eleven tangles. I think I know why the treasurer quit.',
  },
  {
    id: 'stage_stand_carry',
    npcId: 'ha_minji',
    regionId: 'incheon',
    nameKo: '보면대 · 악기 나르기', nameEn: 'Carrying Stands and Instruments',
    descKo: '보면대 서른 개랑 첼로 케이스요. 부두 무대까지요. 첫 음 전에는 다 서 있어야 해요.',
    descEn: 'Thirty music stands and the cello cases. Down to the pier stage. Everything has to be standing before the first note.',
    askKo: '보면대 나르는 손이 모자라요. 첫 음 전에 다 서 있어야 해요, {player} 씨.',
    askEn: 'I\'m short on hands for the music stands. They all have to be up before the first note, {player}.',
    wage: 10000, minutes: 45, fatigue: 7, hunger: 5, hydration: 5,
    perDay: 1, minLevel: 1,
    questKey: 'job:stage_stand_carry',
    flavorKo: '보면대 서른 개가 바닷바람에 서 있다. 첫 음은 못 들었다.',
    flavorEn: 'Thirty stands standing in the sea wind. I missed the first note.',
  },
  // ── 298차 축제 일손(축제 달에만 · 절정 주 품삯 ×1.3) ──
  {
    id: 'fest_sokcho_grill', npcId: 'okseon', regionId: 'gangwon_sokcho', festivalId: 'sokcho_sandfish_fest',
    nameKo: '축제 구이 좌판 거들기', nameEn: 'Helping at the Festival Grill Stall',
    descKo: '속초항 축제장 구이 좌판. 양미리 · 도루묵을 연탄불에 올리고 뒤집고 담는다. 연기 쪽에 서는 사람이 늘 모자라다.',
    descEn: 'The grill stall at the Sokcho Port festival. Sand lance and sandfish onto the briquettes, flip, serve. Nobody wants the smoky side.',
    askKo: '축제 좌판에 손이 모자라. 연기 쪽 설 사람이 없어, {player} 씨. 양미리 좀 뒤집어 줘.',
    askEn: 'The festival stall is short on hands. Nobody will stand on the smoky side, {player}. Come flip some sand lance.',
    wage: 16000, minutes: 60, fatigue: 9, hunger: 4, hydration: 9, perDay: 2, minLevel: 1, rep: 1,
    questKey: 'job:fest_sokcho_grill',
    flavorKo: '연탄불 앞에서 한 시간. 옷에서 도루묵 냄새가 난다.', flavorEn: 'An hour over the briquettes. My clothes smell of sandfish.',
  },
  {
    id: 'fest_busan_inspect', npcId: 'chae_surim', regionId: 'busan', festivalId: 'busan_jagalchi_fest',
    nameKo: '축제 수조 점검 돕기', nameEn: 'Helping Check the Festival Tanks',
    descKo: '자갈치축제 활어 수조 백 개. 수온계 읽고 죽은 고기 건지고 산소 호스 확인. 표에 적는 손이 하나 더 필요하다.',
    descEn: 'A hundred live tanks at the Jagalchi festival. Read the thermometers, net the dead ones, check the air hoses. One more hand on the clipboard.',
    askKo: '수조 백 개를 혼자 돌 수는 없어요. 표 적는 것만 맡아 주실래요, {player} 씨?',
    askEn: "I can't walk a hundred tanks alone. Could you take the clipboard, {player}?",
    wage: 17000, minutes: 60, fatigue: 6, hunger: 4, hydration: 5, perDay: 2, minLevel: 1, rep: 1,
    questKey: 'job:fest_busan_inspect',
    flavorKo: '수조 백 개, 수온 백 줄. 고등어 수조가 제일 붐볐다.', flavorEn: 'A hundred tanks, a hundred temperatures. The mackerel tanks were the busiest.',
  },
  {
    id: 'fest_pohang_booth', npcId: 'han_bom', regionId: 'gyeongbuk_pohang', festivalId: 'pohang_gwamegi_fest',
    nameKo: '과메기 시식 부스 거들기', nameEn: 'Helping at the Gwamegi Tasting Booth',
    descKo: '아라광장 시식 부스. 과메기 껍질 벗기고 김 · 미역 · 쪽파를 접시에 맞춘다. 줄이 광장 끝까지 선다.',
    descEn: 'The tasting booth at Ara Plaza. Peel the gwamegi, plate it with laver, seaweed and chives. The line runs to the end of the square.',
    askKo: '시식 부스 줄이 끝이 안 보여. 접시 맞추는 손 하나만 빌려줘, {player} 씨.',
    askEn: "The tasting line never ends. Lend me one pair of hands for plating, {player}.",
    wage: 15000, minutes: 60, fatigue: 7, hunger: 2, hydration: 5, perDay: 2, minLevel: 1, rep: 1,
    questKey: 'job:fest_pohang_booth',
    flavorKo: '접시 사백 개. 손끝에 과메기 기름이 배었다.', flavorEn: 'Four hundred plates. Gwamegi oil soaked into my fingertips.',
  },
  {
    id: 'fest_geoje_unload', npcId: 'chae_geumja', regionId: 'gyeongnam_geoje', festivalId: 'geoje_cod_fest',
    nameKo: '축제 대구 하역', nameEn: 'Unloading Festival Cod',
    descKo: '외포항 축제장으로 들어오는 대구 상자. 배에서 매대까지 나르고 크기별로 가른다. 새벽 배가 제일 많다.',
    descEn: 'Cod crates coming into the Oepo festival grounds. Carry them from boat to stall and sort by size. The dawn boats bring the most.',
    askKo: '대구 상자가 배마다 서른 개야. 매대까지 같이 날라 줘, {player} 씨.',
    askEn: 'Thirty cod crates a boat. Help me carry them to the stalls, {player}.',
    wage: 18000, minutes: 60, fatigue: 11, hunger: 6, hydration: 7, perDay: 2, minLevel: 1, rep: 1,
    questKey: 'job:fest_geoje_unload',
    flavorKo: '대구 상자 아흔 개. 팔이 대구 무게를 기억한다.', flavorEn: 'Ninety crates of cod. My arms remember the weight.',
  },
  {
    id: 'fest_jeju_stage', npcId: 'yu_ria', regionId: 'jeju', festivalId: 'jeju_mosulpo_yellowtail_fest',
    nameKo: '방어축제 무대 진행 보조', nameEn: 'Stage Assistant at the Yellowtail Festival',
    descKo: '모슬포항 본무대. 맨손잡기 참가자 번호표 나눠 주고 큐 카드 들고 마이크 줄 정리. 진행자 옆에 서는 일이다.',
    descEn: 'The main stage at Moseulpo Port. Hand out bare-hand-catch numbers, hold cue cards, keep the mic cables tidy. You stand beside the host.',
    askKo: '무대 옆에 설 사람이 필요해요. 큐 카드만 들고 있으면 돼요, {player} 씨. 카메라는 내가 받을게요.',
    askEn: "I need someone beside the stage. Just hold the cue cards, {player}. I'll take the camera.",
    wage: 16000, minutes: 60, fatigue: 6, hunger: 4, hydration: 5, perDay: 2, minLevel: 1, rep: 1,
    questKey: 'job:fest_jeju_stage',
    flavorKo: '큐 카드 여든 장. 방어 맨손잡기는 한 번도 못 봤다.', flavorEn: 'Eighty cue cards. I never once saw the bare-hand catch.',
  },
  {
    id: 'fest_ulleung_supply', npcId: 'oh_sera', regionId: 'ulleungdo', festivalId: 'ulleung_squid_fest',
    nameKo: '축제 물품 나르기', nameEn: 'Hauling Festival Supplies',
    descKo: '저동항 특설무대까지 편의점 물 · 얼음 · 종이컵. 축제 사흘은 가게가 섬 전체를 먹인다.',
    descEn: 'Water, ice and paper cups from the store to the Jeodong stage. For three festival days the shop feeds the whole island.',
    askKo: '축제 때는 가게가 섬을 다 먹여요. 얼음 좀 무대까지 날라 줘요, {player} 씨.',
    askEn: 'During the festival this shop feeds the island. Haul some ice to the stage for me, {player}.',
    wage: 17000, minutes: 60, fatigue: 10, hunger: 5, hydration: 8, perDay: 2, minLevel: 1, rep: 1,
    questKey: 'job:fest_ulleung_supply',
    flavorKo: '얼음 스무 봉지, 물 마흔 짝. 저동항이 오징어 냄새로 가득하다.', flavorEn: 'Twenty bags of ice, forty crates of water. Jeodong Port smells of squid.',
  },
  {
    id: 'fest_taean_sign', npcId: 'ma_gamgi', regionId: 'chungnam_taean', festivalId: 'taean_daeha_fest',
    nameKo: '축제 매대 글씨 쓰기', nameEn: 'Lettering the Festival Stalls',
    descKo: '백사장항 매대 서른 곳의 가격표 · 안내판. 붓글씨로 대하 · 꽃게 값을 쓴다. 글은 써도 값은 물어서 쓴다.',
    descEn: 'Price boards and signs for thirty stalls at Baeksajang Port. Brush the prawn and crab prices. Ask before you write a number.',
    askKo: '매대 글씨를 서른 장 써야 해요. 저 혼자는 마감이 또 늦어요, {player} 씨.',
    askEn: "Thirty stall signs to letter. Alone I'll miss another deadline, {player}.",
    wage: 15000, minutes: 60, fatigue: 5, hunger: 3, hydration: 4, perDay: 2, minLevel: 1, rep: 1,
    questKey: 'job:fest_taean_sign',
    flavorKo: '안내판 서른 장. 「꽃게」를 서른 번 썼더니 꽃게가 글자로 보인다.', flavorEn: 'Thirty signs. After writing "crab" thirty times, crabs look like letters.',
  },
  {
    id: 'fest_incheon_booth', npcId: 'dan_cheolho', regionId: 'incheon', festivalId: 'incheon_sorae_fest',
    nameKo: '동호회 축제 부스 지키기', nameEn: 'Minding the Club Festival Booth',
    descKo: '소래포구축제 회사 동호회 부스. 낚시 체험 줄 세우고 사은품 나눠 주고 저울 눈금을 손님 앞에서 보여 준다.',
    descEn: 'The company club booth at the Soraepogu festival. Queue the casting game, hand out prizes, show the scale readings to customers.',
    askKo: '부스를 혼자 지키고 있어요. 저울 눈금 보여 주는 것만 맡아 줘요, {player} 씨.',
    askEn: "I'm minding the booth alone. Just show people the scale readings, {player}.",
    wage: 15000, minutes: 60, fatigue: 6, hunger: 4, hydration: 5, perDay: 2, minLevel: 1, rep: 1,
    questKey: 'job:fest_incheon_booth',
    flavorKo: '저울 눈금을 백 번 보여 줬다. 꽃게 값은 한 번도 깎이지 않았다.', flavorEn: 'I showed the scale a hundred times. Nobody haggled the crab price once.',
  },
  {
    id: 'fest_yeosu_guide', npcId: 'oh_gayun', regionId: 'jeonnam_yeosu', festivalId: 'yeosu_seomchelin_fest',
    nameKo: '페스타 손님 안내', nameEn: 'Guiding Festa Visitors',
    descKo: '구항 페스타 안내 부스. 섬별 음식 부스 지도 나눠 주고 호텔 셔틀 시간을 외워 답한다.',
    descEn: 'The information booth at the old-harbor festa. Hand out island food-booth maps and recite the hotel shuttle times.',
    askKo: '안내 부스에 사람이 하나 더 필요해요. 셔틀 시간표만 외우면 돼요, {player} 씨.',
    askEn: 'I need one more person at the info booth. Just memorize the shuttle timetable, {player}.',
    wage: 15000, minutes: 60, fatigue: 5, hunger: 3, hydration: 4, perDay: 2, minLevel: 1, rep: 1,
    questKey: 'job:fest_yeosu_guide',
    flavorKo: '지도 삼백 장. 셔틀 시간표가 꿈에 나올 것 같다.', flavorEn: 'Three hundred maps. The shuttle timetable will haunt my dreams.',
  },
];

/**
 * 388차 — 이력: 그 사람과 처음 엮이는 이야기를 끝내야 일을 맡긴다(사용자 「해 본 이력이 있어야 같은 일을 맡길 수 있게」).
 * 일감마다 따로 적은 `requiresQuest`가 먼저다. 어촌계 공동작업은 M1-10 「공동작업」 목표가 이 일감 자체라
 * 마친 뒤가 아니라 받은 뒤부터 연다(`opensWith` — 389차).
 */
const JOB_HISTORY: Record<string, string> = {
  net_mend: 'N03-1', fish_prep_assist: 'M2-04', tank_count_assist: 'N23-1', old_tackle_sort: 'N07-1',
  deck_wash: 'M3-01', lifejacket_sort: 'N08-2', night_stock_sort: 'N10-1', rock_kitchen_carry: 'N09-1',
  mooring_check: 'M4-01', bait_set_count: 'M4-03', hotel_luggage: 'N12-1', camper_tidy: 'N12-2',
  hulk_rust_scrape: 'M4-07', storyboard_sort: 'N13-1', haenyeo_locker_tidy: 'N01-5', contest_flyer: 'M5-03',
  shoot_assist: 'N14-1', club_tackle_tidy: 'N17-1', stage_stand_carry: 'N17-2',
  fest_sokcho_grill: 'M1-02', fest_busan_inspect: 'N23-1', fest_pohang_booth: 'N09-1', fest_geoje_unload: 'M4-01',
  fest_jeju_stage: 'N14-1', fest_ulleung_supply: 'M6-01', fest_taean_sign: 'N13-1', fest_incheon_booth: 'N17-1',
  fest_yeosu_guide: 'N12-1',
};
for (const j of DAY_JOBS) j.requiresQuest ??= JOB_HISTORY[j.id];

/**
 * 388차 — 이야기 안의 운반(일감이 아니다 — 품삯 없이 그 편의 목표가 센다).
 * 받는 순간 물건을 자리 수만큼 쥐여 주고, 자리마다 하나씩 내려놓으면 `objectiveKey` 이벤트가 하나씩 오른다.
 */
export interface StoryDeliveryDef {
  questId: string;
  /** 목표(custom)의 placeKey — 자리 하나에 1 */
  objectiveKey: string;
  itemId: string;
  spots: DeliverySpotDef[];
}

export const STORY_DELIVERIES: StoryDeliveryDef[] = [
  // M6-05 「외출증」 — 정옥선 좌판에서 아침마다 얼음을 받아 가던 단골 횟집 세 곳(속초 동명항 앞 횟집 골목)
  {
    questId: 'M6-05', objectiveKey: 'ice:m605-drop', itemId: 'quest_ice_crate',
    spots: [
      { id: 'dongmyeong', poiName: '동명항횟집', labelKo: '동명항횟집 앞', labelEn: 'outside Dongmyeonghang Sashimi House', sayKo: '', sayEn: '' },
      { id: 'sinssine', poiName: '신씨네횟집', labelKo: '신씨네횟집 앞', labelEn: 'outside Sinssine Sashimi House', sayKo: '', sayEn: '' },
      { id: 'daepyeongyang', poiName: '대평양횟집', labelKo: '대평양횟집 앞', labelEn: 'outside Daepyeongyang Sashimi House', sayKo: '', sayEn: '' },
    ],
  },
];

export function storyDeliveryOf(questId: string): StoryDeliveryDef | undefined {
  return STORY_DELIVERIES.find((d) => d.questId === questId);
}

/** 298차 — 축제 일손은 그 축제 달에만 뜬다(`now` = KST 실시간 · dev가 옮긴 시계) */
export function dayJobsOfNpc(npcId: string, regionId: string, now: Date = new Date()): DayJobDef[] {
  return DAY_JOBS.filter((j) => j.npcId === npcId && j.regionId === regionId && jobOpenAt(j, now));
}

/** 축제 일손이면 축제 달 · 절정 안인가 — 아니면 늘 참 */
export function jobOpenAt(job: DayJobDef, now: Date): boolean {
  if (!job.festivalId) return true;
  const f = festivalById(job.festivalId);
  return !!f && festivalPhase(f, now) !== 'none';
}

/** 298차 — 절정 주 축제 일손 품삯 배율(아니면 1) */
export function jobWageMultAt(job: DayJobDef, now: Date): number {
  if (!job.festivalId) return 1;
  const f = festivalById(job.festivalId);
  return f && festivalPhase(f, now) === 'peak' ? FESTIVAL_JOB_PEAK_WAGE : 1;
}

export function getDayJob(id: string): DayJobDef | undefined {
  return DAY_JOBS.find((j) => j.id === id);
}

/** 388차 — 오늘 맡길 자리(같은 날 · 같은 몫이면 늘 같은 자리 — 불러오기로 다시 굴리지 못한다) */
export function pickDeliverySpot(spots: readonly DeliverySpotDef[], day: number, nth: number): DeliverySpotDef | undefined {
  if (spots.length === 0) return undefined;
  let h = (day * 2654435761 + nth * 40503 + 7) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0; h = Math.imul(h, 0x2c1b3c6d) >>> 0; h = (h ^ (h >>> 12)) >>> 0;
  return spots[h % spots.length];
}

/** 388차 — 운반 길이(칸)에 따른 조건: 품삯 배율과 얼음이 버티는 시간(초 · 가까우면 null = 녹지 않는다) */
export interface DeliveryTerms {
  wageMult: number;
  meltSec: number | null;
}

/**
 * 388차 — 거리에 비례한 품삯 · 녹는 시간(사용자 「가까우면 녹지 않게, 먼 곳은 녹게, 단 보상 좀 더 많이 — 거리 · 녹는 시간 비례」).
 *  - `nearTiles` 안 = 배율 1 · 녹지 않음
 *  - 그 밖 = 배율 1 + (거리 − near) × perTile (상한 maxMult) · 버티는 시간 = 걸어서 걸리는 시간 × slack
 */
export function deliveryTerms(pathTiles: number): DeliveryTerms {
  const J = TUNING.job;
  const d = Math.max(0, pathTiles);
  if (d <= J.deliveryNearTiles) return { wageMult: 1, meltSec: null };
  const wageMult = Math.min(J.deliveryMaxMult, 1 + (d - J.deliveryNearTiles) * J.deliveryMultPerTile);
  const meltSec = (d / J.walkTilesPerSec) * J.meltSlack;
  return { wageMult, meltSec };
}

/** 388차 — 녹은 정도 0 ~ 1(버티는 시간이 지나면 녹기 시작해 그만큼 더 지나면 다 녹는다) */
export function deliveryMelt(terms: DeliveryTerms, carriedSec: number): number {
  if (terms.meltSec === null) return 0;
  return Math.max(0, Math.min(1, (carriedSec - terms.meltSec) / terms.meltSec));
}

/** 388차 — 받을 품삯: 기본 × 거리 배율 × (1 − 녹은 정도 × (1 − 바닥)) — 다 녹아도 바닥 비율 밑으로는 내려가지 않는다 */
export function deliveryWage(baseWage: number, terms: DeliveryTerms, carriedSec: number): number {
  const melt = deliveryMelt(terms, carriedSec);
  const keep = 1 - melt * (1 - TUNING.job.meltWageFloor);
  return Math.max(0, Math.round((baseWage * terms.wageMult * keep) / 100) * 100);
}
