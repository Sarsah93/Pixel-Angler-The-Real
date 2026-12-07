/**
 * @file PetLateBreeds.ts
 * @description 367차 — 늦은 품종 이야기: 사연이 들어오는 때 · 열두 편 · 병원 게시판 · 등록 브리더 · 맹견 사육허가 다섯 단계 · 허가를 마친 집의 이득
 *
 * 사용자 결정(367 묻기 두 묶음 — `.agents/PET_SPEC.md` §6):
 *  - 첫 고양이든 첫 강아지든 한 마리와 7일 넘게 지내고 정이 60을 넘으면 첫 사연이 들어온다. 그 뒤로 며칠마다 하나씩.
 *  - 만나는 길 = 마을 인물의 사연(소유권 포기 · 은퇴) + 동물병원 게시판(구조 · 파양).
 *  - 브리더 = 도시 한 곳의 등록 브리더 · 실제 시세 — 부산 감천 동물병원에서 건강검진을 마치고 넘겨받는다(지도에 새 건물을 세우지 않는다).
 *  - 핏불테리어 = 맹견 사육허가 다섯 단계(동물등록 · 중성화 · 책임보험 · 기질평가 · 소유자 교육) · 밖에서는 입마개와 짧은 줄(368 산책).
 *  - 다섯 단계를 마친 집의 이득(넷 다):
 *      ① 책임보험이 집 아이들 모두의 진료비 · 약값을 반으로 ② 소유자 교육을 마쳐 훈련이 두 배로 빠르고 정도 잘 붙는다
 *      ③ 개를 무서워하던 이웃의 시선이 바뀐다(허가 뒤 함께 걸으면 정이 천천히 오른다 — 368 · 칭호 「편견 너머」)
 *      ④ 든든한 짝 — 텃밭 · 집 지키기가 가장 세다(368 · `petGuardStrength`)
 *  - 품종마다 한 편씩 — 늦은 품종 열하나 + 브리더 소개 한 편 = 열두 편. 한 편은 짧은 대화 두세 번.
 *
 * 이 파일은 데이터와 판정만. 대화 창 · 병원 창 · 이름 짓기는 클라이언트.
 */
import type { PermitStepId, PetBreedId, PetRoute, PetState } from '../types/Pets.js';
import { particle } from '../rules/KoreanPhrase.js';
import { PET_BREEDS } from '../db-schema/PetDatabase.js';
import { createPet } from './PetSim.js';
import { kstDayIndex } from './FarmSim.js';
import { kstWeekIndex, seededRandom, VET_PRICES } from './PetClinic.js';

// ── 사연이 들어오는 때 ─────────────────────────────────

/** 첫 아이와 지낸 날 수 · 정(사용자 결정 「7일 · 정 60」) */
export const LATE_UNLOCK_DAYS = 7;
export const LATE_UNLOCK_AFFECTION = 60;
/** 사연과 사연 사이(KST 날) */
export const LATE_STORY_GAP_DAYS = 3;

/** 사연이 어디서 오나 — 인물(대화) · 병원 게시판 · 브리더 소개(게시판) */
export type LateStoryKind = 'npc' | 'board' | 'breeder';

export interface LateStoryDef {
  id: string;
  kind: LateStoryKind;
  /** 데려오는 아이(브리더 소개 편은 없다) */
  breedId?: PetBreedId;
  route: PetRoute;
  /** 인물 사연 — 그 사람 · 그 사람이 사는 데이터 지역 */
  npcId?: string;
  regionKey?: string;
  /** 들어오는 차례 */
  order: number;
  /** 제목(사람 말 — 일지 · 게시판) */
  titleKo: string;
  sex: 'm' | 'f';
  ageMonths: number;
  /** 부르던 이름(데려가며 바꿀 수 있다) */
  callName: string;
  /** 데려갈 때 낼 돈(원) — 인물 사연 0 · 게시판 입양비 */
  fee: number;
  neutered: boolean;
  vaccinated: boolean;
  /** 들인 날의 정(이미 사람 손을 탄 아이는 높다) */
  affection: number;
  /** 게시판 공고의 둘째 줄(품종 · 성별 · 나이 — 게시판 편)  */
  noticeKo?: string;
  /** 사연 — 그 사람(또는 수의사)의 말 · 주인공의 말(`> `로 시작) */
  talkKo: string[];
  /** 데려가겠다고 했을 때 그 사람의 말 */
  takeKo: string[];
  /** 「조금 생각해 볼게요」에 그 사람의 말 */
  waitKo: string;
  /** 그 사람이 함께 넘겨주는 것(이동장 · 켄넬 · 사료) — 아이템 id는 클라이언트가 정한다 */
  gives?: ('carrier' | 'kennel' | 'kibble')[];
}

