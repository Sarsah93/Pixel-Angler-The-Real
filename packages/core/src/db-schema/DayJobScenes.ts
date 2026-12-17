/**
 * @file DayJobScenes.ts
 * @description 390차 — 앞 이야기가 없는 일감의 짧은 연출(그 사람 말투로 시작 한마디 · 일하는 동안 · 끝 한마디).
 *
 * 사용자 결정(388 답 9 「(가) 연출만」 · 390 「일감 짧은 연출 진행해줘」).
 *  - 이야기에서 같은 일을 해 본 일감(얼음 나르기 = 운반 · 공동작업 = 놀이 창)은 손으로 한다. 나머지 일감은 장면으로 맺는다.
 *  - 고르는 순간 품삯이 들어오지 않는다 — 그 사람이 일을 맡기는 말 → 일하는 동안(주인공의 혼잣말 · 일 소리) → 끝내고 하는 말 → 품삯.
 *  - 말투는 STORY_SPEC §8-4(사람마다 말끝 묶음 · 토막 금지 · 노인들은 사투리 조금) · 293 일감 대사(`askKo`)와 같은 결.
 *  - 일하는 동안의 혼잣말은 일감의 `flavorKo`를 쓴다(대화창 배경 나레이션이 아니라 주인공의 속말 — 274 규칙과 같은 자리).
 * 몸짓(`endAct`)은 필드에 그 사람이 서 있으면 무대가, 없으면 대화창이 지문으로 대신한다.
 */
import type { TalkActId } from '../types/Story.js';

export interface DayJobScene {
  /** 일을 맡기며 하는 말(일 시작) */
  startKo: string;
  startEn: string;
  /** 끝내고 하는 말(품삯 앞) */
  endKo: string;
  endEn: string;
  /** 끝 말과 함께 하는 몸짓 */
  endAct?: TalkActId;
  /** 일하는 동안 들리는 소리(client 효과음 키 — 없으면 걸음 소리) */
  sfx?: string;
}

