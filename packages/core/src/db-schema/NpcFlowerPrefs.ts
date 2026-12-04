/**
 * @file NpcFlowerPrefs.ts
 * @description 356차 — 인물의 들꽃 취향(사용자 확인 2026-12-04 「시안대로」 — `.agents/FLORA_SPEC.md` §1-6).
 *
 *  좋아함 15명 · 싫어함 5명(까닭 넷 — 동백 미신 · 국화류 상갓집 꽃 · 꽃가루 알레르기 · 얽힌 기억) · 나머지는 무관심(꽃이면 「보통」).
 *  꽃은 일반 선물 취향(`NpcGiftPrefs`)보다 먼저 본다 — 꽃 하나에 대한 그 사람의 마음은 이 표가 정한다.
 *  알레르기는 「싫어함」 말을 하지만 우호도는 그대로다(그 사람 탓이 아니다) — 수첩에 까닭이 적힌다.
 *  말투는 일반 선물 표와 같다(반말인 사람은 반말).
 */
import type { NpcFlowerPrefDef } from '../types/Gift.js';

type L = readonly [string, string];
const love = (npcId: string, loves: string[], line: L): NpcFlowerPrefDef => ({ npcId, loves, loveLine: line });
const hate = (npcId: string, dislikes: string[] | 'all', why: NpcFlowerPrefDef['why'], line: L, noteKo: string, noteEn: string): NpcFlowerPrefDef =>
  ({ npcId, loves: [], dislikes, why, dislikeLine: line, noteKo, noteEn });

const HAEDANG = 'flower_haedanghwa', GAETME = 'flower_gaetmekkot', WONCHURI = 'flower_wonchuri', SUGUK = 'flower_suguk';
const HAEGUK = 'flower_haeguk', GUJEOL = 'flower_gujeolcho', YUCHAE = 'flower_yuchae', DONGBAEK = 'flower_dongbaek';