/**
 * 열두 편 — 앞 차례부터 들어온다. 인물 사연은 그 사람의 고장이 열려 있어야 들어온다(클라이언트가 `canMeet`으로 거른다).
 * 첫 편들은 속초 사람이라 첫 고장에서 바로 만난다.
 */
export const LATE_STORIES: readonly LateStoryDef[] = [
  {
    id: 'late_russianblue', kind: 'npc', breedId: 'cat_russianblue', route: 'rehome', npcId: 'mun_pilgu', regionKey: 'sokcho_v2', order: 1,
    titleKo: '찌방의 회색 고양이', sex: 'f', ageMonths: 72, callName: '은비', fee: 0, neutered: true, vaccinated: true, affection: 40,
    talkKo: [
      '자네, 고양이 하나 데리고 산다면서.',
      '우리 집사람이 키우던 녀석이 있어. 은빛 나는 회색 고양이야.',
      '집사람 가고 나서 둘이 살았는데, 내가 다음 달에 허리 수술을 해.',
      '서울 딸네서 몇 달 누워 있어야 한대. 딸 사위가 둘 다 고양이 털에 재채기를 해.',
      '> 제가 데려가면 되나요?',
      '낯을 많이 가려. 처음 며칠은 침대 밑에서 안 나올 거야.',
      '그래도 한번 정 붙이면 문소리에 먼저 나와 있는 녀석이야.',
    ],
    takeKo: ['고맙네.', '쓰던 이동장이랑 사료 반 포대 챙겨 줄게.', '은비야, 이 사람이 바다 냄새 나도 놀라지 마라.'],
    waitKo: '급한 건 아니야. 수술 날까지만 알려 줘.',
    gives: ['carrier', 'kibble'],
  },
  {
    id: 'late_bichon', kind: 'npc', breedId: 'dog_bichon', route: 'rehome', npcId: 'okseon', regionKey: 'sokcho_v2', order: 2,
    titleKo: '옆 좌판 할머니의 몽실이', sex: 'm', ageMonths: 96, callName: '몽실이', fee: 0, neutered: true, vaccinated: true, affection: 45,
    talkKo: [
      '옆 칸 순자 언니 알지. 이번에 요양원에 들어가.',
      '그 언니가 장에 안고 나오던 하얀 강아지 있잖어. 몽실이.',
      '요양원은 개를 못 데려간대. 아들은 멀리 살고.',
      '언니가 밤마다 그것 때문에 운다. 아무한테나 줄 순 없다고.',
      '> 제가 키워도 될까요?',
      '너라면 언니도 마음 놓겠지. 나이가 여덟 살이라 많이 뛰진 않아.',
      '털은 자주 빗겨야 혀. 안 그러면 솜뭉치가 돼.',
    ],
    takeKo: ['언니한테 말해 놓으마.', '가끔 좌판에 데리고 와. 언니 면회 갈 때 사진 보여 주게.'],
    waitKo: '생각해 보고 말해. 언니 들어가는 날까진 시간 있다.',
    gives: ['carrier', 'kibble'],
  },
  {
    id: 'late_chihuahua', kind: 'board', breedId: 'dog_chihuahua', route: 'rescue', order: 3,
    titleKo: '번식장에서 나온 아이', sex: 'f', ageMonths: 48, callName: '', fee: VET_PRICES.adoption, neutered: true, vaccinated: true, affection: 15,
    noticeKo: '치와와 암컷 4살',
    talkKo: [
      '지난달에 불법 번식장이 적발됐어요. 마흔일곱 마리가 철창에 있었어요.',
      '이 아이는 4년 동안 새끼만 낳았대요. 땅을 밟아 본 적이 없어요.',
      '사람 손이 오면 몸부터 굳어요. 그래도 간식은 받아먹기 시작했어요.',
      '중성화랑 치료는 끝났어요. 조용한 집이면 좋겠어요.',
    ],
    takeKo: ['처음엔 구석에서 안 나올 거예요. 억지로 꺼내지 마세요.', '이름을 불러 주세요. 처음 갖는 이름이에요.'],
    waitKo: '다른 분이 먼저 데려가실 수도 있지만, 천천히 생각하세요.',
  },
  {
    id: 'late_scottishfold', kind: 'npc', breedId: 'cat_scottishfold', route: 'rehome', npcId: 'cha_yeongbae', regionKey: 'sokcho_v2', order: 4,
    titleKo: '딸이 두고 간 고양이', sex: 'm', ageMonths: 30, callName: '호떡', fee: 0, neutered: true, vaccinated: true, affection: 35,
    talkKo: [
      '우리 딸이 유학을 갔어요. 고양이를 두고요.',
      '귀가 접힌 고양이예요. 이름이 호떡이에요. 딸이 지었어요.',
      '제가 털 알레르기가 있어서 가게에 두면 하루 종일 콧물이에요.',
      '병원에서 그러는데 귀 접힌 아이들은 관절이 약하대요. 높은 데서 자꾸 뛰면 안 된대요.',
      '> 낮은 캣타워부터 놓을게요.',
      '그 말 들으니 마음이 놓이네요.',
    ],
    takeKo: ['딸한테 사진 보내 줘도 되죠?', '이동장이랑 쓰던 사료 드릴게요.'],
    waitKo: '네, 천천히요. 그동안은 제가 약 먹고 버틸게요.',
    gives: ['carrier', 'kibble'],
  },
  {
    id: 'late_pitbull', kind: 'board', breedId: 'dog_pitbull', route: 'rescue', order: 5,
    titleKo: '투견장에서 구조된 개', sex: 'm', ageMonths: 26, callName: '', fee: VET_PRICES.adoption, neutered: false, vaccinated: true, affection: 25,
    noticeKo: '핏불테리어 수컷 2살',
    talkKo: [
      '산속 비닐하우스에서 불법 투견장이 걸렸어요. 이 아이는 거기서 나왔어요.',
      '얼굴 상처는 다 싸워서 생긴 거예요. 그런데 사람한테는 한 번도 이빨을 안 보였어요.',
      '맹견이라 그냥은 못 키워요. 허가를 받아야 해요.',
      '동물등록, 중성화, 책임보험, 기질평가, 소유자 교육. 다섯 가지를 다 하면 허가가 나와요.',
      '상처가 다 아물면 중성화도 여기서 해 드릴게요.',
      '밖에서는 입마개랑 짧은 줄이에요. 그건 꼭 지켜 주세요.',
    ],
    takeKo: ['허가 받는 건 여기 접수대에서 하나씩 하면 돼요.', '이 아이, 배를 보여 주며 누워요. 그런 애예요.'],
    waitKo: '쉽지 않은 결정이에요. 충분히 생각하고 오세요.',
  },
  {
    id: 'late_ragdoll', kind: 'npc', breedId: 'cat_ragdoll', route: 'rehome', npcId: 'seo_harin', regionKey: 'busan_gamcheon', order: 6,
    titleKo: '영상 속 고양이', sex: 'f', ageMonths: 14, callName: '구름', fee: 0, neutered: true, vaccinated: true, affection: 30,
    talkKo: [
      '저기요, 솔직하게 말할게요.',
      '고양이 나오는 영상이 조회수가 잘 나온대서 렉돌을 샀어요. 이백만 원 넘게 주고요.',
      '근데 제가 촬영 때문에 집에 거의 없어요. 털은 날리고, 애는 하루 종일 현관만 봐요.',
      '어제 보니까 혼자 털을 너무 핥아서 배가 빨개졌더라고요.',
      '> 지금이라도 말해 줘서 다행이에요.',
      '…그 말 들으니까 더 미안하네요.',
    ],
    takeKo: ['이름은 구름이에요. 안으면 축 늘어져요. 그게 렉돌이래요.', '이동장 드릴게요. 이제 제 영상엔 안 나와요.'],
    waitKo: '네… 다른 데 알아보기 전에 한 번만 더 와 주세요.',
    gives: ['carrier'],
  },
  {
    id: 'late_breeder', kind: 'breeder', route: 'breeder', order: 7,
    titleKo: '등록 브리더 안내', sex: 'f', ageMonths: 0, callName: '', fee: 0, neutered: false, vaccinated: false, affection: 0,
    noticeKo: '부산 감천 동물병원',
    talkKo: [
      '품종을 정해 두고 새끼부터 키우고 싶은 분도 계시죠.',
      '부산 감천에 등록된 브리더가 한 분 있어요. 영업 허가 번호가 있는 곳이에요.',
      '어미 곁에서 두 달 넘게 크고, 건강검진을 마친 아이만 넘겨요.',
      '분양은 감천 동물병원에서 해요. 검진 기록이랑 같이 받아 가세요.',
      '귀 접힌 고양이는 그 집에서 안 내요. 관절 병이 대를 이어서요.',
    ],
    takeKo: ['감천 동물병원 접수대에서 물어보세요.'],
    waitKo: '',
  },
  {
    id: 'late_siamese', kind: 'board', breedId: 'cat_siamese', route: 'retired', order: 8,
    titleKo: '은퇴한 어미 고양이', sex: 'f', ageMonths: 60, callName: '', fee: VET_PRICES.adoption, neutered: true, vaccinated: true, affection: 35,
    noticeKo: '샴 암컷 5살',
    talkKo: [
      '번식장에서 은퇴한 어미 고양이예요. 파양이라고들 하죠.',
      '새끼를 네 번 낳고 더는 쓸모없다고 맡겨졌어요.',
      '말이 많아요. 사람을 따라다니면서 계속 이야기해요.',
      '이제 새끼 말고 자기를 봐 줄 사람이 필요해요.',
    ],
    takeKo: ['밤에 울면 대답해 주세요. 그러면 조용해져요.'],
    waitKo: '네, 이 아이는 기다리는 거 익숙해요.',
  },
  {
    id: 'late_abyssinian', kind: 'board', breedId: 'cat_abyssinian', route: 'retired', order: 9,
    titleKo: '쇼에서 은퇴한 고양이', sex: 'm', ageMonths: 48, callName: '', fee: VET_PRICES.adoption, neutered: true, vaccinated: true, affection: 40,
    noticeKo: '아비시니안 수컷 4살',
    talkKo: [
      '고양이 대회에 나가던 아이예요. 브리더가 은퇴를 시켰어요.',
      '평생 전시장이랑 차 안에서 살았대요.',
      '엄청 활발해요. 높은 데 올라가고, 물 트는 소리만 나면 달려와요.',
      '이제는 상 말고 창가 하나 갖게 해 주세요.',
    ],
    takeKo: ['캣타워 꼭 놓아 주세요. 안 그러면 냉장고 위가 집이 돼요.'],
    waitKo: '네, 생각해 보고 오세요.',
  },
  {
    id: 'late_bordercollie', kind: 'npc', breedId: 'dog_bordercollie', route: 'retired', npcId: 'namgung_hyeon', regionKey: 'pohang_guryongpo', order: 10,
    titleKo: '양을 몰던 개', sex: 'm', ageMonths: 84, callName: '바둑이', fee: 0, neutered: true, vaccinated: true, affection: 40,
    talkKo: [
      '이봐, 개 좀 아나.',
      '대관령 목장에서 양 몰던 녀석을 데려왔어. 일곱 살이라 은퇴시켰다더군.',
      '창고 지키라고 데려왔는데, 일이 없으니 밤새 창고를 빙빙 돌아.',
      '상자를 줄 맞춰 몰아 놓기까지 해. 할 일이 없으면 미치는 개야.',
      '> 매일 바다에 데리고 다닐게요.',
      '그래, 바다는 넓으니까. 양 대신 갈매기라도 몰겠지.',
    ],
    takeKo: ['켄넬은 창고에 굴러다니던 거 가져가.', '공 던져 주면 백 번은 물어 온다. 팔 아플 거야.'],
    waitKo: '급할 거 없어. 밤에 창고 몇 바퀴 더 돌겠지.',
    gives: ['kennel', 'kibble'],
  },
  {
    id: 'late_bengal', kind: 'npc', breedId: 'cat_bengal', route: 'rehome', npcId: 'oh_sera', regionKey: 'ulleung', order: 11,
    titleKo: '편의점의 표범', sex: 'm', ageMonths: 20, callName: '번개', fee: 0, neutered: true, vaccinated: true, affection: 35,
    talkKo: [
      '밤에 가게 보는 동안 심심해서 데려왔거든요.',
      '얘가 벵갈이에요. 무늬가 표범 같죠.',
      '근데 낮에 제가 자는 동안 집을 다 뜯어 놔요. 커튼에 매달리고요.',
      '물 받아 두면 앞발로 다 퍼내요. 밤엔 가게 진열대를 타고 다니고요.',
      '> 놀아 줄 사람이 필요한 거네요.',
      '맞아요. 저는 밤에 일하고 낮에 자니까 그걸 못 해 줘요.',
    ],
    takeKo: ['낚싯대 장난감 좋아해요. 진짜 낚싯대는 숨기세요.', '이동장 드릴게요. 배 탈 때 멀미하면 수건 덮어 주세요.'],
    waitKo: '네, 오늘 밤도 진열대는 제가 지킬게요.',
    gives: ['carrier'],
  },
  {
    id: 'late_golden', kind: 'npc', breedId: 'dog_golden', route: 'retired', npcId: 'kang_haesol', regionKey: 'jeju_seogwipo', order: 12,
    titleKo: '은퇴한 안내견', sex: 'f', ageMonths: 120, callName: '다솜', fee: 0, neutered: true, vaccinated: true, affection: 45,
    talkKo: [
      '저 고등학생 때 퍼피워킹을 했어요. 안내견 될 강아지를 일 년 키워서 학교로 보내는 거요.',
      '그 아이가 안내견으로 팔 년 일하고 이번에 은퇴했대요.',
      '은퇴견은 키웠던 집에 먼저 물어봐요. 근데 우리 집은 엄마 허리 때문에 큰 개는 무리예요.',
      '안내견이었던 애라 얌전해요. 하네스만 벗으면 그냥 장난꾸러기예요.',
      '> 저한테 보내 줘도 될까요?',
      '정말요? 학교에 말해 볼게요. 아니, 지금 바로 전화할게요.',
    ],
    takeKo: ['다솜이는 바다를 처음 봐요. 평생 길이랑 계단만 봤거든요.', '켄넬은 학교에서 주는 거 가져가세요.'],
    waitKo: '네. 학교엔 아직 말 안 해 둘게요.',
    gives: ['kennel', 'kibble'],
  },
];