export const DAY_JOB_SCENES: Record<string, DayJobScene> = {
  net_mend: {
    startKo: '코 터진 데부터 고르게. 매듭은 두 번 감고, 당겨서 확인하고.',
    startEn: "Pick out the torn meshes first. Wrap each knot twice, then pull it to check.",
    endKo: '음, 이 정도면 고기가 안 새겠네. 받게.', endEn: "Hm. Fish won't slip through that. Take it.",
    endAct: 'nod', sfx: 'knife_cut',
  },
  fish_prep_assist: {
    startKo: '…비늘은 꼬리에서 머리 쪽으로요. 도마는 제가 닦을게요.',
    startEn: "...Scale from tail to head. I'll wipe the boards.",
    endKo: '…고마워요. 오늘은 칼이 덜 무거웠어요.', endEn: '...Thanks. The knife felt lighter today.',
    sfx: 'knife_scale',
  },
  tank_count_assist: {
    startKo: '수조마다 수온 먼저 재고, 폐사는 건져서 바로 적어 주세요. 기억 말고 기록으로요.',
    startEn: 'Take the temperature of each tank first, then net the dead ones and note them straight away. On paper, not from memory.',
    endKo: '숫자가 맞네요. 규정대로 해 주셔서 고마워요.', endEn: 'The numbers add up. Thank you for doing it by the book.',
    sfx: 'rinse',
  },
  old_tackle_sort: {
    startKo: '녹이 바늘 끝까지 먹은 건 버려. 끝이 살아 있으면 남기고. 루어는 그냥 둬.',
    startEn: "If the rust has reached the point, bin it. If the point's still good, keep it. Leave the lures alone.",
    endKo: '쓸 만한 게 반은 되네. 루어 상자는 안 열었지? 됐어, 받아.', endEn: "Half of it's still usable. You didn't open the lure box, right? Good. Here.",
    sfx: 'item_move',
  },
  deck_wash: {
    startKo: '물은 위에서 아래로 뿌려라. 얼음은 두 상자씩만 들고. 허리 나간다.',
    startEn: 'Hose from the top down. Ice two crates at a time, no more. Your back will go.',
    endKo: '됐다. 받아라.', endEn: "That'll do. Take it.",
    endAct: 'nod', sfx: 'rinse',
  },
  lifejacket_sort: {
    startKo: '명단은 제가 부를게요. 이름 하나에 조끼 하나씩 걸어 주세요.',
    startEn: "I'll read out the list. Hang one jacket for each name.",
    endKo: '열두 분 다 맞아요. 덕분에 일찍 끝났어요, 고마워요.', endEn: 'All twelve match. We finished early thanks to you.',
    sfx: 'item_move',
  },
  night_stock_sort: {
    startKo: '전표 위에서부터 해. 빈 상자는 뒤로 빼고.',
    startEn: 'Start from the top of the slip. Empty crates go to the back.',
    endKo: '끝났네. 질문 하나 했지. 그 정도면 됐어. 받아.', endEn: "Done. You asked one question. That's fine. Here.",
    sfx: 'storage_in',
  },
  rock_kitchen_carry: {
    startKo: '버너가 제일 무거워요! 냄비는 제가 들게요. 아마도요!',
    startEn: "The burner's the heaviest! I'll take the pot. Probably!",
    endKo: '하나도 안 떨어뜨렸어요! 진짜 처음이에요. 이거 받아요!', endEn: "Nothing dropped! That's a first, honestly. Here, take this!",
    endAct: 'laugh', sfx: 'item_drop',
  },
  mooring_check: {
    startKo: '닳은 데는 손가락으로 훑어 보면 알아요. 방현재는 물 들어오는 쪽에 한 뼘 더 높게 매요.',
    startEn: 'Run your fingers along the line and you will feel the worn spots. Tie the fenders a hand higher on the side the tide comes in.',
    endKo: '줄이 다 살았네요. 이 배가 오늘 밤은 편히 자겠어요. 받아 둬요.', endEn: 'Every line is sound. This boat will sleep easy tonight. Take this.',
    sfx: 'trap_haul',
  },
  bait_set_count: {
    startKo: '미끼통 하나, 뜰채 하나, 걸레 하나요! 제가 부르면 하나씩 놔 주세요!',
    startEn: "One bait tub, one net, one rag! Put one down each time I call!",
    endKo: '열 세트 맞아요! 두 번 셌어요! 이번엔 선장님한테 안 혼나요!', endEn: "Ten sets! I counted twice! The skipper won't yell this time!",
    endAct: 'laugh', sfx: 'item_move',
  },
  hotel_luggage: {
    startKo: '…큰 가방 먼저요. 바퀴 없는 건 들어 주세요.',
    startEn: "...Big bags first. Carry the ones without wheels.",
    endKo: '…끝났네요. 말 안 걸어 줘서 고마웠어요.', endEn: "...Done. Thanks for not making conversation.",
    endAct: 'look_away', sfx: 'item_drop',
  },
  camper_tidy: {
    startKo: '물탱크는 넘치기 직전까지요. 의자는 접어서 침대 밑에 넣어요.',
    startEn: 'Fill the water tank right up to the brim. Fold the chairs and slide them under the bed.',
    endKo: '봐요, 다시 집이 됐잖아요. 정리가 반이라니까요.', endEn: "See? It's a home again. I told you, tidying is half of it.",
    sfx: 'unplace',
  },
  hulk_rust_scrape: {
    startKo: '녹은 쇠솔로 결대로 긁게. 칠은 얇게 두 번이 한 번보다 낫네.',
    startEn: 'Scrape the rust with the wire brush, along the grain. Two thin coats beat one thick one.',
    endKo: '됐구먼. 이 배도 한 해는 더 버티겠어. 차나 한잔하고 가게.', endEn: "There we are. She'll hold another year. Have a cup of tea before you go.",
    endAct: 'nod', sfx: 'hammer',
  },
  storyboard_sort: {
    startKo: '번호가 오른쪽 위에 있어요. 아니, 왼쪽 위인가. 아무튼 위에요.',
    startEn: "The numbers are top right. No, top left? Anyway, at the top.",
    endKo: '마흔셋 맞네요! 이 갈매기 그림은 제가 그린 거예요. 아마도요.', endEn: "Forty-three, right! This seagull drawing is mine. Probably.",
    endAct: 'laugh', sfx: 'flip',
  },
  haenyeo_locker_tidy: {
    startKo: '바닥은 물 빼고 닦아라. 테왁은 이름 적힌 데 걸고.',
    startEn: 'Drain the floor before you mop it. Hang each float where its name is written.',
    endKo: '깨끗하다. 남의 망사리는 하나도 안 건드렸지? 됐다, 받어.', endEn: "Clean. You didn't touch anyone's net bag, did you? Good. Take it.",
    endAct: 'nod', sfx: 'rinse',
  },
  contest_flyer: {
    startKo: '방파제 쪽 먼저요! 제 계산으로는 거기 낚시하시는 분이 제일 많아요.',
    startEn: 'Breakwater first! By my calculation, that is where most of the anglers are.',
    endKo: '쉰 장 다 나갔어요! 바람이 가져간 두 장도 누가 읽겠죠, 아마.', endEn: "All fifty gone! Somebody will read the two the wind took, probably.",
    sfx: 'flip',
  },
  shoot_assist: {
    startKo: '해가 구름 뒤로 들어가기 전에 찍어요. 반사판은 얼굴 쪽으로 살짝만요.',
    startEn: 'We shoot before the sun goes behind the clouds. Tilt the reflector just slightly toward the face.',
    endKo: '열한 번째가 됐어요. 팔 떨린 건 사진에 안 나왔어요, 걱정 마요.', endEn: "The eleventh take worked. Your shaking arm didn't show, don't worry.",
    sfx: 'tab',
  },
  club_tackle_tidy: {
    startKo: '엉킨 건 잘라도 돼요. 총무가 못 버리고 둔 거라서요.',
    startEn: "You can cut the tangled ones. The secretary just couldn't bring himself to throw them out.",
    endKo: '열 개 다 됐네요. 총무 자리는… 아니에요, 농담이에요. 받아요.', endEn: "All ten done. About the secretary job... no, I'm joking. Here.",
    endAct: 'laugh', sfx: 'item_move',
  },
  stage_stand_carry: {
    startKo: '보면대는 다리 셋을 다 펴서 세워 주세요. 첼로 케이스는 눕히지 말고요.',
    startEn: "Open all three legs of each stand. Don't lay the cello cases down.",
    endKo: '다 섰어요. 바람에 하나도 안 넘어졌어요. 첫 음 전에 해 주셔서 다행이에요.', endEn: "They're all up, and not one blew over. I'm glad you made it before the first note.",
    sfx: 'place',
  },
  fest_sokcho_grill: {
    startKo: '양미리는 노릇하면 한 번만 뒤집어. 자꾸 만지면 부서진다.',
    startEn: "Turn the sand lances once, when they go golden. Keep poking them and they fall apart.",
    endKo: '연기 다 마셨지? 수고했다. 받어.', endEn: "Swallowed all the smoke, didn't you? Good work. Take it.",
    endAct: 'nod', sfx: 'sizzle',
  },
  fest_busan_inspect: {
    startKo: '수조 번호, 수온, 폐사 수. 세 칸만 채우시면 돼요.',
    startEn: 'Tank number, temperature, deaths. Just fill in those three columns.',
    endKo: '백 줄 다 채워졌네요. 고등어 수조는 제가 다시 볼게요. 고마워요.', endEn: "All hundred rows filled. I'll check the mackerel tank again myself. Thank you.",
    sfx: 'rinse',
  },
  fest_pohang_booth: {
    startKo: '과메기 한 점에 김 한 장, 미역 조금, 쪽파 하나요! 접시마다 똑같이요!',
    startEn: 'One piece of gwamegi, one sheet of laver, a little seaweed, one scallion! The same on every plate!',
    endKo: '사백 접시요! 손에서 과메기 냄새 나죠? 저도요!', endEn: "Four hundred plates! Your hands smell of gwamegi, right? Mine too!",
    endAct: 'laugh', sfx: 'plate',
  },
  fest_geoje_unload: {
    startKo: '상자는 아가미 쪽을 위로 해서 날라요. 크기는 매대에서 갈라요.',
    startEn: 'Carry the crates gill-side up. We sort by size at the stall.',
    endKo: '아흔 상자예요. 팔 아프죠? 오늘 밤엔 대구탕 끓여 먹어요.', endEn: "Ninety crates. Your arms ache, don't they? Make yourself cod soup tonight.",
    sfx: 'trap_haul',
  },
  fest_jeju_stage: {
    startKo: '번호표는 참가자 손목에 채워요. 큐 카드는 진행자 눈높이로 들어 주세요.',
    startEn: "Put the number tags on the entrants' wrists. Hold the cue cards at the host's eye level.",
    endKo: '무대 잘 끝났어요. 방어는 못 봤죠? 제가 찍었어요, 이따 보여 줄게요.', endEn: "The stage went well. You didn't see the yellowtail, did you? I shot it. I'll show you later.",
    sfx: 'flip',
  },
  fest_ulleung_supply: {
    startKo: '얼음은 녹기 전에 무대 뒤 그늘에 놔 줘요. 물은 두 짝씩이요.',
    startEn: 'Get the ice into the shade behind the stage before it melts. Water two cases at a time.',
    endKo: '축제 사흘 중에 오늘이 제일 바빴어요. 받아요, 수고했어요.', endEn: 'Of the three festival days, today was the busiest. Here, thanks for your work.',
    sfx: 'storage_in',
  },
  fest_taean_sign: {
    startKo: '값은 상인분들한테 꼭 물어보고 써요. 저는 늘 틀려서요.',
    startEn: 'Always ask the stallholders for the price before you write it. I always get it wrong.',
    endKo: '서른 장 다 썼네요. 「꽃게」 글씨가 제 것보다 나아요. 진짜로요.', endEn: 'All thirty done. Your "blue crab" looks better than mine. Really.',
    sfx: 'flip',
  },
  fest_incheon_booth: {
    startKo: '손님 앞에서 저울을 영에 맞추고 올리세요. 그게 다예요.',
    startEn: "Zero the scale in front of the customer, then weigh. That's all.",
    endKo: '깎아 달라는 분이 한 분도 없었다니, 동호회 생기고 처음이에요.', endEn: 'Not a single customer haggled. First time since the club started.',
    sfx: 'item_move',
  },
  fest_yeosu_guide: {
    startKo: '…셔틀은 정시하고 삼십 분에 있어요. 그것만 기억하시면 돼요.',
    startEn: '...The shuttle runs on the hour and the half hour. That is all you need to remember.',
    endKo: '…지도 삼백 장이요. 오늘은 제가 말을 좀 많이 했네요.', endEn: "...Three hundred maps. I talked rather a lot today.",
    endAct: 'look_away', sfx: 'flip',
  },
};

/** 그 일감의 짧은 연출(없으면 null — 운반 · 손일은 따로) */
export function dayJobSceneOf(jobId: string): DayJobScene | null {
  return DAY_JOB_SCENES[jobId] ?? null;
}