export const NPC_FLOWER_PREFS: readonly NpcFlowerPrefDef[] = [
  // ── 좋아함 ──
  love('okseon', [HAEDANG, HAEGUK], ['해당화네. …시집오던 해에 바닷가가 온통 이 빛이었어. 좌판에 꽂아 두마.',
    'Beach rose. …The year I married in, the whole shore was this color. I\'ll stand it on the stall.']),
  love('tak_mansu', [GUJEOL], ['구절초로구먼. 가을마다 이걸로 술을 담갔지. 자네 덕에 올해도 담그겠네.',
    'Korean chrysanthemum. I made liquor from it every autumn. Thanks to you I\'ll make it again this year.']),
  love('tak_saebyeok', [GAETME], ['모래밭 나팔꽃이다! 할아버지가 이거 피면 여름이라 그랬어요.',
    'The sand trumpets! Grandpa says summer\'s here when these bloom.']),
  love('ha_sua', [SUGUK], ['수국! 동글동글해서 좋아요. 부실에 놔둘래요.', 'Hydrangea! I love how round it is. I\'m putting it in the clubroom.']),
  love('bu_sundeok', [YUCHAE, SUGUK], ['아이고, 고향 꽃이여. 누워서 봐도 바다가 보이는 것 같네. 고맙다.',
    'Oh my, flowers from home. Even lying here I can almost see the sea. Thank you.']),
  love('kang_haesol', [SUGUK], ['제주 여름 길이 생각나요. 엄마 머리맡에 둘게요.', 'It reminds me of Jeju roads in summer. I\'ll put it by Mom\'s pillow.']),
  love('seo_harin', [YUCHAE], ['노란 꽃 배경! 이거 오늘 영상 시작 장면이에요.', 'A yellow flower backdrop! This is today\'s opening shot.']),
  love('han_bom', [WONCHURI], ['원추리! 이거 꽃도 먹는 거 알아요? 살짝 데치면 달아요. 수연이랑 먹을게요.',
    'Daylily! Did you know you can eat the flower? Blanch it lightly and it\'s sweet. I\'ll share it with Suyeon.']),
  love('oh_gayun', [DONGBAEK], ['동백이네요. 오동도 길이 이 꽃으로 붉어지면 겨울이 반쯤 간 거예요. 프런트에 둘게요.',
    'Camellia. When the Odongdo path turns red with these, winter is half over. I\'ll keep it at the front desk.']),
  love('jeong_umi', [HAEGUK], ['바위틈 해국이죠? 캠핑카 창가에 꽂아 두면 그날 바다가 따라와요.',
    'Seashore aster from the rocks, right? Stand it in the camper window and that day\'s sea comes along.']),
  love('go_haena', [DONGBAEK], ['동백…! 아빠는 배에 못 들이게 하는데, 제 방엔 괜찮아요. 고마워요.',
    'Camellia…! Dad won\'t let it on the boat, but my room is fine. Thanks.']),
  love('ma_gamgi', [GUJEOL], ['구절초… 가을 첫 줄이 써졌어요. 마감은 아직 멀지만.', 'Korean chrysanthemum… I just wrote the first line of autumn. The deadline is still far, though.']),
  love('ha_minji', [HAEDANG], ['향이 좋아요. 연습실 보면대 옆에 둘게요.', 'It smells lovely. I\'ll keep it next to my music stand.']),
  love('oh_sera', [HAEGUK], ['해국이다. 울릉 바위엔 이것밖에 안 피어요. …카운터에 꽂아 둘게요.',
    'Seashore aster. It\'s the only thing that blooms on Ulleung\'s rocks. …I\'ll put it on the counter.']),
  love('seok_daeyang', [HAEGUK], ['등대 밑 바위에 피는 놈이로군. 불 지키는 밤에 벗이 하나 늘었네.',
    'The one that blooms on the rocks under the lighthouse. I have one more friend for the lamp-keeping nights.']),
  // ── 싫어함(까닭 있음) ──
  hate('song_gibaek', [DONGBAEK], 'omen', ['동백은 목이 툭 떨어지는 꽃이야. 뱃사람한텐 재수가 없지. …마음만 받으마.',
    'Camellias drop their heads whole. Bad luck for a seaman. …I\'ll take the thought.'],
    '동백은 목이 떨어지는 꽃이라 뱃사람에게 재수가 없다고 한다', 'Says camellias drop their heads — bad luck for seamen'),
  hate('go_manseok', [DONGBAEK], 'omen', ['…동백은 배에 안 들여. 고기도 목 떨어지듯 떨어져 나간다고.',
    '…No camellias on my boat. They say the fish fall off the hook like the heads fall off.'],
    '동백을 배에 들이지 않는다 — 고기가 떨어져 나간다고', 'Won\'t let camellias aboard — says the fish fall off the hook'),
  hate('lee_suyeon', [HAEGUK, GUJEOL], 'funeral', ['…이 꽃은 그날 많이 봤어요. 미안해요. 받기가 좀.',
    '…I saw a lot of these that day. Sorry. It\'s hard to take.'],
    '국화류(해국 · 구절초)는 상갓집에서 본 꽃이라 힘들어한다', 'Asters and chrysanthemums remind her of the funeral'),
  hate('namgung_hyeon', 'all', 'allergy', ['에취! …미안, 꽃가루만 맡으면 이래. 마음은 고맙게 받았어.',
    'Achoo! …Sorry, pollen does this to me. I appreciate the thought, though.'],
    '꽃가루 알레르기가 있다 — 꽃은 무엇이든 재채기', 'Allergic to pollen — any flower sets him sneezing'),
  hate('mun_pilgu', [WONCHURI], 'memory', ['원추리구먼. …집사람이 좋아하던 꽃이야. 보면 아직 좀 그래. 거기 둬.',
    'Daylily. …My wife loved these. Seeing them still gets to me. Leave it there.'],
    '원추리는 먼저 간 아내가 좋아하던 꽃이다', 'Daylilies were his late wife\'s favorite flower'),
];

const BY_ID = new Map(NPC_FLOWER_PREFS.map((p) => [p.npcId, p]));

/** 그 사람의 꽃 취향(없으면 무관심) */
export function flowerPrefOf(npcId: string): NpcFlowerPrefDef | undefined {
  return BY_ID.get(npcId);
}