export function lateStory(id: string): LateStoryDef | undefined {
  return LATE_STORIES.find((s) => s.id === id);
}

/** 늦은 품종 이야기 저장 */
export interface LateBreedState {
  /** 들어온 사연(들어온 KST 날) */
  arrived: { id: string; day: number }[];
  /** 데려와서 끝난 사연(브리더 소개 편은 들으면 끝) */
  done: string[];
  /** 마지막으로 사연이 들어온 KST 날 */
  lastDay: number;
  /** 브리더에서 들인 아이(그 주 목록에서 뺀다) */
  breederTaken: string[];
  /** 개를 무서워하던 이웃에게 허가 소식을 들려준 사람들(한 번씩) */
  waryEased?: string[];
}

export function newLateBreedState(): LateBreedState {
  return { arrived: [], done: [], lastDay: -999, breederTaken: [] };
}

/** 사연이 들어오기 시작했는가 — 집 아이(맡긴 아이 포함) 중 하나라도 7일 넘게 지내고 정 60 넘음 */
export function lateStoriesUnlocked(pets: readonly PetState[], nowMs: number): boolean {
  const today = kstDayIndex(nowMs);
  return pets.some((p) => today - p.adoptedDay >= LATE_UNLOCK_DAYS && p.stats.affection >= LATE_UNLOCK_AFFECTION);
}

/**
 * 오늘 새 사연이 들어오는가 — 열렸고 · 앞 사연에서 3일이 지났으면 차례대로 다음 하나(만날 수 없는 사람이면 건너뛰고 다음).
 * @returns 새로 들어온 사연(없으면 null)
 */
export function rollLateStoryArrival(
  st: LateBreedState, pets: readonly PetState[], nowMs: number, canMeet: (s: LateStoryDef) => boolean = () => true,
): LateStoryDef | null {
  if (!lateStoriesUnlocked(pets, nowMs)) return null;
  const today = kstDayIndex(nowMs);
  if (today - st.lastDay < LATE_STORY_GAP_DAYS) return null;
  const seen = new Set(st.arrived.map((a) => a.id));
  const next = [...LATE_STORIES].sort((a, b) => a.order - b.order).find((s) => !seen.has(s.id) && canMeet(s));
  if (!next) return null;
  st.arrived.push({ id: next.id, day: today });
  st.lastDay = today;
  return next;
}

/** 들어왔고 아직 끝나지 않은 사연 */
export function openLateStories(st: LateBreedState): LateStoryDef[] {
  const done = new Set(st.done);
  return st.arrived.map((a) => lateStory(a.id)).filter((s): s is LateStoryDef => !!s && !done.has(s.id));
}

/** 이 사람에게 들어온(끝나지 않은) 사연 */
export function lateStoryOfNpc(st: LateBreedState, npcId: string): LateStoryDef | null {
  return openLateStories(st).find((s) => s.kind === 'npc' && s.npcId === npcId) ?? null;
}

/** 병원 게시판에 붙은 공고(구조 · 파양 · 브리더 안내) */
export function boardLateNotices(st: LateBreedState): LateStoryDef[] {
  return openLateStories(st).filter((s) => s.kind !== 'npc');
}

/** 브리더를 소개받았나 */
export function breederOpen(st: LateBreedState): boolean {
  return st.done.includes('late_breeder');
}

/** 사연의 아이를 만든다(이름은 데려가며 짓는다) */
export function createLateStoryPet(s: LateStoryDef, name: string, nowMs: number): PetState {
  if (!s.breedId) throw new Error('브리더 소개 편에는 아이가 없다');
  const pet = createPet({
    breedId: s.breedId, name, nowMs, ageMonths: s.ageMonths, route: s.route, sex: s.sex,
    affection: s.affection, vaccinated: s.vaccinated, neutered: s.neutered,
  });
  pet.registered = s.kind !== 'board' || s.breedId !== 'dog_pitbull';   // 투견장 구조견은 등록부터(허가 첫 단계)
  if (PET_BREEDS[s.breedId].dangerous) pet.permitSteps = [];
  return pet;
}

// ── 등록 브리더 ────────────────────────────────────────

/** 부산 감천의 등록 브리더(가상 — 상호 · 번호는 게임 것) */
export const PET_BREEDER = {
  nameKo: '바다결 캐터리 앤 켄넬',
  regNoKo: '사하구 제2023-17호',
  /** 인계하는 병원의 데이터 지역 */
  regionKey: 'busan_gamcheon',
} as const;

/**
 * 분양가(원) — 2024 ~ 2026 국내 등록 브리더 시세 언저리(혈통서 · 1차 접종 · 건강검진 포함 · 중성화 전).
 * 스코티시폴드는 내지 않는다(관절 병 — 폴드끼리 교배하지 않는 브리더 · 사연 편에서만 만난다).
 */
export const BREEDER_PRICES: Readonly<Partial<Record<PetBreedId, number>>> = {
  cat_russianblue: 1_200_000,
  cat_ragdoll: 2_000_000,
  cat_abyssinian: 1_500_000,
  cat_bengal: 1_800_000,
  cat_siamese: 900_000,
  dog_bichon: 1_200_000,
  dog_golden: 1_300_000,
  dog_bordercollie: 1_000_000,
};

/** 브리더 목록의 한 마리 */
export interface BreederPuppy {
  id: string;
  breedId: PetBreedId;
  sex: 'm' | 'f';
  /** 두 달 넘게 어미 곁에서(법 — 2개월 미만 판매 금지) */
  ageMonths: number;
  price: number;
}

/** 그 주(KST 월요일) 브리더에게 있는 새끼 — 두세 품종 · 품종마다 한두 마리 */
export function breederRoster(nowMs: number, taken: readonly string[] = []): BreederPuppy[] {
  const week = kstWeekIndex(nowMs);
  const rnd = seededRandom((week * 2654435761) >>> 0);
  const ids = Object.keys(BREEDER_PRICES) as PetBreedId[];
  const pool = [...ids];
  const out: BreederPuppy[] = [];
  const litters = 2 + Math.floor(rnd() * 2);
  for (let l = 0; l < litters && pool.length; l++) {
    const breedId = pool.splice(Math.floor(rnd() * pool.length), 1)[0]!;
    const n = 1 + Math.floor(rnd() * 2);
    const ageMonths = 2 + Math.floor(rnd() * 2);
    for (let i = 0; i < n; i++) {
      const id = `br_${week}_${l}_${i}`;
      if (taken.includes(id)) continue;
      out.push({ id, breedId, sex: rnd() < 0.5 ? 'm' : 'f', ageMonths, price: BREEDER_PRICES[breedId]! });
    }
  }
  return out;
}

/** 브리더 새끼를 만든다(1차 접종 · 등록 · 중성화 전) */
export function createBreederPet(p: BreederPuppy, name: string, nowMs: number): PetState {
  const pet = createPet({ breedId: p.breedId, name, nowMs, ageMonths: p.ageMonths, route: 'breeder', sex: p.sex, affection: 30, vaccinated: true, neutered: false });
  pet.registered = true;
  return pet;
}

// ── 맹견 사육허가(2024 ~ 동물보호법) ─────────────────────


export interface PermitStepDef {
  id: PermitStepId;
  nameKo: string;
  /** 값(원) */
  cost: number;
  /** 아이를 이동장에 넣어 데려와야 하는가 */
  needsPet: boolean;
  /** 그 단계를 마칠 때 수의사(또는 강사)의 말 */
  doneKo: string[];
}

/** 다섯 단계 — 차례는 자유지만 기질평가는 앞 셋(등록 · 중성화 · 보험)을 마친 뒤 */
export const PERMIT_STEPS: readonly PermitStepDef[] = [
  { id: 'register', nameKo: '동물등록', cost: 10_000, needsPet: true,
    doneKo: ['어깨 사이에 칩을 넣었어요. 따끔한 거 하나 참았네요.', '등록증은 집으로 보내 드릴게요.'] },
  { id: 'neuter', nameKo: '중성화', cost: 300_000, needsPet: true,
    doneKo: ['수술 잘 끝났어요. 상처가 아물 때까지 핥지 못하게 해 주세요.', '마취 깨면서 꼬리부터 흔들었어요.'] },
  { id: 'insurance', nameKo: '맹견 책임보험', cost: 15_000, needsPet: false,
    doneKo: ['보험 가입 처리했어요. 일 년마다 갱신돼요.', '맹견 보험이라 집 아이들 진료비도 같이 덜어 줘요. 다른 아이들도요.'] },
  { id: 'temperament', nameKo: '기질평가', cost: 100_000, needsPet: true,
    doneKo: ['낯선 사람, 큰 소리, 다른 개. 다 차분하게 넘겼어요.', '평가위원들이 놀랐어요. 이렇게 순한 핏불은 처음이래요.'] },
  { id: 'education', nameKo: '소유자 교육', cost: 0, needsPet: false,
    doneKo: [
      '세 시간짜리 교육이에요. 끝까지 들으셨네요.',
      '밖에서는 입마개, 줄은 2미터 안. 아이를 혼자 밖에 두지 않기.',
      '개가 긴장하면 귀부터 뒤로 가요. 그 신호를 먼저 읽는 게 주인이에요.',
      '여기서 배운 건 다른 아이들 훈련에도 그대로 쓰여요.',
    ] },
];

/** 기질평가를 통과하는 정(사람과 지낸 시간이 쌓여야 한다) */
export const PERMIT_TEMPERAMENT_AFFECTION = 55;

/** 아직 남은 단계 */
export function permitRemaining(pet: PetState): PermitStepDef[] {
  const done = new Set(pet.permitSteps ?? []);
  return PERMIT_STEPS.filter((s) => !done.has(s.id));
}

/** 이 단계를 지금 할 수 있나 — 이유(사람 말)를 함께 */
export function canDoPermitStep(pet: PetState, id: PermitStepId, petHere: boolean): { ok: boolean; whyKo?: string } {
  if (!PET_BREEDS[pet.breedId].dangerous) return { ok: false };
  const done = new Set(pet.permitSteps ?? []);
  if (done.has(id)) return { ok: false, whyKo: '이미 마쳤어요.' };
  const step = PERMIT_STEPS.find((s) => s.id === id)!;
  if (step.needsPet && !petHere) return { ok: false, whyKo: `${pet.name}${particle(pet.name, '을', '를')} 이동장에 넣어 데려와 주세요.` };
  if (id === 'temperament') {
    if (!done.has('register') || !done.has('neuter') || !done.has('insurance')) return { ok: false, whyKo: '기질평가는 등록, 중성화, 보험을 마친 뒤에 받아요.' };
    if (pet.stats.affection < PERMIT_TEMPERAMENT_AFFECTION) return { ok: false, whyKo: '아직 사람 손이 낯설어요. 조금 더 같이 지내고 오세요.' };
  }
  return { ok: true };
}

/** 단계를 마친다 — 다섯을 다 마치면 허가(`permit`) · @returns 이번에 허가가 났는가 */
export function completePermitStep(pet: PetState, id: PermitStepId): boolean {
  const done = new Set(pet.permitSteps ?? []);
  done.add(id);
  pet.permitSteps = PERMIT_STEPS.map((s) => s.id).filter((s) => done.has(s));
  if (id === 'register') pet.registered = true;
  if (id === 'neuter') pet.neutered = true;
  if (!pet.permit && pet.permitSteps.length === PERMIT_STEPS.length) { pet.permit = true; return true; }
  return false;
}

// ── 허가를 마친 집의 이득 ─────────────────────────────

/** 집 아이들(맡긴 아이 포함) 중 허가를 받은 맹견이 있는가 — 보험 · 교육은 주인 몫이라 집 전체에 든다 */
export function householdHasPermit(pets: readonly PetState[]): boolean {
  return pets.some((p) => !!p.permit);
}

/** 보험이 진료비 · 약값을 덜어 준다(반) — 예방접종은 보험이 아니라 제값 */
export const PERMIT_VET_DISCOUNT = 0.5;
/** 소유자 교육 — 훈련 숙련이 두 배로 오르고 · 돌봄으로 붙는 정이 1.25배 */
export const PERMIT_TRAIN_MULT = 2;
export const PERMIT_AFFECTION_MULT = 1.25;

/** 진료 값 배율(진료 · 약) */
export function vetCostMult(pets: readonly PetState[]): number {
  return householdHasPermit(pets) ? PERMIT_VET_DISCOUNT : 1;
}
/** 훈련 숙련 배율 */
export function trainGainMult(pets: readonly PetState[]): number {
  return householdHasPermit(pets) ? PERMIT_TRAIN_MULT : 1;
}
/** 돌봄 정 배율 */
export function careAffectionMult(pets: readonly PetState[]): number {
  return householdHasPermit(pets) ? PERMIT_AFFECTION_MULT : 1;
}

/**
 * 개를 무서워하던 이웃(사용자 결정 「일부 이웃이 처음엔 경계한다」) — 집에 허가 없는 맹견이 있으면 대화 첫마디가 조심스럽다.
 * 허가가 나면 한 번 마음이 풀리는 말을 한다(그 뒤 산책을 같이 하면 정이 천천히 오른다 — 368).
 */
export const WARY_NEIGHBORS: Readonly<Record<string, { waryKo: string; easedKo: string }>> = {
  okseon: { waryKo: '그 큰 개 데리고 다닌다며. 난 개가 무서워. 좌판 근처엔 오지 말아라.', easedKo: '허가까지 받았다고? 입마개도 하고? …그럼 한번 봐도 되고.' },
  kang_ducheol: { waryKo: '투견 하던 개라던데. 조합원들이 수군대더군.', easedKo: '기질평가를 통과했다고? 그 깐깐한 걸. 내가 조합원들한테 말해 두지.' },
  tak_mansu: { waryKo: '새벽이가 그 개 보러 간다고 난리야. 난 안 된다고 했네.', easedKo: '허가증이 나왔다니. 그럼 새벽이 손잡고 한 번은 가 보지.' },
  coop: { waryKo: '어촌계 공지에 맹견 민원이 하나 들어왔어요. 혹시 아시죠?', easedKo: '허가 사본 받았어요. 민원은 정리할게요.' },
  oh_sechan: { waryKo: '방파제에선 큰 개 조심해 주세요. 낚시하는 분들이 놀라요.', easedKo: '허가 받았다고요? 입마개 하고 짧은 줄이면 괜찮아요.' },
};

/** 그 이웃이 지금 할 첫마디(없으면 null) — 집에 맹견이 있을 때만 */
export function waryNeighborLine(npcId: string, pets: readonly PetState[], st: LateBreedState): { line: string; eased: boolean } | null {
  const w = WARY_NEIGHBORS[npcId];
  if (!w) return null;
  const dog = pets.find((p) => PET_BREEDS[p.breedId].dangerous);
  if (!dog) return null;
  if (!dog.permit) return { line: w.waryKo, eased: false };
  if ((st.waryEased ?? []).includes(npcId)) return null;
  return { line: w.easedKo, eased: true };
}

/** 칭호 「편견 너머」 — 허가를 받은 집이 경계하던 이웃 모두의 마음을 풀었다 */
export function waryEasedCount(st: LateBreedState): number {
  return (st.waryEased ?? []).filter((id) => id in WARY_NEIGHBORS).length;
}
export const WARY_NEIGHBOR_COUNT = Object.keys(WARY_NEIGHBORS).length;

/**
 * 집 · 텃밭 지키기 세기(0 ~ 1 — 368 산책 · 집 지키기에서 쓴다). 고양이는 0.
 * 허가를 받은 핏불이 가장 세다(사용자 결정 「든든한 짝」) · 큰 개 · 진돗개가 그다음.
 */
export function petGuardStrength(pet: PetState): number {
  const b = PET_BREEDS[pet.breedId];
  if (b.species !== 'dog') return 0;
  if (b.dangerous) return pet.permit ? 1 : 0.5;
  const base = b.size === 'large' ? 0.75 : b.size === 'medium' ? 0.6 : b.size === 'small' ? 0.35 : 0.2;
  return b.id.startsWith('dog_jindo') ? 0.8 : base;
}
